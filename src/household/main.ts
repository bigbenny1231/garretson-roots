import "./household.css";
import rawAncestors from "../data/ancestors.json";
import { HouseholdScene, type HouseholdCharacter, type HouseholdSetting } from "./HouseholdScene";
import type { WallMode } from "./CutawayCroft";
import {
  buildSampleGedcomFromAncestors,
  parseGedcom,
  type HouseholdPerson,
} from "./gedcomParser";
import {
  ChapterEngine,
  CHORES,
  INTERACTABLES,
  INTRO_CARDS,
  CENSUS_RECORD_CARD,
  WHAT_HAPPENED_NEXT,
  buildChapterShareUrl,
  filterLivingPeopleForShare,
  type ChoreDef,
  type ChapterEvent,
  type InteractableDef,
} from "./ChapterEngine";
import { soundFX } from "./SoundFX";

function showTapRipple(x: number, y: number, target?: EventTarget | null): void {
  const ripple = document.createElement("div");
  ripple.className = "tap-ripple";
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  document.body.appendChild(ripple);
  window.setTimeout(() => ripple.remove(), 680);
  const el = target instanceof HTMLElement ? target.closest("button, .chore-btn, .pie-action, .queue-chip, .res-pill") : null;
  if (el) {
    el.classList.remove("tap-pulse");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("tap-pulse");
    window.setTimeout(() => el.classList.remove("tap-pulse"), 300);
  }
}

function haptic(ms = 14): void {
  try {
    const ua = (navigator as any).userActivation;
    if (!captureMode && typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && (!ua || ua.hasBeenActive)) {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported browsers
  }
}

const defaultPeople: HouseholdPerson[] = (rawAncestors as any[]).map((a) => ({
  id: a.id,
  name: a.name || "Unknown",
  line: a.line || "Unknown Line",
  side: a.side,
  birth: a.birth || "Unknown",
  death: a.death || "Unknown",
  places: Array.isArray(a.places) ? a.places : [],
  confidence: a.confidence || "LEAD",
  story: a.story || "",
  records: Array.isArray(a.records) ? a.records : [],
  conflicts: a.conflicts,
  parents: Array.isArray(a.parents) ? a.parents : [],
  portraitUrl:
    a.id === "annabella-mcpherson"
      ? "../media/npc_annabella.jpg"
      : a.id === "dugald-mclean"
      ? "../media/npc_dugald.jpg"
      : undefined,
  sourceTag: "ancestors.json",
}));

let activePeople: HouseholdPerson[] = [...defaultPeople];

const annabella = defaultPeople.find((p) => p.id === "annabella-mcpherson") || defaultPeople[0];
const dugald = defaultPeople.find((p) => p.id === "dugald-mclean") || defaultPeople[1] || defaultPeople[0];
const nancy = defaultPeople.find((p) => p.id === "nancy-ann-mclean") || annabella;
const johnKennedy = defaultPeople.find((p) => p.id === "john-kennedy") || dugald;

const params = new URLSearchParams(window.location.search);
const captureMode = params.get("capture") === "1";
let activeSetting: HouseholdSetting = params.get("household") === "ontario" ? "ontario" : "scotland";

const chapter = new ChapterEngine(captureMode);

const mount = document.getElementById("scene-mount")!;
const worldOverlay = document.getElementById("world-overlay")!;
document.addEventListener("pointerdown", (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  showTapRipple(e.clientX, e.clientY, e.target);
}, true);

const pieBackdrop = document.getElementById("pie-backdrop")!;
const pieMenu = document.getElementById("pie-menu")!;

const chapterTopHud = document.getElementById("chapter-top-hud")!;
const chSeasonTitle = document.getElementById("ch-season-title")!;
const chSeasonTimer = document.getElementById("ch-season-timer")!;
const resFoodEl = document.getElementById("res-food")!;
const resPeatEl = document.getElementById("res-peat")!;
const resShillingsEl = document.getElementById("res-shillings")!;
const resSpiritsEl = document.getElementById("res-spirits")!;
const btnGoalsToggle = document.getElementById("btn-goals-toggle")!;
const goalsSummaryText = document.getElementById("goals-summary-text")!;
const goalsChevron = document.getElementById("goals-chevron")!;
const chGoalsPanel = document.getElementById("ch-goals-panel")!;
const chGoalsList = document.getElementById("ch-goals-list")!;
const btnEndSeason = document.getElementById("btn-end-season")!;
const chHardshipBanner = document.getElementById("ch-hardship-banner")!;

const topTimeline = document.getElementById("top-timeline")!;
const timelineSlider = document.getElementById("timeline-slider") as HTMLInputElement;
const timelineTicks = Array.from(document.querySelectorAll("#timeline-ticks span"));
const eraPill = document.getElementById("era-pill")!;
const eraNote = document.getElementById("era-note")!;

const speechBubble = document.getElementById("speech-bubble")!;
const speechSpeaker = document.getElementById("speech-speaker")!;
const speechText = document.getElementById("speech-text")!;
const infoToast = document.getElementById("info-toast")!;

const stripPortraitBtn = document.getElementById("strip-portrait-btn")!;
const cardPortrait = document.getElementById("card-portrait")!;
const cardActivity = document.getElementById("card-activity")!;
const btnPickAnnabella = document.getElementById("btn-pick-annabella")!;
const btnPickDugald = document.getElementById("btn-pick-dugald")!;
const actionQueueEl = document.getElementById("action-queue")!;
const btnRecenter = document.getElementById("btn-recenter")!;
const btnMenu = document.getElementById("btn-menu")!;
const choreButtonsEl = document.getElementById("chore-buttons")!;

const menuModal = document.getElementById("menu-modal")!;
const menuSub = document.getElementById("menu-sub")!;
const menuWallsLbl = document.getElementById("menu-walls-lbl")!;
const menuTodLbl = document.getElementById("menu-tod-lbl")!;
const menuSoundLbl = document.getElementById("menu-sound-lbl")!;
const menuSettingLbl = document.getElementById("menu-setting-lbl")!;

const chapterModal = document.getElementById("chapter-modal")!;
const chapterModalCard = document.getElementById("chapter-modal-card")!;

const treePanel = document.getElementById("tree-panel")!;
const treePanelTitle = document.getElementById("tree-panel-title")!;
const treePanelSub = document.getElementById("tree-panel-sub")!;
const treeSearch = document.getElementById("tree-search") as HTMLInputElement;
const treeLineFilter = document.getElementById("tree-line-filter") as HTMLSelectElement;
const treeBody = document.getElementById("tree-body")!;

const recordModal = document.getElementById("record-modal")!;
const recName = document.getElementById("rec-name")!;
const recDates = document.getElementById("rec-dates")!;
const recBody = document.getElementById("rec-body")!;

const gedcomModal = document.getElementById("gedcom-modal")!;
const gedcomFileInput = document.getElementById("gedcom-file-input") as HTMLInputElement;
const gedcomStatus = document.getElementById("gedcom-status")!;

let speechHideTimer: number | null = null;
let toastTimer: number | null = null;
let goalsExpanded = false;
let activePieId: string | null = null;

// Clean chroma-keyed portrait loader (removes green backdrop cleanly)
const portraitCache = new Map<string, string>();
function loadCleanPortrait(url: string, cb: (dataUrl: string) => void): void {
  if (portraitCache.has(url)) { cb(portraitCache.get(url)!); return; }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 152;
      const ctx = c.getContext("2d")!;
      const grad = ctx.createLinearGradient(0, 0, 0, c.height);
      grad.addColorStop(0, "#3d332a");
      grad.addColorStop(1, "#1e1a16");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, c.width, c.height);
      const sw = img.width * 0.56;
      const sh = img.height * 0.52;
      const sx = (img.width - sw) * 0.5;
      const sy = img.height * 0.03;
      const tmp = document.createElement("canvas");
      tmp.width = c.width;
      tmp.height = c.height;
      const tctx = tmp.getContext("2d")!;
      tctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const idata = tctx.getImageData(0, 0, c.width, c.height);
      const d = idata.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        if (g > 110 && g > r * 1.32 && g > b * 1.32) {
          d[i + 3] = 0;
        } else if (g > r * 1.15 && g > b * 1.15) {
          d[i + 1] = Math.round((r + b) * 0.52);
        }
      }
      tctx.putImageData(idata, 0, 0);
      ctx.drawImage(tmp, 0, 0);
      const out = c.toDataURL("image/jpeg", 0.9);
      portraitCache.set(url, out);
      cb(out);
    } catch {
      cb(url);
    }
  };
  img.onerror = () => cb(url);
  img.src = url;
}

function initials(name: string): string {
  const parts = name.replace(/\([^)]*\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function showSpeech(speaker: string, text: string, ms = 5000): void {
  speechSpeaker.textContent = speaker;
  speechText.textContent = text;
  speechBubble.classList.remove("hidden");
  if (speechHideTimer !== null) window.clearTimeout(speechHideTimer);
  if (!captureMode) {
    speechHideTimer = window.setTimeout(() => speechBubble.classList.add("hidden"), ms);
  }
}

function showToast(msg: string, ms = 2600): void {
  infoToast.textContent = msg;
  infoToast.classList.remove("hidden");
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => infoToast.classList.add("hidden"), ms);
}

function getCoupleForSetting(s: HouseholdSetting): [HouseholdPerson, HouseholdPerson] {
  return s === "ontario" ? [nancy, johnKennedy] : [annabella, dugald];
}

function isChapterMode(): boolean {
  return activeSetting === "scotland" && chapter.state.phase !== "free";
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

// Non-piling staggered floating pop-ups per character
const popupQueue = new Map<string, Array<{ label: string; positive: boolean }>>();
const popupActive = new Set<string>();

function drainPopups(charId: string): void {
  const q = popupQueue.get(charId);
  if (!q || q.length === 0) {
    popupActive.delete(charId);
    return;
  }
  popupActive.add(charId);
  const next = q.shift()!;
  const pos = householdScene.getCharacterScreenPos(charId);
  const baseX = pos.visible ? Math.max(66, Math.min(window.innerWidth - 66, pos.x)) : window.innerWidth * 0.5;
  const baseY = pos.visible ? Math.max(132, Math.min(window.innerHeight - 190, pos.y - 26)) : window.innerHeight * 0.44;
  const el = document.createElement("div");
  el.className = "float-pop" + (next.positive ? "" : " neg");
  el.textContent = next.label;
  el.style.left = `${baseX}px`;
  el.style.top = `${baseY}px`;
  worldOverlay.appendChild(el);
  window.setTimeout(() => el.remove(), 1750);
  window.setTimeout(() => drainPopups(charId), 360);
}

function spawnFloatingPopups(charId: string, pops: Array<{ label: string; positive: boolean }>): void {
  if (!popupQueue.has(charId)) popupQueue.set(charId, []);
  popupQueue.get(charId)!.push(...pops);
  if (!popupActive.has(charId)) drainPopups(charId);
}

// Circular SVG Progress Rings projected above working characters
const CIRCUMFERENCE = 2 * Math.PI * 20;
const progRings = new Map<string, { wrap: HTMLDivElement; arc: SVGCircleElement; ico: HTMLSpanElement }>();

function updateWorldOverlay(): void {
  if (!isChapterMode() || chapter.state.phase !== "playing") {
    for (const p of progRings.values()) p.wrap.classList.add("hidden");
    return;
  }
  for (const ch of householdScene.characters) {
    let ring = progRings.get(ch.id);
    if (!ring) {
      const wrap = document.createElement("div");
      wrap.className = "prog-ring-wrap hidden";
      wrap.innerHTML = `
        <svg class="prog-ring-svg" viewBox="0 0 48 48">
          <circle class="prog-ring-bg" cx="24" cy="24" r="20"></circle>
          <circle class="prog-ring-arc" cx="24" cy="24" r="20" stroke-dasharray="${CIRCUMFERENCE.toFixed(1)}" stroke-dashoffset="${CIRCUMFERENCE.toFixed(1)}"></circle>
        </svg>
        <span class="prog-ring-ico"></span>
      `;
      worldOverlay.appendChild(wrap);
      ring = {
        wrap,
        arc: wrap.querySelector(".prog-ring-arc") as SVGCircleElement,
        ico: wrap.querySelector(".prog-ring-ico") as HTMLSpanElement,
      };
      progRings.set(ch.id, ring);
    }
    const sp = householdScene.getCharacterScreenPos(ch.id);
    if (sp.working && sp.visible) {
      ring.wrap.classList.remove("hidden");
      ring.wrap.style.left = `${Math.max(36, Math.min(window.innerWidth - 36, sp.x))}px`;
      ring.wrap.style.top = `${Math.max(138, Math.min(window.innerHeight - 165, sp.y - 8))}px`;
      ring.ico.textContent = sp.choreIcon || "⚒️";
      ring.arc.style.strokeDashoffset = String((CIRCUMFERENCE * (1 - sp.progress)).toFixed(1));
    } else {
      ring.wrap.classList.add("hidden");
    }
  }
}

// Radial Pie Menu
function choreEffectReadable(c: ChoreDef): string {
  const parts: string[] = [];
  if (c.effects.food) parts.push(`${c.effects.food > 0 ? "+" : ""}${c.effects.food} Food`);
  if (c.effects.peat) parts.push(`${c.effects.peat > 0 ? "+" : ""}${c.effects.peat} Peat`);
  if (c.effects.shillings) parts.push(`${c.effects.shillings > 0 ? "+" : ""}${c.effects.shillings} Coins`);
  if (c.effects.spirits && parts.length < 2) parts.push(`${c.effects.spirits > 0 ? "+" : ""}${c.effects.spirits} Spirits`);
  return parts.join(" · ");
}


function pieActionsFor(item: InteractableDef): ChoreDef[] {
  const season = chapter.currentSeason.id;
  return item.choreIds
    .map((id) => CHORES.find((c) => c.id === id))
    .filter((c): c is ChoreDef => !!c)
    .filter((c) => !c.seasons || c.seasons.includes(season))
    .slice(0, 6);
}

function closePieMenu(): void {
  activePieId = null;
  pieMenu.classList.add("hidden");
  pieBackdrop.classList.add("hidden");
  pieMenu.innerHTML = "";
  householdScene.setActiveInteractable(null);
}

function openPieMenu(item: InteractableDef, rawX: number, rawY: number): void {
  if (!isChapterMode() || chapter.state.phase !== "playing") return;
  activePieId = item.id;
  householdScene.setActiveInteractable(item.id);
  soundFX.tap();
  haptic(14);

  const chores = pieActionsFor(item);
  if (chores.length === 0) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const n = chores.length;
  const radius = n <= 1 ? 74 : n === 2 ? 80 : n <= 4 ? 88 : 100;
  const half = 40;
  const topSafe = 158;
  const botSafe = 168;
  const sideSafe = 10;
  const reach = radius + half;
  const cx = Math.max(sideSafe + reach, Math.min(w - sideSafe - reach, rawX));
  const cy = Math.max(topSafe + reach, Math.min(h - botSafe - reach, rawY));

  pieMenu.style.left = `${cx}px`;
  pieMenu.style.top = `${cy}px`;
  pieMenu.innerHTML = `
    <div class="pie-center">
      <span class="pie-center-ico">${item.icon}</span>
      <span class="pie-center-title">${item.title}</span>
    </div>
  `;

  chores.forEach((chore, idx) => {
    const angle = n === 1 ? -Math.PI / 2 : n === 2 ? Math.PI + idx * Math.PI : -Math.PI / 2 + (idx * Math.PI * 2) / n;
    const ax = Math.cos(angle) * radius;
    const ay = Math.sin(angle) * radius;
    const who = chore.charId === "dugald-mclean" ? "Dugald" : "Annabella";
    const btn = document.createElement("button");
    btn.className = "pie-action";
    btn.type = "button";
    btn.dataset.choreId = chore.id;
    btn.title = `${chore.shortName} · ${choreEffectReadable(chore)}`;
    btn.style.left = `${ax.toFixed(1)}px`;
    btn.style.top = `${ay.toFixed(1)}px`;
    btn.innerHTML = `
      <span class="pie-act-top"><span class="pie-act-ico">${chore.icon}</span><span>${chore.shortName}</span></span>
      <span class="pie-act-fx">${who}</span>
    `;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      queueChoreForPerson(chore.id);
      closePieMenu();
    });
    pieMenu.appendChild(btn);
  });

  pieBackdrop.classList.remove("hidden");
  pieMenu.classList.remove("hidden");
}

pieBackdrop.addEventListener("click", () => closePieMenu());

function updatePersonStrip(ch: HouseholdCharacter): void {
  cardActivity.textContent = ch.activityText;
  btnPickAnnabella.textContent = activeSetting === "ontario" ? "Nancy" : "Annabella";
  btnPickDugald.textContent = activeSetting === "ontario" ? "John" : "Dugald";

  const firstId = householdScene.characters[0]?.id || "annabella-mcpherson";
  const secondId = householdScene.characters[1]?.id || "dugald-mclean";
  btnPickAnnabella.dataset.char = firstId;
  btnPickDugald.dataset.char = secondId;
  btnPickAnnabella.classList.toggle("active", ch.id === firstId);
  btnPickAnnabella.setAttribute("aria-selected", String(ch.id === firstId));
  btnPickDugald.classList.toggle("active", ch.id === secondId);
  btnPickDugald.setAttribute("aria-selected", String(ch.id === secondId));

  if (ch.portraitUrl) {
    const cached = portraitCache.get(ch.portraitUrl);
    if (cached) {
      cardPortrait.innerHTML = `<img src="${cached}" alt="${ch.person.name}" />`;
    } else {
      cardPortrait.textContent = initials(ch.person.name);
      loadCleanPortrait(ch.portraitUrl, (clean) => {
        if (householdScene.getSelectedCharacter().id === ch.id) {
          cardPortrait.innerHTML = `<img src="${clean}" alt="${ch.person.name}" />`;
        }
      });
    }
  } else {
    cardPortrait.textContent = initials(ch.person.name);
  }
  renderActionQueue(ch);
}

function renderActionQueue(ch: HouseholdCharacter): void {
  if (!isChapterMode() || chapter.state.phase !== "playing") {
    actionQueueEl.innerHTML = "";
    actionQueueEl.classList.add("hidden");
    return;
  }
  const q = householdScene.getCharQueue(ch.id);
  actionQueueEl.innerHTML = "";
  if (q.length === 0) {
    actionQueueEl.classList.add("hidden");
    return;
  }
  actionQueueEl.classList.remove("hidden");
  const lab = document.createElement("span");
  lab.className = "queue-label";
  lab.textContent = "Queue";
  actionQueueEl.appendChild(lab);
  q.slice(0, 3).forEach((chore, idx) => {
    const btn = document.createElement("button");
    btn.className = "queue-chip" + (idx === 0 ? " active" : "");
    btn.type = "button";
    btn.title = `Cancel: ${chore.shortName}`;
    btn.setAttribute("aria-label", `Cancel ${chore.shortName}`);
    btn.textContent = chore.icon;
    btn.addEventListener("click", () => {
      haptic(10);
      soundFX.tap();
      householdScene.cancelQueuedChore(ch.id, idx);
      renderActionQueue(ch);
      renderChoreTray();
      updateWorldOverlay();
    });
    actionQueueEl.appendChild(btn);
  });
}

// Single-line fallback chore buttons in the bottom tray
function renderChoreTray(): void {
  const showTray = isChapterMode() && chapter.state.phase === "playing";
  choreButtonsEl.classList.toggle("hidden", !showTray);
  if (!showTray) return;

  const sel = householdScene.getSelectedCharacter();
  const chores = chapter.getChoresForChar(sel.id).filter((c) => c.id !== "annabella_warm" && c.id !== "annabella_card" && c.id !== "dugald_shear");
  choreButtonsEl.innerHTML = "";
  for (const c of chores) {
    const btn = document.createElement("button");
    btn.className = "chore-btn" + (sel.activeChore?.id === c.id ? " working" : "");
    btn.type = "button";
    btn.dataset.choreId = c.id;
    btn.innerHTML = `<span class="cb-ico">${c.icon}</span><span class="cb-name">${c.shortName}</span>`;
    btn.addEventListener("click", () => {
      queueChoreForPerson(c.id);
    });
    choreButtonsEl.appendChild(btn);
  }
}

function queueChoreForPerson(choreId: string): boolean {
  const chore = CHORES.find((c) => c.id === choreId);
  if (!chore) return false;
  if (householdScene.selectedCharId !== chore.charId) {
    householdScene.selectCharacter(chore.charId);
  }
  const ok = householdScene.queueChore(chore.charId, chore);
  if (ok) {
    soundFX.assign();
    haptic(18);
    updatePersonStrip(householdScene.getSelectedCharacter());
    renderChoreTray();
    updateWorldOverlay();
  }
  return ok;
}

function handleChoreComplete(ch: HouseholdCharacter, chore: ChoreDef): void {
  if (!isChapterMode()) return;
  const pops = chapter.applyChoreResult(chore);
  spawnFloatingPopups(ch.id, pops);
  if (chore.effects.shillings && chore.effects.shillings > 0) soundFX.coin();
  else soundFX.choreDone();
  haptic(22);
  renderChapterHud();
  renderChoreTray();
  updatePersonStrip(householdScene.getSelectedCharacter());
  if (chapter.state.phase === "event") {
    closePieMenu();
    soundFX.eventBell();
    renderChapterModal();
  }
}

function setGoalsExpanded(open: boolean): void {
  goalsExpanded = open;
  chGoalsPanel.classList.toggle("hidden", !open);
  btnGoalsToggle.setAttribute("aria-expanded", String(open));
  goalsChevron.textContent = open ? "▴" : "▾";
}

function renderChapterHud(): void {
  const active = isChapterMode();
  chapterTopHud.classList.toggle("hidden", !active);
  topTimeline.classList.toggle("hidden", active);
  menuSettingLbl.textContent = activeSetting === "ontario" ? "Scotland 1840–41" : "Ontario 1850s";
  menuSub.textContent =
    activeSetting === "ontario"
      ? "Aldborough 1850s · Controls & tools"
      : "Kilmartin 1840–41 · Controls & tools";

  if (!active) {
    closePieMenu();
    return;
  }

  const s = chapter.currentSeason;
  chSeasonTitle.textContent = s.title;
  chSeasonTimer.textContent = formatTimer(chapter.seasonTimeLeft);

  const r = chapter.state.resources;
  resFoodEl.textContent = String(Math.round(r.food));
  resPeatEl.textContent = String(Math.round(r.peat));
  resShillingsEl.textContent = String(Math.round(r.shillings));
  resSpiritsEl.textContent = String(Math.round(r.spirits));

  resFoodEl.closest(".res-pill")?.classList.toggle("low", r.food <= 14);
  resPeatEl.closest(".res-pill")?.classList.toggle("low", r.peat <= 12);
  resSpiritsEl.closest(".res-pill")?.classList.toggle("low", r.spirits <= 28);

  const doneCount = s.goals.filter((g) => (chapter.state.goalProgress[g.id] || 0) >= g.target).length;
  const goalsMet = doneCount === s.goals.length;
  goalsSummaryText.textContent = goalsMet ? `✓ Goals ${doneCount}/${s.goals.length} Ready` : `Goals ${doneCount}/${s.goals.length}`;
  btnGoalsToggle.classList.toggle("all-done", goalsMet);

  chGoalsList.innerHTML = s.goals
    .map((g) => {
      const cur = chapter.state.goalProgress[g.id] || 0;
      const done = cur >= g.target;
      return `<div class="goal-row${done ? " done" : ""}"><span>${done ? "✓ " : "○ "}${g.label}</span><strong>${cur}/${g.target}</strong></div>`;
    })
    .join("");

  btnEndSeason.classList.toggle("ready", goalsMet);
  btnEndSeason.textContent = s.id === "winter" ? "June 1841 →" : "End Season →";

  const hardship = chapter.isHardship();
  if (hardship) {
    chHardshipBanner.textContent = hardship + " · History carries on";
    chHardshipBanner.classList.remove("hidden");
  } else {
    chHardshipBanner.classList.add("hidden");
  }
}

function renderChapterModal(): void {
  if (!isChapterMode()) {
    chapterModal.classList.add("hidden");
    return;
  }
  const ph = chapter.state.phase;
  if (ph === "playing") {
    chapterModal.classList.add("hidden");
    return;
  }
  closePieMenu();
  chapterModal.classList.remove("hidden");
  speechBubble.classList.add("hidden");

  if (ph === "intro") {
    const card = INTRO_CARDS[Math.min(chapter.state.introStep, INTRO_CARDS.length - 1)];
    chapterModalCard.innerHTML = `
      <div class="ch-eyebrow">${card.eyebrow}</div>
      <h2 class="ch-title serif">${card.title}</h2>
      <p class="ch-body">${card.body}</p>
      <div class="ch-btn-stack">
        <button id="btn-ch-intro-next" class="ch-primary-btn" type="button">${card.cta}</button>
      </div>
    `;
    document.getElementById("btn-ch-intro-next")!.addEventListener("click", () => {
      soundFX.tap();
      haptic(14);
      chapter.nextIntro();
      if (chapter.state.phase === "playing") {
        householdScene.applySeason(chapter.currentSeason.id);
        soundFX.seasonChange();
      }
      renderChapterHud();
      renderChoreTray();
      renderChapterModal();
    });
    return;
  }

  if (ph === "event") {
    const ev = chapter.activeEvent;
    if (!ev) { chapterModal.classList.add("hidden"); return; }
    chapterModalCard.innerHTML = `
      <div class="ch-eyebrow">${ev.eyebrow}</div>
      <h2 class="ch-title serif">${ev.title}</h2>
      <p class="ch-body">${ev.body}</p>
      <div class="ch-btn-stack">
        ${ev.options
          .map(
            (o) => `
          <button class="ch-choice-btn" type="button" data-opt="${o.id}">
            <div class="ch-choice-title">${o.title}</div>
            <div class="ch-choice-detail">${o.detail}</div>
          </button>
        `
          )
          .join("")}
      </div>
    `;
    chapterModalCard.querySelectorAll<HTMLButtonElement>(".ch-choice-btn").forEach((b) => {
      b.addEventListener("click", () => chooseChapterEvent(b.dataset.opt!));
    });
    return;
  }

  if (ph === "record") {
    const c = CENSUS_RECORD_CARD;
    chapterModalCard.innerHTML = `
      <div class="ch-eyebrow">${c.eyebrow}</div>
      <h2 class="ch-title serif">${c.title}</h2>
      <div style="margin-bottom:8px;">
        <span class="badge badge-${c.confidence}">${c.confidence}</span>
        <span style="font-size:11px;color:rgba(243,236,224,0.72);margin-left:6px;">${c.sourceFormat}</span>
      </div>
      <div class="census-quote-box">"${c.exactQuote}"</div>
      <div class="census-meta">
        ${c.sourceRef}<br/>
        Source: <a href="${c.sourceUrl}" target="_blank" rel="noopener">FreeCEN Kilmartin 1841 transcript</a>
      </div>
      <div class="census-caveat">${c.caveat}</div>
      <button id="btn-ch-next-end" class="ch-primary-btn" type="button">What Really Happened Next →</button>
    `;
    document.getElementById("btn-ch-next-end")!.addEventListener("click", () => {
      soundFX.tap();
      chapter.nextEndCard();
      renderChapterModal();
    });
    return;
  }

  if (ph === "reveal") {
    const compLines =
      chapter.state.choicesMade.length > 0
        ? chapter.state.choicesMade.map((c) => c.historyNote).join(" ")
        : "You saw the croft through to June 1841; surviving Kilmartin records do not preserve their day-to-day choices.";
    chapterModalCard.innerHTML = `
      <div class="ch-eyebrow">Verified Family History · 1841–1877</div>
      <h2 class="ch-title serif">What Really Happened Next</h2>
      <div class="reveal-list">
        ${WHAT_HAPPENED_NEXT.map(
          (item) => `
          <div class="reveal-item">
            <div class="reveal-head">
              <span>${item.year}</span>
              <span class="badge badge-${item.badge}">${item.badge}</span>
            </div>
            <div>${item.text}</div>
          </div>
        `
        ).join("")}
      </div>
      <div class="census-caveat" style="color:#f4dfae;background:rgba(218,176,92,0.14);border-color:rgba(236,202,138,0.4);">
        <strong>Your Year vs. History:</strong> ${compLines}
      </div>
      <button id="btn-ch-next-end" class="ch-primary-btn" type="button">Chapter Summary →</button>
    `;
    document.getElementById("btn-ch-next-end")!.addEventListener("click", () => {
      soundFX.tap();
      chapter.nextEndCard();
      renderChapterModal();
    });
    return;
  }

  if (ph === "summary") {
    const r = chapter.state.resources;
    const choicesHtml =
      chapter.state.choicesMade.length > 0
        ? chapter.state.choicesMade.map((c) => `<li>${c.logLabel}</li>`).join("")
        : "<li>Weathered all four seasons to June 1841</li>";
    chapterModalCard.innerHTML = `
      <div class="ch-eyebrow">Chapter 1 Complete · Torranmore 1840–1841</div>
      <h2 class="ch-title serif">The Croft Reaches the Census</h2>
      <div class="summary-grid">
        <div class="summary-stat">Chores Done<strong>${chapter.state.choresCompleted}</strong></div>
        <div class="summary-stat">Final Spirits<strong>${Math.round(r.spirits)} / 100</strong></div>
        <div class="summary-stat">Food & Peat<strong>${Math.round(r.food)} · ${Math.round(r.peat)}</strong></div>
        <div class="summary-stat">Coins Left<strong>${Math.round(r.shillings)}</strong></div>
      </div>
      <div class="reveal-item" style="margin-bottom:12px;">
        <div class="reveal-head"><span>Choices Made</span></div>
        <ul style="margin:4px 0 0 16px;padding:0;">${choicesHtml}</ul>
      </div>
      <div class="ch-btn-stack">
        <div class="ch-row-btns">
          <button id="btn-ch-replay" class="ch-primary-btn" type="button">Replay Chapter</button>
          <button id="btn-ch-summary-share" class="ch-secondary-btn" type="button">Share Link ↗</button>
        </div>
        <button id="btn-ch-explore" class="ch-secondary-btn" type="button">Explore Croft Free</button>
      </div>
    `;
    document.getElementById("btn-ch-replay")!.addEventListener("click", () => {
      soundFX.seasonChange();
      chapter.reset(true);
      householdScene.applySeason("spring");
      renderChapterHud();
      renderChoreTray();
      renderChapterModal();
    });
    document.getElementById("btn-ch-summary-share")!.addEventListener("click", () => { void shareChapterLink(); });
    document.getElementById("btn-ch-explore")!.addEventListener("click", () => {
      soundFX.tap();
      chapter.nextEndCard();
      renderChapterHud();
      renderChoreTray();
      renderChapterModal();
    });
  }
}

function chooseChapterEvent(optionId: string): void {
  soundFX.tap();
  haptic(16);
  const res = chapter.chooseEventOption(optionId);
  if (res.nextSeason) {
    householdScene.applySeason(chapter.currentSeason.id);
    soundFX.seasonChange();
  }
  renderChapterHud();
  renderChoreTray();
  renderChapterModal();
}

function handleAdvanceSeason(): void {
  closePieMenu();
  const res = chapter.advanceSeason();
  if (res.seasonChanged) {
    householdScene.applySeason(chapter.currentSeason.id);
    soundFX.seasonChange();
    showToast(`${chapter.currentSeason.title} — ${chapter.currentSeason.subtitle}`, 2800);
  } else if (res.eventTriggered) {
    soundFX.eventBell();
  } else if (res.reachedCensus) {
    householdScene.applySeason("census");
    soundFX.censusChord();
  }
  renderChapterHud();
  renderChoreTray();
  renderChapterModal();
}

async function shareChapterLink(): Promise<string> {
  const shareablePeople = filterLivingPeopleForShare(activePeople);
  const url = buildChapterShareUrl();
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    }
  } catch {}
  soundFX.tap();
  showToast(`Link copied · Living hidden (${shareablePeople.length} historical profiles)`);
  return url;
}

function createScene(setting: HouseholdSetting): HouseholdScene {
  return new HouseholdScene(
    mount,
    getCoupleForSetting(setting),
    {
      onSelectCharacter: (ch) => {
        closePieMenu();
        updatePersonStrip(ch);
        if (!isChapterMode()) {
          showSpeech(ch.person.name, ch.spokenLine);
        } else {
          renderChoreTray();
        }
        haptic(12);
      },
      onCharacterActivity: (ch) => {
        if (ch.id === householdScene.selectedCharId) {
          updatePersonStrip(ch);
        }
      },
      onGroundWalkCommand: (ch) => {
        closePieMenu();
        updatePersonStrip(ch);
        if (isChapterMode()) renderChoreTray();
      },
      onChoreComplete: (ch, chore) => handleChoreComplete(ch, chore),
      onTapInteractable: (item, sx, sy) => openPieMenu(item, sx, sy),
      onQueueChanged: (ch) => {
        if (ch.id === householdScene.selectedCharId) renderActionQueue(ch);
      },
    },
    { captureMode, mediaBase: "../media/", setting }
  );
}

let householdScene = createScene(activeSetting);
updatePersonStrip(householdScene.getSelectedCharacter());
if (activeSetting === "scotland" && chapter.state.phase !== "free") {
  householdScene.applySeason(
    chapter.state.phase === "record" || chapter.state.phase === "reveal" || chapter.state.phase === "summary"
      ? "census"
      : chapter.currentSeason.id
  );
}

// Resource pill tooltips on tap
document.querySelectorAll<HTMLButtonElement>(".res-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    soundFX.tap();
    showToast(pill.dataset.tip || "", 2800);
  });
});

btnGoalsToggle.addEventListener("click", () => {
  soundFX.tap();
  setGoalsExpanded(!goalsExpanded);
});

btnPickAnnabella.addEventListener("click", () => {
  soundFX.tap();
  const id = btnPickAnnabella.dataset.char || "annabella-mcpherson";
  householdScene.selectCharacter(id);
  renderChoreTray();
});
btnPickDugald.addEventListener("click", () => {
  soundFX.tap();
  const id = btnPickDugald.dataset.char || "dugald-mclean";
  householdScene.selectCharacter(id);
  renderChoreTray();
});
btnEndSeason.addEventListener("click", () => handleAdvanceSeason());
btnRecenter.addEventListener("click", () => {
  soundFX.tap();
  haptic(12);
  householdScene.focusOnSelected();
});

// Unified Menu Drawer
function setMenuOpen(open: boolean): void {
  if (open) closePieMenu();
  menuModal.classList.toggle("hidden", !open);
}
btnMenu.addEventListener("click", () => { soundFX.tap(); setMenuOpen(true); });
document.getElementById("btn-close-menu")!.addEventListener("click", () => setMenuOpen(false));
menuModal.addEventListener("click", (e) => { if (e.target === menuModal) setMenuOpen(false); });

document.getElementById("menu-btn-records")!.addEventListener("click", () => {
  setMenuOpen(false);
  openRecordModal(householdScene.getSelectedCharacter().person);
});
document.getElementById("menu-btn-tree")!.addEventListener("click", () => {
  setMenuOpen(false);
  setTreeOpen(true);
});
document.getElementById("menu-btn-gedcom")!.addEventListener("click", () => {
  setMenuOpen(false);
  gedcomModal.classList.remove("hidden");
});
document.getElementById("menu-btn-share")!.addEventListener("click", () => {
  setMenuOpen(false);
  void shareChapterLink();
});
document.getElementById("menu-btn-sound")!.addEventListener("click", () => {
  soundFX.muted = !soundFX.muted;
  menuSoundLbl.textContent = soundFX.muted ? "Sound: Off" : "Sound: On";
});
document.getElementById("menu-btn-setting")!.addEventListener("click", () => {
  setMenuOpen(false);
  void switchHousehold(activeSetting === "scotland" ? "ontario" : "scotland");
});
document.getElementById("menu-btn-replay")!.addEventListener("click", () => {
  setMenuOpen(false);
  if (activeSetting !== "scotland") {
    void switchHousehold("scotland").then(() => {
      chapter.reset(true);
      householdScene.applySeason("spring");
      renderChapterHud();
      renderChoreTray();
      renderChapterModal();
    });
  } else {
    chapter.reset(true);
    householdScene.applySeason("spring");
    renderChapterHud();
    renderChoreTray();
    renderChapterModal();
  }
});

// Live chapter loop
if (!captureMode) {
  let lastChTs = performance.now();
  let hudAccum = 0;
  const tickChapter = (now: number) => {
    const dt = Math.min(0.1, (now - lastChTs) / 1000);
    lastChTs = now;
    if (isChapterMode()) {
      const res = chapter.tick(dt);
      if (res.seasonChanged) {
        householdScene.applySeason(chapter.currentSeason.id);
        soundFX.seasonChange();
        renderChapterHud();
      } else if (res.eventTriggered) {
        soundFX.eventBell();
        renderChapterHud();
        renderChapterModal();
      } else if (res.reachedCensus) {
        householdScene.applySeason("census");
        soundFX.censusChord();
        renderChapterHud();
        renderChapterModal();
      } else {
        hudAccum += dt;
        if (hudAccum >= 0.25) {
          hudAccum = 0;
          renderChapterHud();
        }
      }
      updateWorldOverlay();
    }
    requestAnimationFrame(tickChapter);
  };
  requestAnimationFrame(tickChapter);
}

// Timeline scrubber (Ontario / Free Explore)
function setTimelineYear(y: number): void {
  timelineSlider.value = String(y);
  householdScene.applyTimelineYear(y);
  if (activeSetting === "ontario") {
    eraPill.textContent = `Aldborough, Ontario · ${y}`;
    eraNote.textContent = "1851/52 Aldborough Census — John Kennedy & Nancy (Ann) McLean";
  } else {
    eraPill.textContent = `Kilmartin, Argyll · ${y}`;
    eraNote.textContent = "1841 Scotland Census — Torranmore croft";
  }
  let closestEl: Element | null = null;
  let bestDiff = 999;
  for (const el of timelineTicks) {
    el.classList.remove("active");
    const ty = Number(el.getAttribute("data-y"));
    if (Math.abs(ty - y) < bestDiff) { bestDiff = Math.abs(ty - y); closestEl = el; }
  }
  if (closestEl) closestEl.classList.add("active");
}

async function switchHousehold(setting: HouseholdSetting): Promise<void> {
  if (setting === activeSetting) return;
  closePieMenu();
  activeSetting = setting;
  document.title =
    activeSetting === "ontario"
      ? "Aldborough Homestead 1850s — Garretson Roots"
      : "Kilmartin Household 1841 — Garretson Roots";
  speechBubble.classList.add("hidden");
  householdScene.dispose();
  householdScene = createScene(activeSetting);
  updatePersonStrip(householdScene.getSelectedCharacter());
  if (activeSetting === "ontario") setTimelineYear(1852);
  else if (isChapterMode()) householdScene.applySeason(chapter.currentSeason.id);
  else setTimelineYear(1841);
  renderChapterHud();
  renderChoreTray();
  renderChapterModal();
  renderTreePanel();
  await householdScene.ready();
}

renderChapterHud();
renderChoreTray();
renderChapterModal();

timelineSlider.addEventListener("input", () => setTimelineYear(Number(timelineSlider.value)));
for (const el of timelineTicks) el.addEventListener("click", () => setTimelineYear(Number(el.getAttribute("data-y"))));

// Cutaway Walls 3-state toggle
const wallModes: WallMode[] = ["auto", "down", "up"];
const wallLabels: Record<WallMode, string> = { auto: "Auto", down: "Down", up: "Up" };
let wallIdx = 0;

function setWallModeUI(mode: WallMode): void {
  wallIdx = wallModes.indexOf(mode);
  if (wallIdx < 0) wallIdx = 0;
  householdScene.setWallMode(mode);
  menuWallsLbl.textContent = `Walls: ${wallLabels[mode]}`;
}

document.getElementById("menu-btn-walls")!.addEventListener("click", () => {
  wallIdx = (wallIdx + 1) % wallModes.length;
  setWallModeUI(wallModes[wallIdx]);
});

const todPresets: Array<{ label: string; t: number }> = [
  { label: "Gold", t: 0.56 },
  { label: "Dusk", t: 0.78 },
  { label: "Night", t: 0.96 },
  { label: "Dawn", t: 0.04 },
  { label: "Noon", t: 0.28 },
];
let todIdx = 0;
document.getElementById("menu-btn-tod")!.addEventListener("click", () => {
  todIdx = (todIdx + 1) % todPresets.length;
  const p = todPresets[todIdx];
  menuTodLbl.textContent = `Light: ${p.label}`;
  householdScene.applyTimeOfDay(p.t);
});

// Record & Sources Sheet
function openRecordModal(person: HouseholdPerson): void {
  recName.textContent = person.name;
  recDates.textContent = `Born: ${person.birth || "Unknown"} · Died: ${person.death || "Unknown"}`;
  const byId = new Map(activePeople.map((p) => [p.id, p]));
  const parentNames =
    person.parents && person.parents.length
      ? person.parents.map((pid) => byId.get(pid)?.name || pid).join(" & ")
      : "Unknown (unproven in primary records)";
  const recHtml =
    person.records && person.records.length
      ? person.records
          .map(
            (r) => `
          <div class="record-box">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong>${r.title}</strong>
              <span class="badge badge-${r.confidence || "LEAD"}">${r.confidence || "LEAD"}</span>
            </div>
            <div class="record-quote">"${r.quote}"</div>
            <div class="record-cite">${r.sourceType || ""} ${r.citation || ""}</div>
          </div>
        `
          )
          .join("")
      : `<div class="record-box">No primary record quotes attached yet.</div>`;

  recBody.innerHTML = `
    <div style="margin-bottom:8px;">
      <span class="badge badge-${person.confidence || "LEAD"}">${person.confidence || "LEAD"}</span>
      <span style="font-size:11px;color:rgba(243,236,224,0.68);margin-left:6px;">${person.line}</span>
    </div>
    <p style="margin:6px 0;">${person.story || "No narrative recorded."}</p>
    <div style="font-size:12px;margin:8px 0;color:rgba(243,236,224,0.82);">
      <strong>Parents:</strong> ${parentNames}<br/>
      <strong>Places:</strong> ${person.places && person.places.length ? person.places.join(" · ") : "Unknown"}
    </div>
    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#e4be74;margin-top:12px;">Records & Exact Quotes</div>
    ${recHtml}
    ${
      person.conflicts
        ? `<div class="record-box" style="border-color:rgba(232,140,98,0.4);"><strong style="color:#f4b08a;">What argues against / gaps:</strong><div style="font-size:12px;margin-top:3px;">${person.conflicts}</div></div>`
        : ""
    }
  `;
  recordModal.classList.remove("hidden");
}

stripPortraitBtn.addEventListener("click", () => openRecordModal(householdScene.getSelectedCharacter().person));
document.getElementById("btn-close-rec")!.addEventListener("click", () => recordModal.classList.add("hidden"));
recordModal.addEventListener("click", (e) => { if (e.target === recordModal) recordModal.classList.add("hidden"); });

// Family Tree Panel
function populateLineFilter(): void {
  const lines = Array.from(new Set(activePeople.map((p) => p.line || "Unknown")));
  treeLineFilter.innerHTML =
    `<option value="ALL">All lines (${activePeople.length})</option>` +
    lines.map((l) => `<option value="${l}">${l}</option>`).join("");
}

function renderTreePanel(): void {
  const q = treeSearch.value.trim().toLowerCase();
  const line = treeLineFilter.value || "ALL";
  const filtered = activePeople.filter((p) => {
    if (line !== "ALL" && p.line !== line) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || (p.places || []).join(" ").toLowerCase().includes(q);
  });
  const activeIds = new Set(householdScene.characters.map((c) => c.person.id));
  treeBody.innerHTML = "";
  const ordered = [...filtered.filter((p) => activeIds.has(p.id)), ...filtered.filter((p) => !activeIds.has(p.id))];
  for (const p of ordered) {
    const row = document.createElement("div");
    row.className = "tree-node" + (activeIds.has(p.id) ? " active-croft" : "");
    row.innerHTML = `
      <div class="tree-avatar">${initials(p.name)}</div>
      <div class="tree-meta">
        <div class="tree-name">${p.name}</div>
        <div class="tree-dates">${p.birth} – ${p.death}</div>
      </div>
      <span class="badge badge-${p.confidence || "LEAD"}">${p.confidence || "LEAD"}</span>
    `;
    row.addEventListener("click", () => {
      const ch = householdScene.characters.find((c) => c.person.id === p.id);
      if (ch) { householdScene.selectCharacter(ch.id); setTreeOpen(false); }
      else openRecordModal(p);
    });
    treeBody.appendChild(row);
  }
}

function setTreeOpen(open: boolean): void {
  treePanel.classList.toggle("hidden", !open);
  if (open) { speechBubble.classList.add("hidden"); renderTreePanel(); }
}

document.getElementById("btn-close-tree")!.addEventListener("click", () => setTreeOpen(false));
treeSearch.addEventListener("input", renderTreePanel);
treeLineFilter.addEventListener("change", renderTreePanel);
populateLineFilter();
renderTreePanel();

// GEDCOM Import
function applyGedcomText(text: string, label: string): number {
  const parsed = parseGedcom(text);
  if (!parsed.length) { gedcomStatus.textContent = "No INDI records found in that file."; return 0; }
  activePeople = parsed;
  householdScene.applyImportedHousehold(parsed);
  updatePersonStrip(householdScene.getSelectedCharacter());
  treePanelTitle.textContent = "IMPORTED GEDCOM TREE";
  treePanelSub.textContent = `${label} · ${parsed.length} people (client-side only)`;
  populateLineFilter();
  renderTreePanel();
  gedcomStatus.textContent = `Loaded ${parsed.length} people from ${label}. Household & Family Tree updated.`;
  return parsed.length;
}
document.getElementById("btn-close-gedcom")!.addEventListener("click", () => gedcomModal.classList.add("hidden"));
gedcomModal.addEventListener("click", (e) => { if (e.target === gedcomModal) gedcomModal.classList.add("hidden"); });
gedcomFileInput.addEventListener("change", async () => {
  const f = gedcomFileInput.files?.[0];
  if (f) applyGedcomText(await f.text(), f.name);
});
document.getElementById("btn-load-sample-ged")!.addEventListener("click", () => {
  applyGedcomText(buildSampleGedcomFromAncestors(defaultPeople), "kilmartin_sample.ged");
});
document.getElementById("btn-reset-tree")!.addEventListener("click", () => {
  activePeople = [...defaultPeople];
  householdScene.applyImportedHousehold([annabella, dugald]);
  updatePersonStrip(householdScene.getSelectedCharacter());
  treePanelTitle.textContent = "THE MCLEAN HOUSEHOLD";
  treePanelSub.textContent = `Kilmartin Parish · Real verified tree (${defaultPeople.length} deceased ancestors)`;
  populateLineFilter();
  renderTreePanel();
  gedcomStatus.textContent = "Restored full verified 137-ancestor tree.";
});

// Automated HUD Overlap & Out-of-Bounds Audit
function auditHudLayout(): {
  width: number; height: number; overlaps: string[]; outOfBounds: string[]; checkedCount: number;
} {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const selectors = [
    ".ch-top-row",
    ".ch-goals-bar",
    "#ch-goals-panel",
    "#ch-hardship-banner",
    ".person-strip",
    "#chore-buttons",
    ".res-pill",
    "#btn-goals-toggle",
    "#btn-end-season",
    "#strip-portrait-btn",
    "#btn-recenter",
    "#btn-menu",
    ".chore-btn",
    ".pie-center",
    ".pie-action",
    ".queue-chip",
    "#action-queue",
  ];
  const els: Array<{ label: string; el: HTMLElement; r: DOMRect }> = [];
  for (const sel of selectors) {
    document.querySelectorAll<HTMLElement>(sel).forEach((el, idx) => {
      if (el.closest(".hidden")) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      els.push({ label: `${sel}[${idx}]`, el, r });
    });
  }
  const outOfBounds: string[] = [];
  const overlaps: string[] = [];
  for (const item of els) {
    if (item.r.left < -1 || item.r.top < -1 || item.r.right > w + 1 || item.r.bottom > h + 1) {
      outOfBounds.push(`${item.label}: [${Math.round(item.r.left)},${Math.round(item.r.top)},${Math.round(item.r.right)},${Math.round(item.r.bottom)}] vs ${w}x${h}`);
    }
  }
  for (let i = 0; i < els.length; i++) {
    for (let j = i + 1; j < els.length; j++) {
      const a = els[i], b = els[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 1.5 && oy > 1.5) {
        overlaps.push(`${a.label} overlaps ${b.label} by ${Math.round(ox)}x${Math.round(oy)}px`);
      }
    }
  }
  return { width: w, height: h, overlaps, outOfBounds, checkedCount: els.length };
}

// Deterministic Capture & Test Hook
(window as any).__HOUSEHOLD_CAPTURE__ = {
  ready: async () => {
    await householdScene.ready();
    householdScene.step(1 / 30);
    updateWorldOverlay();
    return true;
  },
  step: (dt = 1 / 30) => {
    householdScene.step(dt);
    if (isChapterMode()) {
      const res = chapter.tick(dt);
      if (res.seasonChanged) householdScene.applySeason(chapter.currentSeason.id);
      if (res.reachedCensus) householdScene.applySeason("census");
      renderChapterHud();
      if (res.eventTriggered || res.reachedCensus) renderChapterModal();
      updateWorldOverlay();
    }
    updatePersonStrip(householdScene.getSelectedCharacter());
  },
  getPerf: () => householdScene.getPerfStats(),
  getStructureState: () => householdScene.getStructureState(),
  getScene: () => householdScene.scene,
  getSetting: () => activeSetting,
  setHousehold: (s: HouseholdSetting) => switchHousehold(s),
  setCameraDesired: (s: any) => householdScene.dioramaCam.setDesired(s),
  setCameraImmediate: (s: any) => {
    householdScene.dioramaCam.setImmediate(s);
    householdScene.dioramaCam.update(1, householdScene.camera);
    updateWorldOverlay();
  },
  recenter: () => householdScene.focusOnSelected(),
  setWallMode: (m: WallMode) => setWallModeUI(m),
  selectCharacter: (id: string) => {
    const ch = householdScene.selectCharacter(id);
    if (isChapterMode()) renderChoreTray();
    return Boolean(ch);
  },
  hideSpeech: () => speechBubble.classList.add("hidden"),
  walkTo: (x: number, z: number) => householdScene.commandWalkTo(x, z),
  setTreeOpen: (open: boolean) => setTreeOpen(open),
  setMenuOpen: (open: boolean) => setMenuOpen(open),
  setGoalsExpanded: (open: boolean) => setGoalsExpanded(open),
  setTimelineYear: (y: number) => setTimelineYear(y),
  setTimeOfDay: (t: number) => householdScene.applyTimeOfDay(t),
  loadSampleGedcom: () => applyGedcomText(buildSampleGedcomFromAncestors(defaultPeople), "kilmartin_sample.ged"),
  // Sims-style interaction & audit hooks
  openPieMenu: (interactableId: string) => {
    const item = INTERACTABLES.find((i) => i.id === interactableId);
    if (!item) return false;
    const sp = householdScene.getInteractableScreenPos(item.id);
    openPieMenu(item, sp.x, sp.y);
    return true;
  },
  closePieMenu: () => closePieMenu(),
  getPieVisible: () => !pieMenu.classList.contains("hidden"),
  getQueue: (charId: string) => householdScene.getCharQueue(charId).map((c) => c.id),
  queueChore: (choreId: string) => queueChoreForPerson(choreId),
  cancelQueuedChore: (charId: string, idx: number) => {
    const ok = householdScene.cancelQueuedChore(charId, idx);
    updatePersonStrip(householdScene.getSelectedCharacter());
    renderChoreTray();
    updateWorldOverlay();
    return ok;
  },
  auditHudLayout: () => auditHudLayout(),
  // Chapter 1 hooks
  getChapterState: () => ({
    phase: chapter.state.phase,
    introStep: chapter.state.introStep,
    season: chapter.currentSeason.id,
    seasonTitle: chapter.currentSeason.title,
    seasonTimeLeft: chapter.seasonTimeLeft,
    resources: { ...chapter.state.resources },
    goalsMet: chapter.areSeasonGoalsMet(),
    goalProgress: { ...chapter.state.goalProgress },
    choresCompleted: chapter.state.choresCompleted,
    activeEventId: chapter.state.activeEventId,
    choicesMade: [...chapter.state.choicesMade],
  }),
  nextIntro: () => {
    chapter.nextIntro();
    if (chapter.state.phase === "playing") householdScene.applySeason(chapter.currentSeason.id);
    renderChapterHud();
    renderChoreTray();
    renderChapterModal();
    return chapter.state.phase;
  },
  skipIntro: () => {
    chapter.skipIntro();
    householdScene.applySeason(chapter.currentSeason.id);
    renderChapterHud();
    renderChoreTray();
    renderChapterModal();
    return chapter.state.phase;
  },
  assignChore: (choreId: string) => queueChoreForPerson(choreId),
  fastForwardChore: (charId: string) => {
    const ok = householdScene.fastForwardChore(charId);
    householdScene.step(0.05);
    renderChapterHud();
    renderChoreTray();
    updatePersonStrip(householdScene.getSelectedCharacter());
    updateWorldOverlay();
    return ok;
  },
  advanceSeason: () => {
    handleAdvanceSeason();
    return { phase: chapter.state.phase, season: chapter.currentSeason.id, event: chapter.state.activeEventId };
  },
  triggerEvent: (id: ChapterEvent["id"]) => {
    chapter.triggerEvent(id);
    renderChapterHud();
    renderChapterModal();
  },
  chooseEventOption: (optionId: string) => {
    chooseChapterEvent(optionId);
    return { phase: chapter.state.phase, season: chapter.currentSeason.id };
  },
  nextEndCard: () => {
    const ph = chapter.nextEndCard();
    renderChapterHud();
    renderChoreTray();
    renderChapterModal();
    return ph;
  },
  replayChapter: () => {
    chapter.reset(true);
    householdScene.applySeason("spring");
    renderChapterHud();
    renderChoreTray();
    renderChapterModal();
    return chapter.state.phase;
  },
  shareChapter: () => shareChapterLink(),
  getState: () => ({
    setting: activeSetting,
    selected: householdScene.getSelectedCharacter().person.name,
    activity: householdScene.getSelectedCharacter().activityText,
    pos: householdScene.getSelectedCharacter().root.position.toArray(),
    wallMode: householdScene.croft.wallMode,
    timeOfDay: householdScene.timeOfDay,
    treeCount: activePeople.length,
    chapterPhase: chapter.state.phase,
    chapterSeason: chapter.currentSeason.id,
  }),
};
