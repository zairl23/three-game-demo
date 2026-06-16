// Procedural mesh factories for towers, enemies, projectiles, and effects.
// Each returns a THREE.Group/Mesh with userData hooks for animation.

import * as THREE from "three";
import { TowerKind, EnemyKind } from "./config";
import { World } from "./world";

// ===== Towers =====

export function buildTowerMesh(kind: TowerKind, tier: number, world: World): THREE.Group {
  const g = new THREE.Group();
  const M = world.materials;

  // Common base platform
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.5, 16), M.metalDark);
  base.position.y = 0.25;
  g.add(base);
  // Glowing base ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: kind === "rail" ? 0xff3bd1 : kind === "tesla" ? 0xb975ff : kind === "missile" ? 0xffcf5c : 0x38f0ff,
    transparent: true, opacity: 0.7,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.06, 8, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.5;
  g.add(ring);

  // Pivot (rotating turret head parent)
  const pivot = new THREE.Group();
  pivot.position.y = 0.5;
  g.add(pivot);
  g.userData.pivot = pivot;
  g.userData.ring = ring;

  if (kind === "pulse") {
    // Twin barrels
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.4), M.metalMid);
    housing.position.y = 0.5;
    pivot.add(housing);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x0a1838, emissive: 0x38f0ff, emissiveIntensity: 2.6 + tier * 0.4, metalness: 0.3, roughness: 0.4,
    });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), coreMat);
    core.position.y = 0.85;
    pivot.add(core);
    g.userData.core = core;
    for (const sgn of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.3, 12), M.metalLight);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(sgn * 0.45, 0.55, 0.75);
      pivot.add(barrel);
      // Muzzle glow
      const muzzle = new THREE.Mesh(
        new THREE.CircleGeometry(0.18, 12),
        new THREE.MeshBasicMaterial({ color: 0x38f0ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
      );
      muzzle.position.set(sgn * 0.45, 0.55, 1.4);
      muzzle.rotation.y = 0;
      pivot.add(muzzle);
    }
  } else if (kind === "rail") {
    // Long single rail
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 1.4), M.metalMid);
    housing.position.y = 0.5;
    pivot.add(housing);
    // Capacitor coils along barrel
    for (let i = 0; i < 4; i++) {
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.06, 8, 18),
        new THREE.MeshStandardMaterial({
          color: 0x1a0a2a, emissive: 0xff3bd1, emissiveIntensity: 2.0 + tier * 0.5, metalness: 0.3, roughness: 0.4,
        }),
      );
      coil.rotation.y = Math.PI / 2;
      coil.position.set(0, 0.55, 0.4 + i * 0.32);
      pivot.add(coil);
    }
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 2.0), M.metalDark);
    barrel.position.set(0, 0.55, 1.2);
    pivot.add(barrel);
    // Muzzle
    const muzzle = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xff3bd1 }),
    );
    muzzle.position.set(0, 0.55, 2.2);
    pivot.add(muzzle);
    g.userData.muzzle = muzzle;
  } else if (kind === "tesla") {
    // Tesla coil — stacked rings + sphere top
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 1.2, 10), M.metalDark);
    stand.position.y = 1.1;
    pivot.add(stand);
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(0.55 - i * 0.08, 0.06, 8, 24),
        new THREE.MeshStandardMaterial({
          color: 0x0a0a22, emissive: 0xb975ff, emissiveIntensity: 2.0 + tier * 0.6, metalness: 0.4, roughness: 0.4,
        }),
      );
      r.rotation.x = Math.PI / 2;
      r.position.y = 0.7 + i * 0.4;
      pivot.add(r);
    }
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 20, 20),
      new THREE.MeshStandardMaterial({
        color: 0x14052a, emissive: 0xb975ff, emissiveIntensity: 3.0 + tier * 0.6, metalness: 0.2, roughness: 0.3,
      }),
    );
    orb.position.y = 2.05;
    pivot.add(orb);
    g.userData.orb = orb;
    // Field ring (animated)
    const field = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 0.78, 32),
      new THREE.MeshBasicMaterial({ color: 0xb975ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
    );
    field.rotation.x = -Math.PI / 2;
    field.position.y = 0.05;
    g.add(field);
    g.userData.field = field;
  } else if (kind === "missile") {
    // Cluster of missile tubes
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.2, 0.6, 12), M.metalMid);
    housing.position.y = 0.55;
    pivot.add(housing);
    const tubeMat = M.metalLight;
    const tubePositions: [number, number][] = [
      [0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45], [0, 0],
    ];
    for (const [x, z] of tubePositions) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.1, 10), tubeMat);
      tube.position.set(x, 0.95, z);
      pivot.add(tube);
      // Missile nose cone inside top
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.2, 0.3, 10),
        new THREE.MeshStandardMaterial({
          color: 0x2a1a05, emissive: 0xffcf5c, emissiveIntensity: 2.4 + tier * 0.4, metalness: 0.4, roughness: 0.4,
        }),
      );
      cone.position.set(x, 1.55, z);
      pivot.add(cone);
    }
  }

  // Tier indicator chevrons around the base
  for (let i = 0; i < tier; i++) {
    const chev = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.04),
      new THREE.MeshBasicMaterial({ color: ringMat.color }),
    );
    const a = (i / Math.max(1, tier)) * Math.PI * 2;
    chev.position.set(Math.cos(a) * 1.35, 0.55, Math.sin(a) * 1.35);
    chev.rotation.y = -a;
    g.add(chev);
  }

  return g;
}

// ===== Enemies =====

export function buildEnemyMesh(kind: EnemyKind): THREE.Group {
  const g = new THREE.Group();
  // Always add a wide soft glow halo so the unit reads at distance (amplified by bloom)
  const haloColor =
    kind === "drone" ? 0x38f0ff :
    kind === "walker" ? 0x5cff9c :
    kind === "tank" ? 0xff5060 :
    kind === "swarm" ? 0xffcf5c : 0xb975ff;
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(kind === "tank" ? 2.0 : 1.4, 14, 14),
    new THREE.MeshBasicMaterial({
      color: haloColor, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  halo.position.y = 1.0;
  g.add(halo);
  g.userData.halo = halo;
  if (kind === "drone") {
    // Floating orb with rotor ring
    const body = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.55, 1),
      new THREE.MeshStandardMaterial({
        color: 0x0a1226, emissive: 0x38f0ff, emissiveIntensity: 3.2, metalness: 0.7, roughness: 0.35,
      }),
    );
    body.position.y = 1.0;
    g.add(body);
    g.userData.body = body;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.05, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x38f0ff, transparent: true, opacity: 0.85 }),
    );
    ring.position.y = 1.0;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    g.userData.spin = ring;
  } else if (kind === "walker") {
    // Quadruped-ish: body + 4 legs + eye
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.5, 1.4),
      new THREE.MeshStandardMaterial({
        color: 0x0a1a14, emissive: 0x5cff9c, emissiveIntensity: 2.2, metalness: 0.8, roughness: 0.4,
      }),
    );
    body.position.y = 1.0;
    g.add(body);
    g.userData.body = body;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.9, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x1a2a22, metalness: 0.8, roughness: 0.5 }),
      );
      leg.position.set(sx * 0.4, 0.45, sz * 0.5);
      g.add(leg);
    }
    // Eye / scanner
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x5cff9c }),
    );
    eye.position.set(0, 1.0, 0.72);
    g.add(eye);
    g.userData.eye = eye;
  } else if (kind === "tank") {
    // Heavy treaded unit
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.8, 1.8),
      new THREE.MeshStandardMaterial({
        color: 0x2a0a10, emissive: 0xff5060, emissiveIntensity: 1.8, metalness: 0.85, roughness: 0.45,
      }),
    );
    body.position.y = 0.9;
    g.add(body);
    g.userData.body = body;
    // Turret
    const turret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.6, 0.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x3a1018, metalness: 0.85, roughness: 0.4 }),
    );
    turret.position.y = 1.5;
    g.add(turret);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 1.0, 8),
      new THREE.MeshStandardMaterial({ color: 0x444a55, metalness: 0.9, roughness: 0.4 }),
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 1.5, 0.6);
    g.add(barrel);
    // Treads
    for (const sx of [-1, 1]) {
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.6, 2.0),
        new THREE.MeshStandardMaterial({ color: 0x080608, metalness: 0.7, roughness: 0.7 }),
      );
      tread.position.set(sx * 0.95, 0.45, 0);
      g.add(tread);
    }
  } else if (kind === "swarm") {
    // Tiny seekers — small tetrahedra
    const body = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.35, 0),
      new THREE.MeshStandardMaterial({
        color: 0x2a1f08, emissive: 0xffcf5c, emissiveIntensity: 3.5, metalness: 0.6, roughness: 0.4,
      }),
    );
    body.position.y = 0.9;
    g.add(body);
    g.userData.body = body;
    g.userData.spin = body;
  } else if (kind === "phantom") {
    // Cloaked wraith — elongated cone with glowing core
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(0.6, 1.6, 12),
      new THREE.MeshStandardMaterial({
        color: 0x14052a, emissive: 0xb975ff, emissiveIntensity: 2.8, metalness: 0.3, roughness: 0.3,
        transparent: true, opacity: 0.78,
      }),
    );
    body.position.y = 1.0;
    body.rotation.x = Math.PI;
    g.add(body);
    g.userData.body = body;
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xb975ff }),
    );
    core.position.y = 0.6;
    g.add(core);
    g.userData.core = core;
  }
  return g;
}

// ===== Projectiles =====

export function buildProjectileMesh(color: number, kind: TowerKind): THREE.Group {
  const group = new THREE.Group();
  let geo: THREE.BufferGeometry;
  if (kind === "pulse") geo = new THREE.SphereGeometry(0.35, 12, 12);
  else if (kind === "rail") geo = new THREE.CapsuleGeometry(0.2, 1.1, 8, 12);
  else if (kind === "missile") geo = new THREE.ConeGeometry(0.28, 0.95, 10);
  else geo = new THREE.SphereGeometry(0.42, 10, 10);
  // Bright core
  const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
  group.add(core);
  // Soft halo for bloom-friendly visibility
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(kind === "rail" ? 0.5 : 0.65, 10, 10),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  group.add(halo);
  group.userData.core = core;
  group.userData.halo = halo;
  return group;
}
