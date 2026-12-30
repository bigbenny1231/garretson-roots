# Garretson Roots (/household/) — Concrete Visual Bar Standard ($0 Asset Pipeline)

Every future historical household pack in `/household/` must meet or exceed this visual bar before shipping, while maintaining a **$0.00 asset spend** (100% CC0 + procedural Three.js geometry/shaders).

## Reference Stills (`docs/visual-bar/`)
- `scotland_exterior.jpg` — 1841 Kilmartin, Argyll croft exterior cutaway (golden hour)
- `scotland_interior.jpg` — 1841 Kilmartin zoomed interior (smoke-blackened thatch, anti-tiled stone, hearth & clutter)
- `ontario_exterior.jpg` — 1850s Aldborough Township, Elgin County log-cabin homestead exterior cutaway
- `ontario_interior.jpg` — 1850s Aldborough zoomed interior (irregular logs, mud-and-lime chinking, sunlit 6-pane window, clutter)

## 1. Architecture & Material Anti-Tiling Rules
- **No uniform slab walls or obvious tiling:** Every stone, log, or plaster wall material must pass through `applyAntiTilingAndGrime()` (`src/household/VisualBarHelpers.ts`), injecting world-space multi-octave hash noise and height-based floor-junction contact grime (`grimeHeight: 0.65–0.75m`, `grimeStrength: 0.42–0.48`).
- **Irregular timber & earthy chinking:** Log cabins must vary log diameters (`±12%`), apply organic Z/Y course jitter and protruding saddle-notched corners, and use textured, recessed earthy mud-and-lime chinking (`makeChinkingTexture()`, `#7a6d59–#8b7d68`) — never bright uniform white stripes.
- **No black-rectangle windows:** Every window must have an open frame, wooden mullions, hinged shutters, warm translucent daylight glass, an additive diagonal sunlight shaft, and a subtle interior bounce `PointLight`.
- **Detailed roof undersides:** Never expose a flat stretched brown box underside. Use `makeRoofUndersideTexture("thatch" | "shake")` with smoke darkening / split-shake courses and exposed rafters/purlins.

## 2. Interior Lighting, Contact AO & Lived-In Clutter Density
- **Floor/wall grounding:** Every interior must include perimeter floor-wall AO strips and soft radial contact-shadow decals (`addContactShadow()`) under tables, beds, spinning wheels, benches, and large props.
- **Warm hearth + secondary accent:** Flickering warm hearth `PointLight` (`11–12.5` intensity) + soft rising hearth dust/smoke haze sprites + glowing tabletop tallow candle (`PointLight`).
- **Minimum lived-in clutter checklist (`populateLivedInInterior()`):**
  - 5 CC0 Poly Haven 1K photogrammetry props (`wooden_bucket_01`, `ceramic_pot`, `jug_01`, `wooden_bowl_01`, `wooden_axe_02`) plus `WoodenTable_01` and `Lantern_01`
  - Woven era-appropriate rag rug (`makeRagRugTexture()`)
  - Wall shelf with stoneware crocks, tin mugs, and a leather-bound Family Bible
  - Hanging alpha-tested dried-herb bundles (never geometric cones)
  - Folded cloth shawl/apron on wooden wall pegs
  - Stacked split firewood pile beside the hearth

## 3. Characters, Trees, Animals & Ground Standards
- **Modular Characters (`ModularCharacterSpec` + `applyModularClothingSwap()`):** Never tint an entire single-atlas character material (which discolors skin). Preserve natural face/neck/hand skin tones via height + skin-hue masking (`vCharWorldY < 1.42`) while recoloring garments to era-accurate palettes.
- **Trees (`buildRealisticTrees()`):** No smooth dodecahedron/sphere canopy blobs. Use tapered trunks + 3 angled boughs + multi-plane alpha-tested species leaf-cluster cards (Ontario: sugar maple, American beech, elm; Scotland: silver birch, rowan, Scots pine) with GPU vertex wind sway.
- **Animals (`upgradeAnimalShading()`):** Use rigged CC0 skeletal walk/eat/idle clips where available (Quaternius CC0), recompute smooth vertex normals (`computeVertexNormals()`, `flatShading = false`), and keep matte coat roughness (`>= 0.84`).
- **Ground & Grass:** Use dense (`>= 1,400` instances), finely-feathered tapered grass tufts with per-instance HSL color variation, GPU wind sway, and clear worn dirt footpaths leading from doorways.

## 4. Phone Performance Budget (720×1280, DPR capped at 1.5, Single-Pass WebGL)
| Metric | Visual Bar Target | Scotland 1841 Actual | Ontario 1850s Actual |
|---|---:|---:|---:|
| **Triangles** | `<= 450,000` | `425,930` | `324,870` |
| **Draw Calls** | `<= 380` | `294` | `364` |
| **Textures** | `<= 100` | `88` | `96` |
| **Console/Runtime Errors** | `0` | `0` | `0` |
| **Asset Spend** | `$0.00` | `$0.00` (visual-bar pass) | `$0.00` (entire pack) |

## 5. Research Citations
- *Pen Pictures of Early Pioneer Life in Upper Canada*, Ch. 3: https://electricscotland.com/hiStory/pen/chapter3.htm
- *Building and Furnishing the Log Cabin* (TOTA): https://www.tota.world/article/2141
- Poly Haven CC0 1.0 Models, Textures & HDRIs: https://polyhaven.com/license
- Quaternius CC0 1.0 Ultimate Animated Animals: https://quaternius.com/packs/ultimateanimatedanimals.html
