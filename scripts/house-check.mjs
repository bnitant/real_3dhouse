import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
mkdirSync("/tmp/coast-check", { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 520 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 1200)); });
  const url = new URL(process.env.URL || "http://127.0.0.1:4173/");
  url.hash = "beach";
  url.searchParams.set("forcegpu", "1");
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => window.__DIKU__?.started, null, { timeout: 240000 });
  await page.evaluate(() => cancelAnimationFrame(window.__DIKU__.raf));
  const scenes = [
    { id: "arrival", x: .75, z: 14.64, floor: 0, yaw: 0, mode: "afternoon", pitch: .1 },
    { id: "living", x: -1.72, z: -1.65, floor: .15, yaw: .9, mode: "day", pitch: .12 },
    { id: "living-night", x: -1.72, z: -1.65, floor: .15, yaw: .9, mode: "night", pitch: .3 },
    { id: "pool", x: 15, z: 20.5, floor: 0, yaw: Math.PI, mode: "afternoon", pitch: -.12 },
    { id: "waterfall", x: -6.4, z: 32, floor: 0, yaw: 1.8, mode: "day", pitch: .35 },
    { id: "cliff-surf", x: -25, z: 67, floor: .4, yaw: Math.PI * .7, mode: "afternoon", pitch: .12 },
  ];
  for (const stop of scenes) {
    const result = await page.evaluate((stop) => {
      const e = window.__DIKU__;
      e.teleport(stop);
      e.setTimeOfDay(stop.mode);
      for (let i = 0; i < 90; i++) {
        e.clock += .04;
        e.updateWalker(.04);
        e.built.update(e.clock, .04, e.player.x, e.player.feetY, e.player.z);
      }
      e.built.setOcclusionView(e.camera);
      const image = e.snapshot();
      const gl = e.renderer.getContext();
      const pixels = new Uint8Array(4 * 32 * 32);
      gl.readPixels(Math.floor(gl.drawingBufferWidth / 2) - 16, Math.floor(gl.drawingBufferHeight / 2) - 16, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      return { image, mean: sum / 1024, stats: e.getRenderStats() };
    }, stop);
    writeFileSync(`/tmp/coast-check/${stop.id}.png`, Buffer.from(result.image.split(",")[1], "base64"));
    delete result.image;
    console.log(stop.id, JSON.stringify(result));
    assert.ok(result.mean > 6, `${stop.id} is not a black framebuffer`);
    if (stop.id === "living-night") {
      const nightLines = await page.evaluate(() => {
        const scene = window.__DIKU__.built.scene;
        const trail = scene.getObjectByName("iss-orbital-trail");
        let contrails = 0, transparentBatches = 0;
        scene.traverse((o) => {
          if (o.name === "airplane-contrail" && o.visible) contrails++;
          if (o.name.startsWith("static-batch-") && o.material?.transparent) transparentBatches++;
        });
        return { issTrailVisible: trail?.visible, contrails, transparentBatches };
      });
      console.log("NIGHT_LINES", JSON.stringify(nightLines));
      assert.equal(nightLines.issTrailVisible, false, "No false orbital streak behind a naked-eye ISS");
      assert.equal(nightLines.contrails, 0, "Aircraft contrails do not create night-sky streaks");
      assert.equal(nightLines.transparentBatches, 0, "Transparent effects retain correct per-object sorting");
      const light = await page.evaluate(() => ({
        ambient: window.__DIKU__.built.scene.getObjectByName("warm-cove-ambient-wash")?.intensity,
        localCoveLights: window.__DIKU__.built.scene.getObjectByName("cove-wash-light-living room")?.intensity,
      }));
      console.log("COVE_LIGHT", JSON.stringify(light));
      assert.ok(light.ambient > 0 && light.ambient < .2 && light.localCoveLights > 0);
    }
    if (stop.id === "pool") {
      const water = await page.evaluate(() => {
        const o = window.__DIKU__.built.scene.getObjectByName("clubhouse-pool-flow-water");
        return { exists: !!o, transparent: o?.material.transparent, depthWrite: o?.material.depthWrite };
      });
      console.log("POOL", JSON.stringify(water));
      assert.deepEqual(water, { exists: true, transparent: false, depthWrite: true });
    }
  }
  // Exercise volumetric rendering after shadow maps have been disabled by the
  // performance fallback. The depth comparison sampler must remain valid.
  await page.evaluate(() => { const e = window.__DIKU__; e.built.limitShading(); e.renderView(); });
  console.log("HOUSE_ERRORS", JSON.stringify(errors));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}