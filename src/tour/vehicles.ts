import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "./context";
import { box, cyl, group, planeMesh, rbox, type Mats } from "./lib";

/** Merges static sub-meshes of a vehicle by material so 100+ parts draw in ~8 calls. */
function mergeVehicleParts(root: THREE.Group, skip?: Set<THREE.Object3D>) {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; order: number; list: THREE.Mesh[] }>();
  const isSkipped = (o: THREE.Object3D) => {
    if (!skip) return false;
    let c: THREE.Object3D | null = o;
    while (c && c !== root) {
      if (skip.has(c)) return true;
      c = c.parent;
    }
    return false;
  };
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || !m.geometry || isSkipped(m)) return;
    const mat = m.material;
    if (mat.transparent) return;
    const g = m.geometry;
    const key = `${mat.uuid}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}|${m.renderOrder}|${g.attributes.normal ? 1 : 0}${g.attributes.uv ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { mat, cast: m.castShadow, recv: m.receiveShadow, order: m.renderOrder, list: [] };
      buckets.set(key, b);
    }
    b.list.push(m);
  });
  const localMat = new THREE.Matrix4();
  for (const b of buckets.values()) {
    if (b.list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of b.list) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
      localMat.multiplyMatrices(rootInv, m.matrixWorld);
      g.applyMatrix4(localMat);
      if (!g.attributes.normal) g.computeVertexNormals();
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const batch = new THREE.Mesh(merged, b.mat);
    batch.castShadow = b.cast;
    batch.receiveShadow = b.recv;
    batch.renderOrder = b.order;
    batch.name = `${root.name}-batch`;
    root.add(batch);
    for (const m of b.list) m.parent?.remove(m);
  }
}

type Vec3 = [number, number, number];

function quad(parent: THREE.Object3D, p: Vec3[], mat: THREE.Material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p.flat(), 3));
  g.setIndex(p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function profileGeo(points: [number, number][], width: number, bevel = 0.055) {
  const shape = new THREE.Shape();
  points.forEach(([px, py], i) => (i === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 8,
  });
  geo.translate(0, 0, -width / 2);
  geo.computeVertexNormals();
  return geo;
}

function tube(parent: THREE.Object3D, a: Vec3, b: Vec3, r: number, mat: THREE.Material, seg = 10, cast = true) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  if (len < 0.001) return null;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(va).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ */
/*  Shared luxury automotive materials                                 */
/* ------------------------------------------------------------------ */

const ALLOY = new THREE.MeshStandardMaterial({ color: 0xd9dde3, metalness: 0.94, roughness: 0.18, envMapIntensity: 1.45 });
const ALLOY_DARK = new THREE.MeshStandardMaterial({ color: 0x3b3f47, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.15 });
const BARREL = new THREE.MeshStandardMaterial({ color: 0x1c1e22, metalness: 0.65, roughness: 0.45, side: THREE.DoubleSide });
const CALIPER_RED = new THREE.MeshStandardMaterial({ color: 0xc21e18, roughness: 0.34, metalness: 0.35 });
const CALIPER_GOLD = new THREE.MeshStandardMaterial({ color: 0xc89a3c, roughness: 0.3, metalness: 0.72 });
const GLOSS_BLACK = new THREE.MeshPhysicalMaterial({ color: 0x0c0d10, metalness: 0.25, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 });
const SATIN_BLACK = new THREE.MeshStandardMaterial({ color: 0x181a1e, metalness: 0.22, roughness: 0.62, envMapIntensity: 0.5 });
const CHROME_AUTO = new THREE.MeshStandardMaterial({ color: 0xe6eaef, metalness: 0.98, roughness: 0.08, envMapIntensity: 1.65 });
const TITANIUM = new THREE.MeshStandardMaterial({ color: 0xbec3ca, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.3 });
const MIRROR_LENS = new THREE.MeshStandardMaterial({ color: 0xcbd9e2, metalness: 1, roughness: 0.05, envMapIntensity: 2.2 });

/** Procedural woven carbon-fibre texture for aero splitters, diffusers & wings. */
const CARBON = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#16181c";
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      g.fillStyle = ((x + y) / 8) % 2 === 0 ? "#252930" : "#111317";
      g.fillRect(x, y, 7, 4);
      g.fillStyle = ((x + y) / 8) % 2 === 0 ? "#1b1e24" : "#2b3038";
      g.fillRect(x, y + 4, 7, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({
    map: tex,
    bumpMap: tex,
    bumpScale: 0.008,
    metalness: 0.35,
    roughness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.2,
  });
})();

/** Perforated brushed-steel brake rotor texture. */
const BRAKE_DISC = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(128, 128, 36, 128, 128, 126);
  grd.addColorStop(0, "#50545b");
  grd.addColorStop(0.32, "#9ca1a8");
  grd.addColorStop(0.7, "#b6bcc4");
  grd.addColorStop(1, "#7b8088");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(40,44,50,0.22)";
  g.lineWidth = 1.5;
  for (let r = 46; r < 120; r += 6) {
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = "#26282c";
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const rr = 64 + k * 19;
      g.beginPath();
      g.arc(128 + Math.cos(a + k * 0.08) * rr, 128 + Math.sin(a + k * 0.08) * rr, 2.8, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, metalness: 0.88, roughness: 0.3, envMapIntensity: 1.1 });
})();

/** Procedural tyre: sidewall rings on the flanks, directional chevron tread across the contact band. */
const TYRE = (() => {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#16171a";
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#1e2025";
  g.fillRect(0, 0, 512, 26);
  g.fillRect(0, 102, 512, 26);
  g.strokeStyle = "rgba(255,255,255,0.08)";
  g.lineWidth = 2;
  for (const y of [10, 18, 110, 118]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  g.fillStyle = "#0e1013";
  g.fillRect(0, 34, 512, 60);
  g.strokeStyle = "rgba(0,0,0,0.9)";
  g.lineWidth = 5;
  for (const y of [45, 64, 83]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y);
    g.stroke();
  }
  g.lineWidth = 6;
  for (let x = -32; x < 544; x += 28) {
    g.beginPath();
    g.moveTo(x, 92);
    g.lineTo(x + 14, 64);
    g.lineTo(x, 36);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.28, roughness: 0.9, envMapIntensity: 0.25 });
})();

function makePaint(colorHex: number, metalness = 0.66, roughness = 0.17, clearcoatRoughness = 0.045) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness,
    roughness,
    clearcoat: 1,
    clearcoatRoughness,
    envMapIntensity: 1.55,
  });
}

/** Genuine crystal-clear automotive glazing — transparent enough to showcase the sculpted cabin inside. */
function seeThroughGlass(colorHex = 0x101822, opacity = 0.46) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.12,
    roughness: 0.04,
    transparent: true,
    opacity,
    envMapIntensity: 2.2,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

const LEATHER_TAN = new THREE.MeshStandardMaterial({ color: 0x8f5630, roughness: 0.62, metalness: 0.05, envMapIntensity: 0.45 });
const LEATHER_CREAM = new THREE.MeshStandardMaterial({ color: 0xdccbb2, roughness: 0.68, metalness: 0.04, envMapIntensity: 0.45 });
const LEATHER_DARK = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.72, metalness: 0.08, envMapIntensity: 0.4 });
const DASH_SCREEN = new THREE.MeshStandardMaterial({ color: 0x0b2030, emissive: 0x1d688f, emissiveIntensity: 0.85, roughness: 0.18, metalness: 0.2 });

/**
 * Forged multi-spoke alloy wheel with profiled tyre, concave rim barrel,
 * drilled steel rotor, brake caliper, centre hub cap and 5 lug nuts.
 */
export function makeWheel(
  _M: Mats,
  r: number,
  width: number,
  outer: 1 | -1,
  opts: { caliper?: THREE.Material; spokeStyle?: "twin5" | "multi10"; castShadow?: boolean } = {},
) {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  const hw = width / 2;
  const rimR = r * 0.68;
  const o = outer;
  const axial = (geo: THREE.BufferGeometry, mat: THREE.Material, z: number, parent: THREE.Object3D = spin) => {
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    m.castShadow = false;
    parent.add(m);
    return m;
  };

  // Profiled radial tyre with rounded shoulders
  const tyre = axial(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(rimR, -hw + 0.01),
        new THREE.Vector2(r * 0.91, -hw),
        new THREE.Vector2(r * 0.988, -hw * 0.74),
        new THREE.Vector2(r, -hw * 0.28),
        new THREE.Vector2(r, hw * 0.28),
        new THREE.Vector2(r * 0.988, hw * 0.74),
        new THREE.Vector2(r * 0.91, hw),
        new THREE.Vector2(rimR, hw - 0.01),
      ],
      32,
    ),
    TYRE,
    0,
  );
  tyre.castShadow = opts.castShadow !== false;

  // Concave rim barrel + inner hub drum
  axial(new THREE.CylinderGeometry(rimR, rimR, width - 0.02, 28, 1, true), BARREL, 0);
  axial(new THREE.CylinderGeometry(rimR * 0.98, rimR * 0.98, 0.01, 24), BARREL, -o * (hw - 0.025));

  // Diamond-cut outer rim lip
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.005, 0.012, 8, 36), ALLOY);
  lip.position.z = o * (hw - 0.015);
  spin.add(lip);

  // Drilled ventilated brake rotor
  axial(new THREE.CylinderGeometry(rimR * 0.79, rimR * 0.79, 0.014, 24), BRAKE_DISC, o * (hw - 0.068));

  // Spokes
  const inner = r * 0.12;
  const outerR = rimR * 0.95;
  const spokeLen = outerR - inner;
  const spokeMid = (outerR + inner) / 2;
  if (opts.spokeStyle === "multi10") {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(spokeLen, r * 0.048, 0.022), i % 2 === 0 ? ALLOY : ALLOY_DARK);
      spoke.position.set(Math.cos(a) * spokeMid, Math.sin(a) * spokeMid, o * (hw - 0.032));
      spoke.rotation.z = a;
      spin.add(spoke);
    }
  } else {
    for (let i = 0; i < 5; i++) {
      for (const off of [-0.145, 0.145]) {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 2 + off;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(spokeLen, r * 0.062, 0.024), ALLOY);
        spoke.position.set(Math.cos(a) * spokeMid, Math.sin(a) * spokeMid, o * (hw - 0.032));
        spoke.rotation.z = a;
        spin.add(spoke);
      }
    }
  }

  // Centre hub, crest cap & 5 lug nuts
  axial(new THREE.CylinderGeometry(r * 0.19, r * 0.21, 0.04, 18), ALLOY_DARK, o * (hw - 0.034));
  axial(new THREE.CylinderGeometry(r * 0.085, r * 0.085, 0.014, 16), CHROME_AUTO, o * (hw - 0.011));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const nut = axial(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 6), CHROME_AUTO, o * (hw - 0.015));
    nut.position.x = Math.cos(a) * r * 0.145;
    nut.position.y = Math.sin(a) * r * 0.145;
  }

  // Stationary Brembo-style caliper astride the disc behind the spokes
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.064, rimR * 0.56, 0.042), opts.caliper ?? CALIPER_RED);
  caliper.position.set(-rimR * 0.58, rimR * 0.18, o * (hw - 0.066));
  caliper.rotation.z = -0.26;
  root.add(caliper);
  mergeVehicleParts(spin);
  return { root, spin };
}

function addWheel(
  parent: THREE.Object3D,
  M: Mats,
  x: number,
  z: number,
  r: number,
  width: number,
  opts: { caliper?: THREE.Material; spokeStyle?: "twin5" | "multi10"; archFlareMat?: THREE.Material; castShadow?: boolean } = {},
) {
  const outer: 1 | -1 = z >= 0 ? 1 : -1;
  // Dark inner wheel-well liner recessed cleanly behind the wheel
  const liner = cyl(parent, r + 0.045, r + 0.045, width * 0.9, SATIN_BLACK, x, r, z - outer * 0.035, { rx: Math.PI / 2, seg: 24, cast: false });
  liner.receiveShadow = false;
  // Curved sculpted wheel-arch lip hugging the upper half of the tyre
  if (opts.archFlareMat) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r + 0.048, 0.032, 8, 22, Math.PI * 1.06), opts.archFlareMat);
    arch.position.set(x, r + 0.01, z + outer * (width * 0.44));
    arch.rotation.z = -Math.PI * 0.03;
    arch.scale.set(1.06, 0.96, 1.35);
    parent.add(arch);
  }
  const w = makeWheel(M, r, width, outer, opts);
  w.root.position.set(x, r, z);
  parent.add(w.root);
  return w;
}

let carBlobTex: THREE.Texture | null = null;
let beamTex: THREE.Texture | null = null;

function radialTexture(inner: string, outer: string, cx: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(cx, 64, 4, cx, 64, cx === 64 ? 62 : 124);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.55, inner.replace(/[\d.]+\)$/, "0.38)"));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function plateMaterial(text: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f2ec";
  g.fillRect(0, 0, 256, 64);
  // Blue registration band on left
  g.fillStyle = "#19438f";
  g.fillRect(4, 4, 24, 56);
  g.fillStyle = "#f4f2ec";
  g.font = "700 13px Arial, sans-serif";
  g.textAlign = "center";
  g.fillText("IND", 16, 48);
  g.strokeStyle = "#18191d";
  g.lineWidth = 4;
  g.strokeRect(2, 2, 252, 60);
  g.fillStyle = "#121316";
  g.font = "800 34px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 142, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.1 });
}

function addPlate(parent: THREE.Object3D, text: string, x: number, y: number, facing: 1 | -1, w = 0.48, h = 0.115) {
  const mat = plateMaterial(text);
  box(parent, 0.016, h + 0.018, w + 0.018, GLOSS_BLACK, x - facing * 0.008, y, 0, { cast: false });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  plate.position.set(x + facing * 0.002, y, 0);
  plate.rotation.y = facing > 0 ? Math.PI / 2 : -Math.PI / 2;
  parent.add(plate);
}

/** Realistic cowl-mounted windscreen wipers seated cleanly at the base of the glass. */
function addCowlWipers(parent: THREE.Object3D, x: number, y: number, halfW: number) {
  for (const s of [-1, 1]) {
    const z0 = s * halfW * 0.14;
    const z1 = s * halfW * 0.82;
    tube(parent, [x, y, z0], [x - 0.07, y + 0.014, z1], 0.0065, SATIN_BLACK, 6, false);
    box(parent, 0.014, 0.009, Math.abs(z1 - z0) * 0.72, SATIN_BLACK, x - 0.045, y + 0.018, (z0 + z1) * 0.5, { cast: false });
  }
}

/** Sculpted wing mirrors with flush rear-facing reflective mirror glass. */
function addSideMirrors(parent: THREE.Object3D, x: number, y: number, zBase: number, paint: THREE.Material, capMat: THREE.Material = paint) {
  for (const s of [-1, 1]) {
    const stalk = tube(parent, [x + 0.02, y - 0.03, s * (zBase - 0.03)], [x - 0.01, y + 0.015, s * (zBase + 0.12)], 0.018, GLOSS_BLACK, 8, false);
    void stalk;
    rbox(parent, 0.16, 0.09, 0.18, capMat, x - 0.01, y + 0.02, s * (zBase + 0.16), 0.034, { cast: false });
    // Flush reflective glass seated directly on the rear (-X) face of the mirror housing
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.068), MIRROR_LENS);
    lens.position.set(x - 0.092, y + 0.02, s * (zBase + 0.16));
    lens.rotation.y = -Math.PI / 2 - s * 0.12;
    parent.add(lens);
    // Thin LED turn indicator strip along the front outer edge
    box(parent, 0.016, 0.012, 0.1, new THREE.MeshBasicMaterial({ color: 0xffa630, toneMapped: false }), x + 0.072, y + 0.015, s * (zBase + 0.18), { cast: false, receive: false });
  }
}

function addGroundContactAO(parent: THREE.Object3D, len: number, wid: number, y = 0.012) {
  if (!carBlobTex) carBlobTex = radialTexture("rgba(0,0,0,0.74)", "rgba(0,0,0,0)", 64);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(len, wid),
    new THREE.MeshBasicMaterial({ map: carBlobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, y, 0);
  blob.renderOrder = 1;
  parent.add(blob);
}

/* ------------------------------------------------------------------ */
/*  1. Upgraded Luxury Sports Grand Tourer (Carport Bay 1)             */
/* ------------------------------------------------------------------ */

export function buildSportsCar(ctx: Ctx, x: number, z: number, ry = 0, colorHex = 0xa81224) {
  const M = ctx.mats;
  const g = group(ctx.root, x, 0.036, z, ry, "sports-car");
  const paint = makePaint(colorHex, 0.68, 0.15, 0.04);
  const glass = seeThroughGlass(0x0b131d, 0.44);
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xfff8ea, toneMapped: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff211c, toneMapped: false });
  const revMat = new THREE.MeshBasicMaterial({ color: 0xf4f6f8, toneMapped: false });

  // Narrow inner structural spine (width 1.32) leaves genuine DEEP OPEN WHEEL ARCHES around all 4 wheels!
  const spineProfile: [number, number][] = [
    [-2.18, 0.32],
    [-2.20, 0.66],
    [-2.12, 0.84],
    [-1.72, 0.89],
    [-0.65, 0.88],
    [0.86, 0.86],
    [1.68, 0.78],
    [2.08, 0.64],
    [2.20, 0.44],
    [2.14, 0.23],
    [1.76, 0.17],
    [-1.88, 0.17],
    [-2.14, 0.24],
  ];
  const innerSpine = new THREE.Mesh(profileGeo(spineProfile, 1.30, 0.04), paint);
  innerSpine.castShadow = true;
  innerSpine.receiveShadow = true;
  g.add(innerSpine);

  // Full-width sculpted centre doors/sills (strictly between the axles, x = -0.94..+0.94)
  rbox(g, 1.86, 0.69, 1.90, paint, 0.0, 0.535, 0, 0.06, { cast: true });
  // Full-width sculpted front bumper/nose (ahead of front wheel arch, x = +1.79..+2.23)
  rbox(g, 0.46, 0.48, 1.86, paint, 2.00, 0.44, 0, 0.065, { cast: false });
  // Full-width sculpted rear tail bumper (behind rear wheel arch, x = -2.23..-1.79)
  rbox(g, 0.46, 0.58, 1.90, paint, -2.01, 0.56, 0, 0.065, { cast: false });

  // Muscular upper fender arches spanning OVER each wheel well (y = 0.72..0.89 — completely above the hubs!)
  for (const s of [-1, 1]) {
    rbox(g, 1.24, 0.18, 0.34, paint, -1.36, 0.80, s * 0.79, 0.06, { cast: false });
    rbox(g, 1.12, 0.14, 0.32, paint, 1.38, 0.74, s * 0.78, 0.055, { cast: false });
    // Sculpted side air intake scallops behind the doors
    rbox(g, 0.54, 0.26, 0.05, CARBON, -0.60, 0.54, s * 0.945, 0.02, { cast: false });
    box(g, 0.40, 0.016, 0.04, GLOSS_BLACK, -0.60, 0.54, s * 0.962, { cast: false });
    // Carbon lower side skirts between the wheels
    rbox(g, 1.82, 0.06, 0.12, CARBON, 0.0, 0.18, s * 0.93, 0.018, { cast: false });
    // Clean door shut lines & flush metallic handles
    box(g, 0.008, 0.54, 0.008, SATIN_BLACK, 0.68, 0.56, s * 0.955, { cast: false });
    box(g, 0.008, 0.54, 0.008, SATIN_BLACK, -0.44, 0.56, s * 0.955, { cast: false });
    rbox(g, 0.14, 0.024, 0.022, CHROME_AUTO, -0.22, 0.78, s * 0.962, 0.008, { cast: false });
  }

  // Dark underbody floor pan
  box(g, 3.85, 0.045, 1.72, SATIN_BLACK, 0, 0.16, 0, { cast: false });

  /* ---------- TRUE HOLLOW SEE-THROUGH GREENHOUSE (Real Pillars + Roof + Clear Glass) ---------- */
  // Narrower sculpted roof panel with smoked panoramic glass centre
  rbox(g, 1.06, 0.05, 1.24, paint, -0.34, 1.215, 0, 0.024, { cast: true });
  rbox(g, 0.78, 0.018, 0.96, GLOSS_BLACK, -0.32, 1.238, 0, 0.01, { cast: false });

  // A-pillars, slim B-pillars, sweeping fastback C-pillars
  for (const s of [-1, 1]) {
    tube(g, [0.85, 0.87, s * 0.78], [0.16, 1.21, s * 0.60], 0.028, GLOSS_BLACK, 8, false);
    tube(g, [-0.46, 0.88, s * 0.80], [-0.44, 1.21, s * 0.61], 0.022, GLOSS_BLACK, 8, false);
    tube(g, [-0.84, 1.21, s * 0.59], [-1.84, 0.89, s * 0.77], 0.042, paint, 8, true);
    // Upper roof rail trim
    tube(g, [0.16, 1.21, s * 0.60], [-0.84, 1.21, s * 0.59], 0.022, GLOSS_BLACK, 8, false);
    // Frameless clear-tinted side windows
    quad(g, [
      [0.80, 0.88, s * 0.78],
      [0.16, 1.20, s * 0.60],
      [-0.82, 1.20, s * 0.59],
      [-1.08, 0.89, s * 0.80],
    ], glass);
  }
  // Sloped windscreen & sloped rear fastback engine-cover glass
  quad(g, [
    [0.17, 1.21, -0.59],
    [0.17, 1.21, 0.59],
    [0.86, 0.87, 0.77],
    [0.86, 0.87, -0.77],
  ], glass);
  quad(g, [
    [-0.85, 1.21, -0.56],
    [-0.85, 1.21, 0.56],
    [-1.82, 0.89, 0.73],
    [-1.82, 0.89, -0.73],
  ], glass);

  /* ---------- DETAILED LUXURY LEATHER COCKPIT & EXPOSED V10 ENGINE BAY ---------- */
  // Dashboard, gauge cluster, touchscreen & centre tunnel
  rbox(g, 0.38, 0.24, 1.48, LEATHER_DARK, 0.54, 0.86, 0, 0.045, { cast: false });
  box(g, 0.02, 0.11, 0.36, DASH_SCREEN, 0.36, 0.92, 0.38, { rz: -0.18, cast: false });
  box(g, 0.02, 0.12, 0.24, DASH_SCREEN, 0.37, 0.9, 0, { rz: -0.25, cast: false });
  rbox(g, 0.95, 0.22, 0.22, LEATHER_DARK, -0.02, 0.72, 0, 0.03, { cast: false });
  cyl(g, 0.015, 0.015, 0.1, TITANIUM, 0.18, 0.86, 0, { seg: 10, cast: false });
  // 3-spoke sport steering wheel
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 8, 22), LEATHER_DARK);
  sw.position.set(0.28, 0.95, 0.38);
  sw.rotation.y = Math.PI / 2;
  sw.rotation.z = 0.28;
  g.add(sw);
  cyl(g, 0.04, 0.04, 0.03, TITANIUM, 0.28, 0.95, 0.38, { rz: Math.PI / 2, seg: 14, cast: false });
  // Interior rear-view mirror
  rbox(g, 0.04, 0.055, 0.18, GLOSS_BLACK, 0.28, 1.13, 0, 0.012, { cast: false });

  // Twin saddle-tan bolstered bucket seats
  for (const s of [-1, 1]) {
    const sz = s * 0.39;
    rbox(g, 0.48, 0.1, 0.44, LEATHER_TAN, -0.16, 0.65, sz, 0.04, { cast: false });
    rbox(g, 0.11, 0.46, 0.42, LEATHER_TAN, -0.4, 0.86, sz, 0.045, { rz: 0.24, cast: false });
    rbox(g, 0.08, 0.14, 0.22, LEATHER_TAN, -0.48, 1.11, sz, 0.04, { rz: 0.2, cast: false });
    for (const b of [-1, 1]) rbox(g, 0.14, 0.36, 0.06, LEATHER_DARK, -0.36, 0.84, sz + b * 0.2, 0.025, { rz: 0.24, cast: false });
  }

  // Mid-engine V10 bay visible beneath the sloped rear glass!
  box(g, 0.72, 0.16, 0.96, SATIN_BLACK, -1.26, 0.86, 0, { cast: false });
  for (const s of [-1, 1]) {
    rbox(g, 0.56, 0.08, 0.22, CALIPER_RED, -1.26, 0.95, s * 0.24, 0.02, { rx: s * 0.22, cast: false });
    for (let i = 0; i < 5; i++) cyl(g, 0.018, 0.018, 0.16, TITANIUM, -1.48 + i * 0.11, 0.97, s * 0.14, { rx: s * 0.55, seg: 8, cast: false });
  }

  /* ---------- FRONT FASCIA, MATRIX LED HEADLIGHTS & CARBON SPLITTER ---------- */
  rbox(g, 0.24, 0.045, 1.94, CARBON, 2.16, 0.18, 0, 0.015, { cast: false });
  rbox(g, 0.08, 0.18, 1.48, GLOSS_BLACK, 2.22, 0.34, 0, 0.025, { cast: false });
  for (let i = 0; i < 3; i++) box(g, 0.02, 0.012, 1.38, SATIN_BLACK, 2.265, 0.29 + i * 0.045, 0, { cast: false });
  // Recessed LED matrix headlights + razor DRL signatures
  for (const s of [-1, 1]) {
    rbox(g, 0.18, 0.09, 0.38, GLOSS_BLACK, 2.08, 0.61, s * 0.66, 0.028, { ry: s * 0.24, cast: false });
    rbox(g, 0.04, 0.026, 0.3, drlMat, 2.16, 0.625, s * 0.67, 0.008, { ry: s * 0.24, cast: false, receive: false });
    cyl(g, 0.028, 0.028, 0.03, drlMat, 2.15, 0.6, s * 0.6, { rz: Math.PI / 2, seg: 12, cast: false });
    // Front lower side aero intakes
    rbox(g, 0.08, 0.15, 0.34, CARBON, 2.18, 0.35, s * 0.76, 0.02, { ry: s * 0.18, cast: false });
  }
  // Flush nose crest emblem & front plate
  cyl(g, 0.032, 0.032, 0.008, CALIPER_GOLD, 2.02, 0.675, 0, { rz: -0.35, seg: 16, cast: false });
  addPlate(g, "DIKU 01", 2.275, 0.32, 1, 0.46, 0.11);

  /* ---------- REAR FASCIA, LED LIGHT BAR, DIFFUSER, QUAD EXHAUSTS & GT WING ---------- */
  rbox(g, 0.06, 0.11, 1.72, GLOSS_BLACK, -2.23, 0.73, 0, 0.02, { cast: false });
  box(g, 0.024, 0.028, 1.62, tailMat, -2.265, 0.74, 0, { cast: false, receive: false });
  for (const s of [-1, 1]) {
    box(g, 0.024, 0.048, 0.3, tailMat, -2.265, 0.73, s * 0.66, { cast: false, receive: false });
    box(g, 0.02, 0.018, 0.12, revMat, -2.266, 0.69, s * 0.56, { cast: false, receive: false });
  }
  // Multi-fin carbon diffuser & quad titanium exhaust tips
  rbox(g, 0.22, 0.15, 1.64, CARBON, -2.21, 0.25, 0, 0.025, { cast: false });
  for (let i = -2; i <= 2; i++) box(g, 0.18, 0.13, 0.018, GLOSS_BLACK, -2.26, 0.24, i * 0.22, { cast: false });
  for (const s of [-1, 1]) {
    for (const off of [0.56, 0.7]) {
      cyl(g, 0.046, 0.048, 0.16, TITANIUM, -2.28, 0.26, s * off, { rz: Math.PI / 2, seg: 16, cast: false });
      cyl(g, 0.036, 0.036, 0.012, GLOSS_BLACK, -2.362, 0.26, s * off, { rz: Math.PI / 2, seg: 14, cast: false });
    }
  }
  // Swan-neck carbon rear wing cleanly mounted on rear deck
  rbox(g, 0.28, 0.026, 1.72, CARBON, -2.04, 1.04, 0, 0.01, { rz: 0.09, cast: true });
  for (const s of [-1, 1]) {
    rbox(g, 0.32, 0.12, 0.018, CARBON, -2.04, 1.02, s * 0.86, 0.008, { cast: false });
    box(g, 0.09, 0.18, 0.026, TITANIUM, -1.98, 0.95, s * 0.44, { rz: 0.18, cast: false });
  }
  addPlate(g, "DIKU 01", -2.25, 0.48, -1, 0.46, 0.11);

  /* ---------- FORGED WHEELS, MIRRORS, WIPERS & CONTACT AO ---------- */
  for (const [wx, wz] of [[-1.37, -0.83], [-1.37, 0.83], [1.37, -0.83], [1.37, 0.83]] as [number, number][]) {
    addWheel(g, M, wx, wz, 0.345, 0.28, { caliper: CALIPER_RED, spokeStyle: "twin5", archFlareMat: CARBON, castShadow: true });
  }
  addSideMirrors(g, 0.64, 0.91, 0.86, paint, CARBON);
  addCowlWipers(g, 0.87, 0.88, 0.72);
  addGroundContactAO(g, 4.95, 2.38, 0.012);

  mergeVehicleParts(g);
  ctx.world.boxFromObject(g, 0, "sports car");
  return g;
}

/* ------------------------------------------------------------------ */
/*  2. Upgraded Luxury Family SUV (Carport Bay 2)                      */
/* ------------------------------------------------------------------ */

export function buildFamilyCar(ctx: Ctx, x: number, z: number, ry = 0, colorHex = 0x182b47) {
  const M = ctx.mats;
  const g = group(ctx.root, x, 0.036, z, ry, "family-car");
  const paint = makePaint(colorHex, 0.62, 0.2, 0.055);
  const glass = seeThroughGlass(0x0d1620, 0.5);
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xfff5e2, toneMapped: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2620, toneMapped: false });

  // Narrow inner structural spine (width 1.38) leaves genuine DEEP OPEN WHEEL ARCHES for the 21-inch alloys!
  const lowerProfile: [number, number][] = [
    [-2.36, 0.38],
    [-2.38, 1.04],
    [-2.24, 1.09],
    [1.06, 1.08],
    [2.14, 1.04],
    [2.36, 0.92],
    [2.40, 0.54],
    [2.28, 0.33],
    [1.92, 0.25],
    [-2.08, 0.25],
    [-2.34, 0.32],
  ];
  const innerSpine = new THREE.Mesh(profileGeo(lowerProfile, 1.36, 0.045), paint);
  innerSpine.castShadow = true;
  innerSpine.receiveShadow = true;
  g.add(innerSpine);

  // Full-width sculpted centre doors (strictly between the axles, x = -0.96..+0.96)
  rbox(g, 1.92, 0.80, 1.96, paint, 0.0, 0.68, 0, 0.06, { cast: true });
  // Full-width front & rear bumper quarters outside the wheel arches
  rbox(g, 0.48, 0.66, 1.94, paint, 2.18, 0.68, 0, 0.06, { cast: false });
  rbox(g, 0.48, 0.72, 1.96, paint, -2.18, 0.72, 0, 0.06, { cast: false });
  // Full-width upper shoulder / hood-fender deck cleanly above the wheel arches (y = 0.88..1.09)
  rbox(g, 4.74, 0.23, 1.96, paint, 0.0, 0.975, 0, 0.055, { cast: false });

  // Gloss-black lower sill cladding between the wheels, brushed-aluminium skid plates & side running boards
  box(g, 1.98, 0.12, 1.98, SATIN_BLACK, 0, 0.27, 0, { cast: false });
  rbox(g, 0.16, 0.12, 1.56, TITANIUM, 2.38, 0.32, 0, 0.025, { cast: false });
  rbox(g, 0.14, 0.12, 1.56, TITANIUM, -2.38, 0.33, 0, 0.025, { cast: false });
  for (const s of [-1, 1]) {
    rbox(g, 2.08, 0.055, 0.16, TITANIUM, 0.0, 0.31, s * 1.02, 0.015, { cast: false });
    // Door shut lines & flush chrome door handles
    for (const sx of [-1.42, -0.18, 0.92]) box(g, 0.008, 0.68, 0.008, SATIN_BLACK, sx, 0.7, s * 0.99, { cast: false });
    for (const hx0 of [-0.58, 0.52]) rbox(g, 0.15, 0.026, 0.022, CHROME_AUTO, hx0, 0.98, s * 0.996, 0.008, { cast: false });
  }

  /* ---------- TRUE HOLLOW FLOATING-ROOF GREENHOUSE (No duplicate glass!) ---------- */
  rbox(g, 2.74, 0.06, 1.58, GLOSS_BLACK, -0.82, 1.76, 0, 0.028, { cast: true });
  // Panoramic sunroof tinted glass inlay + satin-silver roof rails
  box(g, 1.96, 0.015, 1.2, seeThroughGlass(0x09111a, 0.62), -0.78, 1.792, 0, { cast: false });
  for (const s of [-1, 1]) {
    rbox(g, 2.48, 0.042, 0.045, TITANIUM, -0.82, 1.815, s * 0.68, 0.012, { cast: false });
    // Gloss-black A, B, C & D pillars creating the signature floating-roof look
    tube(g, [1.02, 1.08, s * 0.87], [0.50, 1.75, s * 0.76], 0.036, GLOSS_BLACK, 8, false);
    tube(g, [-0.18, 1.08, s * 0.88], [-0.18, 1.75, s * 0.77], 0.036, GLOSS_BLACK, 8, false);
    tube(g, [-1.24, 1.08, s * 0.88], [-1.28, 1.75, s * 0.77], 0.036, GLOSS_BLACK, 8, false);
    tube(g, [-2.28, 1.08, s * 0.87], [-2.14, 1.75, s * 0.76], 0.048, GLOSS_BLACK, 8, false);
    // Clean single-layer side glazing
    quad(g, [
      [0.98, 1.09, s * 0.87],
      [0.50, 1.74, s * 0.76],
      [-2.12, 1.74, s * 0.76],
      [-2.24, 1.09, s * 0.87],
    ], glass);
  }
  // Sloped windscreen & tailgate glass
  quad(g, [
    [0.50, 1.75, -0.75],
    [0.50, 1.75, 0.75],
    [1.04, 1.08, 0.86],
    [1.04, 1.08, -0.86],
  ], glass);
  quad(g, [
    [-2.14, 1.74, -0.74],
    [-2.14, 1.74, 0.74],
    [-2.34, 1.08, 0.85],
    [-2.34, 1.08, -0.85],
  ], glass);
  // Roof shark-fin antenna + rear roof spoiler with 3rd brake light
  rbox(g, 0.16, 0.06, 0.04, GLOSS_BLACK, -1.78, 1.81, 0, 0.015, { cast: false });
  rbox(g, 0.24, 0.05, 1.54, GLOSS_BLACK, -2.22, 1.75, 0, 0.018, { cast: false });
  box(g, 0.018, 0.02, 0.54, tailMat, -2.345, 1.745, 0, { cast: false, receive: false });

  /* ---------- VISIBLE 3-ROW CREAM & WALNUT LUXURY INTERIOR ---------- */
  rbox(g, 0.44, 0.3, 1.68, LEATHER_DARK, 0.76, 1.08, 0, 0.05, { cast: false });
  box(g, 0.02, 0.14, 0.58, DASH_SCREEN, 0.54, 1.17, 0.16, { cast: false });
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.02, 8, 22), LEATHER_DARK);
  sw.position.set(0.48, 1.2, 0.44);
  sw.rotation.y = Math.PI / 2;
  sw.rotation.z = 0.24;
  g.add(sw);
  // Row 1 captain chairs + Row 2 bench + Row 3 headrests
  for (const s of [-1, 1]) {
    rbox(g, 0.48, 0.11, 0.48, LEATHER_CREAM, 0.12, 0.92, s * 0.44, 0.04, { cast: false });
    rbox(g, 0.13, 0.52, 0.46, LEATHER_CREAM, -0.1, 1.2, s * 0.44, 0.05, { rz: 0.14, cast: false });
    rbox(g, 0.1, 0.16, 0.25, LEATHER_CREAM, -0.17, 1.52, s * 0.44, 0.04, { cast: false });
  }
  rbox(g, 0.5, 0.12, 1.52, LEATHER_CREAM, -0.86, 0.94, 0, 0.045, { cast: false });
  rbox(g, 0.13, 0.5, 1.52, LEATHER_CREAM, -1.08, 1.22, 0, 0.05, { rz: 0.14, cast: false });
  for (const sz of [-0.5, 0, 0.5]) rbox(g, 0.09, 0.15, 0.24, LEATHER_CREAM, -1.14, 1.53, sz, 0.035, { cast: false });
  for (const sz of [-0.42, 0.42]) rbox(g, 0.1, 0.16, 0.24, LEATHER_CREAM, -1.84, 1.52, sz, 0.035, { cast: false });
  // Dark tailored parcel shelf & load floor inside rear tailgate window
  box(g, 0.72, 0.04, 1.54, LEATHER_DARK, -1.96, 1.09, 0, { cast: false });

  /* ---------- FRONT GRILLE, PROJECTOR HEADLAMPS & REAR LED TAILGATE ---------- */
  rbox(g, 0.08, 0.36, 1.18, GLOSS_BLACK, 2.45, 0.84, 0, 0.025, { cast: false });
  for (let i = 0; i < 4; i++) box(g, 0.03, 0.018, 1.1, CHROME_AUTO, 2.495, 0.71 + i * 0.085, 0, { cast: false });
  for (const s of [-1, 1]) {
    // Twin-projector LED headlamps + DRL halo
    rbox(g, 0.1, 0.16, 0.38, GLOSS_BLACK, 2.44, 0.88, s * 0.74, 0.024, { cast: false });
    rbox(g, 0.03, 0.035, 0.34, drlMat, 2.495, 0.93, s * 0.74, 0.008, { cast: false, receive: false });
    for (const off of [-0.07, 0.07]) cyl(g, 0.032, 0.032, 0.03, drlMat, 2.49, 0.85, s * (0.74 + off), { rz: Math.PI / 2, seg: 12, cast: false });
    // Lower LED fog lamp
    box(g, 0.04, 0.045, 0.22, drlMat, 2.44, 0.5, s * 0.72, { cast: false, receive: false });
    // Vertical smoked LED rear tail lamps
    rbox(g, 0.06, 0.42, 0.14, GLOSS_BLACK, -2.44, 0.92, s * 0.84, 0.02, { cast: false });
    box(g, 0.024, 0.34, 0.065, tailMat, -2.475, 0.92, s * 0.84, { cast: false, receive: false });
    // Dual chrome trapezoidal exhaust finishers
    rbox(g, 0.1, 0.08, 0.2, CHROME_AUTO, -2.42, 0.35, s * 0.62, 0.02, { cast: false });
    box(g, 0.04, 0.055, 0.15, GLOSS_BLACK, -2.46, 0.35, s * 0.62, { cast: false });
  }
  // Gloss-black horizontal rear finisher bar linking the vertical taillights
  box(g, 0.03, 0.09, 1.56, GLOSS_BLACK, -2.455, 0.94, 0, { cast: false });
  addPlate(g, "DIKU 02", 2.495, 0.5, 1, 0.48, 0.115);
  addPlate(g, "DIKU 02", -2.465, 0.68, -1, 0.48, 0.115);

  /* ---------- 21-INCH MULTI-SPOKE ALLOYS, MIRRORS, WIPERS & CONTACT AO ---------- */
  for (const [wx, wz] of [[-1.46, -0.89], [-1.46, 0.89], [1.46, -0.89], [1.46, 0.89]] as [number, number][]) {
    addWheel(g, M, wx, wz, 0.4, 0.29, { caliper: CALIPER_GOLD, spokeStyle: "multi10", archFlareMat: GLOSS_BLACK, castShadow: true });
  }
  addSideMirrors(g, 0.84, 1.12, 0.92, paint, GLOSS_BLACK);
  addCowlWipers(g, 1.06, 1.1, 0.82);
  addGroundContactAO(g, 5.4, 2.52, 0.012);

  mergeVehicleParts(g);
  ctx.world.boxFromObject(g, 0, "family car");
  return g;
}

/* ------------------------------------------------------------------ */
/*  3. Fixed & Upgraded Superbike (Carport Bay 3)                      */
/* ------------------------------------------------------------------ */

export function buildSportsBike(ctx: Ctx, x: number, z: number, ry = 0) {
  const g = group(ctx.root, x, 0.036, z, ry, "sports-bike");
  const red = makePaint(0xb41522, 0.62, 0.16, 0.04);
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a84f, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.4 });
  const tinted = seeThroughGlass(0x141d28, 0.52);
  const ledWhite = new THREE.MeshBasicMaterial({ color: 0xfff6e2, toneMapped: false });
  const ledRed = new THREE.MeshBasicMaterial({ color: 0xff2820, toneMapped: false });

  // Properly aligned wheels (hub & dual perforated brake rotors rotated rx = PI/2 along Z-axis!)
  for (const wx of [-0.72, 0.74]) {
    const spin = group(g, wx, 0.335, 0);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.056, 14, 32), TYRE);
    tire.castShadow = true;
    spin.add(tire);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.228, 0.016, 8, 32), ALLOY_DARK);
    spin.add(rim);
    // Hub aligned properly along the Z-axis
    cyl(spin, 0.052, 0.052, 0.14, TITANIUM, 0, 0, 0, { rx: Math.PI / 2, seg: 16, cast: false });
    // Five Y-spokes
    for (let i = 0; i < 5; i++) {
      const a0 = (i / 5) * Math.PI * 2;
      for (const off of [-0.14, 0.14]) {
        const a = a0 + off;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.024, 0.024), ALLOY);
        spoke.position.set(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0);
        spoke.rotation.z = a;
        spin.add(spoke);
      }
    }
    // Dual front / single rear drilled brake discs aligned cleanly to Z-axis!
    const discSides = wx > 0 ? [-0.068, 0.068] : [0.068];
    for (const dz of discSides) {
      cyl(spin, 0.175, 0.175, 0.01, BRAKE_DISC, 0, 0, dz, { rx: Math.PI / 2, seg: 24, cast: false });
      box(spin, 0.052, 0.11, 0.036, CALIPER_RED, -0.11, 0.1, dz * 1.08, { rz: -0.45, cast: false });
    }
  }

  // Twin-spar chassis, engine block, radiator, single-sided swingarm & chain
  for (const s of [-1, 1]) {
    tube(g, [-0.34, 0.56, s * 0.11], [-0.72, 0.335, s * 0.11], 0.026, TITANIUM, 8, false);
    tube(g, [-0.46, 0.86, s * 0.13], [0.42, 0.9, s * 0.12], 0.028, TITANIUM, 8, false);
  }
  rbox(g, 0.46, 0.34, 0.3, SATIN_BLACK, 0.02, 0.56, 0, 0.04, { cast: true });
  box(g, 0.045, 0.28, 0.32, ALLOY_DARK, 0.48, 0.62, 0, { cast: false });
  cyl(g, 0.095, 0.095, 0.018, TITANIUM, -0.72, 0.335, 0.095, { rx: Math.PI / 2, seg: 18, cast: false });
  tube(g, [-0.72, 0.40, 0.10], [0.0, 0.58, 0.10], 0.01, SATIN_BLACK, 6, false);
  tube(g, [-0.72, 0.27, 0.10], [0.0, 0.46, 0.10], 0.01, SATIN_BLACK, 6, false);

  // Upside-down gold Öhlins forks & clip-on handlebars
  for (const s of [-1, 1]) {
    tube(g, [0.74, 0.335, s * 0.105], [0.46, 1.02, s * 0.105], 0.03, gold, 10, true);
    tube(g, [0.46, 1.0, s * 0.11], [0.39, 0.97, s * 0.32], 0.018, SATIN_BLACK, 8, false);
    tube(g, [0.40, 0.98, s * 0.31], [0.33, 0.96, s * 0.34], 0.008, CHROME_AUTO, 6, false);
    // Winglet mirrors
    tube(g, [0.64, 1.05, s * 0.15], [0.62, 1.18, s * 0.28], 0.009, SATIN_BLACK, 6, false);
    rbox(g, 0.06, 0.04, 0.1, CARBON, 0.62, 1.19, s * 0.3, 0.014, { cast: false });
  }

  // Sculpted tank, saddle, upswept tail & aero fairings with carbon winglets
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 16), red);
  tank.scale.set(1.25, 0.72, 0.88);
  tank.position.set(0.12, 0.94, 0);
  tank.castShadow = true;
  g.add(tank);
  rbox(g, 0.54, 0.085, 0.26, LEATHER_DARK, -0.3, 0.89, 0, 0.035, { cast: false });
  rbox(g, 0.42, 0.13, 0.2, red, -0.72, 0.99, 0, 0.045, { rz: -0.22, cast: true });
  box(g, 0.06, 0.03, 0.16, ledRed, -0.92, 1.02, 0, { cast: false, receive: false });

  // Sculpted tapered aerodynamic nose cowl, carbon winglets, bubble windscreen & twin LED eyes
  const cowlGeo = profileGeo(
    [[0.22, 0.56], [0.58, 0.62], [0.89, 0.88], [0.84, 1.03], [0.46, 1.12], [0.22, 0.94]],
    0.26,
    0.045,
  );
  const cowl = new THREE.Mesh(cowlGeo, red);
  cowl.castShadow = true;
  cowl.receiveShadow = true;
  g.add(cowl);
  for (const s of [-1, 1]) {
    rbox(g, 0.52, 0.28, 0.045, red, 0.36, 0.73, s * 0.155, 0.03, { rz: 0.2, cast: true });
    rbox(g, 0.18, 0.02, 0.11, CARBON, 0.64, 0.84, s * 0.21, 0.008, { rz: -0.16, cast: false }); // aero winglet
    box(g, 0.04, 0.028, 0.1, ledWhite, 0.88, 0.94, s * 0.085, { ry: s * 0.24, cast: false, receive: false });
  }
  rbox(g, 0.82, 0.11, 0.28, CARBON, 0.08, 0.38, 0, 0.04, { cast: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.28), tinted);
  screen.position.set(0.54, 1.15, 0);
  screen.rotation.set(0, Math.PI / 2, 0.62);
  g.add(screen);
  rbox(g, 0.09, 0.065, 0.18, GLOSS_BLACK, 0.44, 1.07, 0, 0.015, { rz: 0.45, cast: false });
  planeMesh(g, 0.14, 0.05, DASH_SCREEN, 0.41, 1.08, 0, 0, -Math.PI / 2, 0);

  // Titanium underbelly exhaust & clean left-side kickstand touching the floor
  tube(g, [0.05, 0.36, 0.14], [-0.46, 0.46, 0.15], 0.03, TITANIUM, 10, false);
  cyl(g, 0.048, 0.044, 0.28, CARBON, -0.58, 0.5, 0.15, { rz: Math.PI / 2 - 0.3, seg: 14, cast: false });
  tube(g, [-0.18, 0.4, -0.14], [-0.34, 0.02, -0.36], 0.014, SATIN_BLACK, 8, false);
  cyl(g, 0.028, 0.028, 0.012, SATIN_BLACK, -0.34, 0.015, -0.36, { seg: 10, cast: false });

  // Clean rear number plate tucked under the tail
  addPlate(g, "DIKU 03", -0.88, 0.82, -1, 0.19, 0.11);
  addGroundContactAO(g, 2.35, 0.92, 0.012);

  mergeVehicleParts(g);
  ctx.world.boxFromObject(g, 0, "sports bike");
  return g;
}

/* ------------------------------------------------------------------ */
/*  4. Lightweight Realistic Road Traffic Cars (life.ts)               */
/* ------------------------------------------------------------------ */

export type RoadCarKind = "sedan" | "hatch" | "suv";

interface RoadCarDef {
  body: [number, number][];
  belt: number;
  width: number;
  cabin: { rb: number; rt: number; ft: number; fb: number; roof: number; width: number };
  pillars: number[];
  headY: number;
  tailY: number;
  wheelR: number;
  wheelW: number;
  axles: [number, number];
}

const ROAD_CARS: Record<RoadCarKind, RoadCarDef> = {
  sedan: {
    body: [[-2.24, 0.36], [-2.28, 0.62], [-2.2, 0.86], [-1.5, 0.93], [0.95, 0.93], [1.9, 0.82], [2.22, 0.68], [2.28, 0.44], [2.12, 0.24], [-2.1, 0.24]],
    belt: 0.93,
    width: 1.66,
    cabin: { rb: -1.5, rt: -0.98, ft: 0.22, fb: 1.0, roof: 1.37, width: 1.44 },
    pillars: [-0.3],
    headY: 0.63,
    tailY: 0.76,
    wheelR: 0.33,
    wheelW: 0.23,
    axles: [-1.4, 1.4],
  },
  hatch: {
    body: [[-1.94, 0.38], [-1.98, 0.7], [-1.92, 0.92], [-1.6, 0.97], [0.95, 0.95], [1.62, 0.84], [1.92, 0.7], [1.98, 0.46], [1.84, 0.25], [-1.82, 0.25]],
    belt: 0.95,
    width: 1.62,
    cabin: { rb: -1.88, rt: -1.5, ft: 0.2, fb: 1.0, roof: 1.44, width: 1.4 },
    pillars: [-0.42],
    headY: 0.65,
    tailY: 0.82,
    wheelR: 0.31,
    wheelW: 0.21,
    axles: [-1.24, 1.24],
  },
  suv: {
    body: [[-2.3, 0.46], [-2.34, 0.78], [-2.28, 1.04], [-1.9, 1.08], [1.0, 1.06], [1.9, 0.98], [2.28, 0.84], [2.34, 0.52], [2.18, 0.33], [-2.16, 0.33]],
    belt: 1.06,
    width: 1.74,
    cabin: { rb: -2.2, rt: -1.92, ft: 0.3, fb: 1.05, roof: 1.66, width: 1.52 },
    pillars: [-1.08, -0.22],
    headY: 0.78,
    tailY: 0.92,
    wheelR: 0.37,
    wheelW: 0.26,
    axles: [-1.42, 1.42],
  },
};

export interface RoadCar {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  wheelR: number;
  wheelBase: number;
  length: number;
  brake: THREE.MeshBasicMaterial;
  beams: THREE.Object3D;
}

function edgeX(pts: [number, number][], y: number, front: boolean) {
  let best = front ? -Infinity : Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
    const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    best = front ? Math.max(best, x) : Math.min(best, x);
  }
  return best;
}

export function buildRoadCar(M: Mats, kind: RoadCarKind, colorHex: number): RoadCar {
  const d = ROAD_CARS[kind];
  const c = d.cabin;
  const BB = 0.055;
  const root = new THREE.Group();
  root.name = `road-car-${kind}`;
  const paint = makePaint(colorHex, 0.52, 0.24, 0.08);
  const glass = seeThroughGlass(0x0f1822, 0.62);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3d8, toneMapped: false });
  const brake = new THREE.MeshBasicMaterial({ color: 0x8f1016, toneMapped: false });
  const amber = new THREE.MeshBasicMaterial({ color: 0xd97a12, toneMapped: false });

  const xs = d.body.map((p) => p[0]);
  const ys = d.body.map((p) => p[1]);
  const xr = Math.min(...xs);
  const xf = Math.max(...xs);
  const minY = Math.min(...ys);
  const half = d.width / 2 + BB;
  const chalf = c.width / 2;
  const yc = d.belt;

  // Lower body (no shadow casting on fast-moving avenue traffic — smooth contact shadow below)
  const body = new THREE.Mesh(profileGeo(d.body, d.width, BB), paint);
  body.castShadow = false;
  body.receiveShadow = true;
  root.add(body);

  // Hollow greenhouse: roof cap + pillars + genuine clear-tinted windows + dark interior silhouette
  rbox(root, c.ft - c.rt + 0.08, 0.05, c.width, paint, (c.rt + c.ft) / 2, c.roof, 0, 0.022, { cast: false });
  // Interior dark seat/dash silhouettes visible through the glass
  rbox(root, 0.34, 0.22, c.width - 0.14, LEATHER_DARK, c.fb - 0.28, yc + 0.08, 0, 0.04, { cast: false });
  for (const s of [-1, 1]) {
    rbox(root, 0.12, 0.32, 0.38, LEATHER_DARK, c.ft - 0.3, yc + 0.22, s * chalf * 0.48, 0.04, { cast: false });
    tube(root, [c.fb, yc, s * (chalf + 0.04)], [c.ft, c.roof, s * (chalf - 0.04)], 0.028, GLOSS_BLACK, 6, false);
    tube(root, [c.rb, yc, s * (chalf + 0.04)], [c.rt, c.roof, s * (chalf - 0.04)], 0.036, paint, 6, false);
    for (const px of d.pillars) tube(root, [px, yc, s * (chalf + 0.04)], [px, c.roof, s * (chalf - 0.03)], 0.026, GLOSS_BLACK, 6, false);
    quad(root, [
      [c.fb - 0.03, yc + 0.01, s * (chalf + 0.03)],
      [c.ft, c.roof - 0.02, s * (chalf - 0.03)],
      [c.rt, c.roof - 0.02, s * (chalf - 0.03)],
      [c.rb + 0.04, yc + 0.01, s * (chalf + 0.03)],
    ], glass);
  }
  quad(root, [
    [c.ft, c.roof - 0.02, -(chalf - 0.05)],
    [c.ft, c.roof - 0.02, chalf - 0.05],
    [c.fb, yc + 0.02, chalf],
    [c.fb, yc + 0.02, -chalf],
  ], glass);
  quad(root, [
    [c.rt, c.roof - 0.02, -(chalf - 0.05)],
    [c.rt, c.roof - 0.02, chalf - 0.05],
    [c.rb, yc + 0.02, chalf],
    [c.rb, yc + 0.02, -chalf],
  ], glass);

  // Grille, headlights, taillights, bumpers, number plates
  const yIntake = minY + 0.2;
  rbox(root, 0.08, 0.14, half * 1.44, SATIN_BLACK, edgeX(d.body, yIntake, true) + BB - 0.03, yIntake, 0, 0.025, { cast: false });
  const headX = edgeX(d.body, d.headY, true) + BB - 0.004;
  const tailX = edgeX(d.body, d.tailY, false) - BB + 0.004;
  const lampZ = half - 0.25;
  rbox(root, 0.05, 0.085, (lampZ - 0.19) * 2, GLOSS_BLACK, headX - 0.004, d.headY, 0, 0.02, { cast: false });
  for (const s of [-1, 1]) {
    rbox(root, 0.05, 0.08, 0.34, headMat, headX, d.headY, s * lampZ, 0.02, { cast: false, receive: false });
    rbox(root, 0.04, 0.025, 0.1, amber, headX - 0.004, d.headY - 0.065, s * (lampZ + 0.08), 0.01, { cast: false, receive: false });
    rbox(root, 0.05, 0.09, 0.36, brake, tailX, d.tailY, s * (lampZ - 0.01), 0.02, { cast: false, receive: false });
    rbox(root, 0.12, 0.024, 0.02, CHROME_AUTO, (c.ft + c.rb) * 0.3, d.belt - 0.08, s * (half + 0.004), 0.008, { cast: false });
  }
  addPlate(root, `AUR ${1000 + (colorHex % 8999)}`, edgeX(d.body, yIntake, true) + BB + 0.018, yIntake, 1, 0.42, 0.1);
  addPlate(root, `AUR ${1000 + (colorHex % 8999)}`, edgeX(d.body, minY + 0.34, false) - BB - 0.014, minY + 0.34, -1, 0.42, 0.1);
  addSideMirrors(root, c.fb - 0.12, yc + 0.04, chalf + 0.04, paint, paint);
  addCowlWipers(root, c.fb + 0.02, yc + 0.02, chalf - 0.08);

  // Wheels positioned cleanly flush with outer flanks so alloy spokes never clip the lower body
  const wheels: THREE.Object3D[] = [];
  for (const ax of d.axles) {
    for (const s of [-1, 1]) {
      wheels.push(addWheel(root, M, ax, s * (half - d.wheelW / 2 + 0.055), d.wheelR, d.wheelW, { castShadow: false }).spin);
    }
  }

  addGroundContactAO(root, xf - xr + 0.9, half * 2 + 0.85, 0.025);

  if (!beamTex) beamTex = radialTexture("rgba(255,240,205,0.85)", "rgba(255,240,205,0)", 0);
  const beams = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 3.8),
    new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.48, toneMapped: false }),
  );
  beams.rotation.x = -Math.PI / 2;
  beams.position.set(xf + 4.0, 0.04, 0);
  beams.renderOrder = 2;
  beams.visible = false;
  root.add(beams);

  mergeVehicleParts(root, new Set([...wheels, beams]));
  return { root, wheels, wheelR: d.wheelR, wheelBase: d.axles[1] - d.axles[0], length: xf - xr + BB * 2, brake, beams };
}
