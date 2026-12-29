import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AppConfig } from "../../config";

export interface FalPropEntry {
  id: string;
  glbUrl: string;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}

export interface FalPhotorealStatus {
  mode: "disabled" | "ready-stub" | "loaded" | "error";
  detail: string;
}

/**
 * Upgrade hook for a future fal.ai photoreal layer:
 * - Hunyuan World Gaussian splat backdrop/environment rendered via @sparkjsdev/spark
 * - Hunyuan3D generated GLB hero props (croft exterior, period carts, stone crosses, etc.)
 *
 * Strictly inert by default: never calls any paid API unless explicitly configured
 * with pre-generated asset URLs in AppConfig.falPhotoreal.
 */
export class FalPhotorealLayer {
  public readonly group = new THREE.Group();
  public status: FalPhotorealStatus = {
    mode: "disabled",
    detail: "Using free real-3D Kilmartin world (fal.ai photoreal layer not configured).",
  };

  constructor() {
    this.group.name = "FalPhotorealUpgradeLayer";
  }

  public async attachIfConfigured(
    cfg: AppConfig["falPhotoreal"],
    getHeightAt: (x: number, z: number) => number
  ): Promise<FalPhotorealStatus> {
    if (!cfg.enabled) {
      this.status = {
        mode: "disabled",
        detail: "fal.ai photoreal upgrade hook ready (configure falSplat / falProps when available).",
      };
      return this.status;
    }

    try {
      // 1. Optional Hunyuan3D GLB prop manifest (static pre-generated URLs only)
      if (cfg.propManifestUrl) {
        const res = await fetch(cfg.propManifestUrl);
        if (res.ok) {
          const entries = (await res.json()) as FalPropEntry[];
          const loader = new GLTFLoader();
          for (const entry of entries) {
            const gltf = await loader.loadAsync(entry.glbUrl);
            const root = gltf.scene;
            const y = getHeightAt(entry.position[0], entry.position[2]) + entry.position[1];
            root.position.set(entry.position[0], y, entry.position[2]);
            if (entry.rotationY) root.rotation.y = entry.rotationY;
            if (entry.scale) root.scale.setScalar(entry.scale);
            root.traverse((o) => {
              if ((o as THREE.Mesh).isMesh) {
                o.castShadow = true;
                o.receiveShadow = true;
              }
            });
            this.group.add(root);
          }
        }
      }

      // 2. Stub for Hunyuan World Gaussian splat (.spz / .ply) via @sparkjsdev/spark
      // When @sparkjsdev/spark is installed and cfg.splatUrl is provided:
      //   const { SplatMesh } = await import("@sparkjsdev/spark");
      //   const splat = new SplatMesh({ url: cfg.splatUrl });
      //   this.group.add(splat);
      if (cfg.splatUrl) {
        this.status = {
          mode: "ready-stub",
          detail: `Splat URL configured (${cfg.splatUrl}); install @sparkjsdev/spark to mount SplatMesh.`,
        };
      } else {
        this.status = {
          mode: "loaded",
          detail: "Loaded configured fal.ai Hunyuan3D GLB props.",
        };
      }
      return this.status;
    } catch (err) {
      this.status = {
        mode: "error",
        detail: `fal.ai upgrade layer skipped: ${err instanceof Error ? err.message : String(err)}`,
      };
      return this.status;
    }
  }
}
