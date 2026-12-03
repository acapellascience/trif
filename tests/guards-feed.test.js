'use strict';
// A feed that stops coming (the 404 itself is in tests/guards-helper.test.js): past eight
// weeks without a feed that verified, the helper says since when and the panel's update line says so; and a feed
// whose signed time is in the future is refused (it would never expire). Fakes and temp folders only.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { tempDir } = require('./fake-extension');
const update = require('../helper/lib/update');
const modsfeed = require('../helper/lib/modsfeed');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const WEEK = 7 * DAY;
const FUTURE = "The update feed is dated in the future, so TRIF didn't use it.";

function feedKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { pub: publicKey.export({ type: 'spki', format: 'pem' }), sign: (b) => crypto.sign(null, b, privateKey).toString('base64') + '\n' };
}
const pkgRoot = (version) => { const d = tempDir('trif-sr19-root-'); fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version, repository: 'github:o/r' })); return d; };
const gone = async (url) => { throw new update.UpdateError(`${url} answered HTTP 404`); };
const PKG = { url: 'https://example.com/x.tgz', sha256: 'a'.repeat(64), size: 10 };
const latest = (version, signed, more = {}) => Buffer.from(JSON.stringify({ version, published: signed.slice(0, 10), signed, notes: 'a fix', package: PKG, ...more }));
const serving = (k, feed) => async (url) => (url.endsWith('.sig') ? Buffer.from(k.sign(feed)) : feed);

test('eight weeks of failed checks since a feed last verified: the summary says since when (noFeedSince)', async () => {
  const k = feedKeys();
  const home = tempDir('trif-sr19-');
  const root = pkgRoot('0.3.1');
  const ws = { home, appDir: path.join(home, 'app'), config: {} };
  const t0 = Date.parse('2026-11-20T12:00:00Z');
  const opts = { force: true, root, publicKey: k.pub };
  // no feed ever verified here (a fork, nothing released yet): quiet, however long
  let s = await update.check(ws, { ...opts, now: t0 - 20 * WEEK, fetch: gone });
  s = await update.check(ws, { ...opts, now: t0 - DAY, fetch: gone });
  assert.deepEqual([s.error, s.noFeedSince], [null, null]);
  // one verifies (nothing newer in it: "up to date"), then the feed is gone
  s = await update.check(ws, { ...opts, now: t0, fetch: serving(k, latest('0.3.1', '2026-11-19T00:00:00.000Z')) });
  assert.deepEqual([s.error, s.latest, s.available, s.noFeedSince], [null, '0.3.1', false, null]);
  assert.equal(update.readState(home).verifiedAt, t0);
  for (const days of [1, 30, 56]) {
    s = await update.check(ws, { ...opts, now: t0 + days * DAY, fetch: gone });
    assert.match(s.error, /answered HTTP 404/);
    assert.equal(s.noFeedSince, null, `day ${days}: within eight weeks, a failed check and no more`);
  }
  for (const days of [57, 700]) {
    s = await update.check(ws, { ...opts, now: t0 + days * DAY, fetch: gone });
    assert.match(s.error, /answered HTTP 404/);
    assert.equal(s.noFeedSince, t0, `day ${days}: when a feed last verified`);
    assert.equal(s.latest, '0.3.1', 'what it had stays');
  }
  // any failed check counts, not only a 404: an old signed feed served again, a wrong signature
  s = await update.check(ws, { ...opts, now: t0 + 60 * DAY, fetch: serving(k, latest('0.3.1', '2026-11-19T00:00:00.000Z')) });
  assert.match(s.error, /more than 8 weeks ago/);
  assert.equal(s.noFeedSince, t0);
  s = await update.check(ws, { ...opts, now: t0 + 60 * DAY, fetch: serving(feedKeys(), latest('9.9.9', '2027-01-18T00:00:00.000Z')) });
  assert.match(s.error, /not signed by the TRIF release key/);
  assert.equal(s.noFeedSince, t0);
  // what's read later (the panel's status, with no check in between) says the same
  assert.equal(update.summary(ws, update.readState(home), root, t0 + 61 * DAY).noFeedSince, t0);
  // one that verifies ends it
  s = await update.check(ws, { ...opts, now: t0 + 62 * DAY, fetch: serving(k, latest('0.3.1', '2027-01-20T00:00:00.000Z')) });
  assert.deepEqual([s.error, s.noFeedSince], [null, null]);
  assert.equal(update.readState(home).verifiedAt, t0 + 62 * DAY);
  // a computer off for ten weeks: the last check verified, and the next hasn't run yet. Nothing has failed.
  assert.equal(update.summary(ws, update.readState(home), root, t0 + 62 * DAY + 10 * WEEK).noFeedSince, null);
});

test('an update.json from before verifiedAt: the feed it has was last seen at its last check', async () => {
  const k = feedKeys();
  const home = tempDir('trif-sr19-');
  const root = pkgRoot('0.3.0');
  const ws = { home, appDir: path.join(home, 'app'), config: {} };
  const t0 = Date.parse('2026-11-20T12:00:00Z');
  const opts = { force: true, root, publicKey: k.pub };
  update.writeState(home, { latest: { version: '0.3.1', notes: 'a fix', published: '2026-11-19' }, error: null, checkedAt: t0 });
  let s = await update.check(ws, { ...opts, now: t0 + DAY, fetch: gone });
  assert.match(s.error, /answered HTTP 404/);
  assert.deepEqual([s.available, s.latest, s.noFeedSince], [true, '0.3.1', null]);
  assert.equal(update.readState(home).verifiedAt, t0, 'kept from then on');
  s = await update.check(ws, { ...opts, now: t0 + 8 * WEEK + DAY, fetch: gone });
  assert.deepEqual([s.available, s.latest, s.noFeedSince], [true, '0.3.1', t0], 'the offer stays, and since when is said');
  // one with nothing to go by (no feed ever seen): nothing to say
  const empty = tempDir('trif-sr19-');
  update.writeState(empty, { latest: null, error: null, checkedAt: t0 });
  s = await update.check({ home: empty, appDir: path.join(empty, 'app'), config: {} }, { ...opts, now: t0 + 20 * WEEK, fetch: gone });
  assert.deepEqual([s.error, s.noFeedSince], [null, null]);
});

test('an update feed signed in the future is refused, a few minutes of clock skew allowed', async () => {
  const k = feedKeys();
  const now = Date.parse('2026-11-20T12:00:00Z');
  const at = (ms) => new Date(ms).toISOString();
  assert.equal(update.FEED_SKEW_MS, 5 * MIN);
  const ok = latest('0.3.1', at(now + 4 * MIN));
  assert.equal(update.verifyFeed(ok, k.sign(ok), k.pub, { now }).version, '0.3.1', 'a signing clock a few minutes ahead of this one');
  for (const ahead of [6 * MIN, DAY, 3650 * DAY]) {
    const f = latest('0.3.1', at(now + ahead));
    assert.throws(() => update.verifyFeed(f, k.sign(f), k.pub, { now }), (e) => e instanceof update.UpdateError && e.message === FUTURE, `signed ${ahead / MIN} minutes ahead`);
  }
  // the signature still counts first, and a feed dated only by its `published` day is held to the same
  const far = latest('0.3.1', at(now + DAY));
  assert.throws(() => update.verifyFeed(far, feedKeys().sign(far), k.pub, { now }), /not signed by the TRIF release key/);
  const day = Buffer.from(JSON.stringify({ version: '0.2.7', published: '2026-11-22', notes: '', package: PKG }));
  assert.throws(() => update.verifyFeed(day, k.sign(day), k.pub, { now }), (e) => e.message === FUTURE);
  assert.equal(update.feedInFuture({ signed: at(now + 6 * MIN) }, now), FUTURE);
  assert.equal(update.feedInFuture({ signed: at(now) }, now), null);
});

test('check and install with a feed signed in the future: the check fails with that sentence, and what was offered stays', async () => {
  const k = feedKeys();
  const home = tempDir('trif-sr19-');
  const appDir = path.join(home, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({ name: 'trif', version: '0.3.0', repository: 'github:o/r' }));
  const ws = { home, appDir, config: {} };
  const t0 = Date.parse('2026-11-20T12:00:00Z');
  const opts = { force: true, root: appDir, publicKey: k.pub };
  let s = await update.check(ws, { ...opts, now: t0, fetch: serving(k, latest('0.3.1', '2026-11-19T00:00:00.000Z')) });
  assert.deepEqual([s.error, s.available, s.latest], [null, true, '0.3.1']);
  // (signed by the release key, with a slipped clock: before this, a feed that never expired)
  const future = serving(k, latest('0.3.2', '2036-11-19T00:00:00.000Z'));
  s = await update.check(ws, { ...opts, now: t0 + DAY, fetch: future });
  assert.equal(s.error, FUTURE);
  assert.deepEqual([s.available, s.latest], [true, '0.3.1'], 'not taken, and the one before it kept');
  assert.equal(update.readState(home).verifiedAt, t0, 'it did not count as a feed seen');
  let fetched = 0;
  await assert.rejects(update.install(ws, { root: appDir, publicKey: k.pub, browsers: [], now: t0 + DAY, fetch: async (url) => { fetched++; return future(url); } }),
    (e) => e instanceof update.UpdateError && e.message === FUTURE);
  assert.equal(fetched, 2, 'the feed and its signature, never the package');
  // and nine weeks of that: since when is said too
  s = await update.check(ws, { ...opts, now: t0 + 9 * WEEK, fetch: future });
  assert.deepEqual([s.error, s.noFeedSince], [FUTURE, t0]);
});

test('a mods feed signed in the future is refused the same way, and the copy it would replace is kept', async () => {
  const k = feedKeys();
  const home = tempDir('trif-sr19-');
  const root = pkgRoot('0.3.0');
  const examples = path.join(tempDir('trif-sr19-ex-'), 'sites');
  const id = 'x.com/detox-timeline';
  const v1 = '// ==WebMod==\n// @name A\n// @source webmods\n// @version 1\n// @match https://x.com/*\n// ==/WebMod==\n(() => {})();\n';
  const v2 = v1.replace('@version 1', '@version 2');
  const v3 = v1.replace('@version 1', '@version 3');
  fs.mkdirSync(path.join(examples, 'x.com'), { recursive: true });
  fs.writeFileSync(path.join(examples, `${id}.js`), v1);
  const ws = { home, config: {} };
  const t0 = Date.parse('2026-11-20T12:00:00Z');
  const opts = { force: true, root, publicKey: k.pub, examplesDir: examples, list: [{ id, on: false }], retired: [], trif: '0.3.0' };
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const modsFeed = (signed, version, code) => Buffer.from(JSON.stringify({ kind: 'trif-mods', signed, release: '0.3.0', commit: 'c'.repeat(40),
    mods: { [id]: { version, sha256: sha(code), size: Buffer.byteLength(code), minTrif: '0.3.0' } } }));
  const from = (feed, code) => async (url) => (url.endsWith('.sig') ? Buffer.from(k.sign(feed)) : url.endsWith('mods.json') ? feed : Buffer.from(code));
  let r = await modsfeed.check(ws, { ...opts, now: t0, fetch: from(modsFeed('2026-11-19T00:00:00.000Z', '2', v2), v2) });
  assert.deepEqual([r.error, r.available], [null, [{ id, version: '2' }]]);
  // within the skew: taken
  const near = modsFeed(new Date(t0 + DAY + 4 * MIN).toISOString(), '2', v2);
  r = await modsfeed.check(ws, { ...opts, now: t0 + DAY, fetch: from(near, v2) });
  assert.equal(r.error, null);
  // past it: refused, with the one sentence; what the last good feed brought stays
  const future = modsFeed('2036-11-19T00:00:00.000Z', '3', v3);
  r = await modsfeed.check(ws, { ...opts, now: t0 + 2 * DAY, fetch: from(future, v3) });
  assert.equal(r.error, FUTURE);
  assert.equal(r.verifiedAt, t0 + DAY, 'it did not count as a feed seen');
  assert.equal(modsfeed.status(ws, { repository: 'github:o/r' }).problem, FUTURE);
  assert.deepEqual(Object.entries(modsfeed.cached(home, opts)).map(([i, m]) => [i, m.version]), [[id, '2']]);
  assert.throws(() => modsfeed.verifyModsFeed(future, k.sign(future), k.pub, { now: t0 }), (e) => e instanceof modsfeed.ModsFeedError && e.message === FUTURE);
  // the copy kept was judged when it came: a clock set back since doesn't take it away (cached() reads it so)
  assert.equal(modsfeed.verifyModsFeed(near, k.sign(near), k.pub, { now: t0 - 30 * DAY, maxAge: Infinity }).mods[id].version, '2');
});

// ---- the panel's update line (extension/sidepanel.js updateStatusText, shown by renderUpdateSettings)

test('the panel\'s update line says "No update feed seen since {date}, …" when the helper says so, and only then', () => {
  const panel = fs.readFileSync(path.join(__dirname, '..', 'extension', 'sidepanel.js'), 'utf8');
  const body = (name) => { const m = new RegExp(`\\nfunction ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n\\}\\n`).exec(panel); assert.ok(m, `sidepanel.js has ${name}`); return m[0]; };
  const updateStatusText = new Function(`${body('updateStatusText')}; return updateStatusText;`)();
  const at = Date.parse('2026-09-01T15:00:00Z');
  const date = new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' });
  const u = { current: '0.3.0', latest: '0.3.0', available: false, canInstall: true, error: 'https://raw.githubusercontent.com/o/r/main/updates/latest.json answered HTTP 404', noFeedSince: at };
  // (the apostrophes are the panel's own, as in "Couldn’t check for updates")
  const sentence = `No update feed seen since ${date}, so TRIF can’t tell if there’s an update.`;
  assert.equal(updateStatusText(u, true, null), `TRIF 0.3.0. ${sentence} Couldn’t check for updates: ${u.error}`);
  assert.ok(!/Invalid|undefined|NaN/.test(sentence) && /\d/.test(date), `a date: ${date}`);
  // not without it: the lines there were
  assert.equal(updateStatusText({ ...u, noFeedSince: null }, true, null), `TRIF 0.3.0. Couldn’t check for updates: ${u.error}`);
  assert.equal(updateStatusText({ ...u, noFeedSince: null, error: null }, true, null), 'TRIF 0.3.0, up to date.');
  // an update still offered is the line, as it was (the offer is kept)
  assert.equal(updateStatusText({ ...u, available: true, latest: '0.3.1' }, true, null), 'TRIF 0.3.0 (0.3.1 is available).');
  assert.equal(updateStatusText({ ...u, canInstall: false, why: 'It updates with git pull.' }, true, null), 'TRIF 0.3.0. It updates with git pull.');
  assert.equal(updateStatusText(u, true, 'checking'), 'TRIF 0.3.0. Checking for updates…');
  assert.equal(updateStatusText(null, false, null), 'Update settings appear once the helper is connected.');
  assert.equal(updateStatusText(null, true, null), '');
  // and renderUpdateSettings shows what it returns
  assert.match(body('renderUpdateSettings'), /const text = updateStatusText\(u, connected, view\.updateBusy\);/);
});
