import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { batchRigidPart } from './rigidBatch';
import castlePaintingUrl from "../assets/decor/wizard-castle.jpg";
import houseBannerUrl from "../assets/decor/gryffindor-tapestry.jpg";
import antiqueBooksUrl from "../assets/models/antique-books.glb?url&inline";
import vintageSuitcaseUrl from "../assets/models/vintage-suitcase.glb?url&inline";
import castleWallUrl from "../assets/tex/castle-wall.jpg";
import castleWallHeightUrl from "../assets/tex/castle-wall-d.jpg";
import castleWallNormalUrl from "../assets/tex/castle-wall-n.jpg";
import castleWallRoughnessUrl from "../assets/tex/castle-wall-r.jpg";
import type { Ctx } from "./context";
import { F1, WALL_H, hx, hz } from "./core";
import { ball, box, cyl, group, makeRng, mesh, planeMesh, pointLight, rbox, TAU } from "./lib";
import { realTex } from "./realtex";
import { addPlanarMirror, applyEdgeWear, applySubsurface, applyTextureSplatting, createFlowWaterMaterial } from "./realism";

const B = F1;
const X0 = hx(0) + 0.15;
const X1 = hx(15) - 0.09;
const Z0 = hz(0) + 0.15;
const Z1 = hz(16) - 0.09;
const BED_X = hx(7.5);
const BED_Z = -10.43;
const modelLoader = new GLTFLoader();

function imageTexture(url: string, color = true) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

function stoneWallMaterial() {
  return new THREE.MeshStandardMaterial({
    map: imageTexture(castleWallUrl),
    normalMap: imageTexture(castleWallNormalUrl, false),
    normalScale: new THREE.Vector2(0.7, 0.7),
    displacementMap: imageTexture(castleWallHeightUrl, false),
    displacementScale: 0.042,
    displacementBias: -0.042,
    roughnessMap: imageTexture(castleWallRoughnessUrl, false),
    color: 0xd4c8b6,
    roughness: 0.95,
    envMapIntensity: 0.24,
  });
}

/** Stone is applied only to the inside faces, leaving the original openings intact. */
function buildStoneWalls(ctx: Ctx, mat: THREE.Material) {
  const add = (a: number, b: number, low: number, high: number, axis: "x" | "z", at: number, yaw: number) => {
    if (b <= a || high <= low) return;
    // Lean vertex grid keeps crisp stone displacement without bloating exterior view draw cost.
    const geo = new THREE.PlaneGeometry(b - a, high - low, Math.max(1, Math.min(22, Math.ceil((b - a) * 8))), Math.max(1, Math.min(18, Math.ceil((high - low) * 8))));
    const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (a + uv.getX(i) * (b - a)) / 2.5, (low + uv.getY(i) * (high - low)) / 2.5);
    }
    const middle = (a + b) / 2;
    mesh(ctx.root, geo, mat, axis === "x" ? middle : at, B + (low + high) / 2, axis === "x" ? at : middle, {
      ry: yaw, cast: false, receive: true, name: "Bedroom 3 castle stone",
    });
  };
  const wall = (a: number, b: number, openingA: number, openingB: number, openingBottom: number, openingTop: number, axis: "x" | "z", at: number, yaw: number) => {
    add(a, openingA, 0, WALL_H, axis, at, yaw);
    add(openingB, b, 0, WALL_H, axis, at, yaw);
    add(openingA, openingB, 0, openingBottom, axis, at, yaw);
    add(openingA, openingB, openingTop, WALL_H, axis, at, yaw);
  };
  wall(X0, X1, hx(4), hx(11), 1, 2.5, "x", Z0 + 0.048, 0);
  wall(X0, X1, hx(5), hx(8.5), 0, 2.4, "x", Z1 - 0.048, Math.PI);
  wall(Z0, Z1, hz(4), hz(10), 0, 2.4, "z", X0 + 0.048, Math.PI / 2);
  wall(Z0, Z1, hz(1.5), hz(4.5), 0, 2.4, "z", X1 - 0.048, -Math.PI / 2);
}

function rugMaterial() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#541d27";
  g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = "#ba9559";
  for (const [inset, width] of [[35, 18], [69, 5], [95, 10], [125, 3]] as const) {
    g.lineWidth = width;
    g.strokeRect(inset, inset, 1024 - inset * 2, 1024 - inset * 2);
  }
  g.translate(512, 512);
  for (let i = 0; i < 16; i++) {
    g.save();
    g.rotate(i * TAU / 16);
    g.strokeStyle = "#b28a58";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(0, -120);
    g.bezierCurveTo(40, -190, 54, -240, 0, -330);
    g.bezierCurveTo(-54, -240, -40, -190, 0, -120);
    g.stroke();
    g.restore();
  }
  g.strokeStyle = "#d0ad73";
  g.lineWidth = 8;
  g.beginPath();
  g.arc(0, 0, 112, 0, TAU);
  g.stroke();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const rnd = makeRng(294);
  for (let i = 0; i < 14000; i++) {
    g.fillStyle = rnd() < 0.5 ? "rgba(25,10,10,0.07)" : "rgba(235,198,136,0.05)";
    g.fillRect(rnd() * 1024, rnd() * 1024, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map, bumpMap: realTex.fabric([3, 3]), bumpScale: 0.009, roughness: 1, envMapIntensity: 0.15 });
  applyTextureSplatting(material, realTex.woodWalnutDark([1.3, 1.3]), { tintB: 0xdfd0ba, scaleB: [0.75, 1.3], maskScale: 1.0, strength: 0.45, tag: "bed3-rug" });
  return material;
}

function curtain(parent: THREE.Object3D, mat: THREE.Material, x: number, z: number, yaw: number, gold: THREE.Material) {
  const width = 0.4, height = 1.78;
  const geo = new THREE.PlaneGeometry(width, height, 24, 16);
  const p = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i);
    const pinch = 1 - 0.29 * Math.exp(-Math.pow((py + 0.28) / 0.28, 2));
    p.setX(i, px * pinch);
    p.setZ(i, 0.028 * Math.sin((px / width + 0.5) * Math.PI * 9) + 0.007 * Math.sin(py * 5));
  }
  geo.computeVertexNormals();
  const g = group(parent, x, 0, z, yaw);
  mesh(g, geo, mat, 0, 1.51, 0, { cast: true, receive: true });
  box(g, 0.31, 0.035, 0.065, gold, 0, 1.22, 0, { cast: false });
  ball(g, 0.023, gold, 0.13, 1.16, 0.025, { cast: false, seg: 10 });
}

function makeBed(ctx: Ctx, velvet: THREE.Material, gold: THREE.Material) {
  const M = ctx.mats;
  const wornWood = applyEdgeWear(M.walnutDark.clone(), { wearColor: 0xb58a5c, strength: 0.6, aoIntensity: 0.34, tag: "bed3-wood" });
  const bed = group(ctx.root, BED_X, B, BED_Z, 0, "Bedroom 3 four-poster bed");
  rbox(bed, 1.87, 0.28, 2.03, wornWood, 0, 0.29, 0, 0.045);
  rbox(bed, 1.79, 0.2, 1.95, M.linenLight, 0, 0.5, 0, 0.075);
  rbox(bed, 1.84, 0.12, 1.48, velvet, 0, 0.65, 0.23, 0.065);
  rbox(bed, 1.85, 0.035, 0.26, M.linen, 0, 0.72, -0.48, 0.025);
  for (const s of [-1, 1]) {
    rbox(bed, 0.72, 0.16, 0.47, M.linenLight, s * 0.4, 0.75, -0.68, 0.08, { ry: s * 0.05 });
    rbox(bed, 0.48, 0.27, 0.15, velvet, s * 0.35, 0.87, -0.87, 0.05, { rx: 0.18 });
  }
  // Gold piping and a folded red-and-gold house scarf across the foot of the quilt.
  box(bed, 1.75, 0.012, 0.014, gold, 0, 0.718, 0.61, { cast: false });
  rbox(bed, 0.35, 0.035, 0.9, velvet, 0.56, 0.735, 0.38, 0.015, { ry: -0.08, cast: false });
  for (let i = 0; i < 5; i++) box(bed, 0.34, 0.008, 0.045, gold, 0.56, 0.756, 0.08 + i * 0.15, { ry: -0.08, cast: false });
  // The turned posts, timber rails and valance form a real open-sided canopy.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 0.99, z = sz * 1.05;
    cyl(bed, 0.055, 0.068, 2.43, wornWood, x, 1.22, z, { seg: 16 });
    for (const y of [0.18, 0.42, 2.22, 2.39]) cyl(bed, 0.082, 0.082, 0.055, M.walnut, x, y, z, { seg: 16, cast: false });
    ball(bed, 0.075, wornWood, x, 2.51, z, { seg: 16 });
    curtain(bed, velvet, x - sx * 0.14, z - sz * 0.015, 0, gold);
    curtain(bed, velvet, x - sx * 0.015, z - sz * 0.17, Math.PI / 2, gold);
  }
  box(bed, 2.08, 0.13, 2.2, wornWood, 0, 2.43, 0);
  box(bed, 1.95, 0.025, 2.06, velvet, 0, 2.355, 0, { cast: false });
  for (const s of [-1, 1]) {
    box(bed, 2.04, 0.17, 0.04, velvet, 0, 2.32, s * 1.065, { cast: false });
    box(bed, 0.04, 0.17, 2.08, velvet, s * 1.0, 2.32, 0, { cast: false });
    box(bed, 1.99, 0.014, 0.045, gold, 0, 2.235, s * 1.065, { cast: false });
  }
  rbox(bed, 1.84, 1.1, 0.11, wornWood, 0, 0.64, -1.0, 0.04);
  for (const sx of [-0.62, -0.31, 0, 0.31, 0.62]) box(bed, 0.017, 0.72, 0.014, gold, sx, 0.73, -0.935, { cast: false });
  ctx.world.box(BED_X - 1.06, BED_X + 1.06, BED_Z - 1.12, BED_Z + 1.12, B, B + 2.55, "four-poster bed");
}

function makeTrunk(ctx: Ctx, gold: THREE.Material) {
  const M = ctx.mats;
  const g = group(ctx.root, BED_X, B, -9.02, 0, "wizard school trunk");
  rbox(g, 1.12, 0.42, 0.45, M.leatherCharcoal, 0, 0.24, 0, 0.035);
  rbox(g, 1.15, 0.075, 0.48, applyEdgeWear(M.walnutDark.clone(), { wearColor: 0xb58a5c, strength: 0.58, tag: "bed3-trunk" }), 0, 0.49, 0, 0.025);
  for (const x of [-0.38, 0.38]) {
    box(g, 0.055, 0.43, 0.012, gold, x, 0.25, 0.231, { cast: false });
    box(g, 0.055, 0.012, 0.46, gold, x, 0.535, 0, { cast: false });
  }
  box(g, 0.11, 0.14, 0.024, gold, 0, 0.34, 0.245, { cast: false });
  cyl(g, 0.016, 0.016, 0.012, M.black, 0, 0.34, 0.26, { rx: Math.PI / 2, seg: 10, cast: false });
  // A real envelope and wax seal rest on the trunk instead of floating in the room.
  box(g, 0.24, 0.012, 0.16, M.linenLight, 0.08, 0.552, 0.01, { ry: 0.12, cast: false });
  cyl(g, 0.025, 0.025, 0.006, new THREE.MeshStandardMaterial({ color: 0x7f222b, roughness: 0.65 }), 0.08, 0.561, 0.01, { seg: 16, cast: false });
  modelLoader.load(vintageSuitcaseUrl, ({ scene }) => {
    const bounds = new THREE.Box3().setFromObject(scene);
    const size = bounds.getSize(new THREE.Vector3());
    const centre = bounds.getCenter(new THREE.Vector3());
    const scale = 0.42 / size.x;
    scene.scale.setScalar(scale);
    scene.position.set(-centre.x * scale, -bounds.min.y * scale, -centre.z * scale);
    scene.traverse((object) => { if ((object as THREE.Mesh).isMesh) object.castShadow = true; });
    const holder = group(g, -0.29, 0.54, 0, -0.1, "vintage travel case");
    const lod = new THREE.LOD();
    lod.addLevel(scene,0);
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(.42,.18,.26),M.leatherCognac);
    proxy.position.y=.09;
    lod.addLevel(proxy,5.5,.15);
    holder.add(lod);
  }, undefined, () => undefined);
  ctx.world.box(BED_X - 0.59, BED_X + 0.59, -9.27, -8.77, B, B + 0.54, "school trunk");
}

function candle(parent: THREE.Object3D, x: number, y: number, z: number, height: number, wax: THREE.Material, flameMat: THREE.Material, flames: THREE.Object3D[]) {
  const g = group(parent, x, y, z);
  cyl(g, 0.025, 0.027, height, wax, 0, height / 2, 0, { seg: 12, cast: false });
  cyl(g, 0.004, 0.004, 0.035, new THREE.MeshBasicMaterial({ color: 0x21150d }), 0, height + 0.01, 0, { seg: 6, cast: false });
  const flame = mesh(g, new THREE.ConeGeometry(0.023, 0.09, 8), flameMat, 0, height + 0.07, 0, { cast: false, receive: false });
  flame.userData.noMerge = true;
  flames.push(flame);
}

function makeChandelier(ctx: Ctx, gold: THREE.Material, flames: THREE.Object3D[], wax: THREE.Material, fire: THREE.Material) {
  const g = group(ctx.root, BED_X + 0.35, B + 2.46, -9.12, 0, "candle chandelier");
  cyl(g, 0.01, 0.01, 0.52, gold, 0, 0.27, 0, { seg: 8, cast: false });
  mesh(g, new THREE.TorusGeometry(0.34, 0.017, 8, 48), gold, 0, 0, 0, { rx: Math.PI / 2, cast: false });
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6, x = Math.cos(a) * 0.33, z = Math.sin(a) * 0.33;
    cyl(g, 0.045, 0.045, 0.018, gold, x, 0.012, z, { seg: 12, cast: false });
    candle(g, x, 0.02, z, 0.15, wax, fire, flames);
  }
  pointLight(ctx.root, 0xffb66d, 7.5, 5.3, BED_X + 0.35, B + 2.5, -9.12);
}

function paperTexture(message = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 320;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ddc89f";
  g.fillRect(0, 0, 512, 320);
  const rnd = makeRng(message ? 831 : 832);
  for (let i = 0; i < 1100; i++) {
    g.fillStyle = `rgba(92,62,32,${rnd() * 0.08})`;
    g.fillRect(rnd() * 512, rnd() * 320, 1 + rnd() * 4, 1 + rnd() * 2);
  }
  g.strokeStyle = "#80623d";
  g.lineWidth = 3;
  g.strokeRect(15, 15, 482, 290);
  g.fillStyle = "#483323";
  g.textAlign = "center";
  if (message) {
    g.font = "italic 52px Georgia, serif";
    g.fillText("I love you R", 256, 170);
    g.font = "22px Georgia, serif";
    g.fillText("A LITTLE MAGIC, ALWAYS", 256, 225);
  } else {
    g.font = "italic 29px Georgia, serif";
    g.fillText("A Book of Charms", 256, 65);
    g.strokeStyle = "rgba(80,54,32,0.55)";
    g.lineWidth = 2;
    for (let y = 105; y < 270; y += 22) {
      g.beginPath(); g.moveTo(50, y); g.lineTo(220, y); g.moveTo(290, y); g.lineTo(462, y); g.stroke();
    }
    g.beginPath(); g.moveTo(256, 87); g.lineTo(256, 290); g.stroke();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeDesk(ctx: Ctx, gold: THREE.Material, wax: THREE.Material, fire: THREE.Material, flames: THREE.Object3D[]) {
  const M = ctx.mats;
  const g = group(ctx.root, -1.88, B, -7.93, -Math.PI / 2, "wizard writing desk");
  rbox(g, 1.16, 0.06, 0.43, M.walnutDark, 0, 0.78, 0, 0.02);
  box(g, 1.08, 0.17, 0.38, M.walnutDark, 0, 0.67, 0, { cast: true });
  for (const sx of [-0.48, 0.48]) for (const sz of [-0.15, 0.15]) box(g, 0.055, 0.6, 0.055, M.walnutDark, sx, 0.3, sz);
  for (const x of [-0.28, 0.28]) {
    box(g, 0.48, 0.12, 0.018, M.walnut, x, 0.67, 0.197, { cast: false });
    ball(g, 0.016, gold, x, 0.67, 0.213, { cast: false, seg: 10 });
  }
  rbox(g, 0.39, 0.035, 0.26, M.walnutDark, -0.2, 0.83, 0.01, 0.01, { cast: false });
  planeMesh(g, 0.37, 0.235, new THREE.MeshStandardMaterial({ map: paperTexture(), roughness: 0.95 }), -0.2, 0.851, 0.01, -Math.PI / 2);
  cyl(g, 0.006, 0.012, 0.34, M.walnutDark, -0.19, 0.865, -0.015, { rz: Math.PI / 2, ry: -0.32, seg: 9, cast: false });
  // Round spectacles laid on the open book.
  for (const x of [-0.24, -0.15]) mesh(g, new THREE.TorusGeometry(0.038, 0.004, 6, 20), gold, x, 0.873, 0.07, { rx: Math.PI / 2, cast: false });
  box(g, 0.025, 0.006, 0.006, gold, -0.195, 0.873, 0.07, { cast: false });
  const ink = new THREE.MeshStandardMaterial({ color: 0x252622, roughness: 0.28, metalness: 0.1 });
  cyl(g, 0.035, 0.04, 0.065, ink, 0.03, 0.855, 0.08, { seg: 14, cast: false });
  cyl(g, 0.003, 0.003, 0.25, M.linenWhite, 0.03, 1.0, 0.08, { rz: -0.2, seg: 6, cast: false });
  const feather = new THREE.Shape();
  feather.moveTo(0, 0); feather.quadraticCurveTo(-0.055, 0.09, 0.025, 0.2);
  feather.quadraticCurveTo(0.04, 0.08, 0, 0);
  const featherMat = new THREE.MeshStandardMaterial({ color: 0xe2d6bd, roughness: 0.9, side: THREE.DoubleSide });
  mesh(g, new THREE.ShapeGeometry(feather), featherMat, 0.043, 1.01, 0.08, { rz: -0.2, cast: false });
  // A golden, winged keepsake rests beside the book.
  const snitch = group(g, 0.19, 0.87, 0.065, 0, "golden snitch");
  ball(snitch, 0.027, gold, 0, 0, 0, { seg: 14, cast: false });
  const wing = new THREE.Shape();
  wing.moveTo(0, 0); wing.quadraticCurveTo(0.08, 0.045, 0.13, 0.035);
  wing.quadraticCurveTo(0.09, -0.01, 0, 0);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xd7c7a0, metalness: 0.45, roughness: 0.4, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const w = mesh(snitch, new THREE.ShapeGeometry(wing), wingMat, 0, 0, 0, { rx: -Math.PI / 2, cast: false });
    w.scale.x = side;
  }
  cyl(g, 0.055, 0.065, 0.018, gold, 0.4, 0.82, 0.04, { seg: 16, cast: false });
  candle(g, 0.4, 0.83, 0.04, 0.18, wax, fire, flames);
  const keepsake = group(g, 0.18, 0.84, -0.13);
  box(keepsake, 0.23, 0.17, 0.018, gold, 0, 0.09, 0, { cast: false });
  planeMesh(keepsake, 0.2, 0.14, new THREE.MeshStandardMaterial({ map: paperTexture(true), roughness: 0.9 }), 0, 0.09, 0.011);
  pointLight(ctx.root, 0xffb66d, 2.5, 3.6, -2.1, B + 1.25, -8.05);
  ctx.world.box(-2.12, -1.65, -8.53, -7.33, B, B + 0.83, "writing desk");
}

function makeBookcase(ctx: Ctx, gold: THREE.Material) {
  const M = ctx.mats;
  const g = group(ctx.root, -1.78, B, -9.47, -Math.PI / 2, "spellbook bookcase");
  const w = 1.16, d = 0.3, h = 2.2;
  box(g, w, h, 0.035, M.walnutDark, 0, h / 2, -d / 2, { cast: false });
  for (const sx of [-1, 1]) box(g, 0.045, h, d, M.walnutDark, sx * (w / 2 - 0.02), h / 2, 0);
  const colors = [0x5d2530, 0x443c32, 0x273c3d, 0x674e32, 0x352d3a, 0x7c633f];
  const books = colors.map((color) => new THREE.MeshStandardMaterial({ color, map: realTex.leather([1, 1]), roughness: 0.84 }));
  const rnd = makeRng(313);
  for (let row = 0; row < 5; row++) {
    const y = 0.08 + row * 0.41;
    box(g, w, 0.035, d, M.walnutDark, 0, y, 0);
    const fallback = group(g);
    fallback.userData.noMerge = row === 2;
    let x = -0.52;
    while (x < 0.48) {
      const bw = 0.045 + rnd() * 0.036, bh = 0.21 + rnd() * 0.12;
      box(fallback, bw, bh, 0.2, books[Math.floor(rnd() * books.length)], x + bw / 2, y + 0.025 + bh / 2, 0.025, { cast: false });
      for (const dy of [0.055, bh - 0.055]) box(fallback, bw * 0.75, 0.006, 0.005, gold, x + bw / 2, y + 0.025 + dy, 0.128, { cast: false });
      x += bw + 0.006;
    }
    if (row === 2) {
      batchRigidPart(fallback);
      modelLoader.load(antiqueBooksUrl, ({ scene }) => {
        const bounds = new THREE.Box3().setFromObject(scene);
        const size = bounds.getSize(new THREE.Vector3());
        const scale = Math.min(1, (w - 0.12) / (size.x * 2 + 0.01));
        const detailedBooks = new THREE.Group();
        for (let i = 0; i < 2; i++) {
          const set = scene.clone(true);
          set.scale.setScalar(scale);
          set.position.set(-0.52 + i * (size.x * scale + 0.01) - bounds.min.x * scale,
            y + 0.018 - bounds.min.y * scale, 0.02 - (bounds.min.z + bounds.max.z) * 0.5 * scale);
          set.name = "antique leather books";
          detailedBooks.add(set);
        }
        const lod = new THREE.LOD();
        lod.addLevel(detailedBooks,0);lod.addLevel(fallback,4.8,.15);g.add(lod);
      }, undefined, () => undefined);
    }
  }
  box(g, w + 0.08, 0.07, d + 0.05, M.walnutDark, 0, h + 0.025, 0);
  ctx.world.box(-1.96, -1.62, -10.07, -8.87, B, B + 2.25, "spellbook bookcase");
  for (const [index, color] of [0x45654c, 0x80522c, 0x54435e].entries()) {
    const x = -0.39 + index * 0.16;
    const glass = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.2, metalness: 0, transmission: 0, thickness: 0.16,
      attenuationColor: new THREE.Color(color), attenuationDistance: 0.3, ior: 1.46,
      transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide,
    });
    applySubsurface(glass, new THREE.Color(color).lerp(new THREE.Color(0xffd2a1), 0.4).getHex(), 0.58, `potion-${index}`);
    cyl(g, 0.045, 0.05, 0.15, glass, x, 2.345, 0, { seg: 16, cast: false });
    cyl(g, 0.022, 0.027, 0.055, glass, x, 2.445, 0, { seg: 12, cast: false });
    cyl(g, 0.022, 0.022, 0.025, M.velvetCamel, x, 2.485, 0, { seg: 10, cast: false });
    box(g, 0.065, 0.04, 0.006, M.linen, x, 2.345, 0.05, { cast: false });
  }
  // A small moving armillary on top of the shelves.
  const stand = group(g, 0.33, 2.26, 0);
  cyl(stand, 0.09, 0.1, 0.025, gold, 0, 0.012, 0, { seg: 18, cast: false });
  cyl(stand, 0.01, 0.015, 0.1, gold, 0, 0.07, 0, { seg: 8, cast: false });
  const rings = group(stand, 0, 0.18, 0);
  rings.userData.noMerge = true;
  mesh(rings, new THREE.TorusGeometry(0.1, 0.006, 6, 32), gold, 0, 0, 0, { cast: false });
  mesh(rings, new THREE.TorusGeometry(0.087, 0.005, 6, 32), gold, 0, 0, 0, { ry: Math.PI / 2, cast: false });
  ball(rings, 0.022, gold, 0, 0, 0, { cast: false, seg: 12 });
  return rings;
}

function frameArt(ctx: Ctx, gold: THREE.Material) {
  const wood = ctx.mats.walnutDark;
  const art = group(ctx.root, X1 - 0.03, B + 1.88, -7.95, -Math.PI / 2, "castle painting");
  box(art, 0.85, 1.13, 0.045, wood, 0, 0, 0, { cast: false });
  box(art, 0.79, 1.07, 0.018, gold, 0, 0, 0.029, { cast: false });
  planeMesh(art, 0.73, 1.01, new THREE.MeshStandardMaterial({ map: imageTexture(castlePaintingUrl), roughness: 0.85, envMapIntensity: 0.2 }), 0, 0, 0.04);
  const banner = group(ctx.root, -2.54, B + 1.8, Z1 - 0.052, Math.PI, "scarlet house tapestry");
  planeMesh(banner, 0.72, 1.08, new THREE.MeshStandardMaterial({ map: imageTexture(houseBannerUrl), roughness: 0.96, side: THREE.DoubleSide }), 0, 0, 0.02);
  cyl(banner, 0.014, 0.014, 0.84, gold, 0, 0.57, 0.02, { rz: Math.PI / 2, seg: 12, cast: false });
  for (let i = 0; i < 11; i++) cyl(banner, 0.004, 0.004, 0.07, gold, -0.32 + i * 0.064, -0.575, 0.02, { seg: 6, cast: false });
}

function makeOwlCage(ctx: Ctx, gold: THREE.Material) {
  const M = ctx.mats;
  const g = group(ctx.root, -5.49, B, -11.25, 0, "owl cage and table");
  rbox(g, 0.46, 0.045, 0.46, M.walnutDark, 0, 0.76, 0, 0.02);
  for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) box(g, 0.04, 0.73, 0.04, M.walnutDark, x, 0.365, z);
  const cage = group(g, 0, 0.79, 0);
  cyl(cage, 0.21, 0.22, 0.055, gold, 0, 0.025, 0, { seg: 24 });
  for (const y of [0.07, 0.55]) mesh(cage, new THREE.TorusGeometry(0.195, 0.006, 6, 32), gold, 0, y, 0, { rx: Math.PI / 2, cast: false });
  for (let i = 0; i < 10; i++) {
    const a = i * TAU / 10, x = Math.cos(a) * 0.195, z = Math.sin(a) * 0.195;
    cyl(cage, 0.005, 0.005, 0.48, gold, x, 0.31, z, { seg: 6, cast: false });
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.55, z), new THREE.Vector3(x * 0.75, 0.74, z * 0.75), new THREE.Vector3(0, 0.77, 0));
    mesh(cage, new THREE.TubeGeometry(curve, 8, 0.005, 5, false), gold, 0, 0, 0, { cast: false });
  }
  ball(cage, 0.025, gold, 0, 0.78, 0, { seg: 10, cast: false });
  const owl = group(cage, 0, 0.1, 0.01);
  ball(owl, 0.1, M.linenLight, 0, 0.16, 0, { sy: 1.35, seg: 16 });
  ball(owl, 0.085, M.linenWhite, 0, 0.31, 0.01, { seg: 16 });
  for (const s of [-1, 1]) {
    ball(owl, 0.027, gold, s * 0.04, 0.32, 0.08, { sz: 0.35, seg: 12, cast: false });
    ball(owl, 0.012, M.black, s * 0.04, 0.32, 0.091, { sz: 0.5, seg: 10, cast: false });
    ball(owl, 0.055, M.linen, s * 0.09, 0.17, 0.005, { sx: 0.5, sy: 1.5, seg: 12 });
  }
  mesh(owl, new THREE.ConeGeometry(0.018, 0.045, 6), M.brassDark, 0, 0.29, 0.105, { rx: Math.PI / 2, cast: false });
  ctx.world.box(-5.73, -5.25, -11.49, -11.01, B, B + 1.6, "owl table");
}

function makeBroom(ctx: Ctx, gold: THREE.Material) {
  const M = ctx.mats;
  const g = group(ctx.root, -5.76, B + 0.03, -7.56, 0.22, "wizard broom");
  g.rotation.z = -0.14;
  cyl(g, 0.018, 0.023, 1.45, M.walnutDark, 0, 0.82, 0, { seg: 10 });
  cyl(g, 0.07, 0.13, 0.34, M.velvetCamel, 0, 0.18, 0, { seg: 16 });
  for (const y of [0.27, 0.32]) cyl(g, 0.075, 0.075, 0.025, gold, 0, y, 0, { seg: 14, cast: false });
}

export function buildWizardBedroom(ctx: Ctx) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xa47c42, metalness: 0.72, roughness: 0.4 });
  const velvet = new THREE.MeshStandardMaterial({ color: 0x792533, map: realTex.fabric([2, 2]), bumpMap: realTex.fabric([2, 2]), bumpScale: 0.012, roughness: 0.96, side: THREE.DoubleSide });
  applySubsurface(velvet, 0xb83645, 0.32, "bed3-velvet");
  const wax = new THREE.MeshStandardMaterial({ color: 0xe2caa0, roughness: 0.85 });
  applySubsurface(wax, 0xffbe72, 0.45, "candle-wax");
  const fire = new THREE.MeshBasicMaterial({ color: 0xffc36f, toneMapped: false });
  const flames: THREE.Object3D[] = [];

  buildStoneWalls(ctx, stoneWallMaterial());
  for (const z of [-11.28, -9.76, -8.22]) {
    box(ctx.root, X1 - X0 - 0.03, 0.14, 0.16, ctx.mats.walnutDark, (X0 + X1) / 2, B + 2.91, z);
  }
  const rug = planeMesh(ctx.root, 3.05, 3.25, rugMaterial(), BED_X, B + 0.03, -9.72, -Math.PI / 2);
  rug.receiveShadow = true;
  makeBed(ctx, velvet, gold);
  makeTrunk(ctx, gold);
  makeDesk(ctx, gold, wax, fire, flames);
  const rings = makeBookcase(ctx, gold);
  frameArt(ctx, gold);
  makeOwlCage(ctx, gold);
  makeBroom(ctx, gold);
  makeChandelier(ctx, gold, flames, wax, fire);
  pointLight(ctx.root, 0xffc58f, 3.6, 4.2, BED_X - 0.7, B + 1.9, -10.75);

  // Framed wall mirror with real planar reflection (active only while inside Bedroom 3).
  const mirrorFrame = group(ctx.root, -5.24, B + 1.42, Z1 - 0.055, Math.PI, "bed3-mirror-frame");
  box(mirrorFrame, 0.74, 1.28, 0.055, ctx.mats.walnutDark, 0, 0, -0.025, { cast: false });
  box(mirrorFrame, 0.66, 1.2, 0.022, ctx.mats.brassDark, 0, 0, 0.006, { cast: false });
  addPlanarMirror(ctx, mirrorFrame, new THREE.PlaneGeometry(0.58, 1.1), [0, 0, 0.022], [0, 0, 0], {
    size: 256,
    tint: 0xb2babc,
    floorY: B,
    maxDist: 7.5,
    zone: [X0 - 0.4, X1 + 0.4, Z0 - 0.4, Z1 + 0.4],
    name: "bed3-planar-mirror",
  });

  // Brass tabletop fountain with animated flow-map water on top of the spellbook bookcase.
  const fountain = group(ctx.root, -1.78, B + 2.26, -9.36, 0, "bed3-flow-fountain");
  const bowlProfile = [
    new THREE.Vector2(0.025, 0), new THREE.Vector2(0.052, 0.006),
    new THREE.Vector2(0.074, 0.035), new THREE.Vector2(0.078, 0.064),
    new THREE.Vector2(0.069, 0.07), new THREE.Vector2(0.061, 0.05),
    new THREE.Vector2(0.028, 0.016),
  ];
  mesh(fountain, new THREE.LatheGeometry(bowlProfile, 24), ctx.mats.brassDark, 0, 0, 0, { cast: false });
  cyl(fountain, 0.006, 0.007, 0.13, ctx.mats.brass, 0.072, 0.09, 0, { seg: 10, cast: false });
  mesh(fountain, new THREE.TorusGeometry(0.026, 0.005, 6, 18, Math.PI), ctx.mats.brass, 0.047, 0.153, 0, { rz: Math.PI / 2, cast: false });
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.062, 24),
    createFlowWaterMaterial({ deep: 0x062c33, shallow: 0x267577, speed: 1.25, scale: 1.6, opacity: 0.9, circularFade: true }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.053;
  water.name = "bed3-flow-water";
  fountain.add(water);

  ctx.anim.push({
    update(t) {
      flames.forEach((flame, i) => {
        flame.scale.y = 0.88 + 0.14 * Math.sin(t * 7.1 + i * 1.7) + 0.06 * Math.sin(t * 12.3 + i);
        flame.rotation.z = 0.1 * Math.sin(t * 3.5 + i * 2);
      });
      rings.rotation.y = t * 0.17;
      rings.rotation.z = Math.sin(t * 0.23) * 0.18;
    },
  });
}