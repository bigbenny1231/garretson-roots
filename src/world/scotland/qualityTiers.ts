export type QualityTierName = "low" | "medium" | "high";

export interface QualityTierSpec {
  name: QualityTierName;
  label: string;
  maxDpr: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  terrainSegments: number;
  grassCount: number;
  grassRadius: number;
  heatherCount: number;
  usePostProcessing: boolean;
  useBloom: boolean;
  mistCount: number;
  smokeCount: number;
}

export const QUALITY_TIERS: Record<QualityTierName, QualityTierSpec> = {
  low: {
    name: "low",
    label: "Low (Fast)",
    maxDpr: 1.0,
    shadowMapSize: 512,
    shadowsEnabled: true,
    terrainSegments: 104,
    grassCount: 4200,
    grassRadius: 24,
    heatherCount: 650,
    usePostProcessing: false,
    useBloom: false,
    mistCount: 10,
    smokeCount: 10,
  },
  medium: {
    name: "medium",
    label: "Medium",
    maxDpr: 1.35,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    terrainSegments: 144,
    grassCount: 8500,
    grassRadius: 34,
    heatherCount: 1300,
    usePostProcessing: true,
    useBloom: false,
    mistCount: 16,
    smokeCount: 16,
  },
  high: {
    name: "high",
    label: "High",
    maxDpr: 1.75,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    terrainSegments: 184,
    grassCount: 14000,
    grassRadius: 44,
    heatherCount: 2000,
    usePostProcessing: true,
    useBloom: true,
    mistCount: 22,
    smokeCount: 22,
  },
};

export function detectInitialQualityTier(): QualityTierName {
  try {
    const params = new URLSearchParams(window.location.search);
    const forced = params.get("quality");
    if (forced === "low" || forced === "medium" || forced === "high") return forced;
  } catch {
    // ignore
  }
  const isTouch = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 4;
  if (isTouch) {
    return cores >= 6 ? "medium" : "low";
  }
  return cores >= 6 ? "high" : "medium";
}
