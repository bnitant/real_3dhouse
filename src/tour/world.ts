import * as THREE from "three";
import { CollisionWorld } from "./core";
import type { Ctx, SoundHooks, SwingRide, TelescopeRig } from "./context";
import { clamp, createMaterials, damp, textures } from "./lib";
import { buildShell } from "./shell";
import { buildGroundFloor } from "./roomsGround";
import { buildFirstFloor } from "./roomsUpper";
import { buildSite, type PoolController } from "./site";
import { buildLuxury } from "./luxury";
import { buildNightSky, type NightSky } from "./nightSky";
import { buildSkyBirds } from "./skyBirds";
import { buildSkyClouds } from "./skyClouds";
import { buildWeather, type Weather } from "./weather";
import { buildGardenBirds } from "./birds";
import { buildStreetLife } from "./life";
import { buildAirplanes, type AirplanesController } from "./airplanes";
import { buildEverywhereBotany } from "./everywhere";
import { flushBushSystem, resetBushSystem } from "./bushSystem";
import { optimizeStaticScene } from "./optimizeScene";
import { collectSolids, ViewCuller } from "./visibility";
import { bakeSceneLighting } from "./rayLighting";
import { lowPowerShading } from "./lowPower";
import { buildBeach, type BeachController } from "./beach";
import {
  buildRealismEverywhere,
  resetRealismRegistry,
  updateRealismSunDir,
} from "./realism";
import { GlobalIllumination, configureSoftShadows } from "./globalIllumination";
import { buildCoveLighting } from "./coveLighting";
import { inCoast, coastalDomain, COAST } from "./coastLayout";

export type DayMode = "day" | "afternoon" | "night";

/** Live, user-adjustable atmosphere multipliers. */
export interface Adjust {
  sun: number;
  lamps: number;
  exposure: number;
  haze: number;
}

export const DEFAULT_ADJUST: Adjust = {
  sun: 1,
  lamps: 1,
  exposure: 1,
  haze: 1,
};

interface Preset {
  key: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rim: number;
  rimIntensity: number;
  bounce: number;
  bounceIntensity: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  exposure: number;
  env: number;
  lamps: number;
  sign: number;
}

const PRESETS: Record<DayMode, Preset> = {
  day: {
    // Sunrise: a big low sun in the east-south-east, long shadows and fresh air.
    key: 0xffd9a8,
    keyIntensity: 3.35,
    keyPos: [24, 6.5, 11],
    hemiSky: 0xbcd8f5,
    hemiGround: 0x8d7b65,
    hemiIntensity: 0.82,
    rim: 0xcfe2ff,
    rimIntensity: 0.3,
    bounce: 0xffe4bd,
    bounceIntensity: 0.32,
    fog: 0xdfe3d3,
    fogNear: 70,
    fogFar: 178,
    exposure: 1.02,
    env: 0.58,
    lamps: 0.55,
    sign: 0.18,
  },
  afternoon: {
    // Golden hour: a big low sun setting west-north-west, warm haze everywhere.
    key: 0xff9a4d,
    keyIntensity: 3.3,
    keyPos: [-25, 5.5, -8],
    hemiSky: 0x9db4d8,
    hemiGround: 0x7a6248,
    hemiIntensity: 0.72,
    rim: 0x8fb0e8,
    rimIntensity: 0.28,
    bounce: 0xffc98f,
    bounceIntensity: 0.26,
    fog: 0xe8b98a,
    fogNear: 48,
    fogFar: 138,
    exposure: 1.08,
    env: 0.42,
    lamps: 1.0,
    sign: 0.45,
  },
  night: {
    // Moonlight plus warm concealed-cove interior glow: never a black view.
    // The sky/environment fill drops hard at night (it used to light interiors
    // with flat daylight-blue PMREM at 0.62); the practical lamps carry the
    // rooms instead, which is what reads as "ambient lighting" at night.
    key: 0xb9ceff,
    keyIntensity: 1.15,
    keyPos: [16, 28, -14],
    hemiSky: 0x425c85,
    hemiGround: 0x363033,
    hemiIntensity: 0.58,
    rim: 0x7e9bd0,
    rimIntensity: 0.42,
    bounce: 0xffc894,
    bounceIntensity: 0.18,
    fog: 0x1b273b,
    fogNear: 58,
    fogFar: 172,
    exposure: 1.22,
    env: 0.22,
    lamps: 1.85,
    sign: 1.35,
  },
};

export interface BuiltWorld {
  scene: THREE.Scene;
  ctx: Ctx;
  world: CollisionWorld;
  swings: SwingRide[];
  telescopes: TelescopeRig[];
  update(t: number, dt: number, px: number, py: number, pz: number): void;
  setQuality(high: boolean): void;
  limitShading(): void;
  setRayTracing(on: boolean): void;
  getDiagnostics(): { hidden: number; rayCacheReady: boolean };
  dispose(): void;
  setRain(on: boolean): void;
  getRain(): boolean;
  setSnow(on: boolean): void;
  getSnow(): boolean;
  setRealism(on: boolean): void;
  getRealism(): boolean;
  setOcclusionView(camera: THREE.Camera): void;
  /** Settled-snow interaction: depth, tracks, snowballs and snowmen. */
  snow: Pick<
    Weather,
    "snowDepth" | "snowAt" | "setOnFoot" | "throwSnowball" | "buildSnowman"
  >;
  /** Moon, planets, deep-sky & live ISS, for the telescope. */
  sky: NightSky;
  /** Overhead commercial airplanes & spatial Doppler audio telemetry. */
  airplanes: AirplanesController;
  /** Interactive sand, ocean, footprints, castles and beach seating. */
  beach: BeachController;
  /** Clubhouse pool: swim bounds + stroke splash rings. */
  pool: PoolController;
  setTimeOfDay(mode: DayMode): void;
  getTimeOfDay(): DayMode;
  setAdjust(a: Partial<Adjust>): void;
  getAdjust(): Adjust;
  setSoundHooks(s: SoundHooks | undefined): void;
  /** Live sun / moon state for volumetric lighting. */
  getSunState(): SunState;
}

export interface SunState {
  /** Unit vector pointing toward the sun (or moon at night). */
  dir: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  /** 0 day … 1 night, eased across the time-of-day cross-fade. */
  night: number;
  hazeColor: THREE.Color;
  haze: number;
  light: THREE.DirectionalLight;
}

const MODES: DayMode[] = ["day", "afternoon", "night"];

/**
 * Assembles the residence, its landscape and the surrounding society, then lights
 * it for one of three times of day. Every preset cross-fades: the sky dome blends
 * between two equirectangular maps while the key light, fill, fog, exposure and
 * every lamp in the house ease to their new values.
 */
export function buildWorld(
  renderer: THREE.WebGLRenderer,
  software = false,
): BuiltWorld {
  resetRealismRegistry();
  resetBushSystem();
  const scene = new THREE.Scene();
  const ctx: Ctx = {
    world: new CollisionWorld(),
    mats: createMaterials(),
    anim: [],
    swings: [],
    telescopes: [],
    root: new THREE.Group(),
  };
  ctx.root.name = "Diku – the courtyard house";
  scene.add(ctx.root);
  const globalIllumination = new GlobalIllumination(scene);
  let detailed = false;
  ctx.highFidelity = () => detailed;

  /* ---------------------------- sky & environment ---------------------------- */
  const skies = {} as Record<DayMode, THREE.Texture>;
  const envs = {} as Record<DayMode, THREE.Texture>;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  for (const m of MODES) {
    const tex = textures.skyFor(m, PRESETS[m].keyPos);
    // Match the two longitude edges of the hand-painted cloud panorama.
    const canvas = tex.image as HTMLCanvasElement,
      painter = canvas.getContext("2d")!;
    const band = Math.floor(canvas.width * 0.045),
      l = painter.getImageData(0, 0, band, canvas.height),
      r = painter.getImageData(canvas.width - band, 0, band, canvas.height);
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < band; x++) {
        const i = (y * band + x) * 4,
          j = (y * band + band - 1 - x) * 4,
          t = (1 - THREE.MathUtils.smoothstep(x, 0, band)) * 0.5;
        for (let k = 0; k < 3; k++) {
          const a = l.data[i + k],
            b = r.data[j + k];
          l.data[i + k] = a + (b - a) * t;
          r.data[j + k] = b + (a - b) * t;
        }
      }
    painter.putImageData(l, 0, 0);
    painter.putImageData(r, canvas.width - band, 0);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    skies[m] = tex;
    // Glossy surfaces need a filtered environment, not a second full-size sky.
    const thumb = document.createElement("canvas");
    thumb.width = 512;
    thumb.height = 256;
    thumb
      .getContext("2d")!
      .drawImage(tex.image as HTMLCanvasElement, 0, 0, 512, 256);
    const env = new THREE.CanvasTexture(thumb);
    env.colorSpace = THREE.SRGBColorSpace;
    envs[m] = pmrem.fromEquirectangular(env).texture;
    env.dispose();
  }
  pmrem.dispose();

  // Two nested dome shells let one sky dissolve into the next.
  const domeGeo = new THREE.SphereGeometry(320, 40, 24);
  const mkDome = (map: THREE.Texture, radius: number, order: number) => {
    const mat = new THREE.MeshBasicMaterial({
      map,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      transparent: true,
    });
    const mesh = new THREE.Mesh(domeGeo, mat);
    mesh.scale.setScalar(radius / 320);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, mat };
  };
  let mode: DayMode = "afternoon";
  ctx.isNight = () => mode === "night";
  ctx.dayMode = () => mode;

  const sky = buildNightSky(ctx, new THREE.Vector3(...PRESETS.night.keyPos));
  const weather = buildWeather(ctx, renderer);
  buildSkyBirds(ctx);
  buildSkyClouds(ctx);
  // Protect dynamic weather & night-sky meshes from static scene batching.
  for (const child of ctx.root.children) child.userData.noMerge = true;
  const base = mkDome(skies[mode], 320, -20);
  const fade = mkDome(skies[mode], 316, -19);
  fade.mat.opacity = 0;
  fade.mesh.visible = false;
  scene.environment = envs[mode];
  scene.fog = new THREE.Fog(
    PRESETS[mode].fog,
    PRESETS[mode].fogNear,
    PRESETS[mode].fogFar,
  );
  ctx.fogColor = () => (scene.fog as THREE.Fog).color;

  const shellStart = ctx.root.children.length;
  buildShell(ctx);
  for (let i = shellStart; i < ctx.root.children.length; i++) {
    ctx.root.children[i].traverse((o) => {
      o.userData.cullZone = "architecture";
    });
  }
  buildGroundFloor(ctx);
  buildFirstFloor(ctx);
  const pool = buildSite(ctx);
  buildLuxury(ctx);
  const coveLighting = buildCoveLighting(ctx);
  buildEverywhereBotany(ctx);
  flushBushSystem(ctx);
  const beach = buildBeach(ctx);
  const mountainSupport = ctx.world.terrainHeight;
  ctx.world.terrainExclusive = coastalDomain;
  ctx.world.terrainHeight = (x, z) => {
    const mountain = x < -19 ? mountainSupport?.(x, z) ?? null : null;
    const coastal = beach.supportHeight(x, z);
    if (inCoast(x, z)) {
      if (mountain !== null && mountain > COAST.waterLevel + .1) return Math.max(mountain, coastal ?? -Infinity);
      return coastal;
    }
    if (coastalDomain(x, z)) return null;
    if (coastal !== null) return coastal;
    return mountain;
  };
  ctx.root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m)
      for (const mat of Array.isArray(m) ? m : [m])
        if (mat.transparent && mat.side === THREE.DoubleSide)
          mat.forceSinglePass = true;
  });
  const solids = collectSolids(ctx.root);
  optimizeStaticScene(ctx);
  const realism = buildRealismEverywhere(ctx);
  buildGardenBirds(ctx);
  buildStreetLife(ctx);
  const airplanes = buildAirplanes(ctx);
  const occlusion = new ViewCuller(ctx.root, solids);
  const tracedLight = bakeSceneLighting(scene, solids);
  let cheap: ReturnType<typeof lowPowerShading> | undefined;
  let powerLimited = software,
    rayEnabled = true;
  const budgetShading = () => {
    if (powerLimited && !detailed) {
      cheap ??= lowPowerShading(scene);
      cheap.setEnabled(true);
    } else cheap?.setEnabled(false);
    renderer.shadowMap.enabled = !powerLimited || detailed;
  };

  /* -------------------------------- light rig -------------------------------- */
  const hemi = new THREE.HemisphereLight(0xc7daf0, 0x8d7b65, 0.78);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffd2a2, 3.05);
  const target = new THREE.Object3D();
  target.position.set(0.4, 1.2, -1.8);
  scene.add(target);
  key.target = target;
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 220;
  key.shadow.camera.left = -78;
  key.shadow.camera.right = 78;
  key.shadow.camera.top = 78;
  key.shadow.camera.bottom = -78;
  // The shadow camera spans ~156 m, so one texel is ~7.6 cm at 2048².
  // normalBias must exceed ~1.5 texels or grazing sun prints striped
  // shadow-acne lines across walls and floors — 0.045 was under one texel.
  key.shadow.bias = -0.00045;
  key.shadow.normalBias = 0.13;
  key.shadow.radius = 3.2;
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xbcd4f0, 0.32);
  rim.position.set(14, 10, -20);
  scene.add(rim);
  const bounce = new THREE.DirectionalLight(0xffdcb8, 0.2);
  bounce.position.set(4, 4, 12);
  scene.add(bounce);
  // One consistent soft-shadow policy for the sun, practicals and accent spots.
  configureSoftShadows(scene);

  // Every practical light and emissive sign in the model, with its authored value.
  const lamps: {
    light: THREE.PointLight;
    base: number;
    position: THREE.Vector3;
    score: number;
  }[] = [];
  const signs: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
  scene.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) {
      const l = o as THREE.PointLight;
      lamps.push({
        light: l,
        base: l.intensity,
        position: l.getWorldPosition(new THREE.Vector3()),
        score: 0,
      });
    }
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const sm = m as THREE.MeshStandardMaterial;
      if (
        sm &&
        sm.userData &&
        sm.userData.sign &&
        !signs.some((s) => s.mat === sm)
      ) {
        signs.push({ mat: sm, base: sm.emissiveIntensity ?? 1 });
      }
    }
  });

  /* ------------------------------- transition ------------------------------- */
  const cur = { ...PRESETS[mode] };
  const curKey = new THREE.Color(cur.key);
  const curHemiS = new THREE.Color(cur.hemiSky);
  const curHemiG = new THREE.Color(cur.hemiGround);
  const curRim = new THREE.Color(cur.rim);
  const curBounce = new THREE.Color(cur.bounce);
  const curFog = new THREE.Color(cur.fog);
  const curPos = new THREE.Vector3(...cur.keyPos);
  const giSunDirection = new THREE.Vector3();
  const tmp = new THREE.Color();
  const tmpV = new THREE.Vector3();
  let adjust: Adjust = { ...DEFAULT_ADJUST };
  let blend = 1;
  let envSwapped = true;

  const apply = () => {
    const p = PRESETS[mode];
    coveLighting.setMode(mode);
    key.color.copy(curKey);
    key.intensity = cur.keyIntensity * adjust.sun;
    key.position
      .copy(curPos)
      .normalize()
      .multiplyScalar(120)
      .add(target.position);
    hemi.color.copy(curHemiS);
    hemi.groundColor.copy(curHemiG);
    hemi.intensity = cur.hemiIntensity;
    rim.color.copy(curRim);
    rim.intensity = cur.rimIntensity;
    bounce.color.copy(curBounce);
    bounce.intensity = cur.bounceIntensity;
    const fog = scene.fog as THREE.Fog;
    const wet = weather.getRain();
    fog.color.copy(curFog);
    // haze 0 = crystal clear, 2 = heavy; rain also tightens visibility and dims the key.
    fog.near = (cur.fogNear / Math.max(0.35, adjust.haze)) * (wet ? 0.72 : 1);
    fog.far = (cur.fogFar / Math.max(0.35, adjust.haze)) * (wet ? 0.68 : 1);
    key.intensity *= wet ? 0.78 : 1;
    renderer.toneMappingExposure =
      cur.exposure * adjust.exposure * (wet ? 0.94 : 1);
    scene.environmentIntensity = cur.env;
    const lampScale = cur.lamps * adjust.lamps;
    for (const l of lamps) l.light.intensity = l.base * lampScale;
    for (const s of signs) s.mat.emissiveIntensity = s.base * cur.sign;
    updateRealismSunDir(curPos);
    giSunDirection.copy(curPos).sub(target.position).normalize();
    globalIllumination.setTarget({
      sky: curHemiS,
      ground: curHemiG,
      sun: curKey,
      sunDirection: giSunDirection,
      intensity: (0.11 + cur.env * 0.18) * (wet ? 0.84 : 1),
    });
    void p;
  };
  apply();
  let settling = false;

  const setTimeOfDay = (next: DayMode) => {
    if (next === mode) return;
    coveLighting.setMode(next);
    // land the previous cross-fade before starting a new one
    base.mat.map = skies[mode];
    base.mat.needsUpdate = true;
    fade.mat.map = skies[next];
    fade.mat.opacity = 0;
    fade.mesh.visible = true;
    mode = next;
    blend = 0;
    envSwapped = false;
    settling = true;
  };

  const anim = ctx.anim;
  let lightClock = 1;
  const eye = new THREE.Vector3();
  let nightBlend = (mode as DayMode) === "night" ? 1 : 0;
  const sunState: SunState = {
    dir: new THREE.Vector3(0, 1, 0),
    color: new THREE.Color(),
    intensity: 1,
    night: nightBlend,
    hazeColor: new THREE.Color(),
    haze: 1,
    light: key,
  };
  const update = (
    t: number,
    dt: number,
    px: number,
    py: number,
    pz: number,
  ) => {
    nightBlend = damp(nightBlend, mode === "night" ? 1 : 0, 2.2, dt);
    for (let i = 0; i < anim.length; i++) anim[i].update(t, dt, px, py, pz);
    globalIllumination.update(dt);
    tracedLight.update(mode, dt, adjust.sun * (weather.getRain() ? 0.78 : 1));
    cheap?.update(
      curKey,
      curHemiS,
      curPos,
      cur.keyIntensity * adjust.sun,
      mode,
      rayEnabled,
      tracedLight.ready,
    );

    // Fixtures keep their luminous surfaces; only nearby lamps need fragment-lighting slots.
    lightClock += dt;
    if (lightClock >= 0.22) {
      lightClock = 0;
      if (px > 1e5) eye.set(3, 2.72, 14.94);
      else eye.set(px, py + 1.35, pz);
      for (const l of lamps) {
        const d2 = eye.distanceToSquared(l.position);
        l.score =
          (l.base * Math.max(0.002, 1 - d2 / (l.light.distance + 4) ** 2)) /
          (1 + d2);
      }
      lamps.sort((a, b) => b.score - a.score);
      // Keep the number of visible practical lights constant. Changing shader
      // light counts while moving otherwise forces expensive recompilation.
      lamps.forEach((l, i) => { l.light.visible = i < (detailed ? 6 : 3); });
    }

    if (settling || blend < 1) {
      const p = PRESETS[mode];
      const k = 3.2;
      cur.keyIntensity = damp(cur.keyIntensity, p.keyIntensity, k, dt);
      cur.hemiIntensity = damp(cur.hemiIntensity, p.hemiIntensity, k, dt);
      cur.rimIntensity = damp(cur.rimIntensity, p.rimIntensity, k, dt);
      cur.bounceIntensity = damp(cur.bounceIntensity, p.bounceIntensity, k, dt);
      cur.fogNear = damp(cur.fogNear, p.fogNear, k, dt);
      cur.fogFar = damp(cur.fogFar, p.fogFar, k, dt);
      cur.exposure = damp(cur.exposure, p.exposure, k, dt);
      cur.env = damp(cur.env, p.env, k, dt);
      cur.lamps = damp(cur.lamps, p.lamps, k, dt);
      cur.sign = damp(cur.sign, p.sign, k, dt);
      const cl = 1 - Math.exp(-k * dt);
      curKey.lerp(tmp.setHex(p.key), cl);
      curHemiS.lerp(tmp.setHex(p.hemiSky), cl);
      curHemiG.lerp(tmp.setHex(p.hemiGround), cl);
      curRim.lerp(tmp.setHex(p.rim), cl);
      curBounce.lerp(tmp.setHex(p.bounce), cl);
      curFog.lerp(tmp.setHex(p.fog), cl);
      curPos.lerp(tmpV.set(...p.keyPos), cl);
      apply();
      if (
        blend >= 1 &&
        Math.abs(cur.keyIntensity - p.keyIntensity) < 0.002 &&
        curPos.distanceTo(tmpV) < 0.02
      ) {
        settling = false;
        renderer.shadowMap.needsUpdate = true;
      }
    }

    if (blend < 1) {
      blend = Math.min(1, blend + dt / 1.15);
      const e = blend * blend * (3 - 2 * blend);
      fade.mat.opacity = e;
      if (!envSwapped && blend > 0.5) {
        scene.environment = envs[mode];
        envSwapped = true;
      }
      if (blend >= 1) {
        base.mat.map = skies[mode];
        base.mat.needsUpdate = true;
        fade.mat.opacity = 0;
        fade.mesh.visible = false;
      }
    }
  };

  const setQuality = (high: boolean) => {
    detailed = high;
    budgetShading();
    key.shadow.mapSize.setScalar(high ? 2048 : 1024);
    key.shadow.radius = high ? 2.8 : 2.2;
    if (key.shadow.map) {
      key.shadow.map.dispose();
      (key.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map =
        null;
    }
    renderer.shadowMap.needsUpdate = true;
  };

  return {
    limitShading: () => {
      if (!powerLimited) {
        powerLimited = true;
        budgetShading();
      }
    },
    setRayTracing: (on) => {
      rayEnabled = on;
      tracedLight.setEnabled(on);
    },
    getDiagnostics: () => ({
      hidden: occlusion.hidden,
      rayCacheReady: tracedLight.ready,
    }),
    dispose: () => {
      tracedLight.dispose();
      cheap?.dispose();
    },
    setRealism: (on: boolean) => realism.setEnabled(on),
    getRealism: realism.isEnabled,
    setOcclusionView: (camera: THREE.Camera) => occlusion.update(camera),
    scene,
    ctx,
    world: ctx.world,
    swings: ctx.swings,
    telescopes: ctx.telescopes,
    update,
    setQuality,
    setRain: (on) => {
      weather.setRain(on);
      apply();
    },
    getRain: weather.getRain,
    setSnow: (on) => {
      weather.setSnow(on);
      apply();
    },
    getSnow: weather.getSnow,
    snow: weather,
    sky,
    airplanes,
    beach,
    pool,
    setTimeOfDay,
    getTimeOfDay: () => mode,
    setAdjust: (a) => {
      adjust = {
        sun: clamp(a.sun ?? adjust.sun, 0, 2.5),
        lamps: clamp(a.lamps ?? adjust.lamps, 0, 2.5),
        exposure: clamp(a.exposure ?? adjust.exposure, 0.5, 1.8),
        haze: clamp(a.haze ?? adjust.haze, 0.2, 2.4),
      };
      apply();
    },
    getAdjust: () => ({ ...adjust }),
    setSoundHooks: (s) => {
      ctx.sfx = s;
    },
    getSunState: () => {
      sunState.dir.copy(key.position).sub(target.position).normalize();
      sunState.color.copy(curKey);
      sunState.intensity = key.intensity;
      sunState.night = nightBlend;
      sunState.hazeColor.copy(curFog);
      sunState.haze = adjust.haze;
      return sunState;
    },
  };
}
