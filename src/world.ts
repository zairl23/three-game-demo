// Procedural world build: floor, grid, path, build pads, sky, distant skyline,
// shared materials, and reusable geometry factories.
// All visuals are authored procedurally (no external assets — see sourcing ledger).

import * as THREE from "three";
import { CELL, GRID, PATH_WORLD, gridToWorld } from "./config";

export interface World {
  group: THREE.Group;
  materials: {
    metalDark: THREE.MeshStandardMaterial;
    metalMid: THREE.MeshStandardMaterial;
    metalLight: THREE.MeshStandardMaterial;
    emissiveCyan: THREE.MeshStandardMaterial;
    emissiveMagenta: THREE.MeshStandardMaterial;
    glow: THREE.MeshBasicMaterial;
  };
  pads: THREE.Mesh[];
  padGroup: THREE.Group;
}

function makeNoiseTexture(size = 256, opacity = 0.5, hue: "tech" | "dust" = "tech"): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.random();
    if (hue === "tech") {
      // Mostly dark with sparse bright specs (circuit speckle)
      const spec = v > 0.97 ? 255 : 0;
      data[i * 4] = spec;
      data[i * 4 + 1] = spec;
      data[i * 4 + 2] = spec;
      data[i * 4 + 3] = v > 0.97 ? Math.floor(255 * opacity) : 0;
    } else {
      data[i * 4] = Math.floor(v * 60);
      data[i * 4 + 1] = Math.floor(v * 70);
      data[i * 4 + 2] = Math.floor(v * 90);
      data[i * 4 + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  return tex;
}

// Custom shader floor: dark base with animated scanlines and pulsing grid.
function makeFloorShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0x040814) },
      uColorB: { value: new THREE.Color(0x0a1838) },
      uGrid: { value: new THREE.Color(0x1d4d6e) },
      uPulse: { value: new THREE.Color(0x38f0ff) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying vec3 vWorld;
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform vec3 uGrid;
      uniform vec3 uPulse;

      void main() {
        // Base radial dark gradient
        float d = length(vWorld.xz) / 50.0;
        vec3 base = mix(uColorB, uColorA, smoothstep(0.0, 1.0, d));

        // Hex-ish grid lines
        vec2 g = vWorld.xz * 0.25;
        vec2 gf = abs(fract(g) - 0.5);
        float line = smoothstep(0.48, 0.5, max(gf.x, gf.y));
        base += uGrid * line * 0.4;

        // Secondary finer grid
        vec2 g2 = vWorld.xz * 1.0;
        vec2 gf2 = abs(fract(g2) - 0.5);
        float line2 = smoothstep(0.49, 0.5, max(gf2.x, gf2.y));
        base += uGrid * line2 * 0.12;

        // Scan sweep from north to south
        float sweep = sin(vWorld.z * 0.15 - uTime * 0.6) * 0.5 + 0.5;
        sweep = pow(sweep, 8.0);
        base += uPulse * sweep * 0.06;

        // Distant pulse rings from center
        float r = length(vWorld.xz);
        float ring = sin(r * 0.4 - uTime * 1.2) * 0.5 + 0.5;
        ring = pow(ring, 16.0) * smoothstep(60.0, 20.0, r);
        base += uPulse * ring * 0.18;

        gl_FragColor = vec4(base, 1.0);
      }
    `,
  });
}

export function buildWorld(scene: THREE.Scene): World {
  const group = new THREE.Group();
  scene.add(group);

  // Materials shared across towers/enemies/world
  const metalDark = new THREE.MeshStandardMaterial({
    color: 0x12182a, metalness: 0.85, roughness: 0.35,
  });
  const metalMid = new THREE.MeshStandardMaterial({
    color: 0x2a3552, metalness: 0.7, roughness: 0.45,
  });
  const metalLight = new THREE.MeshStandardMaterial({
    color: 0x4f6290, metalness: 0.6, roughness: 0.5,
  });
  const emissiveCyan = new THREE.MeshStandardMaterial({
    color: 0x0a1838, emissive: 0x38f0ff, emissiveIntensity: 2.4,
    metalness: 0.3, roughness: 0.4,
  });
  const emissiveMagenta = new THREE.MeshStandardMaterial({
    color: 0x1a0a2a, emissive: 0xff3bd1, emissiveIntensity: 2.6,
    metalness: 0.3, roughness: 0.4,
  });
  const glow = new THREE.MeshBasicMaterial({ color: 0x38f0ff, transparent: true, opacity: 0.9 });

  // Floor (custom shader)
  const floorSize = GRID * CELL + 80;
  const floorMat = makeFloorShader();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize, 1, 1),
    floorMat,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.userData.shader = floorMat;
  group.add(floor);

  // Path strip — emissive ribbon along path
  const pathGroup = new THREE.Group();
  group.add(pathGroup);
  buildPath(pathGroup, emissiveCyan, emissiveMagenta);

  // Build pads
  const padGroup = new THREE.Group();
  group.add(padGroup);
  const pads: THREE.Mesh[] = [];
  // (Pad list comes from Game via BUILD_PAD_CELLS — imported here to keep world cohesive)
  // We don't import BUILD_PAD_CELLS to avoid coupling; pads are created by Game.
  void pads;

  // Skybox / distant skyline
  buildSkyline(group);

  // Central spires / pillars for distant depth
  buildDistantPillars(group);

  scene.fog = new THREE.FogExp2(0x040814, 0.018);

  return {
    group,
    materials: { metalDark, metalMid, metalLight, emissiveCyan, emissiveMagenta, glow },
    pads: [],
    padGroup,
  };
}

function buildPath(parent: THREE.Group, cyan: THREE.MeshStandardMaterial, magenta: THREE.MeshStandardMaterial) {
  const width = CELL * 0.85;
  // Build a continuous ribbon by extruding along segments.
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  let idx = 0;
  let distAcc = 0;

  for (let i = 0; i < PATH_WORLD.length - 1; i++) {
    const a = PATH_WORLD[i];
    const b = PATH_WORLD[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const hw = width / 2;
    // 4 verts per segment quad (we don't merge seams; fine for this scale)
    const v0 = [a.x + nx * hw, 0.02, a.z + nz * hw];
    const v1 = [a.x - nx * hw, 0.02, a.z - nz * hw];
    const v2 = [b.x + nx * hw, 0.02, b.z + nz * hw];
    const v3 = [b.x - nx * hw, 0.02, b.z - nz * hw];
    positions.push(...v0, ...v1, ...v2, ...v3);
    uvs.push(0, distAcc, 1, distAcc, 0, distAcc + len, 1, distAcc + len);
    indices.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
    idx += 4;
    distAcc += len;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const pathMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uLen: { value: distAcc },
      uCyan: { value: new THREE.Color(0x38f0ff) },
      uMag: { value: new THREE.Color(0xff3bd1) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uLen;
      uniform vec3 uCyan;
      uniform vec3 uMag;
      void main() {
        // Edge falloff (glowing rails)
        float edge = abs(vUv.x - 0.5) * 2.0;
        float rail = smoothstep(0.75, 1.0, edge);
        float core = 1.0 - smoothstep(0.0, 0.7, edge);

        // Flowing energy pulses along length
        float flow = fract(vUv.y * 0.25 - uTime * 0.6);
        float pulse = pow(flow, 6.0);

        vec3 col = mix(uCyan, uMag, pulse);
        float a = rail * 0.9 + core * 0.18 + pulse * 0.4;
        gl_FragColor = vec4(col * (0.6 + pulse * 1.6), a);
      }
    `,
    depthWrite: false,
  });
  (geo as any).userData.shader = pathMat;
  const pathMesh = new THREE.Mesh(geo, pathMat);
  pathMesh.renderOrder = 1;
  parent.add(pathMesh);
  // Stash shader so Game can update uTime.
  parent.userData.pathShader = pathMat;

  // Path edge rails (small dark curbs)
  // Skipped — the shader already provides edge glow.
  void cyan; void magenta;
}

function buildSkyline(parent: THREE.Group) {
  // Ring of distant towers around the playfield
  const ring = new THREE.Group();
  parent.add(ring);
  const count = 70;
  const radius = 80;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.04;
    const r = radius + (Math.random() - 0.5) * 12;
    const h = 8 + Math.random() * 28;
    const w = 2 + Math.random() * 3;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, w),
      new THREE.MeshStandardMaterial({
        color: 0x0a0f1f, metalness: 0.9, roughness: 0.5,
        emissive: Math.random() > 0.6 ? 0x38f0ff : 0xff3bd1,
        emissiveIntensity: 0.05 + Math.random() * 0.25,
      }),
    );
    box.position.set(Math.cos(a) * r, h / 2 - 1, Math.sin(a) * r);
    box.rotation.y = Math.random() * Math.PI;
    ring.add(box);

    // Some towers get a blinking light on top
    if (Math.random() > 0.55) {
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 8, 8),
        new THREE.MeshBasicMaterial({ color: Math.random() > 0.5 ? 0xff3bd1 : 0x38f0ff }),
      );
      light.position.set(box.position.x, h, box.position.z);
      light.userData.blink = true;
      light.userData.blinkPhase = Math.random() * Math.PI * 2;
      ring.add(light);
    }
  }
  parent.userData.skyline = ring;
}

function buildDistantPillars(parent: THREE.Group) {
  // Four large neon corner pylons for framing
  const spots: [number, number][] = [[-44, -44], [44, -44], [-44, 44], [44, 44]];
  spots.forEach(([x, z]) => {
    const pyl = new THREE.Group();
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 1.2, 32, 8, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x0a0f1f, metalness: 0.85, roughness: 0.4,
        emissive: 0x38f0ff, emissiveIntensity: 0.4, side: THREE.DoubleSide,
      }),
    );
    col.position.y = 16;
    pyl.add(col);
    // Top emitter
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 4, 8),
      new THREE.MeshStandardMaterial({
        color: 0x0a0f1f, emissive: 0x38f0ff, emissiveIntensity: 3.5, metalness: 0.4, roughness: 0.4,
      }),
    );
    top.position.y = 34;
    pyl.add(top);
    pyl.position.set(x, 0, z);
    parent.add(pyl);
  });
}

// Build a build-pad mesh (called by Game per pad).
export function makePad(): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(1.6, 1.8, 0.3, 24);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0a1226, metalness: 0.7, roughness: 0.4,
    emissive: 0x38f0ff, emissiveIntensity: 0.6,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.16;
  // Inner ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 1.6, 32),
    new THREE.MeshBasicMaterial({ color: 0x38f0ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.32;
  mesh.add(ring);
  mesh.userData.ring = ring;
  return mesh;
}

export { makeNoiseTexture };
