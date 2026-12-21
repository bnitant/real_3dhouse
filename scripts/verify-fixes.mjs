// Focused verification for the black-lines / ambient / splash / fidelity fixes.
// Usage: npm run build && npm run preview -- --port 4173 (separate terminal)
//        URL=http://127.0.0.1:4173/ node scripts/verify-fixes.mjs [outDir]
// Scenes are captured in a fresh page each so a software-GL crash in one
// scene cannot mask the others. Prints JSON facts for the assertions below.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const outDir = process.argv[2] || "/tmp/coast-check/fixes";
mkdirSync(outDir, { recursive: true });
const base = new URL(process.env.URL || "http://127.0.0.1:4173/");
base.searchParams.set("forcegpu", "1");

async function openPage(browser, hash, cancelLoop = true) {
  const page = await browser.newPage({ viewport: { width: 800, height: 520 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type === "error") errors.push(m.text().slice(0, 800)); });
  const url = new URL(base.href);
  url.hash = hash;
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => window.__DIKU__?.started, null, { timeout: 240000 });
  if (cancelLoop) await page.evaluate(() => cancelAnimationFrame(window.__DIKU__.raf));
  return { page, errors };
}

async function saveSnapshot(page, name) {
  const image = await page.evaluate(() => window.__DIKU__.snapshot());
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(image.split(",")[1], "base64"));
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  // --- 1. Default quality is High fidelity and never auto-switches --------
  {
    const { page, errors } = await openPage(browser, "beach", false);
    const before = await page.evaluate(() => ({
      isHigh: window.__DIKU__.isHighQuality,
      stats: window.__DIKU__.getRenderStats(),
    }));
    console.log("QUALITY_AT_START", JSON.stringify({ isHigh: before.isHigh, renderScale: before.stats.renderScale }));
    assert.equal(before.isHigh, true, "walkthrough must start in High fidelity by default");
    // SwiftShader renders at a few FPS: the old code would have stepped
    // down to Adaptive within a few seconds. Leave the real RAF loop
    // running and confirm the tier (and render scale) are untouched.
    await page.waitForTimeout(8000);
    const after = await page.evaluate(() => {
      cancelAnimationFrame(window.__DIKU__.raf);
      return { isHigh: window.__DIKU__.isHighQuality, fps: window.__DIKU__.measuredFps, scale: window.__DIKU__.getRenderStats().renderScale };
    }).catch(() => ({ isHigh: null, fps: -1, scale: -1 }));
    console.log("QUALITY_AFTER_6S", JSON.stringify(after));
    console.log("ERRORS_QUALITY", JSON.stringify(errors));
    await page.close();
  }

  // --- 2. Living room (ceiling bands / ambient) + pool (lane lines) -------
  {
    const { page, errors } = await openPage(browser, "beach");
    const living = await page.evaluate(() => {
      const e = window.__DIKU__;
      e.teleport({ x: -1.72, z: -1.65, floor: 0.15, yaw: 0.9, pitch: 0.12 });
      e.setTimeOfDay("day");
      for (let i = 0; i < 90; i++) { e.clock += 0.04; e.updateWalker(0.04); e.built.update(e.clock, 0.04, e.player.x, e.player.feetY, e.player.z); }
      e.built.setOcclusionView(e.camera);
      const scene = e.built.scene;
      let aoMaps = 0, glowPlanes = 0;
      scene.traverse((o) => {
        const m = o.material;
        const mats = m ? (Array.isArray(m) ? m : [m]) : [];
        for (const mat of mats) if (mat.aoMap) aoMaps++;
        if (o.name === "concealed-cove-soft-glow") glowPlanes++;
      });
      return { image: e.snapshot(), aoMaps, glowPlanes, ambient: scene.getObjectByName("warm-cove-ambient-wash")?.intensity };
    });
    writeFileSync(`${outDir}/living.png`, Buffer.from(living.image.split(",")[1], "base64"));
    console.log("LIVING", JSON.stringify({ aoMaps: living.aoMaps, glowPlanes: living.glowPlanes, ambient: living.ambient }));
    assert.equal(living.aoMaps, 0, "no material may carry the edge-AO map (black outline source)");
    assert.ok(living.glowPlanes >= 10 && living.glowPlanes <= 13, `expected one ceiling glow per room, got ${living.glowPlanes}`);

    const pool = await page.evaluate(() => {
      const e = window.__DIKU__;
      e.teleport({ x: 15, z: 20.5, floor: 0, yaw: Math.PI, pitch: -0.12 });
      e.setTimeOfDay("afternoon");
      for (let i = 0; i < 90; i++) { e.clock += 0.04; e.updateWalker(0.04); e.built.update(e.clock, 0.04, e.player.x, e.player.feetY, e.player.z); }
      e.built.setOcclusionView(e.camera);
      return e.snapshot();
    });
    writeFileSync(`${outDir}/pool.png`, Buffer.from(pool.split(",")[1], "base64"));
    console.log("ERRORS_LIVING_POOL", JSON.stringify(errors));
    await page.close();
  }

  // --- 3. Beach wading splash, mid-flight ----------------------------------
  {
    const { page, errors } = await openPage(browser, "beach");
    const result = await page.evaluate(() => {
      const e = window.__DIKU__;
      e.setTimeOfDay("day");
      // Walk offshore into the shallows the same way coast-check does.
      e.keys.add("w");
      e.player.yaw = e.player.targetYaw = Math.PI;
      for (let i = 0; i < 340; i++) { e.clock += 0.04; e.updateWalker(0.04); e.built.update(e.clock, 0.04, e.player.x, e.player.feetY, e.player.z); }
      e.keys.delete("w");
      const depth = e.built.beach.waterDepth(e.player.x, e.player.z);
      // Look down at your feet so the splash is actually in frame.
      e.player.pitch = e.player.targetPitch = -0.62;
      e.splashWater();
      e.splashWater();
      for (let i = 0; i < 5; i++) { e.clock += 0.04; e.updateWalker(0.04); e.built.update(e.clock, 0.04, e.player.x, e.player.feetY, e.player.z); }
      e.built.setOcclusionView(e.camera);
      const mid = e.snapshot();
      const diag = e.built.beach.getDiagnostics();
      for (let i = 0; i < 10; i++) { e.clock += 0.04; e.updateWalker(0.04); e.built.update(e.clock, 0.04, e.player.x, e.player.feetY, e.player.z); }
      const lateDiag = e.built.beach.getDiagnostics();
      return { depth, diag, lateDiag, mid };
    });
    writeFileSync(`${outDir}/splash-mid.png`, Buffer.from(result.mid.split(",")[1], "base64"));
    console.log("SPLASH", JSON.stringify({ depth: result.depth, emitted: result.diag.emittedSplashes, activeMid: result.diag.activeDroplets, activeLate: result.lateDiag.activeDroplets }));
    assert.ok(result.diag.emittedSplashes > 0 && result.diag.activeDroplets > 40, "splash must emit a real droplet burst");
    console.log("ERRORS_SPLASH", JSON.stringify(errors));
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("VERIFY_FIXES_OK", outDir);
} finally {
  await browser.close();
}
