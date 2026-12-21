import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Ctx } from "./context";
import { classifyCullZone } from "./occlusionCuller";
import { floatGeometry } from "./safeGeometry";

export function isDynamic(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData && cur.userData.noMerge) return true;
    const n = cur.name || "";
    if (
      n === "brass fire bowl" ||
      n === "terrace telescope" ||
      n === "terrace reflecting pool" ||
      n === "garden-basin-flow-water" ||
      n === "park-fountain-flow-water" ||
      n === "clubhouse-pool-flow-water" ||
      n === "bed3-flow-water" ||
      n === "fractal garden tree" ||
      n.includes("planar-mirror") ||
      n.includes("planar-reflection") ||
      n.includes("-fallback")
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

/**
 * Losslessly merges static meshes that share the exact same material, shadow flags
 * and renderOrder into spatially chunked batches. Drops exterior draw calls from
 * thousands down to a couple hundred without changing a single pixel.
 */
export function optimizeStaticScene(ctx: Ctx) {
  ctx.root.updateMatrixWorld(true);

  // Procedural builders often create identical materials independently. Share
  // only unanimated, ordinary materials with exactly matching render state so
  // they can enter the same lossless batch without a texture atlas.
  const canonical = new Map<string, THREE.Material>();
  const materialKeys = new WeakMap<THREE.Material, string>();
  const ignored = new Set(["uuid", "id", "name", "version", "_listeners", "userData"]);
  const materialKey = (material: THREE.Material) => {
    const cached = materialKeys.get(material);
    if (cached) return cached;
    const fields = material as unknown as Record<string, unknown>;
    const key = Object.keys(fields).sort().filter((name) => !ignored.has(name)).map((name) => {
      const value = fields[name];
      if (typeof value === "function") return "";
      if ((value as THREE.Texture | null)?.isTexture) return `${name}:texture:${(value as THREE.Texture).uuid}`;
      return `${name}:${JSON.stringify(value)}`;
    }).join("|");
    materialKeys.set(material, key);
    return key;
  };

  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      key: string;
      meshes: THREE.Mesh[];
    }
  >();

  ctx.root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    if ((obj as THREE.InstancedMesh).isInstancedMesh) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (obj.type === "Reflector") return;
    if (Array.isArray(m.material)) return;
    if (!m.visible) return;
    if (isDynamic(m)) return;
    m.userData.staticBounds = true;

    // Keep transparent/alpha-blended surfaces as authored objects. Combining
    // distant curtains, glows, glass, spray or water changes transparent sort
    // order and can produce screen-wide stippled black overlap artifacts.
    if (
      m.material.transparent ||
      !m.material.depthWrite ||
      m.material.opacity < 0.999 ||
      (m.material as THREE.ShaderMaterial).isShaderMaterial ||
      m.material.alphaTest > 0
    ) return;

    const ordinary = m.material;
    if (ordinary.onBeforeCompile === THREE.Material.prototype.onBeforeCompile &&
      Object.keys(ordinary.userData).length === 0 &&
      !((ordinary as THREE.MeshStandardMaterial).emissive?.getHex()) &&
      ["MeshStandardMaterial", "MeshLambertMaterial", "MeshBasicMaterial"].includes(ordinary.type)) {
      const key = materialKey(ordinary);
      const shared = canonical.get(key);
      if (shared) m.material = shared;
      else canonical.set(key, ordinary);
    }

    const geo = m.geometry;
    if (!geo || !geo.attributes.position) return;
    // Skip materials with morph targets or custom onBeforeRender callbacks.
    if (m.morphTargetInfluences || m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    // Keep custom-displaced walls/floors/terrain separated from un-displaced flat meshes, and
    // group into coarse 16 m spatial cells so Three.js frustum culling stays effective!
    const wp = new THREE.Vector3();
    m.getWorldPosition(wp);
    const zone = classifyCullZone(m);
    const cellXZ = Math.abs(wp.x)<7 && wp.z<2 && wp.z>-13 ? 3.2 : 12;
    const cx = Math.floor(wp.x / cellXZ);
    const cy = Math.floor(wp.y / 3.4);
    const cz = Math.floor(wp.z / cellXZ);
    const hasNormal = geo.attributes.normal ? 1 : 0;
    const hasUv = geo.attributes.uv ? 1 : 0;
    const hasColor = geo.attributes.color ? 1 : 0;
    const key = `${m.material.uuid}|${m.userData.fastMember?1:0}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}|${m.renderOrder}|${hasNormal}${hasUv}${hasColor}|${cx},${cy},${cz}|${zone}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: m.material,
        castShadow: m.castShadow,
        receiveShadow: m.receiveShadow,
        renderOrder: m.renderOrder,
        key,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(m);
  });

  const mergedGroup = new THREE.Group();
  mergedGroup.name = "static-batched-geometry";

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const prepared: THREE.BufferGeometry[] = [];
    const toRemove: THREE.Mesh[] = [];

    for (const m of bucket.meshes) {
      const clone = floatGeometry(m.geometry);
      // Keep only standard compatible attributes so mergeGeometries never rejects a pair.
      const keep = new Set(["position", "normal", "uv", "color"]);
      for (const attrName of Object.keys(clone.attributes)) {
        if (!keep.has(attrName)) clone.deleteAttribute(attrName);
      }
      clone.applyMatrix4(m.matrixWorld);
      if (!clone.attributes.normal) clone.computeVertexNormals();
      // Handle negative-determinant mirrored transforms (flip winding so faces stay outward).
      if (m.matrixWorld.determinant() < 0) {
        const pos = clone.attributes.position as THREE.BufferAttribute;
        const nor = clone.attributes.normal as THREE.BufferAttribute;
        const uv = clone.attributes.uv as THREE.BufferAttribute | undefined;
        for (let i = 0; i < pos.count; i += 3) {
          const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
          pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
          pos.setXYZ(i + 2, x1, y1, z1);
          const nx1 = nor.getX(i + 1), ny1 = nor.getY(i + 1), nz1 = nor.getZ(i + 1);
          nor.setXYZ(i + 1, nor.getX(i + 2), nor.getY(i + 2), nor.getZ(i + 2));
          nor.setXYZ(i + 2, nx1, ny1, nz1);
          if (uv) {
            const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
            uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
            uv.setXY(i + 2, u1, v1);
          }
        }
      }
      prepared.push(clone);
      toRemove.push(m);
    }

    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!merged) continue;

    const zone = bucket.key.split("|").pop() ?? "architecture";
    const batch = new THREE.Mesh(merged, bucket.material);
    batch.castShadow = bucket.castShadow;
    batch.receiveShadow = bucket.receiveShadow;
    batch.renderOrder = bucket.renderOrder;
    batch.name = `static-batch-${zone}`;
    batch.userData.cullZone = zone;
    batch.userData.staticBounds = true;
    batch.userData.fastMember = bucket.meshes[0].userData.fastMember;
    batch.matrixAutoUpdate = false;
    mergedGroup.add(batch);

    for (const m of toRemove) {
      m.parent?.remove(m);
    }
  }

  ctx.root.add(mergedGroup);
}
