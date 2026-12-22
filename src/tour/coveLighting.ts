import * as THREE from "three";
import type { Ctx } from "./context";
import { F1, F2, GY, LOUNGE, WALL_H, hx, hz } from "./core";
import type { DayMode } from "./world";

/**
 * Modern concealed ceiling-cove lighting.
 *
 * Every principal room gets a recessed perimeter cove: a dropped plaster lip a
 * hand below the slab hides a continuous warm LED strip, so the source is never
 * seen — only its light. The ceiling above each cove carries a soft gradient
 * glow that fades toward the middle of the room, the upper walls receive a
 * matching wash, and a warm point light per lounge spreads the glow onto the
 * furniture. A global ambient/hemisphere wash ties the whole project together,
 * growing stronger as the day fades into night.
 */

interface Room {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  ceiling: number;
  /** Relative strength of the room's practical light (0 = strips only). */
  light: number;
  name: string;
}

/**
 * Perimeter-glow texture for a whole ceiling: alpha is 0 at the plane edge,
 * rises to a soft peak just inside the cove lip, then falls away to ~0 in
 * the middle of the room. One plane per room (instead of four overlapping
 * per-wall planes whose gradients were flipped on two walls and whose edges
 * printed hard diagonal bands across the ceiling).
 */
function ceilingFrameTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(size, size);
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const d = Math.min(u, 1 - u, v, 1 - v); // 0 at edge → 0.5 at centre
      const atEdge = smooth(0, 0.09, d); // fade in from the plane edge (no hard seam)
      const falloff = Math.exp(-Math.max(0, d - 0.09) / 0.17); // fade toward centre
      const a = atEdge * falloff;
      const i = (y * size + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 214;
      img.data[i + 2] = 168;
      img.data[i + 3] = Math.round(255 * a);
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function gradientTexture(stops: [number, string][], vertical = true) {
  const canvas = document.createElement("canvas");
  canvas.width = vertical ? 4 : 128;
  canvas.height = vertical ? 128 : 4;
  const g = canvas.getContext("2d")!;
  const grad = vertical ? g.createLinearGradient(0, 0, 0, 128) : g.createLinearGradient(0, 0, 128, 0);
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(0, 0, canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function buildCoveLighting(ctx: Ctx) {
  const root = new THREE.Group();
  root.name = "warm-cove-ambient-lighting";
  root.userData.noMerge = false;
  ctx.root.add(root);

  // Keep the shared fill subtle; the room-local cove fixtures create the depth.
  // AmbientLight is unoccluded and hits outdoors too, so it stays a whisper —
  // the per-room point lights and the scene hemisphere/GI probe do the work.
  const warm = new THREE.AmbientLight(0xffd7ae, 0.05);
  warm.name = "warm-cove-ambient-wash";
  const coveFill = new THREE.HemisphereLight(0xffe5c9, 0x8a6c4a, 0.085);
  coveFill.name = "warm-cove-hemisphere-fill";
  root.add(warm, coveFill);

  // Concealed LED strip (only its glow is normally visible past the lip).
  const stripMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd8ac,
    toneMapped: false,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  // Plaster lip / bulkhead that hides the strip.
  const lipMaterial = new THREE.MeshStandardMaterial({ color: 0xf3efe7, roughness: 0.92, metalness: 0 });
  // Ceiling glow: one soft perimeter frame per room (see ceilingFrameTexture).
  // Additive so the picture never becomes a hard-edged opaque patch.
  const ceilingGlowMaterial = new THREE.MeshBasicMaterial({
    map: ceilingFrameTexture(),
    color: 0xffc27d,
    toneMapped: false,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  // Upper-wall wash falling from the cove. Only a Y rotation is applied per
  // wall, so the vertical gradient points the same way on every wall.
  const wallWashMaterial = new THREE.MeshBasicMaterial({
    map: gradientTexture([
      [0, "rgba(255,216,170,0.9)"],
      [0.35, "rgba(255,206,150,0.38)"],
      [1, "rgba(255,196,130,0.0)"],
    ]),
    color: 0xffc98a,
    toneMapped: false,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const groundCeil = GY + WALL_H;
  const upperCeil = F1 + WALL_H;
  const inset = 0.32;
  const room = (name: string, x0: number, x1: number, z0: number, z1: number, ceiling: number, light = 1): Room => ({
    name, x0: hx(x0) + inset, x1: hx(x1) - inset, z0: hz(z0) + inset, z1: hz(z1) - inset, ceiling, light,
  });
  const rooms: Room[] = [
    room("living room", 0, 18, 24, 44, groundCeil, 1.4),
    room("kitchen & dining", 26, 40, 24, 44, groundCeil, 1.2),
    room("hall & lobby", 0, 34, 16, 24, groundCeil, 1.0),
    room("bedroom 1", 0, 15, 0, 16, groundCeil, 0.9),
    room("bedroom 2", 25, 40, 0, 16, groundCeil, 0.9),
    room("prayer room", 15, 25, 8, 16, groundCeil, 0.6),
    room("gaming room", 0, 18, 24, 36, upperCeil, 1.1),
    room("mini theatre", 26, 40, 24, 36, upperCeil, 0.9),
    room("study lounge", 15, 25, 8, 16, upperCeil, 1.0),
    room("upper hall", 0, 34, 16, 24, upperCeil, 0.9),
    room("bedroom 3", 0, 15, 0, 16, upperCeil, 0.9),
    room("bedroom 4", 25, 40, 0, 16, upperCeil, 0.9),
  ];

  const lights: { light: THREE.PointLight; base: number }[] = [];
  const lipGeometry = new THREE.BoxGeometry(1, 0.1, 0.16);
  const stripGeometry = new THREE.PlaneGeometry(1, 0.035);
  const washGeometry = new THREE.PlaneGeometry(1, 0.8);

  for (const r of rooms) {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const group = new THREE.Group();
    group.name = `cove-${r.name}`;
    group.userData.noMerge = false;
    root.add(group);

    // One cove per wall: edge = (length, centre, rotation about y, inward normal).
    const edges: { len: number; x: number; z: number; ry: number; nx: number; nz: number }[] = [
      { len: w, x: cx, z: r.z0, ry: 0, nx: 0, nz: 1 },
      { len: w, x: cx, z: r.z1, ry: Math.PI, nx: 0, nz: -1 },
      { len: d, x: r.x0, z: cz, ry: Math.PI / 2, nx: 1, nz: 0 },
      { len: d, x: r.x1, z: cz, ry: -Math.PI / 2, nx: -1, nz: 0 },
    ];
    for (const e of edges) {
      const lipOffset = 0.24;
      const lip = new THREE.Mesh(lipGeometry, lipMaterial);
      lip.scale.x = e.len - lipOffset * 1.2;
      lip.position.set(e.x + e.nx * lipOffset, r.ceiling - 0.13, e.z + e.nz * lipOffset);
      lip.rotation.y = e.ry;
      lip.name = "cove-bulkhead-lip";
      lip.userData.noMerge = false;
      group.add(lip);

      const strip = new THREE.Mesh(stripGeometry, stripMaterial);
      strip.scale.x = e.len - lipOffset * 1.4;
      strip.position.set(e.x + e.nx * 0.1, r.ceiling - 0.07, e.z + e.nz * 0.1);
      strip.rotation.set(-Math.PI / 2, 0, e.ry);
      strip.name = "concealed-ceiling-cove";
      strip.userData.noMerge = false;
      group.add(strip);

      // Wall wash hanging just off the wall face below the cove.
      const wash = new THREE.Mesh(washGeometry, wallWashMaterial);
      wash.scale.x = Math.max(0.1, e.len - 0.3);
      wash.position.set(e.x + e.nx * 0.035, r.ceiling - 0.55, e.z + e.nz * 0.035);
      wash.rotation.y = e.ry;
      wash.name = "concealed-cove-wall-wash";
      wash.userData.noMerge = false;
      wash.renderOrder = 3;
      group.add(wash);
    }

    // One ceiling glow plane for the whole room: its texture is 0 at the
    // plane edge and in the centre, peaking softly just inside the lip, so
    // there are no overlapping planes and no straight seam lines to see.
    const ceilingGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      ceilingGlowMaterial,
    );
    ceilingGlow.rotation.x = -Math.PI / 2;
    ceilingGlow.position.set(cx, r.ceiling - 0.015, cz);
    ceilingGlow.name = "concealed-cove-soft-glow";
    ceilingGlow.userData.noMerge = false;
    ceilingGlow.renderOrder = 3;
    group.add(ceilingGlow);

    if (r.light > 0) {
      const light = new THREE.PointLight(0xffc48a, 0.0, Math.max(w, d) * 1.6, 1.8);
      // Hung well below the ceiling plane: at ceiling−0.3 the inverse-square
      // falloff burned a white hotspot into the ceiling directly overhead.
      light.position.set(cx, r.ceiling - 0.62, cz);
      light.name = `cove-wash-light-${r.name}`;
      light.castShadow = false;
      group.add(light);
      lights.push({ light, base: 8.2 * r.light });
    }
  }

  // Terrace sky-lounge pergola cove. The pergola (luxury.ts) spans
  // x 2.82..5.62, z -2.35..0.95 with posts 2.52 m on F2+0.02, so its beam
  // undersides sit at F2+2.51 and the linen shade at ~F2+2.71. Strips tuck
  // just under the beams (middle cross beam + both side beams) and a soft
  // bounce glow hangs just under the shade, with one centred warm point
  // light so the lounge ambient pools under the pergola instead of washing
  // the whole terrace flat. (This used to float at z=-5.1/-4.5, ~4 m north
  // of the pergola in open air — visibly out of place.)
  const pergCx = 4.22, pergCz = -0.7, beamUnderY = F2 + 2.49;
  const terraceStrip = (w: number, d: number, x: number, z: number, name: string) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, d), stripMaterial);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, beamUnderY, z);
    strip.name = name;
    strip.userData.noMerge = false;
    root.add(strip);
  };
  // Middle cross beam (over the pendant line / fire bowl):
  terraceStrip(2.5, 0.04, pergCx, LOUNGE.fire.z, "terrace-concealed-cove");
  // Both side beams:
  terraceStrip(0.04, 3.0, 2.82, pergCz, "terrace-concealed-cove");
  terraceStrip(0.04, 3.0, 5.62, pergCz, "terrace-concealed-cove");
  const terraceGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.3), ceilingGlowMaterial);
  terraceGlow.rotation.set(-Math.PI / 2, 0, 0);
  terraceGlow.position.set(pergCx, F2 + 2.44, pergCz);
  terraceGlow.name = "terrace-pergola-soft-glow";
  terraceGlow.userData.noMerge = false;
  terraceGlow.renderOrder = 3;
  root.add(terraceGlow);
  const terraceLight = new THREE.PointLight(0xffd2a0, 5.0, 7.0, 1.8);
  terraceLight.position.set(pergCx, F2 + 2.05, pergCz);
  terraceLight.name = "cove-wash-light-terrace-sky-lounge";
  terraceLight.castShadow = false;
  root.add(terraceLight);
  lights.push({ light: terraceLight, base: 5.0 });

  const levels: Record<DayMode, { ambient: number; hemi: number; strip: number; glow: number; wash: number; lamp: number }> = {
    day: { ambient: 0.035, hemi: 0.06, strip: 0.5, glow: 0.16, wash: 0.09, lamp: 0.72 },
    afternoon: { ambient: 0.05, hemi: 0.085, strip: 0.75, glow: 0.24, wash: 0.13, lamp: 1.0 },
    night: { ambient: 0.07, hemi: 0.11, strip: 0.95, glow: 0.32, wash: 0.19, lamp: 1.55 },
  };

  // Lamps are handed to the world's practical-light budget, which multiplies
  // each light's authored intensity by the time-of-day / slider factor.
  const apply = (mode: DayMode) => {
    const level = levels[mode];
    warm.intensity = level.ambient;
    coveFill.intensity = level.hemi;
    stripMaterial.opacity = level.strip;
    ceilingGlowMaterial.opacity = level.glow;
    wallWashMaterial.opacity = level.wash;
  };
  for (const l of lights) l.light.intensity = l.base;
  apply("afternoon");

  return {
    setMode(mode: DayMode) {
      apply(mode);
    },
  };
}
