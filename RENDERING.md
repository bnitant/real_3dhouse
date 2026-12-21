# Current Stability Notes

The mountain-coast update replaces runtime simplification and texture atlasing with lossless spatial batches. Geometry is expanded from packed integer attributes into Float32 before world-space transform baking. This preserves thin trim, normals and UV islands rather than trading them for fewer triangles. Transparent surfaces are not batched: keeping each water plane, glass pane, cove glow and particle effect separate preserves depth and blend ordering. All NASA ISS solar-blanket components are retained; only small hardware is removed offline.

High fidelity is the default everywhere (explorer, app settings, engine) and quality never changes automatically: the frame loop no longer steps High fidelity down to Adaptive or to low-power shading at low FPS, and internal-resolution scaling only runs inside Adaptive itself. Dynamic internal resolution is bounded at 0.8 (adaptive) / 0.85 (high fidelity, manual calls only); the output canvas remains at the capped native device-pixel ratio. The volumetric pipeline retains a valid comparison depth texture even with scene shadows disabled. Shadow maps refresh when lighting transitions finish, not continuously.

Black-line causes fixed in this revision: the UV-edge AO map (sampled per UV island, and repeated every 2.4 m on metre-scaled wall UVs) is gone from walls and furniture; shadow `normalBias` now exceeds ~1.5 texels of the 156 m sun shadow camera instead of under one texel; ceiling-cove glow is one soft perimeter plane per room instead of four overlapping per-wall planes; pool lane paint is flush under the surface instead of raised dark cords; and wood/floor texture UVs are offset half a tile so mirror-tiled photos no longer seam across the middle of door faces.

The new ISS asset is approximately 430k triangles with 44 textured material groups. It is fetched on demand and is not part of the initial HTML. Deploy `dist/models/` as well as `dist/images/` and `dist/index.html`.

The stationary-view cache copies colour and depth from the completed render without applying tone mapping or output encoding a second time. Artificial naked-eye ISS trails and airplane contrails at night are disabled; a real pass does not draw dark streaks through the sky.

Use `scripts/coast-check.mjs` and `scripts/house-check.mjs` for current browser verification. The measurements below are historical results from the previous renderer, not benchmarks for this revision. Hardware frame rates should be profiled again on the target device.

---

# Diku rendering notes

High fidelity is the default and stays as set (Scene settings). Choose a destination in the scene collection, then **Enter walkthrough**. The gallery uses still architectural studies and does not run the 3D simulation. The walkthrough is the original navigable residence, with its plans, rooms, weather, air traffic, sound and telescope.

## House-facing performance

`scripts/render-profile.mjs` measures the same avenue camera at a 1000 x 650 viewport on headless Chromium/SwiftShader. The before and after drawing buffers were both 632 x 411. Across ten house-facing frames, median submissions dropped from **6,753 to 561 draw calls** and **2,468,944 to 182,962 triangles**. These are uncached renderer workload measurements, not an FPS guarantee. The constrained two-core software renderer still measured roughly 2-3 FPS after startup; a physical GPU was not available for testing. Shader warm-up, GPU, browser and scene location affect frame time.

- `visibility.ts`: conservative antiportal tests against actual opaque wall fragments, slabs and solid architectural boxes. Entire bounds must be behind a blocker. Glazing, door openings, near-plane intersections and uncertain cases remain visible. Secondary shadow/reflection frustums are tested independently.
- The former `fastGeometry.ts` atlas/simplifier has been removed. `optimizeScene.ts` now performs only lossless spatial batching, using `safeGeometry.ts` to expand packed attributes safely.
- `rigidBatch.ts`: local-space batching for door leaves, swing seats and chains preserves joint animation. Trees and detailed imported props have distance-dependent representations.
- `lowPower.ts` uses vertex lighting with cached ray transport on software graphics. It avoids full PBR shading and live shadow maps in this tier. High fidelity restores both. Frame rate never engages it automatically.
- `stillViewCache.ts` reuses opaque color and depth at a stationary camera, compositing live animation against it. Motion, viewport changes, changed transforms, light settings and refreshed texture data invalidate the cache.
- The FPS readout counts rendered frames, not standalone UI animation callbacks. Adaptive resolution changes only after sustained sampling. The renderer pauses in a hidden tab. Open **Scene controls > Render diagnostics** for current submissions and bake status.

## Ray-traced lighting

`irradiance.worker.ts` constructs a triangle BVH from opaque static scene proxies, the terrain and ground. Rays sample sky visibility and one diffuse bounce with secondary shadow rays toward each lighting preset. Separate indoor and landscape probe volumes are stored as filtered 3D textures. The worker terminates after baking; the renderer samples the cache while exploring. The lighting switch can disable the bake and transport contribution.

This is **cached, one-bounce diffuse ray tracing**, not full-frame path tracing or hardware RTX. Moving aircraft, residents and furniture are not rebaked into the static transport field. Direct light, soft shadow maps and water reflections remain rasterized. Planar reflection capture is limited to visible, nearby water in High fidelity; Adaptive uses a flowing sky-reflection approximation.

## Alpine landscape

`parkWaterfall.ts` defines the terrain and a 48 m headwater with a 34.8 m upper plunge. The same triangular heightfield drives planting and walkable support. The surrounding forest uses seeded spruce, fir and larch impostors with an instanced fern understory. Elevation, slope, water clearance and clustering determine placement. Near-vertical cliff faces and the summit stay mostly bare.

`alpineForest.ts` blends rock, moss, scree and snow with world-space triplanar projection and displacement. `waterfallEffects.ts` combines longitudinal water-fibre textures, flow distortion, changing foam density, ballistic splash emitters and terrain-softened mist. Terrain patches are independently frustum-culled.

## Verification

```sh
npx tsc --noEmit
node --test tests/visibility.test.mjs
npm run build
npm run preview -- --port 4173
```

With Playwright Chromium installed and the preview running:

```sh
URL=http://localhost:4173/ node scripts/render-profile.mjs
URL=http://localhost:4173/ node scripts/check-world.mjs
```

Deploy the whole `dist/` directory, including `images/`. The texture atlases and preview artwork are local assets; the 3D experience and light bake do not need a remote rendering service.
## Clarity and interactive beach update

- The walkthrough now preserves a native-size drawing buffer instead of upscaling a reduced buffer. Adaptive mode reduces shading work rather than resolution. MSAA and higher anisotropic texture filtering are enabled, and full trunk/canopy geometry is retained at every distance instead of switching to shortened crown cards.
- **Crystal beach** is available in the explorer and Places rail. It includes a coastal boardwalk, photographic sand with corrected tangent normals, wet-sand shading, shells and driftwood, a woven sitting mat and parasol, depth-absorbed turquoise water, domain-warped swells, broken foam, caustics, sun glints and soft wave spray.
- **C** or click on dry sand builds a sandcastle (up to five, with construction particles and granular audio). Walking leaves alternating footprints. **F** near the woven mat sits/stands with a lower seated camera and gentle breathing motion. Deep water remains blocked by collision support.
- Sound and the expanded scene controls are enabled by default. Browser autoplay rules still require the Enter walkthrough gesture before audio can start. A dedicated spatial surf bus adds continuous wash, filtered breaking waves and backwash, plus soft sand footsteps.
- `scripts/final-check.mjs` verifies day/night brightness, wave shader compilation, cove lighting, boot prints, sand sitting, sandcastles and ISS tracking.
- `scripts/beach-check.mjs` verifies native resolution, default audio/controls, terrain support, deep-water blocking, castle growth, footprints, sitting/standing and browser/shader errors. Run it with `URL=http://localhost:4173/ node scripts/beach-check.mjs` after building and starting the preview.
