'use strict';
// OpenAI Codex CLI adapter (tested with Codex 0.166; needs 0.138+ for permission profiles).
//
//   codex exec --json --skip-git-repo-check --ignore-user-config --ignore-rules
//              -c approval_policy="never" -c default_permissions="trif-run" -c permissions={…}
//              [-m MODEL] [resume THREAD_ID] -        (the message on stdin)
//
// The run's limits (runs.js runLimits) are enforced by the operating system, not just asked for: a
// permission profile (macOS Seatbelt, Linux bubblewrap; Codex refuses to run a command it can't sandbox)
// lets the commands it runs
//   - read the workspace (all of it: nothing private is kept there), the TRIF code and node, and nothing
//     else in the home folder (no ~/.ssh, no Codex's own login), nor TRIF's private folder (settings,
//     logs, other runs' logs, other sites' screenshots: paths.js privateDir), wherever it is;
//   - write only the mods folder (every existing mod folder of another site read-only inside it), the
//     run's screenshots folder and its mailbox, so a run can't change other sites' mods or TRIF's own
//     files. A new folder for another site can still be created; mods in it are held until the user
//     approves them, like any out-of-scope mod;
//   - reach no network at all: `trif` talks to the helper through the run's mailbox (client.js), so
//     a run can't send what it read anywhere, nor reach the helper's sockets without its site limit;
//   - neither read nor write the system's temporary folders (/tmp, $TMPDIR: other programs' files,
//     every Claude Code session's scratch files in /tmp/claude-<uid>), which Codex's :workspace profile
//     makes writable: the commands get a temporary folder in the run's box instead (TMPDIR, and
//     TMPPREFIX for zsh's here-documents; macOS's bash 3.2 only uses /tmp for them, so those fail);
//   - nor read other users' folders and other volumes (runs.js deniedOutsideHome).
// And no Codex tools beyond its shell, apply_patch and view_image (both sandboxed: checked in Codex
// 0.166's source) and its sub-agents (which inherit the profile): web search off (on by default, even
// with no network, "cached" mode), and the features that reach outside the sandbox off (FEATURES_OFF).
// Codex has no tool allowlist like Claude Code's --tools: tests/agent-tools.test.js checks the tools a
// run gets.
// The user's own Codex config and rules files are ignored for these runs, since a sandbox_mode there would
// replace the profile and an "allow" rule could run commands outside it.
//
// JSONL events: {type:"thread.started", thread_id} | {type:"turn.started"} |
// {type:"item.started"|"item.updated"|"item.completed", item:{id, type, ...}} |
// {type:"turn.completed", usage} | {type:"turn.failed", error:{message}} | {type:"error", message}.
// Item types: agent_message {text}, reasoning {text}, command_execution {command, aggregated_output,
// exit_code, status}, file_change {changes:[{path, kind}]}, mcp_tool_call {server, tool, arguments},
// web_search {query}, todo_list, error {message}.

const path = require('path');
const { findExecutable, versionOf, relToWorkspace, oneLine, parseJsonLine, captureSync, capture, isLoginFailure, loginError, mcpStep } = require('./util');

const PROFILE = 'trif-run';
// Codex builds its commands' environment from a snapshot of the user's login shell, taken by Codex itself
// (outside the sandbox), so a key still exported in ~/.zshrc would reach them that way (seen with Codex
// 0.166 and a stand-in profile). TRIF's own keys are never there (keyring); these case-insensitive globs
// keep out the usual API key variables a profile may still export. (Not *TOKEN*: TRIF_RUN_TOKEN must get
// through.)
// And the other usual secrets of a shell profile: any name that ends in _KEY or has _SECRET or _PASSWORD in
// it, a database's address (its password is in it), and tokens. Not *_TOKEN, for TRIF_RUN_TOKEN, and the
// globs have no "but not": the common ones by name, and by their shape every longer one (three or more
// parts before TOKEN, which TRIF's own never has). Nothing TRIF sets for a run matches
// (tests/guards-helper.test.js).
const EXCLUDED_VARS = ['*_API_KEY', '*_API_TOKEN', '*_ACCESS_TOKEN', '*_AUTH_TOKEN', '*_SECRET_KEY',
  '*_KEY', '*_SECRET*', '*_PASSWORD*', 'DATABASE_URL',
  'GITHUB_TOKEN', 'GH_TOKEN', 'GITLAB_TOKEN', 'NPM_TOKEN', 'HF_TOKEN', '*_SESSION_TOKEN', '*_BOT_TOKEN', '*_*_*_TOKEN'];
const MIN_VERSION = [0, 138, 0]; // permission profiles
// Features on by default in Codex 0.166 that act outside the sandbox: ChatGPT apps (connectors on the
// user's account), plugins, browser and computer use, image generation, MCP installs for skills, hooks.
// (Unknown feature names are ignored, so older versions take these too.)
const FEATURES_OFF = ['apps', 'plugins', 'remote_plugin', 'plugin_sharing', 'browser_use', 'browser_use_external',
  'browser_use_full_cdp_access', 'in_app_browser', 'computer_use', 'in_app_local_automation', 'image_generation',
  'skill_mcp_dependency_install', 'hooks', 'tool_suggest'];

const tomlKey = (s) => JSON.stringify(String(s)); // a JSON string is a valid TOML basic string here

// A run whose model requests go through its key proxy (keyproxy.js, token mode: codex-oss with a key, or
// a plain run with an OpenAI API key saved, agentkeys.js): the proxy wants a token, which isn't in Codex's
// argv or environment (other same-user processes can read both: sysctl KERN_PROCARGS2). It's in a file in
// the run's own folder (runs.js agentDir: 0700, beside the run's box, where the run's commands can't read;
// the file 0600, written by runs.js from `files`, removed with the folder when the run ends), and the
// provider's `auth` has Codex read it: Codex 0.166 runs that command itself, outside the sandbox, and sends
// what it prints as `Authorization: Bearer …` (checked against a stand-in server). The `-c` value names
// the file, never the token.
const TOKEN_FILE = 'key-proxy-token';
function tokenFile(agentDir) { return path.join(agentDir, TOKEN_FILE); }
/** The provider field that has Codex send the run's key-proxy token (with the provider's other fields). */
function proxyAuth(agentDir, platform = process.platform) {
  if (!agentDir) throw new Error('no run folder for the key proxy\'s token');
  // (Windows has no /bin/cat: this Node prints the file, lib/win/print-file.js)
  if (platform === 'win32') return `auth = { command = ${tomlKey(process.execPath)}, args = [${tomlKey(path.join(__dirname, '..', 'win', 'print-file.js'))}, ${tomlKey(tokenFile(agentDir))}] }`;
  return `auth = { command = "/bin/cat", args = [${tomlKey(tokenFile(agentDir))}] }`;
}

// ---------------------------------------------------------------- Windows: no shell
//
// Codex's own sandbox on Windows can't take TRIF's profile without an administrator ("unelevated
// restricted-token sandbox cannot enforce deny-read restrictions": no session starts with it), so there a
// run gets none of Codex's tools that touch the computer, and TRIF's own in their place (docs/WINDOWS.md
// "Codex: where it stands"; seen with Codex 0.169 on windows-latest, tests/windows-fence/agents.js):
//   - no shell: `shell_tool` and the features around it off (exec_command and write_stdin go);
//   - no `view_image` of its own (left on, it reads any picture the user can);
//   - `sandbox_mode="read-only"` with approval_policy="never": Codex refuses every `apply_patch` itself
//     ("writing is blocked by read-only sandbox"), which no feature switch takes away;
//   - the `trif` MCP server (helper/mcp.js), whose `trif` and file tools (read_file, write_file, edit_file,
//     list_files, search_files, view_image) each run a program inside TRIF's fence (lib/win/fence.js), the
//     run's AppContainer. Under approval_policy="never" Codex refuses an MCP tool unless its server's
//     config approves it: default_tools_approval_mode. (Its tools may take as long as `trif verify` does.)
// As with Claude Code's file tools there, what holds Codex's own tools is Codex (its config and its
// refusal), not the fence: tests/windows-run.js attacks each on every CI run.
const WINDOWS_FEATURES_OFF = ['shell_tool', 'unified_exec', 'unified_exec_tty', 'shell_snapshot', 'view_image'];
function windowsConfig(fence) {
  const m = fence.mcp;
  return ['-c', 'sandbox_mode="read-only"', ...WINDOWS_FEATURES_OFF.flatMap((f) => ['-c', `features.${f}=false`]),
    '-c', `mcp_servers.trif={ command = ${tomlKey(m.command)}, args = [${m.args.map(tomlKey).join(', ')}], default_tools_approval_mode = "approve", startup_timeout_sec = 30, tool_timeout_sec = 330 }`];
}

/**
 * The inline TOML table for -c permissions=…: `denied` unreadable, `readable` read-only, `writable`
 * writable, `readOnly` read-only again inside those; the more specific path wins (so a readable workspace
 * inside a denied home folder is readable, and the run's own screenshots folder inside the denied private
 * folder is writable). No network.
 */
function permissionsToml({ readable = [], writable = [], readOnly = [], denied = [] } = {}) {
  const fsRules = [`${tomlKey(':workspace_roots')} = { "." = "read" }`, `${tomlKey(':tmpdir')} = "deny"`, `${tomlKey(':slash_tmp')} = "deny"`,
    ...denied.map((p) => `${tomlKey(p)} = "deny"`), ...readable.map((p) => `${tomlKey(p)} = "read"`),
    ...writable.map((p) => `${tomlKey(p)} = "write"`), ...readOnly.map((p) => `${tomlKey(p)} = "read"`)];
  return `{ ${PROFILE} = { extends = ":workspace", filesystem = { ${fsRules.join(', ')} }, network = { enabled = false } } }`;
}

// Codex streams from OpenAI over a WebSocket and, when that drops, retries and then switches to HTTPS,
// saying each step as an error event: "Reconnecting... 2/5 (stream disconnected before completion: …)",
// up to 5/5, then "Falling back from WebSockets to HTTPS transport." after which the turn goes on fine.
// (The transport can't be chosen for a run: the WebSocket feature flags are gone in 0.166, it's a setting
// of the model provider, and the built-in openai provider can't be overridden.) Those become one quiet
// line per run. A real failure still shows: a retry that gives up ends in a different error, or
// turn.failed.
const TRANSPORT_NOISE = /^\s*(Reconnecting\.\.\.|Falling back from WebSockets to HTTPS transport)/i;
function transportNoise(message, emit, state) {
  if (!TRANSPORT_NOISE.test(String(message || ''))) return false;
  if (!state.reconnecting) { state.reconnecting = true; emit({ kind: 'tool', name: `reconnecting to ${state.providerName || 'OpenAI'}…`, summary: '' }); }
  return true;
}

function tooOld(version) {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(version || ''));
  if (!m) return false; // unknown: let it try
  const v = [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
  for (let i = 0; i < 3; i++) if (v[i] !== MIN_VERSION[i]) return v[i] < MIN_VERSION[i];
  return false;
}

const adapter = {
  efforts: ['low', 'medium', 'high', 'xhigh', 'max'], // (until its model list says each model's: listModels)
  id: 'codex',
  name: 'Codex',
  binary: 'codex',
  systemPrompt: false, // context is prepended to the prompt
  note: '',
  missing: "Codex isn't installed, or the helper can't find it. Install it (npm install -g @openai/codex), " +
    'then run `trif setup` in the same terminal so the helper finds it.',

  detect({ dirs, env, version = true }) {
    const file = findExecutable(adapter.binary, dirs);
    if (!file) return { available: false, path: null, version: null, note: 'not found' };
    const v = version ? versionOf(file, env) : null;
    if (tooOld(v)) return { available: false, path: file, version: v, note: `Codex ${v} is too old for TRIF (it needs ${MIN_VERSION.join('.')} or newer): update it (brew upgrade codex, or npm install -g @openai/codex)` };
    return { available: true, path: file, version: v, note: '' };
  },

  // The models this account can use: Codex's own catalog (`codex debug models`, fetched for the signed-in
  // account), the ones it lists in its picker, best first. Its first one is what it uses by default.
  async listModels({ path: file, env, cwd }) {
    // (The catalog includes each model's full instructions: tens of KB.)
    const r = await capture(file, ['debug', 'models'], { env, cwd, timeout: 20000, maxBytes: 8 * 1024 * 1024 });
    let catalog = null;
    try { catalog = JSON.parse(r.stdout); } catch { /* below */ }
    const list = Array.isArray(catalog?.models) ? catalog.models : null;
    if (!list) return { models: [], default: null, custom: true, error: `couldn't read Codex's model list${r.stderr ? `: ${oneLine(r.stderr).slice(0, 200)}` : ''}` };
    const models = list.filter((m) => m && typeof m.slug === 'string' && m.visibility === 'list')
      .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
      .map((m) => ({
        id: m.slug, name: typeof m.display_name === 'string' && m.display_name ? m.display_name : m.slug, description: typeof m.description === 'string' ? m.description : '',
        // (its effort levels and default, for the panel's Effort setting; not "ultra", which hands work to
        // sub-agents: a run is one agent in TRIF's sandbox)
        efforts: (Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : [])
          .map((x) => (x && typeof x === 'object' ? x : { effort: x })).filter((x) => typeof x.effort === 'string' && /^[a-z]+$/.test(x.effort) && x.effort !== 'ultra')
          .map((x) => ({ id: x.effort, description: typeof x.description === 'string' ? x.description : '' })),
        defaultEffort: typeof m.default_reasoning_level === 'string' ? m.default_reasoning_level : null,
      }));
    return { models, default: models[0]?.id || null, custom: false, error: null };
  },

  // writable / readOnly / denied: absolute (real) paths; see permissionsToml. `config`: more -c pairs
  // (codex-oss: its provider). `keyProxy` {url, token}: a plain run with an API key, whose requests go
  // through the run's key proxy (agentkeys.js). `proxyToken`: the key proxy's token, for a provider in
  // `config` that uses proxyAuth (codex-oss). Either way the token goes into a file in `agentDir` (the
  // run's own folder, see proxyAuth), never into args.
  // `fence` (Windows, runs.js _fence): no profile, no shell, TRIF's tools inside its fence (windowsConfig).
  command({ bin, prompt, sessionId, model, effort, readable = [], writable = [], readOnly = [], denied = [], lockedDirs = [], tmp = '', config = [], keyProxy = null, proxyToken = null, agentDir = '', fence = null }) {
    const token = proxyToken || (keyProxy && keyProxy.token) || null;
    const viaProxy = keyProxy ? require('../agentkeys').codexProviderArgs(keyProxy.url, proxyAuth(agentDir)) : [];
    if (token && !agentDir) throw new Error('no run folder for the key proxy\'s token');
    // Exec options go before the `resume` subcommand (verified with Codex 0.166).
    const args = ['exec', '--json', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
      '-c', 'approval_policy="never"',
      ...(fence ? windowsConfig(fence) : ['-c', `default_permissions="${PROFILE}"`, '-c', `permissions=${permissionsToml({ readable, writable, readOnly, denied })}`]), ...config, ...viaProxy,
      '-c', `shell_environment_policy.exclude=[${EXCLUDED_VARS.map(tomlKey).join(', ')}]`,
      ...(tmp && !fence ? ['-c', `shell_environment_policy.set={ TMPDIR = ${tomlKey(tmp)}, TMPPREFIX = ${tomlKey(`${tmp}/zsh`)} }`] : []),
      '-c', 'web_search="disabled"', ...FEATURES_OFF.flatMap((f) => ['-c', `features.${f}=false`])];
    if (model) args.push('-m', model);
    // The user's effort setting (the panel's Settings, per agent); none: the model's default
    if (effort && /^[a-z]+$/.test(effort) && effort !== 'ultra') args.push('-c', `model_reasoning_effort="${effort}"`);
    if (sessionId) args.push('resume', sessionId);
    // The message on stdin (`-`), not in argv, which any same-user process can read (`ps`, sysctl
    // KERN_PROCARGS2; the agent's sandboxed commands included).
    args.push('-');
    // Other sites' folders the profile makes read-only (by real path: the sandbox follows links, its
    // patches included).
    // (A site folder that is a link out of the mods folder isn't made read-only, runs.js runLimits: it
    // isn't writable either, since the sandbox checks where it leads.)
    const writableHere = (p) => writable.some((w) => p === w || p.startsWith(w.endsWith('/') ? w : `${w}/`));
    // (Windows: the fence makes every other site's folder in the run's copy read-only, fence.js specFor)
    return { file: bin || adapter.binary, args, stdin: prompt, locked: lockedDirs.filter((d) => !d.link && (fence || readOnly.includes(d.real) || !writableHere(d.real))).map((d) => d.rel),
      ...(token ? { files: [{ path: tokenFile(agentDir), content: token }] } : {}) };
  },

  parse(line, emit, state = {}) {
    const msg = parseJsonLine(line);
    if (!msg) return;
    state.seen = state.seen || new Set();
    const errorEvent = (m) => errorFor(m, state);
    switch (msg.type) {
      case 'thread.started':
        if (msg.thread_id) { state.sessionId = msg.thread_id; emit({ kind: 'session', sessionId: msg.thread_id }); }
        break;
      case 'item.started':
      case 'item.completed': {
        const item = msg.item && typeof msg.item === 'object' ? msg.item : null;
        if (!item) break;
        const done = msg.type === 'item.completed';
        if (item.type === 'agent_message') {
          if (done && typeof item.text === 'string' && item.text.trim()) { state.lastText = item.text; emit({ kind: 'text', text: item.text }); }
        } else if (item.type === 'error') {
          if (done && item.message && !transportNoise(item.message, emit, state)) emit(errorEvent(item.message));
        } else {
          const tool = toolEvent(item, state.workspace);
          // Show tools as soon as they start; don't repeat them on completion.
          // (File changes wait for completion: their paths are only final then.)
          if (tool && !(item.id && state.seen.has(item.id)) && (done || item.type !== 'file_change')) {
            if (item.id) state.seen.add(item.id);
            emit(tool);
          }
        }
        break;
      }
      case 'turn.completed':
        state.turns = (state.turns || 0) + 1;
        emit({ kind: 'done', ok: true, result: state.lastText || null, costUsd: null, sessionId: state.sessionId || null });
        break;
      case 'turn.failed': {
        const m = (msg.error && msg.error.message) || 'Codex failed';
        emit(errorEvent(m));
        emit({ kind: 'done', ok: false, result: m, costUsd: null, sessionId: state.sessionId || null });
        break;
      }
      case 'error':
        if (msg.message && !transportNoise(msg.message, emit, state)) emit(errorEvent(msg.message));
        break;
      default:
        break;
    }
  },

  explainExit({ stderr, state = {} }) {
    return loginFailed(String(stderr || ''), state) ? loginError(adapter.name) : null; // (codex-oss.js has its own)
  },

  // `codex login status` exits 0 when logged in (no tokens spent).
  loginStatusArgs: ['login', 'status'],
  parseLoginStatus({ status, error, stdout, stderr }) {
    if (error) return { loggedIn: null, detail: '' };
    const text = `${stdout || ''}${stderr || ''}`.trim();
    if (status === 0 && !/not logged in/i.test(text)) return { loggedIn: true, detail: oneLine(text, 80) };
    if (/not logged in/i.test(text) || status === 1) return { loggedIn: false, detail: oneLine(text, 80) };
    return { loggedIn: null, detail: '' };
  },
  loginStatus({ path: file, env, cwd }) {
    return adapter.parseLoginStatus(captureSync(file, adapter.loginStatusArgs, { env, cwd }));
  },
  loginFix: 'run `codex login` in a terminal',
  // No side panel login: `codex login` finishes through a localhost callback server (port 1455) or a
  // device code, not a code pasted back on stdin, and it's untested here. The panel shows loginFix.
  login: null,
  // Settings' Log out (agents/index.js logout): Codex's stored credentials, the terminal's too.
  logout: { args: ['logout'] },
};

// A run that failed for want of a login (util.js isLoginFailure). Not with a saved API key (state.apiKey),
// which the run used instead of the login, nor for codex-oss (state.friendly words errors for its
// providers: their API keys, not an OpenAI login).
function loginFailed(message, state) {
  return !state.friendly && !state.apiKey && isLoginFailure(message);
}

function errorFor(message, state) {
  if (loginFailed(message, state)) return loginError(adapter.name);
  return { kind: 'error', message: state.friendly ? state.friendly(message) : String(message) };
}

function toolEvent(item, workspace) {
  switch (item.type) {
    case 'command_execution': return { kind: 'tool', name: 'Bash', summary: oneLine(item.command) };
    case 'file_change': {
      const paths = (Array.isArray(item.changes) ? item.changes : []).map((c) => relToWorkspace(c && c.path, workspace)).filter(Boolean);
      return { kind: 'tool', name: 'Edit', summary: oneLine(paths.join(', ')) };
    }
    // (`trif` and the file tools on Windows: told as the same step is elsewhere, util.js mcpStep)
    case 'mcp_tool_call': return { kind: 'tool', ...mcpStep(item.server, item.tool, item.arguments, workspace) };
    case 'web_search': return { kind: 'tool', name: 'WebSearch', summary: oneLine(item.query) };
    default: return null; // reasoning, todo_list
  }
}

// With an OpenAI API key saved (agentkeys.js): the run's key proxy, as a provider of its own; the key
// never reaches Codex. Without one: Codex's own login.
adapter.prepare = async function prepare({ ws, logger }) {
  return (await require('../agentkeys').prepareAgentKey('codex', { ws, logger })) || {};
};

// An organization's managed Codex settings ("requirements") can refuse TRIF's permission profile; Codex then
// says so and carries on under the profile the organization requires (e.g. "Configured value for
// permission_profile is disallowed by requirements; falling back from trif-run to required value
// CodexStandard"). That profile isn't TRIF's: it may allow more than TRIF's limits (network, folders), or
// less (one company's stopped `trif` reaching the helper and writes to sites/). runs.js _checkSandbox
// stops the run at once, unless the user chose "Use Codex anyway" in the side panel (withoutsandbox.js);
// then the run goes on, and if the organization's profile turns out to stop the run's work (orgBlocked),
// it's ended with orgBlockedMessage.
const OVERRIDDEN = /disallowed by requirements|falling back from\s+\S*trif-run\S*\s+to required value/i;
adapter.settingsName = 'Codex'; // "Your organization's <settingsName> settings" (docs/CODEX-ORG-STRINGS.md)
adapter.sandboxOverridden = (text) => OVERRIDDEN.test(String(text || ''));
// The messages never name another agent (the list keeps growing): "another agent". `personal`: whether a
// personal Codex login would get TRIF's sandbox back (not for the open-model agent, codex-oss.js).
function orgMessages({ personal }) {
  return {
    sandboxOverriddenMessage: (text) =>
      "Your organization's Codex settings replace TRIF's sandbox, so TRIF stopped the run before Codex did anything. " +
      'To let Codex work under your company\'s settings instead, choose “Use Codex anyway” in TRIF\'s side panel. ' +
      `${personal ? 'A personal Codex login, or another agent, works' : 'Another agent works'} with TRIF's sandbox. ` +
      `(Codex said: ${oneLine(String(text || '')).slice(0, 300)})`,
    orgBlockedMessage: () =>
      "Your company's Codex settings don't let Codex write mods or reach TRIF from the side panel, so chats can't work with " +
      (personal ? 'this login. Use a personal Codex login, try another agent, or work with Codex in a terminal in ~/.trif.'
        : 'them. Try another agent, or work with Codex in a terminal in ~/.trif.'),
  };
}
Object.assign(adapter, orgMessages({ personal: true }));

// An organization's managed Codex settings on this computer (/etc/codex/requirements.toml and
// managed_config.toml, the Mac's MDM profile; on Windows %ProgramData%\OpenAI\Codex\requirements.toml and the
// Codex folder's managed_config.toml: codex-managed.js) sit above the `-c` values that keep a run in TRIF's
// profile (on Windows, that switch its shell off), so before each run runs.js asks preflight, as for Claude Code
// (claude.js): there, the run stops unless the user chose "Use Codex anyway"; one that can't be read, it stops.
// The open-model agent (codex-oss.js) is the same Codex: the same check and messages.
adapter.preflight = (opts) => require('./codex-managed').check(opts);
const both = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
// (no personal login here: files on the computer apply to every login)
adapter.withoutSandboxMessage = (pre) =>
  `Your organization's Codex settings ${both(pre.loosens)}, so TRIF stopped the run before Codex started. ` +
  'To let Codex work under your company\'s settings instead, choose “Use Codex anyway” in TRIF\'s side panel. Another agent works with TRIF\'s sandbox.';
adapter.brokenMessage = (pre) =>
  `Your organization's Codex settings ${both(pre.breaks)}, so chats with Codex can't work in TRIF's side panel. ` +
  'Try another agent, or work with Codex in a terminal in ~/.trif.';

// Under the organization's profile: what the run's commands, edits and errors say, for withoutsandbox.js
// blockedText (`trif` can't reach the helper, a write to sites/ refused).
adapter.orgBlocked = (line) => {
  const { blockedText } = require('../withoutsandbox');
  const msg = parseJsonLine(line);
  if (!msg) return null;
  const item = msg.item && typeof msg.item === 'object' ? msg.item : null;
  if (msg.type === 'item.completed' && item) {
    if (item.type === 'file_change' && item.status === 'failed') return 'write';
    return blockedText([item.aggregated_output, item.message, item.text].filter((x) => typeof x === 'string').join('\n'));
  }
  if (msg.type === 'error' || msg.type === 'turn.failed') return blockedText(msg.message || (msg.error && msg.error.message) || '');
  return null;
};

module.exports = adapter;
adapter.permissionsToml = permissionsToml;
adapter.EXCLUDED_VARS = EXCLUDED_VARS;
adapter.tooOld = tooOld;
adapter.proxyAuth = proxyAuth;
adapter.windowsConfig = windowsConfig;
adapter.WINDOWS_FEATURES_OFF = WINDOWS_FEATURES_OFF;
// Windows runs: TRIF's fenced file tools beside `trif` (helper/mcp.js `files`), since Codex has none of its
// own left there.
adapter.fencedFiles = true;
adapter.tokenFile = tokenFile;
adapter.orgMessages = orgMessages;
