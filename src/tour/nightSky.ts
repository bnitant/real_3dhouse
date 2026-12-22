import * as THREE from "three";
import type { Ctx } from "./context";
import { F2 } from "./core";
import { TAU, canvasTexture, makeRng } from "./lib";
import { buildISSModel } from "./issModel";

import moonUrl from "../assets/sky/moon.jpg";
import mercuryUrl from "../assets/sky/mercury.jpg";
import venusUrl from "../assets/sky/venus.jpg";
import marsUrl from "../assets/sky/mars.jpg";
import jupiterUrl from "../assets/sky/jupiter.jpg";
import saturnUrl from "../assets/sky/saturn.jpg";
import saturnRingUrl from "../assets/sky/saturn-ring.png";
import uranusUrl from "../assets/sky/uranus.jpg";
import neptuneUrl from "../assets/sky/neptune.jpg";
import sombreroUrl from "../assets/sky/sombrero.jpg";
import orionUrl from "../assets/sky/orion.jpg";
import earthUrl from "../assets/sky/earth.jpg";
import andromedaUrl from "../assets/sky/andromeda.jpg";
import whirlpoolUrl from "../assets/sky/whirlpool.jpg";

/**
 * Night sky: a very large moon and the seven planets wearing real photographic
 * texture maps, laid out on a wide, evenly spaced arc so that none overlap and all
 * of them sit well above the horizon. Above that arc: four real deep-sky objects
 * rendered from photographic Hubble maps — Andromeda M31, Whirlpool M51,
 * Sombrero M104 and the Orion Nebula M42 — with live differential orbital motion,
 * swirling gas and 3D orbiting star clusters; plus planet Earth (a rotating
 * Blue Marble globe with an atmosphere rim); and Gargantua — the Interstellar
 * black hole with real-time raymarched gravitational lensing and turbulent
 * Doppler-beamed accretion flow. Everything moves and is visible with the naked
 * eye at night and in full motion through the telescope.
 * Behind them: stars, aurora curtains, shooting stars, satellites and
 * garden fireflies. Everything shows only at night.
 *
 * Each body is `group (sky position) > pivot (user trackball) > tilt (axis) > mesh`,
 * so the telescope can spin a target freely without disturbing its axial tilt.
 */
const SKY_R = 292;
const DEG = Math.PI / 180;

export interface NightSky {
  /** Trackball-rotate a body about the viewer's up / right axes (radians). */
  rotateBody(name: string, yaw: number, pitch: number, camera: THREE.Camera): void;
  resetBody(name: string): void;
  /** Radius to frame in the eyepiece (includes Saturn's rings). */
  viewRadius(name: string): number;
  /** Inform sky of live telescope eyepiece target & FOV so naked-eye glint halos dim cleanly on zoom. */
  setTelescopeView(activeObject: string | null, fovDeg: number): void;
}

interface BodyDef {
  name: string;
  url: string;
  /** Sky-dome units. Order follows the real size ranking; the moon is deliberately huge. */
  radius: number;
  dist: number;
  az: number;
  el: number;
  /** Axis lean toward the viewer and roll about the line of sight (radians). */
  lean: number;
  roll: number;
  spin: number;
  ambient: number;
  gain: number;
  rim: number;
  rimPower: number;
  glow: number;
  glowScale: number;
  glowOpacity: number;
  ring?: boolean;
}

// West → east. Neighbours are at least ~20° apart and every body is 30°+ above the horizon.
// The moon sits along the night key-light direction so moon shadows agree with it.
const BODIES: BodyDef[] = [
  { name: "planet-mercury", url: mercuryUrl, radius: 2.0, dist: 282, az: -96, el: 31, lean: 0.03, roll: 0.05, spin: 0.012, ambient: 0.05, gain: 2.3, rim: 0x000000, rimPower: 3, glow: 0xd9cfc0, glowScale: 10, glowOpacity: 0.85},
  { name: "planet-venus", url: venusUrl, radius: 3.2, dist: 282, az: -72, el: 40, lean: 0.05, roll: -0.08, spin: -0.008, ambient: 0.08, gain: 1.35, rim: 0xfff0c4, rimPower: 2.4, glow: 0xfff2cf, glowScale: 8, glowOpacity: 0.8},
  { name: "planet-mars", url: marsUrl, radius: 2.5, dist: 282, az: -48, el: 48, lean: 0.2, roll: 0.36, spin: 0.02, ambient: 0.06, gain: 1.6, rim: 0xff9a66, rimPower: 3.2, glow: 0xff9466, glowScale: 9, glowOpacity: 0.8},
  { name: "planet-jupiter", url: jupiterUrl, radius: 8.0, dist: 282, az: -22, el: 54, lean: 0.06, roll: 0.1, spin: 0.03, ambient: 0.07, gain: 1.22, rim: 0xffe2c0, rimPower: 3.4, glow: 0xffe6c8, glowScale: 4.6, glowOpacity: 0.5},
  { name: "planet-saturn", url: saturnUrl, radius: 6.6, dist: 282, az: 7, el: 50, lean: 0.4, roll: 0.3, spin: 0.028, ambient: 0.07, gain: 1.22, rim: 0xfff0c8, rimPower: 3.4, glow: 0xfdeec6, glowScale: 6.4, glowOpacity: 0.42, ring: true },
  { name: "moon", url: moonUrl, radius: 38, dist: 280, az: 49, el: 50, lean: 0.02, roll: 0.14, spin: 0, ambient: 0.045, gain: 1.42, rim: 0x000000, rimPower: 3, glow: 0xdfe8ff, glowScale: 5.0, glowOpacity: 0.3 },
  { name: "planet-uranus", url: uranusUrl, radius: 4.7, dist: 282, az: 88, el: 44, lean: 0.3, roll: 1.4, spin: -0.022, ambient: 0.08, gain: 1.2, rim: 0xc8fbff, rimPower: 2.6, glow: 0xbdf3f5, glowScale: 5.6, glowOpacity: 0.55},
  { name: "planet-neptune", url: neptuneUrl, radius: 4.4, dist: 282, az: 112, el: 32, lean: 0.25, roll: 0.42, spin: 0.024, ambient: 0.08, gain: 1.45, rim: 0x8fb8ff, rimPower: 2.6, glow: 0x86a8ff, glowScale: 5.8, glowOpacity: 0.6},
];

/* ------------------------------------------------------------------ */
/*  Four real animated deep-sky objects + Earth + Gargantua             */
/*  Placed on a high arc (57°+) above the planets so nothing overlaps   */
/*  and each reads clearly with the naked eye and moves smoothly in 3D. */
/* ------------------------------------------------------------------ */

interface GalaxyDef {
  name: string;
  url: string;
  width: number;
  height: number;
  viewRadius: number;
  dist: number;
  az: number;
  el: number;
  aspect: number; // width / height
  coreUv: [number, number];
  majorAngle: number; // radians to rotate major axis to X
  minorScale: number; // foreshortening ratio (1 for face-on, ~0.16 for edge-on Sombrero)
  flowCutoff: number;
  flowSpeed: number;
  solidSpin: number;
  glow: number;
  glowOpacity: number;
  orbitStars?: boolean; // 3D orbiting star-cluster points (galaxies yes, nebula no)
}

const GALAXIES: GalaxyDef[] = [
  {
    name: "galaxy-andromeda",
    url: andromedaUrl,
    width: 38,
    height: 25.33,
    viewRadius: 13.5,
    dist: 278,
    az: -22,
    el: 64,
    aspect: 1.5,
    coreUv: [0.5, 0.47],
    majorAngle: 0.66,
    minorScale: 0.42,
    flowCutoff: 0.52,
    flowSpeed: 0.24,
    solidSpin: 0.0,
    glow: 0xdbeafe,
    glowOpacity: 0.34,
  },
  {
    name: "galaxy-whirlpool",
    url: whirlpoolUrl,
    width: 26,
    height: 26,
    viewRadius: 11.5,
    dist: 278,
    az: 28,
    el: 61,
    aspect: 1.0,
    coreUv: [0.5, 0.49],
    majorAngle: 0.0,
    minorScale: 0.92,
    flowCutoff: 0.33,
    flowSpeed: 0.28,
    solidSpin: 0.018,
    glow: 0xcfe6ff,
    glowOpacity: 0.32,
  },
  {
    // Sombrero M104 — nearly edge-on: huge creamy bulge + crisp dark dust lane
    name: "galaxy-sombrero",
    url: sombreroUrl,
    width: 31,
    height: 20.67,
    viewRadius: 12.5,
    dist: 278,
    az: 74,
    el: 70,
    aspect: 1.5,
    coreUv: [0.5, 0.465],
    majorAngle: 0,
    minorScale: 0.16,
    flowCutoff: 0.5,
    flowSpeed: 0.16,
    solidSpin: 0,
    glow: 0xf3e2c0,
    glowOpacity: 0.3,
    orbitStars: true,
  },
  {
    // Orion Nebula M42 — turbulent stellar nursery (gas drifts slowly, no orbit stars)
    name: "galaxy-orion",
    url: orionUrl,
    width: 25,
    height: 25,
    viewRadius: 12,
    dist: 278,
    az: 140,
    el: 57,
    aspect: 1.0,
    coreUv: [0.45, 0.3],
    majorAngle: 0,
    minorScale: 0.95,
    flowCutoff: 0.85,
    flowSpeed: 0.08,
    solidSpin: 0,
    glow: 0xff9ecb,
    glowOpacity: 0.34,
    orbitStars: false,
  },
];

/** Planet Earth — the Blue Marble on a slowly rotating atmosphere-rimmed globe. */
const EARTH = { name: "earth", dist: 280, az: -142, el: 44, radius: 6.4, viewRadius: 7.8 } as const;

/** Gargantua — the Interstellar black hole. Highest in the sky so the telescope opens on it. */
const GARGANTUA = { name: "gargantua", dist: 274, az: -62, el: 70, viewRadius: 14.5 } as const;

/**
 * Animated real-galaxy shader: samples the Hubble astrophotography map with
 * dual-phase differential galactic orbital flow along its true 3D disk plane,
 * plus shimmering OB star nurseries and a seamless dark-sky alpha edge.
 */
function galaxyShaderMaterial(def: GalaxyDef) {
  const tex = mapLoader.load(def.url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
    uniforms: {
      uMap: { value: tex },
      uTime: { value: 0 },
      uAspect: { value: def.aspect },
      uCore: { value: new THREE.Vector2(def.coreUv[0], def.coreUv[1]) },
      uAngle: { value: def.majorAngle },
      uMinor: { value: def.minorScale },
      uCutoff: { value: def.flowCutoff },
      uSpeed: { value: def.flowSpeed },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uTime, uAspect, uAngle, uMinor, uCutoff, uSpeed;
      uniform vec2 uCore;
      varying vec2 vUv;

      vec2 rot2(vec2 p, float a){
        float c = cos(a), s = sin(a);
        return vec2(p.x*c - p.y*s, p.x*s + p.y*c);
      }

      vec3 sampleAdvected(vec2 q, float dAngle){
        vec2 qr = rot2(q, dAngle);
        vec2 unscaled = vec2(qr.x, qr.y * uMinor);
        vec2 back = rot2(unscaled, -uAngle);
        vec2 uv = clamp(uCore + back / vec2(uAspect, 1.0), 0.002, 0.998);
        return texture2D(uMap, uv).rgb;
      }

      void main(){
        vec2 p = (vUv - uCore) * vec2(uAspect, 1.0);
        vec2 rp = rot2(p, uAngle);
        vec2 q = vec2(rp.x, rp.y / uMinor);
        float r = length(q);

        // Differential flat-rotation-curve swirl — faster inner spiral, tapering cleanly outside main disk
        float flowMask = (1.0 - smoothstep(uCutoff * 0.58, uCutoff, r)) * smoothstep(0.01, 0.06, r);
        float omega = uSpeed / (0.12 + r);
        float ph0 = fract(uTime * 0.055);
        float ph1 = fract(uTime * 0.055 + 0.5);
        float blend = abs(2.0 * ph0 - 1.0);
        vec3 c0 = sampleAdvected(q, (ph0 - 0.5) * omega * flowMask);
        vec3 c1 = sampleAdvected(q, (ph1 - 0.5) * omega * flowMask);
        vec3 col = mix(c1, c0, blend);

        // Subtle live star-nursery shimmer along spiral arms
        float ang = atan(q.y, q.x);
        float pulse = 0.94 + 0.08 * sin(ang * 5.0 - uTime * 1.4 + r * 18.0);
        col *= mix(1.0, pulse, smoothstep(0.05, 0.25, r));

        // Seamless edge fade so only the real galaxy disk & companions float in our night sky
        vec2 boxD = abs(vUv - 0.5) * 2.0;
        float rectFade = 1.0 - smoothstep(0.58, 0.96, max(boxD.x, boxD.y));
        float lum = max(col.r, max(col.g, col.b));
        float alpha = smoothstep(0.025, 0.18, lum) * rectFade;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col * 1.15, clamp(alpha * 1.1, 0.0, 1.0));
      }`,
  });
}

function skyPoint(azDeg: number, elDeg: number, radius: number) {
  const az = azDeg * DEG;
  const el = elDeg * DEG;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * radius, Math.sin(el) * radius, -Math.cos(az) * Math.cos(el) * radius);
}

function radialTex(size: number, stops: [number, string][]) {
  return canvasTexture(size, size, (g, w) => {
    const r = w / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
    g.fillStyle = grad;
    g.fillRect(0, 0, w, w);
  });
}

function streakTex() {
  return canvasTexture(256, 32, (g, w, h) => {
    const length = g.createLinearGradient(0, 0, w, 0);
    length.addColorStop(0, "rgba(220,234,255,0)");
    length.addColorStop(0.72, "rgba(220,234,255,0.5)");
    length.addColorStop(0.98, "white");
    length.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = length;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-in";
    const width = g.createLinearGradient(0, 0, 0, h);
    width.addColorStop(0, "transparent");
    width.addColorStop(0.5, "white");
    width.addColorStop(1, "transparent");
    g.fillStyle = width;
    g.fillRect(0, 0, w, h);
  });
}

const mapLoader = new THREE.TextureLoader();
function loadMap(url: string) {
  const tex = mapLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Lit globe: real albedo map, soft terminator, limb darkening and a thin atmosphere rim. */
function bodyMaterial(def: BodyDef, sunDir: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: loadMap(def.url) },
      sunDir: { value: sunDir },
      ambient: { value: def.ambient },
      gain: { value: def.gain },
      rim: { value: new THREE.Color(def.rim) },
      rimPower: { value: def.rimPower },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 sunDir; uniform float ambient; uniform float gain; uniform vec3 rim; uniform float rimPower;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        float ndl = dot(n, sunDir);
        float lit = ambient + (1.0 - ambient) * smoothstep(-0.1, 0.5, ndl);
        float facing = max(dot(n, v), 0.0);
        float limb = mix(0.5, 1.0, pow(facing, 0.4));
        vec3 c = texture2D(map, vUv).rgb * lit * limb * gain;
        c += rim * pow(1.0 - facing, rimPower) * lit * 0.4;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    fog: false,
    toneMapped: false,
  });
}

function fireflyTex() {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0.5, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,235,1)");
    grad.addColorStop(0.18, "rgba(235,255,170,0.9)");
    grad.addColorStop(0.48, "rgba(170,255,110,0.28)");
    grad.addColorStop(1, "rgba(140,255,90,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    g.globalCompositeOperation = "lighter";
    const spike = g.createLinearGradient(4, 0, 60, 0);
    spike.addColorStop(0, "rgba(255,255,210,0)");
    spike.addColorStop(0.5, "rgba(255,255,210,0.5)");
    spike.addColorStop(1, "rgba(255,255,210,0)");
    g.fillStyle = spike;
    g.fillRect(4, 30.6, 56, 2.8);
    const spikeV = g.createLinearGradient(0, 4, 0, 60);
    spikeV.addColorStop(0, "rgba(255,255,210,0)");
    spikeV.addColorStop(0.5, "rgba(255,255,210,0.35)");
    spikeV.addColorStop(1, "rgba(255,255,210,0)");
    g.fillStyle = spikeV;
    g.fillRect(30.6, 4, 2.8, 56);
  });
}

export function buildNightSky(ctx: Ctx, moonDir: THREE.Vector3): NightSky {
  const root = new THREE.Group();
  root.name = "night sky";
  root.visible = false;
  ctx.root.add(root);
  const rnd = makeRng(909);
  void moonDir;
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false };

  const haloTex = radialTex(128, [[0, "rgba(255,255,255,0.9)"], [0.24, "rgba(255,255,255,0.42)"], [0.5, "rgba(255,255,255,0.11)"], [1, "rgba(255,255,255,0)"]]);
  const UP = new THREE.Vector3(0, 1, 0);
  const bodies = new Map<string, { def: BodyDef; pivot: THREE.Group; mesh: THREE.Mesh; viewRadius: number }>();
  for (const def of BODIES) {
    const dir = skyPoint(def.az, def.el, 1);
    const toViewer = dir.clone().negate();
    const upPerp = UP.clone().addScaledVector(toViewer, -toViewer.y).normalize();
    const side = new THREE.Vector3().crossVectors(upPerp, toViewer).normalize();
    // Mostly sunlit (a gibbous phase), so every disc reads clearly without a telescope.
    const sunDir = toViewer.clone().multiplyScalar(0.78).addScaledVector(side, 0.6).addScaledVector(upPerp, 0.18).normalize();

    const group = new THREE.Group();
    group.name = def.name;
    group.position.copy(dir).multiplyScalar(def.dist);
    const pivot = new THREE.Group();
    group.add(pivot);
    const tilt = new THREE.Group();
    const axis = upPerp.clone().multiplyScalar(Math.cos(def.lean)).addScaledVector(toViewer, Math.sin(def.lean)).applyAxisAngle(toViewer, def.roll).normalize();
    tilt.quaternion.setFromUnitVectors(UP, axis);
    pivot.add(tilt);

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 96, 64), bodyMaterial(def, sunDir));
    mesh.name = `${def.name}-globe`;
    // Sphere UVs put the centre of the map on +X: turn that meridian to face the house.
    const local = toViewer.clone().applyQuaternion(tilt.quaternion.clone().invert());
    mesh.rotation.y = Math.atan2(-local.z, local.x);
    tilt.add(mesh);

    let viewRadius = def.radius;
    if (def.ring) {
      const inner = def.radius * 1.2;
      const outer = def.radius * 2.3;
      const ringGeo = new THREE.RingGeometry(inner, outer, 160, 1);
      const pos = ringGeo.attributes.position;
      const uv = ringGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getY(i));
        uv.setXY(i, (r - inner) / (outer - inner), 0.5);
      }
      const ringMap = loadMap(saturnRingUrl);
      ringMap.wrapS = THREE.ClampToEdgeWrapping;
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ map: ringMap, color: 0xf2e6cf, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false }),
      );
      ring.name = "saturn rings";
      ring.rotation.x = -Math.PI / 2;
      tilt.add(ring);
      viewRadius = outer;
    }
    root.add(group);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: haloTex, color: def.glow, opacity: def.glowOpacity }));
    halo.name = `${def.name}-halo`;
    halo.position.copy(group.position);
    halo.scale.set(def.radius * def.glowScale, def.radius * def.glowScale, 1);
    root.add(halo);
    bodies.set(def.name, { def, pivot, mesh, viewRadius });
  }

  /* ---------------- Two real animated galaxies (naked-eye + telescope) ---------------- */
  const dummyDef = (name: string): BodyDef => ({
    name, url: "", radius: 10, dist: 278, az: 0, el: 60, lean: 0, roll: 0, spin: 0,
    ambient: 0, gain: 1, rim: 0, rimPower: 1, glow: 0xffffff, glowScale: 2, glowOpacity: 0.3,
  });
  const galaxyAnim: {
    mat: THREE.ShaderMaterial;
    tilt: THREE.Group;
    solidSpin: number;
    starPos: THREE.BufferAttribute | null;
    starData: { rad: number; ang: number; omega: number; yOff: number }[];
  }[] = [];
  const starDot = radialTex(64, [[0, "white"], [0.3, "rgba(230,240,255,0.65)"], [1, "rgba(230,240,255,0)"]]);
  for (const gdef of GALAXIES) {
    const dir = skyPoint(gdef.az, gdef.el, 1);
    const toViewer = dir.clone().negate();
    const upPerp = UP.clone().addScaledVector(toViewer, -toViewer.y).normalize();
    const right = new THREE.Vector3().crossVectors(upPerp, toViewer).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, upPerp, toViewer);

    const group = new THREE.Group();
    group.name = gdef.name;
    group.position.copy(dir).multiplyScalar(gdef.dist);
    const pivot = new THREE.Group();
    group.add(pivot);
    const tilt = new THREE.Group();
    tilt.quaternion.setFromRotationMatrix(basis);
    pivot.add(tilt);

    const gMat = galaxyShaderMaterial(gdef);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(gdef.width, gdef.height), gMat);
    mesh.name = `${gdef.name}-galaxy`;
    tilt.add(mesh);

    let sPos: THREE.Float32BufferAttribute | null = null;
    const starData: { rad: number; ang: number; omega: number; yOff: number }[] = [];
    if (gdef.orbitStars !== false) {
      // 3D orbiting star clusters & OB associations aligned to the galaxy's disk plane
      const SCOUNT = 320;
      sPos = new THREE.Float32BufferAttribute(new Float32Array(SCOUNT * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const sCol = new Float32Array(SCOUNT * 3);
      const srnd = makeRng(gdef.name.length * 431 + 17);
      const maxR = Math.min(gdef.width, gdef.height) * 0.42;
      for (let i = 0; i < SCOUNT; i++) {
        const t = Math.pow(srnd(), 0.75);
        const rad = maxR * (0.08 + t * 0.92);
        const arm = (i % 2) * Math.PI + t * 3.1;
        const ang = arm + (srnd() - 0.5) * (0.65 + (1 - t) * 0.8);
        const omega = (0.14 / (0.18 + t)) * (gdef.flowSpeed / 0.24);
        const yOff = (srnd() - 0.5) * 0.6;
        starData.push({ rad, ang, omega, yOff });
        const pink = srnd() > 0.85;
        const warm = t < 0.25 || srnd() > 0.7;
        const cr = pink ? 1.0 : warm ? 1.0 : 0.76;
        const cg = pink ? 0.62 : warm ? 0.91 : 0.88;
        const cb = pink ? 0.78 : warm ? 0.72 : 1.0;
        const b = 0.55 + srnd() * 0.45;
        sCol.set([cr * b, cg * b, cb * b], i * 3);
      }
      const sGeo = new THREE.BufferGeometry().setAttribute("position", sPos).setAttribute("color", new THREE.BufferAttribute(sCol, 3));
      const sLayer = new THREE.Group();
      // Match the image's inclined major axis + foreshortening
      sLayer.position.set(
        (gdef.coreUv[0] - 0.5) * gdef.width,
        (gdef.coreUv[1] - 0.5) * gdef.height,
        0.15,
      );
      sLayer.rotation.z = -gdef.majorAngle;
      sLayer.scale.set(1, gdef.minorScale, 1);
      const starsPts = new THREE.Points(sGeo, new THREE.PointsMaterial({ ...glow, map: starDot, vertexColors: true, size: 0.16, opacity: 0.78, sizeAttenuation: true }));
      starsPts.name = `${gdef.name}-stars`;
      sLayer.add(starsPts);
      mesh.add(sLayer);
    }

    root.add(group);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: haloTex, color: gdef.glow, opacity: gdef.glowOpacity }));
    halo.name = `${gdef.name}-halo`;
    halo.position.copy(group.position);
    halo.scale.set(gdef.width * 1.45, gdef.width * 1.45, 1);
    root.add(halo);
    bodies.set(gdef.name, { def: dummyDef(gdef.name), pivot, mesh, viewRadius: gdef.viewRadius });
    galaxyAnim.push({ mat: gMat, tilt, solidSpin: gdef.solidSpin, starPos: sPos, starData });
  }

  /* ---------------- Planet Earth — rotating Blue Marble globe + LEO Orbiting ISS ---------------- */
  let earthSpin: THREE.Mesh | null = null;
  let earthIssOrbitPivot: THREE.Group | null = null;
  let earthIssCraft: ReturnType<typeof buildISSModel> | null = null;
  let earthOrbitLine: THREE.Line | null = null;
  {
    const dir = skyPoint(EARTH.az, EARTH.el, 1);
    const toViewer = dir.clone().negate();
    const upPerp = UP.clone().addScaledVector(toViewer, -toViewer.y).normalize();
    const right = new THREE.Vector3().crossVectors(upPerp, toViewer).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, upPerp, toViewer);

    const group = new THREE.Group();
    group.name = EARTH.name;
    group.position.copy(dir).multiplyScalar(EARTH.dist);
    const pivot = new THREE.Group();
    group.add(pivot);
    const tilt = new THREE.Group();
    tilt.quaternion.setFromRotationMatrix(basis);
    tilt.rotateZ(0.41); // Earth's axial tilt in the framed view
    pivot.add(tilt);

    const earthTex = mapLoader.load(earthUrl);
    earthTex.colorSpace = THREE.SRGBColorSpace;
    earthTex.anisotropy = 8;
    const earthMat = new THREE.ShaderMaterial({
      fog: false,
      toneMapped: false,
      uniforms: { uMap: { value: earthTex } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main(){
          vec3 tex = texture2D(uMap, vUv).rgb;
          vec3 n = normalize(vN);
          vec3 sunDir = normalize(vec3(0.55, 0.34, 0.76));
          float lit = 0.14 + 1.08 * smoothstep(-0.2, 0.55, dot(n, sunDir));
          vec3 viewDir = normalize(cameraPosition - vW);
          vec3 hv = normalize(sunDir + viewDir);
          float spec = pow(max(dot(n, hv), 0.0), 46.0) * 0.55;
          float ocean = smoothstep(0.22, 0.55, tex.b - max(tex.r, tex.g * 0.7));
          vec3 col = tex * lit + vec3(0.78, 0.9, 1.0) * spec * ocean;
          float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.7);
          col += vec3(0.30, 0.55, 1.0) * rim * 0.9;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const globe = new THREE.Mesh(new THREE.SphereGeometry(EARTH.radius, 64, 48), earthMat);
    globe.name = "earth-globe";
    globe.rotation.y = 2.35; // face the Americas toward the house at start
    tilt.add(globe);
    earthSpin = globe;

    // Thin luminous atmosphere shell
    const atmoShell = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH.radius * 1.045, 48, 32),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
        vertexShader: `varying vec3 vN; varying vec3 vW;
          void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `varying vec3 vN; varying vec3 vW;
          void main(){ vec3 v = normalize(cameraPosition - vW);
            float f = pow(1.0 - abs(dot(normalize(vN), v)), 2.2);
            gl_FragColor = vec4(vec3(0.35, 0.62, 1.0) * f, f * 0.85); }`,
      }),
    );
    tilt.add(atmoShell);
    const atmo = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: haloTex, color: 0x6fa8ff, opacity: 0.42 }));
    atmo.scale.set(EARTH.radius * 3.6, EARTH.radius * 3.6, 1);
    tilt.add(atmo);

    // Real 51.6° inclined Low Earth Orbit around Planet Earth with a synchronized miniature 3D ISS!
    const leoPlane = new THREE.Group();
    leoPlane.name = "earth-iss-leo-plane";
    leoPlane.rotation.z = 51.6 * DEG; // authentic ISS orbital inclination!
    leoPlane.rotation.y = 0.42;
    tilt.add(leoPlane);

    const leoR = EARTH.radius * 1.135;
    // Gossamer orbital track line showing the ISS Low Earth Orbit path around Earth
    const orbitPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU;
      orbitPts.push(new THREE.Vector3(Math.cos(a) * leoR, 0, Math.sin(a) * leoR));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts);
    const orbitLine = new THREE.Line(
      orbitGeo,
      new THREE.LineBasicMaterial({ color: 0x8fd2ff, transparent: true, opacity: 0.4, depthWrite: false, fog: false, toneMapped: false }),
    );
    orbitLine.name = "earth-iss-orbit-line";
    earthOrbitLine = orbitLine;
    leoPlane.add(orbitLine);

    earthIssOrbitPivot = new THREE.Group();
    leoPlane.add(earthIssOrbitPivot);

    earthIssCraft = buildISSModel("mini");
    earthIssCraft.root.scale.setScalar(0.115);
    earthIssCraft.root.position.set(leoR, 0, 0);
    // Right-handed LVLH orientation: nadir (-Y) inward toward Earth (-X), nose (+Z) forward along orbital velocity (-Z)
    earthIssCraft.root.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)),
    );
    earthIssOrbitPivot.add(earthIssCraft.root);

    const miniGlint = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: haloTex, color: 0xfff1cf, opacity: 0.78 }));
    miniGlint.position.set(leoR, 0, 0);
    miniGlint.scale.set(0.95, 0.95, 1);
    earthIssOrbitPivot.add(miniGlint);

    root.add(group);
    bodies.set(EARTH.name, { def: dummyDef(EARTH.name), pivot, mesh: globe, viewRadius: EARTH.viewRadius });
  }

  /* ---------------- International Space Station (ISS) — Live Sky Pass + Telescope Target ---------------- */
  // Visible to the naked eye at night as a brilliant steady mag -3.8 moving star gliding
  // smoothly across the sky on a 51.6° inclined orbital arc, AND inspectable in full 3D
  // through the terrace telescope (solar arrays, modules, Cupola, Crew Dragon, Soyuz, Canadarm2).
  const ISS_DIST = 232;
  const ISS_VIEW_RADIUS = 4.4;
  const issGroup = new THREE.Group();
  issGroup.name = "iss";
  const issPivot = new THREE.Group();
  issGroup.add(issPivot);
  const issAttitude = new THREE.Group();
  issPivot.add(issAttitude);

  const skyIss = buildISSModel("high");
  skyIss.root.scale.setScalar(0.66); // ~7.1 sky units span at dist 232 -> crisp naked-eye glint + sharp 3D telescope view
  issAttitude.add(skyIss.root);

  // Naked-eye sunlit brilliance halo + subtle 4-point star diffraction spike (auto-dims in telescope!)
  const issGlintTex = canvasTexture(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0.5, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,255,250,1)");
    grad.addColorStop(0.14, "rgba(255,244,214,0.92)");
    grad.addColorStop(0.38, "rgba(255,222,165,0.34)");
    grad.addColorStop(1, "rgba(255,205,130,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    g.globalCompositeOperation = "lighter";
    const hSpike = g.createLinearGradient(8, 0, 120, 0);
    hSpike.addColorStop(0, "rgba(255,245,220,0)");
    hSpike.addColorStop(0.5, "rgba(255,248,230,0.72)");
    hSpike.addColorStop(1, "rgba(255,245,220,0)");
    g.fillStyle = hSpike;
    g.fillRect(8, 62, 112, 4);
    const vSpike = g.createLinearGradient(0, 12, 0, 116);
    vSpike.addColorStop(0, "rgba(255,245,220,0)");
    vSpike.addColorStop(0.5, "rgba(255,248,230,0.55)");
    vSpike.addColorStop(1, "rgba(255,245,220,0)");
    g.fillStyle = vSpike;
    g.fillRect(62, 12, 4, 104);
  });
  const issHaloMat = new THREE.SpriteMaterial({ ...glow, map: issGlintTex, color: 0xfff5de, opacity: 0.96 });
  const issHalo = new THREE.Sprite(issHaloMat);
  issHalo.name = "iss-naked-eye-glint";
  issHalo.scale.set(16.5, 16.5, 1);
  issGroup.add(issHalo);

  // A naked-eye ISS is a point of light, not a line across the sky.
  const ISS_TRAIL_N = 40;
  const issTrailArr = new Float32Array(ISS_TRAIL_N * 3);
  const issTrailCol = new Float32Array(ISS_TRAIL_N * 3);
  const issTrailGeo = new THREE.BufferGeometry();
  const issTrailPosAttr = new THREE.BufferAttribute(issTrailArr, 3).setUsage(THREE.DynamicDrawUsage);
  const issTrailColAttr = new THREE.BufferAttribute(issTrailCol, 3).setUsage(THREE.DynamicDrawUsage);
  issTrailGeo.setAttribute("position", issTrailPosAttr);
  issTrailGeo.setAttribute("color", issTrailColAttr);
  const issTrailMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const issTrail = new THREE.Line(issTrailGeo, issTrailMat);
  issTrail.name = "iss-orbital-trail";
  issTrail.frustumCulled = false;
  root.add(issTrail);

  root.add(issGroup);
  bodies.set("iss", { def: dummyDef("iss"), pivot: issPivot, mesh: skyIss.root.children[0] as THREE.Mesh, viewRadius: ISS_VIEW_RADIUS });

  // Compute an authentic 51.6°-inclined great-circle sky pass for the ISS (WSW -> high north zenith -> ENE)
  const issPassPos = (u: number, out: THREE.Vector3) => {
    // u in [0..1] sweeps az from -108° (WSW) through -4° (high N overhead) to +102° (ENE)
    // while elevation arches smoothly from 18° up to 66° peak and back to 18°.
    const az = THREE.MathUtils.lerp(-108, 102, u);
    const el = 18 + Math.sin(u * Math.PI) * 48;
    const p = skyPoint(az, el, ISS_DIST);
    out.copy(p);
    return out;
  };
  issPassPos(0.28, issGroup.position);
  const issAhead = new THREE.Vector3();
  const issVelDir = new THREE.Vector3();
  const issNadirDir = new THREE.Vector3();
  const issSideDir = new THREE.Vector3();
  const issBasis = new THREE.Matrix4();
  const issSunWorld = new THREE.Vector3();
  const issEarthWorld = new THREE.Vector3();
  const earthSunLocal = new THREE.Vector3(0.55, 0.34, 0.76).normalize();
  const earthNadirTmp = new THREE.Vector3();
  const sunTintColor = new THREE.Color(0xfff5de);
  const eclipseTintColor = new THREE.Color(0xff7433);
  let telescopeObject: string | null = null;
  let telescopeFovDeg = 68;

  /* ---------------- Gargantua — Interstellar raymarched black hole ---------------- */
  // Matches the Interstellar silhouette & palette: pure Kerr-asymmetric shadow,
  // blazing white-cream Doppler-beamed left crescent, sweeping dusty sandstone-amber
  // striated accretion disk, upper & lower gravitational-lensed arches, faint cool
  // lower-right scatter and lensed curved background star streaks — all in motion.
  let gargantuaMat!: THREE.ShaderMaterial;
  {
    const dir = skyPoint(GARGANTUA.az, GARGANTUA.el, 1);
    const toViewer = dir.clone().negate();
    const upPerp = UP.clone().addScaledVector(toViewer, -toViewer.y).normalize();
    const right = new THREE.Vector3().crossVectors(upPerp, toViewer).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, upPerp, toViewer);

    const group = new THREE.Group();
    group.name = GARGANTUA.name;
    group.position.copy(dir).multiplyScalar(GARGANTUA.dist);
    const pivot = new THREE.Group();
    group.add(pivot);
    const bh = new THREE.Group();
    bh.name = "gargantua-system";
    bh.quaternion.setFromRotationMatrix(basis);
    // Reference pose: tilted ~6.5° down-left / up-right, viewed ~9° above disk plane
    bh.rotateZ(0.115);
    bh.rotateX(0.158);
    pivot.add(bh);

    gargantuaMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      fog: false,
      toneMapped: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vCamLocal;
        void main(){
          vLocalPos = position;
          vec3 modelPos = vec3(modelMatrix[3]);
          vec3 d = cameraPosition - modelPos;
          vCamLocal = vec3(
            dot(modelMatrix[0].xyz, d),
            dot(modelMatrix[1].xyz, d),
            dot(modelMatrix[2].xyz, d)
          );
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vLocalPos;
        varying vec3 vCamLocal;

        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise2(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.5;
          for(int i = 0; i < 4; i++){
            v += a * noise2(p);
            p = p * 2.07 + vec2(13.1, 7.7);
            a *= 0.5;
          }
          return v;
        }

        // Seamless 360-deg swirling plasma filament color + density at disk point sp
        void evalDisk(vec3 sp, vec3 rayDir, out vec3 dCol, out float dDens){
          float r = length(sp.xz);
          float rIn = 2.68;
          float rOut = 21.5;
          if(r < rIn || r > rOut){ dCol = vec3(0.0); dDens = 0.0; return; }

          float ang = atan(sp.z, sp.x);
          // Keplerian orbital rate — inner rings whip fast, outer wings glide smoothly
          float omega = 1.95 / pow(max(r, 2.7), 1.18);
          float phi = ang - uTime * omega;
          vec2 sc = vec2(cos(phi), sin(phi));
          vec2 sc2 = vec2(cos(phi * 2.0 + r * 0.55), sin(phi * 2.0 + r * 0.55));

          // Multi-scale swept filament streaks (periodic in phi -> zero angular seam!)
          float turb = fbm(sc * (2.6 + r * 0.35) + vec2(r * 1.45, -uTime * 0.16));
          float wisps = fbm(sc2 * (3.2 + r * 0.25) + vec2(r * 2.6, turb * 1.6));
          float rings = 0.55 + 0.45 * sin(r * 6.4 + turb * 4.2 - uTime * 0.55);
          float fine = 0.65 + 0.35 * sin(r * 15.0 + wisps * 5.0);

          float radialFade = smoothstep(rIn, rIn + 0.55, r) * pow(1.0 - smoothstep(rIn + 0.5, rOut, r), 1.35);
          // Left side slightly fuller & more turbulent; right tapers into sleek wispy tail
          float heat = pow(clamp(1.0 - (r - rIn) / (rOut - rIn), 0.0, 1.0), 1.55);

          // Relativistic Doppler beaming: plasma orbits toward viewer on the left (-X)
          vec3 tanVel = normalize(vec3(sp.z, 0.0, -sp.x));
          float beta = 0.56 * sqrt(2.85 / max(r, 2.85));
          float vDot = dot(tanVel, -rayDir);
          float doppler = pow(clamp(1.0 / (1.0 - beta * vDot), 0.38, 2.45), 2.15);

          // Reference-image dusty sandstone / copper / white-cream palette
          vec3 outerUmber = vec3(0.36, 0.16, 0.08);
          vec3 midCopper = vec3(0.86, 0.51, 0.28);
          vec3 innerCream = vec3(0.99, 0.87, 0.72);
          vec3 whiteHot = vec3(1.0, 0.98, 0.94);

          vec3 col = mix(outerUmber, midCopper, smoothstep(0.05, 0.48, heat));
          col = mix(col, innerCream, smoothstep(0.45, 0.88, heat));
          col = mix(col, whiteHot, smoothstep(1.35, 3.6, doppler * (0.4 + heat)));

          float strand = clamp((0.35 + turb * 0.65) * (0.48 + wisps * 0.72) * rings * fine, 0.0, 1.5);
          dDens = radialFade * (0.35 + strand * 1.15);
          dCol = col * doppler * (0.55 + strand * 0.95);
        }

        void main(){
          vec3 pos = vLocalPos;
          vec3 rd0 = normalize(vLocalPos - vCamLocal);
          vec3 vel = rd0;

          float Rs = 1.62;
          vec3 accum = vec3(0.0);
          float trans = 1.0;
          bool captured = false;
          float minR = 99.0;

          for(int i = 0; i < 108; i++){
            float r2 = dot(pos, pos);
            float r = sqrt(r2);
            minR = min(minR, r);

            // Kerr prograde capture asymmetry (left side slightly steeper/flatter like Gargantua)
            float kerrEdge = Rs * (1.03 - 0.11 * clamp(-pos.x / max(r, 0.1), 0.0, 1.0));
            if(r < kerrEdge){
              captured = true;
              break;
            }
            if(r > 28.8) break;

            // Exact GR null geodesic curvature + subtle Kerr frame-dragging spin
            vec3 hvec = cross(pos, vel);
            float h2 = dot(hvec, hvec);
            vec3 acc = -1.5 * Rs * h2 * pos / (r2 * r2 * r);
            acc += cross(vec3(0.0, 1.0, 0.0), pos) * (0.28 * Rs * Rs / (r2 * r2));

            float dt = clamp(0.088 * r, 0.07, 0.88);
            if(abs(pos.y) < 1.3 && r > 2.4 && r < 22.0){
              dt = min(dt, max(0.048, abs(pos.y) * 0.42 + 0.036));
            }
            vel = normalize(vel + acc * dt);
            vec3 nextPos = pos + vel * dt;

            // Volumetric plasma slab + exact equatorial crossing so lensed rings stay razor-sharp
            float slabH = 0.14 + 0.026 * r;
            bool crossed = (pos.y * nextPos.y <= 0.0);
            if(abs(pos.y) < slabH || crossed){
              vec3 sp = crossed
                ? mix(pos, nextPos, abs(pos.y) / max(abs(pos.y) + abs(nextPos.y), 1e-4))
                : pos;
              float vProf = crossed ? 1.0 : exp(-pow(pos.y / (slabH * 0.6), 2.0));
              vec3 dc; float dd;
              evalDisk(sp, vel, dc, dd);
              float stepWeight = crossed ? 0.62 : dt * 1.15 * vProf;
              float absorb = clamp(dd * stepWeight, 0.0, 0.92);
              accum += trans * dc * absorb * 1.35;
              trans *= (1.0 - absorb * 0.88);
              if(trans < 0.02) break;
            }
            pos = nextPos;
          }

          // Subtle photon-ring & lower-right cool faint reflection glow
          if(!captured && minR < 5.6){
            float photon = exp(-pow((minR - 2.45) / 0.45, 2.0));
            float leftBoost = 0.55 + 0.95 * smoothstep(-2.0, -5.0, pos.x - vel.x);
            accum += trans * vec3(1.0, 0.92, 0.80) * photon * 0.28 * leftBoost;
          }
          // Faint cool steel-blue scatter tucked under lower-right arch (as in reference image)
          float coolMask = smoothstep(3.2, 5.5, minR) * (1.0 - smoothstep(6.5, 11.5, minR));
          accum += trans * vec3(0.24, 0.38, 0.68) * coolMask * 0.065 * smoothstep(-2.0, 4.0, vLocalPos.x) * smoothstep(1.0, -4.0, vLocalPos.y);

          // Gravitationally lensed faint background star streaks in the curved outer halo
          float bend = length(vel - rd0);
          float arc = 0.0;
          if(!captured && bend > 0.12 && bend < 1.1){
            vec2 sv = vec2(atan(vel.z, vel.x), vel.y) * vec2(18.0, 42.0) + vec2(uTime * 0.03, 0.0);
            float st = hash2(floor(sv));
            if(st > 0.986){
              float f = length(fract(sv) - 0.5);
              arc = smoothstep(0.45, 0.05, f) * smoothstep(0.12, 0.35, bend) * 0.65;
            }
          }
          accum += trans * vec3(0.95, 0.97, 1.0) * arc;

          if(captured){
            gl_FragColor = vec4(accum, 1.0);
          } else {
            float lum = max(accum.r, max(accum.g, accum.b));
            float a = clamp(1.0 - trans + lum * 0.9, 0.0, 1.0);
            if(a < 0.008) discard;
            gl_FragColor = vec4(accum, a);
          }
        }`,
    });

    const bhMesh = new THREE.Mesh(new THREE.SphereGeometry(28, 48, 32), gargantuaMat);
    bhMesh.name = "gargantua-raymarch";
    bh.add(bhMesh);

    const gGlow = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: haloTex, color: 0xd99b66, opacity: 0.28 }));
    gGlow.name = "gargantua-glow";
    gGlow.scale.set(44, 34, 1);
    bh.add(gGlow);

    root.add(group);
    bodies.set(GARGANTUA.name, { def: dummyDef(GARGANTUA.name), pivot, mesh: bhMesh, viewRadius: GARGANTUA.viewRadius });
  }



  // Aurora curtains (fresh implementation): twelve broad luminous sheets
  // beyond the planets, so the moon and planets always read in front.
  // Motion follows a real display: travelling waves ripple the lower
  // border, whole sheets sway slowly like drapes in a breeze, brightness
  // surges race along the arc, rays shimmer and drift sideways, and the
  // full display breathes over a minute or so — every layer decorrelated
  // by its own speed and phase so the sky never pulses in unison.
  // The shader is deliberately analytic — a few low-frequency sine products
  // with wide smoothstep/pow gradients and low-amplitude ray
  // detail. There is no hash noise, no edge erosion and no discard anywhere,
  // and blending is purely additive, so a curtain can only ever add soft
  // coloured light over the sky: there is no mechanism left that could
  // print black patches, dotted arcs or dark strands into the night.
  // Colour follows a real display: bright green lower border, emerald body
  // decaying upward into violet/blue, faint red oxygen crown on top.
  const aurora = new THREE.Group();
  aurora.name = "moving aurora";
  const curtains: THREE.ShaderMaterial[] = [];
  const auroraLayers = [
    { center: -5, span: 300, baseEl: 20, amp1: 8, freq1: 4.2, amp2: 3.6, freq2: 9.0, width: 16, tint: 0x35f7a0, top: 0x6a5cff, strength: 0.62, speed: 0.30, phase: 0.0 },
    { center: 35, span: 220, baseEl: 30, amp1: 6, freq1: 5.6, amp2: 2.8, freq2: 12.0, width: 13, tint: 0x4ff2b0, top: 0x8a5cff, strength: 0.50, speed: 0.40, phase: 2.1 },
    { center: -55, span: 200, baseEl: 38, amp1: 8, freq1: 4.4, amp2: 3.4, freq2: 9.6, width: 12, tint: 0x66f7c0, top: 0xb36bff, strength: 0.42, speed: 0.26, phase: 4.0 },
    { center: 90, span: 180, baseEl: 26, amp1: 7, freq1: 5.0, amp2: 3.0, freq2: 10.8, width: 14, tint: 0x3df0c8, top: 0x5f8dff, strength: 0.44, speed: 0.34, phase: 1.2 },
    { center: -110, span: 190, baseEl: 33, amp1: 7, freq1: 4.8, amp2: 3.2, freq2: 10.2, width: 12, tint: 0x55ffb4, top: 0x7a6bff, strength: 0.40, speed: 0.38, phase: 2.8 },
    { center: 180, span: 230, baseEl: 24, amp1: 8, freq1: 4.0, amp2: 3.6, freq2: 8.6, width: 15, tint: 0x2fe6a8, top: 0x4f7dff, strength: 0.46, speed: 0.24, phase: 5.1 },
    { center: 10, span: 320, baseEl: 58, amp1: 4, freq1: 7.0, amp2: 1.8, freq2: 15.0, width: 10, tint: 0x8af5d0, top: 0xb080ff, strength: 0.26, speed: 0.50, phase: 3.7 },
    { center: 18, span: 260, baseEl: 16, amp1: 7, freq1: 5.2, amp2: 3.0, freq2: 11.0, width: 13, tint: 0x2fe88f, top: 0x5f6bff, strength: 0.55, speed: 0.36, phase: 1.6 },
    { center: -38, span: 280, baseEl: 47, amp1: 5, freq1: 6.4, amp2: 2.2, freq2: 14.0, width: 11, tint: 0x7df7d8, top: 0xa88aff, strength: 0.30, speed: 0.45, phase: 6.2 },
    { center: 150, span: 240, baseEl: 28, amp1: 8, freq1: 4.6, amp2: 3.4, freq2: 10.2, width: 14, tint: 0x3df0a8, top: 0x6a7dff, strength: 0.44, speed: 0.28, phase: 0.7 },
    { center: -165, span: 230, baseEl: 34, amp1: 7, freq1: 5.4, amp2: 3.0, freq2: 9.4, width: 12, tint: 0x55f2bc, top: 0x8a5cff, strength: 0.40, speed: 0.42, phase: 3.3 },
    { center: 68, span: 190, baseEl: 13, amp1: 6, freq1: 6.0, amp2: 2.6, freq2: 12.6, width: 10, tint: 0x9af7c8, top: 0xb36bff, strength: 0.34, speed: 0.52, phase: 5.6 },
  ];
  for (let layer = 0; layer < auroraLayers.length; layer++) {
    const config = auroraLayers[layer];
    const columns = 260;
    const rows = 20;
    const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
    const uvArr = new Float32Array((columns + 1) * (rows + 1) * 2);
    const indices: number[] = [];
    for (let col = 0; col <= columns; col++) {
      const u = col / columns;
      const az = config.center + (u - 0.5) * config.span + Math.sin(u * 9 + config.phase) * 2.2;
      const elCenter =
        config.baseEl +
        Math.sin(u * config.freq1 + config.phase) * config.amp1 +
        Math.sin(u * config.freq2 + config.phase * 1.7) * config.amp2;
      const radius = SKY_R + 10 + (layer % 4) * 3 + Math.sin(u * 5.5 + config.phase * 1.3) * 5;
      const halfWidth = config.width * (0.74 + 0.26 * Math.sin(u * 7 + config.phase));
      for (let row = 0; row <= rows; row++) {
        const v = (row / rows) * 2 - 1;
        const pt = skyPoint(az, elCenter + v * halfWidth, radius);
        const i = col * (rows + 1) + row;
        positions.set([pt.x, pt.y, pt.z], i * 3);
        uvArr.set([u, (v + 1) / 2], i * 2);
        if (col < columns && row < rows) {
          const a = i;
          const b = a + rows + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        time: { value: 0 }, speed: { value: config.speed * 1.35 }, phase: { value: config.phase }, strength: { value: config.strength },
        tint: { value: new THREE.Color(config.tint) }, topTint: { value: new THREE.Color(config.top) },
      },
      vertexShader: `varying vec2 vUv; uniform float time; uniform float speed; uniform float phase;
        void main() { vUv = uv; vec3 p = position; float at = time * speed + phase;
          vec3 ph = normalize(p);
          vec3 upv = vec3(0.0, 1.0, 0.0);
          // Tangent directions on the sky sphere: toward higher elevation,
          // and sideways along the azimuth. Displacing along these makes the
          // curtain visibly wave in the sky (pure radial motion would not).
          vec3 elevDir = normalize(upv - ph * dot(ph, upv) + vec3(0.00001));
          vec3 azDir = normalize(cross(upv, ph) + vec3(0.00001));
          float bottomW = 1.0 - uv.y;
          // Travelling waves run along the arc; the lower border ripples most.
          float elev = (sin(uv.x * 9.0 - at * 0.9 + sin(uv.x * 4.0 + at * 0.35) * 1.6) * 0.62
            + sin(uv.x * 17.0 + at * 0.55 + phase) * 0.38
            + sin(uv.x * 31.0 - at * 1.3) * 0.25) * (3.0 + 9.0 * bottomW);
          // Fast small scallops racing along the very edge of the border.
          elev += sin(uv.x * 80.0 - at * 3.4 + sin(uv.x * 9.0 + at * 1.1) * 2.2) * 3.0 * bottomW * bottomW;
          // Slow pendulum sway pivoting about mid-curtain (top leans against
          // the bottom swing), like a real drape twisting in the wind.
          float sway = sin(at * 0.22 + phase * 1.3) * 10.0 * (1.15 - uv.y * 1.5)
            + sin(uv.x * 6.0 - at * 0.7) * 5.0 * (0.4 + 0.6 * bottomW);
          p += elevDir * elev + azDir * sway;
          p += ph * sin(uv.x * 23.0 - at * 0.8 + uv.y * 4.0) * 1.2;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec2 vUv; uniform float time; uniform float speed; uniform float phase; uniform float strength; uniform vec3 tint; uniform vec3 topTint;
        void main() {
          float t = time * speed + phase;
          float u = vUv.x;
          float v = vUv.y;
          // Active/inactive patches along the arc: two slow sines, floored
          // well above zero so a curtain never vanishes over a whole sector.
          float activity = 0.62 + 0.38 * sin(u * 9.0 + phase * 1.7 + sin(u * 3.0 + t * 0.11) * 1.5);
          // Travelling folds racing along the curtain.
          float folds = 0.78 + 0.22 * sin(u * 14.0 - t * 0.9 + sin(u * 5.0 + t * 0.35) * 2.0);
          // Brightness surges sweeping along the arc, like a substorm pulse.
          float surge = 0.72 + 0.5 * pow(0.5 + 0.5 * sin(u * 5.0 - t * 1.25 + sin(u * 2.0 - t * 0.3) * 1.8), 2.0);
          // The whole display slowly breathes in and out over a minute or so.
          float breathe = 0.84 + 0.3 * sin(t * 0.11 + phase * 2.7) * sin(t * 0.043 - phase);
          // Vertical rays at two scales (broad fold-rays + fine striations)
          // that drift sideways and shimmer. Their phase includes the height
          // coordinate, so the rays lean and twist as the curtain folds —
          // the signature look of a real display. Amplitudes stay small
          // enough that minification averages them into a smooth glow.
          float raySlant = v * (1.5 + 0.8 * sin(u * 3.0 - t * 0.23));
          float raysBroad = 0.87 + 0.13 * sin(u * 46.0 - t * 1.7 + raySlant * 3.0 + sin(u * 11.0 - t * 1.0) * 2.0);
          float raysFine = 0.95 + 0.05 * sin(u * 150.0 - t * 3.4 + raySlant * 7.0 + sin(u * 23.0 + t * 1.5) * 2.2);
          float rays = raysBroad * raysFine;
          // Diffuse pulsating patches drifting slowly upward along the sheet.
          float puls = pow(0.5 + 0.5 * sin(u * 7.0 - t * 0.8 + sin(v * 2.5 - t * 0.5) * 1.6 + sin(u * 3.0 + t * 0.25) * 1.2), 2.0);
          // Vertical profile: bright lower border into a luminous body that
          // decays upward. The whole profile is warped by a travelling edge
          // wave, so the luminous lower border itself scallops and undulates
          // instead of sitting on one perfectly straight line. Wide
          // smoothsteps only — no eroded or cut edges.
          float edgeW = sin(u * 24.0 - t * 2.0 + sin(u * 9.0 + t * 0.9) * 1.8) * 0.05
            + sin(u * 61.0 + t * 3.2) * 0.018;
          float vv = clamp(v + edgeW * (1.0 - v), 0.0, 1.0);
          float vert = smoothstep(0.02, 0.16, vv)
            * (0.55 + 0.65 * exp(-vv * 3.4))
            * (1.0 - smoothstep(0.55, 1.0, vv));
          float ends = smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.93, 1.0, u));
          float alpha = strength * activity * folds * surge * breathe * rays * vert * ends * (0.82 + 0.36 * puls);
          vec3 col = mix(tint, topTint, smoothstep(0.15, 0.85, vv));
          // Violet N2 fringe right at the lower edge, below the green border.
          col += vec3(0.32, 0.07, 0.24) * (1.0 - smoothstep(0.0, 0.10, vv)) * 0.55;
          // Red oxygen crown on top, strongest where the display surges.
          col += vec3(0.34, 0.05, 0.11) * smoothstep(0.55, 1.0, vv) * 0.5 * (0.45 + 0.75 * surge);
          col *= 1.15 - 0.35 * vv;
          gl_FragColor = vec4(col, alpha);
        }`,
    });
    curtains.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "aurora ribbon";
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    aurora.add(mesh);
  }
  root.add(aurora);

  const dot = radialTex(64, [[0, "white"], [0.3, "rgba(230,240,255,0.6)"], [1, "rgba(230,240,255,0)"]]);
  const field = makeRng(288);
  for (const [count, size] of [[4600, 1.05], [950, 1.65], [170, 2.5], [28, 3.6]]) {
    const xyz = new Float32Array(count * 3), rgb = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const az = field() * TAU, altitude = 0.035 + 0.965 * field();
      const horizontal = Math.sqrt(1 - altitude * altitude);
      xyz.set([Math.cos(az) * horizontal * 300, altitude * 300, Math.sin(az) * horizontal * 300], i * 3);
      const v = (0.42 + field() * 0.58) * Math.min(1, altitude * 4);
      const warm = field() > 0.76;
      rgb.set([v * (warm ? 1 : 0.88), v * 0.93, v * (warm ? 0.79 : 1)], i * 3);
    }
    const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(xyz, 3)).setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ ...glow, map: dot, size, sizeAttenuation: false, vertexColors: true }));
    stars.name = "star field";
    root.add(stars);
  }

  const satellites = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map: dot }));
    sprite.name = "satellite";
    sprite.scale.set(2.2, 2.2, 1);
    const az = (i / 7) * TAU + 0.6, el = 0.65 + (i % 4) * 0.28;
    const start = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const tangent = new THREE.Vector3().crossVectors(start, new THREE.Vector3(0.3, 0.9, -0.2)).normalize();
    root.add(sprite);
    return { sprite, start, tangent, phase: i * 2.1, speed: 0.011 + i * 0.003 };
  });

  const streak = streakTex();
  const meteorGeo = new THREE.PlaneGeometry(54, 0.55);
  const meteors = Array.from({ length: 16 }, () => {
    const mesh = new THREE.Mesh(meteorGeo, new THREE.MeshBasicMaterial({ ...glow, map: streak, opacity: 0 }));
    mesh.visible = false;
    mesh.name = "shooting star";
    root.add(mesh);
    return { mesh, start: new THREE.Vector3(), tangent: new THREE.Vector3(), age: 0, life: 1, speed: 0.5 };
  });
  const pos = new THREE.Vector3(), travel = new THREE.Vector3();
  const inv = new THREE.Quaternion();
  const launch = () => {
    const m = meteors.find(({ mesh }) => !mesh.visible);
    if (!m) return;
    const az = rnd() * TAU, el = 0.4 + rnd() * 0.85;
    m.start.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    m.tangent.crossVectors(m.start, travel.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize();
    m.age = 0; m.life = 1.1 + rnd() * 1.1; m.speed = 0.55 + rnd() * 0.45;
    m.mesh.scale.set(0.75 + rnd() * 0.75, 1, 1);
    m.mesh.visible = true;
  };

  const count = 260;
  const bases: [number, number, number][] = [];
  const fireflyZones = [
    { n: 150, x: [-8.4, 2.2], y: [0.45, 2.5], z: [2.2, 12.8] },
    { n: 65, x: [-5.8, 5.8], y: [F2 + 0.45, F2 + 2.4], z: [-4.2, 0.8] },
    { n: 45, x: [-11, 10], y: [0.5, 2.4], z: [17, 31] },
  ];
  for (const zone of fireflyZones) {
    for (let i = 0; i < zone.n; i++) {
      bases.push([
        zone.x[0] + rnd() * (zone.x[1] - zone.x[0]),
        zone.y[0] + rnd() * (zone.y[1] - zone.y[0]),
        zone.z[0] + rnd() * (zone.z[1] - zone.z[0]),
      ]);
    }
  }
  const coords = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const fireflyGeo = new THREE.BufferGeometry().setAttribute("position", coords).setAttribute("color", colors);
  const flies = new THREE.Points(fireflyGeo, new THREE.PointsMaterial({ ...glow, map: fireflyTex(), vertexColors: true, size: 0.11, opacity: 0.92 }));
  flies.name = "garden fireflies";
  flies.frustumCulled = false;
  root.add(flies);

  let nextMeteor = 1.2, clock = 0;
  ctx.anim.push({
    update(t, dt) {
      root.visible = ctx.isNight?.() ?? false;
      if (!root.visible) return;
      clock += dt;
      curtains.forEach((mat, i) => { mat.uniforms.time.value = clock + i * 3.4; });
      bodies.forEach((b) => { if (b.def.spin !== 0) b.mesh.rotation.y += dt * b.def.spin; });
      // Galaxies: real-life differential galactic orbital swirl + 3D orbiting star clusters
      for (const ga of galaxyAnim) {
        ga.mat.uniforms.uTime.value = clock;
        if (ga.solidSpin !== 0) ga.tilt.rotateZ(dt * ga.solidSpin);
        if (ga.starPos) {
          for (let i = 0; i < ga.starData.length; i++) {
            const sd = ga.starData[i];
            sd.ang += dt * sd.omega;
            ga.starPos.setXYZ(i, Math.cos(sd.ang) * sd.rad, Math.sin(sd.ang) * sd.rad, sd.yOff);
          }
          ga.starPos.needsUpdate = true;
        }
      }
      // Earth: one slow real-time rotation (~3 min per turn at sky scale) + synchronized LEO ISS orbit!
      if (earthSpin) earthSpin.rotation.y += dt * 0.05;
      if (earthIssOrbitPivot && earthIssCraft) {
        // Real ISS circles Earth ~15.5× per day — smoothly scaled so you watch it glide around Earth in ~36 s
        earthIssOrbitPivot.rotation.y = clock * 0.175 + 0.8;
        earthIssCraft.root.getWorldPosition(earthNadirTmp);
        earthNadirTmp.sub(earthSpin!.getWorldPosition(issEarthWorld)).negate().normalize();
        earthIssCraft.setSunAndEclipse(earthSunLocal, earthNadirTmp, 0);
      }

      // Live Sky-Passing International Space Station (naked-eye mag -3.8 glide + 3D telescope tracking)
      {
        // A real ISS pass lasts roughly 5-6 minutes and appears to accelerate
        // overhead, then decelerate toward the horizon.
        const PASS_PERIOD = 330;
        const cycle = ((clock / PASS_PERIOD) + 0.16) % 1;
        const u = cycle * cycle * (3 - 2 * cycle) * 0.68 + 0.16;
        issPassPos(u, issGroup.position);
        issPassPos(Math.min(1, u + 0.004), issAhead);

        // True right-handed LVLH (Local Vertical Local Horizontal) orbital attitude:
        // +Z forward along orbital velocity, -Y nadir pointing straight down toward Earth (origin), +X starboard!
        issVelDir.subVectors(issAhead, issGroup.position).normalize();
        issNadirDir.copy(issGroup.position).negate().normalize(); // toward Earth center
        const zenith = issNadirDir.clone().negate();
        issSideDir.crossVectors(zenith, issVelDir).normalize();
        issVelDir.crossVectors(issSideDir, zenith).normalize();
        // Slight scenic pitch/roll so all 8 gleaming copper-gold solar wings & pressurized modules catch the eye cleanly
        issBasis.makeBasis(issSideDir, zenith, issVelDir);
        issAttitude.quaternion.setFromRotationMatrix(issBasis);
        issAttitude.rotateX(0.28);

        // Solar Alpha Rotary Joints track the sun, with independent beta gimbal bias.
        issSunWorld.set(-0.55, 0.58, 0.6).normalize();
        const wingAngle = 0.18 + 0.3 * Math.sin(clock * 0.11) + Math.sin(u * Math.PI) * 0.12;
        skyIss.solarWings.forEach((w, i) => { w.rotation.x = wingAngle + (i % 2 ? 0.06 : -0.06); });

        // Subtle flashing forward Harmony orbital docking strobe
        if (skyIss.beaconSprite) {
          const blink = Math.pow(Math.max(0, Math.sin(clock * 4.2)), 8);
          (skyIss.beaconSprite.material as THREE.SpriteMaterial).opacity = 0.2 + 0.8 * blink;
        }

        // Authentic Earth-shadow eclipse glow near eastern horizon (u > 0.86) and sunrise emergence (u < 0.06)
        const viewingIss = telescopeObject === "iss";
        skyIss.root.visible=viewingIss;
        if(earthIssCraft)earthIssCraft.root.visible=telescopeObject==='earth'; if(earthOrbitLine)earthOrbitLine.visible=telescopeObject==='earth';
        const edgeEclipse = Math.max(
          1 - THREE.MathUtils.smoothstep(u, 0.0, 0.07),
          THREE.MathUtils.smoothstep(u, 0.86, 0.99),
        );
        const eclipse = viewingIss ? edgeEclipse * 0.22 : edgeEclipse;

        // Orbital sunlit direction + Earthshine from below
        issEarthWorld.copy(issGroup.position).negate().normalize();
        skyIss.setSunAndEclipse(issSunWorld, issEarthWorld, eclipse);

        // Naked-eye brilliance halo: dazzling mag -3.8 star-glint when viewing with naked eye,
        // smoothly stepping back to zero when zooming through the telescope so hardware reads razor-sharp!
        const scopeDim = THREE.MathUtils.smoothstep(telescopeFovDeg, 6.5, 24.0);
        const horizonFade = THREE.MathUtils.smoothstep(u, 0.0, 0.03) * (1 - THREE.MathUtils.smoothstep(u, 0.96, 1.0));
        issHaloMat.color.copy(sunTintColor).lerp(eclipseTintColor, eclipse);
        // Apparent magnitude rises toward culmination; a real pass also glints
        // slowly as the large solar arrays change phase angle to the observer.
        const culmination = Math.pow(Math.sin(u * Math.PI), 0.55);
        const phaseGlint = 0.88 + 0.12 * Math.sin(clock * 0.37 + 1.2);
        issHaloMat.opacity = (0.36 + culmination * 0.6) * (1 - eclipse * 0.78) * scopeDim * horizonFade * phaseGlint;
        issHalo.visible = issHaloMat.opacity > 0.015;
        const pulse = 1.0 + Math.sin(clock * 2.2) * 0.035;
        issHalo.scale.setScalar((10.5 + culmination * 6 - eclipse * 4.0) * pulse);

        // Faint orbital arc trailing the ISS — visible with the naked eye AND
        // in the telescope tracking view, streaming behind the craft like a wake.
        {
          const trailN = Math.min(ISS_TRAIL_N, 2 + Math.floor(u / 0.0035));
          for (let i = 0; i < trailN; i++) {
            issPassPos(Math.max(0, u - i * 0.0035), issAhead);
            issTrailArr.set([issAhead.x, issAhead.y, issAhead.z], i * 3);
            const fade = Math.pow(1 - i / ISS_TRAIL_N, 1.6) * horizonFade;
            issTrailCol.set([fade, fade * 0.96, fade * 0.88], i * 3);
          }
          issTrailGeo.setDrawRange(0, trailN);
          issTrailPosAttr.needsUpdate = true;
          issTrailColAttr.needsUpdate = true;
          issTrail.visible = trailN > 1;
          issTrailMat.opacity = viewingIss ? 0.55 : 0.32;
        }
      }

      // Gargantua: real-time Keplerian accretion plasma swirl + lensed star drift
      gargantuaMat.uniforms.uTime.value = clock;
      nextMeteor -= dt;
      if (nextMeteor <= 0) {
        const shower = rnd() < 0.28 ? 3 : rnd() < 0.68 ? 2 : 1;
        for (let i = 0; i < shower; i++) launch();
        nextMeteor = 1.4 + rnd() * 3.8;
      }
      for (const m of meteors) {
        if (!m.mesh.visible) continue;
        m.age += dt;
        if (m.age >= m.life) { m.mesh.visible = false; continue; }
        const a = m.age * m.speed;
        pos.copy(m.start).multiplyScalar(Math.cos(a)).addScaledVector(m.tangent, Math.sin(a));
        travel.copy(m.start).multiplyScalar(-Math.sin(a)).addScaledVector(m.tangent, Math.cos(a));
        m.mesh.position.copy(pos).multiplyScalar(SKY_R);
        m.mesh.lookAt(0, 0, 0);
        travel.applyQuaternion(inv.copy(m.mesh.quaternion).invert());
        m.mesh.rotateZ(Math.atan2(travel.y, travel.x));
        m.mesh.material.opacity = 0.95 * Math.sin(Math.PI * m.age / m.life);
      }
      for (const s of satellites) {
        const a = s.speed * clock + s.phase;
        s.sprite.position.copy(s.start).multiplyScalar(Math.cos(a)).addScaledVector(s.tangent, Math.sin(a)).multiplyScalar(SKY_R * 0.98);
        s.sprite.visible = s.sprite.position.y > 5;
        s.sprite.material.opacity = Math.max(0.15, 0.55 + 0.45 * Math.sin(t * 2.4 + s.phase * 3));
      }
      bases.forEach(([x, y, z], i) => {
        coords.setXYZ(
          i,
          x + Math.sin(t * 0.43 + i * 1.71) * 0.85 + Math.sin(t * 0.17 + i) * 0.25,
          y + Math.sin(t * 1.27 + i * 2.3) * 0.28,
          z + Math.cos(t * 0.39 + i * 2.13) * 0.8 + Math.cos(t * 0.19 + i * 0.7) * 0.22,
        );
        const blink = Math.max(0, Math.sin(t * (1.1 + (i % 7) * 0.13) + i * 2.39)) ** 6;
        const pulse = 0.05 + 0.95 * blink;
        if (i % 5 === 0) colors.setXYZ(i, pulse, pulse * 0.78, pulse * 0.35);
        else colors.setXYZ(i, pulse * 0.82, pulse * 0.98, pulse * 0.45);
      });
      coords.needsUpdate = colors.needsUpdate = true;
    },
  });
  const axisUp = new THREE.Vector3();
  const axisRight = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  return {
    rotateBody(name, yaw, pitch, camera) {
      const body = bodies.get(name);
      if (!body) return;
      axisUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      axisRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      body.pivot.quaternion.premultiply(turn.setFromAxisAngle(axisUp, yaw));
      body.pivot.quaternion.premultiply(turn.setFromAxisAngle(axisRight, pitch));
      body.pivot.quaternion.normalize();
    },
    resetBody(name) {
      bodies.get(name)?.pivot.quaternion.identity();
    },
    viewRadius(name) {
      return bodies.get(name)?.viewRadius ?? 8;
    },
    setTelescopeView(activeObject, fovDeg) {
      telescopeObject = activeObject;
      telescopeFovDeg = fovDeg;
    },
  };
}
