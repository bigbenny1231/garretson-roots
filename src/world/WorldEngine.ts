import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { WorldDef, WorldNode } from "../data/worlds";
import {
  createClapboardTexture,
  createHeadstoneTexture,
  createLogTexture,
  createSkyDomeTexture,
  createStoneTexture,
  createTerrainTexture,
  createThatchOrRoofTexture,
  createSmokePuffTexture,
  createVistaAlphaMap,
} from "./textures";

interface MarkerEntry {
  node: WorldNode;
  group: THREE.Group;
  ring: THREE.Mesh;
  orb: THREE.Mesh;
  baseY: number;
}

export class WorldEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private worldGroup: THREE.Group;
  private currentWorld: WorldDef | null = null;
  private markers: MarkerEntry[] = [];
  private examinedIds = new Set<string>();

  // Player / Explorer state
  private playerPos = new THREE.Vector3(0, 0, 14);
  private targetPos: THREE.Vector3 | null = null;
  private yaw = 0; // radians, 0 looks toward -Z
  private pitch = -0.18;
  private targetYaw = 0;
  private targetPitch = -0.18;
  private cameraMode: "first" | "third" = "first";
  private joyX = 0;
  private joyY = 0;
  private keys = new Set<string>();

  // Animations
  private clock = new THREE.Clock();
  private smokeParticles: THREE.Points | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private boatGroup: THREE.Group | null = null;
  private targetRing: THREE.Mesh;
  private groundMesh: THREE.Mesh | null = null;

  // Input / Raycast
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private isDragging = false;
  private activePointerId: number | null = null;
  private lastDrag = { x: 0, y: 0 };
  private nearestNode: WorldNode | null = null;

  // Callbacks
  public onSelectNode: (node: WorldNode) => void = () => {};
  public onProximityChange: (node: WorldNode | null) => void = () => {};

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, container.clientWidth / container.clientHeight, 0.2, 220);
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    // Tap-to-move destination ring
    const ringGeo = new THREE.RingGeometry(0.45, 0.65, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.targetRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xf4c96b, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    this.bindEvents();
    this.animate();
  }

  public setExaminedIds(ids: Set<string>) {
    this.examinedIds = new Set(ids);
    for (const m of this.markers) {
      if (m.node.kind === "record") {
        const mat = m.orb.material as THREE.MeshStandardMaterial;
        const done = this.examinedIds.has(m.node.id);
        mat.color.setHex(done ? 0x5ad69c : 0xf6c963);
        mat.emissive.setHex(done ? 0x1d7a52 : 0xa36d12);
      }
    }
  }

  public setJoystick(x: number, y: number) {
    this.joyX = x;
    this.joyY = y;
    if (Math.abs(x) > 0.05 || Math.abs(y) > 0.05) {
      this.targetPos = null;
      this.targetRing.visible = false;
    }
  }

  public focusNode(node: WorldNode) {
    const dx = node.x - this.playerPos.x;
    const dz = node.z - this.playerPos.z;
    this.yaw = this.targetYaw = Math.atan2(-dx, -dz);
  }

  public loadWorld(world: WorldDef) {
    this.currentWorld = world;
    this.clearWorld();

    this.scene.fog = new THREE.FogExp2(world.fogColor, world.fogDensity);
    this.scene.background = new THREE.Color(world.fogColor);

    // Sky dome
    const skyTex = createSkyDomeTexture(world.skyTop, world.skyHorizon);
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(120, 28, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    this.worldGroup.add(sky);

    // Curved photorealistic horizon vista using generated period scene
    const loader = new THREE.TextureLoader();
    loader.load(world.backdropImage, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const vistaGeo = new THREE.CylinderGeometry(62, 62, 24, 40, 1, true, Math.PI * 0.65, Math.PI * 0.7);
      const vistaMat = new THREE.MeshBasicMaterial({
        map: tex,
        alphaMap: createVistaAlphaMap(),
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        fog: true,
      });
      const vista = new THREE.Mesh(vistaGeo, vistaMat);
      vista.position.y = 8.5;
      this.worldGroup.add(vista);
    });

    // Lighting
    const hemi = new THREE.HemisphereLight(world.skyHorizon, world.ambientColor, 0.85);
    this.worldGroup.add(hemi);

    const sun = new THREE.DirectionalLight(world.sunColor, world.sunIntensity);
    sun.position.set(...world.sunPos);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 95;
    sun.shadow.camera.left = -32;
    sun.shadow.camera.right = 32;
    sun.shadow.camera.top = 32;
    sun.shadow.camera.bottom = -32;
    sun.shadow.bias = -0.0005;
    this.worldGroup.add(sun);

    // Sculpted procedural terrain
    const size = 96;
    const segs = 64;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.getTerrainHeight(world.id, x, z));
    }
    geo.computeVertexNormals();

    const terrainTex = createTerrainTexture(world.groundPrimary, world.groundSecondary);
    const groundMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.groundMesh = new THREE.Mesh(geo, groundMat);
    this.groundMesh.receiveShadow = true;
    this.worldGroup.add(this.groundMesh);

    // Dirt footpath ribbon through the clearing
    this.buildFootpath(world.id);

    // World-specific 3D period architecture & nature
    if (world.id === "scotland") this.buildScotland();
    else if (world.id === "ontario") this.buildOntario();
    else if (world.id === "golconda") this.buildGolconda();
    else if (world.id === "newyork") this.buildNewYork();

    // Interactive 3D markers
    this.markers = [];
    for (const node of world.nodes) {
      this.addMarker(world.id, node);
    }

    // Spawn player
    const [sx, sz] = world.spawn;
    this.playerPos.set(sx, this.getTerrainHeight(world.id, sx, sz), sz);
    this.targetPos = null;
    this.targetRing.visible = false;
    this.yaw = this.targetYaw = 0;
    this.pitch = this.targetPitch = -0.14;
    this.nearestNode = null;
    this.onProximityChange(null);
  }

  private clearWorld() {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
    }
    this.smokeParticles = null;
    this.waterMesh = null;
    this.boatGroup = null;
    this.groundMesh = null;
  }

  private getTerrainHeight(worldId: WorldDef["id"], x: number, z: number): number {
    const distCenter = Math.hypot(x, z);
    const flatMask = Math.min(1, Math.max(0, (distCenter - 13) / 14));
    if (worldId === "scotland") {
      // Loch dips down in the far north (-Z)
      const lochDip = z < -15 ? Math.max(-2.6, (z + 15) * 0.22) : 0;
      const hills = (Math.sin(x * 0.09) * Math.cos(z * 0.08) * 3.8 + Math.sin(x * 0.19 + z * 0.13) * 1.1) * flatMask;
      return hills + lochDip;
    }
    if (worldId === "golconda") {
      // Ohio River channel along the east/northeast (+X, -Z)
      const riverSlope = x > 10 ? Math.max(-2.8, -(x - 10) * 0.25) : 0;
      const hills = (Math.sin(x * 0.08) * Math.cos(z * 0.07) * 2.4) * flatMask;
      return hills + riverSlope;
    }
    // Gentle rolling hills for Ontario & Upstate NY
    return (Math.sin(x * 0.075) * Math.cos(z * 0.075) * 3.2 + Math.cos(x * 0.14 - z * 0.11) * 0.9) * flatMask;
  }

  private buildFootpath(worldId: WorldDef["id"]) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x705f48, roughness: 0.98, transparent: true, opacity: 0.72 });
    const pts: THREE.Vector3[] = [];
    for (let z = -14; z <= 16; z += 1.2) {
      const x = Math.sin(z * 0.16) * 2.1;
      pts.push(new THREE.Vector3(x, this.getTerrainHeight(worldId, x, z) + 0.05, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.95, 6, false), mat);
    tube.scale.set(1, 0.08, 1);
    tube.receiveShadow = true;
    this.worldGroup.add(tube);
  }

  private buildScotland() {
    const stoneMat = new THREE.MeshStandardMaterial({ map: createStoneTexture("#7c7b74", 3, 2), roughness: 0.92 });
    const thatchMat = new THREE.MeshStandardMaterial({ map: createThatchOrRoofTexture("#7d6c45", 4, 3), roughness: 0.95 });

    // Highland stone croft cottage
    const croft = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.7, 4.2), stoneMat);
    walls.position.y = 1.35;
    walls.castShadow = true;
    walls.receiveShadow = true;
    croft.add(walls);

    const roofGeo = new THREE.ConeGeometry(5.3, 2.3, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(1.15, 1, 0.78);
    const roof = new THREE.Mesh(roofGeo, thatchMat);
    roof.position.y = 3.7;
    roof.castShadow = true;
    croft.add(roof);

    // Chimney + warm glowing window + timber door
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.9), stoneMat);
    chimney.position.set(2.4, 4.0, 0);
    chimney.castShadow = true;
    croft.add(chimney);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 1.9, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x3b2819, roughness: 0.9 })
    );
    door.position.set(-0.6, 0.95, 2.12);
    croft.add(door);

    const winMat = new THREE.MeshStandardMaterial({ color: 0xffd27d, emissive: 0xd98a2b, emissiveIntensity: 0.75 });
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, 0.12), winMat);
    win1.position.set(1.4, 1.5, 2.12);
    croft.add(win1);

    croft.position.set(-4, this.getTerrainHeight("scotland", -4, -3), -3);
    croft.rotation.y = 0.22;
    this.worldGroup.add(croft);

    // Peat smoke particles rising from chimney
    this.addSmoke(croft.position.x + 2.3, croft.position.y + 5.2, croft.position.z);

    // Dry-stone dykes (with open gateway in center so croft & loch vista are unobstructed)
    for (let i = 0; i < 6; i++) {
      if (i === 2 || i === 3) continue;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.95, 0.65), stoneMat);
      const wx = -13 + i * 4.5;
      const wz = 9.5 + (i % 2) * 0.35;
      wall.position.set(wx, this.getTerrainHeight("scotland", wx, wz) + 0.45, wz);
      wall.rotation.y = 0.08 * (i % 2 ? 1 : -1);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.worldGroup.add(wall);
    }

    // Kilmartin Standing Stones
    const standPos: [number, number][] = [[10, -2], [12.5, -5.5], [14.8, -1.5], [11.2, 2.5]];
    for (const [sx, sz] of standPos) {
      const h = 2.4 + (Math.abs(sx) % 1.4);
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), stoneMat);
      stone.scale.set(0.7, h / 1.1, 0.45);
      stone.position.set(sx, this.getTerrainHeight("scotland", sx, sz) + h * 0.45, sz);
      stone.castShadow = true;
      this.worldGroup.add(stone);
    }

    // Misty Sea Loch in the north (-Z)
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 42, 24, 12),
      new THREE.MeshStandardMaterial({ color: 0x355061, roughness: 0.22, metalness: 0.55, transparent: true, opacity: 0.9 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -1.1, -36);
    this.worldGroup.add(water);
    this.waterMesh = water;

    // Distant wooden emigrant sailing ship on the loch
    const ship = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 1.3, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x3b2718, roughness: 0.85 })
    );
    ship.add(hull);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 6.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x4c3624 })
    );
    mast.position.y = 3.2;
    ship.add(mast);
    const sail = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 3.6),
      new THREE.MeshStandardMaterial({ color: 0xeae1cf, side: THREE.DoubleSide, roughness: 0.9 })
    );
    sail.position.set(0, 3.6, 0.12);
    ship.add(sail);
    ship.position.set(11, -0.6, -28);
    ship.rotation.y = -0.35;
    this.worldGroup.add(ship);
    this.boatGroup = ship;

    // Scattered Highland boulders & heather tufts
    this.scatterTrees("scotland", 26, true);
  }

  private buildOntario() {
    const logMat = new THREE.MeshStandardMaterial({ map: createLogTexture("#6b4a2f", 3, 2), roughness: 0.88 });
    const shingleMat = new THREE.MeshStandardMaterial({ map: createThatchOrRoofTexture("#4c3e32", 4, 3), roughness: 0.92 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: createStoneTexture("#7c7b74", 2, 2), roughness: 0.92 });

    // Pioneer Log Cabin (Lot 5, Con. 2)
    const cabin = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.1, 5.2), logMat);
    body.position.y = 1.55;
    body.castShadow = true;
    body.receiveShadow = true;
    cabin.add(body);

    const roofGeo = new THREE.ConeGeometry(5.8, 2.4, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(1.1, 1, 0.88);
    const roof = new THREE.Mesh(roofGeo, shingleMat);
    roof.position.y = 4.25;
    roof.castShadow = true;
    cabin.add(roof);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 0.95), stoneMat);
    chimney.position.set(-2.6, 4.4, 0);
    chimney.castShadow = true;
    cabin.add(chimney);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 2.1, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x3b2514 })
    );
    door.position.set(0, 1.05, 2.62);
    cabin.add(door);

    const winMat = new THREE.MeshStandardMaterial({ color: 0xffd78c, emissive: 0xd18626, emissiveIntensity: 0.65 });
    for (const wx of [-1.9, 1.9]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.12), winMat);
      w.position.set(wx, 1.75, 2.62);
      cabin.add(w);
    }

    cabin.position.set(-3, this.getTerrainHeight("ontario", -3, -5), -5);
    cabin.rotation.y = 0.15;
    this.worldGroup.add(cabin);
    this.addSmoke(cabin.position.x - 2.6, cabin.position.y + 5.7, cabin.position.z);

    // Split-rail cedar fence
    const railMat = new THREE.MeshStandardMaterial({ color: 0x7a654b, roughness: 0.92 });
    for (let i = 0; i < 8; i++) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.18), railMat);
      const fx = -14 + i * 3.1;
      const fz = 10.5 + (i % 2 ? 0.6 : -0.6);
      const fy = this.getTerrainHeight("ontario", fx, fz);
      for (const h of [0.45, 0.85, 1.25]) {
        const r = rail.clone();
        r.position.set(fx, fy + h, fz);
        r.rotation.y = i % 2 ? 0.28 : -0.28;
        r.castShadow = true;
        this.worldGroup.add(r);
      }
    }

    // Purcell Cemetery Grove (east side)
    const hs1 = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 1.85, 0.22),
      new THREE.MeshStandardMaterial({
        map: createHeadstoneTexture(["DUGALD McLEAN", "DIED SEP 30, 1877", "NATIVE OF", "KILMARTIN", "ARGYLL, SCOTLAND"]),
        roughness: 0.85,
      })
    );
    hs1.position.set(11, this.getTerrainHeight("ontario", 11, -9) + 0.92, -9);
    hs1.rotation.y = -0.45;
    hs1.castShadow = true;
    this.worldGroup.add(hs1);

    const hs2 = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 1.65, 0.22),
      new THREE.MeshStandardMaterial({
        map: createHeadstoneTexture(["ANNABELLA", "McPHERSON", "DIED MAY 18, 1861", "KILMARTIN", "ARGYLL"]),
        roughness: 0.85,
      })
    );
    hs2.position.set(12.6, this.getTerrainHeight("ontario", 12.6, -8.3) + 0.82, -8.3);
    hs2.rotation.y = -0.45;
    hs2.castShadow = true;
    this.worldGroup.add(hs2);

    this.scatterTrees("ontario", 52, false, true);
  }

  private buildGolconda() {
    const logMat = new THREE.MeshStandardMaterial({ map: createLogTexture("#735336", 3, 2), roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ map: createThatchOrRoofTexture("#5c4733", 4, 3), roughness: 0.9 });

    // 1834 Pope County Log Courthouse
    const court = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.8, 5.8), logMat);
    walls.position.y = 1.9;
    walls.castShadow = true;
    walls.receiveShadow = true;
    court.add(walls);

    const roofGeo = new THREE.ConeGeometry(6.8, 2.5, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(1.12, 1, 0.85);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 5.0;
    roof.castShadow = true;
    court.add(roof);

    // Porch posts & steps
    const postMat = new THREE.MeshStandardMaterial({ color: 0x563c26, roughness: 0.9 });
    for (const px of [-3.2, -1.2, 1.2, 3.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 8), postMat);
      post.position.set(px, 1.6, 3.7);
      post.castShadow = true;
      court.add(post);
    }
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.22, 2.0), roofMat);
    porchRoof.position.set(0, 3.25, 3.4);
    court.add(porchRoof);

    const winMat = new THREE.MeshStandardMaterial({ color: 0xffd78c, emissive: 0xd98a2b, emissiveIntensity: 0.65 });
    for (const wx of [-2.4, 2.4]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.12), winMat);
      w.position.set(wx, 2.1, 2.92);
      court.add(w);
    }

    court.position.set(-4, this.getTerrainHeight("golconda", -4, -6), -6);
    court.rotation.y = 0.28;
    this.worldGroup.add(court);

    // Shimmering Ohio River along east side (+X)
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(52, 110, 16, 24),
      new THREE.MeshStandardMaterial({ color: 0x3f6f85, roughness: 0.18, metalness: 0.6, transparent: true, opacity: 0.92 })
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set(34, -1.0, 0);
    this.worldGroup.add(river);
    this.waterMesh = river;

    // Wooden dock + moored frontier flatboat
    const dock = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 0.3, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x6b5139, roughness: 0.92 })
    );
    dock.position.set(13.5, -0.35, -2);
    dock.castShadow = true;
    this.worldGroup.add(dock);

    const boat = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.75, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x5d4129, roughness: 0.88 })
    );
    boat.add(hull);
    const cabinBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.3, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x7a593a, roughness: 0.9 })
    );
    cabinBox.position.set(-0.6, 0.95, 0);
    boat.add(cabinBox);
    boat.position.set(18.5, -0.75, -2.5);
    boat.rotation.y = 0.2;
    this.worldGroup.add(boat);
    this.boatGroup = boat;

    this.scatterTrees("golconda", 40, false, false);
  }

  private buildNewYork() {
    const clapMat = new THREE.MeshStandardMaterial({ map: createClapboardTexture("#ede8dc", 3, 2), roughness: 0.78 });
    const darkRoofMat = new THREE.MeshStandardMaterial({ map: createThatchOrRoofTexture("#3a3c40", 4, 3), roughness: 0.88 });
    const redBarnMat = new THREE.MeshStandardMaterial({ map: createClapboardTexture("#8c3228", 3, 2), roughness: 0.85 });

    // 1812 White Clapboard Dutchess Baptist Meetinghouse (West)
    const church = new THREE.Group();
    const nave = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.4, 9.2), clapMat);
    nave.position.y = 2.2;
    nave.castShadow = true;
    nave.receiveShadow = true;
    church.add(nave);

    const roofGeo = new THREE.ConeGeometry(6.8, 2.7, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(0.82, 1, 1.15);
    const roof = new THREE.Mesh(roofGeo, darkRoofMat);
    roof.position.y = 5.7;
    roof.castShadow = true;
    church.add(roof);

    // Belfry & steeple
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.3, 1.9), clapMat);
    belfry.position.set(0, 7.2, 2.8);
    belfry.castShadow = true;
    church.add(belfry);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3.6, 8), clapMat);
    spire.position.set(0, 10.1, 2.8);
    spire.castShadow = true;
    church.add(spire);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 2.5, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x2e2118 })
    );
    door.position.set(0, 1.25, 4.62);
    church.add(door);

    church.position.set(-10.5, this.getTerrainHeight("newyork", -10.5, -9), -9);
    church.rotation.y = 0.42;
    this.worldGroup.add(church);

    // Seneca County Red Timber Barn (East)
    const barn = new THREE.Group();
    const bWalls = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.2, 5.4), redBarnMat);
    bWalls.position.y = 2.1;
    bWalls.castShadow = true;
    bWalls.receiveShadow = true;
    barn.add(bWalls);
    const bRoof = new THREE.Mesh(new THREE.ConeGeometry(6.0, 2.5, 4), darkRoofMat);
    bRoof.rotation.y = Math.PI / 4;
    bRoof.scale.set(1.1, 1, 0.86);
    bRoof.position.y = 5.4;
    bRoof.castShadow = true;
    barn.add(bRoof);
    barn.position.set(11, this.getTerrainHeight("newyork", 11, -7), -7);
    barn.rotation.y = -0.35;
    this.worldGroup.add(barn);

    // Oak Hill Cemetery Headstone (Jacob C. & Hannah Hagerty)
    const oakStone = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 2.15, 0.28),
      new THREE.MeshStandardMaterial({
        map: createHeadstoneTexture([
          "JACOB C. HAGERTY",
          "DIED NOV. 6, 1887",
          "AE. 78 YRS.",
          "HANNAH, HIS WIFE",
          "DIED JULY 18, 1880",
          "AE. 69 YRS.",
        ]),
        roughness: 0.82,
      })
    );
    oakStone.position.set(11.5, this.getTerrainHeight("newyork", 11.5, 4.5) + 1.07, 4.5);
    oakStone.rotation.y = -0.65;
    oakStone.castShadow = true;
    this.worldGroup.add(oakStone);

    this.scatterTrees("newyork", 46, false, true);
  }

  private scatterTrees(worldId: WorldDef["id"], count: number, rockyHighland: boolean, autumn = false) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4c3624, roughness: 0.92 });
    const colors = autumn ? [0x3d5c32, 0xb86827, 0xc9922c, 0x8c3a24] : [0x2e4d29, 0x3b5e30, 0x4a6b35];
    const crownMats = colors.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }));

    let seed = worldId.charCodeAt(0) * 997;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };

    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 15 + rand() * 24;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (worldId === "scotland" && z < -14) continue;
      if (worldId === "golconda" && x > 11) continue;
      const y = this.getTerrainHeight(worldId, x, z);

      if (rockyHighland && i % 2 === 0) {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.6 + rand() * 1.1, 0),
          new THREE.MeshStandardMaterial({ color: 0x676964, roughness: 0.94 })
        );
        rock.scale.set(1.2, 0.7, 1.0);
        rock.position.set(x, y + 0.35, z);
        rock.castShadow = true;
        this.worldGroup.add(rock);
        continue;
      }

      const tree = new THREE.Group();
      const h = 2.6 + rand() * 2.4;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, h, 7), trunkMat);
      trunk.position.y = h / 2;
      trunk.castShadow = true;
      tree.add(trunk);

      const mat = crownMats[i % crownMats.length];
      if (autumn && i % 2 === 0) {
        for (const [ox, oy, oz, rad] of [[0, 1.1, 0, 1.45], [-0.7, 0.7, 0.5, 1.05], [0.7, 0.8, -0.4, 1.1]]) {
          const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad + rand() * 0.35, 1), mat);
          puff.position.set(ox, h + oy, oz);
          puff.castShadow = true;
          tree.add(puff);
        }
      } else {
        for (let tier = 0; tier < 3; tier++) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry((1.65 - tier * 0.38) + rand() * 0.35, 2.2, 8), mat);
          cone.position.y = h + 0.4 + tier * 1.15;
          cone.castShadow = true;
          tree.add(cone);
        }
      }

      tree.position.set(x, y, z);
      this.worldGroup.add(tree);
    }
  }

  private addSmoke(x: number, y: number, z: number) {
    const count = 28;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = x + (Math.random() - 0.5) * 0.6;
      positions[i * 3 + 1] = y + (i / count) * 4.5;
      positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ map: createSmokePuffTexture(), color: 0xe6e3dc, size: 1.5, transparent: true, opacity: 0.55, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.userData = { origin: new THREE.Vector3(x, y, z) };
    this.worldGroup.add(pts);
    this.smokeParticles = pts;
  }

  private addMarker(worldId: WorldDef["id"], node: WorldNode) {
    const y = this.getTerrainHeight(worldId, node.x, node.z);
    const group = new THREE.Group();
    group.position.set(node.x, y, node.z);
    group.userData = { nodeId: node.id };

    const palette: Record<WorldNode["kind"], { color: number; emissive: number }> = {
      record: { color: this.examinedIds.has(node.id) ? 0x5ad69c : 0xf6c963, emissive: this.examinedIds.has(node.id) ? 0x1d7a52 : 0xa36d12 },
      ancestor: { color: 0x7bc6f7, emissive: 0x1f6294 },
      cinema: { color: 0xff8c66, emissive: 0x9c3214 },
      brickwall: { color: 0xe35d6a, emissive: 0x871d29 },
    };
    const p = palette[node.kind];

    // Pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.48, 1.05, 8),
      new THREE.MeshStandardMaterial({ color: 0x47423c, roughness: 0.85 })
    );
    ped.position.y = 0.52;
    ped.castShadow = true;
    ped.userData = { nodeId: node.id };
    group.add(ped);

    // Floating relic orb/crystal
    const orbGeo =
      node.kind === "brickwall"
        ? new THREE.BoxGeometry(0.65, 0.65, 0.65)
        : node.kind === "cinema"
          ? new THREE.TorusGeometry(0.34, 0.12, 10, 20)
          : new THREE.OctahedronGeometry(0.42, 0);
    const orb = new THREE.Mesh(
      orbGeo,
      new THREE.MeshStandardMaterial({ color: p.color, emissive: p.emissive, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.4 })
    );
    orb.position.y = 1.85;
    orb.castShadow = true;
    orb.userData = { nodeId: node.id };
    group.add(orb);

    // Ground glow ring
    const ringGeo = new THREE.RingGeometry(0.75, 0.98, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    ring.position.y = 0.06;
    ring.userData = { nodeId: node.id };
    group.add(ring);

    // Floating crisp title sprite
    const label = this.makeLabelSprite(node.title, node.kind);
    label.position.y = 2.75;
    label.userData = { nodeId: node.id };
    group.add(label);

    this.worldGroup.add(group);
    this.markers.push({ node, group, ring, orb, baseY: 1.85 });
  }

  private makeLabelSprite(text: string, kind: WorldNode["kind"]): THREE.Sprite {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "rgba(14, 21, 19, 0.84)";
    ctx.beginPath();
    ctx.roundRect(12, 12, 488, 72, 22);
    ctx.fill();

    const borderColors: Record<WorldNode["kind"], string> = {
      record: "#f6c963",
      ancestor: "#7bc6f7",
      cinema: "#ff8c66",
      brickwall: "#e35d6a",
    };
    ctx.strokeStyle = borderColors[kind];
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#f7f3e8";
    ctx.font = "600 25px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const clipped = text.length > 32 ? text.slice(0, 30) + "…" : text;
    ctx.fillText(clipped, 256, 49);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(4.2, 0.78, 1);
    return sprite;
  }

  private bindEvents() {
    const el = this.renderer.domElement;

    window.addEventListener("resize", () => {
      if (!this.container) return;
      this.camera.aspect = this.container.clientWidth / this.container.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    });

    window.addEventListener("keydown", (e) => this.keys.add(e.key.toLowerCase()));
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));

    el.style.touchAction = "none";
    this.container.style.touchAction = "none";
    // Touch / mouse look and taps are routed by TwinStickControls (pointerId-tracked twin-stick).
  }

  /**
   * Look input. yawRad > 0 turns the view right; pitchRad > 0 looks downward.
   * Applied straight to the camera angles (no target/lerp), so the view follows the finger 1:1.
   */
  public applyLookDelta(yawRad: number, pitchRad: number, _source: "touch" | "mouse") {
    this.yaw -= yawRad;
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    else if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
    this.targetYaw = this.yaw;
    if (this.cameraMode === "third") {
      // Orbit camera: positive pitch raises the camera and looks down, same as Scotland third person.
      this.pitch = Math.max(-0.1, Math.min(0.75, this.pitch + pitchRad));
    } else {
      // First person: positive pitch looks up here, so downward input subtracts.
      this.pitch = Math.max(-0.55, Math.min(0.32, this.pitch - pitchRad));
    }
    this.targetPitch = this.pitch;
  }

  public setCameraMode(mode: "first" | "third") {
    if (mode !== this.cameraMode) {
      // First person: +pitch looks up. Third person orbit: +pitch raises the camera (looks down). Convert.
      this.pitch = -this.pitch;
      this.targetPitch = this.pitch;
    }
    this.cameraMode = mode;
  }

  public toggleCameraMode(): "first" | "third" {
    this.setCameraMode(this.cameraMode === "first" ? "third" : "first");
    return this.cameraMode;
  }

  public getCameraMode(): "first" | "third" {
    return this.cameraMode;
  }

  public getControlState() {
    return {
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.yaw,
      targetYaw: this.targetYaw,
      pitch: this.pitch,
      joyX: this.joyX,
      joyY: this.joyY,
      mode: this.cameraMode,
    };
  }

  public handleTap(clientX: number, clientY: number) {
    if (!this.currentWorld) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // 1. Check markers first
    const markerMeshes = this.markers.flatMap((m) => m.group.children);
    const hits = this.raycaster.intersectObjects(markerMeshes, true);
    if (hits.length > 0) {
      const nodeId = hits[0].object.userData?.nodeId;
      const found = this.markers.find((m) => m.node.id === nodeId);
      if (found) {
        this.focusNode(found.node);
        this.onSelectNode(found.node);
        return;
      }
    }

    // 2. Otherwise tap-to-move on terrain
    if (this.groundMesh) {
      const gHits = this.raycaster.intersectObject(this.groundMesh);
      if (gHits.length > 0) {
        const pt = gHits[0].point;
        const clampedX = Math.max(-22, Math.min(22, pt.x));
        const clampedZ = Math.max(-18, Math.min(22, pt.z));
        const clampedY = this.getTerrainHeight(this.currentWorld.id, clampedX, clampedZ);
        this.targetPos = new THREE.Vector3(clampedX, clampedY, clampedZ);
        this.targetRing.position.set(clampedX, clampedY + 0.08, clampedZ);
        this.targetRing.visible = true;
      }
    }
  }

  private animate = () => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    if (this.currentWorld) {
      // Look is applied directly in applyLookDelta (raw, no smoothing).
      this.updateMovement(dt);
      this.updateCamera();
      this.updateEnvironment(dt, t);
      this.checkProximity();
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateMovement(dt: number) {
    if (!this.currentWorld) return;
    const speed = 7.2;

    // Keyboard + Virtual Joystick input
    let moveForward = -this.joyY;
    let moveRight = this.joyX;
    if (this.keys.has("w") || this.keys.has("arrowup")) moveForward += 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) moveForward -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) moveRight += 1;
    if (this.keys.has("a") || this.keys.has("arrowleft")) moveRight -= 1;

    const inputMag = Math.hypot(moveForward, moveRight);
    if (inputMag > 0.02) {
      this.targetPos = null;
      this.targetRing.visible = false;
      // Analog: light push walks, full push jogs, edge sprint.
      const clamped = Math.min(1, inputMag);
      const analog = (1.6 + (speed - 1.6) * clamped) * (clamped >= 0.97 || this.keys.has("shift") ? 1.45 : 1);
      moveForward = (moveForward / inputMag) * (analog / speed);
      moveRight = (moveRight / inputMag) * (analog / speed);
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const dir = new THREE.Vector3()
        .addScaledVector(forward, moveForward)
        .addScaledVector(right, moveRight);
      this.playerPos.addScaledVector(dir, speed * dt);
    } else if (this.targetPos) {
      const diff = new THREE.Vector3(this.targetPos.x - this.playerPos.x, 0, this.targetPos.z - this.playerPos.z);
      const dist = diff.length();
      if (dist < 0.35) {
        this.targetPos = null;
        this.targetRing.visible = false;
      } else {
        diff.normalize();
        this.playerPos.addScaledVector(diff, Math.min(dist, speed * dt));
      }
    }

    // Clamp to playable bounds
    this.playerPos.x = Math.max(-22, Math.min(this.currentWorld.id === "golconda" ? 11.5 : 22, this.playerPos.x));
    this.playerPos.z = Math.max(this.currentWorld.id === "scotland" ? -14 : -18, Math.min(22, this.playerPos.z));
    this.playerPos.y = this.getTerrainHeight(this.currentWorld.id, this.playerPos.x, this.playerPos.z);
  }

  private updateCamera() {
    const eyeHeight = 2.15;
    if (this.cameraMode === "third") {
      // Pulled-back orbit camera behind the explorer (these older scenes have no player avatar).
      const dist = 5.2;
      const cp = Math.cos(this.pitch);
      let cx = this.playerPos.x + Math.sin(this.yaw) * cp * dist;
      let cy = this.playerPos.y + eyeHeight + 0.6 + Math.sin(this.pitch) * dist;
      let cz = this.playerPos.z + Math.cos(this.yaw) * cp * dist;
      if (this.currentWorld) {
        const g = this.getTerrainHeight(this.currentWorld.id, cx, cz);
        if (cy < g + 0.8) cy = g + 0.8;
      }
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.5, this.playerPos.z);
      return;
    }
    this.camera.position.set(this.playerPos.x, this.playerPos.y + eyeHeight, this.playerPos.z);
    const lookTarget = new THREE.Vector3(
      this.camera.position.x - Math.sin(this.yaw) * Math.cos(this.pitch) * 10,
      this.camera.position.y + Math.sin(this.pitch) * 10,
      this.camera.position.z - Math.cos(this.yaw) * Math.cos(this.pitch) * 10
    );
    this.camera.lookAt(lookTarget);
  }

  private updateEnvironment(dt: number, t: number) {
    // Animate markers
    for (const m of this.markers) {
      m.orb.position.y = m.baseY + Math.sin(t * 2.2 + m.node.x) * 0.14;
      m.orb.rotation.y += dt * 1.1;
      const pulse = 1 + Math.sin(t * 3 + m.node.z) * 0.08;
      m.ring.scale.set(pulse, pulse, 1);
    }

    if (this.targetRing.visible) {
      const s = 1 + Math.sin(t * 6) * 0.12;
      this.targetRing.scale.set(s, s, 1);
    }

    // Gentle boat bobbing
    if (this.boatGroup) {
      this.boatGroup.position.y = -0.72 + Math.sin(t * 1.6) * 0.08;
      this.boatGroup.rotation.z = Math.sin(t * 1.2) * 0.03;
    }

    // Chimney peat/wood smoke
    if (this.smokeParticles) {
      const pos = this.smokeParticles.geometry.attributes.position as THREE.BufferAttribute;
      const origin = this.smokeParticles.userData.origin as THREE.Vector3;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.85;
        let x = pos.getX(i) + dt * 0.25;
        if (y > origin.y + 4.8) {
          y = origin.y;
          x = origin.x + (Math.random() - 0.5) * 0.4;
        }
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    // Subtle water shimmer
    if (this.waterMesh) {
      this.waterMesh.position.y = -1.05 + Math.sin(t * 1.1) * 0.05;
    }
  }

  private checkProximity() {
    let best: WorldNode | null = null;
    let bestDist = 4.6;
    for (const m of this.markers) {
      const d = Math.hypot(m.node.x - this.playerPos.x, m.node.z - this.playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = m.node;
      }
    }
    if (best?.id !== this.nearestNode?.id) {
      this.nearestNode = best;
      this.onProximityChange(best);
    }
  }
}
