// ==WebMod==
// @name        Collapsing Top Bar
// @description On video pages, the top bar and the filter chips slide away as you scroll down through recommendations, and come back when you scroll up; opening comments slides the bar away until you close them; the chips also stay out of the way of settings and menu sheets
// @match       https://m.youtube.com/*
// @boxed
// @risk        0 only moves the top bar, player and chips up and down
// ==/WebMod==
const BAR = 48;        // height of YouTube's top bar
const CHIPS = 64;      // how far past the bar the chips row slides (its height plus a margin)
const THRESHOLD = 14;  // px of real scrolling in one direction before the bar reacts
const SLIDE = 0.44;    // seconds for the slide
const GLUE = 8;        // px of black above the video, to cover any seam under the top bar

trif.css(`
.trif-box-collapse #header-bar,
.trif-box-collapse .mobile-topbar-header-background,
.trif-box-collapse #player-container-id,
.trif-box-collapse ytm-engagement-panel { transition: margin-top ${SLIDE}s ease !important; }
.trif-box-collapse [data-trif-box-chips] { transition: top ${SLIDE}s ease, margin-top ${SLIDE}s ease, opacity ${SLIDE * 0.8}s ease !important; }
.trif-box-collapse #player-container-id { box-shadow: 0 -${GLUE}px 0 0 #000 !important; }
.trif-box-bar-up #header-bar,
.trif-box-bar-up .mobile-topbar-header-background,
.trif-box-bar-up #player-container-id,
.trif-box-bar-up ytm-engagement-panel { margin-top: -${BAR}px !important; }
:fullscreen #player-container-id, #player-container-id:fullscreen { margin-top: 0 !important; box-shadow: none !important; }
.trif-box-sheet [data-trif-box-chips] { visibility: hidden !important; }
`);

const root = page.root;
let onWatch = false;
let up = false;
let acc = 0;

// --- The chips row: start from a real chip and climb to whatever holds it in place ---
const CHIP_SELECTORS = [
  'ytm-chip-cloud-chip-renderer',
  'yt-chip-cloud-chip-renderer',
  'yt-chip-cloud-chip-view-model',
  'chip-view-model',
  'yt-chip-view-model',
  'chip-shape',
];
const PINNED = ['sticky', '-webkit-sticky', 'fixed'];
const PANEL = 'ytm-engagement-panel';

function parentOf(el) {
  const p = typeof el.parent === 'function' ? el.parent() : el.parent;
  return p || null;
}

function visibleChip() {
  for (const sel of CHIP_SELECTORS) {
    for (const chip of page.findAll(sel)) {
      if (chip.closest && chip.closest(PANEL)) continue;   // the comments' own filter chips aren't ours
      const r = chip.rect();
      if (r && r.height > 0 && r.bottom > 0 && r.top < page.height) return chip;
    }
  }
  return null;
}

function findChipsBar() {
  let el = visibleChip();
  for (let i = 0; el && i < 15; i++) {
    if (el.tag === 'body' || el.tag === 'html' || el.tag === 'ytm-watch' || el.tag === PANEL) break;
    const pos = el.style('position');
    if (PINNED.includes(pos)) return { el, pos };
    el = parentOf(el);
  }
  return null;
}

let chipsCss = null;
let chipsKey = '';

function prepareChips() {
  const found = findChipsBar();
  if (!found) { trif.log('Collapsing Top Bar: no pinned chips row found'); return; }
  const { el, pos } = found;
  const marked = el.attr('data-trif-box-chips') !== null;
  const key = pos + '|' + page.width;
  if (marked && key === chipsKey && chipsCss) return;
  let rule;
  if (pos === 'fixed') {
    rule = `.trif-box-bar-up [data-trif-box-chips] { margin-top: -${BAR + CHIPS}px !important; opacity: 0 !important; pointer-events: none !important; }`;
  } else {
    const top = parseFloat(el.style('top'));   // read before marking, so our rule can't affect it
    if (!isFinite(top)) { trif.log('Collapsing Top Bar: chips row is sticky but has no top'); return; }
    rule = `.trif-box-bar-up [data-trif-box-chips] { top: ${top - BAR - CHIPS}px !important; }`;
  }
  el.setAttr('data-trif-box-chips', '1');
  if (chipsCss) chipsCss.remove();
  chipsCss = trif.css(rule);
  chipsKey = key;
  trif.log('Collapsing Top Bar: chips row is <' + el.tag + '>, ' + pos);
}

// --- Showing and hiding ---
let settleUntil = 0;   // while things slide, sizes change: don't read that as scrolling

function setUp(v) {
  v = v && onWatch;
  if (v === up) return;
  if (v) prepareChips();
  up = v;
  if (v) root.classes.add('trif-box-bar-up');
  else root.classes.remove('trif-box-bar-up');
  acc = 0;
  settleUntil = performance.now() + SLIDE * 1000 + 60;
}

// Only a real page change resets things; opening a sheet just changes the #hash
let lastPage = '';
function checkUrl(url) {
  let path = '', pageKey = '';
  try { const u = new URL(url); path = u.pathname; pageKey = u.pathname + u.search; } catch (e) {}
  if (pageKey === lastPage) return;
  lastPage = pageKey;
  onWatch = path.startsWith('/watch');
  if (onWatch) root.classes.add('trif-box-collapse');
  else root.classes.remove('trif-box-collapse');
  acc = 0;
  chipsKey = '';
  inner = null;
  panelWas = false;
  setUp(false);
}

// dy > 0: content scrolled toward the end -> hide; dy < 0 -> show
function moved(dy) {
  if (!dy) return;
  if ((dy > 0) !== (acc > 0)) acc = 0;
  acc += dy;
  if (acc > THRESHOLD) setUp(true);
  else if (acc < -THRESHOLD) setUp(false);
}

// --- Settings and menu sheets: YouTube marks them with #bottom-sheet in the address ---
let sheetOpen = false;
function checkSheet() {
  const open = onWatch && String(page.url).includes('#bottom-sheet');
  if (open === sheetOpen) return;
  sheetOpen = open;
  if (open) {
    prepareChips();   // make sure the chips row is marked so we can hide it
    root.classes.add('trif-box-sheet');
  } else {
    root.classes.remove('trif-box-sheet');
  }
}

// --- Comments (and other engagement panels): while one is on screen, the bar stays hidden ---
let panelWas = false;
function panelOpen() {
  for (const p of page.findAll(PANEL)) {
    if (p.style('display') === 'none' || p.style('visibility') === 'hidden') continue;
    const r = p.rect();
    if (r && r.height > 0 && r.width > 0 && r.bottom > 0 && r.top < page.height) return true;
  }
  return false;
}

// --- Real scroll positions only, clamped so rubber-banding past either end counts as nothing ---
function winPos() {
  const max = Math.max(0, root.scrollHeight - page.height);
  return Math.min(max, Math.max(0, page.scrollY));
}
function innerPos(el) {
  const max = Math.max(0, el.scrollHeight - el.clientHeight);
  return Math.min(max, Math.max(0, el.scrollTop));
}

// A panel that scrolls inside its own box: find that box from where you touch
const SCROLLY = ['auto', 'scroll', 'overlay'];
function findScroller(t) {
  let el = t;
  for (let i = 0; el && i < 25; i++) {
    if (el.tag === 'body' || el.tag === 'html') break;
    if (SCROLLY.includes(el.style('overflow-y')) && el.scrollHeight > el.clientHeight + 1) return el;
    el = parentOf(el);
  }
  return null;   // the page itself
}

let inner = null, innerLast = 0;
function pickScroller(e) {
  const t = e.target;
  if (!t || (t.closest && t.closest('#player-container-id, #header-bar'))) return;
  inner = findScroller(t);
  if (inner) innerLast = innerPos(inner);
}
page.on('touchstart', pickScroller);
page.on('wheel', pickScroller);

checkUrl(page.url);
trif.onUrl((url) => { checkUrl(url); checkSheet(); });

let winLast = winPos();
setInterval(() => {
  checkSheet();
  if (!onWatch) return;
  const w = winPos();
  const s = inner ? innerPos(inner) : 0;
  if (panelOpen()) {                        // comments open: bar slides away and stays away
    if (!up) setUp(true);
    panelWas = true;
    winLast = w; innerLast = s; acc = 0;
    return;
  }
  if (panelWas) {                           // comments just closed: bring the bar back
    panelWas = false;
    setUp(false);
    winLast = w; innerLast = s;
    return;
  }
  if (performance.now() < settleUntil) {   // just re-baseline while sliding
    winLast = w; innerLast = s;
    return;
  }
  if (w !== winLast) { moved(w - winLast); winLast = w; }
  if (inner && s !== innerLast) { moved(s - innerLast); innerLast = s; }
}, 60);

page.on('fullscreenchange', () => { acc = 0; setUp(false); });
