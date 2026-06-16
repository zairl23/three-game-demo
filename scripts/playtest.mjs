import puppeteer from "puppeteer-core";
import fs from "fs";

const URL = process.env.URL || "http://localhost:5188/";

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
});

async function shot(page, file) {
  await page.screenshot({ path: file });
}

async function state(page) {
  return await page.evaluate(() => {
    const g = window.__game;
    return {
      phase: g?.phase, lives: g?.lives, credits: g?.credits,
      enemies: g?.enemies?.length, towers: g?.towers?.length,
      wave: g?.waveIdx + 1,
    };
  });
}

// === Desktop playthrough ===
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errors = [];
page.on("pageerror", e => errors.push(`${e.message}`));
await page.goto(URL, { waitUntil: "domcontentloaded" });
await new Promise(r => setTimeout(r, 2500));
console.log("Initial:", JSON.stringify(await state(page)));

await shot(page, "/tmp/play_01_initial.png");

// Build a few towers: click Pulse, then click a pad
await page.evaluate(() => {
  const g = window.__game;
  // Simulate selecting pulse and placing on first pad
  g.selectTowerKind("pulse");
});
await new Promise(r => setTimeout(r, 200));

// Get pad world position and click via raycast simulation
const padClick = await page.evaluate(() => {
  const g = window.__game;
  // Directly call internal: find first pad, try to build via API
  const pad = g["padMeshes"][0];
  if (!pad) return "no-pad";
  // Set selectedTowerKind and call tryBuild through public-ish surface:
  g.selectTowerKind("pulse");
  // Trigger a fake pointerdown by calling internal handler — but easier: dispatch synthetic event
  const c = document.getElementById("game");
  const rect = c.getBoundingClientRect();
  // Compute screen position from pad world position via camera
  const v = pad.position.clone();
  v.project(g["camera"]);
  const x = (v.x * 0.5 + 0.5) * rect.width + rect.left;
  const y = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
  c.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
  c.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, bubbles: true }));
  return { x, y };
});
console.log("padClick:", padClick);
await new Promise(r => setTimeout(r, 600));
console.log("After build:", JSON.stringify(await state(page)));
await shot(page, "/tmp/play_02_built.png");

// Build 3 more towers (different kinds)
for (const [idx, kind] of [[1,"pulse"],[2,"rail"],[3,"tesla"]]) {
  await page.evaluate((idx, kind) => {
    const g = window.__game;
    g.selectTowerKind(kind);
    const pad = g["padMeshes"][idx];
    const c = document.getElementById("game");
    const rect = c.getBoundingClientRect();
    const v = pad.position.clone();
    v.project(g["camera"]);
    const x = (v.x * 0.5 + 0.5) * rect.width + rect.left;
    const y = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
    c.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
    c.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, bubbles: true }));
  }, idx, kind);
  await new Promise(r => setTimeout(r, 300));
}
console.log("After 4 builds:", JSON.stringify(await state(page)));
await shot(page, "/tmp/play_03_four_towers.png");

// Start the wave
await page.click("#btn-start");
await new Promise(r => setTimeout(r, 1500));
console.log("Wave 1 active (1.5s in):", JSON.stringify(await state(page)));
await shot(page, "/tmp/play_04_wave_active.png");

// Let it run for a while
await new Promise(r => setTimeout(r, 6000));
console.log("Wave 1 +7.5s:", JSON.stringify(await state(page)));
await shot(page, "/tmp/play_05_wave_mid.png");

await new Promise(r => setTimeout(r, 8000));
console.log("Wave 1 +15s:", JSON.stringify(await state(page)));
await shot(page, "/tmp/play_06_wave_late.png");

console.log("\nErrors:", errors.length ? errors : "(none)");

// Renderer diagnostics
const diag = await page.evaluate(() => {
  const g = window.__game;
  return {
    renderer: g?.renderer?.info ? {
      calls: g.renderer.info.render.calls,
      triangles: g.renderer.info.render.triangles,
      points: g.renderer.info.render.points,
      lines: g.renderer.info.render.lines,
      geometries: g.renderer.info.memory.geometries,
      textures: g.renderer.info.memory.textories,
    } : null,
    enemies: g?.enemies?.length,
    towers: g?.towers?.length,
    projectiles: g?.projectiles?.length,
  };
});
console.log("Renderer:", JSON.stringify(diag, null, 2));

await browser.close();
