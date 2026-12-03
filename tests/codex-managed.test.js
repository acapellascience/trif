'use strict';
// Codex's managed settings on the Mac (and Linux), an organization's: agents/codex-managed.js, codex.js and
// codex-oss.js preflight, runs.js. Codex applies them above the `-c` values TRIF uses to keep a run in its
// permission profile ("CLI --config overrides apply to the base, but managed layers override them":
// learn.chatgpt.com/docs/enterprise/managed-configuration, read 11-27), and TRIF doesn't parse TOML, so any of
// them with settings in it is asked about ("Use Codex anyway"), and one that's there but can't be read stops the
// run:
//   /etc/codex/requirements.toml, /etc/codex/managed_config.toml (legacy managed defaults; Unix)
//   /etc/codex/config.toml (system config: below `-c`, but it can add MCP servers and tools TRIF doesn't override)
//   the MDM profile, preference domain com.openai.codex, keys config_toml_base64 and requirements_toml_base64
//   (macOS: /Library/Managed Preferences/<user>/ and /Library/Managed Preferences/)
// Scratch folders only ($TRIF_CODEX_MANAGED_DIR, or `dir`): never the real paths or the real MDM profile.
const test = require('./on-windows')(__filename);
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { FakeExtension, tempDir, privDir } = require('./fake-extension');
const managed = require('../helper/lib/agents/codex-managed');
const codex = require('../helper/lib/agents/codex');
const codexOss = require('../helper/lib/agents/codex-oss');
const consent = require('../helper/lib/withoutsandbox');

const cleanups = [];
test.after(async () => { for (const fn of cleanups.reverse()) { try { await fn(); } catch { /* ignore */ } } });

const REQ = '# the company\'s\n[features]\nshell_tool = true\n';
const CFG = 'sandbox_mode = "danger-full-access"\n';
const PLIST = 'com.openai.codex.plist';
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const none = { loosens: [], breaks: [], sources: [], errors: [], unreadable: [], machine: false };

function fixture(files) {
  const dir = tempDir('xm-');
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}
/** A stand-in MDM profile in `dir` (the keys as given: strings, or anything plutil takes as JSON). */
function profile(dir, keys) {
  const plist = path.join(dir, PLIST);
  execFileSync('/usr/bin/plutil', ['-create', 'xml1', plist]);
  for (const [k, v] of Object.entries(keys)) execFileSync('/usr/bin/plutil', ['-insert', k, '-json', JSON.stringify(v), plist]);
  return plist;
}
const mac = (dir, opts = {}) => managed.check({ dir, platform: 'darwin', ...opts });
const onMac = { skip: process.platform === 'darwin' ? false : 'needs plutil (macOS)' };

test('codex-managed: where Codex keeps an organization\'s settings (the Mac, Linux, Windows), and the test folder used instead in tests', () => {
  assert.deepEqual(managed.files({ dir: '', platform: 'darwin' }), ['/etc/codex/requirements.toml', '/etc/codex/managed_config.toml', '/etc/codex/config.toml']);
  assert.deepEqual(managed.files({ dir: '', platform: 'linux' }), ['/etc/codex/requirements.toml', '/etc/codex/managed_config.toml', '/etc/codex/config.toml']);
  assert.deepEqual(managed.profiles({ dir: '', platform: 'darwin', user: 'tim' }), ['/Library/Managed Preferences/tim/com.openai.codex.plist', '/Library/Managed Preferences/com.openai.codex.plist']);
  assert.deepEqual(managed.profiles({ dir: '', platform: 'linux', user: 'tim' }), []);
  // Windows (as on windows-security): ProgramData's requirements.toml, the legacy managed_config.toml in the Codex folder
  assert.deepEqual(managed.files({ dir: '', platform: 'win32', env: { ProgramData: 'C:\\ProgramData' }, homedir: 'C:\\Users\\a' }), [
    'C:\\ProgramData\\OpenAI\\Codex\\requirements.toml',
    path.join('C:\\Users\\a', '.codex', 'managed_config.toml'),
  ]);
  assert.deepEqual(managed.profiles({ dir: '', platform: 'win32' }), []);
  // In tests: the folder stands in for every place
  const d = fixture({});
  assert.deepEqual(managed.files({ dir: d, platform: 'darwin' }), [path.join(d, 'requirements.toml'), path.join(d, 'managed_config.toml'), path.join(d, 'config.toml')]);
  assert.deepEqual(managed.profiles({ dir: d, platform: 'darwin' }), [path.join(d, PLIST)]);
  assert.ok(process.env.TRIF_CODEX_MANAGED_DIR && !process.env.TRIF_CODEX_MANAGED_DIR.startsWith('/etc'), 'tests never read the real ones');
});

test('codex-managed on Windows: another ProgramData and $CODEX_HOME are read beside the defaults; a managed_config.toml in the home\'s .codex is asked about', () => {
  assert.deepEqual(managed.files({ dir: '', platform: 'win32', env: { ProgramData: 'D:\\PD', CODEX_HOME: 'D:\\codex' }, homedir: 'C:\\Users\\a' }), [
    'D:\\PD\\OpenAI\\Codex\\requirements.toml',
    'C:\\ProgramData\\OpenAI\\Codex\\requirements.toml',
    path.join('D:\\codex', 'managed_config.toml'),
    path.join('C:\\Users\\a', '.codex', 'managed_config.toml'),
  ]);
  // the real places, as stand-ins: the home's .codex
  const home = fixture({ '.codex/managed_config.toml': CFG });
  const r = managed.check({ dir: '', platform: 'win32', env: { ProgramData: path.join(home, 'no-pd') }, homedir: home });
  assert.deepEqual(r.sources, [path.join(home, '.codex', 'managed_config.toml')]);
  assert.equal(r.machine, true);
  // the preflight's message names the Windows file as it is
  assert.equal(codex.brokenMessage({ breaks: ['can’t be read by TRIF (C:\\ProgramData\\OpenAI\\Codex\\requirements.toml)'] }),
    'Your organization\'s Codex settings can’t be read by TRIF (C:\\ProgramData\\OpenAI\\Codex\\requirements.toml), so chats with Codex can\'t work in TRIF\'s side panel. ' +
    'Try another agent, or work with Codex in a terminal in ~/.trif.');
});

test('codex-managed on the Mac: absent or only comments: nothing; a requirements.toml or managed_config.toml with settings: asked', () => {
  assert.deepEqual(mac(fixture({})), none);
  assert.deepEqual(mac(fixture({ 'requirements.toml': '# nothing yet\n\n   \n', 'managed_config.toml': '' })), none);
  const d = fixture({ 'requirements.toml': REQ });
  let r = mac(d);
  assert.deepEqual(r.sources, [path.join(d, 'requirements.toml')]);
  assert.deepEqual(r.loosens, [`on this computer (${path.join(d, 'requirements.toml')}) can change Codex’s tools and sandbox, which TRIF can’t check`]);
  assert.deepEqual(r.breaks, []);
  assert.equal(r.machine, true);
  const e = fixture({ 'requirements.toml': REQ, 'managed_config.toml': CFG });
  r = mac(e);
  assert.deepEqual(r.sources, [path.join(e, 'requirements.toml'), path.join(e, 'managed_config.toml')]);
  assert.equal(r.loosens.length, 1);
  assert.match(r.loosens[0], /requirements\.toml, .*managed_config\.toml\) can change/);
  // Linux reads the same files
  assert.deepEqual(managed.check({ dir: e, platform: 'linux' }).sources, r.sources);
});

test('codex-managed: /etc/codex/config.toml (system config) with settings: asked too; only comments: nothing; unreadable: stopped', () => {
  // (below `-c`, but it can add MCP servers, tools and features TRIF's `-c` values don't switch off)
  assert.deepEqual(mac(fixture({ 'config.toml': '# defaults\n' })), none);
  const d = fixture({ 'config.toml': '[mcp_servers.docs]\ncommand = "docs-mcp"\n' });
  const r = mac(d);
  assert.deepEqual(r.sources, [path.join(d, 'config.toml')]);
  assert.deepEqual(r.loosens, [`on this computer (${path.join(d, 'config.toml')}) can change Codex’s tools and sandbox, which TRIF can’t check`]);
  assert.equal(r.machine, true);
  assert.deepEqual(managed.check({ dir: d, platform: 'linux' }).sources, r.sources);
  if (!process.getuid || process.getuid() === 0) return;
  fs.chmodSync(path.join(d, 'config.toml'), 0);
  try { assert.deepEqual(mac(d).breaks, [`can’t be read by TRIF (${path.join(d, 'config.toml')})`]); } finally { fs.chmodSync(path.join(d, 'config.toml'), 0o644); }
});

test('codex-managed on the Mac: the MDM profile\'s config_toml_base64 and requirements_toml_base64: asked when they hold settings', onMac, () => {
  // nothing set, other keys, empty or comments-only payloads: nothing
  let d = fixture({});
  profile(d, { other_key: 'x', config_toml_base64: '', requirements_toml_base64: b64('# later\n') });
  assert.deepEqual(mac(d), none);
  // a payload with settings in it
  d = fixture({});
  const plist = profile(d, { requirements_toml_base64: b64(REQ) });
  let r = mac(d);
  assert.deepEqual(r.sources, [`${plist} (requirements_toml_base64)`]);
  assert.deepEqual(r.loosens, [`on this computer (${plist} (requirements_toml_base64)) can change Codex’s tools and sandbox, which TRIF can’t check`]);
  assert.deepEqual(r.breaks, []);
  d = fixture({ 'managed_config.toml': CFG });
  const p2 = profile(d, { config_toml_base64: b64(CFG), requirements_toml_base64: b64(REQ) });
  r = mac(d);
  assert.deepEqual(r.sources, [path.join(d, 'managed_config.toml'), `${p2} (config_toml_base64)`, `${p2} (requirements_toml_base64)`]);
  // a value that isn't a string: TRIF can't tell what Codex makes of it, so asked
  d = fixture({});
  profile(d, { config_toml_base64: { a: 1 } });
  assert.equal(mac(d).loosens.length, 1);
  // Linux: no profile read
  d = fixture({});
  profile(d, { requirements_toml_base64: b64(REQ) });
  assert.deepEqual(managed.check({ dir: d, platform: 'linux' }), none);
});

test('codex-managed: there but unreadable, or a profile TRIF can\'t read: no run (TRIF can\'t see what it changes)', { skip: !process.getuid || process.getuid() === 0 ? 'needs chmod and a user that it holds' : false }, () => {
  const d = fixture({ 'requirements.toml': REQ });
  fs.chmodSync(path.join(d, 'requirements.toml'), 0);
  try {
    const r = mac(d);
    assert.deepEqual(r.unreadable, [path.join(d, 'requirements.toml')]);
    assert.deepEqual(r.breaks, [`can’t be read by TRIF (${path.join(d, 'requirements.toml')})`]);
    assert.equal(r.errors.length, 1);
  } finally { fs.chmodSync(path.join(d, 'requirements.toml'), 0o644); }
  if (process.platform !== 'darwin') return;
  // a profile that isn't a plist
  const e = fixture({ [PLIST]: 'not a plist' });
  const r = mac(e);
  assert.deepEqual(r.unreadable, [path.join(e, PLIST)]);
  assert.deepEqual(r.breaks, [`can’t be read by TRIF (${path.join(e, PLIST)})`]);
});

test('codex and the open model: the preflight and its messages (asked: "Use Codex anyway", no personal login; unreadable: stopped)', () => {
  for (const a of [codex, codexOss]) {
    assert.equal(typeof a.preflight, 'function', a.id);
    // (with the tests' empty folder: nothing, so the other tests' runs go on)
    assert.deepEqual(a.preflight({}).loosens, [], a.id);
  }
  const d = fixture({ 'requirements.toml': REQ });
  const pre = codex.preflight({ dir: d, platform: 'darwin' });
  const want = `Your organization's Codex settings on this computer (${path.join(d, 'requirements.toml')}) can change Codex’s tools and sandbox, which TRIF can’t check, so TRIF stopped the run before Codex started. ` +
    'To let Codex work under your company\'s settings instead, choose “Use Codex anyway” in TRIF\'s side panel. Another agent works with TRIF\'s sandbox.';
  assert.equal(codex.withoutSandboxMessage(pre), want);
  assert.equal(codexOss.withoutSandboxMessage(pre), want);
  const broken = { breaks: ['can’t be read by TRIF (/etc/codex/requirements.toml)'] };
  const wantBroken = 'Your organization\'s Codex settings can’t be read by TRIF (/etc/codex/requirements.toml), so chats with Codex can\'t work in TRIF\'s side panel. ' +
    'Try another agent, or work with Codex in a terminal in ~/.trif.';
  assert.equal(codex.brokenMessage(broken), wantBroken);
  assert.equal(codexOss.brokenMessage(broken), wantBroken);
  for (const t of [want, wantBroken]) assert.doesNotMatch(t, /Claude|personal/, t);
});

// The card (extension/sidepanel.js sandboxCardText): "A personal Codex login … works with TRIF's sandbox" isn't
// true of settings on the computer, which apply to every login: then the card says only "Another agent works …"
// and shows what the settings are (the `why` line). Codex's own notice (no files seen: a ChatGPT workspace's
// requirements, say) keeps the sentence.
test('side panel: the "Use Codex anyway" card leaves out the personal login when the settings are on this computer', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'extension', 'sidepanel.js'), 'utf8');
  const grab = (start) => { const i = js.indexOf(start); assert.ok(i >= 0, start); const end = js.indexOf('\n}\n', i); return js.slice(i, end + 2); };
  const both = js.slice(js.indexOf('const both = '), js.indexOf('\n', js.indexOf('const both = ')));
  const { sandboxCardText } = require('vm').runInNewContext(`${both}\n${grab('function sandboxCardText(')}\n({ sandboxCardText })`);
  const why = [`on this computer (/etc/codex/requirements.toml) can change Codex’s tools and sandbox, which TRIF can’t check`];
  const files = sandboxCardText({ agent: 'codex', settingsName: 'Codex', why, machine: true });
  assert.match(files.text, /chats can’t work\)\. Another agent works with TRIF’s sandbox\.$/);
  assert.doesNotMatch(files.text, /personal/);
  assert.equal(files.why, 'Your company’s settings on this computer (/etc/codex/requirements.toml) can change Codex’s tools and sandbox, which TRIF can’t check.');
  assert.equal(files.go, 'Use Codex anyway');
  // Codex's own notice: as before
  assert.match(sandboxCardText({ agent: 'codex', settingsName: 'Codex', why: [] }).text, /A personal Codex login, or another agent, works with TRIF’s sandbox\.$/);
  assert.match(sandboxCardText({ agent: 'codex-oss', settingsName: 'Codex', why, machine: true }).text, /Another agent works with TRIF’s sandbox\.$/);
  // Claude Code's card: the personal login only for server-managed settings (no `machine`); a managed file or
  // the MDM profile applies to every login
  assert.match(sandboxCardText({ agent: 'claude', settingsName: 'Claude Code', why: ['turn Claude Code’s sandbox off'] }).text, /A personal Claude Code login, or another agent, works/);
  const cc = sandboxCardText({ agent: 'claude', settingsName: 'Claude Code', why: ['turn Claude Code’s sandbox off'], machine: true });
  assert.match(cc.text, /chats can’t work\)\. Another agent works with TRIF’s sandbox\.$/);
  assert.equal(cc.why, 'Your company’s settings turn Claude Code’s sandbox off.');
});

// ---- through the helper, with a fake Codex (that would just work)

function fakeCodex() {
  return `#!${process.execPath}
'use strict';
const fs = require('fs');
const path = require('path');
const argv = process.argv.slice(2);
if (argv[0] === '--version') { console.log('codex-cli 0.166.0'); process.exit(0); }
if (argv[0] === 'login') { console.log('Logged in using ChatGPT'); process.exit(0); }
try { fs.readFileSync(0, 'utf8'); } catch {}
fs.mkdirSync(path.join(__dirname, 'calls'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'calls', Date.now() + '-' + process.pid), '');
const say = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
say({ type: 'thread.started', thread_id: 't1' });
say({ type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'made the mod' } });
say({ type: 'turn.completed', usage: {} });
`;
}

function makeHome(managedFiles) {
  const home = tempDir();
  const bin = path.join(home, 'fakebin');
  fs.mkdirSync(bin);
  fs.mkdirSync(path.join(home, 'sites'));
  fs.writeFileSync(path.join(bin, 'codex'), fakeCodex(), { mode: 0o755 });
  fs.writeFileSync(path.join(privDir(home), 'config.json'), JSON.stringify({ env: { PATH: bin } }));
  const managedDir = fixture(managedFiles);
  const ext = new FakeExtension({ home, env: { TRIF_CODEX_MANAGED_DIR: managedDir } });
  cleanups.push(() => ext.close());
  ext.hello();
  return { home, ext, managedDir, calls: () => { try { return fs.readdirSync(path.join(bin, 'calls')).length; } catch { return 0; } } };
}
let reqN = 0;
async function extRequest(ext, cmd, args = {}) {
  const id = `x${++reqN}`;
  ext.send({ type: 'request', id, cmd, args });
  return ext.next((m) => m.type === 'response' && m.id === id);
}
const eventsOf = (ext, runId) => ext.messages.filter((m) => m.type === 'agentEvent' && m.runId === runId).map((m) => m.event);
const waitDone = (ext, runId) => ext.next((m) => m.type === 'agentEvent' && m.runId === runId && m.event.kind === 'done', { timeout: 20000 }).then((m) => m.event);
const START = { site: 'example.com', url: 'https://example.com/', tabId: 3, agent: 'codex', prompt: 'hide the banner' };

test('helper: Codex with an organization\'s requirements.toml on the computer: stopped before it starts, the card (why, on this computer); consent lets it go on, marked', async () => {
  const { home, ext, calls } = makeHome({ 'requirements.toml': REQ });
  const r1 = (await extRequest(ext, 'agent.start', START)).result.runId;
  const d1 = await waitDone(ext, r1);
  assert.deepEqual([d1.ok, d1.error], [false, { kind: 'sandbox', agent: 'codex' }]);
  const card = eventsOf(ext, r1).find((e) => e.kind === 'error');
  assert.equal(card.reason, 'sandbox');
  assert.equal(card.settingsName, 'Codex');
  assert.equal(card.machine, true);
  assert.equal(card.why.length, 1);
  assert.match(card.why[0], /^on this computer \(.*requirements\.toml\) can change Codex’s tools and sandbox, which TRIF can’t check$/);
  assert.match(card.message, /^Your organization's Codex settings on this computer/);
  assert.equal(calls(), 0, 'Codex never started');

  consent.setAllowed(home, 'codex', true);
  const r2 = (await extRequest(ext, 'agent.start', START)).result.runId;
  const d2 = await waitDone(ext, r2);
  assert.equal(d2.ok, true, JSON.stringify(eventsOf(ext, r2)));
  assert.equal(d2.withoutSandbox, true);
  assert.equal(calls(), 1);
});

test('helper: Codex with none of them: it runs, with no card', async () => {
  const { ext, calls } = makeHome({ 'requirements.toml': '# none yet\n' });
  const r = (await extRequest(ext, 'agent.start', START)).result.runId;
  const d = await waitDone(ext, r);
  assert.equal(d.ok, true, JSON.stringify(eventsOf(ext, r)));
  assert.ok(!eventsOf(ext, r).some((e) => e.kind === 'error' || e.kind === 'sandbox'));
  assert.equal(calls(), 1);
});

test('helper: Codex with one that can\'t be read: stopped, no card, whatever was allowed', { skip: !process.getuid || process.getuid() === 0 ? 'needs chmod and a user that it holds' : false }, async () => {
  const { home, ext, managedDir: d, calls } = makeHome({});
  fs.writeFileSync(path.join(d, 'requirements.toml'), REQ, { mode: 0 });
  cleanups.push(() => fs.chmodSync(path.join(d, 'requirements.toml'), 0o644));
  consent.setAllowed(home, 'codex', true);
  const r = (await extRequest(ext, 'agent.start', START)).result.runId;
  const done = await waitDone(ext, r);
  assert.equal(done.ok, false);
  const errs = eventsOf(ext, r).filter((e) => e.kind === 'error');
  assert.equal(errs.length, 1);
  assert.equal(errs[0].reason, undefined);
  assert.match(errs[0].message, /^Your organization's Codex settings can’t be read by TRIF \(.*requirements\.toml\), so chats with Codex can't work/);
  assert.equal(calls(), 0);
});
