// ==WebMod==
// @name        Comment Quick Actions
// @id 50ee1988-9d9b-4286-80aa-2c9b0b899461
// @description Tapping like, dislike or reply on a comment does that straight away, instead of opening a menu where you have to pick the same thing again
// @match       https://m.youtube.com/*
// @risk        1 taps Like, Dislike or Reply for you in the menu YouTube opens after you tap that button on a comment
// ==/WebMod==
(() => {
  const TAG = '[Comment Quick Actions]';
  const WAIT = 1500;                 // ms to wait for YouTube's menu after a tap
  const PENDING = 'trif-cqa-pending';

  const COMMENT = 'ytm-comment-renderer, ytm-comment-view-model, ytm-comment-thread-renderer, ytm-comment-replies-renderer';
  const ONE_COMMENT = 'ytm-comment-renderer, ytm-comment-view-model';
  const MENU = "[role='menu'], [role='dialog'], [role='listbox'], ytm-menu-popup-renderer, ytm-bottom-sheet-renderer, bottom-sheet-container, yt-sheet-view-model, yt-list-view-model, [class*='sheet' i], [class*='menu' i], [class*='popup' i]";
  const CLICKABLE = "button, [role='menuitem'], [role='option'], [role='button'], ytm-menu-service-item-renderer, ytm-menu-navigation-item-renderer, yt-list-item-view-model";
  const WORD = {
    like: /^(like|unlike|remove like|liked)$/i,
    dislike: /^(dislike|undislike|remove dislike|disliked)$/i,
    reply: /^(reply|add a reply)$/i,
  };

  // While we wait for the menu, keep sheets and menus invisible (never the comments panel itself)
  const style = document.createElement('style');
  style.textContent = `html.${PENDING} :is(ytm-bottom-sheet-renderer, bottom-sheet-container, yt-sheet-view-model, ytm-menu-popup-renderer, tp-yt-iron-overlay-backdrop, .bottom-sheet-overlay, [class*='bottom-sheet'], [class*='BottomSheet'], [role='dialog'], [role='menu']):not(ytm-engagement-panel, ytm-engagement-panel *, :has(ytm-engagement-panel)) { opacity: 0 !important; transition: none !important; }`;
  (document.head || document.documentElement).append(style);

  // --- Which icon did you tap? The whole comment is one big button, so go by position ---
  // The comment's icon row: the row holding the most small icons, left to right = like, dislike, reply
  const ICON = 'c3-icon, yt-icon, svg';
  function iconRow(comment) {
    const icons = [];
    for (const el of comment.querySelectorAll(ICON)) {
      if (el.parentElement && el.parentElement.closest(ICON)) continue;              // outermost icon only
      if (el.closest('ytm-comment-renderer, ytm-comment-view-model') !== comment) continue;  // not a nested reply's
      const b = el.closest("button, [role='button']");
      if (b && !b.classList.contains('YtmCommentRendererContent') &&
          /menu|action|more/i.test(b.getAttribute('aria-label') || '')) continue;    // the ⋮ button
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.width > 40 || r.height < 8 || r.height > 40) continue;
      icons.push({ r, cy: (r.top + r.bottom) / 2 });
    }
    const rows = [];
    for (const ic of icons) {
      const row = rows.find((w) => Math.abs(w.cy - ic.cy) < 8);
      if (row) row.items.push(ic); else rows.push({ cy: ic.cy, items: [ic] });
    }
    rows.sort((a, b) => b.items.length - a.items.length || b.cy - a.cy);
    const row = rows[0];
    if (!row || row.items.length < 2) return null;
    row.items.sort((a, b) => a.r.left - b.r.left);
    return row;
  }

  // A zone around each icon: a little to its left, through its count, up to just before the next icon
  const KINDS = ['like', 'dislike', 'reply'];
  function tappedKind(target, x, y) {
    const el = target && target.nodeType === 1 ? target : target && target.parentElement;
    const comment = el && el.closest('ytm-comment-renderer, ytm-comment-view-model');
    if (!comment) return null;
    const row = iconRow(comment);
    if (!row || Math.abs(y - row.cy) > 22) return null;
    for (let i = 0; i < Math.min(KINDS.length, row.items.length); i++) {
      const r = row.items[i].r;
      const next = row.items[i + 1];
      const left = r.left - 14;
      const right = Math.min(r.right + 46, next ? next.r.left - 6 : Infinity);
      if (x >= left && x <= right) return KINDS[i];
    }
    return null;   // anywhere else on the comment: YouTube's own menu, as usual
  }

  // --- Finding the option in YouTube's menu ---
  function onScreen(r) {
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }

  function menuItems(kind) {
    const re = WORD[kind];
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.data.length < 24 && re.test(n.data.trim())) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    for (let n; (n = walker.nextNode()); ) {
      const p = n.parentElement;
      if (!p || p.closest(ONE_COMMENT) || !p.closest(MENU)) continue;   // never a comment's own text
      if (!onScreen(p.getBoundingClientRect())) continue;
      out.push(p.closest(CLICKABLE) || p);
    }
    return out;
  }

  // --- Waiting for the menu, then picking for you ---
  let pending = null, timer = 0;

  function start(kind) {
    pending = { kind, stale: new Set(menuItems(kind)) };   // anything already showing isn't the new menu
    document.documentElement.classList.add(PENDING);
    clearTimeout(timer);
    timer = setTimeout(() => finish(false), WAIT);
    requestAnimationFrame(look);
  }

  function finish(picked) {
    if (!pending) return;
    pending = null;
    clearTimeout(timer);
    setTimeout(() => { if (!pending) document.documentElement.classList.remove(PENDING); }, picked ? 400 : 0);
  }

  function look() {
    if (!pending) return;
    const { kind, stale } = pending;
    const item = menuItems(kind).find((el) => !stale.has(el));
    if (!item) { requestAnimationFrame(look); return; }
    finish(true);
    setTimeout(() => {
      const again = menuItems(kind).find((el) => !stale.has(el)) || item;
      again.click();
      console.log(TAG, 'picked', kind);
    }, 60);   // let YouTube finish wiring the menu before tapping it
  }

  // --- Taps (not scrolls) on a comment's buttons ---
  let down = null;
  document.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, target: e.target };
  }, true);
  document.addEventListener('pointerup', (e) => {
    const d = down; down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
    const kind = tappedKind(d.target, d.x, d.y);
    if (!kind) return;
    console.log(TAG, 'tapped', kind);
    start(kind);
  }, true);
})();
