(() => {
  const alive = document.querySelector('.alive');
  const stage = document.querySelector('.stage');
  const sheet = document.querySelector('.sheet');
  const rows = document.getElementById('rows');
  const plate = document.getElementById('plate');
  const vids = [...document.querySelectorAll('.pv')];
  const rws = [...document.querySelectorAll('.rw')];
  const phead = document.querySelector('.phead');
  const cols = document.querySelector('.cols');
  const foot = document.querySelector('.foot');
  const run = sheet.querySelector('.run');
  const reveal = document.getElementById('reveal');
  const mast = document.querySelector('.mast');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // names get their own layer so they can lift off the lines and travel
  const lift = document.createElement('div');
  lift.className = 'lift';
  stage.appendChild(lift);
  const blanks = document.createElement('div');
  blanks.className = 'blanks';
  rows.appendChild(blanks);
  const lns = rws.map(r => {
    const nm = r.querySelector('.nm');
    const c = nm.cloneNode(true);
    c.classList.add('ln');
    lift.appendChild(c);
    nm.style.visibility = 'hidden';
    return c;
  });

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (p, a, b) => clamp((p - a) / (b - a));
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const lerp = (a, b, t) => a + (b - a) * t;

  let L = null;
  function measure() {
    rws.forEach((r, i) => { r.style.top = (i * rws[0].offsetHeight) + 'px'; });
    const rr = rows.getBoundingClientRect();
    const st = stage.getBoundingClientRect();
    const desk = innerWidth >= 900;
    L = {
      desk,
      rowsTop: rr.top - st.top, rowsLeft: rr.left - st.left, rowsW: rr.width, rowsH: rr.height,
      stageW: st.width, stageH: st.height,
      sheetLeft: sheet.getBoundingClientRect().left - st.left,
      rows: rws.map((r, i) => ({ top: i * rws[0].offsetHeight, h: rws[0].offsetHeight })),
      names: rws.map(r => { const n = r.querySelector('.nm').getBoundingClientRect(); return { x: n.left - st.left, y: n.top - st.top, h: n.height }; }),
      mastBottom: mast.getBoundingClientRect().bottom,
      runBottom: run.getBoundingClientRect().bottom - st.top,
      headBottom: phead.getBoundingClientRect().bottom - st.top,
    };
    // blank ruled lines under the household, like the rest of an unused page
    const h = L.rows[0].h;
    const start = L.rows[3].top + h;
    let html = '';
    blanks.style.top = start + 'px';
    for (let y = start; y < L.rowsH - 4; y += h) html += '<i style="height:' + h + 'px"></i>';
    blanks.innerHTML = html;
  }

  function frame() {
    if (!L) measure();
    const total = alive.offsetHeight - stage.offsetHeight;
    const aliveTop = alive.getBoundingClientRect().top;
    const p = clamp(-aliveTop / total);

    const open = ease(seg(p, 0.25, 0.50));
    const merge = ease(seg(p, 0.64, 0.84));
    const out = ease(seg(p, 0.83, 0.94));

    phead.style.opacity = 1 - seg(p, 0.03, 0.13);
    cols.style.opacity = 1 - seg(p, 0.06, 0.16);
    foot.style.opacity = 1 - seg(p, 0.16, 0.30);
    run.style.opacity = 1 - seg(p, 0.55, 0.62);
    blanks.style.opacity = 1 - seg(p, 0.08, 0.2);

    const n = rws.length;
    let fullTop, fullH, fullLeft, fullRight;
    if (L.desk) {
      const sr = sheet.getBoundingClientRect(); const st = stage.getBoundingClientRect();
      fullTop = sr.top - st.top - L.rowsTop; fullH = sr.height;
      fullLeft = sr.left - st.left - L.rowsLeft; fullRight = (L.rowsLeft + L.rowsW) - (sr.right - st.left);
    } else {
      fullTop = -L.rowsTop; fullH = L.stageH;
      fullLeft = -L.rowsLeft; fullRight = (L.rowsLeft + L.rowsW) - L.stageW;
    }

    // Keep the lifted names together above the picture until the slits close.
    const stackTop = L.desk ? L.runBottom + 20 : L.mastBottom + 32;
    const stackGap = L.desk ? 60 : 39;
    const nameBottom = stackTop + (L.desk ? 1 : n - 1) * stackGap + (L.desk ? 54 : 44);
    const bottom = L.desk ? fullTop + fullH - 26 : L.stageH - L.rowsTop - 18;
    const areaTop = nameBottom + (L.desk ? 24 : 18) - L.rowsTop;
    const src = L.desk ? 'assets/media/croft-desktop.webp' : 'assets/media/croft-phone.webp';
    const ratio = L.desk ? 1500 / 1800 : 1800 / 1200;
    if (vids[0].getAttribute('src') !== src) vids.forEach(v => v.setAttribute('src', src));

    // Four consecutive slices of a single image, displayed without cropping.
    const areaH = Math.max(160, bottom - areaTop);
    const gapMax = L.desk ? 14 : 12;
    const startW = Math.min(L.rowsW, (areaH - gapMax * (n - 1)) / ratio);
    const startH = startW * ratio;
    const startLeft = (L.rowsW - startW) / 2;
    const startTop = areaTop + Math.max(0, (areaH - gapMax * (n - 1) - startH) * .35);

    let endW, endH, endLeft, endTop;
    if (L.desk) {
      endW = L.rowsW - fullLeft - fullRight;
      endH = fullH;
      endLeft = fullLeft;
      endTop = fullTop;
    } else {
      // Leave room beneath the croft for the chapter title, printed on paper.
      const availableH = L.stageH - L.mastBottom - 16 - 208;
      endW = Math.min(L.stageW, availableH / ratio);
      endH = endW * ratio;
      endLeft = -L.rowsLeft + (L.stageW - endW) / 2;
      endTop = L.mastBottom + 16 - L.rowsTop;
    }

    const gap = lerp(gapMax + 10, gapMax, open) * (1 - merge);
    const plateW = lerp(startW, endW, merge);
    const continuousH = lerp(startH, endH, merge);
    const sliceH = continuousH / n;
    const plateLeft = lerp(startLeft, endLeft, merge);
    const firstTop = lerp(startTop, endTop, merge);

    plate.style.opacity = seg(p, 0.25, 0.30).toFixed(3);
    plate.style.top = firstTop.toFixed(2) + 'px';
    plate.style.height = (continuousH + gap * (n - 1)).toFixed(2) + 'px';
    plate.style.left = plateLeft.toFixed(2) + 'px';
    plate.style.right = (L.rowsW - plateLeft - plateW).toFixed(2) + 'px';

    rws.forEach((r, i) => {
      r.querySelector('.no').style.opacity = 1 - seg(p, 0.05, 0.14);
      r.querySelector('.ag').style.opacity = 1 - seg(p, 0.05, 0.14);
      r.querySelector('.oc').style.opacity = 1 - seg(p, 0.05, 0.14);
      r.style.borderBottomColor = 'rgba(164,56,44,' + (0.55 * (1 - seg(p, 0.08, 0.2))).toFixed(3) + ')';
      const v = vids[i];
      const slit = v.parentElement;
      const visibleH = sliceH * Math.max(.025, open);
      const inset = (sliceH - visibleH) / 2;
      slit.style.top = (i * (sliceH + gap) + inset).toFixed(2) + 'px';
      slit.style.height = (visibleH + (merge > .995 && i < n - 1 ? .75 : 0)).toFixed(2) + 'px';
      const dispW = Math.max(plateW, continuousH / ratio);
      const dispH = dispW * ratio;
      v.style.width = dispW.toFixed(2) + 'px';
      v.style.height = dispH.toFixed(2) + 'px';
      v.style.left = ((plateW - dispW) / 2).toFixed(2) + 'px';
      v.style.top = (-((dispH - continuousH) / 2 + i * sliceH + inset)).toFixed(2) + 'px';
    });

    plate.style.setProperty('--scrim', (L.desk ? seg(p, .7, .86) : 0).toFixed(3));
    plate.querySelector('.plate-cap').style.opacity = (L.desk ? seg(p, .84, .91) : 0).toFixed(3);
    sheet.classList.toggle('slit-active', p > .18);

    const up = ease(seg(p, 0.06, 0.25));
    const fadeN = 1 - seg(p, 0.57, 0.64);
    lns.forEach((ln, i) => {
      const nm = L.names[i];
      const hx = L.rowsLeft + (L.desk ? (i % 2) * (L.rowsW / 2) + 2 : 2);
      const hy = stackTop + (L.desk ? Math.floor(i / 2) : i) * stackGap;
      const x = lerp(nm.x, hx, up), y = lerp(nm.y, hy, up);
      const sc = lerp(1, L.desk ? .9 : 1, up);
      ln.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) scale(' + sc.toFixed(3) + ')';
      ln.style.opacity = fadeN.toFixed(3);
      ln.classList.remove('light');
    });

    if (!L.desk) {
      reveal.style.top = (L.rowsTop + endTop + endH + 24).toFixed(2) + 'px';
      reveal.style.bottom = 'auto';
    } else {
      reveal.style.top = '';
      reveal.style.bottom = '';
    }
    reveal.style.opacity = out;
    reveal.style.transform = (L.desk ? 'translate(-50%,' : 'translateY(') + ((1 - out) * 16).toFixed(1) + 'px)';

    // masthead: solid paper once the hero is passed, dark over the closing section
    const past = -aliveTop > total - 2;
    mast.classList.toggle('solid', past || p > 0.0 && false);
    mast.classList.toggle('over', false);
    const play = document.getElementById('play').getBoundingClientRect();
    mast.classList.toggle('dark', play.top < 40);

    requestAnimationFrame(frame);
  }

  addEventListener('resize', () => { L = null; });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { L = null; });
  

  requestAnimationFrame(frame);

  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.play().catch(() => {}); else e.target.pause(); }), { threshold: .25 });
  document.querySelectorAll('video[data-autoplay]').forEach(v => io.observe(v));

  // ---------- sample tree ----------
  const sample = [
    { gen: 'Generation 1', name: 'Dugald McLean', born: 'c.1797', g: 'likely' },
    { gen: 'Generation 1', name: 'Anabella McPherson', born: 'c.1791', g: 'likely' },
    { gen: 'Generation 2', name: 'John McLean', born: 'c.1825', g: 'likely' },
    { gen: 'Generation 2', name: 'Jane McLean', born: 'c.1827', g: 'likely' },
    { gen: 'Generation 3', name: '', born: '', g: 'living', living: true },
    { gen: 'Generation 4', name: '', born: '', g: 'living', living: true },
    { gen: 'Generation 5', name: '', born: '', g: 'living', living: true },
  ];
  const frows = document.getElementById('frows');
  const family = document.getElementById('family');
  const drop = document.getElementById('drop');
  let built = false, timers = [];
  function build() {
    timers.forEach(clearTimeout); timers = [];
    frows.innerHTML = '';
    family.classList.add('on');
    sample.forEach((s, i) => {
      const el = document.createElement('div');
      el.className = 'fr' + (s.living ? ' living' : '');
      el.innerHTML = '<span class="fn"><span class="gen">' + s.gen + '</span>' + (s.living ? 'Living person' : s.name) + '</span>' +
        '<span class="fb">' + (s.living ? '····' : s.born) + '</span>' +
        '<span class="fg ' + s.g + '">' + (s.living ? 'Hidden' : s.g) + '</span>';
      frows.appendChild(el);
      timers.push(setTimeout(() => el.classList.add('in'), reduce ? 0 : 350 + i * 380));
    });
    built = true;
  }
  function start(scroll) {
    build();
    if (scroll) setTimeout(() => family.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }), 200);
  }
  document.getElementById('sample').addEventListener('click', e => { e.stopPropagation(); start(true); });
  drop.addEventListener('click', () => start(true));
  drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(true); } });
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', () => start(true));
  const fio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !built) build(); }), { threshold: .45 });
  fio.observe(drop);
  window.__buildTree = build;
})();
