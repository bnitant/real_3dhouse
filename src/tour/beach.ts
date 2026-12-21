import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "./context";
import { cyl, group, makeRng, rbox } from "./lib";
import { COAST, shoreX, beachHeight, coastToWorld, worldToCoast, inCoast, waterDepth } from "./coastLayout";
import { makeSandMaterial, makeOceanMaterial, beachUniforms } from "./beachMaterials";
import { buildCoastalEffects } from "./coastalEffects";
export { shoreX, beachHeight } from "./coastLayout";

export const WATER_LEVEL = COAST.waterLevel;
export const BEACH_SEAT = { ...coastToWorld(COAST.seatOffshore, COAST.seatAlong), yaw: Math.PI };
const LOCAL_SEAT = { x: COAST.seatOffshore, z: COAST.seatAlong };

function pathHeight(x: number, z: number): number | null {
  if (x < 35 || x > 50.4 || Math.abs(z - COAST.entryAlong) > 1.24) return null;
  const t = THREE.MathUtils.smoothstep(x, 37, 50.4);
  return THREE.MathUtils.lerp(0.08, beachHeight(50.4, z) + 0.035, t);
}

export interface BeachController {
  root: THREE.Group;
  seat: { x: number; y: number; z: number; yaw: number; standX: number; standZ: number };
  contains(x: number, z: number): boolean;
  supportHeight(x: number, z: number): number | null;
  waterDepth(x: number, z: number): number;
  sandAt(x: number, y: number, z: number): boolean;
  nearSeat(x: number, y: number, z: number): boolean;
  proximity(x: number, y: number, z: number): number;
  buildCastle(x: number, y: number, z: number, yaw: number): boolean;
  footstep(x: number, y: number, z: number, yaw: number, side: number): void;
  splash(x: number, z: number, strength: number, pan?: number, dirX?: number, dirZ?: number): boolean;
  castleCount(): number;
  getDiagnostics(): { footprints: number; emittedSplashes: number; activeDroplets: number; cliffImpacts: number[] };
}

function textureFromCanvas(canvas: HTMLCanvasElement, srgb = true) {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeSoftTexture(kind: "spray" | "foot" | "linen") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  if (kind === "spray") {
    const gradient = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gradient.addColorStop(0, "rgba(255,255,255,.95)");
    gradient.addColorStop(0.35, "rgba(240,252,255,.65)");
    gradient.addColorStop(1, "rgba(225,248,255,0)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 128);
  } else if (kind === "foot") {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = "rgba(25,17,9,.94)";
    g.beginPath();
    g.ellipse(64, 42, 23, 35, -.08, 0, Math.PI * 2);
    g.ellipse(64, 94, 17, 22, 0, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.ellipse(64, 24 + i * 10, 19, 2.2, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = "#d8c9aa";
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 4) {
      g.fillStyle = i % 8 ? "rgba(255,255,255,.16)" : "rgba(83,66,43,.13)";
      g.fillRect(i, 0, 1, 128);
      g.fillRect(0, i, 128, 1);
    }
    g.strokeStyle = "rgba(91,69,43,.28)";
    g.lineWidth = 3;
    g.strokeRect(5, 5, 118, 118);
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(0, i * 16);
      g.lineTo(128, i * 16 + 32);
      g.stroke();
    }
  }
  const texture = textureFromCanvas(canvas, kind !== "foot");
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function makeWaveSpray(root: THREE.Group) {
  const count = 320;
  const rnd = makeRng(7121);
  const seeds = new Float32Array(count * 4);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const z = 40 + rnd() * 76;
    positions[i * 3] = shoreX(z);
    positions[i * 3 + 1] = WATER_LEVEL;
    positions[i * 3 + 2] = z;
    seeds[i * 4] = rnd();
    seeds[i * 4 + 1] = 0.08 + rnd() * 0.07;
    seeds[i * 4 + 2] = 2 + rnd() * 8;
    seeds[i * 4 + 3] = rnd() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(70, 1, 78), 85);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uMap: { value: makeSoftTexture("spray") }, uNight: { value: 0 }, uVisible: { value: 1 } },
    vertexShader: `
      attribute vec4 aSeed;uniform float uTime,uVisible;uniform float uNight;
      varying float vAlpha;
      float shore(float z){return 63.+sin(z*.055)*2.4+sin(z*.17)*.55;}
      void main(){
        float life=fract(aSeed.x+uTime*aSeed.y);
        vec3 p=position;
        // Spray lifts off the breaking band 1–7 m out and blows shoreward with the wave.
        p.x=shore(p.z)+7.-life*6.2+sin(p.z*.41+uTime*.3)*.4;
        p.y+=sin(life*3.14159)*(.35+aSeed.z*.06)+.25;
        p.z+=sin(aSeed.w+life*5.)*.2;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        vAlpha=sin(life*3.14159)*(.05+aSeed.z*.01)*uVisible;
        gl_PointSize=clamp(aSeed.z*(14./max(1.,-mv.z)),1.,12.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `uniform sampler2D uMap;uniform float uNight;varying float vAlpha;
      void main(){float a=texture2D(uMap,gl_PointCoord).a*vAlpha;if(a<.01)discard;
      vec3 c=mix(vec3(.92,.98,1.),vec3(.25,.85,1.),uNight);gl_FragColor=vec4(c,a*mix(1.,1.4,uNight));}`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = "beach-wave-spray";
  points.frustumCulled = false;
  root.add(points);
  return { points, material };
}

interface Castle {
  root: THREE.Group;
  born: number;
  collider: { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number; tag?: string };
}

export function buildBeach(ctx: Ctx): BeachController {
  const root = group(ctx.root, COAST.originX, 0, COAST.originZ, -Math.PI / 2, "crystal-beach");
  root.userData.noMerge = true;
  const rnd = makeRng(4242);
  const sandMaterial = makeSandMaterial();

  // Continuous dry sand, wet shore and visible shallow seabed.
  const sandGeometry = new THREE.PlaneGeometry(90, 80, 128, 112);
  sandGeometry.rotateX(-Math.PI / 2);
  const centerX = 80, centerZ = 78;
  const positions = sandGeometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) + centerX;
    const z = positions.getZ(i) + centerZ;
    const path = pathHeight(x, z);
    positions.setY(i, path !== null ? path - 0.09 : beachHeight(x, z));
  }
  sandGeometry.computeVertexNormals();
  const sand = new THREE.Mesh(sandGeometry, sandMaterial);
  sand.position.set(centerX, 0, centerZ);
  sand.name = "beach-sand-terrain";
  sand.receiveShadow = true;
  sand.userData.staticBounds = true;
  root.add(sand);

  // Sample the triangles actually rendered, not just the continuous dune
  // formula. Decals placed on the formula could be buried by interpolation.
  const sampleSand = (x: number, z: number) => {
    const gx = THREE.MathUtils.clamp((x - 35) / 90 * 128, 0, 127.9999);
    const gz = THREE.MathUtils.clamp((z - 38) / 80 * 112, 0, 111.9999);
    const col = Math.floor(gx), row = Math.floor(gz), u = gx - col, v = gz - row;
    const a = row * 129 + col;
    const h00 = positions.getY(a), h10 = positions.getY(a + 1);
    const h01 = positions.getY(a + 129), h11 = positions.getY(a + 130);
    const lower = u + v <= 1;
    const y = lower ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
    const dx = (lower ? h10 - h00 : h11 - h01) / (90 / 128);
    const dz = (lower ? h01 - h00 : h11 - h10) / (80 / 112);
    return { y, dx, dz };
  };

  // Ocean grid: dense (≈0.35 m) through the surf zone, coarser toward the
  // horizon, with the bed depth baked per vertex from the same shore function.
  const oceanCenter = new THREE.Vector3(0, WATER_LEVEL, 0);
  const COLS = 196, ROWS = 144;
  const X0 = 58, XSPAN = 252, Z0 = -35, ZSPAN = 275;
  const oceanVerts = new Float32Array((COLS + 1) * (ROWS + 1) * 3);
  const depths = new Float32Array((COLS + 1) * (ROWS + 1));
  const oceanIndex: number[] = [];
  for (let r = 0; r <= ROWS; r++) {
    const z = Z0 + (r / ROWS) * ZSPAN;
    for (let c = 0; c <= COLS; c++) {
      const u = c / COLS;
      const x = X0 + XSPAN * (u * 0.14 + u * u * 0.86);
      const i = r * (COLS + 1) + c;
      oceanVerts[i * 3] = x;
      oceanVerts[i * 3 + 1] = 0;
      oceanVerts[i * 3 + 2] = z;
      depths[i] = WATER_LEVEL - beachHeight(x, z);
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, cI = a + COLS + 1, dI = cI + 1;
      oceanIndex.push(a, cI, b, b, cI, dI);
    }
  }
  const oceanGeometry = new THREE.BufferGeometry();
  oceanGeometry.setAttribute("position", new THREE.BufferAttribute(oceanVerts, 3));
  oceanGeometry.setIndex(oceanIndex);
  oceanGeometry.computeBoundingSphere();
  oceanGeometry.boundingSphere!.radius += 3;
  oceanGeometry.setAttribute("aBed", new THREE.BufferAttribute(depths, 1));
  const oceanMaterial = makeOceanMaterial();
  const ocean = new THREE.Mesh(oceanGeometry, oceanMaterial);
  ocean.position.copy(oceanCenter);
  ocean.name = "beach-crystal-water";
  ocean.renderOrder = 3;
  ocean.frustumCulled = false;
  root.add(ocean);
  const spray = makeWaveSpray(root);
  const coastalEffects = buildCoastalEffects(ctx, root, makeSoftTexture("spray"));

  // A short timber path enters the mountain bay through the park's west gate.
  const plankGeometry = new THREE.BoxGeometry(0.32, 0.065, 2.15);
  const plankMaterial = new THREE.MeshStandardMaterial({ color: 0x94764f, roughness: 0.87, map: ctx.mats.teak.map });
  const plankCount = 45;
  const planks = new THREE.InstancedMesh(plankGeometry, plankMaterial, plankCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < plankCount; i++) {
    const x = 35.2 + i * 0.34;
    dummy.position.set(x, (pathHeight(x, COAST.entryAlong) ?? 0.08) - 0.035, COAST.entryAlong);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    planks.setMatrixAt(i, dummy.matrix);
  }
  planks.name = "beach-boardwalk";
  planks.receiveShadow = true;
  root.add(planks);
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x715b40, roughness: 0.95 });
  for (const side of [-1, 1]) {
    const ropePoints: THREE.Vector3[] = [];
    for (let x = 35.3; x < 50; x += 2) {
      const z = COAST.entryAlong + side * 1.18;
      const y = (pathHeight(x, z) ?? 0.08) + 0.58;
      cyl(root, 0.04, 0.05, 0.66, postMaterial, x, y - 0.3, z, { seg: 7, cast: false });
      ropePoints.push(new THREE.Vector3(x, y, z));
    }
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePoints), 28, 0.012, 4), new THREE.MeshStandardMaterial({ color: 0xb9a47b, roughness: 1 }));
    rope.name = "beach-boardwalk-rope";
    root.add(rope);
  }

  // Peaceful sitting place: woven mat, cushions, basket and a linen parasol.
  const seatY = beachHeight(LOCAL_SEAT.x, LOCAL_SEAT.z);
  const seat = group(root, LOCAL_SEAT.x, seatY + 0.025, LOCAL_SEAT.z, 0.12, "beach-sitting-place");
  const linenMap = makeSoftTexture("linen");
  linenMap.wrapS = linenMap.wrapT = THREE.RepeatWrapping;
  linenMap.repeat.set(2, 2);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 2.05), new THREE.MeshStandardMaterial({ map: linenMap, roughness: 1, side: THREE.DoubleSide }));
  mat.rotation.x = -Math.PI / 2;
  mat.receiveShadow = true;
  seat.add(mat);
  rbox(seat, 0.72, 0.16, 0.62, ctx.mats.linenWhite, -0.55, 0.12, -0.35, 0.08, { ry: 0.15 });
  rbox(seat, 0.72, 0.16, 0.62, ctx.mats.oliveLight, 0.35, 0.12, 0.4, 0.08, { ry: -0.18 });
  cyl(seat, 0.26, 0.21, 0.38, ctx.mats.teak, 0.85, 0.21, -0.58, { seg: 18 });
  cyl(seat, 0.28, 0.28, 0.045, ctx.mats.oak, 0.85, 0.42, -0.58, { seg: 18 });
  const parasol = group(root, LOCAL_SEAT.x - 1.65, seatY, LOCAL_SEAT.z + 0.65, 0, "beach-linen-parasol");
  cyl(parasol, 0.035, 0.045, 2.65, ctx.mats.teak, 0, 1.325, 0, { seg: 12 });
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.42, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xf1e5ca, roughness: 0.96, side: THREE.DoubleSide }));
  canopy.position.y = 2.58;
  canopy.rotation.z = -0.09;
  canopy.castShadow = true;
  parasol.add(canopy);
  const parasolWorld = coastToWorld(LOCAL_SEAT.x - 1.65, LOCAL_SEAT.z + 0.65);
  ctx.world.box(parasolWorld.x - .2, parasolWorld.x + .2, parasolWorld.z - .2, parasolWorld.z + .2, seatY, seatY + 2.7, "beach parasol");

  // Shells, pebbles and driftwood are instanced to keep the beach inexpensive.
  const shellGeometry = new THREE.SphereGeometry(0.055, 8, 5);
  const shellMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
  const shells = new THREE.InstancedMesh(shellGeometry, shellMaterial, 180);
  const shellColor = new THREE.Color();
  for (let i = 0; i < 180; i++) {
    const z = 46 + rnd() * 62;
    const x = shoreX(z) - 1.2 - rnd() * 12;
    dummy.position.set(x, beachHeight(x, z) + 0.025, z);
    dummy.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
    dummy.scale.set(0.65 + rnd() * 0.9, 0.22 + rnd() * 0.25, 0.65 + rnd() * 0.8);
    dummy.updateMatrix();
    shells.setMatrixAt(i, dummy.matrix);
    shellColor.setHSL(0.09 + rnd() * 0.05, 0.18 + rnd() * 0.22, 0.68 + rnd() * 0.25);
    shells.setColorAt(i, shellColor);
  }
  shells.name = "beach-shells";
  shells.receiveShadow = true;
  root.add(shells);
  for (let i = 0; i < 7; i++) {
    const z = 82 + rnd() * 20;
    const x = 43 + rnd() * 5;
    const log = cyl(root, 0.09 + rnd() * 0.07, 0.12 + rnd() * 0.08, 1.2 + rnd() * 1.6, postMaterial, x, beachHeight(x, z) + 0.11, z, { seg: 9, cast: true });
    log.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.25, rnd() * Math.PI, rnd() * 0.25);
  }

  // Distant low headlands give the horizon scale without a hard ocean edge.
  const headlandMaterial = new THREE.MeshStandardMaterial({ color: 0x526c5b, roughness: 1, flatShading: true });
  for (const [x, y, z, sx, sy, sz] of [[220, 0.8, 150, 28, 5, 18], [270, 0.2, 105, 22, 3, 14], [190, -0.6, 205, 18, 2.5, 12]]) {
    const island = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), headlandMaterial);
    island.position.set(x, y, z);
    island.scale.set(sx, sy, sz);
    island.name = "beach-distant-headland";
    root.add(island);
  }

  // Alternating footprints remain in the sand for this visit.
  const footprintGeometry = new THREE.PlaneGeometry(0.24, 0.4).rotateX(-Math.PI / 2);
  const footprintMaterial = new THREE.MeshBasicMaterial({ map: makeSoftTexture("foot"), transparent: true, depthWrite: false, opacity: 0.95, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const footprints = new THREE.InstancedMesh(footprintGeometry, footprintMaterial, 256);
  footprints.count = 0;
  footprints.name = "beach-footprints";
  footprints.frustumCulled = false;
  root.add(footprints);
  let footprintIndex = 0;
  let footprintTotal = 0;

  const castles: Castle[] = [];
  let currentTime = 0;
  const castleSand = sandMaterial.clone();
  castleSand.color.set(0xd7c09f);
  castleSand.userData.preserveDetail = true;
  const darkSand = new THREE.MeshStandardMaterial({ color: 0x8f7147, roughness: 0.96 });
  const shellMaterialCastle = new THREE.MeshStandardMaterial({ color: 0xf4dfc0, roughness: 0.7 });
  const flagMaterial = new THREE.MeshStandardMaterial({ color: 0xd86f52, roughness: 0.85, side: THREE.DoubleSide });

  function buildCastle(x: number, _y: number, z: number, yaw: number) {
    const dx = -Math.sin(yaw) * 2.25;
    const dz = -Math.cos(yaw) * 2.25;
    const px = x + dx, pz = z + dz;
    const py = beachHeight(px, pz);
    if (pathHeight(px, pz) !== null || px > shoreX(pz) - 2 || pz < 47 || pz > 105 || py < WATER_LEVEL + 0.075) return false;
    if (castles.some((castle) => Math.hypot(castle.root.position.x - px, castle.root.position.z - pz) < 2.4)) return false;
    if (castles.length >= 5) {
      const oldest = castles.shift()!;
      root.remove(oldest.root);
      oldest.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
      const index = ctx.world.boxes.indexOf(oldest.collider);
      if (index >= 0) ctx.world.boxes.splice(index, 1);
    }
    const castleRoot = group(root, px, py, pz, yaw + (rnd() - 0.5) * 0.35, "player-sandcastle");
    castleRoot.userData.noMerge = true;
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, px0: number, py0: number, pz0: number, rx = 0, ry = 0, rz = 0) => {
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(px0, py0, pz0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
      geometry.applyMatrix4(matrix);
      const list = buckets.get(material) ?? [];
      list.push(geometry);
      buckets.set(material, list);
    };
    add(new THREE.CylinderGeometry(1.12, 1.22, 0.18, 28), castleSand, 0, 0.09, 0);
    add(new THREE.CylinderGeometry(0.4, 0.48, 1.22, 20), castleSand, 0, 0.76, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.22, 0.28, 0.78, 14), castleSand, sx * 0.75, 0.48, sz * 0.75);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        add(new THREE.BoxGeometry(0.13, 0.16, 0.13), castleSand, sx * 0.75 + Math.cos(a) * 0.18, 0.94, sz * 0.75 + Math.sin(a) * 0.18);
      }
    }
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      add(new THREE.BoxGeometry(0.16, 0.18, 0.14), castleSand, Math.cos(a) * 0.39, 1.45, Math.sin(a) * 0.39, 0, -a, 0);
    }
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(1.25, 0.38, 0.15), castleSand, 0, 0.34, side * 0.82);
      add(new THREE.BoxGeometry(0.15, 0.38, 1.25), castleSand, side * 0.82, 0.34, 0);
    }
    add(new THREE.BoxGeometry(0.3, 0.42, 0.035), darkSand, 0, 0.28, 0.91);
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 7), darkSand, 0, 1.78, 0);
    add(new THREE.PlaneGeometry(0.42, 0.24), flagMaterial, 0.21, 1.98, 0, 0, 0, -0.08);
    for (let k = 0; k < 10; k++) {
      const a = k * Math.PI * 2 / 10;
      add(new THREE.SphereGeometry(0.055, 7, 5), shellMaterialCastle, Math.cos(a) * 1.12, 0.19, Math.sin(a) * 1.12);
    }
    for (const [material, geometries] of buckets) {
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      if (!merged) continue;
      const castlePositions = merged.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < castlePositions.count; i++) {
        const x = castlePositions.getX(i), y = castlePositions.getY(i), z = castlePositions.getZ(i);
        const wear = 1 + Math.sin(x * 17 + y * 11 + z * 13) * 0.018;
        castlePositions.setXYZ(i, x * wear, y + Math.sin(x * 21 + z * 19) * 0.006, z * wear);
      }
      merged.computeVertexNormals();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      castleRoot.add(mesh);
    }
    castleRoot.scale.set(0.72, 0.02, 0.72);
    const castleWorld = coastToWorld(px, pz);
    const collider = { minX: castleWorld.x - 1.05, maxX: castleWorld.x + 1.05, minZ: castleWorld.z - 1.05, maxZ: castleWorld.z + 1.05, minY: py, maxY: py + 1.55, tag: "sandcastle" };
    ctx.world.boxes.push(collider);
    castles.push({ root: castleRoot, born: currentTime, collider });
    ctx.sfx?.sandcastle?.();
    spawnSandPuff(px, py + 0.15, pz);
    return true;
  }

  // A small pooled CPU particle system for castle construction.
  const puffCount = 160;
  const puffPositions = new Float32Array(puffCount * 3);
  const puffVelocity = new Float32Array(puffCount * 3);
  const puffLife = new Float32Array(puffCount);
  puffPositions.fill(-1000);
  const puffGeometry = new THREE.BufferGeometry();
  puffGeometry.setAttribute("position", new THREE.BufferAttribute(puffPositions, 3).setUsage(THREE.DynamicDrawUsage));
  puffGeometry.setAttribute("aLife", new THREE.BufferAttribute(puffLife, 1).setUsage(THREE.DynamicDrawUsage));
  const puffMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: makeSoftTexture("spray") } },
    vertexShader: `attribute float aLife;varying float vLife;void main(){vLife=aLife;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(90./max(1.,-mv.z),2.,28.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform sampler2D uMap;varying float vLife;void main(){float a=texture2D(uMap,gl_PointCoord).a*vLife*.65;if(a<.01)discard;gl_FragColor=vec4(.78,.65,.43,a);}`,
  });
  const puffs = new THREE.Points(puffGeometry, puffMaterial);
  puffs.name = "beach-sand-puffs";
  puffs.frustumCulled = false;
  root.add(puffs);
  let puffCursor = 0;
  function spawnSandPuff(x: number, y: number, z: number) {
    for (let i = 0; i < 42; i++) {
      const index = puffCursor++ % puffCount;
      const angle = rnd() * Math.PI * 2;
      const speed = 0.35 + rnd() * 1.1;
      puffPositions[index * 3] = x + (rnd() - 0.5) * 0.8;
      puffPositions[index * 3 + 1] = y;
      puffPositions[index * 3 + 2] = z + (rnd() - 0.5) * 0.8;
      puffVelocity[index * 3] = Math.cos(angle) * speed;
      puffVelocity[index * 3 + 1] = 0.65 + rnd() * 1.25;
      puffVelocity[index * 3 + 2] = Math.sin(angle) * speed;
      puffLife[index] = 0.65 + rnd() * 0.55;
    }
  }

  const daySky = new THREE.Color(0xb9e5f2);
  const goldSky = new THREE.Color(0xf3cfac);
  const nightSky = new THREE.Color(0x172b4c);
  const daySun = new THREE.Vector3(24, 6.5, 11).normalize();
  const goldSun = new THREE.Vector3(-25, 5.5, -8).normalize();
  const nightSun = new THREE.Vector3(16, 28, -14).normalize();
  ctx.anim.push({
    update(t, dt, worldX, _py, worldZ) {
      const local = worldToCoast(worldX, worldZ);
      const px = worldX > 1e5 ? 1e6 : local.x, pz = local.z;
      currentTime = t;
      const night = ctx.isNight?.() ?? false;
      const mode = ctx.dayMode?.() ?? "afternoon";
      oceanMaterial.uniforms.uTime.value = t;
      // Ocean and sand share a smoothly fading night multiplier.
      oceanMaterial.uniforms.uSky.value.lerp(night ? nightSky : mode === "day" ? daySky : goldSky, Math.min(1, dt * 2));
      if (ctx.fogColor) oceanMaterial.uniforms.uHorizon.value.copy(ctx.fogColor());
      oceanMaterial.uniforms.uSunDir.value.copy(mode === "day" ? daySun : mode === "afternoon" ? goldSun : nightSun);
      oceanMaterial.uniforms.uSun.value.setHex(night ? 0x9db8ff : mode === "day" ? 0xfff1d6 : 0xffc38a);
      oceanMaterial.uniforms.uRealFx.value = (ctx.realism?.isEnabled() ?? true) ? 1 : 0.25;
      beachUniforms.uTime.value = t;
      beachUniforms.uNight.value += ((night ? 1 : 0) - beachUniforms.uNight.value) * (1 - Math.exp(-dt * 3));
      coastalEffects.update(t, dt, px, pz, beachUniforms.uNight.value);
      spray.material.uniforms.uTime.value = t;
      spray.material.uniforms.uNight.value = night ? 1 : 0;
      const distance = Math.hypot(px - shoreX(pz), pz - 72);
      spray.points.visible = distance < 105 && px < 1e5;
      spray.material.uniforms.uVisible.value = THREE.MathUtils.clamp(1 - distance / 115, 0, 1);
      ocean.visible = px < 1e5 && Math.hypot(px - 72, pz - 72) < 300;
      for (const castle of castles) {
        const age = Math.max(0, t - castle.born);
        const scale = THREE.MathUtils.smoothstep(age, 0, 0.72);
        castle.root.scale.set(0.72 + scale * 0.28, Math.max(0.02, scale), 0.72 + scale * 0.28);
      }
      let puffActive = false;
      for (let i = 0; i < puffCount; i++) {
        if (puffLife[i] <= 0) continue;
        puffActive = true;
        puffLife[i] -= dt;
        puffVelocity[i * 3 + 1] -= 2.8 * dt;
        puffPositions[i * 3] += puffVelocity[i * 3] * dt;
        puffPositions[i * 3 + 1] += puffVelocity[i * 3 + 1] * dt;
        puffPositions[i * 3 + 2] += puffVelocity[i * 3 + 2] * dt;
        if (puffLife[i] <= 0) puffPositions[i * 3 + 1] = -1000;
      }
      puffs.visible = puffActive;
      if (puffActive) {
        puffGeometry.attributes.position.needsUpdate = true;
        puffGeometry.attributes.aLife.needsUpdate = true;
      }
    },
  });

  const up = new THREE.Vector3(0, 1, 0);
  const surfaceNormal = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  let splashCursor = 0;
  return {
    root,
    seat: { x: BEACH_SEAT.x, y: seatY, z: BEACH_SEAT.z, yaw: BEACH_SEAT.yaw, standX: BEACH_SEAT.x + 1.55, standZ: BEACH_SEAT.z },
    contains: inCoast,
    waterDepth,
    supportHeight(x, z) {
      if (!inCoast(x, z)) return null;
      const p = worldToCoast(x, z);
      const path = pathHeight(p.x, p.z);
      if (path !== null) return path;
      const height = sampleSand(p.x, p.z).y;
      return WATER_LEVEL - height > COAST.maxWadeDepth ? null : height;
    },
    sandAt(x, y, z) {
      if (!inCoast(x, z)) return false;
      const p = worldToCoast(x, z);
      if (pathHeight(p.x, p.z) !== null || p.x > shoreX(p.z) - .6) return false;
      return Math.abs(y - beachHeight(p.x, p.z)) < .55;
    },
    nearSeat(x, y, z) {
      return Math.hypot(x - BEACH_SEAT.x, z - BEACH_SEAT.z) < 1.5 && Math.abs(y - seatY) < 0.7;
    },
    proximity(x, _y, z) {
      const p = worldToCoast(x, z);
      const distance = Math.hypot(p.x - shoreX(p.z), (p.z - 75) * .65);
      return THREE.MathUtils.clamp(1 - distance / 65, 0, 1);
    },
    buildCastle(x, y, z, yaw) {
      const p = worldToCoast(x, z);
      return buildCastle(p.x, y, p.z, yaw + Math.PI / 2);
    },
    splash(x, z, strength, pan = 0, dirX = 0, dirZ = 1) {
      const depth = waterDepth(x, z);
      if (depth < 0.025 || depth > COAST.maxWadeDepth + 0.05) return false;
      const p = worldToCoast(x, z);
      beachUniforms.uSplashes.value[splashCursor++ % 12].set(p.x, p.z, currentTime, strength);
      // World direction → coast-local direction (local x = world +z,
      // local z = world −x), so the spray fans toward the way the visitor
      // is actually moving/kicking instead of a perfect symmetric ring.
      const len = Math.hypot(dirX, dirZ);
      const lx = len > 0.001 ? dirZ / len : 1;
      const lz = len > 0.001 ? -dirX / len : 0;
      coastalEffects.splash(p.x, p.z, strength, lx, lz);
      ctx.sfx?.waterSplash?.(strength, pan);
      return true;
    },
    footstep(x, _y, z, yaw, side) {
      if (!inCoast(x, z) || waterDepth(x, z) > .025) return;
      const p = worldToCoast(x, z), angle = yaw + Math.PI / 2;
      if (pathHeight(p.x, p.z) !== null) return;
      const fx = p.x + Math.cos(angle) * side * .12;
      const fz = p.z - Math.sin(angle) * side * .12;
      const hit = sampleSand(fx, fz);
      surfaceNormal.set(-hit.dx, 1, -hit.dz).normalize();
      dummy.position.set(fx, hit.y + .026, fz);
      dummy.quaternion.setFromUnitVectors(up, surfaceNormal);
      turn.setFromAxisAngle(up, angle);
      dummy.quaternion.multiply(turn);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      footprints.setMatrixAt(footprintIndex, dummy.matrix);
      footprintIndex = (footprintIndex + 1) % 256;
      footprintTotal = Math.min(256, footprintTotal + 1);
      footprints.count = footprintTotal;
      footprints.instanceMatrix.needsUpdate = true;
    },
    castleCount: () => castles.length,
    getDiagnostics: () => ({ footprints: footprintTotal, ...coastalEffects.diagnostics() }),
  };
}
