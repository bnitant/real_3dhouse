// NASA/JSC IGOAL station, optimized offline, retaining its original materials.
// node scripts/prepare-iss-igoal.mjs /tmp/iss-igoal.glb
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join, prune, weld, simplify, textureCompress, meshopt } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import draco from "draco3dgltf";
import sharp from "sharp";
import { mkdir, stat } from "node:fs/promises";

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco.createDecoderModule(),
  "meshopt.encoder": MeshoptEncoder,
});
const doc = await io.read(process.argv[2] || "/tmp/iss-igoal.glb");
for (const extension of doc.getRoot().listExtensionsUsed()) {
  if (extension.extensionName === "KHR_draco_mesh_compression") extension.dispose();
}
// Tiny fasteners/handrails account for over two million triangles. Keep the
// authentic station components and their NASA textures, omit subpixel hardware.
for (const node of doc.getRoot().listNodes()) {
  if (/Detail|Handrail|Connector|Trunnion|Standoff|Bolt|Strap|Latch|Hinge|Cable|Camera/i.test(node.getName()) && !/Array/i.test(node.getName())) node.setMesh(null);
}
// Vacuum lighting is supplied by the viewer; retain NASA's colour maps and
// trim the large terrestrial PBR map set before geometry processing.
for (const material of doc.getRoot().listMaterials()) {
  material.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
}
await doc.transform(
  prune(),
  dedup(),
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.008 }),
  flatten(),
  join({ keepNamed: false }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], quality: 80 }),
  prune(),
);
let triangles = 0;
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) triangles += (prim.getIndices()?.getCount() || prim.getAttribute("POSITION").getCount()) / 3;
}
console.log("Triangles:", triangles, "bounds:", getBounds(doc.getRoot().listScenes()[0]));
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
await mkdir("public/models", { recursive: true });
const output = "public/models/iss-igoal.glb";
await io.write(output, doc);
console.log(output, ((await stat(output)).size / 1048576).toFixed(2), "MiB");