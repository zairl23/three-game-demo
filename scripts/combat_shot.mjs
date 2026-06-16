import puppeteer from "puppeteer-core";

const URL = process.env.URL || "http://localhost:5188/";

async function shoot(viewport, file) {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox","--disable-setuid-sandbox","--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist","--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await new Promise(r => setTimeout(r, 2500));

  // Build 5 towers across path
  const padIdxs = [0, 4, 8, 12, 16];
  for (const [i, idx] of padIdxs.entries()) {
    const kind = ["pulse","pulse","rail","tesla","missile"][i];
    await page.evaluate((idx, kind) => {
      const g = window.__game;
      g.selectTowerKind(kind);
      const pad = g["padMeshes"][idx];
      if (!pad) return;
      const c = document.getElementById("game");
      const rect = c.getBoundingClientRect();
      const v = pad.position.clone();
      v.project(g["camera"]);
      const x = (v.x * 0.5 + 0.5) * rect.width + rect.left;
      const y = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
      c.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
      c.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, bubbles: true }));
    }, idx, kind);
    await new Promise(r => setTimeout(r, 200));
  }

  // Start wave
  await page.click("#btn-start");
  await new Promise(r => setTimeout(r, 6000)); // mid-combat

  await page.screenshot({ path: file });
  const st = await page.evaluate(() => {
    const g = window.__game;
    const r = g.renderer?.info?.render;
    return {
      phase: g.phase, lives: g.lives, credits: g.credits, score: g.score,
      enemies: g.enemies.length, towers: g.towers.length, projectiles: g.projectiles.length,
      renderer: r ? { calls: r.calls, triangles: r.triangles, lines: r.lines, points: r.points } : null,
      mem: g.renderer?.info?.memory,
    };
  });
  console.log(file, JSON.stringify(st));
  await browser.close();
}

await shoot({ width: 1280, height: 800, deviceScaleFactor: 1 }, "/tmp/combat_desktop.png");
await shoot({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, "/tmp/combat_mobile.png");
