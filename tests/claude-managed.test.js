'use strict';
// Claude Code's managed settings (an organization's policy) against TRIF's side-panel runs
// (agents/claude-managed.js, claude.js preflight, runs.js): which settings loosen TRIF's limits (a run
// stops unless the user chose "Use Claude Code anyway"), which only break runs (stopped, with why), and
// which change nothing. Fixture files in scratch folders ($TRIF_CLAUDE_MANAGED_DIR, or `dir`): never the
// real system paths. Fake agents only.
const test = require('./on-windows')(__filename);
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { FakeExtension, tempDir, privDir } = require('./fake-extension');
const managed = require('../helper/lib/agents/claude-managed');
const claude = require('../helper/lib/agents/claude');
const consent = require('../helper/lib/withoutsandbox');

const cleanups = [];
test.after(async () => { for (const fn of cleanups.reverse()) { try { await fn(); } catch { /* ignore */ } } });

/** A scratch managed-settings folder: {file: settings} (names under managed-settings.d/ too). */
function fixture(files) {
  const dir = tempDir('cm-');
  for (const [name, value] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value));
  }
  return dir;
}
const check = (files, opts = {}) => managed.check({ dir: fixture(files), platform: 'darwin', ...opts });

test('claude-managed: the system paths, and the test folder used instead of them in tests', () => {
  assert.equal(managed.systemDir('darwin'), '/Library/Application Support/ClaudeCode');
  assert.equal(managed.systemDir('linux'), '/etc/claude-code');
  assert.ok(process.env.TRIF_CLAUDE_MANAGED_DIR && !process.env.TRIF_CLAUDE_MANAGED_DIR.startsWith('/Library'), 'tests never read the real ones');
  const none = managed.check({ dir: fixture({}) });
  assert.deepEqual([none.loosens, none.breaks, none.sources], [[], [], []]);
});

// Windows: Claude Code's managed settings there are files in C:\Program Files\ClaudeCode\
// and the registry's `Settings` value under HKLM\ and HKCU\SOFTWARE\Policies\ClaudeCode
// (code.claude.com/docs/en/managed-settings, "Where each mechanism stores the policy"). Stand-in folders for the
// folders, and the reg.exe stand-in for the registry: never the real ones.
const { makeFakeReg } = require('./fake-powershell');
const winCheck = ({ dirs = [], reg = makeFakeReg(), home = tempDir('cmh-') } = {}) =>
  managed.check({ dir: '', platform: 'win32', homedir: home, winDirs: dirs, regOpts: { run: reg.run } });
const LOOSE = { permissions: { allow: ['Bash'] } };
const FORBIDS = { allowManagedPermissionRulesOnly: true };
const POLICY = 'HKLM\\SOFTWARE\\Policies\\ClaudeCode';

test('claude-managed on Windows: the folders Claude Code reads (Program Files, never the legacy ProgramData)', () => {
  assert.deepEqual(managed.systemDirs('win32', { ProgramFiles: 'C:\\Program Files' }), ['C:\\Program Files\\ClaudeCode']);
  assert.deepEqual(managed.systemDirs('win32', { ProgramFiles: 'D:\\Programs' }), ['D:\\Programs\\ClaudeCode', 'C:\\Program Files\\ClaudeCode']);
  assert.deepEqual(managed.systemDirs('win32', {}), ['C:\\Program Files\\ClaudeCode']);
  assert.equal(managed.systemDir('win32', { ProgramFiles: 'C:\\Program Files' }), 'C:\\Program Files\\ClaudeCode');
  for (const env of [{}, { ProgramFiles: 'D:\\Programs', ProgramData: 'C:\\ProgramData' }]) assert.ok(!managed.systemDirs('win32', env).some((d) => /ProgramData/i.test(d)));
  assert.deepEqual(managed.systemDirs('darwin'), ['/Library/Application Support/ClaudeCode']);
});

test('claude-managed on Windows: managed files in each folder, as on the Mac (allows, forbids, absent, unreadable)', () => {
  // absent: nothing, and runs go on
  let r = winCheck({ dirs: [fixture({}), path.join(tempDir('cm-'), 'none')] });
  assert.deepEqual([r.loosens, r.breaks, r.sources, r.errors], [[], [], [], []]);
  // allows more than TRIF: in either folder, the file or a drop-in
  const a = fixture({ 'managed-settings.json': LOOSE });
  const b = fixture({ 'managed-settings.d/20-x.json': { permissions: { defaultMode: 'acceptEdits' } } });
  r = winCheck({ dirs: [a, b] });
  assert.ok(r.loosens.some((x) => /allow `Bash` without asking/.test(x)) && r.loosens.some((x) => /acceptEdits mode/.test(x)), r.loosens.join('; '));
  assert.deepEqual(r.sources, [path.join(a, 'managed-settings.json'), path.join(b, 'managed-settings.d', '20-x.json')]);
  // forbids what runs need: stopped
  r = winCheck({ dirs: [fixture({ 'managed-settings.json': FORBIDS })] });
  assert.match(r.breaks.join(), /ignore every permission rule but theirs/);
  // broken JSON: an error, as on the Mac (Claude Code itself won't start with it)
  r = winCheck({ dirs: [fixture({ 'managed-settings.json': '{ nope' })] });
  assert.match(r.errors.join(), /isn't valid JSON/);
  assert.deepEqual(r.breaks, []);
  // there but unreadable: no run on Windows (TRIF can't see what it allows); logged only on the Mac
  if (process.platform !== 'win32' && process.getuid && process.getuid() !== 0) {
    const u = fixture({ 'managed-settings.json': LOOSE, 'managed-settings.d/a.json': LOOSE });
    fs.chmodSync(path.join(u, 'managed-settings.json'), 0);
    fs.chmodSync(path.join(u, 'managed-settings.d'), 0);
    try {
      r = winCheck({ dirs: [u] });
      assert.match(r.breaks.join(), /^can’t be read by TRIF \(.*managed-settings\.json, .*managed-settings\.d\)$/);
      assert.deepEqual(r.unreadable, [path.join(u, 'managed-settings.json'), path.join(u, 'managed-settings.d')]);
      const mac = managed.check({ dir: u, platform: 'darwin' });
      assert.deepEqual(mac.breaks, []);
      assert.equal(mac.errors.length, 2);
      assert.match(claude.brokenMessage(r), /^Your organization's Claude Code settings can’t be read by TRIF \(.*\), so chats with Claude Code can't work in TRIF's side panel\./);
    } finally { fs.chmodSync(path.join(u, 'managed-settings.json'), 0o644); fs.chmodSync(path.join(u, 'managed-settings.d'), 0o755); }
  }
  // the server-managed cache, in the user's .claude folder, as elsewhere
  const home = tempDir('cmh-');
  fs.mkdirSync(path.join(home, '.claude'));
  fs.writeFileSync(path.join(home, '.claude', 'remote-settings.json'), JSON.stringify({ settings: LOOSE }));
  assert.ok(winCheck({ home }).loosens.length);
});

test('claude-managed on Windows: the registry\'s Settings value, HKLM and HKCU (allows, forbids, absent, unreadable, broken)', () => {
  // absent: no ClaudeCode key, or one without Settings
  let reg = makeFakeReg();
  assert.deepEqual(winCheck({ reg }), { loosens: [], breaks: [], sources: [], errors: [], unreadable: [], machine: false });
  reg.setValue(POLICY, 'Other', 'REG_SZ', '{}');
  assert.deepEqual(winCheck({ reg }).sources, []);
  // allows (REG_SZ), and its key is found by listing, never by reg.exe's (translated) "not found"
  reg = makeFakeReg();
  reg.setValue(POLICY, 'Settings', 'REG_SZ', JSON.stringify(LOOSE));
  let r = winCheck({ reg });
  assert.deepEqual(r.sources, [POLICY]);
  assert.match(r.loosens.join(), /allow `Bash` without asking/);
  assert.ok(reg.calls.some((c) => c.args[0] === 'query' && c.args[1] === 'HKLM\\SOFTWARE\\Policies' && c.args.length === 2));
  assert.equal(r.machine, true, 'a registry policy applies to every login: no personal-login offer');
  assert.ok(reg.calls.every((c) => ['query', 'export'].includes(c.args[0])), 'only reads');
  // forbids, as REG_EXPAND_SZ (hex(2) over several lines), with letters beyond ASCII
  reg = makeFakeReg();
  reg.setValue(POLICY, 'Settings', 'REG_EXPAND_SZ', JSON.stringify({ ...FORBIDS, env: { NOTE: 'Zoë’s policy, long enough to go over several lines of hex in the export' } }));
  r = winCheck({ reg });
  assert.match(r.breaks.join(), /ignore every permission rule but theirs/);
  // HKCU's (the user's own) is checked too
  reg = makeFakeReg();
  reg.setValue('HKCU\\SOFTWARE\\Policies\\ClaudeCode', 'Settings', 'REG_SZ', JSON.stringify(LOOSE));
  r = winCheck({ reg });
  assert.deepEqual(r.sources, ['HKCU\\SOFTWARE\\Policies\\ClaudeCode']);
  assert.ok(r.loosens.length);
  // broken (not a string, empty, not a JSON object): an error, as Claude Code refuses to start with it
  for (const [type, data, want] of [['REG_DWORD', 1, /isn't a string value/], ['REG_SZ', '  ', /is empty/], ['REG_SZ', '[1]', /isn't a JSON object/], ['REG_SZ', '{x', /isn't valid JSON/]]) {
    reg = makeFakeReg();
    reg.setValue(POLICY, 'Settings', type, data);
    r = winCheck({ reg });
    assert.match(r.errors.join(), want);
    assert.deepEqual([r.breaks, r.sources, r.unreadable], [[], [], []]);
  }
  // unreadable: the key there but access denied, a parent that can't be listed, or reg.exe not starting at all:
  // no run (fail closed)
  reg = makeFakeReg();
  reg.setValue(POLICY, 'Settings', 'REG_SZ', '{}');
  reg.deny(POLICY);
  r = winCheck({ reg });
  assert.deepEqual(r.unreadable, [POLICY]);
  assert.match(r.breaks.join(), /^can’t be read by TRIF \(HKLM\\SOFTWARE\\Policies\\ClaudeCode\)$/);
  reg = makeFakeReg();
  reg.deny('HKCU\\SOFTWARE');
  assert.deepEqual(winCheck({ reg }).unreadable, ['HKCU\\SOFTWARE\\Policies\\ClaudeCode']);
  reg = makeFakeReg();
  reg.broken = true;
  r = winCheck({ reg });
  assert.equal(r.unreadable.length, 2);
  assert.match(r.breaks.join(), /can’t be read by TRIF \(HKLM.*, HKCU.*\)/);
});

test('claude-managed on Windows: Program Files as 64-bit programs see it (ProgramW6432), when this Node is a 32-bit one', () => {
  // (a 32-bit node.exe's ProgramFiles is "Program Files (x86)"; Claude Code reads the real one)
  assert.deepEqual(managed.systemDirs('win32', { ProgramFiles: 'D:\\Program Files (x86)', ProgramW6432: 'D:\\Program Files' }),
    ['D:\\Program Files\\ClaudeCode', 'D:\\Program Files (x86)\\ClaudeCode', 'C:\\Program Files\\ClaudeCode']);
  assert.deepEqual(managed.systemDirs('win32', { ProgramFiles: 'C:\\Program Files', ProgramW6432: 'C:\\Program Files' }), ['C:\\Program Files\\ClaudeCode']);
});

// A policyHelper (code.claude.com/docs/en/settings-reference#policyhelper): a program the MDM profile, HKLM or a
// managed file names, whose output becomes the session's managed settings. TRIF can't know what it will say, so
// it counts as loosening (asked, as on the Mac). Claude Code ignores one in server-managed settings and in
// HKCU, and a bare string (no object, no path): so does TRIF.
test('claude-managed: a policyHelper (a program computes the policy): asked, from a file, the MDM profile or HKLM; not from HKCU or server-managed settings', () => {
  const HELPER = { policyHelper: { path: 'C:\\Tools\\claude-policy.exe', timeoutMs: 5000 } };
  const want = /^come from a program \(C:\\Tools\\claude-policy\.exe\) whose answer TRIF can’t check$/;
  // a managed file (the Mac and Windows)
  let r = check({ 'managed-settings.json': HELPER });
  assert.ok(r.loosens.some((x) => want.test(x)), r.loosens.join('; '));
  assert.deepEqual(r.breaks, []);
  r = winCheck({ dirs: [fixture({ 'managed-settings.d/10-helper.json': HELPER })] });
  assert.ok(r.loosens.some((x) => want.test(x)), r.loosens.join('; '));
  // HKLM: asked; HKCU: not (Claude Code never runs it from there)
  let reg = makeFakeReg();
  reg.setValue(POLICY, 'Settings', 'REG_SZ', JSON.stringify(HELPER));
  assert.ok(winCheck({ reg }).loosens.some((x) => want.test(x)));
  reg = makeFakeReg();
  reg.setValue('HKCU\\SOFTWARE\\Policies\\ClaudeCode', 'Settings', 'REG_SZ', JSON.stringify(HELPER));
  assert.deepEqual(winCheck({ reg }).loosens, []);
  // server-managed settings: not
  const home = tempDir('cmh-');
  fs.mkdirSync(path.join(home, '.claude'));
  fs.writeFileSync(path.join(home, '.claude', 'remote-settings.json'), JSON.stringify(HELPER));
  assert.deepEqual(winCheck({ home }).loosens, []);
  // a bare string, or no path: Claude Code drops the entry and runs no helper
  for (const policyHelper of ['C:\\Tools\\claude-policy.exe', {}, { path: '' }]) assert.deepEqual(check({ 'managed-settings.json': { policyHelper } }).loosens, []);
  // the Mac's MDM profile, in the test folder (a plist): asked too
  if (process.platform === 'darwin') {
    const d = fixture({});
    const plist = path.join(d, 'com.anthropic.claudecode.plist');
    require('child_process').execFileSync('/usr/bin/plutil', ['-create', 'xml1', plist]);
    require('child_process').execFileSync('/usr/bin/plutil', ['-insert', 'policyHelper', '-json', JSON.stringify({ path: '/usr/local/bin/claude-policy' }), plist]);
    assert.ok(managed.check({ dir: d, platform: 'darwin' }).loosens.some((x) => /^come from a program \(\/usr\/local\/bin\/claude-policy\)/.test(x)));
  }
  // the chat's message, as for any loosening setting
  assert.match(claude.withoutSandboxMessage(check({ 'managed-settings.json': HELPER })), /^Your organization's Claude Code settings come from a program \(C:\\Tools\\claude-policy\.exe\) whose answer TRIF can’t check, which replaces TRIF's sandbox/);
});

test('claude-managed on Windows, in tests: the folder stands in for every source, the registry\'s values as HKLM.Settings and HKCU.Settings', () => {
  assert.deepEqual(managed.check({ dir: fixture({}), platform: 'win32' }).sources, []);
  const r = managed.check({ dir: fixture({ 'HKLM.Settings': JSON.stringify(LOOSE), 'HKCU.Settings': JSON.stringify(FORBIDS) }), platform: 'win32' });
  assert.deepEqual(r.sources, [POLICY, 'HKCU\\SOFTWARE\\Policies\\ClaudeCode']);
  assert.ok(r.loosens.length && r.breaks.length);
  // (and on the Mac the registry is never read)
  assert.deepEqual(managed.check({ dir: fixture({ 'HKLM.Settings': JSON.stringify(LOOSE) }), platform: 'darwin' }).sources, []);
});

test('claude-managed: settings that loosen TRIF\'s limits', () => {
  const cases = [
    [{ sandbox: { enabled: false } }, /turn Claude Code’s sandbox off/],
    [{ sandbox: { filesystem: { disabled: true } } }, /limits on files/],
    [{ sandbox: { allowUnsandboxedCommands: true } }, /outside the sandbox/],
    [{ sandbox: { excludedCommands: ['trif'] } }, /run `trif` outside the sandbox/],
    [{ sandbox: { excludedCommands: ['ls:*', 'docker'] } }, /run `ls:\*` outside/],
    [{ sandbox: { excludedCommands: ['*'] } }, /`\*` outside/],
    [{ sandbox: { autoAllowBashIfSandboxed: true } }, /any command in the sandbox/],
    [{ sandbox: { network: { allowedDomains: ['github.com'] } } }, /reach github\.com on the network/],
    [{ sandbox: { network: { allowedDomains: ['a.com', 'b.com'] } } }, /reach 2 websites/],
    [{ sandbox: { network: { allowUnixSockets: ['/var/run/docker.sock'] } } }, /connections on this computer/],
    [{ sandbox: { network: { allowLocalBinding: true } } }, /connections on this computer/],
    [{ sandbox: { filesystem: { allowWrite: ['~/'] } } }, /write more folders/],
    [{ sandbox: { filesystem: { allowRead: ['~/Documents'] } } }, /read more folders/],
    [{ permissions: { allow: ['Bash'] } }, /allow `Bash` without asking/],
    [{ permissions: { allow: ['Bash(npm test:*)', 'Read(//Users/**)', 'mcp__github', 'Edit'] } }, /allow `Bash\(npm test:\*\)`, `Read\(\/\/Users\/\*\*\)`, `mcp__github` and 1 more/],
    [{ permissions: { additionalDirectories: ['/srv'] } }, /file tools into more folders/],
    [{ permissions: { defaultMode: 'bypassPermissions' } }, /bypassPermissions mode/],
    [{ permissions: { defaultMode: 'acceptEdits' } }, /acceptEdits mode/],
  ];
  for (const [settings, want] of cases) {
    const r = check({ 'managed-settings.json': settings });
    assert.equal(r.breaks.length, 0, JSON.stringify(settings));
    assert.equal(r.loosens.length, 1, `${JSON.stringify(settings)}: ${JSON.stringify(r.loosens)}`);
    assert.match(r.loosens[0], want, JSON.stringify(settings));
  }
  // failIfUnavailable false: nothing on macOS, whose sandbox is always there; on Linux it can be missing.
  assert.deepEqual(check({ 'managed-settings.json': { sandbox: { failIfUnavailable: false } } }).loosens, []);
  assert.match(check({ 'managed-settings.json': { sandbox: { failIfUnavailable: false } } }, { platform: 'linux' }).loosens[0], /when it can’t start/);
});

test('claude-managed: settings that only break runs, and ones that change nothing', () => {
  const breaks = [
    [{ allowManagedPermissionRulesOnly: true }, /ignore every permission rule but theirs/],
    [{ permissions: { defaultMode: 'plan' } }, /plan mode/],
    [{ sandbox: { filesystem: { allowManagedReadPathsOnly: true } } }, /`trif` can’t run/],
  ];
  for (const [settings, want] of breaks) {
    const r = check({ 'managed-settings.json': settings });
    assert.deepEqual(r.loosens, [], JSON.stringify(settings));
    assert.equal(r.breaks.length, 1, JSON.stringify(settings));
    assert.match(r.breaks[0], want);
  }
  // Nothing: tools runs don't have (WebFetch, WebSearch: left out by --tools, and denied by TRIF), what
  // only restricts, the organization's own commands, a sandbox on.
  const r = check({ 'managed-settings.json': {
    permissions: { allow: ['WebFetch', 'WebSearch', 'WebFetch(domain:github.com)', 'Task'], deny: ['Bash(curl:*)'], defaultMode: 'default', disableBypassPermissionsMode: 'disable' },
    sandbox: { enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false, excludedCommands: ['docker', 'git:*'], network: { allowManagedDomainsOnly: true } },
    allowManagedHooksOnly: true, hooks: { PreToolUse: [] }, apiKeyHelper: '/usr/local/bin/key', env: { HTTPS_PROXY: 'http://proxy:8080' }, model: 'opus',
  } });
  assert.deepEqual([r.loosens, r.breaks], [[], []]);
});

test('claude-managed: managed-settings.d drop-ins merge in order over the file; every source counts; broken files are reported', () => {
  // The drop-in turns the sandbox off after the file turned it on (later wins); lists combine.
  const r = check({
    'managed-settings.json': { sandbox: { enabled: true, network: { allowedDomains: ['a.com'] } } },
    'managed-settings.d/10-net.json': { sandbox: { network: { allowedDomains: ['b.com'] } } },
    'managed-settings.d/20-off.json': { sandbox: { enabled: false } },
    'managed-settings.d/.hidden.json': { permissions: { allow: ['Bash'] } },
    'managed-settings.d/notes.txt': 'not json',
  });
  assert.deepEqual(r.loosens, ['turn Claude Code’s sandbox off', 'let commands reach 2 websites on the network']);
  assert.equal(r.sources.length, 1);
  assert.match(r.sources[0], /managed-settings\.json, .*10-net\.json, .*20-off\.json$/);
  // A drop-in alone (no managed-settings.json) counts.
  assert.equal(check({ 'managed-settings.d/x.json': { sandbox: { enabled: false } } }).loosens.length, 1);
  // Server-managed settings (Claude Code's cache), wrapped or not, and the files: each on its own.
  const both = check({ 'remote-settings.json': { settings: { permissions: { allow: ['Bash'] } } }, 'managed-settings.json': { allowManagedPermissionRulesOnly: true } });
  assert.equal(both.loosens.length, 1);
  assert.equal(both.breaks.length, 1);
  assert.equal(check({ 'remote-settings.json': { sandbox: { enabled: false } } }).loosens.length, 1);
  // Broken: reported (Claude Code itself won't start with one), not taken as allowing anything.
  const bad = check({ 'managed-settings.json': '{ nope', 'managed-settings.d/a.json': '[1]', 'managed-settings.d/b.json': '' });
  assert.equal(bad.errors.length, 2, JSON.stringify(bad.errors));
  assert.deepEqual(bad.loosens, []);
  assert.deepEqual(managed.merge({ a: [1], b: { c: 1, d: 2 } }, { a: [1, 2], b: { d: 3 } }), { a: [1, 2], b: { c: 1, d: 3 } });
});

test('claude: the messages say what the organization\'s settings do', () => {
  const pre = { loosens: ['turn Claude Code’s sandbox off', 'let commands reach github.com on the network'], breaks: ['keep Claude Code in plan mode, where it can’t write mods'] };
  assert.equal(claude.withoutSandboxMessage(pre).split(', which')[0], "Your organization's Claude Code settings turn Claude Code’s sandbox off and let commands reach github.com on the network");
  assert.match(claude.brokenMessage(pre), /plan mode, where it can’t write mods, so chats with Claude Code can't work in TRIF's side panel\. Try another agent, or work with Claude Code in a terminal in ~\/\.trif\.$/);
  assert.match(claude.withoutSandboxMessage(pre), /A personal Claude Code login, or another agent, works with TRIF's sandbox\.$/);
  assert.equal(claude.orgBlockedMessage(), "Your company's Claude Code settings don't let Claude Code write mods or reach TRIF from the side panel, so chats can't work with them. Use a personal Claude Code login, try another agent, or work with Claude Code in a terminal in ~/.trif.");
  // No other agent by name.
  for (const t of [claude.withoutSandboxMessage(pre), claude.brokenMessage(pre), claude.orgBlockedMessage()]) assert.doesNotMatch(t, /Codex/, t);
  // Under the organization's settings, a tool result saying `trif` can't reach the helper.
  const line = JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content: "error: can't reach the helper through /b/r1: EACCES (has the agent run ended?)" }] } });
  assert.equal(claude.orgBlocked(line), 'helper');
  assert.equal(claude.orgBlocked(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: 'EROFS: read-only file system, open \'/u/.trif/sites/x.com/a.js\'' }] }] } })), 'write');
  assert.equal(claude.orgBlocked(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: '3 mods' }] } })), null);
});

// A policyHelper (code.claude.com/docs/en/settings-reference#policyhelper, read 11-27): a program the MDM profile
// or a managed file names, whose output becomes the session's managed settings. TRIF can't know what it will
// say, so it counts as loosening (asked: "Use Claude Code anyway"). Claude Code ignores one in server-managed
// settings, and an invalid entry (a bare string, no path): so does TRIF. (Brought over from windows-security
// 45b75e9, the Mac's half.)
test('claude-managed: a policyHelper (a program computes the policy): asked, from a managed file or the MDM profile; not from server-managed settings', () => {
  const HELPER = { policyHelper: { path: '/usr/local/bin/claude-policy', timeoutMs: 5000 } };
  const want = /^come from a program \(\/usr\/local\/bin\/claude-policy\) whose answer TRIF can’t check$/;
  // a managed file, or a drop-in beside it
  let r = check({ 'managed-settings.json': HELPER });
  assert.ok(r.loosens.some((x) => want.test(x)), r.loosens.join('; '));
  assert.deepEqual(r.breaks, []);
  r = check({ 'managed-settings.d/10-helper.json': HELPER });
  assert.ok(r.loosens.some((x) => want.test(x)), r.loosens.join('; '));
  // server-managed settings: not (Claude Code never runs it from there)
  assert.deepEqual(check({ 'remote-settings.json': HELPER }).loosens, []);
  assert.deepEqual(check({ 'remote-settings.json': { settings: HELPER } }).loosens, []);
  // a bare string, or no path: Claude Code drops the entry and runs no helper
  for (const policyHelper of ['/usr/local/bin/claude-policy', {}, { path: '' }, { path: 42 }]) assert.deepEqual(check({ 'managed-settings.json': { policyHelper } }).loosens, [], JSON.stringify(policyHelper));
  // the Mac's MDM profile, in the test folder (a plist): asked too
  if (process.platform === 'darwin') {
    const d = fixture({});
    const plist = path.join(d, 'com.anthropic.claudecode.plist');
    require('child_process').execFileSync('/usr/bin/plutil', ['-create', 'xml1', plist]);
    require('child_process').execFileSync('/usr/bin/plutil', ['-insert', 'policyHelper', '-json', JSON.stringify({ path: '/usr/local/bin/claude-policy' }), plist]);
    assert.ok(managed.check({ dir: d, platform: 'darwin' }).loosens.some((x) => want.test(x)));
  }
  // the chat's message, as for any loosening setting
  assert.match(claude.withoutSandboxMessage(check({ 'managed-settings.json': HELPER })), /^Your organization's Claude Code settings come from a program \(\/usr\/local\/bin\/claude-policy\) whose answer TRIF can’t check, which replaces TRIF's sandbox/);
});

// Settings on this computer (a managed file, a drop-in, the MDM profile) apply to every login, so a personal
// Claude Code login doesn't get TRIF's sandbox back: `machine`, and the message and the card say only "Another
// agent works with TRIF's sandbox." Server-managed settings follow the login: the personal login stays.
test('claude-managed: `machine` for a managed file or the MDM profile, not for server-managed settings; the message follows', () => {
  const OFF = { sandbox: { enabled: false } };
  assert.equal(check({ 'managed-settings.json': OFF }).machine, true);
  assert.equal(check({ 'managed-settings.d/20-off.json': OFF }).machine, true);
  assert.equal(check({ 'remote-settings.json': OFF }).machine, false);
  assert.equal(check({ 'remote-settings.json': OFF, 'managed-settings.json': { permissions: { allow: ['Bash'] } } }).machine, true);
  // (a file that only breaks runs, or changes nothing, beside server-managed loosening: still the login's)
  assert.equal(check({ 'remote-settings.json': OFF, 'managed-settings.json': { model: 'opus' } }).machine, false);
  assert.equal(check({}).machine, false);
  if (process.platform === 'darwin') {
    const d = fixture({});
    const plist = path.join(d, 'com.anthropic.claudecode.plist');
    require('child_process').execFileSync('/usr/bin/plutil', ['-create', 'xml1', plist]);
    require('child_process').execFileSync('/usr/bin/plutil', ['-insert', 'sandbox', '-json', JSON.stringify({ enabled: false }), plist]);
    assert.equal(managed.check({ dir: d, platform: 'darwin' }).machine, true);
  }
  const pre = { loosens: ['turn Claude Code’s sandbox off'], breaks: [] };
  assert.match(claude.withoutSandboxMessage({ ...pre, machine: true }), /in TRIF's side panel\. Another agent works with TRIF's sandbox\.$/);
  assert.doesNotMatch(claude.withoutSandboxMessage({ ...pre, machine: true }), /personal/);
  assert.match(claude.withoutSandboxMessage(pre), /A personal Claude Code login, or another agent, works with TRIF's sandbox\.$/);
});

// ---- through the helper, with a fake Claude Code

function fakeClaude() {
  return `#!${process.execPath}
'use strict';
const fs = require('fs');
const path = require('path');
const argv = process.argv.slice(2);
if (argv[0] === '--version') { console.log('2.1.319 (Claude Code)'); process.exit(0); }
if (argv[0] === 'auth') { console.log('{"loggedIn": true, "authMethod": "claude.ai"}'); process.exit(0); }
try { fs.readFileSync(0, 'utf8'); } catch {}
fs.mkdirSync(path.join(__dirname, 'calls'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'calls', Date.now() + '-' + process.pid), '');
const say = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
say({ type: 'system', subtype: 'init', session_id: 's1' });
say({ type: 'result', subtype: 'success', is_error: false, result: 'made the mod', session_id: 's1', total_cost_usd: 0 });
`;
}

function makeHome(managedFiles) {
  const home = tempDir();
  const bin = path.join(home, 'fakebin');
  fs.mkdirSync(bin);
  fs.mkdirSync(path.join(home, 'sites'));
  fs.writeFileSync(path.join(bin, 'claude'), fakeClaude(), { mode: 0o755 });
  fs.writeFileSync(path.join(privDir(home), 'config.json'), JSON.stringify({ env: { PATH: bin } }));
  const ext = new FakeExtension({ home, env: { TRIF_CLAUDE_MANAGED_DIR: fixture(managedFiles) } });
  cleanups.push(() => ext.close());
  ext.hello();
  return { home, bin, ext, calls: () => { try { return fs.readdirSync(path.join(bin, 'calls')).length; } catch { return 0; } } };
}
let reqN = 0;
async function extRequest(ext, cmd, args = {}) {
  const id = `c${++reqN}`;
  ext.send({ type: 'request', id, cmd, args });
  return ext.next((m) => m.type === 'response' && m.id === id);
}
const eventsOf = (ext, runId) => ext.messages.filter((m) => m.type === 'agentEvent' && m.runId === runId).map((m) => m.event);
const waitDone = (ext, runId) => ext.next((m) => m.type === 'agentEvent' && m.runId === runId && m.event.kind === 'done', { timeout: 20000 }).then((m) => m.event);
const START = { site: 'example.com', url: 'https://example.com/', tabId: 3, agent: 'claude', prompt: 'hide the banner' };

test('helper: Claude Code under managed settings that loosen TRIF\'s limits: stopped before it starts, the card; consent for claude (not codex) lets it go on, marked', async () => {
  const { home, ext, calls } = makeHome({ 'managed-settings.json': { sandbox: { enabled: false } } });
  consent.setAllowed(home, 'codex', true); // another agent's consent: not this one's
  const r1 = (await extRequest(ext, 'agent.start', START)).result.runId;
  const d1 = await waitDone(ext, r1);
  assert.deepEqual([d1.ok, d1.error], [false, { kind: 'sandbox', agent: 'claude' }]);
  const card = eventsOf(ext, r1).find((e) => e.kind === 'error');
  assert.equal(card.reason, 'sandbox');
  assert.equal(card.settingsName, 'Claude Code');
  assert.deepEqual(card.why, ['turn Claude Code’s sandbox off']);
  assert.equal(card.machine, true, 'a managed file: every login\'s');
  assert.doesNotMatch(card.message, /personal/);
  assert.equal(calls(), 0, 'Claude Code never started');

  assert.equal((await extRequest(ext, 'agent.withoutSandbox', { agent: 'claude', allow: true })).ok, true);
  const r2 = (await extRequest(ext, 'agent.start', START)).result.runId;
  const d2 = await waitDone(ext, r2);
  assert.equal(d2.ok, true, JSON.stringify(eventsOf(ext, r2)));
  assert.deepEqual(eventsOf(ext, r2).filter((e) => e.kind === 'sandbox'), [{ kind: 'sandbox', trif: false, agent: 'claude', name: 'Claude Code', settingsName: 'Claude Code' }]);
  assert.equal(calls(), 1);
});

test('helper: Claude Code under managed settings that only break runs: stopped with what they do, no card, no consent offered', async () => {
  const { home, ext, calls } = makeHome({ 'managed-settings.json': { allowManagedPermissionRulesOnly: true } });
  consent.setAllowed(home, 'claude', true); // even with it: the run couldn't work
  const r = (await extRequest(ext, 'agent.start', START)).result.runId;
  const d = await waitDone(ext, r);
  assert.equal(d.ok, false);
  assert.ok(!d.error, JSON.stringify(d));
  const errs = eventsOf(ext, r).filter((e) => e.kind === 'error');
  assert.equal(errs.length, 1);
  assert.equal(errs[0].reason, undefined);
  assert.match(errs[0].message, /^Your organization's Claude Code settings ignore every permission rule but theirs/);
  assert.equal(calls(), 0);
});
