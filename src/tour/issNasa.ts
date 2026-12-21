import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export interface OrbitalShading {
  sunDir: THREE.Vector3;
  earthDir: THREE.Vector3;
  eclipseRef: { value: number };
}

let gltfPromise: Promise<GLTF> | null = null;
function loadStation() {
  if (!gltfPromise) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    gltfPromise = loader.loadAsync(`${import.meta.env.BASE_URL}models/iss-igoal.glb`);
  }
  return gltfPromise;
}

function orbitalMaterial(source: THREE.MeshStandardMaterial, lighting: OrbitalShading) {
  source.map?.updateMatrix();
  const material = new THREE.ShaderMaterial({
    name: `NASA IGOAL - ${source.name}`,
    fog: false,
    side: source.side,
    defines: source.map ? { HAS_MAP: 1 } : {},
    uniforms: {
      uMap: { value: source.map },
      uUvMatrix: { value: source.map?.matrix.clone() ?? new THREE.Matrix3() },
      uBase: { value: source.color.clone() },
      uOpacity: { value: source.opacity },
      uSun: { value: lighting.sunDir },
      uEarth: { value: lighting.earthDir },
      uEclipse: lighting.eclipseRef,
    },
    vertexShader: `
      varying vec2 vUv;varying vec3 vNormalW,vWorld;
      uniform mat3 uUvMatrix;
      void main(){
        vUv=(uUvMatrix*vec3(uv,1.)).xy;
        vNormalW=transpose(mat3(viewMatrix))*normalize(normalMatrix*normal);
        vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform sampler2D uMap;uniform vec3 uBase,uSun,uEarth;uniform float uOpacity,uEclipse;
      varying vec2 vUv;varying vec3 vNormalW,vWorld;
      void main(){
        vec4 base=vec4(uBase,uOpacity);
        #ifdef HAS_MAP
          base*=texture2D(uMap,vUv);
        #endif
        if(base.a<.35)discard;
        vec3 n=normalize(vNormalW);if(!gl_FrontFacing)n=-n;
        vec3 V=normalize(cameraPosition-vWorld),S=normalize(uSun);
        float diffuse=max(0.,dot(n,S));
        float earthshine=max(0.,dot(n,normalize(uEarth)))*.3;
        float sunlit=1.-uEclipse*.96;
        vec3 halfV=normalize(S+V+vec3(.00001));
        float spec=pow(max(0.,dot(n,halfV)),36.)*.22;
        vec3 light=vec3(.15)+vec3(1.,.97,.9)*diffuse*1.7*sunlit+vec3(.3,.51,.88)*earthshine;
        vec3 colour=base.rgb*light+vec3(1.,.96,.88)*spec*sunlit;
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  material.userData.nasaOriginalMaterial = source.name;
  return material;
}

/** Complete the two blanket surfaces either side of each real deployment mast.
 * These extremely thin surfaces are absent/transparent in the source export. */
function addSolarBlankets(wrapper: THREE.Group, lighting: OrbitalShading) {
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 1024;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#b58b49";
  g.fillRect(0, 0, 256, 1024);
  for (let row = 0; row < 64; row++) for (let col = 0; col < 6; col++) {
    g.fillStyle = (row + col) % 3 ? "#6e542e" : "#8c6938";
    g.fillRect(col * 42 + 2, row * 16 + 1, 39, 14);
    g.fillStyle = "#c5a16b";
    g.fillRect(col * 42 + 20, row * 16 + 1, 1, 14);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const base = new THREE.MeshStandardMaterial({ map, color: 0xffffff, side: THREE.DoubleSide });
  base.name = "reconstructed photovoltaic blankets";
  const material = orbitalMaterial(base, lighting);
  const geometry = new THREE.PlaneGeometry(.46, 3.5, 1, 32);
  geometry.rotateX(-Math.PI / 2);
  const p = geometry.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(i * Math.PI / 2) * .004);
  geometry.computeVertexNormals();
  for (const station of [-4.96, -3.45, 3.45, 4.96]) {
    for (const direction of [-1, 1]) for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(geometry, material);
      panel.name = "iss-photovoltaic-blanket";
      const z = direction * 2.05;
      panel.position.set(station + side * .29, .76 + Math.sin(.13) * z, z);
      panel.rotation.x = -.13;
      wrapper.add(panel);
    }
  }
}

/**
 * NASA/JSC IGOAL's textured model, optimized offline. Never bake transforms
 * into quantized integer positions: retain the GLB hierarchy and its packed
 * decode transforms intact. This prevents wrapped coordinates and line spikes.
 */
export async function buildNasaISS(lighting: OrbitalShading): Promise<THREE.Group | null> {
  try {
    const gltf = await loadStation();
    const source = gltf.scene.clone(true);
    const materials = new Map<THREE.Material, THREE.ShaderMaterial>();
    source.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const convert = (original: THREE.Material) => {
        let material = materials.get(original);
        if (!material) {
          material = orbitalMaterial(original as THREE.MeshStandardMaterial, lighting);
          materials.set(original, material);
        }
        return material;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
      mesh.castShadow = mesh.receiveShadow = false;
    });
    source.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(source);
    const span = bounds.max.z - bounds.min.z;
    if (!Number.isFinite(span) || span < .001) throw new Error("Invalid NASA station bounds");
    const center = bounds.getCenter(new THREE.Vector3());
    const translate = new THREE.Group();
    translate.position.copy(center).negate();
    translate.add(source);
    const frame = new THREE.Group();
    // IGOAL: +z truss, -x Harmony/velocity, +y zenith.
    // Viewer: +x truss, +z Harmony/velocity, +y zenith.
    frame.rotation.y = Math.PI / 2;
    frame.scale.setScalar(10.8 / span);
    frame.add(translate);
    const wrapper = new THREE.Group();
    wrapper.name = "nasa-iss-geometry";
    wrapper.userData.source = "NASA/JSC/Integrated Graphics, Operations, and Analysis Laboratory";
    wrapper.userData.model = "ISS (D) IGOAL";
    wrapper.add(frame);
    addSolarBlankets(wrapper, lighting);
    return wrapper;
  } catch (error) {
    gltfPromise = null;
    console.warn("NASA station unavailable; using the procedural fallback", error);
    return null;
  }
}
