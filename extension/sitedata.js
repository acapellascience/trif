// site-data's rule (docs/POWERS.md): what a boxed mod's filter gives back for the site's data
// (trif.filterResponse, filterEmbedded, filterGlobal) may only take things out and move whole items, never change
// what a value is or where it sits (Tim, 2026-11-23): a value moved to another field or item changes what the
// page does with it.
//
// The result is matched against the site's data place by place:
// - a plain value (text, number, true, false, null) is the site's value at the same place; or, for text, an
//   address the site sent there with whole query parameters taken out (`shortened`, the caller's: B6);
// - an object: each field it keeps is the site's field of the same name, matched in turn; fields may go;
// - a list: each item is one of the site's items in that list, a different one each, in any order; items may go;
// - a whole item (an object or a list) may also come from elsewhere, intact, each of the site's used once: into a
//   list from anywhere in the data (flattening shelves into one list), or in place of a value from inside that
//   value (unwrapping a repost: the post it wraps, where the repost was).
// Nothing else moves: no value between fields or between items, within one item included.
// Untouched items match at once: each of the site's objects and lists has a fingerprint, worked out once, and an
// item with the same fingerprint is checked for being equal, not walked.
//
// Self-contained: the box's runtime (sandbox.js) is handed this function's source, and tests import it.

/**
 * Why `out` isn't what site-data allows for the site's `site` (a short sentence, for the mod's log), or null when
 * it is. `shortened(text, siteText)`: whether `text` is the site's address `siteText` with whole query parameters
 * taken out. Throws a TypeError past 100 levels deep (the caller keeps the site's data).
 */
export function siteDataMismatch(site, out, shortened = () => false) {
  const MAX_DEPTH = 100;
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  const whole = (v) => v !== null && typeof v === 'object';
  // (fingerprints: FNV-1a over each value's kind and its parts' fingerprints, fields in name order)
  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
  const prints = new WeakMap();
  const printOf = (v, depth = 0) => {
    if (!whole(v)) return `${kind(v)}:${typeof v === 'string' ? fnv(v) + v.length : String(v)}`;
    const had = prints.get(v);
    if (had) return had;
    if (depth > MAX_DEPTH) throw new TypeError('too deep');
    const p = Array.isArray(v)
      ? `a${fnv(v.map((x) => printOf(x, depth + 1)).join(','))}${v.length}`
      : `o${fnv(Object.keys(v).sort().map((k) => `${k.length}:${k}=${printOf(v[k], depth + 1)}`).join(','))}`;
    prints.set(v, p);
    return p;
  };
  const same = (a, b, depth = 0) => {
    if (depth > MAX_DEPTH) throw new TypeError('too deep');
    if (!whole(a) || !whole(b)) return a === b || (Number.isNaN(a) && Number.isNaN(b));
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => same(x, b[i], depth + 1));
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k], depth + 1));
  };
  // ---- the site's side, once: every object and list, by fingerprint, and what holds it
  const parent = new Map();
  const byPrint = new Map();
  const index = (v, up, depth) => {
    if (!whole(v)) return;
    if (depth > MAX_DEPTH) throw new TypeError('too deep');
    parent.set(v, up);
    const p = printOf(v, depth);
    if (!byPrint.has(p)) byPrint.set(p, []);
    byPrint.get(p).push(v);
    for (const k of Object.keys(v)) index(v[k], v, depth + 1);
  };
  index(site, null, 0);
  // ---- what of the site's has been used: each of its objects and lists once (a log, so a trial can be undone)
  const used = new Set();
  const log = [];
  const use = (n) => { used.add(n); log.push(n); };
  const undo = (to) => { while (log.length > to) used.delete(log.pop()); };
  const inside = (n, s) => { for (let p = parent.get(n); p; p = parent.get(p)) if (p === s) return true; return false; };
  // (the whole of `n`, and everything in it, used: a moved item can't also be matched in its old place)
  const useAll = (n) => {
    if (!whole(n)) return true;
    if (used.has(n)) return false;
    use(n);
    for (const k of Object.keys(n)) if (!useAll(n[k])) return false;
    return true;
  };
  // (an intact copy of one of the site's objects or lists that isn't used yet: inside `within` when given)
  const moved = (o, within) => {
    if (!whole(o)) return false;
    for (const n of byPrint.get(printOf(o)) || []) {
      if (used.has(n) || (within && !inside(n, within)) || !same(o, n)) continue;
      const at = log.length;
      if (useAll(n)) return true;
      undo(at);
    }
    return false;
  };
  const show = (v) => (typeof v === 'string' ? `"${v.slice(0, 40)}${v.length > 40 ? '…' : ''}"` : whole(v) ? (Array.isArray(v) ? 'a list' : 'an object') : String(v));
  const where = (path) => (path.length ? path.join('').replace(/^\./, '') : 'the top');
  const step = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k.slice(0, 40))}]`);
  const plainSame = (o, s) => (kind(o) === kind(s) && o === s) || (typeof o === 'string' && typeof s === 'string' && shortened(o, s));

  const match = (o, s, path, depth) => {
    if (depth > MAX_DEPTH) throw new TypeError('too deep');
    const ko = kind(o), ks = kind(s);
    if (!whole(o)) return plainSame(o, s) ? null : `${show(o)} at ${where(path)} isn't what the site sent there${whole(s) ? '' : ` (${show(s)})`}`;
    // (an untouched object or list: equal, and its parts unused)
    const at = log.length;
    if (ko === ks && !used.has(s) && printOf(o) === printOf(s) && same(o, s) && useAll(s)) return null;
    undo(at);
    let why = null;
    if (ko !== ks || used.has(s)) why = `${show(o)} at ${where(path)} isn't what the site sent there`;
    else if (ko === 'object') {
      use(s);
      for (const k of Object.keys(o)) {
        if (!Object.prototype.hasOwnProperty.call(s, k)) { why = `the field ${JSON.stringify(k.slice(0, 60))} at ${where(path)} isn't in what the site sent there`; break; }
        path.push(step(k));
        why = match(o[k], s[k], path, depth + 1);
        path.pop();
        if (why) break;
      }
    } else why = matchList(o, s, path, depth);
    if (!why) return null;
    undo(at);
    // (or a whole item from inside the site's value here, moved up intact: unwrapping)
    return whole(s) && moved(o, s) ? null : why;
  };

  const matchList = (o, s, path, depth) => {
    use(s);
    const taken = new Set();
    const done = new Array(o.length).fill(false);
    // (the site's items by fingerprint, plain ones by value: the quick look)
    const byP = new Map();
    s.forEach((x, j) => { const p = printOf(x); if (!byP.has(p)) byP.set(p, []); byP.get(p).push(j); });
    // first, the items the filter left as they were (or the same plain values), in the order the site sent them:
    // so one trimmed later can't take the site's item an untouched one is
    let cursor = 0;
    for (let i = 0; i < o.length; i++) {
      const x = o[i];
      const cands = byP.get(printOf(x)) || [];
      for (const j of [...cands.filter((c) => c >= cursor), ...cands.filter((c) => c < cursor)]) {
        if (taken.has(j)) continue;
        const at = log.length;
        if (!whole(x) ? plainSame(x, s[j]) : (!used.has(s[j]) && same(x, s[j]) && useAll(s[j]))) { taken.add(j); done[i] = true; cursor = j + 1; break; }
        undo(at);
      }
    }
    // then the rest: one of its items with something taken out (or a shortened address), else a whole item from
    // anywhere in the data, intact (flattening)
    cursor = 0;
    for (let i = 0; i < o.length; i++) {
      if (done[i]) continue;
      const x = o[i];
      let found = -1;
      for (let n = 0; n < s.length; n++) {
        const j = (cursor + n) % s.length;
        if (taken.has(j) || kind(s[j]) !== kind(x)) continue;
        if (!whole(x)) { if (plainSame(x, s[j])) { found = j; break; } continue; }
        if (used.has(s[j])) continue;
        const at = log.length;
        path.push(`[${i}]`);
        const why = match(x, s[j], path, depth + 1);
        path.pop();
        if (!why) { found = j; break; }
        undo(at);
      }
      if (found >= 0) { taken.add(found); cursor = found + 1; continue; }
      if (moved(x, null)) continue;
      return `${show(x)} at ${where(path)}[${i}] isn't one of the site's items there, nor a whole item it sent elsewhere`;
    }
    return null;
  };

  return match(out, site, [], 0);
}
