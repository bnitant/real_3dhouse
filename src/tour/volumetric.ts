import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { renderFlags } from "./renderFlags";

/**
 * Physically-inspired volumetric sunlight.
 *
 *  1. The scene is drawn into an HDR multisampled target with a depth texture.
 *  2. A half-resolution pass raymarches the view ray through a thin, height-
 *     weighted participating medium and tests every step against the sun's
 *     shadow map, so crepuscular shafts stream through windows, pergolas and
 *     tree canopies and stay dark behind walls — real 3-D light shafts, not a
 *     screen-space smear. Henyey–Greenstein forward scattering makes the air
 *     bloom toward the sun and stay quiet when looking away from it.
 *  3. A radial-blur pass turns the unoccluded sky around the sun into long,
 *     soft god rays and a corona that are hidden whenever the sun is covered.
 *  4. The composite adds both terms in linear HDR and applies ACES tone
 *     mapping + sRGB encoding exactly once.
 *
 * The scene target may be rendered at a reduced scale (dynamic resolution)
 * while the composite always fills the native drawing buffer.
 */

export interface VolumetricParams {
  /** World-space unit vector pointing *toward* the sun / moon. */
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  /** Overall shaft/in-scatter strength (0 disables). */
  strength: number;
  /** Sky-coloured ambient haze tint. */
  hazeColor: THREE.Color;
  /** 0 = day, 1 = night (moonlight shafts are cool and faint). */
  night: number;
  /** Optional sun light whose shadow map shadows the volume. */
  light?: THREE.DirectionalLight | null;
  /** Base extinction density per metre of air. */
  density: number;
}

const VOLUME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const VOLUME_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uDepth;
  uniform highp sampler2DShadow uShadow;
  uniform float uHasShadow;
  uniform mat4 uShadowMatrix;
  uniform mat4 uCameraWorld;
  uniform vec2 uProjInv;
  uniform float uNear;
  uniform float uFar;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uDensity;
  uniform float uHeightFalloff;
  uniform float uMaxDist;
  uniform float uAnisotropy;
  varying vec2 vUv;

  float linearDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
  }
  float phaseHG(float c, float g) {
    float g2 = g * g;
    return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5);
  }
  float ign(vec2 p) {
    return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y));
  }

  void main() {
    float d = texture2D(uDepth, vUv).r;
    float sky = step(0.999999, d);
    float viewZ = linearDepth(min(d, 0.999999));
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 rayView = vec3(ndc.x * uProjInv.x, ndc.y * uProjInv.y, -1.0);
    float rayLen = length(rayView);
    vec3 rayWorld = normalize(mat3(uCameraWorld) * rayView);
    float surfaceDist = viewZ * rayLen;
    float maxT = mix(min(surfaceDist, uMaxDist), uMaxDist, sky);

    const int STEPS = 16;
    float jitter = ign(gl_FragCoord.xy);
    float stepLen = maxT / float(STEPS);
    float accumSun = 0.0;
    float accumAll = 0.0;
    float trans = 1.0;
    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + jitter) * stepLen;
      vec3 p = uCamPos + rayWorld * t;
      // Thin near the ground, thinner with height, with a gentle ceiling so the
      // terrace and the mountain trail still read shafts.
      float dens = uDensity * (0.35 + 0.65 * exp(-max(p.y, 0.0) * uHeightFalloff));
      float lit = 1.0;
      if (uHasShadow > 0.5) {
        vec4 sc = uShadowMatrix * vec4(p, 1.0);
        sc.xyz /= sc.w;
        if (all(greaterThan(sc.xy, vec2(0.001))) && all(lessThan(sc.xy, vec2(0.999))) && sc.z < 1.0) {
          lit = texture(uShadow, vec3(sc.xy, sc.z - 0.0009));
        }
      }
      float a = dens * stepLen;
      accumSun += lit * a * trans;
      accumAll += a * trans;
      trans *= exp(-a);
    }
    float cosT = dot(rayWorld, uSunDir);
    // Normalised so the forward peak stays ~1.7× and side-scatter ~0.07×.
    float phase = phaseHG(cosT, uAnisotropy) / 6.0;
    gl_FragColor = vec4(accumSun * phase, accumAll, sky, 1.0);
  }
`;

const RAYS_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uVolume;
  uniform vec2 uSunUv;
  uniform float uAspect;
  uniform float uDecay;
  uniform float uLength;
  varying vec2 vUv;

  float sunMask(vec2 uv) {
    vec2 d = (uv - uSunUv) * vec2(uAspect, 1.0);
    float r = length(d);
    float disc = 1.0 - smoothstep(0.0, 0.26, r);
    return texture2D(uVolume, uv).b * disc;
  }

  void main() {
    const int SAMPLES = 44;
    vec2 delta = (vUv - uSunUv) * uLength / float(SAMPLES);
    vec2 coord = vUv;
    float illum = 1.0;
    float sum = 0.0;
    for (int i = 0; i < SAMPLES; i++) {
      coord -= delta;
      sum += sunMask(coord) * illum;
      illum *= uDecay;
    }
    gl_FragColor = vec4(sum / float(SAMPLES), 0.0, 0.0, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uScene;
  uniform sampler2D uVolume;
  uniform sampler2D uRays;
  uniform vec2 uVolumeTexel;
  uniform vec3 uSunColor;
  uniform vec3 uHazeColor;
  uniform float uStrength;
  uniform float uRayStrength;
  uniform float uSunVisible;
  uniform vec2 uSunUv;
  uniform float uAspect;
  uniform float uNight;
  varying vec2 vUv;

  void main() {
    vec4 scene = texture2D(uScene, vUv);
    // 5-tap tent filter hides the half-resolution dither of the raymarch.
    vec3 v = texture2D(uVolume, vUv).rgb * 0.36;
    v += texture2D(uVolume, vUv + vec2(uVolumeTexel.x, 0.0)).rgb * 0.16;
    v += texture2D(uVolume, vUv - vec2(uVolumeTexel.x, 0.0)).rgb * 0.16;
    v += texture2D(uVolume, vUv + vec2(0.0, uVolumeTexel.y)).rgb * 0.16;
    v += texture2D(uVolume, vUv - vec2(0.0, uVolumeTexel.y)).rgb * 0.16;

    vec3 col = scene.rgb;
    // Sun-lit shafts (forward-scattered) and a faint sky-coloured ambient haze.
    col += uSunColor * v.r * uStrength;
    col += uHazeColor * v.g * uStrength * 0.08;

    // God rays and corona around the visible sun disc.
    float rays = texture2D(uRays, vUv).r;
    vec2 ds = (vUv - uSunUv) * vec2(uAspect, 1.0);
    float r = length(ds);
    float corona = exp(-r * 18.0) * 1.1 + exp(-r * 4.5) * 0.22;
    float occlusion = clamp(texture2D(uRays, uSunUv).r * 2.4, 0.0, 1.0);
    col += uSunColor * (rays * uRayStrength + corona * occlusion * uRayStrength * 0.55) * uSunVisible * (1.0 - uNight * 0.7);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class VolumetricPipeline {
  readonly supported: boolean;
  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private volumeTarget: THREE.WebGLRenderTarget;
  private raysTarget: THREE.WebGLRenderTarget;
  private shadowFallback: THREE.WebGLRenderTarget;
  private volumeMat: THREE.ShaderMaterial;
  private raysMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private width = 1;
  private height = 1;
  private scale = 1;
  private samples: number;
  private hdr: boolean;
  private failed = false;
  private verified = false;
  private readonly sunWorld = new THREE.Vector3();
  private readonly sunClip = new THREE.Vector4();
  private readonly tmpDir = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer, samples = 4) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const isWebGL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    this.hdr = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    this.supported = isWebGL2;
    this.samples = samples;
    // A shadow sampler must always receive a comparison-capable depth texture,
    // even when the shader's shadow branch is disabled on a low-power device.
    const shadowDepth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    shadowDepth.compareFunction = THREE.LessEqualCompare;
    this.shadowFallback = new THREE.WebGLRenderTarget(1, 1, { depthTexture: shadowDepth });
    const previousTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.shadowFallback);
    renderer.clear();
    renderer.setRenderTarget(previousTarget);
    this.volumeTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.raysTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.volumeMat = new THREE.ShaderMaterial({
      uniforms: {
        uDepth: { value: null },
        uShadow: { value: null },
        uHasShadow: { value: 0 },
        uShadowMatrix: { value: new THREE.Matrix4() },
        uCameraWorld: { value: new THREE.Matrix4() },
        uProjInv: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
        uCamPos: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uDensity: { value: 0.02 },
        uHeightFalloff: { value: 0.07 },
        uMaxDist: { value: 90 },
        uAnisotropy: { value: 0.64 },
      },
      vertexShader: VOLUME_VERT,
      fragmentShader: VOLUME_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.raysMat = new THREE.ShaderMaterial({
      uniforms: {
        uVolume: { value: null },
        uSunUv: { value: new THREE.Vector2(0.5, 0.5) },
        uAspect: { value: 1 },
        uDecay: { value: 0.965 },
        uLength: { value: 0.92 },
      },
      vertexShader: VOLUME_VERT,
      fragmentShader: RAYS_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        uScene: { value: null },
        uVolume: { value: null },
        uRays: { value: null },
        uVolumeTexel: { value: new THREE.Vector2(1, 1) },
        uSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
        uHazeColor: { value: new THREE.Color(0.7, 0.8, 0.9) },
        uStrength: { value: 1 },
        uRayStrength: { value: 0.5 },
        uSunVisible: { value: 0 },
        uSunUv: { value: new THREE.Vector2(0.5, 0.5) },
        uAspect: { value: 1 },
        uNight: { value: 0 },
      },
      vertexShader: VOLUME_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });
    this.quad = new FullScreenQuad(this.compositeMat);
  }

  /** `width`/`height` are drawing-buffer pixels; `scale` is the internal render scale. */
  setSize(width: number, height: number, scale: number) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.scale = THREE.MathUtils.clamp(scale, 0.5, 1);
    const sw = Math.max(1, Math.round(this.width * this.scale));
    const sh = Math.max(1, Math.round(this.height * this.scale));
    if (!this.sceneTarget || this.sceneTarget.width !== sw || this.sceneTarget.height !== sh) {
      this.sceneTarget?.dispose();
      const depthTexture = new THREE.DepthTexture(sw, sh, THREE.UnsignedIntType);
      depthTexture.format = THREE.DepthFormat;
      this.sceneTarget = new THREE.WebGLRenderTarget(sw, sh, {
        type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        samples: this.samples,
        depthTexture,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this.sceneTarget.texture.name = "volumetric-scene-hdr";
      this.verified = false;
    }
    const hw = Math.max(1, Math.round(sw * 0.5));
    const hh = Math.max(1, Math.round(sh * 0.5));
    if (this.volumeTarget.width !== hw || this.volumeTarget.height !== hh) {
      this.volumeTarget.setSize(hw, hh);
      this.raysTarget.setSize(hw, hh);
    }
    this.compositeMat.uniforms.uVolumeTexel.value.set(1 / hw, 1 / hh);
  }

  setSamples(samples: number) {
    if (samples === this.samples) return;
    this.samples = samples;
    this.sceneTarget?.dispose();
    this.sceneTarget = null;
    this.setSize(this.width, this.height, this.scale);
  }

  get renderScale() {
    return this.scale;
  }

  get active() {
    return this.supported && !this.failed;
  }

  /** Renders `scene` through the full pipeline onto the canvas. Returns false when it had to fall back. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, params: VolumetricParams): boolean {
    if (!this.active || !this.sceneTarget) return false;
    try {
      const target = this.sceneTarget;
      renderFlags.mainTarget = target;
      renderer.setRenderTarget(target);
      if (!this.verified) {
        // Some GPUs reject multisampled half-float colour + depth-texture
        // attachments; verify once per target and fall back cleanly.
        const gl = renderer.getContext();
        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE) {
          if (this.samples > 0) {
            this.samples = 0;
            this.sceneTarget?.dispose();
            this.sceneTarget = null;
            renderFlags.mainTarget = null;
            renderer.setRenderTarget(null);
            this.setSize(this.width, this.height, this.scale);
            return this.render(renderer, scene, camera, params);
          }
          throw new Error(`framebuffer incomplete (0x${status.toString(16)})`);
        }
        this.verified = true;
      }
      renderer.clear();
      renderer.render(scene, camera);
      renderFlags.mainTarget = null;

      // --- volumetric raymarch (half resolution) ---
      const vu = this.volumeMat.uniforms;
      vu.uDepth.value = target.depthTexture;
      const light = params.light;
      const shadowTex = light?.shadow.map?.depthTexture ?? null;
      const useShadow = !!shadowTex && !!light && light.castShadow && renderer.shadowMap.enabled;
      vu.uShadow.value = useShadow ? shadowTex : this.shadowFallback.depthTexture;
      vu.uHasShadow.value = useShadow ? 1 : 0;
      if (useShadow && light) vu.uShadowMatrix.value.copy(light.shadow.matrix);
      vu.uCameraWorld.value.copy(camera.matrixWorld);
      const pe = camera.projectionMatrix.elements;
      vu.uProjInv.value.set(1 / pe[0], 1 / pe[5]);
      vu.uNear.value = camera.near;
      vu.uFar.value = camera.far;
      vu.uCamPos.value.copy(camera.position);
      vu.uSunDir.value.copy(params.sunDir).normalize();
      vu.uDensity.value = params.density;
      vu.uAnisotropy.value = THREE.MathUtils.lerp(0.6, 0.45, params.night);
      renderer.setRenderTarget(this.volumeTarget);
      this.quad.material = this.volumeMat;
      this.quad.render(renderer);

      // --- sun screen position & visibility ---
      this.sunWorld.copy(camera.position).addScaledVector(params.sunDir, 1000);
      this.sunClip.set(this.sunWorld.x, this.sunWorld.y, this.sunWorld.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      let sunVisible = 0;
      let sunU = 0.5;
      let sunV = 0.5;
      if (this.sunClip.w > 0) {
        sunU = this.sunClip.x / this.sunClip.w * 0.5 + 0.5;
        sunV = this.sunClip.y / this.sunClip.w * 0.5 + 0.5;
        const margin = 0.55;
        const inside = sunU > -margin && sunU < 1 + margin && sunV > -margin && sunV < 1 + margin;
        if (inside) {
          const edge = Math.min(sunU + margin, 1 + margin - sunU, sunV + margin, 1 + margin - sunV);
          sunVisible = THREE.MathUtils.smoothstep(edge, 0, 0.35);
        }
      }
      // Camera-facing weight: fade god rays as the sun leaves the view axis.
      this.tmpDir.copy(params.sunDir).normalize();
      camera.getWorldDirection(this.lightDir);
      sunVisible *= THREE.MathUtils.smoothstep(this.lightDir.dot(this.tmpDir), -0.1, 0.35);
      sunVisible *= THREE.MathUtils.smoothstep(params.sunDir.y, -0.08, 0.04);

      const aspect = this.width / this.height;
      if (sunVisible > 0.001) {
        const ru = this.raysMat.uniforms;
        ru.uVolume.value = this.volumeTarget.texture;
        ru.uSunUv.value.set(sunU, sunV);
        ru.uAspect.value = aspect;
        renderer.setRenderTarget(this.raysTarget);
        this.quad.material = this.raysMat;
        this.quad.render(renderer);
      }

      // --- composite to the canvas ---
      const cu = this.compositeMat.uniforms;
      cu.uScene.value = target.texture;
      cu.uVolume.value = this.volumeTarget.texture;
      cu.uRays.value = this.raysTarget.texture;
      cu.uSunColor.value.copy(params.sunColor);
      cu.uHazeColor.value.copy(params.hazeColor);
      cu.uStrength.value = params.strength;
      cu.uRayStrength.value = 0.3 * params.strength;
      cu.uSunVisible.value = sunVisible;
      cu.uSunUv.value.set(sunU, sunV);
      cu.uAspect.value = aspect;
      cu.uNight.value = params.night;
      renderer.setRenderTarget(null);
      this.quad.material = this.compositeMat;
      this.quad.render(renderer);
      return true;
    } catch (error) {
      console.warn("Volumetric lighting disabled:", error);
      this.failed = true;
      renderFlags.mainTarget = null;
      renderer.setRenderTarget(null);
      return false;
    }
  }

  dispose() {
    this.sceneTarget?.dispose();
    this.volumeTarget.dispose();
    this.raysTarget.dispose();
    this.shadowFallback.dispose();
    this.volumeMat.dispose();
    this.raysMat.dispose();
    this.compositeMat.dispose();
    this.quad.dispose();
  }
}
