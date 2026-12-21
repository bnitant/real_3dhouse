import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
mkdirSync("/tmp/artifact-trace", { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE ERROR", m.text().slice(0, 400)); });
  const url = new URL(process.env.URL || "http://127.0.0.1:4173/");
  url.hash = "sky-lounge";
  if (process.env.FORCE_GPU === "1") url.searchParams.set("forcegpu", "1");
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => window.__DIKU__?.started, null, { timeout: 240000 });
  await page.evaluate(() => cancelAnimationFrame(window.__DIKU__.raf));
  const save = async (name, variant) => {
    const result = await page.evaluate((variant) => {
      const e = window.__DIKU__;
      // Stable landmark views for sky and the outdoor pool.
      const pool = variant.startsWith("pool");
      e.teleport(pool
        ? { x: 15, z: 20.5, floor: 0, yaw: Math.PI, pitch: -0.12 }
        : { x: 3.55, z: -5.2, floor: 6.45, yaw: 0.1, pitch: .38 });
      e.setTimeOfDay(pool ? "afternoon" : "night");
      e.player.yaw = e.player.targetYaw = pool ? Math.PI : .1;
      e.player.pitch = e.player.targetPitch = pool ? -.12 : .38;
      const scene = e.built.scene;
      if (variant.includes("no-lines")) scene.traverse((o) => { if (o.isLine || /contrail/i.test(o.name)) o.visible = false; });
      if (variant.includes("no-traffic")) { const o = scene.getObjectByName("airplanes-sky-traffic"); if (o) o.visible = false; }
      if (variant.includes("no-aurora")) { const o = scene.getObjectByName("moving aurora"); if (o) o.visible = false; }
      if (variant.includes("no-stars")) scene.traverse((o) => { if (o.isPoints && /star/i.test(o.name)) o.visible = false; });
      if (variant.includes("no-volume") && e.volumetric) e.volumetric.failed = true;
      for (let i = 0; i < 180; i++) {
        e.clock += .04;
        e.player.pitch = e.player.targetPitch;
        e.updateWalker(.04);
        e.built.update(e.clock, .04, e.player.x, e.player.feetY, e.player.z);
      }
      e.updateTelescopeCamera?.(.04);
      e.camera.position.set(pool ? 15 : 3.55, pool ? 1.75 : 7.7, pool ? 20.5 : -5.2);
      e.camera.rotation.set(pool ? -.12 : .38, pool ? Math.PI : .1, 0);
      e.camera.updateMatrixWorld(true);
      e.built.setOcclusionView(e.camera);
      e.renderView();
      const lines = [];
      scene.traverse((o) => { if (o.isLine || /contrail/i.test(o.name)) lines.push({ name: o.name, visible: o.visible, count: o.geometry?.attributes?.position?.count, material: o.material?.type, opacity: o.material?.opacity }); });
      return { image: e.snapshot(), lines, stats: e.getRenderStats() };
    }, variant);
    writeFileSync(`/tmp/artifact-trace/${name}.png`, Buffer.from(result.image.split(",")[1], "base64"));
    console.log(name, JSON.stringify({ lines: result.lines, stats: result.stats }));
  };
  for (const v of ["sky", "sky-no-lines", "sky-no-traffic", "sky-no-aurora", "sky-no-volume", "pool", "pool-no-volume"]) await save(v, v);
} finally { await browser.close(); }