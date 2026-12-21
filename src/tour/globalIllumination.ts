import * as THREE from "three";

export interface GILightingState {
  sky: THREE.Color;
  ground: THREE.Color;
  sun: THREE.Color;
  sunDirection: THREE.Vector3;
  intensity: number;
}

interface Sample {
  direction: THREE.Vector3;
  basis: number[];
}

/**
 * Scene-wide image-based diffuse global illumination.
 *
 * The existing PMREM environment supplies specular IBL. This probe adds a
 * spherical-harmonics irradiance field sampled from the same sky/ground/sun
 * palette, so MeshStandardMaterials throughout the house, garden and mountain
 * receive coherent indirect light instead of relying on a single ambient flat
 * color. It is deliberately an efficient real-time GI approximation, not a
 * path tracer; contact AO and the existing bounce lights provide local occlusion
 * and secondary bounce detail.
 */
export class GlobalIllumination {
  readonly probe: THREE.LightProbe;
  private readonly samples: Sample[] = [];
  private readonly target = new THREE.SphericalHarmonics3();
  private readonly sky = new THREE.Color();
  private readonly ground = new THREE.Color();
  private readonly sun = new THREE.Color();
  private readonly radiance = new THREE.Color();
  private readonly direction = new THREE.Vector3();
  private initialized = false;

  constructor(scene: THREE.Scene) {
    // Deterministic Fibonacci sphere: stable, inexpensive irradiance integration.
    const count = 128;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      const direction = new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius).normalize();
      const basis = new Array<number>(9).fill(0);
      THREE.SphericalHarmonics3.getBasisAt(direction, basis);
      this.samples.push({ direction, basis });
    }
    this.probe = new THREE.LightProbe(new THREE.SphericalHarmonics3(), 0.42);
    this.probe.name = "global-diffuse-illumination-probe";
    scene.add(this.probe);
  }

  /** Recompute the target irradiance when the time-of-day palette changes. */
  setTarget(state: GILightingState) {
    this.sky.copy(state.sky);
    this.ground.copy(state.ground);
    this.sun.copy(state.sun);
    this.direction.copy(state.sunDirection).normalize();
    this.target.zero();
    const coefficients = this.target.coefficients;
    const weight = 4 * Math.PI / this.samples.length;

    for (const sample of this.samples) {
      const d = sample.direction;
      const up = THREE.MathUtils.smoothstep(d.y, -0.22, 0.38);
      const skyAmount = 0.5 + 0.5 * Math.max(0, d.y);
      const groundAmount = 0.42 + 0.58 * Math.max(0, -d.y);
      this.radiance.copy(this.ground).multiplyScalar(groundAmount * (1 - up));
      const skyWeight = up * skyAmount;
      this.radiance.r += this.sky.r * skyWeight;
      this.radiance.g += this.sky.g * skyWeight;
      this.radiance.b += this.sky.b * skyWeight;

      // A broad solar lobe plus a tight bright core gives directionality to the
      // indirect field without introducing another hard shadow-casting light.
      const sunDot = Math.max(0, d.dot(this.direction));
      const solarLobe = Math.pow(sunDot, 10) * 0.12 + Math.pow(sunDot, 92) * 1.4;
      this.radiance.r += this.sun.r * solarLobe;
      this.radiance.g += this.sun.g * solarLobe;
      this.radiance.b += this.sun.b * solarLobe;

      for (let j = 0; j < 9; j++) {
        const basis = sample.basis[j] * weight;
        coefficients[j].x += this.radiance.r * basis;
        coefficients[j].y += this.radiance.g * basis;
        coefficients[j].z += this.radiance.b * basis;
      }
    }
    this.probe.intensity = state.intensity;
    if (!this.initialized) {
      this.probe.sh.copy(this.target);
      this.initialized = true;
    }
  }

  /** Smoothly cross-fade the probe during scene transitions. */
  update(dt: number) {
    if (!this.initialized) return;
    this.probe.sh.lerp(this.target, 1 - Math.exp(-Math.max(0.001, dt) * 3.4));
  }
}

/** Apply consistent soft filtering to every shadow-casting light in the project. */
export function configureSoftShadows(scene: THREE.Scene) {
  scene.traverse((object) => {
    const light = object as THREE.Light & { shadow?: THREE.LightShadow; castShadow?: boolean };
    if (!light.castShadow || !light.shadow) return;
    // Floors sized for the wide 156 m sun shadow map: too-small normalBias
    // is the classic cause of striped black acne lines on grazing surfaces.
    light.shadow.radius = THREE.MathUtils.clamp(light.shadow.radius || 2, 1.6, 3.2);
    light.shadow.bias = Math.min(light.shadow.bias, -0.00035);
    light.shadow.normalBias = Math.max(light.shadow.normalBias, 0.09);
    const shadow = light.shadow as THREE.LightShadow & { intensity?: number; blurSamples?: number };
    // Shadowed (unlit) areas keep a floor of diffuse bounce instead of
    // going pitch black, which is what made shadow edges read as lines.
    if (shadow.intensity !== undefined) shadow.intensity = 0.82;
    if (shadow.blurSamples !== undefined) shadow.blurSamples = Math.max(shadow.blurSamples, 12);
  });
}
