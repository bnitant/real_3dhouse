import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { transformWithEsbuild } from "vite";

async function loadData(module) {
  const path = new URL(`../src/data/${module}.ts`, import.meta.url);
  const source = await readFile(path, "utf8");
  const { code } = await transformWithEsbuild(source, path.pathname, { format: "esm", target: "es2020" });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}
const [{ ListeningQueue }, { SONGS: songs }] = await Promise.all([loadData("listeningQueue"), loadData("songs")]);

test("the supplied playlist advances in order and loops, including backwards", () => {
  assert.equal(songs.length, 26);
  assert.equal(new Set(songs.map((s) => s.id)).size, 26);
  const q = new ListeningQueue(songs.length);
  assert.equal(q.shuffled, true);
  q.toggleShuffle();
  for (let i = 0; i < songs.length; i++) {
    assert.equal(q.current, i);
    q.step(1);
  }
  assert.equal(q.current, 0);
  assert.equal(q.step(-1), 25);
});

test("shuffle finishes every track before repeating and preserves Previous at the seam", () => {
  for (const start of [0, 6, 13]) {
    const q = new ListeningQueue(songs.length, start);
    assert.equal(q.shuffled, true);
    assert.equal(q.current, start);
    for (let pass = 0; pass < 50; pass++) {
      const heard = [q.current];
      for (let i = 1; i < songs.length; i++) heard.push(q.step(1));
      assert.equal(new Set(heard).size, songs.length);
      const first = q.step(1);
      assert.notEqual(first, heard.at(-1));
      assert.equal(q.step(-1), heard.at(-1));
      assert.equal(q.step(1), first);
    }
  }
});

test("switching modes never changes the selected song", () => {
  const q = new ListeningQueue(songs.length);
  assert.equal(q.shuffled, true);
  q.select(9);
  assert.equal(q.current, 9);
  q.toggleShuffle();
  assert.equal(q.current, 9);
  assert.equal(q.step(1), 10);
  q.select(3);
  q.toggleShuffle();
  assert.equal(q.current, 3);
  assert.notEqual(q.step(1), 3);
});