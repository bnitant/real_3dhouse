import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { isMainPass } from "./renderFlags";
import type { Ctx } from "./context";
import { F1, F2, GY, LOUNGE, hx, hz, sx, sz } from "./core";
import { poissonDisk2D, seededRandom, turbulenceField } from "./pilotMath";

export interface RealismController {
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
}

interface SharedTextures {
  flow: THREE.DataTexture;
  turbulence: THREE.DataTexture;
  splat: THREE.DataTexture;
  edgeAO: THREE.DataTexture;
  contactAO: THREE.CanvasTexture;
}

let sharedTex: SharedTextures | null = null;

function buildDataTex(size: number, fill: (u: number, v: number) => [number, number, number, number], name: string) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const rgba = fill(x / size, y / size);
      const i = (x + y * size) * 4;
      for (let c = 0; c < 4; c++) data[i + c] = Math.round(THREE.MathUtils.clamp(rgba[c], 0, 1) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.name = name;
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function getRealismTextures(): SharedTextures {
  if (sharedTex) return sharedTex;

  const flow = buildDataTex(
    128,
    (u, v) => {
      const [fx, fy, turb] = turbulenceField(u, v, 91);
      return [fx * 0.5 + 0.5, fy * 0.5 + 0.5, turb, 1];
    },
    "realism-flow-map",
  );

  const turbulence = buildDataTex(
    128,
    (u, v) => {
      const f = turbulenceField(u, v, 137);
      const v0 = f[2] * 0.7 + f[3] * 0.3;
      return [v0, v0, v0, f[3]];
    },
    "realism-turbulence-texture",
  );

  const splat = buildDataTex(
    128,
    (u, v) => {
      const f = turbulenceField(u, v, 211);
      const g = turbulenceField(u, v, 317);
      const maskA = THREE.MathUtils.clamp((f[3] - 0.34) * 2.4, 0, 1);
      const maskB = THREE.MathUtils.clamp((g[2] - 0.38) * 2.2, 0, 1);
      return [maskA, maskB, f[2], 1];
    },
    "realism-splat-mask",
  );

  // Deliberately neutral (flat white). The previous version darkened every
  // UV-island border, which printed a black outline along every box face and
  // a repeating dark grid on walls whose UVs are metre-scaled (every 2.4 m
  // tile edge). Kept as a texture so existing material slots stay harmless,
  // but it now multiplies diffuse by exactly 1 everywhere.
  const edgeAO = buildDataTex(64, () => [1, 1, 1, 1], "realism-edge-ao-neutral");

  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, "rgba(0,0,0,0.42)");
  grad.addColorStop(0.45, "rgba(0,0,0,0.20)");
  grad.addColorStop(0.78, "rgba(0,0,0,0.05)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const contactAO = new THREE.CanvasTexture(c);
  contactAO.name = "realism-contact-ao";

  sharedTex = { flow, turbulence, splat, edgeAO, contactAO };
  return sharedTex;
}

/** Shared live uniform toggled by Realism FX switch across all enhanced shaders. */
const globalFxAmount = { value: 1 };
const globalSunDir = { value: new THREE.Vector3(-0.7, 0.45, -0.35).normalize() };
const globalTime = { value: 0 };
const flowWaterMaterials: THREE.ShaderMaterial[] = [];

export function updateRealismSunDir(pos: THREE.Vector3) {
  globalSunDir.value.copy(pos).normalize();
}

/**
 * Adds procedural edge wear + baked edge AO + turbulence micro-detail to any
 * wood, metal, stone or leather MeshStandardMaterial.
 */
export function applyEdgeWear(
  material: THREE.MeshStandardMaterial,
  opts: { wearColor?: number; strength?: number; aoIntensity?: number; tag?: string } = {},
) {
  if (material.userData.__edgeWearApplied) return material;
  material.userData.__edgeWearApplied = true;
  const tex = getRealismTextures();
  const wearCol = new THREE.Color(opts.wearColor ?? 0xb8966e);
  const strength = opts.strength ?? 0.55;
  // No aoMap here: sampling an edge-darkening map per UV island outlined
  // every face of every box in furniture/walls with a black line. Genuine
  // contact occlusion is provided by the soft floor decals and shadow maps.
  void opts.aoIntensity;
  if (!material.bumpMap && !material.normalMap) {
    material.bumpMap = tex.turbulence;
    material.bumpScale = 0.008;
  }
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  const tag = opts.tag ?? "ew";
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(material, shader, renderer);
    shader.uniforms.uRealFx = globalFxAmount;
    shader.uniforms.uWearNoise = { value: tex.turbulence };
    shader.uniforms.uWearColor = { value: wearCol };
    shader.uniforms.uWearStrength = { value: strength };
    shader.vertexShader = `varying vec2 vRealUv;\n${shader.vertexShader}`.replace(
      "#include <uv_vertex>",
      "#include <uv_vertex>\nvRealUv = uv;",
    );
    shader.fragmentShader = `
      uniform float uRealFx;
      uniform sampler2D uWearNoise;
      uniform vec3 uWearColor;
      uniform float uWearStrength;
      varying vec2 vRealUv;
      ${shader.fragmentShader}
    `
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 rUv = vRealUv;
        float rTurb = texture2D(uWearNoise, rUv * 2.4).b;
        // Noise-only patina: the old UV-edge mask drew a dark rectangle on
        // every face (fract(uv) == 0 at each island border). Wear now comes
        // from the turbulence field alone, at low contrast.
        float rWear = smoothstep(0.38, 0.82, rTurb) * uWearStrength * uRealFx;
        diffuseColor.rgb = mix(diffuseColor.rgb, uWearColor, rWear * 0.28);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(mix(roughnessFactor, 0.85, rWear * 0.45) + (rTurb - 0.5) * 0.07 * uRealFx, 0.06, 1.0);`,
      );
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}|realism-edgewear-${tag}-v1`;
  material.needsUpdate = true;
  return material;
}

/**
 * Multi-layer texture splatting via turbulence & splat mask so lawns, pavers,
 * plaster walls, stone tiles and rugs never look like repeating flat tiles.
 */
export function applyTextureSplatting(
  material: THREE.MeshStandardMaterial,
  layerB: THREE.Texture,
  opts: { tintB?: number; scaleB?: [number, number]; maskScale?: number; strength?: number; tag?: string } = {},
) {
  if (material.userData.__splatApplied) return material;
  material.userData.__splatApplied = true;
  const tex = getRealismTextures();
  const tintB = new THREE.Color(opts.tintB ?? 0xffffff);
  const scaleB = new THREE.Vector2(opts.scaleB?.[0] ?? 0.63, opts.scaleB?.[1] ?? 0.63);
  const maskScale = opts.maskScale ?? 0.35;
  const strength = opts.strength ?? 0.55;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  const tag = opts.tag ?? "sp";
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(material, shader, renderer);
    shader.uniforms.uRealFx = globalFxAmount;
    shader.uniforms.uSplatLayerB = { value: layerB };
    shader.uniforms.uSplatMask = { value: tex.splat };
    shader.uniforms.uSplatTintB = { value: tintB };
    shader.uniforms.uSplatScaleB = { value: scaleB };
    shader.uniforms.uSplatMaskScale = { value: maskScale };
    shader.uniforms.uSplatStrength = { value: strength };
    shader.fragmentShader = `
      uniform float uRealFx;
      uniform sampler2D uSplatLayerB;
      uniform sampler2D uSplatMask;
      uniform vec3 uSplatTintB;
      uniform vec2 uSplatScaleB;
      uniform float uSplatMaskScale;
      uniform float uSplatStrength;
      ${shader.fragmentShader}
    `.replace(
      "#include <map_fragment>",
      `#ifdef USE_MAP
      vec4 baseSample = texture2D(map, vMapUv);
      vec3 layerBSample = texture2D(uSplatLayerB, vMapUv * uSplatScaleB).rgb * uSplatTintB;
      vec3 splatM = texture2D(uSplatMask, vMapUv * uSplatMaskScale).rgb;
      float splatW = smoothstep(0.22, 0.78, splatM.r) * uSplatStrength * uRealFx;
      float microVar = mix(1.0, 0.92 + 0.16 * splatM.b, uRealFx);
      diffuseColor *= vec4(mix(baseSample.rgb, layerBSample, splatW) * microVar, baseSample.a);
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}|realism-splat-${tag}-v1`;
  material.needsUpdate = true;
  return material;
}

/**
 * Lightweight view-dependent subsurface scattering (translucency back-scatter)
 * for leaves, curtains/drapes, flower petals, lampshades and potion bottles.
 */
export function applySubsurface(
  material: THREE.MeshStandardMaterial,
  tintHex: number,
  strength = 0.42,
  tag = "sss",
) {
  if (material.userData.__sssApplied) return material;
  material.userData.__sssApplied = true;
  const tint = new THREE.Color(tintHex);
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(material, shader, renderer);
    shader.uniforms.uRealFx = globalFxAmount;
    shader.uniforms.uSssColor = { value: tint };
    shader.uniforms.uSssStrength = { value: strength };
    shader.uniforms.uSssSunDir = globalSunDir;
    shader.fragmentShader = `
      uniform float uRealFx;
      uniform vec3 uSssColor;
      uniform float uSssStrength;
      uniform vec3 uSssSunDir;
      ${shader.fragmentShader}
    `.replace(
      "#include <opaque_fragment>",
      `vec3 sssView = normalize(vViewPosition);
      vec3 sssLight = normalize((viewMatrix * vec4(uSssSunDir, 0.0)).xyz);
      vec3 sssN = normalize(normal);
      float sssBack = pow(clamp(dot(sssView, -sssLight + sssN * 0.35), 0.0, 1.0), 2.6);
      float sssWrap = clamp(dot(-sssN, sssLight) * 0.5 + 0.5, 0.0, 1.0);
      outgoingLight += uSssColor * (sssBack * 0.85 + sssWrap * 0.15) * uSssStrength * uRealFx;
      #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `${prevKey ? prevKey() : ""}|realism-sss-${tag}-v1`;
  material.needsUpdate = true;
  return material;
}

/**
 * Animated flow-map distorted water material with dual-phase flow advection,
 * turbulence caustics, Fresnel sky reflection and subtle depth tint.
 */
export function createFlowWaterMaterial(opts: {
  deep?: number;
  shallow?: number;
  speed?: number;
  scale?: number;
  opacity?: number;
  circularFade?: boolean;
} = {}) {
  const tex = getRealismTextures();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uFlowMap: { value: tex.flow },
      uTurbulence: { value: tex.turbulence },
      uTime: globalTime,
      uRealFx: globalFxAmount,
      uDeep: { value: new THREE.Color(opts.deep ?? 0x0b3640) },
      uShallow: { value: new THREE.Color(opts.shallow ?? 0x2c7a82) },
      uSky: { value: new THREE.Color(0xcce2f5) },
      uSpeed: { value: opts.speed ?? 1.0 },
      uScale: { value: opts.scale ?? 2.2 },
      uOpacity: { value: opts.opacity ?? 0.86 },
      uCircular: { value: opts.circularFade ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uFlowMap;
      uniform sampler2D uTurbulence;
      uniform float uTime;
      uniform float uRealFx;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      uniform float uSpeed;
      uniform float uScale;
      uniform float uOpacity;
      uniform float uCircular;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 uv = vUv * uScale;
        float t = uTime * uSpeed;
        // Dual-phase flow advection avoids visible looping jumps.
        float ph0 = fract(t * 0.11);
        float ph1 = fract(t * 0.11 + 0.5);
        float blend = abs(2.0 * ph0 - 1.0);
        vec2 flow = (texture2D(uFlowMap, uv * 0.65).rg * 2.0 - 1.0) * 0.095 * uRealFx;
        float n0 = texture2D(uTurbulence, uv + flow * (ph0 - 0.5) * 3.0 + vec2(t * 0.014, -t * 0.01)).b;
        float n1 = texture2D(uTurbulence, uv + flow * (ph1 - 0.5) * 3.0 - vec2(t * 0.01, t * 0.012)).b;
        float turb = mix(n0, n1, blend);

        vec2 rippleUv = uv + flow * 1.4;
        // Clamp to [0,1]: on some GPUs sin() of large arguments overshoots
        // [-1,1] by an epsilon, and pow(negative, 3.2) is undefined (NaN) —
        // which printed as scattered pure-black single-pixel dots over every
        // flow-water surface (pool, pond, basin). The clamp makes the pow
        // base provably non-negative on every driver.
        float waveA = clamp(sin((rippleUv.x * 18.0 + rippleUv.y * 14.0) + turb * 7.5 - t * 1.9) * 0.5 + 0.5, 0.0, 1.0);
        float waveB = clamp(sin((rippleUv.x * -13.0 + rippleUv.y * 21.0) + turb * 6.0 + t * 1.5) * 0.5 + 0.5, 0.0, 1.0);
        float caustic = pow(waveA * waveB, 3.2) * 0.42 * uRealFx;

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 nrm = normalize(vec3((waveA - 0.5) * 0.14 * uRealFx, 1.0, (waveB - 0.5) * 0.14 * uRealFx));
        float fresnel = pow(1.0 - clamp(dot(viewDir, nrm), 0.0, 1.0), 3.2);

        vec3 baseCol = mix(uDeep, uShallow, 0.35 + turb * 0.55) + vec3(0.55, 0.78, 0.80) * caustic;
        vec3 col = mix(baseCol, uSky, clamp(fresnel * 0.68, 0.0, 0.72));
        float edge = uCircular > 0.5 ? (1.0 - smoothstep(0.42, 0.5, length(vUv - 0.5))) : 1.0;
        gl_FragColor = vec4(col, edge * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: opts.circularFade === true || (opts.opacity ?? 0.86) < 0.999,
    depthWrite: opts.circularFade !== true && (opts.opacity ?? 0.86) >= 0.999,
    side: THREE.DoubleSide,
  });
  mat.name = "flow-map-water";
  flowWaterMaterials.push(mat);
  return mat;
}

/**
 * Fresh "clean water" material for the house pool, garden pond basin and
 * terrace reflecting pool: crystal-clear tinted water with gentle analytic
 * ripples, a soft sky sheen at grazing angles and a whisper of moving
 * sparkle. Deliberately texture-free (pure world-space sine ripples), so
 * there are no texel speckles, no mipmap artifacts and no pow() NaN risk —
 * every pow() base is clamped non-negative. Replaces the older flow-map
 * water on the house waters: drained and refilled clean.
 */
export function createCleanWaterMaterial(opts: {
  deep?: number;
  shallow?: number;
  speed?: number;
  scale?: number;
  opacity?: number;
  circularFade?: boolean;
  /** Optional downstream flow: world-space direction the surface pattern travels. */
  flowDir?: [number, number];
  flowSpeed?: number;
  uvEdgeFade?: boolean;
} = {}) {
  // Directional wave spectrum for the normal field: 18 travelling waves at
  // golden-angle headings with amplitudes falling as f^-1.25 — the rich,
  // non-repeating interference of real water, not a sine lattice.
  const waveTerms: string[] = [];
  for (let i = 0; i < 18; i++) {
    const ang = i * 2.399963 + 0.7;
    const dx = Math.cos(ang).toFixed(4);
    const dz = Math.sin(ang).toFixed(4);
    const freq = 0.7 * Math.pow(1.27, i);
    const gradAmp = 0.42 * Math.pow(freq, -0.25);
    const spd = 0.85 + 0.11 * ((i * 7) % 9);
    waveTerms.push(
      `grad += vec2(${dx}, ${dz}) * ${gradAmp.toFixed(4)} * cos(dot(vec2(${dx}, ${dz}), sp) * ${freq.toFixed(3)} - t * ${spd.toFixed(2)});`,
    );
  }
  const waveGLSL = waveTerms.join("\n        ");
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: globalTime,
      uRealFx: globalFxAmount,
      uDeep: { value: new THREE.Color(opts.deep ?? 0x0a5b75) },
      uShallow: { value: new THREE.Color(opts.shallow ?? 0x6fc9d8) },
      uSky: { value: new THREE.Color(0xcfe6f5) },
      uSpeed: { value: opts.speed ?? 0.7 },
      uScale: { value: opts.scale ?? 1.6 },
      uOpacity: { value: opts.opacity ?? 0.85 },
      uCircular: { value: opts.circularFade ? 1.0 : 0.0 },
      uFlowDir: { value: new THREE.Vector2(opts.flowDir?.[0] ?? 0, opts.flowDir?.[1] ?? 0) },
      uFlowSpeed: { value: opts.flowSpeed ?? 0.6 },
      uFlowAmt: { value: opts.flowDir ? 1.0 : 0.0 },
      uUvEdge: { value: opts.uvEdgeFade ? 1.0 : 0.0 },
      uSunDir: { value: new THREE.Vector3(0.35, 0.5, 0.3).normalize() },
      uSunCol: { value: new THREE.Color(0xfff2d8) },
      uNightAmt: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRealFx;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      uniform float uSpeed;
      uniform float uScale;
      uniform float uOpacity;
      uniform float uCircular;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform vec2 uFlowDir;
      uniform float uFlowSpeed;
      uniform float uFlowAmt;
      uniform float uUvEdge;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform float uNightAmt;

      void main() {
        vec2 p = vWorldPos.xz * uScale;
        float t = uTime * uSpeed;
        // Optional downstream flow (streams): rotate into the flow frame and
        // scroll along it, squeezing across-axis so sparkle streaks stretch
        // along the current like real running water.
        vec2 sp = p;
        if (uFlowAmt > 0.001) {
          vec2 fd = uFlowDir / max(length(uFlowDir), 0.001);
          float alongF = dot(p, fd) - t * uFlowSpeed * 9.0;
          float acrossF = dot(p, vec2(-fd.y, fd.x));
          sp = mix(p, vec2(acrossF * 0.5, alongF), uFlowAmt);
        }
        // Directional wave spectrum driving the normal (see waveGLSL above).
        vec2 grad = vec2(0.0);
        ${waveGLSL}
        vec3 nrm = normalize(vec3(-grad.x * 0.34 * uRealFx, 1.0, -grad.y * 0.34 * uRealFx));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(viewDir, nrm), 0.0, 1.0);
        float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
        // Body colour: deep in the middle, lightening toward the soft edges
        // (the shallows), with only the faintest broad variation.
        float rim = 0.0;
        if (uCircular > 0.5) rim = length(vUv - 0.5) * 2.0;
        float shallowAmt = smoothstep(0.45, 1.0, rim);
        if (uUvEdge > 0.5) {
          float ex = min(vUv.x, 1.0 - vUv.x);
          shallowAmt = max(shallowAmt, 1.0 - smoothstep(0.0, 0.30, ex));
        }
        float broadVar = 0.5 + 0.5 * sin(sp.x * 0.31 + sin(sp.y * 0.23) * 1.7);
        vec3 body = mix(uDeep, uShallow, clamp(shallowAmt * 0.85 + (broadVar - 0.5) * 0.14, 0.0, 1.0));
        vec3 col = mix(body, uSky, clamp(fres * 1.25, 0.0, 0.92));
        col *= mix(1.0, 0.20, uNightAmt);
        if (!gl_FrontFacing) col = mix(col, uShallow * 1.2 * mix(1.0, 0.25, uNightAmt), 0.30);
        // Sun / moon glints riding the micro-normal field.
        vec3 sunDir = normalize(uSunDir);
        vec3 hv = normalize(sunDir + viewDir);
        float ndh = clamp(dot(nrm, hv), 0.0, 1.0);
        float glint = pow(ndh, 260.0) * 2.6 + pow(ndh, 36.0) * 0.14;
        col += uSunCol * glint * mix(1.0, 0.45, uNightAmt) * uRealFx;
        float edge = 1.0;
        if (uCircular > 0.5) edge *= 1.0 - smoothstep(0.44, 0.5, length(vUv - 0.5));
        if (uUvEdge > 0.5) edge *= smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
        float alphaV = uOpacity * mix(0.74, 1.0, fres) * edge;
        gl_FragColor = vec4(max(col, vec3(0.0)), alphaV);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.name = "clean-water";
  flowWaterMaterials.push(mat);
  return mat;
}

interface ManagedMirror {
  reflector: Reflector;
  fallback: THREE.Mesh;
  worldPos: THREE.Vector3;
  floorY: number;
  maxDist: number;
  /** Optional indoor room bounds [x0, x1, z0, z1] so exterior views never trigger indoor mirrors. */
  zone?: [number, number, number, number];
}

const managedMirrors: ManagedMirror[] = [];

/** Clears per-world registries before rebuilding the scene (safe for React StrictMode remounts). */
export function resetRealismRegistry() {
  managedMirrors.length = 0;
  flowWaterMaterials.length = 0;
  globalFxAmount.value = 1;
}

/**
 * Real planar reflection mirror that ONLY renders when the visitor is close
 * (and inside the room if zoned), throttled to ~10 Hz, with a zero-cost
 * metallic fallback outside range so exterior walkthrough FPS is untouched.
 */
export function addPlanarMirror(
  ctx: Ctx,
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  pos: [number, number, number],
  rot: [number, number, number],
  opts: {
    size?: number;
    tint?: number;
    floorY: number;
    maxDist?: number;
    zone?: [number, number, number, number];
    name?: string;
  },
) {
  const res = opts.size ?? 256;
  const reflector = new Reflector(geometry, {
    clipBias: 0.003,
    textureWidth: res,
    textureHeight: res,
    color: opts.tint ?? 0xb8c0c2,
    multisample: 0,
  });
  reflector.position.set(pos[0], pos[1], pos[2]);
  reflector.rotation.set(rot[0], rot[1], rot[2]);
  reflector.name = opts.name ?? "planar-reflection-mirror";
  reflector.visible = false;
  parent.add(reflector);

  // Throttle planar reflection re-rendering so even up close it stays silky smooth.
  const baseRender = reflector.onBeforeRender;
  let lastAt = -10000;
  reflector.onBeforeRender = (renderer, scene, camera, geo, mat, grp) => {
    if (!isMainPass(renderer)) return;
    const now = performance.now();
    if (now - lastAt < 95) return;
    lastAt = now;
    baseRender.call(reflector, renderer, scene, camera, geo, mat, grp);
  };

  const fallback = new THREE.Mesh(geometry, ctx.mats.mirror);
  fallback.position.set(pos[0], pos[1], pos[2]);
  fallback.rotation.set(rot[0], rot[1], rot[2]);
  fallback.castShadow = false;
  fallback.receiveShadow = false;
  fallback.name = `${reflector.name}-fallback`;
  parent.add(fallback);

  parent.updateWorldMatrix(true, false);
  const worldPos = new THREE.Vector3(pos[0], pos[1], pos[2]).applyMatrix4(parent.matrixWorld);
  managedMirrors.push({
    reflector,
    fallback,
    worldPos,
    floorY: opts.floorY,
    maxDist: opts.maxDist ?? 8.5,
    zone: opts.zone,
  });
  return { reflector, fallback };
}

interface ContactPatch {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  ry?: number;
}

/**
 * Registers house-wide soft contact AO decals (1 batched InstancedMesh draw call),
 * Poisson-disk GPU particles (1 draw call), Poisson-disk garden pebble scatter (1 draw call),
 * and the proximity manager for all planar mirrors and flow-map water surfaces.
 */
export function buildRealismEverywhere(ctx: Ctx): RealismController {
  const tex = getRealismTextures();
  let enabled = true;

  /* 1. Batched Contact Ambient Occlusion under key furniture, trees & structures (1 draw call!) */
  const patches: ContactPatch[] = [
    // Ground floor — Living room, foyer, kitchen, dining, prayer, bedrooms 1 & 2
    { x: -4.78, y: GY + 0.028, z: -2.02, w: 1.35, d: 3.3 }, // living sofa
    { x: -2.95, y: GY + 0.028, z: -1.95, w: 1.15, d: 1.7 }, // living coffee table
    { x: -4.5, y: GY + 0.028, z: 0.72, w: 1.1, d: 1.1 }, // living chair 1
    { x: -3.1, y: GY + 0.028, z: 0.8, w: 1.1, d: 1.1 }, // living chair 2
    { x: -0.92, y: GY + 0.028, z: -2.72, w: 0.78, d: 2.5 }, // living console
    { x: 3.97, y: GY + 0.028, z: -2.41, w: 2.1, d: 1.35 }, // kitchen island
    { x: 3.86, y: GY + 0.028, z: -0.62, w: 2.15, d: 1.55 }, // dining table + chairs
    { x: 0.0, y: GY + 0.028, z: -8.65, w: 2.4, d: 1.3 }, // prayer mandir
    { x: hx(7.5), y: GY + 0.028, z: -10.575, w: 2.45, d: 2.65 }, // bed 1
    { x: hx(7.5), y: GY + 0.028, z: -9.38, w: 1.8, d: 0.7 }, // bed 1 bench
    { x: hx(32.5), y: GY + 0.028, z: -10.575, w: 2.45, d: 2.65 }, // bed 2
    { x: hx(32.5), y: GY + 0.028, z: -9.38, w: 1.8, d: 0.7 }, // bed 2 bench
    { x: -2.07, y: GY + 0.028, z: -6.69, w: 2.6, d: 0.65 }, // hall console
    // First floor — Bedroom 3 (wizard), Bedroom 4, Study, Gaming, Theatre
    { x: hx(7.5), y: F1 + 0.043, z: -10.43, w: 2.55, d: 2.65 }, // bed 3 canopy bed
    { x: hx(7.5), y: F1 + 0.043, z: -9.02, w: 1.45, d: 0.78 }, // bed 3 trunk
    { x: -1.93, y: F1 + 0.043, z: -7.93, w: 0.85, d: 1.45 }, // bed 3 desk
    { x: -1.82, y: F1 + 0.043, z: -9.47, w: 0.68, d: 1.42 }, // bed 3 bookcase
    { x: -5.49, y: F1 + 0.043, z: -11.25, w: 0.7, d: 0.7 }, // bed 3 owl table
    { x: hx(32.5), y: F1 + 0.028, z: -10.575, w: 2.45, d: 2.65 }, // bed 4
    { x: -0.58, y: F1 + 0.028, z: -8.95, w: 1.8, d: 1.1 }, // study sofa
    { x: 1.18, y: F1 + 0.028, z: -7.8, w: 0.8, d: 1.35 }, // study desk
    { x: -5.28, y: F1 + 0.036, z: -1.62, w: 1.3, d: 2.9 }, // gaming sofa
    { x: -3.95, y: F1 + 0.036, z: 1.0, w: 2.65, d: 1.05 }, // gaming desk
    { x: -1.82, y: F1 + 0.036, z: 0.3, w: 1.25, d: 2.0 }, // racing sim
    { x: 2.78, y: F1 + 0.042, z: -2.75, w: 1.7, d: 1.25 }, // theatre row 1 west
    { x: 5.09, y: F1 + 0.042, z: -2.75, w: 1.7, d: 1.25 }, // theatre row 1 east
    // Terrace — sky lounge, jhula, telescope
    { x: LOUNGE.sofa.x, y: F2 + 0.038, z: LOUNGE.sofa.z, w: 2.7, d: 1.35 },
    { x: LOUNGE.table.x, y: F2 + 0.038, z: LOUNGE.table.z, w: 1.4, d: 1.15 },
    { x: hx(8.0), y: F2 + 0.06, z: hz(35.0), w: 2.8, d: 1.9 }, // terrace jhula
    { x: 0.0, y: F2 + 0.035, z: -8.5, w: 1.45, d: 1.45 }, // telescope
    // Garden — trees, jhula, water basin, bench, carport posts
    { x: -5.1, y: 0.068, z: 8.1, w: 3.1, d: 3.1 }, // garden jhula
    { x: -4.85, y: 0.032, z: 3.55, w: 2.05, d: 2.05 }, // moon basin
    { x: -1.48, y: 0.032, z: 6.75, w: 0.9, d: 1.8 }, // stone bench
    { x: sx(2.7), y: 0.032, z: sz(84.2), w: 3.4, d: 3.4 }, // garden trees dappled AO
    { x: sx(2.5), y: 0.032, z: sz(56.4), w: 3.8, d: 3.8 },
    { x: sx(2.6), y: 0.032, z: sz(74.2), w: 2.4, d: 2.4 },
    { x: sx(2.7), y: 0.032, z: sz(63.5), w: 2.4, d: 2.4 },
    { x: sx(20.6), y: 0.032, z: sz(79.6), w: 3.2, d: 3.2 },
  ];

  const aoGeo = new THREE.PlaneGeometry(1, 1);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    map: tex.contactAO,
    transparent: true,
    // Soft grounding only — at 0.72 these read as dark slabs/lines on the floor.
    opacity: 0.4,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  const aoMesh = new THREE.InstancedMesh(aoGeo, aoMat, patches.length);
  const dummy = new THREE.Object3D();
  patches.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.ry ?? 0, 0);
    dummy.scale.set(p.w, 1, p.d);
    dummy.updateMatrix();
    aoMesh.setMatrixAt(i, dummy.matrix);
  });
  aoMesh.instanceMatrix.needsUpdate = true;
  aoMesh.renderOrder = 1;
  aoMesh.frustumCulled = false;
  aoMesh.name = "global-contact-ambient-occlusion";
  ctx.root.add(aoMesh);

  /* 2. Single GPU Particle System across the whole property (Poisson-disk distributed) */
  const rnd = seededRandom(2026);
  interface ParticleSeed { x: number; y: number; z: number; phase: number; speed: number; size: number; kind: number }
  const seeds: ParticleSeed[] = [];

  // Indoor floating dust motes in principal rooms (kind 0 = warm dust)
  const roomBoxes: [number, number, number, number, number, number][] = [
    [-5.5, -1.1, -4.1, 1.0, GY, 24], // living room
    [2.3, 5.4, -3.8, 0.9, GY, 16], // kitchen
    [-5.4, -2.0, -11.3, -7.5, GY, 14], // bed 1
    [2.0, 5.4, -11.3, -7.5, GY, 14], // bed 2
    [-1.1, 1.1, -9.0, -7.4, GY, 10], // prayer
    [-5.5, -1.9, -11.3, -7.4, F1, 34], // bed 3 (wizard room)
    [2.0, 5.4, -11.3, -7.5, F1, 14], // bed 4
    [-1.1, 1.1, -9.0, -7.4, F1, 10], // study
  ];
  for (const [x0, x1, z0, z1, fl, cap] of roomBoxes) {
    const pts = poissonDisk2D(x1 - x0, z1 - z0, 0.52, Math.round(Math.abs(x0 * 31 + z0 * 17 + fl * 7)), cap, rnd);
    for (const p of pts) {
      seeds.push({
        x: x0 + p.x,
        y: fl + 0.45 + rnd() * 2.1,
        z: z0 + p.y,
        phase: rnd() * Math.PI * 2,
        speed: 0.22 + rnd() * 0.42,
        size: 0.75 + rnd() * 0.75,
        kind: 0,
      });
    }
  }

  // Rising warm candle & fire-bowl embers (kind 1 = glowing embers)
  const emberSources: [number, number, number, number, number][] = [
    [hx(7.5) + 0.35, F1 + 2.42, -9.12, 0.26, 18], // Bedroom 3 chandelier
    [LOUNGE.fire.x, F2 + 0.62, LOUNGE.fire.z, 0.14, 24], // Terrace brass fire bowl
  ];
  for (const [cx, cy, cz, rad, n] of emberSources) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * rad;
      seeds.push({
        x: cx + Math.cos(a) * r,
        y: cy + rnd() * 0.12,
        z: cz + Math.sin(a) * r,
        phase: rnd(),
        speed: 0.5 + rnd() * 0.6,
        size: 0.85 + rnd() * 0.65,
        kind: 1,
      });
    }
  }

  // Outdoor garden floating pollen / dusk fireflies (kind 2 = garden motes)
  const gardenPts = poissonDisk2D(9.2, 10.6, 0.85, 777, 90, rnd);
  for (const p of gardenPts) {
    seeds.push({
      x: sx(2.5) + p.x,
      y: 0.4 + rnd() * 2.4,
      z: sz(54) + p.y,
      phase: rnd() * Math.PI * 2,
      speed: 0.25 + rnd() * 0.38,
      size: 0.8 + rnd() * 0.85,
      kind: 2,
    });
  }

  const posArr = new Float32Array(seeds.length * 3);
  const dataArr = new Float32Array(seeds.length * 4);
  seeds.forEach((s, i) => {
    posArr[i * 3] = s.x;
    posArr[i * 3 + 1] = s.y;
    posArr[i * 3 + 2] = s.z;
    dataArr[i * 4] = s.phase;
    dataArr[i * 4 + 1] = s.speed;
    dataArr[i * 4 + 2] = s.size;
    dataArr[i * 4 + 3] = s.kind;
  });

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
  pGeo.setAttribute("aData", new THREE.BufferAttribute(dataArr, 4));
  const pMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: globalTime,
      uNight: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
    },
    vertexShader: `
      attribute vec4 aData;
      uniform float uTime;
      uniform float uNight;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec3 p = position;
        float ph = aData.x;
        float sp = aData.y;
        vKind = aData.w;
        if (vKind < 0.5) {
          p.x += sin(uTime * sp + ph) * 0.06;
          p.y += sin(uTime * sp * 0.72 + ph * 1.6) * 0.045;
          p.z += cos(uTime * sp * 0.8 + ph) * 0.06;
          vAlpha = 0.14 + 0.18 * (0.5 + 0.5 * sin(uTime * 1.2 + ph));
        } else if (vKind < 1.5) {
          float life = fract(ph + uTime * sp * 0.16);
          p.y += life * 0.82;
          p.x += sin(life * 8.0 + ph * 18.0) * life * 0.075;
          p.z += cos(life * 7.0 + ph * 15.0) * life * 0.06;
          vAlpha = (1.0 - life) * 0.82;
        } else {
          p.x += sin(uTime * sp + ph) * 0.22;
          p.y += sin(uTime * sp * 0.8 + ph * 2.1) * 0.16;
          p.z += cos(uTime * sp * 0.9 + ph) * 0.22;
          float pulse = 0.5 + 0.5 * sin(uTime * 2.1 + ph * 4.0);
          vAlpha = mix(0.14, 0.58, uNight) * (0.35 + 0.65 * pulse);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float distFade = 1.0 - smoothstep(14.0, 26.0, -mv.z);
        vAlpha *= distFade;
        gl_PointSize = clamp(aData.z * uPixelRatio * (10.5 / max(1.0, -mv.z)), 1.0, 13.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uNight;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.06, d) * vAlpha;
        if (a < 0.004) discard;
        vec3 col = vKind < 0.5
          ? vec3(1.0, 0.86, 0.64)
          : (vKind < 1.5 ? vec3(1.0, 0.36, 0.09) : mix(vec3(0.98, 0.95, 0.78), vec3(0.86, 0.98, 0.42), uNight));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  particles.frustumCulled = false;
  particles.renderOrder = 4;
  particles.name = "global-poisson-gpu-particles";
  ctx.root.add(particles);

  /* 3. Poisson-disk natural garden river-pebble & petal scatter (1 InstancedMesh draw call!) */
  const pebblePts = poissonDisk2D(6.8, 7.6, 0.42, 418, 130, rnd);
  const pebbleGeo = new THREE.DodecahedronGeometry(0.036, 0);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, envMapIntensity: 0.25 });
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebblePts.length);
  const pCol = new THREE.Color();
  const stoneTones = [0x9f978b, 0x837b70, 0xb5ac9f, 0x6f685f, 0xc7bea9];
  pebblePts.forEach((pt, i) => {
    const px = -8.1 + pt.x;
    const pz = 2.4 + pt.y;
    dummy.position.set(px, 0.024, pz);
    dummy.rotation.set(rnd() * 3, rnd() * 6, rnd() * 3);
    dummy.scale.set(0.8 + rnd() * 0.9, 0.32 + rnd() * 0.24, 0.7 + rnd() * 0.85);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    pCol.setHex(stoneTones[i % stoneTones.length]);
    pebbles.setColorAt(i, pCol);
  });
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.castShadow = false;
  pebbles.receiveShadow = true;
  pebbles.name = "poisson-garden-pebbles";
  ctx.root.add(pebbles);

  /* 4. Bedroom 3 local soft-shadow accent spotlight (active ONLY while inside Bedroom 3) */
  const bed3Light = new THREE.SpotLight(0xffd2a1, 8.5, 6.5, 0.62, 0.9, 2);
  bed3Light.name = "bedroom3-soft-shadow-spotlight";
  bed3Light.position.set(hx(7.5) - 1.25, F1 + 2.72, -10.43 + 1.55);
  bed3Light.target.position.set(hx(7.5), F1 + 0.35, -10.43);
  bed3Light.castShadow = true;
  bed3Light.shadow.mapSize.set(512, 512);
  bed3Light.shadow.camera.near = 0.25;
  bed3Light.shadow.camera.far = 7;
  bed3Light.shadow.bias = -0.00025;
  bed3Light.shadow.normalBias = 0.022;
  bed3Light.shadow.radius = 3;
  bed3Light.shadow.autoUpdate = false;
  bed3Light.shadow.needsUpdate = true;
  bed3Light.visible = false;
  ctx.root.add(bed3Light, bed3Light.target);

  /* 5. Per-frame lightweight visibility & uniform manager */
  const daySky = new THREE.Color(0xcce2f5);
  const goldSky = new THREE.Color(0xf2cfb0);
  const nightSky = new THREE.Color(0x283a5c);
  const curSky = goldSky.clone();
  let nightBlend = 0;
  let sunLightCache: THREE.DirectionalLight | null = null;
  let mirrorClock = 1;
  let lastBedShadow = -10;
  const eye = new THREE.Vector3();

  const updateMirrors = (px: number, py: number, pz: number) => {
    const overview = px > 1e5;
    eye.set(px, py + 1.5, pz);
    let activeCount = 0;
    for (const m of managedMirrors) {
      let show = false;
      if (enabled && ctx.highFidelity?.() && !overview && activeCount < 1) {
        const sameFloor = Math.abs(py - m.floorY) < 1.5;
        const inZone = !m.zone || (px > m.zone[0] && px < m.zone[1] && pz > m.zone[2] && pz < m.zone[3]);
        if (sameFloor && inZone && eye.distanceTo(m.worldPos) < m.maxDist) {
          show = true;
          activeCount++;
        }
      }
      m.reflector.visible = show;
      m.fallback.visible = !show;
    }
  };

  ctx.anim.push({
    update(t, dt, px, py, pz) {
      globalTime.value = t;
      const isNight = ctx.isNight?.() ?? false;
      nightBlend += ((isNight ? 1 : 0) - nightBlend) * Math.min(1, dt * 2.5);
      pMat.uniforms.uNight.value = nightBlend;
      curSky.copy(daySky).lerp(nightSky, nightBlend);
      if (!sunLightCache) {
        const scn = ctx.root.parent;
        if (scn) scn.traverse((o) => {
          const dl = o as THREE.DirectionalLight;
          if (!sunLightCache && dl.isDirectionalLight && dl.castShadow) sunLightCache = dl;
        });
      }
      for (const wm of flowWaterMaterials) {
        wm.uniforms.uSky.value.copy(curSky);
        const un = wm.uniforms.uNightAmt;
        if (un) un.value = nightBlend;
        const usd = wm.uniforms.uSunDir;
        if (usd && sunLightCache) {
          usd.value.copy(sunLightCache.position);
          if (sunLightCache.target) usd.value.sub(sunLightCache.target.position);
          usd.value.normalize();
        }
        const usc = wm.uniforms.uSunCol;
        if (usc && sunLightCache) usc.value.copy(sunLightCache.color).multiplyScalar(Math.min(1.1, sunLightCache.intensity * 0.42));
      }

      mirrorClock += dt;
      if (mirrorClock > 0.2) {
        mirrorClock = 0;
        updateMirrors(px, py, pz);
        const inBed3 = enabled && px > hx(0) && px < hx(15) && pz > hz(0) && pz < hz(16) && Math.abs(py - F1) < 1.5;
        bed3Light.visible = inBed3;
        if (inBed3 && t - lastBedShadow > 0.75) {
          bed3Light.shadow.needsUpdate = true;
          lastBedShadow = t;
        }
      }
    },
  });

  const controller: RealismController = {
    isEnabled: () => enabled,
    setEnabled(on: boolean) {
      enabled = on;
      globalFxAmount.value = on ? 1 : 0;
      aoMesh.visible = on;
      particles.visible = on;
      pebbles.visible = on;
      if (!on) {
        bed3Light.visible = false;
        for (const m of managedMirrors) {
          m.reflector.visible = false;
          m.fallback.visible = true;
        }
      } else {
        mirrorClock = 1;
      }
    },
  };
  ctx.realism = controller;
  return controller;
}
