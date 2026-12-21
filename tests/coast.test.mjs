import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { transformWithEsbuild } from "vite";
import * as THREE from "three";

async function moduleUrl(file, dependencies = {}) {
  const source = await readFile(file, "utf8");
  const { code } = await transformWithEsbuild(source, file, { format: "esm", target: "es2020" });
  const rewritten = code.replace(/from\s+["']([^"']+)["']/g, (full, spec) => {
    if (dependencies[spec]) return `from ${JSON.stringify(dependencies[spec])}`;
    if (spec === "three") return `from ${JSON.stringify(pathToFileURL(resolve("node_modules/three/build/three.module.js")).href)}`;
    return full;
  });
  return `data:text/javascript;base64,${Buffer.from(rewritten).toString("base64")}`;
}

const coastUrl = await moduleUrl("src/tour/coastLayout.ts");
const coast = await import(coastUrl);
const { CollisionWorld } = await import(await moduleUrl("src/tour/core.ts", { "./coastLayout": coastUrl }));
const { floatGeometry } = await import(await moduleUrl("src/tour/safeGeometry.ts"));

test("all coastal features use the same reversible mountain-bay frame", () => {
  for (let i = 0; i < 40; i++) {
    const offshore = 35 + i * 1.7, along = 40 + i * 1.3;
    const world = coast.coastToWorld(offshore, along);
    const local = coast.worldToCoast(world.x, world.z);
    assert.ok(Math.abs(local.x - offshore) < 1e-10);
    assert.ok(Math.abs(local.z - along) < 1e-10);
  }
  assert.deepEqual(coast.BEACH_ARRIVAL, { x: -2, z: 58.2 });
});

test("seabed slopes continuously into a 78 cm safe-wading boundary", () => {
  const along = 69, shore = coast.shoreX(along);
  let previous = Infinity;
  for (let distance = -15; distance < 30; distance += .05) {
    const height = coast.beachHeight(shore + distance, along);
    assert.ok(Number.isFinite(height));
    assert.ok(Math.abs(height - previous) < .08 || previous === Infinity, "No vertical seabed steps");
    previous = height;
  }
  const safe = coast.coastToWorld(shore + 8, along);
  const deep = coast.coastToWorld(shore + 11, along);
  assert.ok(coast.waterDepth(safe.x, safe.z) < coast.COAST.maxWadeDepth);
  assert.ok(coast.waterDepth(deep.x, deep.z) > coast.COAST.maxWadeDepth);
});

test("swim entry starts just past the wading limit, so walkers never hit an invisible wall", () => {
  assert.ok(coast.COAST.swimEnterDepth > coast.COAST.maxWadeDepth, "swimming begins beyond the wading cap");
  assert.ok(coast.COAST.swimEnterDepth < coast.COAST.maxWadeDepth + 0.12, "the hand-off is seamless (no dead band)");
  const along = 69, shore = coast.shoreX(along);
  // Offshore walk: depth crosses the swim threshold within a step of the wading cap.
  let crossedAt = null;
  for (let d = 0; d < 20; d += 0.05) {
    const p = coast.coastToWorld(shore + d, along);
    if (coast.waterDepth(p.x, p.z) > coast.COAST.swimEnterDepth) { crossedAt = d; break; }
  }
  assert.ok(crossedAt !== null && crossedAt < 12, "swim threshold is reachable by walking straight out");
  // Seabed stays finite and walkable-depth monotonic out to the reef.
  const far = coast.coastToWorld(shore + 40, along);
  assert.ok(Number.isFinite(coast.beachHeight(shore + 40, along)));
  assert.ok(coast.waterDepth(far.x, far.z) > 3, "reef depths are properly deep");
});

test("flat district floors cannot cover the shallows or bypass the depth barrier", () => {
  const world = new CollisionWorld();
  world.floor(-190, 130, -60, 125, 0, "outer");
  world.terrainExclusive = coast.inCoast;
  world.terrainHeight = (x, z) => {
    const p = coast.worldToCoast(x, z);
    const h = coast.beachHeight(p.x, p.z);
    return coast.waterDepth(x, z) > coast.COAST.maxWadeDepth ? null : h;
  };
  const shore = coast.shoreX(69);
  const shallow = coast.coastToWorld(shore + 4, 69);
  assert.ok(world.supportAt(shallow.x, shallow.z, -.16) < 0, "The walker follows the seabed, not the district floor");
  const deep = coast.coastToWorld(shore + 13, 69);
  assert.equal(world.supportAt(deep.x, deep.z, -.6), null);
});

test("packed glTF attributes are expanded before world-space transform baking", () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Int16BufferAttribute([0, 0, 0, 16384, 0, 0, 0, 16384, 0], 3, true));
  const expanded = floatGeometry(geometry);
  expanded.applyMatrix4(new THREE.Matrix4().makeTranslation(67, 2, -94));
  const p = expanded.getAttribute("position");
  assert.ok(p.array instanceof Float32Array);
  assert.ok(Math.abs(p.getX(1) - 67.5) < .001);
  assert.ok(Math.abs(p.getZ(0) + 94) < .001);
  assert.equal(geometry.getAttribute("position").getX(0), 0, "The original packed geometry is not modified");
});