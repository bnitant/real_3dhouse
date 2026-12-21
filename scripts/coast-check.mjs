import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const url = process.env.URL || "http://127.0.0.1:5173/";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
mkdirSync("/tmp/coast-check", { recursive: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 1600)); });
  const target = new URL(url);
  target.hash = "beach";
  if (process.env.FORCE_GPU === "1") target.searchParams.set("forcegpu", "1");
  await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => window.__DIKU__?.started, null, { timeout: 240000 });
  await page.evaluate(() => { cancelAnimationFrame(window.__DIKU__.raf); });
  const saveCanvas = async (name) => {
    const image = await page.evaluate(() => window.__DIKU__.snapshot());
    writeFileSync(`/tmp/coast-check/${name}.png`, Buffer.from(image.split(",")[1], "base64"));
  };
  const initial = await page.evaluate(() => {
    const e = window.__DIKU__;
    return { x: e.player.x, z: e.player.z, pose: e.getLoungePose(), stats: e.getRenderStats() };
  });
  console.log("INITIAL", JSON.stringify(initial));
  assert.ok(initial.x < 0 && initial.z > 50, "The beach is now beside the mountain, not in its old east-side location");
  assert.ok(initial.pose.nearSand, "Arrival is dry sand");

  async function render(mode, pitch = -.12) {
    return page.evaluate(({ mode, pitch }) => {
      const e = window.__DIKU__;
      e.setTimeOfDay(mode);
      e.player.pitch = e.player.targetPitch = pitch;
      e.player.yaw = e.player.targetYaw = Math.PI;
      for (let i = 0; i < 75; i++) {
        e.clock += .04;
        e.updateWalker(.04);
        e.built.update(e.clock, .04, e.player.x, e.player.feetY, e.player.z);
      }
      e.built.setOcclusionView(e.camera);
      e.renderView();
      const gl = e.renderer.getContext();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(4 * 48 * 48);
      gl.readPixels(Math.floor(w / 2) - 24, Math.floor(h / 2) - 24, 48, 48, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      return { brightness: sum / (48 * 48), stats: e.getRenderStats() };
    }, { mode, pitch });
  }
  console.log("DAY", JSON.stringify(await render("day")));
  await page.screenshot({ path: "/tmp/coast-check/day.png" });
  await saveCanvas("day-canvas");

  const prints = await page.evaluate(() => {
    const e = window.__DIKU__;
    for (let i = 0; i < 8; i++) e.built.beach.footstep(e.player.x + .11 * (i % 2 ? -1 : 1), e.player.feetY, e.player.z + i * .45, Math.PI, i % 2 ? -1 : 1);
    e.toggleSit();
    const seated = e.getLoungePose().beachSeated;
    e.toggleSit();
    return { ...e.built.beach.getDiagnostics(), seated, standing: !e.getLoungePose().beachSeated };
  });
  console.log("PRINTS", JSON.stringify(prints));
  assert.ok(prints.footprints >= 8 && prints.seated && prints.standing);
  await render("afternoon", -.72);
  await page.screenshot({ path: "/tmp/coast-check/sand-footprints.png" });
  await saveCanvas("sand-canvas");

  const wading = await page.evaluate(() => {
    const e = window.__DIKU__;
    e.keys.add("w");
    e.player.yaw = e.player.targetYaw = Math.PI;
    for (let i = 0; i < 340; i++) {
      e.clock += .04;
      e.updateWalker(.04);
      e.built.update(e.clock, .04, e.player.x, e.player.feetY, e.player.z);
    }
    e.keys.clear();
    e.player.vx = e.player.vz = 0;
    return { depth: e.built.beach.waterDepth(e.player.x, e.player.z), x: e.player.x, z: e.player.z, y: e.camera.position.y, ...e.built.beach.getDiagnostics() };
  });
  console.log("WADING", JSON.stringify(wading));
  assert.ok(wading.depth > .5 && wading.depth <= .785, "Depth barrier stops at 78 cm");
  assert.ok(wading.y > .55, "Visitor's eyes remain above the waves in the safe shallows");
  assert.ok(wading.emittedSplashes > 0, "Walking in water emits splashes");
  await render("night", -.45);
  const splash = await page.evaluate(() => {
    const e = window.__DIKU__;
    e.splashWater();
    e.clock += .2;
    e.built.update(e.clock, .2, e.player.x, e.player.feetY, e.player.z);
    e.renderView();
    const ocean = e.built.scene.getObjectByName("beach-crystal-water");
    return { night: ocean.material.uniforms.uNight.value, active: ocean.material.uniforms.uSplashes.value.filter((v) => e.clock - v.z < 3.2).length, ...e.built.beach.getDiagnostics() };
  });
  console.log("SPLASH", JSON.stringify(splash));
  assert.ok(splash.night > .9 && splash.active > 0 && splash.activeDroplets > 0);
  await page.screenshot({ path: "/tmp/coast-check/night-splash.png" });
  await page.evaluate(() => {
    const e = window.__DIKU__;
    e.player.targetPitch = e.player.pitch = -.9;
    e.updateWalker(.04);
    e.clock += .6;
    e.built.update(e.clock, .6, e.player.x, e.player.feetY, e.player.z);
  });
  await saveCanvas("splash-canvas");
  const fade = await page.evaluate(() => {
    const e = window.__DIKU__;
    e.clock += 5;
    e.built.update(e.clock, 5, e.player.x, e.player.feetY, e.player.z);
    const ocean = e.built.scene.getObjectByName("beach-crystal-water");
    return ocean.material.uniforms.uSplashes.value.filter((v) => e.clock - v.z < 3.2).length;
  });
  assert.equal(fade, 0, "Night splash trails decay after movement stops");

  // Open telescope at its real approach position and select the ISS.
  await page.evaluate(() => {
    const e = window.__DIKU__;
    e.teleport({ id: "telescope", x: 0, z: -7.15, floor: 6.45, yaw: 0 });
    e.setTimeOfDay("night");
    for (let i = 0; i < 60; i++) { e.clock += .04; e.built.update(e.clock, .04, 0, 6.45, -7.15); }
    e.openTelescope();
    e.selectTelescopeTarget(1);
    e.built.sky.setTelescopeView("iss", 4);
    e.built.update(e.clock, .04, 0, 6.45, -7.15);
    e.updateTelescopeCamera(.1);
  });
  await page.waitForFunction(() => window.__DIKU__.built.scene.getObjectByName("iss")?.getObjectByName("nasa-iss-geometry"), null, { timeout: 120000 });
  const station = await page.evaluate(() => {
    const e = window.__DIKU__, nasa = e.built.scene.getObjectByName("iss").getObjectByName("nasa-iss-geometry");
    let meshes = 0, textured = 0, bad = 0;
    nasa.traverse((o) => { if (o.isMesh) { meshes++; if (o.material.uniforms?.uMap.value) textured++; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (!Number.isFinite(p.getX(i))) { bad++; break; } } });
    e.updateTelescopeCamera(2);
    e.renderView();
    return { meshes, textured, bad, source: nasa.userData.source };
  });
  console.log("ISS", JSON.stringify(station));
  assert.ok(station.meshes > 10 && station.textured > 10 && station.bad === 0);
  await page.screenshot({ path: "/tmp/coast-check/iss.png" });
  await saveCanvas("iss-canvas");
  console.log("ERRORS", JSON.stringify(errors));
  assert.deepEqual(errors, [], "No browser or shader errors");
} finally {
  await browser.close();
}