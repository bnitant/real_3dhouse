import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

async function loadTs(relativePath, extraModules = {}) {
  const url = new URL(relativePath, import.meta.url);
  const source = await readFile(url, "utf8");
  const { code } = await transformWithEsbuild(source, url.pathname, { format: "esm", target: "es2020" });
  const rewritten = code.replace(/from\s+["']([^"']+)["']/g, (full, spec) => {
    if (spec === "three") return "from " + JSON.stringify(pathToFileURL(path.resolve("node_modules/three/build/three.module.js")).href);
    return full;
  });
  void extraModules;
  return import(`data:text/javascript;base64,${Buffer.from(rewritten).toString("base64")}`);
}

const { heightValue } = await loadTs("../src/tour/proceduralTextures.ts");
const { generateSkeleton } = await loadTs("../src/tour/treeSkeleton.ts");
const { poissonDisk2D, turbulenceField } = await loadTs("../src/tour/pilotMath.ts");

test("Poisson disk sampling is deterministic and respects minimum spacing", () => {
  const a = poissonDisk2D(4, 4, 0.3, 934, 120);
  const b = poissonDisk2D(4, 4, 0.3, 934, 120);
  assert.deepEqual(a, b);
  assert.ok(a.length > 40, `expected a useful particle distribution, got ${a.length}`);
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i].x >= 0 && a[i].x < 4 && a[i].y >= 0 && a[i].y < 4);
    for (let j = i + 1; j < a.length; j++) {
      assert.ok(Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y) >= 0.3 - 1e-8);
    }
  }
});

test("turbulence and flow fields are finite, bounded and tileable", () => {
  for (let i = 0; i < 32; i++) {
    const u = i / 32, v = (i * 7 % 32) / 32;
    const field = turbulenceField(u, v);
    assert.ok(Math.abs(Math.hypot(field[0], field[1]) - 1) < 1e-8);
    assert.ok(field[2] >= 0 && field[2] <= 1 && field[3] >= 0 && field[3] <= 1);
    const wrappedU = turbulenceField(u + 1, v);
    const wrappedV = turbulenceField(u, v + 1);
    for (let c = 0; c < 4; c++) {
      assert.ok(Math.abs(field[c] - wrappedU[c]) < 1e-8);
      assert.ok(Math.abs(field[c] - wrappedV[c]) < 1e-8);
    }
  }
});

test("procedural height maps are bounded in [0, 1] and varied", () => {
  for (const kind of ["plaster", "wood", "stone", "weave", "soil", "grass", "aggregate"]) {
    let min = Infinity, max = -Infinity;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const h = heightValue(kind, x / 64, y / 64);
        assert.ok(Number.isFinite(h) && h >= 0 && h <= 1, `${kind} height out of range: ${h}`);
        min = Math.min(min, h);
        max = Math.max(max, h);
      }
    }
    assert.ok(max - min > 0.2, `${kind} should have meaningful relief contrast`);
  }
});

test("fractal skeleton branches recursively to expected branch and foliage counts", () => {
  const skel = generateSkeleton({ soilY: 0.2, trunkLength: 0.8, trunkRadius: 0.1, depth: 4, spread: 0.7, upBias: 0.2, seed: 42, leafCardSize: 0.4 });
  // Depth 4 with 3 forks on the main crown and 2 forks below: 1 + 3 + 6 + 12 + 24 = 46 twigs.
  assert.equal(skel.twigs.length, 46);
  assert.equal(skel.anchors.length, 48);
  for (const t of skel.twigs) {
    for (const v of [t.start, t.end]) assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z));
    assert.ok(t.radius > 0);
  }
});

test("skeleton fits the requested canopy height and horizontal spread envelope", () => {
  const skel = generateSkeleton({
    soilY: 0.3, trunkLength: 0.4, trunkRadius: 0.05, depth: 3, spread: 1.1, upBias: 0.05,
    seed: 77, maxCanopyHeight: 0.6, maxSpread: 0.4, leafCardSize: 0.12,
  });
  for (const t of skel.twigs) {
    assert.ok(t.end.y <= 0.3 + 0.6 + 1e-6);
    assert.ok(Math.hypot(t.end.x, t.end.z) <= 0.4);
  }
  for (const a of skel.anchors) {
    assert.ok(a.pos.y <= 0.3 + 0.6 + 1e-6);
    assert.ok(Math.hypot(a.pos.x, a.pos.z) <= 0.4);
  }
});
