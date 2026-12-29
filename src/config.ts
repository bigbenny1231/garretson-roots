export interface AppConfig {
  /** Optional free Cesium ion access token (https://ion.cesium.com) to upgrade to Cesium World Terrain 3D mountains. */
  cesiumIonToken: string;
  /** Optional Google Maps API key (Map Tiles API) to upgrade to Google Photorealistic 3D Tiles. */
  googleMapsApiKey: string;
  /** Optional future fal.ai photoreal upgrade hook (Hunyuan World Gaussian splats via Spark + Hunyuan3D GLB props). No paid API is called unless configured. */
  falPhotoreal: {
    enabled: boolean;
    splatUrl: string;
    propManifestUrl: string;
  };
}

const DEFAULT_CONFIG: AppConfig = {
  cesiumIonToken: "",
  googleMapsApiKey: "",
  falPhotoreal: {
    enabled: false,
    splatUrl: "",
    propManifestUrl: "",
  },
};

export function getAppConfig(): AppConfig {
  const cfg: AppConfig = {
    ...DEFAULT_CONFIG,
    falPhotoreal: { ...DEFAULT_CONFIG.falPhotoreal },
  };
  try {
    const params = new URLSearchParams(window.location.search);
    const qIon = params.get("cesiumToken") || localStorage.getItem("gr_cesium_ion_token");
    const qGoogle = params.get("googleKey") || localStorage.getItem("gr_google_maps_key");
    const qFalSplat = params.get("falSplat") || localStorage.getItem("gr_fal_splat_url");
    const qFalProps = params.get("falProps") || localStorage.getItem("gr_fal_props_url");
    const qFalOn = params.get("falPhotoreal") === "1" || localStorage.getItem("gr_fal_photoreal") === "1";
    if (qIon) cfg.cesiumIonToken = qIon.trim();
    if (qGoogle) cfg.googleMapsApiKey = qGoogle.trim();
    if (qFalSplat) cfg.falPhotoreal.splatUrl = qFalSplat.trim();
    if (qFalProps) cfg.falPhotoreal.propManifestUrl = qFalProps.trim();
    if (qFalOn && (cfg.falPhotoreal.splatUrl || cfg.falPhotoreal.propManifestUrl)) {
      cfg.falPhotoreal.enabled = true;
    }
  } catch {
    // Ignore storage/URL errors in restricted contexts
  }
  return cfg;
}
