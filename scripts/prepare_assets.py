import os, json, math, urllib.request, concurrent.futures
import numpy as np
from PIL import Image

ROOT = "/workspace/garretson-roots"
MANIFEST = [
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr",
    "dest": "public/media/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/aerial_grass_rock/aerial_grass_rock_diff_1k.jpg",
    "dest": "public/media/textures/aerial_grass_rock_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/aerial_grass_rock/aerial_grass_rock_nor_gl_1k.jpg",
    "dest": "public/media/textures/aerial_grass_rock_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/aerial_grass_rock/aerial_grass_rock_rough_1k.jpg",
    "dest": "public/media/textures/aerial_grass_rock_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_ground_04/forest_ground_04_diff_1k.jpg",
    "dest": "public/media/textures/forest_ground_04_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_ground_04/forest_ground_04_nor_gl_1k.jpg",
    "dest": "public/media/textures/forest_ground_04_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/forest_ground_04/forest_ground_04_rough_1k.jpg",
    "dest": "public/media/textures/forest_ground_04_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cliff_side/cliff_side_diff_1k.jpg",
    "dest": "public/media/textures/cliff_side_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cliff_side/cliff_side_nor_gl_1k.jpg",
    "dest": "public/media/textures/cliff_side_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cliff_side/cliff_side_rough_1k.jpg",
    "dest": "public/media/textures/cliff_side_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_mud_rocks_01/brown_mud_rocks_01_diff_1k.jpg",
    "dest": "public/media/textures/brown_mud_rocks_01_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_mud_rocks_01/brown_mud_rocks_01_nor_gl_1k.jpg",
    "dest": "public/media/textures/brown_mud_rocks_01_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_mud_rocks_01/brown_mud_rocks_01_rough_1k.jpg",
    "dest": "public/media/textures/brown_mud_rocks_01_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dry_river_pebbles/dry_river_pebbles_diff_1k.jpg",
    "dest": "public/media/textures/dry_river_pebbles_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dry_river_pebbles/dry_river_pebbles_nor_gl_1k.jpg",
    "dest": "public/media/textures/dry_river_pebbles_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/dry_river_pebbles/dry_river_pebbles_rough_1k.jpg",
    "dest": "public/media/textures/dry_river_pebbles_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_wall_slates/castle_wall_slates_diff_1k.jpg",
    "dest": "public/media/textures/castle_wall_slates_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_wall_slates/castle_wall_slates_nor_gl_1k.jpg",
    "dest": "public/media/textures/castle_wall_slates_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_wall_slates/castle_wall_slates_rough_1k.jpg",
    "dest": "public/media/textures/castle_wall_slates_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/reed_roof_04/reed_roof_04_diff_1k.jpg",
    "dest": "public/media/textures/reed_roof_04_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/reed_roof_04/reed_roof_04_nor_gl_1k.jpg",
    "dest": "public/media/textures/reed_roof_04_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/reed_roof_04/reed_roof_04_rough_1k.jpg",
    "dest": "public/media/textures/reed_roof_04_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_planks_03/brown_planks_03_diff_1k.jpg",
    "dest": "public/media/textures/brown_planks_03_diff.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_planks_03/brown_planks_03_nor_gl_1k.jpg",
    "dest": "public/media/textures/brown_planks_03_nor.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/brown_planks_03/brown_planks_03_rough_1k.jpg",
    "dest": "public/media/textures/brown_planks_03_rough.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/coast_land_rocks_02/coast_land_rocks_02_1k.gltf",
    "dest": "public/media/props/coast_land_rocks_02/coast_land_rocks_02_1k.gltf"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/coast_land_rocks_02/coast_land_rocks_02_arm_1k.jpg",
    "dest": "public/media/props/coast_land_rocks_02/textures/coast_land_rocks_02_arm_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/coast_land_rocks_02/coast_land_rocks_02_diff_1k.jpg",
    "dest": "public/media/props/coast_land_rocks_02/textures/coast_land_rocks_02_diff_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/coast_land_rocks_02/coast_land_rocks_02.bin",
    "dest": "public/media/props/coast_land_rocks_02/coast_land_rocks_02.bin"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/coast_land_rocks_02/coast_land_rocks_02_nor_gl_1k.jpg",
    "dest": "public/media/props/coast_land_rocks_02/textures/coast_land_rocks_02_nor_gl_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/coast_rocks_01/coast_rocks_01_1k.gltf",
    "dest": "public/media/props/coast_rocks_01/coast_rocks_01_1k.gltf"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/coast_rocks_01/coast_rocks_01.bin",
    "dest": "public/media/props/coast_rocks_01/coast_rocks_01.bin"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/coast_rocks_01/coast_rocks_01_nor_gl_1k.jpg",
    "dest": "public/media/props/coast_rocks_01/textures/coast_rocks_01_nor_gl_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/coast_rocks_01/coast_rocks_01_arm_1k.jpg",
    "dest": "public/media/props/coast_rocks_01/textures/coast_rocks_01_arm_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/coast_rocks_01/coast_rocks_01_diff_1k.jpg",
    "dest": "public/media/props/coast_rocks_01/textures/coast_rocks_01_diff_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/fern_02/fern_02_1k.gltf",
    "dest": "public/media/props/fern_02/fern_02_1k.gltf"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/fern_02/fern_02_arm_1k.jpg",
    "dest": "public/media/props/fern_02/textures/fern_02_arm_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/fern_02/fern_02_diff_1k.jpg",
    "dest": "public/media/props/fern_02/textures/fern_02_diff_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/fern_02/fern_02_nor_gl_1k.jpg",
    "dest": "public/media/props/fern_02/textures/fern_02_nor_gl_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/fern_02/fern_02.bin",
    "dest": "public/media/props/fern_02/fern_02.bin"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/WoodenTable_01/WoodenTable_01_1k.gltf",
    "dest": "public/media/props/WoodenTable_01/WoodenTable_01_1k.gltf"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/4k/WoodenTable_01/WoodenTable_01.bin",
    "dest": "public/media/props/WoodenTable_01/WoodenTable_01.bin"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/WoodenTable_01/WoodenTable_01_nor_gl_1k.jpg",
    "dest": "public/media/props/WoodenTable_01/textures/WoodenTable_01_nor_gl_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/WoodenTable_01/WoodenTable_01_diff_1k.jpg",
    "dest": "public/media/props/WoodenTable_01/textures/WoodenTable_01_diff_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/WoodenTable_01/WoodenTable_01_arm_1k.jpg",
    "dest": "public/media/props/WoodenTable_01/textures/WoodenTable_01_arm_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/WoodenChair_01/WoodenChair_01_1k.gltf",
    "dest": "public/media/props/WoodenChair_01/WoodenChair_01_1k.gltf"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/WoodenChair_01/WoodenChair_01_nor_gl_1k.jpg",
    "dest": "public/media/props/WoodenChair_01/textures/WoodenChair_01_nor_gl_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/WoodenChair_01/WoodenChair_01_arm_1k.jpg",
    "dest": "public/media/props/WoodenChair_01/textures/WoodenChair_01_arm_1k.jpg"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/gltf/4k/WoodenChair_01/WoodenChair_01.bin",
    "dest": "public/media/props/WoodenChair_01/WoodenChair_01.bin"
  },
  {
    "url": "https://dl.polyhaven.org/file/ph-assets/Models/jpg/1k/WoodenChair_01/WoodenChair_01_diff_1k.jpg",
    "dest": "public/media/props/WoodenChair_01/textures/WoodenChair_01_diff_1k.jpg"
  }
]

# Add animated rigged 3D characters (Three.js official Mixamo-rigged GLBs)
MANIFEST.append({
    "url": "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb",
    "dest": "public/media/characters/Soldier.glb"
})
MANIFEST.append({
    "url": "https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Michelle.glb",
    "dest": "public/media/characters/Michelle.glb"
})

def download_one(item):
    dest = os.path.join(ROOT, item["dest"])
    if os.path.exists(dest) and os.path.getsize(dest) > 100:
        return f"SKIP {item['dest']}"
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    req = urllib.request.Request(item["url"], headers={"User-Agent": "GarretsonRootsBuilder/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    with open(dest, "wb") as f:
        f.write(data)
    return f"OK {item['dest']} ({len(data)//1024} KB)"

with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    results = list(ex.map(download_one, MANIFEST))

ok_count = sum(1 for r in results if r.startswith("OK") or r.startswith("SKIP"))
print(f"Downloaded/verified {ok_count}/{len(MANIFEST)} assets")

# Now download AWS Terrarium z13 tiles around Kilmartin Glen & Loch Craignish / Crinan
# Center tile: x=3971, y=2545 (56.132N, -5.486W)
# Let's fetch 3x3 grid: x in [3970, 3971, 3972], y in [2544, 2545, 2546]
tile_dir = os.path.join(ROOT, "scripts/dem_tiles")
os.makedirs(tile_dir, exist_ok=True)

xs = [3970, 3971, 3972]
ys = [2544, 2545, 2546]
grid = np.zeros((256 * 3, 256 * 3), dtype=np.float32)

for yi, ty in enumerate(ys):
    for xi, tx in enumerate(xs):
        tp = os.path.join(tile_dir, f"13_{tx}_{ty}.png")
        if not os.path.exists(tp):
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{tx}/{ty}.png"
            urllib.request.urlretrieve(url, tp)
        im = np.array(Image.open(tp).convert("RGB"), dtype=np.float32)
        elev = (im[:, :, 0] * 256.0 + im[:, :, 1] + im[:, :, 2] / 256.0) - 32768.0
        grid[yi*256:(yi+1)*256, xi*256:(xi+1)*256] = elev

# Compute lat/lon bounds of the 3x3 grid
def tile_to_latlon(x, y, z):
    n = 2.0 ** z
    lon = x / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / n))))
    return lat, lon

north, west = tile_to_latlon(3970, 2544, 13)
south, east = tile_to_latlon(3973, 2547, 13)
print(f"3x3 z13 grid bounds: N={north:.4f}, S={south:.4f}, W={west:.4f}, E={east:.4f}")
print(f"Grid elevation min={grid.min():.1f}m, max={grid.max():.1f}m, sea(<=1m)={np.mean(grid<=1.0)*100:.1f}%")

# Find a spot in Kilmartin / Loch Crinan / Loch Craignish where BOTH:
# - Real sea loch (elev <= 0.5m) is within ~350-600m of the croft hillside
# - Real Kilmartin hills & glen floor surround the playable 2km area
# Let's inspect Kilmartin village (56.132, -5.486) and Poltalloch/Crinan-side Kilmartin Glen (56.122, -5.525)
def latlon_to_px(lat, lon):
    u = (lon - west) / (east - west)
    v = (north - lat) / (north - south)
    return int(u * grid.shape[1]), int(v * grid.shape[0])

for name, lat, lon in [
    ("Kilmartin Village", 56.132, -5.486),
    ("Torranmore", 56.136, -5.468),
    ("Nether Largie / Kilmartin Glen", 56.122, -5.492),
    ("Poltalloch / Loch Crinan view", 56.118, -5.525),
    ("Loch Craignish shore", 56.142, -5.535),
]:
    px, py = latlon_to_px(lat, lon)
    patch = grid[max(0,py-60):min(grid.shape[0],py+60), max(0,px-60):min(grid.shape[1],px+60)]
    print(f"  {name} ({lat},{lon}) -> px=({px},{py}), elev={grid[py,px]:.1f}m, 1.3km patch min={patch.min():.1f}m max={patch.max():.1f}m sea%={np.mean(patch<=0.8)*100:.1f}%")

# Center our 512x512 DEM crop (covering ~5.5 km x 5.5 km, with center 2 km playable!)
# Pick center around Poltalloch / Western Kilmartin Glen (56.124, -5.512) so:
# - Real Kilmartin Glen & Nether Largie floor is right here
# - Real sea loch (Loch Crinan / Crinan Loch / Craignish) is visible & reachable on the west/southwest side
# - Real Argyll hills (150-240m) rise on the east/north (towards Torranmore & Kilmartin)
center_lat, center_lon = 56.124, -5.512
cx, cy = latlon_to_px(center_lat, center_lon)
half = 256  # 512 px @ ~10.6 m/px = ~5427 m across!
crop = grid[cy-half:cy+half, cx-half:cx+half].copy()

# Smooth gently with 3x3 box filter once to remove any 1-pixel DEM quantization noise while preserving real ridges
# Pure numpy 3x3 weighted smooth
pad = np.pad(crop, 1, mode='edge')
crop_smooth = (
    pad[:-2, :-2] + pad[:-2, 1:-1] + pad[:-2, 2:] +
    pad[1:-1, :-2] + pad[1:-1, 1:-1]*4.0 + pad[1:-1, 2:] +
    pad[2:, :-2] + pad[2:, 1:-1] + pad[2:, 2:]
) / 12.0

min_h = float(np.floor(crop_smooth.min()) - 1.0)
max_h = float(np.ceil(crop_smooth.max()) + 1.0)
norm = np.clip((crop_smooth - min_h) / (max_h - min_h), 0.0, 1.0)
q16 = np.round(norm * 65535.0).astype(np.uint16)
hi = (q16 >> 8).astype(np.uint8)
lo = (q16 & 255).astype(np.uint8)

# Compute slope in B channel for quick shader reference
gy, gx = np.gradient(crop_smooth, 10.6)
slope = np.clip(np.hypot(gx, gy) / 1.2, 0.0, 1.0)
b_ch = np.round(slope * 255.0).astype(np.uint8)

out_dir = os.path.join(ROOT, "public/media/terrain")
os.makedirs(out_dir, exist_ok=True)
rgb = np.stack([hi, lo, b_ch], axis=-1)
Image.fromarray(rgb, mode="RGB").save(os.path.join(out_dir, "kilmartin_dem_512.png"))

meters_per_px = (40075016.686 * math.cos(math.radians(center_lat)) / (2**13)) / 256.0
extent_m = meters_per_px * 512.0
meta = {
    "source": "AWS Elevation Tiles (Terrarium z13, real Argyll/Kilmartin DEM)",
    "centerLat": center_lat,
    "centerLon": center_lon,
    "size": 512,
    "metersPerPixel": round(meters_per_px, 3),
    "extentMeters": round(extent_m, 1),
    "playableRadiusMeters": 1000,
    "minHeight": min_h,
    "maxHeight": max_h,
    "seaLevel": 0.5,
    "centerElevation": round(float(crop_smooth[256, 256]), 2),
}
with open(os.path.join(out_dir, "kilmartin_dem.json"), "w") as f:
    json.dump(meta, f, indent=2)

print("Saved real Kilmartin DEM:", json.dumps(meta))
