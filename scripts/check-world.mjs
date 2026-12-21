import { chromium } from "playwright";
import assert from "node:assert/strict";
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
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 1800));
  });
  await page.goto(process.env.URL || "http://localhost:4173/", {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: "Enter walkthrough", exact: true })
    .click();
  await page.waitForFunction(() => window.__DIKU__?.started, null, {
    timeout: 150000,
  });
  await page.evaluate(() => cancelAnimationFrame(window.__DIKU__.raf));
  await page.waitForFunction(
    () => window.__DIKU__?.getRenderStats().rayCacheReady,
    null,
    { timeout: 90000 },
  );
  const details = await page.evaluate(async () => {
    const e = window.__DIKU__,
      r = e.renderer,
      s = e.built.scene;
    cancelAnimationFrame(e.raf);
    e.updateWalker(0.04);
    e.built.update(10, 0.04, e.player.x, 0, e.player.z);
    e.built.setOcclusionView(e.camera);
    const big = new Map(),
      byDraw = new Map(),
      render = r.renderBufferDirect.bind(r);
    const passes = new Set();
    r.renderBufferDirect = function (camera, scene, geometry, mat, obj, group) {
      passes.add(camera.uuid);
      if (camera === e.camera) {
        let p = obj,
          names = [];
        while (p) {
          if (p.name) names.push(p.name);
          p = p.parent;
        }
        const key =
          names
            .filter((k) => k !== "Diku – the courtyard house")
            .slice(0, 2)
            .join("/") || geometry.type;
        big.set(
          key,
          (big.get(key) || 0) +
            ((geometry.index?.count ?? geometry.attributes.position.count) /
              3) *
              (obj.isInstancedMesh ? obj.count : 1),
        );
        byDraw.set(key, (byDraw.get(key) || 0) + 1);
      }
      return render(camera, scene, geometry, mat, obj, group);
    };
    r.render(s, e.camera);
    r.renderBufferDirect = render;
    const mountain = s.getObjectByName("park-mountain-waterfall");
    return {
      stats: e.getRenderStats(),
      passes: passes.size,
      plants: mountain.userData.planting,
      heavy: [...big].sort((a, b) => b[1] - a[1]).slice(0, 17),
      draws: [...byDraw].sort((a, b) => b[1] - a[1]).slice(0, 16),
    };
  });
  console.log("HOUSE", JSON.stringify(details));
  assert.ok(details.stats.rayCacheReady && details.stats.hidden>0,'Active ray cache and occlusion tests');
  assert.ok(details.passes===1,'No off-screen waterfall reflection in the house view');
  const roots=await page.evaluate(()=>{
    const e=window.__DIKU__;let checked=0,worst=0;
    e.built.scene.traverse(o=>{if(!o.name.startsWith('alpine-canopy-'))return;const data=o.instanceMatrix.array;
      for(let i=0;i<o.count;i+=13){const x=data[i*16+12],y=data[i*16+13],z=data[i*16+14];worst=Math.max(worst,Math.abs(y+.2-e.built.world.terrainHeight(x,z)));checked++;}
    });return {checked,worst};
  });
  assert.ok(roots.checked>10 && roots.worst<.02,'Trees seated on rendered terrain');
  await page.screenshot({ path: "/tmp/diku-live-house.jpg", timeout: 90000 });
  await page.evaluate(() => {
    const e = window.__DIKU__;
    e.teleport({
      x: -6.4,
      z: 32,
      floor: 0,
      yaw: Math.atan2(36, -10),
      pitch: 0.43,
    });
    e.setTimeOfDay("day");
    for (let i = 0; i < 100; i++) {
      e.updateWalker(0.04);
      e.built.update(10 + i * 0.04, 0.04, e.player.x, 0, e.player.z);
    }
    e.built.setOcclusionView(e.camera);
    e.renderer.render(e.built.scene, e.camera);
  });
  await page.screenshot({ path: "/tmp/diku-live-falls.jpg", timeout: 90000 });
  const quality = await page.evaluate(()=>{
    const e=window.__DIKU__, pool=e.built.scene.getObjectByName('waterfall-planar-reflection');
    e.setQuality(true); e.built.update(15,.04,e.player.x,0,e.player.z); e.built.setOcclusionView(e.camera);
    const original=pool.onBeforeRender;let seen=0;
    pool.onBeforeRender=function(...args){seen++;return original.apply(this,args)};
    e.renderer.render(e.built.scene,e.camera);pool.onBeforeRender=original;
    const reflected=pool.material.uniforms.uMirrorMix.value;
    e.setQuality(false);e.built.update(16,.04,e.player.x,0,e.player.z);
    return {seen,reflected,adaptiveReflection:pool.material.uniforms.uMirrorMix.value};
  });
  assert.ok(quality.seen>0 && quality.reflected===1 && quality.adaptiveReflection===0,'Visible water honors fidelity and reflection budgets');
  console.log('QUALITY',quality);

  await page.evaluate(() => {
    const e = window.__DIKU__;
    e.setTimeOfDay("night");
    e.teleport({ x: 0, z: -7.15, floor: 6.45, yaw: 0, pitch: 0.4 });
    e.updateWalker(0.04);
    e.built.update(20, 0.05, 0, 6.45, -7.15);
    e.openTelescope();
    e.selectTelescopeTarget(1);
    e.updateTelescopeCamera(2);
    e.setRayTracing(false);
    e.renderer.render(e.built.scene, e.camera);
  });
  const scope = await page.evaluate(() => window.__DIKU__.getLoungePose());
  assert.ok(
    scope.telescopeOpen && scope.telescopeName.includes("ISS"),
    "ISS tracking",
  );
  await page.evaluate(() => {
    const e = window.__DIKU__;
    e.closeTelescope();
    e.setRayTracing(true);
    e.raf = requestAnimationFrame(e.frame);
  });
  await page
    .getByRole("button", { name: "Return to the arrival overview" })
    .click({ timeout: 60000 });
  await page.getByRole("heading", { name: "Scene collection" }).waitFor();
  console.log("SCOPE", scope.telescopeName, "ERRORS", errors);
  assert.equal(errors.length, 0);
} finally {
  await browser.close();
}
