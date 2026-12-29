import "./ui/styles.css";
import ancestorsRaw from "./data/ancestors.json";
import { STORY_VIDEOS, WORLDS, type Confidence, type WorldDef, type WorldNode } from "./data/worlds";
import { WorldEngine } from "./world/WorldEngine";

interface SourceRecord {
  title: string;
  quote: string;
  sourceType: string;
  citation: string;
  url?: string;
  confidence: Confidence;
}

interface Ancestor {
  id: string;
  name: string;
  line: string;
  side: "Maternal" | "Paternal";
  birth: string;
  death: string;
  places: string[];
  confidence: Confidence;
  fsId?: string;
  worldId?: string;
  story: string;
  records: SourceRecord[];
  conflicts: string;
  parents: string[];
  image?: string;
}

const ANCESTORS = ancestorsRaw as Ancestor[];
const ANCESTOR_MAP = new Map<string, Ancestor>(ANCESTORS.map((a) => [a.id, a]));

// Persistent progress in localStorage
const STORAGE_KEY = "garretson_roots_progress_v1";
interface Progress {
  examined: string[];
  seals: string[];
}
function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { examined: [], seals: [] };
}
function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ examined: [...examined], seals: [...seals] }));
  } catch {}
}

const prog = loadProgress();
const examined = new Set<string>(prog.examined);
const seals = new Set<string>(prog.seals);

let currentWorld: WorldDef = WORLDS[0];
let activeProximityNode: WorldNode | null = null;

// DOM refs
const canvasWrap = document.getElementById("canvas-wrap")!;
const hudTop = document.getElementById("hud-top")!;
const hudWorldName = document.getElementById("hud-world-name")!;
const hudQuestPill = document.getElementById("hud-quest-pill")!;
const worldDropdown = document.getElementById("world-dropdown")!;
const proximityBar = document.getElementById("proximity-bar")!;
const btnProximity = document.getElementById("btn-proximity")!;
const quizBanner = document.getElementById("quiz-banner")!;
const joystickZone = document.getElementById("joystick-zone")!;
const joystickKnob = document.getElementById("joystick-knob")!;
const controlsHint = document.getElementById("controls-hint")!;
const sheetBackdrop = document.getElementById("sheet-backdrop")!;
const sheet = document.getElementById("sheet")!;
const sheetKicker = document.getElementById("sheet-kicker")!;
const sheetTitle = document.getElementById("sheet-title")!;
const sheetBody = document.getElementById("sheet-body")!;
const welcomeOverlay = document.getElementById("welcome-overlay")!;

// Initialize 3D Engine
const engine = new WorldEngine(canvasWrap);
engine.setExaminedIds(examined);

engine.onSelectNode = (node) => openNode(node);
engine.onProximityChange = (node) => {
  activeProximityNode = node;
  if (node) {
    const verbs: Record<WorldNode["kind"], string> = {
      record: "📜 Inspect Record",
      ancestor: "👤 View Ancestor",
      cinema: "🎬 Watch Story",
      brickwall: "🧱 Inspect Brick Wall",
    };
    btnProximity.textContent = `${verbs[node.kind]}: ${node.title}`;
    proximityBar.classList.remove("hidden");
  } else {
    proximityBar.classList.add("hidden");
  }
};

function selectWorld(worldId: WorldDef["id"]) {
  const found = WORLDS.find((w) => w.id === worldId) || WORLDS[0];
  currentWorld = found;
  engine.loadWorld(found);
  engine.setExaminedIds(examined);
  hudWorldName.textContent = found.shortName;
  worldDropdown.classList.add("hidden");
  updateQuestHud();
}

function updateQuestHud() {
  const recNodes = currentWorld.nodes.filter((n) => n.kind === "record");
  const doneCount = recNodes.filter((n) => examined.has(n.id)).length;
  const hasSeal = seals.has(currentWorld.id);
  hudQuestPill.textContent = hasSeal
    ? `✓ Era Verified (${doneCount}/${recNodes.length})`
    : `${doneCount}/${recNodes.length} Records`;
  if (!hasSeal && doneCount === recNodes.length && recNodes.length > 0) {
    quizBanner.classList.remove("hidden");
  } else {
    quizBanner.classList.add("hidden");
  }
}

function badgeClass(conf?: Confidence): string {
  if (!conf) return "badge-LEAD";
  if (conf === "RULED OUT") return "badge-RULED";
  return `badge-${conf}`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]!));
}

function openSheet(kicker: string, title: string, html: string) {
  sheetKicker.textContent = kicker;
  sheetTitle.textContent = title;
  sheetBody.innerHTML = html;
  sheetBackdrop.classList.remove("hidden");
  sheet.classList.remove("hidden");
}

function closeSheet() {
  sheetBackdrop.classList.add("hidden");
  sheet.classList.add("hidden");
  sheetBody.querySelectorAll("video").forEach((v) => v.pause());
}

function openNode(node: WorldNode) {
  if (node.kind === "record") {
    examined.add(node.id);
    saveProgress();
    engine.setExaminedIds(examined);
    updateQuestHud();

    const linkHtml = node.url
      ? `<a class="source-link" href="${esc(node.url)}" target="_blank" rel="noopener">Open Original Source / FamilySearch Link ↗</a>`
      : "";
    openSheet(
      `PRIMARY RECORD · ${currentWorld.name.toUpperCase()}`,
      node.title,
      `
        <div>
          <span class="badge ${badgeClass(node.confidence)}">${esc(node.confidence || "LEAD")}</span>
          ${node.sourceType ? `<span class="badge badge-src">${esc(node.sourceType)}</span>` : ""}
        </div>
        <div class="quote-box">“${esc(node.quote || "")}”</div>
        <div class="info-card">
          <strong>Citation:</strong> ${esc(node.citation || "Workspace research files")}<br/>
          ${linkHtml}
        </div>
        ${node.whatArguesAgainst ? `<div class="warn-box"><strong>What argues against / Conflicts:</strong> ${esc(node.whatArguesAgainst)}</div>` : ""}
        <button class="gold-btn full-btn" id="btn-record-done">✓ Record Logged in Journal</button>
      `
    );
    document.getElementById("btn-record-done")?.addEventListener("click", closeSheet);
    return;
  }

  if (node.kind === "ancestor" && node.ancestorId) {
    openAncestorProfile(node.ancestorId);
    return;
  }

  if (node.kind === "cinema" && node.videoId) {
    openStoryCinema(node.videoId);
    return;
  }

  if (node.kind === "brickwall") {
    const stepsHtml = (node.brickWallSteps || [])
      .map((s) => `<li style="margin-bottom:8px;">${esc(s)}</li>`)
      .join("");
    openSheet(
      `BRICK WALL BOARD · ${currentWorld.name.toUpperCase()}`,
      node.title,
      `
        <span class="badge ${badgeClass(node.confidence)}">${esc(node.confidence || "LEAD")}</span>
        <div class="quote-box">${esc(node.quote || "")}</div>
        <div class="info-card">
          <div class="kicker" style="margin-bottom:6px;">WHAT WOULD BREAK THIS WALL OPEN</div>
          <ol style="margin:0; padding-left:18px;">${stepsHtml}</ol>
        </div>
      `
    );
  }
}

function openAncestorProfile(id: string) {
  const anc = ANCESTOR_MAP.get(id);
  if (!anc) return;

  const imgHtml = anc.image
    ? `<span class="recreation-tag">Artist's Recreation of Era / Place (Not a Real Likeness)</span>
       <img class="hero-thumb" src="${esc(anc.image)}" alt="Artist's recreation of ${esc(anc.name)}'s era" />`
    : "";

  const recHtml = anc.records.length
    ? anc.records
        .map(
          (r) => `
          <div class="info-card">
            <div style="margin-bottom:6px;">
              <span class="badge ${badgeClass(r.confidence)}">${esc(r.confidence)}</span>
              <span class="badge badge-src">${esc(r.sourceType)}</span>
            </div>
            <strong>${esc(r.title)}</strong>
            <div class="quote-box" style="margin:8px 0;">“${esc(r.quote)}”</div>
            <div style="font-size:12px; color:var(--muted);">${esc(r.citation)}</div>
            ${r.url ? `<a class="source-link" href="${esc(r.url)}" target="_blank" rel="noopener">View Source ↗</a>` : ""}
          </div>`
        )
        .join("")
    : `<div class="info-card" style="color:var(--muted);">Compiled from family history archive; check linked world beacons for full transcriptions.</div>`;

  const parentBtns = anc.parents
    .map((pid) => ANCESTOR_MAP.get(pid))
    .filter((p): p is Ancestor => Boolean(p))
    .map((p) => `<button class="anc-row" data-anc="${esc(p.id)}"><div><div class="anc-name">↑ ${esc(p.name)}</div><div class="anc-meta">${esc(p.birth)}</div></div><span class="badge ${badgeClass(p.confidence)}">${esc(p.confidence)}</span></button>`)
    .join("");

  const worldBtn = anc.worldId
    ? `<button class="pill-btn" id="btn-jump-world" style="margin-top:8px;">🧭 Visit 3D World (${esc(anc.worldId)})</button>`
    : "";

  openSheet(
    `${anc.line.toUpperCase()}${anc.fsId ? ` · FS ${anc.fsId}` : ""}`,
    anc.name,
    `
      ${imgHtml}
      <div style="margin-bottom:8px;">
        <span class="badge ${badgeClass(anc.confidence)}">${esc(anc.confidence)}</span>
        <span class="badge badge-src">${esc(anc.side)} Side</span>
      </div>
      <div class="info-card">
        <div><strong>Born:</strong> ${esc(anc.birth)}</div>
        <div><strong>Died:</strong> ${esc(anc.death)}</div>
        ${anc.places.length ? `<div><strong>Places:</strong> ${esc(anc.places.join(" · "))}</div>` : ""}
        ${worldBtn}
      </div>
      <p>${esc(anc.story).replace(/\n\n/g, "</p><p>")}</p>
      ${parentBtns ? `<div class="kicker" style="margin-top:14px;">PARENTS IN ARCHIVE</div>${parentBtns}` : ""}
      <div class="kicker" style="margin-top:14px;">PRIMARY RECORDS & CITATIONS</div>
      ${recHtml}
      <div class="warn-box"><strong>What argues against / Conflicts:</strong> ${esc(anc.conflicts)}</div>
    `
  );

  sheetBody.querySelectorAll<HTMLButtonElement>("[data-anc]").forEach((btn) => {
    btn.addEventListener("click", () => openAncestorProfile(btn.dataset.anc!));
  });
  document.getElementById("btn-jump-world")?.addEventListener("click", () => {
    if (anc.worldId) {
      selectWorld(anc.worldId as WorldDef["id"]);
      closeSheet();
    }
  });
}

function openStoryCinema(initialVideoId?: string) {
  let active = STORY_VIDEOS.find((v) => v.id === initialVideoId) || STORY_VIDEOS[0];

  const render = () => {
    const tabs = STORY_VIDEOS.map(
      (v) => `<button class="tab-btn ${v.id === active.id ? "active" : ""}" data-vid="${v.id}">${esc(v.title)}</button>`
    ).join("");
    openSheet(
      "STORY CINEMA · ANIMATED RECREATIONS",
      active.title,
      `
        <div class="tabs">${tabs}</div>
        <span class="recreation-tag">Artist's Recreation · Not Real Likenesses</span>
        <video class="story-video" src="${esc(active.videoUrl)}" poster="${esc(active.posterUrl)}" controls autoplay loop muted playsinline></video>
        <div class="info-card">
          <div class="kicker">${esc(active.era)}</div>
          <p style="margin:6px 0;">${esc(active.caption)}</p>
          <p style="margin:6px 0 0; font-size:13px; color:var(--muted);">${esc(active.historicalNote)}</p>
        </div>
      `
    );
    sheetBody.querySelectorAll<HTMLButtonElement>("[data-vid]").forEach((b) => {
      b.addEventListener("click", () => {
        active = STORY_VIDEOS.find((v) => v.id === b.dataset.vid) || STORY_VIDEOS[0];
        render();
      });
    });
  };
  render();
}

function openHowTheyLived() {
  const h = currentWorld.howTheyLived;
  openSheet(
    `HOW THEY LIVED · ${currentWorld.era}`,
    h.eraTitle,
    `
      <span class="recreation-tag">Artist's Recreation of Era & Landscape</span>
      <img class="hero-thumb" src="${esc(currentWorld.backdropImage)}" alt="Artist's recreation of ${esc(currentWorld.name)}" />
      <div class="info-card"><strong>🏡 Housing & Homestead:</strong> ${esc(h.housing)}</div>
      <div class="info-card"><strong>🌾 Work & Farming:</strong> ${esc(h.workAndFarming)}</div>
      <div class="info-card"><strong>⛵ Travel & Community:</strong> ${esc(h.travelAndCommunity)}</div>
      <div class="info-card"><strong>📖 Churches & Records:</strong> ${esc(h.churchAndRecords)}</div>
      <p style="font-size:12px; color:var(--muted);"><strong>Historical Sources:</strong> ${esc(h.sources)}</p>
    `
  );
}

function openFamilyTree(defaultTab: "tree" | "all" = "tree") {
  let tab = defaultTab;
  let search = "";
  let lineFilter = "ALL";
  const lines = ["ALL", ...Array.from(new Set(ANCESTORS.map((a) => a.line)))];

  const render = () => {
    const coreBranches = [
      {
        title: "Haggerty, Booth, Van Etten & Hagerty (New York)",
        ids: ["doras", "cook-estelle-1915", "haggerty-blanche-g", "haggerty-edward", "helim-sutton-hagerty", "jacob-coe-hagerty", "hannah-van-etten", "booth-mary", "andrew-j-booth", "elisha-booth", "phebe-maria-booth"],
      },
      {
        title: "Happy Ham & Anderson King (Golconda, Illinois)",
        ids: ["doras", "cook-paul-1908", "meler-ova-1886", "williams-elmina-1864", "king-mary-catherine-1843", "happy-ham", "anderson-king"],
      },
      {
        title: "Kennedy, McLean, McPherson, McPhail & Griffin (Scotland → Ontario)",
        ids: ["john-kennedy", "nancy-ann-mclean", "dugald-mclean", "annabella-mcpherson", "neil-mcphail", "john-griffin"],
      },
      {
        title: "Northup, Fauber & Dunn / Hosner Lines",
        ids: ["frances-minnesota-northup", "frank-s-northup", "andrew-j-fauber", "theodore-dunn"],
      },
    ];

    let contentHtml = "";
    if (tab === "tree") {
      contentHtml = coreBranches
        .map((br) => {
          const rows = br.ids
            .map((id) => ANCESTOR_MAP.get(id))
            .filter((a): a is Ancestor => Boolean(a))
            .map(
              (a) => `
              <button class="anc-row" data-anc="${esc(a.id)}">
                <div>
                  <div class="anc-name">${esc(a.name)}</div>
                  <div class="anc-meta">${esc(a.birth)} — ${esc(a.death)}</div>
                </div>
                <span class="badge ${badgeClass(a.confidence)}">${esc(a.confidence)}</span>
              </button>`
            )
            .join("");
          return `<div class="tree-gen-label">${esc(br.title)}</div><div class="tree-branch">${rows}</div>`;
        })
        .join("");
    } else {
      const filtered = ANCESTORS.filter((a) => {
        if (lineFilter !== "ALL" && a.line !== lineFilter) return false;
        if (search && !`${a.name} ${a.birth} ${a.death} ${a.places.join(" ")}`.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      });
      const filterChips = lines
        .map((l) => `<button class="tab-btn ${lineFilter === l ? "active" : ""}" data-line="${esc(l)}">${esc(l === "ALL" ? `All (${ANCESTORS.length})` : l)}</button>`)
        .join("");
      const rows = filtered
        .slice(0, 140)
        .map(
          (a) => `
          <button class="anc-row" data-anc="${esc(a.id)}">
            <div>
              <div class="anc-name">${esc(a.name)}</div>
              <div class="anc-meta">${esc(a.birth)} · ${esc(a.line)}</div>
            </div>
            <span class="badge ${badgeClass(a.confidence)}">${esc(a.confidence)}</span>
          </button>`
        )
        .join("");
      contentHtml = `
        <input id="anc-search" class="search-input" type="search" placeholder="Search 137 deceased ancestors by name, place, or year..." value="${esc(search)}" />
        <div class="tabs">${filterChips}</div>
        <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">Showing ${filtered.length} deceased ancestors (no living people included).</div>
        ${rows}
      `;
    }

    openSheet(
      `FAMILY TREE & ARCHIVE · ${ANCESTORS.length} ANCESTORS`,
      "Garretson Lineage",
      `
        <div class="tabs">
          <button class="tab-btn ${tab === "tree" ? "active" : ""}" data-tab="tree">🌳 Key Lines Tree</button>
          <button class="tab-btn ${tab === "all" ? "active" : ""}" data-tab="all">📜 Full Directory (${ANCESTORS.length})</button>
        </div>
        ${contentHtml}
      `
    );

    sheetBody.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) => {
      b.addEventListener("click", () => {
        tab = b.dataset.tab as "tree" | "all";
        render();
      });
    });
    sheetBody.querySelectorAll<HTMLButtonElement>("[data-line]").forEach((b) => {
      b.addEventListener("click", () => {
        lineFilter = b.dataset.line!;
        render();
      });
    });
    sheetBody.querySelectorAll<HTMLButtonElement>("[data-anc]").forEach((b) => {
      b.addEventListener("click", () => openAncestorProfile(b.dataset.anc!));
    });
    const searchEl = document.getElementById("anc-search") as HTMLInputElement | null;
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        search = searchEl.value;
        render();
        const nextEl = document.getElementById("anc-search") as HTMLInputElement | null;
        if (nextEl) {
          nextEl.focus();
          nextEl.setSelectionRange(search.length, search.length);
        }
      });
    }
  };
  render();
}

function openQuiz() {
  const q = currentWorld.quiz;
  const optsHtml = q.options
    .map((o, i) => `<button class="quiz-opt" data-opt="${i}">${esc(o)}</button>`)
    .join("");
  openSheet(
    `ERA VERIFICATION · ${currentWorld.name.toUpperCase()}`,
    "Prove What the Records Show",
    `
      <p style="font-weight:600; font-size:15px;">${esc(q.prompt)}</p>
      <div id="quiz-opts">${optsHtml}</div>
      <div id="quiz-feedback" class="hidden info-card"></div>
    `
  );
  sheetBody.querySelectorAll<HTMLButtonElement>("[data-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.opt);
      const fb = document.getElementById("quiz-feedback")!;
      fb.classList.remove("hidden");
      if (idx === q.correctIndex) {
        btn.classList.add("correct");
        seals.add(currentWorld.id);
        saveProgress();
        updateQuestHud();
        fb.innerHTML = `<strong style="color:var(--proven);">✓ Era Seal Earned!</strong><p style="margin:6px 0 0;">${esc(q.explanation)}</p>`;
      } else {
        btn.classList.add("wrong");
        fb.innerHTML = `<strong style="color:var(--ruled);">Not quite — check the records in this world and try again.</strong>`;
      }
    });
  });
}

function renderWorldDropdown() {
  worldDropdown.innerHTML = WORLDS.map((w) => {
    const hasSeal = seals.has(w.id);
    return `
      <button class="world-opt ${w.id === currentWorld.id ? "active" : ""}" data-wid="${w.id}">
        <div>
          <div class="w-title">${esc(w.name)}</div>
          <div class="w-sub">${esc(w.era)} · ${esc(w.lineLabel)}</div>
        </div>
        ${hasSeal ? '<span class="seal-badge">✓ Sealed</span>' : '<span style="color:var(--gold); font-size:12px;">Explore →</span>'}
      </button>`;
  }).join("");
  worldDropdown.querySelectorAll<HTMLButtonElement>("[data-wid]").forEach((b) => {
    b.addEventListener("click", () => selectWorld(b.dataset.wid as WorldDef["id"]));
  });
}

// Virtual Joystick pointer handling
let joyPointerId: number | null = null;
const joyMax = 30;
joystickZone.addEventListener("pointerdown", (e) => {
  e.stopPropagation();
  joyPointerId = e.pointerId;
  joystickZone.setPointerCapture(e.pointerId);
  updateJoy(e.clientX, e.clientY);
});
joystickZone.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joyPointerId) return;
  e.stopPropagation();
  updateJoy(e.clientX, e.clientY);
});
const resetJoy = (e: PointerEvent) => {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  joystickKnob.style.transform = "translate(0px, 0px)";
  engine.setJoystick(0, 0);
};
joystickZone.addEventListener("pointerup", resetJoy);
joystickZone.addEventListener("pointercancel", resetJoy);

function updateJoy(cx: number, cy: number) {
  const rect = joystickZone.getBoundingClientRect();
  const dx = cx - (rect.left + rect.width / 2);
  const dy = cy - (rect.top + rect.height / 2);
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, joyMax);
  const angle = Math.atan2(dy, dx);
  const ox = Math.cos(angle) * clamped;
  const oy = Math.sin(angle) * clamped;
  joystickKnob.style.transform = `translate(${ox}px, ${oy}px)`;
  engine.setJoystick(ox / joyMax, oy / joyMax);
}

// Wire UI buttons
document.getElementById("btn-enter-world")!.addEventListener("click", () => {
  welcomeOverlay.classList.add("hidden");
  hudTop.classList.remove("hidden");
  joystickZone.classList.remove("hidden");
  controlsHint.classList.remove("hidden");
  updateQuestHud();
});

document.getElementById("btn-world-picker")!.addEventListener("click", () => {
  renderWorldDropdown();
  worldDropdown.classList.toggle("hidden");
});
document.getElementById("btn-tree")!.addEventListener("click", () => openFamilyTree("tree"));
document.getElementById("btn-cinema")!.addEventListener("click", () => openStoryCinema());
document.getElementById("btn-life")!.addEventListener("click", () => openHowTheyLived());
document.getElementById("btn-open-quiz")!.addEventListener("click", () => openQuiz());
btnProximity.addEventListener("click", () => {
  if (activeProximityNode) openNode(activeProximityNode);
});
document.getElementById("sheet-close")!.addEventListener("click", closeSheet);
sheetBackdrop.addEventListener("click", closeSheet);

// Boot first world behind welcome card
selectWorld("scotland");

// Register PWA service worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
