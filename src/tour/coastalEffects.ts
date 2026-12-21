import * as THREE from "three";
import type { Ctx } from "./context";
import { CLIFF_IMPACTS, COAST, SURF_PERIOD, coastToWorld } from "./coastLayout";
import { makeRng } from "./lib";

/**
 * Droplet sprite: a translucent sphere with a bright specular pinpoint and a
 * refracted rim, instead of the solid white radial blob that made previous
 * splashes look like snowballs.
 */
function makeDropletTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  // Glassy body.
  const body = g.createRadialGradient(32, 32, 4, 32, 32, 27);
  body.addColorStop(0, "rgba(215,242,255,0.30)");
  body.addColorStop(0.72, "rgba(190,232,255,0.18)");
  body.addColorStop(0.94, "rgba(235,250,255,0.26)");
  body.addColorStop(1, "rgba(235,250,255,0)");
  g.fillStyle = body;
  g.beginPath();
  g.arc(32, 32, 27, 0, Math.PI * 2);
  g.fill();
  // Specular highlight (sun glint), upper left — small and soft so the
  // sprite reads as a water droplet, not a soap bubble with a ring.
  const glint = g.createRadialGradient(23, 21, 1, 23, 21, 6);
  glint.addColorStop(0, "rgba(255,255,255,0.85)");
  glint.addColorStop(0.4, "rgba(255,255,255,0.35)");
  glint.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = glint;
  g.beginPath();
  g.arc(23, 21, 6, 0, Math.PI * 2);
  g.fill();
  // Refracted bright arc along the lower rim (kept faint).
  g.strokeStyle = "rgba(210,240,255,0.32)";
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(32, 32, 24.5, Math.PI * 0.28, Math.PI * 0.78);
  g.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Coastal rock spur, breaking-wave spray and reusable foot-splash particles. */
export function buildCoastalEffects(ctx: Ctx, root: THREE.Group, softMap: THREE.Texture) {
  const rnd = makeRng(4971);
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);
  const position = rockGeo.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const wear = 1 + Math.sin(x * 11 + y * 9 + z * 17) * 0.1;
    position.setXYZ(i, x * wear, y * wear, z * wear);
  }
  rockGeo.computeVertexNormals();
  const material = ctx.mats.stoneDark.clone();
  material.color.set(0x818985);
  material.roughness = 0.88;
  material.userData.preserveDetail = true;
  const rocks = new THREE.InstancedMesh(rockGeo, material, 13);
  rocks.name = "mountain-coast-granite-cliffs";
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 13; i++) {
    const offshore = 48 + i * 3.8;
    const along = 107 + Math.sin(i * 0.9) * 2.3;
    const height = Math.max(2.7, 12 - i * 0.65);
    dummy.position.set(offshore, height * 0.36 - 1.3, along);
    dummy.rotation.set(rnd() * 0.3, rnd() * 6, rnd() * 0.2);
    dummy.scale.set(4.5 + rnd() * 2, height, 4 + rnd() * 1.4);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    const w = coastToWorld(offshore, along);
    ctx.world.box(w.x - 3.4, w.x + 3.4, w.z - 3.2, w.z + 3.2, -2, height * 1.2, "coastal granite cliff");
  }
  rocks.castShadow = rocks.receiveShadow = true;
  root.add(rocks);

  const count = 216;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const hit = CLIFF_IMPACTS[i % CLIFF_IMPACTS.length];
    positions.set([hit.offshore, COAST.waterLevel, hit.along], i * 3);
    seeds.set([rnd(), rnd(), rnd(), hit.phase], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  const sprayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uMap: { value: softMap } },
    vertexShader: `
      attribute vec4 aSeed;uniform float uTime;varying float vAlpha;
      void main(){
        float phase=mod(uTime-aSeed.w+7.4,7.4);
        float age=phase-aSeed.x*.5;
        float life=clamp(age/1.8,0.,1.);
        vec3 p=position;
        p.x+=(aSeed.y-.65)*life*4.;
        p.z-=life*(1.+aSeed.z*3.8);
        p.y+=max(0.,(4.6+aSeed.z*2.)*age-3.6*age*age);
        vAlpha=step(0.,age)*(1.-smoothstep(.5,1.,life))*.55;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((6.+aSeed.y*13.)*80./max(2.,-mv.z),2.,42.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `uniform sampler2D uMap;uniform float uNight;varying float vAlpha;
      void main(){float a=texture2D(uMap,gl_PointCoord).a*vAlpha;if(a<.006)discard;
      gl_FragColor=vec4(mix(vec3(.9,.96,1.),vec3(.03,.62,1.1),uNight),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const spray = new THREE.Points(geometry, sprayMat);
  spray.name = "cliff-wave-impact-spray";
  spray.frustumCulled = false;
  root.add(spray);

  /* ------------------------------------------------------------------ */
  /* Foot / hand splashes: three physically distinct particle kinds.     */
  /* kind 0 = ballistic droplets (full gravity, die at the surface)      */
  /* kind 1 = mist (heavy drag, weak gravity, grows and dissipates)      */
  /* kind 2 = fine flecks thrown off the crown sheet                     */
  /* Sizes are world diameters, so perspective does the rest.            */
  /* ------------------------------------------------------------------ */
  const splashCount = 640;
  const splashPos = new Float32Array(splashCount * 3).fill(-1000);
  const velocity = new Float32Array(splashCount * 3);
  const life = new Float32Array(splashCount); // seconds remaining
  const lifeTotal = new Float32Array(splashCount).fill(1);
  const kindArr = new Uint8Array(splashCount);
  const alphaArr = new Float32Array(splashCount);
  const dataArr = new Float32Array(splashCount * 3); // worldSize, kind, seed
  const splashGeo = new THREE.BufferGeometry();
  splashGeo.setAttribute("position", new THREE.BufferAttribute(splashPos, 3).setUsage(THREE.DynamicDrawUsage));
  splashGeo.setAttribute("aLife", new THREE.BufferAttribute(alphaArr, 1).setUsage(THREE.DynamicDrawUsage));
  splashGeo.setAttribute("aData", new THREE.BufferAttribute(dataArr, 3).setUsage(THREE.DynamicDrawUsage));
  const splashMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uNight: { value: 0 }, uMap: { value: makeDropletTexture() } },
    vertexShader: `
      attribute float aLife;
      attribute vec3 aData;
      varying float vAlpha;
      varying float vKind;
      void main(){
        vKind = aData.y;
        float isMist = step(0.5, aData.y) * (1.0 - step(1.5, aData.y));
        // Mist puffs expand as they age; droplets keep their physical size
        // and shrink slightly as they decelerate near the top of the arc.
        float size = aData.x * mix(0.82 + 0.18 * aLife, 1.0 + (1.0 - aLife) * 1.5, isMist);
        vAlpha = aLife * mix(0.9, 0.18, isMist);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(size * 700.0 / max(0.45, -mv.z), 1.0, 22.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap;uniform float uNight;varying float vAlpha;varying float vKind;
      void main(){
        float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
        if (a < 0.012) discard;
        vec3 col = mix(vec3(0.88, 0.97, 1.0), vec3(0.06, 0.68, 1.15), uNight * 0.7);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const splashes = new THREE.Points(splashGeo, splashMat);
  splashes.name = "visitor-water-splashes";
  splashes.frustumCulled = false;
  splashes.visible = false;
  splashes.renderOrder = 6;
  root.add(splashes);
  let cursor = 0;
  const cycles = [-1, -1, -1];
  let emitted = 0;

  const emit = (
    x: number, z: number, angle: number, ringR: number,
    hSpeed: number, vy: number, kind: number, size: number,
  ) => {
    const i = cursor++ % splashCount;
    splashPos.set([x + Math.cos(angle) * ringR, COAST.waterLevel + 0.03, z + Math.sin(angle) * ringR], i * 3);
    velocity.set([Math.cos(angle) * hSpeed, vy, Math.sin(angle) * hSpeed], i * 3);
    kindArr[i] = kind;
    dataArr.set([size, kind, rnd()], i * 3);
    lifeTotal[i] = kind === 1
      ? 0.7 + rnd() * 0.55
      : THREE.MathUtils.clamp((2 * vy) / 9.81 + 0.06, 0.22, 0.95);
    life[i] = lifeTotal[i];
    alphaArr[i] = 0;
  };

  return {
    splash(x: number, z: number, strength: number, dirX = 1, dirZ = 0) {
      emitted++;
      const s = THREE.MathUtils.clamp(strength, 0.4, 1.6);
      const dirLen = Math.hypot(dirX, dirZ);
      const dirAngle = dirLen > 0.001 ? Math.atan2(dirZ / dirLen, dirX / dirLen) : 0;
      // Crown sheet: thrown up and out around the leg, taller on the
      // side the foot is kicking toward.
      for (let j = 0; j < 26; j++) {
        const angle = rnd() * Math.PI * 2;
        const forward = 0.72 + 0.55 * Math.max(0, Math.cos(angle - dirAngle));
        emit(x, z, angle, 0.1 + rnd() * 0.17, (0.25 + rnd() * 0.75) * s,
          (0.85 + rnd() * 1.3) * s * forward, 0, 0.006 + rnd() * 0.011);
      }
      // Forward fan: the sheet of water the moving foot pushes ahead.
      for (let j = 0; j < 18; j++) {
        const angle = dirAngle + (rnd() - 0.5) * 1.75;
        emit(x, z, angle, 0.03 + rnd() * 0.13, (0.55 + rnd() * 1.05) * s,
          (0.65 + rnd() * 1.35) * s, 0, 0.005 + rnd() * 0.009);
      }
      // Centre plume: water displaced straight up by the plunging foot.
      for (let j = 0; j < 12; j++) {
        const angle = rnd() * Math.PI * 2;
        emit(x, z, angle, rnd() * 0.07, (0.05 + rnd() * 0.38) * s,
          (1.25 + rnd() * 1.35) * s, 0, 0.007 + rnd() * 0.013);
      }
      // Fine flecks shed from the crown as it breaks up.
      for (let j = 0; j < 14; j++) {
        const angle = rnd() * Math.PI * 2;
        emit(x, z, angle, 0.14 + rnd() * 0.2, (0.4 + rnd() * 0.9) * s,
          (0.5 + rnd() * 1.1) * s, 2, 0.003 + rnd() * 0.005);
      }
      // Mist: slow, draggy, expanding — the haze above a real splash.
      for (let j = 0; j < 16; j++) {
        const angle = dirAngle + (rnd() - 0.5) * 2.6;
        emit(x, z, angle, 0.04 + rnd() * 0.18, (0.12 + rnd() * 0.4) * s,
          (0.25 + rnd() * 0.55) * s, 1, 0.025 + rnd() * 0.04);
      }
      splashGeo.attributes.aData.needsUpdate = true;
    },
    update(t: number, dt: number, px: number, pz: number, night: number) {
      sprayMat.uniforms.uTime.value = t;
      sprayMat.uniforms.uNight.value = night;
      splashMat.uniforms.uNight.value = night;
      for (let j = 0; j < CLIFF_IMPACTS.length; j++) {
        const hit = CLIFF_IMPACTS[j];
        const cycle = Math.floor((t - hit.phase) / SURF_PERIOD);
        if (cycle !== cycles[j]) {
          cycles[j] = cycle;
          const distance = Math.hypot(px - hit.offshore, pz - hit.along);
          if (t > hit.phase && distance < 95) ctx.sfx?.cliffWave?.(Math.max(0, 1 - distance / 95), 0.65);
        }
      }
      let active = false;
      const step = Math.min(dt, 0.05);
      for (let i = 0; i < splashCount; i++) {
        if (life[i] <= 0) continue;
        active = true;
        life[i] -= step;
        const mist = kindArr[i] === 1;
        if (mist) {
          velocity[i * 3 + 1] -= 9.81 * 0.22 * step; // nearly neutrally buoyant
          const drag = Math.max(0, 1 - 1.7 * step);
          velocity[i * 3] *= drag;
          velocity[i * 3 + 2] *= drag;
          velocity[i * 3 + 1] *= Math.max(0, 1 - 0.9 * step);
        } else {
          velocity[i * 3 + 1] -= 9.81 * step; // full gravity
          const drag = Math.max(0, 1 - 0.1 * step); // slight air drag
          velocity[i * 3] *= drag;
          velocity[i * 3 + 2] *= drag;
        }
        for (let c = 0; c < 3; c++) splashPos[i * 3 + c] += velocity[i * 3 + c] * step;
        const hitSurface = !mist && velocity[i * 3 + 1] < 0 && splashPos[i * 3 + 1] < COAST.waterLevel + 0.008;
        if (life[i] <= 0 || hitSurface) {
          life[i] = 0;
          alphaArr[i] = 0;
          splashPos[i * 3 + 1] = -1000;
          continue;
        }
        const fracLeft = life[i] / lifeTotal[i];
        const ageFrac = 1 - fracLeft;
        alphaArr[i] = mist
          ? Math.sin(Math.PI * Math.min(1, ageFrac))
          : Math.min(1, ageFrac / 0.07) * Math.min(1, fracLeft / 0.22);
      }
      splashes.visible = active;
      if (active) {
        splashGeo.attributes.position.needsUpdate = true;
        splashGeo.attributes.aLife.needsUpdate = true;
      }
      spray.visible = px < 1e5 && Math.hypot(px - 77, pz - 102) < 160;
    },
    diagnostics: () => ({ emittedSplashes: emitted, activeDroplets: life.filter((v) => v > 0).length, cliffImpacts: cycles }),
  };
}
