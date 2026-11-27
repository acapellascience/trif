// ==WebMod==
// @name        Newsprint X
// @id 458b2707-3b23-47e7-971d-1a350aea9410
// @description X as grayscale newsprint with paper grain
// @match       https://x.com/*
// @run-at      document-start
// @risk        0 only changes how X looks: grayscale, a newsprint tint, soft ink, rules and grain (a sheet of paper of its own behind what scrolls in X's scrolling boxes)
// ==/WebMod==
// Kept in step with the desktop's Newsprint X (x.com/newsprint-x.js), less its desktop side-menu sheet: X in
// your own mode, in grayscale with a faint old-newspaper cast and soft ink that never quite reaches black,
// boxes (quoted posts, cards, pictures) ruled in ink, with a paper grain over everything, pictures included,
// that scrolls with what scrolls and stays put on X's bars, buttons and pop-ups.
(() => {
  'use strict';
  if (window.__trifNewsprint) return;
  window.__trifNewsprint = true;

  // ---------- Tweak here ----------
  // The newsprint, in order: gray; contrast below 1 lifts black and dims white (at .55 black becomes 22%
  // gray, white 78%); brightness lifts it back (1.1: black ink about 25%, the paper about 85%, a gray
  // newsprint); the faintest warmth (sepia .08)
  const TINT = 'grayscale(1) contrast(.55) brightness(1.1) sepia(.08)';
  const SOFTEN = 0.18; // a blur over everything, in px: ink soaking into paper (0 for none)
  const INK_BLEED = 0.3; // a halo round each letter in its own colour, in px (0 for none)
  const RULE_WIDTH = 3; // the black rule round pictures, videos and link cards, in px
  const BOX_RULE_WIDTH = 2; // the black rule round quoted posts (any box with a post's name line in it), in px
  const RULE_BLEED = 0.8; // the rules' halo, in px, inside and out (0 for none)
  const GRAIN = 0.22; // how dark the darkest speck of grain is (0 to 1)
  const TILE = 256;   // the grain's tile, in CSS pixels (one speck a pixel)

  const html = document.documentElement;

  // ---------- 1. Your theme ----------
  // X stays in whichever mode you're in (light, dim or lights out); nothing about the theme is changed. (An
  // earlier copy forced light mode and saved it into X's night_mode cookie.) In a dark mode the paper is dark,
  // so the grain and the rules are drawn light instead of black (html[data-trif-np-dark], set in pump from the
  // page's background).
  const isDark = () => {
    if (!document.body) return false;
    const m = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g);
    if (!m || (m.length > 3 && +m[3] === 0)) return false;
    return (+m[0] * 299 + +m[1] * 587 + +m[2] * 114) / 1000 < 100;
  };

  // ---------- 2. The grain ----------
  // One tile of newsprint, drawn here: every pixel a fleck at its own opacity (mostly faint, a few darker),
  // and a scattering of darker specks, ink and fibre. Black flecks on light paper, light ones (shade 255) on
  // the dark paper of a dark mode.
  function grainUrl(shade) {
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    const g = c.getContext('2d');
    const img = g.createImageData(TILE, TILE);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = Math.random();
      d[i] = d[i + 1] = d[i + 2] = shade;
      d[i + 3] = Math.round(255 * GRAIN * r * r);
    }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < (TILE * TILE) / 900; k++) {
      g.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${(0.15 + Math.random() * 0.25).toFixed(2)})`;
      const s = Math.random() < 0.8 ? 1 : 2;
      g.fillRect(Math.floor(Math.random() * TILE), Math.floor(Math.random() * TILE), s, s);
    }
    return c.toDataURL('image/png');
  }
  const GRAIN_URL = grainUrl(0), GRAIN_LIGHT_URL = grainUrl(255);

  const LOOK = `${TINT}${SOFTEN > 0 ? ` blur(${SOFTEN}px)` : ''}`;
  const RULE_HALO = RULE_BLEED > 0 ? `0 0 ${RULE_BLEED}px var(--trif-np-halo), inset 0 0 ${RULE_BLEED}px var(--trif-np-halo)` : 'none';
  const style = document.createElement('style');
  style.id = 'trif-np-style';
  style.textContent = `
/* The grain and the ink of the rules: black on light paper; light on a dark mode's paper */
html { --trif-np-grain: url("${GRAIN_URL}"); --trif-np-rule: #000; --trif-np-halo: rgba(0, 0, 0, .55); }
html[data-trif-np-dark] { --trif-np-grain: url("${GRAIN_LIGHT_URL}"); --trif-np-rule: #d9d9d9; --trif-np-halo: rgba(255, 255, 255, .45); }
/* The paper: every surface X paints (a background colour of its own) carries the grain, fixed to that
   surface. On the page and anything that scrolls, it scrolls with the content (local: a scrolling box's grain
   moves with what's in it); on X's fixed bars, its post button, menus and pop-ups, it stays put with them.
   Random specks, so where two surfaces meet there's no seam to see. */
[data-trif-np] {
  background-image: var(--trif-np-grain) !important;
  background-size: ${TILE}px ${TILE}px !important;
  background-repeat: repeat !important;
  background-attachment: local !important;
}
/* A see-through box that scrolls inside a fixed one (the side menu's list, say; marked data-trif-np-scroll):
   a sheet of the paper it sits on (data-trif-np-sheet: the colour of the nearest surface round it, with the
   grain) laid inside it, behind its content and as long as all of it, so it's part of what scrolls and moves
   with it exactly, as the page's own grain does; it covers the fixed grain behind. The box is sealed
   (isolation), so the sheet sits just over the box's own background and under its content. */
[data-trif-np-scroll] { isolation: isolate !important; }
[data-trif-np-scroll="static"] { position: relative !important; }
[data-trif-np-sheet] {
  position: absolute !important; top: 0 !important; left: 0 !important; z-index: -1 !important;
  margin: 0 !important; padding: 0 !important; border: 0 !important; pointer-events: none !important;
  background-image: var(--trif-np-grain) !important;
  background-size: ${TILE}px ${TILE}px !important;
  background-repeat: repeat !important;
}
/* The pictures, printed too: each picture, video and avatar (and each box X draws one as a background of,
   marked data-trif-np-pic) gray in itself, so it's gray even where the page shows past X's bars, under the
   browser's own (where the layer below can't reach); and the grain over it, on a layer in the box that holds
   it (marked data-trif-np-ink), sealed in that box (isolation), so it moves with the picture and never rises
   over X's bars. (X's own filters win, so a sensitive picture's blur stays.) */
:where(img, video, canvas, [data-trif-np-pic]) { filter: grayscale(1); }
[data-trif-np-ink] { isolation: isolate !important; }
[data-trif-np-ink="static"] { position: relative !important; }
[data-trif-np-ink]::after {
  content: ''; position: absolute; inset: 0; z-index: 2147483647; pointer-events: none; border-radius: inherit;
  background-image: var(--trif-np-grain); background-size: ${TILE}px ${TILE}px; background-repeat: repeat;
}
/* The rules: every box X draws a border all the way round with a card's rounded corners (marked
   data-trif-np-rule: "pic" for the frames round pictures, videos and link cards, "box" for quoted posts)
   ruled in solid ink, with a soft halo inside and out where the ink bled; quoted posts a little thinner.
   The rule is drawn on the box's inside edge, over its own thin border (an outline, not a thicker border), so
   no box changes size. */
[data-trif-np-rule] {
  border-color: var(--trif-np-rule) !important;
  outline: ${RULE_WIDTH}px solid var(--trif-np-rule) !important; outline-offset: -${RULE_WIDTH}px !important;
  box-shadow: ${RULE_HALO} !important;
}
[data-trif-np-rule="box"] { outline-width: ${BOX_RULE_WIDTH}px !important; outline-offset: -${BOX_RULE_WIDTH}px !important; }
/* The ink: X's own fonts, each letter given a faint halo in its own colour, ink bleeding into the paper */
${INK_BLEED > 0 ? `body *:not(svg):not(svg *) { text-shadow: 0 0 ${INK_BLEED}px currentColor !important; }` : ''}
/* The newsprint: everything on screen gray, a touch warm, ink that never quite reaches black, very slightly
   soft, through one see-through layer over the screen that takes no taps (a filter on the page itself would
   unpin X's fixed bars on some browsers) */
html::after {
  content: ''; position: fixed; inset: 0;
  z-index: 2147483647; pointer-events: none;
  -webkit-backdrop-filter: ${LOOK}; backdrop-filter: ${LOOK};
}
`;
  (document.head || html).append(style);

  // ---------- 3. Surfaces, scrolling boxes, pictures and frames, found as X draws them ----------
  // Surfaces: an opaque-enough background colour (half or more) and no picture of their own as a background.
  // Scrolling boxes: see-through ones whose content overflows them and scrolls (overflow auto or scroll), not
  // the page itself nor a text field; each gets a sheet of the paper of the nearest surface round it. Pictures:
  // images, videos and canvases, and boxes with a picture as their background (url(…), not one of this mod's
  // grain); the box holding each gets the grain over it. Boxes to rule: a border on all four sides and rounded
  // corners from 6 to 40 px (cards and frames: not the lines between posts, with a bottom border only, nor
  // pill-shaped buttons or round avatars); a quoted post ("box") is one with a post's name line in it,
  // anything else a picture's frame ("pic"). Checked as X draws them, as their classes or styles change, and
  // when a box first scrolls, a few milliseconds a frame at most.
  const MARK = 'data-trif-np';
  const SCROLL = 'data-trif-np-scroll';
  const SHEET = 'data-trif-np-sheet';
  const PIC = 'data-trif-np-pic';
  const INK = 'data-trif-np-ink';
  const RULE = 'data-trif-np-rule';
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const PICS = new Set(['IMG', 'VIDEO', 'CANVAS']);
  const SKIP = new Set(['PICTURE', 'SOURCE', 'IFRAME', 'SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'BR', 'HEAD', 'TITLE']);
  const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
  const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
  const solid = (c) => {
    const m = c && c.match(/[\d.]+/g);
    return !!m && m.length >= 3 && (m.length < 4 || +m[3] >= 0.5);
  };
  const framed = (cs) => {
    if (!SIDES.every((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none')) return false;
    const r = cs.borderTopLeftRadius;
    return !/%/.test(r) && parseFloat(r) >= 6 && parseFloat(r) <= 40;
  };
  // (does this box scroll? overflow that scrolls, and more content than room, either way)
  const scrolls = (el, cs) => el !== html && el !== document.body && !FIELDS.has(el.tagName)
    && ((/auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1)
      || (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1));
  // (the colour of the nearest surface round a box)
  const paperOf = (el) => {
    for (let p = el.parentElement; p && p !== html; p = p.parentElement) {
      const c = getComputedStyle(p).backgroundColor;
      if (solid(c)) return c;
    }
    return null;
  };

  // A scrolling box's sheet: made once, kept the length (and width) of everything in the box, measured with
  // the sheet itself folded to nothing (so it never props the box open past its content), whenever the box or
  // anything directly in it changes size
  const sheets = new WeakMap(); // scrolling box → its sheet
  function fit(box) {
    const sheet = sheets.get(box);
    if (!sheet || !box.isConnected) return;
    if (sheet.parentElement !== box) box.append(sheet);
    sheet.style.height = '0px';
    sheet.style.width = '0px';
    const h = box.scrollHeight, w = box.scrollWidth;
    sheet.style.height = `${h}px`;
    sheet.style.width = `${w}px`;
  }
  const sized = new ResizeObserver((entries) => {
    const boxes = new Set();
    for (const e of entries) {
      const t = e.target;
      const box = sheets.has(t) ? t : t.parentElement;
      if (box && sheets.has(box)) boxes.add(box);
    }
    for (const box of boxes) fit(box);
  });
  function sheetFor(box, cs, paper) {
    let sheet = sheets.get(box);
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.setAttribute(SHEET, '');
      sheet.setAttribute('aria-hidden', 'true');
      sheets.set(box, sheet);
      box.setAttribute(SCROLL, cs.position === 'static' ? 'static' : '');
      sized.observe(box);
      for (const c of box.children) sized.observe(c);
    }
    if (sheet.style.backgroundColor !== paper) sheet.style.backgroundColor = paper;
    fit(box);
  }

  // the grain over a picture: on the box that holds it (made a positioned box if it wasn't one)
  function inkOver(box) {
    if (!box || box === document.body || box === html || box.hasAttribute(INK) || box.namespaceURI !== XHTML) return;
    box.setAttribute(INK, getComputedStyle(box).position === 'static' ? 'static' : '');
  }
  function check(el) {
    if (el.namespaceURI !== XHTML || SKIP.has(el.tagName) || el.hasAttribute(SHEET)) return;
    const parent = el.parentElement;
    if (parent && sheets.has(parent)) sized.observe(el); // (something new in a scrolling box: its size counts)
    if (PICS.has(el.tagName)) { inkOver(parent); return; }
    const cs = getComputedStyle(el);
    const rule = framed(cs) ? (el.querySelector('[data-testid="User-Name"]') ? 'box' : 'pic') : null;
    if (rule === null) { if (el.hasAttribute(RULE)) el.removeAttribute(RULE); }
    else if (el.getAttribute(RULE) !== rule) el.setAttribute(RULE, rule);
    // a see-through box that scrolls: a sheet of paper inside it
    if (!el.hasAttribute(MARK) && !solid(cs.backgroundColor) && (sheets.has(el) || scrolls(el, cs))) {
      const paper = paperOf(el);
      if (paper) { sheetFor(el, cs, paper); return; }
    }
    const has = el.hasAttribute(MARK);
    if (!has && /url\(/.test(cs.backgroundImage)) {
      if (!el.hasAttribute(PIC)) el.setAttribute(PIC, '');
      inkOver(parent);
      return;
    }
    const want = solid(cs.backgroundColor) && (has || cs.backgroundImage === 'none');
    if (want !== has) el.toggleAttribute(MARK, want);
  }

  const queue = new Set();
  let frame = 0;
  function pump() {
    frame = 0;
    if (!style.isConnected) (document.head || html).append(style);
    // (a dark mode's paper: light grain and rules, see the CSS)
    const dark = isDark();
    if (dark !== html.hasAttribute('data-trif-np-dark')) html.toggleAttribute('data-trif-np-dark', dark);
    const end = performance.now() + 6;
    for (const el of queue) {
      queue.delete(el);
      if (el.isConnected) check(el);
      if (performance.now() > end) break;
    }
    if (queue.size) frame = requestAnimationFrame(pump);
  }
  const soon = () => { if (!frame) frame = requestAnimationFrame(pump); };
  const addTree = (n) => {
    if (n.nodeType !== 1) return;
    queue.add(n);
    for (const e of n.getElementsByTagName('*')) queue.add(e);
  };
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') for (const n of r.addedNodes) addTree(n);
      else queue.add(r.target);
    }
    soon();
  }).observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  // (a box whose content grew past it after it was drawn: looked at the first time it scrolls)
  document.addEventListener('scroll', (e) => {
    const t = e.target;
    if (t && t.nodeType === 1 && !sheets.has(t) && !t.hasAttribute(MARK)) { queue.add(t); soon(); }
  }, { capture: true, passive: true });
  addTree(html);
  soon();
})();
