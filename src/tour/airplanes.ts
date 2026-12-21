import * as THREE from "three";
import type { Ctx } from "./context";
import { canvasTexture } from "./lib";
import type { DayMode } from "./world";

export interface AirplaneAudioState {
  /** Normalized loudness 0..1 based on closest aircraft slant distance & engine size. */
  gain: number;
  /** Real-time Doppler pitch multiplier (~0.82 receding .. ~1.22 approaching). */
  doppler: number;
  /** Stereo pan -1 (left) .. +1 (right) relative to viewer camera. */
  pan: number;
  /** Normalized slant distance 0 (overhead) .. 1 (distant horizon) for air absorption lowpass. */
  distanceNorm: number;
  /** Engine character 0 = heavy widebody bass, 1 = sleek regional higher fan pitch. */
  character: number;
}

export interface AirplanesController {
  updateAudioView(camera: THREE.Camera, mode: DayMode): AirplaneAudioState;
}

interface LiverySpec {
  primary: string;
  accent: string;
  belly: string;
  tail: string;
  tailStripe: string;
}

function makeLightGlowTex() {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0.5, 32, 32, 31);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.22, "rgba(255,255,255,0.88)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.22)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

/**
 * Procedural high-res fuselage diffuse + emissive cabin-window texture.
 * Exact UV layout after LatheGeometry.rotateX(+PI/2) with linear Z->V remap:
 *   U = 0.0 / 1.0 -> BOTTOM belly (-Y)
 *   U = 0.25      -> PORT side (+X)
 *   U = 0.50      -> TOP crown / cockpit (+Y)
 *   U = 0.75      -> STARBOARD side (-X)
 *   canvasY = 0   -> NOSE tip (+Z), canvasY = h -> TAIL tip (-Z)
 */
function makeFuselageMaps(livery: LiverySpec) {
  const albedo = canvasTexture(1024, 512, (g, w, h) => {
    // Upper pearl white fuselage
    g.fillStyle = "#f4f6f9";
    g.fillRect(0, 0, w, h);

    // Metallic light-grey lower belly centered at U = 0.0 & U = 1.0
    const leftBelly = g.createLinearGradient(0, 0, w * 0.2, 0);
    leftBelly.addColorStop(0, "#cfd6df");
    leftBelly.addColorStop(0.65, livery.belly);
    leftBelly.addColorStop(1, "#f4f6f9");
    g.fillStyle = leftBelly;
    g.fillRect(0, 0, w * 0.2, h);

    const rightBelly = g.createLinearGradient(w * 0.8, 0, w, 0);
    rightBelly.addColorStop(0, "#f4f6f9");
    rightBelly.addColorStop(0.35, livery.belly);
    rightBelly.addColorStop(1, "#cfd6df");
    g.fillStyle = rightBelly;
    g.fillRect(w * 0.8, 0, w * 0.2, h);

    // Sleek airline livery cheatlines & cabin windows along PORT (U=0.25, +U is UP) & STARBOARD (U=0.75, -U is UP)
    const drawSideDetails = (cx: number, upSign: number) => {
      // Main cheatline stripe + gold/silver pinstripe slightly below window belt
      g.fillStyle = livery.primary;
      g.fillRect(cx - upSign * 22 - (upSign < 0 ? 14 : 0), h * 0.14, 14, h * 0.72);
      g.fillStyle = livery.accent;
      g.fillRect(cx - upSign * 6 - (upSign < 0 ? 5 : 0), h * 0.14, 5, h * 0.72);

      // Passenger cabin windows evenly spaced along pressurized cabin
      g.fillStyle = "#162333";
      for (let i = 0; i < 32; i++) {
        if (i === 10 || i === 11 || i === 23) continue; // overwing & exit door breaks
        const wy = h * (0.17 + i * 0.0195);
        const wx = upSign > 0 ? cx + 10 : cx - 23;
        g.fillRect(wx, wy, 13, 6);
      }
      // Cabin entry doors
      g.strokeStyle = "#5a6675";
      g.lineWidth = 2;
      for (const dy of [0.15, 0.44, 0.78]) {
        const dx = upSign > 0 ? cx - 2 : cx - 26;
        g.strokeRect(dx, h * dy, 28, 16);
      }
    };
    drawSideDetails(w * 0.25, 1);
    drawSideDetails(w * 0.75, -1);

    // Nose cone radome seam (near canvasY = 0)
    g.fillStyle = "#e6ebf1";
    g.fillRect(0, 0, w, h * 0.055);
    g.strokeStyle = "#a5b0bd";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, h * 0.055);
    g.lineTo(w, h * 0.055);
    g.stroke();

    // Panoramic 6-pane cockpit windshield centered at TOP-NOSE (U = 0.50, canvasY = 0.095*h)
    const cockX = w * 0.5;
    const cockY = h * 0.095;
    g.fillStyle = "#0d1a29";
    g.fillRect(cockX - 96, cockY - 12, 192, 24);
    g.fillStyle = "#e9eef4";
    for (const mx of [-58, -24, 0, 24, 58]) {
      g.fillRect(cockX + mx - 2, cockY - 13, 4, 26);
    }
  });
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;

  const emissive = canvasTexture(1024, 512, (g, w, h) => {
    g.fillStyle = "#000000";
    g.fillRect(0, 0, w, h);
    const drawLitWindows = (cx: number, upSign: number) => {
      g.fillStyle = "#ffdfa8";
      for (let i = 0; i < 32; i++) {
        if (i === 10 || i === 11 || i === 23) continue;
        const wy = h * (0.17 + i * 0.0195);
        const wx = upSign > 0 ? cx + 11 : cx - 22;
        g.fillRect(wx, wy + 1, 11, 4);
      }
    };
    drawLitWindows(w * 0.25, 1);
    drawLitWindows(w * 0.75, -1);
    // Warm instrument glow inside cockpit windshield
    g.fillStyle = "#9ad8ff";
    g.fillRect(w * 0.5 - 48, h * 0.095 - 5, 96, 10);
  });
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;

  return { albedo, emissive };
}

/** Tailfin texture with bold modern airline livery diagonal stripes. */
function makeTailTex(livery: LiverySpec) {
  const tex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = livery.tail;
    g.fillRect(0, 0, w, h);
    g.fillStyle = livery.tailStripe;
    g.beginPath();
    g.moveTo(0, h * 0.85);
    g.lineTo(w, h * 0.25);
    g.lineTo(w, h * 0.52);
    g.lineTo(0, h);
    g.closePath();
    g.fill();
    g.fillStyle = livery.accent;
    g.beginPath();
    g.moveTo(0, h * 0.68);
    g.lineTo(w, h * 0.08);
    g.lineTo(w, h * 0.2);
    g.lineTo(0, h * 0.8);
    g.closePath();
    g.fill();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Spinning turbofan blade face texture. */
function makeFanBladeTex() {
  const tex = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = "#171c22";
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    const blades = 18;
    for (let i = 0; i < blades; i++) {
      g.save();
      g.rotate((i / blades) * Math.PI * 2);
      g.fillStyle = i % 2 === 0 ? "#5b6470" : "#404854";
      g.beginPath();
      g.moveTo(8, -3);
      g.lineTo(58, -7);
      g.lineTo(58, 3);
      g.lineTo(8, 2);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Center metallic spinner with white safety spiral
    g.fillStyle = "#2b313a";
    g.beginPath();
    g.arc(0, 0, 14, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#f2f5f8";
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(2, 0, 7, 0, Math.PI * 1.35);
    g.stroke();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface BuiltAirplane {
  root: THREE.Group;
  fans: THREE.Mesh[];
  strobeSprites: THREE.Sprite[];
  beaconSprites: THREE.Sprite[];
  navSprites: THREE.Sprite[];
  landingBeams: THREE.Mesh[];
  landingSprites: THREE.Sprite[];
  fuselageMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshStandardMaterial;
  engineAnchors: THREE.Object3D[];
}

/**
 * Builds a high-detail 3D commercial jetliner (nose pointing +Z, up +Y, wings ±X).
 * Supports both underwing twin-engine widebody and rear-engine T-tail regional jet layouts.
 */
function buildAirlinerMesh(
  livery: LiverySpec,
  style: "widebody" | "regional",
  scale: number,
  glowTex: THREE.Texture,
  fanTex: THREE.Texture,
): BuiltAirplane {
  const root = new THREE.Group();
  root.name = `airplane-${style}`;
  root.userData.noMerge = true;

  const { albedo, emissive } = makeFuselageMaps(livery);
  const fuselageMat = new THREE.MeshStandardMaterial({
    map: albedo,
    emissiveMap: emissive,
    emissive: new THREE.Color(0xffe0a3),
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.28,
    fog: false,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf0,
    roughness: 0.36,
    metalness: 0.38,
    fog: false,
  });
  const wingLeadMat = new THREE.MeshStandardMaterial({
    color: 0xc5cdd6,
    roughness: 0.22,
    metalness: 0.72,
    fog: false,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    map: makeTailTex(livery),
    emissiveMap: makeTailTex(livery),
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.08,
    roughness: 0.35,
    metalness: 0.22,
    fog: false,
  });
  const nacelleMat = new THREE.MeshStandardMaterial({
    color: 0xedf1f5,
    roughness: 0.3,
    metalness: 0.36,
    fog: false,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2a313a,
    roughness: 0.45,
    metalness: 0.75,
    fog: false,
  });
  const fanMat = new THREE.MeshBasicMaterial({ map: fanTex, fog: false });

  /* ---- 1. Sculpted Aerodynamic Fuselage (Lathe along Y, then rotated +X so nose = +Z) ---- */
  const len = style === "widebody" ? 20.0 : 15.8;
  const rad = style === "widebody" ? 1.18 : 0.88;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -len * 0.52), // APU tail tip
    new THREE.Vector2(rad * 0.22, -len * 0.48),
    new THREE.Vector2(rad * 0.58, -len * 0.36),
    new THREE.Vector2(rad * 0.92, -len * 0.22),
    new THREE.Vector2(rad, -len * 0.12),
    new THREE.Vector2(rad, len * 0.29),
    new THREE.Vector2(rad * 0.94, len * 0.36),
    new THREE.Vector2(rad * 0.74, len * 0.43), // cockpit brow
    new THREE.Vector2(rad * 0.42, len * 0.48),
    new THREE.Vector2(0.01, len * 0.51), // nose radome tip
  ];
  const fuseGeo = new THREE.LatheGeometry(profile, 32);
  // Rotate so Lathe +Y -> +Z (nose), U=0.50 -> TOP (+Y), U=0.25 -> PORT (+X), U=0.75 -> STARBOARD (-X), U=0 -> BELLY (-Y)
  fuseGeo.rotateX(Math.PI / 2);
  // Linearly map V along fuselage length Z so windows & cockpit sit at exact proportional stations
  const fPos = fuseGeo.getAttribute("position") as THREE.BufferAttribute;
  const fUv = fuseGeo.getAttribute("uv") as THREE.BufferAttribute;
  const zMin = -len * 0.52;
  const zMax = len * 0.51;
  for (let i = 0; i < fUv.count; i++) {
    fUv.setY(i, (fPos.getZ(i) - zMin) / (zMax - zMin));
  }
  fUv.needsUpdate = true;
  const fuselage = new THREE.Mesh(fuseGeo, fuselageMat);
  fuselage.name = "airplane-fuselage";
  root.add(fuselage);

  // Subtle wing-box belly fairing
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(rad * 1.65, rad * 0.55, len * 0.28), wingMat);
  fairing.position.set(0, -rad * 0.65, style === "widebody" ? 0.3 : -0.3);
  root.add(fairing);

  /* ---- 2. Swept Dihedral Supercritical Wings + Blended Winglets + Flap Fairings ---- */
  const halfSpan = style === "widebody" ? 10.2 : 7.6;
  const rootChord = style === "widebody" ? 4.1 : 2.9;
  const tipChord = style === "widebody" ? 1.05 : 0.85;
  const sweepBack = style === "widebody" ? 4.6 : 3.2;
  const wingZ = style === "widebody" ? 1.6 : 0.4;
  const wingY = -rad * 0.36;
  const UP_VEC = new THREE.Vector3(0, 1, 0);

  for (const side of [-1, 1]) {
    // rotateX(-PI/2) maps shape (x, y, extrudeZ) -> world (x, extrudeZ, -y):
    // so POSITIVE shape Y sweeps AFT toward -Z!
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(side * halfSpan, sweepBack);
    shape.lineTo(side * halfSpan, sweepBack + tipChord);
    shape.lineTo(side * halfSpan * 0.36, rootChord * 0.86);
    shape.lineTo(0, rootChord);
    shape.closePath();

    const wGeo = new THREE.ExtrudeGeometry(shape, {
      depth: style === "widebody" ? 0.24 : 0.17,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    wGeo.rotateX(-Math.PI / 2);
    const wing = new THREE.Mesh(wGeo, wingMat);
    wing.position.set(0, wingY, wingZ);
    wing.rotation.z = side * 0.075; // authentic 4.3° upward dihedral
    root.add(wing);

    // Metallic leading-edge slat strip aligned exactly from wing root to swept tip
    const rootPt = new THREE.Vector3(0, wingY + 0.14, wingZ);
    const tipPt = new THREE.Vector3(side * halfSpan, wingY + 0.14 + halfSpan * Math.sin(0.075), wingZ - sweepBack);
    const leadDir = tipPt.clone().sub(rootPt);
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, leadDir.length(), 8), wingLeadMat);
    lead.position.copy(rootPt).addScaledVector(leadDir, 0.5);
    lead.quaternion.setFromUnitVectors(UP_VEC, leadDir.clone().normalize());
    root.add(lead);

    // Swept sharklet winglet at tip (sweeping smoothly aft)
    const tipX = side * halfSpan;
    const tipY = wingY + halfSpan * Math.sin(0.075) + 0.12;
    const tipZ = wingZ - sweepBack - tipChord;
    const wlH = 1.38 * (style === "widebody" ? 1 : 0.78);
    const wlShape = new THREE.Shape();
    wlShape.moveTo(0, 0);
    wlShape.lineTo(tipChord * 0.92, 0);
    wlShape.lineTo(tipChord * 0.22, wlH);
    wlShape.lineTo(-tipChord * 0.25, wlH);
    wlShape.closePath();
    const wlGeo = new THREE.ExtrudeGeometry(wlShape, { depth: 0.06, bevelEnabled: false });
    wlGeo.rotateY(-Math.PI / 2); // maps shape +X -> +Z, so top sweeps aft toward -Z!
    wlGeo.translate(0.03, 0, 0);
    const winglet = new THREE.Mesh(wlGeo, tailMat);
    winglet.position.set(tipX, tipY, tipZ);
    winglet.rotation.z = -side * 0.2;
    root.add(winglet);

    // Underwing flap track fairings ("canoes")
    for (const frac of [0.28, 0.52, 0.72]) {
      const fx = side * halfSpan * frac;
      const fy = wingY + halfSpan * frac * Math.sin(0.075) - 0.1;
      const fz = wingZ - sweepBack * frac - THREE.MathUtils.lerp(rootChord, tipChord, frac) * 0.78;
      const canoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.95, 4, 8), wingMat);
      canoe.rotation.x = Math.PI / 2;
      canoe.position.set(fx, fy, fz);
      root.add(canoe);
    }
  }

  /* ---- 3. Vertical Tailfin & Horizontal Stabilizers ---- */
  const finH = style === "widebody" ? 4.4 : 3.35;
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(3.4, 0);
  finShape.lineTo(1.15, finH);
  finShape.lineTo(-0.35, finH);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  finGeo.rotateY(-Math.PI / 2); // maps shape +X -> +Z, shape +Y -> +Y
  finGeo.translate(0.09, 0, 0);
  const fin = new THREE.Mesh(finGeo, tailMat);
  fin.position.set(0, rad * 0.62, -len * 0.47);
  root.add(fin);

  // Horizontal stabilizers (tailplane — low-mounted on widebody, high T-tail on regional jet!)
  const hSpan = style === "widebody" ? 3.85 : 2.65;
  const hY = style === "widebody" ? rad * 0.35 : rad * 0.62 + finH - 0.25;
  const hZ = style === "widebody" ? -len * 0.4 : -len * 0.46;
  for (const side of [-1, 1]) {
    const hs = new THREE.Shape();
    hs.moveTo(0, 0);
    hs.lineTo(side * hSpan, 1.6);
    hs.lineTo(side * hSpan, 2.25);
    hs.lineTo(0, 1.65);
    hs.closePath();
    const hsGeo = new THREE.ExtrudeGeometry(hs, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
    hsGeo.rotateX(-Math.PI / 2);
    const stab = new THREE.Mesh(hsGeo, wingMat);
    stab.position.set(0, hY, hZ);
    stab.rotation.z = side * 0.06;
    root.add(stab);
  }

  /* ---- 4. Twin High-Bypass Turbofan Engines with Spinning Fan Blades ---- */
  const fans: THREE.Mesh[] = [];
  const engineAnchors: THREE.Object3D[] = [];
  const engR = style === "widebody" ? 0.62 : 0.42;
  const engLen = style === "widebody" ? 2.55 : 1.95;

  for (const side of [-1, 1]) {
    const eng = new THREE.Group();
    if (style === "widebody") {
      const ex = side * halfSpan * 0.34;
      const ey = wingY + halfSpan * 0.34 * 0.075 - engR - 0.16;
      const ez = wingZ - sweepBack * 0.34 + 0.52;
      eng.position.set(ex, ey, ez);
      // Aerodynamic pylon connecting nacelle to wing underside
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 1.95), wingMat);
      pylon.position.set(0, engR * 0.85, -0.55);
      eng.add(pylon);
    } else {
      // Rear-fuselage mounted engines (sleek regional jet silhouette!)
      eng.position.set(side * (rad + engR + 0.18), rad * 0.32, -len * 0.27);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 1.15), wingMat);
      strut.position.set(-side * (engR * 0.85), -0.05, 0);
      eng.add(strut);
    }

    // Outer nacelle cowling
    const cowling = new THREE.Mesh(new THREE.CylinderGeometry(engR * 0.94, engR * 0.82, engLen, 20, 1, false), nacelleMat);
    cowling.rotation.x = Math.PI / 2;
    eng.add(cowling);

    // Polished metallic intake lip ring
    const lip = new THREE.Mesh(new THREE.TorusGeometry(engR * 0.92, engR * 0.09, 10, 22), wingLeadMat);
    lip.position.z = engLen * 0.5;
    eng.add(lip);

    // Rotating turbine fan face inside intake
    const fan = new THREE.Mesh(new THREE.CircleGeometry(engR * 0.88, 20), fanMat);
    fan.position.z = engLen * 0.44;
    eng.add(fan);
    fans.push(fan);

    // Dark exhaust core cone at rear
    const exhaust = new THREE.Mesh(new THREE.ConeGeometry(engR * 0.52, engLen * 0.55, 16), darkMetalMat);
    exhaust.rotation.x = -Math.PI / 2;
    exhaust.position.z = -engLen * 0.62;
    eng.add(exhaust);

    // Anchor point for trailing vapor contrail right behind exhaust nozzle
    const anchor = new THREE.Object3D();
    anchor.position.set(0, 0, -engLen * 0.95);
    eng.add(anchor);
    engineAnchors.push(anchor);

    root.add(eng);
  }

  /* ---- 5. Authentic FAA / ICAO Aviation Lighting (Nav, Beacons, Double-Flash Strobes, Landing Beams) ---- */
  const mkSprite = (color: number, size: number, opacity = 0.95) => {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      }),
    );
    sp.scale.set(size, size, 1);
    return sp;
  };

  const navSprites: THREE.Sprite[] = [];
  const strobeSprites: THREE.Sprite[] = [];
  const beaconSprites: THREE.Sprite[] = [];
  const landingSprites: THREE.Sprite[] = [];
  const landingBeams: THREE.Mesh[] = [];

  // Wingtip positions: Port (+X) = RED, Starboard (-X) = GREEN (when nose = +Z, up = +Y!)
  const wtY = wingY + halfSpan * Math.sin(0.075) + 0.14;
  const wtZ = wingZ - sweepBack - tipChord * 0.25;

  const portRed = mkSprite(0xff2626, 2.2, 0.95);
  portRed.position.set(halfSpan + 0.12, wtY, wtZ);
  root.add(portRed);
  navSprites.push(portRed);

  const stbdGreen = mkSprite(0x22ff6a, 2.2, 0.95);
  stbdGreen.position.set(-halfSpan - 0.12, wtY, wtZ);
  root.add(stbdGreen);
  navSprites.push(stbdGreen);

  const tailWhite = mkSprite(0xf2f7ff, 1.8, 0.85);
  tailWhite.position.set(0, 0.15, -len * 0.525);
  root.add(tailWhite);
  navSprites.push(tailWhite);

  // Wingtip & tail double-flash white strobes
  for (const [sx, sy, sz] of [
    [halfSpan + 0.16, wtY + 0.08, wtZ - 0.35],
    [-halfSpan - 0.16, wtY + 0.08, wtZ - 0.35],
    [0, rad * 0.62 + finH + 0.08, -len * 0.45],
  ]) {
    const st = mkSprite(0xffffff, 4.4, 0.0);
    st.position.set(sx, sy, sz);
    root.add(st);
    strobeSprites.push(st);
  }

  // Top & bottom fuselage crimson anti-collision beacons
  for (const by of [rad + 0.16, -rad - 0.16]) {
    const bc = mkSprite(0xff1818, 3.8, 0.0);
    bc.position.set(0, by, style === "widebody" ? 1.5 : 0.6);
    root.add(bc);
    beaconSprites.push(bc);
  }

  // Wing-root forward landing headlights + soft volumetric cones (vivid at golden hour & night!)
  const coneGeo = new THREE.ConeGeometry(1.5, 11.0, 14, 1, true);
  coneGeo.translate(0, -5.5, 0);
  coneGeo.rotateX(-Math.PI / 2); // apex at 0, widens along +Z!
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d4,
    transparent: true,
    opacity: 0.075,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  });

  for (const sx of [-rad * 1.15, rad * 1.15]) {
    const ls = mkSprite(0xfff4d6, 2.8, 0.72);
    ls.position.set(sx, wingY + 0.08, wingZ + 0.35);
    root.add(ls);
    landingSprites.push(ls);

    const beam = new THREE.Mesh(coneGeo, coneMat);
    beam.position.set(sx, wingY + 0.06, wingZ + 0.4);
    beam.rotation.x = 0.09; // angled subtly downward along glide slope
    root.add(beam);
    landingBeams.push(beam);
  }

  root.scale.setScalar(scale);
  return {
    root,
    fans,
    strobeSprites,
    beaconSprites,
    navSprites,
    landingBeams,
    landingSprites,
    fuselageMat,
    tailMat,
    engineAnchors,
  };
}

/** Dynamic ribbon contrail trailing smoothly behind each turbofan engine in world space. */
class ContrailRibbon {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private readonly count: number;
  private readonly pts: THREE.Vector3[];
  private readonly posAttr: THREE.BufferAttribute;
  private initialized = false;
  private readonly sampledHead = new THREE.Vector3();
  private readonly baseWidth: number;
  private readonly endWidth: number;

  constructor(segments: number, baseWidth: number, endWidth: number) {
    this.count = segments;
    this.baseWidth = baseWidth;
    this.endWidth = endWidth;
    this.pts = Array.from({ length: segments }, () => new THREE.Vector3());

    // Dual crossed perpendicular strips (horizontal + vertical) so contrails stay soft & volumetric from every angle
    const verts = new Float32Array(segments * 4 * 3);
    const uvs = new Float32Array(segments * 4 * 2);
    const indices: number[] = [];
    for (let i = 0; i < segments; i++) {
      const v = i / (segments - 1);
      const baseUv = i * 8;
      uvs[baseUv] = 0; uvs[baseUv + 1] = v;
      uvs[baseUv + 2] = 1; uvs[baseUv + 3] = v;
      uvs[baseUv + 4] = 0; uvs[baseUv + 5] = v;
      uvs[baseUv + 6] = 1; uvs[baseUv + 7] = v;
      if (i < segments - 1) {
        const a = i * 4;
        const b = a + 4;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
        indices.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(verts, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", this.posAttr);
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(0xf6f9fc) },
        uOpacity: { value: 0.42 },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          // Soft cross-section feather + smooth condensation onset + wispy downwind dissipation
          float crossFade = sin(vUv.x * 3.14159);
          crossFade = pow(max(0.0, crossFade), 1.35);
          float startFade = smoothstep(0.0, 0.06, vUv.y);
          float tailFade = pow(1.0 - vUv.y, 1.45);
          float puff = 0.65 + 0.35 * noise(vec2(vUv.x * 3.5, vUv.y * 18.0 - uTime * 1.4));
          float a = crossFade * startFade * tailFade * puff * uOpacity;
          if (a < 0.005) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.name = "airplane-contrail";
  }

  reset(p: THREE.Vector3) {
    this.sampledHead.copy(p);
    for (let i = 0; i < this.count; i++) this.pts[i].copy(p);
    this.initialized = true;
  }

  push(head: THREE.Vector3, t: number) {
    if (!this.initialized) {
      this.reset(head);
    } else {
      // Shift trail points backward only when head advances enough so trail stays smooth and long
      const dist = head.distanceTo(this.sampledHead);
      if (dist > 1.35) {
        this.sampledHead.copy(head);
        for (let i = this.count - 1; i > 0; i--) {
          this.pts[i].copy(this.pts[i - 1]);
          // Subtle atmospheric buoyancy / drift
          this.pts[i].y += 0.015;
        }
        this.pts[0].copy(head);
      } else {
        this.pts[0].copy(head);
      }
    }

    // Build crossed volumetric ribbon geometry (horizontal + perpendicular vertical strip)
    const dir = new THREE.Vector3();
    const side = new THREE.Vector3();
    const perpUp = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.count; i++) {
      const p = this.pts[i];
      if (i < this.count - 1) dir.subVectors(p, this.pts[i + 1]);
      else dir.subVectors(this.pts[i - 1], p);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
      side.crossVectors(dir, up);
      if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
      side.normalize();
      perpUp.crossVectors(side, dir).normalize();
      const frac = i / (this.count - 1);
      const hw = THREE.MathUtils.lerp(this.baseWidth, this.endWidth, Math.pow(frac, 0.7)) * 0.5;
      const vi = i * 4;
      this.posAttr.setXYZ(vi, p.x - side.x * hw, p.y - side.y * hw, p.z - side.z * hw);
      this.posAttr.setXYZ(vi + 1, p.x + side.x * hw, p.y + side.y * hw, p.z + side.z * hw);
      this.posAttr.setXYZ(vi + 2, p.x - perpUp.x * hw, p.y - perpUp.y * hw, p.z - perpUp.z * hw);
      this.posAttr.setXYZ(vi + 3, p.x + perpUp.x * hw, p.y + perpUp.y * hw, p.z + perpUp.z * hw);
    }
    this.posAttr.needsUpdate = true;
    this.mat.uniforms.uTime.value = t;
  }
}

interface FlightTrack {
  plane: BuiltAirplane;
  curve: THREE.CatmullRomCurve3;
  cycleSeconds: number;
  activeFrac: number; // fraction of cycle spent traversing corridor (rest is brief natural breather)
  phaseOffset: number;
  contrails: ContrailRibbon[];
  contrailOpacity: number;
  character: number; // 0 = heavy widebody, 1 = regional twinjet
  loudnessScale: number;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  active: boolean;
  wasActive: boolean;
}

/**
 * Builds 3 hyper-realistic animated commercial airplanes on staggered scenic sky
 * corridors overhead, complete with glowing cabin windows, spinning turbofan blades,
 * FAA/ICAO aviation strobes/beacons/nav/landing lights, billowing engine contrails,
 * and live 3D spatial Doppler telemetry for realistic overhead jet engine sound.
 */
export function buildAirplanes(ctx: Ctx): AirplanesController {
  const root = new THREE.Group();
  root.name = "airplanes-sky-traffic";
  root.userData.noMerge = true;
  ctx.root.add(root);

  const glowTex = makeLightGlowTex();
  const fanTex = makeFanBladeTex();

  const specs: {
    livery: LiverySpec;
    style: "widebody" | "regional";
    scale: number;
    waypoints: [number, number, number][];
    cycleSeconds: number;
    activeFrac: number;
    phaseOffset: number;
    contrailOpacity: number;
    character: number;
    loudnessScale: number;
  }[] = [
    {
      // Flight 1: Prominent Wide-body Commercial Airliner gliding SW -> overhead garden/park -> NE
      // Starts already approaching into view (~3-5s after start) so user clearly sees & hears it right away!
      livery: { primary: "#143d7a", accent: "#d8a441", belly: "#d7dde6", tail: "#103266", tailStripe: "#1e5db0" },
      style: "widebody",
      scale: 0.92,
      waypoints: [
        [-255, 110, 128],
        [-115, 121, 56],
        [-14, 46, 12],
        [98, 52, -48],
        [255, 68, -140],
      ],
      cycleSeconds: 38,
      activeFrac: 0.84,
      phaseOffset: 0.22,
      contrailOpacity: 0.34,
      character: 0.0,
      loudnessScale: 1.0,
    },
    {
      // Flight 2: Sleek Crimson Regional Twin-Jet sweeping ESE -> over park & house -> WNW
      livery: { primary: "#9c1f2e", accent: "#d4d9e0", belly: "#ced5de", tail: "#8b1927", tailStripe: "#c83242" },
      style: "regional",
      scale: 0.88,
      waypoints: [
        [250, 52, 92],
        [105, 43, 46],
        [6, 40, 22],
        [-105, 47, -26],
        [-250, 62, -108],
      ],
      cycleSeconds: 46,
      activeFrac: 0.8,
      phaseOffset: 0.68,
      contrailOpacity: 0.28,
      character: 0.85,
      loudnessScale: 0.88,
    },
    {
      // Flight 3: High-Altitude Long-Haul Jetliner leaving long sunlit twin contrails across upper sky
      livery: { primary: "#1f3554", accent: "#5ba4e5", belly: "#dce2ea", tail: "#172944", tailStripe: "#3878b8" },
      style: "widebody",
      scale: 0.86,
      waypoints: [
        [-265, 96, -78],
        [-90, 94, -36],
        [60, 94, 4],
        [265, 98, 62],
      ],
      cycleSeconds: 56,
      activeFrac: 0.9,
      phaseOffset: 0.45,
      contrailOpacity: 0.48,
      character: 0.3,
      loudnessScale: 0.48,
    },
  ];

  const flights: FlightTrack[] = specs.map((sp) => {
    const plane = buildAirlinerMesh(sp.livery, sp.style, sp.scale, glowTex, fanTex);
    root.add(plane.root);
    const curve = new THREE.CatmullRomCurve3(sp.waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const contrails = plane.engineAnchors.map(() => {
      const c = new ContrailRibbon(48, sp.style === "widebody" ? 0.52 : 0.38, sp.style === "widebody" ? 3.2 : 2.3);
      root.add(c.mesh);
      return c;
    });
    return {
      plane,
      curve,
      cycleSeconds: sp.cycleSeconds,
      activeFrac: sp.activeFrac,
      phaseOffset: sp.phaseOffset,
      contrails,
      contrailOpacity: sp.contrailOpacity,
      character: sp.character,
      loudnessScale: sp.loudnessScale,
      pos: new THREE.Vector3(),
      prevPos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      active: false,
      wasActive: false,
    };
  });

  const ahead = new THREE.Vector3();
  const prevTan = new THREE.Vector3();
  const nextTan = new THREE.Vector3();
  const crossTmp = new THREE.Vector3();
  const worldAnchor = new THREE.Vector3();
  const dayContrail = new THREE.Color(0xf7faff);
  const goldenContrail = new THREE.Color(0xffd7b0);
  const nightContrail = new THREE.Color(0x6d84ad);

  let currentMode: DayMode = "afternoon";

  ctx.anim.push({
    update(t, dt) {
      const isNight = ctx.isNight?.() ?? false;
      const targetContrailCol = isNight ? nightContrail : currentMode === "afternoon" ? goldenContrail : dayContrail;

      for (let fIdx = 0; fIdx < flights.length; fIdx++) {
        const fl = flights[fIdx];
        const cyclePos = ((t / fl.cycleSeconds) + fl.phaseOffset) % 1;
        const active = cyclePos < fl.activeFrac;
        fl.active = active;
        fl.plane.root.visible = active;
        for (const c of fl.contrails) c.mesh.visible = active && !isNight;
        if (!active) {
          fl.wasActive = false;
          fl.vel.set(0, 0, 0);
          continue;
        }

        const u = cyclePos / fl.activeFrac; // 0..1 along curved sky corridor
        fl.prevPos.copy(fl.pos);
        fl.curve.getPointAt(u, fl.pos);
        fl.curve.getPointAt(Math.min(1, u + 0.004), ahead);

        // Compute true world velocity vector (m/s) for authentic Doppler acoustics
        if (fl.wasActive && dt > 1e-4) {
          fl.vel.subVectors(fl.pos, fl.prevPos).divideScalar(dt);
        } else {
          const totalLen = fl.curve.getLength();
          const speed = totalLen / (fl.cycleSeconds * fl.activeFrac);
          fl.curve.getTangentAt(u, fl.vel).multiplyScalar(speed);
        }

        fl.plane.root.position.copy(fl.pos);
        fl.plane.root.lookAt(ahead);

        // Natural aerodynamic banking into curve turns + subtle real-air micro turbulence
        fl.curve.getTangentAt(Math.max(0, u - 0.025), prevTan);
        fl.curve.getTangentAt(Math.min(1, u + 0.025), nextTan);
        crossTmp.crossVectors(prevTan, nextTan);
        const turnRate = THREE.MathUtils.clamp(crossTmp.y * 8.5, -0.28, 0.28);
        const gentleSway = Math.sin(t * 0.85 + fIdx * 2.1) * 0.018;
        fl.plane.root.rotateZ(-turnRate + gentleSway);

        // Spin turbofan blades rapidly
        for (const fan of fl.plane.fans) fan.rotation.z += dt * 48;

        // Smooth edge horizon fade so planes emerge/vanish gracefully at ends of sky corridor
        const edgeFade = THREE.MathUtils.smoothstep(u, 0.0, 0.06) * (1 - THREE.MathUtils.smoothstep(u, 0.94, 1.0));

        // Realistic FAA / ICAO strobe & anti-collision beacon cadences
        const strobeCycle = (t * 0.95 + fIdx * 0.37) % 1;
        const doubleFlash =
          (strobeCycle < 0.055 || (strobeCycle > 0.13 && strobeCycle < 0.185)) ? 1.0 : 0.0;
        const beaconPulse = Math.pow(Math.max(0, Math.sin((t * 1.18 + fIdx * 0.5) * Math.PI * 2)), 6);

        const nightBoost = isNight ? 1.35 : currentMode === "afternoon" ? 1.05 : 0.72;
        for (const sp of fl.plane.strobeSprites) {
          (sp.material as THREE.SpriteMaterial).opacity = doubleFlash * Math.min(1, nightBoost) * edgeFade;
        }
        for (const bc of fl.plane.beaconSprites) {
          (bc.material as THREE.SpriteMaterial).opacity = beaconPulse * Math.min(1, nightBoost) * edgeFade;
        }
        for (const nv of fl.plane.navSprites) {
          (nv.material as THREE.SpriteMaterial).opacity = (isNight ? 0.95 : 0.55) * edgeFade;
        }
        for (const ls of fl.plane.landingSprites) {
          (ls.material as THREE.SpriteMaterial).opacity = (isNight ? 0.92 : currentMode === "afternoon" ? 0.65 : 0.32) * edgeFade;
        }
        for (const bm of fl.plane.landingBeams) {
          bm.visible = isNight || currentMode === "afternoon";
          (bm.material as THREE.MeshBasicMaterial).opacity = (isNight ? 0.09 : 0.032) * edgeFade;
        }

        // Illuminated cabin windows & tail logo floodlight glow warmly at golden hour & night!
        fl.plane.fuselageMat.emissiveIntensity = isNight ? 1.15 : currentMode === "afternoon" ? 0.52 : 0.08;
        fl.plane.tailMat.emissiveIntensity = isNight ? 0.42 : 0.06;

        // Update trailing twin engine vapor contrails
        fl.plane.root.updateWorldMatrix(true, false);
        for (let eIdx = 0; eIdx < fl.plane.engineAnchors.length; eIdx++) {
          fl.plane.engineAnchors[eIdx].getWorldPosition(worldAnchor);
          const ribbon = fl.contrails[eIdx];
          if (!fl.wasActive) ribbon.reset(worldAnchor);
          ribbon.push(worldAnchor, t);
          ribbon.mat.uniforms.uColor.value.lerp(targetContrailCol, Math.min(1, dt * 2.0));
          ribbon.mat.uniforms.uOpacity.value = fl.contrailOpacity * edgeFade;
        }

        fl.wasActive = true;
      }
    },
  });

  const toPlane = new THREE.Vector3();
  const camRight = new THREE.Vector3();

  return {
    updateAudioView(camera: THREE.Camera, mode: DayMode): AirplaneAudioState {
      currentMode = mode;
      camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();

      let bestGain = 0;
      let bestDoppler = 1.0;
      let bestPan = 0;
      let bestDistNorm = 1;
      let bestChar = 0;

      for (const fl of flights) {
        if (!fl.active) continue;
        toPlane.subVectors(fl.pos, camera.position);
        const dist = Math.max(10, toPlane.length());
        if (dist > 255) continue;

        const invDist = 1 / dist;
        const nx = toPlane.x * invDist;
        const ny = toPlane.y * invDist;
        const nz = toPlane.z * invDist;

        // Edge taper so audio rises smoothly out of the far sky & fades to silence at horizon
        const horizonFade = 1 - THREE.MathUtils.smoothstep(dist, 165, 248);
        const rawGain = (1 / (1 + Math.pow(dist / 54, 1.75))) * fl.loudnessScale * horizonFade;

        if (rawGain > bestGain) {
          bestGain = rawGain;
          // Radial closing velocity: positive as plane approaches listener, negative as it recedes!
          const vClose = -(fl.vel.x * nx + fl.vel.y * ny + fl.vel.z * nz);
          // 1.55× Doppler factor gives unmistakable authentic commercial-airliner overhead pitch sweep
          bestDoppler = THREE.MathUtils.clamp(343 / Math.max(180, 343 - vClose * 1.55), 0.78, 1.26);
          bestPan = THREE.MathUtils.clamp(nx * camRight.x + ny * camRight.y + nz * camRight.z, -0.92, 0.92);
          bestDistNorm = THREE.MathUtils.clamp((dist - 38) / 195, 0, 1);
          bestChar = fl.character;
        }
      }

      return {
        gain: THREE.MathUtils.clamp(bestGain, 0, 1),
        doppler: bestDoppler,
        pan: bestPan,
        distanceNorm: bestDistNorm,
        character: bestChar,
      };
    },
  };
}
