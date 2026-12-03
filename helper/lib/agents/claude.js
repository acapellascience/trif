'use strict';
// Claude Code adapter (tested with Claude Code 2.1.149). See docs/PROTOCOL.md "Agent adapters".

const fs = require('fs');
const path = require('path');
const { findExecutable, versionOf, relToWorkspace, oneLine, parseJsonLine, captureSync, isLoginFailure, loginError, mcpStep, mcpName } = require('./util');
const { within, ignoresCase } = require('../pathcheck');

// What a side-panel run may do (runs.js runLimits gives the paths). Only the tools in TOOLS, then two layers:
//   - Claude Code's own tools, by permission rules passed on the command line (Claude Code 2.1.312
//     ignored `Bash(...)` allow rules from the workspace's .claude/settings.json in -p runs). Edits are
//     allowed under sites/ only (no --permission-mode acceptEdits, which allowed the whole workspace: its
//     state files steer TRIF), minus every existing folder of another site; reads, the whole
//     workspace (TRIF's private files are elsewhere: paths.js privateDir). In -p, anything else that
//     would need approval (reading outside the workspace) is denied. Grep and Glob have no rules of
//     their own: Claude Code applies the Read rules to them. A bare 'Grep' or 'Glob' allow rule would
//     let them search anywhere (0.2.0 had them: a run grepped the whole home folder), and they run
//     outside the sandbox below, which only wraps shell commands.
//   - Shell commands, only `trif`, `cd` and `ls`, run in Claude Code's sandbox (macOS Seatbelt), which
//     the system enforces whatever the command line says: no network and no sockets (so `trif`
//     reaches the helper only through the run's mailbox, which limits it to the run's site), the same
//     reads as Codex runs (nothing else in the home folder), and no writes to TRIF's state files or
//     other sites' folders. failIfUnavailable: no sandbox, no commands.
// No command that runs arbitrary code (not even `node --test`); `trif check` replaces `node --check`.
const ALLOWED_TOOLS = ['Read(./**)', 'Edit(./sites/**)', 'Bash(trif:*)', 'Bash(webmods:*)', 'Bash(cd:*)', 'Bash(ls:*)'];
// The only tools a run has at all (--tools; Write and Glob follow the Edit and Read rules). Not just
// denies: every Claude Code release adds tools (2.1.316 offered 22 in these runs: sub-agents, messages to
// the user's other Claude sessions, push notifications, background commands, claude.ai design sync...),
// and in -p a tool that needs no approval runs. tests/agent-tools.test.js checks the list a real run gets.
const TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash'];
// (No Read denies for TRIF's secrets and logs: since 0.2.0 they're in the private folder, outside the
// workspace, which a run's file tools can't read without approval and its sandbox denies.)
const DENIED_TOOLS = ['WebFetch', 'WebSearch'];
// Claude Code's effort levels (claude --help: --effort), offered in the panel's Settings.
// The model a run gets when the user picked none: the alias, so always the newest Opus
const DEFAULT_MODEL = 'opus';
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// The workspace's files that steer TRIF (or the agents): never written by a run's commands. (.shipped
// holds the versions of shipped mods a merge run reads: readable, never written.)
// (allowed.json and seen.json are what the user allowed and what TRIF let run: a run that could write them
// would approve its own mods. Until 0.3 only the tools' allowlist kept a run's commands from them.)
const STATE_FILES = ['held.json', 'allowed.json', 'seen.json', '.ran', 'history', 'switches.json', 'switched-on.json', 'imported.json', 'config.json',
  'preinstalled.json', 'origins.json', 'active-runs', 'trash', 'update.json', 'instructions.md',
  'AGENTS.md', 'TECHNIQUES.md', 'BOXED.md', 'CLAUDE.md', '.claude', 'bin', 'app', '.shipped'];
// Files an agent reads as instructions when it works in a folder (Claude Code loads a CLAUDE.md beside the
// files it reads; Codex an AGENTS.md): never written under the mods folder, where a run that read a hostile
// page could leave one for every later run, on any site. (runs.js instructionFiles moves any that are there
// out of the way before a run starts; this keeps Claude Code's file tools from writing one.)
const INSTRUCTION_FILES = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'AGENTS.override.md', '.claude/**', '.codex/**'];
/** Rules like Read(./config.json) made absolute to the workspace (see runSettings `rel`). */
function absoluteRules(rules, workspace) {
  if (!workspace) return rules;
  return rules.map((r) => r.replace(/^(\w+)\(\.\/(.*)\)$/, (_, tool, p) => `${tool}(/${path.join(workspace, p)})`));
}

// ---------------------------------------------------------------- Windows: no shell
//
// Claude Code has no sandbox on native Windows (and with failIfUnavailable it wouldn't start there), so a
// run gets no Bash at all: `--tools` without it (the tool isn't there to be talked into anything), and in
// its place the `trif` tool (helper/mcp.js), whose program runs inside TRIF's own fence (lib/win/fence.js).
// The file tools keep the same rules as everywhere, spelled for Windows:
//   - relative to the run's working folder (./sites/**): with no shell there's no `cd`, so the folder a
//     relative rule is read from never moves. Claude Code matches them whatever the case, the slashes, an
//     8.3 name, `..` or a link on the way (docs/WINDOWS.md: tried with 2.1.325 on windows-latest);
//   - a folder outside it (the run's screenshots) as //c/Users/…: the one absolute spelling of the six
//     tried that Claude Code takes there besides C:/… and C:\….
const WINDOWS_TOOLS = TOOLS.filter((t) => t !== 'Bash');
const TRIF_TOOL = 'mcp__trif__trif';

/** C:\Users\x -> //c/Users/x: an absolute path as Claude Code's rules name it on Windows. */
function windowsRulePath(p) {
  if (/^\/[^/]/.test(String(p))) return `/${p}`; // (a path of another system's, as rules name it there: tests)
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(String(p));
  if (!m) throw new Error(`can't name ${p} in a rule for Claude Code`); // (a network share: not somewhere runs work)
  return `//${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
}

/** The allow and deny rules of a run on Windows (limits: runs.js runLimits; the working folder is the run's copy). */
function windowsRules({ workspace = '', lockedDirs = [], screenshots } = {}) {
  const inCopy = (p) => path.win32.relative(workspace, p).replace(/\\/g, '/');
  const allow = ['Read(./**)', 'Edit(./sites/**)', TRIF_TOOL];
  // The run's screenshots folder is named after its site, and any program of the user's can read a command
  // line: its rule goes in the run's --settings file (`file`), where an absolute rule means the same.
  const file = screenshots ? [`Read(${windowsRulePath(screenshots)}/**)`] : [];
  const deny = [...DENIED_TOOLS,
    // other sites' folders, as they are in the run's copy (which holds no links: stage.js)
    ...lockedDirs.map((d) => `Edit(./${inCopy(d.literal)}/**)`),
    // no instruction files under the mods folder
    ...INSTRUCTION_FILES.flatMap((f) => [`Edit(./sites/${f})`, `Edit(./sites/**/${f})`])];
  return { allow, deny, file };
}

const MIN_VERSION = [2, 1, 285]; // the sandbox settings used here, and --settings taking precedence over the workspace's

function tooOld(version) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(version || ''));
  if (!m) return false; // unknown: let it try
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  for (let i = 0; i < 3; i++) if (v[i] !== MIN_VERSION[i]) return v[i] < MIN_VERSION[i];
  return false;
}

/**
 * The run's own rules (--settings): the sandbox for its shell commands, and per-run permission rules
 * (other sites' folders and screenshots). `limits` is runs.js runLimits.
 */
function runSettings({ workspace = '', readOnly = [], lockedDirs = [], denied = [], home, readable = [], writable = [], privateDir, box, screenshots, skills = [], skillSecrets = [], skillLinks = [], workspaceLinks = [], systemTemp = [], staged = false, liveWorkspace = '', liveMods = '', hidden = [] } = {}) {
  // Absolute ("//" + path): a "./" rule follows the agent's current folder, so after `cd sites/x.com` it
  // would point somewhere else.
  const rel = (p) => `/${p}`;
  const inWorkspace = (p) => !!workspace && within(p, workspace, { ci: ignoresCase(workspace) });
  return {
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false, // no retrying a command outside it
      autoAllowBashIfSandboxed: false, // only the commands allowed above, sandbox or not
      filesystem: {
        // The whole home folder, then what the run may read inside it (the narrower path wins), rather
        // than each item in it: Claude Code looks inside every folder on these lists, and listing
        // Desktop, Documents and the like made macOS ask the user to allow that. The private folder by
        // name too (it can be outside the home folder), with the run's own screenshots folder inside it
        // allowed below.
        // And the system's temporary folders (runs.js runLimits systemTemp: /tmp, $TMPDIR), which hold
        // other programs' files and every Claude Code session's scratch files: Claude Code's sandbox let
        // a run's commands write into /tmp/claude-<uid> even with its own temporary folder moved (2.1.316).
        // (and what the run hides of the workspace: runs.js hiddenPaths. Inside the readable workspace, so the
        // sandbox may let allowRead win there; the Read rules below and the run's copy, which hasn't them at
        // all, are what keep them from the run's tools)
        denyRead: home ? [...new Set([home, ...(privateDir ? [privateDir] : []), ...skillSecrets.map((x) => x.path), ...systemTemp, ...hidden])] : denied,
        allowRead: [...(home ? readable : []), box, screenshots].filter(Boolean),
        // (with a working folder of its own, runs.js runLimits `staged`: its copy's sites/, writable[0]; the
        // mods folder and the workspace's state files, which only the helper writes, denied by name)
        allowWrite: [...(staged && writable[0] ? [writable[0]] : []), box, screenshots].filter(Boolean), // (writing there needs saying too)
        denyWrite: [...new Set([...(workspace ? STATE_FILES.map((f) => path.join(workspace, f)) : []), ...readOnly, ...systemTemp,
          ...(staged ? [...(liveMods ? [liveMods] : []), ...(liveWorkspace ? STATE_FILES.map((f) => path.join(liveWorkspace, f)) : [])] : [])])],
      },
      network: { allowedDomains: [], strictAllowlist: true }, // and no unix sockets (none allowed)
    },
    permissions: {
      // The user's skill folders (runs.js skillDirs), read only. ("//" starts an absolute path in a rule.)
      // Claude Code doesn't load user skills in these runs (--setting-sources project), so this only
      // matters when the agent is pointed at one.
      allow: [...skills.map((p) => `Read(/${p}/**)`), ...(screenshots ? [`Read(/${screenshots}/**)`] : [])],
      // The run's own screenshots folder (in the private folder, outside the workspace).
      // Denied: other sites' folders, by their path in the workspace and by their real path (a site folder
      // that is a link matches the Edit(//<workspace>/sites/**) allow by the first, whatever the second
      // is; a path in another case, /Users/x/.TRIF/sites/X.com, is refused too, checked with Claude Code
      // 2.1.316); inside the skill folders, what looks like a secret (runs.js skillSecrets) and links that
      // lead where the run may not read (Claude Code's Read tool isn't sandboxed and matches rules against
      // the path it's given).
      deny: [...new Set([...readOnly.filter(inWorkspace), ...lockedDirs.flatMap((d) => [d.literal, d.real])])].map((p) => `Edit(${rel(p)}/**)`).concat(
        // (no instruction files under the mods folder, by its path in the workspace and its real path)
        ...[...new Set([...(workspace ? [path.join(workspace, 'sites')] : []), ...(writable[0] ? [writable[0]] : [])])].flatMap((m) => INSTRUCTION_FILES.flatMap((f) => [`Edit(${rel(m)}/${f})`, `Edit(${rel(m)}/**/${f})`])),
        ...skillSecrets.flatMap((x) => (x.dir ? [`Read(/${x.path})`, `Read(/${x.path}/**)`] : [`Read(/${x.path})`])),
        ...skillLinks.flatMap((p) => [`Read(/${p})`, `Read(/${p}/**)`]),
        // (other sites' mods this run may not read, where they are in the workspace: runs.js hiddenPaths)
        ...hidden.flatMap((p) => [`Read(/${p})`, `Read(/${p}/**)`]),
        // Links in the mods folder and the trash (left by an earlier run's commands: Codex can make them)
        // that lead out of the mods folder, or where the run may not read (runs.js workspaceLinks): the
        // Edit and Read allows above cover them by the path they're given.
        ...workspaceLinks.flatMap((l) => [...(l.edit ? [] : [`Edit(/${l.path})`, `Edit(/${l.path}/**)`]), ...(l.read ? [] : [`Read(/${l.path})`, `Read(/${l.path}/**)`])])),
    },
  };
}

// A run that failed for want of a login (util.js isLoginFailure): "Claude Code needs you to log in again."
// With a saved API key (state.apiKey) the run never used the login, so logging in wouldn't help: the
// agent's own words stay.
const loginFailed = (text, state) => !state.apiKey && isLoginFailure(text);

// With an Anthropic API key saved (agentkeys.js): the run's key proxy as ANTHROPIC_BASE_URL and a
// placeholder key; the real key never reaches Claude Code. Without one: Claude Code's own login.
async function prepare({ ws, logger }) {
  workspaceSettings(ws, logger);
  return (await require('../agentkeys').prepareAgentKey('claude', { ws, logger })) || {};
}

/**
 * The workspace's .claude/settings.json (which runs load: --setting-sources project) as `trif setup` writes
 * it now, rewritten when it isn't: a workspace set up by an older version (or a checkout's helper, which
 * no update re-sets up) could still allow more. 0.2.0's had bare Glob and Grep, which search anywhere.
 */
function workspaceSettings(ws, logger) {
  if (!ws || !ws.home) return;
  const dir = path.join(ws.home, '.claude');
  const file = path.join(dir, 'settings.json');
  const want = JSON.stringify({ permissions: { allow: ALLOWED_TOOLS, deny: DENIED_TOOLS } }, null, 2) + '\n';
  try {
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (st && st.isFile() && fs.readFileSync(file, 'utf8') === want) return;
    if (st && !st.isFile()) fs.rmSync(file, { recursive: true, force: true }); // never write through a link
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, want);
    if (logger) logger.info(`rewrote ${file} (it allowed what TRIF's runs no longer do)`);
  } catch (e) {
    if (logger) logger.warn(`couldn't check ${file}: ${e.message}`);
  }
}

const adapter = {
  efforts: EFFORTS, // (the panel's Effort setting; agents/index.js detect)
  id: 'claude',
  tools: TOOLS,
  workspaceSettings,
  allowedTools: ALLOWED_TOOLS,
  deniedTools: DENIED_TOOLS,
  name: 'Claude Code',
  binary: 'claude',
  systemPrompt: true, // context goes in --append-system-prompt on every run
  readsInstructions: true, // the workspace's CLAUDE.md imports instructions.md
  prepare,
  missing: "Claude Code isn't installed, or the helper can't find it. Install it (https://claude.com/claude-code), " +
    'then run `trif setup` in the same terminal so the helper finds it.',

  detect({ dirs, env, version = true }) {
    const file = findExecutable(adapter.binary, dirs);
    if (!file) return { available: false, path: null, version: null, note: 'not found' };
    const v = version ? versionOf(file, env) : null;
    if (tooOld(v)) return { available: false, path: file, version: v, note: `Claude Code ${v} is too old for TRIF (it needs ${MIN_VERSION.join('.')} or newer to keep side-panel runs to their site): update it (claude update)` };
    return { available: true, path: file, version: v, note: '' };
  },

  // The model when the user picked none (see command)
  defaultModel: DEFAULT_MODEL,

  // Claude Code has no command that lists the models an account can use, so: its aliases, each the
  // newest model of its family (what `claude --model` documents), and any exact name typed in.
  async listModels() {
    const models = [['fable', 'Fable'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']]
      .map(([id, name]) => ({ id, name: `${name} (newest)`, description: '' }));
    return { models, default: null, custom: true, error: null,
      note: "Claude Code can't say which models your account has. Each name is the newest of its family; use Other for an exact model name." };
  },

  /**
   * The command for a run. Nothing private on the command line, which any same-user process can read
   * (`ps`, sysctl KERN_PROCARGS2; an agent's sandboxed commands included): the user's message goes on
   * stdin (`claude -p` reads it there when there's no prompt argument), and the run settings and the
   * context (system prompt: the page the user is on) go in files in `agentDir`, the run's own folder that
   * only the helper and Claude Code itself read (runs.js writes `files`, 0600, and removes them after).
   */
  command({ bin, prompt, sessionId, model, effort, context, agentDir = '', fence = null, live = false, ...limits }) {
    const file = (name) => path.join(agentDir || '.', name);
    // Windows (`fence`: runs.js _fence): no shell, the `trif` tool, the rules spelled for Windows; no
    // sandbox settings, since Claude Code has no sandbox there to give them to.
    const win = fence ? windowsRules(limits) : null;
    // (its --settings file there holds the tools denied outright and the one absolute rule, for the run's
    // screenshots folder, whose name is the site's. The other rules are relative, and a relative rule in a
    // file is read from the file's folder, not the run's; on the command line, from the run's)
    const files = [{ path: file('settings.json'), content: JSON.stringify(win ? { permissions: { ...(win.file.length ? { allow: win.file } : {}), deny: DENIED_TOOLS } } : runSettings(limits)) }];
    const args = ['-p', '--output-format', 'stream-json', '--verbose',
      // (a side-panel run: its stdin stays open for messages the user sends while it works, liveInput below)
      ...(live ? ['--input-format', 'stream-json', '--replay-user-messages'] : []),
      '--permission-mode', 'default', '--setting-sources', 'project', '--strict-mcp-config',
      '--settings', file('settings.json'),
      '--tools', (win ? WINDOWS_TOOLS : TOOLS).join(','), '--disable-slash-commands',
      '--allowedTools', ...(win ? win.allow : absoluteRules(ALLOWED_TOOLS, limits.workspace)),
      '--disallowedTools', ...(win ? win.deny : absoluteRules(DENIED_TOOLS, limits.workspace))];
    if (win) {
      // (--strict-mcp-config: this server and no other, whatever the user's own settings name)
      files.push({ path: file('mcp.json'), content: JSON.stringify({ mcpServers: { trif: fence.mcp } }) });
      args.push('--mcp-config', file('mcp.json'));
    }
    if (context) {
      files.push({ path: file('context.md'), content: context });
      args.push('--append-system-prompt-file', file('context.md'));
    }
    if (sessionId) args.push('--resume', sessionId);
    // The user's effort setting (the panel's Settings, per agent); none: Claude Code's default
    if (effort && EFFORTS.includes(effort)) args.push('--effort', effort);
    // No pick (the panel's "Default", `/model default`, `trif agent run` without --model): Opus, not
    // Claude Code's own default, which the user's ~/.claude/settings.json can't change here (runs read
    // project settings only, --setting-sources project) and which can be a slower, costlier model.
    args.push('--model', model || DEFAULT_MODEL);
    // Every other site's folder got its Edit deny rules (runSettings) and its sandbox denyWrite.
    // Claude Code's own temporary folder (its commands' sandbox may always write there): the run's own
    // (runs.js runLimits agentTmp), not /tmp/claude-<uid>, which every Claude Code session on the computer
    // shares (their scratch files and task output: a run's commands could write into them, 2.1.316).
    const env = limits.agentTmp ? { CLAUDE_CODE_TMPDIR: limits.agentTmp, TMPDIR: limits.agentTmp } : {};
    return { file: bin || adapter.binary, args, stdin: live ? adapter.userLine(prompt) : prompt, ...(live ? { keepStdin: true } : {}), files, env, locked: (limits.lockedDirs || []).filter((d) => !d.link).map((d) => d.rel) };
  },

  // Messages the user sends while a run works ("Send now" in the side panel): with `--input-format
  // stream-json` Claude Code reads user messages from stdin as JSON lines for as long as it stays open, and
  // takes one written mid-run at its next step, as its terminal does with what's typed while it works
  // (checked with 2.1.319: written while a command ran, it came back as the next message after that command's
  // result, and the run went on with it; written after the turn's result, it started one more turn before
  // Claude Code exited). runs.js closes stdin at the first result, so the run ends as before.
  // With --replay-user-messages each message comes back (isReplay) once Claude Code takes it: parse emits
  // `taken` for those after the first, so a message the run never took isn't shown as sent.
  liveInput: true,
  userLine(text) {
    return JSON.stringify({ type: 'user', message: { role: 'user', content: String(text) } }) + '\n';
  },

  // One stdout line -> zero or more normalized events. `state` is per run ({workspace}).
  parse(line, emit, state = {}) {
    const msg = parseJsonLine(line);
    if (!msg) return;
    if (msg.type === 'system' && msg.subtype === 'init' && msg.session_id) {
      emit({ kind: 'session', sessionId: msg.session_id });
    } else if (msg.type === 'system' && msg.subtype === 'status') {
      // `/compact` (or an automatic compaction): say so, since its result text is empty.
      if (msg.status === 'compacting') emit({ kind: 'tool', name: 'compacting the conversation', summary: '' });
      else if (msg.compact_result === 'success') emit({ kind: 'tool', name: 'compacted the conversation', summary: '' });
      else if (msg.compact_result) emit({ kind: 'error', message: `Couldn't compact the conversation (${msg.compact_result})` });
    } else if (msg.type === 'system' && msg.subtype === 'compact_boundary') {
      // After `/compact`, Claude Code replays the messages it kept (old replies, already in the chat)
      // until the command's own output; don't show them twice. Not after an automatic compaction in the
      // middle of a run (2.1.319: trigger "auto"), which replays nothing and has no command output to end
      // the replay: the run goes on, and its later replies and result are new.
      state.replaying = msg.compact_metadata?.trigger !== 'auto';
    } else if (msg.type === 'user' && msg.message) {
      // A message of the user's, taken (live runs: --replay-user-messages): the first is the run's own.
      if (msg.isReplay === true && typeof msg.message.content === 'string' && !/<local-command-stdout>/.test(msg.message.content)) {
        if (state.prompted) emit({ kind: 'taken', text: msg.message.content });
        state.prompted = true;
        return;
      }
      // A slash command's output (`/context`, `/cost`…) comes back as <local-command-stdout>.
      const text = typeof msg.message.content === 'string' ? msg.message.content : '';
      const out = /<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/.exec(text);
      if (out) {
        state.replaying = false;
        const said = out[1].trim();
        if (said && !/^Compacted\b/.test(said)) emit({ kind: 'text', text: said });
      }
    } else if (state.replaying && msg.type !== 'result') {
      // (replayed messages: see compact_boundary. Never the result, which isn't replayed: without it the
      // run would end "without finishing".)
    } else if (msg.type === 'assistant' && msg.message && Array.isArray(msg.message.content)) {
      // How much the conversation weighs now: what this step read (the panel suggests a new chat when it's long)
      const u = msg.message.usage;
      if (u && typeof u === 'object') {
        const n = [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens].reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
        if (n > 0) state.contextTokens = n;
      }
      for (const c of msg.message.content) {
        if (!c || typeof c !== 'object') continue;
        if (c.type === 'text' && typeof c.text === 'string' && c.text.trim()) {
          // A logged-out or expired login also "says" its error as a reply ("Failed to authenticate: OAuth
          // session expired…"), then again in the result line. Text in those words waits for the result:
          // dropped if the run failed for want of a login, shown as usual otherwise.
          if (loginFailed(c.text, state)) (state.heldText = state.heldText || []).push(c.text);
          else { flushHeld(emit, state); emit({ kind: 'text', text: c.text }); }
        } else if (c.type === 'tool_use') {
          flushHeld(emit, state);
          // (an MCP tool's, mcp__trif__trif on Windows: told as the same step is elsewhere, util.js mcpStep)
          const mcp = mcpName(c.name);
          if (mcp) emit({ kind: 'tool', ...mcpStep(mcp.server, mcp.tool, c.input, state.workspace) });
          else emit({ kind: 'tool', name: String(c.name || 'tool'), summary: toolSummary(c.name, c.input, state.workspace) });
        }
      }
    } else if (msg.type === 'result') {
      const text = typeof msg.result === 'string' ? msg.result : '';
      const ok = !msg.is_error && (!msg.subtype || msg.subtype === 'success');
      const loggedOut = !ok && loginFailed(text || (state.heldText || []).join('\n'), state);
      if (loggedOut) state.heldText = null;
      else flushHeld(emit, state);
      if (loggedOut) {
        emit(loginError(adapter.name));
      } else if (!ok) {
        emit({ kind: 'error', message: text || `Claude Code stopped (${msg.subtype || 'error'})` });
      }
      emit({
        kind: 'done',
        ok,
        result: text || null,
        costUsd: typeof msg.total_cost_usd === 'number' ? msg.total_cost_usd : null,
        ...(state.contextTokens ? { contextTokens: state.contextTokens } : {}),
        sessionId: msg.session_id || null,
        // A logged-out run's session holds nothing but the message and the error: keep resuming the
        // previous one (runs.js handles this), so the message sent again after logging in isn't there twice.
        ...(loggedOut ? { discardSession: true } : {}),
      });
    }
  },

  // stderr lines that are no reason a run stopped, left out of its error (runs.js _finish). Claude Code
  // 2.1.319 ignores the allow rules in the run folder's .claude/settings.json (the folder is never
  // "trusted"); the same rules go on the command line (--allowedTools), which it uses.
  stderrNoise: /^Ignoring \d+ permissions\.allow entr(y|ies) from \.claude\/settings\.json: this workspace has not been trusted\b/,

  // The process ended without a result line: a friendlier message than the raw stderr when we can.
  explainExit({ stderr, state = {} }) {
    const s = String(stderr || '');
    if (loginFailed(s, state)) return loginError(adapter.name);
    if (/no conversation found/i.test(s)) return "Claude Code couldn't resume this conversation (it may have been deleted): start a new chat.";
    return null;
  },

  // Cheap login check without spending tokens: `claude auth status --json` prints {loggedIn, authMethod}.
  loginStatusArgs: ['auth', 'status', '--json'],
  parseLoginStatus({ stdout }) {
    const j = parseJsonLine(String(stdout || '').replace(/\n/g, ' '));
    if (j && typeof j.loggedIn === 'boolean') return { loggedIn: j.loggedIn, detail: j.authMethod || '' };
    return { loggedIn: null, detail: '' };
  },
  loginStatus({ path: file, env, cwd }) {
    return adapter.parseLoginStatus(captureSync(file, adapter.loginStatusArgs, { env, cwd }));
  },
  loginFix: 'run `claude` in a terminal and log in (type /login)',

  // Logging in from the side panel. Without a TTY, `claude auth login` (2.1.149) prints
  //   Opening browser to sign in…
  //   If the browser didn't open, visit: https://claude.com/cai/oauth/authorize?code=true&…
  //   Paste code here if prompted >
  // and waits for the code (shown by the redirect page) on stdin.
  // Settings' Log out (agents/index.js logout): Claude Code's one login on this computer, the terminal's too.
  logout: { args: ['auth', 'logout'] },
  login: {
    args: ['auth', 'login'],
    parseLine: parseLoginLine,
  },
};

// One line of `claude auth login` output -> {kind:"login", url} | {kind:"text", text} | null (skip).
function parseLoginLine(line) {
  // (The prompt has no newline, so whatever the CLI prints next can share its line.)
  const t = String(line).replace(/^\s*paste code here[^>]*>/i, '').trim();
  if (!t || /^opening browser/i.test(t)) return null;
  const m = /\bvisit:\s*(https:\/\/\S+)/i.exec(t);
  if (m) return { kind: 'login', url: m[1] };
  return { kind: 'text', text: t };
}

// Text held back by parse (see the assistant case), shown after all: the run went on.
function flushHeld(emit, state) {
  const held = state.heldText;
  state.heldText = null;
  for (const text of held || []) emit({ kind: 'text', text });
}

function toolSummary(name, input, workspace) {
  const i = input && typeof input === 'object' ? input : {};
  switch (name) {
    case 'Bash': return oneLine(i.command);
    case 'Edit': case 'MultiEdit': case 'Write': case 'Read': case 'NotebookEdit':
      return oneLine(relToWorkspace(i.file_path || i.notebook_path, workspace));
    case 'Glob': case 'Grep': return oneLine(i.pattern);
    case 'WebFetch': return oneLine(i.url);
    case 'WebSearch': return oneLine(i.query);
    case 'TodoWrite': return '';
    default: return oneLine(i.description || i.command || i.file_path || i.path || '');
  }
}

// After a run: the folder Claude Code made in ~/.claude/projects for the run's working folder (runs.js, stage.js:
// a new one each run), if it holds nothing. A chat's session stays where its first run was, and a resumed
// run adds to it there (Claude Code 2.1.319), so the later runs' folders are empty.
adapter.afterRun = ({ workingDir, home = require('os').homedir() } = {}) => {
  if (!workingDir) return;
  const dir = path.join(home, '.claude', 'projects', workingDir.replace(/[^a-zA-Z0-9]/g, '-'));
  for (const d of [path.join(dir, 'memory'), dir]) { try { fs.rmdirSync(d); } catch { /* not empty, or not there */ } }
};

// An organization's managed settings outrank TRIF's (claude-managed.js): before each run, runs.js asks
// preflight what they do. `breaks`: the run couldn't do its work, so it's stopped with brokenMessage.
// `loosens`: it would get more than TRIF's limits, so it's stopped unless the user chose "Use Claude Code
// anyway" in the side panel (withoutsandbox.js); then it goes on, ended only if the organization's
// settings turn out to stop its work after all (orgBlocked).
adapter.settingsName = 'Claude Code'; // "Your organization's <settingsName> settings" (docs/CODEX-ORG-STRINGS.md)
adapter.preflight = (opts) => require('./claude-managed').check(opts);
const both = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
adapter.withoutSandboxMessage = (pre) =>
  `Your organization's Claude Code settings ${both(pre.loosens)}, which replaces TRIF's sandbox, so TRIF stopped the run before Claude Code started. ` +
  'To let Claude Code work under your company\'s settings instead, choose “Use Claude Code anyway” in TRIF\'s side panel. ' +
  // (settings on this computer, a managed file or the MDM profile, apply to every login: no personal login then)
  (pre.machine ? 'Another agent works with TRIF\'s sandbox.' : 'A personal Claude Code login, or another agent, works with TRIF\'s sandbox.');
adapter.brokenMessage = (pre) =>
  `Your organization's Claude Code settings ${both(pre.breaks)}, so chats with Claude Code can't work in TRIF's side panel. ` +
  'Try another agent, or work with Claude Code in a terminal in ~/.trif.';
// Under the organization's settings: a command's or a tool's error (a tool_result) that says `trif`
// can't reach the helper, or a write to sites/ was refused (withoutsandbox.js blockedText).
adapter.orgBlocked = (line) => {
  const { blockedText } = require('../withoutsandbox');
  const msg = parseJsonLine(line);
  if (!msg || msg.type !== 'user' || !msg.message || !Array.isArray(msg.message.content)) return null;
  for (const c of msg.message.content) {
    if (!c || c.type !== 'tool_result') continue;
    const text = typeof c.content === 'string' ? c.content
      : Array.isArray(c.content) ? c.content.map((x) => (x && typeof x.text === 'string' ? x.text : '')).join('\n') : '';
    const why = blockedText(text);
    if (why) return why;
  }
  return null;
};
adapter.orgBlockedMessage = () =>
  "Your company's Claude Code settings don't let Claude Code write mods or reach TRIF from the side panel, so chats can't " +
  'work with them. Use a personal Claude Code login, try another agent, or work with Claude Code in a terminal in ~/.trif.';

module.exports = adapter;
module.exports.toolSummary = toolSummary;
module.exports.parseLoginLine = parseLoginLine;
module.exports.runSettings = runSettings;
module.exports.tooOld = tooOld;
module.exports.windowsRules = windowsRules;
module.exports.windowsRulePath = windowsRulePath;
module.exports.TRIF_TOOL = TRIF_TOOL;
