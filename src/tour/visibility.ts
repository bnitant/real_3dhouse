import * as T from "three";
import { isDynamic } from "./optimizeScene";

export interface Solid {
  min: number[];
  max: number[];
  color: number[];
}

/** Only authored solid wall pieces and slabs, never the bounding box of a whole room. */
export function collectSolids(root: T.Object3D): Solid[] {
  const solids: Solid[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    if (
      !m.isMesh ||
      !m.material?.isMeshStandardMaterial ||
      m.material.transparent ||
      m.material.alphaMap ||
      m.material.alphaTest ||
      isDynamic(m)
    )
      return;
    if (!m.userData.traceSolid) {
      if (m.geometry.type !== "BoxGeometry") return;
      const p = (m.geometry as T.BoxGeometry).parameters,
        dimensions = [p.width, p.height, p.depth].sort((a, b) => a - b);
      if (dimensions[0] < 0.09 || dimensions[1] < 0.65 || dimensions[2] < 2.2)
        return;
      const a = m.matrixWorld.elements;
      for (let i = 0; i < 3; i++)
        if ([0, 1, 2].filter((j) => Math.abs(a[i * 4 + j]) > 1e-7).length !== 1)
          return;
    }
    const b = new T.Box3().setFromObject(m).expandByScalar(-0.022);
    if (b.isEmpty()) return;
    solids.push({
      min: b.min.toArray(),
      max: b.max.toArray(),
      color: m.material.color.toArray(),
    });
  });
  return solids;
}

type Portal = {
  a: number;
  u: number;
  v: number;
  sign: number;
  near: number;
  loU: number;
  hiU: number;
  loV: number;
  hiV: number;
};

export function makeAntiportals(solids: Solid[], eye: number[]): Portal[] {
  const result: Portal[] = [];
  for (const s of solids) {
    const ext = s.max.map((v, i) => v - s.min[i]);
    const a = ext.indexOf(Math.min(...ext)),
      u = (a + 1) % 3,
      v = (a + 2) % 3;
    const delta = (s.min[a] + s.max[a]) * 0.5 - eye[a],
      near = Math.abs(delta);
    if (near < 0.05 || ext[u] * ext[v] < 0.04) continue;
    result.push({
      a,
      u,
      v,
      sign: Math.sign(delta),
      near,
      loU: (s.min[u] - eye[u]) / near,
      hiU: (s.max[u] - eye[u]) / near,
      loV: (s.min[v] - eye[v]) / near,
      hiV: (s.max[v] - eye[v]) / near,
    });
  }
  return result.sort((a, b) => a.near - b.near);
}

/** Containment in all five half-spaces proves the entire AABB is hidden. */
export function fullyHidden(
  lo: number[],
  hi: number[],
  eye: number[],
  portals: Portal[],
) {
  for (const { a, u, v, sign, near, loU, hiU, loV, hiV } of portals) {
    const d0 = sign * ((sign > 0 ? lo[a] : hi[a]) - eye[a]),
      d1 = sign * ((sign > 0 ? hi[a] : lo[a]) - eye[a]);
    if (d0 <= near + 0.01) continue;
    if (
      lo[u] - eye[u] < loU * (loU > 0 ? d1 : d0) ||
      hi[u] - eye[u] > hiU * (hiU < 0 ? d1 : d0)
    )
      continue;
    if (
      lo[v] - eye[v] < loV * (loV > 0 ? d1 : d0) ||
      hi[v] - eye[v] > hiV * (hiV < 0 ? d1 : d0)
    )
      continue;
    return true;
  }
  return false;
}

export class ViewCuller {
  private cells: { lo: number[]; hi: number[]; hidden: boolean }[] = [];
  private last = new T.Vector3(Infinity, Infinity, Infinity);
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  hidden = 0;
  constructor(
    root: T.Object3D,
    private solids: Solid[],
  ) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as T.Mesh;
      if (!m.isMesh || !m.frustumCulled) return;
      let ancestor: T.Object3D | null = m;
      while (ancestor && !ancestor.userData.motionBounds)
        ancestor = ancestor.parent;
      if (!m.userData.staticBounds && !ancestor) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b: T.Box3 =
        ancestor?.userData.motionBounds ??
        m.geometry
          .boundingBox!.clone()
          .applyMatrix4(m.matrixWorld)
          .expandByScalar(0.06);
      const cell = { lo: b.min.toArray(), hi: b.max.toArray(), hidden: false };
      this.cells.push(cell);
      const original = m.intersectsFrustum.bind(m);
      m.intersectsFrustum = (f) => {
        if (cell.hidden && "planes" in f) {
          // Shadow and mirror cameras must retain their own visibility. The
          // renderer reuses its Frustum object, so compare planes, not identity.
          const primary =
            f.planes[4].equals(this.frustum.planes[4]) &&
            f.planes[0].equals(this.frustum.planes[0]);
          if (primary) return false;
        }
        return "planes" in f ? f.intersectsBox(b) : original(f);
      };
    });
  }
  update(camera: T.Camera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    if (camera.position.equals(this.last)) return;
    this.last.copy(camera.position);
    const eye = this.last.toArray(),
      portals = makeAntiportals(this.solids, eye);
    this.hidden = 0;
    for (const c of this.cells) {
      c.hidden = fullyHidden(c.lo, c.hi, eye, portals);
      if (c.hidden) this.hidden++;
    }
  }
}
