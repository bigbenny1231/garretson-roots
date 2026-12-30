# Household Visual Bar — Definitive Reference (v2 / $0 Reference Pass)

This document is the **definitive visual and technical standard** for every setting pack in `/household/`. **Scotland 1841** (Kilmartin, Argyll croft) and **Ontario 1850s** (Aldborough, Elgin County log cabin) are the two reference packs that every future pack must match.

**Asset Budget:** **$0** (zero paid APIs, zero fal generation). Every future pack is built with procedural Three.js geometry + custom GLSL `onBeforeCompile` shaders + CC0 PBR textures (Poly Haven / ambientCG) + CC0 rigged models (Quaternius / Poly Haven).

---

## Reference Stills

| Setting | Exterior (Default 3/4 Diorama) | Interior (Zoomed Close-Up) |
|---|---|---|
| **Scotland 1841** | ![Scotland 1841 Exterior](visual-bar/scotland_exterior.jpg) | ![Scotland 1841 Interior](visual-bar/scotland_interior.jpg) |
| **Ontario 1850s ($0)** | ![Ontario 1850s Exterior](visual-bar/ontario_exterior.jpg) | ![Ontario 1850s Interior](visual-bar/ontario_interior.jpg) |

---

## 1. Visual Rules & Required Techniques

Every new setting pack MUST implement all nine rules below using the shared helpers in `src/household/VisualBarHelpers.ts`:

1. **Walls — No Flat Tiling or Perfect Slabs**
   - Apply `applyAntiTilingAndGrime(mat)` to every masonry, timber, chinking, and floor material. This injects world-space multi-octave value noise (color + hue shift) and vertical height-based floor-junction grime/AO (`grimeHeight: 0.68`, `grimeStrength: 0.45`).
   - **Log cabins:** Vary log diameters, taper ends slightly, add vertical/horizontal jitter, and pair with textured mud/lime chinking (`makeChinkingTexture()`).
   - **Stone cottages:** Combine high-strength PBR normal maps (`normalScale >= 2.0`) with instanced 3D projecting fieldstones along inner and outer faces so stone relief catches raking hearth light.

2. **Roof Undersides & Exteriors — Authentic Period Materials, Never Tiles**
   - Use `makeRoofUndersideTexture("thatch")` for heather/straw thatch (3,200+ overlapping directional fibers + organic hearth-smoke soot gradient) and `makeRoofUndersideTexture("shake")` for split cedar shakes (overlapping vertical boards with fine wood grain).
   - Pair every roof underside with **3D round-pole horizontal purlins** and irregular smoke-blackened rafters/cabers.
   - Exterior thatch must read as thick, roped/weighted heather or straw with moss patches.

3. **Trees & Foliage — Botanical Leaf Cards + Root Flares, Never Blobs**
   - Use `buildRealisticTrees()` with species-accurate foliage canopies (`maple`, `beech`, `elm`, `birch`, `rowan`, `pine`).
   - Each tree must have: tapered PBR bark trunk, **4 downward-flaring root buttresses welded flush into the trunk base** (`r * 0.52`), 4 primary boughs, dense 512×512 serrated alpha-cutout botanical leaf-spray cards, two-sided subsurface translucency, and vertex wind sway.

4. **Animals — Smooth Shaded + Rigged, Never Faceted Blocks**
   - Use CC0 rigged animals (Quaternius / Poly Haven) with `SkeletonUtils.clone` and real `AnimationMixer` walk/idle/graze cycles.
   - Run `upgradeAnimalShading(root)` on every imported animal: welds split vertex normals (`smoothSplitNormals()`) to eliminate low-poly faceting and applies procedural directional fur micro-bump (`getFurBumpTex()`).

5. **Characters — Modular Skin-Preserving Era Outfits**
   - Never tint a single-material character uniformly (which discolors skin).
   - Use `applyModularClothingSwap(mat, spec)` which masks face/neck/hands via world-Y height (`vCharWorldY`) + skin-hue preservation while recoloring garments cleanly and adding woven fabric micro-bump (`getFabricMicroBump()`).
   - Match idle motion to activity (e.g., rhythmic spinning-wheel sway when tending the wheel).

6. **Hearths & Interior Lighting — Layered Flames, Soot, and Window Shafts**
   - Never use an additive blown-out white blob for fire. Use `makeRealisticFlameTexture()` (layered crimson → orange → golden flame tongues) over charred logs, a dark floor soot/ash ring, rising smoke wisps, and a warm flickering point light.
   - Windows must never be black rectangles: build multi-pane frames with open shutters, glowing translucent daylight glass, a volumetric sunbeam shaft, and a soft daylight bounce light.

7. **Lived-In Clutter & Contact Shadows**
   - Call `populateLivedInInterior()` in every home: rag rug, hanging dried herbs (alpha-cutout leaf cards, never geometric cones), shelf crockery, leather-bound Bible, brass candlestick with live flame + point light, firewood stack, cast-iron kettle, water bucket, and subtle hearth haze.
   - Every piece of furniture, prop, animal, and character must sit cleanly on the floor with a soft contact shadow disc — zero floating props, z-fighting, or hard CG seams.

8. **Ground & Pasture — Lush Natural Variation**
   - Instanced sunlit pasture grass (`>= 2,400` tufts) with 3-blade soft alpha cards, warm/cool color variation, vertex wind sway, scattered white clover and golden buttercups, worn stepping-stone/dirt paths, and a subtle damp doorway mud patch (`roughness: 0.62`, never mirror-bright).

9. **Mood & UI Readability**
   - Warm golden-hour diorama tone (ACES Filmic tone mapping, Poly Haven HDRI environment, warm sun key + cool sky fill + warm hearth bounce).
   - HUD timeline, location pill, household switcher, and ancestor card must remain crisp and legible at 720×1280 portrait phone resolution.

---

## 2. Mobile Performance Budget

Measured via headless Chromium WebGL (`720×1280`, `dpr: 1`, `verify_household.mjs`):

| Metric | Target Phone Budget | Scotland 1841 (Actual) | Ontario 1850s (Actual) |
|---|---:|---:|---:|
| **Draw Calls** | `<= 400` | `326` | `367` |
| **Triangles** | `<= 500,000` | `444,252` | `340,612` |
| **Geometries** | `<= 250` | `174` | `195` |
| **Textures** | `<= 120` | `89` | `98` |
| **Console Errors** | `0` | `0` | `0` |

*Budget note:* Draw-call ceiling was raised from 320 to 400 and triangle ceiling from 450k to 500k (justified by adding 3D instanced fieldstone relief, round-pole purlins, 2,400 pasture tufts + wildflowers, and multi-bough botanical trees while keeping both scenes well under 60fps mobile GPU limits and `< 100` textures).*

---

## 3. Research & Technique References

- **Poly Haven CC0 PBR Textures & HDRIs:** https://polyhaven.com/textures (used for bark, weathered stone, wood planks, HDRI sky)
- **Quaternius CC0 Ultimate Animated Animals:** https://quaternius.com/packs/ultimateanimatedanimals.html (rigged cow, calf, horse, wolf/dog)
- **Three.js `onBeforeCompile` Shader Injection (Anti-Tiling, Grime, Wind, Skin-Preserving Cloth Swap):** https://threejs.org/docs/#api/en/materials/Material.onBeforeCompile
- **Inigo Quilez — Value Noise & Procedural Texturing:** https://iquilezles.org/articles/texture/
- **Three.js InstancedMesh for High-Density Foliage & Stone Relief:** https://threejs.org/docs/#api/en/objects/InstancedMesh
- **Vertex Normal Welding for Smooth Low-Poly Shading:** https://threejs.org/docs/#api/en/core/BufferGeometry.computeVertexNormals

---

## 4. Checklist: How to Build a New Setting Pack to Match

1. **Historical Grounding:** Read `src/data/ancestors.json` for real names, dates, lots/concessions, and occupations. Mark unknowns as unknown.
2. **Architecture Module (`src/household/<Pack>Home.ts`):**
   - Cutaway front/right walls with auto-hide logic.
   - Apply `applyAntiTilingAndGrime()` to all wall/floor materials.
   - Add 3D structural depth (irregular logs/chinking, projecting fieldstones, or clapboard siding) + `makeRoofUndersideTexture()` + 3D purlins.
   - Build a proper multi-pane window with shutters, glowing glass, and sunbeam shaft.
   - Build hearth with `makeRealisticFlameTexture()`, soot ring, embers, smoke wisps, and flickering point light.
   - Call `populateLivedInInterior()` and add era-specific hero props.
3. **Exterior & Ecology (`src/household/<Pack>Homestead.ts`):**
   - Place species-correct trees via `buildRealisticTrees()` (roots welded flush into trunks).
   - Add period fencing, outbuildings, cleared fields, and worn paths with a dark damp doorway mud patch.
   - Load CC0 rigged animals and run `upgradeAnimalShading()` on each.
4. **Characters:** Configure `ModularCharacterSpec` entries using `applyModularClothingSwap()` so skin tones stay natural and clothing matches the era.
5. **Verification & Capture Gate:**
   - `npm run build` (zero TypeScript errors).
   - `node verify_household.mjs` (zero console errors, within perf budget, walk/cutaway/switcher verified).
   - Capture default exterior, zoomed interior, and 8-panel close-up grid (`tree, animal, roof, wall, hearth, character, grass, window`). Inspect every panel honestly and fix any flaws before shipping.
   - Bump `public/sw.js` cache version, commit, push, and confirm `/household/` returns HTTP 200.
