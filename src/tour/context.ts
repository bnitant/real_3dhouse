import type * as THREE from "three";
import type { CollisionWorld } from "./core";
import type { Mats } from "./lib";

export type DoorSfxKind = "wood" | "gate" | "slide";

export interface SoundHooks {
  door(opening: boolean, kind: DoorSfxKind, px: number, py: number, pz: number, ox: number, oy: number, oz: number): void;
  swingCreak(volume: number): void;
  birdChirp(volume: number, pitch?: number): void;
  bump(strength: number): void;
  /** Snow play: a thrown ball's whoosh, its soft burst, and packing a snowman. */
  snow?(kind: "throw" | "hit" | "pack", volume: number): void;
  /** Soft granular packing and pattering when a visitor builds a sandcastle. */
  sandcastle?(): void;
  waterSplash?(strength: number, pan?: number): void;
  underwaterBubbles?(): void;
  cliffWave?(strength: number, pan: number): void;
}

export interface Animated {
  /** t = elapsed seconds, dt = frame delta, p = player feet position. */
  update(t: number, dt: number, px: number, py: number, pz: number): void;
}

export interface SwingRide {
  id: "garden" | "terrace";
  root: THREE.Group;
  seat: THREE.Group;
  floor: number;
  centerX: number;
  centerZ: number;
  /** Approach on the open side of the seat, not through its backrest. */
  approachX: number;
  approachZ: number;
  occupied: boolean;
}

export interface TelescopeRig {
  group: THREE.Group;
  tube: THREE.Group;
  eyepiece: THREE.Object3D;
  x: number;
  z: number;
  floor: number;
}

export interface RealismEffectsController {
  setEnabled(on: boolean): void;
  isEnabled(): boolean;
}

export interface Ctx {
  world: CollisionWorld;
  mats: Mats;
  anim: Animated[];
  swings: SwingRide[];
  telescopes: TelescopeRig[];
  /** Root of the whole world, for lights and global extras. */
  root: THREE.Group;
  screenMaterial?: THREE.MeshBasicMaterial;
  skyEnv?: THREE.Texture;
  sfx?: SoundHooks;
  isNight?: () => boolean;
  dayMode?: () => "day" | "afternoon" | "night";
  fogColor?: () => THREE.Color;
  highFidelity?: () => boolean;
  /** House-wide realism effects controller (planar reflections, AO, particles, flow water, shaders). */
  realism?: RealismEffectsController;
}

export type Vec3 = [number, number, number];
