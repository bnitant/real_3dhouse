import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
mkdirSync("/tmp/cache-trace", { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const url = new URL(process.env.URL || "http://127.0.0.1:4173/");
  url.hash = "sky-lounge";
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => window.__DIKU__?.started, null, { timeout: 240000 });
  for (const [name, pose, mode] of [
    ["sky", [3.55, 6.45, -5.2, .1, .38], "night"],
    ["pool", [15, 0, 20.5, Math.PI, -.12], "afternoon"],
  ]) {
    await page.evaluate(([p, m]) => {
      const e = window.__DIKU__;
      e.teleport({ x: p[0], z: p[2], floor: p[1], yaw: p[3], pitch: p[4] });
      e.setTimeOfDay(m);
      e.player.yaw = e.player.targetYaw = p[3];
      e.player.pitch = e.player.targetPitch = p[4];
    }, [pose, mode]);
    for (let i = 0; i < 18; i++) {
      await page.waitForTimeout(1000);
      console.log(name, i, JSON.stringify(await page.evaluate(() => window.__DIKU__.getRenderStats())));
    }
    await page.locator("canvas").screenshot({ path: `/tmp/cache-trace/${name}-cached.png` });
    await page.evaluate(() => { window.__DIKU__.stillView = null; });
    await page.waitForTimeout(1200);
    await page.locator("canvas").screenshot({ path: `/tmp/cache-trace/${name}-direct.png` });
  }
} finally { await browser.close(); }