// Tab locks (docs/SECURITY.md, "Agent code in a tab"; docs/TABLOCK-AUDIT.md). Before a side-panel agent's
// `trif run` code runs in a tab, the tab is locked: the browser itself blocks, with declarativeNetRequest
// session rules for that tab,
// - every request from it that changes something (POST, PUT, PATCH, DELETE: fetch, XHR, sendBeacon, form
//   posts) and every WebSocket;
// - anything that could carry what the page shows to another site: going to another site's page, or a
//   frame, fetch, XHR or event stream to one; and images, scripts, styles, fonts and media from any site
//   the page hadn't already loaded from when the lock started (TL-1: the page keeps its CDNs, but the code
//   can't name a new site in an image's address).
// Page code can't get around a rule the browser applies (the agent's code runs in the page, and anything
// it leaves behind, timers or wrapped functions, only lives as long as the page does). Clicks, keys and
// reading the page work as before.
//
// While any tab of a site S is locked that way, the whole site is, completely (TL-2, TL-4, TL-5; Tim,
// 2026-11-13: "locking other tabs down completely now makes sense", the lock being only for code that needs
// more than the box):
// - every other tab of S gets the same rules as the tab the code ran in (lockRules, with the sites any of
//   S's pages had loaded from when the lock started), and so does a tab of S opened during the lock, or
//   one a locked tab of S opens, and a tab that comes to S. Those show the paused notice too;
// - and rules on what S's pages start (initiatorDomains), in any tab and in none: no writes or sockets, no
//   request to or navigation toward another site (a popup, noopener or not, before TRIF has even seen the
//   tab; a window found by name, a targeted link or form; a frame), no picture, script, style, font or
//   media from a site none of S's pages used. Those cover the moments before a new tab of S has rules of
//   its own, requests no tab owns (tabId -1: a SharedWorker, S's service worker passing a fetch through),
//   and a window of another site that S's code reaches by name: it can't be sent anywhere but S.
// The user's own new tabs (typed, bookmarks) have no initiator: one to another site loads as usual. Those
// other tabs unlock when the last tab of S the agent ran code in, or that such a tab opened, unlocks.
// (Several tabs with agent code, or opened by one: each unlocks on its own new page, or when it's closed; S
// stays locked until all have.) A tab of S that goes to another site
// (the user's typed address is blocked there, as in the agent's tab: then it's on the browser's blocked
// page, which has nothing of S's) is let go.
//
// The lock lasts as long as the document the code ran in: the next document in the tab (a reload, or a
// real navigation) has none of the agent's code, and unlocks it. A marker in the extension's own
// isolated world (which page code can't see or set) tells the documents apart: it's set in the document
// when the lock starts, and a tab whose current document lacks it gets unlocked. (Not the tab's URL: a
// single-page site changes that without a new document, and the agent's code could too.) A document
// brought back from the back/forward cache brings its code back too: its marker sees that (pageshow),
// locks the tab again and reloads the page. Tabs a locked tab opens are locked too, and stay locked while
// it is (the code could reach into them).
// The lock goes when the new document has loaded ('complete'), not as it starts: until then, what's left
// of the old one (its unload handlers, which can run after the new document commits; its workers, ending)
// could still send. So the new page's own first requests are blocked too, and `trif reload` of a locked tab
// (background.js reload) waits for the lock to go (whenUnlocked) and loads the page once more, unlocked.
//
// What the code leaves in the site's storage outlives the page (TL-3). First, the agent's code can't save:
// leakGuard (below) refuses saves while its code is on the call stack (a speed bump). Then at lock time
// TRIF takes a fingerprint of S's stored state (from the isolated world: Cache Storage names and keys,
// service worker registrations, localStorage and sessionStorage, IndexedDB names and versions, cookies
// the page can see), and compares it when the tab is on a new page, before unlocking (the lock's rules
// still apply to that page):
// - Cache Storage or service workers changed: TRIF clears just those for S's origin (from the isolated
//   world, so no browsingData permission) and reloads past the cache; then unlocks;
// - localStorage, sessionStorage, IndexedDB or cookies changed (big sites write their own all the time):
//   it unlocks as usual, and says so in a quiet line in the chat (`noted`).
// Limits: IndexedDB's contents aren't compared (names and versions only), cookies only as the page sees
// them (not HttpOnly ones).
//
// Before the agent's code, the page's own leak channels that aren't requests are put out of reach too
// (leakGuard, in the page's world): WebRTC's constructors, link prefetch/preconnect/prerender/
// modulepreload, and speculation rules. That one is a speed bump, not a wall: a fresh realm (a frame the
// guard misses) can get the originals back; DNS prefetch the browser does itself (TL-6).
//
// The extension itself reloading (an update the helper installed, chrome://extensions) empties storage.session,
// where the locks' records are, while the tab still shows the document with the agent's code; the browser may
// keep the session rules (Chrome 156 does) and TRIF's start would remove them as rules no lock owns. So the records are also kept in storage.local, and taken up again at start (takeUp, below):
// when their rules are still there (session rules don't outlive the browser, so its tab ids are still these
// tabs), or when the tab still shows the same document (its marker, or the browser's own id for the document).
// A browser restart leaves neither, and the kept record is dropped.
//
// If the lock can't be set up (no declarativeNetRequest, a browser that ignores the per-tab or initiator
// conditions), the agent's code doesn't run: lock() throws, and `trif run` fails with why.
//
// While a tab is locked, TRIF's toolbar icon for that tab is the robot with a pause sign for eyes
// (icons/robot-paused-white-*.png, scripts/render-icon.js), and the normal robot again once it unlocks; other
// tabs keep theirs. (chrome.action.setIcon with the tab's id, in Firefox too. Firefox drops a tab's own
// icon when the tab goes to a new page, as a blocked one does while the lock stays: check() sets it again.)

export const ICONS = {
  normal: { 16: 'icons/robot-16.png', 32: 'icons/robot-32.png' }, // (manifest.json's action.default_icon)
  paused: { 16: 'icons/robot-16.png', 32: 'icons/robot-32.png' }, // (the toolbar stays the usual robot: Tim, 2026-11-11; the panel shows the pause)
};

// Methods that change something. 'other' is declarativeNetRequest's name for every method it has no name
// for (PROPPATCH, MKCOL, a verb a site made up): a server may act on those as on a POST. GET, HEAD and
// OPTIONS stay: the page has to load. (A browser that won't take 'other' gets the named ones:
// NAMED_WRITE_METHODS, createTabLocks `methods`.)
export const WRITE_METHODS = ['post', 'put', 'patch', 'delete', 'connect', 'other'];
export const NAMED_WRITE_METHODS = WRITE_METHODS.filter((m) => m !== 'other');

// Requests that could carry data out to another site, whatever their method: going there (a page or a
// frame), or asking it (fetch and XHR, event streams, plugins).
export const CROSS_SITE_TYPES = ['main_frame', 'sub_frame', 'xmlhttprequest', 'other', 'object'];
// What a page loads from other sites all the time (X from twimg.com): allowed only from the sites it had
// already loaded from when the lock started (TL-1).
export const SUBRESOURCE_TYPES = ['image', 'script', 'stylesheet', 'font', 'media'];

// The parts of a site's stored state the fingerprint covers (TL-3): those TRIF clears by itself, and
// those it only mentions.
export const CLEARED_PARTS = ['caches', 'serviceWorkers'];
export const NOTED_PARTS = ['localStorage', 'sessionStorage', 'indexedDB', 'cookies'];

/**
 * The rules for a locked tab. No list of request kinds for writes: browsers name them differently
 * (Firefox's sendBeacon is a "beacon", Chrome's a "ping") and a list would miss one. Without
 * `resourceTypes` a rule matches every kind but whole pages, so: changing requests of every kind, then
 * changing page loads (form posts), then sockets, whatever the method; then other sites; then
 * subresources from sites the page didn't already use.
 */
export function lockRules(tabId, ids, site, domains = [], methods = WRITE_METHODS) {
  const block = { type: 'block' };
  const keep = [...new Set([site, ...domains])];
  return [
    { id: ids[0], priority: 1000, action: block, condition: { tabIds: [tabId], requestMethods: methods } },
    { id: ids[1], priority: 1000, action: block, condition: { tabIds: [tabId], requestMethods: methods, resourceTypes: ['main_frame'] } },
    { id: ids[2], priority: 1000, action: block, condition: { tabIds: [tabId], resourceTypes: ['websocket'] } },
    // (excludedRequestDomains: the site and its subdomains stay reachable, so the tab can reload)
    { id: ids[3], priority: 1000, action: block, condition: { tabIds: [tabId], resourceTypes: CROSS_SITE_TYPES, excludedRequestDomains: [site] } },
    { id: ids[4], priority: 1000, action: block, condition: { tabIds: [tabId], resourceTypes: SUBRESOURCE_TYPES, excludedRequestDomains: keep } },
  ];
}

/**
 * The rules for a site while a tab of it is locked: what the site's pages start (initiatorDomains), in
 * any tab and in none (TL-2, TL-4, TL-5): writes, form posts, sockets; anything to another site (going
 * there in any tab, a frame, fetch, XHR or event stream); subresources from sites none of its pages used.
 * `domains`: the sites its pages had loaded from when the lock started.
 */
export function siteRules(ids, site, domains = [], methods = WRITE_METHODS) {
  const block = { type: 'block' };
  const from = [site];
  const keep = [...new Set([site, ...domains])];
  return [
    { id: ids[0], priority: 1000, action: block, condition: { initiatorDomains: from, requestMethods: methods } },
    { id: ids[1], priority: 1000, action: block, condition: { initiatorDomains: from, requestMethods: methods, resourceTypes: ['main_frame'] } },
    { id: ids[2], priority: 1000, action: block, condition: { initiatorDomains: from, resourceTypes: ['websocket'] } },
    // (another site: a page in any tab, a popup, a window found by name, a frame; fetch, XHR, event streams)
    { id: ids[3], priority: 1000, action: block, condition: { initiatorDomains: from, resourceTypes: CROSS_SITE_TYPES, excludedRequestDomains: [site] } },
    { id: ids[4], priority: 1000, action: block, condition: { initiatorDomains: from, resourceTypes: SUBRESOURCE_TYPES, excludedRequestDomains: keep } },
  ];
}

// ---- in the tab's isolated world (the extension's, which page code can't reach) ------------------------
// (Functions for chrome.scripting.executeScript: they run there, so they use nothing from this module.)

function setMarker(token) {
  const w = window;
  const first = !w.__trifTabLock;
  w.__trifTabLock = token;
  if (first) {
    w.addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      // back from the back/forward cache, agent code and all: lock again, and start the page afresh
      try { chrome.runtime.sendMessage({ type: 'tabLock.restored', token: w.__trifTabLock }); } catch {}
      location.reload();
    });
  }
  return true;
}
function hasMarker(token) { return window.__trifTabLock === token; }

/** The sites the page has loaded anything from (TL-1), with its own. */
function loadedDomains() {
  const out = new Set([location.hostname]);
  try {
    for (const e of performance.getEntriesByType('resource')) {
      try { const u = new URL(e.name); if (u.protocol === 'http:' || u.protocol === 'https:') out.add(u.hostname.toLowerCase()); } catch { /* not a URL */ }
    }
  } catch { /* no timeline */ }
  return [...out].filter((h) => h && /^[a-z0-9.-]+$/.test(h)).slice(0, 300);
}

/** A fingerprint of the site's stored state (TL-3): a short hash per part, null where it can't be read. */
async function fingerprint() {
  const hash = (s) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193); } return `${(x >>> 0).toString(16)}:${s.length}`; };
  const storage = (st) => { const ks = []; for (let i = 0; i < st.length; i++) ks.push(st.key(i)); return hash(ks.sort().map((k) => `${k}=${st.getItem(k)}`).join('\n')); };
  const part = async (f) => { try { return await f(); } catch { return null; } };
  return {
    caches: await part(async () => {
      const parts = [];
      for (const n of (await caches.keys()).sort()) parts.push(`${n}=${(await (await caches.open(n)).keys()).map((r) => r.url).sort().join(',')}`);
      return hash(parts.join('|'));
    }),
    serviceWorkers: await part(async () => hash((await navigator.serviceWorker.getRegistrations())
      .map((r) => `${r.scope}@${(r.active || r.waiting || r.installing || {}).scriptURL || ''}`).sort().join('|'))),
    localStorage: await part(() => storage(localStorage)),
    sessionStorage: await part(() => storage(sessionStorage)),
    indexedDB: await part(async () => hash((await indexedDB.databases()).map((d) => `${d.name}@${d.version}`).sort().join('|'))),
    cookies: await part(() => hash(document.cookie.split('; ').sort().join('; '))),
  };
}

/** Clears those parts of the site's stored state (its origin's, as the page sees it). Returns what it did. */
async function clearData(parts) {
  const done = [];
  const step = async (p, f) => { if (!parts.includes(p)) return; try { await f(); done.push(p); } catch { /* can't, from here */ } };
  await step('caches', async () => { for (const n of await caches.keys()) await caches.delete(n); });
  await step('serviceWorkers', async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); });
  await step('localStorage', () => localStorage.clear());
  await step('sessionStorage', () => sessionStorage.clear());
  // (a database the page has open goes once its page does: the reload after this)
  await step('indexedDB', async () => {
    for (const d of await indexedDB.databases()) {
      await new Promise((res) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => res(); });
    }
  });
  await step('cookies', () => {
    const host = location.hostname.split('.');
    const domains = [''];
    for (let i = 0; i < host.length - 1; i++) domains.push(host.slice(i).join('.'));
    const paths = ['/', ...location.pathname.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')).filter((p) => p && p !== '/')];
    for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0];
      if (!name) continue;
      for (const d of domains) for (const p of paths) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${p}${d ? `; domain=${d}` : ''}`;
    }
  });
  return done;
}

// ---- in the page's own world, before the agent's code (TL-6) --------------------------------------------

export const SAVE_REFUSED = "TRIF: your agent's code can't save data on this site";

/**
 * Puts the page's leak channels that aren't requests out of easy reach: WebRTC's constructors, links that
 * prefetch, preconnect, prerender or modulepreload, and speculation rules. And refuses saves made by the
 * agent's code (TL-3): localStorage and sessionStorage (methods and named properties), IndexedDB (open,
 * delete, object store and cursor writes), cookies (document.cookie, cookieStore), Cache Storage and
 * service worker registration, when the agent's code is on the call stack (its sourceURL, trif-run-*.js:
 * lib.js buildRunCode); the site's own calls pass untouched. In frames of the page's own origin too, as
 * the page reaches them. A speed bump, not a wall: a realm it misses has the originals, and a wrapped
 * function the agent's code hands to the browser to call later (a bound one, through a microtask or a
 * timer's native callback) runs with no agent code on the stack.
 * (For chrome.userScripts.execute: it runs in the page, so it uses nothing from this module.)
 */
export function leakGuard() {
  const top = window;
  if (Object.prototype.hasOwnProperty.call(top, '__trifLeakGuard')) return;
  try { Object.defineProperty(top, '__trifLeakGuard', { value: true }); } catch { return; }
  const BAD_REL = /(^|\s)(dns-prefetch|preconnect|prefetch|prerender|modulepreload)(\s|$)/i;
  const BAD_TYPE = /^\s*speculationrules\s*$/i;
  const SAVE_REFUSED = "TRIF: your agent's code can't save data on this site";
  const AGENT = /trif-run-[\w-]+\.js/;
  const patched = new WeakSet();
  const bad = (n) => n && n.nodeType === 1 && ((n.localName === 'link' && BAD_REL.test(n.getAttribute('rel') || ''))
    || (n.localName === 'script' && BAD_TYPE.test(n.getAttribute('type') || '')));
  const sweep = (n) => {
    if (!n || n.nodeType !== 1) return;
    if (bad(n)) { n.remove(); return; }
    if (n.localName === 'iframe' || n.localName === 'frame') { try { patch(n.contentWindow); } catch { /* another origin */ } }
    if (n.querySelectorAll) for (const m of n.querySelectorAll('link, script, iframe, frame')) sweep(m);
  };
  function patch(w) {
    if (!w || patched.has(w)) return;
    try { void w.document; } catch { return; } // (another origin: not the page's to reach)
    patched.add(w);
    const refuse = function () { throw new w.DOMException('TRIF paused WebRTC on this tab while your agent ran code here', 'NotAllowedError'); };
    // (and WebTransport: like WebRTC, a connection that isn't an HTTP request, so no rule above sees it)
    for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection', 'RTCDataChannel', 'RTCIceCandidate', 'RTCSessionDescription', 'WebTransport']) {
      if (!(name in w)) continue;
      try { Object.defineProperty(w, name, { value: refuse, writable: false, configurable: false }); } catch { /* already fixed */ }
    }
    // (a link keeps no such rel; a script with such a type gets one that does nothing, not none, which
    // would run its text as code)
    const INERT = 'text/x-trif-paused';
    const guard = (proto, prop, isBad, instead) => {
      const d = proto && Object.getOwnPropertyDescriptor(proto, prop);
      if (!d || !d.set) return;
      Object.defineProperty(proto, prop, { ...d, set(v) { if (!isBad(String(v))) d.set.call(this, v); else if (instead) d.set.call(this, instead); } });
    };
    // Saves by the agent's code: is its code on the stack? (V8's stack can be cut short or reshaped from page
    // code, so with the limit and formatter set aside for the look; if they can't be, it counts as the
    // agent's.)
    const E = w.Error;
    const fromAgent = () => {
      const limit = E.stackTraceLimit, prepare = E.prepareStackTrace;
      let stack;
      try {
        if ('stackTraceLimit' in E) E.stackTraceLimit = 200;
        if (prepare !== undefined) E.prepareStackTrace = undefined;
        stack = new E().stack;
      } catch { return true; } finally {
        try { if ('stackTraceLimit' in E) E.stackTraceLimit = limit; if (prepare !== undefined) E.prepareStackTrace = prepare; } catch { /* as it was */ }
      }
      return typeof stack !== 'string' || AGENT.test(stack);
    };
    const refusal = () => new w.DOMException(SAVE_REFUSED, 'NotAllowedError');
    const refuseSave = (proto, name, promise = false) => {
      const d = proto && Object.getOwnPropertyDescriptor(proto, name);
      if (!d || typeof d.value !== 'function') return;
      const f = d.value;
      const g = { [name](...a) { if (fromAgent()) { if (promise) return w.Promise.reject(refusal()); throw refusal(); } return f.apply(this, a); } }[name];
      Object.defineProperty(proto, name, { ...d, value: g });
    };
    const refuseSetter = (proto, name) => {
      const d = proto && Object.getOwnPropertyDescriptor(proto, name);
      if (!d || !d.set) return;
      Object.defineProperty(proto, name, { ...d, set(v) { if (fromAgent()) throw refusal(); d.set.call(this, v); } });
    };
    try {
      for (const n of ['setItem', 'removeItem', 'clear']) refuseSave(w.Storage && w.Storage.prototype, n);
      // (named properties, localStorage.x = 1, go through no method: the page gets a stand-in that checks)
      for (const n of ['localStorage', 'sessionStorage']) {
        const d = Object.getOwnPropertyDescriptor(w, n);
        if (!d || !d.get || !d.configurable) continue;
        let real = null, stand = null;
        Object.defineProperty(w, n, { ...d, get() {
          const s = d.get.call(this);
          if (s !== real) {
            real = s;
            stand = new w.Proxy(s, {
              get: (t, k) => { const v = Reflect.get(t, k, t); return typeof v === 'function' ? v.bind(t) : v; },
              set: (t, k, v) => { if (typeof k === 'string' && fromAgent()) throw refusal(); return Reflect.set(t, k, v, t); },
              deleteProperty: (t, k) => { if (typeof k === 'string' && fromAgent()) throw refusal(); return Reflect.deleteProperty(t, k); },
              defineProperty: (t, k, desc) => { if (fromAgent()) throw refusal(); return Reflect.defineProperty(t, k, desc); },
            });
          }
          return stand;
        } });
      }
      for (const n of ['open', 'deleteDatabase']) refuseSave(w.IDBFactory && w.IDBFactory.prototype, n);
      for (const n of ['put', 'add', 'delete', 'clear', 'createIndex', 'deleteIndex']) refuseSave(w.IDBObjectStore && w.IDBObjectStore.prototype, n);
      for (const n of ['update', 'delete']) refuseSave(w.IDBCursor && w.IDBCursor.prototype, n);
      if (w.Document) refuseSetter(w.Document.prototype, 'cookie');
      if (w.HTMLDocument) refuseSetter(w.HTMLDocument.prototype, 'cookie');
      for (const n of ['set', 'delete']) refuseSave(w.CookieStore && w.CookieStore.prototype, n, true);
      for (const n of ['open', 'delete']) refuseSave(w.CacheStorage && w.CacheStorage.prototype, n, true);
      for (const n of ['put', 'add', 'addAll', 'delete']) refuseSave(w.Cache && w.Cache.prototype, n, true);
      refuseSave(w.ServiceWorkerContainer && w.ServiceWorkerContainer.prototype, 'register', true);
    } catch { /* a frame going away */ }
    try {
      guard(w.HTMLLinkElement.prototype, 'rel', (v) => BAD_REL.test(v));
      guard(w.HTMLScriptElement.prototype, 'type', (v) => BAD_TYPE.test(v), INERT);
      const setAttribute = w.Element.prototype.setAttribute;
      w.Element.prototype.setAttribute = function (name, value) {
        const n = String(name).toLowerCase();
        if (this instanceof w.HTMLLinkElement && n === 'rel' && BAD_REL.test(String(value))) return undefined;
        if (this instanceof w.HTMLScriptElement && n === 'type' && BAD_TYPE.test(String(value))) return setAttribute.call(this, name, INERT);
        return setAttribute.call(this, name, value);
      };
      if (w.HTMLScriptElement.supports) {
        const supports = w.HTMLScriptElement.supports;
        w.HTMLScriptElement.supports = (t) => (BAD_TYPE.test(String(t)) ? false : supports.call(w.HTMLScriptElement, t));
      }
      // a frame of the page's own origin (about:blank): fixed as the page reaches into it
      for (const [proto, prop] of [[w.HTMLIFrameElement.prototype, 'contentWindow'], [w.HTMLIFrameElement.prototype, 'contentDocument'],
        [w.HTMLFrameElement && w.HTMLFrameElement.prototype, 'contentWindow'], [w.HTMLObjectElement.prototype, 'contentWindow']]) {
        const d = proto && Object.getOwnPropertyDescriptor(proto, prop);
        if (!d || !d.get) continue;
        Object.defineProperty(proto, prop, { ...d, get() { const v = d.get.call(this); try { patch(prop === 'contentDocument' ? v && v.defaultView : v); } catch { /* not ours */ } return v; } });
      }
      new w.MutationObserver((records) => {
        for (const r of records) {
          if (r.type === 'attributes') { if (bad(r.target)) r.target.remove(); continue; }
          for (const n of r.addedNodes) sweep(n);
        }
      }).observe(w.document, { childList: true, subtree: true, attributes: true, attributeFilter: ['rel', 'type'] });
      sweep(w.document.documentElement);
    } catch { /* a frame going away */ }
  }
  patch(top);
}

const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
const RELOAD_MS = 2 * 60 * 1000; // (how long after TRIF asks for its own reload a kept lock is taken on its word: takeUp)
const defaultInScope = (host, site) => !!host && !!site && (host === site || host.endsWith(`.${site}`));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// icon(tabId, paused): sets the tab's toolbar icon (background.js: the paused face, or the tab's own face
// when it unlocks, faces.js); without it, the paused robot or the normal one.
// foreign(id): a session rule another part of TRIF owns (the phone view's, phone.js): never counted or removed here.
export function createTabLocks({ chrome, log = () => {}, changed = () => {}, noted = () => {}, key = 'tabLocks', inScope = defaultInScope, icon = null, foreign = () => false }) {
  // tabId -> {token, ids, site, url, since, parent, kind, domains, fp, cleared, noted}
  // kind: 'code' (the agent's code ran there), 'opened' (a locked tab opened it), 'site' (another tab of a
  // locked site: the same rules as the tab the code ran in, until the site unlocks)
  const locks = new Map();
  const sites = new Map(); // site -> {ids, domains, since}
  let nextId = 1;
  // (the records where an extension reload doesn't reach; `expecting`: when TRIF asked for a reload)
  const keptKey = `${key}Kept`;
  const local = chrome.storage && chrome.storage.local ? chrome.storage.local : null;
  let expecting = 0;
  const lookAgain = []; // tabs taken up whose page is a new one: unlocked the usual way, once ready
  const ready = (async () => {
    try {
      const raw = (await chrome.storage.session.get(key))[key] || {};
      const saved = raw.locks ? raw : { locks: raw, sites: {} }; // (the shape before site locks)
      const rules = (await chrome.declarativeNetRequest.getSessionRules()).filter((r) => !foreign(r.id));
      const have = new Set(rules.map((r) => r.id));
      nextId = Math.max(0, ...rules.map((r) => r.id)) + 1;
      for (const [s, x] of Object.entries(saved.sites || {})) if (x && Array.isArray(x.ids) && x.ids.every((i) => have.has(i))) sites.set(s, x);
      for (const [tab, l] of Object.entries(saved.locks || {})) {
        if (!l || !Array.isArray(l.ids) || !l.ids.every((i) => have.has(i))) continue;
        if (l.kind === 'site' && !sites.has(l.site)) continue;
        locks.set(Number(tab), { kind: l.parent != null ? 'opened' : 'code', ...l });
      }
      // (nothing in storage.session, something kept: the extension reloaded, or the browser restarted)
      let kept = null;
      if (!locks.size && !sites.size && local) { try { kept = (await local.get(keptKey))[keptKey] || null; } catch { kept = null; } }
      if (kept && kept.locks) await takeUp(kept, have);
      // rules no lock owns (a lock record lost): remove them
      const owned = new Set([...[...locks.values()].flatMap((l) => l.ids), ...[...sites.values()].flatMap((x) => x.ids)]);
      const stray = rules.filter((r) => !owned.has(r.id)).map((r) => r.id);
      if (stray.length) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: stray });
      if (kept) await save();
    } catch (e) { log(`tab locks: ${e?.message ?? e}`); }
  })();
  ready.then(() => { for (const id of lookAgain.splice(0)) check(id).catch(() => {}); });
  const save = async () => {
    const rec = { locks: Object.fromEntries(locks), sites: Object.fromEntries(sites) };
    await chrome.storage.session.set({ [key]: rec }).catch(() => {});
    if (!local) return;
    try {
      if (locks.size || sites.size) await local.set({ [keptKey]: { ...rec, ...(expecting ? { reloadingAt: expecting } : {}) } });
      else if (typeof local.remove === 'function') await local.remove(keptKey);
      else await local.set({ [keptKey]: null });
    } catch { /* storage.session has it for as long as this extension runs */ }
  };
  // The tab's toolbar icon: paused while locked. (A tab that's gone, or a browser without per-tab icons:
  // nothing to show it on.)
  // (The callback form: Chrome reports a tab closed meanwhile as an unchecked lastError otherwise.)
  const showIcon = (tabId, paused) => (icon ? Promise.resolve().then(() => icon(tabId, paused)).catch(() => {}) : new Promise((res) => {
    if (!chrome.action?.setIcon) { res(); return; }
    try { chrome.action.setIcon({ tabId, path: paused ? ICONS.paused : ICONS.normal }, () => { void chrome.runtime?.lastError; res(); }); } catch { res(); /* the tab is gone */ }
  }));
  const inIsolated = async (tabId, func, args = []) => {
    const [r] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: 'ISOLATED', func, args, injectImmediately: true });
    return r ? r.result : undefined;
  };

  /** Adds `rules`, then reads back what the browser kept: `ok(kept)` must hold, or they go again. */
  async function addChecked(rules, ok, refusal) {
    await chrome.declarativeNetRequest.updateSessionRules({ addRules: rules });
    const ids = rules.map((r) => r.id);
    const got = (await chrome.declarativeNetRequest.getSessionRules()).filter((r) => ids.includes(r.id));
    if (got.length !== ids.length || !ok(new Map(got.map((r) => [r.id, r.condition || {}])))) {
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids }).catch(() => {});
      throw new Error(refusal);
    }
  }

  // The methods the rules name: with 'other' (WRITE_METHODS), or, in a browser that refuses that name or
  // doesn't keep it, the named ones only, found out the first time rules go in.
  let methods = WRITE_METHODS;
  const withMethods = async (add) => {
    try { return await add(methods); } catch (e) {
      if (methods !== WRITE_METHODS) throw e;
      methods = NAMED_WRITE_METHODS;
      try { const r = await add(methods); log(`this browser's rules don't take the method "other": blocking ${methods.join(', ')} (${e?.message ?? e})`); return r; } catch { methods = WRITE_METHODS; throw e; }
    }
  };

  async function addRules(tabId, site, domains) {
    if (!site) throw new Error('no site to lock the tab to');
    const ids = [nextId++, nextId++, nextId++, nextId++, nextId++];
    // A browser that dropped the per-tab condition would block every tab's requests, and one that dropped
    // the methods would block everything: either way, not what was asked for. Check what it kept.
    await withMethods((m) => {
      const rules = lockRules(tabId, ids, site, domains, m);
      return addChecked(rules, (got) => ids.every((id) => same(got.get(id).tabIds, [tabId]))
        && [ids[0], ids[1]].every((id) => same(got.get(id).requestMethods, m))
        // (and the site left out of the cross-site rules: without that, the tab couldn't even reload)
        && same(got.get(ids[3]).excludedRequestDomains, [site])
        && same(got.get(ids[4]).excludedRequestDomains, rules[4].condition.excludedRequestDomains),
      "this browser can't block requests for one tab");
    });
    return ids;
  }

  // ---- an agent's navigation (trif navigate, trif open): the tab stays on the run's site while it loads.
  // A run may only send a tab to its own site, but the address it gives can be one that sends the tab on (a
  // site's own redirect: /url?q=…, ?next=…), with what the agent read in it; no code ran, so the tab isn't
  // locked. So for as long as the page loads, and a moment after, a rule keeps the tab's own page loads to
  // the site: the hop to another site is blocked before any request goes there. No rule, no navigation.
  const guards = new Map(); // tab id -> {id, timer}
  const unguard = async (tabId) => {
    const g = guards.get(tabId);
    if (!g) return;
    guards.delete(tabId);
    clearTimeout(g.timer);
    try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [g.id] }); } catch (e) { log(`navigation guard on tab ${tabId}: ${e?.message ?? e}`); }
  };
  /** Keep `tabId`'s page loads on `site`. Returns release(lingerMs): the rule goes that long after. */
  async function guardNavigation(tabId, site) {
    await ready;
    if (!site) throw new Error('no site to keep the tab on');
    await unguard(tabId);
    const id = nextId++;
    const rule = { id, priority: 1000, action: { type: 'block' }, condition: { tabIds: [tabId], resourceTypes: ['main_frame'], excludedRequestDomains: [site] } };
    await addChecked([rule], (got) => same(got.get(id).tabIds, [tabId]) && same(got.get(id).excludedRequestDomains, [site]) && same(got.get(id).resourceTypes, ['main_frame']),
      "this browser can't keep one tab's page loads to a site");
    const g = { id, timer: null };
    guards.set(tabId, g);
    return (lingerMs = 0) => { if (guards.get(tabId) !== g) return; clearTimeout(g.timer); if (lingerMs > 0) g.timer = setTimeout(() => { if (guards.get(tabId) === g) unguard(tabId); }, lingerMs); else return unguard(tabId); };
  }

  /**
   * The site's rules, and its other tabs locked, if they aren't already. (Before the agent's code runs: what
   * the site's pages load from then is what they may go on loading from.)
   */
  async function lockSite(site, domains) {
    if (sites.has(site)) return;
    const ids = [nextId++, nextId++, nextId++, nextId++, nextId++];
    const tabs = await chrome.tabs.query({}).catch(() => []);
    const mine = tabs.filter((t) => Number.isInteger(t.id) && t.id >= 0 && inScope(hostOf(t.url || t.pendingUrl || ''), site));
    const used = await Promise.all(mine.filter((t) => !locks.has(t.id)).map((t) => inIsolated(t.id, loadedDomains).catch(() => [])));
    const all = [...new Set([...domains, ...used.flatMap((d) => (Array.isArray(d) ? d : []))])].slice(0, 600);
    // A browser that dropped the initiator condition would block every site's requests: check.
    await withMethods((m) => {
      const rules = siteRules(ids, site, all, m);
      return addChecked(rules, (got) => ids.every((id) => same(got.get(id).initiatorDomains, [site]) && !got.get(id).tabIds)
        && [ids[0], ids[1]].every((id) => same(got.get(id).requestMethods, m))
        && same(got.get(ids[3]).excludedRequestDomains, [site])
        && same(got.get(ids[4]).excludedRequestDomains, rules[4].condition.excludedRequestDomains),
      "this browser can't block requests a site starts");
    });
    sites.set(site, { ids, domains: all, since: Date.now() });
    log(`locked ${site} in every tab`);
    for (const t of mine) await adopt(t);
  }

  /**
   * Another tab of a locked site (or one a tab of it opened, `opener`): locked with it, with the same rules
   * as the tab the code ran in, and the paused notice. Rules it can't have: the site's still cover it.
   */
  async function adopt(tab, opener = null) {
    if (!tab || !Number.isInteger(tab.id) || tab.id < 0 || locks.has(tab.id)) return;
    const host = hostOf(tab.url || tab.pendingUrl || '');
    const site = opener ? opener.site : [...sites.keys()].find((s) => inScope(host, s));
    if (!site || !sites.has(site)) return;
    const l = { token: null, ids: [], site, url: String(tab.url || ''), since: Date.now(), parent: null, kind: 'site' };
    locks.set(tab.id, l);
    try {
      const ids = await addRules(tab.id, site, sites.get(site)?.domains || []);
      if (locks.get(tab.id) === l) l.ids = ids;
      else await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids }).catch(() => {}); // (unlocked meanwhile)
    } catch (e) { log(`tab ${tab.id} has only ${site}'s rules: ${e?.message ?? e}`); }
    if (locks.get(tab.id) !== l) return;
    log(`locked tab ${tab.id} too: ${opener ? `a tab of ${site} opened it` : `it's ${site}`}`);
    await save();
    await showIcon(tab.id, true);
    changed(tab.id);
  }

  /**
   * No tab of the site the agent ran code in is locked any more, and none that such a tab opened (the code
   * could have moved into it, and what it starts there with no tab, a blob: SharedWorker or the site's service
   * worker, only the site's rules cover): the site's rules and its other tabs go.
   */
  async function releaseSite(site) {
    if ([...locks.values()].some((l) => l.site === site && l.kind !== 'site')) return;
    const x = sites.get(site);
    if (!x) return;
    sites.delete(site);
    try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: x.ids }); } catch (e) { log(`unlocking ${site}: ${e?.message ?? e}`); }
    log(`unlocked ${site} in every tab`);
    for (const [id, l] of [...locks]) if (l.kind === 'site' && l.site === site) await unlock(id, `${site} unlocked`);
    await save();
  }

  /** A tab the site's lock covered ('site') that has a lock of its own now: its old rules go (after the new ones are in). */
  const dropRules = (l) => (l && l.ids.length ? chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: l.ids }).catch((e) => log(`old rules: ${e?.message ?? e}`)) : undefined);

  // (and the browser's own id for that document, where it gives one: after an extension reload it tells "still
  // this page" when the marker can't, takeUp)
  async function mark(tabId, token) {
    const [r] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: 'ISOLATED', func: setMarker, args: [token], injectImmediately: true });
    if (!r || r.result !== true) throw new Error("couldn't mark the tab's page");
    const l = locks.get(tabId);
    if (l && l.token === token && typeof r.documentId === 'string') l.doc = r.documentId;
  }

  /**
   * At start, after the extension reloaded: the kept records, each taken up again or dropped.
   * `have`: the session rules' ids the browser still has. A tab with the agent's code in it ('code', or one such
   * a tab opened) stays locked when
   * - its rules are still there (so this is the same browser session, and its tab ids are these tabs): kept as
   *   it is, unless the tab's page is known to be a new one, which is then unlocked the usual way (check, with
   *   what it left in the site's storage looked at);
   * - or its rules are gone and the tab still shows the same document (its marker, or the document's id): locked
   *   again with new rules;
   * - or neither can be told (a browser that names no document, the marker gone with the old extension's
   *   world), the tab is still on the site, and TRIF itself asked for this reload a moment ago (expectReload):
   *   locked again, the careful way round.
   * Anything else is dropped: after a browser restart a kept tab id may be another tab. The site's other tabs
   * ('site') come back with the site's lock.
   */
  async function takeUp(kept, have) {
    const asked = Number.isFinite(kept.reloadingAt) && Math.abs(Date.now() - kept.reloadingAt) < RELOAD_MS;
    const there = (ids) => Array.isArray(ids) && ids.length > 0 && ids.every((i) => have.has(i));
    const again = [];
    for (const [id, l] of Object.entries(kept.locks || {})) {
      const tabId = Number(id);
      if (!l || l.kind === 'site' || typeof l.token !== 'string' || !l.token || !l.site || !Array.isArray(l.ids)) continue;
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) continue;
      let same = null; // (whether the tab's page is still the one the code ran in: true, false, or can't tell)
      try {
        const [r] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: 'ISOLATED', func: hasMarker, args: [l.token], injectImmediately: true });
        if (r && r.result === true) same = true;
        else if (r && typeof r.documentId === 'string' && typeof l.doc === 'string') same = r.documentId === l.doc;
      } catch { same = null; }
      const lock0 = { ...l, kind: l.parent != null ? 'opened' : 'code' };
      if (there(l.ids)) {
        locks.set(tabId, lock0);
        if (same === false) lookAgain.push(tabId);
        else again.push([tabId, lock0, false]);
      } else if (same === true || (same === null && asked && inScope(hostOf(tab.url || tab.pendingUrl || ''), l.site))) {
        again.push([tabId, lock0, true]);
      }
    }
    for (const [tabId, l, rules] of again) {
      try {
        if (rules) { l.ids = await addRules(tabId, l.site, Array.isArray(l.domains) ? l.domains : []); locks.set(tabId, l); }
        await mark(tabId, l.token).catch(() => {}); // (the marker again, where the old world's went with the old extension)
        log(`tab ${tabId}${l.site ? ` (${l.site})` : ''} is still locked: TRIF reloaded while the agent's code was in its page`);
      } catch (e) { locks.delete(tabId); log(`couldn't lock tab ${tabId} again after TRIF reloaded: ${e?.message ?? e}`); }
    }
    // the sites those tabs keep locked: their rules as they were where the browser still has them, else new
    // ones; and their other tabs with them
    const held = new Set([...locks.values()].map((l) => l.site));
    for (const [s, x] of Object.entries(kept.sites || {})) if (held.has(s) && x && there(x.ids)) sites.set(s, x);
    for (const [id, l] of Object.entries(kept.locks || {})) {
      if (!l || l.kind !== 'site' || !sites.has(l.site) || !there(l.ids) || locks.has(Number(id))) continue;
      if (await chrome.tabs.get(Number(id)).catch(() => null)) locks.set(Number(id), l);
    }
    for (const l of [...locks.values()]) {
      if (l.kind === 'site' || sites.has(l.site)) continue;
      try { await lockSite(l.site, Array.isArray(l.domains) ? l.domains : []); } catch (e) { log(`couldn't lock ${l.site} in every tab again: ${e?.message ?? e}`); }
    }
    if (sites.size) for (const t of await chrome.tabs.query({}).catch(() => [])) await adopt(t).catch(() => {});
    for (const id of locks.keys()) { showIcon(id, true); try { changed(id); } catch { /* nobody to tell yet */ } }
  }

  /** Lock a tab (or keep it locked, marking its current document too). Throws if it can't. */
  async function lock(tabId, site, parent = null, url = '') {
    await ready;
    let l = locks.get(tabId);
    // (agent code there now, in a tab the site's lock covered: a lock of its own. What its page loads from is
    // the site's list from when the lock started: the agent's code may have reached it since)
    const old = l && l.kind === 'site' ? l : null;
    if (old) l = null;
    const fresh = !l;
    if (!l) {
      const found = parent != null ? (locks.get(parent)?.domains || []) : old ? (sites.get(old.site)?.domains || []) : await inIsolated(tabId, loadedDomains).catch(() => []);
      const domains = Array.isArray(found) ? found : [];
      const fp = parent == null ? await inIsolated(tabId, fingerprint).catch(() => null) : null;
      const ids = await addRules(tabId, site, domains);
      l = { token: crypto.randomUUID(), ids, site: site || '', url: String(url || ''), since: Date.now(), parent, kind: parent == null ? 'code' : 'opened', domains, fp: fp || null };
      locks.set(tabId, l);
      await dropRules(old);
      log(`locked tab ${tabId}${site ? ` (${site})` : ''}${parent != null ? `, opened by locked tab ${parent}` : ''}`);
      try { await lockSite(site, domains); } catch (e) { await unlock(tabId, 'no site lock'); throw e; }
    }
    try { await mark(tabId, l.token); } catch (e) {
      if (parent == null) { await unlock(tabId, 'no marker'); throw e; }
      // (a tab a locked tab opened may not be scriptable yet: it stays locked while its opener is)
    }
    await save();
    await showIcon(tabId, true);
    changed(tabId);
    if (fresh && parent == null) await lockOpener(tabId, site);
    return l;
  }

  // The tab that opened this one, when it's on the same site: this tab's code can reach it through
  // window.opener (the same origin) and run there. A tab the site's rules cover (kind 'site') is let go
  // when the site unlocks, without a new page, so code that moved into it would carry on unlocked. So the
  // opener is locked as a tab with agent code of its own: the tab's full rules, until it shows a new
  // document (and its own opener, in turn, through lock). An opener that can't be locked (a tab the browser
  // has discarded has no page to reach, or to mark) is logged, and the run goes on.
  async function lockOpener(tabId, site) {
    try {
      const t = await chrome.tabs.get(tabId);
      if (!t || !Number.isInteger(t.openerTabId)) return;
      const o = await chrome.tabs.get(t.openerTabId);
      if (!o || !Number.isInteger(o.id) || !inScope(hostOf(o.url || o.pendingUrl || ''), site)) return;
      const have = locks.get(o.id);
      if (have && have.kind !== 'site') return;
      await lock(o.id, site, null, o.url || '');
      log(`locked tab ${o.id} too: it opened tab ${tabId}, whose code can reach it`);
    } catch (e) { log(`the tab that opened tab ${tabId} wasn't locked: ${e?.message ?? e}`); }
  }

  // whenUnlocked's waiters: tab id -> functions to call when its lock goes
  const waiters = new Map();
  async function unlock(tabId, why) {
    const l = locks.get(tabId);
    if (!l) return;
    locks.delete(tabId);
    for (const f of waiters.get(tabId) || []) f();
    waiters.delete(tabId);
    if (l.ids.length) try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: l.ids }); } catch (e) { log(`unlocking tab ${tabId}: ${e?.message ?? e}`); }
    log(`unlocked tab ${tabId}: ${why}`);
    await save();
    if (why !== 'closed' && why !== 'replaced') await showIcon(tabId, false); // (gone: no icon to put back)
    changed(tabId);
    if (l.kind !== 'site') await releaseSite(l.site);
    // tabs it opened can go too, once their own page is a new one
    for (const [id, c] of locks) if (c.parent === tabId) check(id).catch(() => {});
  }

  /**
   * A new page in a tab the agent's code ran in (TL-3): what may have been left in the site's storage.
   * Cache Storage or service workers changed: cleared, and a reload past the cache (true: still locked
   * meanwhile). Other saved data changed: a note (once), and the tab unlocks.
   */
  async function settleStorage(tabId, l) {
    const after = await inIsolated(tabId, fingerprint).catch(() => null);
    if (!after) return false;
    const changedParts = Object.keys(l.fp).filter((p) => l.fp[p] != null && after[p] != null && l.fp[p] !== after[p] && !(l.cleared || []).includes(p));
    const clear = changedParts.filter((p) => CLEARED_PARTS.includes(p));
    const note = changedParts.filter((p) => NOTED_PARTS.includes(p));
    if (note.length && !l.noted) {
      l.noted = true;
      log(`tab ${tabId}: ${l.site}'s ${note.join(', ')} changed while the agent's code ran`);
      try { noted(tabId, l.site, note); } catch { /* a note only */ }
    }
    if (!clear.length) return false;
    await mark(tabId, l.token).catch(() => {}); // (this page is the lock's too, until it's cleared)
    const done = await inIsolated(tabId, clearData, [clear]).catch(() => []);
    l.cleared = [...new Set([...(l.cleared || []), ...clear])];
    l.reloading = true; // (until the next page: this one, marked, is still the lock's)
    log(`tab ${tabId}: ${clear.join(' and ')} changed; cleared ${(done || []).join(' and ') || 'nothing'}`);
    await save();
    await chrome.tabs.reload(tabId, { bypassCache: true }).catch(() => {});
    return true;
  }

  // The tab's document changed (or may have): unlock if it's a new one without the agent's code. One check
  // at a time in a tab (two at once could both clear its storage and reload it). Returns 'unlocked',
  // 'locked', or 'reloading' (its storage cleared, and the tab reloading past the cache: still locked).
  const checking = new Map(); // tab id -> the check in progress
  function check(tabId) {
    const p = (checking.get(tabId) || Promise.resolve()).catch(() => {}).then(() => checkNow(tabId));
    checking.set(tabId, p);
    p.catch(() => {}).finally(() => { if (checking.get(tabId) === p) checking.delete(tabId); });
    return p;
  }
  async function checkNow(tabId) {
    await ready;
    const l = locks.get(tabId);
    if (!l) return 'unlocked';
    if (l.kind === 'site') {
      // another tab of a locked site: locked while it's on the site (or on no page yet: a tab one of the
      // site's tabs opened, still blank)
      const t = await chrome.tabs.get(tabId).catch(() => null);
      const u = t ? String(t.url || t.pendingUrl || '') : '';
      if (t && u && u !== 'about:blank' && !inScope(hostOf(u), l.site)) { await unlock(tabId, 'left the site'); return 'unlocked'; }
      if (t) await showIcon(tabId, true);
      return 'locked';
    }
    if (l.parent != null && locks.has(l.parent)) { await mark(tabId, l.token).catch(() => {}); await showIcon(tabId, true); return 'locked'; } // (still within reach of locked code)
    let marked;
    try { marked = await inIsolated(tabId, hasMarker, [l.token]) === true; } catch { marked = null; } // (a page the extension can't script: nothing of the agent's there; stay locked until a page it can check)
    if (marked === false) {
      if (l.kind === 'code' && l.fp && await settleStorage(tabId, l)) return 'reloading';
      await unlock(tabId, 'a new page');
      return 'unlocked';
    }
    await showIcon(tabId, true); // (still locked: the icon again, in case a new page in the tab reset it)
    return marked && l.reloading ? 'reloading' : 'locked';
  }

  /**
   * After a new page has loaded in a locked tab: true once its lock is gone (checked now; or, when its
   * storage was cleared and it's reloading, when that page has loaded and unlocked it, within `ms`), false
   * while it stays locked (the agent's code still there, another tab of the site, a page TRIF can't check).
   */
  async function whenUnlocked(tabId, ms = 15000) {
    await ready;
    if (!locks.has(tabId)) return true;
    const s = await check(tabId);
    if (s === 'unlocked' || !locks.has(tabId)) return true;
    if (s !== 'reloading') return false;
    return new Promise((res) => {
      const done = (v) => { clearTimeout(timer); waiters.get(tabId)?.delete(f); res(v); };
      const f = () => done(true);
      const timer = setTimeout(() => done(!locks.has(tabId)), ms);
      if (!waiters.has(tabId)) waiters.set(tabId, new Set());
      waiters.get(tabId).add(f);
    });
  }

  return {
    ready, lock, unlock, check, whenUnlocked,
    /**
     * TRIF is about to reload itself (the helper installed a new version: background.js). Noted in the kept
     * record, for a browser where nothing else tells the start after it that a kept lock's tab is still that
     * tab (takeUp).
     */
    async expectReload() { await ready; if (!locks.size) return; expecting = Date.now(); await save(); },
    isLocked: (tabId) => locks.has(tabId),
    // (url: the page it was locked on, for the panel's button: a tab sent to another site shows the
    // browser's "blocked" page, and reloading that only asks for the blocked address again)
    list: () => [...locks.entries()].map(([tabId, l]) => ({
      tabId, site: l.site, url: l.url || '', since: l.since, kind: l.kind,
      // (from: the tab with the code or, once those have unlocked, one they opened that still keeps the site locked)
      ...(l.kind === 'site' ? { from: (['code', 'opened'].map((k) => [...locks.entries()].find(([, c]) => c.kind === k && c.site === l.site)).find(Boolean) || [null])[0] } : {}),
    })),
    /** A document back from the back/forward cache with its marker: lock its tab again. */
    async restored(tabId, token, site, url) {
      await ready;
      if (locks.has(tabId) && locks.get(tabId).kind !== 'site') return;
      if (typeof token !== 'string' || !token || !site) return; // (only the marker, in our isolated world, sends this)
      const old = locks.get(tabId) || null;
      const ids = await addRules(tabId, site, []);
      locks.set(tabId, { token, ids, site, url: String(url || ''), since: Date.now(), parent: null, kind: 'code', domains: [], fp: null });
      await dropRules(old);
      try { await lockSite(site, []); } catch (e) { log(`couldn't lock ${site} in every tab: ${e?.message ?? e}`); }
      await save();
      await showIcon(tabId, true);
      changed(tabId);
      log(`locked tab ${tabId} again: a locked page came back from the back/forward cache`);
    },
    async opened(tab) {
      await ready;
      const p = tab.openerTabId != null && locks.get(tab.openerTabId);
      if (p && p.kind !== 'site') await lock(tab.id, p.site, tab.openerTabId, p.url).catch((e) => log(`couldn't lock tab ${tab.id}: ${e?.message ?? e}`));
      else await adopt(tab, p || null); // (one the site's other tabs open: locked with the site, wherever it's going)
    },
    /** A tab's address changed: a tab of a locked site is locked too. */
    async seen(tab) { await ready; await adopt(tab); },
    guardNavigation,
    /** A tab closed: its navigation guard, if it had one, goes. */
    async closed(tabId) { await ready; await unguard(tabId); },
  };
}
