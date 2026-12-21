import * as THREE from "three";

import grassUrl from "../assets/tex/grass.jpg";
import grassNUrl from "../assets/tex/grass-n.jpg";
import fabricUrl from "../assets/tex/fabric-detail.jpg";
import floorPaleUrl from "../assets/tex/floor-pale.jpg";
import floorDarkUrl from "../assets/tex/floor-dark.jpg";
import woodWalnutUrl from "../assets/tex/wood-walnut.jpg";
import woodWalnutDarkUrl from "../assets/tex/wood-walnut-dark.jpg";
import woodTeakUrl from "../assets/tex/wood-teak.jpg";
import woodOakUrl from "../assets/tex/wood-oak.jpg";
import asphaltUrl from "../assets/tex/asphalt.jpg";
import asphaltNUrl from "../assets/tex/asphalt-n.jpg";
import asphaltRUrl from "../assets/tex/asphalt-r.jpg";
import concreteFloorUrl from "../assets/tex/concrete-floor.jpg";
import concreteFloorNUrl from "../assets/tex/concrete-floor-n.jpg";
import concreteFloorRUrl from "../assets/tex/concrete-floor-r.jpg";
import marbleUrl from "../assets/tex/marble.jpg";
import marbleNUrl from "../assets/tex/marble-n.jpg";
import marbleRUrl from "../assets/tex/marble-r.jpg";
import parquetUrl from "../assets/tex/parquet.jpg";
import parquetNUrl from "../assets/tex/parquet-n.jpg";
import parquetRUrl from "../assets/tex/parquet-r.jpg";
import marbleTilesUrl from "../assets/tex/marbleTiles.jpg";
import marbleTilesNUrl from "../assets/tex/marbleTiles-n.jpg";
import marbleTilesRUrl from "../assets/tex/marbleTiles-r.jpg";
import plasterUrl from "../assets/tex/plaster.jpg";
import plasterNUrl from "../assets/tex/plaster-n.jpg";
import leatherUrl from "../assets/tex/leather.jpg";
import leatherNUrl from "../assets/tex/leather-n.jpg";
import paversUrl from "../assets/tex/pavers.jpg";
import paversNUrl from "../assets/tex/pavers-n.jpg";
import paversRUrl from "../assets/tex/pavers-r.jpg";
import graniteUrl from "../assets/tex/granite.jpg";
import graniteNUrl from "../assets/tex/granite-n.jpg";
import soilUrl from "../assets/tex/soil.jpg";
import soilNUrl from "../assets/tex/soil-n.jpg";
import stoneTilesUrl from "../assets/tex/stoneTiles.jpg";
import stoneTilesNUrl from "../assets/tex/stoneTiles-n.jpg";
import stoneTilesRUrl from "../assets/tex/stoneTiles-r.jpg";
import roofTilesUrl from "../assets/tex/roofTiles.jpg";
import roofTilesNUrl from "../assets/tex/roofTiles-n.jpg";

/**
 * Real photographic texture maps used to dress the procedural architecture.
 *
 * - Grass + its normal map and the hessian weave come from TheWizardsCode/Textures
 *   (Apache-2.0, see THIRD_PARTY_NOTICES.md) and were downsampled for the inline build.
 * - The wood / floor maps are derived from Poly Haven's `oak_veneer_01` (CC0).
 */
type TextureName =
  | "grass"
  | "grassN"
  | "fabric"
  | "floorPale"
  | "floorDark"
  | "woodWalnut"
  | "woodWalnutDark"
  | "woodTeak"
  | "woodOak"
  | "asphalt"
  | "asphaltN"
  | "asphaltR"
  | "concreteFloor"
  | "concreteFloorN"
  | "concreteFloorR"
  | "marble"
  | "marbleN"
  | "marbleR"
  | "parquet"
  | "parquetN"
  | "parquetR"
  | "marbleTiles"
  | "marbleTilesN"
  | "marbleTilesR"
  | "plaster"
  | "plasterN"
  | "leather"
  | "leatherN"
  | "pavers"
  | "paversN"
  | "paversR"
  | "granite"
  | "graniteN"
  | "soil"
  | "soilN"
  | "stoneTiles"
  | "stoneTilesN"
  | "stoneTilesR"
  | "roofTiles"
  | "roofTilesN";

const SOURCES: Record<TextureName, string> = {
  grass: grassUrl,
  grassN: grassNUrl,
  fabric: fabricUrl,
  floorPale: floorPaleUrl,
  floorDark: floorDarkUrl,
  woodWalnut: woodWalnutUrl,
  woodWalnutDark: woodWalnutDarkUrl,
  woodTeak: woodTeakUrl,
  woodOak: woodOakUrl,
  asphalt: asphaltUrl,
  asphaltN: asphaltNUrl,
  asphaltR: asphaltRUrl,
  concreteFloor: concreteFloorUrl,
  concreteFloorN: concreteFloorNUrl,
  concreteFloorR: concreteFloorRUrl,
  marble: marbleUrl,
  marbleN: marbleNUrl,
  marbleR: marbleRUrl,
  parquet: parquetUrl,
  parquetN: parquetNUrl,
  parquetR: parquetRUrl,
  marbleTiles: marbleTilesUrl,
  marbleTilesN: marbleTilesNUrl,
  marbleTilesR: marbleTilesRUrl,
  plaster: plasterUrl,
  plasterN: plasterNUrl,
  leather: leatherUrl,
  leatherN: leatherNUrl,
  pavers: paversUrl,
  paversN: paversNUrl,
  paversR: paversRUrl,
  granite: graniteUrl,
  graniteN: graniteNUrl,
  soil: soilUrl,
  soilN: soilNUrl,
  stoneTiles: stoneTilesUrl,
  stoneTilesN: stoneTilesNUrl,
  stoneTilesR: stoneTilesRUrl,
  roofTiles: roofTilesUrl,
  roofTilesN: roofTilesNUrl,
};

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
const originals = new Map<TextureName, THREE.Texture>();

export function realTexture(name: TextureName, repeat: [number, number] = [1, 1]): THREE.Texture {
  const key = `${name}|${repeat[0]}x${repeat[1]}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let source=originals.get(name);
  if(!source){source=loader.load(SOURCES[name],()=>{
    for(const texture of cache.values()) if(texture.source===source?.source) texture.needsUpdate=true;
  }); originals.set(name,source);}
  const tex = source.clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  // The wood/floor photos are mirror-tiled: grain reverses at the texture's
  // centre axes, which printed as a straight seam line across the middle
  // of every door/gate/panel face (UV 0..1). Shifting by half a tile moves
  // both mirror axes to the tile boundaries, where they coincide with face
  // edges and repeat wraps instead of crossing the middle of a face.
  if (name.startsWith("wood") || name.startsWith("floor")) tex.offset.set(0.5, 0.5);
  tex.colorSpace = name.endsWith("N") || name.endsWith("R") ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}

/** Named accessors so call sites read like the old procedural helper. */
export const realTex = {
  grass: (repeat: [number, number] = [14, 10]) => realTexture("grass", repeat),
  grassNormal: (repeat: [number, number] = [14, 10]) => realTexture("grassN", repeat),
  fabric: (repeat: [number, number] = [2, 2]) => realTexture("fabric", repeat),
  floorPale: (repeat: [number, number] = [2.6, 2.6]) => realTexture("floorPale", repeat),
  floorDark: (repeat: [number, number] = [2.6, 2.6]) => realTexture("floorDark", repeat),
  woodWalnut: (repeat: [number, number] = [1, 1]) => realTexture("woodWalnut", repeat),
  woodWalnutDark: (repeat: [number, number] = [1, 1]) => realTexture("woodWalnutDark", repeat),
  woodTeak: (repeat: [number, number] = [1, 1]) => realTexture("woodTeak", repeat),
  woodOak: (repeat: [number, number] = [1, 1]) => realTexture("woodOak", repeat),
  asphalt: (repeat: [number, number] = [26, 4]) => realTexture("asphalt", repeat),
  asphaltNormal: (repeat: [number, number] = [26, 4]) => realTexture("asphaltN", repeat),
  asphaltRoughness: (repeat: [number, number] = [26, 4]) => realTexture("asphaltR", repeat),
  concreteFloor: (repeat: [number, number] = [4, 4]) => realTexture("concreteFloor", repeat),
  concreteFloorNormal: (repeat: [number, number] = [4, 4]) => realTexture("concreteFloorN", repeat),
  concreteFloorRoughness: (repeat: [number, number] = [4, 4]) => realTexture("concreteFloorR", repeat),
  marble: (repeat: [number, number] = [3, 3]) => realTexture("marble", repeat),
  marbleNormal: (repeat: [number, number] = [3, 3]) => realTexture("marbleN", repeat),
  marbleRoughness: (repeat: [number, number] = [3, 3]) => realTexture("marbleR", repeat),
  parquet: (repeat: [number, number] = [2.6, 2.6]) => realTexture("parquet", repeat),
  parquetNormal: (repeat: [number, number] = [2.6, 2.6]) => realTexture("parquetN", repeat),
  parquetRoughness: (repeat: [number, number] = [2.6, 2.6]) => realTexture("parquetR", repeat),
  marbleTiles: (repeat: [number, number] = [2.4, 2.4]) => realTexture("marbleTiles", repeat),
  marbleTilesNormal: (repeat: [number, number] = [2.4, 2.4]) => realTexture("marbleTilesN", repeat),
  marbleTilesRoughness: (repeat: [number, number] = [2.4, 2.4]) => realTexture("marbleTilesR", repeat),
  plaster: (repeat: [number, number] = [3, 3]) => realTexture("plaster", repeat),
  plasterNormal: (repeat: [number, number] = [3, 3]) => realTexture("plasterN", repeat),
  leather: (repeat: [number, number] = [1.5, 1.5]) => realTexture("leather", repeat),
  leatherNormal: (repeat: [number, number] = [1.5, 1.5]) => realTexture("leatherN", repeat),
  pavers: (repeat: [number, number] = [4, 4]) => realTexture("pavers", repeat),
  paversNormal: (repeat: [number, number] = [4, 4]) => realTexture("paversN", repeat),
  paversRoughness: (repeat: [number, number] = [4, 4]) => realTexture("paversR", repeat),
  granite: (repeat: [number, number] = [2, 2]) => realTexture("granite", repeat),
  graniteNormal: (repeat: [number, number] = [2, 2]) => realTexture("graniteN", repeat),
  soil: (repeat: [number, number] = [8, 8]) => realTexture("soil", repeat),
  soilNormal: (repeat: [number, number] = [8, 8]) => realTexture("soilN", repeat),
  stoneTiles: (repeat: [number, number] = [3.2, 3.2]) => realTexture("stoneTiles", repeat),
  stoneTilesNormal: (repeat: [number, number] = [3.2, 3.2]) => realTexture("stoneTilesN", repeat),
  stoneTilesRoughness: (repeat: [number, number] = [3.2, 3.2]) => realTexture("stoneTilesR", repeat),
  roofTiles: (repeat: [number, number] = [5, 3]) => realTexture("roofTiles", repeat),
  roofTilesNormal: (repeat: [number, number] = [5, 3]) => realTexture("roofTilesN", repeat),
};
