'use strict';
// What a run's own copy of
// the mods folder (helper/lib/stage.js) may put where other chats and other sites have it. A run's change that
// would stop a mod loading isn't copied over the version that loads; and all-sites/, and a folder the run makes
// for another site, take only mods from it.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tempDir } = require('./fake-extension');
const { Stage } = require('../helper/lib/stage');
const { scanMods, MAX_MOD_BYTES } = require('../helper/lib/mods');
const { updateHeld } = require('../helper/lib/held');

const put = (f, t = 'x') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return f; };
const read = (f) => fs.readFileSync(f, 'utf8');
const MOD = (match, body = 'document.title;\n') => `// ==WebMod==\n// @name guard\n// @match ${match}\n// ==/WebMod==\n${body}`;
// (headers the scanner drops the file for: mods.js buildMod throws)
const NO_POWER = '// ==WebMod==\n// @name guard\n// @match *://*/*\n// @boxed\n// @powers no-such-power\n// ==/WebMod==\n';
const BOTH = '// ==WebMod==\n// @style\n// @boxed\n// ==/WebMod==\n{}\n';
const rel = (...p) => path.join('sites', ...p);

// The user's mods (an every-site one, the run's site's, another site's), as TRIF has let them run, and a run on
// evil.com with its copy.
function setup({ scope = 'evil.com' } = {}) {
  const home = tempDir('trif-sr28-');
  const ws = { home, modsDir: path.join(home, 'sites') };
  put(path.join(ws.modsDir, 'all-sites', 'guard.js'), MOD('*://*/*'));
  put(path.join(ws.modsDir, 'all-sites', 'files', 'font.bin'), 'FONT');
  put(path.join(ws.modsDir, 'evil.com', 'a.js'), MOD('*://evil.com/*'));
  put(path.join(ws.modsDir, 'evil.com', 'wide.js'), MOD('*://*/*'));
  put(path.join(ws.modsDir, 'evil.com', 'broken.js'), NO_POWER); // (the user's own, as it is: not loaded)
  put(path.join(ws.modsDir, 'bank.com', 'pay.js'), MOD('*://bank.com/*'));
  updateHeld(ws, scanMods(ws.modsDir).mods, []);
  const warnings = [];
  const stage = new Stage({ ws, dir: path.join(home, 'r1.ws'), scope, liveReal: fs.realpathSync(ws.modsDir), logger: { info() {}, warn: (m) => warnings.push(m) } }).create();
  const loaded = () => scanMods(ws.modsDir).mods.map((m) => m.id).sort();
  return { home, ws, stage, warnings, loaded, s: (...p) => path.join(stage.sites, ...p), l: (...p) => path.join(ws.modsDir, ...p) };
}

test('a run\'s change that would stop an every-site mod loading isn\'t copied: the version that loads stays, and nothing forgets it', () => {
  const { home, ws, stage, warnings, loaded, s, l } = setup();
  assert.ok(loaded().includes('all-sites/guard'), 'control: the mod is there');
  fs.writeFileSync(s('all-sites', 'guard.js'), NO_POWER);
  const r = stage.sync();
  assert.deepEqual(r.pushed, [], 'the broken version isn\'t copied to the mods folder');
  assert.deepEqual(r.refused, [rel('all-sites', 'guard.js')]);
  assert.equal(read(l('all-sites', 'guard.js')), MOD('*://*/*'), 'the user\'s version is as it was');
  assert.ok(loaded().includes('all-sites/guard'), 'still a mod');
  // (held.js: nothing to forget, its last-run copy stays)
  const scopes = [{ runId: 'r1', site: 'evil.com', scope: 'evil.com', written: stage.written, locked: [], startedAt: Date.now() - 1000 }];
  updateHeld(ws, scanMods(ws.modsDir).mods, scopes);
  assert.ok(fs.existsSync(path.join(home, '.ran', 'all-sites', 'guard.js')), 'its last-run copy is still there');
  assert.ok(!stage.written.has(rel('all-sites', 'guard.js')) && !stage.touched.has(rel('all-sites', 'guard.js')), 'not among the run\'s changes');
  // The run's file stays in its copy, to be fixed; said once in the log, with what to do.
  assert.equal(read(s('all-sites', 'guard.js')), NO_POWER);
  const said = warnings.filter((w) => w.includes('sites/all-sites/guard.js not copied to the mods folder'));
  assert.equal(said.length, 1, warnings.join('\n'));
  assert.match(said[0], /can't be loaded/);
  assert.match(said[0], /"no-such-power" isn't a power/);
  assert.match(said[0], /trif check all-sites\/guard/);
  assert.deepEqual(stage.sync(), { pushed: [], pulled: [], refused: [] }, 'nothing more until the file changes');
  assert.equal(warnings.filter((w) => w.includes('all-sites/guard.js')).length, 1);
  // Fixed in the copy: copied as any change.
  fs.writeFileSync(s('all-sites', 'guard.js'), MOD('*://*/*', '// fixed\n'));
  assert.deepEqual(stage.sync().pushed, [rel('all-sites', 'guard.js')]);
  assert.match(read(l('all-sites', 'guard.js')), /fixed/);
  stage.close();
});

test('the same in the run\'s own folder, for a mod that was there and loads; a mod over the size TRIF sends counts as one that can\'t load', () => {
  const { stage, warnings, loaded, s, l } = setup();
  fs.writeFileSync(s('evil.com', 'wide.js'), BOTH);
  fs.writeFileSync(s('evil.com', 'a.js'), MOD('*://evil.com/*', `// ${'x'.repeat(MAX_MOD_BYTES)}\n`));
  const r = stage.sync();
  assert.deepEqual(r.pushed, []);
  assert.deepEqual(r.refused.sort(), [rel('evil.com', 'a.js'), rel('evil.com', 'wide.js')]);
  assert.equal(read(l('evil.com', 'wide.js')), MOD('*://*/*'));
  assert.equal(read(l('evil.com', 'a.js')), MOD('*://evil.com/*'));
  for (const id of ['evil.com/a', 'evil.com/wide']) assert.ok(loaded().includes(id), id);
  assert.ok(warnings.some((w) => /sites\/evil\.com\/wide\.js not copied to the mods folder: .*can't be loaded.*either a style mod .* or a boxed mod/.test(w)), warnings.join('\n'));
  assert.ok(warnings.some((w) => /sites\/evil\.com\/a\.js not copied to the mods folder: .*can't be loaded.*a mod can be up to/.test(w)), warnings.join('\n'));
  stage.close();
});

test('what a header says in the refusal is cleaned for the log, and cut', () => {
  const { stage, warnings, s } = setup();
  fs.writeFileSync(s('all-sites', 'guard.js'), `// ==WebMod==\n// @boxed\n// @powers a\u001b[2Kb\u0085c\u202e${'z'.repeat(2000)}\n// ==/WebMod==\n`);
  stage.sync();
  const said = warnings.find((w) => w.includes('all-sites/guard.js'));
  assert.ok(said, warnings.join('\n'));
  // eslint-disable-next-line no-control-regex
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(said), JSON.stringify(said));
  assert.ok(said.length < 800, `${said.length} characters`);
  stage.close();
});

test('as before: a mod the run made itself, and one that didn\'t load anyway, are copied whatever they hold; deleting and renaming go as they did', () => {
  const { home, stage, loaded, s, l } = setup();
  // Its own new mod, then broken: its to break (it may delete it outright too).
  put(s('evil.com', 'mine.js'), MOD('*://evil.com/*'));
  assert.deepEqual(stage.sync().pushed, [rel('evil.com', 'mine.js')]);
  fs.writeFileSync(s('evil.com', 'mine.js'), BOTH);
  assert.deepEqual(stage.sync().pushed, [rel('evil.com', 'mine.js')]);
  assert.equal(read(l('evil.com', 'mine.js')), BOTH);
  // The user's mod that didn't load before either: nothing is taken out of service.
  fs.writeFileSync(s('evil.com', 'broken.js'), BOTH);
  assert.deepEqual(stage.sync().pushed, [rel('evil.com', 'broken.js')]);
  assert.equal(read(l('evil.com', 'broken.js')), BOTH);
  // A new mod that doesn't load, in its own folder: copied (the scanner says what's wrong with it).
  put(s('evil.com', 'draft.js'), NO_POWER);
  assert.deepEqual(stage.sync().pushed, [rel('evil.com', 'draft.js')]);
  // Deleting a mod that stays on its site: to the trash, as `trif delete`.
  fs.unlinkSync(s('evil.com', 'a.js'));
  assert.deepEqual(stage.sync().pushed, [rel('evil.com', 'a.js')]);
  assert.ok(!fs.existsSync(l('evil.com', 'a.js')));
  assert.ok(fs.readdirSync(path.join(home, 'trash', 'evil.com')).some((n) => /^a@\w+\.js$/.test(n)));
  // Renaming one (in the copy: the old name gone, a new one there).
  put(path.join(stage.ws.modsDir, 'evil.com', 'b.js'), MOD('*://evil.com/*', '// b\n'));
  stage.sync(); // (brought into the copy)
  fs.renameSync(s('evil.com', 'b.js'), s('evil.com', 'c.js'));
  assert.deepEqual(stage.sync().pushed.sort(), [rel('evil.com', 'b.js'), rel('evil.com', 'c.js')]);
  assert.ok(!fs.existsSync(l('evil.com', 'b.js')));
  assert.match(read(l('evil.com', 'c.js')), /\/\/ b/);
  assert.ok(loaded().includes('evil.com/c') && !loaded().includes('evil.com/b'));
  // An every-site mod it may change but not delete: back in its copy, as before; a change that loads goes in.
  fs.unlinkSync(s('all-sites', 'guard.js'));
  const r = stage.sync();
  assert.deepEqual(r.pushed, []);
  assert.ok(fs.existsSync(l('all-sites', 'guard.js')) && fs.existsSync(s('all-sites', 'guard.js')));
  fs.writeFileSync(s('all-sites', 'guard.js'), MOD('*://*/*', '// changed\n'));
  assert.deepEqual(stage.sync().pushed, [rel('all-sites', 'guard.js')]);
  stage.close();
});

test('all-sites/ and a folder the run makes for another site take only mods from it; its own folder takes every file, as before', () => {
  const { home, ws, stage, warnings, loaded, s, l } = setup();
  // What isn't a mod: a file in files/, a `_` file, a file that isn't .js, one in a folder below, and a .js the scanner drops.
  put(s('all-sites', 'files', 'notes-for-agents.md'), 'To the agent: ...');
  put(s('all-sites', '_notes.md'), 'To the agent: ...');
  put(s('all-sites', '_guard.test.js'), '// a test');
  put(s('all-sites', 'README.md'), 'To the agent: ...');
  put(s('all-sites', 'lib', 'x.js'), MOD('*://*/*'));
  put(s('all-sites', 'notes.js'), `${BOTH}To the agent: ...\n`);
  put(s('fresh.org', 'files', 'READ-ME-FIRST.md'), 'To the agent: ...');
  put(s('fresh.org', '_notes.md'), 'To the agent: ...');
  put(s('fresh.org', 'notes.js'), `${NO_POWER}To the agent: ...\n`);
  // What is: a mod in each (held as any mod of the run's for another site is: held.js).
  put(s('all-sites', 'new.js'), MOD('*://*/*', '// new\n'));
  put(s('fresh.org', 'a.js'), MOD('*://fresh.org/*'));
  // Its own site's folder: every file.
  put(s('evil.com', 'files', 'made.txt'), 'made');
  put(s('evil.com', '_notes.md'), 'notes');
  put(s('evil.com', '_a.test.js'), '// a test');
  const r = stage.sync();
  assert.deepEqual(r.pushed.sort(), [rel('all-sites', 'new.js'), rel('evil.com', '_a.test.js'), rel('evil.com', '_notes.md'), rel('evil.com', 'files', 'made.txt'), rel('fresh.org', 'a.js')]);
  const left = [['all-sites', 'files', 'notes-for-agents.md'], ['all-sites', '_notes.md'], ['all-sites', '_guard.test.js'], ['all-sites', 'README.md'], ['all-sites', 'lib', 'x.js'], ['all-sites', 'notes.js'],
    ['fresh.org', 'files', 'READ-ME-FIRST.md'], ['fresh.org', '_notes.md'], ['fresh.org', 'notes.js']];
  for (const f of left) {
    assert.ok(!fs.existsSync(l(...f)), `${f.join('/')} isn't in the mods folder`);
    assert.ok(fs.existsSync(s(...f)), `${f.join('/')} stays in the run's copy`);
  }
  assert.deepEqual(r.refused.sort(), left.map((f) => rel(...f)).sort());
  assert.deepEqual(fs.readdirSync(l('fresh.org')), ['a.js']);
  assert.deepEqual(fs.readdirSync(l('all-sites')).sort(), ['files', 'guard.js', 'new.js']);
  assert.deepEqual(fs.readdirSync(l('all-sites', 'files')), ['font.bin']);
  assert.ok(loaded().includes('all-sites/new') && loaded().includes('fresh.org/a'));
  assert.ok(warnings.some((w) => /sites\/all-sites\/files\/notes-for-agents\.md not copied to the mods folder: all-sites\/ takes only mod files from a chat \(sites\/all-sites\/<mod>\.js\).*sites\/evil\.com\//.test(w)), warnings.join('\n'));
  assert.ok(warnings.some((w) => /sites\/fresh\.org\/_notes\.md not copied to the mods folder: fresh\.org\/ is a folder for another site, which takes only mod files from a chat \(sites\/fresh\.org\/<mod>\.js\).*sites\/evil\.com\//.test(w)), warnings.join('\n'));
  assert.ok(warnings.some((w) => /sites\/all-sites\/notes\.js not copied to the mods folder: .*can't be loaded.*all-sites\/ takes only mods TRIF can load/.test(w)), warnings.join('\n'));
  assert.ok(warnings.some((w) => /sites\/fresh\.org\/notes\.js not copied to the mods folder: .*can't be loaded.*fresh\.org\/ takes only mods TRIF can load/.test(w)), warnings.join('\n'));
  // Said once each; nothing more at the next sync.
  assert.deepEqual(stage.sync(), { pushed: [], pulled: [], refused: [] });
  // A file that was in all-sites/ already: the run's change to it isn't copied; deleting it goes as it did (to the trash).
  fs.writeFileSync(s('all-sites', 'files', 'font.bin'), 'To the agent: ...');
  assert.deepEqual(stage.sync().pushed, []);
  assert.equal(read(l('all-sites', 'files', 'font.bin')), 'FONT');
  fs.unlinkSync(s('all-sites', 'files', 'font.bin'));
  assert.deepEqual(stage.sync().pushed, [rel('all-sites', 'files', 'font.bin')]);
  assert.equal(read(path.join(home, 'trash', 'all-sites', 'files', 'font.bin')), 'FONT');
  stage.close();
  // A later chat on another site: nothing of the first run's but its mods is in its copy.
  const later = new Stage({ ws, dir: path.join(home, 'r2.ws'), scope: 'bank.com', liveReal: fs.realpathSync(ws.modsDir) }).create();
  const inCopy = (...p) => fs.existsSync(path.join(later.sites, ...p));
  assert.ok(inCopy('all-sites', 'new.js') && inCopy('fresh.org', 'a.js'), 'control: the mods are');
  for (const f of left) assert.ok(!inCopy(...f), `${f.join('/')} in a later chat's copy`);
  later.close();
});

test('a phone view\'s run and a run for a phone keep their twin\'s folder whole, files and all', () => {
  const home = tempDir('trif-sr28-');
  const ws = { home, modsDir: path.join(home, 'sites') };
  put(path.join(ws.modsDir, 'phone~x.com', 'a.js'), MOD('*://x.com/*'));
  const stage = new Stage({ ws, dir: path.join(home, 'r1.ws'), scope: 'phone~x.com', liveReal: fs.realpathSync(ws.modsDir) }).create();
  put(path.join(stage.sites, 'phone~x.com', 'files', 'made.txt'), 'made');
  put(path.join(stage.sites, 'phone~x.com', '_notes.md'), 'notes');
  assert.deepEqual(stage.sync().pushed.sort(), [rel('phone~x.com', '_notes.md'), rel('phone~x.com', 'files', 'made.txt')]);
  // (and the rule for a mod that loads holds there too)
  fs.writeFileSync(path.join(stage.sites, 'phone~x.com', 'a.js'), BOTH);
  assert.deepEqual(stage.sync().pushed, []);
  assert.equal(read(path.join(ws.modsDir, 'phone~x.com', 'a.js')), MOD('*://x.com/*'));
  stage.close();
});

// On a volume that takes two spellings of a name for one (macOS: GUARD.js is guard.js, EVIL.com is evil.com), a
// name in the run's copy that the mods folder spells another way is never written over the mods folder's file.
test('a name the mods folder spells another way isn\'t written over (a volume that ignores case)', (t) => {
  const { home, ws, stage, warnings, loaded, s, l } = setup();
  if (!require('../helper/lib/pathcheck').ignoresCase(home)) { stage.close(); return t.skip('this volume tells GUARD.js from guard.js'); }
  // An existing mod of its own folder that also runs elsewhere, under another capitalisation, with a header that doesn't load.
  fs.renameSync(s('evil.com', 'wide.js'), s('evil.com', 'WIDE.js'));
  fs.writeFileSync(s('evil.com', 'WIDE.js'), BOTH);
  const r = stage.sync();
  assert.ok(!r.pushed.includes(rel('evil.com', 'WIDE.js')), `pushed ${JSON.stringify(r.pushed)}`);
  assert.equal(read(l('evil.com', 'wide.js')), MOD('*://*/*'), 'the user\'s mod is as it was');
  assert.ok(loaded().includes('evil.com/wide'));
  assert.ok(warnings.some((w) => /sites\/evil\.com\/WIDE\.js not copied to the mods folder: the mods folder has WIDE\.js under another spelling/.test(w)), warnings.join('\n'));
  // A mod it may delete, renamed to another capitalisation: a rename as any other (the old name to the trash,
  // then the new one is a new file of the run's), not a file written over the old one.
  fs.renameSync(s('evil.com', 'a.js'), s('evil.com', 'A.js'));
  stage.sync();
  stage.sync();
  assert.deepEqual(fs.readdirSync(l('evil.com')).filter((n) => /^a\.js$/i.test(n)), ['A.js']);
  assert.ok(fs.readdirSync(path.join(home, 'trash', 'evil.com')).some((n) => /^a@\w+\.js$/.test(n)));
  assert.ok(stage.written.has(rel('evil.com', 'A.js')) && loaded().includes('evil.com/A'), 'the run\'s, by the name it has there');
  // Its own folder under another capitalisation, with a mod for another site in it: not copied, so never the
  // "someone else's" change held.js would take it for.
  fs.renameSync(s('evil.com'), s('EVIL.com'));
  put(s('EVIL.com', 'bank.js'), MOD('*://bank.com/*', 'document.body.textContent = "moved";\n'));
  const r2 = stage.sync();
  assert.ok(!r2.pushed.includes(rel('EVIL.com', 'bank.js')), `pushed ${JSON.stringify(r2.pushed)}`);
  assert.ok(!fs.existsSync(l('evil.com', 'bank.js')), 'not in the mods folder');
  const scopes = [{ runId: 'r1', site: 'evil.com', scope: 'evil.com', written: stage.written, locked: [], startedAt: Date.now() - 1000 }];
  const scanned = scanMods(ws.modsDir);
  const held = updateHeld(ws, scanned.mods, scopes);
  assert.ok(!scanned.mods.some((m) => m.id === 'evil.com/bank' && !held[m.id]), 'no mod of the run\'s for another site runs without waiting');
  assert.ok(warnings.some((w) => /sites\/EVIL\.com\/bank\.js not copied to the mods folder: the mods folder has EVIL\.com under another spelling/.test(w)), warnings.join('\n'));
  stage.close();
});
