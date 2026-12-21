import * as THREE from "three";
import { canvasTexture } from "./lib";
import { buildNasaISS } from "./issNasa";

export interface BuiltISS {
  root: THREE.Group;
  solarWings: THREE.Object3D[];
  beaconSprite: THREE.Sprite | null;
  setSunAndEclipse(sunDirWorld: THREE.Vector3, earthDirWorld: THREE.Vector3, eclipse: number): void;
}

/** High-resolution NASA-authentic copper-gold Kapton photovoltaic solar array blanket texture. */
function makeSolarArrayTexture() {
  const tex = canvasTexture(512, 1024, (g, w, h) => {
    // Rich amber-copper Kapton backing
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#a86b24");
    bg.addColorStop(0.5, "#c98532");
    bg.addColorStop(1, "#9a5d1c");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    // Individual silicon/gold photovoltaic cell sub-panels arranged in accordion folds
    const cols = 8;
    const rows = 28;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = ((r * 7 + c * 13) % 5) * 4;
        g.fillStyle = `rgb(${155 + shade}, ${96 + Math.floor(shade * 0.7)}, ${34 + Math.floor(shade * 0.4)})`;
        g.fillRect(c * cw + 3, r * ch + 2.5, cw - 6, ch - 5);
        // Fine silver busbar hairlines inside each cell
        g.fillStyle = "rgba(255, 232, 185, 0.32)";
        g.fillRect(c * cw + cw * 0.33, r * ch + 3, 1.2, ch - 6);
        g.fillRect(c * cw + cw * 0.66, r * ch + 3, 1.2, ch - 6);
      }
      // Accordion fold seam every 2 rows
      if (r % 2 === 0) {
        g.fillStyle = "rgba(45, 24, 8, 0.55)";
        g.fillRect(0, r * ch, w, 2.5);
      }
    }
    // Outer metallic tension frame lines
    g.strokeStyle = "#d8dce2";
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Russian dark-blue solar panel texture (Zvezda & Soyuz wings). */
function makeRussianSolarTexture() {
  const tex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#1a3052";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#8aa7cc";
    g.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    for (let y = 0; y <= h; y += 24) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pressurized module MMOD ribbed metallic hull texture (Destiny, Columbus, Kibo, Harmony). */
function makeModuleHullTexture() {
  const tex = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = "#dfe4ea";
    g.fillRect(0, 0, w, h);
    // Waffle-pattern micrometeoroid shielding panels + golden MLI thermal seams
    for (let x = 0; x < w; x += 32) {
      g.fillStyle = x % 64 === 0 ? "#d2d8e0" : "#e8ecf1";
      g.fillRect(x + 1, 0, 30, h);
      g.fillStyle = "#95a0ad";
      g.fillRect(x, 0, 2, h);
    }
    for (let y = 0; y < h; y += 32) {
      g.fillStyle = "rgba(105, 118, 132, 0.45)";
      g.fillRect(0, y, w, 2);
    }
    // Handrail & gold thermal collar accents
    g.fillStyle = "#c99b42";
    g.fillRect(0, 14, w, 8);
    g.fillRect(0, h - 22, w, 8);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Pleated white Thermal Control System radiator texture. */
function makeRadiatorTexture() {
  const tex = canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = "#f2f5fa";
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      g.fillStyle = "#cfd7e2";
      g.fillRect(0, y, w, 3);
      g.fillStyle = "#ffffff";
      g.fillRect(0, y + 3, w, 4);
    }
    g.strokeStyle = "#9aa6b5";
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpaceDotTex() {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0.5, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.65)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/**
 * Custom orbital space-hardware shader:
 * Renders dazzling unfiltered orbital sunlight, realistic cool-blue Earthshine
 * illuminating the nadir underside, metallic specular glints on solar arrays &
 * aluminum modules, and coppery-amber Earth-umbra eclipse transition near the horizon.
 */
function makeOrbitalMaterial(opts: {
  color: number;
  map?: THREE.Texture;
  specPower?: number;
  specStrength?: number;
  ambient?: number;
  doubleSide?: boolean;
  sunDir: THREE.Vector3;
  earthDir: THREE.Vector3;
  eclipseRef: { value: number };
}) {
  const dummyTex = opts.map ?? null;
  return new THREE.ShaderMaterial({
    fog: false,
    toneMapped: false,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(opts.color) },
      uMap: { value: dummyTex },
      uHasMap: { value: dummyTex ? 1.0 : 0.0 },
      uSunDir: { value: opts.sunDir },
      uEarthDir: { value: opts.earthDir },
      uEclipse: opts.eclipseRef,
      uSpecPower: { value: opts.specPower ?? 28.0 },
      uSpecStrength: { value: opts.specStrength ?? 0.55 },
      uAmbient: { value: opts.ambient ?? 0.14 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uSunDir;
      uniform vec3 uEarthDir;
      uniform float uEclipse;
      uniform float uSpecPower;
      uniform float uSpecStrength;
      uniform float uAmbient;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;

      void main() {
        vec3 base = uColor;
        if (uHasMap > 0.5) base *= texture2D(uMap, vUv).rgb;

        vec3 n = normalize(vNormalW);
        if (!gl_FrontFacing) n = -n;
        vec3 v = normalize(cameraPosition - vPosW);

        // Crisp unfiltered solar illumination in vacuum
        float ndl = max(dot(n, normalize(uSunDir)), 0.0);
        // Subtle wrap so flat double-sided solar arrays stay luminous from grazing angles
        float diff = pow(ndl, 0.78) * 1.38;

        // Realistic cool-blue Earthshine bounce illuminating nadir surfaces
        float earthLit = max(dot(n, normalize(uEarthDir)), 0.0) * 0.34;
        vec3 earthCol = vec3(0.38, 0.62, 1.0) * earthLit;

        // Metallic specular glint off Kapton solar panels & aluminum modules
        vec3 h = normalize(normalize(uSunDir) + v);
        float spec = pow(max(dot(n, h), 0.0), uSpecPower) * uSpecStrength;

        // Eclipse tint: as the ISS glides into Earth's shadow near the horizon, sunlight turns coppery-amber!
        vec3 sunTint = mix(vec3(1.0, 0.98, 0.94), vec3(1.0, 0.42, 0.16), uEclipse);
        float sunFade = mix(1.0, 0.32, uEclipse);

        vec3 col = base * (uAmbient + diff * sunTint * sunFade + earthCol) + sunTint * spec * sunFade;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

let cachedSolarTex: THREE.Texture | null = null;
let cachedRusSolarTex: THREE.Texture | null = null;
let cachedHullTex: THREE.Texture | null = null;
let cachedRadTex: THREE.Texture | null = null;
let cachedDotTex: THREE.Texture | null = null;

/**
 * Builds the 3D International Space Station (total wingspan ~10.8 units before scaling).
 * Local axes:
 *   ±X = Integrated Truss Spine (Port -X, Starboard +X)
 *   +Z = Forward velocity direction (Harmony / Crew Dragon nose)
 *   -Z = Aft Russian Orbital Segment (Zarya / Zvezda / Soyuz)
 *   -Y = Nadir (Earth-facing Cupola side)
 */
export function buildISSModel(detail: "high" | "mini" = "high"): BuiltISS {
  cachedSolarTex ??= makeSolarArrayTexture();
  cachedRusSolarTex ??= makeRussianSolarTexture();
  cachedHullTex ??= makeModuleHullTexture();
  cachedRadTex ??= makeRadiatorTexture();
  cachedDotTex ??= makeSpaceDotTex();

  const sunDir = new THREE.Vector3(0.65, 0.45, 0.6).normalize();
  const earthDir = new THREE.Vector3(0, -1, 0);
  const eclipseRef = { value: 0 };

  const solarMat = makeOrbitalMaterial({
    color: 0xffd59e,
    map: cachedSolarTex,
    specPower: 42,
    specStrength: 0.92,
    ambient: 0.18,
    doubleSide: true,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const rusSolarMat = makeOrbitalMaterial({
    color: 0xb7d4ff,
    map: cachedRusSolarTex,
    specPower: 36,
    specStrength: 0.65,
    ambient: 0.16,
    doubleSide: true,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const hullMat = makeOrbitalMaterial({
    color: 0xf4f7fb,
    map: cachedHullTex,
    specPower: 32,
    specStrength: 0.62,
    ambient: 0.18,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const trussMat = makeOrbitalMaterial({
    color: 0xc2cad4,
    specPower: 24,
    specStrength: 0.48,
    ambient: 0.18,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const goldFoilMat = makeOrbitalMaterial({
    color: 0xe6b655,
    specPower: 48,
    specStrength: 0.85,
    ambient: 0.16,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const radiatorMat = makeOrbitalMaterial({
    color: 0xffffff,
    map: cachedRadTex,
    specPower: 18,
    specStrength: 0.35,
    ambient: 0.22,
    doubleSide: true,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const whiteDragonMat = makeOrbitalMaterial({
    color: 0xfbfdff,
    specPower: 36,
    specStrength: 0.55,
    ambient: 0.2,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const darkMetalMat = makeOrbitalMaterial({
    color: 0x3b4450,
    specPower: 32,
    specStrength: 0.45,
    ambient: 0.15,
    sunDir,
    earthDir,
    eclipseRef,
  });
  const cupolaGlassMat = makeOrbitalMaterial({
    color: 0x4ca6ff,
    specPower: 72,
    specStrength: 1.25,
    ambient: 0.28,
    sunDir,
    earthDir,
    eclipseRef,
  });

  const root = new THREE.Group();
  root.name = detail === "high" ? "iss-model" : "iss-mini-model";

  const cylSeg = detail === "high" ? 20 : 10;

  /* ---------------- 1. Integrated Truss Structure (ITS Spine along ±X) ---------------- */
  // Real ISS truss: four longerons with triangular cross-bracing, not a solid bar.
  const trussLength = 10.6;
  const bays = 20;
  const bay = trussLength / bays;
  const trussR = detail === "high" ? 0.028 : 0.045;
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const longeron = new THREE.Mesh(
      new THREE.CylinderGeometry(trussR, trussR, trussLength, detail === "high" ? 8 : 5),
      trussMat,
    );
    longeron.rotation.z = Math.PI / 2;
    longeron.position.set(0, sy * 0.16, sz * 0.17);
    root.add(longeron);
  }
  if (detail === "high") {
    const strut = (x: number, y0: number, z0: number, y1: number, z1: number) => {
      const a = new THREE.Vector3(x, y0, z0), b = new THREE.Vector3(x, y1, z1);
      const delta = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, delta.length(), 6), trussMat);
      m.position.copy(a).addScaledVector(delta, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
      root.add(m);
    };
    for (let i = 0; i <= bays; i++) {
      const x = -trussLength / 2 + i * bay;
      strut(x, -0.16, -0.17, 0.16, -0.17);
      strut(x, -0.16, 0.17, 0.16, 0.17);
      strut(x, -0.16, -0.17, -0.16, 0.17);
      strut(x, 0.16, -0.17, 0.16, 0.17);
      if (i < bays) {
        strut(x, -0.16, -0.17, 0.16, 0.17);
        strut(x, 0.16, -0.17, -0.16, 0.17);
        strut(x + bay, -0.16, -0.17, 0.16, -0.17);
        strut(x + bay, -0.16, 0.17, 0.16, 0.17);
      }
    }
    // Solar Alpha Rotary Joints (SARJ) octagonal metallic drums
    for (const sx of [-2.45, 2.45]) {
      const sarj = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.32, 12), goldFoilMat);
      sarj.rotation.z = Math.PI / 2;
      sarj.position.x = sx;
      root.add(sarj);
    }
    // Central S0 truss box mounting Destiny to the spine
    const s0 = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.44, 0.48), trussMat);
    s0.position.set(0, 0.08, 0.08);
    root.add(s0);
    // Ammonia tanks, nitrogen tanks and avionics boxes on the P/S segments
    for (const sx of [-3.9, -2.9, 2.9, 3.9]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 12), whiteDragonMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(sx, -0.16, 0.26);
      root.add(tank);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.14), darkMetalMat);
      box.position.set(sx, 0.16, -0.26);
      root.add(box);
    }
    // S-band / GPS antenna dishes and the truss handrail line
    for (const sx of [-4.4, 4.4]) {
      const dish = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.06, 14, 1, true), whiteDragonMat);
      dish.rotation.x = -0.45;
      dish.position.set(sx, 0.28, 0.15);
      root.add(dish);
    }
  }

  /* ---------------- 2. Eight Massive Double-Wing Photovoltaic Solar Arrays ---------------- */
  const solarWings: THREE.Object3D[] = [];
  const arrayXs = [-4.9, -3.55, 3.55, 4.9];
  const wingLen = 3.55;
  const blanketW = 0.48;

  for (const ax of arrayXs) {
    // Rotating beta-gimbal truss hub at each solar array station
    const hub = new THREE.Group();
    hub.position.set(ax, 0, 0);
    // Slight realistic sun-tracking tilt
    hub.rotation.x = 0.36;
    root.add(hub);
    solarWings.push(hub);

    // Structural canister box & truss yoke
    const canister = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.38), trussMat);
    hub.add(canister);

    for (const dirY of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.y = dirY * (0.3 + wingLen * 0.5);
      // Central thin metallic deployment mast
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.055, wingLen + 0.16, 0.055), trussMat);
      wing.add(mast);
      // Twin copper-gold solar blankets flanking the mast; each has the three
      // hinged segments and accordion folds of a real photovoltaic array wing.
      const segment = wingLen / 3;
      for (const sideX of [-1, 1]) {
        for (let seg = 0; seg < 3; seg++) {
          const panel = new THREE.Mesh(new THREE.PlaneGeometry(blanketW, segment - 0.04), solarMat);
          panel.position.set(sideX * (blanketW * 0.5 + 0.055), (seg - 1) * segment, 0);
          wing.add(panel);
          const fold = new THREE.Mesh(new THREE.BoxGeometry(blanketW + 0.03, 0.018, 0.02), trussMat);
          fold.position.set(sideX * (blanketW * 0.5 + 0.055), (seg - 0.5) * segment, 0.01);
          wing.add(fold);
        }
      }
      // Tip spreader bar
      const tipBar = new THREE.Mesh(new THREE.BoxGeometry(blanketW * 2 + 0.16, 0.06, 0.07), trussMat);
      tipBar.position.y = dirY * (wingLen * 0.5);
      wing.add(tipBar);
      hub.add(wing);
    }

    // Outboard Photovoltaic Thermal Radiators (white slim fins projecting aft from P4/S4/P6/S6)
    if (detail === "high") {
      const pvr = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 1.35), radiatorMat);
      pvr.rotation.x = Math.PI / 2;
      pvr.position.set(ax > 0 ? -0.32 : 0.32, 0.0, -0.82);
      root.add(pvr);
    }
  }

  /* ---------------- 3. Main White Thermal Control System (TCS) Radiators ---------------- */
  for (const rx of [-1.45, 1.45]) {
    const radGroup = new THREE.Group();
    radGroup.position.set(rx, -0.05, -0.25);
    radGroup.rotation.y = rx > 0 ? -0.14 : 0.14;
    // 3 accordion white panels side-by-side extending aft (-Z)
    const offsets = detail === "high" ? [-0.34, 0, 0.34] : [0];
    for (const ox of offsets) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(detail === "high" ? 0.3 : 0.72, 1.85), radiatorMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(ox, 0, -1.0);
      radGroup.add(panel);
    }
    root.add(radGroup);
  }

  /* ---------------- 4. Pressurized Habitation & Laboratory Modules (along Z) ---------------- */
  const addCylModule = (rTop: number, rBot: number, len: number, x: number, y: number, z: number, mat: THREE.Material, axis: "z" | "x" | "y" = "z") => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, cylSeg), mat);
    if (axis === "z") m.rotation.x = Math.PI / 2;
    else if (axis === "x") m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    root.add(m);
    return m;
  };

  // US Destiny Laboratory (center-forward, tucked just nadir of S0 truss)
  addCylModule(0.28, 0.28, 1.05, 0, -0.32, 0.52, hullMat, "z");

  // Harmony (Node 2) + European Columbus (starboard) + Japanese Kibo (port)
  addCylModule(0.29, 0.29, 0.85, 0, -0.32, 1.48, hullMat, "z");
  addCylModule(0.25, 0.25, 0.92, 0.74, -0.32, 1.5, hullMat, "x"); // Columbus
  addCylModule(0.28, 0.28, 1.25, -0.92, -0.32, 1.5, hullMat, "x"); // Kibo PM
  if (detail === "high") {
    // Kibo Logistics Module (+Y top of Kibo) & Japanese Exposed Facility external science porch
    addCylModule(0.2, 0.2, 0.52, -0.82, 0.08, 1.5, hullMat, "y");
    const jsp = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.42), trussMat);
    jsp.position.set(-1.82, -0.34, 1.5);
    root.add(jsp);
  }

  // Forward PMA-2 + Docked SpaceX Crew Dragon spacecraft (+Z forward bow!)
  addCylModule(0.16, 0.22, 0.28, 0, -0.32, 2.02, darkMetalMat, "z");
  addCylModule(0.2, 0.24, 0.42, 0, -0.32, 2.38, whiteDragonMat, "z"); // Dragon capsule
  addCylModule(0.23, 0.23, 0.36, 0, -0.32, 2.74, darkMetalMat, "z"); // Dragon solar trunk

  // Unity (Node 1) + Quest Airlock (+X) + Tranquility Node 3 (-X) + Iconic Cupola (-Y nadir!)
  addCylModule(0.28, 0.28, 0.76, 0, -0.32, -0.4, hullMat, "z");
  if (detail === "high") {
    addCylModule(0.2, 0.22, 0.62, 0.58, -0.32, -0.4, hullMat, "x"); // Quest airlock
    addCylModule(0.26, 0.26, 0.85, -0.7, -0.32, -0.4, hullMat, "x"); // Tranquility
    // Iconic 7-window Earth-facing Cupola Observatory Dome on nadir (-Y) of Tranquility!
    addCylModule(0.18, 0.13, 0.2, -0.86, -0.64, -0.4, darkMetalMat, "y");
    const cupolaDome = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.08, 7), cupolaGlassMat);
    cupolaDome.position.set(-0.86, -0.76, -0.4);
    root.add(cupolaDome);
    // Gold MLI collar & PMA-1 connecting Unity to Russian Segment
    addCylModule(0.18, 0.22, 0.34, 0, -0.32, -0.92, goldFoilMat, "z");
  }

  // Russian Orbital Segment: Zarya FGB + Zvezda Service Module + Russian Solar Wings + Docked Soyuz
  addCylModule(0.24, 0.28, 1.15, 0, -0.32, -1.62, goldFoilMat, "z"); // Zarya
  addCylModule(0.27, 0.22, 1.25, 0, -0.32, -2.76, hullMat, "z"); // Zvezda

  // Zvezda's distinct pair of blue-silver Russian solar wings
  for (const sideX of [-1, 1]) {
    const rWing = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.44), rusSolarMat);
    rWing.rotation.x = Math.PI / 2 - 0.25;
    rWing.position.set(sideX * 1.05, -0.32, -2.65);
    root.add(rWing);
  }

  if (detail === "high") {
    // Nauka nadir lab (-Y) & Poisk zenith airlock (+Y)
    addCylModule(0.22, 0.24, 0.92, 0, -0.86, -2.35, hullMat, "y");
    addCylModule(0.16, 0.18, 0.48, 0, 0.06, -2.55, hullMat, "y");

    // Docked Soyuz MS Spacecraft aft of Zvezda (-Z)
    const soyuzZ = -3.62;
    const soyuzOrb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), whiteDragonMat);
    soyuzOrb.position.set(0, -0.32, soyuzZ + 0.16);
    root.add(soyuzOrb);
    addCylModule(0.16, 0.18, 0.48, 0, -0.32, soyuzZ - 0.16, darkMetalMat, "z");
    for (const sx of [-1, 1]) {
      const sWing = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.18), rusSolarMat);
      sWing.rotation.x = Math.PI / 2;
      sWing.position.set(sx * 0.56, -0.32, soyuzZ - 0.22);
      root.add(sWing);
    }

    // Canadarm2 (SSRMS) articulated white robotic arm perched on central truss
    const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.95, 8), whiteDragonMat);
    arm1.position.set(0.32, 0.36, 0.22);
    arm1.rotation.z = -0.52;
    arm1.rotation.x = 0.28;
    root.add(arm1);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), goldFoilMat);
    elbow.position.set(0.56, 0.76, 0.34);
    root.add(elbow);
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.88, 8), whiteDragonMat);
    arm2.position.set(0.92, 0.72, 0.55);
    arm2.rotation.z = 1.42;
    arm2.rotation.y = -0.45;
    root.add(arm2);
  }

  // The real station does not have aircraft-style red/green navigation strobes.
  const beaconSprite: THREE.Sprite | null = null;
  const proceduralParts = [...root.children];
  let requested = false;
  const requestNasaModel = () => {
    if (requested) return;
    requested = true;
    void buildNasaISS({ sunDir, earthDir, eclipseRef }).then((nasa) => {
      if (!nasa) return;
      for (const part of proceduralParts) part.visible = false;
      solarWings.length = 0;
      root.add(nasa);
    });
  };

  return {
    root,
    solarWings,
    beaconSprite,
    setSunAndEclipse(sunWorld, earthWorld, eclipse) {
      if (root.visible) requestNasaModel();
      sunDir.copy(sunWorld).normalize();
      earthDir.copy(earthWorld).normalize();
      eclipseRef.value = eclipse;
    },
  };
}
