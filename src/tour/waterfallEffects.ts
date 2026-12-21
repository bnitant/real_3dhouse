import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { isMainPass } from "./renderFlags";
import { getRealismTextures } from "./realism";
import waterFibres from '../assets/tex/falling-water.jpg';
let fibres: THREE.Texture | undefined;

/* ------------------------------------------------------------------ */
/*  Shared procedural maps                                             */
/* ------------------------------------------------------------------ */

function makeOpacityMap() {
  const w = 128;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const streak = 0.5 + 0.5 * Math.sin(u * 94.2478 + Math.sin(v * 6.28318) * 1.6);
      const fine = 0.5 + 0.5 * Math.sin(u * 233.0 - v * 31.0);
      const cloud = 0.5 + 0.5 * Math.sin(v * 23.0 + u * 13.0);
      const value = THREE.MathUtils.clamp(0.28 + streak * 0.34 + fine * 0.16 + cloud * 0.22, 0, 1);
      const i = (x + y * w) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(value * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.name = "waterfall-opacity-map";
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

let opacityMap: THREE.DataTexture | null = null;
function getOpacityMap() {
  opacityMap ??= makeOpacityMap();
  return opacityMap;
}

function makeParticleTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 1, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(244,252,255,0.96)");
  grad.addColorStop(0.52, "rgba(213,241,250,0.46)");
  grad.addColorStop(0.82, "rgba(190,228,241,0.12)");
  grad.addColorStop(1, "rgba(190,228,241,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let particleTexture: THREE.CanvasTexture | null = null;
function getParticleTexture() {
  particleTexture ??= makeParticleTexture();
  return particleTexture;
}

/* ------------------------------------------------------------------ */
/*  Waterfall ribbon: all requested surface effects in one shader       */
/* ------------------------------------------------------------------ */

export function createWaterfallRibbonMaterial(opts: { speed?: number; opacity?: number; hue?: number } = {}) {
  const tex = getRealismTextures();
  if(!fibres) { fibres=new THREE.TextureLoader().load(waterFibres);fibres.wrapS=fibres.wrapT=THREE.RepeatWrapping; }
  return new THREE.ShaderMaterial({
    name: "waterfall-flowmap-turbulence-fx",
    uniforms: {
      uTime: { value: 0 },
      uRealFx: { value: 1 },
      uFlowMap: { value: tex.flow },
      uTurbulence: { value: tex.turbulence },
      uOpacityMap: { value: getOpacityMap() },
      uSky: { value: new THREE.Color(0xd9f1ff) },
      uDeep: { value: new THREE.Color(0x073f52) },
      uShallow: { value: new THREE.Color(opts.hue ?? 0x3b9ead) },
      uFoam: { value: new THREE.Color(0xf4fbff) },
      uSpeed: { value: opts.speed ?? 1.0 },
      uOpacity: { value: opts.opacity ?? 0.9 },
      uDispersion: { value: 0.0024 },
      uFibres: { value: fibres },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uRealFx;
      uniform float uSpeed;
      uniform sampler2D uTurbulence;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vViewDepth;

      void main() {
        vUv = uv;
        vec3 p = position;
        // Vertex displacement: fine standing waves and turbulent bulges travel down the sheet.
        float n = texture2D(uTurbulence, uv * vec2(2.0, .8) + vec2(0.0, -uTime * 0.16 * uSpeed)).r;
        float wave = sin(uv.y * 42.0 - uTime * 5.2 * uSpeed + uv.x * 11.0) * 0.5 + 0.5;
        float displacement = ((n - 0.5) * 0.19 + (wave - 0.5) * 0.085) * uRealFx;
        p += normalize(normal) * displacement * sin(uv.y * 3.14159);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vViewDepth = clamp((-mv.z - 3.0) / 85.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRealFx;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uDispersion;
      uniform sampler2D uFibres;
      uniform sampler2D uFlowMap;
      uniform sampler2D uTurbulence;
      uniform sampler2D uOpacityMap;
      uniform vec3 uSky;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vViewDepth;

      float wfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wfNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), f.x),
                   mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        float t = uTime * uSpeed;
        vec2 uv = vUv;

        // Flow-map distortion: two independent advection fields, blended in dual phase.
        vec2 flowA = texture2D(uFlowMap, uv * vec2(1.3, 2.1) + vec2(0.0, -t * 0.075)).rg * 2.0 - 1.0;
        vec2 flowB = texture2D(uFlowMap, uv * vec2(2.7, 4.3) + vec2(0.31, -t * 0.12)).rg * 2.0 - 1.0;
        float phase = fract(t * 0.17);
        float phaseBlend = abs(phase * 2.0 - 1.0);
        vec2 flow = mix(flowA, flowB, phaseBlend) * uRealFx;
        vec2 distortedUv = uv + flow * vec2(0.008, 0.016);

        // Panning noise / turbulence texture at two scales and opposite horizontal directions.
        float panA = texture2D(uTurbulence, distortedUv * vec2(2.6, .44) + vec2(t * .0035, -t * .16)).r;
        float panB = texture2D(uTurbulence, distortedUv * vec2(6.5, 1.12) + vec2(-t * .0024, -t * .31)).g;
        float turbulence = panA * 0.62 + panB * 0.38;
        float fineNoise = wfNoise(distortedUv * vec2(34.0, 71.0) + vec2(0.0, -t * 1.7));

        // Opacity map + curvature mask + feathered edge falloff keep the sheet organic.
        float opacityTex = texture2D(uOpacityMap, vec2(distortedUv.x, fract(distortedUv.y * 1.35 - t * 0.12))).r;
        float curvatureMask = clamp(length(fwidth(normalize(vNormalW))) * 6. + .45,0.,1.);
        float edgeFalloff = smoothstep(0.0, 0.13, uv.x) * (1.0 - smoothstep(0.87, 1.0, uv.x));
        float endFalloff = smoothstep(0.0, 0.035, uv.y) * (1.0 - smoothstep(0.965, 1.0, uv.y));
        float depthGradient = clamp(uv.y * 0.72 + vViewDepth * 0.28, 0.0, 1.0);

        // Spectral dispersion: tiny per-channel UV offsets create a natural water prism fringe.
        vec2 dispersionUv = distortedUv * vec2(4.0, 9.0) + vec2(0.0, -t * 0.52);
        vec3 spectral = vec3(
          texture2D(uTurbulence, dispersionUv + vec2(uDispersion, 0.0)).r,
          texture2D(uTurbulence, dispersionUv).g,
          texture2D(uTurbulence, dispersionUv - vec2(uDispersion, 0.0)).b
        );

        float ribbons = smoothstep(0.38, 0.86, turbulence * 0.72 + fineNoise * 0.28);
        float lipFoam = exp(-uv.y * 9.0) * 0.38;
        float impactFoam = smoothstep(0.74, 1.0, uv.y) * (0.34 + turbulence * 0.34);
        float foam = clamp(ribbons * (0.3 + uv.y * 0.28) + lipFoam + impactFoam, 0.0, 1.0);
        foam *= mix(0.55, 1.0, curvatureMask);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormalW))), 2.0);
        vec3 waterCol = mix(uDeep, uShallow, depthGradient * 0.72 + turbulence * 0.2);
        waterCol = mix(waterCol, uSky, 0.12 + fresnel * 0.3);
        float curtain = texture2D(uFibres,vec2(distortedUv.x,distortedUv.y*.85-t*.18)).r;
        float veil = texture2D(uFibres,vec2(1.-distortedUv.x+.04,distortedUv.y*1.4-t*.29)).r;
        float strand = smoothstep(.035,.69,curtain*.66+veil*.34+panA*.045);
        vec3 col = mix(waterCol, uFoam*mix(vec3(.55),vec3(1.),uSky), clamp(.3+strand*.72+foam*.65,0.,1.));
        col += (spectral - vec3(0.5)) * (0.1 + foam * 0.16) * uRealFx;

        float alpha = edgeFalloff * endFalloff * mix(0.48, 0.96, curvatureMask);
        alpha = edgeFalloff*mix(.7,1.,endFalloff)*(.38+strand*1.08+foam*.3)*uOpacity;
        alpha *= mix(.85,1.,opacityTex);
        alpha *= mix(0.76, 1.0, 1.0 - vViewDepth * 0.35);
        if (alpha < 0.018) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.97));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

/* ------------------------------------------------------------------ */
/*  GPU particle emitters with ballistic spray and soft mist            */
/* ------------------------------------------------------------------ */

export interface WaterfallEmitter {
  position: [number, number, number];
  count: number;
  kind: "spray" | "mist";
  spread?: number;
  velocity?: [number, number, number];
}

export interface WaterfallParticleSystem {
  points: THREE.Points;
  update(t: number, dt: number, px: number, pz: number, enabled?: boolean, night?: boolean): void;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createWaterfallParticleSystem(emitters: WaterfallEmitter[]): WaterfallParticleSystem {
  const rnd = seeded(9451);
  const total = emitters.reduce((sum, e) => sum + e.count, 0);
  const positions = new Float32Array(total * 3);
  const velocities = new Float32Array(total * 3);
  const seeds = new Float32Array(total * 4);
  let index = 0;
  for (const emitter of emitters) {
    const spread = emitter.spread ?? 1.0;
    const baseVelocity = emitter.velocity ?? [0, 2.5, 0];
    for (let i = 0; i < emitter.count; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * spread;
      positions[index * 3] = emitter.position[0] + Math.cos(a) * r;
      positions[index * 3 + 1] = emitter.position[1] + (rnd() - 0.5) * spread * 0.22;
      positions[index * 3 + 2] = emitter.position[2] + Math.sin(a) * r;
      const isMist = emitter.kind === "mist" ? 1 : 0;
      const speed = isMist ? 0.3 + rnd() * 0.65 : 1.4 + rnd() * 3.8;
      velocities[index * 3] = baseVelocity[0] + Math.cos(a) * speed * (isMist ? 0.18 : 0.72);
      velocities[index * 3 + 1] = baseVelocity[1] + (isMist ? rnd() * 0.7 : rnd() * speed);
      velocities[index * 3 + 2] = baseVelocity[2] + Math.sin(a) * speed * (isMist ? 0.18 : 0.72);
      seeds[index * 4] = rnd();
      seeds[index * 4 + 1] = isMist ? 0.07 + rnd() * 0.09 : 0.28 + rnd() * 0.34;
      seeds[index * 4 + 2] = isMist ? 2.4 + rnd() * 3.4 : 0.34 + rnd() * 0.72;
      seeds[index * 4 + 3] = isMist;
      index++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aVelocity", new THREE.BufferAttribute(velocities, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-32, 24, 37), 90);

  const mat = new THREE.ShaderMaterial({
    name: "waterfall-soft-particle-emitters",
    uniforms: {
      uTime: { value: 0 },
      uRealFx: { value: 1 },
      uMap: { value: getParticleTexture() },
      uTurbulence: { value: getRealismTextures().turbulence },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uNight: { value: 0 },
      uBedHeight: { value: null },
    },
    vertexShader: `
      attribute vec3 aVelocity;
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uRealFx;
      uniform float uPixelRatio;
      uniform sampler2D uBedHeight;
      varying float vAlpha;
      varying float vKind;
      varying float vDepth;
      varying vec2 vParticleUv;

      void main() {
        float isMist = aSeed.w;
        float life = fract(aSeed.x + uTime * aSeed.y);
        float duration = mix(2.0*aVelocity.y/9.81, 5.8, isMist);
        float age = life * duration;
        vec3 p = position;
        vec3 vel = aVelocity;
        if (isMist < 0.5) {
          // Real gravity-driven droplet emitters.
          p += vel * age;
          p.y -= 4.905 * age * age;
          vAlpha = sin(life * 3.14159265) * 0.47;
          if (p.y < 0.12) vAlpha *= smoothstep(0.0, 0.22, p.y + 0.22);
        } else {
          // Soft rising mist with turbulent panning noise and wind drift.
          p += vel * age * 0.32;
          p.y += age * 0.42;
          p.x += sin(age * 1.7 + aSeed.x * 19.0) * age * 0.12;
          p.z += cos(age * 1.3 + aSeed.x * 23.0) * age * 0.1;
          vAlpha = sin(life * 3.14159265) * 0.12;
        }
        vKind = isMist;
        float bed=texture2D(uBedHeight,(p.xz-vec2(-58.,25.))/vec2(42.,30.)).r*112.;
        vAlpha *= smoothstep(-.12,mix(.25,1.0,isMist),p.y-bed);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vDepth = clamp((-mv.z - 2.0) / 75.0, 0.0, 1.0);
        vAlpha *= (1.0 - smoothstep(0.72, 1.0, vDepth)) * uRealFx;
        vParticleUv = aSeed.xy;
        gl_PointSize = clamp(aSeed.z * uPixelRatio * (mix(54.,240.,isMist) / max(1.0, -mv.z)), 1.0, 64.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform sampler2D uTurbulence;
      uniform float uTime;
      uniform float uNight;
      varying float vAlpha;
      varying float vKind;
      varying float vDepth;
      varying vec2 vParticleUv;

      void main() {
        vec2 pc = gl_PointCoord - 0.5;
        float radius = length(pc) * 2.0;
        // Soft-particle radial feather, depth-tested against the mountain and pool.
        float softEdge = 1.0 - smoothstep(0.12, 1.0, radius);
        vec2 pan = vec2(sin(uTime * 0.17 + vParticleUv.x * 8.0), cos(uTime * 0.13 + vParticleUv.y * 9.0)) * 0.018;
        vec2 uv = gl_PointCoord + pan;
        vec4 sprite = texture2D(uMap, uv);
        // Spectral dispersion in the spray highlights.
        vec3 spectral = vec3(
          texture2D(uMap, uv + vec2(0.012, 0.0)).r,
          sprite.g,
          texture2D(uMap, uv - vec2(0.012, 0.0)).b
        );
        float turbulence = texture2D(uTurbulence, gl_PointCoord * 2.0 + vec2(uTime * 0.025, -uTime * 0.04)).r;
        float alpha = sprite.a * softEdge * vAlpha * mix(0.72, 1.0, turbulence);
        alpha *= 1.0 - smoothstep(0.78, 1.0, vDepth);
        if (alpha < 0.008) discard;
        vec3 col = mix(vec3(0.93, 0.98, 1.0), vec3(0.72, 0.84, 0.94), vKind);
        col *= mix(vec3(1.0), vec3(0.56, 0.68, 0.9), uNight * 0.72);
        col += (spectral - vec3(sprite.g)) * 0.18;
        float scatter=dot(normalize(cameraPosition-vec3(-27.2,1.3,35.6)),normalize(vec3(24.,6.5,11.)));
        vec3 delta=(vec3(scatter)-vec3(.744,.749,.755))*110.;
        vec3 band=exp(-delta*delta);
        col+=band*(1.-uNight)*vKind*.23;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = "waterfall-particle-emitters-soft";
  geo.computeBoundingSphere();
  if(geo.boundingSphere)geo.boundingSphere.radius+=7;
  points.frustumCulled = true;
  points.renderOrder = 5;

  return {
    points,
    update(t, _dt, px, pz, enabled = true, night = false) {
      mat.uniforms.uTime.value = t;
      mat.uniforms.uRealFx.value = enabled ? 1 : 0;
      mat.uniforms.uNight.value = night ? 1 : 0;
      const distSq = (px + 29) * (px + 29) + (pz - 36) * (pz - 36);
      points.visible = enabled && distSq < 115 * 115;
    },
  };
}

/* ------------------------------------------------------------------ */
/*  True planar reflection + flow-distorted reflective plunge pool      */
/* ------------------------------------------------------------------ */

export interface ReflectiveWaterfallPool {
  reflector: Reflector;
  update(t: number, px: number, pz: number, night: boolean, enabled?: boolean, detailed?: boolean): void;
}

export function createReflectiveWaterfallPool(
  parent: THREE.Object3D,
  center: [number, number, number],
  radius: number,
): ReflectiveWaterfallPool {
  const tex = getRealismTextures();
  const shader = {
    name: "WaterfallPlanarReflectionShader",
    uniforms: {
      color: { value: new THREE.Color(0x8eb7c2) },
      tDiffuse: { value: null },
      textureMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uRealFx: { value: 1 },
      uFlowMap: { value: tex.flow },
      uTurbulence: { value: tex.turbulence },
      uOpacityMap: { value: getOpacityMap() },
      uDeep: { value: new THREE.Color(0x062f40) },
      uMirrorMix: { value: 0 },
      uShallow: { value: new THREE.Color(0x2d8d9b) },
      uSky: { value: new THREE.Color(0xcce8f5) },
    },
    vertexShader: `
      uniform mat4 textureMatrix;
      uniform float uTime;
      uniform float uRealFx;
      uniform sampler2D uTurbulence;
      varying vec4 vReflectUv;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vUv = uv;
        vec3 p = position;
        float n = texture2D(uTurbulence, uv * 3.0 + vec2(uTime * 0.018, -uTime * 0.026)).r;
        // Vertex displacement on the horizontal pool (local Z is its surface normal).
        p.z += ((n - 0.5) * 0.085 + sin(uv.x * 31.0 + uv.y * 23.0 - uTime * 2.1) * 0.025) * uRealFx;
        vReflectUv = textureMatrix * vec4(p, 1.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uMirrorMix;
      uniform float uTime;
      uniform float uRealFx;
      uniform sampler2D uFlowMap;
      uniform sampler2D uTurbulence;
      uniform sampler2D uOpacityMap;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSky;
      varying vec4 vReflectUv;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      void main() {
        float t = uTime;
        vec2 flowA = texture2D(uFlowMap, vUv * 2.2 + vec2(t * 0.012, -t * 0.035)).rg * 2.0 - 1.0;
        vec2 flowB = texture2D(uFlowMap, vUv * 4.1 + vec2(-t * 0.009, -t * 0.058)).rg * 2.0 - 1.0;
        vec2 flow = mix(flowA, flowB, 0.5 + 0.5 * sin(t * 0.7)) * uRealFx;
        vec2 uv = vUv + flow * 0.028;
        float turbulence = texture2D(uTurbulence, uv * 4.0 + vec2(t * 0.018, -t * 0.06)).r;
        float opacityTex = texture2D(uOpacityMap, uv * vec2(1.0, 1.7) + vec2(0.0, -t * 0.04)).r;

        // Projective planar reflection with UV distortion and spectral dispersion.
        vec4 projected = vReflectUv;
        projected.w=max(.0001,projected.w);
        projected.xy += flow * projected.w * 0.022;
        vec3 reflection = vec3(
          texture2DProj(tDiffuse, projected + vec4(0.0025 * projected.w, 0.0, 0.0, 0.0)).r,
          texture2DProj(tDiffuse, projected).g,
          texture2DProj(tDiffuse, projected - vec4(0.0025 * projected.w, 0.0, 0.0, 0.0)).b
        );

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormalW))), 2.4);
        float radial = length(vUv - 0.5) * 2.0;
        float depthGradient = clamp(radial * 0.72 + turbulence * 0.2, 0.0, 1.0);
        vec3 water = mix(uDeep, uShallow, depthGradient);
        reflection = mix(uSky * (.52 + turbulence*.28), reflection, uMirrorMix);
        vec3 col = mix(water, reflection * color * 1.3 + uSky * 0.12, 0.34 + fresnel * 0.42);
        float foam = smoothstep(0.64, 0.94, turbulence) * (1.0 - smoothstep(0.2, 0.85, radial));
        col = mix(col, vec3(0.9, 0.97, 1.0), foam * 0.32);

        // Curvature mask, edge falloff, opacity map and depth gradient.
        float curvatureMask = sqrt(max(0.0, 1.0 - radial * radial));
        float edgeFalloff = 1.0 - smoothstep(0.78, 1.0, radial);
        float alpha = edgeFalloff * mix(0.64, 0.94, opacityTex) * mix(0.72, 1.0, curvatureMask);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };

  const geometry = new THREE.CircleGeometry(radius, 64);
  const reflector = new Reflector(geometry, {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    color: 0x8eb7c2,
    multisample: 0,
    shader,
  });
  reflector.name = "waterfall-planar-reflection";
  reflector.position.set(center[0], center[1], center[2]);
  reflector.rotation.x = -Math.PI / 2;
  reflector.renderOrder = 2;
  reflector.frustumCulled = true;
  const material = reflector.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.FrontSide;
  parent.add(reflector);

  // Throttle the actual reflection render while keeping the animated water surface live.
  const baseRender = reflector.onBeforeRender;
  let lastReflection = -10000;
  const worldCenter = new THREE.Vector3(...center);
  reflector.onBeforeRender = (renderer, scene, camera, geo, mat, group) => {
    const now = performance.now();
    const distance = camera.position.distanceTo(worldCenter);
    if (!material.uniforms.uMirrorMix.value || !isMainPass(renderer) || distance > 38 || now - lastReflection < 200) return;
    lastReflection = now;
    baseRender.call(reflector, renderer, scene, camera, geo, mat, group);
  };

  return {
    reflector,
    update(t, px, pz, night, enabled = true, detailed = false) {
      material.uniforms.uMirrorMix.value = detailed && enabled && Math.hypot(px-center[0],pz-center[2]) < 36 ? 1 : 0;
      material.uniforms.uTime.value = t;
      material.uniforms.uRealFx.value = enabled ? 1 : 0;
      material.uniforms.uSky.value.setHex(night ? 0x263c60 : 0xcce8f5);
    },
  };
}
