#!/usr/bin/env python3
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image
import os, math

MEDIA = "/workspace/garretson-roots/public/media"
MODEL = "/workspace/garretson-roots/tools/depth_anything_v2_small.onnx"

front = cv2.imread(os.path.join(MEDIA, "kilmartin_pano_raw.jpg"))
rear  = cv2.imread(os.path.join(MEDIA, "kilmartin_rear.jpg"))

# Resize both to 2176 x 1224 (16:9) so we have 128px overlap on each side when building 4096-wide ring
W_HALF = 2048
OV = 160
H_BAND = 1224
front_r = cv2.resize(front, (W_HALF + OV, H_BAND), interpolation=cv2.INTER_LANCZOS4)
rear_r  = cv2.resize(rear,  (W_HALF + OV, H_BAND), interpolation=cv2.INTER_LANCZOS4)

# Match overall color/luminance slightly between rear and front for seamless blend
for c in range(3):
    f_mean, f_std = front_r[:, :, c].mean(), front_r[:, :, c].std() + 1e-5
    r_mean, r_std = rear_r[:, :, c].mean(),  rear_r[:, :, c].std() + 1e-5
    rear_r[:, :, c] = np.clip((rear_r[:, :, c] - r_mean) * (0.65 + 0.35 * (f_std / r_std)) + (0.65 * r_mean + 0.35 * f_mean), 0, 255).astype(np.uint8)

# Build 4096-wide horizontal ring with cosine feathering at both joins
ring = np.zeros((H_BAND, W_HALF * 2, 3), dtype=np.float32)
w_ring = np.zeros((H_BAND, W_HALF * 2, 1), dtype=np.float32)

def feather_mask(w, ov):
    m = np.ones((1, w, 1), dtype=np.float32)
    t = np.linspace(0, 1, ov, dtype=np.float32)
    ramp = 0.5 - 0.5 * np.cos(np.pi * t)
    m[0, :ov, 0] = ramp
    m[0, -ov:, 0] = ramp[::-1]
    return m

m_half = feather_mask(W_HALF + OV, OV)

# Place front centered at x = 0..W_HALF (actually shifted so front center is at x = 1024, i.e., -Z in Three.js)
def add_wrapped(canvas, wcan, img, mask, start_x):
    W = canvas.shape[1]
    iw = img.shape[1]
    for i in range(iw):
        x = (start_x + i) % W
        canvas[:, x, :] += img[:, i, :] * mask[0, i, 0]
        wcan[:, x, 0]   += mask[0, i, 0]

add_wrapped(ring, w_ring, front_r.astype(np.float32), m_half, -OV // 2)
add_wrapped(ring, w_ring, rear_r.astype(np.float32),  m_half, W_HALF - OV // 2)
ring = np.clip(ring / np.maximum(w_ring, 1e-5), 0, 255).astype(np.uint8)

# Place into 4096 x 2048 equirectangular canvas with smooth sky zenith & mossy ground nadir
W_EQ, H_EQ = 4096, 2048
eq = np.zeros((H_EQ, W_EQ, 3), dtype=np.uint8)
top_y = (H_EQ - H_BAND) // 2  # 412
bot_y = top_y + H_BAND        # 1636
eq[top_y:bot_y, :] = ring

# Fill zenith (0..top_y) by stretching + heavy blur of top sky strip with vertical gradient
sky_strip = cv2.resize(ring[:140, :], (W_EQ, top_y), interpolation=cv2.INTER_LINEAR)
sky_mean = ring[:40, :].mean(axis=(0, 1))
sky_grad = np.linspace(1.0, 0.0, top_y, dtype=np.float32)[:, None, None]
sky_blur = cv2.GaussianBlur(sky_strip, (0, 0), 35)
eq[:top_y, :] = np.clip(sky_blur * (1.0 - 0.65 * sky_grad) + sky_mean * (0.65 * sky_grad), 0, 255).astype(np.uint8)

# Fill nadir (bot_y..H_EQ) by stretching + blurring bottom heather/moss strip
gnd_strip = cv2.resize(ring[-140:, :], (W_EQ, H_EQ - bot_y), interpolation=cv2.INTER_LINEAR)
gnd_mean = ring[-40:, :].mean(axis=(0, 1)) * 0.72
gnd_grad = np.linspace(0.0, 1.0, H_EQ - bot_y, dtype=np.float32)[:, None, None]
gnd_blur = cv2.GaussianBlur(gnd_strip, (0, 0), 28)
eq[bot_y:, :] = np.clip(gnd_blur * (1.0 - 0.75 * gnd_grad) + gnd_mean * (0.75 * gnd_grad), 0, 255).astype(np.uint8)

# Feather the top_y and bot_y transitions
for seam_y in [top_y, bot_y]:
    band = 48
    blur_band = cv2.GaussianBlur(eq[seam_y - band:seam_y + band, :], (0, 0), 14)
    t = np.abs(np.linspace(-1, 1, band * 2, dtype=np.float32))[:, None, None]
    alpha = 0.5 + 0.5 * np.cos(np.pi * t)
    eq[seam_y - band:seam_y + band, :] = np.clip(
        eq[seam_y - band:seam_y + band, :] * (1.0 - 0.85 * alpha) + blur_band * (0.85 * alpha),
        0, 255
    ).astype(np.uint8)

pano_out = os.path.join(MEDIA, "kilmartin_pano_360.jpg")
cv2.imwrite(pano_out, eq, [cv2.IMWRITE_JPEG_QUALITY, 90])
print("Saved 360 panorama:", pano_out, eq.shape)

# Run Depth Anything V2 Small ONNX on 4 overlapping horizontal tiles with wraparound
sess = ort.InferenceSession(MODEL, providers=["CPUExecutionProvider"])
inp_name = sess.get_inputs()[0].name
print("Depth model input:", inp_name, sess.get_inputs()[0].shape)

# Downscale eq to 1024 x 512 for depth inference & blending
DW, DH = 1024, 512
eq_small = cv2.resize(eq, (DW, DH), interpolation=cv2.INTER_AREA)
eq_rgb = cv2.cvtColor(eq_small, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
std  = np.array([0.229, 0.224, 0.225], dtype=np.float32)

def run_depth(tile_rgb):
    # Resize to 518 x 518 (standard ViT-S patch14 input for Depth Anything V2)
    t = cv2.resize(tile_rgb, (518, 518), interpolation=cv2.INTER_CUBIC)
    t = (t - mean) / std
    t = np.transpose(t, (2, 0, 1))[None, ...].astype(np.float32)
    out = sess.run(None, {inp_name: t})[0]
    d = np.squeeze(out)
    # Normalize each tile robustly (5th to 98th percentile)
    lo, hi = np.percentile(d, 3), np.percentile(d, 98)
    d = np.clip((d - lo) / max(hi - lo, 1e-5), 0.0, 1.0)
    return cv2.resize(d, (tile_rgb.shape[1], tile_rgb.shape[0]), interpolation=cv2.INTER_CUBIC)

# 4 overlapping 512x512 tiles covering the 1024-wide equirectangular cyclically
depth_acc = np.zeros((DH, DW), dtype=np.float32)
weight_acc = np.zeros((DH, DW), dtype=np.float32)
tile_w = 512
tw_mask = (0.5 - 0.5 * np.cos(2 * np.pi * np.linspace(0, 1, tile_w, dtype=np.float32)))[None, :] + 0.05

for start_x in [0, 256, 512, 768]:
    idxs = [(start_x + i) % DW for i in range(tile_w)]
    tile = eq_rgb[:, idxs, :]
    d = run_depth(tile)
    for i, x in enumerate(idxs):
        depth_acc[:, x] += d[:, i] * tw_mask[0, i]
        weight_acc[:, x] += tw_mask[0, i]

depth = depth_acc / np.maximum(weight_acc, 1e-5)
# Smooth depth gently so 3D mesh displacement has zero jagged artifacts while keeping croft/dyke/hills crisp
# Pad horizontally cyclically before Gaussian blur so seam stays 100% seamless
pad = 32
depth_pad = np.concatenate([depth[:, -pad:], depth, depth[:, :pad]], axis=1)
depth_pad = cv2.GaussianBlur(depth_pad, (0, 0), 5.0)
depth = depth_pad[:, pad:-pad]

# Suppress sky (top 30%) toward far depth 0.0 and keep ground nadir smooth near depth 0.72
y_norm = np.linspace(0, 1, DH, dtype=np.float32)[:, None]
sky_suppress = np.clip((y_norm - 0.12) / 0.25, 0.0, 1.0)
depth = depth * sky_suppress
# Normalize final depth 0..255
depth_u8 = np.clip(depth * 255.0, 0, 255).astype(np.uint8)
depth_out = os.path.join(MEDIA, "kilmartin_depth_360.png")
cv2.imwrite(depth_out, depth_u8)
print("Saved 360 depth map:", depth_out, depth_u8.shape, "min/max:", depth_u8.min(), depth_u8.max())
