import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "./context";
import { makeRng } from "./lib";

/**
 * Living birds in the sky: white egrets and gulls riding thermals over the
 * coast and hills, plus a dark ibis V-formation migrating across the heavens.
 * Wings flap in bursts with long glides between (real birds mostly glide and
 * flap only to regain height), bodies bank into their turns and bob gently
 * with each downstroke. Invisible at night — wild birds are roosting then.
 * (The small perched garden birds live in birds.ts; these are the sky birds.)
 */

const TAU = Math.PI * 2;

function ellipsoid(rx: number, ry: number, rz: number, w = 14, h = 10) {
  const g = new THREE.SphereGeometry(0.5, w, h);
  g.applyMatrix4(new THREE.Matrix4().makeScale(rx * 2, ry * 2, rz * 2));
  return g;
}

/** Long-necked white egret/heron body, neck folded in flight, legs trailing. */
function egretBodyGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(ellipsoid(0.17, 0.15, 0.48));
  const neck = new THREE.CylinderGeometry(0.042, 0.062, 0.34, 7);
  neck.translate(0, 0.17, 0);
  neck.applyMatrix4(new THREE.Matrix4().makeRotationX(1.02));
  neck.translate(0, 0.03, 0.36);
  parts.push(neck);
  const head = new THREE.SphereGeometry(0.085, 10, 8);
  head.scale(0.9, 0.85, 1.25);
  head.translate(0, 0.17, 0.6);
  parts.push(head);
  const tail = new THREE.CylinderGeometry(0.15, 0.045, 0.32, 8);
  tail.rotateX(-Math.PI / 2);
  tail.scale(1.15, 0.32, 1);
  tail.translate(0, 0.03, -0.52);
  parts.push(tail);
  const legs = new THREE.CylinderGeometry(0.014, 0.014, 0.52, 5);
  legs.rotateX(Math.PI / 2 - 0.06);
  legs.translate(0, -0.05, -0.55);
  parts.push(legs);
  return mergeGeometries(parts, false)!;
}

/** Compact gull body with a short neck and fanned tail. */
function gullBodyGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(ellipsoid(0.18, 0.15, 0.42));
  const head = new THREE.SphereGeometry(0.105, 10, 8);
  head.scale(0.95, 0.9, 1.05);
  head.translate(0, 0.1, 0.4);
  parts.push(head);
  const tail = new THREE.CylinderGeometry(0.13, 0.04, 0.26, 8);
  tail.rotateX(-Math.PI / 2);
  tail.scale(1.2, 0.3, 1);
  tail.translate(0, 0.02, -0.46);
  parts.push(tail);
  return mergeGeometries(parts, false)!;
}

function beakGeometry(radius: number, len: number, x: number, y: number, z: number) {
  const g = new THREE.ConeGeometry(radius, len, 6);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** One tapered, swept-back wing rooted at x=0 extending to x=1. */
function wingGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 10, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0.5, 0, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const chord = 0.38 * (1 - 0.5 * Math.pow(x, 1.5));
    const z = pos.getZ(i) * chord - 0.2 * x * x;
    const y = 0.1 * Math.sin(x * Math.PI * 0.5) - 0.04 * x;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

interface BirdRig {
  group: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
}

function makeBird(
  bodyGeo: THREE.BufferGeometry,
  wingGeo: THREE.BufferGeometry,
  bodyMat: THREE.Material,
  wingMat: THREE.Material,
  beakGeo: THREE.BufferGeometry,
  beakMat: THREE.Material,
  spanScale: number,
  scale: number,
): BirdRig {
  const group = new THREE.Group();
  group.rotation.order = "YXZ";
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);
  const beak = new THREE.Mesh(beakGeo, beakMat);
  group.add(beak);
  const wingL = new THREE.Group();
  wingL.position.set(0.08, 0.1, 0.04);
  const wl = new THREE.Mesh(wingGeo, wingMat);
  wl.scale.set(spanScale, 1, 1);
  wingL.add(wl);
  group.add(wingL);
  const wingR = new THREE.Group();
  wingR.position.set(-0.08, 0.1, 0.04);
  const wr = new THREE.Mesh(wingGeo, wingMat);
  wr.scale.set(-spanScale, 1, 1);
  wingR.add(wr);
  group.add(wingR);
  group.scale.setScalar(scale);
  return { group, wingL, wingR };
}

interface CircleBird extends BirdRig {
  cx: number; cy: number; cz: number;
  r: number; omega: number; phase: number;
  flapFreq: number; glideSeed: number; heightVar: number;
}

interface VBird extends BirdRig {
  slot: number;
  flapFreq: number; glideSeed: number; phase: number;
}

const V_CENTER = new THREE.Vector3(0, 68, 0);
const V_RX = 250, V_RZ = 165, V_SPEED = 0.0105;

function vPoint(s: number, out: THREE.Vector3) {
  out.set(
    V_CENTER.x + Math.cos(s) * V_RX,
    V_CENTER.y + Math.sin(s * 2) * 2.5,
    V_CENTER.z + Math.sin(s) * V_RZ,
  );
  return out;
}

export function buildSkyBirds(ctx: Ctx) {
  const group = new THREE.Group();
  group.name = "sky-birds";
  ctx.root.add(group);

  const rnd = makeRng(2024);
  const wingGeo = wingGeometry();
  const egretBody = egretBodyGeometry();
  const gullBody = gullBodyGeometry();
  const egretBeak = beakGeometry(0.026, 0.36, 0, 0.16, 0.74);
  const gullBeak = beakGeometry(0.03, 0.18, 0, 0.09, 0.56);

  const egretMat = new THREE.MeshStandardMaterial({ color: 0xf2f4ec, roughness: 0.85, envMapIntensity: 0.45, side: THREE.DoubleSide });
  const gullMat = new THREE.MeshStandardMaterial({ color: 0xe3e8ea, roughness: 0.85, envMapIntensity: 0.45, side: THREE.DoubleSide });
  const gullWingMat = new THREE.MeshStandardMaterial({ color: 0xc7d0d5, roughness: 0.9, envMapIntensity: 0.45, side: THREE.DoubleSide });
  const ibisMat = new THREE.MeshStandardMaterial({ color: 0x42484f, roughness: 0.9, envMapIntensity: 0.35, side: THREE.DoubleSide });
  const beakDarkMat = new THREE.MeshStandardMaterial({ color: 0x2e3134, roughness: 0.6, envMapIntensity: 0.4 });
  const beakOrangeMat = new THREE.MeshStandardMaterial({ color: 0xd97b2f, roughness: 0.6, envMapIntensity: 0.4 });

  const circleBirds: CircleBird[] = [];
  const addCircleBird = (
    cx: number, cy: number, cz: number, rMin: number, rMax: number,
    species: "egret" | "gull",
  ) => {
    const speed = species === "egret" ? 8.5 + rnd() * 2 : 9.5 + rnd() * 2.5;
    const r = rMin + rnd() * (rMax - rMin);
    const dirSign = rnd() > 0.5 ? 1 : -1;
    const rig = species === "egret"
      ? makeBird(egretBody, wingGeo, egretMat, egretMat, egretBeak, beakDarkMat, 0.74, 0.95 + rnd() * 0.16)
      : makeBird(gullBody, wingGeo, gullMat, gullWingMat, gullBeak, beakOrangeMat, 0.58, 0.85 + rnd() * 0.2);
    group.add(rig.group);
    circleBirds.push({
      ...rig, cx, cy, cz, r,
      omega: dirSign * (speed / r),
      phase: rnd() * TAU,
      flapFreq: (species === "egret" ? 2.05 : 2.55) + rnd() * 0.35,
      glideSeed: rnd() * TAU,
      heightVar: (rnd() - 0.5) * 3,
    });
  };

  // Egret thermals: one over the waterfall hills, one over the coastal shallows.
  for (let i = 0; i < 6; i++) addCircleBird(-14, 30, 58, 15, 25, "egret");
  for (let i = 0; i < 4; i++) addCircleBird(78, 23, 104, 19, 29, "egret");
  // Gulls: a sea circuit and an inland lake thermal.
  for (let i = 0; i < 6; i++) addCircleBird(36, 19, 128, 22, 34, "gull");
  for (let i = 0; i < 5; i++) addCircleBird(-52, 27, -6, 17, 26, "gull");

  // The migrating V: dark ibis on a slow, immense ellipse across the sky.
  const vBirds: VBird[] = [];
  for (let i = 0; i < 9; i++) {
    const rig = makeBird(egretBody, wingGeo, ibisMat, ibisMat, egretBeak, beakDarkMat, 0.8, 1.05 + rnd() * 0.12);
    group.add(rig.group);
    vBirds.push({ ...rig, slot: i, flapFreq: 1.9 + rnd() * 0.3, glideSeed: rnd() * TAU, phase: i * 0.4 + rnd() * 0.3 });
  }

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  const flapPose = (rig: BirdRig, t: number, flapFreq: number, glideSeed: number, phase: number) => {
    const cyc = t * flapFreq + phase;
    // Real soaring birds: flap in bursts, then lock into a still glide.
    const burst = 0.5 + 0.5 * Math.sin(t * 0.21 + glideSeed);
    const env = Math.pow(burst, 1.7);
    const s = Math.sin(cyc * TAU);
    const flap = (s + 0.16 * Math.sin(cyc * TAU * 2)) * (0.1 + 0.85 * env);
    let wing = 0.08 + flap * 0.78;
    wing = Math.max(-0.95, Math.min(1.15, wing));
    rig.wingL.rotation.z = wing;
    rig.wingR.rotation.z = -wing;
    rig.group.rotation.x = Math.sin(cyc * TAU - 0.9) * 0.05 * env;
    return Math.sin(cyc * TAU - 1.1) * 0.06 * env; // body bob, rises on downstroke
  };

  ctx.anim.push({
    update(t) {
      const mode = ctx.dayMode?.() ?? "day";
      group.visible = mode !== "night";
      if (!group.visible) return;

      for (const b of circleBirds) {
        const a = b.phase + b.omega * t;
        const bob = flapPose(b, t, b.flapFreq, b.glideSeed, b.phase);
        b.group.position.set(
          b.cx + Math.cos(a) * b.r,
          b.cy + b.heightVar + Math.sin(t * 0.13 + b.phase * 3) * 1.1 + bob,
          b.cz + Math.sin(a) * b.r,
        );
        const vx = -Math.sin(a) * b.omega;
        const vz = Math.cos(a) * b.omega;
        b.group.rotation.y = Math.atan2(vx, vz);
        b.group.rotation.z = 0.34 * Math.sign(b.omega); // banked into the turn
      }

      // V-formation: leader follows the great ellipse, the rest hold station.
      const s = (t * V_SPEED) % TAU;
      vPoint(s, tmpA);
      vPoint(s + 0.002, tmpB);
      const hx = tmpB.x - tmpA.x, hz = tmpB.z - tmpA.z;
      const hl = Math.hypot(hx, hz) || 1;
      const fx = hx / hl, fz = hz / hl;
      const sx = fz, sz = -fx; // side vector
      const yaw = Math.atan2(fx, fz);
      for (const b of vBirds) {
        const bob = flapPose(b, t, b.flapFreq, b.glideSeed, b.phase);
        const level = Math.ceil(b.slot / 2);
        const sideSign = b.slot === 0 ? 0 : b.slot % 2 === 1 ? 1 : -1;
        const back = level * 2.7;
        const lat = sideSign * level * 2.2;
        b.group.position.set(
          tmpA.x - fx * back + sx * lat,
          tmpA.y - level * 0.22 + bob,
          tmpA.z - fz * back + sz * lat,
        );
        b.group.rotation.y = yaw;
        b.group.rotation.z = 0;
      }
    },
  });
}
