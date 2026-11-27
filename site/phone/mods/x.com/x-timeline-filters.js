// ==WebMod==
// @name        X timeline filters
// @description A filter button in X's bottom bar, left of Home (show, hide, or keep only pictures, videos, replies, quotes, reposts, links, non-mutuals and accounts you don't follow, on Home; and which of Home's tabs show, and which one Home opens on, the ones shown packed to the left), and ads removed everywhere on X
// @match       https://x.com/*
// @run-at      document-start
// @risk        2 edits the timeline data X loads inside the page, removing ads and the posts you filter out before X shows them; reads who you follow and who follows you back from it
// @risk        2 when filters leave a page of Home nearly empty, fetches up to 5 more pages from X itself (your session, the same request X makes) and merges them; nothing is sent anywhere else
// @risk        1 reads which tabs Home's tab bar has, and which sorts Following's menu offers; presses those tabs and that menu for you, to open Home on the view you picked and to keep Following on its one sort when you've ticked only one; hides the Home tabs you untick and lines up the rest on the left
// @risk        1 ads never show, so their impressions never report; keeps your filter and tab choices in x.com's localStorage
// ==/WebMod==
(() => {
  'use strict';
  if (window.__trifXFilters) return;
  window.__trifXFilters = true;

  const FILTERS = [
    ['photos', 'Pictures'],
    ['videos', 'Videos'],
    ['links', 'Links'],
    ['replies', 'Replies'],
    ['quotes', 'Quotes'],
    ['reposts', 'Reposts'],
    ['nonmutual', 'Non-mutuals'],
    ['unfollowed', 'Not followed'],
  ];
  // "Only" choices in the same group widen each other (OR); groups narrow each other (AND)
  const GROUPS = [['photos', 'videos', 'links', 'replies', 'quotes', 'reposts'], ['nonmutual', 'unfollowed']];
  const MODES = [['show', 'Show'], ['hide', 'Hide'], ['only', 'Only']];
  const STORE = 'trif-x-filters';

  const isHome = (path) => path === '/home' || path === '/home/';
  const isHomeData = (url) => /\/(HomeTimeline|HomeLatestTimeline)\b/.test(url);
  const isApi = (url) => /\/graphql\/|\/i\/api\//.test(url);

  let state = {};
  try { state = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
  for (const [k] of FILTERS) if (!MODES.some(([m]) => m === state[k])) state[k] = 'show';
  const loadedState = JSON.stringify(state); // what the timeline on screen was filtered with
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {} };
  try { localStorage.removeItem('trif-x-filters-pos'); } catch (e) {} // left over from an older version
  const filtersOn = () => FILTERS.some(([k]) => state[k] !== 'show');

  // Home's views: whatever tabs X's Home tab bar has (For you, Following, your pinned lists, communities…),
  // read from the bar itself and remembered; Following counts once per sort its own menu offers (Recent,
  // Popular, or whatever X lists there, read when the menu opens). Keys: tab:<its label>, or
  // following:<sort>. Stored as what's unticked, so anything new shows until you untick it; def: the view Home
  // opens on ('': whichever X opens on, the last one used)
  const VSTORE = 'trif-x-views';
  const isFollowing = (label) => /^Following\b/i.test(label);
  let views = { tabs: [], sorts: ['Recent', 'Popular'], off: [], def: '' };
  try {
    const v = JSON.parse(localStorage.getItem(VSTORE)) || {};
    const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x) : []);
    // (from the first version, which knew For you, Following and lists by name)
    const old = (k) => (k === 'foryou' ? 'tab:For you' : k === 'following-recent' ? 'following:Recent' : k === 'following-popular' ? 'following:Popular'
      : k.startsWith('list:') ? `tab:${k.slice(5)}` : k);
    views = {
      tabs: strs(v.tabs).length ? strs(v.tabs) : strs(v.lists).length ? ['For you', 'Following', ...strs(v.lists)] : [],
      sorts: strs(v.sorts).length ? strs(v.sorts) : ['Recent', 'Popular'],
      off: strs(v.off).map(old),
      def: typeof v.def === 'string' ? old(v.def) : '',
    };
  } catch (e) {}
  const saveViews = () => { try { localStorage.setItem(VSTORE, JSON.stringify({ tabs: views.tabs, sorts: views.sorts, off: views.off, def: views.def })); } catch (e) {} };
  // [key, label], in the bar's order (before Home's been seen: For you and Following)
  const viewList = () => (views.tabs.length ? views.tabs : ['For you', 'Following']).flatMap((label) => (isFollowing(label)
    ? views.sorts.map((s) => [`following:${s}`, `${label} · ${s}`])
    : [[`tab:${label}`, label]]));
  const viewOn = (k) => !views.off.includes(k);

  // Self-test numbers for the panel
  const stats = { filtered: 0, ads: 0, placeholders: 0, homePages: 0, nudges: 0, extraPages: 0, pagingErrors: 0 };
  const removedByKey = Object.fromEntries(FILTERS.map(([k]) => [k, 0]));
  const accounts = new Map(); // user id -> { following, mutual }

  // Does X say, anywhere this session, whether you follow someone / they follow you?
  // Only then does a missing value mean "no"; otherwise it means "don't know" and never filters.
  const fieldSeen = { following: false, followedBy: false };
  function noteFieldsFromText(raw) {
    if (!fieldSeen.following && /"following":(true|false)/.test(raw)) fieldSeen.following = true;
    if (!fieldSeen.followedBy && /"followed_by":(true|false)/.test(raw)) fieldSeen.followedBy = true;
  }

  // Paging: a page X gets should have at least MIN_KEPT posts left after filtering
  const MIN_KEPT = 6;
  const MAX_EXTRA = 5;   // extra pages the mod may fetch per page X asks for
  const PAGE_SIZE = 40;  // posts to ask X for per page while filtering
  let pagingBlocked = false;
  const bottomGiven = new Set(); // "next page" pointers handed to X: requests for these are scrolling down

  // Loading state, for the backup nudge
  const load = { inflight: 0, lastResponse: 0, lastKept: Infinity, lastNudge: 0, streak: 0 };
  const THIN = 3;
  const MAX_STREAK = 12;

  // ---------- Reading posts out of X's data ----------
  const unwrap = (r) => (r && r.tweet && !r.legacy ? r.tweet : r); // TweetWithVisibilityResults

  function viewerId() {
    try {
      const id = window.__INITIAL_STATE__?.session?.user_id;
      if (id) return String(id);
    } catch (e) {}
    return document.cookie.match(/twid=u%3D(\d+)/)?.[1] || null;
  }

  function mediaOf(legacy, into) {
    const list = legacy?.extended_entities?.media || legacy?.entities?.media || [];
    for (const m of list) {
      if (m.type === 'photo') into.photo = true;
      else if (m.type === 'video' || m.type === 'animated_gif') into.video = true;
    }
    return into;
  }

  const X_LINK = /^https?:\/\/(www\.|mobile\.)?(x|twitter)\.com(\/|$)/i;
  function hasLink(t) {
    const urls = [
      ...(t.legacy?.entities?.urls || []),
      ...(t.note_tweet?.note_tweet_results?.result?.entity_set?.urls || []), // long posts
    ];
    for (const u of urls) {
      const href = u?.expanded_url || u?.url || '';
      if (href && !X_LINK.test(href)) return true;
    }
    const card = t.card?.legacy?.name || t.card?.name || '';
    return !!card && !/^poll/i.test(card); // link preview cards count, polls don't
  }

  function relationOf(u, me) {
    const full = !!u?.legacy;
    let following = u?.relationship_perspectives?.following ?? u?.legacy?.following;
    let followedBy = u?.relationship_perspectives?.followed_by ?? u?.legacy?.followed_by;
    if (typeof following !== 'boolean') following = full && fieldSeen.following ? false : null;
    if (typeof followedBy !== 'boolean') followedBy = full && fieldSeen.followedBy ? false : null;
    const self = !!me && u?.rest_id === me;
    if (u?.rest_id && !self && following !== null) {
      accounts.set(u.rest_id, { following, mutual: following === true && followedBy === true });
    }
    return { self, following, followedBy };
  }

  function postInfo(result, me) {
    const r = unwrap(result);
    if (!r?.legacy) return null;
    const rtRaw = r.legacy.retweeted_status_result?.result ?? r.retweeted_status_result?.result;
    const rt = unwrap(rtRaw);
    const repost = !!rtRaw || !!r.legacy.retweeted_status_id_str || /^RT @/.test(r.legacy.full_text || '');
    const t = rt?.legacy ? rt : r; // what's shown: the reposted post, for content filters

    const quoted = unwrap(t.quoted_status_result?.result);
    const media = mediaOf(t.legacy, { photo: false, video: false });
    if (quoted?.legacy) mediaOf(quoted.legacy, media); // a quote counts its quoted post's media

    // People filters judge whoever put the post in your timeline: for a repost, the reposter
    const rel = relationOf(unwrap(r.core?.user_results?.result), me);

    let nonmutual = null; // null = not known, never filtered
    if (!rel.self) {
      if (rel.following === false || rel.followedBy === false) nonmutual = true;
      else if (rel.following === true && rel.followedBy === true) nonmutual = false;
    }
    const unfollowed = rel.self || rel.following === null ? null : !rel.following;

    return {
      photos: media.photo,
      videos: media.video,
      links: hasLink(t),
      replies: !!t.legacy.in_reply_to_status_id_str,
      quotes: !!(t.legacy.is_quote_status || t.quoted_status_result),
      reposts: repost,
      nonmutual,
      unfollowed,
    };
  }

  // Returns the filter keys responsible for removing a post, or null to keep it
  function whyHidden(c) {
    for (const [key] of FILTERS) if (state[key] === 'hide' && c[key] === true) return [key];
    for (const group of GROUPS) {
      const only = group.filter((k) => state[k] === 'only');
      if (only.length && !only.some((k) => c[k] !== false)) return only;
    }
    return null;
  }

  // Every id X might use for this post on screen (a repost shows the original's id)
  function idsOf(result) {
    const r = unwrap(result);
    const ids = [];
    if (r?.rest_id) ids.push(String(r.rest_id));
    const rt = unwrap(r?.legacy?.retweeted_status_result?.result ?? r?.retweeted_status_result?.result);
    if (rt?.rest_id) ids.push(String(rt.rest_id));
    if (r?.legacy?.retweeted_status_id_str) ids.push(String(r.legacy.retweeted_status_id_str));
    return ids;
  }

  // ---------- Editing X's timeline data ----------
  const contentOf = (e) => e?.content || e?.item || {};
  const isCursor = (e) => {
    const c = contentOf(e);
    return /^cursor-/.test(e?.entryId || '') || c.entryType === 'TimelineTimelineCursor' || c.__typename === 'TimelineTimelineCursor' || !!c.cursorType;
  };
  function isPromoted(e) {
    const c = contentOf(e);
    if (/^promoted/.test(e?.entryId || '')) return true;
    if (c.itemContent?.promotedMetadata || c.promotedMetadata) return true;
    return Array.isArray(c.items) && c.items.some((i) => i?.item?.itemContent?.promotedMetadata);
  }
  function postsIn(e) {
    const c = contentOf(e);
    if (c.itemContent?.tweet_results?.result) return [c.itemContent.tweet_results.result];
    if (Array.isArray(c.items)) return c.items.map((i) => i?.item?.itemContent?.tweet_results?.result).filter(Boolean);
    return [];
  }

  // Returns { entries, kept }
  function filterEntries(entries, home, me) {
    const drop = new Set();
    let last = null; // the last filtered entry and why
    let kept = 0;
    for (const e of entries) {
      if (!e || isCursor(e)) continue;
      if (isPromoted(e)) { drop.add(e); stats.ads++; continue; }
      if (home && filtersOn()) {
        const posts = postsIn(e);
        if (posts.length) {
          // a conversation is judged by its last post, the one X is showing you
          const focal = postInfo(posts[posts.length - 1], me);
          const why = focal && whyHidden(focal);
          if (why) {
            drop.add(e);
            last = { e, why };
            stats.filtered++;
            for (const k of why) removedByKey[k]++;
            continue;
          }
        }
      }
      kept++;
    }
    // Everything on this page was filtered: keep one post as an invisible 1px line,
    // so X sees its timeline still growing
    if (home && kept === 0 && last) {
      drop.delete(last.e);
      stats.filtered--;
      for (const k of last.why) removedByKey[k]--;
      stats.placeholders++;
      for (const p of postsIn(last.e)) for (const id of idsOf(p)) placeholderIds.add(id);
      updatePlaceholderCss();
    }
    return { entries: drop.size ? entries.filter((e) => !drop.has(e)) : entries, kept };
  }

  // Timeline instructions sit a few levels down in X's responses
  function findInstructions(root) {
    const found = [];
    const stack = [[root, 0]];
    while (stack.length) {
      const [o, depth] = stack.pop();
      if (!o || typeof o !== 'object' || Array.isArray(o) || depth > 8) continue;
      if (Array.isArray(o.instructions)) { found.push(o.instructions); continue; }
      for (const k in o) { const v = o[k]; if (v && typeof v === 'object' && !Array.isArray(v)) stack.push([v, depth + 1]); }
    }
    return found;
  }

  // Returns { changed, kept, sawEntries }
  function filterJson(json, url) {
    const home = isHomeData(url);
    const me = home ? viewerId() : null;
    let changed = false;
    let kept = 0;
    let sawEntries = false;
    for (const instructions of findInstructions(json)) {
      for (const ins of instructions) {
        if (!ins || typeof ins !== 'object') continue;
        if (Array.isArray(ins.entries)) {
          sawEntries = true;
          const out = filterEntries(ins.entries, home, me);
          kept += out.kept;
          if (out.entries !== ins.entries) { ins.entries = out.entries; changed = true; }
        }
        if (Array.isArray(ins.moduleItems)) {
          const out = ins.moduleItems.filter((i) => !isPromoted(i));
          if (out.length !== ins.moduleItems.length) { stats.ads += ins.moduleItems.length - out.length; ins.moduleItems = out; changed = true; }
        }
      }
    }
    return { changed, kept, sawEntries };
  }

  // ---------- Paging: merge more pages into one when filters leave too little ----------
  function allEntries(json) {
    const out = [];
    for (const instructions of findInstructions(json)) {
      for (const ins of instructions) {
        if (Array.isArray(ins?.entries)) out.push(...ins.entries);
        if (ins?.entry) out.push(ins.entry);
      }
    }
    return out;
  }
  function findBottom(json) {
    let b = null;
    for (const e of allEntries(json)) if (contentOf(e).cursorType === 'Bottom') b = e;
    return b;
  }
  function addEntriesOf(json) {
    for (const instructions of findInstructions(json)) {
      for (const ins of instructions) {
        if (Array.isArray(ins?.entries) && (!ins.type || ins.type === 'TimelineAddEntries')) return ins;
      }
    }
    return null;
  }
  function mergeInto(base, extra) {
    const a = addEntriesOf(base);
    const b = addEntriesOf(extra);
    if (!a || !b) return false;
    const seen = new Set(a.entries.map((e) => e?.entryId));
    const posts = a.entries.filter((e) => !isCursor(e));
    const more = b.entries.filter((e) => !isCursor(e) && !seen.has(e?.entryId));
    let cursors = a.entries.filter(isCursor);
    const bottom = findBottom(extra);
    if (bottom) {
      cursors = cursors.filter((e) => contentOf(e).cursorType !== 'Bottom').concat([bottom]);
      // a bottom pointer X would otherwise take from a replace instruction in the first page
      for (const instructions of findInstructions(base)) {
        for (let i = instructions.length - 1; i >= 0; i--) {
          if (contentOf(instructions[i]?.entry).cursorType === 'Bottom') instructions.splice(i, 1);
        }
      }
    }
    a.entries = posts.concat(more, cursors);
    return true;
  }

  function noteHomePage(kept, sawEntries, json) {
    if (sawEntries) {
      stats.homePages++;
      load.lastKept = kept;
      if (kept >= THIN) load.streak = 0;
    }
    const fb = json && findBottom(json);
    if (fb && contentOf(fb).value) bottomGiven.add(contentOf(fb).value);
  }

  // Builds a function that makes X's own request again, optionally for a later page
  function makeDoFetch(method, url, headers, body) {
    let reqCursor = null;
    let canPage = false;
    try {
      if (method === 'GET') {
        const raw = new URL(url).searchParams.get('variables');
        if (raw) { reqCursor = JSON.parse(raw).cursor || null; canPage = true; }
      } else if (typeof body === 'string') {
        const j = JSON.parse(body);
        if (j && j.variables) { reqCursor = j.variables.cursor || null; canPage = true; }
      }
    } catch (e) { canPage = false; }

    const edit = (v, cursor) => {
      if (typeof v.count === 'number' && v.count < PAGE_SIZE) v.count = PAGE_SIZE;
      if (cursor) v.cursor = cursor;
      return v;
    };
    const build = (cursor) => {
      if (!canPage) return { u: url, b: body };
      if (method === 'GET') {
        const U = new URL(url);
        U.searchParams.set('variables', JSON.stringify(edit(JSON.parse(U.searchParams.get('variables')), cursor)));
        return { u: U.href, b: undefined };
      }
      const j = JSON.parse(body);
      j.variables = edit(j.variables, cursor);
      return { u: url, b: JSON.stringify(j) };
    };
    const doFetch = async (cursor) => {
      const { u, b } = build(cursor);
      const r = await pageFetch.call(window, u, {
        method, headers, credentials: 'include',
        body: method === 'GET' || method === 'HEAD' ? undefined : b,
      });
      const text = await r.text();
      return { ok: r.ok, status: r.status, statusText: r.statusText, headers: r.headers, text, url: r.url || u };
    };
    doFetch.canPage = canPage;
    doFetch.reqCursor = reqCursor;
    return doFetch;
  }

  // Fetches X's page, filters it, and adds later pages until enough posts are left.
  // Throws if the first request fails, so X's own request can go ahead instead.
  async function loadFiltered(doFetch, url) {
    const first = await doFetch(null);
    if (!first.ok) throw new Error('first request failed');
    noteFieldsFromText(first.text);
    const json = JSON.parse(first.text);
    const r0 = filterJson(json, url);
    let kept = r0.kept;
    // only when scrolling down (first load, or a "next page" pointer the mod handed X)
    const pageable = doFetch.canPage && (!doFetch.reqCursor || bottomGiven.has(doFetch.reqCursor));
    let extra = 0;
    while (pageable && !pagingBlocked && r0.sawEntries && kept < MIN_KEPT && extra < MAX_EXTRA) {
      const value = contentOf(findBottom(json)).value;
      if (!value) break;
      let next;
      try { next = await doFetch(value); } catch (e) { stats.pagingErrors++; break; }
      if (!next.ok) {
        stats.pagingErrors++;
        if (next.status !== 429) pagingBlocked = true; // X refused: stop for this session
        break;
      }
      noteFieldsFromText(next.text);
      let j2;
      try { j2 = JSON.parse(next.text); } catch (e) { break; }
      const r2 = filterJson(j2, url);
      if (!mergeInto(json, j2)) break;
      kept += r2.kept;
      extra++;
      stats.extraPages++;
    }
    noteHomePage(kept, r0.sawEntries, json);
    refreshInfo();
    return { ...first, json, text: JSON.stringify(json) };
  }

  // ---------- Hooking X's requests ----------
  function processText(raw, url) {
    if (typeof raw !== 'string' || raw.indexOf('"instructions"') === -1) return raw;
    noteFieldsFromText(raw);
    let json;
    try { json = JSON.parse(raw); } catch (e) { return raw; }
    try {
      const r = filterJson(json, url);
      if (isHomeData(url)) noteHomePage(r.kept, r.sawEntries, json);
      refreshInfo();
      return r.changed ? JSON.stringify(json) : raw;
    } catch (e) { return raw; }
  }

  function processJson(json, url) {
    try {
      noteFieldsFromText(JSON.stringify(json));
      const r = filterJson(json, url);
      if (isHomeData(url)) noteHomePage(r.kept, r.sawEntries, json);
      refreshInfo();
    } catch (e) {}
    return json;
  }

  // XMLHttpRequest
  const proto = XMLHttpRequest.prototype;
  const textGet = Object.getOwnPropertyDescriptor(proto, 'responseText')?.get;
  const respGet = Object.getOwnPropertyDescriptor(proto, 'response')?.get;
  const xhrOpen = proto.open;
  const xhrSend = proto.send;
  const xhrSetHeader = proto.setRequestHeader;
  const xhrAbort = proto.abort;
  const reqInfo = new WeakMap();   // xhr -> { method, url, headers }
  const pending = new WeakMap();   // xhr -> { aborted, done } while the mod does the loading

  proto.open = function (method, url) {
    const u = String(url || '');
    if (isApi(u)) {
      const xhr = this;
      reqInfo.set(xhr, { method: String(method || 'GET').toUpperCase(), url: u, headers: [] });
      if (isHomeData(u)) {
        load.inflight++;
        xhr.addEventListener('loadend', () => {
          load.inflight = Math.max(0, load.inflight - 1);
          load.lastResponse = performance.now();
        }, { once: true });
      }
      if (textGet && respGet) {
        // X reads the edited body through responseText / response
        let done = null;
        const body = () => {
          if (xhr.readyState !== 4) return null;
          if (done) return done;
          done = {};
          try {
            const t = xhr.responseType;
            if (t === '' || t === 'text') done.text = processText(textGet.call(xhr), u);
            else if (t === 'json') {
              const j = respGet.call(xhr);
              if (j && typeof j === 'object') done.json = processJson(j, u);
            }
          } catch (e) {}
          return done;
        };
        Object.defineProperty(xhr, 'responseText', {
          configurable: true,
          get() { const b = body(); return b && 'text' in b ? b.text : textGet.call(xhr); },
        });
        Object.defineProperty(xhr, 'response', {
          configurable: true,
          get() {
            const b = body();
            if (b && 'text' in b) return b.text;
            if (b && 'json' in b) return b.json;
            return respGet.call(xhr);
          },
        });
      }
    } else {
      reqInfo.delete(this);
    }
    return xhrOpen.apply(this, arguments);
  };

  proto.setRequestHeader = function (name, value) {
    const info = reqInfo.get(this);
    if (info) info.headers.push([name, value]);
    return xhrSetHeader.apply(this, arguments);
  };

  function finishXhr(xhr, res) {
    const t = xhr.responseType;
    const def = (k, v) => Object.defineProperty(xhr, k, { configurable: true, get: () => v });
    def('readyState', 4);
    def('status', res.status);
    def('statusText', res.statusText || '');
    def('responseURL', res.url || '');
    def('responseText', t === '' || t === 'text' ? res.text : '');
    def('response', t === 'json' ? res.json : res.text);
    const h = res.headers;
    xhr.getResponseHeader = (n) => h.get(n);
    xhr.getAllResponseHeaders = () => { let s = ''; h.forEach((v, k) => { s += `${k}: ${v}\r\n`; }); return s; };
    xhr.dispatchEvent(new Event('readystatechange'));
    xhr.dispatchEvent(new ProgressEvent('load'));
    xhr.dispatchEvent(new ProgressEvent('loadend'));
  }

  proto.send = function (body) {
    const info = reqInfo.get(this);
    if (!info || !isHomeData(info.url) || !filtersOn()) return xhrSend.apply(this, arguments);
    // The mod loads this Home page itself (adding pages if needed) and hands X the result
    const xhr = this;
    const s = { aborted: false, done: false };
    pending.set(xhr, s);
    let abs = info.url;
    try { abs = new URL(info.url, location.href).href; } catch (e) {}
    xhr.dispatchEvent(new ProgressEvent('loadstart'));
    loadFiltered(makeDoFetch(info.method, abs, info.headers, body), info.url)
      .then((res) => {
        if (s.aborted) return;
        s.done = true;
        pending.delete(xhr);
        finishXhr(xhr, res);
      })
      .catch(() => {
        if (s.aborted) return;
        s.done = true;
        pending.delete(xhr);
        try { xhrSend.call(xhr, body); } catch (e) {} // let X's own request go ahead
      });
  };

  proto.abort = function () {
    const s = pending.get(this);
    if (s && !s.done) {
      s.aborted = true;
      pending.delete(this);
      try { xhrAbort.call(this); } catch (e) {}
      this.dispatchEvent(new ProgressEvent('abort'));
      this.dispatchEvent(new ProgressEvent('loadend'));
      return;
    }
    return xhrAbort.apply(this, arguments);
  };

  // fetch
  const pageFetch = window.fetch;
  function genericFetch(input, args, self) {
    const p = pageFetch.apply(self, args);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url || '');
    const homeReq = isHomeData(url);
    if (homeReq) load.inflight++;
    const finish = () => {
      if (!homeReq) return;
      load.inflight = Math.max(0, load.inflight - 1);
      load.lastResponse = performance.now();
    };
    return p.then(async (r) => {
      try {
        if (!r.ok) return r;
        const raw = await r.clone().text();
        const out = processText(raw, url);
        if (out === raw) return r;
        const edited = new Response(out, { status: r.status, statusText: r.statusText, headers: r.headers });
        try { Object.defineProperty(edited, 'url', { value: r.url }); } catch (e) {}
        return edited;
      } catch (e) {
        return r;
      } finally {
        finish();
      }
    }, (err) => { finish(); throw err; });
  }

  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url || '');
    if (!isApi(url)) return pageFetch.apply(this, arguments);
    if (!isHomeData(url) || !filtersOn()) return genericFetch(input, arguments, this);
    const self = this;
    const args = arguments;
    return (async () => {
      load.inflight++;
      try {
        const req = input instanceof Request ? input : null;
        const method = String(init?.method || req?.method || 'GET').toUpperCase();
        const headers = [...new Headers(init?.headers || req?.headers || undefined)];
        let body = init?.body;
        if (body === undefined && req && method !== 'GET' && method !== 'HEAD') body = await req.clone().text();
        const abs = new URL(url, location.href).href;
        const res = await loadFiltered(makeDoFetch(method, abs, headers, body), url);
        const out = new Response(res.text, { status: res.status, statusText: res.statusText, headers: res.headers });
        try { Object.defineProperty(out, 'url', { value: res.url }); } catch (e) {}
        return out;
      } catch (e) {
        return genericFetch(input, args, self); // let X's own request go ahead
      } finally {
        load.inflight = Math.max(0, load.inflight - 1);
        load.lastResponse = performance.now();
      }
    })();
  };

  // ---------- On screen: placeholder posts become a 1px line ----------
  const placeholderIds = new Set();
  let placeholderStyle = null;
  function updatePlaceholderCss() {
    if (!placeholderStyle) placeholderStyle = document.createElement('style');
    const cells = [...placeholderIds].map((id) => `[data-testid=cellInnerDiv]:has(a[href$="/status/${id}"] time)`);
    placeholderStyle.textContent = cells.length
      ? `${cells.join(',')} { height: 1px !important; min-height: 1px !important; max-height: 1px !important; overflow: hidden !important; }\n` +
        `${cells.map((s) => `${s} > *`).join(',')} { visibility: hidden !important; }\n` +
        `${cells.map((s) => `html[data-trif-xf-nudge] ${s}`).join(',')} { height: 150vh !important; min-height: 150vh !important; max-height: none !important; }`
      : '';
    if (!placeholderStyle.isConnected && document.documentElement) (document.head || document.documentElement).append(placeholderStyle);
  }

  // ---------- Backup: nudge X to load when the last page still came back nearly empty ----------
  function nudge() {
    stats.nudges++;
    load.streak++;
    load.lastNudge = performance.now();
    const html = document.documentElement;
    html.setAttribute('data-trif-xf-nudge', '');
    window.dispatchEvent(new Event('scroll'));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      html.removeAttribute('data-trif-xf-nudge');
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('resize'));
    }));
    refreshInfo();
  }

  function watchdog() {
    if (!isHome(location.pathname) || !filtersOn() || document.hidden) return;
    if (load.inflight > 0 || load.lastKept >= THIN || load.streak >= MAX_STREAK) return;
    const now = performance.now();
    if (now - load.lastResponse < 800 || now - load.lastNudge < 1200) return;
    const se = document.scrollingElement || document.documentElement;
    const remaining = se.scrollHeight - (window.scrollY + window.innerHeight);
    if (remaining > window.innerHeight * 1.5) return;
    nudge();
  }

  let lastUserY = 0;
  window.addEventListener('scroll', (e) => {
    if (!e.isTrusted) return;
    if (Math.abs(window.scrollY - lastUserY) > 200) { lastUserY = window.scrollY; load.streak = 0; }
  }, { passive: true });

  // ---------- The panel: a card that rises from the lower left, just above the bar and its button ----------
  const CSS = `
#trif-xf {
  --trif-xf-bottom: calc(68px + env(safe-area-inset-bottom, 0px));
  --trif-xf-bg: #000; --trif-xf-fg: #e7e9ea; --trif-xf-muted: #71767b;
  --trif-xf-line: #2f3336; --trif-xf-chip: #16181c; --trif-xf-accent: #1d9bf0; --trif-xf-warn: #f4212e;
  position: fixed; left: 8px; bottom: var(--trif-xf-bottom); z-index: 2147483000;
  width: min(300px, calc(100vw - 16px));
  transform: translateY(12px); opacity: 0; visibility: hidden; pointer-events: none;
  transition: transform .2s cubic-bezier(.2,.8,.2,1), opacity .2s, visibility 0s linear .2s;
  font: 15px/1.3 TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--trif-xf-fg);
}
#trif-xf[hidden] { display: none; }
#trif-xf[data-open="true"] {
  transform: none; opacity: 1; visibility: visible; pointer-events: auto;
  transition: transform .2s cubic-bezier(.2,.8,.2,1), opacity .2s, visibility 0s;
}
#trif-xf[data-theme="light"] { --trif-xf-fg: #0f1419; --trif-xf-muted: #536471; --trif-xf-line: #eff3f4; --trif-xf-chip: #eff3f4; }
@media (prefers-reduced-motion: reduce) { #trif-xf, #trif-xf[data-open="true"] { transition: none; } }
/* While the panel is open, this invisible layer covers the rest of the page: a tap on it only closes the panel */
#trif-xf-backdrop {
  position: fixed; inset: 0; z-index: 2147482999;
  background-color: transparent; cursor: pointer;
  touch-action: none; -webkit-tap-highlight-color: transparent;
}
#trif-xf-backdrop[hidden] { display: none; }
#trif-xf .trif-xf-panel {
  box-sizing: border-box; width: 100%;
  max-height: calc(100vh - var(--trif-xf-bottom) - 70px);
  max-height: calc(100dvh - var(--trif-xf-bottom) - 70px);
  overflow-y: auto; overscroll-behavior: contain;
  background-color: var(--trif-xf-bg);
  border: 1px solid var(--trif-xf-line); border-radius: 16px;
  box-shadow: 0 8px 28px rgba(0,0,0,.45);
  padding: 2px 0 10px;
}
#trif-xf .trif-xf-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px 10px; font-size: 17px; font-weight: 800; }
#trif-xf .trif-xf-actions { display: flex; align-items: center; gap: 14px; }
#trif-xf .trif-xf-link { all: unset; cursor: pointer; color: var(--trif-xf-accent); font-size: 14px; font-weight: 600; }
#trif-xf .trif-xf-apply { all: unset; cursor: pointer; padding: 5px 12px; border-radius: 999px; background-color: var(--trif-xf-accent); color: #fff; font-size: 13px; font-weight: 700; }
#trif-xf .trif-xf-apply[hidden] { display: none; }
#trif-xf .trif-xf-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 16px; border-top: 1px solid var(--trif-xf-line); }
#trif-xf .trif-xf-name { display: flex; flex-direction: column; min-width: 0; }
#trif-xf .trif-xf-label { font-size: 14px; font-weight: 600; }
#trif-xf .trif-xf-sub { font-size: 11px; font-weight: 500; color: var(--trif-xf-muted); }
#trif-xf .trif-xf-sub:empty { display: none; }
#trif-xf .trif-xf-sub[data-warn="true"] { color: var(--trif-xf-warn); }
#trif-xf .trif-xf-seg { display: flex; flex: none; padding: 2px; border-radius: 999px; background-color: var(--trif-xf-chip); }
#trif-xf .trif-xf-seg button { all: unset; cursor: pointer; padding: 4px 9px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: var(--trif-xf-muted); }
#trif-xf .trif-xf-seg button[aria-checked="true"] { background-color: var(--trif-xf-fg); color: var(--trif-xf-bg); }
#trif-xf .trif-xf-seg button[aria-checked="true"][data-mode="hide"] { background-color: var(--trif-xf-warn); color: #fff; }
#trif-xf .trif-xf-seg button[aria-checked="true"][data-mode="only"] { background-color: var(--trif-xf-accent); color: #fff; }
#trif-xf button:focus-visible { outline: 2px solid var(--trif-xf-accent); outline-offset: 2px; }
#trif-xf .trif-xf-info { padding: 9px 16px 0; border-top: 1px solid var(--trif-xf-line); font-size: 12px; color: var(--trif-xf-muted); }
#trif-xf .trif-xf-info[data-warn="true"] { color: var(--trif-xf-warn); }
/* The button: in X's bottom bar, left of Home, sized like X's own (it takes the flex of Home's slot, so the
   bar shares its width among six), in the colour of X's icons; the count of filters on in a blue bubble,
   like X's own counts */
#trif-xf-nav { --trif-xf-accent: #1d9bf0; display: flex; align-items: stretch; justify-content: center; flex: 1 1 0; min-width: 0; align-self: stretch; }
#trif-xf-nav button {
  all: unset; box-sizing: border-box; cursor: pointer; position: relative;
  display: flex; align-items: center; justify-content: center; width: 100%; min-height: 44px;
  color: var(--trif-xf-icon, currentColor); -webkit-tap-highlight-color: transparent;
}
#trif-xf-nav svg { width: 26px; height: 26px; display: block; }
#trif-xf-nav .trif-xf-badge {
  position: absolute; top: 5px; left: calc(50% + 5px);
  display: flex; align-items: center; justify-content: center;
  min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 8px;
  background-color: var(--trif-xf-accent); color: #fff;
  font: 800 10px/1 TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}
#trif-xf-nav .trif-xf-badge:empty { display: none; }
#trif-xf-nav button:focus-visible { outline: 2px solid var(--trif-xf-accent); outline-offset: -4px; border-radius: 8px; }
/* Home's tabs: a tick each, then the one Home opens on */
#trif-xf .trif-xf-views { padding: 8px 16px 10px; border-top: 1px solid var(--trif-xf-line); }
#trif-xf .trif-xf-vhead { font-size: 14px; font-weight: 800; margin: 2px 0 4px; }
#trif-xf .trif-xf-check { display: flex; align-items: center; gap: 10px; padding: 5px 0; font-size: 14px; font-weight: 600; cursor: pointer; -webkit-tap-highlight-color: transparent; }
#trif-xf .trif-xf-check input { width: 18px; height: 18px; margin: 0; flex: none; accent-color: var(--trif-xf-accent); cursor: pointer; }
#trif-xf .trif-xf-check span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#trif-xf .trif-xf-def { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; font-size: 14px; font-weight: 600; }
#trif-xf .trif-xf-def select { flex: 1 1 auto; min-width: 0; max-width: 170px; height: 30px; box-sizing: border-box; padding: 0 6px; border-radius: 8px;
  border: 1px solid var(--trif-xf-line); background-color: var(--trif-xf-chip); color: var(--trif-xf-fg); font: 600 13px/1 TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
#trif-xf .trif-xf-vnote { margin-top: 6px; font-size: 11px; font-weight: 500; color: var(--trif-xf-muted); }
/* (an unticked tab, out of Home's tab bar; X's menu hidden while the mod picks Recent or Popular for you) */
[data-trif-xf-tab-off] { display: none !important; }
html[data-trif-xf-busy] #layers { opacity: 0 !important; }
/* Home's tab bar (marked data-trif-xf-tabs, on Home only): the tabs left showing packed to the left, each as
   wide as its name, in the bar's order, instead of X stretching them to share the bar's width (which left a
   lone tab in the middle). Each tab's box is the role=presentation one holding it; their row is its parent. */
nav[data-trif-xf-tabs] [role="presentation"]:has([role="tab"]) { flex-grow: 0 !important; flex-shrink: 0 !important; flex-basis: auto !important; }
nav[data-trif-xf-tabs] :has(> [role="presentation"] [role="tab"]) { justify-content: flex-start !important; }
`;

  function el(tag, props = {}, kids = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    for (const c of kids) n.append(c);
    return n;
  }

  function funnelIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M3.5 5h17l-6.5 7.5v5.5l-4 2v-7.5z');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    return svg;
  }

  let root, info, applyBtn, styleEl, backdrop, navItem, navBtn, navBadge, viewsBox;
  let lastBg = '';
  const segs = {};
  const subs = {};

  function setText(node, text, warn) {
    if (node.textContent !== text) node.textContent = text;
    const w = String(!!warn);
    if (node.dataset.warn !== w) node.dataset.warn = w;
  }

  function refreshInfo() {
    if (!info || root.dataset.open !== 'true') return;
    const seenHome = stats.homePages > 0;
    for (const [key] of FILTERS) {
      let text = removedByKey[key] ? `removed ${removedByKey[key]}` : '';
      let warn = false;
      if (seenHome && key === 'nonmutual' && !fieldSeen.followedBy) { text = 'X isn’t sending this — can’t filter'; warn = true; }
      if (seenHome && key === 'unfollowed' && !fieldSeen.following) { text = 'X isn’t sending this — can’t filter'; warn = true; }
      setText(subs[key], text, warn);
    }
    let following = 0;
    let mutual = 0;
    for (const a of accounts.values()) { if (a.following) following++; if (a.mutual) mutual++; }
    const text =
      `This session: ${stats.filtered} posts filtered, ${stats.ads} ads removed` +
      (stats.extraPages ? `, ${stats.extraPages} extra pages fetched to fill gaps` : '') +
      (stats.placeholders ? `, ${stats.placeholders} empty pages kept loading` : '') +
      (stats.nudges ? `, nudged X ${stats.nudges}×` : '') +
      (pagingBlocked ? ' · X refused extra pages, so they’re off for this session' : '') +
      (load.streak >= MAX_STREAK ? ' · paused: too many empty pages in a row, scroll to resume' : '') +
      ` · ${accounts.size} accounts: ${following} you follow, ${mutual} mutual` +
      (applyBtn.hidden ? '' : ' · tap Apply to refilter what’s already loaded');
    setText(info, text, pagingBlocked);
  }

  function toggle(open = root.dataset.open !== 'true') {
    if (root.dataset.open !== String(open)) root.dataset.open = String(open);
    navBtn.setAttribute('aria-expanded', String(open));
    if (backdrop.hidden !== !open) backdrop.hidden = !open;
    if (open) refreshInfo();
  }

  function paint() {
    for (const [key] of FILTERS) {
      for (const b of segs[key].children) b.setAttribute('aria-checked', String(b.dataset.mode === state[key]));
    }
    const n = FILTERS.filter(([k]) => state[k] !== 'show').length;
    navBadge.textContent = n ? String(n) : '';
    navItem.dataset.active = String(n > 0);
    navBtn.setAttribute('aria-label', n ? `Timeline filters, ${n} on` : 'Timeline filters');
    applyBtn.hidden = JSON.stringify(state) === loadedState;
    refreshInfo();
  }

  function set(key, mode) { state[key] = mode; save(); paint(); }
  function reset() { for (const [k] of FILTERS) state[k] = 'show'; save(); paint(); }

  function theme() {
    const bg = getComputedStyle(document.body).backgroundColor;
    if (bg === lastBg) return;
    const m = bg.match(/[\d.]+/g);
    if (!m || (m.length > 3 && +m[3] === 0)) return;
    lastBg = bg;
    root.style.setProperty('--trif-xf-bg', bg);
    const t = (+m[0] * 299 + +m[1] * 587 + +m[2] * 114) / 1000 > 140 ? 'light' : 'dark';
    if (root.dataset.theme !== t) root.dataset.theme = t;
  }

  function buildUI() {
    styleEl = el('style', { id: 'trif-xf-style', text: CSS });
    // the button in X's bottom bar
    navBadge = el('span', { class: 'trif-xf-badge', 'aria-hidden': 'true' });
    navBtn = el('button', {
      type: 'button', title: 'Timeline filters', 'aria-label': 'Timeline filters',
      'aria-expanded': 'false', 'aria-controls': 'trif-xf-panel',
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); toggle(); },
    }, [funnelIcon(), navBadge]);
    navItem = el('div', { id: 'trif-xf-nav' }, [navBtn]);

    const rows = FILTERS.map(([key, label]) => {
      const seg = el('div', { class: 'trif-xf-seg', role: 'radiogroup', 'aria-label': label },
        MODES.map(([mode, name]) => el('button', {
          type: 'button', role: 'radio', 'data-mode': mode, text: name,
          onclick: () => set(key, mode),
        })));
      segs[key] = seg;
      subs[key] = el('span', { class: 'trif-xf-sub' });
      return el('div', { class: 'trif-xf-row' }, [
        el('span', { class: 'trif-xf-name' }, [el('span', { class: 'trif-xf-label', text: label }), subs[key]]),
        seg,
      ]);
    });

    viewsBox = el('div', { class: 'trif-xf-views' });
    paintViews();

    applyBtn = el('button', { type: 'button', class: 'trif-xf-apply', text: 'Apply', title: 'Reload Home with these filters', onclick: () => location.reload() });
    info = el('div', { class: 'trif-xf-info' });
    const panel = el('div', { id: 'trif-xf-panel', class: 'trif-xf-panel', role: 'dialog', 'aria-label': 'Timeline filters' }, [
      el('div', { class: 'trif-xf-head' }, [
        el('span', { text: 'Filters' }),
        el('span', { class: 'trif-xf-actions' }, [
          el('button', { type: 'button', class: 'trif-xf-link', text: 'Reset', onclick: reset }),
          applyBtn,
        ]),
      ]),
      ...rows,
      viewsBox,
      info,
    ]);

    // (hidden until X's bottom bar is there for its button)
    root = el('div', { id: 'trif-xf', 'data-open': 'false', 'data-theme': 'dark' }, [panel]);
    root.hidden = true;

    // Taps outside the open panel land on this layer instead of on X.
    // It closes the panel as soon as the finger (or mouse button) lifts, and cancels the click
    // that would follow, so nothing underneath gets tapped.
    backdrop = el('div', { id: 'trif-xf-backdrop', hidden: '', 'aria-hidden': 'true' });
    const close = (e) => { e.stopPropagation(); toggle(false); };
    const block = (e) => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); };
    backdrop.addEventListener('pointerup', close);
    backdrop.addEventListener('pointerdown', (e) => e.stopPropagation());
    backdrop.addEventListener('pointercancel', close);
    for (const type of ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'wheel', 'contextmenu']) {
      backdrop.addEventListener(type, block, { passive: false });
    }
    // Fallbacks in case a browser doesn't send pointer events
    backdrop.addEventListener('touchend', close);
    backdrop.addEventListener('click', close);

    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.dataset.open === 'true') toggle(false); });
    paint();
  }

  // ---------- Home's tabs: which show, and which one Home opens on ----------
  // In the panel: a tick for each view (ticked: its tab stays in Home's tab bar), and "Opens on", from the
  // ticked ones. The views are read from Home's tab bar as X draws it: a tab that appears is added at once;
  // one that's gone is dropped once the bar has stayed the same for a few seconds (X fills the bar in as it
  // loads, so a tab missing for a moment isn't gone). Your ticks and "Opens on" are kept by name, so a tab
  // that comes back is as you left it. Following is one tab in X's bar, with its sorts in its own menu: it
  // shows while any of them is ticked; with only one ticked, the mod picks that one each time you come to
  // Following (with more, X's menu is yours, as always).
  function setView(k, on) {
    views.off = views.off.filter((x) => x !== k);
    if (!on) views.off.push(k);
    if (!on && views.def === k) views.def = '';
    saveViews();
    paintViews();
    try { viewsTick(); } catch (e) {}
  }

  function paintViews() {
    if (!viewsBox) return;
    const list = viewList();
    const checks = list.map(([k, label]) => {
      const cb = el('input', { type: 'checkbox', 'aria-label': label });
      cb.checked = viewOn(k);
      cb.addEventListener('change', () => setView(k, cb.checked));
      return el('label', { class: 'trif-xf-check' }, [cb, el('span', { text: label, title: label })]);
    });
    const ticked = list.filter(([k]) => viewOn(k));
    const sel = el('select', { 'aria-label': 'View Home opens on' }, [
      el('option', { value: '', text: 'Last used' }),
      ...ticked.map(([k, label]) => el('option', { value: k, text: label })),
    ]);
    sel.value = ticked.some(([k]) => k === views.def) ? views.def : '';
    sel.addEventListener('change', () => { views.def = sel.value; saveViews(); });
    const kids = [el('div', { class: 'trif-xf-vhead', text: 'Home tabs' }), ...checks, el('label', { class: 'trif-xf-def' }, [el('span', { text: 'Opens on' }), sel])];
    if (!views.tabs.length) kids.push(el('div', { class: 'trif-xf-vnote', text: 'All of Home’s tabs (your pinned lists too) show up here once you’ve been on Home.' }));
    viewsBox.replaceChildren(...kids);
  }

  const tabLabel = (t) => (t.textContent || '').replace(/\s+/g, ' ').trim();
  const tabShown = (label) => (isFollowing(label) ? views.sorts.some((s) => viewOn(`following:${s}`)) : viewOn(`tab:${label}`));
  const keyTab = (key) => (key.startsWith('following:') ? 'Following' : key.slice(4)); // (the tab a view is on)
  // X can keep more than one copy of Home's tab bar on the page, as it does with its bottom bar: posting, or
  // coming back to Home, draws a new bar and keeps the old one, collapsed. Every copy gets the unticked tabs
  // hidden; the one on screen (the last with any height; else the last there is) is the one read and pressed.
  const tabNavs = () => [...document.querySelectorAll('nav[role="navigation"]')].filter((n) => n.querySelector('[role="tab"]'));
  const tabsOf = (nav) => (nav ? [...nav.querySelectorAll('[role="tab"]')].filter((t) => tabLabel(t)) : []);
  const homeNav = () => {
    const navs = tabNavs();
    let best = null;
    for (const n of navs) if (n.getBoundingClientRect().height > 0) best = n;
    return best || navs[navs.length - 1] || null;
  };
  const homeTabs = () => tabsOf(homeNav());
  const findTab = (label) => homeTabs().find((t) => (isFollowing(label) ? isFollowing(tabLabel(t)) : tabLabel(t) === label));
  // On Home: every copy of the tab bar marked (data-trif-xf-tabs: its tabs packed to the left, see the CSS),
  // and the unticked tabs out of it. Anywhere else, nothing is marked (X may reuse the same elements for
  // another page's tabs, a profile's say). A tab's box is its role=presentation one, only ever one inside the
  // bar itself.
  function hideTabs() {
    if (!isHome(location.pathname)) {
      for (const w of document.querySelectorAll('[data-trif-xf-tab-off], [data-trif-xf-tabs]')) {
        w.removeAttribute('data-trif-xf-tab-off');
        w.removeAttribute('data-trif-xf-tabs');
      }
      return;
    }
    for (const nav of tabNavs()) {
      if (!nav.hasAttribute('data-trif-xf-tabs')) nav.setAttribute('data-trif-xf-tabs', '');
      for (const t of tabsOf(nav)) {
        const p = t.closest('[role="presentation"]');
        const wrap = p && nav.contains(p) ? p : t;
        const off = !tabShown(tabLabel(t));
        if (wrap.hasAttribute('data-trif-xf-tab-off') !== off) wrap.toggleAttribute('data-trif-xf-tab-off', off);
      }
    }
  }
  // (a menu item's name: its first line, without the explanation X may put under it)
  const itemName = (m) => ((m.querySelector('span') || m).textContent || '').replace(/\s+/g, ' ').trim();
  const menuItems = () => [...document.querySelectorAll('#layers [role="menuitem"], #layers [role="menuitemradio"], #layers [role="option"]')];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(50);
    }
    return null;
  }

  // Following's sorts, read from its menu whenever it opens (yours or the mod's): a tap on Following while
  // it's the tab on screen
  let sortWatch = 0;
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element && e.target.closest('[role="tab"]');
    if (t && isFollowing(tabLabel(t)) && t.getAttribute('aria-selected') === 'true') sortWatch = Date.now() + 2500;
  }, true);
  function learnSorts() {
    if (Date.now() > sortWatch) return;
    const names = [...new Set(menuItems().map(itemName).filter((n) => n && n.length <= 40))];
    if (!names.length || names.length > 8) return;
    sortWatch = 0;
    if (JSON.stringify(names) === JSON.stringify(views.sorts)) return;
    views.sorts = names;
    saveViews();
    paintViews();
  }

  let vBusy = false;
  let defaultDone = false; // (Home opens on your view once per page load; after that, the tabs are yours)
  let prevSel = null;
  let lastTabClick = 0;
  let barSig = '';
  let barSince = 0;
  const SETTLE = 4000; // (how long the bar stays the same before a tab missing from it counts as gone)

  // Following's own menu: a tap on the Following tab while it's on opens it; the mod picks the sort
  async function sortTo(sort) {
    const html = document.documentElement;
    html.setAttribute('data-trif-xf-busy', '');
    try {
      const tabNow = findTab('Following');
      if (!tabNow) return;
      tabNow.click();
      const item = await waitFor(() => { learnSorts(); return menuItems().find((m) => itemName(m).toLowerCase() === sort.toLowerCase()); }, 1500);
      if (item) item.click();
      else (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    } finally {
      await sleep(300);
      html.removeAttribute('data-trif-xf-busy');
    }
  }

  // To a view: its tab (tapped even while hidden), then the sort, for Following
  async function goView(key) {
    vBusy = true;
    lastTabClick = Date.now();
    try {
      const label = keyTab(key);
      const tabNow = findTab(label);
      if (!tabNow) return;
      if (tabNow.getAttribute('aria-selected') !== 'true') {
        tabNow.click();
        const on = await waitFor(() => { const t = findTab(label); return t && t.getAttribute('aria-selected') === 'true'; }, 2500);
        if (!on) return;
      }
      if (key.startsWith('following:')) await sortTo(key.slice(10));
      prevSel = label;
    } finally {
      vBusy = false;
    }
  }

  function viewsTick() {
    learnSorts();
    hideTabs();
    if (!isHome(location.pathname)) { prevSel = null; barSig = ''; return; }
    if (vBusy) return;
    const tabs = homeTabs();
    if (!tabs.length) return;
    // what the bar offers now: new tabs added at once, missing ones dropped once it's settled
    const labels = [...new Set(tabs.map(tabLabel))];
    const sig = labels.join('\n');
    const now = Date.now();
    if (sig !== barSig) { barSig = sig; barSince = now; }
    const settled = now - barSince >= SETTLE;
    const next = settled ? labels : [...labels, ...views.tabs.filter((l) => !labels.includes(l))];
    if (next.join('\n') !== views.tabs.join('\n')) { views.tabs = next; saveViews(); paintViews(); }
    // the rest waits for the bar to have been the same for a moment (X fills it in as Home loads)
    if (now - barSince < 1500) return;
    const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
    const selLabel = sel ? tabLabel(sel) : null;
    const offered = viewList().filter(([k]) => viewOn(k) && labels.some((l) => (isFollowing(l) ? k.startsWith('following:') : k === `tab:${l}`)));
    const def = offered.some(([k]) => k === views.def) ? views.def : '';
    // the page's first look at Home: your view
    if (!defaultDone) {
      defaultDone = true;
      if (def) { goView(def); return; }
    }
    // on a tab you've unticked (X opened on it): your view, or the first ticked one there is
    if (selLabel && !tabShown(selLabel)) {
      const target = def || offered[0]?.[0];
      if (target && now - lastTabClick > 1500) goView(target);
      return;
    }
    // coming to Following with only one of its sorts ticked: that one
    if (selLabel && isFollowing(selLabel) && !(prevSel && isFollowing(prevSel))) {
      prevSel = selLabel;
      const on = views.sorts.filter((s) => viewOn(`following:${s}`));
      if (on.length === 1) {
        vBusy = true;
        sortTo(on[0]).finally(() => { vBusy = false; });
      }
      return;
    }
    prevSel = selLabel;
  }

  // ---------- The button in X's bottom bar, left of Home ----------
  // X can have more than one bottom bar on the page: opening the composer collapses the bar it had to zero
  // height and keeps it, and coming back draws a new one beside it. So the bar is the one that's on screen
  // now (the last with any height and a Home link), never just the first in the page; the button moves to
  // it whenever X swaps them. While no bar is on screen (composing), the button stays where it was.
  function findBar() {
    let best = null;
    for (const b of document.querySelectorAll('[data-testid=BottomBar]')) {
      if (b.getBoundingClientRect().height > 0 && b.querySelector('a[href="/home"]')) best = b;
    }
    return best;
  }
  // From Home's link up to its slot (the element that sits beside the other buttons' slots); the button goes
  // just before it, taking that slot's flex (so the six share the bar). Put back whenever X redraws its bar.
  // Returns the bar, or null while none is on screen.
  const OTHER = 'a[href="/explore"], a[href="/notifications"], a[href="/messages"], a[href^="/i/"]';
  function placeNav() {
    const bar = findBar();
    if (!bar) return null;
    const homeLink = bar.querySelector('a[href="/home"]');
    let cell = homeLink;
    while (cell.parentElement && cell.parentElement !== bar && !cell.parentElement.querySelector(OTHER)) cell = cell.parentElement;
    const row = cell.parentElement;
    if (!row) return null;
    if (navItem.parentElement !== row || navItem.nextElementSibling !== cell) row.insertBefore(navItem, cell);
    const cs = getComputedStyle(cell);
    if (navItem.style.flex !== cs.flex) navItem.style.flex = cs.flex;
    // (X's icon colour, from Home's icon: dark or light theme, or a skin's)
    const icon = getComputedStyle(homeLink.querySelector('svg') || homeLink).color;
    if (navItem.style.getPropertyValue('--trif-xf-icon') !== icon) navItem.style.setProperty('--trif-xf-icon', icon);
    return bar;
  }

  // Twice a second: the button in the bottom bar that's on screen, put back if the page drops it or draws a
  // new bar, the panel kept just above the bar, and a check for a stalled timeline
  function tick() {
    if (!styleEl.isConnected) (document.head || document.documentElement).append(styleEl);
    if (placeholderStyle && !placeholderStyle.isConnected) (document.head || document.documentElement).append(placeholderStyle);
    if (!backdrop.isConnected) document.body.append(backdrop);
    if (!root.isConnected) document.body.append(root);
    const bar = placeNav();
    if (bar) {
      if (root.hidden) root.hidden = false;
      const top = bar.getBoundingClientRect().top;
      const bottom = `${Math.max(0, Math.round(window.innerHeight - top)) + 8}px`;
      if (root.style.getPropertyValue('--trif-xf-bottom') !== bottom) root.style.setProperty('--trif-xf-bottom', bottom);
    } else if (!root.hidden && root.dataset.open !== 'true') {
      // no bar on screen (composing, X redrawing it, or a computer's layout): the closed panel waits for it;
      // an open one stays put
      root.hidden = true;
    }
    theme();
    watchdog();
    try { viewsTick(); } catch (e) {}
  }

  function start() {
    if (root) return;
    buildUI();
    tick();
    setInterval(tick, 500);
    // Unticked tabs hidden (and the bar's tabs packed left) the moment X draws or redraws a tab bar, not at
    // the next tick: at most once a frame, whatever X changes in the page
    let hideFrame = 0;
    new MutationObserver(() => {
      if (hideFrame) return;
      hideFrame = requestAnimationFrame(() => { hideFrame = 0; try { hideTabs(); } catch (e) {} });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.body) start();
  else {
    document.addEventListener('DOMContentLoaded', start, { once: true });
    const wait = setInterval(() => { if (document.body) { clearInterval(wait); start(); } }, 50);
  }
})();
