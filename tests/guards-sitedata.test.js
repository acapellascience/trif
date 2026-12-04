'use strict';
// site-data's rule (Tim, 23 November): what a boxed mod's filter gives back for the site's data
// (trif.filterResponse, filterEmbedded, filterGlobal) may take things out, reorder a list's items and move whole
// items, and nothing else may change place (extension/sitedata.js). The data is shaped as the sites send it
// (tests/fixtures/site-data).

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { sandboxPage } = require('./sandbox-harness');

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'site-data', `${name}.json`), 'utf8'));
const copy = (v) => JSON.parse(JSON.stringify(v));
const S = () => import('../extension/sitedata.js');
// (B6 as the runtime has it, for a site's own address: the caller's; here, query parameters taken out of a path)
const shortened = (s, u) => typeof s === 'string' && typeof u === 'string' && u.includes('?') && s.length < u.length && s.split('?')[0] === u.split('?')[0]
  && (s.includes('?') ? s.split('?')[1].split('&') : []).every((p) => u.split('?')[1].split('&').includes(p));

test('a filter can\'t swap two ids, swap true and false across items, or move a value within an item', async () => {
  const { siteDataMismatch: check } = await S();
  const ig = fixture('instagram-feed');
  const edges = (d) => d.data.xdt_api__v1__feed__timeline__connection.edges;
  // two posts' ids swapped (a like on one goes to the other)
  let out = copy(ig);
  const [a, b] = [edges(out)[0].node.media, edges(out)[7].node.media];
  [a.pk, b.pk] = [b.pk, a.pk];
  assert.match(check(ig, out), /"3008" at data\.xdt_api__v1__feed__timeline__connection\.edges\[0\]|isn't one of the site's items/);
  // "following" true on one post, false on another: swapped
  out = copy(ig);
  const f = (i) => edges(out)[i].node.media.user.friendship_status;
  assert.deepStrictEqual([f(0).following, f(3).following], [true, false]);
  [f(0).following, f(3).following] = [false, true];
  assert.ok(check(ig, out));
  // within one item: its caption's text put where its code was
  out = copy(ig);
  const m = edges(out)[0].node.media;
  [m.code, m.caption.text] = [m.caption.text, m.code];
  assert.ok(check(ig, out));
  // (a number moved to another field of the same item: like_count into taken_at's place)
  out = copy(ig);
  edges(out)[2].node.media.taken_at = edges(out)[2].node.media.like_count;
  assert.ok(check(ig, out));
  // and one whole object put in a sibling field's place: not a move the rule allows (only into a list, or up from inside)
  out = copy(ig);
  const n0 = edges(out)[1].node;
  n0.ad = n0.explore_story; n0.explore_story = null;
  assert.ok(check(ig, out));
  // what the rule allows, on the same data: untouched, items taken out, reordered, fields taken out
  assert.strictEqual(check(ig, copy(ig)), null);
  out = copy(ig); out.data.xdt_api__v1__feed__timeline__connection.edges = edges(out).filter((e, i) => i % 2 === 0);
  assert.strictEqual(check(ig, out), null);
  out = copy(ig); edges(out).reverse();
  assert.strictEqual(check(ig, out), null);
  out = copy(ig); for (const e of edges(out)) { delete e.cursor; if (e.node.media) delete e.node.media.caption; }
  assert.strictEqual(check(ig, out), null);
});

test('the rule, place by place', async () => {
  const { siteDataMismatch: check } = await S();
  const ok = (site, out, why) => assert.strictEqual(check(site, out, shortened), null, why);
  const no = (site, out, re, why) => { const r = check(site, out, shortened); assert.ok(r, `${why}: allowed`); if (re) assert.match(r, re, why); };
  // plain values: the site's at the same place
  ok({ a: 1, b: 'x' }, { a: 1 }, 'a field taken out');
  no({ a: 1, b: 2 }, { a: 2, b: 1 }, /2 at a isn't what the site sent there/, 'two numbers swapped');
  no({ a: 'x' }, { a: 'y' }, /"y" at a/, 'a new text');
  no({ a: true }, { a: false }, null, 'true made false');
  no({ a: null }, { a: 0 }, null, 'null made 0');
  no({ a: 1 }, { b: 1 }, /the field "b" at the top isn't in what the site sent/, 'a field renamed');
  no({ a: { b: 1 } }, { a: 1 }, null, 'an object made a number');
  // lists: each item one of the site's in that list, each once, any order
  ok([1, 2, 3], [3, 1], 'plain items taken out and reordered');
  no([1, 2], [1, 1], /1 at the top\[1\]/, 'an item twice');
  ok([{ id: 1, x: 'a' }, { id: 2, x: 'b' }], [{ id: 2 }, { id: 1, x: 'a' }], 'items with fields taken out, reordered');
  no([{ id: 1, x: 'a' }, { id: 2, x: 'b' }], [{ id: 1, x: 'b' }], null, 'a field\'s value from another item');
  no([{ id: 1 }], [{ id: 1 }, { id: 1 }], null, 'an item copied');
  // (an item that matches either of two after its fields go: each of the site's still once)
  ok([{ id: 1, k: 'a' }, { id: 1, k: 'b' }], [{ id: 1 }, { id: 1, k: 'a' }], 'two items that look alike once trimmed');
  // a whole item into a list from anywhere (flattening shelves), intact, once
  const shelves = { rows: [{ shelf: { items: [{ v: 'a' }, { v: 'b' }] } }, { shelf: { items: [{ v: 'c' }] } }] };
  ok(shelves, { rows: [{ v: 'a' }, { v: 'c' }, { v: 'b' }] }, 'three items flattened into the list of shelves');
  ok(shelves, { rows: [{ shelf: { items: [{ v: 'a' }] } }, { v: 'b' }] }, 'one moved out beside its shelf');
  no(shelves, { rows: [{ v: 'a' }, { v: 'a' }] }, null, 'a moved item twice');
  no(shelves, { rows: [{ shelf: { items: [{ v: 'a' }] } }, { v: 'a' }] }, null, 'a moved item also left where it was');
  no(shelves, { rows: [{ v: 'z' }] }, /isn't one of the site's items there, nor a whole item it sent elsewhere/, 'an item the site never sent');
  no(shelves, { rows: [{ v: 'a', extra: 1 }] }, null, 'a moved item with something added');
  no({ a: [1], b: [2] }, { a: [2], b: [1] }, null, 'plain values don\'t move between lists');
  // unwrapping: a value replaced by a whole item from inside it
  const repost = { feed: [{ repost: { by: 'ann', post: { id: 7, text: 'hi' } } }, { post: { id: 8 } }] };
  ok(repost, { feed: [{ repost: { id: 7, text: 'hi' } }, { post: { id: 8 } }] }, 'a repost unwrapped in place');
  ok(repost, { feed: [{ id: 7, text: 'hi' }, { post: { id: 8 } }] }, 'or its post into the list');
  no(repost, { feed: [{ repost: { post: { id: 8 } } }, { post: { id: 7, text: 'hi' } }] }, null, 'two posts swapped between items');
  no({ viewer: { id: 1 }, author: { id: 2 } }, { viewer: { id: 2 }, author: { id: 1 } }, null, 'two objects swapped between fields');
  // an address with whole query parameters taken out, at its own place only
  ok({ url: '/watch?v=a&list=RDa&start_radio=1' }, { url: '/watch?v=a' }, 'query parameters taken out');
  no({ url: '/watch?v=a&list=RDa', other: '/x' }, { url: '/x?v=a' }, null, 'not a shortened copy of it');
  no({ a: '/watch?v=a&list=RDa', b: '/watch?v=b' }, { a: '/watch?v=b', b: '/watch?v=a' }, null, 'addresses swapped');
  no({ a: '/watch?v=a&t=1', b: 'x' }, { a: 'x', b: '/watch?v=a' }, null, 'a shortened address in another field');
  // depth
  let deep = 1; for (let i = 0; i < 150; i++) deep = [deep];
  assert.throws(() => check(deep, deep), /too deep/);
});

test('untouched items match by their fingerprint: a big response with most items kept is checked quickly', async () => {
  const { siteDataMismatch: check } = await S();
  const ig = fixture('instagram-feed');
  const one = ig.data.xdt_api__v1__feed__timeline__connection.edges[0];
  const big = { data: { list: Array.from({ length: 4000 }, (_, i) => ({ ...copy(one), cursor: `c${i}`, n: i })) } };
  const out = copy(big);
  out.data.list = out.data.list.filter((x) => x.n % 3).reverse();
  const t0 = Date.now();
  assert.strictEqual(check(big, out), null);
  const ms = Date.now() - t0;
  assert.ok(ms < 2000, `${ms} ms`);
  // (and one changed among them is still found)
  out.data.list[100].node.media.like_count = 999;
  assert.ok(check(big, out));
});

// ---- the box, end to end: the site's response as the page hands it over, a mod's filter, what the page gets back

async function filtering(mod, { url = 'https://www.instagram.com/', powers = ['site-data'], args = {} } = {}) {
  const p = await sandboxPage({ url });
  p.run(mod.id, mod.source, { powers, args });
  await p.tick();
  return {
    p,
    /** The page's side asking for `text` at `address` to be filtered: what it gets back (the site's text if nothing). */
    filter(address, data) {
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      let back = null;
      const h = (e) => { back = String(e.detail); };
      p.doc.addEventListener('trif:filter-response', h);
      p.doc.dispatchEvent(new p.G.CustomEvent('trif:filter-request', { detail: JSON.stringify({ url: address, text, method: 'POST', status: 200 }) }));
      p.doc.removeEventListener('trif:filter-response', h);
      return back === null ? text : back;
    },
    // (arrays of this realm: the page's are another's)
    logs: () => Array.from(p.G.__trifSandbox.logs).filter((l) => l.mod === mod.id).map((l) => [...l.args].join(' ')),
    errors: () => Array.from(p.G.__trifSandbox.errors).filter((e) => e.mod === mod.id).map((e) => String(e.message)),
  };
}
const example = (rel) => ({ id: rel.replace(/\.js$/, ''), source: fs.readFileSync(path.join(__dirname, '..', 'examples', 'sites', rel), 'utf8') });

test('a filter that swaps the site\'s values: the page gets what the site sent, and the mod\'s errors say why', async () => {
  const ig = fixture('instagram-feed');
  const mod = { id: 'www.instagram.com/swapper', source: `
    trif.filterResponse('https://www.instagram.com/graphql/query*', (data) => {
      const e = data.data.xdt_api__v1__feed__timeline__connection.edges;
      [e[0].node.media.pk, e[7].node.media.pk] = [e[7].node.media.pk, e[0].node.media.pk];
      return data;
    });` };
  const f = await filtering(mod);
  const text = JSON.stringify(ig);
  assert.strictEqual(f.filter('https://www.instagram.com/graphql/query', text), text);
  assert.match(f.errors()[0], /a filter may only take things out, reorder a list's items or move whole items intact, and .+ isn't .+: TRIF kept what the site sent/);
});

test('the shipped site-data mods (Instagram\'s three) filter the recorded feed as before', async () => {
  const ig = fixture('instagram-feed');
  const ids = (text) => JSON.parse(text).data.xdt_api__v1__feed__timeline__connection.edges.map((e) => (e.node.media || e.node.explore_story?.media || e.node.ad?.items?.[0] || {}).pk);
  const want = {
    'www.instagram.com/following-only-feed.js': ['3001', '3003', '3004', '3005', '3008'], // (no explore story, ad, or suggested post)
    'www.instagram.com/hide-reposts.js': ['3001', '3002', '3003', '3005', '3006', '3007', '3008'], // (a repost of someone you don't follow)
    'www.instagram.com/hide-ai-content.js': ['3001', '3002', '3003', '3004', '3006', '3007', '3008'],
  };
  for (const [rel, kept] of Object.entries(want)) {
    const f = await filtering(example(rel));
    const back = f.filter('https://www.instagram.com/graphql/query', JSON.stringify(ig));
    assert.deepStrictEqual(ids(back), kept, rel);
    assert.deepStrictEqual(f.errors(), [], `${rel}: nothing refused`);
  }
});

// The user's own site-data mods that aren't shipped, as each changes the data (its filter's steps, written here):
// YouTube's home, read only; YouTube's radio links (fields deleted, an address's parameters taken out, in place);
// Facebook's Pages, read only. (Their own files are the user's: tried against these shapes outside the tests.)
test('what the user\'s YouTube and Facebook site-data mods do to their sites\' data still passes', async () => {
  const strip = `
    const isRadio = (id) => typeof id === 'string' && id.startsWith('RD');
    const clean = (url) => { const u = new URL(url, 'https://www.youtube.com'); if (!isRadio(u.searchParams.get('list'))) return url; for (const k of ['list', 'start_radio', 'index']) u.searchParams.delete(k); return u.pathname + u.search + u.hash; };
    const stripIn = (o, d) => { if (!o || typeof o !== 'object' || d > 30) return; const we = o.watchEndpoint; if (we && isRadio(we.playlistId)) { delete we.playlistId; delete we.params; delete we.index; }
      const meta = o.commandMetadata && o.commandMetadata.webCommandMetadata; if (meta && typeof meta.url === 'string' && meta.url.startsWith('/watch')) meta.url = clean(meta.url); for (const k in o) stripIn(o[k], d + 1); };
    const walk = (o, d) => { if (!o || typeof o !== 'object' || d > 60) return; for (const k in o) { const v = o[k]; if (!v || typeof v !== 'object') continue; if (k === 'videoRenderer') stripIn(v, 0); else walk(v, d + 1); } };
    const fix = (data) => { walk(data, 0); return data; };`;
  const radio = await filtering({ id: 'youtube.com/radio', source: `${strip}
    trif.filterGlobal('ytInitialData', fix);
    for (const op of ['browse', 'search', 'next']) trif.filterResponse('https://www.youtube.com/youtubei/v1/' + op + '*', fix);` }, { url: 'https://www.youtube.com/', args: { 'site-data': ['ytInitialData'] } });
  for (const [address, name] of [['https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', 'youtube-browse'], ['global:ytInitialData', 'youtube-initial-data']]) {
    const site = fixture(name);
    const back = radio.filter(address, JSON.stringify(site));
    assert.notStrictEqual(back, JSON.stringify(site), `${name}: changed`);
    assert.ok(!/RDaaa111|RDddd444/.test(back), `${name}: the single videos' radio gone`);
    assert.ok(back.includes('"/watch?v=aaa111"') && back.includes('RDmix1'), `${name}: the plain address kept, and the mix card's radio`);
  }
  assert.deepStrictEqual(radio.errors(), []);
  // read only (YouTube's guide, Facebook's stories): handed back as they came
  const reader = await filtering({ id: 'x/reader', source: `
    trif.filterResponse('https://www.youtube.com/youtubei/v1/guide*', (data) => data);
    trif.filterResponse('https://www.facebook.com/api/graphql/*', (data, { status }) => { if (status === 200) JSON.stringify(data); return data; });` }, { url: 'https://www.youtube.com/' });
  for (const [address, name] of [['https://www.youtube.com/youtubei/v1/guide?prettyPrint=false', 'youtube-guide'], ['https://www.facebook.com/api/graphql/', 'facebook-graphql']]) {
    const text = JSON.stringify(fixture(name));
    assert.strictEqual(reader.filter(address, text), text, name);
  }
  assert.deepStrictEqual(reader.errors(), []);
});
