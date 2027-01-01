(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const SVGNS = "http://www.w3.org/2000/svg";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // chart geometry (chart units, 1000 x 1900), from Natural Earth 50m, oblique Mercator along the route
  const K = { x: 500, y: 275 };    // Kilmartin
  const A = { x: 500, y: 1525 };   // Aldborough
  const PLACES = {"glasgow":[501,255.9],"dublin":[571.5,264.4],"edinburgh":[493.7,242.3],"inverness":[461.5,269],"belfast":[539.4,269.2],"cork":[617,287],"quebec":[539.5,1309.6],"montreal":[540.7,1363.4],"halifax":[661.7,1226.2],"newyork":[632.1,1446.4],"boston":[633.1,1375.5],"toronto":[508.1,1475.1],"detroit":[485.1,1548.3],"stjohns":[681.1,1018.8],"reykjavik":[339,519.9],"liverpool":[554,217.2]};

  // load chart once, inline so labels and thread share coordinates
  const chartReady = fetch("assets/chart.svg").then(r => r.text()).then(txt => {
    for (const id of ["heroChart", "mainChart"]) {
      const host = document.getElementById(id);
      host.innerHTML = txt;
      const svg = host.querySelector("svg");
      svg.removeAttribute("width"); svg.removeAttribute("height");
      svg.style.width = "100%"; svg.style.height = "100%";
      // unique ids per copy (clip paths)
      const sfx = "-" + id;
      svg.innerHTML = svg.innerHTML.replace(/id="([^"]+)"/g, 'id="$1' + sfx + '"').replace(/url\(#([^)]+)\)/g, 'url(#$1' + sfx + ')');
    }
  }).catch(() => {});

  // ---------- thread curve ----------
  // A laid thread: starts at Kilmartin, bellies out over the Atlantic, comes back to Aldborough.
  const bez = [
    [K.x, K.y],
    [640, 520],
    [690, 820],
    [640, 1010],
  ];
  const bez2 = [
    [640, 1010],
    [590, 1200],
    [430, 1330],
    [A.x, A.y],
  ];
  function bezPt(b, t) {
    const u = 1 - t;
    return [
      u*u*u*b[0][0] + 3*u*u*t*b[1][0] + 3*u*t*t*b[2][0] + t*t*t*b[3][0],
      u*u*u*b[0][1] + 3*u*u*t*b[1][1] + 3*u*t*t*b[2][1] + t*t*t*b[3][1],
    ];
  }
  // sample densely, compute arc length
  const samples = [];
  for (let i = 0; i <= 160; i++) samples.push(bezPt(bez, i / 160));
  for (let i = 1; i <= 160; i++) samples.push(bezPt(bez2, i / 160));
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i-1] + Math.hypot(samples[i][0]-samples[i-1][0], samples[i][1]-samples[i-1][1]));
  const LEN = cum[cum.length-1];
  function pointAt(len) {
    len = clamp(len, 0, LEN);
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] < len) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo] || 1;
    const t = (len - cum[lo]) / seg;
    return [lerp(samples[lo][0], samples[hi][0], t), lerp(samples[lo][1], samples[hi][1], t)];
  }
  function tangentAt(len) {
    const a = pointAt(len - 3), b = pointAt(len + 3);
    const dx = b[0]-a[0], dy = b[1]-a[1], l = Math.hypot(dx, dy) || 1;
    return [dx/l, dy/l];
  }

  // stops as fractions of thread length
  const STOPS = [
    { id: "croft", at: 0.0, year: "1840", label: "Torranmore croft", sub: "Kilmartin, Argyll", kind: "video",
      src: "assets/scot_hearth.mp4", poster: "assets/scot_hearth.jpg", cap: "Spring 1840 · the peat hearth" },
    { id: "census", at: 0.17, year: "1841", label: "The census", sub: "June 1841", kind: "record" },
    { id: "crossing", at: 0.52, year: "1849", label: "The crossing", sub: "before May 1849", kind: "note" },
    { id: "ontario", at: 0.86, year: "1852", label: "Aldborough cabin", sub: "Elgin County, Ontario", kind: "img",
      src: "assets/ontario.jpg", cap: "1851/52 · the log cabin" },
    { id: "after", at: 1.0, year: "1877", label: "What really happened next", sub: "Purcell Cemetery", kind: "after" },
  ];

  // ---------- labels ----------
  function el(name, attrs = {}, text) {
    const e = document.createElementNS(SVGNS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  const placeNames = $("#placeNames");
  const seaNames = $("#seaNames");
  const labelSpec = [
    ["scotland", 395, 150, 40, "SCOTLAND", "region"],
    ["ireland", 640, 330, 30, "IRELAND", "region"],
    ["england", 520, 120, 0, "", ""],
  ];
  const places = [
    
    
    
    { p: PLACES.dublin, t: "Dublin", dx: 10, dy: 6, anchor: "start", s: 19 },
    { p: PLACES.belfast, t: "Belfast", dx: 10, dy: -6, anchor: "start", s: 17 },
    { p: PLACES.stjohns, t: "St. John's", dx: 10, dy: 4, anchor: "start", s: 19 },
    { p: PLACES.halifax, t: "Halifax", dx: 10, dy: 4, anchor: "start", s: 19 },
    { p: PLACES.quebec, t: "Québec", dx: -10, dy: 4, anchor: "end", s: 19 },
    { p: PLACES.montreal, t: "Montréal", dx: -10, dy: 6, anchor: "end", s: 19 },
    { p: PLACES.boston, t: "Boston", dx: 10, dy: 4, anchor: "start", s: 18 },
    { p: PLACES.newyork, t: "New York", dx: 10, dy: 6, anchor: "start", s: 19 },
    { p: PLACES.toronto, t: "Toronto", dx: 12, dy: -8, anchor: "start", s: 18 },
    { p: PLACES.detroit, t: "Detroit", dx: -10, dy: 16, anchor: "end", s: 17 },
    { p: PLACES.reykjavik, t: "Reykjavík", dx: 0, dy: 26, anchor: "middle", s: 18 },
  ];
  for (const pl of places) {
    if (!pl.p) continue;
    placeNames.appendChild(el("circle", { cx: pl.p[0], cy: pl.p[1], r: 3.2, fill: "#3d3122" }));
    placeNames.appendChild(el("text", { x: pl.p[0] + pl.dx, y: pl.p[1] + pl.dy, "font-size": pl.s, "text-anchor": pl.anchor, class: "small" }, pl.t));
  }
  // region names
  placeNames.appendChild(el("text", { x: 330, y: 120, "font-size": 44, "text-anchor": "middle", transform: "rotate(-14 330 120)" }, "SCOTLAND"));
  placeNames.appendChild(el("text", { x: 690, y: 372, "font-size": 34, "text-anchor": "middle", transform: "rotate(-14 690 372)" }, "IRELAND"));
  placeNames.appendChild(el("text", { x: 250, y: 1560, "font-size": 40, "text-anchor": "middle", transform: "rotate(-14 250 1560)" }, "CANADA WEST"));
  // sea names along the rotation
  seaNames.appendChild(el("text", { x: 800, y: 760, "font-size": 46, "text-anchor": "middle", transform: "rotate(-72 800 760)" }, "North Atlantic Ocean"));
  seaNames.appendChild(el("text", { x: 300, y: 760, "font-size": 34, "text-anchor": "middle", transform: "rotate(-72 300 760)" }, "Labrador Sea"));

  // compass rose: north points to the left (chart is turned so the route runs down)
  const compass = $("#compass");
  (function drawCompass() {
    const cx = 170, cy = 470;
    const g = el("g", { transform: `translate(${cx} ${cy})`, opacity: "0.85" });
    g.appendChild(el("circle", { r: 62, fill: "none", stroke: "#3d3122", "stroke-width": 1.2 }));
    g.appendChild(el("circle", { r: 54, fill: "none", stroke: "#3d3122", "stroke-width": 0.6 }));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const long = i % 4 === 0 ? 62 : i % 2 === 0 ? 40 : 26;
      const w = i % 4 === 0 ? 7 : 4;
      const tipx = Math.cos(a) * long, tipy = Math.sin(a) * long;
      const px = Math.cos(a + Math.PI / 2) * w, py = Math.sin(a + Math.PI / 2) * w;
      g.appendChild(el("path", { d: `M0 0L${tipx + px} ${tipy + py}L${tipx} ${tipy}Z`, fill: i % 2 ? "#3d3122" : "#f1e6cc", stroke: "#3d3122", "stroke-width": 0.8 }));
      g.appendChild(el("path", { d: `M0 0L${tipx - px} ${tipy - py}L${tipx} ${tipy}Z`, fill: i % 2 ? "#f1e6cc" : "#3d3122", stroke: "#3d3122", "stroke-width": 0.8 }));
    }
    // north is toward -x (left). Put N there.
    g.appendChild(el("text", { x: -80, y: 8, "font-size": 26, "text-anchor": "middle" }, "N"));
    compass.appendChild(g);
  })();

  // ---------- stops on map ----------
  const stopsG = $("#stopsG");
  const stopEls = STOPS.map((s, i) => {
    const [x, y] = pointAt(s.at * LEN);
    const g = el("g", { class: "stop", "data-i": i });
    g.appendChild(el("circle", { class: "stop-pin", cx: x, cy: y, r: 10 }));
    // labels: put them on the side away from the belly where possible
    const left = !(s.id === "crossing" || s.id === "after");
    const lx = left ? x - 20 : x + 20;
    const anchor = left ? "end" : "start";
    let ly1 = y - 2, ly2 = y + 24;
    if (s.id === "after") { ly1 = y - 6; ly2 = y + 20; }
    const lab = el("text", { class: "stop-label", x: lx, y: ly1, "font-size": 26, "text-anchor": anchor }, s.label);
    const yr = el("text", { class: "stop-year", x: lx, y: ly2, "font-size": 19, "text-anchor": anchor }, s.year + " · " + s.sub);
    g.appendChild(lab); g.appendChild(yr);
    stopsG.appendChild(g);
    return { g, pin: g.querySelector(".stop-pin"), x, y };
  });

  // ghost full path
  function pathFromLen(len, sway) {
    const n = Math.max(2, Math.round(len / 8));
    let d = "";
    for (let i = 0; i <= n; i++) {
      const l = (len * i) / n;
      let [x, y] = pointAt(l);
      if (sway) {
        const [tx, ty] = tangentAt(l);
        // perpendicular
        const env = Math.sin(Math.PI * (i / n)); // pinned at both ends
        const wob = Math.sin(i / n * Math.PI * 2.2 + sway.phase) * sway.amp * env;
        x += -ty * wob; y += tx * wob;
      }
      d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }
    return d;
  }
  $("#threadGhost").setAttribute("d", pathFromLen(LEN));

  // hero thread: from the pin at Kilmartin, a loose end hanging
  (function heroThread() {
    const d = `M${K.x} ${K.y} C ${K.x + 30} ${K.y + 120}, ${K.x - 40} ${K.y + 230}, ${K.x + 10} ${K.y + 360} S ${K.x + 60} ${K.y + 560}, ${K.x + 20} ${K.y + 700}`;
    $("#heroThread").setAttribute("d", d);
    $("#heroThreadShadow").setAttribute("d", d);
    $("#heroPin").setAttribute("cx", K.x);
    $("#heroPin").setAttribute("cy", K.y);
  })();

  // ---------- state ----------
  const journey = $("#journey");
  const stage = $("#stage");
  const world = $("#chartWorld");
  const threadMain = $("#threadMain");
  const threadShadow = $("#threadShadow");
  const threadTwist = $("#threadTwist");
  const headG = $("#headG");
  const win = $("#window");
  const slip = $("#slip");
  const hudYear = $("#hudYear");
  const hudSurname = $("#hudSurname");
  const pullHint = $("#pullHint");
  const progressBar = $("#progressBar");
  const surnameInput = $("#surname");

  let target = 0;      // desired progress 0..1
  let shown = 0;       // eased progress
  let vel = 0;
  let swayPhase = 0;
  let activeStop = -1;
  let surname = "McLean";

  function journeyProgress() {
    const r = journey.getBoundingClientRect();
    const total = journey.offsetHeight - innerHeight;
    return clamp(-r.top / total, 0, 1);
  }

  // map progress: hold a little at the start so the first stop is seen
  function threadFraction(p) {
    return clamp(p, 0, 1);
  }

  // camera: keep the head in view. On phone the head sits around 40% down; chart scale fits width.
  function layout() {
    const vw = stage.clientWidth, vh = stage.clientHeight;
    const desktop = vw >= 900;
    // scale: phone -> chart a bit wider than screen so coastlines are big; desktop -> chart height fits with margin
    let scale;
    if (desktop) scale = (vh * 1.25) / 1900 * 1.0, scale = Math.max(scale, (vw * 0.46) / 1000);
    else scale = (vw * 1.25) / 1000;
    world.dataset.scale = scale;
    world.dataset.desktop = desktop ? "1" : "0";
  }
  layout();
  addEventListener("resize", layout);

  function placeCamera(frac) {
    const vw = stage.clientWidth, vh = stage.clientHeight;
    const scale = parseFloat(world.dataset.scale);
    const desktop = world.dataset.desktop === "1";
    const [hx, hy] = pointAt(frac * LEN);
    // focus point on screen
    const fx = desktop ? vw * 0.36 : vw * 0.40;
    const fy = desktop ? vh * 0.46 : vh * 0.40;
    let tx = fx - hx * scale;
    let ty = fy - hy * scale;
    // clamp so we don't show beyond chart edges too much
    const cw = 1000 * scale, ch = 1900 * scale;
    if (cw > vw) tx = clamp(tx, vw - cw - 40, 40); else tx = (vw - cw) / 2 + (desktop ? -vw * 0.08 : 0);
    if (ch > vh) ty = clamp(ty, vh - ch - 20, 60); else ty = (vh - ch) / 2;
    world.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${scale.toFixed(4)})`;
  }

  // ---------- windows ----------
  const media = $("#windowMedia");
  function showStop(i) {
    if (i === activeStop) return;
    activeStop = i;
    const s = STOPS[i];
    stopEls.forEach((se, j) => se.pin.classList.toggle("on", j <= i));
    if (!s) { win.classList.remove("show"); slip.classList.remove("show"); return; }
    if (s.kind === "video" || s.kind === "img") {
      slip.classList.remove("show");
      if (s.kind === "video") {
        media.innerHTML = `<video src="${s.src}" poster="${s.poster}" muted loop playsinline autoplay preload="auto"></video>`;
        const v = media.querySelector("video"); v.play().catch(() => {});
      } else {
        media.innerHTML = `<img src="${s.src}" alt="${s.cap}">`;
      }
      $("#windowYear").textContent = s.year;
      $("#windowPlace").textContent = s.cap;
      win.classList.toggle("pos-left", s.id === "ontario");
      win.classList.add("show");
    } else {
      win.classList.remove("show");
      slip.innerHTML = slipHTML(s.kind);
      slip.classList.add("show");
    }
  }
  function slipHTML(kind) {
    if (kind === "record") return `
      <p class="slip-eyebrow">June 1841 · Enumerator's sheet</p>
      <h3>1841 Scotland Census — Torranmore, Kilmartin</h3>
      <blockquote>“MCLEAN Dugald M 50 Farmer Argyllshire | MCLEAN Anabella F 50 Argyllshire | MCLEAN John M 16 Argyllshire | MCLEAN Jane F 14 Argyllshire”</blockquote>
      <p class="slip-src">Piece 521 · Enumeration District 1 · Page 5 · typed volunteer transcription (FreeCEN). Marked likely.</p>
      <p class="slip-eyebrow">Keep pulling the thread</p>
      <h3 style="font-size:19px">to follow them across the Atlantic →</h3>`;
    if (kind === "note") return `
      <p class="slip-eyebrow">Between the censuses</p>
      <h3>Across the Atlantic, before May 1849</h3>
      <blockquote>“Not in the 1842 Aldborough census index (OGS typed index); Dugald and Annabella crossed from Argyll to Aldborough Township, Elgin County, Ontario by May 1849.”</blockquote>
      <p class="slip-src">The ship and the exact year are not yet known from the records. The thread shows the journey, not a ship's track. Marked likely.</p>`;
    return `
      <p class="slip-eyebrow">Verified family history · 1841–1877</p>
      <h3>What really happened next</h3>
      <ol>
        <li><b>Before May 1849</b><span>Dugald and Annabella crossed from Argyll to Aldborough Township. <span class="badge">Likely</span></span></li>
        <li><b>1851/52</b><span>Daughter Ann (Nancy) and John Kennedy on the Aldborough census with Donald, Dougal and Margret. <span class="badge">Likely</span></span></li>
        <li><b>18 May 1861</b><span>Annabella died aged 70. Her stone: “native of Argyleshire, Kilmartin Parish, Scotland.” <span class="badge">Proven</span></span></li>
        <li><b>30 Sept 1877</b><span>Dugald died aged 80 in Aldborough. Estate File 711 names Ann, wife of John Kennedy. <span class="badge">Proven</span></span></li>
      </ol>`;
  }

  function currentStop(frac) {
    // a stop is active once the head reaches it, until the next
    let idx = -1;
    for (let i = 0; i < STOPS.length; i++) if (frac >= STOPS[i].at - 0.005) idx = i;
    return idx;
  }

  // year readout interpolates between stops
  function yearAt(frac) {
    const pts = [[0, 1840], [0.17, 1841], [0.52, 1849], [0.86, 1852], [1, 1877]];
    for (let i = 1; i < pts.length; i++) {
      if (frac <= pts[i][0]) {
        const t = (frac - pts[i-1][0]) / (pts[i][0] - pts[i-1][0]);
        return Math.round(lerp(pts[i-1][1], pts[i][1], t));
      }
    }
    return 1877;
  }

  // ---------- animation loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    target = threadFraction(journeyProgress());
    // spring toward target: thread lags like cord
    const k = reduced ? 1 : 1 - Math.pow(0.0025, dt);
    const prev = shown;
    shown += (target - shown) * k;
    if (Math.abs(target - shown) < 0.0004) shown = target;
    vel = (shown - prev) / Math.max(dt, 0.001);
    swayPhase += dt * 3.2;

    const len = shown * LEN;
    const amp = clamp(vel * 26, -22, 22);
    const sway = reduced ? null : { amp, phase: swayPhase };
    const d = len > 1 ? pathFromLen(len, sway) : "";
    threadMain.setAttribute("d", d);
    threadShadow.setAttribute("d", d);
    threadTwist.setAttribute("d", d);
    threadTwist.style.strokeDashoffset = String(-len * 0.0);

    const [hx, hy] = pointAt(len);
    headG.setAttribute("transform", `translate(${hx.toFixed(1)} ${hy.toFixed(1)})`);
    headG.style.opacity = shown > 0.002 ? "1" : "0";

    placeCamera(shown);
    const si = currentStop(shown);
    // hide windows when journey not in view
    const jr = journey.getBoundingClientRect();
    const inView = jr.top <= 1 && jr.bottom >= innerHeight - 1;
    if (inView) showStop(si); else if (activeStop !== -2) { activeStop = -2; win.classList.remove("show"); slip.classList.remove("show"); }

    hudYear.textContent = String(yearAt(shown));
    progressBar.style.height = (shown * 100).toFixed(1) + "%";
    pullHint.classList.toggle("hide", shown > 0.04);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- drag to pull the thread ----------
  let dragging = false, dragY = 0, dragScroll = 0;
  stage.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragging = true; dragY = e.clientY; dragScroll = scrollY;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dy = e.clientY - dragY;
    // pulling down (finger moves down) draws more thread? Natural: pull the thread downward = finger moves down.
    // But scrolling down also advances. Make finger drag up advance, like pulling paper up... 
    // Brief: "touch-drag to pull the thread forward". Pulling the loose end down pulls thread out.
    const total = journey.offsetHeight - innerHeight;
    const deltaProgress = -dy / (innerHeight * 0.9);
    const newScroll = dragScroll + deltaProgress * total;
    scrollTo(0, newScroll);
  });
  const endDrag = () => { dragging = false; };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  // ---------- surname ----------
  function setSurname(v) {
    surname = (v || "McLean").trim() || "McLean";
    hudSurname.textContent = surname;
  }
  surnameInput.addEventListener("input", () => setSurname(surnameInput.value));
  $("#surnameForm").addEventListener("submit", (e) => {
    e.preventDefault();
    setSurname(surnameInput.value);
    const top = journey.offsetTop + (journey.offsetHeight - innerHeight) * 0.06;
    scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
  });

  // ---------- upload demo threads ----------
  const gedThreads = $("#gedThreads");
  const gedNodes = $("#gedNodes");
  // example family threads, deceased only
  const ged = [
    { d: "M320 470 C 320 400, 250 380, 230 320", name: "You", x: 320, y: 470, meta: "" },
    { d: "M230 320 C 200 250, 150 230, 140 170", name: "Parent", x: 230, y: 320 },
    { d: "M230 320 C 280 250, 330 240, 350 180", name: "", x: 0, y: 0 },
    { d: "M140 170 C 110 120, 90 100, 80 60", name: "Grandparent", x: 140, y: 170 },
    { d: "M350 180 C 380 120, 420 100, 440 60", name: "Grandparent", x: 350, y: 180 },
    { d: "M350 180 C 330 130, 300 110, 290 64", name: "", x: 0, y: 0 },
  ];
  function drawGed(extra) {
    gedThreads.innerHTML = "";
    gedNodes.innerHTML = "";
    const items = extra || ged;
    items.forEach((g, i) => {
      const p = el("path", { class: "ged-thread" + (i % 2 ? " alt" : ""), d: g.d });
      gedThreads.appendChild(p);
      const L = p.getTotalLength();
      p.style.strokeDasharray = L;
      p.style.strokeDashoffset = L;
      p.getBoundingClientRect();
      p.style.transition = `stroke-dashoffset 1.1s ${0.15 * i}s cubic-bezier(.3,.7,.2,1)`;
      requestAnimationFrame(() => { p.style.strokeDashoffset = 0; });
    });
    const nodes = extra ? extra.filter(n => n.name) : [
      { name: "You", x: 320, y: 470, meta: "living · hidden when shared", end: true },
      { name: "McLean line", x: 230, y: 320, meta: "" },
      { name: "Kilmartin", x: 140, y: 170, meta: "1841" },
      { name: "Aldborough", x: 350, y: 180, meta: "1852" },
    ];
    nodes.forEach(n => {
      gedNodes.appendChild(el("circle", { class: "ged-node" + (n.end ? " end" : ""), cx: n.x, cy: n.y, r: 9 }));
      gedNodes.appendChild(el("text", { class: "ged-name", x: n.x + 16, y: n.y + 6 }, n.name));
      if (n.meta) gedNodes.appendChild(el("text", { class: "ged-meta", x: n.x + 16, y: n.y + 26 }, n.meta));
    });
  }
  // draw when upload section enters view
  const upload = $("#upload");
  let gedDrawn = false;
  const io = new IntersectionObserver((ents) => {
    ents.forEach(en => { if (en.isIntersecting && !gedDrawn) { gedDrawn = true; drawGed(); } });
  }, { threshold: 0.3 });
  io.observe(upload);

  const gedFile = $("#gedFile");
  const gedStatus = $("#gedStatus");
  const gedBox = $("#ged");
  gedFile.addEventListener("change", () => {
    const f = gedFile.files && gedFile.files[0];
    if (!f) return;
    gedStatus.textContent = f.name + " · drawing your threads (mock-up: example threads shown)";
    gedDrawn = true;
    drawGed();
  });
  ["dragenter", "dragover"].forEach(ev => gedBox.addEventListener(ev, e => { e.preventDefault(); gedBox.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => gedBox.addEventListener(ev, e => { e.preventDefault(); gedBox.classList.remove("over"); }));
  gedBox.addEventListener("drop", e => {
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) { gedStatus.textContent = f.name + " · drawing your threads (mock-up: example threads shown)"; drawGed(); }
  });
})();
