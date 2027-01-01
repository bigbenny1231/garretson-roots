(() => {
  const N_SCOT = 32;
  const N_ONT = 26;

  const canvas = document.getElementById("diorama-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const stageTrack = document.getElementById("stage-track");
  const crossingLayer = document.getElementById("crossing-layer");
  const crossingYear = document.getElementById("crossing-year");
  const crossingCoords = document.getElementById("crossing-coords");
  const crossingPath = document.getElementById("crossing-arc");
  const railFill = document.getElementById("scroll-rail-fill");
  const topbar = document.getElementById("topbar");
  const ledgerStatus = document.getElementById("ledger-status-text");
  const archiveSection = document.getElementById("archive-section");

  const beats = [
    { el: document.getElementById("beat-0"), start: 0.00, peakIn: 0.00, peakOut: 0.09, end: 0.14 },
    { el: document.getElementById("beat-1"), start: 0.15, peakIn: 0.20, peakOut: 0.28, end: 0.33 },
    { el: document.getElementById("beat-2"), start: 0.34, peakIn: 0.39, peakOut: 0.45, end: 0.49 },
    { el: document.getElementById("beat-4"), start: 0.64, peakIn: 0.69, peakOut: 0.78, end: 0.83 },
    { el: document.getElementById("beat-5"), start: 0.84, peakIn: 0.89, peakOut: 0.96, end: 1.00 },
  ];

  // Load real 3D diorama frames progressively (frame 0 first for instant paint)
  const scotFrames = new Array(N_SCOT);
  const ontFrames = new Array(N_ONT);

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Size canvas cleanly for retina displays
  let cw = 0;
  let ch = 0;
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    cw = Math.round(w * dpr);
    ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
  }
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas, { passive: true });

  function drawCover(img, alpha = 1) {
    if (!img || !img.naturalWidth) return;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    // Slight upward bias on phone so the hearth & characters sit in the upper-middle sweet spot
    const dy = (ch - dh) * 0.44;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function findNearestLoaded(arr, idx) {
    const clamped = Math.max(0, Math.min(arr.length - 1, Math.round(idx)));
    if (arr[clamped]) return arr[clamped];
    for (let offset = 1; offset < arr.length; offset++) {
      if (clamped - offset >= 0 && arr[clamped - offset]) return arr[clamped - offset];
      if (clamped + offset < arr.length && arr[clamped + offset]) return arr[clamped + offset];
    }
    return null;
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function beatOpacity(p, b) {
    if (p < b.start || p > b.end) return 0;
    if (p < b.peakIn && b.peakIn > b.start) return (p - b.start) / (b.peakIn - b.start);
    if (p > b.peakOut && b.end > b.peakOut) return 1 - (p - b.peakOut) / (b.end - b.peakOut);
    return 1;
  }

  let targetP = 0;
  let currentP = 0;
  let lastRenderedP = -1;

  function computeScrollProgress() {
    const trackTop = stageTrack.offsetTop;
    const trackScrollable = Math.max(1, stageTrack.offsetHeight - window.innerHeight);
    const y = window.scrollY;
    targetP = clamp01((y - trackTop) / trackScrollable);

    const docScrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const globalP = clamp01(y / docScrollable);
    railFill.style.width = (globalP * 100).toFixed(2) + "%";

    const archiveTop = archiveSection.getBoundingClientRect().top;
    const inArchive = archiveTop <= 56;
    topbar.classList.toggle("is-light", inArchive);
  }

  function render(p) {
    // 1. Draw diorama canvas
    ctx.fillStyle = "#110f0d";
    ctx.fillRect(0, 0, cw, ch);

    if (p <= 0.50) {
      // Act I: Kilmartin Croft (0.00 -> 0.50)
      const u = clamp01(p / 0.50);
      const exact = u * (N_SCOT - 1);
      const i0 = Math.floor(exact);
      const i1 = Math.min(N_SCOT - 1, i0 + 1);
      const frac = exact - i0;
      const img0 = findNearestLoaded(scotFrames, i0);
      const img1 = findNearestLoaded(scotFrames, i1);
      if (img0) drawCover(img0, 1);
      if (img1 && img1 !== img0 && frac > 0.02) drawCover(img1, frac);
    } else if (p >= 0.60) {
      // Act III: Aldborough Log Cabin (0.60 -> 1.00)
      const u = clamp01((p - 0.60) / 0.40);
      const exact = u * (N_ONT - 1);
      const i0 = Math.floor(exact);
      const i1 = Math.min(N_ONT - 1, i0 + 1);
      const frac = exact - i0;
      const img0 = findNearestLoaded(ontFrames, i0);
      const img1 = findNearestLoaded(ontFrames, i1);
      if (img0) drawCover(img0, 1);
      if (img1 && img1 !== img0 && frac > 0.02) drawCover(img1, frac);
    }

    // 2. Atlantic Crossing interlude (0.47 -> 0.64)
    let crossAlpha = 0;
    if (p >= 0.47 && p <= 0.64) {
      if (p < 0.51) crossAlpha = (p - 0.47) / 0.04;
      else if (p > 0.60) crossAlpha = 1 - (p - 0.60) / 0.04;
      else crossAlpha = 1;
    }
    crossingLayer.style.opacity = crossAlpha.toFixed(3);
    if (crossAlpha > 0.01) {
      const cu = clamp01((p - 0.49) / 0.13);
      const yr = Math.round(1841 + cu * 11);
      crossingYear.textContent = String(yr);
      const lat = (56.13 - cu * 13.55).toFixed(2);
      const lon = (5.48 + cu * 76.19).toFixed(2);
      const place = cu < 0.35 ? "ARGYLLSHIRE" : cu < 0.72 ? "NORTH ATLANTIC" : "ELGIN COUNTY";
      crossingCoords.textContent = lat + "°N · " + lon + "°W · " + place;
      if (crossingPath) {
        const len = 620;
        crossingPath.style.strokeDashoffset = String(Math.round(len * (1 - cu)));
      }
    }

    // 3. Top archival ledger status
    const archiveTop = archiveSection.getBoundingClientRect().top;
    if (archiveTop <= 56) {
      ledgerStatus.textContent = "1841 RECORD · YOUR TREE";
    } else if (p < 0.34) {
      ledgerStatus.textContent = "1840 · KILMARTIN, ARGYLL";
    } else if (p < 0.48) {
      ledgerStatus.textContent = "1841 · TORRANMORE CENSUS";
    } else if (p < 0.62) {
      const yr = Math.round(1841 + clamp01((p - 0.48) / 0.14) * 11);
      ledgerStatus.textContent = yr + " · ATLANTIC CROSSING";
    } else {
      ledgerStatus.textContent = "1852 · ALDBOROUGH, ONTARIO";
    }

    // 4. Diegetic beats
    for (const b of beats) {
      const op = beatOpacity(p, b);
      b.el.style.opacity = op.toFixed(3);
      const yShift = (1 - op) * 14;
      b.el.style.transform = "translate3d(0," + yShift.toFixed(1) + "px,0)";
    }
  }

  function tick() {
    computeScrollProgress();
    const diff = targetP - currentP;
    if (Math.abs(diff) > 0.0004) {
      currentP += diff * 0.22;
    } else {
      currentP = targetP;
    }
    if (Math.abs(currentP - lastRenderedP) > 0.0002 || lastRenderedP < 0) {
      render(currentP);
      lastRenderedP = currentP;
    }
    requestAnimationFrame(tick);
  }

  // Expose deterministic scrub helper for smooth verification/recording
  window.__ROOTS_STAGE__ = {
    forceSync: () => {
      computeScrollProgress();
      currentP = targetP;
      render(currentP);
      lastRenderedP = currentP;
    },
    isReady: () => Boolean(scotFrames[0] && scotFrames[N_SCOT - 1] && ontFrames[0]),
  };

  // Start loading frame 0 immediately, then remaining frames in parallel waves
  (async () => {
    scotFrames[0] = await loadImage("./frames/scotland_00.webp");
    render(0);
    lastRenderedP = 0;

    const tasks = [];
    for (let i = 1; i < N_SCOT; i++) {
      tasks.push(loadImage("./frames/scotland_" + pad2(i) + ".webp").then((img) => { scotFrames[i] = img; }));
    }
    for (let i = 0; i < N_ONT; i++) {
      tasks.push(loadImage("./frames/ontario_" + pad2(i) + ".webp").then((img) => { ontFrames[i] = img; }));
    }
    await Promise.all(tasks);
    render(currentP);
  })();

  requestAnimationFrame(tick);

  // =========================================================
  // CLIENT-SIDE GEDCOM PREVIEW (Living people hidden)
  // =========================================================
  const dropZone = document.getElementById("gedcom-drop");
  const fileInput = document.getElementById("gedcom-file");
  const sampleBtn = document.getElementById("gedcom-sample-btn");
  const previewBox = document.getElementById("gedcom-preview");
  const previewSummary = document.getElementById("gedcom-preview-summary");
  const previewList = document.getElementById("gedcom-preview-list");

  function parseGedcomBasic(text) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const people = [];
    let cur = null;
    let tag = "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const m = line.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Z0-9_]+)(?:\s+(.*))?$/i);
      if (!m) continue;
      const lvl = parseInt(m[1], 10);
      const t = m[3].toUpperCase();
      const val = (m[4] || "").trim();
      if (lvl === 0) {
        if (cur) people.push(cur);
        cur = val.toUpperCase() === "INDI" ? { name: "Unknown", birth: "", birthPlace: "", death: "" } : null;
        tag = "";
      } else if (cur && lvl === 1) {
        tag = t;
        if (t === "NAME") cur.name = val.replace(/\//g, "").replace(/\s+/g, " ").trim();
      } else if (cur && lvl === 2) {
        if (tag === "BIRT" && t === "DATE") cur.birth = val;
        if (tag === "BIRT" && t === "PLAC") cur.birthPlace = val;
        if (tag === "DEAT" && t === "DATE") cur.death = val;
      }
    }
    if (cur) people.push(cur);
    return people;
  }

  function showGedcomPreview(text, filename) {
    const all = parseGedcomBasic(text);
    const cutoff = new Date().getFullYear() - 110;
    const playable = all.filter((p) => {
      if (p.death && !/living|alive/i.test(p.death)) return true;
      const ym = (p.birth || "").match(/\b(1\d{3}|20\d{2})\b/);
      return ym ? parseInt(ym[1], 10) < cutoff : false;
    });
    const hiddenCount = Math.max(0, all.length - playable.length);

    previewBox.classList.add("is-visible");
    if (!all.length) {
      previewSummary.textContent = filename + " — no INDI records found. Export a standard .ged file from Ancestry, FamilySearch, or MyHeritage.";
      previewList.innerHTML = "";
      return;
    }
    previewSummary.textContent =
      filename + " · " + playable.length + " historical ancestors ready" +
      (hiddenCount > 0 ? " (" + hiddenCount + " living hidden)" : " (all historical)");

    previewList.innerHTML = playable.slice(0, 5).map((p) => {
      const yr = (p.birth || "").match(/\b\d{4}\b/)?.[0] || "Era unknown";
      const place = p.birthPlace ? " · " + p.birthPlace.split(",")[0] : "";
      return "<li><strong>" + escapeHtml(p.name) + "</strong><span>" + escapeHtml(yr + place) + "</span></li>";
    }).join("");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  const SAMPLE_GEDCOM = [
    "0 @I1@ INDI",
    "1 NAME Dugald /McLean/",
    "1 BIRT",
    "2 DATE ABT 1796",
    "2 PLAC Kilmartin, Argyllshire, Scotland",
    "1 DEAT",
    "2 DATE 30 SEP 1877",
    "0 @I2@ INDI",
    "1 NAME Annabella /McPherson/",
    "1 BIRT",
    "2 DATE ABT 1791",
    "2 PLAC Kilmartin, Argyllshire, Scotland",
    "1 DEAT",
    "2 DATE 18 MAY 1861",
    "0 @I3@ INDI",
    "1 NAME Ann Nancy /McLean/",
    "1 BIRT",
    "2 DATE ABT 1821",
    "2 PLAC Argyllshire, Scotland",
    "1 DEAT",
    "2 DATE 1898",
    "0 @I4@ INDI",
    "1 NAME John /Kennedy/",
    "1 BIRT",
    "2 DATE ABT 1815",
    "2 PLAC Scotland",
    "1 DEAT",
    "2 DATE 25 JAN 1887",
    "0 @I5@ INDI",
    "1 NAME Living /Relative/",
    "1 BIRT",
    "2 DATE 1994",
    "0 TRLR"
  ].join("\n");

  fileInput.addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    showGedcomPreview(await f.text(), f.name);
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("is-dragover");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("is-dragover"));
  dropZone.addEventListener("drop", async (e) => {
    e.preventDefault();
    dropZone.classList.remove("is-dragover");
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    showGedcomPreview(await f.text(), f.name);
  });

  sampleBtn.addEventListener("click", () => {
    showGedcomPreview(SAMPLE_GEDCOM, "kilmartin_1841_sample.ged");
  });
})();
