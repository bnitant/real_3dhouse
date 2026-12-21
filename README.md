# Diku — The Courtyard House

An interactive 3D world: browse measured floor plans, then walk a fully built two-storey family house, its alpine waterfall and an interactive crystal beach in first person. Built with **React 19 + Vite 7 + Tailwind CSS 4 + Three.js**.

The house, furniture, trees, vehicles, residents, aircraft, mountains and beach are generated procedurally at runtime. Photographic texture maps and a few detailed 3D props are inlined into the production build.

## Mountain Coast Update

- Removed the destructive runtime mesh simplifier and shared texture atlas. Static geometry is now batched without changing its triangles, UVs or normal maps. Packed glTF attributes are expanded before transform baking to prevent integer overflow and stretched geometry.
- Moved the complete beach into the clearing beyond the park, beside the mountain. The coastal path now enters through the opening at world x = -4.5 to 1, z = 46.2. Facing the sea, the forested cliffs are on the right.
- Added larger offshore Gerstner swells, depth-limited shorebreak, cliff-impact spray and synchronized, panned impact/echo audio. The shallow shelf stays calmer than the open sea.
- Sand uses a local 2048 px photographic texture, fine grain normals, wet-sand roughness, and up to 256 alternating footprints sampled against the actual rendered terrain triangles. `F` sits on dry sand and stands up at the same spot.
- Walking into the sea slows you to wading speed and stops at approximately 78 cm depth. Walking splashes produce short-lived blue trails at night. `Space`, or the on-screen **Splash the water** control, also splashes. Trails decay after you stop; moving surf continues to glow.
- Replaced the grey ISS asset with NASA/JSC IGOAL's textured ISS (D), preserving the original hierarchy and solar-blanket components, with reconstructed thin photovoltaic surfaces to repair missing/transparent blanket faces in the source export. The approximately 430k-triangle / 8.7 MiB web asset loads on demand when viewed, not during the initial house visit. The orbital animation is illustrative, not live orbital telemetry.
- Transparent meshes are kept out of static geometry batches, the stationary-view cache no longer applies tone mapping twice, and artificial night-sky ISS/aircraft trails are hidden.
- Pool water now uses an opaque, depth-writing surface with its lane paint above the water, avoiding transparent-surface sorting artifacts. Cove fill is localized and warmer fixtures provide most of the room light.
- Wading splashes now push a foam ring across the surface, launch a wider burst of droplets and play a stereo swish/impact/spray sound with varied droplet tones.
- Stabilized the volumetric shadow sampler on devices with shadows disabled, refreshed cached shadows after time transitions, avoided negative-scale footprint instances and raised the adaptive-resolution floor to retain detail.

Deploy the **whole `dist/` directory**, including `models/iss-igoal.glb` and `images/`. The NASA asset is intentionally not embedded in the initial HTML.

## Black lines, splash, ambient light & fidelity pass

- **Black lines removed at the source.** The edge-AO texture that darkened every UV-island border (and repeated as a dark grid every 2.4 m on walls) is no longer applied to walls or furniture; shadow bias/normal-bias now clear shadow-acne striping on the wide sun shadow camera; the raised dark pool-lane cords are now flush markings under the surface; door routed panels are rounded and nearly flush instead of sharp proud boxes; wood/floor photo UVs are offset half a tile so mirror-tile seams no longer cross door faces; and window/door trim is warm bronze-brown instead of near-black.
- **Ambient lighting rebuilt.** Ceiling coves are a single soft perimeter-glow plane per room (no overlapping, hard-edged diagonal bands), wall washes are additive and correctly oriented on all four walls, cove point lights hang lower so they no longer burn a hotspot into the ceiling, and the flat ambient/PMREM fill is turned down (especially at night, where the lamps now carry the rooms instead of a daylight-blue environment wash). Six nearest practicals are lit in High fidelity instead of four.
- **Splashes look and sound like real water.** Wading splashes now throw three physically distinct particle kinds — ballistic droplets under full gravity, draggy expanding mist, and fine crown flecks — fanned in the direction of travel, with droplet sprites (specular glint + refracted rim) sized in world units. The ocean-shader splash ring is wobbled by angle and eroded by turbulence so it churns instead of drawing a perfect circle. The splash sound is resynthesized in real order on white+brown noise: displacement thump, surface-break transient, fluttered turbulent rush, spray hiss, individual filtered-noise droplet pings in separate stereo positions, and delayed fall-back bloops/drips — no more sine "plinks."
- **High fidelity by default, never auto-switched.** Explorer, app and engine all default to High fidelity, and the frame-rate sampler no longer downgrades quality, render scale or shading mid-walk. Quality changes only when you change it in Scene settings. Verify with `scripts/verify-fixes.mjs`.

Verification:

```sh
npm run build
node --test tests/*.test.mjs
npm run preview -- --host 0.0.0.0
URL=http://127.0.0.1:4173/ node scripts/coast-check.mjs
URL=http://127.0.0.1:4173/ node scripts/house-check.mjs
```

`FORCE_GPU=1` exercises the HDR/volumetric path under a software WebGL2 test renderer. Browser checks validate rendering and interactions, not a hardware-independent frame-rate guarantee. Screenshots go to `/tmp/coast-check/`.

## Experience

Start in the **World Explorer**, choose a scene from the collection and press **Enter walkthrough**. The gallery uses still architectural studies; the walkthrough is the live simulation.

| Area | What you can do |
| --- | --- |
| **Floor plans** | Ground, first and terrace sheets with dimensions, door/window schedule and room legend |
| **3D walkthrough** | First-person walk with a joystick on touch, `WASD`/arrows + mouse-look on desktop |
| **Garden** | Lawn, flower beds, jhula, basin, stepping stones, carport with sports car, SUV and motorcycle |
| **House** | Four bedrooms, four baths + guest WC, living room, kitchen/dining, prayer room, study, laundry, 8-seat theatre and the gaming room |
| **Terrace** | Solar array, telescope, sky lounge, jhula and stair mumty |
| **Alpine falls** | 48 m three-tier waterfall, triplanar granite cliffs and a densely planted forest of spruce, fir, larch and ferns |
| **Crystal beach** | Clear shallow water, photographic sand, rolling surf, sandcastles, footprints and a peaceful sitting mat |
| **Scene dock** | Day / golden hour / night, sun, lamps, exposure, haze, FOV, walk speed, head-bob, quality, ray-traced lighting, diagnostics, photo download and sound |

### New in this revision

* **Sharper rendering everywhere.** MSAA, anisotropic filtering and geometry-preserving batches retain thin features and photographic texture detail. Full tree trunks and canopies remain intact at every distance.
* **Interactive crystal beach.** A coastal boardwalk leads from the society wall to warm rippled sand and clear turquoise shallows. The water uses depth absorption, caustics, domain-warped swells, broken foam, sun glints, shore spray and horizon haze. Sand uses photographic grains, corrected tangent normals, wet-shore shading and ripples.
* **Play with the sand.** Press **C**, click dry sand or use **Build sandcastle** to raise a detailed castle with towers, walls, shells, a flag and construction particles (up to five at once). Walking leaves alternating footprints. Press **F** or **Sit by the sea** near the woven mat to sit, watch the surf and stand again.
* **Beach soundscape.** A spatial audio bus adds a continuous wash, independently enveloped breaking waves, backwash, soft granular footsteps and the sound of packing a sandcastle.
* **Sound and controls by default.** Audio is on and the scene controls are expanded when you enter a walkthrough. Browser autoplay rules still require the Enter-walkthrough gesture before sound can start.
* **Cinematic finish.** The first view uses a composed arrival camera across the avenue, native antialiasing and device-pixel-ratio output, and a static photographic vignette. Adaptive mode keeps the direct, cache-friendly rendering path.
* **Rendering performance.** Conservative wall-derived occlusion culling, lossless spatial batches, joint-local batching, adaptive shading and a stationary-view cache reduce unnecessary work. See [RENDERING.md](RENDERING.md) for implementation notes; its earlier measurements predate this update.
* **Ray-traced lighting.** A background worker builds a BVH from static scene geometry and traces sky visibility plus one diffuse bounce with secondary shadow rays. The result is stored in filtered 3D probe textures and sampled while walking. This is cached diffuse ray tracing, not full-frame path tracing or hardware RTX.
* **Night sky and ISS.** The telescope sweeps 15 targets including an illustrative ISS pass, Gargantua's raymarched gravitational lensing, animated galaxies, Orion, Earth, the planets and the Moon. A miniature ISS orbits Planet Earth in the Earth view.
* **Air traffic.** Three detailed commercial jets fly staggered corridors with illuminated cabins, spinning turbofans, navigation strobes, contrails and spatial Doppler engine audio.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Walk |
| `Shift` | Run |
| Mouse drag / pointer lock | Look around (touch: drag) |
| `Q` / `E` | Turn |
| `F` | Sit on the beach, sofa or jhula / stand up |
| `C` or click | Build a sandcastle on dry sand |
| `G` | Look through the terrace telescope |
| `T` | Open the listening tablet in the sky lounge |
| `B` / `N` | Throw a snowball / build a snowman |
| `Esc` / `M` | Show or hide menus |

Use the **Places** rail to jump between curated stops, including Park waterfall and Crystal beach.

## Development

```sh
npm install
npm run dev      # local dev server
npm run build    # single-file production build in dist/index.html
npm run preview  # preview the production build
node --test tests/*.test.mjs
```

With Playwright Chromium installed and the preview running:

```sh
URL=http://localhost:4173/ node scripts/render-profile.mjs
URL=http://localhost:4173/ node scripts/check-world.mjs
URL=http://localhost:4173/ node scripts/beach-check.mjs
```

`dist/` contains `index.html` plus `images/`. Deploy the whole directory. The texture atlases and preview artwork are local assets; the 3D experience and light bake do not need a remote rendering service.

## Project structure

```
src/
  App.tsx                  explorer / walkthrough / plans view switch
  components/              explorer, HUD, scene dock, FPS, tablet, floor plans
  data/                    playlist, queue and YouTube helpers
  tour/
    core.ts                dimensions, collision world, tour stops
    world.ts               scene assembly, lighting, time of day
    engine.ts              first-person walker and cinematic camera
    site.ts                plot, garden, carport, terrace, society
    beach.ts               sand, ocean, waves, footprints, castles, seating
    parkWaterfall.ts       alpine massif and 48 m waterfall
    alpineForest.ts        cliff shading and terrain-sampled forest
    waterfallEffects.ts    flow-mapped water, spray and reflection pool
    visibility.ts          conservative occlusion culling
    safeGeometry.ts        safe expansion of packed geometry before batching
    stillViewCache.ts      stationary opaque view cache
    lowPower.ts            vertex-lit software/low-power tier
    rayLighting.ts         cached diffuse ray-traced light transport
    irradiance.worker.ts   BVH bake worker
    audio.ts               procedural spatial Web Audio engine
    airplanes.ts           animated jets and Doppler telemetry
    nightSky.ts            planets, galaxies, Gargantua, Earth and ISS
    issModel.ts            detailed ISS geometry
    realism.ts             planar mirrors, flow water, particles and AO
    shell.ts, roomsGround.ts, roomsUpper.ts, wizardBedroom.ts
    furniture.ts, vehicles.ts, life.ts, birds.ts, weather.ts, avenue.ts
  assets/                 photographic texture maps and inlined props
public/images/            explorer previews and tree atlases
tests/                    procedural, playlist, rendering and visibility tests
scripts/                  browser profiling and interaction checks
```

## Assets and licences

Texture maps and a few bedroom props are sourced externally; everything else is procedural. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the Apache-2.0 licence text in `licenses/TheWizardsCode-Textures-LICENSE.txt`.

## Latest realism & stability pass

- **No black screen:** removed the multi-pass post/composer path and fixed a GLSL compile error in the ocean vertex shader. Night rendering now uses a brighter moonlight preset and warm concealed-cove ambient lighting.
- **No stutter:** removed the animated full-screen SVG grain, full-canvas CSS filter, GPU-fence frame skipping and periodic shadow-map refreshes. Static shadows refresh only on lighting/quality changes.
- **Warm lounge coves:** recessed emissive ceiling strips on both floors and the terrace pergola, plus an ambient/hemisphere wash that spreads a soft warm glow through the project and becomes stronger at night.
- **Snow boot prints:** visible shaded boot decals are laid on settled snow with each alternating stride; they slowly refill during snowfall and clear when snow melts, alongside the existing compression-map dents.
- **Real ocean waves:** shoaling Gerstner-style wave trains with sharpened crests, horizontal orbital drift, two breaking fronts, backwash, wind chop, whitecaps and crest spray.
- **Sit anywhere on sand:** press `F` on any dry sand to sit at that exact spot facing the water; `F` again stands up there. The woven mat remains a dedicated seating place.
- **Realistic ISS:** detailed lattice truss with diagonal cross-bracing, SARJs, tanks, avionics, antennas, segmented photovoltaic blankets, radiators, pressurized modules, Cupola, Canadarm2 and docked spacecraft. The night pass now lasts about 5.5 minutes, accelerates toward culmination, brightens with phase angle and fades into Earth's shadow.

`scripts/final-check.mjs` verifies day/night brightness, absence of stutter paths, wave shader compilation, boot prints, cove lighting, sand sitting, sandcastles and ISS telescope tracking.
