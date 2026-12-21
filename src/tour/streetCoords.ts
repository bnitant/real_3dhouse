import { sx, sz } from "./core";

/**
 * Single source of truth for the society avenue that runs along the plot's
 * southern boundary. The plot ends at PLOT_FRONT; a 1.15 m footpath runs
 * between that wall and the carriageway, and a second footpath skirts the park.
 */
export const PLOT_FRONT = sz(90); // 13.716 m
export const WALK_N0 = PLOT_FRONT + 0.15; // clear of the 0.25 m boundary wall
export const ROAD0 = WALK_N0 + 1.15; // north kerb
export const ROAD_WIDTH = 6.6;
export const ROAD1 = ROAD0 + ROAD_WIDTH;
export const WALK_S1 = ROAD1 + 1.12;
export const GATE_G1 = [sx(28), sx(34)] as const;
export const GATE_G2 = [sx(36), sx(57.5)] as const;
