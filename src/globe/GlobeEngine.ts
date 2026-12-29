import * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { getAppConfig } from "../config";
import { ALL_GLOBE_EVENTS, MIGRATION_ARCS, type GlobeEvent } from "../data/globeData";

function makePinCanvas(kind: GlobeEvent["kind"], active: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext("2d")!;
  const cx = 48;
  const cy = 48;

  const palette: Record<GlobeEvent["kind"], { core: string; glow: string; ring: string }> = {
    "world-photoreal": { core: "#ffd875", glow: "rgba(244, 198, 92, 0.72)", ring: "#fff5d1" },
    "world-v1": { core: "#5fe0a8", glow: "rgba(77, 212, 152, 0.58)", ring: "#d9ffef" },
    story: { core: "#f59d56", glow: "rgba(245, 157, 86, 0.58)", ring: "#ffe6cf" },
    event: { core: "#7bc8f6", glow: "rgba(123, 200, 246, 0.52)", ring: "#dff3ff" },
    cluster: { core: "#d8b382", glow: "rgba(216, 179, 130, 0.45)", ring: "#f5e6d1" },
  };
  const p = palette[kind];

  const rOuter = active ? 42 : 30;
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rOuter);
  grad.addColorStop(0, p.glow);
  grad.addColorStop(0.55, p.glow.replace(/0\.\d+\)/, "0.22)"));
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.fill();

  if (kind === "world-photoreal" || active) {
    ctx.strokeStyle = p.ring;
    ctx.lineWidth = kind === "world-photoreal" ? 3 : 2;
    ctx.beginPath();
    ctx.arc(cx, cy, kind === "world-photoreal" ? 21 : 16, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = p.core;
  ctx.beginPath();
  ctx.arc(cx, cy, kind === "world-photoreal" ? 13 : 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx - 3, cy - 3, kind === "world-photoreal" ? 4.2 : 3.2, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

export class GlobeEngine {
  private container: HTMLElement;
  private viewer: Cesium.Viewer;
  private eventEntities = new Map<string, { entity: Cesium.Entity; ev: GlobeEvent }>();
  private arcEntities = new Map<string, { entity: Cesium.Entity; yearStart: number; yearEnd: number }>();
  private pinCache = new Map<string, HTMLCanvasElement>();
  private historicalLayer: Cesium.ImageryLayer | null = null;
  private historicalOn = false;
  private currentYear = 1841;
  private clickHandler: Cesium.ScreenSpaceEventHandler;

  public onSelectEvent: ((ev: GlobeEvent) => void) | null = null;
  public onYearStats: ((stats: { activeCount: number; arcCount: number }) => void) | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const cfg = getAppConfig();
    Cesium.Ion.defaultAccessToken = cfg.cesiumIonToken || "";

    this.viewer = new Cesium.Viewer(container, {
      animation: false,
      baseLayerPicker: false,
      fullscreenButton: false,
      vrButton: false,
      geocoder: false,
      homeButton: false,
      infoBox: false,
      sceneModePicker: false,
      selectionIndicator: false,
      timeline: false,
      navigationHelpButton: false,
      creditContainer: document.createElement("div"),
      baseLayer: false,
      skyBox: false,
      skyAtmosphere: new Cesium.SkyAtmosphere(),
      requestRenderMode: false,
      msaaSamples: 2,
    });

    const scene = this.viewer.scene;
    scene.globe.enableLighting = false;
    scene.globe.baseColor = Cesium.Color.fromCssColorString("#0b1622");
    if (scene.skyAtmosphere) {
      scene.skyAtmosphere.brightnessShift = 0.08;
      scene.skyAtmosphere.saturationShift = 0.1;
    }
    scene.backgroundColor = Cesium.Color.fromCssColorString("#05090e");
    scene.screenSpaceCameraController.minimumZoomDistance = 1200;
    scene.screenSpaceCameraController.maximumZoomDistance = 26_000_000;

    // Load best imagery & optional terrain/3D tiles
    void this.initLayers(cfg.cesiumIonToken, cfg.googleMapsApiKey);

    this.buildMarkers();
    this.buildArcs();
    this.setYear(this.currentYear);
    this.resetView(false);

    // Tap / Click handler
    this.clickHandler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
    this.clickHandler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = scene.pick(movement.position);
      if (Cesium.defined(picked) && picked.id instanceof Cesium.Entity) {
        const hit = this.eventEntities.get(picked.id.id);
        if (hit && this.onSelectEvent) {
          this.onSelectEvent(hit.ev);
        }
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  }

  private async initLayers(ionToken: string, googleKey: string) {
    try {
      // Primary token-free high-res satellite Earth: ArcGIS World Imagery
      const arcgis = new Cesium.UrlTemplateImageryProvider({
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        maximumLevel: 18,
      });
      this.viewer.imageryLayers.addImageryProvider(arcgis);

      // Optional 1800s historical shaded-relief / parchment overlay (starts hidden)
      const historic = new Cesium.UrlTemplateImageryProvider({
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}",
        maximumLevel: 8,
      });
      this.historicalLayer = this.viewer.imageryLayers.addImageryProvider(historic);
      this.historicalLayer.alpha = 0.0;
      this.historicalLayer.saturation = 0.35;
      this.historicalLayer.brightness = 0.88;
      this.historicalLayer.contrast = 1.12;
      this.historicalLayer.hue = -0.08;
      this.historicalLayer.show = false;
    } catch (err) {
      // Fallback to OpenStreetMap if ArcGIS is unreachable
      try {
        this.viewer.imageryLayers.addImageryProvider(
          new Cesium.OpenStreetMapImageryProvider({ url: "https://tile.openstreetmap.org/" })
        );
      } catch {
        console.warn("Imagery fallback failed", err);
      }
    }

    // Optional Cesium World Terrain if user provides a free Cesium ion token
    if (ionToken) {
      try {
        const terrain = await Cesium.createWorldTerrainAsync();
        this.viewer.terrainProvider = terrain;
      } catch (e) {
        console.warn("Cesium World Terrain unavailable:", e);
      }
    }

    // Optional Google Photorealistic 3D Tiles if user provides a Google Maps API key
    if (googleKey) {
      try {
        const tileset = await Cesium.Cesium3DTileset.fromUrl(
          `https://tile.googleapis.com/v1/3dtiles/root.json?key=${encodeURIComponent(googleKey)}`
        );
        this.viewer.scene.primitives.add(tileset);
      } catch (e) {
        console.warn("Google 3D Tiles unavailable:", e);
      }
    }
  }

  private getPin(kind: GlobeEvent["kind"], active: boolean): HTMLCanvasElement {
    const k = `${kind}-${active ? 1 : 0}`;
    let u = this.pinCache.get(k);
    if (!u) {
      u = makePinCanvas(kind, active);
      this.pinCache.set(k, u);
    }
    return u;
  }

  private buildMarkers() {
    for (const ev of ALL_GLOBE_EVENTS) {
      const isPhotoreal = ev.kind === "world-photoreal";
      const entity = this.viewer.entities.add({
        id: ev.id,
        position: Cesium.Cartesian3.fromDegrees(ev.lon, ev.lat, isPhotoreal ? 18000 : 8000),
        billboard: {
          image: this.getPin(ev.kind, true),
          width: isPhotoreal ? 54 : 38,
          height: isPhotoreal ? 54 : 38,
          verticalOrigin: Cesium.VerticalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: isPhotoreal ? "★ Kilmartin, Scotland" : ev.title,
          font: isPhotoreal ? "700 13px system-ui, sans-serif" : "600 11px system-ui, sans-serif",
          fillColor: isPhotoreal
            ? Cesium.Color.fromCssColorString("#ffe29a")
            : Cesium.Color.fromCssColorString("#eef3f0"),
          outlineColor: Cesium.Color.fromCssColorString("#071116"),
          outlineWidth: 4,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: Cesium.VerticalOrigin.TOP,
          pixelOffset: new Cesium.Cartesian2(0, isPhotoreal ? 24 : 18),
          showBackground: true,
          backgroundColor: Cesium.Color.fromCssColorString("rgba(10, 18, 22, 0.72)"),
          backgroundPadding: new Cesium.Cartesian2(7, 4),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, isPhotoreal ? 30_000_000 : ev.kind === "world-v1" ? 9_500_000 : 4_800_000),
        },
      });
      this.eventEntities.set(ev.id, { entity, ev });
    }
  }

  private buildArcs() {
    for (const arc of MIGRATION_ARCS) {
      const pts: Cesium.Cartesian3[] = [];
      const steps = 36;
      const distDeg = Math.hypot(arc.toLat - arc.fromLat, arc.toLon - arc.fromLon);
      const peakH = Math.min(1_250_000, Math.max(140_000, distDeg * 16_000));

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const lat = arc.fromLat + (arc.toLat - arc.fromLat) * t;
        const lon = arc.fromLon + (arc.toLon - arc.fromLon) * t;
        const h = Math.sin(Math.PI * t) * peakH;
        pts.push(Cesium.Cartesian3.fromDegrees(lon, lat, h));
      }

      const entity = this.viewer.entities.add({
        id: arc.id,
        polyline: {
          positions: pts,
          width: 4,
          material: new Cesium.PolylineGlowMaterialProperty({
            glowPower: 0.35,
            taperPower: 0.85,
            color: Cesium.Color.fromCssColorString(arc.color),
          }),
        },
      });
      this.arcEntities.set(arc.id, { entity, yearStart: arc.yearStart, yearEnd: arc.yearEnd });
    }
  }

  public setYear(year: number) {
    this.currentYear = year;
    let activeCount = 0;
    let arcCount = 0;

    for (const { entity, ev } of this.eventEntities.values()) {
      const active = year >= ev.year - 6 && year <= ev.yearEnd + 8;
      const isPhotoreal = ev.kind === "world-photoreal";
      // Keep the flagship Scotland world & major worlds gently visible even outside their exact peak, dimmed when inactive
      const visible = active || isPhotoreal || ev.kind === "world-v1";
      entity.show = visible;
      if (active) activeCount++;

      if (entity.billboard) {
        entity.billboard.image = new Cesium.ConstantProperty(this.getPin(ev.kind, active));
        entity.billboard.scale = new Cesium.ConstantProperty(active ? 1.08 : 0.72);
        entity.billboard.color = new Cesium.ConstantProperty(
          active ? Cesium.Color.WHITE : Cesium.Color.WHITE.withAlpha(0.55)
        );
      }
      if (entity.label) {
        entity.label.show = new Cesium.ConstantProperty(active || isPhotoreal);
      }
    }

    for (const { entity, yearStart, yearEnd } of this.arcEntities.values()) {
      const showArc = year >= yearStart - 3 && year <= yearEnd + 10;
      entity.show = showArc;
      if (showArc) arcCount++;
    }

    if (this.onYearStats) this.onYearStats({ activeCount, arcCount });
  }

  public toggleHistoricalOverlay(): boolean {
    this.historicalOn = !this.historicalOn;
    if (this.historicalLayer) {
      this.historicalLayer.show = this.historicalOn;
      this.historicalLayer.alpha = this.historicalOn ? 0.68 : 0.0;
    }
    return this.historicalOn;
  }

  public resetView(animate = true) {
    // Frame the North Atlantic connecting Scotland (Argyll) and North America (Ontario / NY / IL / MI)
    const dest = Cesium.Cartesian3.fromDegrees(-41.0, 46.5, 11_200_000);
    const orientation = {
      heading: Cesium.Math.toRadians(0),
      pitch: Cesium.Math.toRadians(-86),
      roll: 0,
    };
    if (animate) {
      this.viewer.camera.flyTo({ destination: dest, orientation, duration: 1.5 });
    } else {
      this.viewer.camera.setView({ destination: dest, orientation });
    }
  }

  public focusRegion(lat: number, lon: number, height = 3_600_000) {
    this.viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, height),
      orientation: {
        heading: Cesium.Math.toRadians(0),
        pitch: Cesium.Math.toRadians(-72),
        roll: 0,
      },
      duration: 1.35,
    });
  }

  public flyDownToWorld(lat: number, lon: number, onComplete: () => void) {
    // Dramatic 2-stage cinematic dive: swoop down to low altitude looking across the loch/valley
    this.viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat - 0.025, 3200),
      orientation: {
        heading: Cesium.Math.toRadians(8),
        pitch: Cesium.Math.toRadians(-26),
        roll: 0,
      },
      duration: 2.2,
      easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
      complete: onComplete,
      cancel: onComplete,
    });
  }

  public setVisible(visible: boolean) {
    this.container.style.display = visible ? "block" : "none";
    this.viewer.useDefaultRenderLoop = visible;
    if (visible) {
      this.viewer.resize();
    }
  }

  public destroy() {
    this.clickHandler.destroy();
    this.viewer.destroy();
  }
}
