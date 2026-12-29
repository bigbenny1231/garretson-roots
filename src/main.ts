import "./ui/styles.css";
import {
  ALL_GLOBE_EVENTS,
  ANCESTORS,
  type Ancestor,
  type GlobeEvent,
  type ScotlandNpcDef,
} from "./data/globeData";
import { STORY_VIDEOS, WORLDS, type WorldDef, type WorldNode } from "./data/worlds";
import { GlobeEngine } from "./globe/GlobeEngine";
import { PhotorealScotlandWorld } from "./world/PhotorealScotlandWorld";
import { WorldEngine } from "./world/WorldEngine";
import { TwinStickControls, DEFAULT_LOOK_SETTINGS } from "./world/TwinStickControls";

const ANCESTOR_MAP = new Map<string, Ancestor>(ANCESTORS.map((a) => [a.id, a]));

// Persistent progress
const STORAGE_KEY = "garretson_roots_progress_v2";
function loadProgress(): { examined: string[]; seals: string[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("garretson_roots_progress_v1");
    if (raw) return JSON.parse(raw);
  } catch {}
  return { examined: [], seals: [] };
}
const prog = loadProgress();
const examined = new Set<string>(prog.examined);
const seals = new Set<string>(prog.seals);
function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ examined: [...examined], seals: [...seals] }));
  } catch {}
}

type AppMode = "globe" | "scotland" | "v1-world";
let appMode: AppMode = "globe";
let currentWorld: WorldDef = WORLDS[0];
let activeProximityNode: WorldNode | null = null;
let activeNpc: ScotlandNpcDef | null = null;
let playTimer: number | null = null;

// DOM refs
const globeWrap = document.getElementById("globe-wrap")!;
const scotlandWrap = document.getElementById("scotland-wrap")!;
const v1Wrap = document.getElementById("v1-world-wrap")!;
const transitionVeil = document.getElementById("transition-veil")!;
const veilTitle = document.getElementById("veil-title")!;
const welcomeOverlay = document.getElementById("welcome-overlay")!;

const globeHudTop = document.getElementById("globe-hud-top")!;
const globeTimeline = document.getElementById("globe-timeline")!;
const timeSlider = document.getElementById("time-slider") as HTMLInputElement;
const timeYearLabel = document.getElementById("time-year-label")!;
const timeStatsLabel = document.getElementById("time-stats-label")!;
const btnTimePlay = document.getElementById("btn-time-play")!;
const btnGlobeMapmode = document.getElementById("btn-globe-mapmode")!;

const worldHudTop = document.getElementById("world-hud-top")!;
const worldSubbar = document.getElementById("world-subbar")!;
const hudWorldName = document.getElementById("hud-world-name")!;
const hudQuestPill = document.getElementById("hud-quest-pill")!;
const worldQualityBadge = document.getElementById("world-quality-badge")!;
const worldDropdown = document.getElementById("world-dropdown")!;
const scotlandPresets = document.getElementById("scotland-presets")!;
const joystickZone = document.getElementById("joystick-zone")!;
const joystickKnob = document.getElementById("joystick-knob")!;
const quizBanner = document.getElementById("quiz-banner")!;
const proximityBar = document.getElementById("proximity-bar")!;
const btnProximity = document.getElementById("btn-proximity")!;
const btnWorldAudio = document.getElementById("btn-world-audio")!;

const npcDialogue = document.getElementById("npc-dialogue")!;
const npcDlgRole = document.getElementById("npc-dlg-role")!;
const npcDlgName = document.getElementById("npc-dlg-name")!;
const npcDlgLine = document.getElementById("npc-dlg-line")!;
const npcDlgCitation = document.getElementById("npc-dlg-citation")!;
const npcDlgDisclaimer = document.getElementById("npc-dlg-disclaimer")!;

const sheetBackdrop = document.getElementById("sheet-backdrop")!;
const sheet = document.getElementById("sheet")!;
const sheetKicker = document.getElementById("sheet-kicker")!;
const sheetTitle = document.getElementById("sheet-title")!;
const sheetBody = document.getElementById("sheet-body")!;

// Engines (Globe starts live immediately; Scotland & v1 lazy-mounted on first visit)
const globe = new GlobeEngine(globeWrap);
let scotlandEngine: PhotorealScotlandWorld | null = null;
let v1Engine: WorldEngine | null = null;

globe.onYearStats = ({ activeCount, arcCount }) => {
  timeStatsLabel.textContent = `${activeCount} active place${activeCount === 1 ? "" : "s"} · ${arcCount} migration${arcCount === 1 ? "" : "s"}`;
};
globe.onSelectEvent = (ev) => openGlobeEventSheet(ev);

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c));
}

function showSheet(kicker: string, title: string, html: string) {
  sheetKicker.textContent = kicker;
  sheetTitle.textContent = title;
  sheetBody.innerHTML = html;
  sheetBackdrop.classList.remove("hidden");
  sheet.classList.remove("hidden");
}

function closeSheet() {
  sheetBackdrop.classList.add("hidden");
  sheet.classList.add("hidden");
}

function closeNpcDialogue() {
  npcDialogue.classList.add("hidden");
  activeNpc = null;
  scotlandEngine?.stopVoice();
}

function setMode(mode: AppMode) {
  appMode = mode;
  closeNpcDialogue();
  worldDropdown.classList.add("hidden");
  quizBanner.classList.add("hidden");
  proximityBar.classList.add("hidden");

  const isGlobe = mode === "globe";
  const isScot = mode === "scotland";
  const isV1 = mode === "v1-world";

  globe.setVisible(isGlobe);
  scotlandEngine?.setVisible(isScot);
  v1Wrap.style.display = isV1 ? "block" : "none";

  globeHudTop.classList.toggle("hidden", !isGlobe);
  globeTimeline.classList.toggle("hidden", !isGlobe);

  worldHudTop.classList.toggle("hidden", isGlobe);
  worldSubbar.classList.toggle("hidden", isGlobe);
  scotlandPresets.classList.toggle("hidden", !isScot);
  joystickZone.classList.toggle("hidden", isGlobe);
  document.getElementById("touch-actions")!.classList.toggle("hidden", isGlobe);
  controls?.resetAll();
}

function ensureScotlandEngine(): PhotorealScotlandWorld {
  if (!scotlandEngine) {
    const scotDef = WORLDS.find((w) => w.id === "scotland")!;
    scotlandEngine = new PhotorealScotlandWorld(scotlandWrap, scotDef);
    scotlandEngine.onSelectNpc = (npc) => openNpcDialogue(npc);
    scotlandEngine.onSelectNode = (node) => openWorldNode(node);
    scotlandEngine.onQualityChanged = (tier) => {
      if (appMode === "scotland") {
        worldQualityBadge.textContent = `Real 3D · ${tier.label} (Tap)`;
      }
    };
  }
  return scotlandEngine;
}

function ensureV1Engine(): WorldEngine {
  if (!v1Engine) {
    v1Engine = new WorldEngine(v1Wrap);
    v1Engine.setExaminedIds(examined);
    v1Engine.onSelectNode = (node) => openWorldNode(node);
    v1Engine.onProximityChange = (node) => {
      activeProximityNode = node;
      if (node && appMode === "v1-world") {
        btnProximity.textContent = `Inspect: ${node.title}`;
        proximityBar.classList.remove("hidden");
      } else {
        proximityBar.classList.add("hidden");
      }
    };
  }
  return v1Engine;
}

function enterWorld(worldId: WorldDef["id"], withFlyDown = false) {
  stopTimelinePlay();
  closeSheet();
  const target = WORLDS.find((w) => w.id === worldId) || WORLDS[0];
  currentWorld = target;

  const coords: Record<WorldDef["id"], [number, number]> = {
    scotland: [56.132, -5.486],
    ontario: [42.596, -81.708],
    golconda: [37.364, -88.485],
    newyork: [42.676, -76.823],
  };

  const finishEnter = () => {
    veilTitle.textContent = `${target.name} · ${target.era}`;
    transitionVeil.classList.remove("hidden");
    setTimeout(() => {
      if (target.id === "scotland") {
        ensureScotlandEngine();
        setMode("scotland");
        worldQualityBadge.textContent = `Real 3D · ${scotlandEngine!.getQualityTier().label} (Tap)`;
        worldQualityBadge.className = "quality-chip photoreal";
      } else {
        const eng = ensureV1Engine();
        eng.loadWorld(target);
        eng.setExaminedIds(examined);
        setMode("v1-world");
        worldQualityBadge.textContent = "v1 Scene · Photoreal Upgrade Coming";
        worldQualityBadge.className = "quality-chip v1";
      }
      hudWorldName.textContent = target.shortName;
      updateQuestHud();
      setTimeout(() => transitionVeil.classList.add("hidden"), 450);
    }, 320);
  };

  if (withFlyDown && appMode === "globe") {
    const [lat, lon] = coords[target.id];
    globe.flyDownToWorld(lat, lon, finishEnter);
  } else {
    finishEnter();
  }
}

function updateQuestHud() {
  const recNodes = currentWorld.nodes.filter((n) => n.kind === "record");
  const doneCount = recNodes.filter((n) => examined.has(n.id)).length;
  const hasSeal = seals.has(currentWorld.id);
  hudQuestPill.textContent = hasSeal
    ? `✓ Era Verified (${doneCount}/${recNodes.length})`
    : `${doneCount}/${recNodes.length} Records`;
  if (!hasSeal && doneCount === recNodes.length && recNodes.length > 0 && appMode !== "globe") {
    quizBanner.classList.remove("hidden");
  } else {
    quizBanner.classList.add("hidden");
  }
}

function openNpcDialogue(npc: ScotlandNpcDef) {
  const dlgCanvas = document.getElementById("npc-dlg-canvas") as HTMLCanvasElement | null;
  if (dlgCanvas) {
    const ctx = dlgCanvas.getContext("2d");
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!ctx) return;
      const w = dlgCanvas.width;
      const h = dlgCanvas.height;
      // Draw misty Highland dark backdrop
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#2f3d44");
      grad.addColorStop(1, "#18201e");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Draw upper portrait (head & shoulders) onto temp canvas and chroma-key out #00FF00
      const tmp = document.createElement("canvas");
      tmp.width = w; tmp.height = h;
      const tctx = tmp.getContext("2d")!;
      const cropH = img.height * 0.44;
      const cropW = cropH;
      const sx = Math.max(0, (img.width - cropW) * 0.5);
      tctx.drawImage(img, sx, img.height * 0.03, cropW, cropH, 0, 0, w, h);
      const id = tctx.getImageData(0, 0, w, h);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const gEx = d[i + 1] - Math.max(d[i], d[i + 2]);
        if (gEx > 32) {
          d[i + 3] = gEx > 65 ? 0 : Math.round(255 * (1 - (gEx - 32) / 33));
        } else if (gEx > 12) {
          d[i + 1] = Math.max(d[i], d[i + 2]);
        }
      }
      tctx.putImageData(id, 0, 0);
      ctx.drawImage(tmp, 0, 0);
    };
    img.src = npc.posterUrl;
  }
  activeNpc = npc;
  npcDlgRole.textContent = `${npc.role} · ${npc.yearsLabel}`;
  npcDlgName.textContent = npc.name;
  npcDlgLine.textContent = `"${npc.spokenLine}"`;
  npcDlgCitation.innerHTML = `<span class="conf-badge conf-${npc.confidence}">${npc.confidence}</span> ${esc(npc.citation)}`;
  npcDlgDisclaimer.textContent = npc.disclaimer;
  npcDialogue.classList.remove("hidden");
}

function openGlobeEventSheet(ev: GlobeEvent) {
  const ancHtml = ev.ancestorIds
    .slice(0, 6)
    .map((id) => ANCESTOR_MAP.get(id))
    .filter((a): a is Ancestor => Boolean(a))
    .map(
      (a) => `<button class="ancestor-row" data-anc="${a.id}">
        <div><strong>${esc(a.name)}</strong><div style="font-size:11px;color:var(--muted)">${esc(a.birth)} — ${esc(a.death)}</div></div>
        <span class="conf-badge conf-${a.confidence}">${a.confidence}</span>
      </button>`
    )
    .join("");

  const flyBtn = ev.worldId
    ? `<button id="btn-sheet-fly" class="btn-primary" style="margin-top:6px;">
        ${ev.worldId === "scotland" ? "★ Fly Down into Photoreal Kilmartin Croft" : `Fly Down into ${esc(ev.title)} (v1)`}
      </button>`
    : "";

  const vidBtn = ev.videoId
    ? `<button id="btn-sheet-vid" class="btn-secondary">🎬 Watch Animated Story Video</button>`
    : "";

  showSheet(
    `${ev.placeLabel} · ${ev.year}–${ev.yearEnd}`,
    ev.title,
    `
      <div style="margin-bottom:8px;">
        <span class="conf-badge conf-${ev.confidence}">${ev.confidence}</span>
        <span style="font-size:12px;color:var(--muted)">${esc(ev.subtitle)}</span>
      </div>
      <div class="quote-box">${esc(ev.quote)}</div>
      <div style="font-size:12px;color:#9dc5b7;margin-bottom:12px;">Source: ${esc(ev.citation)}</div>
      ${flyBtn}
      ${vidBtn}
      ${ancHtml ? `<h4 style="margin:14px 0 8px;color:var(--gold);">Linked Deceased Ancestors</h4>${ancHtml}` : ""}
    `
  );

  document.getElementById("btn-sheet-fly")?.addEventListener("click", () => {
    if (ev.worldId) enterWorld(ev.worldId, true);
  });
  document.getElementById("btn-sheet-vid")?.addEventListener("click", () => {
    if (ev.videoId) openStoriesSheet(ev.videoId);
  });
  sheetBody.querySelectorAll<HTMLButtonElement>("[data-anc]").forEach((btn) => {
    btn.addEventListener("click", () => openAncestorProfile(btn.dataset.anc!));
  });
}

function openWorldNode(node: WorldNode) {
  if (node.kind === "ancestor" && node.ancestorId) {
    openAncestorProfile(node.ancestorId);
    return;
  }
  if (node.kind === "cinema") {
    openStoriesSheet(node.videoId);
    return;
  }
  if (node.kind === "record") {
    examined.add(node.id);
    saveProgress();
    v1Engine?.setExaminedIds(examined);
    updateQuestHud();
  }
  const steps = (node.brickWallSteps || []).map((s) => `<li>${esc(s)}</li>`).join("");
  showSheet(
    `${node.kind === "brickwall" ? "BRICK WALL BOARD" : "PRIMARY RECORD"} · ${currentWorld.name}`,
    node.title,
    `
      ${node.confidence ? `<span class="conf-badge conf-${node.confidence}">${node.confidence}</span>` : ""}
      ${node.sourceType ? `<span style="font-size:12px;color:var(--muted)">Format: ${esc(node.sourceType)}</span>` : ""}
      ${node.quote ? `<div class="quote-box">${esc(node.quote)}</div>` : ""}
      ${node.citation ? `<p style="font-size:12.5px;color:#9dc5b7;"><strong>Citation:</strong> ${esc(node.citation)}</p>` : ""}
      ${node.whatArguesAgainst ? `<div class="warn-box"><strong>What argues against / limits:</strong> ${esc(node.whatArguesAgainst)}</div>` : ""}
      ${steps ? `<h4 style="color:var(--gold);margin:12px 0 6px;">How to Break This Brick Wall</h4><ul style="padding-left:18px;margin:0;">${steps}</ul>` : ""}
    `
  );
}

function openAncestorProfile(id: string) {
  const a = ANCESTOR_MAP.get(id);
  if (!a) return;
  const recs = (a.records || [])
    .map(
      (r) => `<div class="record-card">
        <div style="margin-bottom:4px;"><span class="conf-badge conf-${r.confidence}">${r.confidence}</span><strong>${esc(r.title)}</strong></div>
        <div class="quote-box" style="margin:6px 0;">${esc(r.quote)}</div>
        <div style="font-size:11.5px;color:#9dc5b7;">${esc(r.citation)} ${esc(r.sourceType || "")}</div>
      </div>`
    )
    .join("");
  const parentBtns = (a.parents || [])
    .map((pid) => ANCESTOR_MAP.get(pid))
    .filter((p): p is Ancestor => Boolean(p))
    .map((p) => `<button class="era-chip" data-anc="${p.id}">↑ ${esc(p.name)}</button>`)
    .join(" ");

  showSheet(
    `${a.side} · ${a.line}`,
    a.name,
    `
      <div style="margin-bottom:8px;">
        <span class="conf-badge conf-${a.confidence}">${a.confidence}</span>
        <span style="font-size:12px;color:var(--muted)">${esc(a.birth)} — ${esc(a.death)}</span>
      </div>
      <p style="font-size:12.5px;color:#b8c7c2;"><strong>Places:</strong> ${esc((a.places || []).join(" · "))}</p>
      <p>${esc(a.story)}</p>
      ${parentBtns ? `<div style="margin:10px 0;"><strong style="font-size:12px;color:var(--gold);display:block;margin-bottom:6px;">Parents in Tree:</strong>${parentBtns}</div>` : ""}
      ${a.conflicts ? `<div class="warn-box"><strong>Conflicts / Brick Wall:</strong> ${esc(a.conflicts)}</div>` : ""}
      <h4 style="color:var(--gold);margin:14px 0 8px;">Records &amp; Citations</h4>
      ${recs || "<p style='color:var(--muted)'>No individual record cards attached yet.</p>"}
    `
  );
  sheetBody.querySelectorAll<HTMLButtonElement>("[data-anc]").forEach((btn) => {
    btn.addEventListener("click", () => openAncestorProfile(btn.dataset.anc!));
  });
}

function openTreeSheet() {
  const renderList = (q: string) => {
    const term = q.trim().toLowerCase();
    const list = ANCESTORS.filter(
      (a) =>
        !term ||
        a.name.toLowerCase().includes(term) ||
        a.line.toLowerCase().includes(term) ||
        (a.places || []).join(" ").toLowerCase().includes(term)
    ).slice(0, 60);
    const wrap = document.getElementById("tree-results");
    if (!wrap) return;
    wrap.innerHTML =
      list
        .map(
          (a) => `<button class="ancestor-row" data-anc="${a.id}">
          <div><strong>${esc(a.name)}</strong><div style="font-size:11px;color:var(--muted)">${esc(a.birth)} · ${esc((a.places || [])[0] || "")}</div></div>
          <span class="conf-badge conf-${a.confidence}">${a.confidence}</span>
        </button>`
        )
        .join("") || "<p style='color:var(--muted)'>No matching ancestors.</p>";
    wrap.querySelectorAll<HTMLButtonElement>("[data-anc]").forEach((btn) => {
      btn.addEventListener("click", () => openAncestorProfile(btn.dataset.anc!));
    });
  };

  showSheet(
    `137 DECEASED ANCESTORS · NO LIVING PEOPLE`,
    "Garretson Family Tree",
    `
      <input id="tree-search" class="search-input" placeholder="Search name, parish, county, or line..." />
      <div id="tree-results"></div>
    `
  );
  const input = document.getElementById("tree-search") as HTMLInputElement;
  input.addEventListener("input", () => renderList(input.value));
  renderList("");
}

function openStoriesSheet(focusVideoId?: string) {
  const ordered = focusVideoId
    ? [...STORY_VIDEOS].sort((a, b) => (a.id === focusVideoId ? -1 : b.id === focusVideoId ? 1 : 0))
    : STORY_VIDEOS;

  const cards = ordered
    .map(
      (v) => `<div class="story-card">
        <div style="font-size:11px;color:var(--gold);font-weight:700;">${esc(v.era)}</div>
        <h4 style="margin:3px 0 6px;">${esc(v.title)}</h4>
        <video class="story-video" src="${v.videoUrl}" poster="${v.posterUrl}" controls playsinline preload="metadata"></video>
        <p style="font-size:12.5px;margin:6px 0;">${esc(v.caption)}</p>
        <div style="font-size:11px;color:#9dc5b7;">${esc((v as any).sourceNote || v.era)}</div>
        <div style="font-size:10.5px;color:var(--muted);font-style:italic;margin-top:4px;">Artist's recreation — not a real likeness.</div>
      </div>`
    )
    .join("");
  showSheet("ANIMATED HISTORICAL RECREATIONS", "Family Story Cinema", cards);
}

function openHowTheyLivedSheet() {
  const h = currentWorld.howTheyLived;
  showSheet(
    `HOW THEY LIVED · ${currentWorld.era}`,
    h.eraTitle,
    `
      <div class="record-card"><strong>Housing:</strong><p style="margin:4px 0 0;">${esc(h.housing)}</p></div>
      <div class="record-card"><strong>Work &amp; Farming:</strong><p style="margin:4px 0 0;">${esc(h.workAndFarming)}</p></div>
      <div class="record-card"><strong>Travel &amp; Community:</strong><p style="margin:4px 0 0;">${esc(h.travelAndCommunity)}</p></div>
      <div class="record-card"><strong>Church &amp; Records:</strong><p style="margin:4px 0 0;">${esc(h.churchAndRecords)}</p></div>
      <p style="font-size:11.5px;color:var(--muted);">Sources: ${esc(h.sources)}</p>
    `
  );
}

function openQuizSheet() {
  const q = currentWorld.quiz;
  const opts = q.options
    .map((o, idx) => `<button class="quiz-opt" data-idx="${idx}">${esc(o)}</button>`)
    .join("");
  showSheet(
    `ERA VERIFICATION · ${currentWorld.name}`,
    "Earn the Era Seal",
    `
      <p style="font-weight:700;">${esc(q.prompt)}</p>
      <div id="quiz-opts">${opts}</div>
      <div id="quiz-feedback" style="margin-top:10px;font-size:13px;"></div>
    `
  );
  sheetBody.querySelectorAll<HTMLButtonElement>(".quiz-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      const fb = document.getElementById("quiz-feedback")!;
      if (idx === q.correctIndex) {
        btn.classList.add("correct");
        seals.add(currentWorld.id);
        saveProgress();
        updateQuestHud();
        fb.innerHTML = `<span style="color:var(--proven);font-weight:700;">✓ Seal Earned!</span> ${esc(q.explanation)}`;
      } else {
        btn.classList.add("wrong");
        fb.innerHTML = `<span style="color:var(--lead);font-weight:700;">Not quite — check the primary records and try again.</span>`;
      }
    });
  });
}

function renderWorldDropdown() {
  worldDropdown.innerHTML = WORLDS.map((w) => {
    const isPhoto = w.id === "scotland";
    return `<button class="dropdown-item ${w.id === currentWorld.id ? "active" : ""}" data-wid="${w.id}">
      <div><strong>${esc(w.name)}</strong><small>${esc(w.era)} · ${esc(w.lineLabel)}</small></div>
      <span class="badge-mini ${isPhoto ? "photo" : "soon"}">${isPhoto ? "★ Photoreal" : "Upgrade Coming"}</span>
    </button>`;
  }).join("");
  worldDropdown.querySelectorAll<HTMLButtonElement>("[data-wid]").forEach((btn) => {
    btn.addEventListener("click", () => enterWorld(btn.dataset.wid as WorldDef["id"], false));
  });
}

// Timeline controls
function setTimelineYear(year: number) {
  const y = Math.max(1790, Math.min(1940, Math.round(year)));
  timeSlider.value = String(y);
  timeYearLabel.textContent = String(y);
  globe.setYear(y);
  document.querySelectorAll<HTMLButtonElement>(".era-chip").forEach((c) => {
    c.classList.toggle("active", Math.abs(Number(c.dataset.year) - y) <= 3);
  });
}

function stopTimelinePlay() {
  if (playTimer !== null) {
    window.clearInterval(playTimer);
    playTimer = null;
    btnTimePlay.textContent = "▶";
  }
}

btnTimePlay.addEventListener("click", () => {
  if (playTimer !== null) {
    stopTimelinePlay();
  } else {
    btnTimePlay.textContent = "⏸";
    let y = Number(timeSlider.value);
    if (y >= 1940) y = 1790;
    playTimer = window.setInterval(() => {
      y += 2;
      if (y > 1940) {
        stopTimelinePlay();
        return;
      }
      setTimelineYear(y);
    }, 180);
  }
});

timeSlider.addEventListener("input", () => {
  stopTimelinePlay();
  setTimelineYear(Number(timeSlider.value));
});

document.querySelectorAll<HTMLButtonElement>(".era-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    stopTimelinePlay();
    const y = Number(chip.dataset.year);
    const lat = Number(chip.dataset.lat);
    const lon = Number(chip.dataset.lon);
    setTimelineYear(y);
    globe.focusRegion(lat, lon, 3_400_000);
  });
});

// Top & Welcome button bindings
document.getElementById("btn-enter-globe")!.addEventListener("click", () => {
  welcomeOverlay.classList.add("hidden");
  setMode("globe");
  setTimelineYear(1841);
});

document.getElementById("btn-enter-scotland-direct")!.addEventListener("click", () => {
  welcomeOverlay.classList.add("hidden");
  setMode("globe");
  setTimelineYear(1841);
  enterWorld("scotland", true);
});

document.getElementById("btn-quick-scotland")!.addEventListener("click", () => enterWorld("scotland", true));
document.getElementById("btn-globe-tree")!.addEventListener("click", openTreeSheet);
document.getElementById("btn-globe-stories")!.addEventListener("click", () => openStoriesSheet());
document.getElementById("btn-globe-reset")!.addEventListener("click", () => globe.resetView(true));
btnGlobeMapmode.addEventListener("click", () => {
  const on = globe.toggleHistoricalOverlay();
  btnGlobeMapmode.classList.toggle("active", on);
});

document.getElementById("btn-back-globe")!.addEventListener("click", () => {
  setMode("globe");
  globe.resetView(true);
});
document.getElementById("btn-world-switcher")!.addEventListener("click", () => {
  renderWorldDropdown();
  worldDropdown.classList.toggle("hidden");
});
document.getElementById("btn-world-tree")!.addEventListener("click", openTreeSheet);
document.getElementById("btn-world-life")!.addEventListener("click", openHowTheyLivedSheet);
hudQuestPill.addEventListener("click", openQuizSheet);
document.getElementById("btn-open-quiz")!.addEventListener("click", openQuizSheet);
btnProximity.addEventListener("click", () => {
  if (activeProximityNode) openWorldNode(activeProximityNode);
});

btnWorldAudio.addEventListener("click", () => {
  if (!scotlandEngine) return;
  const muted = scotlandEngine.toggleMute();
  btnWorldAudio.innerHTML = muted ? "🔇<span>Muted</span>" : "🔊<span>Sound</span>";
});

// Quality tier cycle on badge tap
worldQualityBadge.addEventListener("click", () => {
  if (appMode === "scotland" && scotlandEngine) {
    const t = scotlandEngine.cycleQualityTier();
    worldQualityBadge.textContent = `Real 3D · ${t.label} (Tap)`;
  }
});

// Scotland camera presets
document.querySelectorAll<HTMLButtonElement>(".preset-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".preset-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    const preset = chip.dataset.preset as "croft" | "dyke" | "glen" | "loch" | "inside" | "stones";
    scotlandEngine?.focusView(preset);
  });
});

// NPC Dialogue bindings
document.getElementById("btn-npc-close")!.addEventListener("click", closeNpcDialogue);
document.getElementById("btn-npc-replay")!.addEventListener("click", () => {
  if (activeNpc) scotlandEngine?.playVoice(activeNpc.voiceUrl);
});
document.getElementById("btn-npc-records")!.addEventListener("click", () => {
  if (!activeNpc) return;
  const npc = activeNpc;
  showSheet(
    `PRIMARY RECORD & CITATION · ${npc.name}`,
    npc.recordTitle,
    `
      <span class="conf-badge conf-${npc.confidence}">${npc.confidence}</span>
      <div class="quote-box">${esc(npc.recordQuote)}</div>
      <p style="font-size:12.5px;color:#9dc5b7;"><strong>Citation:</strong> ${esc(npc.citation)}</p>
      <div class="warn-box"><strong>What argues against / limits:</strong> ${esc(npc.whatArguesAgainst)}</div>
      <p style="font-size:11.5px;color:var(--muted);font-style:italic;">${esc(npc.disclaimer)}</p>
      ${npc.ancestorId ? `<button id="btn-npc-open-profile" class="btn-primary">View Full Ancestor Profile</button>` : ""}
    `
  );
  document.getElementById("btn-npc-open-profile")?.addEventListener("click", () => {
    if (npc.ancestorId) openAncestorProfile(npc.ancestorId);
  });
});

// Sheet close bindings
sheetBackdrop.addEventListener("click", closeSheet);
document.getElementById("btn-sheet-close")!.addEventListener("click", closeSheet);

// Twin-stick touch controls: left half = floating move joystick, right half = look drag / tap.
// Each finger is tracked by pointerId so moving and looking work at the same time.
const controls = new TwinStickControls({
  joystickZone,
  joystickKnob,
  getTarget: () => {
    if (appMode === "scotland" && scotlandEngine) return scotlandEngine;
    if (appMode === "v1-world" && v1Engine) return v1Engine;
    return null;
  },
});

// Camera view toggle (first / third person) + contextual interact button
const touchActions = document.getElementById("touch-actions")!;
const btnCameraMode = document.getElementById("btn-camera-mode")!;
const cameraModeLabel = document.getElementById("camera-mode-label")!;
const btnInteract = document.getElementById("btn-interact")!;
const interactLabel = document.getElementById("interact-label")!;

function refreshCameraModeLabel() {
  const mode =
    appMode === "scotland" ? scotlandEngine?.getCameraMode() : appMode === "v1-world" ? v1Engine?.getCameraMode() : "first";
  // Label shows what the button will switch TO.
  cameraModeLabel.textContent = mode === "third" ? "1st Person" : "3rd Person";
}
btnCameraMode.addEventListener("click", () => {
  if (appMode === "scotland") scotlandEngine?.toggleCameraMode();
  else if (appMode === "v1-world") v1Engine?.toggleCameraMode();
  refreshCameraModeLabel();
});
btnInteract.addEventListener("click", () => {
  if (appMode === "scotland" && scotlandEngine) {
    scotlandEngine.interactNearby();
  } else if (appMode === "v1-world" && activeProximityNode) {
    openWorldNode(activeProximityNode);
  }
});

let lastInteractLabel = "";
window.setInterval(() => {
  if (appMode === "scotland" && scotlandEngine) {
    const near = scotlandEngine.getNearbyInteractable();
    const sheetOpen = !sheet.classList.contains("hidden");
      if (!sheetOpen) {
        // Always show the interact button in the world; it lights up when something is in reach.
        const label = near ? (near.kind === "npc" ? "Talk" : "Inspect") : "Use";
        if (label !== lastInteractLabel) {
          interactLabel.textContent = label;
          btnInteract.title = near ? near.label : "Move closer to a person or record to interact";
          lastInteractLabel = label;
        }
        btnInteract.classList.remove("hidden");
        btnInteract.classList.toggle("idle", !near);
      } else {
        btnInteract.classList.add("hidden");
        lastInteractLabel = "";
      }
  } else if (appMode === "v1-world") {
    // v1 worlds already show the proximity bar; mirror it on the interact button.
    btnInteract.classList.remove("hidden");
    btnInteract.classList.toggle("idle", !activeProximityNode);
    interactLabel.textContent = "Inspect";
  } else {
    btnInteract.classList.add("hidden");
  }
  refreshCameraModeLabel();
}, 250);
void touchActions;

// Register PWA service worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

// Expose tiny debug hook for automated phone verification screenshots
(window as any).__GARRETSON_V2__ = {
  setTimelineYear,
  enterWorld,
  openGlobeEventById: (id: string) => {
    const ev = ALL_GLOBE_EVENTS.find((e) => e.id === id);
    if (ev) openGlobeEventSheet(ev);
  },
  focusScotland: (preset: "croft" | "dyke" | "glen" | "loch") => scotlandEngine?.focusView(preset),
  controls: () => ({
    mode: appMode,
    scotland: scotlandEngine?.getControlState() ?? null,
    v1: v1Engine?.getControlState() ?? null,
  }),
  tapNpc: (id: string) => {
    const eng = scotlandEngine as any;
    const hit = eng?.npcs?.find((n: any) => n.def.id === id);
    if (hit) scotlandEngine?.activateNpc(hit.def);
  },
};


// Camera look settings panel (sensitivity slider + invert Y), persisted in localStorage by TwinStickControls.
{
  const panel = document.getElementById("look-settings")!;
  const sens = document.getElementById("look-sens") as HTMLInputElement;
  const sensVal = document.getElementById("look-sens-val")!;
  const invert = document.getElementById("look-invert") as HTMLInputElement;
  const sync = () => {
    sens.value = String(controls.settings.sensitivity);
    sensVal.textContent = controls.settings.sensitivity.toFixed(2) + "×";
    invert.checked = controls.settings.invertY;
  };
  sync();
  document.getElementById("btn-look-settings")!.addEventListener("click", () => {
    sync();
    panel.classList.remove("hidden");
  });
  const close = () => panel.classList.add("hidden");
  document.getElementById("btn-look-close")!.addEventListener("click", close);
  panel.addEventListener("pointerdown", (e) => {
    if (e.target === panel) close();
  });
  sens.addEventListener("input", () => {
    controls.setSettings({ sensitivity: Number(sens.value) });
    sensVal.textContent = controls.settings.sensitivity.toFixed(2) + "×";
  });
  invert.addEventListener("change", () => controls.setSettings({ invertY: invert.checked }));
  document.getElementById("btn-look-reset")!.addEventListener("click", () => {
    controls.setSettings({ ...DEFAULT_LOOK_SETTINGS });
    sync();
  });
}
