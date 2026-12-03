// ==WebMod==
// @name        FeedBook
// @id 4f456d09-b618-4d7d-a211-937f85e742d9
// @description Opens on your Friends feed, as FeedBook
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        1 taps Menu, Feeds and Friends for you whenever Facebook's Home shows up (the same messages your own taps send); opens Facebook's own post, notifications, Marketplace and search pages
// ==/WebMod==
// ==Style==
// {
//   "css": [
//     "h1[data-trif-feedbook] { font-size: 0 !important; color: transparent !important; position: relative !important; overflow: visible !important; }",
//     "h1[data-trif-feedbook]::after { content: 'FeedBook'; position: absolute; left: 50%; top: 50%; transform: translate(calc(-50% + var(--trif-feedbook-shift, 0px)), -50%); white-space: nowrap; font-size: var(--titleSize); font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; font-weight: 900; letter-spacing: -0.035em; line-height: 1.15; padding: 0 2px; background: linear-gradient(180deg, #18afff 0%, #0062df 100%); -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-stroke: 0.4px #0062df; }",
//     "html.trif-notifs [role=tablist] > [role=tab] { display: none !important; }",
//     "html.trif-notifs [role=tablist] { height: auto !important; }",
//     "h1[data-trif-feedbook-notifs], h1[data-trif-feedbook-notifs] * { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif !important; font-weight: 900 !important; letter-spacing: -0.02em !important; background: linear-gradient(180deg, #18afff 0%, #0062df 100%) !important; -webkit-background-clip: text !important; background-clip: text !important; color: transparent !important; -webkit-text-fill-color: transparent !important; }",
//     "h1[data-trif-feedbook-notifs] { transform: translateX(var(--trif-notifs-shift, 0px)); }",
//     "h1[data-trif-feedbook-notifs] > div { justify-content: center !important; }",
//     "[data-trif-feedbook-notifs-back] { visibility: hidden !important; pointer-events: none !important; }",
//     "html.trif-market [role=tablist] > [role=tab] { display: none !important; }",
//     "html.trif-market [role=tablist] { height: auto !important; }",
//     "html.trif-market [data-trif-feedbook-market], html.trif-market [data-trif-feedbook-market] * { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif !important; font-weight: 900 !important; letter-spacing: -0.02em !important; background: linear-gradient(180deg, #18afff 0%, #0062df 100%) !important; -webkit-background-clip: text !important; background-clip: text !important; color: transparent !important; -webkit-text-fill-color: transparent !important; }",
//     "html.trif-market [data-trif-feedbook-market] { transform: translateX(var(--trif-market-shift, 0px)); }",
//     "html.trif-market [data-trif-feedbook-market-back] { visibility: hidden !important; pointer-events: none !important; }",
//     "html.trif-friends-switching::after { content: 'FeedBook is loading... chill out a sec'; position: fixed; left: 0; right: 0; top: 42%; z-index: 2147483001; padding: 0 24px; text-align: center; font: 900 24px/1.25 'Helvetica Neue', Helvetica, Arial, sans-serif; letter-spacing: -0.02em; background: linear-gradient(180deg, #18afff 0%, #0062df 100%); -webkit-background-clip: text; background-clip: text; color: transparent; animation: trif-feedbook-breathe 1.6s ease-in-out infinite; }",
//     "@keyframes trif-feedbook-breathe { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }",
//     "#trif-feedbook-home { display: none; position: fixed; left: 2px; top: 1px; z-index: 2147483000; width: 42px; height: 42px; border: 0; border-radius: 50%; padding: 0; background: rgba(255,255,255,.92); align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }",
//     "html.trif-notifs #trif-feedbook-home, html.trif-market #trif-feedbook-home { display: flex; }",
//     "#trif-feedbook-home svg, #trif-feedbook-bell svg, #trif-feedbook-market svg, #trif-feedbook-search svg { display: none !important; }",
//     "#trif-feedbook-home::before, #trif-feedbook-bell::before, #trif-feedbook-market::before, #trif-feedbook-search::before { content: ''; display: block; width: 26px; height: 26px; background: linear-gradient(180deg, #18afff 0%, #0062df 100%); -webkit-mask: var(--trif-icon) center / contain no-repeat; mask: var(--trif-icon) center / contain no-repeat; }",
//     "#trif-feedbook-home::before { width: 26px; height: 26px; background: #050505; }",
//     "#trif-feedbook-home { --trif-icon: url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12 5.69l5 4.5V18h-2v-6H9v6H7v-7.81l5-4.5M12 3L2 12h3v8h6v-6h2v6h6v-8h3L12 3z'/></svg>\"); }",
//     "#trif-feedbook-bell { --trif-icon: url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z'/></svg>\"); }",
//     "#trif-feedbook-market { --trif-icon: url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z'/></svg>\"); }",
//     "#trif-feedbook-search { --trif-icon: url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z'/></svg>\"); }",
//     "[data-trif-feedbook-back] { visibility: hidden !important; pointer-events: none !important; }",
//     "#trif-feedbook-ui { display: none; }",
//     "html.trif-feedbook #trif-feedbook-ui { display: block; }",
//     "#trif-feedbook-post { position: fixed; right: 16px; bottom: 24px; z-index: 2147483000; width: 56px; height: 56px; border-radius: 50%; border: 0; padding: 0; background: linear-gradient(180deg, #18afff 0%, #0062df 100%); box-shadow: 0 3px 10px rgba(0,60,160,.35), inset 0 1px 0 rgba(255,255,255,.25); display: flex; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }",
//     "#trif-feedbook-post:active { transform: scale(.94); }",
//     "#trif-feedbook-post svg { width: 26px; height: 26px; }",
//     "#trif-feedbook-bell { position: fixed; right: 8px; top: 10px; z-index: 2147483000; width: 36px; height: 36px; border: 0; padding: 0; background: transparent; display: flex; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }",
//     "#trif-feedbook-market { position: fixed; left: 8px; top: 10px; z-index: 2147483000; width: 36px; height: 36px; border: 0; padding: 0; background: transparent; display: flex; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }",
//     "#trif-feedbook-search { position: fixed; right: 40px; top: 10px; z-index: 2147483000; width: 36px; height: 36px; border: 0; padding: 0; background: transparent; display: flex; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }",
//     "#trif-feedbook-searchbar { display: none; position: fixed; left: 0; right: 0; top: 0; height: 56px; z-index: 2147483001; box-sizing: border-box; padding: 0 10px; gap: 8px; align-items: center; background: #fff; box-shadow: 0 1px 0 rgba(0,0,0,.08); }",
//     "html.trif-feedbook-searching #trif-feedbook-searchbar { display: flex; }",
//     "#trif-feedbook-searchbar input { flex: 1; min-width: 0; height: 38px; border: 0; border-radius: 19px; padding: 0 14px; background: #f0f2f5; color: #050505; font: 16px -apple-system, Helvetica, Arial, sans-serif; outline: none; -webkit-appearance: none; appearance: none; }",
//     "#trif-feedbook-searchbar button { border: 0; padding: 8px 4px; background: transparent; color: #0866ff; font: 600 16px -apple-system, Helvetica, Arial, sans-serif; -webkit-tap-highlight-color: transparent; }",
//     "#trif-feedbook-count { position: absolute; top: 0; right: 0; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: #e41e3f; color: #fff; font: 700 11px/18px -apple-system, Helvetica, Arial, sans-serif; text-align: center; }",
//     "#trif-feedbook-count:empty { display: none; }"
//   ],
//   "settings": {
//     "accent":    { "type": "colour", "value": "#0866ff" },
//     "titleSize": { "type": "number", "value": 34, "min": 16, "max": 40, "unit": "px" }
//   }
// }
// ==/Style==

// FeedBook: the Friends feed as home. Two parts, below:
// 1. Opening it. Whenever Facebook's Home is on screen, however you got there (a fresh load, Facebook's
//    own Home or back buttons, leaving the composer or notifications, a page coming back from the
//    browser's memory), it taps Menu, then Feeds, then the Friends tab, behind a "FeedBook is loading"
//    screen that goes up the moment Home is seen. Home is told by what's on screen, not the address.
//    (Formerly the "Open Friends feed" mod.)
// 2. Dressing it. On the Feeds screen:
// - its "Feeds" title reads FeedBook (CSS over the title; Facebook's own text stays, so its page edits,
//   which go by position, still find what they expect), and its Back button is hidden;
// - a round post button, bottom right, opens Facebook's own composer page (/composer/);
// - a bell, top right, opens /notifications/, with the count Facebook's Home tab bar showed when the
//   page loaded (Home is drawn for a moment before the switch to Friends; the Feeds screen has no tab
//   bar, so the count is as of the last load, not live);
// - a shop, top left (where the hidden Back button was), opens Marketplace (/marketplace/);
// - a magnifier, left of the bell, opens a search box over the header: what you type is searched on
//   Facebook (/search/top/?q=…). Its text is 16px so iOS doesn't zoom the page when the box gets focus.
// On the notifications page, and on Marketplace's main screen: no tab icons, a blue title, and a home
// button in place of Facebook's Back that returns to FeedBook. (Marketplace's own inner screens, a
// listing say, keep their Back button and tabs.)
// Our buttons live in their own element under <html>, outside Facebook's page, which it edits by
// position.

// ==== 1. Opening the Friends feed ====
// Why taps and not a rewritten request: Facebook Lite sends a tap over its WebSocket as a binary
// frame that doesn't carry the button's number at all; it carries per-session counters (message
// sequence, screen instance, tap count, timestamp) and the server matches it against the screen it
// last drew. The button numbers (data-action-id) are renumbered on every screen render. So this
// finds the buttons by their labels each time and taps them, at a human pace.
(() => {
  // A run starts at once on a load of Home, and on a fresh load of the Menu's address (/bookmarks/):
  // after the switch the address often stays there, so a reload, or reopening the app (which loads the
  // last address afresh, as a new visit with no page before it or as a history entry), opens the Menu.
  // Not when another page links to the Menu. Every other page watches for Home to show up (below).
  let navType = '';
  try { navType = performance.getEntriesByType('navigation')[0].type; } catch {}
  const reopened = navType === 'back_forward' || ((navType === 'navigate' || !navType) && !document.referrer);
  const homeish = (p) => p === '/' || p === '/home.php';
  const fromMenu = location.pathname === '/bookmarks/' && (navType === 'reload' || reopened);
  const startHere = homeish(location.pathname) || fromMenu;

  const COVER = 'trif-friends-switching';
  // Home, then the Menu, then the Feeds screen can take over 12 s on a slow load (seen 2026-11-17).
  const GIVE_UP_MS = 20000;
  const DONE = 9;
  let step = DONE; // 0: tap Menu, 1: tap Feeds, 2: tap Friends, 3: check it took, DONE: not running
  let lastTap = 0;
  let timer = 0;
  let poll = 0;
  let observer = null;
  let runStarted = 0;

  const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim();
  const tappables = () => [...document.querySelectorAll('[data-action-id]')];
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  // The loading screen: the page faded out, with the "FeedBook is loading" line over it (style section).
  // Up at once, before the page draws anything: waiting for <head> let Home show for a second first
  // (seen 2026-11-17, coming back from notifications). <html> is there from the start.
  const style = document.createElement('style');
  style.textContent = 'html.' + COVER + ' body { opacity: 0 !important; }';
  const cover = () => {
    if (!style.isConnected) (document.head || document.documentElement).appendChild(style);
    document.documentElement.classList.add(COVER);
  };
  const uncover = () => { document.documentElement.classList.remove(COVER); };

  // Coming back from the browser's memory (below): covered while it settles.
  let settleTimer = 0;
  const stopSettle = () => { clearInterval(settleTimer); settleTimer = 0; };

  const running = () => step < DONE;
  const finish = (why) => {
    step = DONE;
    try { observer && observer.disconnect(); } catch {}
    observer = null;
    clearTimeout(timer);
    clearInterval(poll);
    uncover();
    if (why) window.trif?.log?.('feedbook: ' + why);
  };

  const tap = (el) => { lastTap = Date.now(); step++; el.click(); };
  // The Feeds screen's tab row: All, Favorites and Friends side by side on one line. (The Menu has
  // "Friends" and other shortcuts of its own, laid out as a grid, which mustn't count.) Its Friends tab.
  const feedsFriendsTab = (els) => {
    const find = (name) => els.find((e) => label(e) === name);
    const all = find('All'), fav = find('Favorites'), fr = find('Friends');
    if (!all || !fav || !fr) return null;
    const a = all.getBoundingClientRect(), f = fav.getBoundingClientRect(), r = fr.getBoundingClientRect();
    const oneRow = Math.abs(a.top - f.top) < 3 && Math.abs(f.top - r.top) < 3 && a.left < f.left && f.left < r.left;
    return oneRow ? fr : null;
  };
  let retries = 0, friendTries = 0, tabsSince = 0;
  // The selected Feeds tab has a 2 px bar right under it, at its left edge and as wide (seen 2026-11-17).
  const underlined = (tab) => {
    const t = tab.getBoundingClientRect();
    const bar = tab.parentElement && tab.parentElement.parentElement;
    if (!bar) return false;
    for (const d of bar.querySelectorAll('div')) {
      const r = d.getBoundingClientRect();
      if (r.height > 0 && r.height <= 4 && Math.abs(r.left - t.left) < 3 && Math.abs(r.width - t.width) < 3 &&
          r.top >= t.bottom - 6 && r.top <= t.bottom + 3) return true;
    }
    return false;
  };

  const next = () => {
    try {
      if (step >= DONE || Date.now() - lastTap < 400) return;
      const els = tappables().filter(shown);
      // Already on the Feeds screen (a reload can bring it straight back): go to the Friends tab.
      const tabRow = feedsFriendsTab(els);
      if (step < 2 && tabRow) step = 2;
      if (step === 0) {
        const menu = els.find((e) => label(e) === 'Facebook Menu');
        // Wait until Home has drawn its feed, so the first tap lands on a finished screen.
        if (menu && document.querySelector('[data-type=vscroller] [data-tracking-duration-id]')) tap(menu);
      } else if (step === 1) {
        const feeds = els.find((e) => label(e) === 'Feeds');
        if (feeds) tap(feeds);
      } else if (step === 2) {
        if (!tabRow) {
          // A tap on Feeds while the Menu is still settling can be dropped: tap it again (twice at most).
          if (Date.now() - lastTap > 3000 && retries < 2) { retries++; step = 1; }
          return;
        }
        if (underlined(tabRow)) { finish('on the Friends feed'); return; }   // it opened there itself
        // A tap the moment the Feeds screen appears can be dropped too: let it settle a little first.
        if (!tabsSince) tabsSince = Date.now();
        if (Date.now() - tabsSince < 1000) return;
        tap(tabRow);
      } else if (step === 3) {
        // Did it take? The chosen tab has a thin bar under it, as wide as the tab.
        if (tabRow && underlined(tabRow)) { finish('on the Friends feed'); return; }
        if (Date.now() - lastTap > 2000) {
          if (friendTries >= 3) { finish('tapped Friends 3 times, it never took'); return; }
          friendTries++;
          step = 2;   // tap it again
        }
      }
    } catch (e) {
      finish('stopped: ' + (e && e.message));
    }
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; next(); }, 250);
  };

  // A tap on the loading screen: while settling after coming back, it lifts the screen at once; during a
  // run, only once the run has gone on 5 s (it's stuck, and you want out), so a stray touch while it
  // loads can't strand you on Home. (Our own taps aren't "trusted".)
  const userActed = (ev) => {
    if (!ev.isTrusted) return;
    if (running()) { if (Date.now() - runStarted > 5000) finish('you tapped the loading screen, so it stopped'); }
    else if (settleTimer) { stopSettle(); uncover(); }
  };

  // One run of the taps, from the given step.
  const begin = (first, why) => {
    stopSettle();
    step = first; lastTap = 0; retries = 0; friendTries = 0; tabsSince = 0;
    runStarted = Date.now();
    cover();
    try { observer && observer.disconnect(); } catch {}
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    clearTimeout(timer);
    timer = setTimeout(() => finish('gave up: the Friends feed buttons never showed'), GIVE_UP_MS);
    // Also look every half second: a screen can finish drawing before the 400 ms gap after a tap is
    // over, and then no further change on the page would wake this up (seen 2026-11-17: stuck on Menu).
    clearInterval(poll);
    poll = setInterval(next, 500);
    if (why) window.trif?.log?.('feedbook: ' + why);
    schedule();
  };

  // ---- Is Facebook's Home on screen? Told by what's drawn, on any page and at any address (Home comes
  // back in many ways: Facebook's Home and back buttons, leaving the composer, a page from memory, the
  // app coming back): its header (the "Facebook logo" at the very top, or the tab bar's feed tab) and,
  // with it, the "What's on your mind?" box near the top. No other screen has both: the Feeds screen,
  // Marketplace and notifications have no "What's on your mind?"; your profile has no logo or tab bar.
  // The feed tab's label isn't always there (seen 2026-11-18: no label on it on Marketplace), so the
  // logo counts on its own. Positions are measured from the top of the page, so a Home scrolled down
  // still counts.
  const rendered = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const nearTop = (el, px) => rendered(el) && el.getBoundingClientRect().top + scrollY < px;
  const logoShown = () => {
    for (const el of document.querySelectorAll('[aria-label="Facebook logo" i]')) if (nearTop(el, 160)) return true;
    return false;
  };
  const feedTabShown = () => {
    for (const el of document.querySelectorAll('[role=tab][aria-label^="feed" i]')) if (rendered(el)) return true;
    return false;
  };
  const MIND = '//*[starts-with(normalize-space(text()), "What\'s on your mind")]';
  const composerShown = () => {
    for (const el of document.querySelectorAll('[aria-label^="What\'s on your mind" i]')) if (nearTop(el, 600)) return true;
    try {
      const found = document.evaluate(MIND, document.body || document.documentElement, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
      for (let i = 0; i < found.snapshotLength; i++) if (nearTop(found.snapshotItem(i), 600)) return true;
    } catch {}
    return false;
  };
  const homeShown = () => (logoShown() || feedTabShown()) && composerShown();

  // When Home appears: the loading screen at first sight, then, if it's still Home at a second check
  // 300 ms on, a run. If it wasn't (a moment's redraw), the screen comes down again. A run that ends
  // with Home still there (it gave up, or you tapped out of it) leaves that Home alone until it goes
  // and comes back.
  let wasHome = startHere;   // a page loaded on Home: its own run (above) deals with it
  let homeChecks = 0, appearedAt = 0, pendingCover = false;
  const releaseCover = () => {
    if (!pendingCover) return;
    pendingCover = false;
    if (!settleTimer && !running()) uncover();
  };
  const watchHome = () => {
    try {
      if (running() || document.visibilityState !== 'visible') return;
      if (!homeShown()) { releaseCover(); wasHome = false; homeChecks = 0; return; }
      if (wasHome) return;                 // still the same Home: nothing new
      if (!homeChecks) { appearedAt = Date.now(); cover(); pendingCover = true; }
      if (++homeChecks < 2 || Date.now() - appearedAt < 300) return;
      wasHome = true;
      homeChecks = 0;
      pendingCover = false;
      begin(0, 'Home showed up, going to FeedBook');
    } catch {}
  };
  let homeQueued = false;
  const soonHome = () => {
    if (homeQueued) return;
    homeQueued = true;
    setTimeout(() => { homeQueued = false; watchHome(); }, 100);
  };

  // ---- FeedBook back from the browser's memory (your home button on notifications or Marketplace, a
  // back swipe): Facebook may redraw Home a moment later. So when the page was FeedBook as you left it,
  // the loading screen goes up at once, and comes down once the Feeds screen has stayed up for 2 s (or
  // after 8 s, whatever is there); if Home shows in the meantime, the watcher above runs the taps under
  // it. Other pages coming back (a profile, say) aren't covered; the watcher still catches Home there.
  const feedsShown = () => {
    for (const h of document.querySelectorAll('h1')) {
      if ((h.textContent || '').trim() !== 'Feeds') continue;
      const r = h.getBoundingClientRect();
      if (r.height > 0 && r.top < 80) return true;
    }
    return false;
  };
  const settle = () => {
    if (running()) return;
    stopSettle();
    cover();
    const since = Date.now();
    let feedsSince = 0;
    settleTimer = setInterval(() => {
      try {
        const now = Date.now();
        if (feedsShown()) { if (!feedsSince) feedsSince = now; } else feedsSince = 0;
        if ((feedsSince && now - feedsSince >= 2000) || now - since > 8000) {
          stopSettle();
          if (!running()) uncover();
          window.trif?.log?.('feedbook: back on FeedBook');
        }
      } catch {}
    }, 250);
  };
  let leftOnFeeds = false;
  addEventListener('pagehide', () => { try { leftOnFeeds = feedsShown(); } catch {} });
  // A page brought back from the browser's memory, or the app coming back: whatever Home is on screen
  // then counts as new.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    wasHome = false; homeChecks = 0;
    if (leftOnFeeds) settle();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { wasHome = false; homeChecks = 0; }
  });

  const start = () => {
    addEventListener('touchstart', userActed, { capture: true, passive: true });
    addEventListener('keydown', userActed, { capture: true });
    if (startHere) begin(fromMenu ? 1 : 0);
    // Home looked for as the page changes (a tenth of a second after), and every 300 ms besides.
    new MutationObserver(soonHome).observe(document.documentElement, { childList: true, subtree: true });
    setInterval(watchHome, 300);
  };

  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();

// ==== 2. Dressing the Feeds screen ====
(() => {
  const homeish = (p) => p === '/' || p === '/home.php';
  const KEY = 'trif-feedbook-notifications';
  const CLASS = 'trif-feedbook';

  // ---- The notifications count, from Home's tab bar ("notifications, 3 new, 5 of 6").
  const readCount = () => {
    const tab = document.querySelector('[role=tab][aria-label^="notifications" i]');
    if (!tab) return;
    const m = (tab.getAttribute('aria-label') || '').match(/(\d+\+?)\s+new/i);
    try { sessionStorage.setItem(KEY, m ? m[1] : ''); } catch {}
  };
  const storedCount = () => { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } };

  // ---- Our buttons.
  const SVG = 'http://www.w3.org/2000/svg';
  const icon = (paths, fill) => {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    for (const d of paths) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', fill);
      s.appendChild(p);
    }
    return s;
  };
  let ui = null, count = null, notifsShifted = false, marketShifted = false;
  const build = () => {
    if (ui) return;
    ui = document.createElement('div');
    ui.id = 'trif-feedbook-ui';

    const post = document.createElement('button');
    post.id = 'trif-feedbook-post';
    post.setAttribute('aria-label', 'Create post');
    // A pen with a plus, like a compose button.
    post.appendChild(icon(['M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z'], '#fff'));
    post.addEventListener('click', () => { location.assign('/composer/'); });

    const bell = document.createElement('button');
    bell.id = 'trif-feedbook-bell';
    bell.setAttribute('aria-label', 'Notifications');
    bell.appendChild(icon(['M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z'], '#050505'));
    count = document.createElement('span');
    count.id = 'trif-feedbook-count';
    bell.appendChild(count);
    bell.addEventListener('click', () => { location.assign('/notifications/'); });

    // A shop front, top left: Marketplace. (Drawn by CSS, in the bell's blue; this SVG is the fallback.)
    const market = document.createElement('button');
    market.id = 'trif-feedbook-market';
    market.setAttribute('aria-label', 'Marketplace');
    market.appendChild(icon(['M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z'], '#050505'));
    market.addEventListener('click', () => { location.assign('/marketplace/'); });

    // A magnifier, left of the bell: a search box over the header; what you type is searched on
    // Facebook. (Drawn by CSS, in the bell's blue; this SVG is the fallback.)
    const search = document.createElement('button');
    search.id = 'trif-feedbook-search';
    search.setAttribute('aria-label', 'Search Facebook');
    search.appendChild(icon(['M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z'], '#050505'));
    const bar = document.createElement('form');
    bar.id = 'trif-feedbook-searchbar';
    bar.setAttribute('role', 'search');
    const field = document.createElement('input');
    field.type = 'search';
    field.placeholder = 'Search Facebook';
    field.setAttribute('enterkeyhint', 'search');
    field.setAttribute('autocomplete', 'off');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    bar.append(field, cancel);
    const closeSearch = () => { field.blur(); document.documentElement.classList.remove('trif-feedbook-searching'); };
    search.addEventListener('click', () => {
      // Shown, then focused in the same tap, so iOS brings the keyboard up.
      document.documentElement.classList.add('trif-feedbook-searching');
      field.value = '';
      field.focus();
    });
    cancel.addEventListener('click', closeSearch);
    bar.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = field.value.trim();
      if (!q) return;
      closeSearch();
      location.assign('/search/top/?q=' + encodeURIComponent(q));
    });

    ui.appendChild(market);
    ui.appendChild(search);
    ui.appendChild(bell);
    ui.appendChild(post);
    ui.appendChild(bar);
    document.documentElement.appendChild(ui);

    // The home button on the notifications page and Marketplace: back to FeedBook (the page you came
    // from when it was FeedBook, else FeedBook loaded afresh). Shown only there, by CSS.
    const home = document.createElement('button');
    home.id = 'trif-feedbook-home';
    home.setAttribute('aria-label', 'Back to FeedBook');
    home.appendChild(icon(['M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z'], '#0866ff'));
    home.addEventListener('click', () => { goHome(); });
    document.documentElement.appendChild(home);
  };
  // FeedBook's own address is Home's, or the Menu's when the switch left it there: going back to
  // either is going back to FeedBook, straight from the browser's memory when it kept the page.
  const cameFromHome = () => {
    try {
      const r = new URL(document.referrer);
      return r.origin === location.origin && (homeish(r.pathname) || r.pathname === '/bookmarks/') && history.length > 1;
    } catch { return false; }
  };
  const goHome = () => {
    if (cameFromHome()) history.back();
    else location.replace('/');
  };

  // A heading's own words, without Facebook's icon glyphs (private-use characters).
  const words = (el) => (el.textContent || '').replace(/[\uE000-\uF8FF]|[\u{F0000}-\u{FFFFD}]|[\u{100000}-\u{10FFFD}]/gu, '').trim();

  // ---- Is this the Feeds screen? Its header has the "Feeds" title near the top, at whatever address
  // (FeedBook can now be reached from any page).
  const update = () => {
    try {
      readCount();
      let onFeeds = false;
      for (const h of document.querySelectorAll('h1')) {
        const t = (h.textContent || '').trim();
        if (t !== 'Feeds') continue;
        const r = h.getBoundingClientRect();
        if (r.height === 0 || r.top > 80) continue;
        onFeeds = true;
        h.setAttribute('data-trif-feedbook', '');
        // Facebook centres "Feeds" a few px off the screen's middle (its box is offset); FeedBook is
        // centred on the screen instead.
        const shift = Math.round((innerWidth / 2 - (r.left + r.width / 2)) * 10) / 10;
        document.documentElement.style.setProperty('--trif-feedbook-shift', shift + 'px');
        // The Back button in the same header, at its left.
        for (const b of document.querySelectorAll('[aria-label="Back"][data-action-id]')) {
          const br = b.getBoundingClientRect();
          if (br.top < 60 && br.left < 80) b.setAttribute('data-trif-feedbook-back', '');
        }
      }
      // The notifications page: its tab icons go (by CSS), its title is blue, and our home button
      // stands in for its own Back button.
      const onNotifs = location.pathname.startsWith('/notifications');
      if (onNotifs) {
        build();
        try { sessionStorage.setItem(KEY, ''); } catch {}   // seen
        for (const h of document.querySelectorAll('h1')) {
          if ((h.textContent || '').trim() !== 'Notifications') continue;
          const r = h.getBoundingClientRect();
          if (r.height === 0 || r.top > 120) continue;
          h.setAttribute('data-trif-feedbook-notifs', '');
          // Centred on the screen (its box starts after the Back button), like FeedBook's title.
          // Measured once, before the shift moves it (else it would measure its own shift).
          if (!notifsShifted) {
            notifsShifted = true;
            const shift = Math.round((innerWidth / 2 - (r.left + r.width / 2)) * 10) / 10;
            document.documentElement.style.setProperty('--trif-notifs-shift', shift + 'px');
          }
          for (const b of document.querySelectorAll('[aria-label="Back"][data-action-id]')) {
            const br = b.getBoundingClientRect();
            if (br.height > 0 && Math.abs(br.top - r.top) < 30) b.setAttribute('data-trif-feedbook-notifs-back', '');
          }
        }
      }
      // Marketplace's main screen (its "Marketplace" title near the top): the same as notifications,
      // tab icons gone, a blue title, our home button for its Back. Only while that title is up: a
      // listing inside Marketplace keeps its own Back and tabs, and all of it is CSS under
      // html.trif-market, so marks Facebook leaves on reused elements do nothing elsewhere.
      let onMarket = false;
      if (location.pathname.startsWith('/marketplace')) {
        for (const h of document.querySelectorAll('h1, h2, [role=heading]')) {
          if (words(h) !== 'Marketplace') continue;
          const r = h.getBoundingClientRect();
          if (r.height === 0 || r.top > 160) continue;
          onMarket = true;
          build();
          h.setAttribute('data-trif-feedbook-market', '');
          // Centred on the screen like the other titles, measured once before the shift moves it.
          if (!marketShifted) {
            marketShifted = true;
            const shift = Math.round((innerWidth / 2 - (r.left + r.width / 2)) * 10) / 10;
            document.documentElement.style.setProperty('--trif-market-shift', shift + 'px');
          }
          // Its Back button: on the title's line, at the left.
          for (const b of document.querySelectorAll('[aria-label][data-action-id]')) {
            if ((b.getAttribute('aria-label') || '').trim().toLowerCase() !== 'back') continue;
            const br = b.getBoundingClientRect();
            if (br.height > 0 && br.left < 80 && Math.abs((br.top + br.height / 2) - (r.top + r.height / 2)) < 30) {
              b.setAttribute('data-trif-feedbook-market-back', '');
            }
          }
          break;
        }
      }
      document.documentElement.classList.toggle('trif-notifs', onNotifs);
      document.documentElement.classList.toggle('trif-market', onMarket);
      document.documentElement.classList.toggle(CLASS, onFeeds);
      if (!onFeeds) document.documentElement.classList.remove('trif-feedbook-searching');
      if (onFeeds) {
        build();
        const c = storedCount();
        if (count.textContent !== c) count.textContent = c;
      }
    } catch (e) { window.trif?.warn('feedbook: ' + String(e)); }
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; update(); }, 200);
  };
  const start = () => {
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  };
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
