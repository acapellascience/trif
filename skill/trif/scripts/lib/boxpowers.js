// Made by skill/build.js from helper/lib/boxpowers.js (TRIF's own, as it is): don't edit here.
'use strict';
// Powers: the named exceptions a boxed mod can ask for (docs/POWERS.md). A boxed mod declares them in its
// header, `// @powers sound, read-drafts`; TRIF holds it until the user approves that set, and the sandbox
// (extension/sandbox.js) gives it those and nothing more. None of them sends anything the mod makes up:
// go-to and click go only where the header or the page's own links say, write-drafts changes only what the
// user is about to post, and write-drafts with a read power is a combination the hold names on its own.
//
// The approval is for the set, not the code: each power is allowed for the mod by its key (`power:<name>`,
// held.js allowed.json), so an update with the same powers runs without asking again, and one that adds a
// power waits for that one. The quiet powers (`soft`: sound, controls, mods, preload, embeds, media) read nothing
// beyond the page and act as nobody: they're listed on a hold, but don't make one on their own; a warned
// combination one of them makes still does (its own need), in the mod or in its site's mods together.

// The menu, in the order a hold lists them. `hold`: the fact a hold shows (after "it", like the classifier's
// facts: held.js, the panel, trif status); `site` in it is the mod's site. `built`: in this version.
const MENU = {
  'read-drafts': { hold: () => 'can read what you type on this site, but can\'t send it anywhere', built: true },
  keys: { hold: () => 'can see the keys you press (not in text fields), so it can have shortcuts', built: true },
  'site-data': { hold: (site) => `can see and filter what ${site} sends this page (posts, profiles), but can't send anything`, built: true },
  'page-data': { hold: (site) => `can read the data ${site} keeps behind what's on the page`, built: true },
  // (0.3: WIDEN.md class B)
  'site-storage': { hold: (site, args) => `can read and change what this site keeps under: ${storageWords(args)}`, built: true },
  'local-fonts': { hold: () => 'can see which fonts are installed on this computer (and this site could see that too)', built: true },
  'image-variants': { hold: (site, args) => `can load other sizes of pictures this page shows (from ${[...new Set((args || []).map((a) => a.split(' ')[0]))].join(', ')})`, built: true },
  sound: { hold: () => 'can play sounds', built: true, soft: true },
  controls: { hold: () => 'can add its own controls (sliders, pickers)', built: true, soft: true },
  mods: { hold: () => 'can talk to your other boxed mods on this page', built: true, soft: true },
  preload: { hold: () => 'can make this page load its pictures sooner', built: true, soft: true },
  media: { hold: () => 'can play and pause video and audio on this page', built: true, soft: true },
  'search-box': { hold: (site, args) => `adds a search box that searches ${args && args[0] ? hostOf(args[0].replace('{link}', 'l')) : site}${args && args[0] && args[0].includes('{link}') ? ' (in the place a link on the page names)' : ''}`, built: true, args: 'one' },
  'go-to': { hold: (site, args) => goToWords(site, args), built: true },
  embeds: { hold: (site, args) => `can play videos this page links to, inside the page (from ${(args || []).map((a) => a.split('/')[0].replace(/^www\./, '')).join(', ')})`, built: true, soft: true },
  // (0.3.x: data from another server, fetched by TRIF outside the page, from the header's addresses only:
  // extension/loadpower.js has the rules, background.js loadForMod applies them)
  load: { hold: (site, args) => `can load data from ${loadWords(args)}, without your cookies. It can't put what's on this page into them, only choose which of them it loads, and when`, built: true },
  'rewrite-requests': { hold: (site, args) => `changes what ${site} receives from this page: ${(args || []).map(rewriteWords).join('; ')}`, built: true },
  'block-events': { hold: (site, args) => `can keep this site from seeing some of what you do here (${blockWords(args)}), so the site doesn't react to it`, built: true },
  'page-events': { hold: (site, args) => `can send this page's own code these signals: ${(args || []).join(', ')}`, built: true },
  // (words in quotes: what the thing has to say, which TRIF checks at each click (extension/sandbox.js); without
  // quotes, the mod's own description of what the selector names)
  click: { hold: (site, args) => `can click these for you: ${(args || []).map((c) => { const i = c.search(/:\s/); const words = c.slice(0, i).trim(), sel = c.slice(i + 1).trim(); const q = /^["\u201c](.+)["\u201d]$/.exec(words); return q ? `only what says "${q[1]}" (${sel})` : `${words} (${sel})`; }).join(', ')}`, built: true },
  'write-drafts': { hold: () => 'can change what you type and paste on this site before you post it', built: true },
  'edit-uploads': { hold: () => 'can change pictures you attach on this site before you post them', built: true },
};
// (the words a hold says for some powers' header values)
const storageWords = (args) => (args || []).map((a) => { const [area, ...k] = a.split(':'); const key = k.join(':'); return area === 'cookie' ? `${key} (a cookie: only read)` : key; }).join(', ');
const rewriteWords = (rule) => {
  const [op, ...sets] = String(rule).split(' ');
  return `${sets.map((x) => {
    const i = x.indexOf('=');
    const v = x.slice(i + 1);
    const j = v.indexOf('→');
    return `${x.slice(0, i).split('.').pop()} set to ${j < 0 ? v : `${v.slice(j + 1)} in place of ${v.slice(0, j).split('|').join(' or ')}`}`;
  }).join(', ')} (in ${op} requests)`;
};
const BLOCK_WORDS = [[/^(mouse|pointer)(over|out|enter|leave|move)$/, 'the mouse moving over things'], [/^key/, 'keys'], [/^(click|dblclick|auxclick|contextmenu|mousedown|mouseup|pointerdown|pointerup)$/, 'clicks'],
  [/^(wheel|scroll)$/, 'scrolling'], [/^touch/, 'touches'], [/^(drag|drop)/, 'dragging']];
const blockWords = (args) => {
  const out = [];
  for (const a of args || []) {
    const m = /^([a-z]+)(?:\((.+)\))?$/.exec(a);
    if (!m) continue;
    const w = (BLOCK_WORDS.find(([re]) => re.test(m[1])) || [null, m[1]])[1] + (m[2] ? ` on ${m[2]}` : '');
    if (!out.includes(w)) out.push(w);
  }
  return out.join(', ');
};
const goToWords = (site, args) => {
  const list = (args || []).filter((a) => a !== 'reload');
  const reload = (args || []).includes('reload') ? 'can reload this page; it ' : '';
  return `${reload}${list.length ? `can take you to these pages on ${site}: ${list.map((p) => p.replace(/\[([^\]]+)\]/, (m, v) => `one of ${v.split('|').join(', ')}`)).join(', ')}, or to a link the page shows` : `can take you to a link a page on ${site} shows`}`;
};
// (the load power's addresses for people: each host, with its paths as the header writes them)
const loadWords = (args) => {
  const by = new Map();
  for (const a of args || []) {
    const m = /^https?:\/\/([^/?#]+)(\/[^?#]*)?/.exec(String(a));
    if (!m) continue;
    const host = m[1].toLowerCase().replace(/:\d+$/, '').replace(/^www\./, ''); // (the site, as people know it: no port)
    if (!by.has(host)) by.set(host, []);
    const p = m[2] || '/';
    if (!by.get(host).includes(p)) by.get(host).push(p);
  }
  return [...by].map(([h, ps]) => `${h} (${ps.join(', ')})`).join(', ') || 'the addresses its header lists';
};
const NAMES = Object.keys(MENU);

class PowersError extends Error {}

// ---- the header values of the 0.3 powers (WIDEN.md class B), each checked here and again by the sandbox
// (events a mod may keep from the site: never submit, leaving, visibility, focus or what a field takes in;
// a click-like one only on a selector, as the click power's)
const BLOCKABLE = /^(mouse(over|out|enter|leave|move|down|up)|pointer(over|out|enter|leave|move|down|up)|click|dblclick|auxclick|contextmenu|key(down|up|press)|wheel|scroll|touch(start|move|end)|drag(start|over|enter|leave|end)?|drop)$/;
const CLICKISH = /^(click|dblclick|auxclick|contextmenu|mousedown|mouseup|pointerdown|pointerup)$/;
function checkBlock(a) {
  const m = /^([a-z]+)(?:\(([^()\s,\\{};]{1,200})\))?$/.exec(a);
  if (!m || !BLOCKABLE.test(m[1])) throw new PowersError(`block-events: "${a}" isn't an event it may keep from the site (mouse, pointer, key, wheel, scroll, touch and drag events, and clicks on a selector; never submit, focus, input or leaving the page)`);
  if (CLICKISH.test(m[1]) && !m[2]) throw new PowersError(`block-events: ${m[1]} only on what it names: ${m[1]}(button.cancel)`);
  if (m[2] && /\[\s*(?:[\w*-]*\|)?value\b|:(?:-webkit-)?autofill\b/i.test(m[2])) throw new PowersError(`block-events: "${m[2]}" can't name the value attribute or :autofill`);
  return a;
}
// (a page's own event's name: with a - or a :, never a browser event's, TRIF's own, or a framework's that
// the page's code acts on by its name)
const FRAMEWORK_EVENTS = /^(htmx|hx|turbo|turbolinks|alpine|livewire|stimulus|phx|phoenix|react|vue|svelte|ng|ember)[:-]/i;
function checkEventName(n, what) {
  if (!/^[a-z][\w.]*[-:][\w.:-]*$/i.test(n) || n.length > 100) throw new PowersError(`${what}: "${n}" isn't a page's own event's name (one with a - or a : in it: no browser event has either)`);
  if (/^trif:/i.test(n)) throw new PowersError(`${what}: trif: events are TRIF's own`);
  if (what === 'page-events' && FRAMEWORK_EVENTS.test(n)) throw new PowersError(`page-events: "${n}" is named like a framework's own event (htmx:, turbo:, alpine:, …), which the page's code acts on`);
  return n;
}
// (a key of the site's storage: local:, session: or cookie:, the name literal or a prefix with * at the end;
// never everything, nor one named like a login)
// (the words where they stand as a word of the name: at its start or after a mark, as before. And
// sid, which plain words have in them (inside, aside), where it stands as a word of the name: at its start or
// after a mark, as a capital-S word (userSid), or in capitals (SAPISID). extension/sandbox.js has the same three
// patterns, for the real key a prefix takes in: tests/guards-box.test.js keeps them in step.)
const TOKENISH = /(^|[^a-z])(auth|token|session|sess|secret|passw|pwd|jwt|csrf|xsrf|credential|api[-_]?key|bearer|login|oauth)/i;
// (and where a name is written in one piece: the word capitalised after a small letter, accessToken, userSession,
// or in capitals, PHPSESSID, JSESSIONID. Not the letters anywhere: coauthor and assessment are plain words.)
const CAMELISH = /[a-z](Auth|Token|Session|Sess|Secret|Passw|Pwd|Jwt|JWT|Csrf|CSRF|Xsrf|XSRF|Credential|Api[-_]?[Kk]ey|API[-_]?[Kk]ey|Bearer|Login|OAuth|Oauth)|AUTH|TOKEN|SESS|SECRET|PASSW|PWD|JWT|CSRF|XSRF|CREDENTIAL|API[-_]?KEY|BEARER|LOGIN/;
const SIDISH = /(^|[^A-Za-z])[Ss][Ii][Dd]|[a-z]S[Ii][Dd](?![a-z])|SID/;
const loginNamed = (k) => TOKENISH.test(k) || CAMELISH.test(k) || SIDISH.test(k);
function checkStorageKey(a) {
  const m = /^(local|session|cookie):([\w.:$@!~+/-]{1,100}?)(\*)?$/.exec(a);
  if (!m) throw new PowersError(`site-storage: "${a}" isn't a key: local:name, session:name or cookie:name (a prefix may end with *)`);
  if (m[3] && m[2].length < 3) throw new PowersError(`site-storage: "${a}": a prefix is at least 3 characters before the *`);
  if (loginNamed(m[2])) throw new PowersError(`site-storage: "${m[2]}" is named like a login (token, session, auth…): a boxed mod doesn't get those`);
  return a;
}
// (a rewrite: the operation's name, then path=value. What a rule may write is as narrow as what it may name:
// the value is true, false, null or a number, which takes the place of one of its kind the request already
// has, or a word that only ever swaps one the header names for another (Top→Recent; several the same way:
// Top|Popular→Recent), so no text the mod's author chose rides in a field that holds the user's words. And
// TRIF's page side never adds a field: the names in a rule carry nothing to the site either.)
const REWRITE_WORD = /^[A-Za-z][\w-]{0,40}$/;
const REWRITE_LITERAL = /^(true|false|null|-?\d{1,15}(\.\d{1,10})?)$/;
/** A rewrite's value as TRIF keeps it ('Top|Popular→Recent' for a swap), or null when it isn't one. */
function rewriteValue(v) {
  if (REWRITE_LITERAL.test(v)) return v;
  // (→, or ->: a word has no >, so the arrow is where the > is)
  const i = v.includes('→') ? v.indexOf('→') : v.indexOf('>') > 0 && v[v.indexOf('>') - 1] === '-' ? v.indexOf('>') - 1 : -1;
  if (i < 0) return null;
  const from = v.slice(0, i).split('|');
  const to = v.slice(i + (v[i] === '→' ? 1 : 2));
  if (from.length > 8 || !from.every((w) => REWRITE_WORD.test(w)) || !REWRITE_WORD.test(to) || from.includes(to)) return null;
  return `${from.join('|')}→${to}`;
}
function checkRewrite(rest) {
  const [op, ...sets] = rest;
  if (!op || !/^[A-Za-z][\w]{0,60}$/.test(op) || !sets.length) throw new PowersError('rewrite-requests takes the request\'s name and what to set in it: @powers rewrite-requests HomeTimeline variables.enableRanking=false');
  const out = [];
  for (const x of sets) {
    const m = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*){0,7})=(.+)$/.exec(x);
    if (!m) throw new PowersError(`rewrite-requests: "${x}" isn't name.path=value`);
    // (a path names the request's own fields: never the names every object has, which lead to its prototype)
    if (/(^|\.)(__proto__|prototype|constructor)(\.|$)/.test(m[1])) throw new PowersError(`rewrite-requests: "${m[1]}" names __proto__, prototype or constructor, which aren't a request's own fields`);
    const v = rewriteValue(m[2]);
    if (v === null && REWRITE_WORD.test(m[2])) throw new PowersError(`rewrite-requests: "${m[2]}" is a word, so say which word it takes the place of: ${m[1]}=Top→${m[2]} (a rule only swaps a setting the request has for another, never writes new text)`);
    if (v === null) throw new PowersError(`rewrite-requests: "${m[2]}" isn't true, false, null, a number or one word swapped for another (Top→Recent): an address or other text could carry data`);
    out.push(`${m[1]}=${v}`);
  }
  return [op, ...out].join(' ');
}
// (other sizes of the page's pictures: the host, then each literal change, from→to (or from->to))
function checkVariant(rest) {
  const [host, ...changes] = rest;
  if (!host || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || !changes.length) throw new PowersError('image-variants takes the pictures\' host and the change: @powers image-variants pbs.twimg.com _normal.→_400x400.');
  const out = [host.toLowerCase()];
  for (const c of changes) {
    const m = /^([^\s→]+?)(?:→|->)([^\s→]*)$/.exec(c);
    if (!m || m[1].length > 60 || m[2].length > 60 || /\/\/|@|\\/.test(m[1] + m[2])) throw new PowersError(`image-variants: "${c}" isn't a change from→to (up to 60 characters each, no // or @)`);
    // (a change that can start at the path's first / must leave a / there: `/→.other.example/` would move the
    // picture to another host, pbs.twimg.com.other.example; the sandbox checks the address it makes too)
    if (m[1].startsWith('/') && !m[2].startsWith('/')) throw new PowersError(`image-variants: "${c}" could take the / that ends the host's name: a change that starts with / goes to one that starts with /`);
    out.push(`${m[1]}→${m[2]}`);
  }
  return out.join(' ');
}
// (where embedded videos come from: the players TRIF knows how to make an address for, from a link)
const EMBEDS = ['www.youtube.com/embed', 'www.youtube-nocookie.com/embed', 'player.vimeo.com/video'];
function checkEmbed(a) {
  if (!EMBEDS.includes(a)) throw new PowersError(`embeds: "${a}" isn't a player TRIF makes embeds for (${EMBEDS.join(', ')})`);
  return a;
}
// (site-data: the page's data globals, by name, filtered as they're set: never a browser name or a function's)
const BROWSER_NAMES = /^(window|self|top|parent|frames|document|location|history|navigator|fetch|XMLHttpRequest|WebSocket|eval|Function|Object|Array|JSON|Promise|setTimeout|setInterval|localStorage|sessionStorage|indexedDB|crypto|performance|console|alert|open|close|postMessage|chrome|browser|origin|name|status|opener|customElements|trustedTypes|caches|cookieStore|onload|onerror|onmessage|globalThis)$/;
function checkGlobal(n) {
  if (!/^[A-Za-z_$][\w$]{0,60}$/.test(n) || BROWSER_NAMES.test(n) || /^on/.test(n) || /^(webkit|moz|ms)/i.test(n)) throw new PowersError(`site-data: "${n}" isn't a data global TRIF filters (a name like ytInitialData; never a browser name)`);
  return n;
}
// (load: the addresses it may load, each checked as extension/loadpower.js parseLoadAddress checks it, which the
// background applies with its own copy; tests/loadpower.test.js keeps the two the same. https only, but for this
// computer; no #, no user name; a path segment or a query value is literal, [one|two], {1-50} or {a_key}: the value
// the server sent back under that key; at most 1024 forms an address, its ranges and lists multiplied and a
// parameter left out counting one more; and a header's addresses all local or all remote)
const LOAD_SLOT_NAME = /^[A-Za-z_][A-Za-z0-9_-]{0,40}$/;
const LOAD_WORD = /^[A-Za-z0-9_.-]{1,40}$/;
const LOAD_PATH = /^[A-Za-z0-9_.~!$'()=:@%-]{1,200}$/;
const LOAD_QUERY = /^[A-Za-z0-9_.~!$'()*:@-]{0,200}$/;
const loadLocal = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost') || h.endsWith('.test');
// (this computer or the network it's on, by its name: extension/loadpower.js localPlace)
function loadPlaceLocal(host) {
  let h = String(host || '').toLowerCase();
  try { h = new URL(`http://${h}/`).hostname; } catch { /* as written */ }
  if (loadLocal(h) || /\.(local|lan|internal|localdomain|home\.arpa)$/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}
const loadHostOf = (a) => /^https?:\/\/([A-Za-z0-9.-]+|\[::1\])/.exec(a)[1].toLowerCase();
const LOAD_CHOICES_MAX = 1024;
// (a slot's forms: 0 for the header's own text, else how many values it takes; one for a value the server sent)
function loadSlot(t, where) {
  let m = /^\{(\d{1,7})-(\d{1,7})\}$/.exec(t);
  if (m) {
    const min = Number(m[1]), max = Number(m[2]);
    if (min > max || max > 1000000 || max - min > 1000) throw new PowersError(`load: {${m[1]}-${m[2]}} in ${where} isn't a range TRIF takes (whole numbers up to 1000000, at most 1000 apart: a number the mod picks from a wide range could carry what it read)`);
    return max - min + 1;
  }
  m = /^\{([^{}]*)\}$/.exec(t);
  if (m) { if (!LOAD_SLOT_NAME.test(m[1])) throw new PowersError(`load: {${m[1]}} in ${where} isn't a key's name (letters, digits, _ and -) or a range ({1-50})`); return 1; }
  m = /^\[([^\]]*)\]$/.exec(t);
  if (m) {
    const vs = m[1].split('|');
    if (vs.length > 20 || !vs.every((v) => LOAD_WORD.test(v)) || new Set(vs).size !== vs.length) throw new PowersError(`load: [${m[1]}] in ${where} isn't a list of plain words ([top|latest]: up to 20, letters, digits, _ . -)`);
    return vs.length;
  }
  if (/[{}[\]|]/.test(t)) throw new PowersError(`load: "${t}" in ${where}: a value is the header's own text, [one|other], {1-50} or {a_key}, whole`);
  return 0;
}
function checkLoad(t) {
  if (t.length > 500) throw new PowersError('load: an address is at most 500 characters');
  const m = /^(https?):\/\/([A-Za-z0-9.-]+|\[::1\])(?::(\d{1,5}))?(\/[^?#\s]*)?(?:\?([^#\s]*))?$/.exec(t);
  if (!m) throw new PowersError(`load: "${t}" isn't an address TRIF takes: https://host/path, with a query of the header's own (no #, no user name or password, no spaces)`);
  const host = m[2].toLowerCase();
  if (host !== '[::1]' && (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(host) || (!host.includes('.') && host !== 'localhost'))) throw new PowersError(`load: "${m[2]}" isn't a host name`);
  if (m[1].toLowerCase() === 'http' && !loadLocal(host)) throw new PowersError(`load: ${host} needs https:// (plain http is only for this computer: localhost, 127.0.0.1, *.localhost, *.test)`);
  if (m[3] && (Number(m[3]) < 1 || Number(m[3]) > 65535)) throw new PowersError(`load: port ${m[3]} isn't a port`);
  const where = `${host}${m[4] || '/'}`;
  let forms = 1;
  (m[4] || '/').split('/').slice(1).forEach((s, i, all) => {
    if (s === '' && i === all.length - 1) return;
    if (s === '' || s === '.' || s === '..' || /^%2e/i.test(s)) throw new PowersError(`load: "${t}": the path has an empty, . or .. part`);
    const n = loadSlot(s, where);
    if (n) { forms *= n; return; }
    if (s.includes('*')) throw new PowersError(`load: "${s}" in ${t}: no wildcards; list each address, with [words], {1-50} or {a_key} for a part that changes`);
    if (!LOAD_PATH.test(s) || /%(?![0-9A-Fa-f]{2})/.test(s)) throw new PowersError(`load: "${s}" in the path of ${t} has characters TRIF doesn't take in an address's path`);
  });
  if (m[5]) {
    const names = [];
    for (const pair of m[5].split('&')) {
      const i = pair.indexOf('=');
      const name = i < 0 ? pair : pair.slice(0, i), value = i < 0 ? '' : pair.slice(i + 1);
      if (!/^[A-Za-z0-9_.-]{1,60}$/.test(name)) throw new PowersError(`load: "${name}" in ${t} isn't a parameter's name (letters, digits, _ . -)`);
      if (names.includes(name)) throw new PowersError(`load: ${name} is in ${t} twice`);
      names.push(name);
      const n = loadSlot(value, `${name}=`);
      forms *= (n || 1) + 1; // (a parameter may be left out: one form more)
      if (!n && !LOAD_QUERY.test(value)) throw new PowersError(`load: "${value}" (${name} in ${t}) has characters TRIF doesn't take in a fixed value (letters, digits and _ . ~ ! $ ' ( ) * : @ -)`);
    }
    if (names.length > 12) throw new PowersError(`load: ${t} names more than 12 parameters`);
  }
  if (forms > LOAD_CHOICES_MAX) throw new PowersError(`load: ${t.length > 120 ? `${t.slice(0, 117)}…` : t} can be written ${forms > 1e6 ? 'over a million' : forms} ways, and an address may have at most ${LOAD_CHOICES_MAX} (its ranges and lists multiplied, and each parameter may be left out: which one the mod picks could carry what it read). Narrow a range, or list fewer`);
  return t;
}

/**
 * `// @migrate localStorage rrRave.zoom` lines: what a boxed mod's free version kept in the site's storage,
 * brought into its own settings once (extension/sandbox.js), listed on the hold. Returns ["local:rrRave.zoom", …].
 */
function parseMigrate(values) {
  const out = [];
  for (const v of values || []) {
    const [area, ...keys] = String(v).trim().split(/\s+/);
    const a = { localStorage: 'local', sessionStorage: 'session', local: 'local', session: 'session' }[area];
    if (!a || !keys.length) throw new PowersError(`@migrate "${v}": say where and which keys: // @migrate localStorage my-key other-key`);
    for (const k of keys) { const key = checkStorageKey(`${a}:${k}`); if (key.endsWith('*')) throw new PowersError(`@migrate "${k}": a key by its whole name`); if (!out.includes(key)) out.push(key); }
  }
  return out;
}

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
// (a host is the mod's site, or one of its subdomains, or a host its @match lines name)
function sameSite(host, mod) {
  const site = String((mod && mod.site) || '').toLowerCase();
  const h = String(host).toLowerCase();
  if (site && site !== 'all-sites' && (h === site || h.endsWith(`.${site}`))) return true;
  return ((mod && mod.matches) || []).some((p) => { const m = /^[^:]+:\/\/([^/]+)\//.exec(String(p)); if (!m) return false; const ph = m[1].toLowerCase(); return ph === h || (ph.startsWith('*.') && (h === ph.slice(2) || h.endsWith(ph.slice(1)))); });
}

/**
 * The powers a header's `@powers` lines ask for: `values` are the lines' texts ("sound, search-box
 * https://www.amazon.ca/s?k={query}"). Returns the names, in the menu's order, and what some take after
 * their name (`args`: name -> [values]); throws a PowersError for a name not on the menu, one not built yet,
 * or one whose values don't check out. `mod` ({site, matches}) is for the checks that need its site.
 */
function parsePowersWithArgs(values, mod = {}) {
  const out = new Set();
  const args = {};
  for (const v of values || []) {
    for (const item of String(v).split(',')) {
      const [first, ...rest] = item.trim().split(/\s+/);
      const name = (first || '').toLowerCase();
      if (!name) continue;
      if (!MENU[name]) throw new PowersError(`"${name}" isn't a power (the powers: ${NAMES.join(', ')})`);
      if (!MENU[name].built) throw new PowersError(`the ${name} power isn't in this version of TRIF yet`);
      if (name === 'search-box') {
        const t = rest[0];
        if (!t || rest.length > 1) throw new PowersError('search-box takes the site\'s search address, with {query} where the words go: @powers search-box https://www.example.com/search?q={query}');
        let u;
        // ({link}: the path of a link the page shows, put there by TRIF: a place the site's own link names)
        if ((t.match(/\{link\}/g) || []).length > 1) throw new PowersError('search-box: one {link} at most');
        try { u = new URL(t.replace('{query}', 'q').replace('{link}', 'l')); } catch { throw new PowersError(`search-box: "${t}" isn't an address`); }
        if (!/^https?:$/.test(u.protocol) || !t.includes('{query}')) throw new PowersError(`search-box: "${t}" needs to be an http(s) address with {query} in it`);
        if (!sameSite(u.hostname, mod)) throw new PowersError(`search-box: ${u.hostname} isn't this mod's site: a search box searches the site it's on`);
        args[name] = [t];
      } else if (name === 'go-to') {
        // (literal pages of this site: a path, no query, no wildcard, since a path the mod built could carry data;
        // or `reload`; or a path with one query parameter whose values are listed: /?mods=[red|blue])
        for (const p of rest) {
          if (p === 'reload') continue;
          // (`//host/path` is an address on another site to the browser, not a path of this one)
          if (/^\/[/\\]/.test(p)) throw new PowersError(`go-to: "${p}" isn't a page of this site: a path starts with one /, and // names another site`);
          const q = /^(\/[\w\-./~%@!$&'()+;=]*)\?([\w-]{1,40})=\[([^\]]+)\]$/.exec(p);
          if (q) {
            if (q[1].includes('..')) throw new PowersError(`go-to: "${p}" isn't a page of this site`);
            for (const v of q[3].split('|')) if (!/^[\w-]{1,40}$/.test(v)) throw new PowersError(`go-to: "${v}" in ${p} isn't a plain word (letters, digits, - and _): a value can't be an address`);
            continue;
          }
          if (!/^\/[\w\-./~%@!$&'()+;=]*$/.test(p) || p.includes('..') || /[?#*]/.test(p)) throw new PowersError(`go-to: "${p}" isn't a page of this site: a path starting with /, with no query, # or *; or reload; or /path?name=[one|two]`);
        }
        args[name] = [...new Set([...(args[name] || []), ...rest])];
      } else if (name === 'block-events') args[name] = [...new Set([...(args[name] || []), ...rest.map(checkBlock)])];
      else if (name === 'page-events') args[name] = [...new Set([...(args[name] || []), ...rest.map((n) => checkEventName(n, 'page-events'))])];
      else if (name === 'site-storage') args[name] = [...new Set([...(args[name] || []), ...rest.map(checkStorageKey)])];
      else if (name === 'rewrite-requests') args[name] = [...(args[name] || []), checkRewrite(rest)];
      else if (name === 'image-variants') args[name] = [...(args[name] || []), checkVariant(rest)];
      else if (name === 'embeds') args[name] = [...new Set([...(args[name] || []), ...rest.map(checkEmbed)])];
      else if (name === 'load') {
        const all = [...(args[name] || []), ...rest.map(checkLoad)];
        if (new Set(all).size !== all.length) throw new PowersError('load: an address is listed twice');
        if (all.length > 10) throw new PowersError('load: at most 10 addresses');
        const local = all.find((a) => loadPlaceLocal(loadHostOf(a))), remote = all.find((a) => !loadPlaceLocal(loadHostOf(a)));
        if (local && remote) throw new PowersError(`load: ${loadHostOf(local)} is on this computer or your own network and ${loadHostOf(remote)} isn't: one mod loads from one kind of place or the other, not both`);
        args[name] = all;
      }
      else if (name === 'site-data') { if (rest.length) args[name] = [...new Set([...(args[name] || []), ...rest.map(checkGlobal)])]; }
      else if (rest.length) throw new PowersError(`the ${name} power takes nothing after its name`);
      if (['block-events', 'page-events', 'site-storage', 'embeds', 'load'].includes(name) && !(args[name] || []).length) throw new PowersError(`the ${name} power needs ${({ 'block-events': 'the events it keeps from the site: @powers block-events mouseover keydown click(button.cancel)', 'page-events': 'the signals it sends: @powers page-events my-app-reset', 'site-storage': 'the keys: @powers site-storage local:my-key session:other-key cookie:name', embeds: 'where its videos come from: @powers embeds www.youtube.com/embed', load: 'the addresses it loads: @powers load https://example.com/api/feed?page={1-50}' })[name]}`);
      out.add(name);
    }
  }
  return { names: NAMES.filter((n) => out.has(n)), args };
}

/**
 * `// @click words: selector` lines: what a mod with the click power may click, named in words the hold
 * shows, with the selector. Returns ["words: selector", …]; throws for one without words or with a selector
 * TRIF wouldn't take (escapes, the value attribute: as everywhere in the sandbox). The words are the
 * author's, inside TRIF's own sentence on the hold: without what hides or reorders text (mods.js unhidden),
 * and CLICK_WORDS_MAX characters of them.
 */
const CLICK_WORDS_MAX = 200;
function parseClicks(values) {
  const { unhidden } = require('./mods');
  return (values || []).map((v) => {
    const m = /^(.+?):\s+(.+)$/.exec(String(v).trim());
    if (m) m[1] = unhidden(m[1], CLICK_WORDS_MAX);
    if (!m || !m[1].trim() || !m[2].trim()) throw new PowersError(`@click "${v}": say what it is, then a colon and its selector: // @click the play button: button.play`);
    const sel = m[2].trim();
    if (sel.includes('\\') || /\[\s*(?:[\w*-]*\|)?value\b|:(?:-webkit-)?autofill\b|[{};]/i.test(sel) || sel.length > 500) throw new PowersError(`@click "${v}": that selector isn't one TRIF takes (no \\ escapes, value attribute, :autofill, braces or semicolons)`);
    return `${m[1].trim()}: ${sel}`;
  });
}

/**
 * `// @events trif-endscreen-switch, my-app:ready` lines: the page's own custom events a boxed mod listens
 * for (page.on(name, fn); extension/sandbox.js). Names with a - or a : in them (no browser event has either),
 * never TRIF's own (trif:…). Not a power: hearing a signal the page sends tells the mod nothing the page
 * couldn't put on the page.
 */
function parseEvents(values) {
  const out = [];
  for (const v of values || []) {
    for (const item of String(v).split(/[\s,]+/)) {
      const n = item.trim();
      if (!n) continue;
      if (!/^[a-z][\w.]*[-:][\w.:-]*$/i.test(n) || n.length > 100) throw new PowersError(`@events "${n}": a page's own event's name has a - or a : in it (no browser event has either)`);
      if (/^trif:/i.test(n)) throw new PowersError(`@events "${n}": trif: events are TRIF's own`);
      if (!out.includes(n)) out.push(n);
    }
  }
  return out;
}

// The combinations: helper/lib/combinations.js, every pair and triple, with the warnings a hold shows.
const combos = require('./combinations');
const READS = combos.READS;
function togetherNeeds(list, declared = list) {
  const warns = combos.warningsFor(list);
  const need = (key, fact) => ({ key, fact, power: 'together', soft: false, lines: [] });
  // (more than three powers: one general warning, for that exact set; its combinations are still needs, so
  // a version with fewer powers that the user allowed in this one doesn't ask again; counted by the powers
  // the header declares, @migrate not among them)
  if (declared.length > combos.MANY_OVER) return [need(`power:together:many:${combos.keyOf(list)}`, combos.MANY), ...warns.map((w) => need(w.key, ''))];
  return warns.map((w) => need(w.key, w.fact));
}
/**
 * A hold's lines, from its needs' keys and facts (aligned): "it <fact>", "together, it <fact>", or the
 * many-powers sentence; none for a need without a fact, and a sentence once (two reads with write-drafts
 * are two needs with one warning).
 */
// (what a mod adds to its site's boxed mods together, site:<site>:…, comes after the mod's own)
function factLines(needs, facts) {
  const seen = new Set();
  const own = [], site = [];
  (facts || []).forEach((f, i) => {
    const k = (needs || [])[i] || '';
    const l = factLine(k, f);
    if (l && !seen.has(l)) { seen.add(l); (/^site:/.test(String(k)) ? site : own).push(l); }
  });
  return own.concat(site);
}

/**
 * A need's words after the mod's name: "it <fact>", for a combination "together, it <fact>" (a site's union:
 * "it adds to what your <site> mods can do together", with the site's lists: siteLines); '' for none.
 */
function factLine(key, fact) {
  if (!fact) return '';
  const k = String(key);
  if (/^power:together:many:/.test(k)) return fact;
  if (/^site:/.test(k)) return `it ${fact}`;
  return /^power:together:/.test(k) ? `together, it ${fact}` : `it ${fact}`;
}
/**
 * A site's lists (sitecombos.js reach) for trif status, one line each, as the card has them: ["<site> mods can: …",
 * "they can see: …", "it could end up in: …", then the flag lines].
 */
function siteLines(r) {
  const items = (l) => l.map((x) => `${x.t}${x.new ? ' (new)' : ''}`).join(' · ');
  const label = { act: `${r.site} mods can:`, see: 'they can see:', go: 'it could end up in:' };
  return (r.order || ['act', 'see', 'go']).filter((k) => r[k].length).map((k) => `${label[k]} ${items(r[k])}`)
    .concat(r.flags.map((f) => `${f.t}${f.new ? ' (new)' : ''}`));
}
function parsePowers(values, mod) { return parsePowersWithArgs(values, mod).names; }

// The site a hold names: the mod's folder (x.com), or its sites in general.
function siteOf(mod) {
  const s = String(mod.site || String(mod.id || '').split('/')[0] || '');
  return !s || s === 'all-sites' ? 'the sites it runs on' : s;
}

/**
 * What a boxed mod's powers need allowing: [{key, fact, power, soft}] (held.js needsOf). A power's values
 * are part of its key (a search box's address), so changing them asks again.
 */
function powerNeeds(mod) {
  const site = siteOf(mod);
  const args = (mod && mod.powerArgs) || {};
  const list = Array.isArray(mod.powers) ? mod.powers : [];
  const out = list.filter((n) => MENU[n]).map((n) => ({
    key: `power:${n}${args[n] && args[n].length ? `:${[...args[n]].sort().join(' | ')}` : ''}`, fact: MENU[n].hold(site, args[n]), power: n, soft: !!MENU[n].soft, lines: [],
  }));
  // (@migrate: its old settings brought over from the site's storage once: a need of its own, by its keys)
  if (Array.isArray(args.migrate) && args.migrate.length) {
    out.push({ key: `power:migrate:${[...args.migrate].sort().join(' | ')}`, fact: `brings over its old settings from what this site keeps under: ${args.migrate.map((k) => k.replace(/^\w+:/, '')).join(', ')} (once)`, power: 'migrate', soft: false, lines: [] });
  }
  // the combinations: needs of their own (docs/POWERS.md "Combinations", docs/SAFE-MODS.md); @migrate reads
  // the site's storage, so for them it counts as site-storage (as the sandbox's page-wide rules count it)
  const together = Array.isArray(args.migrate) && args.migrate.length && !list.includes('site-storage') ? NAMES.filter((n) => list.includes(n) || n === 'site-storage') : list;
  return out.concat(togetherNeeds(together, list));
}

/**
 * A boxed mod's powers for the panel's row and code card: each power's words, and the combination warnings
 * as sentences (extension/modlevel.js). A power this version has no entry for has no words here.
 */
function powerInfo(mod) {
  const needs = powerNeeds(mod);
  const together = needs.filter((n) => n.power === 'together');
  return {
    facts: needs.filter((n) => n.power !== 'together').map((n) => ({ power: n.power, fact: n.fact })),
    warnings: factLines(together.map((n) => n.key), together.map((n) => n.fact)),
  };
}

/** Whether a need is a power that doesn't hold on its own (controls, mods). */
function isSoft(key) {
  const m = /^power:([\w-]+)(?::|$)/.exec(String(key)); // (with or without its header values: embeds' players)
  return !!(m && MENU[m[1]] && MENU[m[1]].soft);
}

module.exports = { siteLines, MENU, NAMES, PowersError, parsePowers, parsePowersWithArgs, parseClicks, parseEvents, parseMigrate, EMBEDS, BLOCKABLE, powerNeeds, powerInfo, isSoft, siteOf, sameSite, READS, factLine, factLines, checkLoad };
