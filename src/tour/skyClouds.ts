import * as THREE from "three";
import type { Ctx } from "./context";
import { makeRng } from "./lib";

/**
 * Living sky dressing: soft cumulus billboards drifting slowly around the
 * dome (the painted panorama clouds are static; these move and parallax),
 * plus a warm atmospheric halo sprite riding on the true sun direction.
 * Tinted per time of day — white by day, gold-rose at golden hour, faint
 * moonlit blue-grey at night.
 */

const TAU = Math.PI * 2;

function cloudTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  const rnd = makeRng(88);
  // Clustered soft puffs.
  for (let i = 0; i < 20; i++) {
    const x = 128 + (rnd() - 0.5) * 150;
    const y = 64 + (rnd() - 0.5) * 36 - 4;
    const r = 16 + rnd() * 30;
    const grad = g.createRadialGradient(x, y - r * 0.2, 1, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.14 + rnd() * 0.16})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(x, y, r, r * 0.62, 0, 0, TAU);
    g.fill();
  }
  // Brighter lit tops.
  for (let i = 0; i < 8; i++) {
    const x = 128 + (rnd() - 0.5) * 130;
    const y = 52 + (rnd() - 0.5) * 22;
    const r = 10 + rnd() * 18;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.10 + rnd() * 0.10})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(x, y, r, r * 0.6, 0, 0, TAU);
    g.fill();
  }
  // Cool shaded undersides.
  g.globalCompositeOperation = "source-atop";
  const shade = g.createLinearGradient(0, 40, 0, 128);
  shade.addColorStop(0, "rgba(108,128,158,0)");
  shade.addColorStop(1, "rgba(108,128,158,0.34)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 128);
  // Feather every edge.
  g.globalCompositeOperation = "destination-in";
  const feather = g.createRadialGradient(128, 64, 30, 128, 64, 126);
  feather.addColorStop(0, "rgba(0,0,0,1)");
  feather.addColorStop(0.72, "rgba(0,0,0,1)");
  feather.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = feather;
  g.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.45)");
  grad.addColorStop(0.6, "rgba(255,255,255,0.12)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sun bearings matching the world key lights (world.ts PRESETS). */
const SUN_DIRS: Record<string, { dir: THREE.Vector3; scale: number; opacity: number; color: number }> = {
  day: { dir: new THREE.Vector3(24, 6.5, 11).normalize(), scale: 175, opacity: 0.3, color: 0xfff3d0 },
  afternoon: { dir: new THREE.Vector3(-25, 5.5, -8).normalize(), scale: 200, opacity: 0.36, color: 0xffc98a },
};
const CLOUD_TINTS: Record<string, { color: THREE.Color; opacity: number }> = {
  day: { color: new THREE.Color(0xffffff), opacity: 0.82 },
  afternoon: { color: new THREE.Color(0xffd9b8), opacity: 0.88 },
  night: { color: new THREE.Color(0x66799b), opacity: 0.16 },
};

export function buildSkyClouds(ctx: Ctx) {
  const group = new THREE.Group();
  group.name = "sky-clouds";
  ctx.root.add(group);

  const rnd = makeRng(4711);
  const tex = cloudTexture();
  interface CloudRig { sprite: THREE.Sprite; az0: number; el: number; radius: number; speed: number; mat: THREE.SpriteMaterial }
  const clouds: CloudRig[] = [];
  for (let i = 0; i < 34; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.8 });
    const sprite = new THREE.Sprite(mat);
    const w = 55 + rnd() * 95;
    sprite.scale.set(w, w * 0.34, 1);
    sprite.renderOrder = -12;
    group.add(sprite);
    clouds.push({
      sprite, mat,
      az0: rnd() * TAU,
      el: (10 + rnd() * 42) * (Math.PI / 180),
      radius: 262 + rnd() * 30,
      speed: 0.004 + rnd() * 0.005,
    });
  }

  // Atmospheric sun halo riding the true key-light bearing.
  const sunMat = new THREE.SpriteMaterial({
    map: glowTexture(), transparent: true, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending, opacity: 0.3, color: 0xfff3d0,
  });
  const sunSprite = new THREE.Sprite(sunMat);
  sunSprite.name = "sky-sun-halo";
  sunSprite.renderOrder = -13;
  sunSprite.scale.set(175, 175, 1);
  group.add(sunSprite);
  const sunPos = SUN_DIRS.day.dir.clone().multiplyScalar(290);
  const sunTarget = sunPos.clone();
  const sunColor = new THREE.Color(0xfff3d0);
  const sunColorTarget = sunColor.clone();

  const tint = new THREE.Color(0xffffff);
  const tintTarget = tint.clone();

  ctx.anim.push({
    update(t, dt) {
      const mode = ctx.dayMode?.() ?? "day";
      const ct = CLOUD_TINTS[mode] ?? CLOUD_TINTS.day;
      tintTarget.copy(ct.color);
      tint.lerp(tintTarget, 1 - Math.exp(-dt * 2.5));
      for (const c of clouds) {
        const az = c.az0 + c.speed * t;
        const ce = Math.cos(c.el);
        c.sprite.position.set(
          Math.cos(az) * ce * c.radius,
          Math.sin(c.el) * c.radius,
          Math.sin(az) * ce * c.radius,
        );
        c.mat.color.copy(tint);
        c.mat.opacity = ct.opacity * (0.75 + 0.25 * Math.sin(c.az0 * 7));
      }
      const sd = SUN_DIRS[mode];
      if (sd) {
        sunTarget.copy(sd.dir).multiplyScalar(290);
        sunColorTarget.setHex(sd.color);
        const k = 1 - Math.exp(-dt * 2.5);
        sunPos.lerp(sunTarget, k);
        sunColor.lerp(sunColorTarget, k);
        sunSprite.position.copy(sunPos);
        const sc = THREE.MathUtils.lerp(sunSprite.scale.x, sd.scale, k);
        sunSprite.scale.set(sc, sc, 1);
        sunMat.color.copy(sunColor);
        sunMat.opacity = THREE.MathUtils.lerp(sunMat.opacity, sd.opacity, k);
        sunSprite.visible = true;
      } else {
        sunMat.opacity = THREE.MathUtils.lerp(sunMat.opacity, 0, 1 - Math.exp(-dt * 2.5));
        sunSprite.visible = sunMat.opacity > 0.01;
      }
    },
  });
}
