import * as THREE from "three";
import type { Ctx } from "./context";
import { group, makeRng, rbox } from "./lib";
import { addRealisticBush } from "./bushSystem";
import { cliffMaterial, plantAlpineForest, terrainSampler } from "./alpineForest";
import { turbulenceField } from "./pilotMath";
import { createCleanWaterMaterial } from "./realism";
import { realTex } from "./realtex";
import {
  createReflectiveWaterfallPool,
  createWaterfallParticleSystem,
  createWaterfallRibbonMaterial,
} from "./waterfallEffects";

/* ------------------------------------------------------------------ */
/*  Coordinate anchors — the massif sits behind the park, not on it     */
/* ------------------------------------------------------------------ */
export const MOUNTAIN_CENTER_X = -94;
export const MOUNTAIN_CENTER_Z = 62;
export const PLUNGE_POOL_X = -27.2;
export const PLUNGE_POOL_Z = 35.6;
export const WATERFALL_SOURCE = new THREE.Vector3(-48.0, 48.0, 44.8);
export const WATERFALL_MID = new THREE.Vector3(-39.6, 13.2, 41.1);
export const WATERFALL_LOWER = new THREE.Vector3(-32.1, 4.4, 37.8);
export const WATERFALL_IMPACT = new THREE.Vector3(-26.9, 0.18, 35.8);

const CHANNEL = [new THREE.Vector3(-52,48,46.6),WATERFALL_SOURCE,WATERFALL_MID,WATERFALL_LOWER,WATERFALL_IMPACT];

/** Fast deterministic value noise & ridged multifractal for sharp alpine crags. */
function hash2(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function ridgedFbm(x: number, z: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = smoothNoise(x * freq + 17.3 * i, z * freq - 11.7 * i);
    let r = 1.0 - Math.abs(n * 2.0 - 1.0);
    r = r * r * weight;
    weight = Math.min(1, Math.max(0.12, r * 1.65));
    sum += r * amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum;
}
function gaussian(x: number, z: number, cx: number, cz: number, radius: number) {
  const dx = x - cx;
  const dz = z - cz;
  return Math.exp(-(dx * dx + dz * dz) / radius);
}
function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = Math.max(0.0001, dx * dx + dz * dz);
  const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
  return { distance: Math.hypot(x - (ax + dx * t), z - (az + dz * t)), t };
}

/**
 * Heightfield for a huge alpine massif. The southern and eastern feet taper to
 * zero before the avenue and park promenade. A carved, three-shelf gorge keeps
 * the 48 m waterfall physically seated on rock at every tier.
 */
export function mountainHeight(x: number, z: number): number {
  const dx = x - MOUNTAIN_CENTER_X;
  const dz = z - MOUNTAIN_CENTER_Z;
  const edgeR = Math.hypot(dx / 87.0, dz / 66.0);
  if (edgeR >= 1.02 || (z < 24.0 && x > -54)) return 0;
  const easternFootMask = 1 - THREE.MathUtils.smoothstep(x, -27.0, -20.0);
  const perimeterMask = (1 - THREE.MathUtils.smoothstep(edgeR, 0.56, 1.0)) * Math.max(THREE.MathUtils.smoothstep(z, 24, 33.5), 1 - THREE.MathUtils.smoothstep(x,-69,-54)) * easternFootMask;

  // Smooth-max peaks form connected ridges instead of a pile of separate cones.
  const pMain = 95 * gaussian(x, z, -103, 56, 1080);
  const pNorth = 82 * gaussian(x, z, -76, 87, 915);
  const pWest = 104 * gaussian(x, z, -140, 43, 1360);
  const pSouth = 51 * gaussian(x, z, -72, 32, 830);
  const pEast = 37 * gaussian(x, z, -49, 64, 550);
  const pSource = 72 * gaussian(x, z, -58, 49, 435);
  const k = 0.18;
  let h =
    Math.log(
      Math.exp(pMain * k) + Math.exp(pNorth * k) + Math.exp(pWest * k) +
      Math.exp(pSouth * k) + Math.exp(pEast * k) + Math.exp(pSource * k),
    ) / k - Math.log(6) / k;
  h = Math.max(0, h);

  // Ridged arêtes, erosion gullies, fractal rock detail and geological strata.
  const ridge = ridgedFbm((x + 90) * 0.072, (z + 90) * 0.072, 5);
  const [, , turb, fbmVal] = turbulenceField((x + 80) * 0.043, (z + 80) * 0.043, 503);
  h *= 0.64 + ridge * 0.5 + turb * 0.12 + fbmVal * 0.1;
  // High-frequency eroded gullies and fractured ribs break up the broad cone
  // silhouettes while leaving the exact gorge shelves to be carved below.
  const crag = ridgedFbm((x + 130) * 0.21, (z + 130) * 0.21, 4) - 0.42;
  h += crag * Math.min(10.5, h * 0.24);
  if (h > 2.2) {
    const strataStep = 3.4;
    const band = h / strataStep;
    const stepped = (Math.floor(band) + Math.pow(band - Math.floor(band), 1.42)) * strataStep;
    h = h * 0.91 + stepped * 0.09;
  }
  h *= perimeterMask;
  const along=(x-WATERFALL_SOURCE.x)*.915-(z-WATERFALL_SOURCE.z)*.404;
  const across=Math.abs((x-WATERFALL_SOURCE.x)*.404+(z-WATERFALL_SOURCE.z)*.915);
  const hangingValley=(1-THREE.MathUtils.smoothstep(along,-1,6))*(1-THREE.MathUtils.smoothstep(across,6,21));
  h=Math.max(h,(48.4+Math.min(12,Math.max(0,-along)*.25))*hangingValley*perimeterMask);

  // The nearest channel segment alone owns its bed. Blending all three
  // overlapping shelves used to lower the source beneath its water surface.
  const points = CHANNEL;
  let nearest = Infinity, bed = 0, width = 0;
  for (let i = 1; i < points.length; i++) {
    const a=points[i-1], b=points[i];
    const hit=segmentDistance(x,z,a.x,a.z,b.x,b.z);
    if(hit.distance >= nearest) continue;
    nearest=hit.distance;
    const lip=THREE.MathUtils.smoothstep(hit.t, 0.015, .79);
    bed=THREE.MathUtils.lerp(a.y,b.y,lip)-.20;
    width=THREE.MathUtils.lerp(1.9,4.0,i/4);
  }
  const bank=THREE.MathUtils.smoothstep(nearest,width*.78,width+3.5);
  h=THREE.MathUtils.lerp(bed,h,bank);

  // Plunge-pool basin is cut only on the downstream side, preserving the lower lip.
  const poolDistance = Math.hypot(x - (PLUNGE_POOL_X + 1.25), z - PLUNGE_POOL_Z);
  if (poolDistance < 4.8) {
    const poolCut = 1 - THREE.MathUtils.smoothstep(poolDistance, 2.5, 4.8);
    const downstream = THREE.MathUtils.smoothstep(x, -30.0, -28.0);
    h *= 1 - poolCut * downstream * 0.99;
  }

  // Keep the stream, footbridge and culvert corridor perfectly flat.
  if (x > -34.2 && z > 39.2) {
    const cx = THREE.MathUtils.smoothstep(x, -34.2, -30.5);
    const cz = THREE.MathUtils.smoothstep(z, 39.2, 42.2);
    h *= 1 - cx * cz;
  }
  return Math.max(0, h);
}

/** Ballistic ribbon between two exact world-space lip and impact points. */
function makeCascadeBetween(
  top: THREE.Vector3,
  bottom: THREE.Vector3,
  topWidth: number,
  bottomWidth: number,
  lateralOffset = 0,
) {
  const dirXZ = new THREE.Vector2(bottom.x - top.x, bottom.z - top.z);
  const horizontalDistance = dirXZ.length();
  dirXZ.normalize();
  const side = new THREE.Vector2(-dirXZ.y, dirXZ.x);
  const start = top.clone().addScaledVector(new THREE.Vector3(side.x, 0, side.y), lateralOffset);
  const end = bottom.clone().addScaledVector(new THREE.Vector3(side.x, 0, side.y), lateralOffset);
  const dropHeight = Math.max(0.1, start.y - end.y);
  const totalTime = Math.sqrt((2 * dropHeight) / 9.81);
  const forwardSpeed = horizontalDistance / totalTime;
  const segsY = 42;
  const segsX = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segsY; iy++) {
    const v = iy / segsY;
    const time = v * totalTime;
    const horiz = forwardSpeed * time;
    const y = start.y - 0.5 * 9.81 * time * time;
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.72));
    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX;
      const off = (u - 0.5) * width;
      const bulge = Math.sin(v * Math.PI) * (.20 + .48 * Math.cos((u - .5) * 3.14) + .17 * Math.sin(u * 18 + v * 4));
      const ripple = Math.sin(u * Math.PI * 7 + v * 5.0) * .13 * Math.sin(v * Math.PI);
      positions.push(
        start.x + dirXZ.x * (horiz + bulge + ripple) + side.x * off,
        y,
        start.z + dirXZ.y * (horiz + bulge + ripple) + side.y * off,
      );
      uvs.push(u, v);
    }
  }
  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeStreamRibbon(
  curve: THREE.CatmullRomCurve3,
  yOffset: number,
  widthAt: (t: number) => number,
  segments = 72,
  uvRepeatY = 22,
  groundY?: (x: number, z: number) => number,
) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  // Station heights sampled from the terrain and smoothed along the run so
  // the ribbon hugs the ground instead of slicing through it.
  const stationY: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const pt = curve.getPoint(i / segments);
    stationY.push(groundY ? groundY(pt.x, pt.z) + yOffset : yOffset);
  }
  if (groundY) {
    for (let pass = 0; pass < 2; pass++) {
      const srcY = [...stationY];
      for (let i = 0; i <= segments; i++) {
        let sum = 0, n = 0;
        for (let k = -2; k <= 2; k++) {
          const j = Math.max(0, Math.min(segments, i + k));
          sum += srcY[j];
          n++;
        }
        stationY[i] = sum / n;
      }
    }
  }
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPoint(t);
    const tan = curve.getTangent(t).setY(0).normalize();
    const side = new THREE.Vector3().crossVectors(up, tan).normalize();
    const hw = widthAt(t) * 0.5;
    for (const s of [-1, 1]) {
      positions.push(pt.x + side.x * s * hw, stationY[i], pt.z + side.z * s * hw);
      normals.push(0, 1, 0);
      uvs.push(s < 0 ? 0 : 1, t * uvRepeatY);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function makeSplashTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.45, "rgba(225,244,252,0.68)");
  grad.addColorStop(1, "rgba(210,238,250,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build the huge mountain, high waterfall, reflective pool, stream and FX. */
export function buildParkMountainAndWaterfall(ctx: Ctx) {
  const M = ctx.mats;
  const root = group(ctx.root, 0, 0, 0, 0, "park-mountain-waterfall");
  root.userData.noMerge = true;

  /* 1. Huge high-resolution displaced massif */
  const mSizeX = 181;
  const mSizeZ = 137;
  const mGeo = new THREE.PlaneGeometry(mSizeX, mSizeZ, 228, 173);
  mGeo.rotateX(-Math.PI / 2);
  const pos = mGeo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + MOUNTAIN_CENTER_X;
    const wz = pos.getZ(i) + MOUNTAIN_CENTER_Z;
    const h = mountainHeight(wx, wz);
    pos.setY(i, h);
    const v = 0.88 + 0.18 * smoothNoise(wx * 0.22, wz * 0.22);
    col.setRGB(v, v, v);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  mGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  // Remove the unused rectangular plane outside the natural footprint so no
  // flat mountain-material sheet covers the avenue, lawn or neighbouring plots.
  const sourceIndex = mGeo.getIndex();
  if (sourceIndex) {
    const kept: number[] = [];
    for (let i = 0; i < sourceIndex.count; i += 3) {
      let keep = false;
      for (let j = 0; j < 3; j++) {
        const vi = sourceIndex.getX(i + j);
        const wx = pos.getX(vi) + MOUNTAIN_CENTER_X;
        const wz = pos.getZ(vi) + MOUNTAIN_CENTER_Z;
        const edge = Math.hypot((wx - MOUNTAIN_CENTER_X) / 87, (wz - MOUNTAIN_CENTER_Z) / 66);
        if (pos.getY(vi) > .007 && edge < 1.02 && wx < -19.5) keep = true;
      }
      if (keep) kept.push(sourceIndex.getX(i), sourceIndex.getX(i + 1), sourceIndex.getX(i + 2));
    }
    mGeo.setIndex(kept);
  }
  mGeo.computeVertexNormals();
  const mountain = new THREE.Mesh(mGeo, cliffMaterial());
  mountain.position.set(MOUNTAIN_CENTER_X, -0.03, MOUNTAIN_CENTER_Z);
  mountain.receiveShadow = true;
  mountain.castShadow = true;
  mountain.name = "park-mountain";
  const terrainBounds = new THREE.Box3();
  const vertex = new THREE.Vector3();
  const used = mGeo.index!;
  for(let i=0;i<used.count;i++) terrainBounds.expandByPoint(vertex.fromBufferAttribute(pos,used.getX(i)).add(mountain.position));
  terrainBounds.expandByScalar(.25);
  mountain.intersectsFrustum = f => f.intersectsBox(terrainBounds);
  root.add(mountain);
  // Keep one continuous heightfield for walking and ray baking, but submit
  // only the visible patches of it to the graphics pipeline.
  mountain.visible=false;
  const patches=new Map<string,number[]>();
  for(let i=0;i<used.count;i+=3){
    const a=used.getX(i),key=`${Math.floor(pos.getX(a)/20)},${Math.floor(pos.getZ(a)/20)}`;
    const tri=patches.get(key)??[];tri.push(a,used.getX(i+1),used.getX(i+2));patches.set(key,tri);
  }
  for(const indices of patches.values()){
    const g=new THREE.BufferGeometry();g.attributes={...mGeo.attributes};g.setIndex(indices);
    const box=new THREE.Box3();for(const i of indices)box.expandByPoint(vertex.fromBufferAttribute(pos,i));
    g.boundingBox=box.clone().expandByScalar(.25);g.boundingSphere=g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const tile=new THREE.Mesh(g,mountain.material);tile.position.copy(mountain.position);tile.castShadow=tile.receiveShadow=true;tile.name='alpine-cliff-patch';
    box.translate(tile.position).expandByScalar(.25);tile.intersectsFrustum=f=>f.intersectsBox(box);root.add(tile);
  }

  /* 2. Grounded rock outcrops and waterfall lips */
  const rockGeo = new THREE.DodecahedronGeometry(1, 2);
  const rPos = rockGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const rx = rPos.getX(i), ry = rPos.getY(i), rz = rPos.getZ(i);
    const n = 0.82 + 0.34 * smoothNoise(rx * 2.7 + ry * 1.9, rz * 2.7 - ry * 1.3);
    rPos.setXYZ(i, rx * n, ry * n * 0.82, rz * n);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x70767a,
    map: realTex.granite([2, 2]),
    normalMap: realTex.graniteNormal([2, 2]),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.9,
    envMapIntensity: 0.42,
  });
  const wetRockMat = new THREE.MeshStandardMaterial({
    color: 0x687479,
    map: realTex.granite([2, 2]),
    normalMap: realTex.graniteNormal([2, 2]),
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.34,
    metalness: 0.025,
    envMapIntensity: 0.82,
  });
  const rnd = makeRng(808);
  const dummy = new THREE.Object3D();
  const groundedRock = (bx: number, bz: number, sx: number, sy: number, sz: number, sink = 0.38): [number, number, number, number, number, number] => [
    bx, Math.max(0.16, mountainHeight(bx, bz) - sy * sink), bz, sx, sy, sz,
  ];

  // Only low shoreline stones remain here. High outcrops are part of the
  // displaced massif itself, keeping the falling water completely unobstructed.
  const wetSpecs: [number, number, number, number, number, number][] = [];
  for (const [x, z] of [[-31.8, 38.5], [-30.5, 31.8], [-26.0, 30.5], [-22.8, 33.0], [-22.5, 37.5], [-28.5, 40.5]]) {
    wetSpecs.push(groundedRock(x, z, 0.62 + rnd() * 0.35, 0.42 + rnd() * 0.25, 0.58 + rnd() * 0.3, 0.3));
  }
  const wetBoulders = new THREE.InstancedMesh(rockGeo, wetRockMat, wetSpecs.length);
  wetSpecs.forEach(([bx, by, bz, sx, sy, sz], i) => {
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(rnd() * 0.22, rnd() * Math.PI * 2, rnd() * 0.22);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    wetBoulders.setMatrixAt(i, dummy.matrix);
  });
  wetBoulders.instanceMatrix.needsUpdate = true;
  wetBoulders.castShadow = true;
  wetBoulders.receiveShadow = true;
  wetBoulders.name = "waterfall-wet-boulders";
  root.add(wetBoulders);

  const drySpecs: [number, number, number, number, number, number][] = [];
  for(let i=0;i<80;i++){
    const x=-28-rnd()*31,z=26+rnd()*31,h=mountainHeight(x,z);
    if(h>.2 && h<7 && Math.hypot(x-PLUNGE_POOL_X,z-PLUNGE_POOL_Z)>5.8)drySpecs.push(groundedRock(x,z,.5+rnd()*.4,.3+rnd()*.3,.5+rnd()*.3));
  }

  const sampleGround = terrainSampler(mGeo, MOUNTAIN_CENTER_X, MOUNTAIN_CENTER_Z);
  ctx.world.terrainHeight = sampleGround;
  root.userData.planting = plantAlpineForest(root, sampleGround);

  // Collision follows the massive foot, while the viewing shore remains open.
  ctx.world.box(-31.8, -22.8, 30.8, 40.5, 0, 1.5, "waterfall plunge pool");

  /* 4. Huge three-tier waterfall, with side veils */
  const fallMaterials = [
    createWaterfallRibbonMaterial({ speed: 0.92, opacity: 0.78, hue: 0x3b9ead }),
    createWaterfallRibbonMaterial({ speed: 1.08, opacity: 0.82, hue: 0x43a8b5 }),
    createWaterfallRibbonMaterial({ speed: 1.22, opacity: 0.86, hue: 0x4ab4bd }),
  ];
  const veilMaterials = [
    createWaterfallRibbonMaterial({ speed: 0.86, opacity: 0.3, hue: 0x3b9ead }),
    createWaterfallRibbonMaterial({ speed: 1.0, opacity: 0.34, hue: 0x43a8b5 }),
    createWaterfallRibbonMaterial({ speed: 1.14, opacity: 0.38, hue: 0x4ab4bd }),
  ];
  const allFallMaterials = [...fallMaterials, ...veilMaterials];
  const addFall = (top: THREE.Vector3, bottom: THREE.Vector3, topWidth: number, bottomWidth: number, matIndex: number, name: string, offset = 0, veil = false) => {
    const mesh = new THREE.Mesh(
      makeCascadeBetween(top, bottom, veil ? topWidth * 0.24 : topWidth, veil ? bottomWidth * 0.3 : bottomWidth, offset),
      veil ? veilMaterials[matIndex] : fallMaterials[matIndex],
    );
    mesh.name = name;
    mesh.renderOrder = 4;
    root.add(mesh);
    return mesh;
  };
  addFall(WATERFALL_SOURCE, WATERFALL_MID, 4.3, 6.6, 0, "park-waterfall-upper");
  addFall(WATERFALL_SOURCE, WATERFALL_MID, 2.9, 4.7, 0, "park-waterfall-upper-veil-left", -3.1, true);
  addFall(WATERFALL_SOURCE, WATERFALL_MID, 2.9, 4.7, 0, "park-waterfall-upper-veil-right", 3.1, true);
  addFall(WATERFALL_MID, WATERFALL_LOWER, 5.4, 6.7, 1, "park-waterfall-middle");
  addFall(WATERFALL_MID, WATERFALL_LOWER, 4.5, 5.9, 1, "park-waterfall-middle-veil-left", -4.0, true);
  addFall(WATERFALL_MID, WATERFALL_LOWER, 4.5, 5.9, 1, "park-waterfall-middle-veil-right", 4.0, true);
  addFall(WATERFALL_LOWER, WATERFALL_IMPACT, 5.7, 7.3, 2, "park-waterfall-main");
  addFall(WATERFALL_LOWER, WATERFALL_IMPACT, 5.7, 7.3, 2, "park-waterfall-main-veil-left", -5.0, true);
  addFall(WATERFALL_LOWER, WATERFALL_IMPACT, 5.7, 7.3, 2, "park-waterfall-main-veil-right", 5.0, true);

  // High source, middle catch basin and lower lip pools.
  const addPool = (center: THREE.Vector3, radius: number, name: string, deep: number, shallow: number) => {
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 40),
      createCleanWaterMaterial({ deep, shallow, speed: 1.15, scale: 2.4, opacity: 0.9, circularFade: true }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.copy(center);
    pool.material.side = THREE.FrontSide;
    pool.name = name;
    root.add(pool);
    return pool;
  };
  addPool(new THREE.Vector3(WATERFALL_SOURCE.x, 48.06, WATERFALL_SOURCE.z), 2.8, "waterfall-upper-spring", 0x0b4b5c, 0x4caab8);
  addPool(new THREE.Vector3(WATERFALL_MID.x, WATERFALL_MID.y + .04, WATERFALL_MID.z), 3.1, "waterfall-mid-catch-pool", 0x0b4a59, 0x52b6c2);
  addPool(new THREE.Vector3(WATERFALL_LOWER.x, WATERFALL_LOWER.y + .04, WATERFALL_LOWER.z), 2.2, "waterfall-lower-lip-pool", 0x0a4354, 0x45a8b5);

  /* 5. Reflective plunge pool and stream */
  const poolFloor = new THREE.Mesh(new THREE.CircleGeometry(5.3, 48), wetRockMat);
  poolFloor.rotation.x = -Math.PI / 2;
  poolFloor.position.set(PLUNGE_POOL_X, 0.04, PLUNGE_POOL_Z);
  poolFloor.receiveShadow = true;
  root.add(poolFloor);
  const reflectivePool = createReflectiveWaterfallPool(root, [PLUNGE_POOL_X, 0.19, PLUNGE_POOL_Z], 5.05);

  const splashTex = makeSplashTexture();
  const churns: THREE.Mesh[] = [];
  for (const [x, y, z, radius] of [
    [WATERFALL_MID.x, WATERFALL_MID.y + .06, WATERFALL_MID.z, 2.4],
    [WATERFALL_LOWER.x, WATERFALL_LOWER.y + .06, WATERFALL_LOWER.z, 2.0],
    [WATERFALL_IMPACT.x, 0.23, WATERFALL_IMPACT.z, 3.5],
  ] as [number, number, number, number][]) {
    const churn = new THREE.Mesh(
      new THREE.RingGeometry(0.35, radius, 40),
      new THREE.MeshBasicMaterial({ map: splashTex, color: 0xf4fbff, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    churn.rotation.x = -Math.PI / 2;
    churn.position.set(x, y, z);
    churn.renderOrder = 3;
    root.add(churn);
    churns.push(churn);
  }

  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-25.9, 0, 39.7),
    new THREE.Vector3(-25.1, 0, 41.0),
    new THREE.Vector3(-26.0, 0, 42.4),
    new THREE.Vector3(-29.2, 0, 46.2),
    new THREE.Vector3(-28.2, 0, 51.8),
    new THREE.Vector3(-25.6, 0, 59.5),
    new THREE.Vector3(-22.5, 0, 69.5),
    new THREE.Vector3(-23.4, 0, 74.5),
    new THREE.Vector3(-24.8, 0, 80.5),
  ]);
  // Terrain heights easing down to the ocean surface at the stream mouth, so
  // the water visibly runs from the falls, through the park, into the sea.
  const streamGround = (x: number, z: number) => {
    const g = sampleGround(x, z);
    const endBlend = THREE.MathUtils.smoothstep(z, 70, 80);
    return g * (1 - endBlend) + 0.14 * endBlend;
  };
  const bedMesh = new THREE.Mesh(
    makeStreamRibbon(streamCurve, -0.04, (t) => 3.1 + Math.sin(t * 7) * 0.35 + t * 0.9, 72, 22, streamGround),
    new THREE.MeshStandardMaterial({ color: 0x343b3b, map: realTex.soil([4, 18]), roughness: 0.95 }),
  );
  bedMesh.receiveShadow = true;
  bedMesh.name = "waterfall-stream-bed";
  root.add(bedMesh);
  const streamWater = new THREE.Mesh(
    makeStreamRibbon(streamCurve, 0.09, (t) => 2.5 + Math.sin(t * 7) * 0.28 + t * 0.8, 72, 22, streamGround),
    createCleanWaterMaterial({ deep: 0x094a5c, shallow: 0x4cb0bc, speed: 1.5, scale: 1.5, opacity: 0.88, flowDir: [0.11, 1.0], flowSpeed: 0.9, uvEdgeFade: true }),
  );
  streamWater.name = "waterfall-stream-flow-water";
  root.add(streamWater);

  const dryBoulders = new THREE.InstancedMesh(rockGeo, rockMat, drySpecs.length + 40);
  let bIdx = 0;
  drySpecs.forEach(([bx, by, bz, sx, sy, sz]) => {
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(rnd() * 0.35, rnd() * Math.PI * 2, rnd() * 0.35);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    dryBoulders.setMatrixAt(bIdx++, dummy.matrix);
  });
  for (let i = 0; i < 19; i++) {
    const t = 0.05 + (i / 19) * 0.9;
    const pt = streamCurve.getPoint(t);
    const tan = streamCurve.getTangent(t).setY(0).normalize();
    const side = new THREE.Vector3(-tan.z, 0, tan.x);
    for (const s of [-1, 1]) {
      if (bIdx < dryBoulders.count) {
        const dist = 1.35 + rnd() * 0.5;
        dummy.position.set(pt.x + side.x * s * dist, 0.15, pt.z + side.z * s * dist);
        dummy.rotation.set(rnd() * 0.6, rnd() * Math.PI * 2, rnd() * 0.6);
        dummy.scale.set(0.4 + rnd() * 0.4, 0.24 + rnd() * 0.24, 0.36 + rnd() * 0.38);
        dummy.updateMatrix();
        dryBoulders.setMatrixAt(bIdx++, dummy.matrix);
      }
      if (i % 2 === 0 && pt.z < 45) {
        addRealisticBush(ctx, pt.x + side.x * s * 1.9, 0.24, pt.z + side.z * s * 1.9, 0.32, 0.46, 2300 + i * 2 + (s > 0 ? 1 : 0), "green", 12);
      }
    }
  }
  dryBoulders.count = bIdx;
  dryBoulders.instanceMatrix.needsUpdate = true;
  dryBoulders.receiveShadow = true;
  dryBoulders.name = "mountain-stream-boulders";
  root.add(dryBoulders);

  /* 6. Arched footbridge */
  const brT = 0.2;
  const brPt = streamCurve.getPoint(brT);
  const brTan = streamCurve.getTangent(brT).setY(0).normalize();
  const bridge = group(root, brPt.x, 0, brPt.z, Math.atan2(brTan.x, brTan.z), "park-stream-bridge");
  for (const s of [-1, 1]) rbox(bridge, 0.72, 0.45, 1.55, M.stone, s * 1.78, 0.2, 0, 0.04, { cast: false });
  for (let i = 0; i < 11; i++) {
    const u = i / 10 - 0.5;
    const archY = 0.48 + Math.cos(u * Math.PI) * 0.28;
    rbox(bridge, 0.29, 0.055, 1.38, M.teak, u * 3.15, archY, 0, 0.015, { rz: -Math.sin(u * Math.PI) * 0.22, cast: false });
  }
  for (const sz of [-0.63, 0.63]) {
    for (const px of [-1.45, 0, 1.45]) {
      const yBase = 0.48 + Math.cos((px / 3.15) * Math.PI) * 0.28;
      rbox(bridge, 0.06, 0.74, 0.06, M.walnutDark, px, yBase + 0.35, sz, 0.01, { cast: false });
    }
    rbox(bridge, 3.15, 0.055, 0.07, M.walnut, 0, 1.24, sz, 0.015, { cast: false });
  }

  /* 7. GPU particle emitters at every impact and along the high veil */
  const particles = createWaterfallParticleSystem([
    { position: [WATERFALL_SOURCE.x, 48.1, WATERFALL_SOURCE.z], count: 36, kind: "mist", spread: 2.2, velocity: [0.3, 0.5, 0] },
    { position: [WATERFALL_MID.x, WATERFALL_MID.y + .12, WATERFALL_MID.z], count: 230, kind: "spray", spread: 2.4, velocity: [0.5, 2.8, 0] },
    { position: [WATERFALL_MID.x, WATERFALL_MID.y + .18, WATERFALL_MID.z], count: 58, kind: "mist", spread: 2.8, velocity: [0.2, 0.65, 0] },
    { position: [WATERFALL_LOWER.x, WATERFALL_LOWER.y + .12, WATERFALL_LOWER.z], count: 230, kind: "spray", spread: 2.8, velocity: [0.6, 3.0, 0] },
    { position: [WATERFALL_IMPACT.x, 0.3, WATERFALL_IMPACT.z], count: 420, kind: "spray", spread: 3.8, velocity: [0.8, 4.2, 0] },
    { position: [WATERFALL_IMPACT.x, 0.5, WATERFALL_IMPACT.z], count: 102, kind: "mist", spread: 4.2, velocity: [0.35, 0.8, 0] },
  ]);
  const depths = new Uint8Array(128*128);
  for(let z=0;z<128;z++)for(let x=0;x<128;x++)depths[z*128+x]=Math.round(Math.max(0,sampleGround(-58+(x+.5)*42/128,25+(z+.5)*30/128))/112*255);
  const bedDepth = new THREE.DataTexture(depths,128,128,THREE.RedFormat);
  bedDepth.magFilter=bedDepth.minFilter=THREE.LinearFilter;bedDepth.needsUpdate=true;
  (particles.points.material as THREE.ShaderMaterial).uniforms.uBedHeight.value = bedDepth;
  root.add(particles.points);

  /* 8. Live update: all waterfall effects and reflection uniforms */
  const daySky = new THREE.Color(0xd9f1ff);
  const nightSky = new THREE.Color(0x405d88);
  ctx.anim.push({
    update(t, dt, px, _py, pz) {
      const isNight = ctx.isNight?.() ?? false;
      const enabled = ctx.realism?.isEnabled() ?? true;
      for (const mat of allFallMaterials) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uRealFx.value = enabled ? 1 : 0;
        mat.uniforms.uSky.value.lerp(isNight ? nightSky : daySky, Math.min(1, dt * 2.0));
        mat.uniforms.uFoam.value.setHex(isNight ? 0x6e87a6 : 0xf4fbff);
      }
      reflectivePool.update(t, px, pz, isNight, enabled, ctx.highFidelity?.() ?? false);
      particles.update(t, dt, px, pz, enabled, isNight);
      churns.forEach((churn, i) => churn.scale.setScalar(0.94 + Math.sin(t * (5.5 + i) + i) * 0.09));
    },
  });
}
