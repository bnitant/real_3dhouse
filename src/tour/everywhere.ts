import { F1, GY, hx, hz } from "./core";
import type { Ctx } from "./context";
import { addFoliageCloud, addLatticePanel, buildStandaloneBonsai } from "./botany";

/**
 * Adds branching mini trees and alpha-masked details in every part of the house
 * that did not already have a potted plant (pottedPlant itself is upgraded in
 * botany.ts, so living room, foyer, kitchen, bathrooms, terrace and balcony
 * planters are upgraded too). Floor pots sit in measured open floor pockets
 * and carry tight pot-sized colliders that leave doors and stops clear.
 */
export function buildEverywhereBotany(ctx: Ctx) {
  // Bedrooms 1 & 2 on ground floor, and Bedroom 4 on the first floor.
  buildStandaloneBonsai(ctx, hx(15) - 0.09 - 0.55, GY, hz(16) - 0.09 - 0.52, {
    potRadius: 0.13, potHeight: 0.2, canopyHeight: 0.66, maxSpread: 0.28,
    potMat: ctx.mats.terracotta, style: 0, floorCollider: true, seed: 5201,
  });
  for (const [floor, seed] of [[GY, 5202], [F1, 5204]] as const) {
    buildStandaloneBonsai(ctx, hx(25) + 0.09 + 0.55, floor, hz(16) - 0.09 - 0.52, {
      potRadius: 0.13, potHeight: 0.2, canopyHeight: 0.66, maxSpread: 0.28,
      potMat: floor === GY ? ctx.mats.terracotta : ctx.mats.stone, style: 1, floorCollider: true, seed,
    });
  }

  // Bedroom 3 (wizard bedroom): a small bonsai beside the balcony door, clear of
  // the bed, writing desk, bookcase and the sliding glass panels.
  buildStandaloneBonsai(ctx, hx(0) + 0.15 + 0.5, F1, hz(10) + 0.58, {
    potRadius: 0.13, potHeight: 0.19, canopyHeight: 0.62, maxSpread: 0.3,
    potMat: ctx.mats.brassDark, style: 2, floorCollider: true, seed: 5303,
  });

  // Study / Lounge: between the bookcase and the arch jamb.
  buildStandaloneBonsai(ctx, -0.9, F1, -7.42, {
    potRadius: 0.1, potHeight: 0.17, canopyHeight: 0.55, maxSpread: 0.2,
    potMat: ctx.mats.stoneDark, style: 1, floorCollider: true, seed: 5401,
  });

  // Gaming room: beside the racing simulator against the east wall.
  buildStandaloneBonsai(ctx, -0.95, F1, 0.85, {
    potRadius: 0.13, potHeight: 0.2, canopyHeight: 0.56, maxSpread: 0.2,
    potMat: ctx.mats.charcoal, style: 0, floorCollider: true, seed: 5501,
  });

  // Mini theatre: pair of bonsais framing the screen outside its width and well
  // in front of the recliners, leaving the central aisle completely clear.
  for (const [x, s] of [[2.12, 1], [5.62, 2]] as const) {
    buildStandaloneBonsai(ctx, x, F1, 1.02, {
      potRadius: 0.12, potHeight: 0.16, canopyHeight: 0.48, maxSpread: 0.23,
      potMat: ctx.mats.stoneDark, style: 0, floorCollider: true, seed: 5600 + s,
    });
  }

  // Kitchen south counter: small herb bonsai on the stone worktop (no extra collider).
  buildStandaloneBonsai(ctx, hx(31.2), GY + 0.983, hz(44) - 0.17 - 0.36, {
    potRadius: 0.08, potHeight: 0.09, canopyHeight: 0.2, maxSpread: 0.12,
    potMat: ctx.mats.terracotta, style: 2, floorCollider: false, seed: 5701,
  });

  // Laundry: bonsai on the stone folding counter below the wall cupboard.
  buildStandaloneBonsai(ctx, 4.74, F1 + 0.958, -6.52, {
    potRadius: 0.095, potHeight: 0.13, canopyHeight: 0.34, maxSpread: 0.15,
    potMat: ctx.mats.terracotta, style: 1, floorCollider: false, seed: 5801,
  });

  // Upper hall: bonsai on the sideboard top at eye level.
  buildStandaloneBonsai(ctx, -1.34, F1 + 0.8425, hz(24) - 0.3, {
    potRadius: 0.08, potHeight: 0.11, canopyHeight: 0.28, maxSpread: 0.14,
    potMat: ctx.mats.ceramic, style: 0, floorCollider: false, seed: 5901,
  });

  // Bedroom 3 and Bedroom 4 balconies: bonsai trees planted directly inside
  // the outer flower troughs (already collided) and alpha-masked blossoms.
  const z0 = hz(2), z1 = hz(12), zc = (z0 + z1) / 2;
  for (const s of [-1, 1] as const) {
    const troughX = s * (hx(45) - 0.25);
    addFoliageCloud(ctx, troughX, F1 + 0.335, zc, 0.06, 0.26, (z1 - z0) - 0.7, 28, 600 + s, "blossom");
    for (const dz of [-0.72, 0.72]) {
      buildStandaloneBonsai(ctx, troughX, F1 + 0.335, zc + dz, {
        potRadius: 0.082, potHeight: 0.12, canopyHeight: 0.4, maxSpread: 0.14,
        potMat: ctx.mats.stoneDark, style: s < 0 ? 1 : 0, floorCollider: false, seed: 6100 + Math.round((s + 2) * 10 + dz * 10),
      });
    }
  }

  // Extra soft leafy foliage along side-garden hedges (alpha-cutout leaf sprays).
  addFoliageCloud(ctx, -8.48, 0.04, -4.2, 0.25, 0.55, 14.2, 48, 6201, "broad");
  addFoliageCloud(ctx, 8.48, 0.04, -4.2, 0.25, 0.55, 14.2, 48, 6202, "broad");

  // Carved wooden jaali wall art with true alpha-masked openings in quiet wall spots.
  // Prayer room east inner wall below the mantra frieze (west wall holds the two framed prints).
  addLatticePanel(ctx, hx(25) - 0.09 - 0.032, GY + 1.48, -7.95, 0.62, 0.85, -Math.PI / 2);

}
