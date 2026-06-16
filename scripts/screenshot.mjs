import puppeteer from "puppeteer-core";
import fs from "fs";

const URL = process.env.URL || "http://localhost:5188/";
const CHROME = process.env.CHROME || "/usr/bin/google-chrome";

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
});

const errors = [];
const logs = [];

async function shoot(opts, file) {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.setViewport(opts.viewport);
  page.on("console", m => logs.push(`[${m.type()}] ${m.text()}`));
  page.on("pageerror", e => errors.push(`PAGE ERROR: ${e.message}\n${e.stack || ""}`));
  page.on("requestfailed", r => errors.push(`REQ FAIL: ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });

  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 15000 });
  // Give the renderer a moment (dev server keeps connection open via HMR)
  await new Promise(r => setTimeout(r, 3500));

  // Try to capture pixel data from the canvas (nonblank check)
  const canvasInfo = await page.evaluate(() => {
    const c = document.getElementById("game");
    if (!c) return { found: false };
    const ctx = c.getContext("webgl2") || c.getContext("webgl") || c.getContext("2d");
    return { found: true, w: c.width, h: c.height };
  });
  // Take a screenshot of the whole page (DOM + canvas)
  await page.screenshot({ path: file, fullPage: false });
  // Also capture canvas-only pixels for nonblank verification using gl.readPixels
  const pixelSample = await page.evaluate(() => {
    const c = document.getElementById("game");
    if (!c) return null;
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return { err: "no-gl" };
    const W = Math.min(c.width, 256), H = Math.min(c.height, 256);
    const buf = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let sum = 0, nonBlack = 0, max = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const r = buf[i], g = buf[i+1], b = buf[i+2];
      sum += r + g + b;
      if (r + g + b > 24) nonBlack++;
      if (r > max) max = r;
    }
    // Sample a few pixel values
    const samples = [];
    for (let k = 0; k < 8; k++) {
      const idx = Math.floor(Math.random() * (buf.length / 4)) * 4;
      samples.push([buf[idx], buf[idx+1], buf[idx+2]]);
    }
    return { sum, nonBlack, total: buf.length / 4, max, samples };
  });
  await page.close();
  return { file, canvasInfo, pixelSample };
}

console.log("=== DESKTOP 1280x800 ===");
const desk = await shoot({ viewport: { width: 1280, height: 800, deviceScaleFactor: 1 } }, "/tmp/shot_desktop.png");
console.log(JSON.stringify(desk, null, 2));

console.log("=== MOBILE 390x844 (portrait) ===");
const mob = await shoot({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }, "/tmp/shot_mobile.png");
console.log(JSON.stringify(mob, null, 2));

console.log("\n=== Console logs ===");
console.log(logs.join("\n"));
console.log("\n=== Errors ===");
if (errors.length === 0) console.log("(none)");
else console.log(errors.join("\n"));

await browser.close();
fs.writeFileSync("/tmp/qa_report.json", JSON.stringify({ logs, errors, desk, mob }, null, 2));
process.exit(errors.length > 0 ? 1 : 0);
