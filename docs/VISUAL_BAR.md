# Garretson Roots — Definitive Visual Bar & Setting-Pack Guide ($0 Budget)

This document defines the **non-negotiable visual quality bar** established across **Scotland 1841 (Kilmartin Croft)** and **Ontario 1850s (Aldborough Log Cabin)** at **$0 recurring asset cost** (procedural Three.js geometry/shaders + CC0 Poly Haven PBR textures & photoscans + CC0 Quaternius rigged animals).

Every future historical setting pack (e.g., 1700s Scotland, 1880s Michigan farmhouse, 1920s Midwest town) **must match or exceed** every item below before shipping.

---

## Reference Stills (Round 4 — Definitive Bar)

| Setting | Exterior (3/4 Diorama) | Interior (Zoomed Close-Up) |
|---|---|---|
| **Scotland 1841** | ![Scotland 1841 Exterior](visual-bar/scotland_exterior.jpg) | ![Scotland 1841 Interior](visual-bar/scotland_interior.jpg) |
| **Ontario 1850s ($0)** | ![Ontario 1850s Exterior](visual-bar/ontario_exterior.jpg) | ![Ontario 1850s Interior](visual-bar/ontario_interior.jpg) |

---

## 1. Visual Rules & Required Techniques (`src/household/VisualBarHelpers.ts`)

1. **Walls & Masonry — Anti-Tiling, Floor Grime & 3D Relief**
   - Apply `applyAntiTilingAndGrime(mat)` to every stone, timber, chinking, and floor material (world-space multi-octave value noise + height-based floor-junction AO/grime).
   - **Stone walls:** High-strength PBR normal maps (`normalScale >= 2.0`) + instanced 3D projecting fieldstones + low stacked flat-stone drystone kerbs (never rounded sphere/dodecahedron bowling balls).
   - **Log cabins:** Varied log diameters, tapered ends, subtle jitter, and earthy mud/lime chinking (`makeChinkingTexture()`).

2. **Roof Undersides & Exteriors — Authentic Period Materials, Never Brick Tiles or Sawtooth Combs**
   - **Thatch (Scotland):** Poly Haven `thatch_roof_angled` (exterior) + `reed_roof_04` tinted peat-smoke straw (underside) with `applyAntiTilingAndGrime`, flush 3D round-pole rafters (cabers) & horizontal round-pole hazel purlins, and thick rounded overhanging straw eave bolsters.
   - **Split Cedar Shakes (Ontario):** `makeSplitCedarShakeTextures()` (weathered hand-split cedar shakes with diffuse, bump, and roughness) on exteriors + Poly Haven `roof_planks` sheathing boards & 3D horizontal skip-sheathing lath battens on undersides. Never reuse terracotta tile textures (`roof_07`) on wood-shake roofs.

3. **Trees — Curved Multi-Level Branching + Flared Root Buttresses + Botanical Sprays**
   - Use `buildRealisticTrees()` (single merged `BufferGeometry` draw call for all trunks/roots/branches via `mergeGeometries`):
     - Curved tapered `CatmullRomCurve3` trunks with **5-lobe flared root buttresses** and spreading surface roots + Poly Haven `bark_brown_02` diffuse/normal/roughness PBR.
     - **3-level organic branching** (primary boughs -> secondary limbs -> twig tips).
     - **Instanced spherical-normal botanical leaf-spray clusters** (`buildFoliageClusterGeo`) with 512px painted serrated maple, birch, and pine needle sprays + wind sway. Never use plain cylinders, detached root stubs, or blocky cube crowns.

4. **Grass, Ferns & Ground Cover — 3D Curved Blades + Photoscanned Ferns**
   - Use `buildGrassTuftGeometry()` (7 arched tapered 3-segment 3D blades per tuft, vertex-colored dark moist root base to muted olive/sage/straw tips, upward-tilted normals for seamless ground shading) concentrated densely around the homestead (5,200 instances, 1 draw call, wind sway).
   - Pair with varied-scale/rotated CC0 Poly Haven `fern_02` photoscans and natural purple heather clumps. Never use repeating bright lime X-card grass stickers or white paint-dot circles.

5. **Hearth Fire — Custom GLSL Volumetric-Style Flame Shader + Embers + Sparks**
   - Use `createRealisticHearthFire({ style: 'peat' | 'log' })`: 5 curved intersecting flame shells running upward-scrolling multi-octave FBM noise with a blackbody temperature ramp (incandescent white-gold core -> amber -> deep orange -> crimson tips, `AdditiveBlending`), glowing cracked ash/molten ember bed, charred peat turves or split hardwood logs, 20 rising spark particles, drifting smoke wisps, and flickering `PointLight`. Never use static flat cartoon flame triangles.

6. **Cast-Iron Cookware & Period Props — Forged Geometry, Never Plain Spheres**
   - Use `createCastIronCauldron()` (`LatheGeometry` bellied pot with raised casting seam, flared rim, 3 tapered legs, forged side lugs, arched `TubeGeometry` bail handle, simmering stew, optional forged 3-legged tripod & hanging chain) and `createCastIronDutchOven()` (3 legs, flanged coal lid, loop handle) with micro-pitted cast-iron PBR (`makeCastIronMaterial()`).

7. **Stepping Stones & Paths — Irregular Beveled Flagstones Sunk Into Turf**
   - Use `createIrregularFlagstone(seed, rx, rz)` (9-sided polygonal `ExtrudeGeometry` with beveled weathered edges and undulating top face) sunk halfway into the turf (`getGroundY(x, z) - 0.055`) with subtle pitch/roll jitter and mossy slate PBR. Never use flat uniform cylinder discs.

8. **Rigged CC0 Animals — Smooth Welded Normals, Natural Eyes & Dappled Coat Shaders**
   - Use `upgradeAnimalShading(root, kind)` on all CC0 rigged animals (`Cow.glb`, `Horse.glb`, `Husky.glb`): welded smooth vertex normals, directional fur micro-bump, dark natural bovine sclera/eyelid (`Eye_White` -> `#261c15`) + glossy dark iris (`Eye_Black` -> `#0a0705`), and a normalized 3D multi-octave FBM dappled Ayrshire/Shorthorn cattle coat shader on cows (handling 0.01-scale Blender skinned meshes cleanly).

9. **HUD Character Portraits — Real Renders for Every Household Member**
   - Every selectable ancestor must have a real rendered portrait (`portraitUrl`, e.g., `npc_annabella.jpg`, `npc_dugald.jpg`, `npc_nancy.jpg`, `npc_john_kennedy.jpg`). Initials placeholders (`NM`) are only for unrendered GEDCOM imports.

---

## 2. Mobile Performance Budget & Measured Round 4 Telemetry

Measured in headless Chromium at `720x1280` (mobile viewport, `dpr: 1`, **0 console errors**):

| Setting | Draw Calls | Triangles | Geometries | Textures | Console Errors |
|---|---:|---:|---:|---:|---:|
| **Scotland 1841** | 362 | 764,264 | 218 | 92 | 0 |
| **Ontario 1850s ($0)** | 395 | 704,152 | 212 | 105 | 0 |

*Target guidelines for future packs:* Keep draw calls under 450 (merge static trunks/branches, instance grass/heather/stones/rails), triangles under 850k, 1k max PBR textures, and zero console/WebGL errors.

---

## 3. Round 4 Critique Loop Log

- **Pass 1 (Initial Round 4 Build):** Replaced cylinder trees with curved multi-level branching trees + flared roots; replaced X-card grass with 5,200 3D curved tufts + 14 Poly Haven ferns; added Poly Haven `thatch_roof_angled` & `roof_planks` + procedural split cedar shakes; built GLSL FBM hearth fire, forged 3-legged tripod cauldron & Dutch oven, irregular flagstones, and stacked drystone kerb.
  - *Critique findings:* (1) `DioramaCamera.setImmediate` expects `{ target: [x,y,z], yaw, pitch, distance }`, so close-ups & portrait script missed their targets; (2) roof purlin/batten slope sign (`-` vs `+`) made two purlins float slightly below the roof; (3) grass blades were slightly thick; (4) cow dappled shader averaged out because `Cow.glb` vertices are in `0.01` scale.
- **Pass 2-3 (Slope, Framing & Grass Polish):** Fixed purlin & batten slope signs so all poles sit flush against the roof underside; brightened straw thatch and sheathing boards for clear material readability; slimmed 3D grass blades (`w: 0.013..0.022`, `h: 0.14..0.28`); added extra charred peat chunks around the ember rim; rendered tight studio portraits for Nancy (Ann) McLean and John Kennedy.
- **Pass 4-5 (Cow Shader Normalization & Wide Diorama Framing):** Inspected `Cow.glb` POSITION accessor (`-0.011..+0.045`), normalized `vCowObjPos * 85.0` for sub-unit skinned meshes so bold mahogany/cream Ayrshire/Shorthorn dappled patches wrap cleanly across both cows; verified all 8 close-up panels, side-by-sides, and before/after comparisons with 0 console errors.

---

## 4. Checklist for Building Every New Setting Pack

- [ ] **Walls & Floors:** `applyAntiTilingAndGrime()` applied; period-accurate wall material (stone/log/brick/clapboard) with 3D relief and zero flat slabs.
- [ ] **Roof Exterior & Underside:** Authentic period roof material (no tile reuse on wood/thatch); 3D rafters + flush purlins/battens; eave bolsters/trim.
- [ ] **Trees & Vegetation:** `buildRealisticTrees()` with flared roots, 3-level branching, and spherical-normal botanical leaf sprays; `buildGrassTuftGeometry()` 3D tufts + CC0 photoscanned ferns/shrubs.
- [ ] **Hearth / Light Source:** `createRealisticHearthFire()` GLSL flame + ember bed + sparks + flickering light; soft gradient window sunbeams where applicable.
- [ ] **Period Cookware & Props:** `createCastIronCauldron()` / `createCastIronDutchOven()` + CC0 Poly Haven props (table, lantern, bucket, jugs, axe) + contact shadows.
- [ ] **Paths & Kerbs:** `createIrregularFlagstone()` sunk into turf; stacked fieldstone/timber kerbs (no spheres or flat discs).
- [ ] **Animals:** Rigged CC0 GLB with `upgradeAnimalShading(root, kind)`, natural dark eyes, and species-appropriate coat variation.
- [ ] **Portraits & HUD:** Every featured ancestor has a rendered `portraitUrl` (no initials placeholder).
- [ ] **Grounding / Attachment:** Every prop, furniture item, animal, character, flagstone, fence, tree and kerb is seated on its real support with `placeOnSurface()` from `VisualBarHelpers.ts` (measures the world bounding box, so GLB origins, child offsets and scale are handled; pass the support object so the surface height comes from its geometry, never a hardcoded Y). Tabletop/shelf/barrel-top items rest on the measured top; hanging cords/chains reach their beam, hook or tripod; wall shelves and shutters touch the wall. Run the headless grounding audit (`/workspace/household-capture/grounding_audit.mjs`) for exterior and interior of every setting and fix any gap over 5 mm or unintended sink before shipping.
- [ ] **Verification:** Capture exterior & interior side-by-sides, 8-panel close-up sheet, and ~25s gameplay video (`720x1280`, H.264 Main, `yuv420p`, `+faststart`); bump `public/sw.js` cache; confirm live HTTP 200 and 0 console errors.

---

## Round 5 Polish & Performance Pass (`$0`, `sw.js` `v13-reference-bar`)

Seven targeted fixes were completed over Round 4 without spending a cent:

1. **Fibrous Scotland thatch underside over rough poles:** Replaced smooth plank-looking soffit with `makeFibrousThatchUndersidePBR()` (golden-grey weathered straw/heather stalks, smoke darkening, twine bindings, bump & roughness maps) paired with proud 3D round-pole rafters, 6 horizontal hazel purlins, and 5 projecting bundled straw sheaf ridges mounted directly in the `backSlopePivot` roof plane. Reads clearly as fibrous straw/heather thatch at the default game camera, interior view, and close-up.
2. **Angular chiseled hearth ring stones:** Replaced bulbous dodecahedron stones with 12 flat, angular, irregular chiseled fieldstones (`createAngularHearthStone()`), merged into 1 draw call and partly sooted on the inner faces.
3. **Sculpted non-blown-out hearth fire:** Switched `createRealisticHearthFire()` from `AdditiveBlending` to `NormalBlending` with sculpted orange/amber/golden-yellow tongues (clamped below RGB 1.0) and lowered ember `emissiveIntensity` to `1.35`, eliminating the flat white blowout while keeping a bright glowing core.
4. **1850s Red Shorthorn dairy cow:** Replaced the oversized clean white-and-tan toy patch shader with a warm chestnut-mahogany 1850s Red Shorthorn / Red Devon coat featuring subtle strawberry-roan flecking, hair-grain variation, belly AO, and refined bovine proportions.
5. **3D twine-tied dried herb bundles:** Replaced flat 2D green herb cards in `populateLivedInInterior()` with 3D `createDriedHerbBundle()` bouquets (angled woody stems, muted dry sage, heather-lavender, and golden chamomile clusters, tied with 3D hemp twine wraps), merged across all 3 bundles into 4 draw calls total.
6. **Front-facing John Kennedy portrait:** Re-rendered `public/media/npc_john_kennedy.jpg` straight-on to match Annabella and Nancy's HUD portraits.
7. **Performance pass (both scenes strictly `< 450k` triangles and `< 350` draw calls):** Merged static same-material meshes across `OntarioLogCabin` walls/sub-groups, `OntarioHomestead`, and interior shelf/herb props; simplified 3D grass tufts to 5 curved 2-segment blades with foreground-weighted density falloff; trimmed tree branch/foliage cluster tessellation and terrain subdivisions; removed 2 off-screen cloned standing stones; and disabled redundant shadow-pass rendering on distant/tiny props that already sit over baked contact shadows.

### Measured Performance — Round 4 vs Round 5 (`720x1280`, `dpr: 1`, `0` console errors)

| Scene | Metric | Round 4 (Before) | Round 5 (After) | Delta | Target |
|---|---|---:|---:|---:|---|
| **Scotland 1841** | Triangles | 764,264 | **448,752** | -315,512 (-41.3%) | `< 450,000` (PASS) |
| **Scotland 1841** | Draw Calls | 362 | **262** | -100 (-27.6%) | `< 350` (PASS) |
| **Ontario 1850s** | Triangles | 704,152 | **407,580** | -296,572 (-42.1%) | `< 450,000` (PASS) |
| **Ontario 1850s** | Draw Calls | 395 | **327** | -68 (-17.2%) | `< 350` (PASS) |
| **Both Scenes** | Console Errors | 0 | **0** | 0 | `0` (PASS) |
