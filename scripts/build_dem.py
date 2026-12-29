import os, json, math, urllib.request
import numpy as np
from PIL import Image

ROOT = "/workspace/garretson-roots"
tile_dir = os.path.join(ROOT, "scripts/dem_tiles")
os.makedirs(tile_dir, exist_ok=True)

xs = [3969, 3970, 3971, 3972]
ys = [2544, 2545, 2546]
grid = np.zeros((256 * len(ys), 256 * len(xs)), dtype=np.float32)

for yi, ty in enumerate(ys):
    for xi, tx in enumerate(xs):
        tp = os.path.join(tile_dir, f"13_{tx}_{ty}.png")
        if not os.path.exists(tp):
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{tx}/{ty}.png"
            urllib.request.urlretrieve(url, tp)
        im = np.array(Image.open(tp).convert("RGB"), dtype=np.float32)
        elev = (im[:, :, 0] * 256.0 + im[:, :, 1] + im[:, :, 2] / 256.0) - 32768.0
        grid[yi*256:(yi+1)*256, xi*256:(xi+1)*256] = elev

def tile_to_latlon(x, y, z):
    n = 2.0 ** z
    lon = x / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / n))))
    return lat, lon

north, west = tile_to_latlon(3969, 2544, 13)
south, east = tile_to_latlon(3973, 2547, 13)
print(f"4x3 z13 grid bounds: N={north:.4f}, S={south:.4f}, W={west:.4f}, E={east:.4f}, shape={grid.shape}")
print(f"Sea pixels (<=0.5m): {np.mean(grid<=0.5)*100:.1f}%")

def latlon_to_px(lat, lon):
    u = (lon - west) / (east - west)
    v = (north - lat) / (north - south)
    return int(u * grid.shape[1]), int(v * grid.shape[0])

# Scan candidate centers along the Kilmartin Glen / Loch Crinan / Loch Craignish coast
for name, lat, lon in [
    ("Kilmartin Village", 56.132, -5.486),
    ("Crinan / Kilmartin mouth", 56.108, -5.545),
    ("Loch Craignish / Barbreck", 56.150, -5.535),
    ("Loch Craignish / Ardfern-Kilmartin", 56.138, -5.548),
    ("Poltalloch / Loch Crinan", 56.115, -5.535),
]:
    px, py = latlon_to_px(lat, lon)
    y0, y1 = max(0, py-95), min(grid.shape[0], py+95)
    x0, x1 = max(0, px-95), min(grid.shape[1], px+95)
    patch = grid[y0:y1, x0:x1]
    print(f"  {name} ({lat},{lon}) px=({px},{py}) elev={grid[py,px]:.1f}m | 2km patch min={patch.min():.1f}m max={patch.max():.1f}m sea%={np.mean(patch<=0.8)*100:.1f}%")

# Center at (56.115, -5.535) or find the exact hillside spot (elev 18-35m) overlooking the sea loch within 400m!
# Let's pick center_lat, center_lon where:
# 1) center itself is a gentle hillside (15-40m elevation, slope < 0.25) suitable for the Torranmore croft & standing stones
# 2) real sea loch (elev <= 0.5m) is 250-700m away inside the 2km playable zone
# 3) real Argyll hills (150-240m) rise behind/around!
best = None
for py in range(260, grid.shape[0]-260, 8):
    for px in range(260, grid.shape[1]-260, 8):
        e = grid[py, px]
        if not (14.0 <= e <= 34.0):
            continue
        local_slope = abs(grid[py, px+2] - grid[py, px-2]) / 42.0 + abs(grid[py+2, px] - grid[py-2, px]) / 42.0
        if local_slope > 0.22:
            continue
        p2km = grid[py-95:py+95, px-95:px+95]
        sea_pct = float(np.mean(p2km <= 0.8))
        if not (0.12 <= sea_pct <= 0.38):
            continue
        # Check closer ring (500m = ~47 px): want some sea nearby too
        p500 = grid[py-47:py+47, px-47:px+47]
        sea_near = float(np.mean(p500 <= 0.8))
        if sea_near < 0.04 or sea_near > 0.45:
            continue
        hill_max = float(p2km.max())
        score = hill_max - abs(sea_pct - 0.24) * 300 - local_slope * 120
        if best is None or score > best[0]:
            best = (score, px, py, e, sea_pct, sea_near, hill_max)

if best:
    _, cx, cy, ce, sp, sn, hm = best
    center_lon = west + (cx / grid.shape[1]) * (east - west)
    center_lat = north - (cy / grid.shape[0]) * (north - south)
    print(f"BEST Kilmartin coastal-glen spot: lat={center_lat:.4f}, lon={center_lon:.4f}, px=({cx},{cy}), elev={ce:.1f}m, 2km sea={sp*100:.1f}%, 500m sea={sn*100:.1f}%, maxHill={hm:.1f}m")
else:
    cx, cy = latlon_to_px(56.115, -5.535)
    center_lat, center_lon = 56.115, -5.535
    print("Fallback center used")

half = 256
crop = grid[cy-half:cy+half, cx-half:cx+half].copy()
pad = np.pad(crop, 1, mode='edge')
crop_smooth = (
    pad[:-2, :-2] + pad[:-2, 1:-1] + pad[:-2, 2:] +
    pad[1:-1, :-2] + pad[1:-1, 1:-1]*4.0 + pad[1:-1, 2:] +
    pad[2:, :-2] + pad[2:, 1:-1] + pad[2:, 2:]
) / 12.0

# Keep exact sea level flat at <= 0 so water shader sits cleanly
crop_smooth = np.where(crop <= 0.2, -1.5, crop_smooth)

# Find direction to nearest sea loch from center (256, 256)
sea_ys, sea_xs = np.where(crop_smooth <= 0.0)
if len(sea_xs) > 0:
    dists = (sea_xs - 256)**2 + (sea_ys - 256)**2
    idx = int(np.argmin(dists))
    near_dx = float(sea_xs[idx] - 256)
    near_dy = float(sea_ys[idx] - 256)
    meters_per_px = (40075016.686 * math.cos(math.radians(center_lat)) / (2**13)) / 256.0
    print(f"Nearest real sea loch from center: dx={near_dx*meters_per_px:.0f}m, dz={near_dy*meters_per_px:.0f}m (dist={math.hypot(near_dx, near_dy)*meters_per_px:.0f}m)")
else:
    meters_per_px = (40075016.686 * math.cos(math.radians(center_lat)) / (2**13)) / 256.0
    near_dx, near_dy = -40.0, -40.0

min_h = float(np.floor(crop_smooth.min()) - 1.0)
max_h = float(np.ceil(crop_smooth.max()) + 1.0)
norm = np.clip((crop_smooth - min_h) / (max_h - min_h), 0.0, 1.0)
q16 = np.round(norm * 65535.0).astype(np.uint16)
hi = (q16 >> 8).astype(np.uint8)
lo = (q16 & 255).astype(np.uint8)
gy, gx = np.gradient(crop_smooth, meters_per_px)
slope = np.clip(np.hypot(gx, gy) / 1.2, 0.0, 1.0)
b_ch = np.round(slope * 255.0).astype(np.uint8)

out_dir = os.path.join(ROOT, "public/media/terrain")
os.makedirs(out_dir, exist_ok=True)
rgb = np.stack([hi, lo, b_ch], axis=-1)
Image.fromarray(rgb, mode="RGB").save(os.path.join(out_dir, "kilmartin_dem_512.png"))

meta = {
    "source": "AWS Elevation Tiles (Terrarium z13, real Kilmartin/Argyll DEM)",
    "centerLat": round(center_lat, 5),
    "centerLon": round(center_lon, 5),
    "size": 512,
    "metersPerPixel": round(meters_per_px, 3),
    "extentMeters": round(meters_per_px * 512.0, 1),
    "playableRadiusMeters": 1000,
    "minHeight": min_h,
    "maxHeight": max_h,
    "seaLevel": 0.6,
    "centerElevation": round(float(crop_smooth[256, 256]), 2),
    "nearestSeaOffset": [round(near_dx * meters_per_px, 1), round(near_dy * meters_per_px, 1)],
}
with open(os.path.join(out_dir, "kilmartin_dem.json"), "w") as f:
    json.dump(meta, f, indent=2)
print("Saved DEM meta:", json.dumps(meta))
