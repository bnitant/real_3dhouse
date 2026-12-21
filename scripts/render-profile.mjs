import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";

const browser = await chromium.launch({
  args: [
    "--enable-webgl",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 650 },
  });
  const errors = [];
  page.on(
    "pageerror",
    (e) => errors.push(e.message) && console.log("PAGE", e.message),
  );
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 1600));
  });
  await page.goto(process.env.URL || "http://localhost:5173/", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: /begin the walkthrough|enter walkthrough/i })
    .first()
    .click({ timeout: 90000 });
  await page.waitForFunction(() => window.__DIKU__?.started, null, {
    timeout: 180000,
  });
  const result = await page.evaluate(async () => {
    const e = window.__DIKU__,
      r = e.renderer,
      gl = r.getContext();
    cancelAnimationFrame(e.raf);
    const s = e.built.scene;
    e.startWalkthrough({
      id: "arrival",
      label: "Avenue",
      group: "Outside",
      x: 0.75,
      z: 14.64,
      floor: 0,
      yaw: Math.atan2(0.9, 15),
      pitch: 0.02,
    });
    const testSize = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const costs = [];
    const heavy = new Map();
    const names = new Map();
    s.traverse((o) => {
      if (o.geometry) {
        names.set(o, [o.name, o.parent?.name, o.material?.type].join("|"));
      }
    });
    const render = r.renderBufferDirect.bind(r);
    r.renderBufferDirect = function (camera, scene, geo, mat, obj, group) {
      if (camera === e.camera) {
        const count =
          ((geo.index?.count ?? geo.attributes.position.count) / 3) *
          (obj.isInstancedMesh ? obj.count : 1);
        const name = names.get(obj);
        heavy.set(name, (heavy.get(name) || 0) + count);
      }
      return render(camera, scene, geo, mat, obj, group);
    };
    r.info.autoReset = false;
    for (let i = 0; i < 10; i++) {
      e.updateWalker(1 / 30);
      e.built.update(i / 30, 1 / 30, e.player.x, 0, e.player.z);
      e.built.setOcclusionView(e.camera);
      gl.finish();
      r.info.reset();
      const start = performance.now();
      r.render(s, e.camera);
      gl.finish();
      costs.push({
        ms: +(performance.now() - start).toFixed(2),
        calls: r.info.render.calls,
        triangles: r.info.render.triangles,
      });
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    r.renderBufferDirect = render;
    r.info.autoReset = true;
    e.last = performance.now() / 1000;
    e.raf = requestAnimationFrame(e.frame);
    const steadyFps = [];
    for (let i = 0; i < 6; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      steadyFps.push(e.measuredFps);
    }
    return {
      size: testSize,
      steadyFps,
      software: e.softwareGL,
      costs,
      heavy: [...heavy].sort((a, b) => b[1] - a[1]).slice(0, 15),
      meshes: names.size,
      programs: r.info.programs.length,
    };
  });
  console.log(JSON.stringify({ ...result, errors }, null, 2));
  if (process.env.OUT)
    await writeFile(
      process.env.OUT,
      JSON.stringify({ ...result, errors }, null, 2),
    );
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
