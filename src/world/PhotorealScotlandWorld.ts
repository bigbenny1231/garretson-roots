import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SCOTLAND_NPCS, type ScotlandNpcDef } from "../data/globeData";
import type { WorldDef, WorldNode } from "../data/worlds";

interface NpcRuntime {
  def: ScotlandNpcDef;
  group: THREE.Group;
  mesh: THREE.Mesh;
  video: HTMLVideoElement;
  videoTex: THREE.VideoTexture;
  material: THREE.ShaderMaterial;
  ring: THREE.Mesh;
  labelEl: HTMLButtonElement;
}

interface HotspotRuntime {
  node: WorldNode;
  pos: THREE.Vector3;
  el: HTMLButtonElement;
}

/** Custom GLSL chroma-key + green-despill shader so AI-video NPCs blend naturally into the Highland croft */
const CHROMA_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CHROMA_FRAG = `
  uniform sampler2D uMap;
  uniform sampler2D uFallback;
  uniform float uUseVideo;
  uniform float uHighlight;
  varying vec2 vUv;

  void main() {
    vec4 tex = uUseVideo > 0.5 ? texture2D(uMap, vUv) : texture2D(uFallback, vUv);
    vec3 col = tex.rgb;

    // Chroma-key green dominance metric
    float maxRB = max(col.r, col.b);
    float greenExcess = col.g - maxRB;

    // Smooth alpha cutout for #00FF00 screen (with slightly softer shoulder/hair feather)
    float mask = 1.0 - smoothstep(0.11, 0.27, greenExcess);

    // Extra protection against bright lime fringe
    if (col.g > 0.62 && maxRB < 0.35) mask = 0.0;

    // Despill green bounce light on edges of shawl, hair, coat
    float spill = clamp(greenExcess * 1.45, 0.0, 1.0);
    col.g = mix(col.g, maxRB * 0.98, spill);

    // Match overcast Scottish Highland daylight palette (slightly cool-muted, rich contrast)
    col *= vec3(0.93, 0.92, 0.90);
    col += vec3(0.05, 0.04, 0.02) * uHighlight;

    // Softly feather bottom 2% near boots so feet seat into mossy grass
    float footFade = smoothstep(0.0, 0.025, vUv.y);
    float alpha = mask * footFade;

    if (alpha < 0.06) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function makeSoftCloudTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, "rgba(232, 236, 238, 0.65)");
  g.addColorStop(0.45, "rgba(216, 224, 228, 0.28)");
  g.addColorStop(1, "rgba(210, 220, 225, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, "rgba(6, 10, 8, 0.68)");
  g.addColorStop(0.55, "rgba(6, 10, 8, 0.28)");
  g.addColorStop(1, "rgba(6, 10, 8, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class PhotorealScotlandWorld {
  private container: HTMLElement;
  private overlayLayer: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private rafId = 0;
  private active = false;

  // Camera state (yaw = 0 faces -Z, the stone croft & misty sea loch)
  private camPos = new THREE.Vector3(0, 1.55, 0.4);
  private targetCamPos = new THREE.Vector3(0, 1.55, 0.4);
  private yaw = 0.05;
  private targetYaw = 0.05;
  private pitch = -0.04;
  private targetPitch = -0.04;
  private joyX = 0;
  private joyY = 0;
  private dragActive = false;
  private dragMoved = false;
  private lastPtrX = 0;
  private lastPtrY = 0;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private npcs: NpcRuntime[] = [];
  private hotspots: HotspotRuntime[] = [];
  private smokeSprites: Array<{ sprite: THREE.Sprite; phase: number; baseX: number; baseZ: number }> = [];
  private mistSheets: Array<{ mesh: THREE.Mesh; speed: number; baseYaw: number }> = [];
  private lanternLight: THREE.PointLight | null = null;
  private dustPoints: THREE.Points | null = null;

  // Audio
  private ambientAudio: HTMLAudioElement | null = null;
  private voiceAudio: HTMLAudioElement | null = null;
  private muted = false;

  public onSelectNpc: ((npc: ScotlandNpcDef) => void) | null = null;
  public onSelectNode: ((node: WorldNode) => void) | null = null;
  public onLoaded: (() => void) | null = null;

  constructor(container: HTMLElement, worldDef: WorldDef) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 390, container.clientHeight || 844);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.overlayLayer = document.createElement("div");
    this.overlayLayer.className = "photoreal-overlay-layer";
    container.appendChild(this.overlayLayer);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#263136");
    this.scene.fog = new THREE.FogExp2("#7b888d", 0.011);

    this.camera = new THREE.PerspectiveCamera(
      64,
      (container.clientWidth || 390) / Math.max(1, container.clientHeight || 844),
      0.1,
      120
    );
    this.camera.position.copy(this.camPos);

    // Lighting matching overcast silver-gold Highland dawn
    const hemi = new THREE.HemisphereLight("#c6d4dc", "#3e3b2e", 1.25);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight("#ffe0b2", 1.5);
    sun.position.set(16, 12, -18);
    this.scene.add(sun);

    void this.buildDisplacedPanorama();
    this.buildPolyHavenProps();
    this.buildAtmosphere();
    this.buildNpcs();
    this.buildHotspots(worldDef);
    this.bindInputs();
    window.addEventListener("resize", this.handleResize);
  }

  private async buildDisplacedPanorama() {
    const loader = new THREE.TextureLoader();
    const [colorTex, depthImg] = await Promise.all([
      loader.loadAsync("media/kilmartin_pano_360.jpg"),
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = "media/kilmartin_depth_360.png";
      }),
    ]);

    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    colorTex.wrapS = THREE.RepeatWrapping;
    colorTex.wrapT = THREE.ClampToEdgeWrapping;

    // Sample depth map on offscreen canvas
    const dc = document.createElement("canvas");
    dc.width = depthImg.width;
    dc.height = depthImg.height;
    const dctx = dc.getContext("2d")!;
    dctx.drawImage(depthImg, 0, 0);
    const depthData = dctx.getImageData(0, 0, dc.width, dc.height).data;

    // High-resolution sphere inverted inward & displaced radially by Depth Anything V2 depth map!
    const baseR = 26.0;
    const geo = new THREE.SphereGeometry(baseR, 160, 80);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;

    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      const px = Math.min(dc.width - 1, Math.max(0, Math.floor(u * (dc.width - 1))));
      const py = Math.min(dc.height - 1, Math.max(0, Math.floor((1 - v) * (dc.height - 1))));
      const d = depthData[(py * dc.width + px) * 4] / 255.0;

      // Smooth displacement: closer croft/dyke/foreground moves inward up to ~14m for authentic 3D parallax
      const smoothD = Math.pow(Math.max(0, Math.min(1, d)), 1.15);
      const r = baseR - smoothD * 14.2;

      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const len = Math.hypot(x, y, z) || 1;
      // Flip X so texture reads naturally from inside the sphere
      pos.setXYZ(i, -(x / len) * r, (y / len) * r, (z / len) * r);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      map: colorTex,
      side: THREE.DoubleSide,
      fog: false,
    });
    const dome = new THREE.Mesh(geo, mat);
    // Align front 180° (stone croft + misty sea loch) directly toward -Z (yaw = 0)
    dome.rotation.y = Math.PI * 0.5 + 0.42;
    this.scene.add(dome);

    if (this.onLoaded) this.onLoaded();
  }

  private buildPolyHavenProps() {
    const gltf = new GLTFLoader();
    const shadowTex = makeShadowTexture();

    const addGroundShadow = (x: number, z: number, sx: number, sz: number) => {
      const sm = new THREE.Mesh(
        new THREE.PlaneGeometry(sx, sz),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
      );
      sm.rotation.x = -Math.PI / 2;
      sm.position.set(x, 0.02, z);
      this.scene.add(sm);
    };

    // Real CC0 photogrammetry boulder near foreground heather edge
    gltf.load("media/props/boulder_01/boulder_01_1k.gltf", (res) => {
      const b1 = res.scene;
      b1.scale.setScalar(0.85);
      b1.position.set(-4.6, -0.05, -2.9);
      b1.rotation.y = 0.9;
      this.scene.add(b1);
      addGroundShadow(-4.6, -2.9, 2.2, 1.9);

      const b2 = res.scene.clone();
      b2.scale.set(0.6, 0.45, 0.65);
      b2.position.set(4.5, -0.08, -2.4);
      b2.rotation.y = 2.4;
      this.scene.add(b2);
      addGroundShadow(4.5, -2.4, 1.6, 1.4);
    });

    // Real CC0 period iron lantern resting cleanly atop the left foreground mossy boulder
    gltf.load("media/props/Lantern_01/Lantern_01_1k.gltf", (res) => {
      const lantern = res.scene;
      lantern.scale.setScalar(1.15);
      lantern.position.set(-4.45, 0.52, -2.9);
      this.scene.add(lantern);

      this.lanternLight = new THREE.PointLight("#ffb35c", 2.6, 7.5, 1.6);
      this.lanternLight.position.set(-4.45, 0.85, -2.9);
      this.scene.add(this.lanternLight);
    });
  }

  private buildAtmosphere() {
    const cloudTex = makeSoftCloudTexture();

    // 1. Rising peat smoke plumes drifting gently up from the stone croft chimney direction
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cloudTex,
        color: new THREE.Color("#dde2e4"),
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const baseX = -5.6 + (Math.random() - 0.5) * 0.4;
      const baseZ = -11.5 + (Math.random() - 0.5) * 0.4;
      sp.position.set(baseX, 4.4, baseZ);
      this.scene.add(sp);
      this.smokeSprites.push({ sprite: sp, phase: i / 14, baseX, baseZ });
    }

    // 2. Drifting translucent Highland mist banks across the sea loch & valley seams
    const mistAngles = [-0.45, 0.38, 1.52, -1.56, 2.75];
    for (let i = 0; i < mistAngles.length; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: cloudTex,
        color: new THREE.Color("#d0dae0"),
        transparent: true,
        opacity: i === 2 || i === 3 ? 0.34 : 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 4.8), mat);
      const ang = mistAngles[i];
      const rad = 14.5;
      mesh.position.set(Math.sin(ang) * rad, 1.6 + (i % 2) * 0.9, -Math.cos(ang) * rad);
      mesh.lookAt(0, 1.6, 0);
      this.scene.add(mesh);
      this.mistSheets.push({ mesh, speed: 0.012 + (i % 3) * 0.004, baseYaw: ang });
    }

    // 3. Wind-blown Highland mist motes catching the dawn light
    const count = 90;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 14;
      arr[i * 3 + 1] = 0.4 + Math.random() * 4.0;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 14;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const pMat = new THREE.PointsMaterial({
      map: cloudTex,
      color: "#f0e5cf",
      size: 0.14,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(pGeo, pMat);
    this.scene.add(this.dustPoints);
  }

  private buildNpcs() {
    const texLoader = new THREE.TextureLoader();
    const shadowTex = makeShadowTexture();

    for (const def of SCOTLAND_NPCS) {
      const group = new THREE.Group();
      group.position.set(def.position[0], def.position[1], def.position[2]);

      const fallbackTex = texLoader.load(def.posterUrl);
      fallbackTex.colorSpace = THREE.SRGBColorSpace;

      const video = document.createElement("video");
      video.src = def.videoUrl;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = "anonymous";
      video.preload = "auto";

      const videoTex = new THREE.VideoTexture(video);
      videoTex.colorSpace = THREE.SRGBColorSpace;
      videoTex.minFilter = THREE.LinearFilter;
      videoTex.magFilter = THREE.LinearFilter;

      const mat = new THREE.ShaderMaterial({
        vertexShader: CHROMA_VERT,
        fragmentShader: CHROMA_FRAG,
        uniforms: {
          uMap: { value: videoTex },
          uFallback: { value: fallbackTex },
          uUseVideo: { value: 0.0 },
          uHighlight: { value: 0.0 },
        },
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
      });

      video.addEventListener("playing", () => {
        mat.uniforms.uUseVideo.value = 1.0;
      });
      void video.play().catch(() => {
        // Mobile browsers start video on first tap; fallback poster stays visible seamlessly
      });

      // 9:16 portrait aspect ratio plane standing on ground
      const h = def.height;
      const w = h * (9 / 16);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      plane.position.y = h * 0.5;
      plane.userData.npcId = def.id;
      group.add(plane);

      // Soft contact shadow grounding boots into the heather
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.72),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.72 })
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.02;
      group.add(shadow);

      // Subtle glowing gold interactive ring on ground
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.46, 0.53, 36),
        new THREE.MeshBasicMaterial({
          color: "#f2ca6b",
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      group.add(ring);

      this.scene.add(group);

      // Crisp HTML floating nameplate above the NPC
      const labelEl = document.createElement("button");
      labelEl.className = "npc-float-tag";
      labelEl.innerHTML = `<span class="npc-dot"></span><strong>${def.name}</strong><small>Tap to speak</small>`;
      labelEl.addEventListener("click", (e) => {
        e.stopPropagation();
        this.activateNpc(def);
      });
      this.overlayLayer.appendChild(labelEl);

      this.npcs.push({ def, group, mesh: plane, video, videoTex, material: mat, ring, labelEl });
    }
  }

  private buildHotspots(worldDef: WorldDef) {
    // Map v1 Scotland records, cinema, and brick wall cleanly around the 360° courtyard
    const positions: Record<string, THREE.Vector3> = {
      "sc-rec-1": new THREE.Vector3(-4.6, 2.35, -6.2),
      "sc-rec-2": new THREE.Vector3(4.6, 1.5, -5.8),
      "sc-vid-1": new THREE.Vector3(0.1, 1.85, -7.2),
      "sc-wall-1": new THREE.Vector3(-2.6, 1.6, 5.4),
    };

    for (const node of worldDef.nodes) {
      const pos = positions[node.id];
      if (!pos) continue;
      const icons: Record<WorldNode["kind"], string> = {
        record: "📜",
        ancestor: "👤",
        cinema: "🎬",
        brickwall: "🧱",
      };
      const el = document.createElement("button");
      el.className = `world-hotspot-pill kind-${node.kind}`;
      el.innerHTML = `<span>${icons[node.kind]}</span><span>${node.title}</span>`;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        if (this.onSelectNode) this.onSelectNode(node);
      });
      this.overlayLayer.appendChild(el);
      this.hotspots.push({ node, pos, el });
    }
  }

  public activateNpc(def: ScotlandNpcDef) {
    this.ensureMediaUnlocked();
    // Smoothly turn camera to frame the NPC cinematically
    const dx = def.position[0] - this.camPos.x;
    const dz = def.position[2] - this.camPos.z;
    this.targetYaw = Math.atan2(-dx, -dz);
    this.targetPitch = -0.18;

    // Highlight active NPC
    for (const n of this.npcs) {
      n.material.uniforms.uHighlight.value = n.def.id === def.id ? 1.0 : 0.0;
    }

    this.playVoice(def.voiceUrl);
    if (this.onSelectNpc) this.onSelectNpc(def);
  }

  public focusView(preset: "croft" | "dyke" | "glen" | "loch") {
    this.ensureMediaUnlocked();
    if (preset === "croft") {
      this.targetYaw = 0.34;
      this.targetPitch = -0.02;
      this.targetCamPos.set(-0.6, 1.55, 0.2);
    } else if (preset === "dyke") {
      this.targetYaw = -0.44;
      this.targetPitch = -0.04;
      this.targetCamPos.set(0.7, 1.55, 0.1);
    } else if (preset === "glen") {
      this.targetYaw = Math.PI - 0.08;
      this.targetPitch = -0.02;
      this.targetCamPos.set(0.1, 1.55, -0.3);
    } else {
      this.targetYaw = -0.14;
      this.targetPitch = -0.05;
      this.targetCamPos.set(0.2, 1.58, -0.8);
    }
  }

  public setJoystick(x: number, y: number) {
    this.joyX = x;
    this.joyY = y;
  }

  public ensureMediaUnlocked() {
    for (const n of this.npcs) {
      if (n.video.paused) void n.video.play().catch(() => {});
    }
    if (!this.ambientAudio) {
      this.ambientAudio = new Audio("media/kilmartin_ambient.mp3");
      this.ambientAudio.loop = true;
      this.ambientAudio.volume = this.muted ? 0 : 0.32;
      void this.ambientAudio.play().catch(() => {});
    } else if (this.ambientAudio.paused && !this.muted) {
      void this.ambientAudio.play().catch(() => {});
    }
  }

  public playVoice(url: string) {
    this.stopVoice();
    if (this.muted) return;
    this.voiceAudio = new Audio(url);
    this.voiceAudio.volume = 0.92;
    if (this.ambientAudio) this.ambientAudio.volume = 0.12;
    this.voiceAudio.addEventListener("ended", () => {
      if (this.ambientAudio && !this.muted) this.ambientAudio.volume = 0.32;
    });
    void this.voiceAudio.play().catch(() => {});
  }

  public stopVoice() {
    if (this.voiceAudio) {
      this.voiceAudio.pause();
      this.voiceAudio = null;
    }
    if (this.ambientAudio && !this.muted) this.ambientAudio.volume = 0.32;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ambientAudio) this.ambientAudio.volume = this.muted ? 0 : 0.32;
    if (this.muted) this.stopVoice();
    return this.muted;
  }

  public setVisible(visible: boolean) {
    this.active = visible;
    this.container.style.display = visible ? "block" : "none";
    if (visible) {
      this.handleResize();
      this.clock.getDelta();
      if (!this.rafId) this.loop();
    } else {
      this.stopVoice();
      if (this.ambientAudio) this.ambientAudio.pause();
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }
  }

  private bindInputs() {
    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      this.ensureMediaUnlocked();
      this.dragActive = true;
      this.dragMoved = false;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      if (!this.dragActive || !this.active) return;
      const dx = e.clientX - this.lastPtrX;
      const dy = e.clientY - this.lastPtrY;
      if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
      this.targetYaw += dx * 0.0046;
      this.targetPitch = Math.max(-0.34, Math.min(0.38, this.targetPitch + dy * 0.0036));
    });

    window.addEventListener("pointerup", (e) => {
      if (!this.dragActive) return;
      this.dragActive = false;
      if (!this.dragMoved && this.active) {
        this.handleTap(e.clientX, e.clientY);
      }
    });
  }

  private handleTap(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const npcMeshes = this.npcs.map((n) => n.mesh);
    const hits = this.raycaster.intersectObjects(npcMeshes, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.npcId;
      const found = this.npcs.find((n) => n.def.id === id);
      if (found) {
        this.activateNpc(found.def);
        return;
      }
    }

    // Tap lower ground area to walk smoothly a step forward in the look direction
    if (this.pointer.y < -0.15) {
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const nx = this.targetCamPos.x + fwdX * 1.1;
      const nz = this.targetCamPos.z + fwdZ * 1.1;
      const dist = Math.hypot(nx, nz);
      if (dist < 2.9) {
        this.targetCamPos.x = nx;
        this.targetCamPos.z = nz;
      }
    }
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private loop = () => {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    // Joystick walk within parallax-safe courtyard radius (2.9m)
    if (Math.hypot(this.joyX, this.joyY) > 0.08) {
      const speed = 2.1 * dt;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const nx = this.targetCamPos.x + (fwdX * -this.joyY + rightX * this.joyX) * speed;
      const nz = this.targetCamPos.z + (fwdZ * -this.joyY + rightZ * this.joyX) * speed;
      const r = Math.hypot(nx, nz);
      if (r < 2.9) {
        this.targetCamPos.x = nx;
        this.targetCamPos.z = nz;
      }
    }

    // Smooth camera interpolation + gentle Highland breathing motion
    const damp = 1 - Math.exp(-7.5 * dt);
    // Shortest-angle yaw interpolation
    let dYaw = this.targetYaw - this.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.yaw += dYaw * damp;
    this.pitch += (this.targetPitch - this.pitch) * damp;
    this.camPos.lerp(this.targetCamPos, damp);

    const breathe = Math.sin(t * 1.4) * 0.014;
    this.camera.position.set(this.camPos.x, this.camPos.y + breathe, this.camPos.z);
    this.camera.rotation.order = "YXZ";
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Animate chimney peat smoke
    for (const s of this.smokeSprites) {
      const p = (s.phase + t * 0.09) % 1;
      s.sprite.position.set(
        s.baseX + p * 1.8 + Math.sin(t * 0.9 + p * 5) * 0.25,
        4.4 + p * 4.2,
        s.baseZ + p * 0.6
      );
      const sc = 0.8 + p * 2.5;
      s.sprite.scale.set(sc, sc * 0.85, 1);
      (s.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(p * Math.PI) * 0.34;
    }

    // Animate drifting Highland mist sheets
    for (const m of this.mistSheets) {
      const ang = m.baseYaw + Math.sin(t * m.speed) * 0.12;
      const rad = 14.5;
      m.mesh.position.x = Math.sin(ang) * rad;
      m.mesh.position.z = -Math.cos(ang) * rad;
      m.mesh.lookAt(0, m.mesh.position.y, 0);
    }

    // Flicker iron lantern light
    if (this.lanternLight) {
      this.lanternLight.intensity = 2.2 + Math.sin(t * 7.3) * 0.22 + Math.cos(t * 13.1) * 0.12;
    }

    // Gently drift mist motes
    if (this.dustPoints) {
      this.dustPoints.rotation.y = t * 0.025;
    }

    // Billboard NPCs toward camera & project floating HTML tags
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const proj = new THREE.Vector3();

    for (const n of this.npcs) {
      n.mesh.lookAt(this.camera.position.x, n.def.height * 0.5, this.camera.position.z);
      const pulse = 1 + Math.sin(t * 2.4) * 0.05;
      n.ring.scale.set(pulse, pulse, 1);

      proj.set(n.def.position[0], n.def.height + 0.22, n.def.position[2]);
      proj.project(this.camera);
      const inFront = proj.z < 1 && proj.x > -0.95 && proj.x < 0.95 && proj.y > -0.95 && proj.y < 0.95;
      if (inFront) {
        n.labelEl.style.display = "flex";
        n.labelEl.style.transform = `translate(-50%, -100%) translate(${(proj.x * 0.5 + 0.5) * w}px, ${(-proj.y * 0.5 + 0.5) * h}px)`;
      } else {
        n.labelEl.style.display = "none";
      }
    }

    for (const hs of this.hotspots) {
      proj.copy(hs.pos).project(this.camera);
      const inFront = proj.z < 1 && proj.x > -0.92 && proj.x < 0.92 && proj.y > -0.88 && proj.y < 0.88;
      if (inFront) {
        hs.el.style.display = "flex";
        hs.el.style.transform = `translate(-50%, -50%) translate(${(proj.x * 0.5 + 0.5) * w}px, ${(-proj.y * 0.5 + 0.5) * h}px)`;
      } else {
        hs.el.style.display = "none";
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public destroy() {
    this.setVisible(false);
    window.removeEventListener("resize", this.handleResize);
    this.renderer.dispose();
  }
}
