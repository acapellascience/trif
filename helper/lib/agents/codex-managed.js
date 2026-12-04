'use strict';
// Codex's managed settings (an organization's) on this computer, and what TRIF does about them before a
// side-panel run (codex.js and codex-oss.js preflight, runs.js).
//
// A Codex run is kept in TRIF's limits by `-c` values (codex.js command: approval_policy, default_permissions
// and TRIF's permission profile, web search and features off). Codex puts its managed layers above them: "CLI
// --config overrides apply to the base, but managed layers override them", and `--ignore-user-config` skips
// only $CODEX_HOME/config.toml (Codex 0.166's own help). (On Windows a Codex run has no shell and none of Codex's
// own tools that touch the computer: codex.js windowsConfig switches them off with `-c` and TRIF's fence gives it
// `trif` and file tools instead; a managed layer can turn them back on there too.) Where they are
// (learn.chatgpt.com/docs/enterprise/managed-configuration, "Locations and precedence", "Managed defaults",
// "macOS managed preferences (MDM)", read 11-27; the same paths and keys are in Codex 0.166's binary):
//   requirements.toml      /etc/codex/ (the Mac and Linux)        %ProgramData%\OpenAI\Codex\ (Windows)
//   managed_config.toml    /etc/codex/ (legacy managed defaults;   ~/.codex\ (Windows); its sandbox and
//                          also read as requirements)              approval fields are read as requirements
//   the MDM profile        the Mac: preference domain com.openai.codex, keys config_toml_base64 (managed
//                          defaults, above everything) and requirements_toml_base64, base64 TOML. Codex reads
//                          only forced (managed) values (CFPreferencesAppValueIsForced), which macOS keeps in
//                          /Library/Managed Preferences/<user>/ and /Library/Managed Preferences/.
//   config.toml            /etc/codex/ (system config, the Mac and Linux): below `-c` in Codex's precedence
//                          (learn.chatgpt.com/docs/config-file/config-basic, "Configuration precedence"), and
//                          not skipped by `--ignore-user-config` (only $CODEX_HOME's is), so what TRIF's `-c`
//                          values don't override still applies: MCP servers (their tools run outside the
//                          sandbox), plugins, tools, features beyond FEATURES_OFF. Asked about like the others.
// Each is TOML, which TRIF doesn't parse (no package for it); so any of them with something in it beyond
// comments counts as loosening: the run stops unless the user chose "Use Codex anyway" (withoutsandbox.js), as
// for Claude Code's (claude-managed.js). One that's there but can't be read (or a profile that isn't a plist)
// stops the run: TRIF can't see what it changes. Settings on the computer apply to every login, so the
// messages and the card don't offer a personal Codex login (`machine`).
//
// Not on the computer: a ChatGPT workspace's cloud requirements and cloud config.toml. When the requirements
// replace TRIF's profile, Codex says so as it starts, and the run stops then (codex.js sandboxOverridden).
//
// $TRIF_CODEX_MANAGED_DIR replaces every place with files of those names in that folder (requirements.toml,
// managed_config.toml, config.toml, com.openai.codex.plist): for tests, which never read the real ones.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { envVar } = require('../env');

const REQUIREMENTS = 'requirements.toml';
const LEGACY = 'managed_config.toml';
const SYSTEM_CONFIG = 'config.toml';
const SYSTEM_DIR = '/etc/codex';
const PLIST = 'com.openai.codex.plist';
const MDM_KEYS = ['config_toml_base64', 'requirements_toml_base64'];

const uniq = (list) => list.filter((x, i) => x && list.findIndex((y) => y && y.toLowerCase() === x.toLowerCase()) === i);

function safeUser() {
  try { return os.userInfo().username; } catch { return ''; }
}

/** The TOML files Codex reads an organization's settings from on this computer. */
function files({ dir = envVar('CODEX_MANAGED_DIR'), platform = process.platform, env = process.env, homedir = os.homedir() } = {}) {
  if (dir) return [REQUIREMENTS, LEGACY, SYSTEM_CONFIG].map((n) => path.join(path.resolve(dir), n));
  if (platform === 'win32') {
    const data = uniq([env.ProgramData, 'C:\\ProgramData']).map((d) => path.win32.join(d, 'OpenAI', 'Codex', REQUIREMENTS));
    const homes = uniq([env.CODEX_HOME, path.join(homedir, '.codex')]).map((d) => path.join(d, LEGACY));
    return [...data, ...homes];
  }
  if (platform === 'darwin' || platform === 'linux') return [REQUIREMENTS, LEGACY, SYSTEM_CONFIG].map((n) => path.posix.join(SYSTEM_DIR, n));
  return [];
}

/** The Mac's MDM profiles for Codex (the user's, then the computer's); none elsewhere. */
function profiles({ dir = envVar('CODEX_MANAGED_DIR'), platform = process.platform, user = safeUser() } = {}) {
  if (platform !== 'darwin') return [];
  if (dir) return [path.join(path.resolve(dir), PLIST)];
  return [path.posix.join('/Library/Managed Preferences', user || '-', PLIST), path.posix.join('/Library/Managed Preferences', PLIST)];
}

// (only comments and blank lines: nothing set)
const hasSettings = (text) => String(text).split(/\r?\n/).some((l) => l.trim() && !l.trim().startsWith('#'));

/**
 * Before a run: {loosens, breaks, sources, errors, unreadable, machine}, as claude-managed's check. `sources`:
 * the files (and profile keys) with settings in them; `unreadable`: those there that couldn't be read;
 * `machine`: settings on this computer (every login's) were found.
 */
function check(opts = {}) {
  const sources = [];
  const errors = [];
  const unreadable = [];
  const failed = (where, why) => { errors.push(`${where}: ${why}`); unreadable.push(where); };
  for (const file of files(opts)) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') continue;
      failed(file, e.message);
      continue;
    }
    if (hasSettings(text)) sources.push(file);
  }
  for (const plist of profiles(opts)) {
    try { fs.accessSync(plist, fs.constants.R_OK); } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') continue;
      failed(plist, e.message);
      continue;
    }
    let value;
    try {
      value = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plist], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }));
    } catch (e) { failed(plist, `not a plist TRIF can read (${String(e.message).split('\n')[0]})`); continue; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { failed(plist, 'not a dictionary'); continue; }
    for (const key of MDM_KEYS) {
      const v = value[key];
      if (v === undefined || v === null || v === '') continue;
      // (not a string: TRIF can't tell what Codex makes of it, so it counts)
      if (typeof v !== 'string' || hasSettings(Buffer.from(v, 'base64').toString('utf8'))) sources.push(`${plist} (${key})`);
    }
  }
  const loosens = sources.length ? [`on this computer (${sources.join(', ')}) can change Codex’s tools and sandbox, which TRIF can’t check`] : [];
  const breaks = unreadable.length ? [`can’t be read by TRIF (${unreadable.join(', ')})`] : [];
  return { loosens, breaks, sources, errors, unreadable, machine: sources.length > 0 };
}

module.exports = { check, files, profiles };
