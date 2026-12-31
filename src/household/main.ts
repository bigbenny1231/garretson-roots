import "./household.css";
import rawAncestors from "../data/ancestors.json";
import { HouseholdScene, type HouseholdCharacter, type HouseholdSetting } from "./HouseholdScene";
import type { WallMode } from "./CutawayCroft";
import {
  buildSampleGedcomFromAncestors,
  parseGedcom,
  type HouseholdPerson,
} from "./gedcomParser";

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

const mount = document.getElementById("scene-mount")!;
const timelineSlider = document.getElementById("timeline-slider") as HTMLInputElement;
const timelineTicks = Array.from(document.querySelectorAll("#timeline-ticks span"));
const eraPill = document.getElementById("era-pill")!;
const eraNote = document.getElementById("era-note")!;
const speechBubble = document.getElementById("speech-bubble")!;
const speechSpeaker = document.getElementById("speech-speaker")!;
const speechText = document.getElementById("speech-text")!;
const hintToast = document.getElementById("hint-toast")!;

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
      // Warm dark croft portrait backdrop
      const grad = ctx.createLinearGradient(0, 0, 0, c.height);
      grad.addColorStop(0, "#3d332a");
      grad.addColorStop(1, "#1e1a16");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, c.width, c.height);
      // Crop upper bust/head area (center horizontally, top 48% vertically)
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
  img.src = url;
}

function initials(name: string): string {
  const parts = name.replace(/\([^)]*\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function showSpeech(speaker: string, text: string, ms = 6500): void {
  speechSpeaker.textContent = speaker;
  speechText.textContent = text;
  speechBubble.classList.remove("hidden");
  if (speechHideTimer !== null) window.clearTimeout(speechHideTimer);
  if (!captureMode) {
    speechHideTimer = window.setTimeout(() => speechBubble.classList.add("hidden"), ms);
  }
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

function createScene(setting: HouseholdSetting): HouseholdScene {
  return new HouseholdScene(
    mount,
    getCoupleForSetting(setting),
    {
      onSelectCharacter: (ch) => {
        updatePortraitCard(ch);
        showSpeech(ch.person.name, ch.spokenLine);
        hintToast.classList.add("hidden");
      },
      onCharacterActivity: (ch) => {
        if (ch.id === householdScene.selectedCharId) {
          updatePortraitCard(ch);
        }
      },
      onGroundWalkCommand: (ch) => {
        hintToast.classList.add("hidden");
        updatePortraitCard(ch);
      },
    },
    { captureMode, mediaBase: "../media/", setting }
  );
}

let householdScene = createScene(activeSetting);

updatePortraitCard(householdScene.getSelectedCharacter());
if (!captureMode) {
  window.setTimeout(() => hintToast.classList.add("hidden"), 5500);
} else {
  hintToast.classList.add("hidden");
}

// Periodically refresh flavour bars on card
if (!captureMode) {
  window.setInterval(() => updatePortraitCard(householdScene.getSelectedCharacter()), 900);
}

// Timeline Scrubber (1790–1940)
function getEraInfo(year: number): { pill: string; note: string } {
  if (activeSetting === "ontario") {
    if (year < 1848) return { pill: `Aldborough, Ontario · ${year}`, note: "Early Upper Canada settlement — John Kennedy & Nancy McLean arrive from Scotland" };
    if (year <= 1865) return { pill: `Aldborough, Ontario · ${year}`, note: "Lot 5, Con. 2 (Clachan PO) — Log cabin, cleared wheat field & 6 children" };
    if (year <= 1890) return { pill: `Aldborough, Ontario · ${year}`, note: "John Kennedy d. 25 Jan 1887 · Nancy (Ann) McLean d. 24 Jan 1890" };
    return { pill: `Elgin & Michigan · ${year}`, note: "Later generations — Roderick moved to Novesta, Tuscola Co., Michigan (1881)" };
  }
  if (year < 1815) return { pill: `Kilmartin, Argyll · ${year}`, note: "Early Argyll parish era — Dugald & Annabella born c. 1791–1797" };
  if (year < 1841) return { pill: `Kilmartin, Argyll · ${year}`, note: "Raising family in Argyll (Nancy/Ann born c. 1820–1824)" };
  if (year <= 1848) return { pill: `Kilmartin, Argyll · ${year}`, note: "1841 Scotland Census — Torranmore croft (Dugald, Annabella, John, Jane)" };
  if (year <= 1861) return { pill: `Aldborough, Ontario · ${year}`, note: "Emigrated before 1849 — Annabella died 18 May 1861 (Purcell Cemetery)" };
  if (year <= 1877) return { pill: `Aldborough, Ontario · ${year}`, note: "Dugald died 30 Sep 1877 — Estate File 711 names Ann & John Kennedy" };
  return { pill: `Heritage Memory · ${year}`, note: "Later generations in Ontario & Michigan (Purcell Cemetery stones)" };
}

function setTimelineYear(year: number): void {
  const y = Math.max(1790, Math.min(1940, Math.round(year)));
  timelineSlider.value = String(y);
  const info = getEraInfo(y);
  eraPill.textContent = info.pill;
  eraNote.textContent = info.note;
  householdScene.applyTimelineYear(y);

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
  btnSetScotland.classList.toggle("active", activeSetting === "scotland");
  btnSetScotland.setAttribute("aria-selected", String(activeSetting === "scotland"));
  btnSetOntario.classList.toggle("active", activeSetting === "ontario");
  btnSetOntario.setAttribute("aria-selected", String(activeSetting === "ontario"));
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
  setTimelineYear(activeSetting === "ontario" ? 1852 : 1841);
  renderTreePanel();
  await householdScene.ready();
}

btnSetScotland.addEventListener("click", () => { void switchHousehold("scotland"); });
btnSetOntario.addEventListener("click", () => { void switchHousehold("ontario"); });
updateSettingPills();
if (activeSetting === "ontario") {
  setTimelineYear(1852);
}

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
          </div>`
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
  const byId = new Map(activePeople.map((p) => [p.id, p]));

  const primaryA = householdScene.characters[0]?.person;
  const primaryB = householdScene.characters[1]?.person;
  const children = activePeople.filter(
    (p) => primaryA && p.parents.includes(primaryA.id) || (primaryB && p.parents.includes(primaryB.id))
  );

  const filtered = activePeople.filter((p) => {
    if (line !== "ALL" && p.line !== line) return false;
    if (q && !p.name.toLowerCase().includes(q) && !(p.birth || "").toLowerCase().includes(q)) return false;
    return true;
  });

  const makeCard = (p: HouseholdPerson) => `
    <div class="tree-node" data-pid="${p.id}">
      <div class="tree-node-name">${p.name}</div>
      <div class="tree-node-dates">${p.birth || "Unknown"}</div>
      <span class="badge badge-${p.confidence || "LEAD"}">${p.confidence || "LEAD"}</span>
    </div>`;

  const householdHtml =
    primaryA && primaryB
      ? `
    <div class="tree-household-card">
      <div class="tree-gen-label">Parents of Household</div>
      <div style="font-size:11px;color:rgba(243,236,224,0.68);margin-bottom:8px;">
        ${
          primaryA.parents.length
            ? primaryA.parents.map((id) => byId.get(id)?.name || "Unknown").join(" & ")
            : "Unknown — unproven in primary Scottish parish records"
        }
      </div>
      <div class="tree-gen-label">Active Household</div>
      <div class="tree-pair">
        ${makeCard(primaryA)}
        ${makeCard(primaryB)}
      </div>
      ${
        children.length
          ? `<div class="tree-gen-label" style="margin-top:8px;">Recorded Children in Tree</div>
             <div class="tree-pair">${children.map(makeCard).join("")}</div>`
          : ""
      }
    </div>`
      : "";

  const listHtml = filtered
    .slice(0, 60)
    .map(
      (p) => `
    <div class="ancestor-list-item" data-pid="${p.id}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <strong style="font-size:13px;">${p.name}</strong>
        <span class="badge badge-${p.confidence || "LEAD"}">${p.confidence || "LEAD"}</span>
      </div>
      <div style="font-size:11px;color:rgba(243,236,224,0.7);margin-top:2px;">
        b. ${p.birth || "Unknown"} · d. ${p.death || "Unknown"}
      </div>
    </div>`
    )
    .join("");

  treeBody.innerHTML =
    householdHtml +
    `<div class="tree-gen-label">All Ancestors (${filtered.length})</div>` +
    (listHtml || `<div style="font-size:12px;color:rgba(243,236,224,0.6);">No matching ancestors.</div>`);

  treeBody.querySelectorAll("[data-pid]").forEach((el) => {
    el.addEventListener("click", () => {
      const pid = el.getAttribute("data-pid")!;
      const p = byId.get(pid);
      if (p) openRecordModal(p);
    });
  });
}

populateLineFilter();
renderTreePanel();

function setTreeOpen(open: boolean): void {
  treePanel.classList.toggle("hidden", !open);
  btnTree.classList.toggle("active", open);
}

btnTree.addEventListener("click", () => setTreeOpen(treePanel.classList.contains("hidden")));
document.getElementById("btn-close-tree")!.addEventListener("click", () => setTreeOpen(false));
treeSearch.addEventListener("input", renderTreePanel);
treeLineFilter.addEventListener("change", renderTreePanel);

// GEDCOM Import
function applyGedcomText(text: string, sourceLabel: string): number {
  const parsed = parseGedcom(text);
  if (parsed.length === 0) {
    gedcomStatus.textContent = "No INDI records found in that file.";
    return 0;
  }
  activePeople = parsed;
  householdScene.applyImportedHousehold(parsed);
  treePanelTitle.textContent = "IMPORTED GEDCOM TREE";
  treePanelSub.textContent = `${sourceLabel} · ${parsed.length} people (client-side only)`;
  populateLineFilter();
  renderTreePanel();
  gedcomStatus.textContent = `Loaded ${parsed.length} people from ${sourceLabel}. Household & Family Tree updated.`;
  return parsed.length;
}

btnGedcom.addEventListener("click", () => gedcomModal.classList.remove("hidden"));
document.getElementById("btn-close-gedcom")!.addEventListener("click", () => gedcomModal.classList.add("hidden"));
gedcomModal.addEventListener("click", (e) => {
  if (e.target === gedcomModal) gedcomModal.classList.add("hidden");
});

gedcomFileInput.addEventListener("change", async () => {
  const file = gedcomFileInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  applyGedcomText(text, file.name);
});

document.getElementById("btn-load-sample-ged")!.addEventListener("click", () => {
  const sample = buildSampleGedcomFromAncestors(defaultPeople);
  applyGedcomText(sample, "kilmartin_sample.ged");
});

document.getElementById("btn-reset-tree")!.addEventListener("click", () => {
  activePeople = [...defaultPeople];
  householdScene.applyImportedHousehold([annabella, dugald]);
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
    return true;
  },
  step: (dt = 1 / 30) => {
    householdScene.step(dt);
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
  },
  setWallMode: (m: WallMode) => setWallModeUI(m),
  selectCharacter: (id: string) => householdScene.selectCharacter(id),
  hideSpeech: () => speechBubble.classList.add("hidden"),
  walkTo: (x: number, z: number) => householdScene.commandWalkTo(x, z),
  setTreeOpen: (open: boolean) => setTreeOpen(open),
  setTimelineYear: (y: number) => setTimelineYear(y),
  setTimeOfDay: (t: number) => householdScene.applyTimeOfDay(t),
  loadSampleGedcom: () => {
    const sample = buildSampleGedcomFromAncestors(defaultPeople);
    return applyGedcomText(sample, "kilmartin_sample.ged");
  },
  getState: () => ({
    setting: activeSetting,
    selected: householdScene.getSelectedCharacter().person.name,
    activity: householdScene.getSelectedCharacter().activityText,
    pos: householdScene.getSelectedCharacter().root.position.toArray(),
    wallMode: householdScene.croft.wallMode,
    timeOfDay: householdScene.timeOfDay,
    treeCount: activePeople.length,
  }),
};
