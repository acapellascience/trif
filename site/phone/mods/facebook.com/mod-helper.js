// ==WebMod==
// @name        Mod helper
// @id 516c3057-ba04-499c-94b5-5203c2acf34b
// @description Runs the filters and keeps the feed loading ahead
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        2 asks Facebook for the next batch before you scroll to it, more often when whole batches are filtered out; patches JSON.parse and IntersectionObserver
// ==/WebMod==
// ==Style==
// {
//   "settings": {
//     "fillQuietSpells": { "type": "on-off", "value": true },
//     "quietAfter": { "type": "number", "value": 10, "min": 3, "max": 50, "step": 1 },
//     "screensAhead": { "type": "number", "value": 10, "min": 0, "max": 12, "step": 1 }
//   }
// }
// ==/Style==

// The groundwork the other FeedBook mods stand on. Two parts (formerly the "Feed filter" and "Keep
// feed loading" mods):
// 1. The filter engine: hides the posts the "Filter: …" mods name, in Facebook's data, without
//    breaking the feed's scrolling. Each filter mod hands it a rule; switching one off takes it away.
// 2. The feed loader: has Facebook fetch the next batch before you reach the end, and keeps it fetching
//    when whole batches were filtered out.

// ==== 1. The filter engine ====
// It decides nothing by itself: each filter mod (ads, groups, pages, …) hands it a rule, and switching
// that mod off takes its rule away. A rule is
//   { id, scope, quietFill, test(post) }   in   window.__trifFeedRules
// scope: 'everywhere'; 'feeds' (Home and the Feeds screens: Friends, Favorites…); 'home' (Facebook's
// own Home feed only). quietFill: the post may be let through to fill a quiet spell (below).
//
// How Facebook's phone page (its "Lite" client) gets its feed: the server sends edits to the page as JSON
// (parsed with JSON.parse): a tree of steps, {type, index, value, children}, where type 4 = "go into child
// <index>", 2 = "insert this HTML at <index>", 1 = "remove child <index>", 3 = "set this node's opening
// tag". Each new feed post arrives as a type-2 insert into the feed's scroller: a 1px divider, then the
// post (a div with data-tracking-duration-id), each with its height in data-actual-height and its style.
// Facebook lays out the whole feed from those heights (it draws only a few screens around you and stands
// in for the rest with filler blocks), so a post hidden afterwards in the page throws its layout off.
//
// So, as Detox Timeline does on X, posts are dealt with in the data, before Facebook builds anything:
// an unwanted post (and the divider before it) gets height 0 in its own HTML. Its content stays, out of
// sight: Facebook's later edits reach inside posts by position, and must find what they expect. Facebook
// then lays out, scrolls and fills a feed in which those posts take no room at all.
//
// Pages of rows (Marketplace 2026-11-18, notifications 2026-11-20): their scroller holds rows (two
// Marketplace cards side by side; one notification), not posts, and their edits may carry no tracking
// number at all. So on /marketplace/ and /notifications/ the rows are judged too: the scroller's
// children, and top-level pieces inserted on their own (never anything holding a scroller or a title, or
// with a lot of text: that's a whole screen, not a row). Rules see a row as a "post"; a row that goes
// takes all of it with it. There, every edit is looked at (they're small pages); nothing is rewritten
// unless a rule asks for it.
//
// One thing that can't be done in the data: Facebook loads the next batch when an IntersectionObserver
// sees the placeholder at the end of the feed come into view. A batch that's entirely filtered out adds
// no height, so the placeholder never leaves the screen to come back into view, and loading stops. The
// feed loader (part 2) deals with that (it goes by the data-trif-gone mark set here).
(() => {
  const TRACK = 'data-tracking-duration-id';
  const AH = 'data-actual-height';
  const GONE = 'data-trif-gone';
  const FILLED = 'data-trif-filled';
  let warned = false;
  const warnOnce = (e) => { if (!warned) { warned = true; window.trif?.warn('mod-helper filters: ' + String(e)); } };
  const setting = (name) => { try { return window.trif?.style?.[name]; } catch { return undefined; } };
  window.trif?.expect('[data-type=vscroller]');
  const rowPage = () => location.pathname.startsWith('/marketplace') || location.pathname.startsWith('/notifications');

  // ---- The filters handed in by the "Filter: …" mods.
  const rules = () => {
    const list = window.__trifFeedRules;
    return Array.isArray(list) ? list : [];
  };

  // ---- Where are we? Facebook's Home feed, a Feeds screen (Friends, Favorites, Groups, Pages… under one
  // "Feeds" title), or anything else (the Menu, profiles, groups, Marketplace, notifications…). A Feeds
  // screen's first load arrives in one piece with its title in it, while the address still says
  // /bookmarks/; later batches come while it's on the page.
  const homeish = (p) => p === '/' || p === '/home.php';
  const feedsTitleIn = (root) => {
    for (const h of root.querySelectorAll('h1')) if ((h.textContent || '').trim() === 'Feeds') return true;
    return false;
  };
  const feedsOnPage = () => {
    for (const h of document.querySelectorAll('h1')) {
      if ((h.textContent || '').trim() !== 'Feeds') continue;
      const r = h.getBoundingClientRect();
      if (r.height > 0 && r.top < 80) return true;
    }
    return false;
  };
  const contextFor = (doc) => {
    if ((doc && feedsTitleIn(doc)) || feedsOnPage()) return 'feeds';
    if (homeish(location.pathname)) return 'home';
    return 'other';
  };
  const applies = (rule, ctx) =>
    rule.scope === 'everywhere' || (rule.scope === 'feeds' && ctx !== 'other') || (rule.scope === 'home' && ctx === 'home');

  // Every rule that would hide this post here (so a group or page post can be told apart from, say, an ad
  // by a page).
  const reasonsFor = (post, ctx) => {
    const found = [];
    for (const rule of rules()) {
      try { if (applies(rule, ctx) && rule.test(post)) found.push(rule); } catch {}
    }
    return found;
  };

  // Quiet spells: when quietAfter posts in a row have arrived and none was shown, the next post that goes
  // only for quiet-spell reasons (groups, pages) is let through. As soon as anything is being shown again,
  // they're kept out. Counted in the order posts arrive.
  const quietAfter = () => {
    const n = Number(setting('quietAfter'));
    return Number.isFinite(n) ? Math.max(3, Math.min(50, n)) : 10;
  };
  let dry = 0;   // posts arrived since the last one shown

  // Zero an element's height in the HTML Facebook is about to insert (and so in its own layout).
  const flatten = (el) => {
    el.setAttribute(AH, '0');
    el.style.height = '0px';
    el.style.marginTop = '0px';
    el.style.overflow = 'hidden';
    el.setAttribute(GONE, '');
  };
  const flattenWithDivider = (el) => {
    flatten(el);
    // The divider just before it: else a run of them stacks into a grey bar.
    const prev = el.previousElementSibling;
    if (prev && !prev.hasAttribute(TRACK) && parseFloat(prev.style.height) <= 2) flatten(prev);
  };
  // Decide one post in the HTML about to be inserted: keep, fill or flatten. True if it changed.
  const judge = (el, ctx) => {
    const reasons = reasonsFor(el, ctx);
    if (!reasons.length) { dry = 0; return false; }
    if (reasons.every((r) => r.quietFill) && setting('fillQuietSpells') !== false && dry >= quietAfter()) {
      el.setAttribute(FILLED, reasons.map((r) => r.id).join(' '));   // shown to fill a quiet spell
      dry = 0;
      return true;
    }
    dry++;
    flattenWithDivider(el);
    return true;
  };
  // A row (Marketplace, notifications): a child of the scroller, or a piece inserted on its own; never a
  // post (those are judged as posts), a whole screen (it holds a scroller or a title), or anything with
  // a lot of text.
  const isScrollerEl = (el) => !!el && el.getAttribute('data-type') === 'vscroller';
  const rowLike = (el) =>
    !el.hasAttribute(TRACK) && !el.closest('[' + TRACK + ']') && !isScrollerEl(el) &&
    !el.querySelector('[data-type=vscroller], h1') && (el.textContent || '').length < 1500;
  const parser = new DOMParser();
  // An inserted piece of HTML, rewritten if it holds something to hide; null if it holds nothing to
  // judge or nothing changed (then Facebook's own data goes on untouched).
  const rewrite = (html) => {
    const doc = parser.parseFromString(html, 'text/html');
    // Posts are usually inserted one by one (top level of the insert), but a whole screen can arrive at
    // once (the Friends feed's first load), with the posts inside its scroller: take both.
    const posts = [...doc.body.querySelectorAll('[' + TRACK + ']')].filter((el) =>
      el.parentElement === doc.body || isScrollerEl(el.parentElement));
    if (rowPage()) {
      for (const el of [...doc.body.children, ...doc.body.querySelectorAll('[data-type=vscroller] > *')]) {
        if (rowLike(el) && !posts.includes(el)) posts.push(el);
      }
    }
    if (!posts.length) return null;
    const ctx = contextFor(doc);
    let changed = false;
    for (const el of posts) if (judge(el, ctx)) changed = true;
    if (!changed) return null;
    let out = '';
    for (const n of doc.body.childNodes) out += n.nodeType === 1 ? n.outerHTML : (n.textContent || '');
    return out;
  };
  // A later "set this node's opening tag" for a post that went keeps it flat.
  const keepFlat = (tag) => {
    const id = (tag.match(/data-tracking-duration-id="(\d+)"/) || [])[1];
    if (!id) return null;
    const live = document.querySelector('[data-type=vscroller] > [' + TRACK + '="' + id + '"]');
    if (!live || !live.hasAttribute(GONE)) return null;
    const doc = parser.parseFromString(tag + '</div>', 'text/html');
    const el = doc.body.firstElementChild;
    if (!el) return null;
    flatten(el);
    const outer = el.outerHTML;
    return outer.slice(0, outer.length - '</div>'.length);
  };

  // Worth parsing: posts anywhere; on the pages of rows, every edit.
  const wanted = (v) => v.includes(TRACK) || rowPage();
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 60) return;
    if (typeof node.value === 'string' && node.value.length > 40) {
      if (node.type === 2 && wanted(node.value)) {
        const v = rewrite(node.value);
        if (v !== null) node.value = v;
      } else if (node.type === 3 && node.value.includes('</') && wanted(node.value)) {
        // A whole screen replaced in one go (the Feeds screens' first load): its posts are inside.
        const v = rewrite(node.value);
        if (v !== null) node.value = v;
      } else if (node.type === 3 && node.value.includes(TRACK)) {
        const v = keepFlat(node.value);
        if (v !== null) node.value = v;
      }
    }
    const kids = node.children;
    if (Array.isArray(kids)) for (const k of kids) visit(k, depth + 1);
  };
  const looksLikeEdits = (o) => o && typeof o === 'object' && typeof o.type === 'number' && 'index' in o && 'children' in o;

  const parse0 = JSON.parse;
  JSON.parse = function (text) {
    const result = parse0.apply(this, arguments);
    try {
      if (typeof text === 'string' &&
          ((text.length > 2000 && text.includes(TRACK)) || (text.length > 300 && rowPage())) &&
          rules().length && looksLikeEdits(result)) visit(result, 0);
    } catch (e) { warnOnce(e); }
    return result;
  };

  // Fallback for posts that reach the page some other way: the Feeds screens' tabs (Friends, Favorites…)
  // draw their first posts without going through JSON.parse (seen 2026-11-17: the Friends tab always
  // opened on two ads). Those are judged on the page as soon as they're added, before they're painted,
  // and flattened the same way, height list included. Facebook's own data for them may still say their
  // old height, so this is only the backup for the few the data path never sees.
  // The Friends tab also redraws its first posts in place a moment later (a new opening tag: new
  // tracking number and height, none of this mod's marks). So a post is looked at again whenever its
  // tracking number or height changes. Quiet-spell rules don't count here: it doesn't touch the
  // quiet-spell count, so looking twice changes nothing.
  // On the pages of rows the scroller's rows are looked at too, and again whenever their text grows or
  // shrinks (a row's words can be filled in after it's drawn).
  const liveSeen = new WeakMap();   // element -> what it was last looked at with
  const checkLive = () => {
    try {
      // Not on the Menu (/bookmarks/): its own list has tracked items that mustn't be touched.
      if (location.pathname === '/bookmarks/' || !rules().length) return;
      const rows = rowPage();
      let ctx = null;
      for (const sc of document.querySelectorAll('[data-type=vscroller]')) {
        const items = rows ? [...sc.children] : sc.querySelectorAll(':scope > [' + TRACK + ']');
        for (const el of items) {
          const post = el.hasAttribute(TRACK);
          if (!post && !rowLike(el)) continue;
          const key = el.getAttribute(TRACK) + '|' + el.getAttribute(AH) + (post ? '' : '|' + (el.textContent || '').length);
          if (liveSeen.get(el) === key) continue;
          liveSeen.set(el, key);
          if (el.getAttribute(AH) === '0' || el.hasAttribute(FILLED)) continue;
          if (ctx === null) ctx = contextFor(null);
          const hard = reasonsFor(el, ctx).filter((r) => !r.quietFill);
          if (!hard.length) continue;
          flattenWithDivider(el);
          liveSeen.set(el, el.getAttribute(TRACK) + '|0' + (post ? '' : '|' + (el.textContent || '').length));
        }
      }
    } catch (e) { warnOnce(e); }
  };
  const watch = () => new MutationObserver(checkLive).observe(document.documentElement,
    { childList: true, subtree: true, attributes: true, attributeFilter: [TRACK, AH] });
  if (document.documentElement) watch();
  else document.addEventListener('DOMContentLoaded', watch, { once: true });
})();

// ==== 2. The feed loader ====
// Facebook's phone page loads the next batch of the feed when an IntersectionObserver (default options)
// sees the placeholder at the end of the feed (one of the scroller's last children) come into view.
// With the filters flattening most posts, that's only ever just before you reach the end, and a batch
// filtered out entirely adds no height, so the placeholder never leaves the screen to come back into
// view and loading stops.
//
// As the desktop "Load further ahead" mod does: the placeholder is also watched by a second observer
// with a bottom margin of a few screens, which hands its "in view" reports to Facebook's own callback, so
// Facebook loads while the end is still that far below you (its own observation stays as it was). An
// observer only reports changes, so while the placeholder stays within range after a batch, it's watched
// afresh, with limits (below). Posts the filters flattened carry data-trif-gone.
//
// On the Feeds screens (Friends…) the request comes from a small marker inside the end box
// (.intersection-observer), and only on a change from out of view to in view. Facebook draws just a few
// screens around you and swaps the rest (end box included) for a blank filler, so "ahead" can only reach
// as far as it draws: about two or three screens there.
(() => {
  const TRACK = 'data-tracking-duration-id';
  const GONE = 'data-trif-gone';
  let warned = false;
  const warnOnce = (e) => { if (!warned) { warned = true; window.trif?.warn('mod-helper loader: ' + String(e)); } };
  const onHome = () => location.pathname === '/' || location.pathname === '/home.php';
  const isScroller = (el) => !!el && el.nodeType === 1 && el.getAttribute('data-type') === 'vscroller';
  const screensAhead = () => {
    const n = Number(window.trif?.style?.screensAhead);
    return Number.isFinite(n) ? Math.max(0, Math.min(12, n)) : 4;
  };
  const aheadPx = () => Math.round(screensAhead() * (innerHeight || 750));

  // What Facebook's default-option observers watch in the feed, each also watched by a wide observer.
  const watched = new Map();   // element -> { io, wide }
  const IO0 = window.IntersectionObserver;
  if (!IO0) return;
  try {
    const IO = function (callback, options) {
      const io = new IO0(callback, options);
      // Home's end placeholder is watched with default options; the Feeds screens' (Friends…) with
      // thresholds only (0, 0.1 … 1; seen 2026-11-17). Both count. Observers with a root or a margin
      // of their own are something else.
      if (options && (options.root || options.rootMargin)) return io;
      const threshold = options && options.threshold !== undefined ? options.threshold : undefined;
      let wide = null;
      const wideOptions = () => {
        const o = { rootMargin: '0px 0px ' + aheadPx() + 'px 0px' };
        if (threshold !== undefined) o.threshold = threshold;
        return o;
      };
      const wideFor = () => wide || (wide = new IO0((entries) => {
        // Facebook's callback goes only by target, isIntersecting and intersectionRatio (checked
        // 2026-11-17: it measures nothing itself), so the wide observer's reports are taken at face value.
        try { callback.call(io, entries, io); } catch (e) { setTimeout(() => { throw e; }); }
      }, wideOptions()));
      const observe0 = io.observe, unobserve0 = io.unobserve, disconnect0 = io.disconnect;
      const pending = new WeakSet();   // observed, not yet in the feed, not unobserved since
      const adopt = (el) => {
        if (!el || watched.has(el) || el.nodeType !== 1) return false;
        // What counts: the end-of-feed box itself (Home), or Facebook's trigger marker inside it
        // (.intersection-observer, default options: the one whose report actually sends "load more" on
        // the Friends tab, found 2026-11-17 by tracing the request back to its callback). Its holder is
        // the scroller's child it sits in, and must be among the last few: the end, not a post or a
        // carousel further up. Never a post: posts are watched to report what you've seen, and a wide
        // observer would report them seen screens early.
        let holder = el;
        for (let i = 0; holder && i < 8 && !isScroller(holder.parentElement); i++) holder = holder.parentElement;
        if (!holder || !isScroller(holder.parentElement)) return false;
        if (holder.hasAttribute(TRACK) || el.hasAttribute(TRACK)) return false;
        if (holder !== el && !el.classList.contains('intersection-observer')) return false;
        const ends = [...holder.parentElement.children].filter((c) => c.classList.contains('m')).slice(-3);
        if (!ends.includes(holder)) return false;
        pending.delete(el);
        watched.set(el, { io, wide: wideFor(), holder, callback });
        wideFor().observe(el);
        return true;
      };
      io.observe = function (el) {
        try {
          // The Friends tab's placeholder is observed before it's put in the feed (seen 2026-11-17):
          // look again once it's had a moment to land there.
          if (el && !adopt(el) && !el.isConnected) {
            pending.add(el);
            const later = () => { try { if (pending.has(el)) adopt(el); } catch {} };
            setTimeout(later, 0);
            setTimeout(later, 600);
          }
        } catch {}
        return observe0.apply(this, arguments);   // Facebook's own observation stays
      };
      io.unobserve = function (el) {
        try { pending.delete(el); if (wide) wide.unobserve(el); } catch {}
        watched.delete(el);
        return unobserve0.apply(this, arguments);
      };
      io.disconnect = function () {
        try { if (wide) wide.disconnect(); } catch {}
        for (const [el, w] of watched) if (w.io === io) watched.delete(el);
        return disconnect0.apply(this, arguments);
      };
      return io;
    };
    IO.prototype = IO0.prototype;
    window.IntersectionObserver = IO;
  } catch (e) { warnOnce(e); return; }

  // Every 1.5 s, on the home feed with the tab showing: if the placeholder is within range (on screen or
  // up to screensAhead screens below it), watch it afresh. Only when a batch arrived since the last time,
  // or 6 s passed with nothing (twice at most); and never more than 25 batches in a row that add nothing
  // you can see, until you scroll yourself: a feed that's all filtered out shouldn't be fetched forever.
  let lastPosts = -1, lastVisible = -1, lastArm = 0, retries = 0, emptyRun = 0, nudges = 0, nudging = false, lastSig = '';
  let userScrolled = 0;
  addEventListener('touchmove', () => { emptyRun = 0; userScrolled = Date.now(); }, { passive: true });
  addEventListener('wheel', () => { emptyRun = 0; userScrolled = Date.now(); }, { passive: true });
  addEventListener('scroll', () => { if (!nudging) { emptyRun = 0; userScrolled = Date.now(); } }, { passive: true });

  // The Friends tab loads its next batch only when the page scrolls (it opens with two posts, seen
  // 2026-11-17), so with what's left filtered out there's nothing for you to scroll. A one-pixel scroll
  // and back stands in: down, or up when you're already at the very bottom (where down can't move, and
  // so fires nothing). Not while you're scrolling yourself, so it never fights a flick.
  const nudge = (now) => {
    if (now - userScrolled < 400) return false;
    nudges++;
    lastArm = now;
    nudging = true;
    const y = scrollY;
    const max = (document.scrollingElement || document.documentElement).scrollHeight - innerHeight;
    scrollBy(0, y >= max - 1 ? -1 : 1);
    requestAnimationFrame(() => { scrollTo(0, y); setTimeout(() => { nudging = false; }, 100); });
    return true;
  };

  const tick = () => {
    try {
      if (document.visibilityState !== 'visible' || !watched.size || !onHome()) return;
      let sc = null;
      for (const s of document.querySelectorAll('[data-type=vscroller]')) if (s.offsetHeight > 0) sc = s;
      if (!sc) return;
      const posts = sc.querySelectorAll(':scope > [' + TRACK + ']');
      let visible = 0;
      for (const p of posts) if (!p.hasAttribute(GONE)) visible++;
      const tail = new Set([...sc.children].filter((c) => c.classList.contains('m')).slice(-3));
      const range = innerHeight + aheadPx();
      // Everything watched at the end within range: the end box and the trigger marker inside it.
      const targets = [];
      for (const [el, w] of watched) {
        if (!el.isConnected) { watched.delete(el); continue; }
        const box = w.holder || el;
        if (!tail.has(box)) continue;
        const r = box.getBoundingClientRect();
        if (r.height > 0 && r.top < range && r.bottom > 0) targets.push([el, w]);
      }
      if (!targets.length) return;
      const target = targets[0];
      const now = Date.now();
      // A redraw (same count, new tracking numbers) is a fresh start for the nudges below.
      const sig = posts.length + ':' + (posts[0] ? posts[0].getAttribute(TRACK) : '');
      if (sig !== lastSig) { lastSig = sig; nudges = 0; }
      // Nudges (below) only help with the end on screen; ahead of that, the re-armed wide observer does it.
      const endOnScreen = (target[1].holder || target[0]).getBoundingClientRect().top < innerHeight;
      if (posts.length !== lastPosts) {
        if (lastPosts >= 0) emptyRun = visible > lastVisible ? 0 : emptyRun + 1;
        lastPosts = posts.length; lastVisible = visible; retries = 0; nudges = 0;
        // A batch just came in and the end is still on screen: ask for the next one straight away (and
        // re-arm below too, which is what Home goes by).
        if (endOnScreen && emptyRun < 25) nudge(now);
      } else if (endOnScreen && nudges < 4 && emptyRun < 25 && now - lastArm >= 1200) {
        // Still stuck with the end on screen: nudge again, a few times at most per batch.
        nudge(now);
        return;
      } else if (now - lastArm < 6000 || retries >= 2) {
        return;
      } else {
        retries++;
      }
      if (emptyRun >= 25) return;
      lastArm = now;
      // Facebook asks for more when the marker goes from out of view to in view, and remembers the last
      // report: after one "in view" it waits for an "out of view" first. So report that, then let the wide
      // observer report "in view" afresh. (Its callback reads only these three fields.)
      for (const [el, w] of targets) {
        try { w.callback.call(w.io, [{ target: el, isIntersecting: false, intersectionRatio: 0 }], w.io); } catch {}
        w.wide.unobserve(el);
        w.wide.observe(el);
      }
    } catch (e) { warnOnce(e); }
  };
  setInterval(tick, 1500);

  // And as soon as a batch lands in the feed (a moment after, once Facebook has laid it out), rather
  // than up to 1.5 s later: that wait, batch after filtered batch, was the pause at the bottom.
  let soon = 0;
  const watchFeed = () => new MutationObserver((records) => {
    try {
      if (soon) return;
      for (const r of records) {
        if (r.addedNodes.length && isScroller(r.target)) { soon = setTimeout(() => { soon = 0; tick(); }, 150); return; }
      }
    } catch {}
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) watchFeed();
  else document.addEventListener('DOMContentLoaded', watchFeed, { once: true });
})();
