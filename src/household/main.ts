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
  INTRO_CARDS,
  CENSUS_RECORD_CARD,
  WHAT_HAPPENED_NEXT,
  buildChapterShareUrl,
  filterLivingPeopleForShare,
  type ChoreDef,
  type ChapterEvent,
} from "./ChapterEngine";
import { soundFX } from "./SoundFX";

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

const annabella =
  defaultPeople.find((p) => p.id === "annabella-mcpherson") || defaultPeople[0];
const dugald =
  defaultPeople.find((p) => p.id === "dugald-mclean") || defaultPeople[1] || defaultPeople[0];
const nancy =
  defaultPeople.find((p) => p.id === "nancy-ann-mclean") || annabella;
const johnKennedy =
  defaultPeople.find((p) => p.id === "john-kennedy") || dugald;

const params = new URLSearchParams(window.location.search);
const captureMode = params.get("capture") === "1";
let activeSetting: HouseholdSetting =
  params.get("household") === "ontario" ? "ontario" : "scotland";

const chapter = new ChapterEngine(captureMode);

const mount = document.getElementById("scene-mount")!;
const worldOverlay = document.getElementById("world-overlay")!;
const topTimeline = document.getElementById("top-timeline")!;
const timelineSlider = document.getElementById("timeline-slider") as HTMLInputElement;
const timelineTicks = Array.from(document.querySelectorAll("#timeline-ticks span"));
const eraPill = document.getElementById("era-pill")!;
const eraNote = document.getElementById("era-note")!;
const speechBubble = document.getElementById("speech-bubble")!;
const speechSpeaker = document.getElementById("speech-speaker")!;
const speechText = document.getElementById("speech-text")!;
const hintToast = document.getElementById("hint-toast")!;
const shareToast = document.getElementById("share-toast")!;

// Chapter 1 HUD elements
const chapterTopHud = document.getElementById("chapter-top-hud")!;
const chapterSettingBar = document.getElementById("chapter-setting-bar")!;
const chSeasonTitle = document.getElementById("ch-season-title")!;
const chSeasonTimer = document.getElementById("ch-season-timer")!;
const resFoodEl = document.getElementById("res-food")!;
const resPeatEl = document.getElementById("res-peat")!;
const resShillingsEl = document.getElementById("res-shillings")!;
const resSpiritsEl = document.getElementById("res-spirits")!;
const chGoalsList = document.getElementById("ch-goals-list")!;
const btnEndSeason = document.getElementById("btn-end-season")!;
const chHardshipBanner = document.getElementById("ch-hardship-banner")!;
const btnChShare = document.getElementById("btn-ch-share")!;
const btnChMute = document.getElementById("btn-ch-mute")!;
const choreBarWrap = document.getElementById("chore-bar-wrap")!;
const btnPickAnnabella = document.getElementById("btn-pick-annabella")!;
const btnPickDugald = document.getElementById("btn-pick-dugald")!;
const choreButtonsEl = document.getElementById("chore-buttons")!;
const chapterModal = document.getElementById("chapter-modal")!;
const chapterModalCard = document.getElementById("chapter-modal-card")!;
const btnChScotland = document.getElementById("btn-ch-scotland")!;
const btnChOntario = document.getElementById("btn-ch-ontario")!;

const portraitCard = document.getElementById("portrait-card")!;
const cardPortrait = document.getElementById("card-portrait")!;
const cardName = document.getElementById("card-name")!;
const cardSub = document.getElementById("card-sub")!;
const cardActivity = document.getElementById("card-activity")!;
const barWarmth = document.getElementById("bar-warmth")!;
const barEnergy = document.getElementById("bar-energy")!;

const btnWalls = document.getElementById("btn-walls")!;
const wallsLbl = document.getElementById("walls-lbl")!;
const btnTree = document.getElementById("btn-tree")!;
const btnGedcom = document.getElementById("btn-gedcom")!;
const btnTod = document.getElementById("btn-tod")!;
const todLbl = document.getElementById("tod-lbl")!;
const btnSetScotland = document.getElementById("btn-set-scotland")!;
const btnSetOntario = document.getElementById("btn-set-ontario")!;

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
let shareToastTimer: number | null = null;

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
      // Crop upper bust/head area & chroma-key green backdrop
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
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function showSpeech(speaker: string, text: string, ms = 5500): void {
  speechSpeaker.textContent = speaker;
  speechText.textContent = text;
  speechBubble.classList.remove("hidden");
  if (speechHideTimer !== null) window.clearTimeout(speechHideTimer);
  if (!captureMode) {
    speechHideTimer = window.setTimeout(() => speechBubble.classList.add("hidden"), ms);
  }
}

function showShareToast(msg: string): void {
  shareToast.textContent = msg;
  shareToast.classList.remove("hidden");
  if (shareToastTimer !== null) window.clearTimeout(shareToastTimer);
  shareToastTimer = window.setTimeout(() => shareToast.classList.add("hidden"), 2600);
}

function updatePortraitCard(ch: HouseholdCharacter): void {
  cardName.textContent = ch.person.name;
  cardSub.textContent = ch.roleLabel;
  cardActivity.textContent = ch.activityText;
  barWarmth.style.width = Math.round(ch.warmth * 100) + "%";
  barEnergy.style.width = Math.round(ch.energy * 100) + "%";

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

function spawnFloatingPopups(charId: string, pops: Array<{ label: string; positive: boolean }>): void {
  const pos = householdScene.getCharacterScreenPos(charId);
  const baseX = pos.visible ? Math.max(60, Math.min(window.innerWidth - 60, pos.x)) : window.innerWidth * 0.5;
  const baseY = pos.visible ? Math.max(120, Math.min(window.innerHeight - 160, pos.y - 18)) : window.innerHeight * 0.45;
  pops.forEach((p, idx) => {
    const el = document.createElement("div");
    el.className = "float-pop" + (p.positive ? "" : " neg");
    el.textContent = p.label;
    el.style.left = `${baseX + (idx - (pops.length - 1) * 0.5) * 34}px`;
    el.style.top = `${baseY - idx * 20}px`;
    worldOverlay.appendChild(el);
    window.setTimeout(() => el.remove(), 1700);
  });
}

// Progress pills keyed by character id
const progPills = new Map<string, { wrap: HTMLDivElement; label: HTMLDivElement; fill: HTMLDivElement }>();

function updateWorldOverlay(): void {
  if (!isChapterMode() || chapter.state.phase !== "playing") {
    for (const p of progPills.values()) p.wrap.classList.add("hidden");
    return;
  }
  for (const ch of householdScene.characters) {
    let pill = progPills.get(ch.id);
    if (!pill) {
      const wrap = document.createElement("div");
      wrap.className = "char-prog-pill hidden";
      const label = document.createElement("div");
      label.className = "char-prog-label";
      const track = document.createElement("div");
      track.className = "char-prog-track";
      const fill = document.createElement("div");
      fill.className = "char-prog-fill";
      track.appendChild(fill);
      wrap.appendChild(label);
      wrap.appendChild(track);
      worldOverlay.appendChild(wrap);
      pill = { wrap, label, fill };
      progPills.set(ch.id, pill);
    }
    const sp = householdScene.getCharacterScreenPos(ch.id);
    if (sp.working && sp.visible) {
      pill.wrap.classList.remove("hidden");
      pill.wrap.style.left = `${Math.max(54, Math.min(window.innerWidth - 54, sp.x))}px`;
      pill.wrap.style.top = `${Math.max(108, Math.min(window.innerHeight - 150, sp.y))}px`;
      pill.label.textContent = sp.choreLabel;
      pill.fill.style.width = `${Math.round(sp.progress * 100)}%`;
    } else {
      pill.wrap.classList.add("hidden");
    }
  }
}

function choreEffectsShort(c: ChoreDef): string {
  const parts: string[] = [];
  if (c.effects.food) parts.push(`${c.effects.food > 0 ? "+" : ""}${c.effects.food}🥔`);
  if (c.effects.peat) parts.push(`${c.effects.peat > 0 ? "+" : ""}${c.effects.peat}🔥`);
  if (c.effects.shillings) parts.push(`${c.effects.shillings > 0 ? "+" : ""}${c.effects.shillings}s`);
  if (c.effects.spirits && parts.length < 2) parts.push(`${c.effects.spirits > 0 ? "+" : ""}${c.effects.spirits}✨`);
  return parts.join(" ");
}

function renderChoreBar(): void {
  const sel = householdScene.getSelectedCharacter();
  btnPickAnnabella.classList.toggle("active", sel.id === "annabella-mcpherson");
  btnPickDugald.classList.toggle("active", sel.id === "dugald-mclean");

  const chores = chapter.getChoresForChar(sel.id);
  choreButtonsEl.innerHTML = "";
  for (const c of chores) {
    const btn = document.createElement("button");
    btn.className = "chore-btn" + (sel.activeChore?.id === c.id ? " working" : "");
    btn.dataset.choreId = c.id;
    btn.innerHTML = `
      <span class="cb-ico">${c.icon}</span>
      <span class="cb-name">${c.shortName}</span>
      <span class="cb-fx">${choreEffectsShort(c)}</span>
    `;
    btn.addEventListener("click", () => {
      assignChoreToSelected(c.id);
    });
    choreButtonsEl.appendChild(btn);
  }
}

function assignChoreToSelected(choreId: string): boolean {
  const chore = CHORES.find((c) => c.id === choreId);
  if (!chore) return false;
  if (householdScene.selectedCharId !== chore.charId) {
    householdScene.selectCharacter(chore.charId);
  }
  const ok = householdScene.assignChore(chore.charId, chore);
  if (ok) {
    soundFX.assign();
    hintToast.classList.add("hidden");
    renderChoreBar();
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
  renderChapterHud();
  renderChoreBar();
  if (chapter.state.phase === "event") {
    soundFX.eventBell();
    renderChapterModal();
  }
}

function renderChapterHud(): void {
  const active = isChapterMode();
  chapterTopHud.classList.toggle("hidden", !active);
  chapterSettingBar.classList.toggle("hidden", !active);
  choreBarWrap.classList.toggle("hidden", !active || chapter.state.phase !== "playing");
  topTimeline.classList.toggle("hidden", active);

  if (!active) return;

  const s = chapter.currentSeason;
  chSeasonTitle.textContent = s.title;
  chSeasonTimer.textContent = formatTimer(chapter.seasonTimeLeft);

  const r = chapter.state.resources;
  resFoodEl.textContent = String(Math.round(r.food));
  resPeatEl.textContent = String(Math.round(r.peat));
  resShillingsEl.textContent = `${Math.round(r.shillings)}s`;
  resSpiritsEl.textContent = String(Math.round(r.spirits));

  resFoodEl.parentElement?.classList.toggle("low", r.food <= 14);
  resPeatEl.parentElement?.classList.toggle("low", r.peat <= 12);
  resSpiritsEl.parentElement?.classList.toggle("low", r.spirits <= 28);

  chGoalsList.innerHTML = s.goals
    .map((g) => {
      const cur = chapter.state.goalProgress[g.id] || 0;
      const done = cur >= g.target;
      return `<span class="goal-chip${done ? " done" : ""}">${done ? "✓ " : ""}${g.label} ${cur}/${g.target}</span>`;
    })
    .join("");

  const goalsMet = chapter.areSeasonGoalsMet();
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
  chapterModal.classList.remove("hidden");
  speechBubble.classList.add("hidden");

  if (ph === "intro") {
    const card = INTRO_CARDS[Math.min(chapter.state.introStep, INTRO_CARDS.length - 1)];
    chapterModalCard.innerHTML = `
      <div class="ch-eyebrow">${card.eyebrow}</div>
      <h2 class="ch-title serif">${card.title}</h2>
      <p class="ch-body">${card.body}</p>
      <div class="ch-btn-stack">
        <button id="btn-ch-intro-next" class="ch-primary-btn">${card.cta}</button>
      </div>
    `;
    document.getElementById("btn-ch-intro-next")!.addEventListener("click", () => {
      soundFX.tap();
      chapter.nextIntro();
      if (chapter.state.phase === "playing") {
        householdScene.applySeason(chapter.currentSeason.id);
        soundFX.seasonChange();
      }
      renderChapterHud();
      renderChoreBar();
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
          <button class="ch-choice-btn" data-opt="${o.id}">
            <div class="ch-choice-title">${o.title}</div>
            <div class="ch-choice-detail">${o.detail}</div>
          </button>
        `
          )
          .join("")}
      </div>
    `;
    chapterModalCard.querySelectorAll<HTMLButtonElement>(".ch-choice-btn").forEach((b) => {
      b.addEventListener("click", () => {
        chooseChapterEvent(b.dataset.opt!);
      });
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
      <button id="btn-ch-next-end" class="ch-primary-btn">What Really Happened Next →</button>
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
      <button id="btn-ch-next-end" class="ch-primary-btn">Chapter Summary →</button>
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
        <div class="summary-stat">Food & Peat<strong>${Math.round(r.food)}🥔 · ${Math.round(r.peat)}🔥</strong></div>
        <div class="summary-stat">Shillings Left<strong>${Math.round(r.shillings)}s</strong></div>
      </div>
      <div class="reveal-item" style="margin-bottom:12px;">
        <div class="reveal-head"><span>Choices Made</span></div>
        <ul style="margin:4px 0 0 16px;padding:0;">${choicesHtml}</ul>
      </div>
      <div class="ch-btn-stack">
        <div class="ch-row-btns">
          <button id="btn-ch-replay" class="ch-primary-btn">Replay Chapter</button>
          <button id="btn-ch-summary-share" class="ch-secondary-btn">Share Link ↗</button>
        </div>
        <button id="btn-ch-explore" class="ch-secondary-btn">Explore Croft Free</button>
      </div>
    `;
    document.getElementById("btn-ch-replay")!.addEventListener("click", () => {
      soundFX.seasonChange();
      chapter.reset(true);
      householdScene.applySeason("spring");
      renderChapterHud();
      renderChoreBar();
      renderChapterModal();
    });
    document.getElementById("btn-ch-summary-share")!.addEventListener("click", () => {
      void shareChapterLink();
    });
    document.getElementById("btn-ch-explore")!.addEventListener("click", () => {
      soundFX.tap();
      chapter.nextEndCard(); // -> "free"
      renderChapterHud();
      renderChapterModal();
    });
  }
}

function chooseChapterEvent(optionId: string): void {
  soundFX.tap();
  const res = chapter.chooseEventOption(optionId);
  if (res.nextSeason) {
    householdScene.applySeason(chapter.currentSeason.id);
    soundFX.seasonChange();
  }
  renderChapterHud();
  renderChoreBar();
  renderChapterModal();
}

function handleAdvanceSeason(): void {
  const res = chapter.advanceSeason();
  if (res.seasonChanged) {
    householdScene.applySeason(chapter.currentSeason.id);
    soundFX.seasonChange();
  } else if (res.eventTriggered) {
    soundFX.eventBell();
  } else if (res.reachedCensus) {
    householdScene.applySeason("census");
    soundFX.censusChord();
  }
  renderChapterHud();
  renderChoreBar();
  renderChapterModal();
}

async function shareChapterLink(): Promise<string> {
  // Run living-person privacy filter hook (all Kilmartin 1841 ancestors are deceased;
  // imported GEDCOM trees plug into this same filter before sharing).
  const shareablePeople = filterLivingPeopleForShare(activePeople);
  const url = buildChapterShareUrl();
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(url);
    }
  } catch {
    // clipboard unavailable in headless/insecure context
  }
  soundFX.tap();
  showShareToast(`Link copied · Living hidden (${shareablePeople.length} historical profiles)`);
  return url;
}

function createScene(setting: HouseholdSetting): HouseholdScene {
  return new HouseholdScene(
    mount,
    getCoupleForSetting(setting),
    {
      onSelectCharacter: (ch) => {
        updatePortraitCard(ch);
        if (!isChapterMode()) {
          showSpeech(ch.person.name, ch.spokenLine);
        } else {
          renderChoreBar();
        }
        hintToast.classList.add("hidden");
      },
      onCharacterActivity: (ch) => {
        if (ch.id === householdScene.selectedCharId) {
          updatePortraitCard(ch);
        }
      },
      onGroundWalkCommand: (ch) => {
        updatePortraitCard(ch);
        hintToast.classList.add("hidden");
        if (isChapterMode()) renderChoreBar();
      },
      onChoreComplete: (ch, chore) => handleChoreComplete(ch, chore),
    },
    { captureMode, mediaBase: "../media/", setting }
  );
}

let householdScene = createScene(activeSetting);
updatePortraitCard(householdScene.getSelectedCharacter());
if (activeSetting === "scotland" && chapter.state.phase !== "free") {
  householdScene.applySeason(chapter.state.phase === "record" || chapter.state.phase === "reveal" || chapter.state.phase === "summary" ? "census" : chapter.currentSeason.id);
}

btnPickAnnabella.addEventListener("click", () => {
  soundFX.tap();
  householdScene.selectCharacter("annabella-mcpherson");
  renderChoreBar();
});
btnPickDugald.addEventListener("click", () => {
  soundFX.tap();
  householdScene.selectCharacter("dugald-mclean");
  renderChoreBar();
});
btnEndSeason.addEventListener("click", () => handleAdvanceSeason());
btnChShare.addEventListener("click", () => { void shareChapterLink(); });
btnChMute.addEventListener("click", () => {
  soundFX.muted = !soundFX.muted;
  btnChMute.textContent = soundFX.muted ? "🔇" : "🔊";
});

// Live chapter loop (skipped in deterministic capture mode, where __HOUSEHOLD_CAPTURE__.step drives it)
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

// Timeline scrubber
function setTimelineYear(y: number): void {
  timelineSlider.value = String(y);
  householdScene.applyTimelineYear(y);
  if (activeSetting === "ontario") {
    eraPill.textContent = `Aldborough, Ontario · ${y}`;
    if (y < 1848) eraNote.textContent = "Before crossing from Kilmartin, Scotland to Elgin County";
    else if (y <= 1855) eraNote.textContent = "1851/52 Aldborough Census — John Kennedy & Nancy (Ann) McLean";
    else if (y <= 1887) eraNote.textContent = "Lot 5, Concession 2 — clearing the maple & beech homestead";
    else eraNote.textContent = "Later Ontario generations (Purcell & Clachan cemeteries)";
  } else {
    eraPill.textContent = `Kilmartin, Argyll · ${y}`;
    if (y < 1820) eraNote.textContent = "Early Argyllshire years (parents unproven in records)";
    else if (y <= 1846) eraNote.textContent = "1841 Scotland Census — Torranmore croft (Dugald, Annabella, John & Jane)";
    else if (y <= 1877) eraNote.textContent = "After crossing to Aldborough Township, Elgin County, Ontario";
    else eraNote.textContent = "Later generations (Elgin County & Michigan)";
  }
  let closestEl: Element | null = null;
  let bestDiff = 999;
  for (const el of timelineTicks) {
    el.classList.remove("active");
    const ty = Number(el.getAttribute("data-y"));
    if (Math.abs(ty - y) < bestDiff) {
      bestDiff = Math.abs(ty - y);
      closestEl = el;
    }
  }
  if (closestEl) closestEl.classList.add("active");
}

function updateSettingPills(): void {
  const isScot = activeSetting === "scotland";
  btnSetScotland.classList.toggle("active", isScot);
  btnSetScotland.setAttribute("aria-selected", String(isScot));
  btnSetOntario.classList.toggle("active", !isScot);
  btnSetOntario.setAttribute("aria-selected", String(!isScot));
  btnChScotland.classList.toggle("active", isScot);
  btnChScotland.setAttribute("aria-selected", String(isScot));
  btnChOntario.classList.toggle("active", !isScot);
  btnChOntario.setAttribute("aria-selected", String(!isScot));
  document.title =
    activeSetting === "ontario"
      ? "Aldborough Homestead 1850s — Garretson Roots"
      : "Kilmartin Household 1841 — Garretson Roots";
}

async function switchHousehold(setting: HouseholdSetting): Promise<void> {
  if (setting === activeSetting) return;
  activeSetting = setting;
  updateSettingPills();
  speechBubble.classList.add("hidden");
  householdScene.dispose();
  householdScene = createScene(activeSetting);
  updatePortraitCard(householdScene.getSelectedCharacter());
  if (activeSetting === "ontario") {
    setTimelineYear(1852);
  } else if (isChapterMode()) {
    householdScene.applySeason(chapter.currentSeason.id);
  } else {
    setTimelineYear(1841);
  }
  renderChapterHud();
  renderChoreBar();
  renderChapterModal();
  renderTreePanel();
  await householdScene.ready();
}

btnSetScotland.addEventListener("click", () => { void switchHousehold("scotland"); });
btnSetOntario.addEventListener("click", () => { void switchHousehold("ontario"); });
btnChScotland.addEventListener("click", () => { void switchHousehold("scotland"); });
btnChOntario.addEventListener("click", () => { void switchHousehold("ontario"); });
updateSettingPills();
if (activeSetting === "ontario") {
  setTimelineYear(1852);
}
renderChapterHud();
renderChoreBar();
renderChapterModal();

timelineSlider.addEventListener("input", () => setTimelineYear(Number(timelineSlider.value)));
for (const el of timelineTicks) {
  el.addEventListener("click", () => setTimelineYear(Number(el.getAttribute("data-y"))));
}

// Cutaway Walls 3-state toggle
const wallModes: WallMode[] = ["auto", "down", "up"];
const wallLabels: Record<WallMode, string> = { auto: "Auto", down: "Down", up: "Up" };
let wallIdx = 0;

function setWallModeUI(mode: WallMode): void {
  wallIdx = wallModes.indexOf(mode);
  if (wallIdx < 0) wallIdx = 0;
  householdScene.setWallMode(mode);
  wallsLbl.textContent = wallLabels[mode];
  btnWalls.classList.toggle("active", mode !== "up");
}

btnWalls.addEventListener("click", () => {
  wallIdx = (wallIdx + 1) % wallModes.length;
  setWallModeUI(wallModes[wallIdx]);
});

// Time of Day quick cycle
const todPresets: Array<{ label: string; t: number }> = [
  { label: "Gold", t: 0.56 },
  { label: "Dusk", t: 0.78 },
  { label: "Night", t: 0.96 },
  { label: "Dawn", t: 0.04 },
  { label: "Noon", t: 0.28 },
];
let todIdx = 0;
btnTod.addEventListener("click", () => {
  todIdx = (todIdx + 1) % todPresets.length;
  const p = todPresets[todIdx];
  todLbl.textContent = p.label;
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

portraitCard.addEventListener("click", () => {
  openRecordModal(householdScene.getSelectedCharacter().person);
});
document.getElementById("btn-close-rec")!.addEventListener("click", () => recordModal.classList.add("hidden"));
recordModal.addEventListener("click", (e) => {
  if (e.target === recordModal) recordModal.classList.add("hidden");
});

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
    return (
      p.name.toLowerCase().includes(q) ||
      (p.places || []).join(" ").toLowerCase().includes(q) ||
      (p.birth || "").toLowerCase().includes(q)
    );
  });

  const activeIds = new Set(householdScene.characters.map((c) => c.person.id));
  treeBody.innerHTML = "";

  const featured = filtered.filter((p) => activeIds.has(p.id));
  const rest = filtered.filter((p) => !activeIds.has(p.id));
  const ordered = [...featured, ...rest];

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
      if (ch) {
        householdScene.selectCharacter(ch.id);
        setTreeOpen(false);
      } else {
        openRecordModal(p);
      }
    });
    treeBody.appendChild(row);
  }
}

function setTreeOpen(open: boolean): void {
  treePanel.classList.toggle("hidden", !open);
  btnTree.classList.toggle("active", open);
  if (open) {
    speechBubble.classList.add("hidden");
    renderTreePanel();
  }
}

btnTree.addEventListener("click", () => setTreeOpen(treePanel.classList.contains("hidden")));
document.getElementById("btn-close-tree")!.addEventListener("click", () => setTreeOpen(false));
treeSearch.addEventListener("input", renderTreePanel);
treeLineFilter.addEventListener("change", renderTreePanel);

populateLineFilter();
renderTreePanel();

// GEDCOM Import Modal
function applyGedcomText(text: string, label: string): number {
  const parsed = parseGedcom(text);
  if (!parsed.length) {
    gedcomStatus.textContent = "No INDI records found in that file.";
    return 0;
  }
  activePeople = parsed;
  householdScene.applyImportedHousehold(parsed);
  updatePortraitCard(householdScene.getSelectedCharacter());
  treePanelTitle.textContent = "IMPORTED GEDCOM TREE";
  treePanelSub.textContent = `${label} · ${parsed.length} people (client-side only)`;
  populateLineFilter();
  renderTreePanel();
  gedcomStatus.textContent = `Loaded ${parsed.length} people from ${label}. Household & Family Tree updated.`;
  return parsed.length;
}

btnGedcom.addEventListener("click", () => {
  gedcomModal.classList.remove("hidden");
  btnGedcom.classList.add("active");
});
document.getElementById("btn-close-gedcom")!.addEventListener("click", () => {
  gedcomModal.classList.add("hidden");
  btnGedcom.classList.remove("active");
});
gedcomModal.addEventListener("click", (e) => {
  if (e.target === gedcomModal) {
    gedcomModal.classList.add("hidden");
    btnGedcom.classList.remove("active");
  }
});

gedcomFileInput.addEventListener("change", async () => {
  const f = gedcomFileInput.files?.[0];
  if (!f) return;
  const text = await f.text();
  applyGedcomText(text, f.name);
});

document.getElementById("btn-load-sample-ged")!.addEventListener("click", () => {
  const sample = buildSampleGedcomFromAncestors(defaultPeople);
  applyGedcomText(sample, "kilmartin_sample.ged");
});

document.getElementById("btn-reset-tree")!.addEventListener("click", () => {
  activePeople = [...defaultPeople];
  householdScene.applyImportedHousehold([annabella, dugald]);
  updatePortraitCard(householdScene.getSelectedCharacter());
  treePanelTitle.textContent = "THE MCLEAN HOUSEHOLD";
  treePanelSub.textContent = `Kilmartin Parish · Real verified tree (${defaultPeople.length} deceased ancestors)`;
  populateLineFilter();
  renderTreePanel();
  gedcomStatus.textContent = "Restored full verified 137-ancestor tree.";
});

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
    updatePortraitCard(householdScene.getSelectedCharacter());
  },
  getPerf: () => householdScene.getPerfStats(),
  getScene: () => householdScene.scene,
  getSetting: () => activeSetting,
  setHousehold: (s: HouseholdSetting) => switchHousehold(s),
  setCameraDesired: (s: any) => householdScene.dioramaCam.setDesired(s),
  setCameraImmediate: (s: any) => {
    householdScene.dioramaCam.setImmediate(s);
    householdScene.dioramaCam.update(1, householdScene.camera);
    updateWorldOverlay();
  },
  setWallMode: (m: WallMode) => setWallModeUI(m),
  selectCharacter: (id: string) => {
    const ch = householdScene.selectCharacter(id);
    if (isChapterMode()) renderChoreBar();
    return Boolean(ch);
  },
  hideSpeech: () => speechBubble.classList.add("hidden"),
  walkTo: (x: number, z: number) => householdScene.commandWalkTo(x, z),
  setTreeOpen: (open: boolean) => setTreeOpen(open),
  setTimelineYear: (y: number) => setTimelineYear(y),
  setTimeOfDay: (t: number) => householdScene.applyTimeOfDay(t),
  loadSampleGedcom: () => {
    const sample = buildSampleGedcomFromAncestors(defaultPeople);
    return applyGedcomText(sample, "kilmartin_sample.ged");
  },
  // Chapter 1 deterministic hooks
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
    renderChoreBar();
    renderChapterModal();
    return chapter.state.phase;
  },
  skipIntro: () => {
    chapter.skipIntro();
    householdScene.applySeason(chapter.currentSeason.id);
    renderChapterHud();
    renderChoreBar();
    renderChapterModal();
    return chapter.state.phase;
  },
  assignChore: (choreId: string) => assignChoreToSelected(choreId),
  fastForwardChore: (charId: string) => {
    const ok = householdScene.fastForwardChore(charId);
    householdScene.step(0.05);
    renderChapterHud();
    renderChoreBar();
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
    renderChapterModal();
    return ph;
  },
  replayChapter: () => {
    chapter.reset(true);
    householdScene.applySeason("spring");
    renderChapterHud();
    renderChoreBar();
    renderChapterModal();
    return chapter.state.phase;
  },
  resetChapter: () => {
    chapter.reset(false);
    householdScene.applySeason("spring");
    renderChapterHud();
    renderChoreBar();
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
