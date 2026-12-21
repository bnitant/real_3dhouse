import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { floatGeometry } from "./safeGeometry";

/** Merge in joint-local space, so a hinge, chain or seat still moves as one part. */
export function batchRigidPart(part: T.Object3D) {
  part.updateWorldMatrix(true, true);
  const inv = part.matrixWorld.clone().invert(),
    xform = new T.Matrix4();
  const bins = new Map<T.Material, T.Mesh[]>();
  part.traverse((o) => {
    const m = o as T.Mesh;
    if (
      !m.isMesh ||
      Array.isArray(m.material) ||
      m.material.transparent ||
      !m.visible ||
      m.morphTargetInfluences ||
      (m as T.InstancedMesh).isInstancedMesh
    )
      return;
    const list = bins.get(m.material) ?? [];
    list.push(m);
    bins.set(m.material, list);
  });
  for (const [mat, list] of bins) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = floatGeometry(m.geometry);
      for (const k of Object.keys(g.attributes))
        if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
      g.applyMatrix4(xform.multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const geo = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!geo) continue;
    const mesh = new T.Mesh(geo, mat);
    mesh.castShadow = list.some((m) => m.castShadow);
    mesh.receiveShadow = true;
    mesh.name = "joint-local-batch";
    mesh.matrixAutoUpdate = false;
    list.forEach((m) => m.removeFromParent());
    part.add(mesh);
  }
}
