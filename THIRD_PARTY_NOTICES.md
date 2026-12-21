# Third-party notices

This project embeds a small set of real texture maps alongside its procedural art.
All textures were resized and colour-graded for the single-file web build.

## TheWizardsCode / Textures

- Source: <https://github.com/TheWizardsCode/Textures>
- License: Apache License 2.0 (the repository `LICENSE` file; a copy is kept at
  `licenses/TheWizardsCode-Textures-LICENSE.txt`).
- Files used:
  - `Assets/OpenSourceTextures/Ground/Grass/Dims Env Textures/Grass.JPG`
    → `src/assets/tex/grass.jpg`
  - `Assets/OpenSourceTextures/Ground/Grass/Dims Env Textures/Grass_N.jpg`
    → `src/assets/tex/grass-n.jpg`
  - `Assets/OpenSourceTextures/Cloth/Hessian (Loose Weave)/diffuse.tga`
    → converted to greyscale detail map `src/assets/tex/fabric-detail.jpg`

## Poly Haven

- Source: <https://polyhaven.com/a/oak_veneer_01>
- License: CC0 1.0 Universal (public domain dedication).
- File used: `oak_veneer_01_diff_1k.jpg`, colour-graded into
  `wood-walnut.jpg`, `wood-walnut-dark.jpg`, `wood-teak.jpg`, `wood-oak.jpg`,
  `floor-warm.jpg`, `floor-pale.jpg` and `floor-dark.jpg` in `src/assets/tex/`.
- Additional CC0 PBR sets, resized for the inline build:
  - `asphalt_03` → `asphalt.jpg`, `asphalt-n.jpg`, `asphalt-r.jpg`
  - `concrete_floor_worn_02` → `concrete-floor.jpg`, `concrete-floor-n.jpg`, `concrete-floor-r.jpg`
  - `marble_01` → `marble.jpg`, `marble-n.jpg`, `marble-r.jpg`
  - `snow_02` → `snow.jpg` (dark debris specks lifted so the tiling does not show),
    `snow-n.jpg`
  - Full re-texture pass (all CC0, resized/compressed for the inline build), in
    `src/assets/tex/`:
    - `herringbone_parquet` → `parquet.jpg`, `parquet-n.jpg`, `parquet-r.jpg`
    - `marble_tiles` → `marbleTiles.jpg`, `marbleTiles-n.jpg`, `marbleTiles-r.jpg`
    - `grey_plaster` → `plaster.jpg` (desaturated and lifted toward warm white in
      post so it reads as fresh lime plaster), `plaster-n.jpg`
    - `brown_leather` → `leather.jpg`, `leather-n.jpg`
    - `concrete_pavers` → `pavers.jpg`, `pavers-n.jpg`, `pavers-r.jpg`
    - `granite_tile` → `granite.jpg`, `granite-n.jpg`
    - `farm_soil` → `soil.jpg`, `soil-n.jpg`
    - `mixed_stone_tiles` → `stoneTiles.jpg`, `stoneTiles-n.jpg`, `stoneTiles-r.jpg`
    - `clay_roof_tiles` → `roofTiles.jpg`, `roofTiles-n.jpg`
    - `castle_wall_slates` by Rob Tuytel → `castle-wall.jpg`,
      `castle-wall-n.jpg`, `castle-wall-r.jpg`, `castle-wall-d.jpg` for Bedroom 3's stone walls
- CC0 models, packaged as GLB with resized textures for Bedroom 3:
  - <https://polyhaven.com/a/vintage_suitcase> by Maximilian Schuster →
    `src/assets/models/vintage-suitcase.glb` (one case from the set)
  - <https://polyhaven.com/a/book_encyclopedia_set_01> by John Malcolm →
    `src/assets/models/antique-books.glb` (geometry simplified for the web)

## Solar System Scope

- Source: <https://www.solarsystemscope.com/textures/>
- License: Creative Commons Attribution 4.0 International (CC BY 4.0),
  <https://creativecommons.org/licenses/by/4.0/>. Attribution: "Planet textures by
  Solar System Scope (solarsystemscope.com), based on NASA elevation and imagery data."
- Files used, recompressed (and in three cases downsized) for the inline build, in
  `src/assets/sky/`:
  - `2k_moon.jpg` → `moon.jpg`
  - `2k_mercury.jpg` → `mercury.jpg`
  - `2k_venus_atmosphere.jpg` → `venus.jpg`
  - `2k_mars.jpg` → `mars.jpg`
  - `2k_jupiter.jpg` → `jupiter.jpg`
  - `2k_saturn.jpg` → `saturn.jpg`
  - `2k_saturn_ring_alpha.png` → `saturn-ring.png`
  - `2k_uranus.jpg` → `uranus.jpg`
  - `2k_neptune.jpg` → `neptune.jpg`

## NASA ISS (D), IGOAL

- Creator: NASA / Johnson Space Center / Integrated Graphics, Operations, and Analysis Laboratory.
- Catalogue: <https://science.nasa.gov/3d-resources/international-space-station-iss-d-igoal/>
- Original asset: `International Space Station (ISS).glb` in the NASA 3D Resources mirror:
  <https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/International%20Space%20Station%20(ISS)%20(D)%20(IGOAL)>
- Distributed web asset: `public/models/iss-igoal.glb`. Original geometry, UVs and colour maps are retained; subpixel fasteners are omitted, meshes are simplified offline, and textures are resized and compressed. Solar-blanket components are retained, including the source nodes named `Array_Details`.
- The runtime supplements missing/transparent photovoltaic film faces with lightweight, dimension-matched panel surfaces in `src/tour/issNasa.ts`; these additions are not NASA-authored geometry.
- Processing script: `scripts/prepare-iss-igoal.mjs`.
- NASA media usage guidance: <https://www.nasa.gov/nasa-brand-center/images-and-media/>. Use does not imply NASA endorsement. The original source model represents its supplied configuration, not a live spacecraft-state feed.

## Research references

Furniture arrangements and model scales were checked against:

- <https://www.renderahouse.com/blog/free-living-room-furniture-3d-models>
- <https://mint.gg/free-3d-furniture-models>

Those pages were used for reference only. No GLB/FBX/OBJ meshes from either site
are redistributed in this repository; the Poly Haven props listed above are the only
external 3D models used in the house.
