'use strict';
// What the phone link holds to: hints that go with their phone, and a cap on what syncs add. phone.remove dropping
// the phone's approval hints is in
// tests/guards-helper.test.js. Here, against the real syncsession.js, held.js, history.js and the trash's
// layout in a temp workspace, with a fake session (as tests/phone-sync-session.test.js): no network.

const test = require('./on-windows')(__filename);
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { tempDir } = require('./fake-extension');
const { makeFakeKeychain } = require('./fake-keychain');
const S = require('../helper/lib/phonelink/sync');
const { PhoneSync } = require('../helper/lib/phonelink/syncsession');
const { Store } = require('../helper/lib/phonelink/store');
const { generateKeyPair } = require('../helper/lib/phonelink/noise');
const held = require('../helper/lib/held');
const { scanMods } = require('../helper/lib/mods');

const cleanups = [];
test.after(() => { for (const c of cleanups) c(); });

const PHONE = { id: '0123456789abcdef', name: 'Test iPhone' };
const DAY = 24 * 3600 * 1000;
const mod = (name, body = 'document.body.style.color = "red"') => `// ==WebMod==\n// @name ${name}\n// ==/WebMod==\n${body}\n`;
const css = (name, n = 0) => `// ==WebMod==\n// @name ${name}\n// @style\n// ==/WebMod==\n{ "hide": ["#a${n}"] }\n`;
const fails = (code) => (e) => e instanceof S.SyncError && e.code === code;

/** A temp workspace: {ws, root}. held.js has had its first look (a desktop mod, so it remembers). */
function workspace() {
  const root = tempDir('trif-sr31-');
  cleanups.push(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const priv = path.join(root, 'home-private');
  fs.mkdirSync(path.join(home, 'sites', 'other.com'), { recursive: true });
  fs.mkdirSync(priv);
  const ws = { home, modsDir: path.join(home, 'sites'), private: priv };
  fs.writeFileSync(path.join(ws.modsDir, 'other.com', 'seed.js'), mod('Seed'));
  held.updateHeld(ws, scanMods(ws.modsDir).mods, []);
  return { ws, root };
}

/**
 * The sync with a fake store, server and session, and a clock the test moves. (afterWrite: nothing looked at
 * again, so that hundreds of puts are quick; the real helper scans every mod after each.)
 */
function setup() {
  const { ws } = workspace();
  const store = new EventEmitter();
  store.list = () => [PHONE];
  const server = { handlers: new Map(), sessions: new Set(), handle(t, fn) { this.handlers.set(t, fn); } };
  const session = { phone: PHONE, open: true, send() { return true; } };
  const clock = { t: Date.parse('2026-11-22T12:00:00Z') };
  const sync = new PhoneSync(store, server, { list: () => [], scopes: () => [] }, { getWorkspace: () => ws, now: () => clock.t, afterWrite: () => ({}) }).start();
  const ask = async (msg) => server.handlers.get(msg.t)(session, msg);
  const rows = (phone) => Object.entries(phone).map(([id, text]) => ({ id, rev: S.rev(text) }));
  /** One whole sync as an honest phone does it (`phone`: id -> text, changed in place). A refusal throws. */
  const round = async (phone) => {
    clock.t += 1500;
    const plan = await ask({ t: 'sync.begin', mods: rows(phone) });
    for (const w of plan.want) await ask({ t: 'sync.put', syncId: plan.syncId, mod: w.id, code: phone[w.id] });
    for (const g of plan.give) phone[g.id] = (await ask({ t: 'sync.get', syncId: plan.syncId, mod: g.id })).code;
    for (const id of plan.remove) delete phone[id];
    await ask({ t: 'sync.end', syncId: plan.syncId, have: rows(phone) });
    return plan;
  };
  const twinFiles = () => fs.readdirSync(ws.modsDir).filter((f) => f.startsWith('phone~')).reduce((n, f) => n + fs.readdirSync(path.join(ws.modsDir, f)).filter((x) => x.endsWith('.js')).length, 0);
  /** Entries under history/ or trash/ for the twins ('.js' and '.created' files: a '.source' is its entry's note). */
  const kept = (what) => {
    const dir = path.join(ws.home, what);
    if (!fs.existsSync(dir)) return 0;
    return fs.readdirSync(dir).filter((f) => f.startsWith('phone~')).reduce((n, f) => n + fs.readdirSync(path.join(dir, f)).filter((x) => /\.(js|created)$/.test(x)).length, 0);
  };
  return { ws, store, sync, ask, rows, round, clock, twinFiles, kept };
}

// ---------------------------------------------------------------- a phone that's gone, however it went

test('no hint outlives its phone: rows no paired phone stands behind go when the sync starts, and a phone dropped with the computer\'s old key takes its rows with it', async () => {
  const { ws, root } = workspace();
  const chain = makeFakeKeychain(path.join(root, 'keychain'), { kind: 'security' });
  const store = new Store(ws.home, { env: { ...chain.env }, name: 'A Mac' });
  cleanups.push(() => store.pairStop());
  await store.setOn(true);
  const a = store.pairTry(generateKeyPair().publicKey, store.pairStart().secret, 'First iPhone');
  const b = store.pairTry(generateKeyPair().publicKey, store.pairStart().secret, 'Second iPhone');
  assert.ok(a && b);
  // a twin's mod that waits, and a hint for that very revision from a phone removed before removing dropped hints
  const clicker = mod('Clicker', 'document.querySelector("button").click()');
  fs.mkdirSync(path.join(ws.modsDir, 'phone~example.com'));
  fs.writeFileSync(path.join(ws.modsDir, 'phone~example.com', 'clicker.js'), clicker);
  const hint = (t) => ({ rev: S.rev(t), tier: 'free', powers: [] });
  held.recordSyncedAllowed(ws.home, { id: 'f'.repeat(16), name: 'Gone iPhone' }, new Map([['example.com/clicker', hint(clicker)]]));
  held.recordSyncedAllowed(ws.home, a, new Map([['x.com/one', hint('1')]]));
  held.recordSyncedAllowed(ws.home, b, new Map([['y.com/two', hint('2')]]));
  const file = held.syncedAllowedFile(ws.home);
  // (rows that name no phone: none was ever written so, since hints began; a file changed by hand)
  const all = JSON.parse(fs.readFileSync(file, 'utf8'));
  all['z.com/nobody'] = { ...hint('3'), name: 'Nobody', at: 1 };
  all['z.com/odd'] = { ...hint('4'), phone: 7, name: 'Odd', at: 1 };
  fs.writeFileSync(file, JSON.stringify(all));
  const look = () => held.updateHeld(ws, scanMods(ws.modsDir).mods, []);
  assert.equal(look()['phone~example.com/clicker'].allowedOn, 'Gone iPhone', 'before: the card names a phone that isn\'t paired');

  const server = { handlers: new Map(), sessions: new Set(), handle(t, fn) { this.handlers.set(t, fn); } };
  const sync = new PhoneSync(store, server, { list: () => [], scopes: () => [] }, { getWorkspace: () => ws }).start();
  cleanups.push(() => sync.stop());
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))).sort(), ['x.com/one', 'y.com/two'], 'only paired phones\' rows are left');
  assert.equal(held.loadHeld(ws.home)['phone~example.com/clicker'].allowedOn, undefined, 'the hold was worked out again');
  assert.ok(held.loadHeld(ws.home)['phone~example.com/clicker'], 'and still waits');

  // the computer's key gone from the keyring: turning the link on makes a new one, and nobody is paired to it
  fs.writeFileSync(path.join(path.dirname(chain.bin), 'items.json'), '{}');
  assert.deepEqual(await store.setOn(true), { on: true, created: true });
  assert.deepEqual(store.list(), []);
  assert.equal(fs.existsSync(file), false, 'their hints went with them');
});

// ---------------------------------------------------------------- "500 mods" is a cap on the computer

test('a phone that never ends its syncs stops at 500 files on the computer: its next new mod is refused (too-big), and so is a copy kept beside a conflict', async () => {
  const s = setup();
  const batch = (r) => Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`site${r}-${i % 50}.example.com/m${r}x${i}`, css(`m${i}`, i)]));
  const refused = [];
  for (let r = 0; r < 2; r++) {
    s.clock.t += 1500;
    const phone = batch(r);
    const plan = await s.ask({ t: 'sync.begin', mods: s.rows(phone) });
    assert.equal(plan.want.length, 500);
    // (no sync.end: the base never moves, so the computer never reads round 0's mods as deleted on the phone)
    for (const w of plan.want) {
      try { await s.ask({ t: 'sync.put', syncId: plan.syncId, mod: w.id, code: phone[w.id] }); } catch (e) { assert.ok(fails('too-big')(e), e.message); refused.push(e.message); }
    }
  }
  assert.equal(s.twinFiles(), 500, 'the twins hold 500 mod files, not 1,000');
  assert.equal(refused.length, 500, 'every new mod of the second round was refused');
  assert.match(refused[0], /more than 500 phone mods on the computer/);
  assert.equal(s.kept('history'), 500, 'and a refused mod left nothing in history');
  // a different revision claimed for mods the computer has, with no base: a conflict, whose computer version would
  // be a new file beside it. Not past 500 either: neither side's version is taken (nothing lost), and it's said
  s.clock.t += 1500;
  const mine = Object.fromEntries(Object.keys(batch(0)).slice(0, 20).map((id) => [id, css('other', 999)]));
  const plan = await s.ask({ t: 'sync.begin', mods: s.rows(mine) });
  assert.equal(s.twinFiles(), 500);
  assert.equal(plan.want.filter((w) => w.conflict).length, 0);
  assert.equal(plan.skipped.filter((x) => /couldn't keep both/.test(x.why)).length, 20);
  // a change to a mod that's there is no new file: taken as before (deleting makes room: the honest phone below)
  s.clock.t += 1500;
  await s.ask({ t: 'sync.begin', mods: s.rows(batch(0)) }); // (all the same on both sides: the base)
  s.clock.t += 1500;
  const id = Object.keys(batch(0))[0];
  const edit = { ...batch(0), [id]: css('edited', 7) };
  const p2 = await s.ask({ t: 'sync.begin', mods: s.rows(edit) });
  assert.deepEqual(p2.want, [{ id }]);
  await s.ask({ t: 'sync.put', syncId: p2.syncId, mod: id, code: edit[id] });
  assert.equal(fs.readFileSync(path.join(s.ws.modsDir, `phone~${id}.js`), 'utf8'), edit[id]);
  assert.equal(s.twinFiles(), 500);
});

test('what the sync leaves behind for the twins is capped as well: 5,000 entries in history and trash together, in the 30 days they are kept', async () => {
  const s = setup();
  // a phone that changes all its 50 mods at every sync: each change keeps the version before in history
  const phone = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`example.com/m${i}`, css(`m${i}`, 0)]));
  let rounds = 0;
  let refusal = null;
  for (; rounds < 200 && !refusal; rounds++) {
    for (const id of Object.keys(phone)) phone[id] = css(id, rounds);
    try { await s.round(phone); } catch (e) { refusal = e; }
  }
  assert.ok(refusal, 'a phone that keeps changing its mods is refused in the end');
  assert.ok(fails('too-big')(refusal), refusal.message);
  assert.match(refusal.message, /5000/);
  assert.equal(s.kept('history'), 5000);
  assert.equal(rounds, 101, '50 new mods, then 99 rounds of 50 changes: the 101st round\'s first change is one too many');
  // deleting still works at the cap (it adds nothing new; the trash keeps the files), and what's deleted counts
  s.clock.t += 1500;
  const plan = await s.ask({ t: 'sync.begin', mods: [] });
  await s.ask({ t: 'sync.end', syncId: plan.syncId, have: [] });
  assert.equal(s.twinFiles(), 0);
  assert.equal(s.kept('trash'), 50);
  await assert.rejects(s.round({ 'example.com/new': css('new') }), fails('too-big'));
  // 30 days on, what was kept isn't kept any more (history.js, trash.js: 30 days): the phone syncs again
  s.clock.t += 31 * DAY;
  await s.round({ 'example.com/new': css('new') });
  assert.equal(s.twinFiles(), 1);
});

test('the size of what the sync leaves behind is capped too (160 MB): versions replaced and mods deleted, counted where they are kept', async () => {
  const s = setup();
  const phone = { 'example.com/a': css('a', 0) };
  await s.round(phone);
  // (sparse files stand in for 159 MB of versions the sync replaced and of twin mods deleted: nothing that size is written)
  const stamp = new Date(s.clock.t).toISOString().replace(/[-:.]/g, '');
  const sparse = (file, size) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.closeSync(fs.openSync(file, 'w')); fs.truncateSync(file, size); };
  const MB = 1024 * 1024;
  for (let i = 0; i < 100; i++) {
    sparse(path.join(s.ws.home, 'history', 'phone~example.com', `big${i}@${stamp}.js`), MB);
    fs.writeFileSync(path.join(s.ws.home, 'history', 'phone~example.com', `big${i}@${stamp}.source`), 'phone');
  }
  for (let i = 0; i < 59; i++) sparse(path.join(s.ws.home, 'trash', 'phone~example.com', `gone${i}@${stamp}.js`), MB);
  // what a chat on the computer replaced in a twin isn't the sync's, nor is a desktop site's history or trash
  sparse(path.join(s.ws.home, 'history', 'phone~example.com', `chat@${stamp}.js`), 50 * MB);
  fs.writeFileSync(path.join(s.ws.home, 'history', 'phone~example.com', `chat@${stamp}.source`), 'chat');
  sparse(path.join(s.ws.home, 'trash', 'example.com', `desk@${stamp}.js`), 50 * MB);
  // 159 MB kept: a change whose version before is under 1 MB still fits...
  const big = (n) => mod('a', `// ${'x'.repeat(600 * 1024)}\nvar n = ${n};`);
  phone['example.com/a'] = big(1);
  await s.round(phone);
  phone['example.com/a'] = big(2); // (the version before: 600 KB, kept: 159.6 MB)
  await s.round(phone);
  // ...and the next one doesn't (another 600 KB would make it 160.2 MB)
  phone['example.com/a'] = big(3);
  await assert.rejects(s.round(phone), (e) => fails('too-big')(e) && /160 MB/.test(e.message));
  assert.equal(fs.readFileSync(path.join(s.ws.modsDir, 'phone~example.com', 'a.js'), 'utf8'), big(2), 'the computer\'s file is as it was');
});

test('an honest phone never meets the cap: 500 mods, 45 days of syncing, deleting and adding back, changing, one day all of it deleted and restored', async () => {
  const s = setup();
  const text = (i, v = 0) => css(`m${i}`, v);
  const phone = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`site${i % 40}.example.com/m${i}`, text(i)]));
  await s.round(phone); // (the first sync: all 500 arrive)
  assert.equal(s.twinFiles(), 500);
  const idOf = (i) => `site${i % 40}.example.com/m${i}`;
  // (what's kept for the twins within its 30 days, counted here from the files' own stamps: history and trash)
  const keptNow = () => {
    let n = 0;
    for (const what of ['history', 'trash']) {
      const dir = path.join(s.ws.home, what);
      for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.startsWith('phone~')) : []) {
        for (const name of fs.readdirSync(path.join(dir, f))) {
          const m = /@(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z\.(js|created)$/.exec(name);
          if (m && s.clock.t - Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) <= 30 * DAY) n++;
        }
      }
    }
    return n;
  };
  let most = 0;
  for (let day = 1; day <= 45; day++) {
    s.clock.t += DAY;
    const some = Array.from({ length: 10 }, (_, k) => (day * 10 + k) % 500);
    // at 500 mods: ten deleted and ten new ones in their place, in one sync (the deleted go to the trash first)
    for (const i of some) delete phone[idOf(i)];
    for (const i of some) phone[`site${i % 40}.example.com/again${day}-${i}`] = text(i, day);
    await s.round(phone);
    assert.equal(s.twinFiles(), 500);
    // later that day: the new ones deleted, the old ones added back, ten others changed
    for (const i of some) delete phone[`site${i % 40}.example.com/again${day}-${i}`];
    await s.round(phone);
    for (const i of some) phone[idOf(i)] = text(i);
    for (const i of some) phone[idOf((i + 250) % 500)] = text((i + 250) % 500, day);
    await s.round(phone);
    assert.equal(s.twinFiles(), 500);
    if (day === 30) {
      // everything deleted on the phone and restored there (Recently deleted): 500 to the trash, 500 back
      const all = { ...phone };
      for (const id of Object.keys(phone)) delete phone[id];
      await s.round(phone);
      assert.equal(s.twinFiles(), 0);
      Object.assign(phone, all);
      await s.round(phone);
      assert.equal(s.twinFiles(), 500);
    }
    most = Math.max(most, keptNow());
  }
  // (each day: 20 to the trash and 30 history entries; the day everything went and came back: 1,000 more; the
  // first sync's 500 are 30 days old by then)
  assert.equal(most, 2500, 'half of the 5,000 entries at the most');
});
