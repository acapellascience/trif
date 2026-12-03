// ==WebMod==
// @name        Marketplace: message in Messenger
// @description Adds a "Message in Messenger" button to Marketplace listings and seller profiles: opens a chat with the seller in the Messenger app
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        2 opens the Messenger app on a chat with the seller when you tap its button, and puts your typed message and the listing's link on the clipboard; remembers the last seller profile and listing you opened, in this tab only; reads Facebook's page data for the seller's ID
// ==/WebMod==

// On this version of Facebook a listing's "Send" is refused by the server (it has no Messenger), and
// its buttons carry no addresses, so the seller's ID isn't on the page as a link. Messenger opens a
// chat with anyone from their ID: fb-messenger://user-thread/<id> (the app), https://m.me/<id> (web).
// Where the seller's ID comes from, most sure first:
// 1. A seller's Marketplace profile has it in its address: /marketplace/profile/<id>/. That one is
//    remembered (this tab only), so a listing opened from it (?ref=marketplace_profile) knows its seller.
// 2. Otherwise, IDs in Facebook's data for the listing (profile links, "seller_id"): used only if exactly
//    one new ID came with the listing (none seen before it), so a similar item's seller or your own ID
//    can't be picked by mistake.
// 3. Otherwise it says it can't tell, and to open the seller's profile (tap their name) and tap there.
// On tap: your typed message (the "Send seller a message" box) and the listing's link go on the
// clipboard, to paste into the chat, then Messenger opens. If it didn't (still here 1.5 s later), a
// second tap tries the m.me web link instead.
(() => {
  const SELLER_KEY = 'trif-mp-seller';
  const ITEM_KEY = 'trif-mp-item';

  // ---- Addresses.
  const sellerFromUrl = (u) => {
    const m = u.pathname.match(/^\/marketplace\/profile\/(\d{5,})/);
    if (m) return m[1];
    if (u.pathname === '/profile.php') {
      const id = u.searchParams.get('id') || '';
      if (/^\d{5,}$/.test(id)) return id;
    }
    return null;
  };
  const itemFromUrl = (u) => (u.pathname.match(/^\/marketplace\/item\/(\d{5,})/) || [])[1] || null;
  const marketish = () => location.pathname.startsWith('/marketplace') || location.pathname === '/profile.php';

  const store = (key, v) => { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch {} };
  const stored = (key) => { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; } };

  // ---- IDs seen in Facebook's data and on the page, with when (for "came with this listing").
  const ID_PATTERNS = [/marketplace\/profile\/(\d{5,})/g, /profile\.php\?id=(\d{5,})/g, /"seller_?id"\s*:\s*"?(\d{5,})/gi];
  const seen = [];   // { id, at }
  const note = (text) => {
    const now = Date.now();
    for (const re of ID_PATTERNS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) seen.push({ id: m[1], at: now });
    }
    if (seen.length > 500) seen.splice(0, seen.length - 500);
  };
  const parse0 = JSON.parse;
  JSON.parse = function (text) {
    const result = parse0.apply(this, arguments);
    try {
      if (typeof text === 'string' && text.length < 5e6 && marketish() && (text.includes('profile') || text.includes('seller'))) note(text);
    } catch {}
    return result;
  };
  const scanPage = () => {
    try {
      if (!marketish()) return;
      const html = document.documentElement.outerHTML;
      if (html.length < 5e6) note(html);
    } catch {}
  };

  // ---- Following the address (Facebook changes it in place, without loading a page).
  let lastHref = '', itemSince = 0;
  const onUrl = () => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    const u = new URL(location.href);
    const seller = sellerFromUrl(u);
    if (seller && u.pathname.startsWith('/marketplace/profile/')) store(SELLER_KEY, { id: seller, at: Date.now() });
    const item = itemFromUrl(u);
    if (item) { itemSince = Date.now(); store(ITEM_KEY, item); }
    if (marketish()) { setTimeout(scanPage, 1000); setTimeout(scanPage, 3000); }
    refresh();
  };

  // ---- Who is the seller here? { id, how } or null.
  const sellerHere = () => {
    const u = new URL(location.href);
    const direct = sellerFromUrl(u);
    if (direct) return { id: direct, how: 'their profile' };
    if (!itemFromUrl(u)) return null;
    const r = stored(SELLER_KEY);
    if (u.searchParams.get('ref') === 'marketplace_profile' && r && r.id) return { id: r.id, how: 'the profile you came from' };
    const before = new Set(), withIt = new Set();
    for (const s of seen) (s.at < itemSince - 3000 ? before : withIt).add(s.id);
    const fresh = [...withIt].filter((id) => !before.has(id));
    return fresh.length === 1 ? { id: fresh[0], how: "the listing's data" } : null;
  };

  // ---- What you typed in the "Send seller a message" box.
  const draft = () => {
    for (const el of document.querySelectorAll('textarea, input:not([type]), input[type=text], [contenteditable=""], [contenteditable=true]')) {
      if (el.closest('#trif-mp-messenger')) continue;
      if (!el.getBoundingClientRect().height) continue;
      const t = (typeof el.value === 'string' ? el.value : el.innerText || '').trim();
      if (t) return t;
    }
    return '';
  };
  const copy = (text) => {
    const fallback = () => {
      try {
        const t = document.createElement('textarea');
        t.value = text;
        t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.documentElement.appendChild(t);
        t.select();
        document.execCommand('copy');
        t.remove();
      } catch {}
    };
    try { navigator.clipboard.writeText(text).catch(fallback); } catch { fallback(); }
  };

  // ---- The button, and a note above it.
  let box = null, btn = null, msg = null, msgTimer = 0, triedApp = false;
  const say = (text, ms) => {
    if (!msg) return;
    msg.textContent = text;
    msg.style.display = 'block';
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { msg.style.display = 'none'; }, ms || 5000);
  };
  const build = () => {
    if (box || !document.body) return;
    box = document.createElement('div');
    box.id = 'trif-mp-messenger';
    box.style.cssText = 'position:fixed;left:0;right:0;bottom:18px;z-index:2147482000;display:none;flex-direction:column;align-items:center;gap:8px;pointer-events:none;';
    msg = document.createElement('div');
    msg.style.cssText = 'display:none;max-width:320px;padding:8px 12px;border-radius:10px;background:rgba(20,20,24,.92);color:#fff;font:500 13px/1.35 -apple-system,Helvetica,sans-serif;text-align:center;pointer-events:auto;';
    btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Message in Messenger';
    btn.style.cssText = 'pointer-events:auto;border:0;border-radius:22px;padding:11px 20px;background:linear-gradient(135deg,#00b2ff 0%,#006aff 55%,#a033ff 100%);color:#fff;font:700 15px -apple-system,Helvetica,sans-serif;box-shadow:0 3px 10px rgba(0,60,160,.35);-webkit-tap-highlight-color:transparent;';
    btn.addEventListener('click', tapped);
    box.append(msg, btn);
    document.documentElement.appendChild(box);
  };
  const refresh = () => {
    build();
    if (!box) return;
    const u = new URL(location.href);
    const here = !!itemFromUrl(u) || u.pathname.startsWith('/marketplace/profile/');
    box.style.display = here ? 'flex' : 'none';
  };

  const tapped = () => {
    const s = sellerHere();
    if (!s) {
      say("I can't tell who the seller is from here. Tap the seller's name to open their profile, then tap this button there.", 7000);
      return;
    }
    const item = itemFromUrl(new URL(location.href)) || stored(ITEM_KEY);
    const link = item ? 'https://www.facebook.com/marketplace/item/' + item + '/' : '';
    const text = [draft(), link].filter(Boolean).join('\n\n');
    if (text) copy(text);
    if (!triedApp) {
      triedApp = true;
      say(text ? 'Your message and the listing link are copied: paste them into the chat.' : 'Opening Messenger…', 3000);
      setTimeout(() => { location.href = 'fb-messenger://user-thread/' + s.id; }, 60);
      setTimeout(() => {
        if (document.visibilityState === 'visible') say("Messenger didn't open from here. Tap again to try Messenger's web link.", 7000);
      }, 1500);
    } else {
      location.href = 'https://m.me/' + s.id;
    }
  };
  // Messenger opened (this page went to the background): the next tap tries the app again.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') triedApp = false; });

  const start = () => {
    onUrl();
    setInterval(onUrl, 400);
    addEventListener('popstate', onUrl);
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
