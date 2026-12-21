import * as THREE from "three";
import { F1, F2, hx, hz, sx, sz } from "./core";
import type { Ctx } from "./context";
import { TAU, ball, box, cyl, group, makeRng } from "./lib";

interface Perch {
  pos: THREE.Vector3;
  kind: "lawn" | "water" | "beam" | "wall" | "rail";
  yaw: number;
}

interface BirdSpec {
  body: number;
  wing: number;
  belly: number;
  beak: number;
  scale: number;
  pitch: number;
}

const SPECIES: BirdSpec[] = [
  // Warm house sparrow
  { body: 0x7b583d, wing: 0x5c3f2a, belly: 0xdccbb5, beak: 0xc9a055, scale: 1.0, pitch: 1.12 },
  // Vibrant blue-teal sunbird / kingfisher
  { body: 0x1e6b8a, wing: 0x144b66, belly: 0xe69c4c, beak: 0x2d2926, scale: 0.94, pitch: 1.28 },
  // Pearl-white garden dove
  { body: 0xe8e3da, wing: 0xd4cdc2, belly: 0xf4f0e8, beak: 0xc8a36a, scale: 1.2, pitch: 0.84 },
];

function buildBirdMesh(spec: BirdSpec) {
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);
  const bodyMat = new THREE.MeshStandardMaterial({ color: spec.body, roughness: 0.72 });
  const wingMat = new THREE.MeshStandardMaterial({ color: spec.wing, roughness: 0.75 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: spec.belly, roughness: 0.82 });
  const beakMat = new THREE.MeshStandardMaterial({ color: spec.beak, roughness: 0.5 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });

  // Streamlined torso oriented forward along +Z
  ball(root, 0.055, bodyMat, 0, 0.075, 0, { sx: 0.85, sy: 0.82, sz: 1.38, seg: 10, cast: true });
  ball(root, 0.045, bellyMat, 0, 0.056, 0.015, { sx: 0.78, sy: 0.6, sz: 1.15, seg: 8, cast: false });

  // Head pivot so the bird can look around & bob down to peck/drink
  const head = group(root, 0, 0.115, 0.068);
  ball(head, 0.038, bodyMat, 0, 0.015, 0.008, { seg: 10, cast: true });
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.038, 6), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.011, 0.052);
  head.add(beak);
  for (const s of [-1, 1]) {
    ball(head, 0.007, eyeMat, s * 0.025, 0.024, 0.028, { seg: 6, cast: false });
  }

  // Tail fan at the rear (-Z)
  const tail = box(root, 0.056, 0.012, 0.095, wingMat, 0, 0.088, -0.095, { rx: 0.16, cast: false });
  tail.receiveShadow = false;

  // Articulated left/right wings
  const wingL = group(root, 0.038, 0.092, 0.01);
  const wL = box(wingL, 0.16, 0.012, 0.082, wingMat, 0.08, 0, -0.01, { cast: true });
  wL.rotation.y = -0.18;
  box(wingL, 0.09, 0.008, 0.055, bodyMat, 0.17, -0.002, -0.022, { ry: -0.25, cast: false });

  const wingR = group(root, -0.038, 0.092, 0.01);
  const wR = box(wingR, 0.16, 0.012, 0.082, wingMat, -0.08, 0, -0.01, { cast: true });
  wR.rotation.y = 0.18;
  box(wingR, 0.09, 0.008, 0.055, bodyMat, -0.17, -0.002, -0.022, { ry: 0.25, cast: false });

  // Tiny legs
  for (const s of [-1, 1]) {
    cyl(root, 0.004, 0.004, 0.05, beakMat, s * 0.018, 0.025, 0.0, { seg: 5, cast: false });
  }

  return { root, head, wingL, wingR };
}

/**
 * Adds a small flock of live animated 3D birds that fly in arcs over the plot,
 * perch on the garden jhula pergola, frangipani tree, water basin rim, stone
 * bench, boundary walls, lawn and — under the new canopies — the handrails of
 * both roofed bedroom balconies and the recessed front balcony. They hop, peck,
 * drink, call rarely (the audio engine limits calls to 1–2 per minute) and roost
 * quietly at night.
 */
export function buildGardenBirds(ctx: Ctx) {
  const perches: Perch[] = [
    // Garden jhula pergola beams
    { pos: new THREE.Vector3(sx(11.2), 2.74, sz(69.5)), kind: "beam", yaw: 0.2 },
    { pos: new THREE.Vector3(sx(14.8), 2.74, sz(69.5)), kind: "beam", yaw: -0.4 },
    { pos: new THREE.Vector3(sx(13.0), 2.78, sz(71.5)), kind: "beam", yaw: 0.0 },
    // Water basin rim (bird drinking spot!)
    { pos: new THREE.Vector3(sx(21.5) + 0.65, 0.425, sz(72.0) + 0.12), kind: "water", yaw: -Math.PI / 2 },
    { pos: new THREE.Vector3(sx(21.5) - 0.56, 0.425, sz(72.0) + 0.36), kind: "water", yaw: 2.2 },
    // Garden lawn spots near flowers & jhula
    { pos: new THREE.Vector3(-4.2, 0.03, 9.8), kind: "lawn", yaw: 0.8 },
    { pos: new THREE.Vector3(-5.8, 0.03, 7.6), kind: "lawn", yaw: -0.6 },
    { pos: new THREE.Vector3(-3.4, 0.03, 6.2), kind: "lawn", yaw: 1.5 },
    { pos: new THREE.Vector3(-2.6, 0.03, 10.6), kind: "lawn", yaw: -1.1 },
    // Garden stone bench
    { pos: new THREE.Vector3(-1.45, 0.51, 7.25), kind: "beam", yaw: -1.2 },
    // Boundary wall coping (west & front)
    { pos: new THREE.Vector3(sx(0) + 0.12, 1.82, 8.2), kind: "wall", yaw: Math.PI / 2 },
    { pos: new THREE.Vector3(-5.2, 1.82, sz(90)), kind: "wall", yaw: 0.0 },
    // Terrace parapet & long jhula beam (occasional visitor upstairs!)
    { pos: new THREE.Vector3(hx(8.5), F2 + 2.74, hz(32.1)), kind: "beam", yaw: 0.0 },
    { pos: new THREE.Vector3(hx(4.0), F2 + 1.14, hz(44) - 0.09), kind: "wall", yaw: Math.PI },
    // Frangipani tree canopy top perches
    { pos: new THREE.Vector3(sx(20.6) + 0.15, 3.85, sz(79.6) + 0.1), kind: "beam", yaw: 0.5 },
    { pos: new THREE.Vector3(sx(2.7) + 0.25, 3.9, sz(84.2) - 0.1), kind: "beam", yaw: 1.3 },
  ];

  // Balcony handrails: the two roofed bedroom balconies (west + east) and the recessed
  // front balcony. These are appended after the garden perches so every balcony is a
  // real landing spot — birds fly in, perch, preen and hop on along the rails.
  const balconyPerchStart = perches.length;
  const railX = hx(45) - 0.06;
  for (const s of [-1, 1] as const) {
    for (const zz of [hz(2) + 0.65, (hz(2) + hz(12)) / 2, hz(12) - 0.65]) {
      perches.push({ pos: new THREE.Vector3(s * railX, F1 + 1.09, zz), kind: "rail", yaw: s > 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
  }
  for (const px of [hx(18) + 0.75, hx(18) + 2.0]) {
    perches.push({ pos: new THREE.Vector3(px, F1 + 1.115, hz(44) + 0.06), kind: "rail", yaw: 0 });
  }
  const balconyPerchCount = perches.length - balconyPerchStart;

  const rnd = makeRng(314);
  const birdCount = 8;

  for (let i = 0; i < birdCount; i++) {
    const spec = SPECIES[i % SPECIES.length];
    const rig = buildBirdMesh(spec);
    ctx.root.add(rig.root);

    let perchIdx = i % perches.length;
    let state: "perched" | "flying" = i < 6 ? "perched" : "flying";
    let stateTimer = 2.0 + rnd() * 5.0;
    let flightT = 0;
    let flightDur = 3.0;
    let startPos = perches[perchIdx].pos.clone();
    let endPos = perches[(perchIdx + 3) % perches.length].pos.clone();
    let arcH = 2.4 + rnd() * 1.8;
    let curYaw = perches[perchIdx].yaw;
    let hopPhase = rnd() * TAU;
    let chirpCooldown = 2.5 + rnd() * 6.0;
    let headTargetYaw = 0;
    let headTargetPitch = 0;
    let headTimer = 0.8 + rnd() * 1.6;
    const tmpPos = new THREE.Vector3();
    const tmpNext = new THREE.Vector3();

    rig.root.position.copy(startPos);
    rig.root.rotation.y = curYaw;

    const launchTo = (nextIdx: number) => {
      startPos.copy(rig.root.position);
      perchIdx = nextIdx;
      endPos.copy(perches[nextIdx].pos);
      const horiz = startPos.distanceTo(endPos);
      flightDur = Math.max(1.8, Math.min(4.6, horiz * 0.28 + 1.2 + rnd() * 0.9));
      arcH = Math.max(startPos.y, endPos.y) + 1.6 + Math.min(2.6, horiz * 0.16);
      flightT = 0;
      state = "flying";
    };

    ctx.anim.push({
      update(t, dt, px, py, pz) {
        const night = ctx.isNight?.() ?? false;

        if (state === "perched") {
          const perch = perches[perchIdx];
          // Night roosting: birds tuck quietly on elevated spots & rest
          if (night) {
            if (perch.kind === "lawn" || perch.kind === "water") {
              launchTo(perchIdx === 3 ? 0 : 14);
              return;
            }
            rig.wingL.rotation.z = -0.06;
            rig.wingR.rotation.z = 0.06;
            rig.head.rotation.set(0.28, 0.35, 0);
            rig.root.position.set(perch.pos.x, perch.pos.y, perch.pos.z);
            rig.root.rotation.set(0, curYaw, 0);
            return;
          }

          // Smooth idle head turning & occasional peck / sip at water basin
          headTimer -= dt;
          if (headTimer <= 0) {
            headTimer = 0.7 + rnd() * 1.6;
            headTargetYaw = (rnd() - 0.5) * 1.1;
            const peck = perch.kind === "lawn" || perch.kind === "water";
            headTargetPitch = peck && rnd() < 0.52 ? 0.68 : (rnd() - 0.5) * 0.16;
          }
          rig.head.rotation.y += (headTargetYaw - rig.head.rotation.y) * Math.min(1, dt * 8);
          rig.head.rotation.x += (headTargetPitch - rig.head.rotation.x) * Math.min(1, dt * 9);

          // Tiny lawn/rim hops
          let hopY = 0;
          if (perch.kind === "lawn" || perch.kind === "water") {
            const hopWave = Math.sin(t * 2.2 + hopPhase);
            if (hopWave > 0.92) hopY = (hopWave - 0.92) * 0.7;
          }
          rig.root.position.set(perch.pos.x, perch.pos.y + hopY, perch.pos.z);
          rig.root.rotation.set(0, curYaw, 0);
          rig.wingL.rotation.z = -0.08 + Math.sin(t * 1.4 + i) * 0.025;
          rig.wingR.rotation.z = 0.08 - Math.sin(t * 1.4 + i) * 0.025;

          // Chirp live when perched and player is reasonably close
          chirpCooldown -= dt;
          if (chirpCooldown <= 0) {
            chirpCooldown = 3.6 + rnd() * 7.5;
            const dist = Math.hypot(px - rig.root.position.x, py - rig.root.position.y, pz - rig.root.position.z);
            if (dist < 22) {
              const vol = Math.max(0.18, 1 - dist / 22);
              ctx.sfx?.birdChirp(vol, spec.pitch + (rnd() - 0.5) * 0.1);
              // Visible chirp head tilt
              rig.head.rotation.x = -0.25;
            }
          }

          // Startle lightly if player walks right up close to a lawn/water bird!
          const distNow = Math.hypot(px - rig.root.position.x, pz - rig.root.position.z);
          const scared = (perch.kind === "lawn" || perch.kind === "water") && Math.abs(py - perch.pos.y) < 1.8 && distNow < 1.65;
          stateTimer -= dt;
          if (stateTimer <= 0 || scared) {
            // Pick another distinct perch, preferring garden perches when startled
            let next =
              rnd() < 0.4
                ? balconyPerchStart + Math.floor(rnd() * balconyPerchCount)
                : Math.floor(rnd() * perches.length);
            if (next === perchIdx) next = (next + 1) % perches.length;
            if (scared && (perches[next].kind === "lawn" || perches[next].kind === "water")) next = i % 3;
            launchTo(next);
            if (scared && distNow < 10) ctx.sfx?.birdChirp(0.85, spec.pitch * 1.15);
          }
          return;
        }

        // Flying along a graceful quadratic/sine arc with natural wing flapping & gliding
        flightT += dt / flightDur;
        if (flightT >= 1) {
          rig.root.position.copy(endPos);
          curYaw = perches[perchIdx].yaw;
          rig.root.rotation.set(0, curYaw, 0);
          rig.wingL.rotation.z = -0.08;
          rig.wingR.rotation.z = 0.08;
          state = "perched";
          stateTimer = 4.0 + rnd() * 7.5;
          return;
        }

        const evalArc = (u: number, out: THREE.Vector3) => {
          out.lerpVectors(startPos, endPos, u);
          const base = (1 - u) * startPos.y + u * endPos.y;
          out.y = base + Math.sin(u * Math.PI) * (arcH - base);
          // gentle lateral sweep so flights look organic instead of ruler-straight
          out.x += Math.sin(u * Math.PI) * (i % 2 === 0 ? 0.9 : -0.9);
        };
        evalArc(flightT, tmpPos);
        evalArc(Math.min(1, flightT + 0.04), tmpNext);
        rig.root.position.copy(tmpPos);
        const dx = tmpNext.x - tmpPos.x;
        const dy = tmpNext.y - tmpPos.y;
        const dz = tmpNext.z - tmpPos.z;
        curYaw = Math.atan2(dx, dz);
        const pitch = -Math.atan2(dy, Math.hypot(dx, dz) + 0.001) * 0.65;
        rig.root.rotation.set(pitch, curYaw, Math.sin(flightT * Math.PI) * (i % 2 === 0 ? -0.18 : 0.18));

        // Flap briskly on takeoff & landing, glide briefly near the apex
        const gliding = flightT > 0.42 && flightT < 0.62;
        const flap = gliding ? Math.sin(t * 2.4 + i) * 0.12 + 0.18 : Math.sin(t * 20 + i * 1.7) * 0.72 + 0.12;
        rig.wingL.rotation.z = flap;
        rig.wingR.rotation.z = -flap;
        rig.head.rotation.set(0.0, 0.0, 0.0);
      },
    });
  }
}
