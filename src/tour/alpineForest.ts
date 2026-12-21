import * as T from "three";
import { makeRng } from "./lib";
import cliffPhoto from "../assets/tex/alpine-cliff.jpg";
import snowPhoto from "../assets/tex/snow.jpg";
import { realTex } from "./realtex";
import { proceduralHeight } from "./proceduralTextures";

const loader = new T.TextureLoader();
function landscapeMap(url: string) {
  const t = loader.load(url);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function cliffMaterial() {
  const rock = landscapeMap(cliffPhoto),
    snow = landscapeMap(snowPhoto);
  const mat = new T.MeshStandardMaterial({
    map: rock,
    roughness: 0.94,
    displacementMap: proceduralHeight("aggregate", [11, 9]),
    displacementScale: 0.24,
    displacementBias: -0.12,
  });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uMoss = { value: realTex.grass([1, 1]) };
    s.uniforms.uScree = { value: realTex.soil([1, 1]) };
    s.uniforms.uSnowLayer = { value: snow };
    s.vertexShader =
      "varying vec3 vCliff;varying vec3 vSlope;\n" +
      s.vertexShader.replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
      vCliff=(modelMatrix*vec4(transformed,1.)).xyz;vSlope=normalize(mat3(modelMatrix)*normal);`,
      );
    s.fragmentShader =
      "varying vec3 vCliff;varying vec3 vSlope;uniform sampler2D uMoss,uScree,uSnowLayer;\n" +
      s.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
      vec3 n=normalize(vSlope);vec3 w=pow(abs(n),vec3(4.));w/=max(.001,w.x+w.y+w.z);
      vec3 p=vCliff*.135;
      vec3 strata=texture2D(map,p.zy+vec2(.34,.56)).rgb*w.x+texture2D(map,p.xz).rgb*w.y+texture2D(map,p.xy+vec2(.77,.13)).rgb*w.z;
      float macro=texture2D(uScree,p.xz*.13).r;
      float wet=1.-smoothstep(2.3,6.7,abs(dot(vCliff.xz-vec2(-27.2,35.6),vec2(.404,.915))));
      vec3 soil=texture2D(uScree,p.xz*.83).rgb*.9;
      vec3 moss=texture2D(uMoss,p.xz*1.3).rgb*vec3(.36,.56,.36);
      float vegetated=smoothstep(.08,.58,n.y+macro*.38)*(1.-smoothstep(45.,75.,vCliff.y));
      vec3 cliff=mix(strata*vec3(.53,.62,.68),soil,smoothstep(.50,.79,n.y)*.4);
      cliff=mix(cliff,moss,vegetated*(.64+macro*.32));
      cliff*=1.-wet*.27;
      float drift=smoothstep(48.,67.,vCliff.y+macro*8.)*smoothstep(.35,.8,n.y+macro*.18);
      diffuseColor.rgb=mix(cliff,texture2D(uSnowLayer,p.xz*.5).rgb*vec3(.85,.92,1.),drift);
      float cliffRelief=dot(strata,vec3(.21,.72,.07))*.12*(1.-vegetated);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
      vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec3 t0=cross(q1,normal),t1=cross(normal,q0);
      float det=dot(q0,t0);normal=normalize(max(abs(det),.000001)*normal-sign(det)*(dFdx(cliffRelief)*t0+dFdy(cliffRelief)*t1));`,
        );
  };
  mat.customProgramCacheKey = () => "alpine-triplanar-2";
  return mat;
}

/** Sample the very same terrain triangles that are drawn, not a second noise field. */
export function terrainSampler(geo: T.PlaneGeometry, cx: number, cz: number) {
  const {
      width,
      height,
      widthSegments: nx,
      heightSegments: nz,
    } = geo.parameters,
    p = geo.attributes.position;
  return (x: number, z: number) => {
    const u = (0.5 + (x - cx) / width) * nx,
      v = (0.5 + (z - cz) / height) * nz;
    if (u < 0 || v < 0 || u >= nx || v >= nz) return -0.03;
    const ix = Math.floor(u),
      iz = Math.floor(v),
      a = iz * (nx + 1) + ix,
      fx = u - ix,
      fz = v - iz;
    const a0 = p.getY(a),
      b = p.getY(a + 1),
      c = p.getY(a + nx + 1),
      d = p.getY(a + nx + 2);
    return (
      (fx + fz <= 1
        ? a0 + (b - a0) * fx + (c - a0) * fz
        : d + (c - d) * (1 - fx) + (b - d) * (1 - fz)) - 0.03
    );
  };
}

function treeCross(species: number) {
  const p: number[] = [],
    uv: number[] = [],
    idx: number[] = [],
    normal: number[] = [];
  for (let i = 0; i < 2; i++) {
    const a = (i * Math.PI) / 2,
      dx = Math.cos(a) * 0.5,
      dz = Math.sin(a) * 0.5;
    p.push(-dx, 0, -dz, dx, 0, dz, -dx, 1, -dz, dx, 1, dz);
    const s = (species + 0.008) / 3,
      e = (species + 0.992) / 3;
    uv.push(s, 0.018, e, 0.018, s, 0.99, e, 0.99);
    for (let j = 0; j < 4; j++) normal.push(0, 1, 0);
    const n = i * 4;
    idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export function plantAlpineForest(
  root: T.Group,
  height: (x: number, z: number) => number,
) {
  const rnd = makeRng(11082),
    atlas = landscapeMap("./images/alpine-trees.webp");
  atlas.wrapS = atlas.wrapT = T.ClampToEdgeWrapping;
  const leaf = new T.MeshLambertMaterial({
    map: atlas,
    alphaTest: 0.43,
    side: T.DoubleSide,
    color: 0xe3ecdb,
  });
  leaf.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nif(!gl_FrontFacing) normal=-normal;",
    );
  };
  const colors = [0xceddc1, 0xd9e0d1, 0xa1b69e, 0xc2cbb8].map(
    (c) => new T.Color(c),
  );
  const groups: number[][][] = [[], [], []],
    ground: number[][] = [];
  for (let i = 0; i < 28000; i++) {
    const x = -176 + rnd() * 153,
      z = 6 + rnd() * 118,
      h = height(x, z);
    if (h < 0.45 || h > 73 || Math.hypot(x + 27.2, z - 35.6) < 5.6) continue;
    const gorge = Math.abs((x + 27.2) * 0.404 + (z - 35.6) * 0.915);
    if (x > -53 && gorge < 3.3) continue;
    if (x > -35 && Math.abs(x + 29.2 + (z - 46.2) * 0.8) < 2.3 && z > 38)
      continue;
    const slope = Math.hypot(
      height(x + 0.5, z) - height(x - 0.5, z),
      height(x, z + 0.5) - height(x, z - 0.5),
    );
    const clump =
      0.56 +
      0.24 * Math.sin(x * 0.33 + Math.cos(z * 0.21)) +
      0.2 * Math.cos(z * 0.54 + x * 0.13);
    if (slope < 4.5 && rnd() < clump * (1 - h / 96) * 0.68) {
      const species = Math.floor(rnd() * 3),
        size = (3.2 + rnd() * 5.4) * (1 - h / 140);
      groups[species].push([
        x,
        h - 0.2,
        z,
        size,
        rnd() * Math.PI,
        0.88 + rnd() * 0.27,
      ]);
    } else if (
      x > -76 &&
      ground.length < 750 &&
      slope < 2.8 &&
      h < 44 &&
      rnd() < clump * 0.75
    )
      ground.push([x, h - 0.05, z, 0.25 + rnd() * 0.7, rnd() * Math.PI]);
  }
  const dummy = new T.Object3D();
  groups.forEach((trees, s) => {
    const forest = new T.InstancedMesh(treeCross(s), leaf, trees.length);
    trees.forEach(([x, y, z, h, turn, spread], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, turn, 0);
      dummy.scale.set(h * 0.6 * spread, h, h * 0.6 * spread);
      dummy.updateMatrix();
      forest.setMatrixAt(i, dummy.matrix);
      forest.setColorAt(i, colors[i % colors.length]);
    });
    forest.name = "alpine-canopy-" + s;
    forest.receiveShadow = true;
    forest.castShadow = false;
    forest.computeBoundingSphere();
    forest.computeBoundingBox();
    forest.intersectsFrustum = (f) => f.intersectsBox(forest.boundingBox!);
    root.add(forest);
  });
  // One instanced draw for the whole fern-and-sedge understory.
  const verts: number[] = [];
  for (let f = 0; f < 7; f++) {
    const a = f * 2.3999,
      x = Math.cos(a),
      z = Math.sin(a),
      h = 0.35 + rnd() * 0.52;
    for (let j = 1; j <= 5; j++) {
      const t = j / 6,
        w = 0.17 * (1 - t),
        sx = x * t * 0.6,
        sz = z * t * 0.6,
        sy = Math.sin(t * 2) * h;
      for (const sign of [-1, 1])
        verts.push(
          sx,
          sy,
          sz,
          sx + x * 0.14 + z * w * sign,
          sy + 0.06,
          sz + z * 0.14 - x * w * sign,
          sx + x * 0.09,
          sy + 0.045,
          sz + z * 0.09,
        );
    }
  }
  const blades = new T.BufferGeometry();
  blades.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  blades.computeVertexNormals();
  const ferns = new T.InstancedMesh(
    blades,
    new T.MeshLambertMaterial({ color: 0x729763, side: T.DoubleSide }),
    ground.length,
  );
  ground.forEach(([x, y, z, s, r], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, r, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    ferns.setMatrixAt(i, dummy.matrix);
    ferns.setColorAt(i, colors[i % 4]);
  });
  ferns.name = "alpine-fern-understory";
  ferns.receiveShadow = true;
  ferns.computeBoundingSphere();
  ferns.computeBoundingBox();
  ferns.intersectsFrustum = (f) => f.intersectsBox(ferns.boundingBox!);
  root.add(ferns);
  return {
    trees: groups.reduce((n, list) => n + list.length, 0),
    ferns: ground.length,
  };
}
