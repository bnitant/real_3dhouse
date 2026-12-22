import * as THREE from "three";
import { COAST } from "./coastLayout";
import { getRealismTextures } from "./realism";

export const beachUniforms = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uSplashes: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },
};

const SHORE_GLSL = `float shore(float z){return 63.+sin(z*.055)*2.4+sin(z*.17)*.55;}`;

/* ------------------------------------------------------------------ */
/*  Beach sand: a generated grain-level tile (colour + height-derived */
/*  normal + roughness) plus a world-space shader layer for patchy    */
/*  tone, a noise-eroded wet band, ripple relief, quartz sparkle and  */
/*  underwater caustics. The old single photo texture repeated 40×    */
/*  printed its baked wave ripples as corduroy stripes everywhere.    */
/* ------------------------------------------------------------------ */

function sandHash2(ix: number, iy: number, seed: number) {
  let h = (Math.imul(ix + 101, 374761393) + Math.imul(iy + 71, 668265263) + Math.imul(seed + 13, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function tileNoise(x: number, y: number, period: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (ax: number, ay: number) =>
    sandHash2(((ax % period) + period) % period, ((ay % period) + period) % period, seed);
  const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u: number, v: number, base: number, octaves: number, seed: number) {
  let sum = 0, amp = 0.55, norm = 0, freq = base, period = base;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u * freq, v * freq, period, seed + o * 37);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
    period *= 2;
  }
  return sum / norm;
}

function makeSandMaps() {
  const size = 512;
  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const patch = tileFbm(u, v, 6, 3, 31);
      const cell = sandHash2(Math.floor(x / 2), Math.floor(y / 2), 77);
      const cell2 = sandHash2(Math.floor(x / 2), Math.floor(y / 2), 103);
      // Wind ripples run along the shore: bands across the offshore axis (u).
      const warp = (tileNoise(u * 3, v * 3, 3, 55) - 0.5) * 3.2;
      const ripple = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 12 + warp + Math.sin(v * 9.0) * 0.7);
      const crest = Math.pow(ripple, 1.6);
      const h = patch * 0.34 + cell * 0.42 + crest * 0.24;
      const i = y * size + x;
      height[i] = h;
      // Sand colour: warm quartz base, patchy tone, per-grain tint,
      // the odd dark heavy-mineral grain and rare bright quartz fleck.
      let shade = (0.74 + patch * 0.48) * (0.66 + cell * 0.68) * (0.88 + crest * 0.24);
      let r = 224 * shade, g = 190 * shade, b = 124 * shade;
      if (cell2 < 0.08) { const k = 0.32 + cell * 0.25; r *= k; g *= k; b *= k * 0.9; }
      else if (cell2 > 0.975) { r = Math.min(255, r * 1.3 + 26); g = Math.min(255, g * 1.3 + 22); b = Math.min(255, b * 1.26 + 18); }
      const ci = i * 4;
      color[ci] = Math.max(0, Math.min(255, r));
      color[ci + 1] = Math.max(0, Math.min(255, g));
      color[ci + 2] = Math.max(0, Math.min(255, b));
      color[ci + 3] = 255;
      const rv = Math.max(150, Math.min(255, 238 - crest * 22 + (cell - 0.5) * 46));
      rough[ci] = rough[ci + 1] = rough[ci + 2] = rv;
      rough[ci + 3] = 255;
    }
  }
  const normal = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 1.7;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 1.7;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      normal[i] = ((dx / len) * 0.5 + 0.5) * 255;
      normal[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      normal[i + 2] = (1 / len) * 255;
      normal[i + 3] = 255;
    }
  }
  const mk = (data: Uint8Array, srgb: boolean) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(64, 42);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 16;
    tex.needsUpdate = true;
    return tex;
  };
  return { map: mk(color, true), normalMap: mk(normal, false), roughnessMap: mk(rough, false) };
}

const SAND_GLSL = `
  float sandHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float sandNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(sandHash(i),sandHash(i+vec2(1,0)),f.x),mix(sandHash(i+vec2(0,1)),sandHash(i+vec2(1,1)),f.x),f.y);}
  float sandFbm(vec2 p){float v=0.,a=.5;for(int k=0;k<3;k++){v+=a*sandNoise(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return v*1.142857;}`;

export function makeSandMaterial() {
  const maps = makeSandMaps();
  const material = new THREE.MeshStandardMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: maps.roughnessMap,
    roughness: 1.0,
    envMapIntensity: 0.14,
    color: 0xfdf4e2,
  });
  material.userData.preserveDetail = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, beachUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSandWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvSandWorld=(modelMatrix*vec4(transformed,1.)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vSandWorld;uniform float uTime,uNight;
        ${SHORE_GLSL}
        ${SAND_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 sandP=vec2(vSandWorld.z-${COAST.originZ.toFixed(1)},${COAST.originX.toFixed(1)}-vSandWorld.x);
        float shoreN=sandFbm(vec2(sandP.y*.5,sandP.x*.12));
        float shoreD=sandP.x-shore(sandP.y)+(shoreN-.5)*2.6;
        float wet=1.-smoothstep(-3.6,.9,shoreD);
        float patchN=sandFbm(sandP*.33)*.65+sandFbm(sandP*1.7)*.35;
        float macro=.86+patchN*.28;
        float grainCell=sandHash(floor(sandP*430.));
        float grainCell2=sandHash(floor(sandP*1500.)+7.31);
        float camDist=distance(cameraPosition,vSandWorld);
        float grainFade=1.-smoothstep(1.2,5.,camDist);
        diffuseColor.rgb*=macro*mix(1.,.48+grainCell*1.04,grainFade)*mix(1.,.78+grainCell2*.44,grainFade);
        diffuseColor.rgb*=vec3(.95,.91,.83);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.68,.63,.55),wet*.85);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.2,wet*.88);
        roughnessFactor*=.92+.16*sandNoise(sandP*2.3);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          // Wind-ripple relief: analytic slope in world space, faded with
          // distance so the micro-normal shimmer never aliases at range.
          float ripFade=(1.-smoothstep(6.,18.,camDist))*(.45+.55*wet);
          float ripPhase=sandP.x*34.+(sandFbm(sandP*.7)-.5)*9.;
          float ripSlope=cos(ripPhase)*.5;
          float ripAlong=sin(sandP.y*1.7+sandP.x*3.1)*.05;
          vec3 ripGradW=vec3(-ripAlong,0.,ripSlope);
          vec3 ripGradV=(viewMatrix*vec4(ripGradW,0.)).xyz;
          normal=normalize(normal-ripGradV*ripFade*.5);
        }`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        {
          // Quartz-grain sun glints that twinkle as you move (close range).
          float spCell=sandHash(floor(sandP*240.)+vec2(floor(uTime*1.5)*.37));
          float sparkle=step(.9982,spCell)*(.5+.5*sin(uTime*2.6+spCell*90.));
          totalEmissiveRadiance+=vec3(1.,.94,.82)*sparkle*(1.-uNight)*(.1+.9*grainFade)*.5;
          // Animated caustic light dancing on the submerged sand.
          float sub=1.-smoothstep(.0,.16,vSandWorld.y);
          float ca=pow(abs(sin(sandP.x*3.6+uTime*.9+sin(sandP.y*2.6-uTime*.7)*1.4)*sin(sandP.y*4.2-uTime*.8+sin(sandP.x*2.3+uTime*.5)*1.2)),3.);
          totalEmissiveRadiance+=vec3(.3,.55,.48)*ca*sub*(1.-uNight*.85)*.3;
        }`);
  };
  material.customProgramCacheKey = () => "coastal-grain-sand-v5";
  return material;
}

/** Analytic Gerstner normals: no finite differences, runtime mesh collapse or line artifacts. */
export function makeOceanMaterial() {
  const texture = getRealismTextures();
  return new THREE.ShaderMaterial({
    name: "mountain-bay-ocean", transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      ...beachUniforms,
      uFlow: { value: texture.flow }, uTurbulence: { value: texture.turbulence },
      uSky: { value: new THREE.Color(0x9bc8dc) },
      uHorizon: { value: new THREE.Color(0xdce3df) },
      uSun: { value: new THREE.Color(0xffe5b9) },
      uSunDir: { value: new THREE.Vector3(0.3, 0.5, 0.4).normalize() },
      uRealFx: { value: 1 },
    },
    vertexShader: `
      attribute float aBed;
      uniform float uTime;
      varying vec3 vWorld,vNormalW;
      varying vec2 vCoast;
      varying float vBed,vCrest,vFold,vSteep;
      void wave(vec2 D,float L,float A,float Q,float phase,vec2 p,inout vec3 disp,inout vec3 slope,inout float fold){
        float k=6.2831853/L;float f=k*dot(D,p)-sqrt(9.81*k)*uTime+phase;
        float s=sin(f),c=cos(f);
        disp+=vec3(Q*A*D.x*c,A*s,Q*A*D.y*c);
        slope+=vec3(-D.x*k*A*c,-Q*k*A*s,-D.y*k*A*c);
        fold+=Q*k*A*s;
      }
      void main(){
        vec2 p=position.xz;
        float depth=max(0.,aBed);
        // Huge open-ocean swell far out; the shallows stay comparatively calm.
        float offshore=smoothstep(1.2,8.,depth);
        float dzs=(depth-2.5)/1.8;float shoal=1.+.35*exp(-dzs*dzs);
        float A=mix(.14,2.3,offshore)*shoal;
        float cap=depth*.34;
        vec3 disp=vec3(0.),sl=vec3(0.);float fold=0.;
        wave(normalize(vec2(-1.,.05)),58.,min(A*.38,cap*.42),.5,.7,p,disp,sl,fold);
        wave(normalize(vec2(-1.,.09)),36.,min(A,cap),.7,0.,p,disp,sl,fold);
        wave(normalize(vec2(-1.,-.18)),24.,min(A*.52,cap*.58),.56,1.8,p,disp,sl,fold);
        wave(normalize(vec2(-1.,.31)),11.,min(A*.24,cap*.26),.48,3.1,p,disp,sl,fold);
        wave(normalize(vec2(-.76,-.65)),6.7,min(.11,cap*.14),.42,.9,p,disp,sl,fold);
        vec3 q=position+disp;
        float runup=(1.-smoothstep(-.8,.15,aBed))*max(0.,sin(uTime*.85+p.y*.04))*.025;
        q.y+=runup;
        vec4 w=modelMatrix*vec4(q,1.);
        vWorld=w.xyz;vCoast=p;vBed=aBed;vCrest=disp.y;
        vNormalW=normalize(mat3(modelMatrix)*vec3(sl.x,1.+sl.y,sl.z));
        vFold=fold;vSteep=length(sl.xz);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      uniform float uTime,uNight,uRealFx;
      uniform sampler2D uFlow,uTurbulence;
      uniform vec3 uSky,uHorizon,uSun,uSunDir;
      uniform vec4 uSplashes[12];
      varying vec3 vWorld,vNormalW;varying vec2 vCoast;
      varying float vBed,vCrest,vFold,vSteep;
      ${SHORE_GLSL}
      float ohash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float onoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(ohash(i),ohash(i+vec2(1,0)),f.x),mix(ohash(i+vec2(0,1)),ohash(i+vec2(1,1)),f.x),f.y);}
      float ofbm(vec2 p){float v=0.,a=.5;for(int k=0;k<3;k++){v+=a*onoise(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return v*1.142857;}
      void main(){
        float shoreD=vCoast.x-shore(vCoast.y);
        float tide=-.8+sin(uTime*.85+vCoast.y*.04)*1.1;
        // Soft, erosion-broken shoreline edge instead of the hard discard
        // that printed stepped rectangular blocks along the surf line.
        float shoreErode=(ofbm(vec2(vCoast.y*.45,vCoast.x*.1))-.5)*2.2;
        float edgeFade=smoothstep(-4.4,-1.4,shoreD+shoreErode-tide-1.2)*smoothstep(-.55,.35,vBed+vCrest*.3);
        if(edgeFade<0.004)discard;
        float dist=distance(cameraPosition,vWorld);
        float detail=1.-smoothstep(14.,110.,dist);
        vec2 flowN=texture2D(uFlow,vCoast*.045+vec2(uTime*.004,-uTime*.002)).rg-.5;
        vec4 texA=texture2D(uTurbulence,vCoast*.21+flowN*.08+vec2(-uTime*.035,uTime*.012));
        vec4 texB=texture2D(uTurbulence,vCoast*.53+vec2(-uTime*.05,-uTime*.018));
        vec3 nrmW=normalize(vNormalW+vec3((texA.r-.5)*.14,0.,(texB.a-.5)*.14)*detail*uRealFx);
        vec3 viewDir=normalize(cameraPosition-vWorld),sunDirN=normalize(uSunDir);
        // From below the surface, flip the normal for the bright Snell sheet.
        bool backFace=!gl_FrontFacing;
        if(backFace)nrmW=-nrmW;
        float ndv=max(0.,dot(nrmW,viewDir));
        float fres=.025+.975*pow(1.-ndv,5.);
        // Crystal-clear optics: light attenuates gently with optical depth,
        // so sunlit sand and the reef glow through the shallows while deep
        // water stays rich blue. Crests lighten the column they lift.
        float depthW=max(0.,vBed+vCrest*.55);
        float transmit=exp(-depthW*.30);
        vec3 shallowCol=vec3(.05,.46,.45);
        vec3 deepCol=vec3(.004,.065,.21);
        vec3 bedGlow=vec3(.40,.48,.34);
        vec3 waterCol=mix(deepCol,shallowCol,transmit);
        waterCol=mix(waterCol,bedGlow*(.4+.6*transmit),transmit*transmit*.6);
        waterCol=mix(waterCol,mix(uSky,uHorizon,.3),fres*.85);
        vec3 halfV=normalize(sunDirN+viewDir+vec3(.0001));
        float ndh=max(dot(nrmW,halfV),0.);
        float spec=pow(ndh,240.)*2.2+pow(ndh,36.)*.22;
        waterCol+=uSun*spec*(1.-uNight*.4);
        float sssGlow=pow(max(dot(viewDir,-sunDirN),0.),3.)*smoothstep(.1,1.,vCrest);
        waterCol+=vec3(.01,.19,.14)*sssGlow*(1.-uNight);
        // Dancing caustic sparkle in the shallows (base clamped >= 0).
        float caustic=pow(max(0.,sin(vCoast.x*1.6+texA.r*6.+uTime)*sin(vCoast.y*1.3-texB.a*6.-uTime*.7)),7.)*detail;
        waterCol+=vec3(.5,.62,.45)*caustic*.10*(1.-uNight)*smoothstep(3.5,.4,depthW);
        float laceM=smoothstep(.32,.78,texA.r*.6+texB.a*.4);
        float crestF=smoothstep(.22,.58,vFold)*smoothstep(-.05,.8,vCrest);
        float bz=(depthW-1.55)/.85;
        float breakerF=exp(-bz*bz)*crestF;
        float swz=(shoreD-tide)/.3;
        float swashF=exp(-swz*swz)*smoothstep(.15,.6,texA.r);
        float clz=(vCoast.y-102.)/3.4;
        float cliffF=exp(-clz*clz)*smoothstep(65.,70.,vCoast.x)*(1.-smoothstep(89.,96.,vCoast.x));
        float cliffPhase=fract(uTime/7.4);
        float impactF=cliffF*exp(-cliffPhase*9.);
        float foamF=clamp((crestF*.62+breakerF*.9)*laceM+swashF*.7+impactF*.8,0.,.94);
        // Bioluminescent plankton fields (the night sea itself alive):
        // drifting patchy blooms that flare on every disturbance.
        float plankN=ofbm(vec2(vCoast.x*.14-uTime*.02,vCoast.y*.14+uTime*.013));
        float plankMask=smoothstep(.36,.7,plankN);
        vec3 bioCol=vec3(.12,.72,1.05);
        waterCol=mix(waterCol,vec3(.83,.93,.95),foamF);
        waterCol=mix(waterCol,bioCol*(.3+.7*plankMask),foamF*uNight*.3);
        waterCol*=mix(vec3(1.),vec3(.10,.17,.30),uNight);
        // Splash rings from swimming / wading strokes (fed by beach.ts).
        float splashGlow=0.;float splashFoam=0.;float splashGlint=0.;
        for(int i=0;i<12;i++){
          float age=uTime-uSplashes[i].z;
          if(age>=0.&&age<3.2){
            vec2 rel=vCoast-uSplashes[i].xy;
            float r=length(rel);
            float seed=fract(sin(uSplashes[i].z*12.9898)*43758.5453)*17.0;
            float ang=atan(rel.y,rel.x);
            float wobble=1.+.17*sin(ang*3.+seed)+.11*sin(ang*7.-seed*1.7)+.06*sin(ang*13.+seed*2.3);
            float radius=(age*.92+.055)*wobble;
            float lace=texture2D(uTurbulence,rel*.85+vec2(seed*.061,seed*.043)).b;
            float lace2=texture2D(uTurbulence,rel*2.1-vec2(seed*.031)).r;
            float ragged=smoothstep(.18,.72,lace*.65+lace2*.35);
            float rd=(r-radius)/(.075+age*.055);
            float ring=exp(-rd*rd);
            float id2=(r-radius*.62)/.22;
            float inner=exp(-id2*id2);
            float churn=exp(-r*2.6)*exp(-age*2.2)*(.45+.55*ragged);
            float core=exp(-r*3.2)*exp(-age*2.4);
            float strength=uSplashes[i].w;
            splashFoam+=(ring*.78*ragged+inner*.22*ragged+churn*.5+core*.35)*exp(-age*.9)*strength;
            splashGlow+=(ring*.65*ragged+core)*exp(-age*1.1)*strength;
            splashGlint+=ring*exp(-age*1.6)*strength;
          }
        }
        waterCol+=uSun*splashGlint*.35*(1.-uNight*.85);
        float activeFoam=clamp(splashFoam,0.,.76);
        waterCol=mix(waterCol,vec3(.76,.9,.91),activeFoam*.62);
        waterCol=mix(waterCol,bioCol*.9,activeFoam*uNight*.45);
        float disturb=clamp(foamF*1.35+crestF*.85+swashF*1.6+impactF*1.1,0.,1.9);
        float bioAmt=(.22+.78*plankMask)*disturb;
        float washD=(shoreD-tide)/.6;
        float washGlow=exp(-washD*washD)*smoothstep(.2,.6,texA.r)*(.3+.7*plankMask);
        float glint=pow(texB.a,5.)*1.5;
        // Ambient glowing fields across the open sea + sparkling cells,
        // weighted toward the sunlit surface layer where plankton lives.
        float surfW=exp(-depthW*.22);
        float plankField=smoothstep(.52,.85,plankN)*(.45+.55*ofbm(vec2(vCoast.x*.5+uTime*.05,vCoast.y*.5-uTime*.04)));
        float spark=step(.9965,ohash(floor(vCoast*7.)+vec2(floor(uTime*2.2)*.37,floor(uTime*1.7)*.19)))*plankMask;
        waterCol+=bioCol*uNight*(bioAmt*1.05+washGlow*1.25+glint*bioAmt*.9+splashGlow*1.8+plankField*.17*surfW+spark*(.5+.7*disturb)*surfW);
        if(backFace)waterCol=mix(waterCol,vec3(.30,.58,.62)*(1.-uNight*.65),.34);
        float fogF=smoothstep(95.,300.,dist);
        waterCol=mix(waterCol,uHorizon,fogF*.88*(1.-uNight*.55));
        float alphaV=mix(.30,.88,smoothstep(0.,3.5,depthW));
        alphaV=clamp(alphaV+foamF*.35+activeFoam*.24,.0,.995)*edgeFade*(backFace?.72:1.);
        gl_FragColor=vec4(max(waterCol,vec3(0.)),alphaV);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
