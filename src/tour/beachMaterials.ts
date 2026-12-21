import * as THREE from "three";
import { COAST } from "./coastLayout";
import { getRealismTextures } from "./realism";
import sandUrl from "../assets/tex/beach-sand.jpg";

export const beachUniforms = {
  uTime: { value: 0 },
  uNight: { value: 0 },
  uSplashes: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },
};

const SHORE_GLSL = `float shore(float z){return 63.+sin(z*.055)*2.4+sin(z*.17)*.55;}`;

function grainNormal() {
  const size = 256;
  const height = new Float32Array(size * size);
  let seed = 74923;
  for (let i = 0; i < height.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    height[i] = (seed >>> 0) / 4294967296;
  }
  const pixels = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
  const n = new THREE.Vector3();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    n.set((at(x - 1, y) - at(x + 1, y)) * 0.3, (at(x, y - 1) - at(x, y + 1)) * 0.3, 1).normalize();
    const i = (y * size + x) * 4;
    pixels.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, n.z * 255, 255], i);
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(150, 150);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makeSandMaterial() {
  const map = new THREE.TextureLoader().load(sandUrl);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(40, 42);
  map.anisotropy = 16;
  const material = new THREE.MeshStandardMaterial({
    map, normalMap: grainNormal(), normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.97, envMapIntensity: 0.2, color: 0xf1dfc2,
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
        float grainHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 sandP=vec2(vSandWorld.z-${COAST.originZ.toFixed(1)},${COAST.originX.toFixed(1)}-vSandWorld.x);
        float shoreD=sandP.x-shore(sandP.y);
        float wet=1.-smoothstep(-2.4,.8,shoreD);
        float macro=.97+.03*sin(sandP.x*.71+sin(sandP.y*.34));
        float micro=grainHash(floor(sandP*450.));
        float grainFade=1.-smoothstep(1.5,6.,distance(cameraPosition,vSandWorld));
        diffuseColor.rgb*=mix(1.,.64,wet)*macro*mix(1.,.94+micro*.12,grainFade);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.25,wet*.86);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float tide=-1.+sin(uTime*.85+sandP.y*.04)*1.1;
        float edgeGlow=exp(-pow((shoreD-tide)/.36,2.));
        totalEmissiveRadiance+=vec3(.015,.32,.5)*uNight*edgeGlow;`);
  };
  material.customProgramCacheKey = () => "coastal-photographic-sand-grains-v4";
  return material;
}

/** Analytic Gerstner normals: no finite differences, runtime mesh collapse or line artifacts. */
export function makeOceanMaterial() {
  const texture = getRealismTextures();
  return new THREE.ShaderMaterial({
    name: "mountain-bay-ocean", transparent: true, depthWrite: false, side: THREE.FrontSide,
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
        float offshore=smoothstep(.7,5.,depth);
        float shoal=1.+.28*exp(-pow((depth-2.5)/1.8,2.));
        float A=mix(.12,1.15,offshore)*shoal;
        float cap=depth*.26;
        vec3 disp=vec3(0.),sl=vec3(0.);float fold=0.;
        wave(normalize(vec2(-1.,.09)),36.,min(A,cap),.62,0.,p,disp,sl,fold);
        wave(normalize(vec2(-1.,-.18)),24.,min(A*.48,cap*.55),.54,1.8,p,disp,sl,fold);
        wave(normalize(vec2(-1.,.31)),13.,min(A*.21,cap*.24),.48,3.1,p,disp,sl,fold);
        wave(normalize(vec2(-.76,-.65)),6.7,min(.075,cap*.12),.42,.9,p,disp,sl,fold);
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
      void main(){
        float shoreD=vCoast.x-shore(vCoast.y);
        float tide=-.8+sin(uTime*.85+vCoast.y*.04)*1.1;
        if(shoreD<tide-.3||vBed<-.25)discard;
        float dist=distance(cameraPosition,vWorld);
        float detail=1.-smoothstep(14.,110.,dist);
        vec2 flow=texture2D(uFlow,vCoast*.045+vec2(uTime*.004,-uTime*.002)).rg-.5;
        vec4 a=texture2D(uTurbulence,vCoast*.21+flow*.08+vec2(-uTime*.035,uTime*.012));
        vec4 b=texture2D(uTurbulence,vCoast*.53+vec2(-uTime*.05,-uTime*.018));
        vec3 n=normalize(vNormalW+vec3((a.r-.5)*.14,0.,(b.a-.5)*.14)*detail*uRealFx);
        vec3 V=normalize(cameraPosition-vWorld),S=normalize(uSunDir);
        float ndv=max(0.,dot(n,V));float fresnel=.025+.975*pow(1.-ndv,5.);
        float depth=max(0.,vBed+vCrest);
        vec3 transmission=exp(-depth*vec3(.85,.28,.17));
        vec3 body=mix(vec3(.018,.32,.3),vec3(.004,.055,.14),smoothstep(.3,6.,depth));
        float caustic=pow(max(0.,sin(vCoast.x*1.6+a.r*6.+uTime)*sin(vCoast.y*1.3-b.a*6.-uTime*.7)),7.)*detail;
        vec3 water=vec3(.64,.59,.43)*(1.+caustic*.3)*transmission+body*(1.-transmission);
        water=mix(water,mix(uSky,uHorizon,.3),fresnel*.85);
        float spec=pow(max(dot(n,normalize(S+V+vec3(.0001))),0.),260.);
        water+=uSun*spec*2.1*(1.-uNight*.9);
        float sss=pow(max(dot(V,-S),0.),3.)*smoothstep(.1,1.,vCrest);
        water+=vec3(.01,.19,.14)*sss*(1.-uNight);
        float lace=smoothstep(.32,.78,a.r*.6+b.a*.4);
        float crest=smoothstep(.22,.58,vFold)*smoothstep(-.05,.8,vCrest);
        float breaker=exp(-pow((depth-1.55)/.85,2.))*crest;
        float swash=exp(-pow((shoreD-tide)/.3,2.))*smoothstep(.15,.6,a.r);
        float cliff=exp(-pow((vCoast.y-102.)/3.4,2.))*smoothstep(65.,70.,vCoast.x)*(1.-smoothstep(89.,96.,vCoast.x));
        float cliffPhase=fract(uTime/7.4);
        float impact=cliff*exp(-cliffPhase*9.);
        float foam=clamp((crest*.62+breaker*.9)*lace+swash*.7+impact*.8,0.,.94);
        water=mix(water,vec3(.83,.93,.95),foam);
        water*=mix(vec3(1.),vec3(.1,.17,.3),uNight);
        float bio=(foam*.8+crest*.25+impact)*uNight;
        float splashGlow=0.;
        float splashFoam=0.;
        float splashGlint=0.;
        for(int i=0;i<12;i++){
          float age=uTime-uSplashes[i].z;
          if(age>=0.&&age<3.2){
            vec2 rel=vCoast-uSplashes[i].xy;
            float r=length(rel);
            float seed=fract(sin(uSplashes[i].z*12.9898)*43758.5453)*17.0;
            // Wobble the radius by angle so the ring is a churned, broken
            // water edge — never the perfect drawn circle it was before.
            float ang=atan(rel.y,rel.x);
            float wobble=1.+.17*sin(ang*3.+seed)+.11*sin(ang*7.-seed*1.7)+.06*sin(ang*13.+seed*2.3);
            float radius=(age*.92+.055)*wobble;
            // Erode the foam with the turbulence field sampled around the
            // splash centre: lace gaps, streaks and ragged patches.
            float lace=texture2D(uTurbulence,rel*.85+vec2(seed*.061,seed*.043)).b;
            float lace2=texture2D(uTurbulence,rel*2.1-vec2(seed*.031)).r;
            float ragged=smoothstep(.18,.72,lace*.65+lace2*.35);
            float ring=exp(-pow((r-radius)/(.075+age*.055),2.));
            float inner=exp(-pow((r-radius*.62)/.22,2.));
            float churn=exp(-r*2.6)*exp(-age*2.2)*(0.45+0.55*ragged);
            float core=exp(-r*3.2)*exp(-age*2.4);
            float strength=uSplashes[i].w;
            splashFoam+=(ring*.78*ragged+inner*.22*ragged+churn*.5+core*.35)*exp(-age*.9)*strength;
            splashGlow+=(ring*.65*ragged+core)*exp(-age*1.1)*strength;
            // Bright water sheet catching the sun on the leading edge.
            splashGlint+=ring*exp(-age*1.6)*strength;
          }
        }
        water+=uSun*splashGlint*.35*(1.-uNight*.85);
        float activeFoam=clamp(splashFoam,0.,.76);
        water=mix(water,vec3(.76,.9,.91),activeFoam*.82);
        float sparkle=pow(b.a,6.)*1.3;
        water+=vec3(.015,.7,1.25)*(bio*(.6+sparkle)+splashGlow*uNight*2.1);
        float fog=smoothstep(95.,300.,dist);
        water=mix(water,uHorizon,fog*.88);
        float alpha=mix(.32,.96,smoothstep(0.,2.5,depth));
        alpha=clamp(alpha+foam*.4+activeFoam*.24,.0,.995);
        gl_FragColor=vec4(max(water,vec3(0.)),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}