import puppeteer from "puppeteer-core";

const URL = process.env.URL || "http://localhost:5188/";

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errors = [];
page.on("pageerror", e => errors.push(`${e.message}`));
await page.goto(URL, { waitUntil: "domcontentloaded" });
await new Promise(r => setTimeout(r, 2500));

// Build 4 towers at pads 0-3 with rotating kinds
for (const [idx, kind] of [[0,"pulse"],[1,"pulse"],[2,"pulse"],[3,"pulse"]]) {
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
  await new Promise(r => setTimeout(r, 250));
}

console.log("After build:", JSON.stringify(await page.evaluate(() => {
  const g = window.__game;
  return { phase: g.phase, towers: g.towers.length, credits: g.credits };
})));

// Start wave
await page.click("#btn-start");

// Sample state every 3s for up to 90s, watch for phase change
let lastPhase = "wave";
for (let s = 3; s <= 90; s += 3) {
  await new Promise(r => setTimeout(r, 3000));
  const st = await page.evaluate(() => {
    const g = window.__game;
    return {
      phase: g.phase, lives: g.lives, credits: g.credits, score: g.score,
      enemies: g.enemies.length, towers: g.towers.length, wave: g.waveIdx + 1,
    };
  });
  if (st.phase !== lastPhase) {
    console.log(`t=${s}s PHASE ${lastPhase}->${st.phase}`, JSON.stringify(st));
    lastPhase = st.phase;
  } else {
    console.log(`t=${s}s`, JSON.stringify(st));
  }
  if (st.phase === "ready" || st.phase === "won" || st.phase === "lost") break;
}

console.log("\nErrors:", errors.length ? errors : "(none)");
await browser.close();
