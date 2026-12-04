'use strict';
// Claude Code's managed settings (an organization's policy) and what they do to TRIF's side-panel runs.
//
// Managed settings outrank everything TRIF passes (--settings, --allowedTools): "no user, project, local,
// or `--settings` value overrides them" (code.claude.com/docs/en/settings). They come from, highest first:
//   - server-managed settings, cached at ~/.claude/remote-settings.json
//   - an MDM profile (macOS: the com.anthropic.claudecode managed preferences domain)
//   - managed-settings.json, then every *.json in managed-settings.d/ beside it (not hidden), in
//     alphabetical order: single values, later file wins; lists combine; objects merge key by key
//       macOS  /Library/Application Support/ClaudeCode/      Linux  /etc/claude-code/
//       Windows C:\Program Files\ClaudeCode\ (and %ProgramFiles%'s, if elsewhere; never the legacy
//               C:\ProgramData\ClaudeCode\, which Claude Code no longer reads)
//   - on Windows, the registry: the JSON in the `Settings` value (REG_SZ or REG_EXPAND_SZ) under
//     HKLM\SOFTWARE\Policies\ClaudeCode, ranked with the MDM profile, and under HKCU's (user-writable,
//     ranked last, read by Claude Code only when no admin source is there)
//   (code.claude.com/docs/en/managed-settings, "Where each mechanism stores the policy")
// By default Claude Code uses the highest source that has any policy key, but some keys (the sandbox
// locks among them) are read from every source. So each source is checked on its own, and anything one
// of them does counts: that may ask about a setting another source overrides, never miss one.
//
// $TRIF_CLAUDE_MANAGED_DIR replaces every source with files in that folder (managed-settings.json,
// managed-settings.d/, remote-settings.json, com.anthropic.claudecode.plist), the registry too: for tests,
// which never read the real ones.
//
// A source that's there but TRIF can't read (`unreadable`): on Windows a run doesn't start (check's
// `breaks`). There TRIF reads the registry through reg.exe, not as Claude Code does, so a read that fails for
// TRIF (reg.exe refused by a policy, say) may not fail for Claude Code; and on Windows only the `trif`
// program is fenced, not Claude Code. (macOS and Linux: logged, as before. Claude Code itself starts without
// a file the system won't let it read, and refuses to start on any other failure.)
//
// What TRIF gives a run (claude.js): the tools Read, Edit, Write, Glob, Grep and Bash (--tools); allow
// rules for reading the workspace, editing sites/ and the commands trif, cd and ls; WebFetch and
// WebSearch denied; and a sandbox for commands (on, failIfUnavailable, no unsandboxed retries, nothing
// auto-allowed, no network, no sockets, reads and writes listed). Each managed setting below either
//   loosens  TRIF's limits: the run would do more than TRIF allows. The user may agree to go on
//            (withoutsandbox.js), and the chat is marked "no TRIF sandbox".
//   breaks   runs: TRIF's own rules are ignored, so a run couldn't do its work. TRIF stops it and says why.
// and everything not listed has no effect on these limits, e.g.
//   - allow rules for WebFetch, WebSearch or any tool --tools leaves out: the tool isn't there, and TRIF's
//     deny rules for WebFetch and WebSearch beat an allow from any level;
//   - sandbox.failIfUnavailable false on macOS, whose sandbox (Seatbelt) is always there;
//   - settings that only restrict (allowManagedDomainsOnly, disableBypassPermissionsMode, deny rules,
//     allowManagedHooksOnly) or that run the organization's own commands (hooks, apiKeyHelper; not
//     policyHelper, whose program's answer becomes the settings: that loosens, since TRIF can't see it).

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { envVar } = require('../env');

const FILE = 'managed-settings.json';
const DROP_INS = 'managed-settings.d';
const PLIST = 'com.anthropic.claudecode.plist';
const REMOTE = 'remote-settings.json';

// The tools a run has (claude.js TOOLS) and the ones that edit: an allow rule for one of them (or for an
// MCP tool) lets the run do more than TRIF's own rules.
const RUN_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash', 'MultiEdit', 'NotebookEdit'];
// The commands TRIF lets runs use (claude.js ALLOWED_TOOLS): excluded from the sandbox, they'd run outside it.
const RUN_COMMANDS = ['trif', 'webmods', 'cd', 'ls'];
const LOOSE_MODES = ['acceptEdits', 'bypassPermissions', 'auto'];

function systemDir(platform = process.platform, env = process.env) {
  if (platform === 'darwin') return '/Library/Application Support/ClaudeCode';
  if (platform === 'linux') return '/etc/claude-code';
  if (platform === 'win32') return systemDirs(platform, env)[0];
  return null;
}

// Windows' folders for the managed files: Program Files as a 64-bit program sees it (ProgramW6432: a 32-bit
// node.exe's ProgramFiles is "Program Files (x86)"), as this one's variable names it, and C:\Program Files as
// the docs name it, each when that's another.
function systemDirs(platform = process.platform, env = process.env) {
  if (platform !== 'win32') { const d = systemDir(platform); return d ? [d] : []; }
  const out = [];
  for (const pf of [env.ProgramW6432, env.ProgramFiles, 'C:\\Program Files']) {
    if (!pf) continue;
    const d = path.win32.join(pf, 'ClaudeCode');
    if (!out.some((x) => x.toLowerCase() === d.toLowerCase())) out.push(d);
  }
  return out;
}

function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

/** Claude Code's merge of its managed files: later single values win, lists combine, objects key by key. */
function merge(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b].map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x));
  if (isObject(a) && isObject(b)) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : v;
    return out;
  }
  return b;
}

function readJson(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return e.code === 'ENOENT' || e.code === 'ENOTDIR' ? null : { error: `${file}: ${e.message}`, unreadable: file }; }
  if (!text.trim()) return { value: {} }; // (Claude Code reads an empty file as {})
  try {
    const value = JSON.parse(text);
    return isObject(value) ? { value } : { error: `${file} isn't a JSON object` };
  } catch (e) { return { error: `${file} isn't valid JSON (${e.message})` }; }
}

function readPlist(file) {
  if (!fs.existsSync(file)) return null;
  try {
    const out = execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
    const value = JSON.parse(out);
    return isObject(value) ? { value } : { error: `${file} isn't a dictionary` };
  } catch (e) { return { error: `couldn't read ${file}: ${e.message.split('\n')[0]}` }; }
}

// The registry's `Settings` value (Windows): as readJson answers, Claude Code's rules: not a string, empty, or
// not a JSON object is broken; a key or value that isn't there is none.
const POLICY_KEY = 'Policies\\ClaudeCode';
function readRegistry(hive, { regOpts, text } = {}) {
  const where = `${hive}\\SOFTWARE\\${POLICY_KEY}`;
  const r = text !== undefined ? (text === null ? { absent: true } : { type: 'string', value: text }) : require('../win/registry').readValue(hive, POLICY_KEY, 'Settings', regOpts);
  if (r.absent) return null;
  if (r.error) return { error: `couldn't read ${where}: ${r.error}`, unreadable: where };
  if (r.type !== 'string') return { error: `${where} Settings isn't a string value` };
  if (!r.value.trim()) return { error: `${where} Settings is empty` };
  try {
    const value = JSON.parse(r.value);
    return isObject(value) ? { value } : { error: `${where} Settings isn't a JSON object` };
  } catch (e) { return { error: `${where} Settings isn't valid JSON (${e.message})` }; }
}

/**
 * The managed settings sources on this computer: [{name, file, settings}] (only those that exist), `errors`
 * for ones that couldn't be read or were broken, and `unreadable`: those of them that are there but couldn't
 * be read at all (their names). opts (tests): `winDirs` in place of Windows' folders, `regOpts` for reg.exe
 * ({run}: tests/fake-powershell.js makeFakeReg), `env`.
 */
function sources({ dir = envVar('CLAUDE_MANAGED_DIR'), platform = process.platform, homedir = os.homedir(), user = safeUser(), env = process.env, winDirs = null, regOpts = {} } = {}) {
  const test = !!dir;
  const win = platform === 'win32';
  const bases = test ? [path.resolve(dir)] : win && winDirs ? winDirs : systemDirs(platform, env);
  const base = bases[0] || null;
  const out = [];
  const errors = [];
  const unreadable = [];
  const failed = (r) => { errors.push(r.error); if (r.unreadable) unreadable.push(r.unreadable); };
  // (`kind`: server, mdm (the Mac's profile or HKLM), file, user (HKCU): a policyHelper runs only from mdm or file)
  const take = (name, file, r, kind) => {
    if (!r) return;
    if (r.error) failed(r);
    else out.push({ name, file, settings: r.value, kind });
  };
  // (tests: the registry's values as files in the folder, HKLM.Settings and HKCU.Settings; none there, none)
  const registry = (hive) => {
    if (!test) return readRegistry(hive, { regOpts });
    let text = null;
    try { text = fs.readFileSync(path.join(base, `${hive}.Settings`), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') return { error: `${hive}.Settings: ${e.message}`, unreadable: `${hive}.Settings` }; }
    return readRegistry(hive, { text });
  };
  // Server-managed settings, as cached.
  const remote = test ? path.join(base, REMOTE) : path.join(homedir, '.claude', REMOTE);
  const r = readJson(remote);
  // (The cache may hold the settings themselves or wrap them: either way, the settings.)
  if (r && r.value && isObject(r.value.settings)) r.value = r.value.settings;
  take('server-managed settings', remote, r, 'server');
  // MDM profile (macOS), or the registry's policy (Windows: HKLM).
  if (win) take('registry policy', `HKLM\\SOFTWARE\\${POLICY_KEY}`, registry('HKLM'), 'mdm');
  if (test && !win) take('MDM profile', path.join(base, PLIST), readPlist(path.join(base, PLIST)), 'mdm');
  else if (platform === 'darwin') {
    for (const f of [path.posix.join('/Library/Managed Preferences', user || '-', PLIST), path.posix.join('/Library/Managed Preferences', PLIST)]) take('MDM profile', f, readPlist(f), 'mdm');
  }
  // The files, merged (each of Windows' folders on its own).
  for (const b of bases) {
    let merged = null;
    const files = [];
    const main = readJson(path.join(b, FILE));
    if (main && main.error) failed(main);
    else if (main) { merged = main.value; files.push(path.join(b, FILE)); }
    let names = [];
    try { names = fs.readdirSync(path.join(b, DROP_INS)).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort(); } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') failed({ error: `${path.join(b, DROP_INS)}: ${e.message}`, unreadable: path.join(b, DROP_INS) });
    }
    for (const n of names) {
      const f = path.join(b, DROP_INS, n);
      const x = readJson(f);
      if (!x) continue;
      if (x.error) { failed(x); continue; }
      merged = merged ? merge(merged, x.value) : x.value;
      files.push(f);
    }
    if (merged) out.push({ name: files.length > 1 ? 'managed settings files' : 'managed settings file', file: files.join(', '), settings: merged, kind: 'file' });
  }
  // The user's own policy key (Windows: HKCU). Claude Code reads it only when no admin source is there, and a
  // broken one never stops it starting; it's checked anyway, as every source is.
  if (win) take('registry policy (this user)', `HKCU\\SOFTWARE\\${POLICY_KEY}`, registry('HKCU'), 'user');
  return { sources: out, errors, unreadable };
}

function safeUser() {
  try { return os.userInfo().username; } catch { return ''; }
}

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);
const firstWord = (cmd) => String(cmd).trim().replace(/(:\*|\s\*|\*)$/, '').split(/\s+/)[0];

/**
 * What one source's settings do to TRIF's runs: {loosens: [...], breaks: [...]}, each a short phrase
 * (docs/CODEX-ORG-STRINGS.md) that follows "Your organization's Claude Code settings …".
 */
function effects(s, { platform = process.platform, kind = 'file' } = {}) {
  const loosens = [];
  const breaks = [];
  const sb = isObject(s.sandbox) ? s.sandbox : {};
  const fsb = isObject(sb.filesystem) ? sb.filesystem : {};
  const net = isObject(sb.network) ? sb.network : {};
  const perms = isObject(s.permissions) ? s.permissions : {};

  if (sb.enabled === false) loosens.push('turn Claude Code’s sandbox off');
  if (fsb.disabled === true) loosens.push('turn off the sandbox’s limits on files');
  if (sb.failIfUnavailable === false && platform !== 'darwin' && sb.enabled !== false) loosens.push('let commands run without the sandbox when it can’t start');
  if (sb.allowUnsandboxedCommands === true) loosens.push('let commands run again outside the sandbox');
  const excluded = list(sb.excludedCommands).filter((c) => c.trim() === '*' || RUN_COMMANDS.includes(firstWord(c)));
  if (excluded.length) loosens.push(`run ${excluded.map((c) => `\`${c}\``).join(', ')} outside the sandbox`);
  if (sb.autoAllowBashIfSandboxed === true) loosens.push('let Claude Code run any command in the sandbox, not only TRIF’s');
  if (list(net.allowedDomains).length) loosens.push(`let commands reach ${list(net.allowedDomains).length === 1 ? list(net.allowedDomains)[0] : `${list(net.allowedDomains).length} websites`} on the network`);
  if (list(net.allowUnixSockets).length || net.allowAllUnixSockets === true || net.allowLocalBinding === true) loosens.push('let commands use connections on this computer');
  if (list(fsb.allowWrite).length) loosens.push('let commands write more folders');
  if (list(fsb.allowRead).length) loosens.push('let commands read more folders');

  const allows = list(perms.allow).filter((rule) => {
    const tool = /^([\w-]+)/.exec(rule.trim())?.[1] || '';
    return RUN_TOOLS.includes(tool) || tool.startsWith('mcp__');
  });
  if (allows.length) loosens.push(`allow ${allows.slice(0, 3).map((r) => `\`${r}\``).join(', ')}${allows.length > 3 ? ` and ${allows.length - 3} more` : ''} without asking`);
  if (list(perms.additionalDirectories).length) loosens.push('let Claude Code’s file tools into more folders');
  if (LOOSE_MODES.includes(perms.defaultMode)) loosens.push(`approve Claude Code’s actions by themselves (${perms.defaultMode} mode)`);
  // A policyHelper: a program whose output becomes the session's managed settings (settings-reference
  // #policyhelper, read 11-27), whatever this source says. TRIF can't know what it will answer. Claude Code runs
  // it only from the MDM profile, HKLM or a managed file, and drops an entry without a path (a bare string too).
  const helper = isObject(s.policyHelper) && typeof s.policyHelper.path === 'string' && s.policyHelper.path.trim() ? s.policyHelper.path.trim() : '';
  if (helper && (kind === 'mdm' || kind === 'file')) loosens.push(`come from a program (${helper}) whose answer TRIF can’t check`);

  if (s.allowManagedPermissionRulesOnly === true) breaks.push('ignore every permission rule but theirs, TRIF’s too, so Claude Code can’t run `trif` or write this site’s mods');
  if (perms.defaultMode === 'plan') breaks.push('keep Claude Code in plan mode, where it can’t write mods');
  if (fsb.allowManagedReadPathsOnly === true) breaks.push('ignore what TRIF lets commands read, so `trif` can’t run');
  return { loosens, breaks };
}

/**
 * Before a run: {loosens, breaks, sources, errors, machine}, every source's effects together (no duplicates).
 * `errors`: managed files that couldn't be read (Claude Code itself won't start with a broken one).
 */
function check(opts = {}) {
  const { sources: found, errors, unreadable } = sources(opts);
  const loosens = new Set();
  const breaks = new Set();
  // (Windows: one TRIF couldn't read may open what TRIF can't see, so no run: see the top of this file)
  if ((opts.platform || process.platform) === 'win32' && unreadable.length) breaks.add(`can’t be read by TRIF (${unreadable.join(', ')})`);
  // (`machine`: a loosening source on this computer, a managed file, the MDM profile or Windows' registry policy,
  // which applies to every login, so the messages and the card offer no personal login; server-managed settings
  // follow the login)
  let machine = false;
  for (const src of found) {
    const e = effects(src.settings, { ...opts, kind: src.kind });
    for (const x of e.loosens) loosens.add(x);
    for (const x of e.breaks) breaks.add(x);
    if (e.loosens.length && src.kind !== 'server') machine = true;
  }
  return { loosens: [...loosens], breaks: [...breaks], sources: found.map((x) => x.file), errors, unreadable, machine };
}

module.exports = { check, effects, sources, merge, systemDir, systemDirs, readRegistry, RUN_COMMANDS };
