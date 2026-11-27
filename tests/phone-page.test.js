'use strict';
// timsrobot.com/phone's harnesses and mods (site/phone/, site/build-phone.js → site/src/phone-files.js): each one's
// Add to TRIF link read back by a decoder of its own, written from the app's (mobile/browser-probe/TrifProbe/
// FolderWatch.swift ModLinkInURL.read on branch harness) step by step, not from the builder: the query's items as
// URLComponents gives them (percent-decoded, a + left a +), the name's last path part with .js added, base64url back
// to base64 with its padding (strict, as Data(base64Encoded:)), raw deflate unpacked to 256 KB at most, UTF-8, and h
// a prefix (8 or more) of the unpacked bytes' SHA-256. Then the page and its files, through the Worker.

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MAX = 256 * 1024; // FolderWatch.swift ModLinkInURL.maxSize

/** The app's decoder, again: {name, text}, or null where the app's read gives nil. */
function readLink(url) {
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)[^?#]*(?:\?([^#]*))?/.exec(url);
  if (!m || m[1].toLowerCase() !== 'trif' || m[2].toLowerCase() !== 'add' || m[3] === undefined) return null;
  const items = m[3].split('&').map((kv) => {
    const i = kv.indexOf('=');
    const dec = (s) => { try { return decodeURIComponent(s); } catch { return null; } };
    return i < 0 ? { name: dec(kv), value: null } : { name: dec(kv.slice(0, i)), value: dec(kv.slice(i + 1)) };
  });
  const get = (k) => { const it = items.find((x) => x.name === k); return it ? it.value : null; };
  const z = get('z');
  let name = get('name');
  if (get('v') !== '1' || z == null || name == null) return null;
  name = name.replace(/\/+$/, '').split('/').pop(); // (NSString lastPathComponent)
  if (!name.toLowerCase().endsWith('.js')) name += '.js';
  let b64 = z.replace(/-/g, '+').replace(/_/g, '/');
  b64 += '='.repeat((4 - (b64.length % 4)) % 4);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4) return null; // (Data(base64Encoded:) is strict)
  const packed = Buffer.from(b64, 'base64');
  if (!packed.length) return null;
  let data;
  try { data = zlib.inflateRawSync(packed, { maxOutputLength: MAX + 1 }); } catch { return null; }
  if (!(data.length > 0 && data.length <= MAX)) return null;
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return null; }
  const h = get('h');
  if (h != null) {
    const digest = crypto.createHash('sha256').update(data).digest('hex');
    if (!(digest.startsWith(h.toLowerCase()) && h.length >= 8)) return null;
  }
  return { name, text };
}

const build = () => import('../site/build-phone.js');
const files = () => import('../site/src/phone-files.js');
const unhtml = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
// (a link whose z is made here, past the builder's checks)
const rawLink = (name, bytes, h) => `trif://add?v=1&name=${encodeURIComponent(name)}&z=${zlib.deflateRawSync(bytes).toString('base64url')}${h ? `&h=${h}` : ''}`;

test('phone: site/src/phone-files.js is up to date with site/phone/ (node site/build-phone.js)', async () => {
  const { phoneItems } = await build();
  const { HARNESSES, MODS } = await files();
  // (the links compared by what they unpack to: another zlib may pack the same bytes differently)
  const strip = (list) => list.map(({ link, ...rest }) => rest);
  const now = phoneItems();
  assert.deepStrictEqual(strip(HARNESSES), strip(now.harnesses), 'run node site/build-phone.js');
  assert.deepStrictEqual(strip(MODS), strip(now.mods), 'run node site/build-phone.js');
  assert.deepStrictEqual(HARNESSES.map((h) => h.id), ['chatgpt', 'claude']);
  assert.deepStrictEqual(HARNESSES.map((h) => [h.file, h.sites]), [['chatgpt.com-chatgpt.js', ['chatgpt.com']], ['claude.ai-claude.js', ['claude.ai']]]);
  assert.deepStrictEqual(MODS, [], 'Tim picks the mods: none until he has');
});

test('phone: the harness files are branch harness\'s at HARNESSES_FROM, byte for byte', async (t) => {
  const { HARNESSES_FROM, HARNESS_DIR } = await build();
  try { execFileSync('git', ['-C', ROOT, 'cat-file', '-e', `${HARNESSES_FROM.commit}^{commit}`], { stdio: 'ignore' }); } catch { t.skip(`no ${HARNESSES_FROM.commit.slice(0, 7)} in this clone`); return; }
  for (const f of fs.readdirSync(HARNESS_DIR).filter((x) => x.endsWith('.js'))) {
    const there = execFileSync('git', ['-C', ROOT, 'show', `${HARNESSES_FROM.commit}:harnesses/${f}`]);
    assert.ok(there.equals(fs.readFileSync(path.join(HARNESS_DIR, f))), f);
  }
});

test('phone: every Add to TRIF link reads back, as the app reads it, to its file', async () => {
  const { HARNESSES, MODS } = await files();
  for (const it of [...HARNESSES, ...MODS]) {
    const got = readLink(it.link);
    assert.ok(got, `${it.file}: the app would refuse its link`);
    assert.strictEqual(got.name, it.file);
    assert.strictEqual(got.text, it.text);
    assert.match(it.link, /^trif:\/\/add\?v=1&name=[a-z0-9.-]+\.js&z=[A-Za-z0-9_-]+&h=[0-9a-f]{16}$/, `${it.file}: base64url, no padding, a 16-hex h`);
    assert.strictEqual(it.sha256, crypto.createHash('sha256').update(it.text, 'utf8').digest('hex'));
    assert.strictEqual(it.bytes, Buffer.byteLength(it.text, 'utf8'));
    assert.ok(it.bytes <= MAX);
  }
});

test('phone: the decoder refuses what the app refuses (and so checks the links for real)', async () => {
  const { addLink } = await build();
  const text = '// ==WebMod==\n// @name x\n// @match https://example.com/*\n// ==/WebMod==\ndocument.body.style.color = "red"; // é ✓\n';
  const good = addLink('example.com-x.js', text);
  assert.deepStrictEqual(readLink(good), { name: 'example.com-x.js', text });
  const h = /&h=([0-9a-f]+)/.exec(good)[1];
  assert.strictEqual(readLink(good.replace(`&h=${h}`, `&h=${h.slice(0, 15)}${h[15] === '0' ? '1' : '0'}`)), null, 'a wrong h');
  assert.strictEqual(readLink(good.replace(`&h=${h}`, `&h=${h.slice(0, 7)}`)), null, 'an h under 8');
  assert.deepStrictEqual(readLink(good.replace(`&h=${h}`, `&h=${h.slice(0, 8).toUpperCase()}`)), { name: 'example.com-x.js', text }, 'an h of 8, either case');
  assert.deepStrictEqual(readLink(good.replace(`&h=${h}`, '')), { name: 'example.com-x.js', text }, 'no h');
  assert.strictEqual(readLink(good.replace('v=1', 'v=2')), null);
  assert.strictEqual(readLink(good.replace('trif://add', 'trif://pair')), null);
  assert.strictEqual(readLink(good.replace('trif://', 'trifx://')), null);
  assert.strictEqual(readLink(good.replace(/&z=([^&]+)/, (_, z) => `&z=${z.slice(0, z.length >> 1)}`)), null, 'cut short');
  assert.strictEqual(readLink(good.replace(/&z=[^&]+/, '&z=a+b')), null, 'not base64url');
  // (the name: its last path part, .js added)
  assert.strictEqual(readLink(rawLink('../../x/evil', Buffer.from(text))).name, 'evil.js');
  // (not UTF-8)
  assert.strictEqual(readLink(rawLink('a.js', Buffer.from([0xff, 0xfe, 0x41]))), null);
});

test('phone: 256 KB unpacked at most, as the app: the builder refuses more, and so does the app\'s read', async () => {
  const { addLink, MAX_BYTES } = await build();
  assert.strictEqual(MAX_BYTES, MAX);
  // (text that packs badly, so the link is long as well as the file big)
  const noise = (n) => crypto.createHash('sha512').update(String(n)).digest('base64').repeat(1);
  let big = '';
  for (let i = 0; big.length < MAX; i++) big += noise(i);
  const exact = big.slice(0, MAX);
  assert.strictEqual(Buffer.byteLength(exact), MAX);
  const link = addLink('example.com-big.js', exact);
  assert.strictEqual(readLink(link).text, exact, 'exactly 256 KB reads');
  assert.throws(() => addLink('example.com-big.js', `${exact}x`), /over the app's 262144/);
  assert.strictEqual(readLink(rawLink('example.com-big.js', Buffer.from(`${exact}x`))), null, 'one byte more: the app gives nil');
  // (a multi-byte character counts its bytes, not one)
  assert.throws(() => addLink('example.com-big.js', `${exact.slice(1)}é`), /over the app's/);
  assert.throws(() => addLink('Example.com/x.js', 'x'), /<site>-<mod>\.js/);
});

test('phone: Tim\'s mods from a folder: <site>/<mod>.js, no browser-origin lines, no harness among them', async () => {
  const { phoneItems, withoutOrigins } = await build();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-mods-'));
  try {
    const harnessDir = path.join(dir, 'harnesses');
    const modsDir = path.join(dir, 'mods');
    fs.mkdirSync(harnessDir);
    fs.mkdirSync(path.join(modsDir, 'www.youtube.com'), { recursive: true });
    const mod = '// ==WebMod==\n// @name        Calm Home\n// @description Hides the home feed.\n// @browser     Chrome\n// @match       https://www.youtube.com/*\n// @origin      from Firefox\n// @version     2\n// ==/WebMod==\n// @browser in the code stays: only the header\'s lines go\n';
    fs.writeFileSync(path.join(modsDir, 'www.youtube.com', 'calm-home.js'), mod);
    const { harnesses, mods } = phoneItems({ harnessDir, modsDir });
    assert.deepStrictEqual(harnesses, []);
    assert.strictEqual(mods.length, 1);
    const [m] = mods;
    assert.deepStrictEqual([m.id, m.name, m.description, m.sites, m.version, m.file], ['www.youtube.com-calm-home', 'Calm Home', 'Hides the home feed.', ['www.youtube.com'], '2', 'www.youtube.com-calm-home.js']);
    assert.doesNotMatch(m.text, /Chrome|Firefox/);
    assert.match(m.text, /\/\/ @browser in the code stays/);
    assert.strictEqual(m.text, withoutOrigins(mod));
    assert.strictEqual(readLink(m.link).text, m.text);
    fs.writeFileSync(path.join(modsDir, 'www.youtube.com', 'h.js'), fs.readFileSync(path.join(ROOT, 'site/phone/harnesses/claude.harness.js')));
    assert.throws(() => phoneItems({ harnessDir, modsDir }), /a harness: it goes in site\/phone\/harnesses/);
    fs.rmSync(path.join(modsDir, 'www.youtube.com', 'h.js'));
    fs.writeFileSync(path.join(harnessDir, 'x.harness.js'), mod);
    assert.throws(() => phoneItems({ harnessDir, modsDir }), /not a harness/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('phone: the page lists each one with its Add to TRIF link, its code and its file; the files download', async () => {
  const [{ default: worker }, { HARNESSES }, { phonePage }, { qrMatrix, qrPath }] = await Promise.all([
    import('../site/src/index.js'), files(), import('../site/src/pages.js'), import('../extension/qr.js')]);
  const get = (p) => worker.fetch(new Request(`https://timsrobot.com${p}`), {});
  const res = await get('/phone');
  assert.strictEqual(res.status, 200);
  const page = await res.text();
  assert.doesNotMatch(page, /<script/);
  assert.match(page, /<h2>Optional: add to TRIF<\/h2>/);
  assert.match(page, /TRIF works without any of it/);
  assert.match(page, /aren't made or endorsed by Anthropic or OpenAI/);
  assert.match(page, /you press Send yourself/);
  assert.doesNotMatch(page.replace(/iPhone with iOS|iPhone only for now|iPhone's camera|in beta on iPhone/g, ''), /iPhone/, 'new words say phone');
  for (const it of HARNESSES) {
    const card = new RegExp(`<article class="item" id="${it.id}">([\\s\\S]*?)</article>`).exec(page)?.[1];
    assert.ok(card, it.id);
    assert.match(card, new RegExp(`<h4>${it.name}</h4>`));
    assert.match(card, new RegExp(`For <b>${it.sites[0].replace(/\./g, '\\.')}</b>`));
    const href = unhtml(/<a class="btn add" href="([^"]+)">Add to TRIF<\/a>/.exec(card)[1]);
    assert.strictEqual(href, it.link);
    assert.strictEqual(readLink(href).text, it.text);
    // (the code: this page at the item, as qr.js draws it; the link itself is far too long for any QR code)
    const target = `https://timsrobot.com/phone#${it.id}`;
    assert.ok(card.includes(`<path d="${qrPath(qrMatrix(target)).d}" fill="#000"/>`), `${it.id}: the code is ${target}`);
    assert.throws(() => qrMatrix(it.link), /too long/);
    assert.ok(it.link.length > 2953, 'more than a version 40 code holds');
    // (the file)
    assert.match(card, new RegExp(`<a href="/phone/files/${it.file}" download="${it.file}">Download the file</a>`));
    const f = await get(`/phone/files/${it.file}`);
    assert.strictEqual(f.status, 200);
    assert.strictEqual(f.headers.get('Content-Disposition'), `attachment; filename="${it.file}"`);
    assert.match(f.headers.get('Content-Type'), /^text\/javascript/);
    assert.strictEqual(f.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.strictEqual(await f.text(), it.text);
  }
  for (const p of ['/phone/files/nope.js', '/phone/files/../index.js', '/phone/files/']) assert.strictEqual((await get(p)).status, 404, p);
  // (the app's setup line links /harnesses: Harness.swift HarnessWords.setupLink)
  const r = await get('/harnesses');
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.headers.get('Location'), '/phone#harnesses');
  assert.match(page, /<h3 id="harnesses">Harnesses<\/h3>/);
  // (Tim's mods: none yet, a line saying so; once there are, their cards)
  assert.match(page, /<p class="empty">None here yet/);
  const mod = { kind: 'mod', id: 'www.youtube.com-calm-home', name: 'Calm Home', description: 'Hides <b>it</b>.', sites: ['www.youtube.com'], version: '2', file: 'www.youtube.com-calm-home.js', bytes: 300, link: 'trif://add?v=1&name=www.youtube.com-calm-home.js&z=AA&h=0123456789abcdef', text: '' };
  const withMod = phonePage(null, { harnesses: HARNESSES, mods: [mod] });
  assert.doesNotMatch(withMod, /None here yet/);
  assert.match(withMod, /<article class="item" id="www\.youtube\.com-calm-home">/);
  assert.match(withMod, /<p class="desc">Hides &#60;b&#62;it&#60;\/b&#62;\.<\/p>/);
  assert.match(withMod, /href="trif:\/\/add\?v=1&#38;name=www\.youtube\.com-calm-home\.js&#38;z=AA&#38;h=0123456789abcdef"/);
  assert.throws(() => phonePage(null, { harnesses: [], mods: [{ ...mod, id: 'harnesses' }] }), /can't be an item's id/);
});
