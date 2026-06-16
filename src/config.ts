// Game configuration: grid, path, tower types, enemy types, waves.

export const CELL = 4; // world units per grid cell
export const GRID = 16; // 16x16 grid

export type Vec2 = { x: number; z: number };

// Path waypoints in grid coordinates (cell centers). Enemies walk from start to end.
export const PATH_CELLS: Vec2[] = [
  { x: -1, z: 4 },   // spawn off-grid left
  { x: 2, z: 4 },
  { x: 2, z: 11 },
  { x: 6, z: 11 },
  { x: 6, z: 2 },
  { x: 10, z: 2 },
  { x: 10, z: 11 },
  { x: 13, z: 11 },
  { x: 13, z: 6 },
  { x: 16, z: 6 },   // exit off-grid right
];

// Build pad cells (must not overlap path cells).
export const BUILD_PAD_CELLS: Vec2[] = [
  { x: 0, z: 2 }, { x: 1, z: 2 }, { x: 2, z: 2 }, { x: 3, z: 2 },
  { x: 4, z: 2 }, { x: 5, z: 2 }, { x: 7, z: 2 }, { x: 8, z: 2 },
  { x: 9, z: 2 }, { x: 11, z: 2 }, { x: 12, z: 2 }, { x: 14, z: 2 }, { x: 15, z: 2 },

  { x: 0, z: 3 }, { x: 4, z: 3 }, { x: 5, z: 3 }, { x: 7, z: 3 },
  { x: 8, z: 3 }, { x: 11, z: 3 }, { x: 12, z: 3 }, { x: 14, z: 3 }, { x: 15, z: 3 },

  { x: 0, z: 4 }, { x: 4, z: 4 }, { x: 8, z: 4 }, { x: 12, z: 4 },

  { x: 0, z: 5 }, { x: 1, z: 5 }, { x: 4, z: 5 }, { x: 5, z: 5 },
  { x: 7, z: 5 }, { x: 8, z: 5 }, { x: 11, z: 5 }, { x: 12, z: 5 }, { x: 14, z: 5 }, { x: 15, z: 5 },

  { x: 0, z: 7 }, { x: 1, z: 7 }, { x: 2, z: 7 }, { x: 3, z: 7 }, { x: 4, z: 7 },
  { x: 7, z: 7 }, { x: 8, z: 7 }, { x: 9, z: 7 }, { x: 11, z: 7 }, { x: 12, z: 7 },
  { x: 14, z: 7 }, { x: 15, z: 7 },

  { x: 0, z: 9 }, { x: 4, z: 9 }, { x: 5, z: 9 }, { x: 7, z: 9 },
  { x: 8, z: 9 }, { x: 11, z: 9 }, { x: 12, z: 9 }, { x: 14, z: 9 }, { x: 15, z: 9 },

  { x: 0, z: 10 }, { x: 4, z: 10 }, { x: 8, z: 10 }, { x: 11, z: 10 }, { x: 12, z: 10 },

  { x: 0, z: 13 }, { x: 1, z: 13 }, { x: 2, z: 13 }, { x: 3, z: 13 },
  { x: 4, z: 13 }, { x: 5, z: 13 }, { x: 7, z: 13 }, { x: 8, z: 13 },
  { x: 9, z: 13 }, { x: 11, z: 13 }, { x: 12, z: 13 }, { x: 14, z: 13 }, { x: 15, z: 13 },

  { x: 0, z: 14 }, { x: 4, z: 14 }, { x: 5, z: 14 }, { x: 7, z: 14 },
  { x: 11, z: 14 }, { x: 14, z: 14 }, { x: 15, z: 14 },

  { x: 0, z: 15 }, { x: 1, z: 15 }, { x: 4, z: 15 }, { x: 5, z: 15 },
  { x: 7, z: 15 }, { x: 8, z: 15 }, { x: 9, z: 15 }, { x: 11, z: 15 },
  { x: 12, z: 15 }, { x: 14, z: 15 },
];

export type TowerKind = "pulse" | "rail" | "tesla" | "missile";

export interface TowerSpec {
  kind: TowerKind;
  name: string;
  cost: number;
  range: number;
  damage: number;
  fireRate: number;   // shots per second
  projectileSpeed: number;
  color: number;
  splash?: number;    // splash radius (world units)
  chain?: number;     // tesla chain count
  pierce?: number;    // rail pierce count
  upgradeCostMul: number; // multiplier for upgrade cost
  desc: string;
}

export const TOWER_SPECS: Record<TowerKind, TowerSpec> = {
  pulse: {
    kind: "pulse", name: "Pulse Cannon", cost: 50, range: 14, damage: 8,
    fireRate: 3.0, projectileSpeed: 36, color: 0x38f0ff, upgradeCostMul: 0.8,
    desc: "Rapid-fire energy bolts. Cheap and reliable.",
  },
  rail: {
    kind: "rail", name: "Railgun", cost: 120, range: 22, damage: 32,
    fireRate: 0.8, projectileSpeed: 90, color: 0xff3bd1, pierce: 2,
    upgradeCostMul: 1.1,
    desc: "Slow-charging piercing slug. Hits multiple targets.",
  },
  tesla: {
    kind: "tesla", name: "Tesla Coil", cost: 180, range: 12, damage: 14,
    fireRate: 1.4, projectileSpeed: 999, color: 0xb975ff, chain: 4,
    upgradeCostMul: 1.2,
    desc: "Chain lightning arcs between nearby enemies.",
  },
  missile: {
    kind: "missile", name: "Missile Pod", cost: 220, range: 20, damage: 26,
    fireRate: 0.9, projectileSpeed: 26, color: 0xffcf5c, splash: 5,
    upgradeCostMul: 1.3,
    desc: "Homing splash missiles. Excellent vs groups.",
  },
};

export type EnemyKind = "drone" | "walker" | "tank" | "swarm" | "phantom";

export interface EnemySpec {
  kind: EnemyKind;
  hp: number;
  speed: number;      // cells per second
  bounty: number;
  damage: number;     // lives removed on leak
  color: number;
  scale: number;
  armor?: number;     // flat damage reduction per hit
}

export const ENEMY_SPECS: Record<EnemyKind, EnemySpec> = {
  drone:   { kind: "drone",   hp: 40,  speed: 2.4, bounty: 8,  damage: 1, color: 0x38f0ff, scale: 1.0 },
  walker:  { kind: "walker",  hp: 90,  speed: 1.6, bounty: 14, damage: 1, color: 0x5cff9c, scale: 1.3, armor: 2 },
  tank:    { kind: "tank",    hp: 320, speed: 0.9, bounty: 36, damage: 3, color: 0xff5060, scale: 1.8, armor: 6 },
  swarm:   { kind: "swarm",   hp: 18,  speed: 3.0, bounty: 4,  damage: 1, color: 0xffcf5c, scale: 0.7 },
  phantom: { kind: "phantom", hp: 70,  speed: 2.0, bounty: 22, damage: 2, color: 0xb975ff, scale: 1.2, armor: 1 },
};

export interface WaveSpawn {
  kind: EnemyKind;
  count: number;
  interval: number; // seconds between spawns
  hpMul: number;
  speedMul: number;
}

export interface Wave {
  spawns: WaveSpawn[];
  reward: number; // bonus credits on wave clear
}

export const WAVES: Wave[] = [
  { reward: 40, spawns: [ { kind: "drone", count: 8, interval: 0.9, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 50, spawns: [ { kind: "drone", count: 10, interval: 0.7, hpMul: 1.1, speedMul: 1.0 },
                          { kind: "swarm", count: 6, interval: 0.4, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 60, spawns: [ { kind: "walker", count: 8, interval: 1.0, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 70, spawns: [ { kind: "drone", count: 14, interval: 0.5, hpMul: 1.2, speedMul: 1.05 },
                          { kind: "walker", count: 4, interval: 1.2, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 80, spawns: [ { kind: "phantom", count: 6, interval: 0.9, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 100, spawns: [ { kind: "walker", count: 10, interval: 0.8, hpMul: 1.15, speedMul: 1.05 },
                           { kind: "tank", count: 1, interval: 2.0, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 110, spawns: [ { kind: "swarm", count: 24, interval: 0.25, hpMul: 1.1, speedMul: 1.1 } ] },
  { reward: 130, spawns: [ { kind: "drone", count: 18, interval: 0.4, hpMul: 1.3, speedMul: 1.1 },
                           { kind: "phantom", count: 6, interval: 0.8, hpMul: 1.1, speedMul: 1.05 } ] },
  { reward: 150, spawns: [ { kind: "walker", count: 12, interval: 0.7, hpMul: 1.25, speedMul: 1.1 },
                           { kind: "tank", count: 2, interval: 2.5, hpMul: 1.0, speedMul: 1.0 } ] },
  { reward: 180, spawns: [ { kind: "phantom", count: 12, interval: 0.6, hpMul: 1.2, speedMul: 1.15 } ] },
  { reward: 220, spawns: [ { kind: "tank", count: 4, interval: 1.8, hpMul: 1.2, speedMul: 1.05 },
                           { kind: "walker", count: 14, interval: 0.5, hpMul: 1.3, speedMul: 1.1 } ] },
  { reward: 400, spawns: [ { kind: "tank", count: 8, interval: 1.2, hpMul: 1.4, speedMul: 1.1 },
                           { kind: "phantom", count: 14, interval: 0.45, hpMul: 1.3, speedMul: 1.15 },
                           { kind: "swarm", count: 30, interval: 0.2, hpMul: 1.2, speedMul: 1.2 } ] },
];

// Convert grid (x,z) to world coordinates centered around grid origin.
export function gridToWorld(x: number, z: number): { x: number; z: number } {
  const half = (GRID - 1) / 2;
  return { x: (x - half) * CELL, z: (z - half) * CELL };
}

// World-space path points (cell-aligned).
export const PATH_WORLD: { x: number; z: number }[] = PATH_CELLS.map(p => gridToWorld(p.x, p.z));
