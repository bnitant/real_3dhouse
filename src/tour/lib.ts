import * as THREE from "three";
import { realTex } from "./realtex";
import { proceduralHeight, type SurfaceKind } from "./proceduralTextures";
import { applyEdgeWear, applySubsurface } from "./realism";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

export function makeRng(seed = 7) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number],
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------ */
/*  Procedural surface textures                                        */
/* ------------------------------------------------------------------ */

function nocturnalBackdrop() {
  const seed = makeRng(404);
  const noise = Float32Array.from({ length: 64 * 64 }, () => seed());
  const smooth = (n: number) => n * n * (3 - 2 * n);
  const field = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    const u = smooth(x - i), v = smooth(y - j);
    const at = (a: number, b: number) => noise[(a & 63) + (b & 63) * 64];
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
  return canvasTexture(1536, 768, (g, w, h) => {
    // Compose the diffuse galactic light before quantizing it to avoid rings in a dark sky.
    const pixels = g.createImageData(w, h);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const latitude = 0.205 + 0.12 * Math.sin(TAU * u - 0.7);
      for (let y = 0; y < h; y++) {
        const v = y / h, i = (x + y * w) * 4;
        const horizon = Math.exp(-((v - 0.49) ** 2) / 0.0046);
        const broad = field(u * 8, v * 8 + 4.3);
        const wisps = broad * 0.51 + field(u * 32, v * 32) * 0.34 + field(u * 128, v * 128) * 0.15;
        const d = v - latitude + (broad - 0.5) * 0.055;
        // A whisper of a dark lane only: the old narrow notch (σ≈6px, −72%)
        // printed as a thin black dashed curve across the whole sky dome.
        const band = Math.exp(-d * d / 0.0018) * (1 - 0.18 * Math.exp(-((d - 0.002) ** 2) / 0.0012));
        const wsm0 = Math.min(1, Math.max(0, (wisps - 0.22) / 0.58));
        const galactic = band * (wsm0 * wsm0 * (3 - 2 * wsm0)) * 42;
        const ground = Math.min(1, Math.max(0, (0.63 - v) * 7));
        const grain = (seed() - 0.5) * 0.35;
        // Faint afterglow of sunset lingering on the horizon (u ~ 0.05 = WNW).
        const dAz = Math.min(Math.abs(u - 0.05), 1 - Math.abs(u - 0.05));
        const twilight = Math.exp(-(dAz * dAz) / 0.004) * Math.exp(-((v - 0.50) ** 2) / 0.0011) * ground;
        pixels.data[i] = 4 + ground * (3 + 19 * horizon + galactic * 0.84) + grain + twilight * 30;
        pixels.data[i + 1] = 6 + ground * (5 + 22 * horizon + galactic * 0.88) + grain + twilight * 13;
        pixels.data[i + 2] = 11 + ground * (13 + 26 * horizon + galactic * 1.09) + grain + twilight * 5;
        pixels.data[i + 3] = 255;
      }
    }
    g.putImageData(pixels, 0, 0);
    // Discrete stars over the galactic glow: a fine field, a few bright ones
    // wearing delicate diffraction spikes. Densest toward the zenith.
    const starRng = makeRng(909);
    for (let i = 0; i < 1150; i++) {
      const x = starRng() * w;
      const y = h * 0.5 * Math.pow(starRng(), 1.35);
      const bright = starRng();
      const r = bright > 0.985 ? 2.1 : bright > 0.8 ? 1.4 : 1.0;
      const warm = starRng() > 0.82;
      g.fillStyle = warm ? `rgba(255,232,200,${0.35 + starRng() * 0.6})` : `rgba(225,238,255,${0.3 + starRng() * 0.65})`;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      if (bright > 0.985) {
        const len = 6 + starRng() * 7;
        g.strokeStyle = "rgba(220,235,255,0.4)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x - len, y);
        g.lineTo(x + len, y);
        g.moveTo(x, y - len);
        g.lineTo(x, y + len);
        g.stroke();
      }
    }
  }, [1, 1]);
}

export const textures = {
  oak(repeat: [number, number] = [2, 2], base = "#a9845d") {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(11);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        const planks = 5;
        for (let i = 0; i < planks; i++) {
          const y = (i * h) / planks;
          const shade = 0.92 + rnd() * 0.16;
          ctx.fillStyle = `rgba(${Math.round(120 * shade)},${Math.round(86 * shade)},${Math.round(54 * shade)},0.18)`;
          ctx.fillRect(0, y, w, h / planks);
          ctx.fillStyle = "rgba(38,22,12,0.38)";
          ctx.fillRect(0, y, w, 1.5);
          for (let g = 0; g < 22; g++) {
            const gy = y + rnd() * (h / planks);
            ctx.strokeStyle = `rgba(${rnd() > 0.5 ? "60,36,18" : "225,190,145"},${0.04 + rnd() * 0.08})`;
            ctx.lineWidth = 0.7 + rnd();
            ctx.beginPath();
            const bend = rnd() * 30 - 15;
            ctx.moveTo(-10, gy);
            ctx.bezierCurveTo(w * 0.3, gy + bend, w * 0.6, gy - bend, w + 10, gy + rnd() * 6 - 3);
            ctx.stroke();
          }
          if (rnd() > 0.4) {
            ctx.strokeStyle = "rgba(45,28,14,0.24)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.ellipse(rnd() * w, y + rnd() * (h / planks), 22 + rnd() * 28, 8 + rnd() * 9, 0, 0, TAU);
            ctx.stroke();
          }
        }
      },
      repeat,
    );
  },

  marble(
    base = "#ebe5db",
    vein = "#9d9588",
    secondary = "#d2c9bb",
    repeat: [number, number] = [2, 2],
    seed = 5,
  ) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(seed);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.035})`;
          ctx.fillRect(rnd() * w, rnd() * h, 30 + rnd() * 70, 20 + rnd() * 50);
        }
        for (let v = 0; v < 14; v++) {
          ctx.strokeStyle = v % 3 === 0 ? vein : secondary;
          ctx.globalAlpha = 0.08 + rnd() * 0.2;
          ctx.lineWidth = 0.6 + rnd() * 2.4;
          let x = rnd() * w,
            y = -20;
          ctx.beginPath();
          ctx.moveTo(x, y);
          while (y < h + 20) {
            x += rnd() * 65 - 32;
            y += 28 + rnd() * 34;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      },
      repeat,
    );
  },

  stoneFloor(base = "#cbc2b3", line = "#b3a999", tiles = 4, repeat: [number, number] = [3, 3]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(23);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 5000; i++) {
          ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(70,60,50,0.035)";
          ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 4, 2 + rnd() * 4);
        }
        ctx.strokeStyle = line;
        ctx.lineWidth = 2;
        const step = w / tiles;
        for (let i = 0; i <= tiles; i++) {
          ctx.beginPath();
          ctx.moveTo(i * step, 0);
          ctx.lineTo(i * step, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * step);
          ctx.lineTo(w, i * step);
          ctx.stroke();
        }
      },
      repeat,
    );
  },

  wallTiles(base = "#e8e2d8", line = "#cfc6b8", cols = 3, rows = 6, repeat: [number, number] = [1.5, 2]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(31);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 12; i++) {
          const g = ctx.createLinearGradient(0, (i * h) / rows, w, (i * h) / rows);
          g.addColorStop(0, `rgba(255,255,255,${rnd() * 0.08})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, (i * h) / rows, w, h / rows);
        }
        ctx.strokeStyle = line;
        ctx.lineWidth = 2;
        for (let c = 0; c <= cols; c++) {
          ctx.beginPath();
          ctx.moveTo((c * w) / cols, 0);
          ctx.lineTo((c * w) / cols, h);
          ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
          ctx.beginPath();
          ctx.moveTo(0, (r * h) / rows);
          ctx.lineTo(w, (r * h) / rows);
          ctx.stroke();
        }
      },
      repeat,
    );
  },

  grass(repeat: [number, number] = [10, 14]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(57);
        ctx.fillStyle = "#627d46";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 ? "rgba(255,255,200,0.035)" : "rgba(20,50,10,0.045)";
          ctx.fillRect(0, (i * h) / 6, w, h / 6);
        }
        for (let i = 0; i < 11000; i++) {
          const x = rnd() * w;
          const y = rnd() * h;
          const g = 85 + rnd() * 70;
          ctx.strokeStyle = `rgba(${50 + rnd() * 30},${g},${35 + rnd() * 25},${0.25 + rnd() * 0.35})`;
          ctx.lineWidth = 0.8 + rnd();
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + rnd() * 4 - 2, y - 2 - rnd() * 5);
          ctx.stroke();
        }
      },
      repeat,
    );
  },

  stonePavers(base = "#b9b0a2", joint = "#8d8477", repeat: [number, number] = [5, 8]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(88);
        ctx.fillStyle = joint;
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 4;
        for (let r = 0; r < rows; r++) {
          for (let c = -1; c < cols + 1; c++) {
            const off = r % 2 ? 0.5 : 0;
            const x = ((c + off) * w) / cols;
            const y = (r * h) / rows;
            const v = rnd() * 18 - 9;
            ctx.fillStyle = shade(base, v);
            ctx.fillRect(x + 3, y + 3, w / cols - 6, h / rows - 6);
            for (let n = 0; n < 30; n++) {
              ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(50,45,35,0.06)";
              ctx.fillRect(x + 4 + rnd() * (w / cols - 10), y + 4 + rnd() * (h / rows - 10), 2 + rnd() * 4, 2 + rnd() * 3);
            }
          }
        }
      },
      repeat,
    );
  },

  woodSlats(base = "#5b3b28", dark = "#2e1e15", repeat: [number, number] = [4, 1]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(93);
        ctx.fillStyle = dark;
        ctx.fillRect(0, 0, w, h);
        const count = 14;
        for (let i = 0; i < count; i++) {
          const x = (i * w) / count;
          ctx.fillStyle = shade(base, rnd() * 18 - 9);
          ctx.fillRect(x + 3, 0, w / count - 8, h);
          for (let g = 0; g < 8; g++) {
            ctx.strokeStyle = `rgba(25,14,8,${0.08 + rnd() * 0.08})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x + 4 + rnd() * 20, 0);
            ctx.lineTo(x + 4 + rnd() * 20, h);
            ctx.stroke();
          }
        }
      },
      repeat,
    );
  },

  rug(a = "#5f6a55", b = "#c8b79b", c = "#3c3c36", style = 0) {
    return canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, w, h);
      if (style === 0) {
        ctx.strokeStyle = b;
        ctx.lineWidth = 26;
        ctx.strokeRect(26, 26, w - 52, h - 52);
        ctx.strokeStyle = c;
        ctx.lineWidth = 6;
        ctx.strokeRect(52, 52, w - 104, h - 104);
        for (let i = 0; i < 9; i++) {
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate((i * Math.PI) / 9);
          ctx.fillStyle = i % 2 ? b : c;
          ctx.beginPath();
          ctx.ellipse(0, 100, 16, 74, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      } else if (style === 1) {
        ctx.strokeStyle = c;
        ctx.lineWidth = 12;
        for (let i = 0; i < 8; i++) {
          ctx.strokeRect(30 + i * 28, 30 + i * 28, w - 60 - i * 56, h - 60 - i * 56);
        }
        ctx.fillStyle = b;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 54, 0, TAU);
        ctx.fill();
      } else {
        for (let i = 0; i < 7; i++) {
          const g = ctx.createLinearGradient(0, (i * h) / 7, w, (i * h + 24) / 7);
          g.addColorStop(0, i % 2 ? b : a);
          g.addColorStop(1, i % 2 ? a : b);
          ctx.fillStyle = g;
          ctx.fillRect(-20, (i * h) / 7, w + 40, 26);
        }
        ctx.strokeStyle = c;
        ctx.lineWidth = 20;
        ctx.strokeRect(0, 0, w, h);
      }
    });
  },

  solar() {
    return canvasTexture(
      256,
      160,
      (ctx, w, h) => {
        ctx.fillStyle = "#0d1b2e";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "rgba(140,180,230,0.55)";
        ctx.lineWidth = 2;
        for (let i = 1; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo((i * w) / 6, 0);
          ctx.lineTo((i * w) / 6, h);
          ctx.stroke();
        }
        for (let i = 1; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(0, (i * h) / 4);
          ctx.lineTo(w, (i * h) / 4);
          ctx.stroke();
        }
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, "rgba(70,110,170,0.35)");
        g.addColorStop(0.5, "rgba(255,255,255,0.05)");
        g.addColorStop(1, "rgba(35,60,110,0.25)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#b7c1cc";
        ctx.lineWidth = 5;
        ctx.strokeRect(2, 2, w - 4, h - 4);
      },
      [1, 1],
    );
  },

  screenFrame() {
    return canvasTexture(
      1280,
      720,
      (ctx, w, h) => {
        const rnd = makeRng(120);
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, "#0d1c31");
        sky.addColorStop(0.34, "#3e4e63");
        sky.addColorStop(0.58, "#d08e63");
        sky.addColorStop(0.72, "#f0c08a");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255,236,205,0.95)";
        ctx.beginPath();
        ctx.arc(w * 0.66, h * 0.58, 62, 0, TAU);
        ctx.fill();
        // distant dunes / hills
        for (let layer = 0; layer < 4; layer++) {
          ctx.fillStyle = ["#6e5550", "#8b6048", "#b47b53", "#3e2f2c"][layer];
          ctx.beginPath();
          ctx.moveTo(0, h);
          let x = 0;
          ctx.lineTo(0, h * (0.62 + layer * 0.07));
          while (x < w) {
            x += 60 + rnd() * 80;
            ctx.quadraticCurveTo(x - 40, h * (0.56 + layer * 0.08) + rnd() * 50, x, h * (0.63 + layer * 0.075) + rnd() * 30);
          }
          ctx.lineTo(w, h);
          ctx.fill();
        }
        // tiny traveller silhouette
        ctx.fillStyle = "#1a1412";
        ctx.fillRect(w * 0.34, h * 0.78, 10, 34);
        ctx.beginPath();
        ctx.arc(w * 0.34 + 5, h * 0.775, 8, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#f4e6ce";
        ctx.font = "500 30px Georgia, serif";
        ctx.fillText("THE LONG WAY HOME", 70, 105);
        ctx.font = "17px Helvetica, Arial, sans-serif";
        ctx.fillStyle = "rgba(244,230,206,0.72)";
        ctx.fillText("A film by the residents", 72, 138);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(0, h - 46, w, 46);
      },
      [1, 1],
    );
  },

  painting(kind = 0) {
    return canvasTexture(512, 640, (ctx, w, h) => {
      const rnd = makeRng(40 + kind * 13);
      if (kind === 0) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#d8c4a8");
        g.addColorStop(0.55, "#b98d68");
        g.addColorStop(1, "#4f463c");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#f3e6cf";
        ctx.beginPath();
        ctx.arc(w * 0.58, h * 0.36, 84, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = `rgba(60,48,38,${0.3 + i * 0.1})`;
          ctx.beginPath();
          ctx.moveTo(0, h);
          ctx.quadraticCurveTo(w * (0.2 + i * 0.14), h * (0.64 - i * 0.05), w, h);
          ctx.fill();
        }
      } else if (kind === 1) {
        ctx.fillStyle = "#ece3d4";
        ctx.fillRect(0, 0, w, h);
        ctx.lineWidth = 22;
        for (let i = 0; i < 6; i++) {
          ctx.strokeStyle = ["#6e4b34", "#a7784e", "#33402f", "#bfa27a", "#3f3b36", "#8a6648"][i];
          ctx.beginPath();
          ctx.moveTo(70 + rnd() * 80, 80 + i * 86);
          ctx.bezierCurveTo(200, 40 + i * 96, 300, 140 + i * 82, 444, 70 + i * 88);
          ctx.stroke();
        }
        ctx.strokeStyle = "#baa06e";
        ctx.lineWidth = 10;
        ctx.strokeRect(24, 24, w - 48, h - 48);
      } else {
        ctx.fillStyle = "#232a26";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 42; i++) {
          const x = rnd() * w;
          const y = rnd() * h;
          const r = 6 + rnd() * 44;
          ctx.fillStyle = ["rgba(190,160,110,0.24)", "rgba(120,140,120,0.2)", "rgba(240,230,210,0.15)"][i % 3];
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(225,205,165,0.8)";
        for (let i = 0; i < 26; i++) ctx.fillRect(rnd() * w, rnd() * h, 2, 18 + rnd() * 40);
      }
    });
  },

  omSymbol() {
    return canvasTexture(512, 512, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(0,0,0,0)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#c9a25b";
      ctx.lineWidth = 16;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(w * 0.42, h * 0.38, 48, Math.PI * 0.9, Math.PI * 2.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.58, h * 0.38, 48, Math.PI * 1.05, Math.PI * 2.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.3);
      ctx.quadraticCurveTo(w * 0.34, h * 0.55, w * 0.4, h * 0.7);
      ctx.quadraticCurveTo(w * 0.46, h * 0.8, w * 0.58, h * 0.7);
      ctx.quadraticCurveTo(w * 0.68, h * 0.6, w * 0.58, h * 0.52);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.66, h * 0.38, 30, 0, Math.PI * 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.6, h * 0.22, 12, 0, TAU);
      ctx.fillStyle = "#c9a25b";
      ctx.fill();
    });
  },

  /**
   * Equirectangular sky for a time of day. The sun/moon disc is drawn at the exact
   * bearing of the scene's key light so the sky and the shadows always agree.
   */
  skyFor(mode: "day" | "afternoon" | "night", dir: [number, number, number] = [-17.5, 25.5, 20.5]) {
    if (mode === "night") return nocturnalBackdrop();
    return canvasTexture(
      2048,
      1024,
      (ctx, w, h) => {
        const stops: Record<string, [number, string][]> = {
          day: [[0, "#154a9c"], [0.14, "#2b6fc0"], [0.30, "#5f9fd8"], [0.42, "#a8d0ef"], [0.485, "#e6f2f7"], [0.515, "#aeb69b"], [0.65, "#68755d"], [1, "#394234"]],
          afternoon: [[0, "#3b5f9e"], [0.15, "#6f97bd"], [0.27, "#b3a3b4"], [0.365, "#e2a08e"], [0.445, "#f7ad7d"], [0.495, "#ffc98a"], [0.522, "#c98a63"], [0.63, "#6f675a"], [1, "#33382e"]],
        };
        const g = ctx.createLinearGradient(0, 0, 0, h);
        for (const [o, c] of stops[mode]) g.addColorStop(o, c);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        const rnd = makeRng(mode === "day" ? 202 : 101);
        // High cirrus: long, thin, slowly curved streaks near the zenith.
        for (let i = 0; i < 24; i++) {
          const x = rnd() * w;
          const y = h * (0.04 + rnd() * 0.2);
          const len = 180 + rnd() * 420;
          ctx.strokeStyle = mode === "day" ? `rgba(255,255,255,${0.05 + rnd() * 0.1})` : `rgba(255,238,214,${0.04 + rnd() * 0.08})`;
          ctx.lineWidth = 1 + rnd() * 3;
          ctx.beginPath();
          ctx.moveTo(x - len / 2, y);
          ctx.bezierCurveTo(x - len * 0.2, y - 18 + rnd() * 36, x + len * 0.25, y + 18 - rnd() * 36, x + len / 2, y);
          ctx.stroke();
        }
        // Broad wispy cirrus banks high up: wide, soft, barely-there sheets.
        for (let i = 0; i < 10; i++) {
          const x = rnd() * w;
          const y = h * (0.08 + rnd() * 0.22);
          const rx = 260 + rnd() * 420;
          const ry = rx * (0.05 + rnd() * 0.045);
          const warm = mode === "day" ? "255,255,255" : "255,232,200";
          const bg = ctx.createRadialGradient(x, y, 2, x, y, rx);
          bg.addColorStop(0, `rgba(${warm},${0.05 + rnd() * 0.05})`);
          bg.addColorStop(1, `rgba(${warm},0)`);
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
          ctx.fill();
        }
        // Cumulus: shaded undersides first, then bright clustered tops.
        const shadowCol = mode === "day" ? "117,140,170" : "150,105,90";
        for (let cluster = 0; cluster < 58; cluster++) {
          const cx = rnd() * w;
          const cy = h * (0.08 + rnd() * 0.27);
          const puffs = 8 + Math.floor(rnd() * 8);
          for (let pass = 0; pass < 3; pass++) {
            for (let i = 0; i < puffs; i++) {
              const x = cx + (rnd() - 0.5) * 300;
              const y = cy + (rnd() - 0.5) * 62 + (pass === 0 ? 18 : pass === 1 ? 2 : -12);
              const rx = 42 + rnd() * 105;
              const ry = rx * (0.3 + rnd() * 0.2);
              const grad = ctx.createRadialGradient(x, y - ry * 0.25, 2, x, y, rx);
              if (pass === 0) {
                grad.addColorStop(0, `rgba(${shadowCol},${0.13 + rnd() * 0.08})`);
                grad.addColorStop(1, `rgba(${shadowCol},0)`);
              } else if (pass === 1) {
                grad.addColorStop(0, mode === "day" ? "rgba(255,255,255,0.34)" : "rgba(255,240,218,0.3)");
                grad.addColorStop(0.62, mode === "day" ? "rgba(248,251,255,0.13)" : "rgba(255,238,214,0.1)");
                grad.addColorStop(1, "rgba(255,255,255,0)");
              } else {
                grad.addColorStop(0, "rgba(255,255,255,0.28)");
                grad.addColorStop(1, "rgba(255,255,255,0)");
              }
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
              ctx.fill();
            }
          }
        }

        // The sun matches the scene's key light. The night moon is a separate mesh.
        const [dx, dy, dz] = dir;
        const len = Math.hypot(dx, dy, dz) || 1;
        const u = Math.atan2(dz, dx) / TAU + 0.5;
        const v = Math.asin(Math.max(-1, Math.min(1, dy / len))) / Math.PI + 0.5;
        const sxp = u * w;
        const syp = (1 - v) * h;
        const halo = mode === "day" ? 300 : 380;
        const haloCol = mode === "day" ? "255,248,225" : "255,206,140";
        const coreR = mode === "day" ? 34 : 30;
        const drawSun = (sunX: number, sunY: number) => {
          // Faint corona rays, strongest near the horizontal atmospheric glow.
          ctx.save();
          ctx.translate(sunX, sunY);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU + 0.18;
            const len = halo * (0.85 + ((i * 37) % 5) * 0.09);
            ctx.fillStyle = `rgba(${haloCol},${i % 2 ? 0.035 : 0.055})`;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a - 0.018) * len, Math.sin(a - 0.018) * len);
            ctx.lineTo(Math.cos(a + 0.018) * len, Math.sin(a + 0.018) * len);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          if (mode === "afternoon") {
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            // Rose belt hugging the horizon around the sun's azimuth.
            const belt = ctx.createRadialGradient(sunX, sunY + halo * 0.3, 8, sunX, sunY + halo * 0.3, halo * 1.7);
            belt.addColorStop(0, "rgba(255,146,120,0.13)");
            belt.addColorStop(0.55, "rgba(247,120,110,0.055)");
            belt.addColorStop(1, "rgba(247,120,110,0)");
            ctx.fillStyle = belt;
            ctx.fillRect(sunX - halo * 1.7, sunY + halo * 0.3 - halo * 1.7, halo * 3.4, halo * 3.4);
            // Sun pillar: a soft vertical shaft of light through the disc.
            ctx.translate(sunX, sunY);
            ctx.scale(0.16, 1);
            const pillar = ctx.createRadialGradient(0, 0, 4, 0, 0, halo * 0.95);
            pillar.addColorStop(0, "rgba(255,214,150,0.15)");
            pillar.addColorStop(0.5, "rgba(255,190,130,0.06)");
            pillar.addColorStop(1, "rgba(255,190,130,0)");
            ctx.fillStyle = pillar;
            ctx.fillRect(-halo, -halo * 0.95, halo * 2, halo * 1.9);
            ctx.restore();
          }
          for (const [radius, alpha] of [[halo, 0.72], [halo * 0.52, 0.34], [halo * 0.24, 0.5]] as [number, number][]) {
            const hg = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, radius);
            hg.addColorStop(0, `rgba(${haloCol},${alpha})`);
            hg.addColorStop(0.45, `rgba(${haloCol},${alpha * 0.28})`);
            hg.addColorStop(1, `rgba(${haloCol},0)`);
            ctx.fillStyle = hg;
            ctx.fillRect(sunX - radius, sunY - radius, radius * 2, radius * 2);
          }
          // Limb-darkened solar disc with fine granulation.
          const disc = ctx.createRadialGradient(sunX - coreR * 0.35, sunY - coreR * 0.35, coreR * 0.1, sunX, sunY, coreR);
          disc.addColorStop(0, "#ffffff");
          disc.addColorStop(0.55, mode === "day" ? "#fffdf4" : "#fff3cf");
          disc.addColorStop(0.86, mode === "day" ? "#ffeec2" : "#ffdf9e");
          disc.addColorStop(1, mode === "day" ? "#f7cf8e" : "#f2b96f");
          ctx.fillStyle = disc;
          ctx.beginPath();
          ctx.arc(sunX, sunY, coreR, 0, TAU);
          ctx.fill();
          const grain = makeRng(mode === "day" ? 777 : 888);
          ctx.save();
          ctx.beginPath();
          ctx.arc(sunX, sunY, coreR, 0, TAU);
          ctx.clip();
          for (let i = 0; i < 150; i++) {
            const a = grain() * TAU;
            const rr = Math.sqrt(grain()) * coreR;
            ctx.fillStyle = `rgba(214,150,70,${0.03 + grain() * 0.06})`;
            ctx.beginPath();
            ctx.arc(sunX + Math.cos(a) * rr, sunY + Math.sin(a) * rr, 0.7 + grain() * 1.8, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        };
        // Draw wrapped copies so the corona never clips at the equirect seam.
        for (const wrappedX of [sxp - w, sxp, sxp + w]) drawSun(wrappedX, syp);
        // haze along the horizon
        const hz = ctx.createLinearGradient(0, h * 0.4, 0, h * 0.56);
        const hazeCol = mode === "day" ? "226,238,247" : "244,206,160";
        hz.addColorStop(0, `rgba(${hazeCol},0)`);
        hz.addColorStop(0.62, `rgba(${hazeCol},0.62)`);
        hz.addColorStop(1, `rgba(${hazeCol},0)`);
        ctx.fillStyle = hz;
        ctx.fillRect(0, h * 0.4, w, h * 0.16);
      },
      [1, 1],
    );
  },
};

export function shade(hex: string, delta: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = clamp(((n >> 16) & 255) + delta, 0, 255);
  const g = clamp(((n >> 8) & 255) + delta, 0, 255);
  const b = clamp((n & 255) + delta, 0, 255);
  return `rgb(${r},${g},${b})`;
}

/* ------------------------------------------------------------------ */
/*  Shared material palette                                            */
/* ------------------------------------------------------------------ */

export function createMaterials() {
  const std = (o: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ envMapIntensity: 0.55, ...o });
  const phys = (o: THREE.MeshPhysicalMaterialParameters) =>
    new THREE.MeshPhysicalMaterial({ envMapIntensity: 0.8, ...o });

  const fabricMap = realTex.fabric([2, 2]);
  const fabricStd = (o: THREE.MeshStandardMaterialParameters) =>
    std({ map: fabricMap, bumpMap: fabricMap, bumpScale: 0.014, ...o });

  // Fine organic grain so foliage and bark never read as flat plastic.
  const grainTex = canvasTexture(256, 256, (g, w, h) => {
    const r = makeRng(31);
    g.fillStyle = "#808080";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = 96 + Math.floor(r() * 80);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.arc(r() * w, r() * h, 1 + r() * 3.2, 0, TAU);
      g.fill();
    }
  });
  grainTex.colorSpace = THREE.NoColorSpace;

  const mats = {
    plaster: std({ map: realTex.plaster([3, 3]), color: 0xf5efe4, roughness: 0.94, normalMap: realTex.plasterNormal([3, 3]), normalScale: new THREE.Vector2(0.32, 0.32) }),
    plasterBright: std({ map: realTex.plaster([3, 3]), color: 0xfbf7ee, roughness: 0.93, normalMap: realTex.plasterNormal([3, 3]), normalScale: new THREE.Vector2(0.22, 0.22) }),
    ceiling: std({ map: realTex.plaster([4, 4]), color: 0xfcfaf5, roughness: 0.97, normalMap: realTex.plasterNormal([4, 4]), normalScale: new THREE.Vector2(0.15, 0.15) }),
    exterior: std({ map: realTex.plaster([6, 6]), color: 0xece3d0, roughness: 0.88, normalMap: realTex.plasterNormal([6, 6]), normalScale: new THREE.Vector2(0.5, 0.5) }),
    exteriorAccent: std({ map: realTex.plaster([6, 6]), color: 0xd9cbae, roughness: 0.86, normalMap: realTex.plasterNormal([6, 6]), normalScale: new THREE.Vector2(0.5, 0.5) }),
    basalt: std({ color: 0x4b4a46, roughness: 0.7, bumpMap: realTex.concreteFloorNormal([3, 3]), bumpScale: 0.014 }),
    concrete: std({ map: realTex.concreteFloor([3, 3]), color: 0xd8d2c7, roughness: 1, roughnessMap: realTex.concreteFloorRoughness([3, 3]), normalMap: realTex.concreteFloorNormal([3, 3]), normalScale: new THREE.Vector2(0.7, 0.7) }),
    stone: std({ map: realTex.concreteFloor([4, 4]), color: 0xd6cdbd, roughness: 0.9, roughnessMap: realTex.concreteFloorRoughness([4, 4]), normalMap: realTex.concreteFloorNormal([4, 4]), normalScale: new THREE.Vector2(0.65, 0.65) }),
    stoneDark: std({ map: realTex.concreteFloor([4, 4]), color: 0x8f887d, roughness: 0.92, roughnessMap: realTex.concreteFloorRoughness([4, 4]), normalMap: realTex.concreteFloorNormal([4, 4]), normalScale: new THREE.Vector2(0.72, 0.72) }),
    granite: std({ map: realTex.granite([2, 2]), color: 0xdfe3e6, roughness: 0.34, normalMap: realTex.graniteNormal([2, 2]), normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.75 }),
    roofTiles: std({ map: realTex.roofTiles([3, 4]), color: 0xf0e4d4, roughness: 0.82, normalMap: realTex.roofTilesNormal([3, 4]), normalScale: new THREE.Vector2(0.9, 0.9) }),
    // Warm bronze-brown rather than near-black: this material frames every
    // window/door in the house, and pitch black read as drawn-on outlines.
    trim: std({ color: 0x5a4c3e, roughness: 0.6 }),
    charcoal: std({ color: 0x35312c, roughness: 0.8 }),
    black: std({ color: 0x211f1d, roughness: 0.5 }),
    walnut: std({ map: realTex.woodWalnut(), roughness: 0.56 }),
    walnutDark: std({ map: realTex.woodWalnutDark(), color: 0xf0e8df, roughness: 0.54 }),
    teak: std({ map: realTex.woodTeak(), roughness: 0.6 }),
    oak: std({ map: realTex.woodOak(), roughness: 0.58 }),
    fluted: std({ map: realTex.woodWalnut([2, 1]), bumpMap: realTex.woodWalnut([2, 1]), bumpScale: 0.012, roughness: 0.66 }),
    flutedLight: std({ map: realTex.woodTeak([2, 1]), bumpMap: realTex.woodTeak([2, 1]), bumpScale: 0.01, roughness: 0.7 }),
    flutedDark: std({ map: realTex.woodWalnutDark([2, 1]), color: 0xf0e8df, bumpMap: realTex.woodWalnutDark([2, 1]), bumpScale: 0.012, roughness: 0.78 }),
    brass: std({ color: 0xc19b58, metalness: 0.85, roughness: 0.26 }),
    brassDark: std({ color: 0x8a6c3d, metalness: 0.8, roughness: 0.36 }),
    chrome: std({ color: 0xd6d8da, metalness: 0.95, roughness: 0.12 }),
    steel: std({ color: 0xb9bcc0, metalness: 0.8, roughness: 0.32 }),
    iron: std({ color: 0x2b2b2d, metalness: 0.65, roughness: 0.48 }),
    rubber: std({ color: 0x151515, roughness: 0.92 }),
    whitePlastic: std({ color: 0xf2f1ee, roughness: 0.45 }),
    ceramic: std({ color: 0xf6f4ef, roughness: 0.18, metalness: 0.0 }),
    white: std({ color: 0xf3f0e9, roughness: 0.7 }),
    linen: fabricStd({ color: 0xd8ccb9, roughness: 0.96 }),
    linenLight: fabricStd({ color: 0xeee7db, roughness: 0.96 }),
    linenWhite: fabricStd({ color: 0xf6f2eb, roughness: 0.95 }),
    olive: fabricStd({ color: 0x5a6047, roughness: 0.95 }),
    oliveLight: fabricStd({ color: 0x8a8d72, roughness: 0.95 }),
    terracotta: fabricStd({ color: 0xa65c3d, roughness: 0.86 }),
    rust: fabricStd({ color: 0x8a4a32, roughness: 0.92 }),
    leatherCognac: std({ map: realTex.leather([1.5, 1.5]), color: 0xe6c39a, roughness: 0.58, normalMap: realTex.leatherNormal([1.5, 1.5]), normalScale: new THREE.Vector2(0.55, 0.55) }),
    leatherCharcoal: std({ map: realTex.leather([1.5, 1.5]), color: 0x55565c, roughness: 0.6, normalMap: realTex.leatherNormal([1.5, 1.5]), normalScale: new THREE.Vector2(0.55, 0.55) }),
    velvetOlive: fabricStd({ color: 0x4c5240, roughness: 0.98 }),
    velvetCamel: fabricStd({ color: 0xb28b63, roughness: 0.97 }),
    velvetCream: fabricStd({ color: 0xe2d5c1, roughness: 0.97 }),
    sofaGrey: fabricStd({ color: 0xaaa196, roughness: 0.96 }),
    cushionBrown: fabricStd({ color: 0x7b5e45, roughness: 0.95 }),
    tvBlack: phys({ color: 0x050607, roughness: 0.18, clearcoat: 0.7 }),
    screenGlow: new THREE.MeshBasicMaterial({ toneMapped: false }),
    glass: phys({
      color: 0xcfe1e6,
      roughness: 0.06,
      metalness: 0,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    glassDark: phys({
      color: 0x1a2329,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    mirror: std({ color: 0xe4ebee, metalness: 1, roughness: 0.04, envMapIntensity: 1.4 }),
    chromeLamp: std({ color: 0xfff1d6, roughness: 0.35, emissive: 0xffcf8f, emissiveIntensity: 1.6 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xfff2d6, toneMapped: false }),
    ledWarm: new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }),
    ledCool: new THREE.MeshBasicMaterial({ color: 0x9fe6ff, toneMapped: false }),
    soil: std({ map: realTex.soil([2, 2]), color: 0xcbb79e, roughness: 1, normalMap: realTex.soilNormal([2, 2]), normalScale: new THREE.Vector2(0.8, 0.8) }),    petalRose: std({ color: 0xd9556f, roughness: 0.85 }),
    petalWhite: std({ color: 0xf1e6d8, roughness: 0.88 }),
    bark: std({ color: 0x54402f, roughness: 0.95, bumpMap: grainTex, bumpScale: 0.03 }),
    leaf: std({ color: 0x3f5b33, roughness: 0.9, bumpMap: grainTex, bumpScale: 0.02 }),
    leafLight: std({ color: 0x6d8a4c, roughness: 0.9, bumpMap: grainTex, bumpScale: 0.018 }),
    hedge: std({ color: 0x35502f, roughness: 0.95, bumpMap: grainTex, bumpScale: 0.025 }),
    water: phys({
      color: 0x4d7a86,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.72,
      clearcoat: 1,
    }),
  };
  // Procedural micro-surface maps on every material so nothing renders as flat plastic.
  const bumpKind = (k: string): SurfaceKind => {
    if (k.includes("plaster") || k.includes("ceiling") || k.includes("exterior") || k.includes("stone")) return "plaster";
    if (k.includes("walnut") || k.includes("teak") || k.includes("oak") || k.includes("fluted") || k === "bark") return "wood";
    if (k.includes("linen") || k.includes("velvet") || k.includes("olive") || k.includes("cushion") || k === "rug") return "weave";
    return "soil";
  };
  for (const [key, raw] of Object.entries(mats)) {
    if (!(raw instanceof THREE.MeshStandardMaterial)) continue;
    const k = key.toLowerCase();
    if (key === "soil") continue;
    const kind = bumpKind(k);
    if (!raw.normalMap && !raw.bumpMap && key !== "mirror") {
      raw.bumpMap = proceduralHeight(kind, [2, 2]);
      raw.bumpScale = kind === "plaster" ? 0.009 : kind === "wood" ? 0.012 : 0.006;
    }
    if (!raw.roughnessMap && raw.metalness < 0.65 && raw.roughness > 0.42 && key !== "mirror") {
      raw.roughnessMap = proceduralHeight(kind, [2, 2]);
      raw.roughness = Math.min(1, raw.roughness * 1.16);
    }
    void kind;
  }
  // Subtle handcrafted edge wear + baked edge AO on dark timber & aged hardware.
  applyEdgeWear(mats.walnutDark, { wearColor: 0x9b7552, strength: 0.42, aoIntensity: 0.28, tag: "walnut-dark" });
  applyEdgeWear(mats.walnut, { wearColor: 0xb68f66, strength: 0.34, aoIntensity: 0.22, tag: "walnut" });
  applyEdgeWear(mats.teak, { wearColor: 0xc29864, strength: 0.32, aoIntensity: 0.22, tag: "teak" });
  applyEdgeWear(mats.brassDark, { wearColor: 0xd9b97e, strength: 0.48, aoIntensity: 0.25, tag: "brass-dark" });
  applyEdgeWear(mats.iron, { wearColor: 0x77797e, strength: 0.44, aoIntensity: 0.28, tag: "iron" });
  applyEdgeWear(mats.stoneDark, { wearColor: 0xb8b0a3, strength: 0.3, aoIntensity: 0.25, tag: "stone-dark" });
  // Translucent subsurface back-scattering on flower petals and glowing linen shades.
  applySubsurface(mats.petalRose, 0xff88a8, 0.45, "petal-rose");
  applySubsurface(mats.petalWhite, 0xfff5e4, 0.35, "petal-white");
  applySubsurface(mats.linenWhite, 0xffe4bc, 0.24, "linen-white");
  applySubsurface(mats.linenLight, 0xffdfad, 0.22, "linen-light");
  return mats;
}

export type Mats = ReturnType<typeof createMaterials>;

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                   */
/* ------------------------------------------------------------------ */

const geoCache = new Map<string, THREE.BufferGeometry>();
export function rboxGeo(w: number, h: number, d: number, r = 0.05, seg = 1) {
  const rr = Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002);
  const key = `r|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${rr.toFixed(3)}|${seg}`;
  if (!geoCache.has(key)) geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.max(0.002, rr)));
  return geoCache.get(key)!;
}
export function boxGeo(w: number, h: number, d: number) {
  const key = `b|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key)!;
}

export function mesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
  opts: { cast?: boolean; receive?: boolean; rx?: number; ry?: number; rz?: number; name?: string } = {},
) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (opts.name) m.name = opts.name;
  parent.add(m);
  return m;
}

/** Box with centre coordinates. */
export function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts: { cast?: boolean; receive?: boolean; ry?: number; rx?: number; rz?: number; name?: string } = {},
) {
  return mesh(parent, boxGeo(w, h, d), mat, x, y, z, opts);
}

/** Rounded box with centre coordinates (soft furniture edges). */
export function rbox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  r = 0.05,
  opts: { cast?: boolean; receive?: boolean; ry?: number; rx?: number; rz?: number; name?: string } = {},
) {
  return mesh(parent, rboxGeo(w, h, d, r), mat, x, y, z, opts);
}

export function cyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts: { cast?: boolean; receive?: boolean; rx?: number; ry?: number; rz?: number; seg?: number } = {},
) {
  const s = opts.seg ?? 20;
  return mesh(parent, new THREE.CylinderGeometry(rTop, rBot, h, s), mat, x, y, z, opts);
}

export function ball(
  parent: THREE.Object3D,
  r: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts: { sx?: number; sy?: number; sz?: number; cast?: boolean; receive?: boolean; seg?: number } = {},
) {
  const m = mesh(parent, new THREE.SphereGeometry(r, opts.seg ?? 18, opts.seg ? Math.max(8, opts.seg - 4) : 14), mat, x, y, z, {
    cast: opts.cast,
    receive: opts.receive,
  });
  m.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  return m;
}

export function planeMesh(
  parent: THREE.Object3D,
  w: number,
  h: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
) {
  const m = mesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z, { rx, ry, rz, cast: false });
  return m;
}

export const materialCache = createMaterials();

/** A point light with a soft falloff. Used sparingly. */
export function pointLight(
  parent: THREE.Object3D,
  color: number,
  intensity: number,
  distance: number,
  x: number,
  y: number,
  z: number,
  decay = 2,
) {
  const l = new THREE.PointLight(color, intensity, distance, decay);
  l.position.set(x, y, z);
  parent.add(l);
  return l;
}

export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0, ry = 0, name = "") {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  if (name) g.name = name;
  parent.add(g);
  return g;
}
