import * as THREE from "three";
import type { Ctx } from "./context";
import { GATE_G1, GATE_G2, ROAD0, ROAD1, WALK_N0, WALK_S1 } from "./streetCoords";
import { TAU, ball, box, cyl, group, materialCache, planeMesh, pointLight, rbox } from "./lib";
import { realTex } from "./realtex";

/* ------------------------------------------------------------------ */
/*  Society avenue — kerbs, footpaths, crossing, lamps and signposts    */
/* ------------------------------------------------------------------ */

const MID = (ROAD0 + ROAD1) / 2;
const LANE_WEST = ROAD0 + (ROAD1 - ROAD0) * 0.25; // right-hand traffic: westbound on the north half
const LANE_EAST = ROAD1 - (ROAD1 - ROAD0) * 0.25;
/** Crossing pulled clear of the car-gate apron and centred on the west garden frontage. */
const CROSS_X = -3.6;
const BUMPS = [-17, 18];

function flat(ctx: Ctx, mat: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  ctx.root.add(m);
  return m;
}

function strip(
  ctx: Ctx,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  bottom: number,
  z: number,
  ry = 0,
) {
  return box(ctx.root, w, h, d, mat, x, bottom + h / 2, z, { ry, cast: false, receive: true });
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const SIGN_BACKING = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.6, roughness: 0.4 });

export function buildAvenue(ctx: Ctx) {
  const asphalt = new THREE.MeshStandardMaterial({
    map: realTex.asphalt([26, 4]),
    normalMap: realTex.asphaltNormal([26, 4]),
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: realTex.asphaltRoughness([26, 4]),
    roughness: 1,
    envMapIntensity: 0.22,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: realTex.pavers([36, 2]),
    color: 0xd8cbb2,
    normalMap: realTex.paversNormal([36, 2]),
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: realTex.paversRoughness([36, 2]),
    roughness: 0.94,
    envMapIntensity: 0.25,
  });
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xb9b1a3, roughness: 0.86 });
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x9d9689, roughness: 0.9 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe9e3d7, roughness: 0.82 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xe6a62e, roughness: 0.72 });
  const charcoal = new THREE.MeshStandardMaterial({ color: 0x201f1d, roughness: 0.82 });
  const amberGlow = new THREE.MeshBasicMaterial({ color: 0xffc668, toneMapped: false });

  /* ------------------------------ carriageway ------------------------------ */
  flat(ctx, asphalt, -56, 56, ROAD0, ROAD1, 0.008);
  flat(ctx, sidewalkMat, -56, 56, WALK_N0, ROAD0, 0.036);
  flat(ctx, sidewalkMat, -56, 56, ROAD1, WALK_S1, 0.036);
  // slim dark edging course on both footpaths, just inside the kerb
  strip(ctx, new THREE.MeshStandardMaterial({ color: 0x8a8276, roughness: 0.9 }), 112, 0.006, 0.045, 0, 0.035, WALK_N0 + 0.075);
  strip(ctx, new THREE.MeshStandardMaterial({ color: 0x8a8276, roughness: 0.9 }), 112, 0.006, 0.045, 0, 0.035, WALK_S1 - 0.075);

  /* --------------------------------- kerbs --------------------------------- */
  const kerb = (z: number, x0: number, x1: number) => strip(ctx, kerbMat, x1 - x0, 0.12, 0.16, (x0 + x1) / 2, 0, z);
  const kerbRun = (z: number, gaps: [number, number][]) => {
    let cur = -56;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > cur + 0.05) kerb(z, cur, a);
      cur = Math.max(cur, b);
    }
    if (cur < 56 - 0.05) kerb(z, cur, 56);
  };
  const crossGap: [number, number] = [CROSS_X - 1.55, CROSS_X + 1.55];
  // North kerb is dropped at both gate aprons (G1, G2) and at the zebra crossing.
  kerbRun(ROAD0, [
    crossGap,
    [GATE_G1[0] - 0.2, GATE_G1[1] + 0.2],
    [GATE_G2[0] - 0.2, GATE_G2[1] + 0.2],
  ]);
  // The park-side kerb is only dropped at the crossing.
  kerbRun(ROAD1, [crossGap]);
  // Shallow dropped-kerb ramps either side of the zebra crossing
  for (const z of [ROAD0 - 0.2, ROAD1 + 0.2]) strip(ctx, rampMat, 2.9, 0.03, 0.5, CROSS_X, 0.001, z);

  /* ------------------------------ lane markings ----------------------------- */
  for (const z of [ROAD0 + 0.34, ROAD1 - 0.34]) strip(ctx, lineMat, 112, 0.008, 0.1, 0, 0.011, z);
  // dashed centre line, broken for the zebra and the two speed breakers
  for (let x = -53.5; x <= 53.5; x += 4.5) {
    if (Math.abs(x - CROSS_X) < 2.7 || BUMPS.some((b) => Math.abs(x - b) < 1.5)) continue;
    strip(ctx, lineMat, 2.35, 0.008, 0.11, x, 0.011, MID);
  }
  // zebra crossing: seven bars distributed evenly across the full carriageway
  const bars = 7;
  for (let i = 0; i < bars; i++) {
    const z = ROAD0 + 0.8 + (i / (bars - 1)) * (ROAD1 - ROAD0 - 1.6);
    strip(ctx, lineMat, 2.6, 0.01, 0.42, CROSS_X, 0.012, z);
  }
  // stop lines in the approaching lane only
  const laneDepth = (ROAD1 - ROAD0) / 2 - 0.8;
  strip(ctx, lineMat, 0.38, 0.01, laneDepth, CROSS_X + 2.05, 0.012, LANE_WEST); // westbound traffic
  strip(ctx, lineMat, 0.38, 0.01, laneDepth, CROSS_X - 2.05, 0.012, LANE_EAST); // eastbound traffic

  // painted lane arrows (eastbound in the park-side lane, westbound alongside the plot)
  const arrowTex = (dir: 1 | -1) =>
    canvasTex(256, 128, (g) => {
      g.clearRect(0, 0, 256, 128);
      g.fillStyle = "rgba(236,230,220,0.92)";
      g.save();
      if (dir < 0) {
        g.translate(256, 0);
        g.scale(-1, 1);
      }
      g.fillRect(28, 48, 128, 32);
      g.beginPath();
      g.moveTo(148, 22);
      g.lineTo(232, 64);
      g.lineTo(148, 106);
      g.closePath();
      g.fill();
      g.restore();
    });
  const arrowE = new THREE.MeshBasicMaterial({ map: arrowTex(1), transparent: true, depthWrite: false, toneMapped: false });
  const arrowW = new THREE.MeshBasicMaterial({ map: arrowTex(-1), transparent: true, depthWrite: false, toneMapped: false });
  for (const ax of [-32, -13, 26, 39]) {
    planeMesh(ctx.root, 2.2, 1.1, arrowE, ax, 0.021, LANE_EAST, -Math.PI / 2, 0, 0);
    planeMesh(ctx.root, 2.2, 1.1, arrowW, ax, 0.021, LANE_WEST, -Math.PI / 2, 0, 0);
  }

  // amber-and-white speed breakers
  for (const bx of BUMPS) {
    strip(ctx, charcoal, 1.3, 0.06, ROAD1 - ROAD0 - 0.18, bx, 0.01, MID);
    for (let s = 0; s < 6; s++) {
      const z = ROAD0 + 0.55 + (s / 5) * (ROAD1 - ROAD0 - 1.1);
      strip(ctx, s % 2 === 0 ? amberMat : lineMat, 0.62, 0.063, 0.36, bx, 0.012, z);
    }
  }

  /* ---------------------- drainage, studs & cat's eyes ---------------------- */
  for (const gx of [-45, -31, -19, 12, 26, 43]) {
    for (const gz of [ROAD0 + 0.46, ROAD1 - 0.46]) {
      strip(ctx, materialCache.iron, 0.52, 0.012, 0.3, gx, 0.01, gz);
      for (let s = 0; s < 4; s++) strip(ctx, charcoal, 0.04, 0.015, 0.24, gx - 0.16 + s * 0.11, 0.011, gz);
    }
  }
  for (let x = -36; x <= 36; x += 4.5) {
    if (Math.abs(x - CROSS_X) < 2.8 || BUMPS.some((b) => Math.abs(x - b) < 1.5)) continue;
    strip(ctx, materialCache.steel, 0.12, 0.014, 0.12, x, 0.012, MID);
    strip(ctx, amberGlow, 0.06, 0.006, 0.04, x, 0.027, MID);
  }

  /* -------------------------------- signposts ------------------------------- */
  const addSign = (
    x: number,
    z: number,
    yaw: number,
    w: number,
    h: number,
    tex: THREE.Texture,
    poleH = 2.3,
    octagonal = false,
  ) => {
    const g = group(ctx.root, x, 0.036, z, yaw);
    cyl(g, 0.1, 0.12, 0.07, kerbMat, 0, 0.035, 0, { seg: 12, cast: false });
    cyl(g, 0.032, 0.036, poleH, materialCache.steel, 0, poleH / 2, 0, { seg: 12, cast: true });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.1, transparent: true, side: THREE.DoubleSide });
    if (octagonal) {
      const geo = new THREE.CylinderGeometry(w / 2, w / 2, 0.025, 8);
      geo.rotateX(Math.PI / 2);
      geo.rotateZ(Math.PI / 8);
      const board = new THREE.Mesh(geo, SIGN_BACKING);
      board.position.set(0, poleH, 0.025);
      g.add(board);
      planeMesh(g, w * 0.96, h * 0.96, mat, 0, poleH, 0.042);
      planeMesh(g, w * 0.96, h * 0.96, mat, 0, poleH, 0.008, 0, Math.PI);
    } else {
      box(g, w + 0.03, h + 0.03, 0.024, SIGN_BACKING, 0, poleH, 0.024, { cast: false });
      planeMesh(g, w, h, mat, 0, poleH, 0.04);
      planeMesh(g, w, h, mat, 0, poleH, 0.008, 0, Math.PI);
    }
    ctx.world.box(x - 0.11, x + 0.11, z - 0.11, z + 0.11, 0, poleH, "road sign");
  };

  const stopTex = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#b81d24";
    g.strokeStyle = "#ffffff";
    g.lineWidth = 14;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const px = w / 2 + Math.cos(a) * 116;
      const py = h / 2 + Math.sin(a) * 116;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#ffffff";
    g.font = "700 66px Manrope, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("STOP", w / 2, h / 2 + 2);
  });
  const speedTex = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#ffffff";
    g.strokeStyle = "#c01f27";
    g.lineWidth = 28;
    g.beginPath();
    g.arc(w / 2, h / 2, 108, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = "#18181a";
    g.font = "800 108px Manrope, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("20", w / 2, h / 2 - 4);
    g.font = "700 24px Manrope, Arial, sans-serif";
    g.fillText("KM/H", w / 2, h / 2 + 64);
  });
  const pedTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#1d4e89";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 10;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(w / 2, 34);
    g.lineTo(w - 30, h - 42);
    g.lineTo(30, h - 42);
    g.closePath();
    g.fill();
    g.fillStyle = "#18181a";
    for (let i = 0; i < 4; i++) g.fillRect(72 + i * 32, h - 72, 18, 22);
    g.beginPath();
    g.arc(w / 2, 110, 14, 0, TAU);
    g.fill();
    g.fillRect(w / 2 - 7, 126, 14, 42);
  });
  const bumpTex = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#f2b724";
    g.strokeStyle = "#1f1d1a";
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(w / 2, 12);
    g.lineTo(w - 12, h / 2);
    g.lineTo(w / 2, h - 12);
    g.lineTo(12, h / 2);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#18181a";
    g.beginPath();
    g.moveTo(54, 158);
    g.quadraticCurveTo(w / 2, 82, w - 54, 158);
    g.closePath();
    g.fill();
    g.fillRect(46, 156, w - 92, 12);
  });
  const noParkTex = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#1d4e89";
    g.strokeStyle = "#c01f27";
    g.lineWidth = 26;
    g.beginPath();
    g.arc(w / 2, h / 2, 108, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = "#ffffff";
    g.font = "800 120px Manrope, Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("P", w / 2, h / 2 + 4);
    g.strokeStyle = "#c01f27";
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(56, 56);
    g.lineTo(w - 56, h - 56);
    g.stroke();
  });

  // Signposts are all on footpaths (never the carriageway or any driveway apron).
  // yaw 0 faces the road from the north footpath; yaw PI faces the road from the park side.
  const NK = ROAD0 - 0.24;
  const SK = ROAD1 + 0.24;
  addSign(CROSS_X + 2.75, NK, 0, 0.68, 0.68, stopTex, 2.35, true); // westbound stop, clear of G1 & G2
  addSign(CROSS_X - 3.0, SK, Math.PI, 0.68, 0.68, stopTex, 2.35, true); // eastbound stop
  addSign(20.5, NK, 0, 0.6, 0.6, speedTex, 2.3);
  addSign(-20.5, SK, Math.PI, 0.6, 0.6, speedTex, 2.3);
  addSign(CROSS_X + 1.75, NK, 0, 0.56, 0.56, pedTex, 2.25);
  addSign(CROSS_X - 1.75, SK, Math.PI, 0.56, 0.56, pedTex, 2.25);
  addSign(21.0, NK, 0, 0.58, 0.58, bumpTex, 2.2); // before the 18 m breaker for westbound traffic
  addSign(-20.0, SK, Math.PI, 0.58, 0.58, bumpTex, 2.2); // before the -17 m breaker for eastbound traffic
  addSign(-8.0, NK, 0, 0.52, 0.52, noParkTex, 2.15); // clear of gate G1 and both aprons

  /* ------------------------- heritage street namepost ------------------------ */
  const streetTex = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = "#1b2620";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#d9bd88";
    g.lineWidth = 8;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = "#f6ebd4";
    g.font = "600 44px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("DIKU LANE", w / 2, h / 2 - 12);
    g.fillStyle = "#d9bd88";
    g.font = "600 22px Manrope, Arial, sans-serif";
    g.fillText("← PARK  ·  CLUBHOUSE →", w / 2, h / 2 + 30);
  });
  const nameX = -4.7;
  const nameZ = WALK_S1 + 0.43; // on the park verge, clear of both walking lanes
  strip(ctx, rampMat, 0.66, 0.022, 0.66, nameX, 0.017, nameZ);
  const sPost = group(ctx.root, nameX, 0.038, nameZ, 0);
  cyl(sPost, 0.1, 0.13, 0.14, charcoal, 0, 0.07, 0, { seg: 14 });
  cyl(sPost, 0.042, 0.048, 2.75, charcoal, 0, 1.4, 0, { seg: 14, cast: true });
  ball(sPost, 0.075, materialCache.brass, 0, 2.82, 0, { seg: 12, cast: false });
  const nameMat = new THREE.MeshStandardMaterial({ map: streetTex, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide });
  box(sPost, 1.48, 0.39, 0.04, materialCache.brassDark, 0, 2.42, 0, { cast: false });
  planeMesh(sPost, 1.42, 0.35, nameMat, 0, 2.42, 0.024);
  planeMesh(sPost, 1.42, 0.35, nameMat, 0, 2.42, -0.024, 0, Math.PI);
  ctx.world.box(nameX - 0.12, nameX + 0.12, nameZ - 0.12, nameZ + 0.12, 0, 2.8, "street signpost");

  /* ------------------------------- street lamps ----------------------------- */
  const lampN = [-48, -36, -24, -12, 11.5, 24, 36, 48].map((x) => [x, ROAD0 - 0.28, 1] as [number, number, number]);
  // park-side lamps are staggered between the plot-side ones
  const lampS = [-46, -34, -22, -10, 2, 14, 27, 40, 52].map((x) => [x, ROAD1 + 0.28, -1] as [number, number, number]);
  for (const [lx, lz, dir] of [...lampN, ...lampS]) {
    const g = group(ctx.root, lx, 0.036, lz);
    cyl(g, 0.16, 0.2, 0.45, charcoal, 0, 0.225, 0, { seg: 12 });
    cyl(g, 0.055, 0.075, 5.5, charcoal, 0, 3.2, 0, { seg: 12, cast: true });
    box(g, 0.07, 0.07, 1.25, charcoal, 0, 5.74, dir * 0.56, { cast: false });
    rbox(g, 0.32, 0.11, 0.58, charcoal, 0, 5.68, dir * 1.1, 0.03, { cast: false });
    box(g, 0.24, 0.025, 0.46, materialCache.bulb, 0, 5.61, dir * 1.1, { cast: false, receive: false });
    ctx.world.box(lx - 0.12, lx + 0.12, lz - 0.12, lz + 0.12, 0, 5.5, "street lamp");
  }
  // two warm pools near the house approach and the crossing (kept to two lights for performance)
  pointLight(ctx.root, 0xffd2a1, 5.2, 11.5, -12, 5.45, ROAD0 + 0.86, 2);
  pointLight(ctx.root, 0xffd2a1, 5.2, 11.5, 14, 5.45, ROAD1 - 0.86, 2);

  /* ---------------- street furniture set in the park verge ---------------- */
  // Two teak-and-cast-iron benches sit on small stone pads just behind the park-side
  // footpath, so nothing narrows the walking lane or blocks a driveway.
  for (const bx of [-9.0, 28.8]) {
    const bz = WALK_S1 + 0.44;
    strip(ctx, rampMat, 2.05, 0.022, 0.82, bx, 0.017, bz);
    const g = group(ctx.root, bx, 0.038, bz, 0);
    rbox(g, 1.65, 0.09, 0.46, materialCache.teak, 0, 0.46, -0.02, 0.03);
    rbox(g, 1.65, 0.42, 0.08, materialCache.teak, 0, 0.72, 0.2, 0.03, { rx: -0.15 });
    for (const s of [-1, 1]) box(g, 0.08, 0.44, 0.42, materialCache.iron, s * 0.62, 0.22, 0, { cast: true });
    ctx.world.box(bx - 0.92, bx + 0.92, bz - 0.36, bz + 0.3, 0, 0.9, "street bench");
  }
  // Litter bins sit on the park verge beside (never on) the footpath and clear of the pool deck.
  for (const [bx, bz] of [
    [-6.5, WALK_S1 + 0.4],
    [25.6, WALK_S1 + 0.4],
  ] as [number, number][]) {
    strip(ctx, rampMat, 0.6, 0.02, 0.6, bx, 0.017, bz);
    cyl(ctx.root, 0.2, 0.17, 0.78, charcoal, bx, 0.39 + 0.032, bz, { seg: 18 });
    cyl(ctx.root, 0.22, 0.22, 0.045, materialCache.brassDark, bx, 0.82 + 0.032, bz, { seg: 18 });
    ctx.world.box(bx - 0.23, bx + 0.23, bz - 0.23, bz + 0.23, 0, 0.95, "litter bin");
  }
}
