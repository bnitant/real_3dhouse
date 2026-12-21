import * as T from "three";
import BakeWorker from "./irradiance.worker?worker&inline";
import type { Solid } from "./visibility";
import { volumes } from "./probeLayout";
let bakedData: Uint8Array[] = [];
export function sampleBakedLight(
  x: number,
  y: number,
  z: number,
  out: Uint8Array,
  offset: number,
) {
  const i = Math.abs(x) < 7 && y < 9 && z > -13 && z < 2.5 ? 0 : 1;
  const { min, max, size } = volumes[i];
  const input = bakedData[i];
  if (!input) {
    out[offset + 3] = 255;
    return;
  }
  const ix = Math.max(
    0,
    Math.min(
      size[0] - 1,
      Math.floor(((x - min[0]) / (max[0] - min[0])) * size[0]),
    ),
  );
  const iy = Math.max(
    0,
    Math.min(
      size[1] - 1,
      Math.floor(((y - min[1]) / (max[1] - min[1])) * size[1]),
    ),
  );
  const iz = Math.max(
    0,
    Math.min(
      size[2] - 1,
      Math.floor(((z - min[2]) / (max[2] - min[2])) * size[2]),
    ),
  );
  const at = (ix + size[0] * (iy + size[1] * iz)) * 4;
  for (let k = 0; k < 4; k++) out[offset + k] = input[at + k];
}

const white = new T.Data3DTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, 1);
white.format = T.RGBAFormat;
white.needsUpdate = true;
const uniforms = {
  uIndoorLight: { value: white },
  uAlpineLight: { value: white },
  uRayWeight: { value: 0 },
  uLightPhase: { value: new T.Vector3(0, 1, 0) },
};

export function bakeSceneLighting(scene: T.Scene, solids: Solid[]) {
  scene.traverse((o) => {
    const mat = (o as T.Mesh).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      if (
        !(
          m instanceof T.MeshStandardMaterial ||
          m instanceof T.MeshLambertMaterial
        ) ||
        m.userData.rayVolume
      )
        continue;
      const previous = m.onBeforeCompile,
        key = m.customProgramCacheKey();
      m.userData.rayVolume = true;
      m.onBeforeCompile = (s, r) => {
        previous.call(m, s, r);
        Object.assign(s.uniforms, uniforms);
        const sample = volumes.map(
          ({ min, max }, i) =>
            `texture(${i ? "uAlpineLight" : "uIndoorLight"},clamp((rayWorld-vec3(${min.map((n) => n.toFixed(2)).join(",")}))/vec3(${max.map((v, j) => (v - min[j]).toFixed(2)).join(",")}),0.,1.))`,
        );
        s.vertexShader =
          `uniform float uRayWeight;uniform highp sampler3D uIndoorLight;uniform highp sampler3D uAlpineLight;varying vec4 vTrace;\n` +
          s.vertexShader.replace(
            "#include <project_vertex>",
            `#include <project_vertex>
          vec4 rayPos=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          rayPos=instanceMatrix*rayPos;
          #endif
          vec3 rayWorld=(modelMatrix*rayPos).xyz;
          float houseMix=(1.-smoothstep(6.15,7.9,abs(rayWorld.x)))*(1.-smoothstep(7.2,10.4,rayWorld.y))*smoothstep(-14.,-12.,rayWorld.z)*(1.-smoothstep(1.6,3.5,rayWorld.z));
          vTrace=vec4(0.,0.,0.,1.); if(uRayWeight>.001)vTrace=mix(${sample[1]},${sample[0]},houseMix);`,
          );
        s.fragmentShader =
          `uniform float uRayWeight;uniform vec3 uLightPhase;varying vec4 vTrace;\n` +
          s.fragmentShader.replace(
            "#include <lights_fragment_end>",
            `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse*=mix(1.,.38+.62*vTrace.a,uRayWeight);
          reflectedLight.indirectDiffuse+=diffuseColor.rgb*dot(vTrace.rgb,uLightPhase)*uRayWeight*.42;`,
          );
      };
      m.customProgramCacheKey = () => key + "|ray-volume-1";
    }
  });
  let ready = false,
    enabled = false,
    disposed = false,
    failed = false;
  let worker: Worker | null = null;
  const textures: T.Data3DTexture[] = [];
  uniforms.uRayWeight.value = 0;
  function startBake() {
    if (worker || ready || disposed || failed) return;
    try {
      worker = new BakeWorker();
    } catch {
      failed = true;
      return;
    }
    worker.onerror = () => {
      failed = true;
      worker?.terminate();
      worker = null;
      uniforms.uRayWeight.value = 0;
    };
    worker.onmessage = (e: MessageEvent<Uint8Array<ArrayBuffer>[]>) => {
      if (disposed) return;
      bakedData = e.data;
      e.data.forEach((a, i) => {
        const [w, h, d] = volumes[i].size,
          t = new T.Data3DTexture(a, w, h, d);
        t.format = T.RGBAFormat;
        t.minFilter = t.magFilter = T.LinearFilter;
        t.unpackAlignment = 1;
        t.needsUpdate = true;
        textures.push(t);
        (i ? uniforms.uAlpineLight : uniforms.uIndoorLight).value = t;
      });
      ready = true;
      uniforms.uRayWeight.value = enabled ? 1 : 0;
      worker?.terminate();
      worker = null;
    };
    const mountain = scene.getObjectByName("park-mountain") as T.Mesh;
    mountain.updateWorldMatrix(true, false);
    const attr = mountain.geometry.attributes.position,
      vertices = new Float32Array(attr.count * 3),
      v = new T.Vector3();
    for (let i = 0; i < attr.count; i++)
      v.fromBufferAttribute(attr, i)
        .applyMatrix4(mountain.matrixWorld)
        .toArray(vertices, i * 3);
    const indices = new Uint32Array(mountain.geometry.index!.array);
    worker.postMessage({ solids, vertices, indices }, [
      vertices.buffer,
      indices.buffer,
    ]);
  }
  const phase = new T.Vector3();
  return {
    setEnabled(value: boolean) {
      enabled = value;
      if (value) startBake();
      else if (worker) {
        worker.terminate();
        worker = null;
      }
      uniforms.uRayWeight.value = ready && enabled ? 1 : 0;
    },
    get ready() {
      return ready;
    },
    update(mode: string, dt: number, strength: number) {
      phase
        .set(
          mode === "day" ? 1 : 0,
          mode === "afternoon" ? 1 : 0,
          mode === "night" ? 0.12 : 0,
        )
        .multiplyScalar(strength);
      uniforms.uLightPhase.value.lerp(phase, 1 - Math.exp(-dt * 4));
    },
    dispose() {
      disposed = true;
      bakedData = [];
      worker?.terminate();
      uniforms.uRayWeight.value = 0;
      uniforms.uIndoorLight.value = uniforms.uAlpineLight.value = white;
      textures.forEach((t) => t.dispose());
    },
  };
}
