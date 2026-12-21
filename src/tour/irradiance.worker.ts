import {
  BufferGeometry,
  BufferAttribute,
  DoubleSide,
  Ray,
  Vector3,
} from "three";
import { MeshBVH, CENTER } from "three-mesh-bvh";
import type { Solid } from "./visibility";
import { volumes } from "./probeLayout";

// The transport cache is baked off the render thread from real scene geometry.
// RGB = one-bounce irradiance for each sun preset, A = visible sky fraction.
self.onmessage = (
  event: MessageEvent<{
    solids: Solid[];
    vertices: Float32Array;
    indices: Uint32Array;
  }>,
) => {
  const { solids, vertices, indices } = event.data;
  const positions: number[] = [],
    colors: number[] = [];
  const corners = [
    0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5, 0,
    1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7,
  ];
  for (const solid of solids) {
    for (const id of corners)
      positions.push(
        (id & 1 ? solid.max : solid.min)[0],
        (id & 2 ? solid.max : solid.min)[1],
        (id & 4 ? solid.max : solid.min)[2],
      );
    for (let i = 0; i < 12; i++)
      colors.push(solid.color.reduce((a, b) => a + b, 0) / 3);
  }
  const wallTriangles = positions.length / 9;
  for (const i of indices)
    positions.push(vertices[i * 3], vertices[i * 3 + 1], vertices[i * 3 + 2]);
  positions.push(
    -140,
    -0.08,
    -100,
    -140,
    -0.08,
    140,
    140,
    -0.08,
    140,
    -140,
    -0.08,
    -100,
    140,
    -0.08,
    140,
    140,
    -0.08,
    -100,
  );
  const geo = new BufferGeometry();
  geo.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  const tree = new MeshBVH(geo, { strategy: CENTER, indirect: true });
  const suns = [
    new Vector3(24, 6.5, 11),
    new Vector3(-25, 5.5, -8),
    new Vector3(16, 28, -14),
  ].map((v) => v.normalize());
  const paths = Array.from({ length: 24 }, (_, i) => {
    const y = 1 - (i + 0.5) / 12,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996323;
    return new Vector3(r * Math.cos(a), y, r * Math.sin(a));
  });
  const ray = new Ray(),
    shadow = new Ray(),
    n = new Vector3();
  const output = volumes.map(({ min, max, size }) => {
    const data = new Uint8Array(size[0] * size[1] * size[2] * 4);
    for (let z = 0; z < size[2]; z++)
      for (let y = 0; y < size[1]; y++)
        for (let x = 0; x < size[0]; x++) {
          ray.origin.set(
            min[0] + ((x + 0.5) * (max[0] - min[0])) / size[0],
            min[1] + ((y + 0.5) * (max[1] - min[1])) / size[1],
            min[2] + ((z + 0.5) * (max[2] - min[2])) / size[2],
          );
          let sky = 0;
          const light = [0, 0, 0];
          for (const dir of paths) {
            ray.direction.copy(dir);
            const hit = tree.raycastFirst(ray, DoubleSide, 0.015, 240);
            if (!hit?.face) {
              if (dir.y > 0) sky++;
              continue;
            }
            n.copy(hit.face.normal);
            if (n.dot(dir) > 0) n.negate();
            shadow.origin.copy(hit.point).addScaledVector(n, 0.025);
            const albedo =
              (hit.faceIndex ?? 0) < wallTriangles
                ? colors[hit.faceIndex!]
                : 0.34;
            for (let m = 0; m < 3; m++) {
              const cosine = n.dot(suns[m]);
              if (cosine <= 0) continue;
              shadow.direction.copy(suns[m]);
              if (!tree.raycastFirst(shadow, DoubleSide, 0.015, 240))
                light[m] += albedo * cosine;
            }
          }
          const at = 4 * (x + size[0] * (y + size[1] * z));
          for (let m = 0; m < 3; m++)
            data[at + m] = Math.min(
              255,
              Math.round((light[m] / paths.length) * 510),
            );
          data[at + 3] = Math.round((sky * 255) / 12);
        }
    return data;
  });
  self.postMessage(output, { transfer: output.map((a) => a.buffer) });
};
