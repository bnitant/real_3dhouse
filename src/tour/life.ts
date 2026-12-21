import * as THREE from "three";
import { realTex } from "./realtex";
import type { Ctx } from "./context";
import { ROAD0, ROAD1, WALK_N0, WALK_S1 } from "./streetCoords";
import { TAU, ball, cyl, group, mesh, rbox } from "./lib";
import { buildRoadCar, type RoadCarKind } from "./vehicles";

/* ------------------------------------------------------------------ */
/*  Living street — residents, a dog, traffic and a garden cat         */
/* ------------------------------------------------------------------ */

const matCache = new Map<string, THREE.MeshStandardMaterial>();
const WEAVE = realTex.fabric([3, 3]);

function cloth(color: number, roughness = 0.88): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.35, bumpMap: WEAVE, bumpScale: 0.006 });
  matCache.set(key, m);
  return m;
}

interface HumanRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
}

interface DogRig {
  root: THREE.Group;
  legs: THREE.Group[];
  tail: THREE.Group;
}

interface Look {
  x: number;
  dir: 1 | -1;
  speed: number;
  laneZ: number;
  shirt: number;
  pants: number;
  skin: number;
  hair: number;
  height: number;
  longHair?: boolean;
  phone?: boolean;
  bag?: boolean;
  cap?: boolean;
  backpack?: boolean;
  runner?: boolean;
  dog?: boolean;
  stride?: number;
}

function makeHuman(ctx: Ctx, look: Look, seed: number): HumanRig {
  const skin = cloth(look.skin, 0.62);
  const shirt = cloth(look.shirt, 0.92);
  const pants = cloth(look.pants, 0.9);
  const hair = cloth(look.hair, 0.95);
  const shoe = cloth(0x262321, 0.72);
  const sock = cloth(0xe6e0d6, 0.95);

  const root = group(ctx.root, 0, 0.04, 0, 0, "resident");
  root.scale.setScalar(look.height / 1.72);

  /* legs (hip -> knee -> shoe) */
  const leg = (s: -1 | 1) => {
    const hip = group(root, s * 0.1, 0.92, 0);
    rbox(hip, 0.155, 0.44, 0.17, pants, 0, -0.22, 0, 0.055, { cast: true });
    const knee = group(hip, 0, -0.44, 0);
    rbox(knee, 0.125, 0.42, 0.14, look.runner ? cloth(look.pants, 0.9) : pants, 0, -0.21, 0, 0.04, { cast: true });
    // ankle sock + trainer
    cyl(knee, 0.06, 0.065, 0.05, sock, 0, -0.395, 0, { seg: 12, cast: false });
    rbox(knee, 0.115, 0.078, 0.255, look.runner ? cloth(0xe7e1d5, 0.7) : shoe, 0, -0.436, 0.05, 0.035, { cast: false });
    return { hip, knee };
  };
  const L = leg(-1);
  const R = leg(1);

  /* torso and head */
  rbox(root, 0.33, 0.2, 0.24, pants, 0, 0.95, 0, 0.06, { cast: true });
  const torso = group(root, 0, 0.92, 0);
  rbox(torso, 0.38, 0.5, 0.25, shirt, 0, 0.3, 0.005, 0.085, { cast: true });
  rbox(torso, 0.385, 0.06, 0.255, cloth(Math.max(0, look.shirt - 0x101010), 0.92), 0, 0.465, 0.005, 0.02, { cast: false });
  for (const s of [-1, 1] as const) ball(torso, 0.085, shirt, s * 0.19, 0.45, 0.005, { sx: 1, sy: 0.85, sz: 1, seg: 12, cast: false });

  const head = group(root, 0, 1.44, 0);
  cyl(head, 0.055, 0.065, 0.12, skin, 0, 0.01, 0, { seg: 12, cast: false });
  ball(head, 0.102, skin, 0, 0.14, 0.008, { sx: 0.93, sy: 1.07, sz: 1.0, seg: 16, cast: true });
  // simple facial features give the walkers a readable profile
  ball(head, 0.013, cloth(0x181512, 0.5), 0.038, 0.16, 0.098, { seg: 8, cast: false });
  ball(head, 0.013, cloth(0x181512, 0.5), -0.038, 0.16, 0.098, { seg: 8, cast: false });
  ball(head, 0.018, skin, 0, 0.132, 0.112, { seg: 8, cast: false });
  ball(head, 0.108, hair, 0, 0.185, -0.012, { sx: 0.96, sy: 0.72, sz: 1.02, seg: 16, cast: false });
  if (look.longHair) ball(head, 0.095, hair, 0, 0.075, -0.065, { sx: 1.0, sy: 1.3, sz: 0.58, seg: 14, cast: false });
  if (look.cap) {
    ball(head, 0.112, cloth(0x3c3f44, 0.9), 0, 0.2, 0.0, { sx: 1.0, sy: 0.55, sz: 1.02, seg: 16, cast: false });
    rbox(head, 0.18, 0.022, 0.14, cloth(0x3c3f44, 0.9), 0, 0.195, 0.13, 0.05, { cast: false });
  }

  /* arms (shoulder -> elbow -> hand) */
  const arm = (s: -1 | 1) => {
    const shoulder = group(torso, s * 0.235, 0.45, 0.005);
    rbox(shoulder, 0.105, 0.34, 0.115, shirt, 0, -0.17, 0, 0.045, { cast: true });
    const elbow = group(shoulder, 0, -0.34, 0);
    rbox(elbow, 0.09, 0.3, 0.1, shirt, 0, -0.13, 0, 0.04, { cast: false });
    ball(elbow, 0.047, skin, 0, -0.305, 0.005, { sx: 0.85, sy: 1.25, sz: 0.8, seg: 10, cast: false });
    return { shoulder, elbow };
  };
  const AL = arm(-1);
  const AR = arm(1);

  if (look.bag) {
    rbox(AR.elbow, 0.085, 0.3, 0.27, cloth(0xd9c7a5, 0.86), 0.025, -0.5, 0.02, 0.03, { cast: true });
    cyl(AR.elbow, 0.009, 0.009, 0.2, cloth(0x6b4a33, 0.8), 0.018, -0.38, 0.0, { seg: 8, cast: false });
  }
  if (look.backpack) {
    rbox(torso, 0.3, 0.36, 0.14, cloth(0x2a3a4a, 0.85), 0, 0.3, -0.17, 0.07, { cast: true });
    rbox(torso, 0.2, 0.15, 0.06, cloth(0x34495d, 0.85), 0, 0.23, -0.25, 0.03, { cast: false });
  }

  // seed the idle head direction so every resident has a different rhythm
  head.rotation.y = ((seed * 37) % 50) / 100 - 0.25;

  return {
    root,
    torso,
    head,
    legL: L.hip,
    legR: R.hip,
    shinL: L.knee,
    shinR: R.knee,
    armL: AL.shoulder,
    armR: AR.shoulder,
    foreL: AL.elbow,
    foreR: AR.elbow,
  };
}

function makeDog(parent: THREE.Object3D, fur: number, light: number): DogRig {
  const root = group(parent, 0.36, 0.0, 0.34);
  const M = cloth(fur, 0.95);
  const L = cloth(light, 0.9);
  rbox(root, 0.18, 0.2, 0.48, M, 0, 0.33, 0, 0.08, { cast: true });
  ball(root, 0.1, M, 0, 0.34, 0.27, { sx: 1.0, sy: 1.02, sz: 1.05, seg: 14, cast: true });
  ball(root, 0.105, M, 0, 0.47, 0.28, { sx: 0.95, sy: 0.95, sz: 1.0, seg: 14, cast: false });
  rbox(root, 0.085, 0.07, 0.17, L, 0, 0.425, 0.41, 0.03, { cast: false });
  ball(root, 0.022, cloth(0x141110, 0.4), 0, 0.44, 0.5, { seg: 8, cast: false });
  for (const s of [-1, 1] as const) {
    const ear = mesh(root, new THREE.ConeGeometry(0.04, 0.1, 6), M, s * 0.06, 0.57, 0.25, { rx: -0.22, rz: s * -0.18, cast: false });
    ear.castShadow = false;
    ball(root, 0.013, cloth(0x141110, 0.4), s * 0.045, 0.5, 0.36, { seg: 8, cast: false });
  }
  ball(root, 0.085, L, 0, 0.41, 0.34, { sx: 0.92, sy: 0.6, sz: 0.8, seg: 12, cast: false });
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) for (const z of [-0.17, 0.17]) {
    const g = group(root, s * 0.065, 0.27, z);
    rbox(g, 0.06, 0.27, 0.065, M, 0, -0.135, 0, 0.028, { cast: false });
    legs.push(g);
  }
  const tail = group(root, 0, 0.42, -0.24);
  rbox(tail, 0.04, 0.04, 0.3, M, 0, 0.06, -0.12, 0.02, { rx: -0.85, cast: false });
  ball(tail, 0.035, L, 0, 0.19, -0.24, { seg: 10, cast: false });
  return { root, legs, tail };
}

interface WalkerOpts extends Look {
  seed: number;
}

function addWalker(ctx: Ctx, look: WalkerOpts) {
  const rig = makeHuman(ctx, look, look.seed);
  const dog = look.dog ? makeDog(rig.root, 0xa8713f, 0xe4c9a0) : null;
  let x = look.x;
  let dir: 1 | -1 = look.dir;
  let phase = look.seed * 1.37;
  let yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  const speed = look.speed;
  const stride = look.stride ?? (look.runner ? 1.85 : 1.34);
  const amp = look.runner ? 0.92 : Math.min(0.55, speed * 0.4);
  const baseY = 0.041;
  const laneZ = look.laneZ;

  ctx.anim.push({
    update(t, dt) {
      phase += dt * (speed / stride) * TAU;
      x += dir * speed * dt;
      if (x > 47) {
        x = 47;
        dir = -1;
      } else if (x < -47) {
        x = -47;
        dir = 1;
      }
      const targetYaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      // A brisk pivot at either end of the avenue instead of an instant 180° snap.
      yaw += Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw)) * Math.min(1, dt * 5);
      rig.root.position.set(x, baseY + Math.abs(Math.sin(phase)) * (look.runner ? 0.05 : 0.022), laneZ);
      rig.root.rotation.y = yaw;

      const s = Math.sin(phase);
      const c = Math.cos(phase);
      rig.legL.rotation.x = -s * amp;
      rig.legR.rotation.x = s * amp;
      rig.shinL.rotation.x = Math.max(0, Math.sin(phase + 1.15)) * (look.runner ? 1.25 : 0.72);
      rig.shinR.rotation.x = Math.max(0, Math.sin(phase + Math.PI + 1.15)) * (look.runner ? 1.25 : 0.72);

      const swing = amp * (look.runner ? 0.82 : 0.7);
      rig.armL.rotation.x = s * swing;
      rig.armR.rotation.x = -s * swing;
      rig.armL.rotation.z = 0.06;
      rig.armR.rotation.z = -0.06;
      rig.foreL.rotation.x = look.runner ? -1.15 + s * 0.22 : -0.12 - Math.max(0, -s) * 0.18;
      rig.foreR.rotation.x = look.runner ? -1.15 - s * 0.22 : -0.12 - Math.max(0, s) * 0.18;
      rig.torso.rotation.x = look.runner ? -0.1 : -0.02;
      rig.torso.rotation.z = s * (look.runner ? 0.035 : 0.025);
      rig.torso.position.y = 0.92 + Math.abs(c) * (look.runner ? 0.012 : 0.006);
      rig.head.rotation.y = Math.sin(t * 0.43 + look.seed) * 0.2;
      rig.head.rotation.x = 0.02 + Math.sin(t * 0.3 + look.seed) * 0.03;

      if (look.phone) {
        rig.armR.rotation.x = -0.95 + Math.sin(t * 0.8 + look.seed) * 0.025;
        rig.armR.rotation.z = -0.2;
        rig.foreR.rotation.x = -1.05;
        rig.head.rotation.x = 0.16 + Math.sin(t * 0.6 + look.seed) * 0.03;
      }
      if (look.bag) {
        rig.armR.rotation.x *= 0.25;
        rig.foreR.rotation.x = -0.1;
      }

      if (dog) {
        const dp = phase * 1.85;
        for (let i = 0; i < dog.legs.length; i++) dog.legs[i].rotation.x = Math.sin(dp + (i % 2 === 0 ? 0 : Math.PI) + (i < 2 ? 0 : Math.PI / 2)) * 0.55;
        dog.root.position.y = Math.abs(Math.sin(dp)) * 0.022;
        dog.tail.rotation.y = Math.sin(t * 9.5 + look.seed) * 0.55;
        dog.root.rotation.y = Math.sin(t * 0.7 + look.seed) * 0.08;
      }
    },
  });
}

/* --------------------------------- cars ---------------------------------- */

interface CarSpec {
  x: number;
  dir: 1 | -1;
  laneZ: number;
  speed: number;
  color: number;
  kind: RoadCarKind;
}

interface LaneCar {
  x: number;
  half: number;
}

const LANE_LEN = 116; // traffic loops between x = -58 and x = 58
const STOP_GAP = 2.4; // bumper-to-bumper distance kept when queued
const SLOW_POINTS = [-17, 18]; // speed breakers
const BUMP_H = 0.062;

const bumpAt = (x: number) => {
  let h = 0;
  for (const b of SLOW_POINTS) h = Math.max(h, BUMP_H * Math.max(0, 1 - Math.abs(x - b) / 0.75));
  return h;
};

function addCar(ctx: Ctx, spec: CarSpec, lane: LaneCar[]) {
  const car = buildRoadCar(ctx.mats, spec.kind, spec.color);
  ctx.root.add(car.root);
  const me: LaneCar = { x: spec.x, half: car.length / 2 };
  lane.push(me);
  let v = spec.speed;
  let dive = 0;
  const axle = car.wheelBase / 2;

  ctx.anim.push({
    update(_t, dt, px, py, pz) {
      // Free road ahead: the nearest car in this lane (wrapping round the loop)…
      let gap = Infinity;
      for (const o of lane) {
        if (o === me) continue;
        let dist = (o.x - me.x) * spec.dir;
        if (dist < 0) dist += LANE_LEN;
        gap = Math.min(gap, dist - o.half - me.half);
      }
      // …or the visitor, if they have stepped into this lane.
      if (py < 1.5 && Math.abs(pz - spec.laneZ) < 1.35) {
        const dist = (px - me.x) * spec.dir;
        if (dist > -me.half && dist < 40) gap = Math.min(gap, dist - me.half - 0.45);
      }

      // Cruise, easing right down for the speed breakers.
      let target = spec.speed;
      for (const b of SLOW_POINTS) {
        const ahead = (b - me.x) * spec.dir;
        if (ahead > -axle - 1.2 && ahead < 9) target = Math.min(target, 2.3 + Math.max(0, ahead - axle - 1.4) * 0.75);
      }
      // Keep a real gap: slow in proportion to the space left, and stop STOP_GAP short.
      if (gap < 14) target = Math.min(target, Math.max(0, (gap - STOP_GAP) * 0.9));

      const braking = target < v - 0.05;
      v += Math.max(-7.5 * dt, Math.min(1.7 * dt, target - v));
      if (v < 0.02 && target <= 0) v = 0;
      // Never close the last half metre, whatever the frame time.
      const stepLen = Math.max(0, Math.min(v * dt, gap - 0.5));
      me.x += spec.dir * stepLen;
      if (me.x > 58) me.x -= LANE_LEN;
      if (me.x < -58) me.x += LANE_LEN;

      // Ride height and pitch over the breakers, plus a little nose-dive under braking.
      const hf = bumpAt(me.x + spec.dir * axle);
      const hr = bumpAt(me.x - spec.dir * axle);
      dive += ((braking ? Math.min(0.022, v * 0.004) : 0) - dive) * Math.min(1, dt * 5);
      car.root.position.set(me.x, -0.004 + (hf + hr) / 2, spec.laneZ);
      car.root.rotation.set(0, spec.dir > 0 ? 0 : Math.PI, Math.atan2(hf - hr, car.wheelBase) - dive);
      car.brake.color.setHex(braking || v < 0.3 ? 0xff2a1c : 0x8f1016);
      car.beams.visible = ctx.isNight?.() ?? false;
      const roll = stepLen / car.wheelR;
      for (const w of car.wheels) w.rotation.z -= roll;
    },
  });
}

/* ---------------------------------- cat ---------------------------------- */

function addWallCat(ctx: Ctx) {
  const root = group(ctx.root, 0, 1.836, 0, 0, "garden cat");
  const M = cloth(0x6f6659, 0.96);
  const L = cloth(0xc8b7a0, 0.95);
  const pink = cloth(0xb07f7c, 0.8);
  rbox(root, 0.2, 0.18, 0.46, M, 0, 0.205, 0, 0.085, { cast: true });
  ball(root, 0.105, M, 0, 0.28, 0.26, { sx: 1.0, sy: 0.92, sz: 1.02, seg: 14, cast: true });
  rbox(root, 0.075, 0.055, 0.085, L, 0, 0.245, 0.36, 0.025, { cast: false });
  for (const s of [-1, 1] as const) {
    mesh(root, new THREE.ConeGeometry(0.035, 0.085, 6), M, s * 0.06, 0.365, 0.24, { rz: s * -0.12, cast: false });
    const eye = ball(root, 0.018, cloth(0x7fa05b, 0.3), s * 0.045, 0.3, 0.335, { seg: 10, cast: false });
    eye.castShadow = false;
  }
  ball(root, 0.012, pink, 0, 0.262, 0.4, { seg: 8, cast: false });
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) for (const z of [-0.16, 0.16]) {
    const g = group(root, s * 0.065, 0.13, z);
    rbox(g, 0.06, 0.16, 0.065, L, 0, -0.08, 0, 0.028, { cast: false });
    legs.push(g);
  }
  const tail = group(root, 0, 0.18, -0.23);
  rbox(tail, 0.038, 0.038, 0.3, M, 0, 0.1, -0.14, 0.018, { rx: -1.0, cast: false });
  ball(tail, 0.036, L, 0, 0.23, -0.26, { seg: 10, cast: false });

  const z = 13.716; // top of the boundary wall, west garden frontage
  const minX = -8.7;
  const maxX = -1.8;
  let x = -6.2;
  let dir: 1 | -1 = 1;
  let phase = 0;
  let pause = 0.8;
  ctx.anim.push({
    update(t, dt) {
      if (pause > 0) {
        pause -= dt;
        for (const g of legs) g.rotation.x += (0 - g.rotation.x) * Math.min(1, dt * 8);
        root.position.set(x, 1.836, z);
        root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        tail.rotation.y = Math.sin(t * 1.7) * 0.35;
        return;
      }
      phase += dt * 6.2;
      x += dir * 0.46 * dt;
      if (x > maxX) {
        x = maxX;
        dir = -1;
        pause = 1.2 + Math.abs(Math.sin(t * 0.7)) * 1.4;
      } else if (x < minX) {
        x = minX;
        dir = 1;
        pause = 1.2 + Math.abs(Math.cos(t * 0.6)) * 1.4;
      }
      root.position.set(x, 1.836 + Math.abs(Math.sin(phase)) * 0.012, z);
      root.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      for (let i = 0; i < legs.length; i++) legs[i].rotation.x = Math.sin(phase + (i % 2 === 0 ? 0 : Math.PI) + (i < 2 ? 0 : Math.PI / 2)) * 0.48;
      tail.rotation.y = Math.sin(t * 3.4) * 0.3;
      tail.rotation.x = Math.sin(t * 2.2) * 0.08;
    },
  });
}

export function buildStreetLife(ctx: Ctx) {
  /* footpath lanes: two on each side, hugging the footpaths and staying off the road */
  // Two slim lanes per footpath, kept clear of lamp/sign bases on the kerb edge.
  const nIn = WALK_N0 + 0.28;
  const nOut = WALK_N0 + 0.44;
  const sIn = WALK_S1 - 0.3;
  const sOut = WALK_S1 - 0.52;

  addWalker(ctx, {
    x: -14, dir: 1, speed: 1.22, laneZ: nIn, seed: 11, height: 1.76,
    shirt: 0x35626b, pants: 0x2b2f3a, skin: 0xa8755a, hair: 0x1b1613, phone: true,
  });
  addWalker(ctx, {
    x: 26, dir: -1, speed: 1.1, laneZ: nOut, seed: 23, height: 1.64,
    shirt: 0x4a5b78, pants: 0x3d3a38, skin: 0x8b5e44, hair: 0x1f1a17, longHair: true, dog: true,
  });
  addWalker(ctx, {
    x: 9, dir: -1, speed: 1.0, laneZ: sIn, seed: 37, height: 1.68,
    shirt: 0x7f8c6a, pants: 0x3a3a3d, skin: 0xbb8a69, hair: 0x8f8a82, cap: true,
  });
  addWalker(ctx, {
    x: -22, dir: 1, speed: 1.12, laneZ: sOut, seed: 49, height: 1.61,
    shirt: 0xb4694f, pants: 0xd8c9b2, skin: 0x8b5e44, hair: 0x1b1613, longHair: true, bag: true,
  });
  addWalker(ctx, {
    x: -35, dir: 1, speed: 2.35, laneZ: sIn, seed: 63, height: 1.74,
    shirt: 0xd0c7b8, pants: 0x2a2d33, skin: 0x9a6b4f, hair: 0x1b1613, runner: true, stride: 1.85,
  });
  addWalker(ctx, {
    x: -38, dir: 1, speed: 1.3, laneZ: nOut, seed: 77, height: 1.28,
    shirt: 0xc2a15b, pants: 0x394a5c, skin: 0xa8755a, hair: 0x2b2019, backpack: true, stride: 1.05,
  });

  /* right-hand traffic: westbound on the plot-side lane, eastbound on the park-side lane */
  const laneWest = ROAD0 + (ROAD1 - ROAD0) * 0.25;
  const laneEast = ROAD1 - (ROAD1 - ROAD0) * 0.25;
  const west: LaneCar[] = [];
  const east: LaneCar[] = [];
  addCar(ctx, { x: 34, dir: -1, laneZ: laneWest, speed: 6.6, color: 0xd9d6cf, kind: "sedan" }, west);
  addCar(ctx, { x: -6, dir: -1, laneZ: laneWest, speed: 6.9, color: 0x8e2f35, kind: "hatch" }, west);
  addCar(ctx, { x: -44, dir: -1, laneZ: laneWest, speed: 6.3, color: 0x2c3138, kind: "suv" }, west);
  addCar(ctx, { x: -30, dir: 1, laneZ: laneEast, speed: 6.4, color: 0x263c58, kind: "suv" }, east);
  addCar(ctx, { x: 8, dir: 1, laneZ: laneEast, speed: 6.8, color: 0xb8b3a9, kind: "sedan" }, east);
  addCar(ctx, { x: 46, dir: 1, laneZ: laneEast, speed: 6.2, color: 0x2f6f73, kind: "hatch" }, east);

  addWallCat(ctx);
}
