import { Game } from "./Game";
import { TOWER_SPECS, TowerKind } from "./config";

const canvas = document.getElementById("game") as HTMLCanvasElement;
if (!canvas) throw new Error("Canvas not found");

const game = new Game(canvas);
game.fitCameraForAspect(window.innerWidth / window.innerHeight);
(window as any).__game = game;

// ===== DOM refs =====
const elLives = document.getElementById("lives")!;
const elCredits = document.getElementById("credits")!;
const elWave = document.getElementById("wave")!;
const elScore = document.getElementById("score")!;
const btnStart = document.getElementById("btn-start") as HTMLButtonElement;
const btnSpeed = document.getElementById("btn-speed") as HTMLButtonElement;
const btnPause = document.getElementById("btn-pause") as HTMLButtonElement;
const btnRestart = document.getElementById("btn-restart") as HTMLButtonElement;
const overlay = document.getElementById("overlay")!;
const overlayTitle = document.getElementById("overlay-title")!;
const overlayBody = document.getElementById("overlay-body")!;
const towerPanel = document.getElementById("tower-panel")!;
const tpName = document.getElementById("tp-name")!;
const tpTier = document.getElementById("tp-tier")!;
const tpDmg = document.getElementById("tp-dmg")!;
const tpRange = document.getElementById("tp-range")!;
const tpRate = document.getElementById("tp-rate")!;
const tpKills = document.getElementById("tp-kills")!;
const btnUpgrade = document.getElementById("btn-upgrade") as HTMLButtonElement;
const btnSell = document.getElementById("btn-sell") as HTMLButtonElement;
const toastEl = document.getElementById("toast")!;
const loadFailed = document.getElementById("load-failed")!;

if (!game) {
  loadFailed.hidden = false;
}

let toastTimer: number | undefined;
function showToast(msg: string, kind: "good" | "warn" | undefined = undefined) {
  toastEl.textContent = msg;
  toastEl.className = kind ?? "";
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 1600);
}

game.onToast = showToast;

game.onState = (s) => {
  elLives.textContent = String(s.lives);
  elCredits.textContent = String(s.credits);
  elWave.textContent = `${s.wave} / ${s.totalWaves}`;
  elScore.textContent = String(s.score);

  if (s.phase === "lost") {
    overlay.classList.remove("win");
    overlayTitle.textContent = "SYSTEM FAILURE";
    overlayBody.textContent = `Final score ${s.score}. The core was breached.`;
    overlay.hidden = false;
    btnStart.disabled = true;
  } else if (s.phase === "won") {
    overlay.classList.add("win");
    overlayTitle.textContent = "CITADEL SECURED";
    overlayBody.textContent = `Final score ${s.score}. All waves repelled.`;
    overlay.hidden = false;
    btnStart.disabled = true;
  } else {
    overlay.hidden = true;
    btnStart.disabled = false;
    if (s.phase === "wave") {
      btnStart.textContent = `WAVE ${s.wave} ACTIVE`;
      btnStart.disabled = true;
    } else {
      btnStart.textContent = s.wave === 0 ? "START WAVE 1" : `START WAVE ${s.wave + 1}`;
    }
  }
};

game.onTowerSelected = (t) => {
  if (!t) {
    towerPanel.hidden = true;
    return;
  }
  towerPanel.hidden = false;
  const spec = TOWER_SPECS[t.kind];
  tpName.textContent = spec.name.toUpperCase();
  tpTier.textContent = ["I", "II", "III"][t.tier - 1] ?? "?";
  tpDmg.textContent = t.damage.toFixed(0);
  tpRange.textContent = t.range.toFixed(1);
  tpRate.textContent = `${t.fireRate.toFixed(2)}/s`;
  tpKills.textContent = String(t.kills);
  const upCost = Math.round(spec.cost * spec.upgradeCostMul * t.tier);
  btnUpgrade.textContent = t.tier >= 3 ? "MAX" : `UPGRADE ${upCost}¢`;
  btnUpgrade.disabled = t.tier >= 3;
  const refund = Math.round(t.spent * 0.7);
  btnSell.textContent = `SELL ${refund}¢`;
};

// ===== Wire controls =====
document.querySelectorAll<HTMLButtonElement>(".tower-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const kind = btn.getAttribute("data-tower") as TowerKind;
    if (game["selectedTowerKind"] === kind) {
      game.selectTowerKind(null);
    } else {
      game.selectTowerKind(kind);
    }
  });
});

btnStart.addEventListener("click", () => {
  game.startWave();
});

let speedIdx = 0;
const speeds = [1, 2, 3];
btnSpeed.addEventListener("click", () => {
  speedIdx = (speedIdx + 1) % speeds.length;
  const m = speeds[speedIdx];
  game.setSpeed(m);
  btnSpeed.textContent = `${m}×`;
  btnSpeed.classList.toggle("active", m > 1);
});

btnPause.addEventListener("click", () => {
  game.togglePause();
  btnPause.textContent = game.paused ? "▶" : "II";
  btnPause.classList.toggle("active", game.paused);
});

btnUpgrade.addEventListener("click", () => game.upgradeSelected());
btnSell.addEventListener("click", () => game.sellSelected());

btnRestart.addEventListener("click", () => {
  game.restart();
  speedIdx = 0;
  btnSpeed.textContent = "1×";
  btnSpeed.classList.remove("active");
  btnPause.textContent = "II";
  btnPause.classList.remove("active");
});

// Resize handling: adjust camera for portrait vs landscape
window.addEventListener("resize", () => {
  game.fitCameraForAspect(window.innerWidth / window.innerHeight);
});

// Keyboard shortcuts
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "1") game.selectTowerKind("pulse");
  else if (k === "2") game.selectTowerKind("rail");
  else if (k === "3") game.selectTowerKind("tesla");
  else if (k === "4") game.selectTowerKind("missile");
  else if (k === "escape") { game.selectTowerKind(null); game["selectTower"] ? null : null; }
  else if (k === " ") { e.preventDefault(); game.startWave(); }
  else if (k === "p") btnPause.click();
});

// First-tap unlocks audio on mobile
window.addEventListener("pointerdown", () => {
  game.setAudioEnabled(true);
}, { once: true });
