export interface AppConfig {
  /** Optional free Cesium ion access token (https://ion.cesium.com) to upgrade to Cesium World Terrain 3D mountains. */
  cesiumIonToken: string;
  /** Optional Google Maps API key (Map Tiles API) to upgrade to Google Photorealistic 3D Tiles. */
  googleMapsApiKey: string;
}

const DEFAULT_CONFIG: AppConfig = {
  cesiumIonToken: "",
  googleMapsApiKey: "",
};

export function getAppConfig(): AppConfig {
  const cfg = { ...DEFAULT_CONFIG };
  try {
    const params = new URLSearchParams(window.location.search);
    const qIon = params.get("cesiumToken") || localStorage.getItem("gr_cesium_ion_token");
    const qGoogle = params.get("googleKey") || localStorage.getItem("gr_google_maps_key");
    if (qIon) cfg.cesiumIonToken = qIon.trim();
    if (qGoogle) cfg.googleMapsApiKey = qGoogle.trim();
  } catch {
    // Ignore storage/URL errors in restricted contexts
  }
  return cfg;
}
