import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "./context";
import { makeRng } from "./lib";
import { COAST, beachHeight, coastToWorld, worldToCoast } from "./coastLayout";

/**
 * The living reef offshore: rock outcrops carrying branching/brain/table/
 * fan corals, tube sponges and anemones; seagrass and kelp meadows on the
 * sand; starfish and pebbles; a rusty anchor with amphorae; schooling fish
 * and a slow sea turtle. All instanced or merged to stay cheap, all placed
 * from the same beachHeight() the swimmer feels underfoot. Coordinates here
 * are coast-local (x = offshore, z = along) like the sand and ocean meshes.
 */
export const reefUniforms = { uTime: { value: 0 } };

function patchNoise(x: number, z: number) {
  return (
    Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2.1) * 0.55 +
    Math.sin(z * 0.27 + Math.sin(x * 0.09) * 1.7) * 0.45
  );
}

function rockGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    const n =
      0.78 +
      0.24 * Math.sin(v.x * 5.1 + v.y * 3.3) +
      0.14 * Math.sin(v.y * 7.7 - v.z * 4.2) +
      0.1 * Math.sin(v.z * 11.3 + v.x * 6.1);
    pos.setXYZ(i, v.x * n, v.y * n * 0.72, v.z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

function branchCoralGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const addBranch = (base: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number, rnd: () => number) => {
    const r1 = r0 * 0.62;
    const geo = new THREE.CylinderGeometry(r1, r0, len, 5, 1);
    geo.translate(0, len / 2, 0);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    geo.applyQuaternion(quat);
    geo.translate(base.x, base.y, base.z);
    parts.push(geo);
    const tip = base.clone().addScaledVector(dir.clone().normalize(), len);
    if (depth <= 0) {
      const bud = new THREE.SphereGeometry(r1 * 1.15, 6, 5);
      bud.translate(tip.x, tip.y, tip.z);
      parts.push(bud);
      return;
    }
    const kids = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < kids; k++) {
      const spread = dir.clone();
      spread.x += (rnd() - 0.5) * 1.1;
      spread.z += (rnd() - 0.5) * 1.1;
      spread.y += 0.35 + rnd() * 0.5;
      addBranch(tip, spread.normalize(), len * (0.58 + rnd() * 0.18), r1, depth - 1, rnd);
    }
  };
  const rnd = makeRng(5150);
  addBranch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.08, 1, 0.05), 0.42, 0.055, 2, rnd);
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged!;
}

function brainCoralGeometry() {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const pos = geo.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const ang = Math.atan2(v.z, v.x);
    const groove = 1 + 0.055 * Math.sin(ang * 9 + v.y * 7 + Math.sin(ang * 3) * 2.4) + 0.03 * Math.sin(v.y * 16 + ang * 5);
    v.multiplyScalar(groove);
    v.y *= 0.58;
    if (v.y < -0.24) v.y = -0.24 - (v.y + 0.24) * 0.2;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function tableCoralGeometry() {
  const trunk = new THREE.CylinderGeometry(0.09, 0.16, 0.4, 8);
  trunk.translate(0, 0.2, 0);
  const top = new THREE.CylinderGeometry(1, 0.82, 0.11, 18);
  top.translate(0, 0.46, 0);
  const rim = new THREE.TorusGeometry(0.97, 0.045, 6, 24);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.5, 0);
  return mergeGeometries([trunk, top, rim], false)!;
}

function fanTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineCap = "round";
  const cx = 128, cy = 250;
  const rnd = makeRng(88);
  for (let i = 0; i < 46; i++) {
    const a = -Math.PI / 2 + (i / 45 - 0.5) * 2.1;
    const len = 150 + rnd() * 85;
    g.lineWidth = 1 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(cx, cy);
    g.quadraticCurveTo(
      cx + Math.cos(a) * len * 0.55 + (rnd() - 0.5) * 14,
      cy + Math.sin(a) * len * 0.55,
      cx + Math.cos(a) * len,
      cy + Math.sin(a) * len,
    );
    g.stroke();
  }
  for (let r = 34; r < 235; r += 13 + rnd() * 7) {
    g.lineWidth = 0.8 + rnd() * 0.9;
    g.beginPath();
    g.arc(cx, cy, r, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function anemoneGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.SphereGeometry(0.16, 10, 7);
  base.scale(1, 0.55, 1);
  base.translate(0, 0.07, 0);
  parts.push(base);
  const rnd = makeRng(31);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rnd() * 0.3;
    const cone = new THREE.ConeGeometry(0.028, 0.3, 6);
    cone.translate(0, 0.15, 0);
    const m = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55))
      .setPosition(Math.cos(a) * 0.09, 0.1, Math.sin(a) * 0.09);
    cone.applyMatrix4(m);
    parts.push(cone);
  }
  return mergeGeometries(parts, false)!;
}

function bladeGeometry() {
  const geo = new THREE.PlaneGeometry(0.1, 1, 1, 4);
  geo.translate(0, 0.5, 0);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) * (1 - y * 0.78));
    pos.setZ(i, y * y * 0.34);
  }
  geo.computeVertexNormals();
  return geo;
}

function starfishGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 0.17 : 0.075;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function fishGeometry() {
  const body = new THREE.SphereGeometry(0.5, 12, 9);
  body.applyMatrix4(new THREE.Matrix4().makeScale(1.7, 0.62, 0.34));
  const tail = new THREE.ConeGeometry(0.3, 0.5, 8);
  tail.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.14));
  tail.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  tail.translate(-1.02, 0, 0);
  const fin = new THREE.ConeGeometry(0.16, 0.3, 6);
  fin.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.16));
  fin.translate(-0.05, 0.36, 0);
  return mergeGeometries([body, tail, fin], false)!;
}

function fingerCoralGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = makeRng(717);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    const rr = i === 0 ? 0 : 0.55 + rnd() * 0.5;
    const bx = Math.cos(a) * rr * 0.35, bz = Math.sin(a) * rr * 0.35;
    const h = 0.35 + rnd() * 0.4;
    const geo = new THREE.CylinderGeometry(0.045, 0.075, h, 6);
    geo.translate(0, h / 2, 0);
    const m = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5))
      .setPosition(bx, 0, bz);
    geo.applyMatrix4(m);
    parts.push(geo);
    const tip = new THREE.SphereGeometry(0.05, 6, 5);
    tip.translate(bx, h * 0.96, bz);
    parts.push(tip);
  }
  return mergeGeometries(parts, false)!;
}

/** Tall disc-bodied tropical angelfish silhouette. */
function angelGeometry() {
  const body = new THREE.SphereGeometry(0.5, 14, 10);
  body.applyMatrix4(new THREE.Matrix4().makeScale(1.15, 1.5, 0.24));
  const tail = new THREE.ConeGeometry(0.34, 0.5, 8);
  tail.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.16));
  tail.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  tail.translate(-0.72, -0.05, 0);
  const fin = new THREE.ConeGeometry(0.2, 0.42, 6);
  fin.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 0.16));
  fin.translate(-0.02, 0.78, 0);
  return mergeGeometries([body, tail, fin], false)!;
}

function swayMaterial(base: THREE.MeshStandardMaterial, strength: number, cacheKey: string) {
  base.onBeforeCompile = (shader) => {
    shader.uniforms.uReefTime = reefUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uReefTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         {
           float bendAmt = ${strength.toFixed(3)} * transformed.y * transformed.y;
           vec3 anchor = vec3(0.0);
           #ifdef USE_INSTANCING
             anchor = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
           #endif
           float ph = anchor.x * 0.37 + anchor.z * 0.53;
           transformed.x += sin(uReefTime * 1.35 + ph) * bendAmt;
           transformed.z += cos(uReefTime * 1.05 + ph * 1.31) * bendAmt * 0.7;
         }`,
      );
  };
  base.customProgramCacheKey = () => cacheKey;
  return base;
}

function fishMaterial(color: number, cacheKey: string) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.25 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uReefTime = reefUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uReefTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         {
           vec3 anchor = vec3(0.0);
           #ifdef USE_INSTANCING
             anchor = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
           #endif
           float tailAmt = smoothstep(0.1, -0.9, transformed.x);
           transformed.z += sin(uReefTime * 7.0 - transformed.x * 5.0 + anchor.x * 1.7 + anchor.z * 2.3) * tailAmt * 0.13;
         }`,
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
  return mat;
}

interface School {
  mesh: THREE.InstancedMesh;
  count: number;
  center: THREE.Vector3;
  mode: "orbit" | "ball";
  radius: number;
  speed: number;
  seed: number[];
  radii: number[];
  heights: number[];
  scales: number[];
}

export function buildReef(ctx: Ctx, root: THREE.Group) {
  const group = new THREE.Group();
  group.name = "ocean-reef";
  group.userData.noMerge = true;
  root.add(group);
  const rnd = makeRng(20261);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const depthAt = (x: number, z: number) => COAST.waterLevel - beachHeight(x, z);
  const inEntry = (x: number, z: number) => Math.abs(z - COAST.entryAlong) < 3.2 && x < 88;

  /** Pick a coast-local reef spot: depth window + patchiness + entry gap. */
  function pickSpot(minD: number, maxD: number, tries = 24): [number, number] | null {
    for (let t = 0; t < tries; t++) {
      const x = 72 + rnd() * 68;
      const z = 46 + rnd() * 64;
      const d = depthAt(x, z);
      if (d < minD || d > maxD) continue;
      if (inEntry(x, z)) continue;
      if (patchNoise(x, z) < -0.55) continue;
      return [x, z];
    }
    return null;
  }

  /* ------------------------------ rocks ------------------------------ */
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x77705f, roughness: 0.95, flatShading: true, envMapIntensity: 0.15,
  });
  const rockClusters: [number, number][] = [
    [88, 58], [99, 73], [85, 89], [109, 64], [116, 93], [94, 100],
  ];
  const rockGeo = rockGeometry();
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 72);
  rocks.name = "reef-rock-outcrops";
  rocks.receiveShadow = true;
  let rockCount = 0;
  for (const [cx, cz] of rockClusters) {
    const n = 9 + Math.floor(rnd() * 4);
    for (let i = 0; i < n && rockCount < 72; i++) {
      const x = cx + (rnd() - 0.5) * 11;
      const z = cz + (rnd() - 0.5) * 11;
      if (depthAt(x, z) < 0.9) continue;
      const sx = 0.9 + rnd() * 2.6;
      const sy = 0.7 + rnd() * 1.8;
      const sz = 0.9 + rnd() * 2.4;
      const y = beachHeight(x, z) + sy * 0.34;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(rockCount++, dummy.matrix);
      color.setHSL(0.09 + rnd() * 0.03, 0.12 + rnd() * 0.14, 0.34 + rnd() * 0.18);
      rocks.setColorAt(rockCount - 1, color);
      if (Math.max(sx, sy, sz) > 1.9) {
        const w = coastToWorld(x, z);
        ctx.world.box(
          w.x - sz * 0.78, w.x + sz * 0.78,
          w.z - sx * 0.78, w.z + sx * 0.78,
          y - sy * 0.8, y + sy * 0.75, "reef rock",
        );
      }
    }
  }
  rocks.count = rockCount;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  group.add(rocks);

  /* ------------------------------ corals ------------------------------ */
  const branchMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, envMapIntensity: 0.25 });
  const branches = new THREE.InstancedMesh(branchCoralGeometry(), branchMat, 132);
  branches.name = "reef-branching-coral";
  branches.receiveShadow = true;
  const branchPalette = [0xff8a4a, 0xd86ac8, 0xffc24a, 0xff6a7a, 0x9a7aff, 0xf2e3a0];
  let branchCount = 0;
  for (let i = 0; i < 132; i++) {
    const spot = pickSpot(1.3, 5.6);
    if (!spot) continue;
    const [x, z] = spot;
    const nearRock = rockClusters.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 10);
    const y = beachHeight(x, z) + (nearRock ? rnd() * 0.5 : 0.02);
    dummy.position.set(x, y, z);
    dummy.rotation.set((rnd() - 0.5) * 0.3, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.3);
    const s = 0.7 + rnd() * 1.5;
    dummy.scale.set(s, s * (0.8 + rnd() * 0.5), s);
    dummy.updateMatrix();
    branches.setMatrixAt(branchCount, dummy.matrix);
    color.setHex(branchPalette[Math.floor(rnd() * branchPalette.length)]);
    color.offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
    branches.setColorAt(branchCount, color);
    branchCount++;
  }
  branches.count = branchCount;
  if (branches.instanceColor) branches.instanceColor.needsUpdate = true;
  group.add(branches);

  const brainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, envMapIntensity: 0.18 });
  const brains = new THREE.InstancedMesh(brainCoralGeometry(), brainMat, 60);
  brains.name = "reef-brain-coral";
  brains.receiveShadow = true;
  const brainPalette = [0xb8a24e, 0x8a9a5b, 0xa87ab0, 0xc2b280, 0x7a8a9a];
  let brainCount = 0;
  for (let i = 0; i < 60; i++) {
    const spot = pickSpot(1.1, 5.2);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + 0.05, z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    const s = 0.35 + rnd() * 1.05;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    brains.setMatrixAt(brainCount, dummy.matrix);
    color.setHex(brainPalette[Math.floor(rnd() * brainPalette.length)]);
    brains.setColorAt(brainCount, color);
    brainCount++;
  }
  brains.count = brainCount;
  if (brains.instanceColor) brains.instanceColor.needsUpdate = true;
  group.add(brains);

  const tableMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, envMapIntensity: 0.2 });
  const tables = new THREE.InstancedMesh(tableCoralGeometry(), tableMat, 20);
  tables.name = "reef-table-coral";
  let tableCount = 0;
  for (let i = 0; i < 20; i++) {
    const spot = pickSpot(1.6, 5.0);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z), z);
    dummy.rotation.set((rnd() - 0.5) * 0.16, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.16);
    const s = 0.8 + rnd() * 1.5;
    dummy.scale.set(s, s * (0.8 + rnd() * 0.4), s);
    dummy.updateMatrix();
    tables.setMatrixAt(tableCount, dummy.matrix);
    color.setHex([0xa88a5a, 0x9a7a6a, 0xb59a62][Math.floor(rnd() * 3)]);
    tables.setColorAt(tableCount, color);
    tableCount++;
  }
  tables.count = tableCount;
  if (tables.instanceColor) tables.instanceColor.needsUpdate = true;
  group.add(tables);

  const fanMat = new THREE.MeshStandardMaterial({
    color: 0xc86ab8, roughness: 0.7, side: THREE.DoubleSide,
    map: fanTexture(), transparent: true, alphaTest: 0.32,
  });
  const fanGeo = new THREE.PlaneGeometry(1.7, 1.35);
  fanGeo.translate(0, 0.62, 0);
  const fans = new THREE.InstancedMesh(fanGeo, fanMat, 28);
  fans.name = "reef-fan-coral";
  let fanCount = 0;
  for (let i = 0; i < 28; i++) {
    const spot = pickSpot(1.8, 5.4);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + 0.15, z);
    dummy.rotation.set(-0.12 + rnd() * 0.2, rnd() * Math.PI * 2, 0);
    const s = 0.8 + rnd() * 1.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    fans.setMatrixAt(fanCount++, dummy.matrix);
  }
  fans.count = fanCount;
  group.add(fans);

  const spongeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
  const spongeGeo = new THREE.CylinderGeometry(0.1, 0.15, 0.8, 9, 1, true);
  spongeGeo.translate(0, 0.4, 0);
  const sponges = new THREE.InstancedMesh(spongeGeo, spongeMat, 80);
  sponges.name = "reef-tube-sponges";
  let spongeCount = 0;
  for (let i = 0; i < 80; i++) {
    const spot = pickSpot(1.2, 5.6);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + rnd() * 0.4, z);
    dummy.rotation.set((rnd() - 0.5) * 0.45, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.45);
    const s = 0.6 + rnd() * 1.3;
    // Never let a tube sponge breach the surface in the shallows.
    const depthHere = COAST.waterLevel - beachHeight(x, z);
    const sy = Math.min(s * (0.7 + rnd() * 0.9), Math.max(0.35, depthHere * 0.62) / 0.8);
    dummy.scale.set(s, sy, s);
    dummy.updateMatrix();
    sponges.setMatrixAt(spongeCount, dummy.matrix);
    color.setHex([0xf2c24a, 0x9a6ad8, 0xe88a5a, 0xcacaca][Math.floor(rnd() * 4)]);
    sponges.setColorAt(spongeCount, color);
    spongeCount++;
  }
  sponges.count = spongeCount;
  if (sponges.instanceColor) sponges.instanceColor.needsUpdate = true;
  group.add(sponges);

  const anemoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, envMapIntensity: 0.3 });
  const anemones = new THREE.InstancedMesh(anemoneGeometry(), anemoneMat, 68);
  anemones.name = "reef-anemones";
  let anemoneCount = 0;
  for (let i = 0; i < 68; i++) {
    const spot = pickSpot(1.2, 5.2);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + rnd() * 0.55, z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    const s = 0.7 + rnd() * 1.2;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    anemones.setMatrixAt(anemoneCount, dummy.matrix);
    color.setHSL(0.82 + rnd() * 0.1 - 0.08, 0.55, 0.55 + rnd() * 0.12);
    if (rnd() > 0.55) color.setHSL(0.38, 0.5, 0.55);
    anemones.setColorAt(anemoneCount, color);
    anemoneCount++;
  }
  anemones.count = anemoneCount;
  if (anemones.instanceColor) anemones.instanceColor.needsUpdate = true;
  group.add(anemones);

  /* ------------------------- finger coral thickets ------------------------- */
  const fingerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, envMapIntensity: 0.25 });
  const fingers = new THREE.InstancedMesh(fingerCoralGeometry(), fingerMat, 70);
  fingers.name = "reef-finger-coral";
  let fingerCount = 0;
  for (let i = 0; i < 70; i++) {
    const spot = pickSpot(1.2, 5.4);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + 0.02, z);
    dummy.rotation.set((rnd() - 0.5) * 0.2, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.2);
    const s = 0.7 + rnd() * 1.3;
    dummy.scale.set(s, s * (0.8 + rnd() * 0.5), s);
    dummy.updateMatrix();
    fingers.setMatrixAt(fingerCount, dummy.matrix);
    color.setHex([0xffe0b3, 0xd8b8ff, 0xffb3c8, 0xf5e6a0, 0xa8e0c8][Math.floor(rnd() * 5)]);
    fingers.setColorAt(fingerCount, color);
    fingerCount++;
  }
  fingers.count = fingerCount;
  if (fingers.instanceColor) fingers.instanceColor.needsUpdate = true;
  group.add(fingers);

  /* ------------------------- seagrass & kelp ------------------------- */
  const bladeGeo = bladeGeometry();
  const grassMat = swayMaterial(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.12 }),
    0.16, "reef-seagrass-sway",
  );
  const grass = new THREE.InstancedMesh(bladeGeo, grassMat, 3000);
  grass.name = "reef-seagrass-meadow";
  let grassCount = 0;
  for (let i = 0; i < 3000 * 2 && grassCount < 3000; i++) {
    const x = 74 + rnd() * 66;
    const z = 47 + rnd() * 62;
    const d = depthAt(x, z);
    if (d < 1.0 || d > 6.4) continue;
    if (inEntry(x, z)) continue;
    if (patchNoise(x * 0.7, z * 0.7) < -0.25) continue;
    dummy.position.set(x, beachHeight(x, z) - 0.02, z);
    dummy.rotation.set((rnd() - 0.5) * 0.24, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.24);
    const s = 0.45 + rnd() * 0.85;
    dummy.scale.set(0.8 + rnd() * 0.5, s, 1);
    dummy.updateMatrix();
    grass.setMatrixAt(grassCount, dummy.matrix);
    color.setHSL(0.3 + rnd() * 0.06, 0.5 + rnd() * 0.25, 0.26 + rnd() * 0.16);
    grass.setColorAt(grassCount, color);
    grassCount++;
  }
  grass.count = grassCount;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  group.add(grass);

  const kelpMat = swayMaterial(
    new THREE.MeshStandardMaterial({ color: 0x5a7038, roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.12 }),
    0.3, "reef-kelp-sway",
  );
  const kelp = new THREE.InstancedMesh(bladeGeo, kelpMat, 340);
  kelp.name = "reef-kelp-forest";
  let kelpCount = 0;
  for (let i = 0; i < 340; i++) {
    const [cx, cz] = rockClusters[Math.floor(rnd() * rockClusters.length)];
    const x = cx + (rnd() - 0.5) * 15;
    const z = cz + (rnd() - 0.5) * 15;
    if (depthAt(x, z) < 1.5) continue;
    dummy.position.set(x, beachHeight(x, z), z);
    dummy.rotation.set((rnd() - 0.5) * 0.3, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.3);
    dummy.scale.set(1.4 + rnd(), 1.6 + rnd() * 1.4, 1);
    dummy.updateMatrix();
    kelp.setMatrixAt(kelpCount++, dummy.matrix);
  }
  kelp.count = kelpCount;
  group.add(kelp);

  /* --------------------- starfish & pebbles on sand --------------------- */
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const stars = new THREE.InstancedMesh(starfishGeometry(), starMat, 34);
  stars.name = "reef-starfish";
  let starCount = 0;
  for (let i = 0; i < 34; i++) {
    const spot = pickSpot(0.8, 4.2);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + 0.03, z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    const s = 0.8 + rnd() * 1.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    stars.setMatrixAt(starCount, dummy.matrix);
    color.setHex([0xe8793a, 0x9a5ab8, 0xc84a4a, 0xe8b44a][Math.floor(rnd() * 4)]);
    stars.setColorAt(starCount, color);
    starCount++;
  }
  stars.count = starCount;
  if (stars.instanceColor) stars.instanceColor.needsUpdate = true;
  group.add(stars);

  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const pebbles = new THREE.InstancedMesh(rockGeo, pebbleMat, 170);
  pebbles.name = "reef-pebbles";
  let pebbleCount = 0;
  for (let i = 0; i < 170; i++) {
    const spot = pickSpot(0.5, 6.0);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + 0.02, z);
    dummy.rotation.set(rnd() * 0.6, rnd() * Math.PI * 2, rnd() * 0.6);
    const s = 0.08 + rnd() * 0.3;
    dummy.scale.set(s * (0.7 + rnd() * 0.8), s * 0.55, s * (0.7 + rnd() * 0.8));
    dummy.updateMatrix();
    pebbles.setMatrixAt(pebbleCount, dummy.matrix);
    color.setHSL(0.08 + rnd() * 0.04, 0.08 + rnd() * 0.2, 0.3 + rnd() * 0.35);
    pebbles.setColorAt(pebbleCount, color);
    pebbleCount++;
  }
  pebbles.count = pebbleCount;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  group.add(pebbles);

  /* --------------------- seashells scattered on the sand --------------------- */
  const shellGeo = new THREE.ConeGeometry(0.09, 0.2, 7);
  shellGeo.rotateX(Math.PI / 2);
  shellGeo.scale(1, 0.55, 1);
  const seashellMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, envMapIntensity: 0.3 });
  const shells = new THREE.InstancedMesh(shellGeo, seashellMat, 60);
  shells.name = "reef-seashells";
  let shellCount = 0;
  for (let i = 0; i < 60; i++) {
    const spot = pickSpot(0.7, 3.6);
    if (!spot) continue;
    const [x, z] = spot;
    dummy.position.set(x, beachHeight(x, z) + 0.03, z);
    dummy.rotation.set((rnd() - 0.5) * 0.6, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.6);
    const s = 0.7 + rnd() * 0.9;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    shells.setMatrixAt(shellCount, dummy.matrix);
    color.setHex([0xf5ead8, 0xf2c8c8, 0xe8d8a8, 0xd8e4e8][Math.floor(rnd() * 4)]);
    shells.setColorAt(shellCount, color);
    shellCount++;
  }
  shells.count = shellCount;
  if (shells.instanceColor) shells.instanceColor.needsUpdate = true;
  group.add(shells);

  /* --------------------- anchor & amphora landmark --------------------- */
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x74503a, roughness: 0.88, metalness: 0.35 });
  const anchor = new THREE.Group();
  anchor.name = "reef-sunken-anchor";
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 8), rustMat);
  shank.rotation.z = Math.PI / 2;
  anchor.add(shank);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 18), rustMat);
  ring.position.set(1.45, 0, 0);
  anchor.add(ring);
  // Crown: one bent arc of arms at the shank end, flukes at its tips.
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.085, 8, 16, Math.PI * 0.95), rustMat);
  crown.position.set(-1.25, 0, 0);
  crown.rotation.z = Math.PI * 1.02;
  anchor.add(crown);
  for (const s of [-1, 1]) {
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.55, 4), rustMat);
    fluke.position.set(-1.62, s * 0.8, 0);
    fluke.rotation.z = s > 0 ? -2.4 : 2.4;
    anchor.add(fluke);
  }
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 0.22), rustMat);
  stock.position.set(1.05, 0, 0);
  anchor.add(stock);
  const anchorX = 93, anchorZ = 66;
  anchor.position.set(anchorX, beachHeight(anchorX, anchorZ) + 0.55, anchorZ);
  anchor.rotation.set(0.4, 0.7, 1.15);
  anchor.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.receiveShadow = true; });
  group.add(anchor);
  {
    const w = coastToWorld(anchorX, anchorZ);
    ctx.world.box(w.x - 1.4, w.x + 1.4, w.z - 1.4, w.z + 1.4, beachHeight(anchorX, anchorZ), beachHeight(anchorX, anchorZ) + 1.3, "sunken anchor");
  }
  const amphoraProfile = [
    new THREE.Vector2(0.02, 0), new THREE.Vector2(0.2, 0.06), new THREE.Vector2(0.3, 0.3),
    new THREE.Vector2(0.31, 0.55), new THREE.Vector2(0.17, 0.82), new THREE.Vector2(0.12, 0.98),
    new THREE.Vector2(0.16, 1.08),
  ];
  const amphoraGeo = new THREE.LatheGeometry(amphoraProfile, 14);
  const terraMat = new THREE.MeshStandardMaterial({ color: 0xa86a4a, roughness: 0.85 });
  for (let i = 0; i < 4; i++) {
    const jar = new THREE.Mesh(amphoraGeo, terraMat);
    const x = anchorX + 1.6 + (rnd() - 0.5) * 2.4;
    const z = anchorZ + (rnd() - 0.5) * 3.2;
    jar.position.set(x, beachHeight(x, z) + 0.1, z);
    jar.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.7, rnd() * 3, (rnd() - 0.5) * 0.5);
    jar.castShadow = jar.receiveShadow = true;
    group.add(jar);
  }

  /* ------------------------------ fish ------------------------------ */
  const schools: School[] = [];
  const makeSchool = (
    count: number, colorHex: number, center: [number, number], mode: "orbit" | "ball",
    radius: number, heightAbove: number, speed: number, scale: number, key: string,
    geo: THREE.BufferGeometry = fishGeometry(),
  ) => {
    const mat = fishMaterial(colorHex, key);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = `reef-fish-${key}`;
    mesh.frustumCulled = false;
    const [cx, cz] = center;
    const school: School = {
      mesh, count, mode, radius, speed,
      center: new THREE.Vector3(cx, beachHeight(cx, cz) + heightAbove, cz),
      seed: [], radii: [], heights: [], scales: [],
    };
    for (let i = 0; i < count; i++) {
      school.seed.push(rnd() * Math.PI * 2);
      school.radii.push(radius * (0.55 + rnd() * 0.65));
      school.heights.push((rnd() - 0.5) * 1.5);
      school.scales.push(scale * (0.8 + rnd() * 0.45));
    }
    group.add(mesh);
    schools.push(school);
  };
  makeSchool(56, 0xf2c94a, [95, 71], "orbit", 7.5, 2.2, 0.055, 0.34, "tang-orbit");
  makeSchool(40, 0x4a8ad8, [105, 88], "orbit", 6.0, 2.6, -0.07, 0.38, "blue-orbit");
  makeSchool(90, 0xc8d4dc, [90, 84], "ball", 1.7, 2.6, 0.9, 0.2, "bait-ball");
  const angelGeo = angelGeometry();
  makeSchool(26, 0xf2a13a, [98, 80], "orbit", 5.0, 2.4, 0.06, 0.42, "angel-orange", angelGeo);
  makeSchool(20, 0x3a7bd8, [103, 92], "orbit", 6.0, 2.8, -0.055, 0.4, "angel-blue", angelGeo);

  const fishPos = (school: School, i: number, t: number, out: THREE.Vector3, ahead: THREE.Vector3) => {
    const phase = school.seed[i];
    if (school.mode === "orbit") {
      const a = phase + t * school.speed * 8;
      const r = school.radii[i];
      out.set(
        school.center.x + Math.cos(a) * r,
        school.center.y + school.heights[i] + Math.sin(t * 0.6 + phase * 3) * 0.25,
        school.center.z + Math.sin(a) * r * 0.78,
      );
      const a2 = a + 0.06 * Math.sign(school.speed);
      ahead.set(
        school.center.x + Math.cos(a2) * r,
        out.y,
        school.center.z + Math.sin(a2) * r * 0.78,
      );
    } else {
      const spin = t * school.speed + phase;
      const r = school.radii[i];
      const tilt = school.heights[i] * 0.7;
      out.set(
        school.center.x + Math.cos(spin) * r,
        school.center.y + Math.sin(spin * 1.3 + tilt) * r * 0.42 + school.heights[i] * 0.4,
        school.center.z + Math.sin(spin) * r,
      );
      const spin2 = spin + 0.08;
      ahead.set(
        school.center.x + Math.cos(spin2) * r,
        out.y,
        school.center.z + Math.sin(spin2) * r,
      );
    }
  };

  /* ------------------------------ turtle ------------------------------ */
  const turtle = new THREE.Group();
  turtle.name = "reef-sea-turtle";
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x6a7a4a, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8a9a72, roughness: 0.8 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 12), shellMat);
  shell.scale.set(1.15, 0.42, 0.92);
  turtle.add(shell);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), new THREE.MeshStandardMaterial({ color: 0xcabf9a, roughness: 0.8 }));
  belly.scale.set(1.1, 0.3, 0.85);
  belly.position.y = -0.1;
  turtle.add(belly);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), skinMat);
  head.scale.set(1.25, 0.85, 0.85);
  head.position.set(0.78, 0.02, 0);
  turtle.add(head);
  const flippers: THREE.Group[] = [];
  for (const [fx, fz, front] of [[0.42, 0.52, true], [0.42, -0.52, true], [-0.45, 0.5, false], [-0.45, -0.5, false]] as [number, number, boolean][]) {
    const pivot = new THREE.Group();
    pivot.position.set(fx, -0.05, fz);
    const flip = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 7), skinMat);
    flip.scale.set(front ? 1.15 : 0.8, 0.16, 0.5);
    flip.position.set(front ? 0.05 : -0.05, 0, Math.sign(fz) * 0.3);
    pivot.add(flip);
    turtle.add(pivot);
    flippers.push(pivot);
  }
  turtle.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.userData.noMerge = true; });
  group.add(turtle);
  const turtleCenter = new THREE.Vector3(100, COAST.waterLevel - 1.7, 79);

  /* ------------------------------ eagle rays ------------------------------ */
  type RayRig = { group: THREE.Group; wingL: THREE.Group; wingR: THREE.Group; phase: number; radius: number; height: number; speed: number };
  const rays: RayRig[] = [];
  const makeRay = (phase: number, radius: number, height: number, speed: number, tint: number) => {
    const g = new THREE.Group();
    g.name = "reef-eagle-ray";
    const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, metalness: 0.08, envMapIntensity: 0.3 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), mat);
    body.scale.set(1.5, 0.22, 1.05);
    g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshStandardMaterial({ color: 0xd8e2e2, roughness: 0.7 }));
    belly.scale.set(1.45, 0.16, 0.95);
    belly.position.y = -0.05;
    g.add(belly);
    const mkWing = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.02, side * 0.3);
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), mat);
      wing.scale.set(1.05, 0.1, 1.7);
      wing.position.set(-0.05, 0, side * 0.85);
      pivot.add(wing);
      g.add(pivot);
      return pivot;
    };
    const wingL = mkWing(1);
    const wingR = mkWing(-1);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.03, 2.4, 5), mat);
    tail.rotation.z = Math.PI / 2 - 0.35;
    tail.position.set(-1.75, -0.14, 0);
    g.add(tail);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.userData.noMerge = true; });
    group.add(g);
    rays.push({ group: g, wingL, wingR, phase, radius, height, speed });
  };
  makeRay(0.4, 15, -1.6, 0.045, 0x46586a);
  makeRay(2.6, 19, -2.2, -0.038, 0x3d505e);

  /* ------------------------------ god rays ------------------------------ */
  const godRayMats: THREE.ShaderMaterial[] = [];
  const godRays = new THREE.Group();
  godRays.name = "reef-god-rays";
  {
    const shaftGeo = new THREE.PlaneGeometry(2.4, 11);
    shaftGeo.translate(0, -5.5, 0);
    const shaftSpots: [number, number, number][] = [[94, 70, 0.3], [99, 78, 1.2], [104, 86, 2.1], [90, 84, 2.8], [108, 72, 0.8], [96, 94, 1.7]];
    shaftSpots.forEach(([sx, sz, ry], i) => {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uReefTime: reefUniforms.uTime, uPhase: { value: i * 1.37 }, uStrength: { value: 0.5 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uReefTime, uPhase, uStrength;
          varying vec2 vUv;
          void main(){
            float across = smoothstep(0.0, 0.38, vUv.x) * (1.0 - smoothstep(0.62, 1.0, vUv.x));
            float down = pow(clamp(vUv.y, 0.0, 1.0), 1.6);
            float shimmer = 0.72 + 0.28 * sin(uReefTime * 0.7 + uPhase + vUv.y * 3.0);
            float a = across * down * shimmer * uStrength;
            gl_FragColor = vec4(vec3(0.30, 0.38, 0.34), a);
          }`,
      });
      godRayMats.push(m);
      const shaft = new THREE.Mesh(shaftGeo, m);
      shaft.position.set(sx, COAST.waterLevel + 0.2, sz);
      shaft.rotation.set(0, ry, 0.3);
      shaft.renderOrder = 8;
      godRays.add(shaft);
    });
  }
  godRays.visible = false;
  group.add(godRays);

  /* -------------------- marine snow motes (world space) -------------------- */
  const moteCount = 320;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos.set([(rnd() - 0.5) * 26, (rnd() - 0.5) * 9, (rnd() - 0.5) * 26], i * 3);
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    color: 0xcfe8e2, size: 0.045, transparent: true, opacity: 0.55,
    depthWrite: false, sizeAttenuation: true,
  }));
  motes.name = "underwater-marine-snow";
  motes.frustumCulled = false;
  motes.visible = false;
  ctx.root.add(motes);

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const fishDummy = new THREE.Object3D();

  ctx.anim.push({
    update(t, dt, px, py, pz) {
      void dt;
      reefUniforms.uTime.value = t;
      const eyeY = py + 1.64;
      const local = worldToCoast(px, pz);
      const submerged = eyeY < COAST.waterLevel && local.x > 40 && local.x < 170 && local.z > 36 && local.z < 122;
      motes.visible = submerged && px < 1e5;
      if (motes.visible) {
        motes.position.set(px, eyeY, pz);
        motes.rotation.y = t * 0.016;
      }
      // Fish schools
      for (const school of schools) {
        for (let i = 0; i < school.count; i++) {
          fishPos(school, i, t, tmpA, tmpB);
          fishDummy.position.copy(tmpA);
          fishDummy.rotation.set(0, Math.atan2(-(tmpB.z - tmpA.z), tmpB.x - tmpA.x), Math.sin(t * 2 + school.seed[i] * 5) * 0.12);
          const s = school.scales[i];
          fishDummy.scale.set(s, s, s);
          fishDummy.updateMatrix();
          school.mesh.setMatrixAt(i, fishDummy.matrix);
        }
        school.mesh.instanceMatrix.needsUpdate = true;
      }
      // Turtle: slow wide ellipse around the reef heart.
      const ta = t * 0.09;
      turtle.position.set(
        turtleCenter.x + Math.cos(ta) * 27,
        turtleCenter.y + Math.sin(t * 0.21) * 0.35,
        turtleCenter.z + Math.sin(ta) * 21,
      );
      const ta2 = ta + 0.05;
      tmpA.set(turtleCenter.x + Math.cos(ta2) * 27, turtle.position.y, turtleCenter.z + Math.sin(ta2) * 21);
      turtle.rotation.set(0, Math.atan2(-(tmpA.z - turtle.position.z), tmpA.x - turtle.position.x), 0);
      flippers.forEach((f, i) => {
        f.rotation.x = Math.sin(t * 2.1 + (i % 2) * Math.PI + (i > 1 ? 0.7 : 0)) * 0.42 * Math.sign([0.52, -0.52, 0.5, -0.5][i]);
      });
      // Eagle rays gliding wide circuits, wings flapping slow and deep.
      for (const ray of rays) {
        const a = t * ray.speed + ray.phase;
        const rx = turtleCenter.x + Math.cos(a) * ray.radius;
        const rz = turtleCenter.z + Math.sin(a) * ray.radius * 0.8;
        const bedY = beachHeight(rx, rz);
        const ry = Math.min(COAST.waterLevel - 0.8, Math.max(bedY + 1.0, COAST.waterLevel + ray.height + Math.sin(t * 0.4 + ray.phase) * 0.3));
        ray.group.position.set(rx, ry, rz);
        const a2 = a + 0.05 * Math.sign(ray.speed);
        tmpA.set(turtleCenter.x + Math.cos(a2) * ray.radius, ry, turtleCenter.z + Math.sin(a2) * ray.radius * 0.8);
        ray.group.rotation.set(0, Math.atan2(-(tmpA.z - rz), tmpA.x - rx), Math.sin(t * 0.5 + ray.phase) * 0.06);
        const flap = Math.sin(t * 1.7 + ray.phase * 3.0) * 0.38;
        ray.wingL.rotation.x = flap;
        ray.wingR.rotation.x = -flap;
      }
      // Cathedral light shafts while submerged by day.
      const modeNow = ctx.dayMode?.() ?? "day";
      godRays.visible = submerged && modeNow !== "night";
      if (godRays.visible) {
        const gs = modeNow === "day" ? 0.5 : 0.34;
        for (const m of godRayMats) m.uniforms.uStrength.value = gs;
      }
    },
  });

  return { group, schools: schools.length };
}
