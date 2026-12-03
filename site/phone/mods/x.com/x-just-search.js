// ==WebMod==
// @name        X: Just search
// @description Explore becomes one plain search field under X's own logo (X's top search field, gear and Explore tabs gone, and Explore's feed never loaded); Return opens X's own results
// @match       https://x.com/*
// @run-at      document-start
// @risk        1 stops X's Explore feeds (trends, news, sports, For you) from loading while you're on Explore, and shows a search field of its own instead; what you type goes to X's own search results page, nowhere else. Keeps a copy of X's logo, taken from X's own page, in x.com's storage
// ==/WebMod==
(() => {
  'use strict';
  if (window.__trifJustSearch) return;
  window.__trifJustSearch = true;

  const html = document.documentElement;
  const isExplore = (path) => /^\/explore(\/|$)/.test(path);
  // Routes X opens over the page it came from (compose, the media viewer): X keeps that page in
  // history.state.state.previousPath. Opened from Explore, they get the screen to themselves (on a phone,
  // composing is a page of its own): the search page steps aside, and comes back when you're on Explore again.
  const OVERLAY_ROUTE = /^\/(compose\/|i\/display|i\/keyboard_shortcuts|[^/]+\/status\/\d+\/(photo|video)\/)/;
  const overExplore = () => OVERLAY_ROUTE.test(location.pathname) && isExplore(String(history.state?.state?.previousPath || ''));

  // ---------- Explore's feeds never load ----------
  // While you're on Explore (or in something opened from it), X's requests for what it shows there (the
  // Explore page and its tabs' timelines, trends, the sports and news modules) get an empty answer straight
  // away, without going out: nothing to download, draw or scroll. Searching goes to /search first, so its
  // results load as usual.
  const BLOCK = /\/graphql\/[^/?]+\/(ExplorePage|ExploreSidebar|GenericTimelineById|ExploreTopics?\w*|Trend\w*|SportsHub\w*|Jetfuel\w*)(\?|$)|\/i\/jf\/|jetfuel/i;
  const EMPTY = '{"data":{}}';
  const EMPTY_URL = `data:application/json,${encodeURIComponent(EMPTY)}`;
  const urlOf = (input) => (typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url || ''));
  const blocked = (url) => (isExplore(location.pathname) || overExplore()) && BLOCK.test(url);
  const pageFetch = window.fetch;
  window.fetch = function (input, init) {
    if (blocked(urlOf(input))) return Promise.resolve(new Response(EMPTY, { status: 200, headers: { 'content-type': 'application/json' } }));
    return pageFetch.apply(this, arguments);
  };
  const xhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    // (an XHR is sent to an empty answer of its own instead: everything else about it stays X's)
    if (blocked(String(url))) { const args = [...arguments]; args[0] = 'GET'; args[1] = EMPTY_URL; return xhrOpen.apply(this, args); }
    return xhrOpen.apply(this, arguments);
  };

  // ---------- X's own logo ----------
  // Taken from wherever X draws it (its loading screen, Home's top bar, the side menu…): found by its
  // drawing, or by its "X" label, and copied clean (its shape only, none of X's classes). Kept in x.com's
  // localStorage, so Explore opened on its own still has it; until it's been seen once, a lowercase x.
  const LOGO_KEY = 'trif-xs-logo';
  let logoSvg = null;
  try { logoSvg = localStorage.getItem(LOGO_KEY); } catch (e) {}
  const findLogo = () => {
    if (logoSvg || !document.body) return;
    const path = document.querySelector('svg path[d^="M18.244 2.25"], svg path[d^="M21.742 21.75"]');
    const svg = path?.closest('svg')
      || document.querySelector('#placeholder svg, header[role=banner] h1 a[href="/home"] svg, a[aria-label="X"] svg, svg[aria-label="X"], h1[role=heading] svg');
    if (!svg || svg.closest('#trif-xs') || !svg.getAttribute('viewBox') || !svg.querySelector('path')) return;
    const NS = 'http://www.w3.org/2000/svg';
    const out = document.createElementNS(NS, 'svg');
    out.setAttribute('viewBox', svg.getAttribute('viewBox'));
    out.setAttribute('aria-hidden', 'true');
    for (const p of svg.querySelectorAll('path')) {
      const q = document.createElementNS(NS, 'path');
      q.setAttribute('d', p.getAttribute('d') || '');
      out.append(q);
    }
    logoSvg = out.outerHTML;
    try { localStorage.setItem(LOGO_KEY, logoSvg); } catch (e) {}
  };
  const putLogo = (box) => {
    const spot = box?.querySelector('.trif-xs-logo');
    if (!spot || !logoSvg || spot.dataset.real === '1') return;
    spot.innerHTML = logoSvg;
    spot.dataset.real = '1';
  };

  const style = document.createElement('style');
  style.id = 'trif-xs-style';
  style.textContent = `
/* X's Explore out of the page from the first frame (the flag is set as the route changes, before X draws):
   not drawn, taking no room, so there's nothing to scroll */
html[data-trif-xs] [data-testid=primaryColumn], html[data-trif-xs] main[role=main] > * { display: none !important; }
/* and the page itself held still */
html[data-trif-xs], html[data-trif-xs] body { overflow: hidden !important; overscroll-behavior: none !important; }
/* On a phone, X's floating top bar (your picture, its search field, the gear, the Explore tabs) is in its
   header, with the bottom bar: the header's hidden, and the bottom bar and your picture (it opens X's side
   menu) shown again inside it. (visibility, not display: nothing moves, and what's inside can come back) */
html[data-trif-xs][data-trif-xs-phone] header[role=banner] { visibility: hidden !important; }
html[data-trif-xs][data-trif-xs-phone] header[role=banner] :is([data-testid=BottomBar], [data-testid=DashButton_ProfileIcon_Link]) { visibility: visible !important; }
/* and, wherever they are, X's own search field, the Explore tabs and the gear (Explore's settings) */
html[data-trif-xs] form[role=search]:not(#trif-xs form), html[data-trif-xs] nav[role=navigation]:has([role=tab]),
html[data-trif-xs] header[role=banner] a[href*="/settings"]:not([data-testid=BottomBar] *) { visibility: hidden !important; }
/* the search page: over the main area, clear of the left menu (computer) or the bottom bar (phone) */
#trif-xs { position: fixed; z-index: 2147482000; top: 0; right: 0; left: var(--trif-xs-left, 0px); bottom: var(--trif-xs-bottom, 0px);
  background: var(--trif-xs-bg, #000); display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 28px; padding: 0 24px 18vh; box-sizing: border-box; visibility: visible !important; touch-action: none; overscroll-behavior: none; }
#trif-xs input { touch-action: manipulation; }
html:not([data-trif-xs]) #trif-xs { display: none !important; }
/* X's pop-ups (#layers: menus, the side menu) above the search page */
html[data-trif-xs] :is(div:has(> #layers), div:has(> div > #layers)) { z-index: auto !important; }
html[data-trif-xs] #layers { z-index: 2147482500 !important; }
#trif-xs .trif-xs-logo { font: 400 88px/0.7 -apple-system, system-ui, sans-serif; color: var(--trif-xs-fg); padding-bottom: 12px; user-select: none; -webkit-user-select: none; }
/* X's own logo, once found: in the text colour, about as tall as the x was */
#trif-xs .trif-xs-logo[data-real="1"] { font-size: 0; line-height: 0; padding-bottom: 4px; }
#trif-xs .trif-xs-logo svg { display: block; height: 64px; width: auto; fill: currentColor; }
#trif-xs form { width: 100%; max-width: 584px; position: relative; margin: 0; }
/* (16px: a phone doesn't zoom in on a field this size when you tap it) */
#trif-xs input { width: 100%; box-sizing: border-box; height: 48px; padding: 0 20px 0 48px; border-radius: 24px; margin: 0;
  border: 1px solid var(--trif-xs-border); background: var(--trif-xs-field); color: var(--trif-xs-fg); outline: none;
  font: 16px TwitterChirp, -apple-system, system-ui, sans-serif; -webkit-appearance: none; appearance: none; }
#trif-xs input:focus { box-shadow: var(--trif-xs-shadow); border-color: transparent; }
@media (hover: hover) { #trif-xs input:hover { box-shadow: var(--trif-xs-shadow); border-color: transparent; } }
#trif-xs form svg { position: absolute; left: 17px; top: 14px; width: 20px; height: 20px; fill: rgb(113, 118, 123); pointer-events: none; }
`;

  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.25 3.75c-3.59 0-6.5 2.91-6.5 6.5s2.91 6.5 6.5 6.5c1.795 0 3.419-.726 4.596-1.904 1.178-1.177 1.904-2.801 1.904-4.596 0-3.59-2.91-6.5-6.5-6.5zm-8.5 6.5c0-4.694 3.806-8.5 8.5-8.5s8.5 3.806 8.5 8.5c0 1.986-.682 3.815-1.824 5.262l4.781 4.781-1.414 1.414-4.781-4.781c-1.447 1.142-3.276 1.824-5.262 1.824-4.694 0-8.5-3.806-8.5-8.5z"/></svg>';

  // X's light or dark theme, from the page's background
  let lastBg = '';
  const theme = () => {
    if (!document.body) return;
    const bg = getComputedStyle(document.body).backgroundColor;
    if (bg === lastBg) return;
    const m = bg.match(/[\d.]+/g);
    if (!m || (m.length > 3 && +m[3] === 0)) return;
    lastBg = bg;
    const [r, g, b] = m.map(Number);
    const dark = r * 0.3 + g * 0.59 + b * 0.11 < 128;
    const set = (k, v) => html.style.setProperty(k, v);
    set('--trif-xs-bg', `rgb(${r}, ${g}, ${b})`);
    set('--trif-xs-fg', dark ? 'rgb(231, 233, 234)' : 'rgb(15, 20, 25)');
    set('--trif-xs-field', dark ? 'rgb(32, 35, 39)' : 'rgb(255, 255, 255)');
    set('--trif-xs-border', dark ? 'rgb(47, 51, 54)' : 'rgb(223, 225, 229)');
    set('--trif-xs-shadow', dark ? '0 1px 6px rgba(0, 0, 0, 0.6)' : '0 1px 6px rgba(32, 33, 36, 0.28)');
  };

  // Where the page sits: on a phone (X's bottom bar), the full width, ending above the bottom bar; on a
  // computer, right of the left menu (X's header)
  const place = () => {
    const bar = document.querySelector('[data-testid=BottomBar]');
    const phone = !!bar || window.innerWidth < 500;
    if (html.hasAttribute('data-trif-xs-phone') !== phone) html.toggleAttribute('data-trif-xs-phone', phone);
    const header = document.querySelector('header[role=banner]');
    const left = phone ? 0 : header ? Math.round(header.getBoundingClientRect().right) : 0;
    const top = bar ? bar.getBoundingClientRect().top : window.innerHeight;
    const bottom = bar && top > 0 ? Math.max(0, Math.round(window.innerHeight - top)) : 0;
    const set = (k, v) => { if (html.style.getPropertyValue(k) !== v) html.style.setProperty(k, v); };
    set('--trif-xs-left', `${left}px`);
    set('--trif-xs-bottom', `${bottom}px`);
  };

  const show = () => {
    if (!style.isConnected && (document.head || html)) (document.head || html).append(style);
    findLogo();
    // (only on Explore itself: composing, or a picture opened from it, gets X's page back, untouched)
    const on = isExplore(location.pathname);
    if (html.hasAttribute('data-trif-xs') !== on) html.toggleAttribute('data-trif-xs', on);
    let box = document.getElementById('trif-xs');
    if (!on) { if (box) box.remove(); return; }
    if (!document.body) return;
    theme();
    place();
    if (box) { putLogo(box); return; }
    box = document.createElement('div');
    box.id = 'trif-xs';
    box.innerHTML = `<div class="trif-xs-logo" aria-hidden="true">x</div><form role="search" action="/search"><input type="search" name="q" enterkeyhint="search" placeholder="Search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Search">${SEARCH_ICON}</form>`;
    putLogo(box);
    box.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = box.querySelector('input');
      const q = input.value.trim();
      if (!q) return;
      input.blur(); // (puts a phone's keyboard away)
      // through X's own router: no page load
      history.pushState({}, '', `/search?q=${encodeURIComponent(q)}&src=typed_query`);
      dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    });
    document.body.append(box);
    // (a computer puts you straight in the field; a phone opens its keyboard only when you tap it)
    setTimeout(() => box.querySelector('input')?.focus(), 50);
  };

  // the flag flips the moment the route changes, not after X has drawn the page
  for (const method of ['pushState', 'replaceState']) {
    const original = history[method];
    history[method] = function () { const result = original.apply(this, arguments); try { show(); } catch (e) {} return result; };
  }
  addEventListener('popstate', show);
  addEventListener('resize', show);
  if (isExplore(location.pathname)) html.setAttribute('data-trif-xs', '');
  // (X's loading screen has its logo: looked for as soon as the page is there, before X replaces it)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, { once: true });
  show();
  // (again now and then: the bottom bar and the theme can change after the page is drawn; and, on any
  // page, the logo until it's been found)
  setInterval(() => {
    if (html.hasAttribute('data-trif-xs') || document.getElementById('trif-xs')) show();
    else findLogo();
  }, 500);
})();
