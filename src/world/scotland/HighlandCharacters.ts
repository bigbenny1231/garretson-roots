import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ScotlandNpcDef } from "../../data/globeData";
import type { KilmartinTerrain } from "./KilmartinTerrain";

export interface AnimatedNpc {
  def: ScotlandNpcDef;
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  activeAnim: "idle" | "walk";
  patrol: THREE.Vector3[];
  patrolIdx: number;
  waitTimer: number;
  facingYaw: number;
  ring: THREE.Mesh;
  labelEl: HTMLButtonElement;
  clickHitbox: THREE.Mesh;
  isTalkingToPlayer: boolean;
}

export interface PlayerRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  activeAnim: "idle" | "walk";
  facingYaw: number;
}

const NPC_GLB_BY_ID: Record<string, string> = {
  "npc-annabella": "media/fal/npc_annabella_mcpherson.glb",
  "npc-dugald": "media/fal/npc_dugald_mclean.glb",
  "npc-minister": "media/fal/npc_session_clerk.glb",
};

function styleCharacterMeshes(obj: THREE.Object3D, tintColor?: THREE.Color) {
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false; // SkinnedMeshes can pop out of view if frustum-culled by bind-pose bounds
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && "roughness" in mat) {
          const std = mat as THREE.MeshStandardMaterial;
          std.roughness = Math.max(0.68, std.roughness ?? 0.8);
          std.envMapIntensity = 0.58;
          if (tintColor) {
            std.color = std.color.clone().multiply(tintColor);
          }
        }
      }
    }
  });
}

export class HighlandCharacters {
  public readonly group = new THREE.Group();
  public player: PlayerRig | null = null;
  public npcs: AnimatedNpc[] = [];
  public npcsLoaded = false;
  private dugaldTemplate: { scene: THREE.Group; animations: THREE.AnimationClip[] } | null = null;
  private playerMeshLoaded = false;

  constructor() {
    this.group.name = "HighlandCharacters";
  }

  /** Initialize player anchor immediately, then lazy-load the 3 photoreal rigged fal NPCs */
  public async loadAndSpawn(
    terrain: KilmartinTerrain,
    npcDefs: ScotlandNpcDef[],
    overlayLayer: HTMLDivElement,
    onSelectNpc: (def: ScotlandNpcDef) => void
  ): Promise<void> {
    // 1. Player root anchor (hidden in default 1st-person mode; rigged traveler loads if 3rd-person is toggled)
    const playerRoot = new THREE.Group();
    playerRoot.name = "PlayerAnchor";
    playerRoot.visible = false;
    this.group.add(playerRoot);
    this.player = {
      root: playerRoot,
      mixer: null,
      idleAction: null,
      walkAction: null,
      activeAnim: "idle",
      facingYaw: Math.PI,
    };

    // 2. Lazy-load all 3 Meshy-rigged photoreal fal NPCs in parallel
    const loader = new GLTFLoader();
    const patrolPlans: Record<string, Array<[number, number]>> = {
      "npc-annabella": [
        [2.6, -7.8],
        [-2.2, -8.2],
        [0.4, -6.2],
      ],
      "npc-dugald": [
        [-9.8, -2.5],
        [-14.2, 1.2],
        [-7.5, 2.0],
      ],
      "npc-minister": [
        [-20.2, -25.8],
        [-23.2, -23.4],
        [-17.8, -22.2],
      ],
    };

    const ringGeo = new THREE.RingGeometry(0.46, 0.51, 28);
    ringGeo.rotateX(-Math.PI / 2);

    await Promise.all(
      npcDefs.map(async (def) => {
        const url = NPC_GLB_BY_ID[def.id] || NPC_GLB_BY_ID["npc-dugald"];
        try {
          const gltf = await loader.loadAsync(url);
          if (def.id === "npc-dugald") {
            this.dugaldTemplate = { scene: gltf.scene, animations: gltf.animations };
          }

          const root = new THREE.Group();
          root.name = "NPC_" + def.id;

          const model = gltf.scene;
          model.scale.setScalar(1.0);
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          model.position.y -= box.min.y; // ground feet flush at y=0
          styleCharacterMeshes(model);
          root.add(model);

          const mixer = new THREE.AnimationMixer(model);
          const idleClip =
            gltf.animations.find((c) => /idle/i.test(c.name)) || gltf.animations[0] || null;
          const walkClip =
            gltf.animations.find((c) => /walk/i.test(c.name)) || gltf.animations[1] || null;

          const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
          const walkAction = walkClip ? mixer.clipAction(walkClip) : null;
          if (idleAction) {
            idleAction.play();
          }

          const pts = (patrolPlans[def.id] || [[def.position[0], def.position[2]]]).map(([px, pz]) => {
            return new THREE.Vector3(px, terrain.getHeightAt(px, pz), pz);
          });
          root.position.copy(pts[0]);

          const ring = new THREE.Mesh(
            ringGeo,
            new THREE.MeshBasicMaterial({
              color: "#d4af37",
              transparent: true,
              opacity: 0.36,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          ring.position.y = 0.04;
          root.add(ring);

          const hitbox = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.55, def.height + 0.2, 8),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          hitbox.position.y = def.height * 0.5;
          hitbox.userData.npcDef = def;
          root.add(hitbox);

          const labelEl = document.createElement("button");
          labelEl.className = "npc-float-label";
          labelEl.innerHTML =
            '<span class="npc-dot"></span><strong>' +
            def.name +
            "</strong><em>" +
            def.yearsLabel +
            " · Tap to speak</em>";
          labelEl.addEventListener("click", (e) => {
            e.stopPropagation();
            onSelectNpc(def);
          });
          overlayLayer.appendChild(labelEl);

          this.group.add(root);
          this.npcs.push({
            def,
            root,
            mixer,
            idleAction,
            walkAction,
            activeAnim: "idle",
            patrol: pts,
            patrolIdx: 1 % pts.length,
            waitTimer: 1.8,
            facingYaw: 0,
            ring,
            labelEl,
            clickHitbox: hitbox,
            isTalkingToPlayer: false,
          });
        } catch (err) {
          console.error("Failed to load fal NPC:", def.id, err);
        }
      })
    );

    this.npcsLoaded = true;
  }

  /** Lazily attach a retinted rigged traveler GLB to the player anchor if 3rd-person mode is enabled */
  public ensureThirdPersonAvatarVisible(visible: boolean) {
    if (!this.player) return;
    this.player.root.visible = visible;
    if (!visible || this.playerMeshLoaded || !this.dugaldTemplate) return;

    const cloned = SkeletonUtils.clone(this.dugaldTemplate.scene);
    cloned.scale.setScalar(1.0);
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    cloned.position.y -= box.min.y;
    // Retint as a dark slate-wool Highland traveler
    styleCharacterMeshes(cloned, new THREE.Color("#6d777c"));
    this.player.root.add(cloned);

    const mixer = new THREE.AnimationMixer(cloned);
    const idleClip =
      this.dugaldTemplate.animations.find((c) => /idle/i.test(c.name)) ||
      this.dugaldTemplate.animations[0] ||
      null;
    const walkClip =
      this.dugaldTemplate.animations.find((c) => /walk/i.test(c.name)) ||
      this.dugaldTemplate.animations[1] ||
      null;
    const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
    const walkAction = walkClip ? mixer.clipAction(walkClip) : null;
    if (idleAction) idleAction.play();

    this.player.mixer = mixer;
    this.player.idleAction = idleAction;
    this.player.walkAction = walkAction;
    this.player.activeAnim = "idle";
    this.playerMeshLoaded = true;
  }

  private crossfadeAnim(
    target: { idleAction: THREE.AnimationAction | null; walkAction: THREE.AnimationAction | null; activeAnim: "idle" | "walk" },
    next: "idle" | "walk"
  ) {
    if (target.activeAnim === next) return;
    const from = target.activeAnim === "walk" ? target.walkAction : target.idleAction;
    const to = next === "walk" ? target.walkAction : target.idleAction;
    if (to) {
      to.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      if (from) from.crossFadeTo(to, 0.32, true);
    }
    target.activeAnim = next;
  }

  public updatePlayerAnimation(dt: number, speed: number, targetYaw: number, moving: boolean) {
    if (!this.player) return;
    let diff = targetYaw - this.player.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.player.facingYaw += diff * Math.min(1, dt * 10);
    this.player.root.rotation.y = this.player.facingYaw;

    if (this.player.mixer && this.player.root.visible) {
      this.crossfadeAnim(this.player, moving && speed > 0.25 ? "walk" : "idle");
      this.player.mixer.update(dt);
    }
  }

  public updateNpcs(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    terrain: KilmartinTerrain,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number
  ) {
    const tmp = new THREE.Vector3();

    for (const npc of this.npcs) {
      const distToPlayer = npc.root.position.distanceTo(playerPos);
      const nearPlayer = distToPlayer < 6.0;
      let walking = false;

      if (nearPlayer || npc.isTalkingToPlayer) {
        const desiredYaw = Math.atan2(
          playerPos.x - npc.root.position.x,
          playerPos.z - npc.root.position.z
        );
        let diff = desiredYaw - npc.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        npc.facingYaw += diff * Math.min(1, dt * 5.0);
        npc.root.rotation.y = npc.facingYaw;
      } else {
        if (npc.waitTimer > 0) {
          npc.waitTimer -= dt;
        } else {
          const target = npc.patrol[npc.patrolIdx];
          const dx = target.x - npc.root.position.x;
          const dz = target.z - npc.root.position.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.35) {
            npc.patrolIdx = (npc.patrolIdx + 1) % npc.patrol.length;
            npc.waitTimer = 2.4 + (npc.patrolIdx % 2) * 1.4;
          } else {
            const step = Math.min(d, 0.92 * dt);
            npc.root.position.x += (dx / d) * step;
            npc.root.position.z += (dz / d) * step;
            npc.root.position.y = terrain.getHeightAt(npc.root.position.x, npc.root.position.z);

            const desiredYaw = Math.atan2(dx, dz);
            let diff = desiredYaw - npc.facingYaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            npc.facingYaw += diff * Math.min(1, dt * 6.0);
            npc.root.rotation.y = npc.facingYaw;
            walking = true;
          }
        }
      }

      this.crossfadeAnim(npc, walking ? "walk" : "idle");
      npc.mixer.update(dt);

      const pulse = nearPlayer ? 0.30 + Math.sin(elapsed * 3.5) * 0.10 : 0.12;
      (npc.ring.material as THREE.MeshBasicMaterial).opacity = pulse;

      tmp.copy(npc.root.position).add(new THREE.Vector3(0, npc.def.height + 0.36, 0));
      tmp.project(camera);
      const visible = tmp.z < 1 && distToPlayer < 16;
      if (visible) {
        npc.labelEl.style.display = "flex";
        npc.labelEl.style.left = (tmp.x * 0.5 + 0.5) * viewportW + "px";
        npc.labelEl.style.top = (-tmp.y * 0.5 + 0.5) * viewportH + "px";
      } else {
        npc.labelEl.style.display = "none";
      }
    }
  }

  public getRaycastTargets(): THREE.Object3D[] {
    return this.npcs.map((n) => n.clickHitbox);
  }
}
