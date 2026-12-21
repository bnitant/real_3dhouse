import * as THREE from "three";
import type { Ctx } from "./context";
import { F2, WALL_H, hx, hz, type Collider } from "./core";
import { TAU, canvasTexture, makeRng } from "./lib";
import snowUrl from "../assets/tex/snow.jpg";
import snowNUrl from "../assets/tex/snow-n.jpg";

const mod = (n: number, m: number) => ((n % m) + m) % m;

function snowflakeTex() {
  return canvasTexture(64, 64, (g) => {
    const glow = g.createRadialGradient(32, 32, 1, 32, 32, 29);
    glow.addColorStop(0, "rgba(255,255,255,0.95)");
    glow.addColorStop(0.35, "rgba(240,248,255,0.55)");
    glow.addColorStop(1, "rgba(240,248,255,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      g.beginPath();
      g.moveTo(32 + Math.cos(a) * 4, 32 + Math.sin(a) * 4);
      g.lineTo(32 + Math.cos(a) * 25, 32 + Math.sin(a) * 25);
      g.stroke();
      for (const r of [13, 19]) {
        const bx = 32 + Math.cos(a) * r;
        const by = 32 + Math.sin(a) * r;
        for (const s of [-1, 1]) {
          const ba = a + s * 0.85;
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(ba) * 6, by + Math.sin(ba) * 6);
          g.stroke();
        }
      }
    }
  });
}

/** Tiling RGB value-noise: drives the patchy way snow first settles and finally melts. */
function snowNoiseTex() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rnd = makeRng(4242);
  for (let ch = 0; ch < 3; ch++) {
    const field = new Float32Array(size * size);
    let amp = 1;
    for (const cells of [8, 16, 32, 64]) {
      const grid = Float32Array.from({ length: cells * cells }, () => rnd());
      for (let y = 0; y < size; y++) {
        const gy = (y / size) * cells;
        const y0 = Math.floor(gy);
        const ty = gy - y0;
        const sy = ty * ty * (3 - 2 * ty);
        const y1 = (y0 + 1) % cells;
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells;
          const x0 = Math.floor(gx);
          const tx = gx - x0;
          const sx = tx * tx * (3 - 2 * tx);
          const x1 = (x0 + 1) % cells;
          const a = grid[y0 * cells + x0] * (1 - sx) + grid[y0 * cells + x1] * sx;
          const b = grid[y1 * cells + x0] * (1 - sx) + grid[y1 * cells + x1] * sx;
          field[y * size + x] += amp * (a * (1 - sy) + b * sy);
        }
      }
      amp *= 0.5;
    }
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < field.length; i++) {
      if (field[i] < min) min = field[i];
      if (field[i] > max) max = field[i];
    }
    for (let i = 0; i < field.length; i++) data[i * 4 + ch] = Math.round(((field[i] - min) / (max - min)) * 255);
  }
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Boot-sole stamp (toe towards +x). White = how far the snow is pressed down. */
function footStampTex() {
  const tex = canvasTexture(96, 48, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.filter = "blur(1.4px)";
    g.fillStyle = "rgb(150,150,150)";
    g.beginPath(); g.ellipse(40, 24, 30, 9, 0, 0, TAU); g.fill();
    g.fillStyle = "rgb(235,235,235)";
    g.beginPath(); g.ellipse(64, 24, 24, 15.5, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(19, 24, 13, 12, 0, 0, TAU); g.fill();
    g.filter = "blur(0.6px)";
    g.strokeStyle = "rgb(165,165,165)";
    g.lineWidth = 2;
    for (let x = 46; x < 88; x += 6) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 3, 24); g.lineTo(x, 40); g.stroke(); }
    for (let x = 10; x < 30; x += 6) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x, 36); g.stroke(); }
    g.filter = "none";
  });
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function discStampTex() {
  const tex = canvasTexture(64, 64, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 64, 64);
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgb(255,255,255)");
    grad.addColorStop(0.55, "rgb(215,215,215)");
    grad.addColorStop(0.82, "rgb(90,90,90)");
    grad.addColorStop(1, "rgb(0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Visible boot impression laid over settled snow as a decal: a shadowed cavity
 * with a soft raised rim of displaced powder, a crisp edge and tread lugs, so a
 * trail of prints reads as real depth from any direction. Toe points +x.
 */
function bootDecalTex() {
  const tex = canvasTexture(192, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const sole = (grow: number) => {
      g.beginPath();
      g.ellipse(122, 48, 50 + grow, 27 + grow, 0, 0, TAU);        // forefoot
      g.ellipse(46, 48, 27 + grow, 21 + grow, 0, 0, TAU);         // heel
      g.rect(46, 48 - 15 - grow, 76, 30 + grow * 2);              // instep
    };
    // Raised rim of pushed-out powder: a soft bright halo around the print.
    g.filter = "blur(5px)";
    g.fillStyle = "rgba(255,255,255,0.55)";
    sole(9); g.fill();
    // Shadowed cavity.
    g.filter = "blur(1.2px)";
    g.fillStyle = "rgba(52,74,112,0.86)";
    sole(0); g.fill();
    // Light reaching the floor of the print (lighter centre, dark walls).
    g.filter = "blur(4px)";
    g.fillStyle = "rgba(150,176,214,0.55)";
    sole(-9); g.fill();
    g.filter = "none";
    // Crisp compressed edge.
    g.strokeStyle = "rgba(28,44,76,0.72)";
    g.lineWidth = 2.2;
    sole(0); g.stroke();
    // Tread lugs: darker blocks with a bright upper edge.
    const lug = (x: number, y: number, lw: number, lh: number) => {
      g.fillStyle = "rgba(24,38,66,0.62)";
      g.fillRect(x, y, lw, lh);
      g.fillStyle = "rgba(190,210,240,0.32)";
      g.fillRect(x, y, lw, 1.5);
    };
    for (let x = 84; x < 164; x += 13) { lug(x, 28, 7, 15); lug(x + 4, 53, 7, 15); }
    for (let x = 28; x < 62; x += 11) { lug(x, 34, 6, 28); }
    lug(146, 40, 5, 16);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Irregular splat left where a snowball bursts against a wall. */
function splatTex() {
  const rnd = makeRng(611);
  return canvasTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    const blob = (x: number, y: number, r: number, a: number) => {
      const grad = g.createRadialGradient(x, y, r * 0.15, x, y, r);
      grad.addColorStop(0, `rgba(255,255,255,${a})`);
      grad.addColorStop(0.7, `rgba(246,250,255,${a * 0.8})`);
      grad.addColorStop(1, "rgba(246,250,255,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    blob(64, 64, 34, 1);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * TAU;
      const d = 18 + rnd() * 20;
      blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 9 + rnd() * 13, 0.95);
    }
    for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU;
      const d = 36 + rnd() * 24;
      blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + rnd() * 5, 0.9);
    }
  });
}

interface SnowStamp { foot: boolean; x: number; z: number; len: number; wid: number; ang: number; strength: number }

/** A top-down "how compressed is the snow here" map for one walkable area. */
interface SnowField {
  rt: THREE.WebGLRenderTarget;
  size: number;
  minX: number;
  minZ: number;
  w: number;
  d: number;
  used: boolean;
  pending: SnowStamp[];
}

interface Snowman {
  g: THREE.Group;
  parts: THREE.Object3D[];
  x: number;
  z: number;
  y: number;
  age: number;
  wobble: number;
  dying: number;
  collider: Collider | null;
}

export interface Weather {
  setRain(on: boolean): void;
  getRain(): boolean;
  setSnow(on: boolean): void;
  getSnow(): boolean;
  /** 0 = bare ground, 1 = a full, deep blanket. */
  snowDepth(): number;
  /** True where there is enough settled snow under the visitor to walk in and play with. */
  snowAt(x: number, y: number, z: number): boolean;
  /** Tracks are only laid while the visitor is actually walking (not seated or on a swing). */
  setOnFoot(on: boolean): void;
  throwSnowball(origin: THREE.Vector3, dir: THREE.Vector3): boolean;
  buildSnowman(px: number, py: number, pz: number, yaw: number): boolean;
}

/** Colliders solid and flat enough that a snowball splat reads correctly on them. */
const SPLAT_TAGS = /wall|parapet|pier|mumty|column|gate|fence|facade|boundary|plinth|door/i;

export function buildWeather(ctx: Ctx, renderer: THREE.WebGLRenderer): Weather {
  const rnd = makeRng(118);

  // Volumetric-looking cloud sprite: dim undersides, bright tops and soft edges.
  const cloudMap = canvasTexture(512, 256, (g, w, h) => {
    const puff = (x: number, y: number, r: number, tone: string) => {
      const grad = g.createRadialGradient(x, y - r * 0.18, r * 0.08, x, y, r);
      grad.addColorStop(0, tone);
      grad.addColorStop(0.62, tone.replace(/[\d.]+\)$/, "0.14)"));
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (let cluster = 0; cluster < 7; cluster++) {
      const cx = 50 + rnd() * (w - 100);
      const cy = 72 + rnd() * 105;
      const puffs = 10 + Math.floor(rnd() * 9);
      for (let i = 0; i < puffs; i++) {
        const x = cx + (rnd() - 0.5) * 150;
        const y = cy + (rnd() - 0.5) * 48;
        const r = 22 + rnd() * 58;
        puff(x, y + r * 0.18, r, "rgba(126,145,178,0.20)");
        puff(x, y, r * 0.92, "rgba(250,252,255,0.24)");
        puff(x - r * 0.16, y - r * 0.22, r * 0.48, "rgba(255,255,255,0.20)");
      }
    }
    // Feather the sprite borders so no cloud is ever cut off along a straight edge.
    g.globalCompositeOperation = "destination-in";
    const fadeX = g.createLinearGradient(0, 0, w, 0);
    fadeX.addColorStop(0, "rgba(0,0,0,0)"); fadeX.addColorStop(0.16, "#000"); fadeX.addColorStop(0.84, "#000"); fadeX.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = fadeX;
    g.fillRect(0, 0, w, h);
    const fadeY = g.createLinearGradient(0, 0, 0, h);
    fadeY.addColorStop(0, "rgba(0,0,0,0)"); fadeY.addColorStop(0.2, "#000"); fadeY.addColorStop(0.8, "#000"); fadeY.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = fadeY;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-over";
  });
  const clouds = new THREE.Group();
  clouds.name = "drifting sky clouds";
  for (let i = 0; i < 18; i++) {
    const a = TAU * (i / 18) + rnd() * 0.2;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudMap, transparent: true, depthWrite: false, fog: false, opacity: 0.56 }));
    m.position.set(Math.sin(a) * 248, 52 + rnd() * 96, Math.cos(a) * 248);
    m.scale.set(105 + rnd() * 70, 34 + rnd() * 22, 1);
    clouds.add(m);
  }
  ctx.root.add(clouds);

  // Rain: 1,100 wind-slanted instanced drops in a volume that follows the visitor.
  const count = 1100;
  const dropGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 5, 1, true);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.34, depthWrite: false });
  const rain = new THREE.InstancedMesh(dropGeo, dropMat, count);
  rain.name = "falling rain";
  rain.frustumCulled = false;
  rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rain.visible = false;
  ctx.root.add(rain);
  const dropSeeds = Array.from({ length: count }, () => [rnd(), rnd(), rnd(), rnd()]);

  const splashCount = 90;
  const splashGeo = new THREE.RingGeometry(0.72, 1, 20);
  const splashMat = new THREE.MeshBasicMaterial({ color: 0xbfe0ef, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const splashes = new THREE.InstancedMesh(splashGeo, splashMat, splashCount);
  splashes.name = "rain splashes";
  splashes.frustumCulled = false;
  splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  splashes.visible = false;
  ctx.root.add(splashes);
  const splashSeeds = Array.from({ length: splashCount }, () => [rnd(), rnd(), rnd(), rnd()]);

  // Low drifting mist puffs that soften the street and garden in wet weather.
  const mistCount = 220;
  const mistPos = new Float32Array(mistCount * 3);
  const mistSeeds = Array.from({ length: mistCount }, () => [rnd(), rnd(), rnd(), rnd()]);
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute("position", new THREE.BufferAttribute(mistPos, 3).setUsage(THREE.DynamicDrawUsage));
  const mist = new THREE.Points(
    mistGeo,
    new THREE.PointsMaterial({ color: 0xdcecf5, size: 0.85, transparent: true, opacity: 0.1, depthWrite: false, sizeAttenuation: true }),
  );
  mist.name = "weather mist";
  mist.frustumCulled = false;
  mist.visible = false;
  ctx.root.add(mist);

  /* ------------------------------------------------------------------ */
  /*  Snow                                                               */
  /* ------------------------------------------------------------------ */
  // Falling flakes: a near layer of large flakes and a deeper layer of fine ones.
  const flakeMap = snowflakeTex();
  const makeFlakes = (n: number, size: number, opacity: number, name: string) => {
    const pos = new Float32Array(n * 3);
    const seeds = Array.from({ length: n }, () => [rnd(), rnd(), rnd(), rnd(), rnd()]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ map: flakeMap, color: 0xffffff, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true }),
    );
    points.name = name;
    points.frustumCulled = false;
    points.visible = false;
    ctx.root.add(points);
    return { pos, seeds, geo, points, n };
  };
  const flakeLayers = [
    { ...makeFlakes(1500, 0.085, 0.95, "falling snow"), range: 26, fall: 1.9, sway: 0.5 },
    { ...makeFlakes(2100, 0.05, 0.85, "fine falling snow"), range: 44, fall: 1.35, sway: 0.75 },
  ];

  // Settled snow: real photographic albedo + normal maps, world-space tiling.
  const TILE = 2.35;
  const texLoader = new THREE.TextureLoader();
  const snowMap = texLoader.load(snowUrl);
  snowMap.colorSpace = THREE.SRGBColorSpace;
  const snowNormal = texLoader.load(snowNUrl);
  snowNormal.colorSpace = THREE.NoColorSpace;
  for (const tex of [snowMap, snowNormal]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
  }
  const blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  blackTex.needsUpdate = true;
  const shared = { uAccum: { value: 0 }, uGlint: { value: 1 }, uNoise: { value: snowNoiseTex() } };

  const makeField = (size: number, minX: number, minZ: number, w: number, d: number): SnowField => ({
    rt: new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      format: THREE.RedFormat,
    }),
    size, minX, minZ, w, d, used: false, pending: [],
  });
  const HOUSE = { x0: hx(0), x1: hx(40), z0: hz(0), z1: hz(44) };
  const CARPORT = { x0: 2.35, x1: 8.25, z0: 3.8, z1: 9.8 };
  const SWING_PAD = { x: -5.1, z: 8.1 };
  const TERRACE = { x0: HOUSE.x0 + 0.32, x1: HOUSE.x1 - 0.32, z0: HOUSE.z0 + 0.32, z1: HOUSE.z1 - 0.32 };
  const MUMTY = { x0: hx(18) - 0.1, x1: hx(26) + 0.1, z0: hz(24) - 0.1, z1: hz(36) + 0.1 };
  // One 8-bit channel: ~1.2 cm per texel on capable GPUs, ~2.3 cm on modest ones.
  const roomy = renderer.capabilities.maxTextureSize >= 8192 && (navigator.hardwareConcurrency ?? 4) >= 6 && window.innerWidth >= 760;
  const groundField = makeField(roomy ? 4096 : Math.min(2048, renderer.capabilities.maxTextureSize), -24, -18, 48, 48);
  const terraceField = makeField(1024, TERRACE.x0, TERRACE.z0, TERRACE.x1 - TERRACE.x0, TERRACE.z1 - TERRACE.z0);
  const fields = [groundField, terraceField];
  const inRect = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number, pad = 0) =>
    x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
  /** The snow field under a point standing at height y, or null where no snow settles. */
  const fieldAt = (x: number, y: number, z: number): SnowField | null => {
    if (y > F2 - 0.3 && y < F2 + 0.6) return inRect(TERRACE, x, z) && !inRect(MUMTY, x, z) ? terraceField : null;
    if (y < 0.6) {
      if (inRect(HOUSE, x, z) || inRect(CARPORT, x, z)) return null;
      if (x > -23.6 && x < 23.6 && z > -17.6 && z < 29.6) return groundField;
    }
    return null;
  };

  const snowMaterial = (field: SnowField | null) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfbfdff,
      map: snowMap,
      normalMap: snowNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.88,
      metalness: 0,
      envMapIntensity: 0.6,
      transparent: true,
      depthWrite: false,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uAccum = shared.uAccum;
      shader.uniforms.uGlint = shared.uGlint;
      shader.uniforms.uNoise = shared.uNoise;
      shader.uniforms.uMask = { value: field ? field.rt.texture : blackTex };
      shader.uniforms.uRect = { value: field ? new THREE.Vector4(field.minX, field.minZ, 1 / field.w, 1 / field.d) : new THREE.Vector4(0, 0, 0, 0) };
      shader.uniforms.uTexel = { value: field ? 1.5 / field.size : 0 };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSnowW;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSnowW = (modelMatrix * vec4(position, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vSnowW;
          uniform float uAccum; uniform float uGlint; uniform float uTexel;
          uniform sampler2D uNoise; uniform sampler2D uMask; uniform vec4 uRect;
          float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          vec2 snowXZ = vSnowW.xz;
          // Snow settles in patches that grow and merge, and melts back the same way.
          float snowN = texture2D(uNoise, snowXZ * 0.037).r * 0.55 + texture2D(uNoise, snowXZ * 0.29 + 0.37).g * 0.3 + texture2D(uNoise, snowXZ * 1.9).b * 0.15;
          float snowCover = clamp((uAccum * 1.75 - snowN) / 0.2, 0.0, 1.0);
          float snowDeep = smoothstep(0.2, 0.75, uAccum);
          float snowDist = distance(cameraPosition, vSnowW);
          float snowNear = 1.0 - smoothstep(26.0, 44.0, snowDist);
          // Footprints, craters and scuffs come from the compression map.
          vec2 snowUv = (snowXZ - uRect.xy) * uRect.zw;
          float snowPress = texture2D(uMask, snowUv).r * (1.0 - smoothstep(34.0, 62.0, distance(cameraPosition, vSnowW)));
          vec2 snowGrad = vec2(
            texture2D(uMask, snowUv + vec2(uTexel, 0.0)).r - texture2D(uMask, snowUv - vec2(uTexel, 0.0)).r,
            texture2D(uMask, snowUv + vec2(0.0, uTexel)).r - texture2D(uMask, snowUv - vec2(0.0, uTexel)).r
          ) * snowNear;
          // Snow scatters light forward, so it stays bright even under a low sun; long soft
          // drifts break up the tiling. Packed snow is denser: bluer and darker than powder.
          float snowDrift = texture2D(uNoise, snowXZ * 0.11 + 0.71).g;
          diffuseColor.rgb *= 1.1 + 0.16 * snowDrift;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.30, 0.42, 0.66), clamp(snowPress * 1.35, 0.0, 1.0));
          diffuseColor.rgb *= 1.0 + dot(snowGrad, vec2(12.0, -12.0)) * 0.06;
          // While the cover is still thin a footprint goes right through to the ground.
          diffuseColor.a *= snowCover * (1.0 - snowPress * (1.0 - snowDeep) * 0.92);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          normal = normalize(normal + mat3(viewMatrix) * vec3(snowGrad.x, 0.0, snowGrad.y) * (2.6 + 3.2 * snowDeep));`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          // Ice-crystal glitter: sparse facets that flash as the view direction changes.
          float glintSeed = snowHash(floor(snowXZ * 170.0));
          vec3 glintView = normalize(cameraPosition - vSnowW);
          float glintFlick = fract(glintSeed * 51.7 + dot(glintView, vec3(5.3, 9.1, 7.7)) * 3.0);
          float glint = step(0.986, glintSeed) * smoothstep(0.6, 1.0, glintFlick) * (1.0 - smoothstep(3.0, 15.0, snowDist));
          totalEmissiveRadiance += vec3(0.86, 0.93, 1.0) * glint * uGlint * snowCover * (1.0 - snowPress);`,
        );
    };
    mat.customProgramCacheKey = () => "diku-snow-surface";
    return mat;
  };

  type Rect = [number, number, number, number];
  const sheets: { mesh: THREE.Mesh; baseY: number; lift: number }[] = [];
  /** A horizontal snow sheet over [x0,x1] × [z0,z1] with optional rectangular cut-outs. */
  const sheet = (mat: THREE.Material, [x0, x1, z0, z1]: Rect, y: number, lift: number, holes: Rect[] = []) => {
    const shape = new THREE.Shape();
    shape.moveTo(x0, -z1); shape.lineTo(x1, -z1); shape.lineTo(x1, -z0); shape.lineTo(x0, -z0); shape.closePath();
    for (const [a0, a1, b0, b1] of holes) {
      const hole = new THREE.Path();
      hole.moveTo(a0, -b1); hole.lineTo(a0, -b0); hole.lineTo(a1, -b0); hole.lineTo(a1, -b1); hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ShapeGeometry(shape);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / TILE, uv.getY(i) / TILE);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.receiveShadow = true;
    m.renderOrder = 2;
    m.visible = false;
    m.name = "snow blanket";
    ctx.root.add(m);
    sheets.push({ mesh: m, baseY: y, lift });
    return m;
  };
  const groundMat = snowMaterial(groundField);
  const terraceMat = snowMaterial(terraceField);
  const capMat = snowMaterial(null);
  // Whole site: garden, drive, avenue and park. Dry under the house and the carport roof.
  sheet(groundMat, [-56, 56, -34, 68], 0.06, 0.016, [
    [HOUSE.x0, HOUSE.x1, HOUSE.z0, HOUSE.z1],
    [CARPORT.x0, CARPORT.x1, CARPORT.z0, CARPORT.z1],
  ]);
  // Roof terrace, wrapped around the stair tower so the stairwell stays clear.
  sheet(terraceMat, [TERRACE.x0, TERRACE.x1, TERRACE.z0, TERRACE.z1], F2 + 0.05, 0.03, [[MUMTY.x0, MUMTY.x1, MUMTY.z0, MUMTY.z1]]);
  // The garden swing's round stone pad stands proud of the lawn, so it gets its own cap.
  {
    const geo = new THREE.CircleGeometry(1.45, 48);
    geo.rotateX(-Math.PI / 2);
    const cap = new THREE.Mesh(geo, capMat);
    cap.position.set(SWING_PAD.x, 0.089, SWING_PAD.z);
    const uv = geo.attributes.uv;
    const at = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (at.getX(i) + SWING_PAD.x) / TILE, -(at.getZ(i) + SWING_PAD.z) / TILE);
    cap.receiveShadow = true;
    cap.renderOrder = 2;
    cap.visible = false;
    cap.name = "snow blanket";
    ctx.root.add(cap);
    sheets.push({ mesh: cap, baseY: 0.089, lift: 0.014 });
  }
  sheet(capMat, [0.61 - 1.6, 0.61 + 1.6, -2.44 - 1.95, -2.44 + 1.95], F2 + WALL_H + 0.245, 0.03); // mumty roof
  sheet(capMat, [2.1, 8.5, 3.55, 10.05], 3.41, 0.03); // carport canopy

  // Stamping rig: prints are drawn top-down into each field with MAX blending, so
  // overlapping tracks never double up; a faint subtract pass lets fresh snow refill them.
  const stampScene = new THREE.Scene();
  const stampCam = new THREE.OrthographicCamera(0, 1, 1, 0, 0, 2);
  stampCam.position.z = 1;
  const footTex = footStampTex();
  const discTex = discStampTex();
  const stampGeo = new THREE.PlaneGeometry(1, 1);
  const stampPool = Array.from({ length: 24 }, () => {
    const m = new THREE.Mesh(
      stampGeo,
      new THREE.MeshBasicMaterial({
        map: footTex, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, transparent: true, fog: false,
      }),
    );
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.visible = false;
    stampScene.add(m);
    return m;
  });
  const fadeQuad = new THREE.Mesh(
    stampGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color().setScalar(1.01 / 255), blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, fog: false,
    }),
  );
  fadeQuad.position.set(0.5, 0.5, 0);
  fadeQuad.frustumCulled = false;
  fadeQuad.visible = false;
  stampScene.add(fadeQuad);
  const savedClear = new THREE.Color();
  const clearField = (f: SnowField) => {
    const prev = renderer.getRenderTarget();
    renderer.getClearColor(savedClear);
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(f.rt);
    renderer.clear(true, false, false);
    renderer.setClearColor(savedClear, alpha);
    renderer.setRenderTarget(prev);
    f.pending.length = 0;
    f.used = false;
  };
  const flushStamps = (fade: boolean) => {
    if (!fade && !fields.some((f) => f.pending.length)) return;
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    for (const f of fields) {
      if (!f.used && !f.pending.length) continue;
      if (!f.used) {
        const queued = f.pending.slice();
        clearField(f);
        f.pending = queued;
        f.used = true;
      }
      renderer.setRenderTarget(f.rt);
      if (fade) {
        fadeQuad.visible = true;
        renderer.render(stampScene, stampCam);
        fadeQuad.visible = false;
      }
      while (f.pending.length) {
        const batch = f.pending.splice(0, stampPool.length);
        batch.forEach((st, i) => {
          const m = stampPool[i];
          const c = Math.cos(st.ang);
          const sn = Math.sin(st.ang);
          m.matrix.set(
            (c * st.len) / f.w, (-sn * st.wid) / f.w, 0, (st.x - f.minX) / f.w,
            (sn * st.len) / f.d, (c * st.wid) / f.d, 0, (st.z - f.minZ) / f.d,
            0, 0, 1, 0,
            0, 0, 0, 1,
          );
          m.matrixWorldNeedsUpdate = true;
          const mat = m.material as THREE.MeshBasicMaterial;
          mat.map = st.foot ? footTex : discTex;
          mat.color.setScalar(st.strength);
          m.visible = true;
        });
        renderer.render(stampScene, stampCam);
        for (const m of stampPool) m.visible = false;
      }
    }
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAuto;
  };
  const stamp = (f: SnowField, st: SnowStamp) => {
    if (f.pending.length < 400) f.pending.push(st);
  };

  // Persistent, individually readable boot prints on top of the snow sheet.
  const BOOT_MAX = 256;
  const bootGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const bootMat = new THREE.MeshBasicMaterial({
    map: bootDecalTex(), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    toneMapped: false, side: THREE.DoubleSide, fog: false,
  });
  const bootPrints = new THREE.InstancedMesh(bootGeo, bootMat, BOOT_MAX);
  bootPrints.name = "snow-boot-footprints";
  bootPrints.frustumCulled = false;
  bootPrints.renderOrder = 3;
  ctx.root.add(bootPrints);
  const bootDummy = new THREE.Object3D();
  const bootLife = new Float32Array(BOOT_MAX);
  let bootCursor = 0;
  const clearBootPrints = () => {
    bootDummy.position.set(0, -1000, 0);
    bootDummy.rotation.set(0, 0, 0);
    bootDummy.scale.setScalar(0.0001);
    bootDummy.updateMatrix();
    for (let i = 0; i < BOOT_MAX; i++) {
      bootPrints.setMatrixAt(i, bootDummy.matrix);
      bootLife[i] = 0;
    }
    bootPrints.instanceMatrix.needsUpdate = true;
  };
  clearBootPrints();
  // Prints must sit on the lifted snow sheet, not on the ground underneath it.
  const snowSurfaceY = (field: SnowField | null, y: number) => {
    if (field === terraceField) return F2 + 0.05 + accumulation * 0.03;
    if (field === groundField) return 0.06 + accumulation * 0.016;
    return y;
  };
  const addBootPrint = (x: number, y: number, z: number, ang: number, side: number) => {
    const i = bootCursor++ % BOOT_MAX;
    bootDummy.position.set(x, y + 0.012, z);
    bootDummy.rotation.set(0, -ang, 0);
    // Mirrored instance transforms invert winding; keep both soles positive.
    bootDummy.scale.set(0.37, 1, 0.16);
    void side;
    bootDummy.updateMatrix();
    bootPrints.setMatrixAt(i, bootDummy.matrix);
    bootLife[i] = 1;
    bootPrints.instanceMatrix.needsUpdate = true;
  };

  // Loose powder: one pooled particle cloud for kicked-up snow, throws and impacts.
  const PMAX = 720;
  const pPos = new Float32Array(PMAX * 3).fill(-999);
  const pVel = new Float32Array(PMAX * 3);
  const pLife = new Float32Array(PMAX);
  const pSpan = new Float32Array(PMAX).fill(1);
  const pFade = new Float32Array(PMAX);
  const pSize = new Float32Array(PMAX);
  const pBase = new Float32Array(PMAX);
  const powderGeo = new THREE.BufferGeometry();
  powderGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  powderGeo.setAttribute("aFade", new THREE.BufferAttribute(pFade, 1).setUsage(THREE.DynamicDrawUsage));
  powderGeo.setAttribute("aSize", new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  const powderMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 800 }, uTone: { value: 1 } },
    vertexShader: `attribute float aFade; attribute float aSize; uniform float uScale; varying float vFade;
      void main() { vFade = aFade; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 90.0);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uTone; varying float vFade;
      void main() { float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.12, d) * vFade;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * uTone, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const powder = new THREE.Points(powderGeo, powderMat);
  powder.name = "snow powder";
  powder.frustumCulled = false;
  powder.renderOrder = 4;
  powder.visible = false;
  ctx.root.add(powder);
  let pNext = 0;
  let pLive = 0;
  const puff = (x: number, y: number, z: number, n: number, speed: number, nx = 0, ny = 1, nz = 0, size = 0.05) => {
    for (let k = 0; k < n; k++) {
      const i = pNext;
      pNext = (pNext + 1) % PMAX;
      const a = Math.random() * TAU;
      const u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.25 + Math.random() * 0.75);
      const along = speed * (0.3 + Math.random() * 0.9);
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      pVel[i * 3] = Math.cos(a) * r * s + nx * along;
      pVel[i * 3 + 1] = Math.abs(u) * s * 0.8 + ny * along;
      pVel[i * 3 + 2] = Math.sin(a) * r * s + nz * along;
      pSpan[i] = pLife[i] = 0.45 + Math.random() * 0.75;
      pBase[i] = size * (0.5 + Math.random());
    }
    pLive = Math.max(pLive, 1.3);
    powder.visible = true;
  };

  // Snowballs.
  const snowSolid = new THREE.MeshStandardMaterial({ color: 0xf7faff, map: snowMap, normalMap: snowNormal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.92 });
  const ballGeo = new THREE.SphereGeometry(0.075, 14, 10);
  const balls = Array.from({ length: 8 }, () => {
    const mesh = new THREE.Mesh(ballGeo, snowSolid);
    mesh.castShadow = true;
    mesh.visible = false;
    mesh.name = "snowball";
    ctx.root.add(mesh);
    return { mesh, vel: new THREE.Vector3(), age: 0 };
  });
  const splatMap = splatTex();
  const splatGeo = new THREE.CircleGeometry(1, 20);
  const splats = Array.from({ length: 30 }, () => {
    const mesh = new THREE.Mesh(
      splatGeo,
      new THREE.MeshStandardMaterial({ map: splatMap, color: 0xf7faff, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    mesh.visible = false;
    mesh.renderOrder = 3;
    mesh.name = "snowball splat";
    ctx.root.add(mesh);
    return { mesh, life: 0 };
  });
  let splatNext = 0;
  const FRONT = new THREE.Vector3(0, 0, 1);
  const spin = new THREE.Quaternion();
  const addSplat = (p: THREE.Vector3, n: THREE.Vector3) => {
    const s = splats[splatNext];
    splatNext = (splatNext + 1) % splats.length;
    s.mesh.position.copy(p).addScaledVector(n, 0.012);
    s.mesh.quaternion.setFromUnitVectors(FRONT, n).multiply(spin.setFromAxisAngle(FRONT, Math.random() * TAU));
    s.mesh.scale.setScalar(0.15 + Math.random() * 0.09);
    (s.mesh.material as THREE.MeshStandardMaterial).opacity = 1;
    s.mesh.visible = true;
    s.life = 45;
  };

  // Snowmen.
  const coal = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.7 });
  const carrot = new THREE.MeshStandardMaterial({ color: 0xe8741c, roughness: 0.7 });
  const twig = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.9 });
  const scarf = new THREE.MeshStandardMaterial({ color: 0xb4232e, roughness: 0.95 });
  const felt = new THREE.MeshStandardMaterial({ color: 0x1b1a1d, roughness: 0.85 });
  const snowmen: Snowman[] = [];
  const part = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const makeSnowman = (x: number, y: number, z: number, yaw: number): Snowman => {
    const g = new THREE.Group();
    g.name = "snowman";
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    const base = new THREE.Group();
    base.position.y = 0.3;
    part(base, new THREE.SphereGeometry(0.36, 28, 20), snowSolid, 0, 0, 0).scale.y = 0.9;
    const torso = new THREE.Group();
    torso.position.y = 0.8;
    part(torso, new THREE.SphereGeometry(0.265, 26, 18), snowSolid, 0, 0, 0).scale.y = 0.94;
    for (let i = 0; i < 3; i++) part(torso, new THREE.SphereGeometry(0.024, 10, 8), coal, 0, -0.11 + i * 0.11, 0.262 - Math.abs(i - 1) * 0.022);
    for (const s of [-1, 1]) {
      const arm = part(torso, new THREE.CylinderGeometry(0.011, 0.015, 0.56, 6), twig, s * 0.43, 0.14, 0);
      arm.rotation.z = -s * 1.08;
      const finger = part(torso, new THREE.CylinderGeometry(0.007, 0.009, 0.16, 5), twig, s * 0.6, 0.31, 0.02);
      finger.rotation.z = -s * 0.25;
    }
    const head = new THREE.Group();
    head.position.y = 1.17;
    part(head, new THREE.SphereGeometry(0.185, 24, 18), snowSolid, 0, 0, 0);
    for (const s of [-1, 1]) part(head, new THREE.SphereGeometry(0.022, 10, 8), coal, s * 0.066, 0.05, 0.168);
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.3;
      part(head, new THREE.SphereGeometry(0.012, 8, 6), coal, Math.sin(a) * 0.1, -0.075 + Math.cos(a) * 0.03 - 0.03, 0.166 - Math.abs(a) * 0.03);
    }
    const nose = part(head, new THREE.ConeGeometry(0.03, 0.21, 12), carrot, 0, 0, 0.27);
    nose.rotation.x = Math.PI / 2;
    const wrap = part(head, new THREE.TorusGeometry(0.15, 0.036, 10, 28), scarf, 0, -0.155, 0);
    wrap.rotation.x = Math.PI / 2;
    const tail = part(head, new THREE.BoxGeometry(0.075, 0.26, 0.03), scarf, 0.1, -0.28, 0.15);
    tail.rotation.z = 0.18;
    part(head, new THREE.CylinderGeometry(0.19, 0.19, 0.022, 24), felt, 0, 0.158, 0);
    part(head, new THREE.CylinderGeometry(0.118, 0.125, 0.19, 24), felt, 0, 0.26, 0);
    part(head, new THREE.CylinderGeometry(0.127, 0.127, 0.04, 24), scarf, 0, 0.19, 0);
    const parts = [base, torso, head];
    for (const p of parts) {
      p.scale.setScalar(0.001);
      g.add(p);
    }
    ctx.root.add(g);
    return { g, parts, x, z, y, age: 0, wobble: 0, dying: 0, collider: null };
  };
  const retire = (m: Snowman) => {
    if (m.dying <= 0) m.dying = 1;
    if (m.collider) {
      const i = ctx.world.boxes.indexOf(m.collider);
      if (i >= 0) ctx.world.boxes.splice(i, 1);
      m.collider = null;
    }
  };

  const velocity = new THREE.Vector3();
  const dropQuat = new THREE.Quaternion();
  const splashQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  let raining = false;
  let snowing = false;
  let accumulation = 0;
  let onFoot = true;
  let lastX = NaN;
  let lastZ = NaN;
  let playerY = 0;
  let stride = 0;
  let footSide = 1;
  let fadeClock = 0;
  let throwCooldown = 0;
  const prev = new THREE.Vector3();
  const hitN = new THREE.Vector3();
  const bufSize = new THREE.Vector2();
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const loudness = (p: THREE.Vector3) => Math.max(0.12, 1 - Math.hypot(p.x - lastX, p.z - lastZ) / 30);

  /** Sweep test of a snowball against one collider; snaps the ball to the face it struck. */
  const hitBox = (c: Collider, from: THREE.Vector3, p: THREE.Vector3) => {
    const r = 0.05;
    if (p.x < c.minX - r || p.x > c.maxX + r || p.y < c.minY - r || p.y > c.maxY + r || p.z < c.minZ - r || p.z > c.maxZ + r) return false;
    if (from.x <= c.minX - r) { hitN.set(-1, 0, 0); p.x = c.minX; }
    else if (from.x >= c.maxX + r) { hitN.set(1, 0, 0); p.x = c.maxX; }
    else if (from.y >= c.maxY + r) { hitN.set(0, 1, 0); p.y = c.maxY; }
    else if (from.y <= c.minY - r) { hitN.set(0, -1, 0); p.y = c.minY; }
    else if (from.z <= c.minZ - r) { hitN.set(0, 0, -1); p.z = c.minZ; }
    else if (from.z >= c.maxZ + r) { hitN.set(0, 0, 1); p.z = c.maxZ; }
    else return false; // thrown from inside this volume: let it fly out
    return true;
  };
  const land = (b: (typeof balls)[number], kind: "wall" | "soft" | "floor") => {
    const p = b.mesh.position;
    b.mesh.visible = false;
    puff(p.x, p.y, p.z, 28, 2.5, hitN.x, hitN.y, hitN.z, 0.06);
    ctx.sfx?.snow?.("hit", loudness(p));
    if (kind === "wall") addSplat(p, hitN);
    if (kind !== "floor") return;
    const f = accumulation > 0.12 ? fieldAt(p.x, p.y, p.z) : null;
    if (!f) {
      addSplat(p, hitN);
      return;
    }
    stamp(f, { foot: false, x: p.x, z: p.z, len: 0.36, wid: 0.36, ang: 0, strength: 0.82 });
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU;
      const d = 0.2 + Math.random() * 0.3;
      const s = 0.06 + Math.random() * 0.09;
      stamp(f, { foot: false, x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, len: s, wid: s, ang: 0, strength: 0.5 });
    }
  };
  const flyBall = (b: (typeof balls)[number], dt: number) => {
    const p = b.mesh.position;
    const h = dt / 3;
    for (let s = 0; s < 3; s++) {
      prev.copy(p);
      b.vel.y -= 9.8 * h;
      p.addScaledVector(b.vel, h);
      for (const m of snowmen) {
        if (m.dying > 0 || p.y < m.y || p.y > m.y + 1.5) continue;
        if (Math.hypot(p.x - m.x, p.z - m.z) > 0.4 - (p.y - m.y) * 0.12) continue;
        m.wobble = 1;
        hitN.set(prev.x - m.x, 0.3, prev.z - m.z).normalize();
        return land(b, "soft");
      }
      for (const c of ctx.world.boxes) {
        if (c.tag === "snowman" || !hitBox(c, prev, p)) continue;
        return land(b, SPLAT_TAGS.test(c.tag ?? "") ? "wall" : "soft");
      }
      let top = -Infinity;
      for (const fl of ctx.world.floors) {
        if (prev.y >= fl.y && p.y < fl.y && p.x >= fl.minX && p.x <= fl.maxX && p.z >= fl.minZ && p.z <= fl.maxZ) top = Math.max(top, fl.y);
      }
      if (top > -Infinity) {
        p.y = top;
        hitN.set(0, 1, 0);
        return land(b, "floor");
      }
    }
    b.mesh.rotation.x += dt * 9;
    b.age += dt;
    if (Math.random() < 0.5) puff(p.x, p.y, p.z, 1, 0.25, 0, 0, 0, 0.03);
    if (b.age > 6 || p.y < -3) b.mesh.visible = false;
  };

  ctx.anim.push({
    update(t, dt, px, py, pz) {
      const night = ctx.isNight?.() ?? false;
      clouds.rotation.y = t * 0.0017;
      clouds.children.forEach((c, i) => {
        (c as THREE.Sprite).material.opacity = (night ? 0.16 : 0.54) * (0.82 + 0.18 * Math.sin(t * 0.14 + i));
      });

      accumulation = THREE.MathUtils.clamp(accumulation + (snowing ? dt / 45 : -dt / 90), 0, 1);
      shared.uAccum.value = accumulation;
      shared.uGlint.value = night ? 0.42 : 1;
      for (const s of sheets) {
        s.mesh.visible = accumulation > 0.02;
        s.mesh.position.y = s.baseY + accumulation * s.lift;
      }
      if (accumulation <= 0) for (const f of fields) if (f.used) clearField(f);

      const indoors = py < F2 - 0.5 && px > hx(0) && px < hx(40) && pz > hz(0) && pz < hz(44);
      const showRain = raining && px < 1e5 && !indoors;
      rain.visible = showRain;
      splashes.visible = showRain;
      mist.visible = showRain;
      if (showRain) {
        // Gusting wind: drops slant and drift with a slow breathing variation.
        velocity.set(-1.35 + Math.sin(t * 0.11) * 0.55, -11.5, -0.45 + Math.cos(t * 0.09) * 0.3).normalize();
        dropQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), velocity.clone().negate());
        for (let i = 0; i < count; i++) {
          const [sx, sy, sz, speed] = dropSeeds[i];
          const cycle = mod(sy + t * (0.58 + speed * 0.22), 1);
          const x = px + mod(sx * 30 - cycle * 2.4 + 15, 30) - 15;
          const z = pz + mod(sz * 30 - cycle * 0.55 + 15, 30) - 15;
          const y = py + (1 - cycle) * 14 - 2;
          position.set(x, y, z);
          scale.set(1, 0.34 + speed * 0.34, 1);
          matrix.compose(position, dropQuat, scale);
          rain.setMatrixAt(i, matrix);
        }
        rain.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < splashCount; i++) {
          const [sx, sy, sz, speed] = splashSeeds[i];
          const cycle = mod(sy + t * (0.45 + speed * 0.35), 1);
          const x = px + (sx - 0.5) * 26;
          const z = pz + (sz - 0.5) * 26;
          const r = 0.07 + cycle * 0.3;
          position.set(x, py + 0.035, z);
          scale.set(r, r, r);
          matrix.compose(position, splashQuat, scale);
          splashes.setMatrixAt(i, matrix);
        }
        splashes.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < mistCount; i++) {
          const [sx, sy, sz, speed] = mistSeeds[i];
          const drift = mod(sx * 30 - t * (0.25 + speed * 0.35) + 15, 30) - 15;
          mistPos[i * 3] = px + drift;
          mistPos[i * 3 + 1] = py + 0.25 + sy * 1.6 + Math.sin(t * 0.4 + i) * 0.12;
          mistPos[i * 3 + 2] = pz + (sz - 0.5) * 30;
        }
        mistGeo.attributes.position.needsUpdate = true;
      }

      const showSnow = snowing && px < 1e5 && !indoors;
      for (const L of flakeLayers) {
        L.points.visible = showSnow;
        if (!showSnow) continue;
        const R = L.range;
        const H = R / 2;
        for (let i = 0; i < L.n; i++) {
          const [sx, sy, sz, speed, phase] = L.seeds[i];
          const cycle = mod(sy + (t * L.fall * (0.75 + speed * 0.7)) / 14, 1);
          const gust = Math.sin(t * 0.21 + phase * 6) * 0.7;
          L.pos[i * 3] = px + mod(sx * R - cycle * (2.6 + gust) + Math.sin(t * 1.15 + phase * 20) * L.sway + H, R) - H;
          L.pos[i * 3 + 1] = py + (1 - cycle) * 14 - 1.5;
          L.pos[i * 3 + 2] = pz + mod(sz * R - cycle * 0.8 + Math.cos(t * 0.9 + phase * 16) * L.sway * 0.8 + H, R) - H;
        }
        L.geo.attributes.position.needsUpdate = true;
      }

      // The visitor's own tracks: one boot print per stride, alternating feet.
      if (px < 1e5) {
        const dx = px - lastX;
        const dz = pz - lastZ;
        const moved = Math.hypot(dx, dz);
        const f = onFoot && accumulation > 0.08 ? fieldAt(px, py, pz) : null;
        if (!(moved < 1.2) || !f) stride = 0; // teleported, first frame, or not on snow
        else if (moved > 1e-4) {
          stride += moved;
          const speed = moved / dt;
          if (stride >= THREE.MathUtils.clamp(0.58 + speed * 0.05, 0.62, 1.05)) {
            stride = 0;
            footSide = -footSide;
            const ux = dx / moved;
            const uz = dz / moved;
            const fx = px - uz * 0.105 * footSide;
            const fz = pz + ux * 0.105 * footSide;
            const bootAng = Math.atan2(uz, ux) + footSide * 0.07;
            stamp(f, { foot: true, x: fx, z: fz, len: 0.35, wid: 0.15 * footSide, ang: bootAng, strength: 0.94 });
            addBootPrint(fx, snowSurfaceY(f, py), fz, bootAng, footSide);
            puff(fx + ux * 0.12, py + 0.08, fz + uz * 0.12, speed > 5.5 ? 8 : 4, 0.6 + speed * 0.09, ux * 0.45, 0.45, uz * 0.45, 0.035);
          }
        }
        lastX = px;
        lastZ = pz;
        playerY = py;
      }

      throwCooldown = Math.max(0, throwCooldown - dt);
      for (const b of balls) if (b.mesh.visible) flyBall(b, dt);

      for (let i = snowmen.length - 1; i >= 0; i--) {
        const m = snowmen[i];
        m.age += dt;
        if (accumulation < 0.04 && m.dying <= 0) retire(m);
        if (m.dying > 0) {
          m.dying -= dt / 2.6;
          const k = Math.max(0.001, m.dying);
          m.g.scale.set(0.65 + 0.35 * k, k, 0.65 + 0.35 * k); // slumps as it melts
          if (m.dying <= 0) {
            m.g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
            ctx.root.remove(m.g);
            snowmen.splice(i, 1);
          }
          continue;
        }
        if (m.age < 2.4) {
          m.parts.forEach((p, j) => {
            const k = clamp01((m.age - j * 0.5) / 0.65);
            p.scale.setScalar(Math.max(0.001, 1 - (1 - k) ** 3 + Math.sin(k * Math.PI) * 0.08));
          });
        }
        if (m.wobble > 0.002) {
          m.wobble *= Math.exp(-3 * dt);
          m.g.rotation.z = Math.sin(m.age * 17) * 0.1 * m.wobble;
          m.g.rotation.x = Math.cos(m.age * 13) * 0.06 * m.wobble;
        }
      }

      for (const s of splats) {
        if (!s.mesh.visible) continue;
        s.life -= dt * (accumulation <= 0 ? 10 : 1);
        (s.mesh.material as THREE.MeshStandardMaterial).opacity = clamp01(s.life / 6);
        if (s.life <= 0) s.mesh.visible = false;
      }

      if (pLive > 0) {
        pLive -= dt;
        const drag = Math.max(0, 1 - 1.7 * dt);
        for (let i = 0; i < PMAX; i++) {
          if (pLife[i] <= 0) continue;
          pLife[i] -= dt;
          if (pLife[i] <= 0) {
            pFade[i] = 0;
            pPos[i * 3 + 1] = -999;
            continue;
          }
          pVel[i * 3] *= drag;
          pVel[i * 3 + 1] = pVel[i * 3 + 1] * drag - 5.2 * dt;
          pVel[i * 3 + 2] *= drag;
          pPos[i * 3] += pVel[i * 3] * dt;
          pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
          pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
          const k = pLife[i] / pSpan[i];
          pFade[i] = Math.min(1, k * 2.4) * 0.92;
          pSize[i] = pBase[i] * (1.5 - 0.5 * k);
        }
        powderGeo.attributes.position.needsUpdate = true;
        powderGeo.attributes.aFade.needsUpdate = true;
        powderGeo.attributes.aSize.needsUpdate = true;
        renderer.getDrawingBufferSize(bufSize);
        powderMat.uniforms.uScale.value = bufSize.y * 0.85;
        powderMat.uniforms.uTone.value = night ? 0.5 : 1;
        if (pLive <= 0) powder.visible = false;
      }

      // Fresh snowfall slowly refills old tracks; new prints are drawn on top.
      fadeClock += dt;
      const refill = snowing && fadeClock > 0.8;
      if (refill) fadeClock = 0;
      flushStamps(refill);

      // Fresh snowfall slowly covers old boot decals; melt clears them completely.
      if (accumulation <= 0.08) clearBootPrints();
      else {
        const decay = dt * (refill ? 0.006 : 0.0016);
        for (let i = 0; i < BOOT_MAX; i++) {
          if (bootLife[i] <= 0) continue;
          bootLife[i] -= decay;
          if (bootLife[i] > 0) continue;
          bootPrints.getMatrixAt(i, bootDummy.matrix);
          bootDummy.matrix.decompose(bootDummy.position, bootDummy.quaternion, bootDummy.scale);
          bootDummy.scale.set(0.0001, 0.0001, 0.0001);
          bootDummy.position.y = -1000;
          bootDummy.updateMatrix();
          bootPrints.setMatrixAt(i, bootDummy.matrix);
          bootPrints.instanceMatrix.needsUpdate = true;
        }
      }
    },
  });

  return {
    setRain(on: boolean) {
      raining = on;
      rain.visible = on;
      splashes.visible = on;
      mist.visible = on;
    },
    getRain() {
      return raining;
    },
    setSnow(on: boolean) {
      snowing = on;
      if (!on) for (const L of flakeLayers) L.points.visible = false;
    },
    getSnow() {
      return snowing;
    },
    setOnFoot(on: boolean) {
      onFoot = on;
    },
    snowDepth() {
      return accumulation;
    },
    snowAt(x: number, y: number, z: number) {
      return accumulation > 0.22 && fieldAt(x, y, z) !== null;
    },
    throwSnowball(origin: THREE.Vector3, dir: THREE.Vector3) {
      if (accumulation < 0.22 || throwCooldown > 0) return false;
      const b = balls.find((ball) => !ball.mesh.visible);
      if (!b) return false;
      throwCooldown = 0.28;
      b.mesh.position.copy(origin).addScaledVector(dir, 0.45);
      b.mesh.position.y -= 0.16;
      b.vel.copy(dir).multiplyScalar(15);
      b.vel.y += 2.4;
      b.age = 0;
      b.mesh.visible = true;
      // The scoop: a hand-sized hollow in the snow just ahead of the feet.
      const flat = Math.hypot(dir.x, dir.z) || 1;
      const sx = lastX + (dir.x / flat) * 0.38;
      const sz = lastZ + (dir.z / flat) * 0.38;
      const f = fieldAt(sx, playerY, sz);
      if (f) {
        stamp(f, { foot: false, x: sx, z: sz, len: 0.24, wid: 0.2, ang: Math.atan2(dir.z, dir.x), strength: 0.6 });
        puff(sx, playerY + 0.1, sz, 5, 0.8, 0, 0.5, 0, 0.035);
      }
      ctx.sfx?.snow?.("throw", 1);
      return true;
    },
    buildSnowman(px: number, py: number, pz: number, yaw: number) {
      if (accumulation < 0.22) return false;
      const x = px - Math.sin(yaw) * 1.4;
      const z = pz - Math.cos(yaw) * 1.4;
      const f = fieldAt(x, py, z);
      if (!f || !fieldAt(px, py, pz)) return false;
      const sup = ctx.world.supportAt(x, z, py + 0.05);
      if (sup === null || Math.abs(sup - py) > 0.12 || ctx.world.blocked(x, z, sup, 0.45)) return false;
      if (snowmen.some((m) => Math.hypot(m.x - x, m.z - z) < 1.0)) return false;
      const standing = snowmen.filter((m) => m.dying <= 0);
      if (standing.length >= 6) retire(standing[0]);
      const m = makeSnowman(x, sup, z, yaw);
      ctx.world.box(x - 0.3, x + 0.3, z - 0.3, z + 0.3, sup, sup + 1.45, "snowman");
      m.collider = ctx.world.boxes[ctx.world.boxes.length - 1];
      snowmen.push(m);
      // Snow was gathered and rolled here: a scuffed ring and a track back to the builder.
      stamp(f, { foot: false, x, z, len: 1.5, wid: 1.5, ang: 0, strength: 0.4 });
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * TAU;
        const d = 0.5 + Math.random() * 0.45;
        const s = 0.22 + Math.random() * 0.2;
        stamp(f, { foot: false, x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, len: s * 1.5, wid: s, ang: a, strength: 0.5 + Math.random() * 0.2 });
      }
      for (let i = 1; i <= 3; i++) {
        const k = i / 4;
        stamp(f, { foot: false, x: px + (x - px) * k, z: pz + (z - pz) * k, len: 0.46, wid: 0.4, ang: Math.atan2(z - pz, x - px), strength: 0.55 });
      }
      puff(x, sup + 0.3, z, 30, 1.5, 0, 0.6, 0, 0.06);
      ctx.sfx?.snow?.("pack", 1);
      return true;
    },
  };
}
