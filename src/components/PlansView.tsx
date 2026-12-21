import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Bath, BedDouble, ChefHat, Film, Flower2, Gamepad2, Sofa, Sun } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Plan data – measured in feet, directly from the supplied drawing   */
/* ------------------------------------------------------------------ */

type Kind = "bed" | "bath" | "kit" | "liv" | "hall" | "pray" | "util" | "thr" | "game" | "stair" | "bal";
interface Room {
  x: number;
  y: number;
  w: number;
  d: number;
  name: string;
  type: Kind;
  lx?: number;
  ly?: number;
  sm?: boolean;
}
type Door = [tag: string, x1: number, y1: number, x2: number, y2: number, side: number, kind: "door" | "open" | "slide", from: string, to: string, label: string];

const GR: Room[] = [
  { x: 0, y: 0, w: 15, d: 16, name: "Bedroom 1", type: "bed", lx: 7.5, ly: 12.2 },
  { x: 15, y: 0, w: 5, d: 8, name: "Bath 1", type: "bath", sm: true },
  { x: 20, y: 0, w: 5, d: 8, name: "Bath 2", type: "bath", sm: true },
  { x: 25, y: 0, w: 15, d: 16, name: "Bedroom 2", type: "bed", lx: 32.5, ly: 12.2 },
  { x: 15, y: 8, w: 10, d: 8, name: "Prayer Room", type: "pray", lx: 20, ly: 12.2 },
  { x: 0, y: 16, w: 34, d: 8, name: "Hall / Passage", type: "hall", lx: 17, ly: 21.6 },
  { x: 34, y: 16, w: 6, d: 8, name: "Guest WC", type: "bath", sm: true },
  { x: 0, y: 24, w: 18, d: 20, name: "Living Room", type: "liv", lx: 9.3, ly: 26.4 },
  { x: 18, y: 24, w: 8, d: 20, name: "Foyer & Stairs", type: "hall", lx: 20, ly: 42.6 },
  { x: 26, y: 24, w: 14, d: 20, name: "Kitchen & Dining", type: "kit", lx: 33.4, ly: 26.2 },
];
const FR: Room[] = [
  { x: 0, y: 0, w: 15, d: 16, name: "Bedroom 3", type: "bed", lx: 7.5, ly: 12.2 },
  { x: 15, y: 0, w: 5, d: 8, name: "Bath 3", type: "bath", sm: true },
  { x: 20, y: 0, w: 5, d: 8, name: "Bath 4", type: "bath", sm: true },
  { x: 25, y: 0, w: 15, d: 16, name: "Bedroom 4", type: "bed", lx: 32.5, ly: 12.2 },
  { x: 15, y: 8, w: 10, d: 8, name: "Lounge / Study", type: "util", lx: 20, ly: 12.2 },
  { x: 0, y: 16, w: 34, d: 8, name: "Upper Hall", type: "hall", lx: 17, ly: 21.6 },
  { x: 34, y: 16, w: 6, d: 8, name: "Laundry & Store", type: "util", sm: true },
  { x: 0, y: 24, w: 18, d: 20, name: "Gaming Room", type: "game", lx: 7.3, ly: 36.4 },
  { x: 18, y: 24, w: 8, d: 12, name: "Stair Landing", type: "hall", lx: 19.2, ly: 25.9 },
  { x: 18, y: 36, w: 8, d: 8, name: "Balcony", type: "bal", sm: true },
  { x: 26, y: 24, w: 14, d: 20, name: "Mini Theatre", type: "thr", lx: 33, ly: 26.2 },
];
const TR: Room[] = [
  { x: 0, y: 0, w: 40, d: 44, name: "Open Terrace", type: "bal", lx: 20, ly: 15.5 },
  { x: 18, y: 24, w: 8, d: 12, name: "Staircase / Mumty", type: "stair", lx: 20, ly: 39.8 },
];
const GD: Door[] = [
  ["D1", 19, 44, 23, 44, 1, "door", "Outside", "Foyer & Stairs", "Teak double door"],
  ["O1", 18, 24, 26, 24, -1, "open", "Foyer & Stairs", "Hall / Passage", "Full-width open arch"],
  ["D2", 6, 24, 10, 24, 1, "door", "Hall / Passage", "Living Room", "Wooden door"],
  ["O2", 18, 35, 18, 41, -1, "open", "Foyer & Stairs", "Living Room", "Open arch"],
  ["D3", 26, 37, 26, 41, 1, "door", "Foyer & Stairs", "Kitchen & Dining", "Wooden door"],
  ["D4", 28, 24, 32, 24, 1, "door", "Hall / Passage", "Kitchen & Dining", "Clear wooden door"],
  ["D5", 5, 16, 8.5, 16, -1, "door", "Hall / Passage", "Bedroom 1", "Bedroom door"],
  ["D6", 30, 16, 33.5, 16, -1, "door", "Hall / Passage", "Bedroom 2", "Bedroom door"],
  ["O4", 18, 16, 21.5, 16, -1, "open", "Hall / Passage", "Prayer Room", "Open teak arch (no door)"],
  ["D8", 34, 19, 34, 22, 1, "door", "Hall / Passage", "Guest WC", "Bathroom door"],
  ["D9", 15, 1.5, 15, 4.5, 1, "door", "Bedroom 1", "Bath 1", "Bathroom door"],
  ["D10", 25, 1.5, 25, 4.5, -1, "door", "Bedroom 2", "Bath 2", "Bathroom door"],
];
const FD: Door[] = [
  ["D11", 5, 16, 8.5, 16, -1, "door", "Upper Hall", "Bedroom 3", "Bedroom door"],
  ["D12", 30, 16, 33.5, 16, -1, "door", "Upper Hall", "Bedroom 4", "Bedroom door"],
  ["D13", 15, 1.5, 15, 4.5, 1, "door", "Bedroom 3", "Bath 3", "Bathroom door"],
  ["D14", 25, 1.5, 25, 4.5, -1, "door", "Bedroom 4", "Bath 4", "Bathroom door"],
  ["O5", 18, 16, 21.5, 16, -1, "open", "Upper Hall", "Study / Lounge", "Open teak arch (no door)"],
  ["D16", 34, 19, 34, 22, 1, "door", "Upper Hall", "Laundry & Store", "Wooden door"],
  ["D17", 6, 24, 10, 24, 1, "door", "Upper Hall", "Gaming Room", "Acoustic door"],
  ["D18", 28, 24, 32, 24, 1, "door", "Upper Hall", "Mini Theatre", "Soundproof door"],
  ["O3", 18, 24, 26, 24, 1, "open", "Stair Landing", "Upper Hall", "Full-width open arch (no wall)"],
  ["O6", 18, 36, 26, 36, -1, "open", "Stair Landing", "Balcony", "Full-width open portal (no wall)"],
  ["D21", 0, 4, 0, 10, -1, "slide", "Bedroom 3", "West balcony", "Sliding glass shutters"],
  ["D22", 40, 4, 40, 10, 1, "slide", "Bedroom 4", "East balcony", "Sliding glass shutters"],
];
const TD: Door[] = [["D20", 22, 24, 26, 24, -1, "door", "Staircase", "Open Terrace", "Mumty door"]];
const WG: [number, number, number, number][] = [
  [0, 4, 0, 10], [4, 0, 11, 0], [40, 4, 40, 10], [29, 0, 36, 0], [16, 0, 19, 0], [21, 0, 24, 0],
  [0, 28, 0, 38], [3, 44, 13, 44], [40, 28, 40, 34], [30, 44, 36, 44], [0, 18, 0, 22], [40, 18, 40, 21],
];
const WF: [number, number, number, number][] = [
  [4, 0, 11, 0], [29, 0, 36, 0], [16, 0, 19, 0], [21, 0, 24, 0],
  [0, 28, 0, 38], [3, 44, 13, 44], [40, 18, 40, 21], [30, 44, 36, 44],
];
const COL: Record<Kind, string> = {
  bed: "#f2e8d9", bath: "#e0eaec", kit: "#f3e5d5", liv: "#f3eee2", hall: "#faf6ef",
  pray: "#f5e8cd", util: "#ece6dc", thr: "#e6dfe4", game: "#e2e1ed", stair: "#fbfaf7", bal: "#e8ede1",
};
const TABS = [
  { id: "site", label: "Site plan", sheet: "A-01", title: "Site & setting" },
  { id: "ground", label: "Ground floor", sheet: "A-02", title: "Ground floor" },
  { id: "first", label: "First floor", sheet: "A-03", title: "First floor" },
  { id: "terrace", label: "Terrace", sheet: "A-04", title: "Terrace" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const LEVEL_NOTES: Record<TabId, { summary: string; items: string[]; intro: string }> = {
  site: {
    intro: "The plot, two gates, and the avenues around it.",
    summary: "A 60′ × 90′ plot with a 40′ × 44′ house footprint. Gate G1 leads straight to the front porch; the wide car gate G2 (21′-6″) opens only when you reach the middle of it. Stepping stones cross the lawn to a front-facing jhula, and two first-floor balconies project over the side paths.",
    items: ["Illuminated \"R & N's Residency\" name on the front parapet", "Front-facing garden jhula reached by stepping stones on the lawn", "Carport for sports car, SUV & superbike, lit by lanterns", "Balconies over both side paths · society road, park and clubhouse"],
  },
  ground: {
    intro: "The shared floor: open prayer arch, guest bath, clear lobbies.",
    summary: "Enter from the porch into a wide foyer with an unobstructed stair opening (O1) into the hall. The prayer room opens through a teak arch (O4), both rows of dining chairs face the table, a tall mirror sits on the living-room wall, and every room carries framed photographs under picture lights.",
    items: ["2 ensuite bedrooms · wall TV, AC beside the door, chandelier", "Living room with wall mirror and photo gallery", "Kitchen & dining · six chairs facing the table, wall TV", "Prayer room (O4), guest WC with rain shower, lit foyer gallery"],
  },
  first: {
    intro: "Balconies to both bedrooms, a dark gaming room, an easy study.",
    summary: "Bedrooms 3 and 4 each open through sliding glass shutters (D21, D22) onto a 5′ × 10′ lawned balcony with flowers, chairs and a glass rail. The gaming room is blacked out with neon lighting and four clearly separated play zones — a PS5/OLED media wall, an arcade cabinet on the north wall, a racing simulator in the south-east corner and a three-screen battle station on the south wall — each with its own clear chair or standing space. The study has a free-standing desk chair, and the front balcony has two chairs with a walkway between them.",
    items: ["Bedroom 3 & 4 balconies · tiled rain canopies, warm downlights, teak soffits, rose climbers and festoons", "Gaming room: blackout drapes, PS5, racing simulator, arcade", "Study: desk chair with clear floor, wall TV, two sofa cushions", "Mini theatre aisle · laundry with small drawers · front balcony for two"],
  },
  terrace: {
    intro: "The roof: a long jhula and a listening lounge under teak slats.",
    summary: "The stair leaves the mumty through D20. To the west a long three-seat jhula sits on its own lawn; to the east a teak pergola shelters a north-facing sofa, one armchair and a stone table with a listening tablet and a brass fire bowl. Solar panels, the water tank and flower pots complete the roof.",
    items: ["Long jhula under a pergola, on a lawn", "Sky lounge: north-facing sofa, listening tablet and fire bowl", "4 × solar panels (7′ × 3′-6″ each) and water tank", "Flower pots and a line of light round the parapet"],
  },
};

/* ------------------------------------------------------------------ */
/*  SVG plan rendering                                                 */
/* ------------------------------------------------------------------ */

const S = 20;
const OX = 86;
const OY = 62;

function ftLabel(v: number) {
  const i = Math.floor(v + 1e-9);
  const n = Math.round((v - i) * 12);
  return n ? `${i}′-${n}″` : `${i}′-0″`;
}

const X = (v: number) => OX + v * S;
const Y = (v: number) => OY + v * S;

function FloorSheet({ kind }: { kind: "ground" | "first" | "terrace" }) {
  const rooms = kind === "ground" ? GR : kind === "first" ? FR : TR;
  const doors = kind === "ground" ? GD : kind === "first" ? FD : TD;
  const windows = kind === "ground" ? WG : kind === "first" ? WF : [];
  const ink = "#4d443a";
  const soft = "#8f8374";
  const furniture: ReactNode[] = [];
  // the first-floor sheet is drawn wider so the two side balconies fit
  const wide = kind === "first";
  const LX = OX - (wide ? 112 : 0);

  const rect = (x: number, y: number, w: number, d: number, fill = "#f6f1e9", stroke = ink, sw = 0.9, rx = 0) => (
    <rect x={X(x)} y={Y(y)} width={w * S} height={d * S} fill={fill} stroke={stroke} strokeWidth={sw} rx={rx} />
  );
  const line = (x1: number, y1: number, x2: number, y2: number, stroke = ink, sw = 0.8, dash?: string) => (
    <line x1={X(x1)} y1={Y(y1)} x2={X(x2)} y2={Y(y2)} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} strokeLinecap="round" />
  );
  const txt = (x: number, y: number, t: string, size = 9, weight = 500, fill = ink, anchor: "start" | "middle" | "end" = "middle") => (
    <text x={X(x)} y={Y(y)} fontSize={size} fontWeight={weight} fill={fill} textAnchor={anchor} fontFamily="Manrope, ui-sans-serif, sans-serif">
      {t}
    </text>
  );
  const smallFurn = (x: number, y: number, w: number, d: number, fill = "#eee7dc", stroke = soft, rx = 0) =>
    rect(x, y, w, d, fill, stroke, 0.8, rx);

  for (const r of rooms) {
    furniture.push(<g key={`${r.name}-fill`}>{rect(r.x, r.y, r.w, r.d, COL[r.type], "none")}</g>);

    if (r.type === "bed") {
      const west = r.x === 0;
      const bx = r.x + 4.5;
      // rug
      furniture.push(<g key={`${r.name}-rug`}>{rect(bx - 1.1, r.y + 3.1, 8.2, 9.7, "rgba(255,255,255,0.22)", "#c8bca9", 0.7, 3)}</g>);
      // wardrobe
      furniture.push(
        <g key={`${r.name}-ward`}>
          {smallFurn(west ? 0.4 : r.x + 12.5, 10.7, 2.1, 4.9, "#e7dccb")}
          {Array.from({ length: 5 }).map((_, i) => (
            <line key={i} x1={X(west ? 0.4 : r.x + 12.5)} y1={Y(11.5 + i * 0.85)} x2={X(west ? 2.5 : r.x + 14.6)} y2={Y(11.5 + i * 0.85)} stroke={soft} strokeWidth={0.6} />
          ))}
        </g>,
      );
      // bed
      furniture.push(
        <g key={`${r.name}-bed`}>
          {smallFurn(bx, r.y + 1.1, 6, 7, "#f9f5ee", ink, 3)}
          {smallFurn(bx + 0.3, r.y + 1.3, 2.55, 1.45, "#ffffff", soft, 2)}
          {smallFurn(bx + 3.15, r.y + 1.3, 2.55, 1.45, "#ffffff", soft, 2)}
          {smallFurn(bx, r.y + 4.2, 6, 3.9, "#e9dfd0", soft, 1.5)}
          {smallFurn(bx - 1.65, r.y + 1, 1.45, 1.45, "#e7d8c0", soft, 1)}
          {smallFurn(bx + 6.2, r.y + 1, 1.45, 1.45, "#e7d8c0", soft, 1)}
          {smallFurn(bx + 0.8, r.y + 8.25, 4.4, 0.75, "#e4d5bf", soft, 2)}
          {smallFurn(bx - 0.05, r.y + 0.95, 6.1, 0.35, "#6b503a", "#6b503a", 0)}
        </g>,
      );
      // AC centered cleanly on the inner bath wall (not corner!), TV mounted flat on south wall
      furniture.push(
        <g key={`${r.name}-ac`}>
          {smallFurn(west ? 14.3 : 25.0, r.y + 9.0, 0.65, 3.0, "#f7f5f0", soft, 0.8)}
          {txt(west ? 13.75 : 26.25, r.y + 10.6, "AC", 4.5, 600, soft)}
          {smallFurn(west ? 10.0 : 34.0, r.y + r.d - 0.48, 3.2, 0.34, "#2f2b28", "#1f1c1a", 0.4)}
          {txt(west ? 11.6 : 35.6, r.y + r.d - 0.85, "TV", 4.8, 700, soft)}
        </g>,
      );
    } else if (r.type === "bath") {
      if (kind === "ground" && r.name === "Guest WC") {
        furniture.push(
          <g key={`${r.name}-fix`}>
            {/* WC on NW wall */}
            {rect(r.x + 0.35, r.y + 0.3, 1.9, 0.7, "#d9cfc0", soft, 0.7, 1)}
            <ellipse cx={X(r.x + 1.3)} cy={Y(r.y + 1.7)} rx={0.55 * S} ry={0.75 * S} fill="#fbfaf6" stroke={soft} strokeWidth={0.8} />
            {/* Walk-in rain shower in NE corner */}
            {smallFurn(r.x + 3.25, r.y + 0.25, 2.45, 2.5, "#e6f0f4", "#7d9aa4", 1)}
            {line(r.x + 3.25, r.y + 2.75, r.x + 5.7, r.y + 2.75, "#3c6f8b", 1.2)}
            {txt(r.x + 4.48, r.y + 1.6, "SHOWER", 4.6, 600, "#3c6f8b")}
            {/* Floating vanity on south wall */}
            {smallFurn(r.x + 1.7, r.y + 6.3, 3.6, 1.45, "#e8dfd2", soft, 1)}
            <ellipse cx={X(r.x + 3.5)} cy={Y(r.y + 7.0)} rx={0.62 * S} ry={0.44 * S} fill="#fbfaf6" stroke={soft} strokeWidth={0.8} />
            {txt(r.x + 3.5, r.y + 6.1, "VANITY", 4.5, 600, soft)}
          </g>,
        );
      } else {
        const westBath = r.x < 20;
        furniture.push(
          <g key={`${r.name}-fix`}>
            {rect(r.x + (westBath ? 3.3 : 0.25), r.y + 0.35, 1.55, 0.85, "#fbfaf6", soft, 0.8, 3)}
            <ellipse cx={X(r.x + (westBath ? 4.07 : 1.02))} cy={Y(r.y + 1.9)} rx={0.62 * S} ry={0.8 * S} fill="#fbfaf6" stroke={soft} strokeWidth={0.8} />
            {smallFurn(r.x + (westBath ? 0.3 : 3.2), r.y + 5.35, 2, 2.4, "#f1f5f6", "#7d9aa4")}
            {smallFurn(r.x + (westBath ? 2.2 : 0.3), r.y + 5.3, 2.6, 2.5, "#e6f0f4", "#7d9aa4", 1)}
            {line(r.x + (westBath ? 2.2 : 0.3), r.y + 6.55, r.x + (westBath ? 4.8 : 2.9), r.y + 6.55, "#7d9aa4", 0.6)}
            {smallFurn(r.x + (westBath ? 0.5 : 3.2), r.y + 5.0, 1.3, 1.1, "#f8f5ef", soft, 1)}
            {smallFurn(r.x + (westBath ? 0.4 : 3.4), r.y + 5.6, 1.4, 0.7, "#e8dfd2", soft, 0.5)}
          </g>,
        );
      }
    } else if (r.type === "kit") {
      furniture.push(
        <g key="kitchen">
          {smallFurn(37.5, 24, 2.5, 14.2, "#e9dece", ink, 0)}
          {smallFurn(37.6, 24.2, 2.3, 2.4, "#dfe6ea", "#7e8b91")}
          {txt(38.75, 25.7, "FRIDGE", 5.4, 600, "#4d443a")}
          {smallFurn(37.8, 29.5, 2.0, 2.0, "#3d3934", "#2b2723", 1)}
          {txt(38.8, 30.7, "HOB", 5.2, 600, "#f4efe6")}
          {smallFurn(37.8, 33.0, 2.0, 2.4, "#dfe8ee", "#7e8b91", 1)}
          {txt(38.8, 34.4, "SINK", 5.2, 600)}
          {smallFurn(37.6, 38.4, 2.3, 2.4, "#fbfaf6", ink, 1)}
          {txt(38.75, 39.8, "WM", 5.6, 600)}
          {smallFurn(37.5, 25.9, 2.5, 0.2, "#c5b8a5", "#c5b8a5")}
          {smallFurn(38.2, 27.0, 1.3, 2.3, "#d8cdbf", ink, 0.5)}
          {txt(38.85, 28.25, "OVEN", 5.2, 600)}
          {smallFurn(31.15, 29.6, 5.2, 2.2, "#e6dccd", ink, 1)}
          {txt(33.75, 30.95, "ISLAND", 6.3, 600)}
          {smallFurn(28.6, 30.1, 1.6, 1.2, "#e3d7c5", soft, 2)}
          {smallFurn(28.6, 32.0, 1.6, 1.2, "#e3d7c5", soft, 2)}
          {smallFurn(31, 35.4, 6, 3.4, "#f5efe4", ink, 2)}
          {txt(34, 37.35, "DINING", 6.3, 600)}
          {[31.85, 33.6, 35.35].map((cx) => (
            <g key={cx}>
              {smallFurn(cx - 0.8, 34.15, 1.6, 1.1, "#e2d6c5", ink, 1.2)}
              {smallFurn(cx - 0.8, 39.0, 1.6, 1.1, "#e2d6c5", ink, 1.2)}
            </g>
          ))}
          {smallFurn(37.6, 42.0, 2.3, 0.9, "#e9dece", ink, 0)}
          {smallFurn(39.05, 34.6, 0.32, 2.0, "#2f2b28", "#1f1c1a", 0.4)}
          {txt(38.2, 34.2, "TV", 4.6, 700, soft)}
        </g>,
      );
    } else if (r.type === "pray") {
      furniture.push(
        <g key="prayer">
          {smallFurn(18.3, 8.45, 3.4, 1.6, "#f0dfba", "#b59254", 2)}
          {txt(20, 9.55, "MANDIR", 5.8, 600, "#8a6a32")}
          {rect(17.6, 10.0, 4.8, 3.6, "rgba(255,255,255,0.2)", "#c5a66f", 0.8, 2)}
          <circle cx={X(20)} cy={Y(11.7)} r={2.3 * S} fill="none" stroke="#c5a66f" strokeWidth={0.8} />
        </g>,
      );
    } else if (r.type === "hall") {
      if (r.name.includes("Hall") || r.name.includes("Passage")) {
        // slim console in the hall (kept off the door arcs)
        furniture.push(
          <g key={`${r.name}-console`}>
            {smallFurn(9.4, 16.35, 7.4, 1.3, "#e8dccb", ink, 1)}
            {[10, 12, 14, 16].map((cx) => (
              <circle key={cx} cx={X(cx)} cy={Y(16.95)} r={0.55 * S} fill="#f5ece0" stroke={soft} strokeWidth={0.6} />
            ))}
          </g>,
        );
      }
      if (r.name.includes("Foyer") || r.name.includes("Stair") || r.name === "Stair Landing") {
        furniture.push(
          <g key="stairs">
            {rect(22.1, 25.05, 3.65, 10.95, "#fbfaf7", "#6a5d4d", 1.2)}
            {Array.from({ length: 17 }).map((_, i) => (
              <line key={i} x1={X(22.1)} y1={Y(25.3 + i * 0.64)} x2={X(25.75)} y2={Y(25.3 + i * 0.64)} stroke="#b3a897" strokeWidth={0.7} />
            ))}
            {line(23.93, 35.5, 23.93, 26.4, "#b18a52", 1.4)}
            <polygon points={`${X(23.93)},${Y(25.9)} ${X(23.25)},${Y(27.0)} ${X(24.61)},${Y(27.0)}`} fill="#b18a52" />
            {txt(24.3, 30.2, "UP", 7, 700, "#8b6a3d")}
            {kind === "ground" && smallFurn(18.5, 37.1, 0.9, 3.9, "#e3d4be", soft, 3)}
            <circle cx={X(18.8)} cy={Y(43.0)} r={1.0 * S} fill="#dfe8d5" stroke="#7d9470" strokeWidth={0.8} />
            <circle cx={X(18.8)} cy={Y(43.0)} r={0.55 * S} fill="#8ba27b" stroke="none" />
          </g>,
        );
      }
    } else if (r.type === "liv") {
      furniture.push(
        <g key="living">
          {rect(2.9, 27.9, 3.1, 8.9, "rgba(255,255,255,0.24)", "#c7bba8", 0.8, 4)}
          {Array.from({ length: 5 }).map((_, i) => (
            <line key={i} x1={X(2.9)} y1={Y(29.0 + i * 1.5)} x2={X(6.0)} y2={Y(29.0 + i * 1.5)} stroke="#c7bba8" strokeWidth={0.5} />
          ))}
          {smallFurn(2.75, 27.55, 3.1, 9.3, "#dcd2c1", ink, 4)}
          {smallFurn(2.95, 28.4, 0.8, 7.6, "#efe8dc", ink, 2)}
          {smallFurn(5.05, 28.4, 0.6, 7.6, "#efd8b2", ink, 2)}
          {smallFurn(9.1, 29.6, 2.6, 4.3, "#e9e0d2", ink, 2)}
          <ellipse cx={X(10.4)} cy={Y(31.75)} rx={0.7 * S} ry={0.6 * S} fill="#d9c7ac" stroke={soft} strokeWidth={0.7} />
          {smallFurn(17.05, 26.4, 0.7, 7.2, "#d9cdbb", ink, 0)}
          {smallFurn(17.55, 26.9, 0.22, 6.2, "#3c3630", "#3c3630", 0)}
          {txt(16.6, 30.0, "TV", 6, 600, "#4d443a")}
          {smallFurn(4.55, 40.95, 2.5, 2.3, "#d8c4a8", ink, 3)}
          {smallFurn(8.4, 40.95, 2.5, 2.3, "#c8c2b0", ink, 3)}
          {smallFurn(3.2, 40.2, 1.5, 1.5, "#e9dece", soft, 1)}
          <circle cx={X(3.2)} cy={Y(28.7)} r={0.75 * S} fill="#eaf0e2" stroke="#7d9470" strokeWidth={0.7} />
          {txt(9.3, 26.5, "LIVING", 7.5, 600)}
        </g>,
      );
    } else if (r.type === "game") {
      furniture.push(
        <g key="gaming">
          {/* blackout drapes (west) and roller blind (south) drawn closed */}
          {line(0.35, 27.4, 0.35, 38.6, "#3f3c46", 2.4)}
          {line(2.8, 43.65, 13.2, 43.65, "#3f3c46", 2.4)}
          {txt(0.9, 39.7, "DRAPES CLOSED", 4.4, 600, soft, "start")}
          {smallFurn(17.0, 27.5, 0.9, 8.4, "#d9cdbb", ink, 0)}
          {smallFurn(17.7, 27.8, 0.28, 7.8, "#3c3630", "#3c3630", 0)}
          {txt(15.6, 30.6, "OLED", 5.6, 600)}
          {smallFurn(16.75, 35.2, 0.5, 0.9, "#fbfaf6", ink, 0.4)}
          {txt(15.5, 35.95, "PS5", 5.2, 700)}
          {/* sofa backed onto the window */}
          {smallFurn(0.55, 28.3, 3.0, 8.9, "#3c3839", "#2b2829", 4)}
          {smallFurn(0.75, 28.9, 0.95, 7.7, "#5b5454", "#2b2829", 2)}
          {smallFurn(5.4, 30.8, 2.2, 3.9, "#56545f", "#3c3a45", 1)}
          <circle cx={X(3.0)} cy={Y(26.1)} r={1.0 * S} fill="#c6a0a3" stroke="#9d7b7e" strokeWidth={0.7} />
          <circle cx={X(10.4)} cy={Y(35.8)} r={1.0 * S} fill="#9a8fb5" stroke="#72688e" strokeWidth={0.7} />
          {/* battle station */}
          {smallFurn(1.9, 41.3, 8.4, 2.1, "#e5dacb", ink, 0.6)}
          {smallFurn(3.9, 42.9, 1.7, 0.3, "#3c3630", "#3c3630")}
          {smallFurn(2.6, 42.8, 1.0, 0.25, "#3c3630", "#3c3630")}
          {smallFurn(5.9, 42.8, 1.0, 0.25, "#3c3630", "#3c3630")}
          <circle cx={X(5.8)} cy={Y(39.6)} r={0.95 * S} fill="#e7d8c2" stroke={ink} strokeWidth={0.8} />
          {/* racing simulator in NE bay, facing south */}
          {smallFurn(11.6, 25.1, 3.3, 5.2, "#e6dccd", ink, 2)}
          {smallFurn(12.4, 25.5, 1.7, 1.6, "#b5434d", "#7d2b33", 3)}
          <circle cx={X(13.25)} cy={Y(27.8)} r={0.45 * S} fill="none" stroke={ink} strokeWidth={1.2} />
          {smallFurn(11.8, 29.7, 2.9, 0.3, "#3c3630", "#3c3630")}
          {txt(13.25, 29.2, "SIM", 4.4, 700)}
          {/* arcade machine flat on south wall bay with generous illuminated play zone */}
          {rect(13.4, 38.2, 3.6, 2.7, "rgba(110,210,220,0.14)", "#5e9da4", 0.7, 1)}
          {smallFurn(13.9, 41.1, 2.6, 2.1, "#56545f", "#3c3a45", 1)}
          {smallFurn(14.1, 41.2, 2.2, 0.45, "#b7a5d6", "#3c3a45")}
          {txt(15.2, 39.6, "ARCADE", 4.2, 700, soft)}
        </g>,
      );
    } else if (r.type === "thr") {
      furniture.push(
        <g key="theatre">
          {smallFurn(28.1, 43.2, 10.6, 0.7, "#2d2a27", "#1f1d1a", 0)}
          {txt(33.4, 44.35, "120″ SCREEN", 5.4, 600)}
          {/* Glowing central walkway aisle right down to the front screen */}
          {rect(31.55, 27.6, 2.85, 14.8, "rgba(195,162,126,0.14)", "#b18a52", 0.7, 1)}
          {txt(32.98, 38.6, "AISLE", 5.2, 700, "#8b6a3d")}
          {/* 2 pairs of recliners per row flanking the central aisle */}
          {[29.6, 34.8].map((ry, ri) =>
            [26.7, 29.05, 34.65, 37.0].map((cx) => (
              <g key={`${ri}-${cx}`}>
                {smallFurn(cx, ry, 2.15, 2.7, ri === 0 ? "#d8cfc2" : "#e3d8c8", ink, 2)}
                {smallFurn(cx, ry, 2.15, 0.65, "#c3a27e", "#a58766", 1)}
              </g>
            )),
          )}
          {txt(32.98, 33.4, "8 RECLINERS · 2+2", 5.2, 600, soft)}
          {smallFurn(32.1, 25.3, 1.7, 1.2, "#514b45", "#3b3632", 1)}
          {txt(32.95, 27.1, "PROJECTOR", 5.0, 600, soft)}
        </g>,
      );
    } else if (r.type === "util") {
      if (r.name.includes("Laundry")) {
        furniture.push(
          <g key="laundry">
            {smallFurn(35.3, 16.3, 2.2, 2.2, "#e7dfd3", ink, 1)}
            {smallFurn(37.6, 16.3, 2.2, 2.2, "#e7dfd3", ink, 1)}
            {smallFurn(38.3, 18.8, 1.3, 2.6, "#e8dccb", ink, 1)}{txt(38.95, 22.0, "DRAWERS", 3.8, 600, soft)}
            {txt(36.4, 17.55, "WM", 5.7, 600)}
            {txt(38.7, 17.55, "DRY", 5.7, 600)}
          </g>,
        );
      } else {
        furniture.push(
          <g key="lounge">
            {/* sofa with two cushions */}
            {smallFurn(15.7, 8.3, 5.6, 2.75, "#d8cfc0", ink, 2)}
            {smallFurn(16.1, 8.55, 1.25, 1.2, "#c9b08a", "#8d7a5c", 1)}
            {smallFurn(19.5, 8.55, 1.25, 1.2, "#b8c0a7", "#6f7e68", 1)}
            {/* bookcase, desk and a free-standing chair */}
            {smallFurn(15.3, 11.3, 1.0, 3.95, "#e6dccd", ink, 0)}
            {smallFurn(23.0, 11.5, 1.65, 3.55, "#e9dece", ink, 0.8)}
            {txt(23.85, 13.4, "DESK", 4.6, 600, soft)}
            {smallFurn(24.42, 12.0, 0.25, 2.6, "#2f2b28", "#1f1c1a", 0.3)}
            {txt(23.85, 11.1, "TV", 4.5, 700, soft)}
            {smallFurn(21.1, 12.45, 1.45, 1.45, "#e3d4bd", ink, 2)}
            <circle cx={X(23.7)} cy={Y(9.1)} r={0.5 * S} fill="#f5ece0" stroke={soft} strokeWidth={0.7} />
          </g>,
        );
      }
    } else if (r.type === "stair") {
      furniture.push(
        <g key="terrace-stair">
          {rect(22.1, 25.05, 3.65, 10.95, "#fbfaf7", "#6a5d4d", 1.2)}
          {Array.from({ length: 17 }).map((_, i) => (
            <line key={i} x1={X(22.1)} y1={Y(25.3 + i * 0.64)} x2={X(25.75)} y2={Y(25.3 + i * 0.64)} stroke="#b3a897" strokeWidth={0.7} />
          ))}
          {line(23.93, 35.5, 23.93, 26.4, "#b18a52", 1.4)}
          <polygon points={`${X(23.93)},${Y(25.9)} ${X(23.25)},${Y(27.0)} ${X(24.61)},${Y(27.0)}`} fill="#b18a52" />
        </g>,
      );
    }
  }

  // first floor: bedroom balconies and the two-chair front balcony
  if (kind === "first") {
    furniture.push(
      <g key="f1-balconies">
        {[-5, 40].map((bx) => (
          <g key={bx}>
            {rect(bx, 2, 5, 10, "#f3ede3", "#2d2721", 1.6)}
            {rect(bx + (bx < 0 ? 0.9 : 0.5), 2.5, 3.6, 9, "#cfe0bd", "#7d9470", 0.7, 2)}
            {rect(bx < 0 ? bx + 0.15 : bx + 4.05, 2.9, 0.8, 8.2, "#e2b8c0", "#a67d88", 0.7, 1)}
            {smallFurn(bx < 0 ? bx + 2.6 : bx + 0.5, 2.7, 1.9, 1.9, "#e3d4bd", ink, 2)}
            {smallFurn(bx < 0 ? bx + 2.6 : bx + 0.5, 9.4, 1.9, 1.9, "#e3d4bd", ink, 2)}
            {line(bx < 0 ? bx : bx + 5, 2, bx < 0 ? bx : bx + 5, 12, "#3c6f8b", 2.2)}
            {txt(bx + 2.5, 13.3, "BALCONY", 5.6, 700)}
            {txt(bx + 2.5, 14.35, "5′ × 10′ · lawn", 4.8, 500, soft)}
          </g>
        ))}
        {/* front balcony: two chairs with a clear walkway between */}
        {smallFurn(18.5, 39.8, 2.05, 2.05, "#e3d4bd", ink, 2)}
        {smallFurn(23.45, 39.8, 2.05, 2.05, "#e3d4bd", ink, 2)}
        <circle cx={X(25.0)} cy={Y(43.4)} r={0.5 * S} fill="#dfe8d5" stroke="#7d9470" strokeWidth={0.8} />
        {line(22, 37.2, 22, 43.2, "#b18a52", 0.9, "3 3")}
      </g>,
    );
  }

  // terrace-specific occupation
  if (kind === "terrace") {
    for (let i = 0; i < 4; i++) {
      const sx0 = 3 + i * 9;
      furniture.push(
        <g key={`solar-${i}`}>
          {rect(sx0, 3, 7, 3.5, "#233c5c", "#152a45", 1.1)}
          {Array.from({ length: 3 }).map((_, j) => (
            <line key={j} x1={X(sx0 + 1.75 * (j + 1))} y1={Y(3)} x2={X(sx0 + 1.75 * (j + 1))} y2={Y(6.5)} stroke="#7fa1c0" strokeWidth={0.5} />
          ))}
          <line x1={X(sx0)} y1={Y(4.75)} x2={X(sx0 + 7)} y2={Y(4.75)} stroke="#7fa1c0" strokeWidth={0.5} />
        </g>,
      );
    }
    furniture.push(
      <g key="terrace-occ">
        {txt(20, 8.6, "SOLAR PANELS · 4 × 7′ × 3′-6″", 6.2, 600, "#33465f")}
        {/* lawn with the long jhula */}
        {rect(1.2, 26.6, 15.4, 14.6, "#cfe0bd", "#7d9470", 1, 2)}
        {rect(2.7, 30.3, 11.6, 5.4, "#f1e3ca", "#a98a56", 1.1, 2)}
        {smallFurn(4.1, 32.1, 8.8, 1.6, "#b88c5a", "#7d5c35", 2)}
        {line(3.2, 30.8, 3.2, 35.2, "#7d5c35", 1.8)}
        {line(13.8, 30.8, 13.8, 35.2, "#7d5c35", 1.8)}
        {txt(8.5, 29.3, "LONG JHULA ON LAWN", 6.1, 600)}
        {txt(8.5, 38.6, "faces the front ↓", 5.2, 500, soft)}
        {/* World layout converted to feet: x = 20 + metres / 0.3048, y = 39 + z / 0.3048. */}
        {rect(29.5, 30.5, 8.2, 11.5, "rgba(241,227,202,0.5)", "#a98a56", 0.9, 2)}
        {smallFurn(30.0, 38.35, 7.55, 2.95, "#f5efe4", ink, 3)}
        {smallFurn(35.0, 34.1, 2.6, 2.8, "#d3b28a", ink, 3)}
        {smallFurn(31.82, 34.64, 2.62, 1.84, "#e9dece", ink, 2)}
        {smallFurn(31.55, 35.1, 1.18, 0.65, "#241d36", ink, 1)}
        <circle cx={X(33.94)} cy={Y(35.55)} r={0.49 * S} fill="#e9a04e" stroke="#a9682a" strokeWidth={0.8} />
        {txt(33.6, 32.1, "SKY LOUNGE", 6.1, 600)}
        <circle cx={X(34)} cy={Y(12)} r={2.2 * S} fill="#dbe3e8" stroke="#7f9098" strokeWidth={0.9} />
        {txt(34, 15.45, "WATER TANK", 5.8, 600, soft)}
        {txt(20, 20.2, "OPEN TERRACE  ·  40′ × 44′", 8, 600)}
        {txt(20, 21.35, "flower pots along the parapet", 5.7, 500, soft)}
      </g>,
    );
    [[2.2, 43.2], [12.9, 43.4], [28.4, 43.3], [38, 43.2], [2.3, 22.2], [15.2, 7.2], [30, 22], [38.4, 19.2]].forEach(([cx, cy], i, arr) => {
      furniture.push(
        <g key={`pot-${i}-${arr.length}`}>
          <circle cx={X(cx)} cy={Y(cy)} r={0.62 * S} fill={i % 3 === 0 ? "#d9b6a0" : "#e8dfd0"} stroke="#8d8172" strokeWidth={0.7} />
          <circle cx={X(cx)} cy={Y(cy)} r={0.32 * S} fill={["#7f9a6b", "#a67d88", "#c4a24e"][i % 3]} stroke="none" />
        </g>,
      );
    });
  }

  const furnitureDoors = doors.map((d) => {
    const [tag, x1, y1, x2, y2, side, k] = d;
    const vertical = x1 === x2;
    const w = Math.hypot(x2 - x1, y2 - y1);
    const ext = vertical ? x1 === 0 || x1 === 40 : y1 === 0 || y1 === 44;
    const t = ext ? 11 : 7;
    const cx = (X(x1) + X(x2)) / 2;
    const cy = (Y(y1) + Y(y2)) / 2;
    const gap = vertical ? (
      <rect x={cx - t / 2} y={Math.min(Y(y1), Y(y2))} width={t} height={w * S} fill="#fbf9f5" />
    ) : (
      <rect x={Math.min(X(x1), X(x2))} y={cy - t / 2} width={w * S} height={t} fill="#fbf9f5" />
    );
    let symbol: ReactNode;
    if (k === "door") {
      const hx = X(x1);
      const hy = Y(y1);
      const ex = hx + (vertical ? side * w * S : 0);
      const ey = hy + (vertical ? 0 : side * w * S);
      const jx = X(x2);
      const jy = Y(y2);
      const cross = (ex - hx) * (jy - hy) - (ey - hy) * (jx - hx);
      const sweep = cross > 0 ? 1 : 0;
      symbol = (
        <>
          <path d={`M${ex} ${ey} A${w * S} ${w * S} 0 0 ${sweep} ${jx} ${jy}`} fill="none" stroke="#a39886" strokeWidth={0.9} strokeDasharray="3 2.5" />
          <line x1={hx} y1={hy} x2={ex} y2={ey} stroke="#3d362e" strokeWidth={2} strokeLinecap="round" />
        </>
      );
    } else if (k === "slide") {
      const half = (w * S) / 2;
      symbol = vertical ? (
        <>
          <line x1={cx - 2.5} y1={Y(y1)} x2={cx - 2.5} y2={Y(y1) + half + 3} stroke="#3c6f8b" strokeWidth={2} />
          <line x1={cx + 2.5} y1={Y(y2) - half - 3} x2={cx + 2.5} y2={Y(y2)} stroke="#3c6f8b" strokeWidth={2} />
        </>
      ) : (
        <>
          <line x1={X(x1)} y1={cy - 2.5} x2={X(x1) + half + 3} y2={cy - 2.5} stroke="#3c6f8b" strokeWidth={2} />
          <line x1={X(x2) - half - 3} y1={cy + 2.5} x2={X(x2)} y2={cy + 2.5} stroke="#3c6f8b" strokeWidth={2} />
        </>
      );
    } else {
      symbol = vertical ? (
        <line x1={cx} y1={Y(y1)} x2={cx} y2={Y(y2)} stroke="#a39886" strokeWidth={1.2} strokeDasharray="4 3" />
      ) : (
        <line x1={X(x1)} y1={cy} x2={X(x2)} y2={cy} stroke="#a39886" strokeWidth={1.2} strokeDasharray="4 3" />
      );
    }
    const tx = vertical ? cx - side * 15 : cx;
    const ty = vertical ? cy : cy - side * 15;
    return (
      <g key={tag}>
        {gap}
        {symbol}
        <circle cx={tx} cy={ty} r={8.6} fill="#fbf9f5" stroke="#b38d53" strokeWidth={1.2} />
        <text x={tx} y={ty + 2.9} fontSize={7.4} fontWeight={700} fill="#594731" textAnchor="middle" fontFamily="Manrope, ui-sans-serif, sans-serif">
          {tag}
        </text>
      </g>
    );
  });

  const windowMarks = windows.map(([x1, y1, x2, y2], i) => {
    const vertical = x1 === x2;
    const len = Math.hypot(x2 - x1, y2 - y1) * S;
    const cx = (X(x1) + X(x2)) / 2;
    const cy = (Y(y1) + Y(y2)) / 2;
    return vertical ? (
      <g key={`w-${i}`}>
        <rect x={cx - 6} y={Math.min(Y(y1), Y(y2))} width={12} height={len} fill="#fbf9f5" />
        <rect x={cx - 2.6} y={Math.min(Y(y1), Y(y2))} width={5.2} height={len} fill="#cfe4ef" stroke="#3c6f8b" strokeWidth={0.9} />
      </g>
    ) : (
      <g key={`w-${i}`}>
        <rect x={Math.min(X(x1), X(x2))} y={cy - 6} width={len} height={12} fill="#fbf9f5" />
        <rect x={Math.min(X(x1), X(x2))} y={cy - 2.6} width={len} height={5.2} fill="#cfe4ef" stroke="#3c6f8b" strokeWidth={0.9} />
      </g>
    );
  });

  const labels = rooms.map((r) => {
    const cx = r.lx ?? r.x + r.w / 2;
    const cy = r.ly ?? r.y + r.d / 2;
    const nameSize = r.sm ? 6.8 : r.w <= 6 ? 8.6 : r.type === "hall" ? 8.4 : 10;
    const hideArea = r.sm;
    const showName = r.type !== "bal" || kind !== "terrace";
    return (
      <g key={`label-${r.name}`}>
        {showName && (
          <text x={X(cx)} y={Y(cy)} textAnchor="middle" fontSize={nameSize} fontWeight={600} fill="#241f1a" fontFamily="Manrope, ui-sans-serif, sans-serif">
            {r.name}
          </text>
        )}
        {!hideArea && (
          <text x={X(cx)} y={Y(cy + 1.05)} textAnchor="middle" fontSize={5.9} fontWeight={500} fill="#8b7f70" fontFamily="Manrope, ui-sans-serif, sans-serif">
            {`${r.w}′×${r.d}′${r.sm ? "" : ` · ${r.w * r.d} sq ft`}`}
          </text>
        )}
      </g>
    );
  });

  // dimension strings, top and left
  const xs = [0, 15, 20, 25, 40];
  const ys = [0, 16, 24, 44];
  const topDim = (
    <g key="topdim">
      {xs.map((v, i) => (
        <g key={v}>
          <line x1={X(v)} y1={OY - 36} x2={X(v)} y2={OY - 22} stroke="#8a7f70" strokeWidth={0.7} />
          {i > 0 && (
            <text x={(X(v) + X(xs[i - 1])) / 2} y={OY - 25} fontSize={8.2} fill="#5c5247" textAnchor="middle" fontFamily="Manrope, ui-sans-serif, sans-serif">
              {ftLabel(v - xs[i - 1])}
            </text>
          )}
        </g>
      ))}
      <line x1={X(0)} y1={OY - 44} x2={X(40)} y2={OY - 44} stroke="#5c5247" strokeWidth={0.8} />
      <line x1={X(0)} y1={OY - 49} x2={X(0)} y2={OY - 39} stroke="#5c5247" strokeWidth={0.8} />
      <line x1={X(40)} y1={OY - 49} x2={X(40)} y2={OY - 39} stroke="#5c5247" strokeWidth={0.8} />
      <text x={X(20)} y={OY - 48} fontSize={9} fontWeight={700} fill="#3f372f" textAnchor="middle" fontFamily="Manrope, ui-sans-serif, sans-serif">
        40′-0″
      </text>
    </g>
  );
  const leftDim = (
    <g key="leftdim">
      {ys.map((v, i) => (
        <g key={v}>
          <line x1={LX - 36} y1={Y(v)} x2={LX - 22} y2={Y(v)} stroke="#8a7f70" strokeWidth={0.7} />
          {i > 0 && (
            <text transform={`translate(${LX - 25}, ${(Y(v) + Y(ys[i - 1])) / 2}) rotate(-90)`} fontSize={8.2} fill="#5c5247" textAnchor="middle" fontFamily="Manrope, ui-sans-serif, sans-serif">
              {ftLabel(v - ys[i - 1])}
            </text>
          )}
        </g>
      ))}
      <line x1={LX - 44} y1={Y(0)} x2={LX - 44} y2={Y(44)} stroke="#5c5247" strokeWidth={0.8} />
      <line x1={LX - 49} y1={Y(0)} x2={LX - 39} y2={Y(0)} stroke="#5c5247" strokeWidth={0.8} />
      <line x1={LX - 49} y1={Y(44)} x2={LX - 39} y2={Y(44)} stroke="#5c5247" strokeWidth={0.8} />
      <text transform={`translate(${LX - 47}, ${Y(22)}) rotate(-90)`} fontSize={9} fontWeight={700} fill="#3f372f" textAnchor="middle" fontFamily="Manrope, ui-sans-serif, sans-serif">
        44′-0″
      </text>
    </g>
  );

  const sheetName = kind === "ground" ? "GROUND FLOOR PLAN" : kind === "first" ? "FIRST FLOOR PLAN" : "TERRACE PLAN";
  const sheetNo = kind === "ground" ? "A-02" : kind === "first" ? "A-03" : "A-04";

  return (
    <svg viewBox={wide ? "-90 0 1180 1016" : "0 0 1000 1016"} role="img" aria-label={`${sheetName} of the Diku house`} className="h-auto w-[720px] max-w-none md:w-full md:min-w-0">
      <rect x={wide ? -90 : 0} y="0" width={wide ? 1180 : 1000} height="1016" fill="#fcfaf6" />
      <g>{topDim}</g>
      <g>{leftDim}</g>
      {rooms.map((r) => (
        <rect key={`r-${r.name}`} x={X(r.x) + 1.8} y={Y(r.y) + 1.8} width={r.w * S - 3.6} height={r.d * S - 3.6} fill={COL[r.type]} />
      ))}
      {rooms.map((r) => (
        <rect key={`w-${r.name}`} x={X(r.x)} y={Y(r.y)} width={r.w * S} height={r.d * S} fill="none" stroke="#aca190" strokeWidth={1.1} />
      ))}
      <g>{furniture}</g>
      <g>{labels}</g>
      {windowMarks}
      {furnitureDoors}
      <rect x={X(0)} y={Y(0)} width={40 * S} height={44 * S} fill="none" stroke="#2d2721" strokeWidth={4.2} />
      <rect x={X(0) + 5} y={Y(0) + 5} width={40 * S - 10} height={44 * S - 10} fill="none" stroke="#e8e0d4" strokeWidth={0.8} />
      <line x1={OX} y1={OY + 44 * S + 36} x2={OX + 40 * S} y2={OY + 44 * S + 36} stroke="#2d2721" strokeWidth={1} />
      <text x={OX} y={OY + 44 * S + 55} fontSize={11} fontWeight={700} letterSpacing="1.6" fill="#2a241e" fontFamily="Manrope, ui-sans-serif, sans-serif">
        DIKU · THE COURTYARD HOUSE
      </text>
      <text x={OX} y={OY + 44 * S + 71} fontSize={8.8} fill="#84786a" fontFamily="Manrope, ui-sans-serif, sans-serif">
        {sheetName.charAt(0) + sheetName.slice(1).toLowerCase()} · furniture resolved for the 3D walkthrough · dimensions in feet
      </text>
      <text x={OX + 40 * S} y={OY + 44 * S + 55} fontSize={10} fontWeight={700} letterSpacing="1.4" fill="#2a241e" textAnchor="end" fontFamily="Manrope, ui-sans-serif, sans-serif">
        SHEET {sheetNo}
      </text>
      {/* scale bar */}
      <g transform={`translate(${OX}, ${OY + 44 * S + 82})`}>
        <rect x="0" y="0" width={5 * S} height="4" fill="#2d2721" />
        <rect x={5 * S} y="0" width={5 * S} height="4" fill="#fcfaf6" stroke="#2d2721" strokeWidth="0.8" />
        <text x="0" y="13" fontSize="7.4" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">0</text>
        <text x={5 * S} y="13" fontSize="7.4" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">5′</text>
        <text x={10 * S} y="13" fontSize="7.4" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">10′</text>
      </g>
      {/* north arrow */}
      <g transform={`translate(${wide ? 1030 : 940}, 80)`}>
        <circle r="19" fill="#fcfaf6" stroke="#2d2721" strokeWidth={1.2} />
        <polygon points="0,-15 6.5,7 0,3 -6.5,7" fill="#2d2721" />
        <text y="-24" fontSize="10" fontWeight={700} textAnchor="middle" fill="#2d2721" fontFamily="Manrope, ui-sans-serif, sans-serif">N</text>
      </g>
      <text transform={`translate(${wide ? 1052 : 962}, 118) rotate(90)`} fontSize="7" letterSpacing="1.3" fill="#8d8172" textAnchor="end" fontFamily="Manrope, ui-sans-serif, sans-serif">
        NOT FOR CONSTRUCTION
      </text>
    </svg>
  );
}

function SiteSheet() {
  const x0 = 150;
  const y0 = 42;
  const k = 8.1;
  const px = (ft: number) => x0 + ft * k;
  const py = (ft: number) => y0 + ft * k;
  return (
    <svg viewBox="0 0 1000 1000" role="img" aria-label="Site plan of the Diku plot in its society" className="h-auto w-[700px] max-w-none md:w-full md:min-w-0">
      <rect x="0" y="0" width="1000" height="1000" fill="#fcfaf6" />
      {/* neighbours & road */}
      <rect x={px(-14)} y={py(0)} width={14 * k} height={90 * k} fill="#e9e4da" stroke="#c9c0b2" />
      <rect x={px(60)} y={py(0)} width={14 * k} height={90 * k} fill="#e9e4da" stroke="#c9c0b2" />
      {["N", "E", "I", "G", "H", "B", "O", "U", "R"].map((c, i) => (
        <text key={c} x={px(-7)} y={py(33 + i * 4.2)} fontSize={10} textAnchor="middle" fill="#9a8f81" fontFamily="Manrope, ui-sans-serif, sans-serif">
          {c}
        </text>
      ))}
      {["N", "E", "I", "G", "H", "B", "O", "U", "R"].map((c, i) => (
        <text key={`r-${c}`} x={px(67)} y={py(33 + i * 4.2)} fontSize={10} textAnchor="middle" fill="#9a8f81" fontFamily="Manrope, ui-sans-serif, sans-serif">
          {c}
        </text>
      ))}
      <rect x={px(-14)} y={py(90)} width={88 * k} height={12 * k} fill="#4a4845" />
      <line x1={px(-14)} y1={py(96)} x2={px(74)} y2={py(96)} stroke="#efe8dc" strokeWidth="1.6" strokeDasharray="16 12" />
      <text x={px(30)} y={py(97.2)} fontSize={10} fontWeight={600} letterSpacing="2.6" textAnchor="middle" fill="#f5f0e7" fontFamily="Manrope, ui-sans-serif, sans-serif">
        SOCIETY ROAD
      </text>
      {/* plot */}
      <rect x={px(0)} y={py(0)} width={60 * k} height={90 * k} fill="#edf1e5" stroke="#5c5247" strokeWidth={1.5} strokeDasharray="0" />
      <rect x={px(0)} y={py(0)} width={60 * k} height={90 * k} fill="none" stroke="#2d2721" strokeWidth={3.2} />
      {/* garden */}
      <rect x={px(2.5)} y={py(56)} width={25.5 * k} height={30 * k} fill="#c9dcb6" />
      <ellipse cx={px(14)} cy={py(70)} rx="7.6px" ry="11px" fill="#fff" stroke="#fff" strokeWidth={0} opacity={0} />
      {Array.from({ length: 7 }).map((_, i) => (
        <g key={i}>
          <circle cx={px(3.4 + (i % 3) * 8.2)} cy={py(58.4 + Math.floor(i / 3) * 8.2)} r={2.2 * k} fill="#8cab77" opacity={0.72} />
          <circle cx={px(3.4 + (i % 3) * 8.2) + 12} cy={py(59.2 + Math.floor(i / 3) * 8.2) + 8} r={0.9 * k} fill={["#b23a4d", "#e3a5ad", "#e1a62f"][i % 3]} opacity={0.9} />
        </g>
      ))}
      <line x1={px(4)} y1={py(82)} x2={px(26)} y2={py(82)} stroke="#b6475a" strokeWidth={3.2} strokeDasharray="2 3" />
      <line x1={px(4)} y1={py(85)} x2={px(26)} y2={py(85)} stroke="#e0a42e" strokeWidth={3.2} strokeDasharray="2 3" />
      {/* jhula */}
      <rect x={px(9)} y={py(68)} width={8 * k} height={5 * k} fill="#f1e2c9" stroke="#b38d53" strokeWidth={1} rx="3" />
      <rect x={px(10.2)} y={py(69.5)} width={5.6 * k} height={2.2 * k} fill="#c39a68" rx="2" />
      {[0, 1].map((i) => (
        <line key={i} x1={px(9.2 + i * 7.6)} y1={py(68)} x2={px(9.2 + i * 7.6)} y2={py(73)} stroke="#7d5c35" strokeWidth="1.4" />
      ))}
      <text x={px(13)} y={py(66.6)} fontSize="8.8" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">
        JHULA
      </text>
      <text x={px(15)} y={py(88.5)} fontSize="9.8" fontWeight="700" textAnchor="middle" fill="#4d5d43" fontFamily="Manrope, ui-sans-serif, sans-serif">
        GARDEN · ROSES · MARIGOLD · LAWN
      </text>
      {/* illuminated residence name on the front parapet */}
      <rect x={px(14.6)} y={py(49.0)} width={14.8 * k} height={1.5 * k} fill="#241d16" stroke="#c19b5f" strokeWidth={0.9} rx={2} />
      <text x={px(22)} y={py(50.15)} fontSize="8.4" fontWeight="700" letterSpacing="1.5" textAnchor="middle" fill="#e6c48a" fontFamily="Georgia, serif">
        R &amp; N&apos;S RESIDENCY
      </text>
      {/* stepping stones across the lawn to the jhula */}
      {[25.3, 22.7, 20.1, 17.5, 14.8].map((sxp) => (
        <rect key={sxp} x={px(sxp) - 5} y={py(75.85) - 4} width={10} height={8} fill="#e9e3d6" stroke="#b9ae9c" strokeWidth={0.6} rx={1.5} />
      ))}
      {[[25.3, 66.65], [23.1, 67.5], [20.9, 68.3], [18.8, 69.1]].map(([sxp, syp]) => (
        <rect key={sxp} x={px(sxp) - 5} y={py(syp) - 4} width={10} height={8} fill="#e9e3d6" stroke="#b9ae9c" strokeWidth={0.6} rx={1.5} />
      ))}
      {/* first-floor balconies over the side paths */}
      {[5, 50].map((bx) => (
        <g key={bx}>
          <rect x={px(bx)} y={py(8)} width={5 * k} height={10 * k} fill="rgba(207,224,189,0.55)" stroke="#2d2721" strokeWidth={1} strokeDasharray="4 3" />
          <text transform={`translate(${px(bx + 2.9)}, ${py(13)}) rotate(-90)`} fontSize="6.4" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">
            BALCONY OVER
          </text>
        </g>
      ))}
      {/* parking */}
      <rect x={px(36)} y={py(56)} width={22 * k} height={28 * k} fill="#d7d2c9" stroke="#bfb6a8" />
      {[36.6, 44.2, 52.8, 57.6].map((bx) => (
        <line key={bx} x1={px(bx)} y1={py(58.5)} x2={px(bx)} y2={py(76.5)} stroke="#f3eee6" strokeWidth="1" />
      ))}
      {/* cars, nose north in three bays as drawn on the supplied site plan */}
      <g>
        <rect x={px(37.4)} y={py(60.2)} width={5.6 * k} height={14.2 * k} fill="#8e1b2b" rx={6} />
        <rect x={px(38.3)} y={py(64.0)} width={3.8 * k} height={5.4 * k} fill="#2b2622" rx={4} />
        <rect x={px(45.2)} y={py(60.0)} width={6.2 * k} height={15.0 * k} fill="#1d2c44" rx={6} />
        <rect x={px(46.1)} y={py(63.6)} width={4.4 * k} height={7.2 * k} fill="#2b2622" rx={4} />
        {[[37.6,62.2],[42.8,62.2],[37.6,72.2],[42.8,72.2],[45.4,62.2],[51.2,62.2],[45.4,72.8],[51.2,72.8]].map(([cx,cy]) => (
          <circle key={`${cx}-${cy}`} cx={px(cx)} cy={py(cy)} r={0.5 * k} fill="#1a1715" />
        ))}
        <rect x={px(54.2)} y={py(65.8)} width={2.0 * k} height={7.4 * k} fill="#262324" rx={4} />
        <circle cx={px(55.2)} cy={py(66.5)} r={0.5 * k} fill="#0f0e0d" />
        <circle cx={px(55.2)} cy={py(72.5)} r={0.5 * k} fill="#0f0e0d" />
        <text x={px(40.2)} y={py(78.8)} fontSize="7" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">SPORTS</text>
        <text x={px(48.3)} y={py(78.8)} fontSize="7" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">FAMILY</text>
        <text x={px(55.2)} y={py(78.8)} fontSize="7" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">BIKE</text>
      </g>
      <text x={px(47)} y={py(57.2)} fontSize="9.2" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">
        PARKING · SLATTED CARPORT
      </text>
      {/* driveway */}
      <rect x={px(28)} y={py(52)} width={6 * k} height={38 * k} fill="#e3d9ca" stroke="#c1b5a4" />
      <line x1={px(31)} y1={py(52)} x2={px(31)} y2={py(90)} stroke="#b98f5a" strokeWidth="1.1" strokeDasharray="12 9" />
      <text transform={`translate(${px(33.4)}, ${py(71)}) rotate(-90)`} fontSize="9" letterSpacing="2" textAnchor="middle" fill="#7b6a57" fontFamily="Manrope, ui-sans-serif, sans-serif">
        DRIVEWAY
      </text>
      {/* house footprint */}
      <rect x={px(10)} y={py(6)} width={40 * k} height={44 * k} fill="#f3ede3" stroke="#2d2721" strokeWidth={3} />
      {[
        [0, 0, 15, 16, "#f2e8d9"], [15, 0, 5, 8, "#e0eaec"], [20, 0, 5, 8, "#e0eaec"], [25, 0, 15, 16, "#f2e8d9"],
        [15, 8, 10, 8, "#f5e8cd"], [0, 16, 34, 8, "#faf6ef"], [34, 16, 6, 8, "#e0eaec"], [0, 24, 18, 20, "#f3eee2"],
        [18, 24, 8, 20, "#faf6ef"], [26, 24, 14, 20, "#f3e5d5"],
      ].map(([x, y, w, d, c], i) => (
        <rect key={i} x={px(10 + (x as number))} y={py(6 + (y as number))} width={(w as number) * k} height={(d as number) * k} fill={c as string} stroke="#d6cbbc" strokeWidth="0.6" />
      ))}
      <text x={px(30)} y={py(29.2)} fontSize="15" fontWeight="600" textAnchor="middle" fill="#2a241e" fontFamily="Cormorant Garamond, Georgia, serif">
        DIKU
      </text>
      <text x={px(30)} y={py(31.0)} fontSize="8.2" textAnchor="middle" fill="#756a5d" fontFamily="Manrope, ui-sans-serif, sans-serif">
        HOUSE · 40′ × 44′ · GROUND + FIRST + TERRACE
      </text>
      <text x={px(31)} y={py(51.1)} fontSize="8.2" fontWeight="600" textAnchor="middle" fill="#7b6a57" fontFamily="Manrope, ui-sans-serif, sans-serif">
        PORCH · D1
      </text>
      {/* Apron connecting parking bays straight out through big car gate G2 to the society road */}
      <rect x={px(36)} y={py(84)} width={21.5 * k} height={6 * k} fill="#dfd6c7" stroke="#c1b5a4" />
      {/* Gates G1 (main pedestrian/foyer) & G2 (wide vehicle entry/exit) */}
      <rect x={px(26)} y={py(88)} width={2 * k} height={2 * k} fill="#e7dfd2" stroke="#2d2721" />
      <rect x={px(34)} y={py(88)} width={2 * k} height={2 * k} fill="#e7dfd2" stroke="#2d2721" />
      <rect x={px(57.5)} y={py(88)} width={2 * k} height={2 * k} fill="#e7dfd2" stroke="#2d2721" />
      <rect x={px(28)} y={py(88.6)} width={6 * k} height={1.2 * k} fill="#c19b5f" stroke="#8f6e3c" />
      <line x1={px(28)} y1={py(89.2)} x2={px(34)} y2={py(89.2)} stroke="#f7eddd" strokeWidth="0.9" strokeDasharray="3 2" />
      <rect x={px(36)} y={py(88.6)} width={21.5 * k} height={1.2 * k} fill="#a07b49" stroke="#6f522e" />
      <line x1={px(36)} y1={py(89.2)} x2={px(57.5)} y2={py(89.2)} stroke="#f7eddd" strokeWidth="1" strokeDasharray="5 3" />
      <text x={px(31)} y={py(86.8)} fontSize="7.4" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">
        G1 · MAIN
      </text>
      <circle cx={px(31)} cy={py(85.2)} r="8.0" fill="#fcfaf6" stroke="#b38d53" strokeWidth="1.2" />
      <text x={px(31)} y={py(85.6)} fontSize="7.0" fontWeight="700" textAnchor="middle" fill="#594731" fontFamily="Manrope, ui-sans-serif, sans-serif">
        G1
      </text>
      <text x={px(46.75)} y={py(86.8)} fontSize="8.2" fontWeight="700" textAnchor="middle" fill="#5c5247" fontFamily="Manrope, ui-sans-serif, sans-serif">
        G2 · CAR GATE · OPENS AT CENTRE
      </text>
      <circle cx={px(46.75)} cy={py(85.0)} r="8.5" fill="#fcfaf6" stroke="#b38d53" strokeWidth="1.3" />
      <text x={px(46.75)} y={py(85.42)} fontSize="7.2" fontWeight="700" textAnchor="middle" fill="#594731" fontFamily="Manrope, ui-sans-serif, sans-serif">
        G2
      </text>
      {/* dimensions */}
      <line x1={px(0)} y1={py(-4.5)} x2={px(60)} y2={py(-4.5)} stroke="#5c5247" strokeWidth="0.8" />
      <line x1={px(0)} y1={py(-5.6)} x2={px(0)} y2={py(-3.4)} stroke="#5c5247" strokeWidth="0.8" />
      <line x1={px(60)} y1={py(-5.6)} x2={px(60)} y2={py(-3.4)} stroke="#5c5247" strokeWidth="0.8" />
      <text x={px(30)} y={py(-5.3)} fontSize="10" fontWeight="700" textAnchor="middle" fill="#3f372f" fontFamily="Manrope, ui-sans-serif, sans-serif">
        PLOT 60′-0″
      </text>
      <line x1={px(63.6)} y1={py(0)} x2={px(63.6)} y2={py(90)} stroke="#5c5247" strokeWidth="0.8" />
      <line x1={px(62.6)} y1={py(0)} x2={px(64.6)} y2={py(0)} stroke="#5c5247" strokeWidth="0.8" />
      <line x1={px(62.6)} y1={py(90)} x2={px(64.6)} y2={py(90)} stroke="#5c5247" strokeWidth="0.8" />
      <text transform={`translate(${px(65.2)}, ${py(45)}) rotate(90)`} fontSize="10" fontWeight="700" textAnchor="middle" fill="#3f372f" fontFamily="Manrope, ui-sans-serif, sans-serif">
        PLOT 90′-0″
      </text>
      {/* north arrow */}
      <g transform="translate(930, 95)">
        <circle r="19" fill="#fcfaf6" stroke="#2d2721" strokeWidth="1.2" />
        <polygon points="0,-15 6.5,7 0,3 -6.5,7" fill="#2d2721" />
        <text y="-24" fontSize="10" fontWeight="700" textAnchor="middle" fill="#2d2721" fontFamily="Manrope, ui-sans-serif, sans-serif">N</text>
      </g>
      <line x1="95" y1="960" x2="600" y2="960" stroke="#2d2721" strokeWidth="1" />
      <text x="95" y="941" fontSize="11" fontWeight="700" letterSpacing="1.6" fill="#2a241e" fontFamily="Manrope, ui-sans-serif, sans-serif">
        SITE PLAN · 60′ × 90′ PLOT IN A GATED SOCIETY
      </text>
      <text x="95" y="977" fontSize="8.8" fill="#84786a" fontFamily="Manrope, ui-sans-serif, sans-serif">
        R & N's Residency · gate G1 to entrance D1; car gate G2 (21′-6″) opens at its centre and leads straight to the carport.
      </text>
      <text x="955" y="977" fontSize="10" fontWeight="700" letterSpacing="1.4" textAnchor="end" fill="#2a241e" fontFamily="Manrope, ui-sans-serif, sans-serif">
        SHEET A-01
      </text>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

function doorWidth(d: Door) {
  return ftLabel(Math.hypot(d[3] - d[1], d[4] - d[2]));
}

const iconClass = "h-4 w-4 stroke-[1.5]";

export default function PlansView({ onBack, onEnter3D }: { onBack: () => void; onEnter3D: () => void }) {
  const [tab, setTab] = useState<TabId>("ground");
  const note = LEVEL_NOTES[tab];
  const tabMeta = TABS.find((t) => t.id === tab)!;
  const doors = tab === "ground" ? GD : tab === "first" ? FD : tab === "terrace" ? TD : [];
  const stats =
    tab === "site"
      ? [
          { icon: <BedDouble className={iconClass} />, label: "4 bedrooms" },
          { icon: <Film className={iconClass} />, label: "8-seat cinema" },
          { icon: <Sun className={iconClass} />, label: "4 solar panels" },
          { icon: <Flower2 className={iconClass} />, label: "2 jhulas" },
        ]
      : tab === "ground"
        ? [
            { icon: <BedDouble className={iconClass} />, label: "2 bedrooms" },
            { icon: <Bath className={iconClass} />, label: "2 ensuites + guest WC" },
            { icon: <ChefHat className={iconClass} />, label: "Full kitchen + dining" },
            { icon: <Sofa className={iconClass} />, label: "Living room" },
          ]
        : tab === "first"
          ? [
              { icon: <BedDouble className={iconClass} />, label: "2 bedrooms" },
              { icon: <Film className={iconClass} />, label: "8-seat mini theatre" },
              { icon: <Gamepad2 className={iconClass} />, label: "Gaming room" },
              { icon: <Sun className={iconClass} />, label: "Recessed balcony" },
            ]
          : [
              { icon: <Flower2 className={iconClass} />, label: "Terrace jhula" },
              { icon: <Sun className={iconClass} />, label: "Solar panels" },
              { icon: <Bath className={iconClass} />, label: "Mumty & store" },
              { icon: <Gamepad2 className={iconClass} />, label: "Open sky" },
            ];

  return (
    <div className="min-h-screen bg-[#f3eee5] font-sans text-[#221d17]">
      <header className="sticky top-0 z-30 border-b border-[#221d17]/10 bg-[#f3eee5]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3.5 sm:px-5 md:px-10">
          <button onClick={onBack} className="group flex min-w-0 items-center gap-3 text-left">
            <svg width="38" height="38" viewBox="0 0 48 48" role="img" aria-label="Diku" className="shrink-0 transition-transform group-hover:scale-105">
              <circle cx="24" cy="24" r="22.5" fill="rgba(154,125,80,0.08)" stroke="#9a7d50" strokeWidth="1.1" />
              <circle cx="24" cy="24" r="17.4" fill="none" stroke="#9a7d50" strokeWidth="2" />
              <text x="24" y="32.6" textAnchor="middle" fontSize="23" fontFamily="Georgia, 'Times New Roman', serif" fill="#6f5a3d">D</text>
            </svg>
            <span>
              <span className="block font-serif text-[18px] leading-none tracking-[0.2em] text-[#241f19] sm:text-[19px] sm:tracking-[0.24em]">DIKU</span>
              <span className="mt-1.5 hidden whitespace-nowrap text-[9px] uppercase tracking-[0.3em] text-[#7d705f] sm:block">The Courtyard House</span>
            </span>
          </button>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 md:gap-5">
            <span className="hidden whitespace-nowrap text-[10px] uppercase tracking-[0.28em] text-[#847665] xl:block">Floor plans · Sheets A-01 – A-04</span>
            <button
              onClick={onBack}
              className="hidden items-center gap-2 whitespace-nowrap rounded-full border border-[#2a231c]/20 px-4 py-2.5 text-[10px] uppercase tracking-[0.2em] text-[#3a2f24] transition hover:border-[#2a231c]/45 hover:bg-[#ece4d8] xl:inline-flex"
            >
              <ArrowLeft size={14} strokeWidth={1.8} /> The arrival
            </button>
            <button
              onClick={onEnter3D}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#2a231c] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f2e9db] transition hover:bg-[#42362b] md:px-5"
            >
              <span className="sm:hidden">Enter 3D</span>
              <span className="hidden sm:inline">Enter 3D walkthrough</span>
              <ArrowUpRight size={14} strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 pb-20 pt-7 md:px-10 md:pt-9">
        <div className="grid items-end gap-5 lg:grid-cols-[1.35fr_0.65fr] lg:gap-10">
          <div>
            <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] text-[#8a7a66]">
              <span className="h-px w-9 bg-[#b18a52]" /> First the drawings, then the walk
            </div>
            <h1 className="mt-3.5 max-w-[17ch] font-serif text-[2.7rem] font-medium leading-[0.95] tracking-[-0.02em] sm:text-[3.6rem] md:text-[4.4rem] xl:text-[5rem]">
              Drawn to be <em className="font-normal text-[#9a7a4c]">lived in.</em>
            </h1>
          </div>
          <p className="max-w-[62ch] text-[13px] leading-[1.75] text-[#655a4d] md:pb-2 md:text-[14px]">
            Every room below exists in the 3D house. The sheets are measured directly from the supplied plan — 40′ × 44′ on a
            60′ × 90′ plot — with doors, windows, furniture and stair positions carried through to the first-person model.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.38fr)_minmax(300px,0.62fr)] lg:gap-12">
          {/* drawing sheet */}
          <section aria-label="Architectural plan sheet" className="min-w-0 max-w-full">
            <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#2a231c]/10 bg-[#ebe4d8] p-1.5">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-[10.5px] font-medium uppercase tracking-[0.16em] transition ${
                    tab === t.id ? "bg-[#2a231c] text-[#f3eee5] shadow-sm" : "text-[#625648] hover:bg-[#f5f0e7]"
                  }`}
                >
                  {t.label}
                  <span className={`${tab === t.id ? "text-[#d9c09b]" : "text-[#a09483]"} text-[9px]`}>{t.sheet}</span>
                </button>
              ))}
            </div>

            <div className="mt-5 flex items-start justify-between gap-4">
              <div>
                <div className="text-[10px] uppercase tracking-[0.28em] text-[#8b7c69]">{tabMeta.sheet} · {note.intro}</div>
                <h2 className="mt-2 font-serif text-4xl leading-none tracking-[-0.01em] md:text-5xl">{tabMeta.title}</h2>
              </div>
              <div className="hidden text-right sm:block">
                <div className="text-[10px] uppercase tracking-[0.24em] text-[#8b7c69]">Measured drawing · not for construction</div>
                <div className="mt-1 text-[11px] text-[#6c6052]">Dimensions in feet &amp; inches</div>
              </div>
            </div>

            <div className="mt-6 w-full min-w-0 max-w-full overflow-x-auto rounded-[10px] border border-[#d9d0c2] bg-[#fcfaf6] p-2 shadow-[0_24px_70px_-32px_rgba(45,36,24,0.35)] md:p-4">
              {tab === "site" ? <SiteSheet /> : tab === "terrace" ? <FloorSheet kind="terrace" /> : <FloorSheet kind={tab} />}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] text-[#7b6e5e]">
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[2px] border border-[#3c6f8b] bg-[#cfe4ef]" /> Glazing</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full border border-[#b38d53]" /> Door / opening tag</span>
              <span className="inline-flex items-center gap-2"><span className="h-px w-5 border-t border-dashed border-[#8a7f70]" /> Door swing</span>
              <span>Furniture shown for the 3D walkthrough arrangement.</span>
            </div>

            {doors.length > 0 && (
              <div className="mt-9">
                <div className="flex items-end justify-between gap-4">
                  <h3 className="font-serif text-2xl">Door &amp; opening schedule</h3>
                  <span className="text-[10px] uppercase tracking-[0.22em] text-[#8b7c69]">{tabMeta.title}</span>
                </div>
                <div className="mt-4 w-full min-w-0 max-w-full overflow-x-auto rounded-[10px] border border-[#d8cfc2] bg-[#fbf8f2]">
                  <table className="w-full min-w-[560px] border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="bg-[#2a231c] text-[9px] uppercase tracking-[0.18em] text-[#e9decc]">
                        <th className="px-4 py-3 font-medium">Tag</th>
                        <th className="px-4 py-3 font-medium">From</th>
                        <th className="px-4 py-3 font-medium">To</th>
                        <th className="px-4 py-3 font-medium">Width</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doors.map((d, i) => (
                        <tr key={d[0]} className={i % 2 ? "bg-[#f5efe6]" : ""}>
                          <td className="px-4 py-2.5 font-semibold text-[#3c3025]">{d[0]}</td>
                          <td className="px-4 py-2.5 text-[#625648]">{d[7]}</td>
                          <td className="px-4 py-2.5 text-[#625648]">{d[8]}</td>
                          <td className="px-4 py-2.5 tabular-nums text-[#625648]">{doorWidth(d)}</td>
                          <td className="px-4 py-2.5 text-[#625648]">{d[9]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-[#8a7d6c]">
                  D = hinged door with swing, O = open arch (no door), twin blue bars = sliding glass shutters. D21 and D22 slide open onto the bedroom balconies; O4 (prayer room) and O5 (study) have no doors; O1, O3 and O6 are full-width openings around the stair.
                </p>
              </div>
            )}
          </section>

          {/* notes rail */}
          <aside className="min-w-0 max-w-full lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-[14px] border border-[#2a231c]/10 bg-[#faf6ef] p-6 md:p-7">
              <div className="text-[10px] uppercase tracking-[0.28em] text-[#8b7c69]">Plan notes</div>
              <h3 className="mt-3 font-serif text-[2rem] leading-[1.05]">{note.intro}</h3>
              <p className="mt-4 text-[13px] leading-[1.85] text-[#655a4d]">{note.summary}</p>
              <ul className="mt-6 space-y-3">
                {note.items.map((item) => (
                  <li key={item} className="flex gap-3 text-[12.5px] leading-[1.65] text-[#4e4439]">
                    <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[#b18a52]" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              {stats.map((s) => (
                <div key={s.label} className="flex items-center gap-2.5 rounded-[10px] border border-[#2a231c]/10 bg-[#f7f2ea] px-3.5 py-3 text-[#4b3f33]">
                  <span className="text-[#9a7a4c]">{s.icon}</span>
                  <span className="text-[11px] font-medium leading-snug">{s.label}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 overflow-hidden rounded-[14px] bg-[#241e18] p-6 text-[#f0e6d7] md:p-7">
              <div className="text-[10px] uppercase tracking-[0.3em] text-[#d7bd94]">Now walk it</div>
              <h3 className="mt-3 font-serif text-[2.1rem] leading-[1.02]">The drawing stops<br /><em className="font-normal text-[#d7bd94]">where the door opens.</em></h3>
              <p className="mt-4 text-[12.5px] leading-[1.8] text-[#e9dfd0]/70">
                Step through the gate, hear the garden settle as the jhula moves, climb the real stair to the terrace. The house is
                built at full scale in your browser.
              </p>
              <button
                onClick={onEnter3D}
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#e4d0ad] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#211910] transition hover:bg-[#f0dfc0]"
              >
                Begin at the avenue <ArrowUpRight size={15} strokeWidth={2} />
              </button>
              <button onClick={onBack} className="mt-3 block text-[10px] uppercase tracking-[0.22em] text-[#e9dfd0]/55 underline decoration-[#e9dfd0]/30 underline-offset-4 transition hover:text-[#f0e6d7]">
                or return to the arrival view
              </button>
            </div>

            <p className="mt-5 text-[10.5px] leading-[1.8] text-[#8b7e6d]">
              Diku · private residence · 4 bedrooms · 4 baths + guest WC · 8-seat mini theatre · gaming room · prayer room ·
              garden + terrace swings · solar array. Ground + first + terrace, all walkable.
            </p>
          </aside>
        </div>
      </main>
    </div>
  );
}
