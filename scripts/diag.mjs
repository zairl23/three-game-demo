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

// Build 1 pulse tower on pad 0
await page.evaluate(() => {
  const g = window.__game;
  g.selectTowerKind("pulse");
  const pad = g["padMeshes"][0];
  const c = document.getElementById("game");
  const rect = c.getBoundingClientRect();
  const v = pad.position.clone();
  v.project(g["camera"]);
  const x = (v.x * 0.5 + 0.5) * rect.width + rect.left;
  const y = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
  c.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
  c.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, bubbles: true }));
});

await new Promise(r => setTimeout(r, 500));

// Get tower position and the path cells
const layout = await page.evaluate(() => {
  const g = window.__game;
  const t = g.towers[0];
  return {
    tower: t ? { pos: [t.pos.x, t.pos.y, t.pos.z], range: t.range, damage: t.damage, kind: t.kind, fireRate: t.fireRate } : null,
    padMeshesLen: g["padMeshes"]?.length,
    pad0: g["padMeshes"]?.[0]?.position ? [g["padMeshes"][0].position.x, g["padMeshes"][0].position.y, g["padMeshes"][0].position.z] : null,
  };
});
console.log("Layout:", JSON.stringify(layout, null, 2));

// Start wave and sample state every second for 12s
await page.click("#btn-start");
for (let s = 1; s <= 12; s++) {
  await new Promise(r => setTimeout(r, 1000));
  const st = await page.evaluate(() => {
    const g = window.__game;
    const t = g.towers[0];
    const towerPos = t?.pos;
    const enemies = g.enemies.filter(e => e.alive).slice(0, 4).map(e => ({
      pos: [Math.round(e.pos.x*10)/10, Math.round(e.pos.z*10)/10],
      hp: Math.round(e.hp), maxHp: e.maxHp, seg: e.segIdx, segT: Math.round(e.segT*100)/100,
      distToTower: towerPos ? Math.round(e.pos.distanceTo(towerPos)*10)/10 : null,
    }));
    return {
      phase: g.phase, lives: g.lives, credits: g.credits, score: g.score,
      enemies: g.enemies.length, towers: g.towers.length, projectiles: g.projectiles.length,
      sampleEnemies: enemies,
    };
  });
  console.log(`t=${s}s`, JSON.stringify(st));
}

console.log("\nErrors:", errors.length ? errors : "(none)");
await browser.close();
