'use strict';
// A fake TRIF extension for helper tests: spawns helper/host.js like Chrome would and speaks
// native messaging over its stdio. Also small utilities shared by the helper and CLI tests.

const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { encode, Decoder } = require('../helper/lib/framing');
const pipes = require('../helper/lib/win/pipes');

const REPO = path.resolve(__dirname, '..');

// Tests that run agents in this process read Claude Code's and Codex's managed settings from a folder with
// none, never the system's (agents/claude-managed.js, agents/codex-managed.js).
if (!process.env.TRIF_CLAUDE_MANAGED_DIR) process.env.TRIF_CLAUDE_MANAGED_DIR = path.join(os.tmpdir(), 'trif-tests-no-claude-managed');
if (!process.env.TRIF_CODEX_MANAGED_DIR) process.env.TRIF_CODEX_MANAGED_DIR = path.join(os.tmpdir(), 'trif-tests-no-codex-managed');
const HOST_JS = path.join(REPO, 'helper', 'host.js');
const CLI_JS = path.join(REPO, 'helper', 'cli.js');

// Short temp dirs: unix socket paths are limited to ~104 bytes on macOS.
// (The system's own real path: on Windows the temp folder often comes in its short form,
// C:\Users\RUNNER~1\..., which only the native call writes out in full, as the helper's own checks do.)
function tempDir(prefix = 'wm-') {
  return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

// The private folder of a test workspace (paths.js privateDir: <workspace>-private for a TRIF_HOME),
// made if it isn't there yet (so a test can put a config.json in it).
function privDir(home) {
  const dir = `${home}-private`;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// PATH without any real coding agent on it (setup records PATH and the helper/doctor look agents up
// there), plus a folder with `node` so `#!/usr/bin/env node` scripts still work.
let safePath = null;
// (Windows: no link, which needs Developer Mode there, and no #!/usr/bin/env either; agents are found by
// extension, lib/agents/util.js.)
function agentFreePath() {
  if (safePath !== null) return safePath;
  if (process.platform === 'win32') {
    const exts = ['', '.exe', '.cmd', '.bat'];
    const hasAgent = (d) => ['claude', 'codex'].some((n) => exts.some((e) => fs.existsSync(path.join(d, n + e))));
    safePath = String(process.env.PATH || '').split(path.delimiter).filter((d) => d && !hasAgent(d)).join(path.delimiter);
    return safePath;
  }
  const nodeDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wm-node-')));
  fs.symlinkSync(process.execPath, path.join(nodeDir, 'node'));
  const has = (d, n) => { try { fs.accessSync(path.join(d, n), fs.constants.X_OK); return true; } catch { return false; } };
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter((d) => d && !has(d, 'claude') && !has(d, 'codex'));
  safePath = [nodeDir, ...dirs].join(path.delimiter);
  return safePath;
}

// An environment that can never touch the real ~/.trif, browser folders or coding agents.
function testEnv(home, extra = {}) {
  return {
    PATH: agentFreePath(),
    HOME: path.join(home, 'fakehome'),
    TRIF_HOME: home,
    TRIF_DEFAULT_AGENT_DIRS: '',
    TRIF_UPDATE_DELAY: '2000000000', // no update check over the network during a test
    TRIF_NO_LAUNCHCTL: '1', // setup --browser safari writes the bridge's agent but doesn't start it
    TRIF_RUNTIME: 'off', // setup never downloads TRIF's own Node (lib/runtime.js); a test that wants it brings fake pins
    TRIF_BOX_ROOT: path.join(home, 'boxes'), // agent runs' mailboxes (runs.js boxRoot)
    // Never the real Keychain (lib/keyring.js): a tool that isn't there, unless a test brings a fake one.
    TRIF_KEYCHAIN_BIN: path.join(home, 'no-keychain', 'security'),
    ...windowsEnv(path.join(home, 'fakehome')),
    // Never the real Claude Code managed settings (agents/claude-managed.js): a folder with none, unless a
    // test brings some.
    TRIF_CLAUDE_MANAGED_DIR: path.join(home, 'no-claude-managed'),
    TRIF_CODEX_MANAGED_DIR: path.join(home, 'no-codex-managed'),
    // The phone link (helper/lib/phonelink/): never the real dns-sd, which would announce on the Wi-Fi (a
    // program that isn't there, unless a test brings a stand-in: tests/fake-dns-sd.js), and a listener, if a
    // test turns the link on, on this computer alone.
    TRIF_DNS_SD: path.join(home, 'no-dns-sd', 'dns-sd'),
    TRIF_PHONE_LINK_HOST: '127.0.0.1',
    ...extra,
  };
}

// Windows: what programs there need in their environment (SystemRoot above all: without it Node's
// networking and crypto fail), and the fake home as the user profile, since Node's os.homedir() reads
// USERPROFILE there, not HOME. Nothing elsewhere.
function windowsEnv(fakeHome) {
  if (process.platform !== 'win32') return {};
  const keep = {};
  for (const k of ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']) {
    if (process.env[k] !== undefined) keep[k] = process.env[k];
  }
  // (and a stand-in for the fence's launcher, tests/fake-fence.js: side-panel runs on Windows are fenced, and
  // the unit tests neither build the real launcher nor make containers; tests/windows-run.js does)
  return { ...keep, USERPROFILE: fakeHome, LOCALAPPDATA: path.join(fakeHome, 'AppData', 'Local'), APPDATA: path.join(fakeHome, 'AppData', 'Roaming'), TRIF_FENCE_BIN: path.join(__dirname, 'fake-fence.js') };
}

// Windows: the tests' stand-in agents are scripts called `claude` and `codex` (#!/usr/bin/env node), which
// Windows can't start by name. Each gets a .cmd beside it that runs it with this Node, the way npm's own
// claude.cmd runs the real one: in every folder of the PATH the test recorded for the helper (config.json
// env.PATH), looked at when a helper is started for the workspace.
function windowsShims(home) {
  if (process.platform !== 'win32') return;
  let dirs = [];
  try { dirs = String(JSON.parse(fs.readFileSync(path.join(`${home}-private`, 'config.json'), 'utf8')).env.PATH || '').split(path.delimiter).filter(Boolean); } catch { return; }
  for (const d of dirs) {
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      if (path.extname(n) || names.includes(`${n}.cmd`)) continue;
      try {
        const f = path.join(d, n);
        if (!fs.statSync(f).isFile() || !fs.readFileSync(f, 'utf8').startsWith('#!')) continue;
        fs.writeFileSync(path.join(d, `${n}.cmd`), `@ECHO off\r\n"${process.execPath}" "%~dp0${n}" %*\r\n`);
      } catch { /* not a script */ }
    }
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitFor(fn, { timeout = 5000, interval = 25, message = 'condition' } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out after ${timeout}ms waiting for ${message}`);
    await sleep(interval);
  }
}

class FakeExtension {
  // (`hostJs`: another copy of TRIF's helper/host.js than this checkout's, e.g. tests/run-sandbox.test.js's;
  // `command`: what to start instead, as a browser does, e.g. an installed workspace's bin/trif-host;
  // `origin`: the extension Chrome says started it, its first argument: the unpacked one's by default)
  constructor({ home, env = {}, hostJs = HOST_JS, command = null, origin = 'chrome-extension://iaablflfafmonebdomeikadolkgdbkhe/' }) {
    this.home = home;
    windowsShims(home);
    this.messages = [];      // every message received from the host (a set in parts as the mods message it makes)
    this.parts = [];         // the modsPart messages received
    this.assembling = null;
    this.badFrames = [];     // anything that wasn't valid framing/JSON
    this.handlers = {};      // cmd -> (args, msg) => result | Promise<result>; throw to answer ok:false
    this.autoRespond = true;
    this.waiters = [];
    this.child = spawn(command || process.execPath, command ? [origin] : [hostJs, origin], {
      env: testEnv(home, env),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.stderr = '';
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (d) => { this.stderr += d; });
    const decoder = new Decoder((m) => this._onMessage(m), (e) => this.badFrames.push(e.message));
    this.child.stdout.on('data', (d) => decoder.push(d));
    this.exited = new Promise((resolve) => this.child.on('exit', (code, signal) => resolve({ code, signal })));
  }

  // (Windows: the named pipe that <home>\helper.pipe names, lib/win/pipes.js; none yet: one nothing answers on)
  get sock() { return pipes.usesPipes() ? pipes.defaultEndpoint(this.home) : path.join(this.home, 'helper.sock'); }

  // This host's own socket, served whether or not it owns helper.sock (helper/lib/helpers.js).
  get ownSock() {
    if (pipes.usesPipes()) return pipes.readMarker(pipes.ownMarker(this.home, this.child.pid)) || pipes.nobodyName();
    return path.join(this.home, `helper-${this.child.pid}.sock`);
  }

  send(msg) { this.child.stdin.write(encode(msg)); }

  // (Without `features`, an extension from before sets of mods could come in parts: 0.2.4 and older.)
  hello({ userScripts = true, version = '0.1.0', chrome = '140.0.0.0', browser, installId, features } = {}) {
    this.send({ type: 'hello', version, userScripts, chrome, ...(browser ? { browser } : {}), ...(installId ? { installId } : {}), ...(features ? { features } : {}) });
  }

  _onMessage(msg) {
    // A mods set in parts is joined back like the extension does (simply: in order, or it's a bad frame),
    // and recorded as the {type:"mods"} message it was, with `parts` (how many it came in).
    if (msg.type === 'modsPart') {
      this.parts.push(msg);
      if (msg.i === 0) this.assembling = { set: msg.set, data: [] };
      if (!this.assembling || this.assembling.set !== msg.set || this.assembling.data.length !== msg.i) {
        this.badFrames.push(`mods part ${msg.i} of set ${msg.set} out of order`);
        this.assembling = null;
        return;
      }
      this.assembling.data.push(msg.data);
      if (this.assembling.data.length < msg.n) return;
      msg = { ...JSON.parse(this.assembling.data.join('')), parts: msg.n, set: msg.set };
      this.assembling = null;
    }
    // Mods sent without their code (`same`, to an extension whose hello has 'modsSame') get it back from the
    // last set, as the extension does; `sameIds` says which they were.
    if (msg.type === 'mods' && Array.isArray(msg.mods)) {
      const had = new Map((this._hadMods || []).map((m) => [m.id, m]));
      const sameIds = msg.mods.filter((m) => m.same).map((m) => m.id);
      if (sameIds.length) {
        msg = { ...msg, sameIds, mods: msg.mods.map((m) => (m.same ? (had.get(m.id)?.hash === m.hash ? { ...m, same: undefined, code: had.get(m.id).code } : (this.badFrames.push(`mod ${m.id} sent as same, not here`), m)) : m)) };
      }
      this._hadMods = msg.mods;
    }
    this.messages.push(msg);
    this.waiters = this.waiters.filter((w) => {
      if (w.pred(msg)) { clearTimeout(w.timer); w.resolve(msg); return false; }
      return true;
    });
    if (msg.type === 'request' && this.autoRespond) this._answer(msg);
  }

  async _answer(msg) {
    const h = this.handlers[msg.cmd];
    if (!h) return; // no handler: never answer (lets tests exercise timeouts)
    try {
      const result = await h(msg.args, msg);
      this.send({ type: 'response', id: msg.id, ok: true, result });
    } catch (e) {
      this.send({ type: 'response', id: msg.id, ok: false, error: e.message });
    }
  }

  // Resolve with the next message (including already-received ones after index `since`) matching pred.
  next(pred, { timeout = 5000, since = 0 } = {}) {
    const found = this.messages.slice(since).find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error(`fake extension: no matching message within ${timeout}ms`));
      }, timeout);
      this.waiters.push(w);
    });
  }

  // Wait for a {type:"mods"} message received after `since` whose mods satisfy pred; resolves the mods array.
  async nextMods(pred = () => true, opts = {}) {
    const msg = await this.next((m) => m.type === 'mods' && pred(m.mods), opts);
    return msg.mods;
  }

  lastMods() {
    for (let i = this.messages.length - 1; i >= 0; i--) if (this.messages[i].type === 'mods') return this.messages[i].mods;
    return null;
  }

  async waitForSocket(timeout = 5000, sock = null) {
    const net = require('net');
    await waitFor(() => new Promise((resolve) => {
      // (looked up each time: on Windows the helper names its pipe once it listens; 'own': this host's own)
      const s = net.connect(sock === 'own' ? this.ownSock : sock || this.sock);
      s.on('connect', () => { s.destroy(); resolve(true); });
      s.on('error', () => resolve(false));
    }), { timeout, message: 'helper socket' });
  }

  // Close stdin like Chrome does on disconnect; resolves with the exit status.
  async close(timeout = 5000) {
    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.stdin.end();
      const t = setTimeout(() => this.child.kill('SIGKILL'), timeout);
      const r = await this.exited;
      clearTimeout(t);
      return r;
    }
    return this.exited;
  }
}

// Run the CLI; resolves { code, stdout, stderr } (never rejects on non-zero exit).
function runCli(args, { home, env = {}, input, timeout = 20000 } = {}) {
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [CLI_JS, ...args], {
      env: testEnv(home, env), timeout, maxBuffer: 64 * 1024 * 1024,
    }, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      resolve({ code, stdout, stderr });
    });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

function writeMod(home, site, name, code) {
  const dir = path.join(home, 'sites', site);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, code);
  return file;
}

module.exports = {
  windowsShims, windowsEnv, FakeExtension, runCli, writeMod, tempDir, privDir, testEnv, waitFor, sleep, REPO, HOST_JS, CLI_JS };
