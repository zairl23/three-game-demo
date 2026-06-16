// Main game class: scene, camera, renderer, gameplay loop, input, state.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

import {
  CELL, GRID, PATH_WORLD, PATH_CELLS, BUILD_PAD_CELLS,
  gridToWorld, TOWER_SPECS, ENEMY_SPECS, WAVES,
  TowerKind, EnemyKind, Wave,
} from "./config";
import { buildWorld, World, makePad } from "./world";
import { buildTowerMesh, buildEnemyMesh, buildProjectileMesh } from "./entities";
import { AudioEngine } from "./audio";

interface Tower {
  kind: TowerKind;
  tier: number;       // 1..3
  pos: THREE.Vector3;
  group: THREE.Group;
  pivot: THREE.Group;
  range: number;
  damage: number;
  fireRate: number;
  cooldown: number;
  kills: number;
  spent: number;      // total invested (for sell)
  cellIdx: number;    // pad index
}

interface Enemy {
  kind: EnemyKind;
  group: THREE.Group;
  pos: THREE.Vector3;
  hp: number;
  maxHp: number;
  speed: number;
  segIdx: number;     // current segment index along PATH_WORLD
  segT: number;       // 0..1 along current segment
  bounty: number;
  damage: number;
  armor: number;
  alive: boolean;
  flashT: number;
  scale: number;
}

interface Projectile {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: Enemy | null;
  damage: number;
  speed: number;
  splash: number;
  pierce: number;
  color: number;
  kind: TowerKind;
  life: number;
  trail?: THREE.Points;
}

interface ParticleBurst {
  points: THREE.Points;
  life: number;
  maxLife: number;
  vel: Float32Array;
}

interface TeslaArc {
  line: THREE.Line;
  life: number;
}

export type GamePhase = "ready" | "wave" | "won" | "lost";

export class Game {
  // Three core
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private clock = new THREE.Clock();
  private raf = 0;

  // World
  private world!: World;
  private pathShader!: any;
  private floorShader!: any;

  // Game state
  phase: GamePhase = "ready";
  private credits = 250;
  private lives = 20;
  private score = 0;
  private waveIdx = -1;
  private speed = 1;
  paused = false;

  private towers: Tower[] = [];
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private bursts: ParticleBurst[] = [];
  private arcs: TeslaArc[] = [];

  private activeWave: Wave | null = null;
  private spawnQueue: { kind: EnemyKind; at: number; hpMul: number; speedMul: number }[] = [];
  private waveClock = 0;
  private waveSpawnedCount = 0;
  private waveTotalCount = 0;

  // Input
  private selectedTowerKind: TowerKind | null = null;
  private selectedTower: Tower | null = null;
  private hoverPad: THREE.Mesh | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private rangeIndicator!: THREE.Mesh;
  private padMeshes: THREE.Mesh[] = [];
  private padCellIndex = new Map<THREE.Mesh, number>();

  // Callbacks to UI
  public onState: (s: {
    credits: number; lives: number; wave: number; totalWaves: number; score: number;
    phase: GamePhase;
  }) => void = () => {};
  public onTowerSelected: (t: Tower | null) => void = () => {};
  public onToast: (msg: string, kind?: "good" | "warn") => void = () => {};

  // Audio
  private audio = new AudioEngine();

  // Canvas
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.init();
  }

  private init() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas, antialias: true, alpha: false, powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040814);

    // Camera — angled top-down
    const aspect = w / h;
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.5, 400);
    this.camera.position.set(0, 62, 58);
    this.camera.lookAt(0, 0, 0);

    // Lights
    const hemi = new THREE.HemisphereLight(0x4488ff, 0x0a0a18, 0.6);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xbfe0ff, 1.0);
    key.position.set(20, 40, 20);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xff3bd1, 0.35);
    fill.position.set(-20, 20, -20);
    this.scene.add(fill);
    const rim = new THREE.PointLight(0x38f0ff, 0.6, 200);
    rim.position.set(0, 30, 0);
    this.scene.add(rim);

    // World
    this.world = buildWorld(this.scene);
    this.pathShader = this.world.group.userData.pathShader;
    this.floorShader = (this.world.group.children[0] as any).userData.shader;

    // Pads
    this.buildPads();

    // Range indicator (hidden initially)
    this.rangeIndicator = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.08, 64),
      new THREE.MeshBasicMaterial({ color: 0x38f0ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    this.rangeIndicator.rotation.x = -Math.PI / 2;
    this.rangeIndicator.visible = false;
    this.scene.add(this.rangeIndicator);

    // Post-processing
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.9, 0.6, 0.25);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    // Input
    this.bindInput();
    window.addEventListener("resize", this.onResize);

    this.emitState();
    this.loop();
  }

  // ===== Public API for UI =====

  selectTowerKind(kind: TowerKind | null) {
    this.selectedTowerKind = kind;
    // Deselect tower if any
    if (kind && this.selectedTower) this.selectTower(null);
    document.querySelectorAll(".tower-btn").forEach(el => {
      el.classList.toggle("active", el.getAttribute("data-tower") === kind);
    });
  }

  startWave() {
    if (this.phase !== "ready" && this.phase !== "wave") return;
    if (this.phase === "wave" && this.enemies.length > 0) return;
    if (this.waveIdx >= WAVES.length - 1) return;
    this.waveIdx++;
    this.phase = "wave";
    const wave = WAVES[this.waveIdx];
    this.activeWave = wave;
    this.spawnQueue = [];
    let t = 0;
    for (const s of wave.spawns) {
      for (let i = 0; i < s.count; i++) {
        this.spawnQueue.push({ kind: s.kind, at: t, hpMul: s.hpMul, speedMul: s.speedMul });
        t += s.interval;
      }
    }
    this.waveTotalCount = this.spawnQueue.length;
    this.waveSpawnedCount = 0;
    this.waveClock = 0;
    this.audio.resume();
    this.audio.startAmbient();
    this.audio.waveStart();
    this.onToast(`WAVE ${this.waveIdx + 1} INCOMING`, "warn");
    this.emitState();
  }

  upgradeSelected() {
    if (!this.selectedTower) return;
    const t = this.selectedTower;
    if (t.tier >= 3) { this.onToast("MAX TIER", "warn"); this.audio.error(); return; }
    const cost = Math.round(TOWER_SPECS[t.kind].cost * TOWER_SPECS[t.kind].upgradeCostMul * t.tier);
    if (this.credits < cost) { this.onToast("INSUFFICIENT CREDITS", "warn"); this.audio.error(); return; }
    this.credits -= cost;
    t.spent += cost;
    t.tier++;
    // Rebuild mesh
    const wasPos = t.group.position.clone();
    const wasRot = t.pivot.rotation.y;
    this.scene.remove(t.group);
    disposeGroup(t.group);
    const g = buildTowerMesh(t.kind, t.tier, this.world);
    g.position.copy(wasPos);
    this.scene.add(g);
    t.group = g;
    t.pivot = (g.userData as any).pivot;
    t.pivot.rotation.y = wasRot;
    // Scale stats
    const spec = TOWER_SPECS[t.kind];
    t.damage = spec.damage * (1 + (t.tier - 1) * 0.6);
    t.range = spec.range * (1 + (t.tier - 1) * 0.15);
    t.fireRate = spec.fireRate * (1 + (t.tier - 1) * 0.25);
    this.audio.upgrade();
    this.onToast("UPGRADED", "good");
    this.onTowerSelected(t);
    this.emitState();
  }

  sellSelected() {
    if (!this.selectedTower) return;
    const t = this.selectedTower;
    const refund = Math.round(t.spent * 0.7);
    this.credits += refund;
    this.scene.remove(t.group);
    disposeGroup(t.group);
    const idx = this.towers.indexOf(t);
    if (idx >= 0) this.towers.splice(idx, 1);
    // Reactivate pad
    const pad = this.padMeshes[t.cellIdx];
    pad.visible = true;
    (pad.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.6;
    this.selectTower(null);
    this.audio.sell();
    this.onToast(`REFUND +${refund}¢`, "good");
    this.emitState();
  }

  setSpeed(mult: number) { this.speed = mult; }
  togglePause() { this.paused = !this.paused; }

  restart() {
    // Remove all towers, enemies, projectiles, bursts
    for (const t of this.towers) { this.scene.remove(t.group); disposeGroup(t.group); }
    for (const e of this.enemies) { this.scene.remove(e.group); disposeGroup(e.group); }
    for (const p of this.projectiles) { this.scene.remove(p.mesh); disposeGroup(p.mesh); }
    for (const b of this.bursts) { this.scene.remove(b.points); b.points.geometry.dispose(); }
    for (const a of this.arcs) { this.scene.remove(a.line); a.line.geometry.dispose(); }
    this.towers = []; this.enemies = []; this.projectiles = []; this.bursts = []; this.arcs = [];
    // Restore pads
    this.padMeshes.forEach(p => { p.visible = true; (p.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.6; });
    this.credits = 250; this.lives = 20; this.score = 0;
    this.waveIdx = -1; this.phase = "ready";
    this.activeWave = null; this.spawnQueue = [];
    this.selectTower(null);
    this.selectedTowerKind = null;
    document.querySelectorAll(".tower-btn").forEach(el => el.classList.remove("active"));
    this.emitState();
  }

  setAudioEnabled(v: boolean) { this.audio.setEnabled(v); }

  // ===== Internal =====

  private buildPads() {
    BUILD_PAD_CELLS.forEach((c, i) => {
      const pad = makePad();
      const w = gridToWorld(c.x, c.z);
      pad.position.set(w.x, 0, w.z);
      pad.userData.idx = i;
      pad.userData.occupied = false;
      this.world.padGroup.add(pad);
      this.padMeshes.push(pad);
      this.padCellIndex.set(pad, i);
    });
  }

  private bindInput() {
    const c = this.canvas;
    c.addEventListener("pointermove", this.onPointerMove);
    c.addEventListener("pointerdown", this.onPointerDown);
  }

  private onPointerMove = (ev: PointerEvent) => {
    this.updatePointer(ev);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.padMeshes, false)[0];
    if (hit && this.selectedTowerKind && !(hit.object as any).userData.occupied) {
      this.hoverPad = hit.object as THREE.Mesh;
      const spec = TOWER_SPECS[this.selectedTowerKind];
      this.rangeIndicator.position.copy(this.hoverPad.position).setY(0.05);
      this.rangeIndicator.scale.setScalar(spec.range);
      this.rangeIndicator.visible = true;
      (this.hoverPad.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.4;
    } else {
      if (this.hoverPad && !(this.hoverPad as any).userData.occupied) {
        (this.hoverPad.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.6;
      }
      this.hoverPad = null;
      this.rangeIndicator.visible = false;
    }
  };

  private onPointerDown = (ev: PointerEvent) => {
    this.updatePointer(ev);
    this.audio.resume();
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 1. Try clicking a tower (select)
    const towerHit = this.raycaster.intersectObjects(
      this.towers.map(t => t.group), true,
    )[0];
    if (towerHit) {
      const tower = this.towers.find(t => t.group === towerHit.object || t.group === (towerHit.object as any).parent
        || isDescendant(t.group, towerHit.object));
      if (tower) { this.selectTower(tower); return; }
    }

    // 2. Try clicking a pad (build)
    const padHit = this.raycaster.intersectObjects(this.padMeshes, false)[0];
    if (padHit && this.selectedTowerKind) {
      const pad = padHit.object as THREE.Mesh;
      if ((pad as any).userData.occupied) { this.audio.error(); return; }
      this.tryBuild(pad);
      return;
    }

    // 3. Click elsewhere deselects
    this.selectTower(null);
  };

  private tryBuild(pad: THREE.Mesh) {
    const kind = this.selectedTowerKind!;
    const spec = TOWER_SPECS[kind];
    if (this.credits < spec.cost) {
      this.onToast("INSUFFICIENT CREDITS", "warn");
      this.audio.error();
      return;
    }
    this.credits -= spec.cost;
    const idx = (pad as any).userData.idx;
    const w = gridToWorld(BUILD_PAD_CELLS[idx].x, BUILD_PAD_CELLS[idx].z);
    const pos = new THREE.Vector3(w.x, 0, w.z);
    const group = buildTowerMesh(kind, 1, this.world);
    group.position.copy(pos);
    group.position.y = 0;
    this.scene.add(group);
    const tower: Tower = {
      kind, tier: 1, pos, group,
      pivot: (group.userData as any).pivot,
      range: spec.range, damage: spec.damage,
      fireRate: spec.fireRate, cooldown: 0,
      kills: 0, spent: spec.cost, cellIdx: idx,
    };
    this.towers.push(tower);
    (pad as any).userData.occupied = true;
    pad.visible = false; // hide pad; tower base covers it
    this.audio.place();
    // Spawn build flash
    this.spawnBurst(pos.clone().setY(0.5), 0x38f0ff, 18, 0.6);
    this.emitState();
  }

  private selectTower(t: Tower | null) {
    this.selectedTower = t;
    this.onTowerSelected(t);
    if (t) {
      this.rangeIndicator.position.copy(t.pos).setY(0.05);
      this.rangeIndicator.scale.setScalar(t.range);
      this.rangeIndicator.visible = true;
      this.rangeIndicator.material = new THREE.MeshBasicMaterial({
        color: 0xff3bd1, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
      });
      // Keep selected kind cleared so build menu isn't confused
      this.selectedTowerKind = null;
      document.querySelectorAll(".tower-btn").forEach(el => el.classList.remove("active"));
    } else {
      this.rangeIndicator.visible = false;
    }
  }

  private updatePointer(ev: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private spawnEnemy(kind: EnemyKind, hpMul: number, speedMul: number) {
    const spec = ENEMY_SPECS[kind];
    const group = buildEnemyMesh(kind);
    group.scale.setScalar(spec.scale);
    const start = PATH_WORLD[0];
    const pos = new THREE.Vector3(start.x, 0, start.z);
    group.position.copy(pos);
    this.scene.add(group);
    const e: Enemy = {
      kind, group, pos,
      hp: spec.hp * hpMul, maxHp: spec.hp * hpMul,
      speed: spec.speed * speedMul,
      segIdx: 0, segT: 0,
      bounty: spec.bounty, damage: spec.damage,
      armor: spec.armor ?? 0,
      alive: true, flashT: 0, scale: spec.scale,
    };
    this.enemies.push(e);
  }

  private spawnBurst(pos: THREE.Vector3, color: number, count: number, spread: number) {
    const positions = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 1.6 - 0.6);
      const sp = spread * (0.4 + Math.random() * 0.8);
      vel[i * 3] = Math.sin(phi) * Math.cos(theta) * sp;
      vel[i * 3 + 1] = Math.cos(phi) * sp;
      vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * sp;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color, size: 0.35, transparent: true, opacity: 1.0, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.bursts.push({ points, life: 0, maxLife: 0.5 + Math.random() * 0.3, vel });
  }

  private spawnArc(from: THREE.Vector3, to: THREE.Vector3, color: number) {
    const segs = 8;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = from.clone().lerp(to, t);
      // Jagged offset
      const j = (Math.random() - 0.5) * 0.5 * (1 - Math.abs(t - 0.5) * 2);
      p.x += j; p.y += Math.abs(j) * 0.5 + 0.2; p.z += j;
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.arcs.push({ line, life: 0.18 });
  }

  private fireProjectile(tower: Tower, target: Enemy) {
    const spec = TOWER_SPECS[tower.kind];
    const origin = tower.pos.clone().setY(1.4);
    const dir = target.pos.clone().setY(1.0).sub(origin).normalize();
    // For tesla, instant arc — handle separately
    if (tower.kind === "tesla") {
      this.audio.shootTesla();
      // Chain through enemies
      let current = target;
      const chain = spec.chain ?? 3;
      const damaged = new Set<Enemy>();
      const fromPos = (tower.group.userData.orb?.getWorldPosition(new THREE.Vector3())) ?? origin.clone().setY(2.2);
      let from = fromPos;
      for (let i = 0; i < chain && current; i++) {
        if (damaged.has(current)) break;
        damaged.add(current);
        const to = current.pos.clone().setY(1.0);
        this.spawnArc(from, to, 0xb975ff);
        this.damageEnemy(current, tower.damage, tower);
        from = to.clone();
        // Find next nearest within range
        let best: Enemy | null = null;
        let bestD = 6 * 6;
        for (const e of this.enemies) {
          if (!e.alive || damaged.has(e)) continue;
          const d = e.pos.distanceToSquared(current.pos);
          if (d < bestD) { bestD = d; best = e; }
        }
        current = best!;
      }
      // Visual orb pulse handled in animation
      return;
    }

    const color = spec.color;
    const mesh = buildProjectileMesh(color, tower.kind);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const speed = spec.projectileSpeed;
    const vel = dir.multiplyScalar(speed);
    const proj: Projectile = {
      mesh, pos: origin.clone(), vel,
      target, damage: tower.damage, speed,
      splash: spec.splash ?? 0, pierce: spec.pierce ?? 0,
      color, kind: tower.kind, life: 2.5,
    };
    this.projectiles.push(proj);

    if (tower.kind === "pulse") this.audio.shootPulse();
    else if (tower.kind === "rail") this.audio.shootRail();
    else if (tower.kind === "missile") this.audio.shootMissile();
  }

  private damageEnemy(e: Enemy, dmg: number, source?: Tower) {
    const reduced = Math.max(1, dmg - e.armor);
    e.hp -= reduced;
    e.flashT = 0.12;
    if (e.hp <= 0 && e.alive) {
      e.alive = false;
      this.credits += e.bounty;
      this.score += e.bounty * 10;
      this.spawnBurst(e.pos.clone().setY(0.8), (ENEMY_SPECS[e.kind].color), 22, 1.2);
      this.audio.explosion();
      if (source) source.kills++;
      this.emitState();
    } else if (e.alive) {
      this.audio.hit();
    }
  }

  private emitState() {
    this.onState({
      credits: this.credits, lives: this.lives,
      wave: this.waveIdx + 1, totalWaves: WAVES.length,
      score: this.score, phase: this.phase,
    });
    // Update build button availability
    document.querySelectorAll<THTMLElement>(".tower-btn").forEach(el => {
      const k = el.getAttribute("data-tower") as TowerKind;
      const spec = TOWER_SPECS[k];
      const btn = el as HTMLButtonElement;
      btn.disabled = this.credits < spec.cost;
    });
  }

  // ===== Main loop =====

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    let dt = this.clock.getDelta();
    if (this.paused) dt = 0;
    dt = Math.min(dt, 0.1) * this.speed;

    this.update(dt);
    this.composer.render();
  };

  private update(dt: number) {
    const t = this.clock.elapsedTime;

    // Shader animations
    if (this.pathShader) this.pathShader.uniforms.uTime.value = t;
    if (this.floorShader) this.floorShader.uniforms.uTime.value = t;

    // Skyline blinking
    const ring = this.world.group.userData.skyline as THREE.Group;
    if (ring) {
      ring.children.forEach(c => {
        if (c.userData.blink) {
          const phase = c.userData.blinkPhase as number;
          const mesh = c as THREE.Mesh;
          const m = mesh.material as THREE.MeshBasicMaterial;
          m.opacity = 0.4 + Math.sin(t * 2 + phase) * 0.5;
          m.transparent = true;
        }
      });
    }

    // Spawn from queue
    if (this.phase === "wave" && this.spawnQueue.length > 0) {
      this.waveClock += dt;
      while (this.spawnQueue.length > 0 && this.spawnQueue[0].at <= this.waveClock) {
        const s = this.spawnQueue.shift()!;
        this.spawnEnemy(s.kind, s.hpMul, s.speedMul);
        this.waveSpawnedCount++;
      }
    }

    // Update enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      // Advance along path
      const cur = PATH_WORLD[e.segIdx];
      const nxt = PATH_WORLD[e.segIdx + 1];
      if (!nxt) {
        // Reached end — leak
        this.lives -= e.damage;
        e.alive = false;
        this.audio.leak();
        this.onToast(`CORE BREACH -${e.damage}`, "warn");
        this.spawnBurst(new THREE.Vector3(PATH_WORLD[PATH_WORLD.length - 1].x, 1, PATH_WORLD[PATH_WORLD.length - 1].z), 0xff5060, 18, 1.5);
        this.emitState();
        continue;
      }
      const segLen = Math.hypot(nxt.x - cur.x, nxt.z - cur.z);
      const travel = e.speed * CELL * dt;
      e.segT += travel / segLen;
      while (e.segT >= 1 && e.alive) {
        e.segT -= 1;
        e.segIdx++;
        const nn = PATH_WORLD[e.segIdx + 1];
        if (!nn) {
          // Will leak next frame
          break;
        }
      }
      const a = PATH_WORLD[e.segIdx] || cur;
      const b = PATH_WORLD[e.segIdx + 1] || a;
      e.pos.set(
        a.x + (b.x - a.x) * e.segT,
        0,
        a.z + (b.z - a.z) * e.segT,
      );
      // Face direction of motion
      const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
      if (dir.lengthSq() > 0.0001) {
        const angle = Math.atan2(dir.x, dir.z);
        e.group.rotation.y = angle;
      }
      e.group.position.copy(e.pos);
      // Flash white when hit
      if (e.flashT > 0) {
        e.flashT -= dt;
        e.group.traverse(o => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m: any) => {
              if (m.emissive) m.emissiveIntensity = 6;
            });
          }
        });
      } else {
        // Restore emissive — approx by scaling via stored spec color
        const spec = ENEMY_SPECS[e.kind];
        e.group.traverse(o => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m: any) => {
              if (m.emissive && m.userData?.baseEmissive === undefined) {
                m.userData = m.userData || {};
                m.userData.baseEmissive = m.emissiveIntensity ?? 1;
              }
              if (m.emissive && m.userData?.baseEmissive !== undefined) {
                m.emissiveIntensity = m.userData.baseEmissive;
              }
            });
          }
        });
        void spec;
      }
      // Animate
      const body = (e.group.userData as any).body;
      const spin = (e.group.userData as any).spin;
      if (spin) spin.rotation.y += dt * 4;
      if (e.kind === "drone") {
        body.position.y = 1.0 + Math.sin(t * 4 + e.pos.x) * 0.1;
      } else if (e.kind === "walker") {
        body.position.y = 1.0 + Math.sin(t * 6) * 0.04;
      } else if (e.kind === "swarm") {
        body.position.y = 0.9 + Math.sin(t * 8 + e.pos.x * 2) * 0.18;
        body.rotation.x = Math.sin(t * 6) * 0.3;
      } else if (e.kind === "phantom") {
        body.rotation.y += dt * 1.5;
      }
    }

    // Remove dead enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.scene.remove(e.group);
        disposeGroup(e.group);
        this.enemies.splice(i, 1);
      }
    }

    // Tower targeting & firing
    for (const tower of this.towers) {
      tower.cooldown -= dt;
      // Find target (first enemy in range along path progress)
      let best: Enemy | null = null;
      let bestProgress = -1;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = tower.pos.distanceTo(e.pos);
        if (d > tower.range) continue;
        const progress = e.segIdx + e.segT;
        if (progress > bestProgress) {
          bestProgress = progress;
          best = e;
        }
      }
      if (best) {
        // Aim pivot at enemy
        const dx = best.pos.x - tower.pos.x;
        const dz = best.pos.z - tower.pos.z;
        const targetAngle = Math.atan2(dx, dz);
        // Smooth rotate
        const cur = tower.pivot.rotation.y;
        let diff = targetAngle - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        tower.pivot.rotation.y += diff * Math.min(1, dt * 10);
        if (tower.cooldown <= 0) {
          this.fireProjectile(tower, best);
          tower.cooldown = 1 / tower.fireRate;
        }
      }
      // Animate tower bits
      if (tower.kind === "tesla") {
        const orb = (tower.group.userData as any).orb as THREE.Mesh;
        const field = (tower.group.userData as any).field as THREE.Mesh;
        if (orb) {
          const m = orb.material as THREE.MeshStandardMaterial;
          m.emissiveIntensity = 2.5 + Math.sin(t * 6) * 0.6 + (tower.cooldown < 0.1 ? 2 : 0);
        }
        if (field) {
          field.rotation.z += dt * 1.5;
          const fm = field.material as THREE.MeshBasicMaterial;
          fm.opacity = 0.3 + Math.sin(t * 3) * 0.15;
        }
      }
      if (tower.kind === "pulse") {
        const core = (tower.group.userData as any).core as THREE.Mesh;
        if (core) {
          const m = core.material as THREE.MeshStandardMaterial;
          m.emissiveIntensity = 2.4 + (tower.cooldown < 0.15 ? 2 : 0);
        }
      }
    }

    // Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.removeProjectile(i);
        continue;
      }
      // Homing for missile, otherwise straight + slight target-tracking
      if (p.target && p.target.alive) {
        const desired = p.target.pos.clone().setY(1.0).sub(p.pos).normalize();
        if (p.kind === "missile") {
          const cur = p.vel.clone().normalize();
          const newDir = cur.lerp(desired, Math.min(1, dt * 6)).normalize();
          p.vel.copy(newDir.multiplyScalar(p.speed));
        } else if (p.kind === "pulse") {
          // Slight tracking
          const cur = p.vel.clone().normalize();
          const newDir = cur.lerp(desired, Math.min(1, dt * 4)).normalize();
          p.vel.copy(newDir.multiplyScalar(p.speed));
        }
      }
      p.pos.add(p.vel.clone().multiplyScalar(dt));
      p.mesh.position.copy(p.pos);
      // Orient
      if (p.vel.lengthSq() > 0) {
        const look = p.pos.clone().add(p.vel);
        p.mesh.lookAt(look);
      }
      // Hit check (2D xz — towers/enemies operate on the ground plane)
      const hitR2 = (1.0 * 1.0) + 0.4; // generous base hit radius squared
      let hit = false;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = e.pos.x - p.pos.x;
        const dz = e.pos.z - p.pos.z;
        const r2 = (hitR2 + e.scale * e.scale);
        if (dx * dx + dz * dz < r2) {
          if (p.splash > 0) {
            // AoE — use 2D distance
            for (const e2 of this.enemies) {
              if (!e2.alive) continue;
              const ddx = e2.pos.x - p.pos.x;
              const ddz = e2.pos.z - p.pos.z;
              if (ddx * ddx + ddz * ddz < p.splash * p.splash) {
                this.damageEnemy(e2, p.damage, undefined);
              }
            }
            this.spawnBurst(p.pos.clone(), p.color, 20, p.splash);
            this.audio.explosion();
            hit = true;
            break;
          } else {
            this.damageEnemy(e, p.damage, undefined);
            this.spawnBurst(p.pos.clone(), p.color, 6, 0.5);
            if (p.pierce > 0) {
              p.pierce--;
            } else {
              hit = true;
              break;
            }
          }
        }
      }
      if (hit) {
        this.removeProjectile(i);
        continue;
      }
      // Out of bounds
      if (Math.abs(p.pos.x) > 60 || Math.abs(p.pos.z) > 60 || p.pos.y < 0 || p.pos.y > 30) {
        this.removeProjectile(i);
      }
    }

    // Bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life += dt;
      const arr = b.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let k = 0; k < arr.count; k++) {
        const idx = k * 3;
        arr.array[idx]     += b.vel[idx]     * dt;
        arr.array[idx + 1] += b.vel[idx + 1] * dt;
        arr.array[idx + 2] += b.vel[idx + 2] * dt;
        // gravity
        b.vel[idx + 1] -= dt * 4;
      }
      arr.needsUpdate = true;
      const m = b.points.material as THREE.PointsMaterial;
      m.opacity = Math.max(0, 1 - b.life / b.maxLife);
      m.size = 0.35 * (1 - b.life / b.maxLife * 0.5);
      if (b.life >= b.maxLife) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        this.bursts.splice(i, 1);
      }
    }

    // Tesla arcs
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life -= dt;
      const m = a.line.material as THREE.LineBasicMaterial;
      m.opacity = Math.max(0, a.life / 0.18);
      if (a.life <= 0) {
        this.scene.remove(a.line);
        a.line.geometry.dispose();
        (a.line.material as THREE.Material).dispose();
        this.arcs.splice(i, 1);
      }
    }

    // Wave clear / game over checks
    if (this.phase === "wave" && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      const wave = this.activeWave!;
      this.credits += wave.reward;
      this.audio.waveClear();
      this.onToast(`WAVE CLEAR +${wave.reward}¢`, "good");
      this.activeWave = null;
      if (this.waveIdx >= WAVES.length - 1) {
        this.phase = "won";
        this.audio.win();
      } else {
        this.phase = "ready";
      }
      this.emitState();
    }
    if (this.lives <= 0 && this.phase !== "lost") {
      this.lives = 0;
      this.phase = "lost";
      this.audio.lose();
      this.emitState();
    }
  }

  private removeProjectile(i: number) {
    const p = this.projectiles[i];
    this.scene.remove(p.mesh);
    disposeGroup(p.mesh);
    this.projectiles.splice(i, 1);
  }

  private onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
  };

  // Mobile camera fit
  fitCameraForAspect(aspect: number) {
    if (aspect < 1) {
      this.camera.position.set(0, 78, 70);
      this.camera.fov = 52;
    } else {
      this.camera.position.set(0, 62, 58);
      this.camera.fov = 45;
    }
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(0, 0, 0);
  }
}

type THTMLElement = HTMLElement;
function isDescendant(parent: THREE.Object3D, child: THREE.Object3D | null | undefined): boolean {
  let c = child;
  while (c) {
    if (c === parent) return true;
    c = c.parent;
  }
  return false;
}

function disposeGroup(g: THREE.Object3D) {
  g.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach(mat => mat.dispose());
    }
  });
}
