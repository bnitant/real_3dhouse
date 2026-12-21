import * as THREE from "three";
import type { Ctx } from "./context";
import { CLIFF_IMPACTS, COAST, SURF_PERIOD, coastToWorld } from "./coastLayout";
import { makeRng } from "./lib";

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

  const splashCount = 384;
  const splashPos = new Float32Array(splashCount * 3).fill(-1000);
  const velocity = new Float32Array(splashCount * 3);
  const life = new Float32Array(splashCount);
  const splashGeo = new THREE.BufferGeometry();
  splashGeo.setAttribute("position", new THREE.BufferAttribute(splashPos, 3).setUsage(THREE.DynamicDrawUsage));
  splashGeo.setAttribute("aLife", new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  const splashMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uNight: { value: 0 }, uMap: { value: softMap } },
    vertexShader: `attribute float aLife;varying float vLife;void main(){vLife=max(0.,aLife);vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(35./max(.5,-mv.z),2.,14.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform sampler2D uMap;uniform float uNight;varying float vLife;
      void main(){float a=texture2D(uMap,gl_PointCoord).a*vLife;if(a<.01)discard;gl_FragColor=vec4(mix(vec3(.85,.94,1.),vec3(.02,.8,1.8),uNight),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const splashes = new THREE.Points(splashGeo, splashMat);
  splashes.name = "visitor-water-splashes";
  splashes.frustumCulled = false;
  splashes.visible = false;
  root.add(splashes);
  let cursor = 0;
  const cycles = [-1, -1, -1];
  let emitted = 0;

  return {
    splash(x: number, z: number, strength: number) {
      emitted++;
      for (let j = 0; j < 32; j++) {
        const i = cursor++ % splashCount;
        const angle = rnd() * Math.PI * 2;
        const speed = (0.34 + rnd() * 0.92) * strength;
        const ring = j < 16 ? .2 : .07;
        splashPos.set([x + Math.cos(angle) * ring, COAST.waterLevel + 0.035, z + Math.sin(angle) * ring], i * 3);
        velocity.set([Math.cos(angle) * speed, (0.72 + rnd() * 1.35) * strength, Math.sin(angle) * speed], i * 3);
        life[i] = 0.72 + rnd() * 0.42;
      }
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
      for (let i = 0; i < splashCount; i++) {
        if (life[i] <= 0) continue;
        active = true;
        life[i] -= dt;
        velocity[i * 3 + 1] -= 5 * dt;
        for (let c = 0; c < 3; c++) splashPos[i * 3 + c] += velocity[i * 3 + c] * dt;
        if (life[i] <= 0 || splashPos[i * 3 + 1] < COAST.waterLevel - 0.03) {
          life[i] = 0;
          splashPos[i * 3 + 1] = -1000;
        }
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