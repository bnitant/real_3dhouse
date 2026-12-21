import * as T from "three";
import { sampleBakedLight } from "./rayLighting";

/** Vertex-lit fallback for software GPUs. The static transport is cached in
 * normalized vertex attributes, avoiding shadow and irradiance texture reads. */
export function lowPowerShading(scene: T.Scene) {
  const uniforms = {
    uSunTint: { value: new T.Color() },
    uSkyTint: { value: new T.Color() },
    uSunVector: { value: new T.Vector3() },
    uTransport: { value: 0 },
    uSeason: { value: new T.Vector3() },
  };
  const entries: { mesh: T.Mesh; original: T.Material; lean: T.Material }[] =
    [];
  const cache = new Map<string, T.MeshBasicMaterial>();
  const pending: T.BufferGeometry[] = [];
  let enabled = false,
    queueIndex = 0,
    vertexIndex = 0;
  scene.traverse((o) => {
    const m = o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const original = m.material;
    if (
      !(
        original.isMeshStandardMaterial ||
        (original as unknown as T.MeshLambertMaterial).isMeshLambertMaterial
      )
    )
      return;
    // Preserve the terrain shader, displaced sill heights, transport volumes,
    // emissive animation, mirrors, particle systems and water shaders.
    if (
      m.name === "alpine-cliff-patch" ||
      m.name === "park-mountain" ||
      original.userData.sign ||
      original.userData.preserveDetail ||
      original.emissive.getHex() !== 0
    )
      return;
    const staticCell = m.name === "adaptive-spatial-batch";
    if (staticCell) {
      const attr = new T.BufferAttribute(
        new Uint8Array(m.geometry.attributes.position.count * 4),
        4,
        true,
      );
      m.geometry.setAttribute("bakedTransport", attr);
      pending.push(m.geometry);
    }
    const key = original.uuid + (staticCell ? "s" : "d");
    let lean = cache.get(key);
    if (!lean) {
      lean = new T.MeshBasicMaterial({
        map: original.map,
        color: original.color,
        vertexColors: original.vertexColors,
        alphaMap: original.alphaMap,
        alphaTest: original.alphaTest,
        transparent: original.transparent,
        opacity: original.opacity,
        side: original.side,
        depthWrite: original.depthWrite,
        depthTest: original.depthTest,
        polygonOffset: original.polygonOffset,
        polygonOffsetFactor: original.polygonOffsetFactor,
        polygonOffsetUnits: original.polygonOffsetUnits,
      });
      lean.forceSinglePass = true;
      // The atlas transform is shared with the detailed spatial batch.
      const atlasHook = staticCell ? original.userData.atlasCompile : null;
      lean.onBeforeCompile = (s, r) => {
        if (atlasHook) atlasHook(s, r);
        Object.assign(s.uniforms, uniforms);
        s.vertexShader =
          `uniform vec3 uSunTint,uSkyTint,uSunVector,uSeason;uniform float uTransport;varying vec3 vSoftLight;${staticCell ? "attribute vec4 bakedTransport;" : ""}\n` +
          s.vertexShader.replace(
            "#include <project_vertex>",
            `#include <project_vertex>
          vec3 ecoNormal=normal;
          #ifdef USE_INSTANCING
          ecoNormal=mat3(instanceMatrix)*ecoNormal;
          #endif
          ecoNormal=normalize(mat3(modelMatrix)*ecoNormal);
          vec4 cached=${staticCell ? "bakedTransport" : "vec4(0.,0.,0.,1.)"};
          float openness=mix(1.,.38+.62*cached.a,uTransport);
          float diffuse=max(0.,dot(ecoNormal,uSunVector));
          vSoftLight=uSkyTint*(.55+.45*max(ecoNormal.y,0.))*openness+uSunTint*(diffuse*openness)+vec3(.94,.88,.78)*dot(cached.rgb,uSeason)*uTransport*.5;`,
          );
        s.fragmentShader =
          "varying vec3 vSoftLight;\n" +
          s.fragmentShader.replace(
            "#include <color_fragment>",
            "#include <color_fragment>\ndiffuseColor.rgb*=vSoftLight;",
          );
      };
      lean.customProgramCacheKey = () => `vertex-lit-${staticCell ? 1 : 0}`;
      cache.set(key, lean);
    }
    entries.push({ mesh: m, original, lean });
  });
  return {
    setEnabled(on: boolean) {
      if (enabled === on) return;
      enabled = on;
      for (const e of entries) e.mesh.material = on ? e.lean : e.original;
    },
    update(
      sun: T.Color,
      sky: T.Color,
      direction: T.Vector3,
      intensity: number,
      mode: string,
      rays: boolean,
      ready: boolean,
    ) {
      if (!enabled) return;
      uniforms.uSkyTint.value
        .copy(sky)
        .multiplyScalar(0.65)
        .addScalar(mode === "night" ? 0.18 : 0.37);
      uniforms.uSunTint.value.copy(sun).multiplyScalar(intensity * 0.49);
      uniforms.uSunVector.value.copy(direction).normalize();
      uniforms.uSeason.value.set(
        mode === "day" ? 1 : 0,
        mode === "afternoon" ? 1 : 0,
        mode === "night" ? 0.12 : 0,
      );
      if (ready && rays && queueIndex < pending.length) {
        const deadline = performance.now() + 2;
        while (queueIndex < pending.length && performance.now() < deadline) {
          const geo = pending[queueIndex],
            pos = geo.attributes.position,
            attr = geo.attributes.bakedTransport;
          const end = Math.min(pos.count, vertexIndex + 1500);
          for (; vertexIndex < end; vertexIndex++)
            sampleBakedLight(
              pos.getX(vertexIndex),
              pos.getY(vertexIndex),
              pos.getZ(vertexIndex),
              attr.array as Uint8Array,
              vertexIndex * 4,
            );
          if (vertexIndex === pos.count) {
            attr.needsUpdate = true;
            queueIndex++;
            vertexIndex = 0;
          }
        }
      }
      uniforms.uTransport.value =
        rays && ready && queueIndex === pending.length ? 1 : 0;
    },
    dispose() {
      cache.forEach((m) => m.dispose());
    },
  };
}
