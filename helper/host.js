#!/usr/bin/env node
'use strict';
// TRIF native messaging host. Chrome launches this when the extension calls
// chrome.runtime.connectNative('com.webmods.helper').
//
//  - stdin/stdout: native messaging with the extension (4-byte LE length + JSON). NOTHING else may
//    ever be written to stdout; logs go to $TRIF_HOME/helper.log.
//  - $TRIF_HOME/helper.sock: newline-delimited JSON for the `trif` CLI.
//  - watches $TRIF_HOME/sites and pushes {type:"mods"} to the extension on connect and on change.
//  - runs the user's coding agent for the side panel (agent.list / agent.start / agent.stop requests
//    from the extension or the CLI), sending progress as {type:"agentEvent", runId, event}; and logs
//    the agent in (agent.login / agent.loginCode / agent.loginCancel, events under the loginId).
//  - limits each agent run to its site: `trif` inside a run sends the run's token, and its page
//    commands go to the extension with args.scope; mods a run writes for other sites are held (held.js).
//  - checks for updates (lib/update.js) and tells the extension {type:"update", update}; installs them
//    when asked (or by itself with "autoUpdate"), then asks it to {type:"reload"} onto the new version.

const fs = require('fs');
const net = require('net');
const path = require('path');
const { envVar } = require('./lib/env');
const { workspace, VERSION, examplesDir, HELPER_DIR, callerExtensionId, extensionKind, extensionIds } = require('./lib/paths');
const pipes = require('./lib/win/pipes');
const { createLogger } = require('./lib/log');
const { encode, Decoder, MAX_TO_EXTENSION } = require('./lib/framing');
const { scanMods, buildMod, planMods, planModsMessage, modsParts, withSame, folderFingerprint, summarize, findRenames, sha1, isIgnoredName } = require('./lib/mods');
const { restyle } = require('./lib/stylesection');
const { Runs } = require('./lib/runs');
const { remoteRefusal, remoteCommand, REMOTE_COMMANDS, REMOTE_TOOLS, NOT_REMOTE } = require('./lib/phonelink/remoterun');
const { Link, COMMANDS: PHONE_COMMANDS } = require('./lib/phonelink/link');
const phoneRelay = require('./lib/phonelink/relay');
const { Logins } = require('./lib/logins');
const agents = require('./lib/agents');
const { updateHeld, heldOnError, approveHeld, rejectHeld, lastRun, heldFile, reviewItems, reviewMod, powersFor, loadAllowed } = require('./lib/held');
const { siteOkFor, splitsOf, sitesOf, approvedUnion, reach: siteReachOf, clickWordsOf } = require('./lib/sitecombos');
const { powerInfo } = require('./lib/boxpowers');
const history = require('./lib/history');
const { DEFAULT_ORDER, startOffIds, startSitesOn, pendingUpdates, useNewVersion, keepMine, mergeRequest, mergeSettled, restoreMod, absorbedIds,
  starterOffer, installStarter, chooseNoStarter, resolveSites, resolveIds, readdedIds, autoUpdatedIds, changedShipped } = require('./lib/preinstalled');
const { readInstructions, writeInstructions, instructionsFile, MAX_LENGTH } = require('./lib/instructions');
const { ownSock, removeStaleSockets, codeStamp, helperSockets } = require('./lib/helpers');
const { launchingBrowser, reconcileBrowser, browserFamily, browserKey } = require('./lib/browsers');
const { loadOrigins, recordOrigins, renameOrigins, activeRuns } = require('./lib/origins');
const { deleteMod, emptyTrash, siteInScope } = require('./lib/trash');
const { ownFolder } = require('./lib/stage');
const { runScope, isPhoneSite } = require('./lib/scope');
const { hiddenFrom } = require('./lib/visibility');
const update = require('./lib/update');
const modsFeed = require('./lib/modsfeed');
const { buildReport, reportEmail, reportUrl } = require('./lib/report');
const { migratePrivate } = require('./lib/migrate');
const withoutSandbox = require('./lib/withoutsandbox');

// The helper's private files (settings, logs, run logs, screenshots) leave the workspace for the private
// folder, once (lib/migrate.js migratePrivate): side-panel runs may read the workspace, never that.
const privateMigration = (() => {
  try { const w = workspace(); return migratePrivate(w.home, { privateDir: w.private }); } catch (e) { return { moved: [], removed: [], kept: [], notes: [], errors: [e.message] }; }
})();
const ws = workspace();
// This helper's own socket (helper-<pid>.sock), served whether or not it also owns helper.sock; agent
// runs get it as TRIF_SOCK so their `trif` commands reach this browser (lib/helpers.js).
// On Windows a named pipe with a random name instead, found through <home>\helper-<pid>.pipe; the default
// helper is the one <home>\helper.pipe names, and serves the CLI on that same pipe (lib/win/pipes.js).
const PIPES = pipes.usesPipes();
ws.ownSock = PIPES ? pipes.newPipeName() : ownSock(ws.home);
try { fs.mkdirSync(ws.home, { recursive: true }); } catch { /* logged below if it matters */ }
const logger = createLogger(ws.log, { stderr: true });
// Phone mods from before they had a folder of their own (`@device phone` in a desktop folder): to the site's
// phone twin, once (lib/phonemods.js)
try {
  const r = require('./lib/phonemods').movePhoneMods(ws.modsDir, ws.private);
  for (const m of r.moved) logger.info(`moved the phone mod ${m.from} to ${m.to}: the phone view has a folder of its own now`);
} catch (e) { logger.warn(`phone mods: ${e.message}`); }
// Which extension started this helper: Chrome passes its origin as the first argument
// (chrome-extension://<id>/; Firefox passes the manifest's path, the Safari bridge nothing). 'unpacked'
// (the dev ID), 'store' (the Web Store's) or 'other' (config.json extensionIds); null when not Chrome's.
const CALLER_ID = callerExtensionId(process.argv[2]);
const CALLER_KIND = extensionKind(CALLER_ID);

// Protect the native messaging channel: anything that tries to print goes to the log instead.
console.log = (...a) => logger.info(...a);
console.info = (...a) => logger.info(...a);
console.debug = (...a) => logger.debug(...a);
console.warn = (...a) => logger.warn(...a);
console.error = (...a) => logger.error(...a);
console.trace = (...a) => logger.debug(...a);

const GRACE_MS = Number(envVar('TIMEOUT_GRACE')) >= 0 && envVar('TIMEOUT_GRACE') !== undefined
  ? Number(envVar('TIMEOUT_GRACE')) : 5000;
const DEFAULT_TIMEOUT_MS = 30000 + GRACE_MS; // 35 s with the default grace
const DEBOUNCE_MS = 150;
const LOADS_PAGE = new Set(['reload', 'navigate', 'open']);
const POLL_MS = 2000;
const SECONDARY_CHECK_MS = 500;

const state = {
  startedAt: Date.now(),
  role: 'starting', // 'primary' (serves the socket) | 'secondary' (mod sync only)
  hello: null,
  knownIds: null, // mod ids the last scan saw (null before the first): new ones get an origin
  helloAt: null,
  modsApplied: null,
  mods: [],
  modErrors: [],
  modWarnings: [],
  held: {}, // mod id -> held entry (see lib/held.js)
  review: {}, // mod id -> {facts, needs, claim}: what a mod the user has can do that they haven't seen (lib/held.js)
  updates: {}, // mod id -> new shipped version waiting (see lib/preinstalled.js pendingUpdates)
  twins: null, // another TRIF in the same browser profile, as the extension found it ('twins' message)
  lastSignature: null,
  lastFingerprint: null,
  twinStamp: undefined, // (the phone twins' files as syncMods last saw them: a change nudges a connected phone to sync)
  syncWriting: false, // (syncMods for the phone sync's own write: no nudge for it)
  phoneSwitches: null, // (the phone twins' switches as the extension last said: Map mod id -> {on, off, at}; null: never said)
  phoneSwitchesSent: new Map(), // (the phone's switches sent to the extension: mod id -> {key, when}, until its report has them)
  modsSet: 0, // numbers the sets sent in parts (modsPart `set`)
  resentFor: null, // the signature of the last set re-sent because the extension asked (modsResend)
  sentMods: null, // id -> hash of the last set sent to this extension, for 'modsSame' (null: send every mod whole)
  stdoutOpen: true,
  shuttingDown: false,
  installing: false, // an update is being installed
};

logger.info(`host ${VERSION} starting (node ${process.version}, home ${ws.home}, mods ${ws.modsDir}, args ${JSON.stringify(process.argv.slice(2))})`);
for (const n of privateMigration.notes) logger.info(n);
// (tests: Show in Finder runs this instead of open/xdg-open, lib/reveal.js; said, so a test can check before it clicks)
if (envVar('REVEAL_CMD')) logger.info(`reveal: TRIF_REVEAL_CMD stands in for open (${envVar('REVEAL_CMD')})`);
// API keys left in config.json (before 0.2.0) move to the keyring (lib/agentkeys.js), in the background.
require('./lib/agentkeys').migrateKeys(ws.home).then((k) => {
  for (const n of k.notes) logger.info(n);
  if (k.moved.length || k.left.length) { ws.config = workspace(ws.home).config; agents.forgetLoginStatus(); }
}, (e) => logger.warn(`couldn't move API keys out of config.json: ${e.message}`));
for (const e of privateMigration.errors) logger.warn(`couldn't move the private files out of the workspace: ${e}`);
// The guides side-panel runs read (AGENTS.md, TECHNIQUES.md, BOXED.md, CLAUDE.md): in step with this copy's
// helper/workspace/, which a git checkout changes without running setup (lib/guides.js; again before each run).
try { require('./lib/guides').syncGuides(ws, HELPER_DIR, { logger }); } catch (e) { logger.warn(`guides: ${e.message}`); }
if (ws.privateError) logger.warn(ws.privateError);
if (ws.configError) logger.warn(ws.configError);

// ---------------------------------------------------------------- native messaging

function sendToExtension(msg) {
  if (!state.stdoutOpen) throw new Error('the extension is not connected (stdout closed)');
  const frame = encode(msg);
  if (frame.length - 4 > MAX_TO_EXTENSION) {
    throw new Error(`message is ${Math.ceil((frame.length - 4) / 1024)} KB; Chrome's native messaging limit is 1 MB`);
  }
  process.stdout.write(frame);
}

/**
 * Whether the extension takes a mods set in parts: true or false once it has said hello (its `features`;
 * every extension that can sends the feature, so one without it is 0.2.4 or older), null before.
 */
function takesParts() {
  if (!state.hello) return null;
  return state.hello.features.includes('modsParts');
}

/**
 * Sends a {type:"mods"} message: as it is when it fits in one native message (what every extension
 * understands), else in modsPart messages the extension joins and applies all at once; to an extension
 * that takes 'modsSame', the mods it has already go without their code. Returns how it went: 'whole',
 * 'parts' (with the count), or 'waiting' (too big for one message, and no hello yet to say the extension
 * can take parts: the hello sends it again), with `bytes` sent and how many went without code (`same`).
 */
function sendMods(msg) {
  // Mods the extension already has go without their code, if it can take that (withSame).
  const same = state.hello?.features.includes('modsSame') ? state.sentMods : null;
  const out = same ? { ...msg, mods: withSame(msg.mods, same) } : msg;
  const nSame = same ? out.mods.filter((m) => m.same).length : 0;
  const json = JSON.stringify(out);
  const bytes = Buffer.byteLength(json);
  const sent = (r) => { state.sentMods = new Map(msg.mods.map((m) => [m.id, m.hash])); return { ...r, bytes, same: nSame }; };
  if (bytes <= MAX_TO_EXTENSION) { sendToExtension(out); return sent({ how: 'whole' }); }
  const parts = takesParts();
  if (parts === null) return { how: 'waiting', bytes };
  if (!parts) throw new Error(`the mods are ${Math.ceil(bytes / 1024)} KB, and this extension takes at most 1 MB in one message`);
  const set = `${process.pid}-${++state.modsSet}`;
  const list = modsParts(json, set);
  for (const part of list) sendToExtension(part);
  return sent({ how: 'parts', parts: list.length });
}

process.stdout.on('error', (e) => {
  state.stdoutOpen = false;
  // (Already shutting down because the browser closed our stdin: a last event written after that meets
  // a closed pipe too. Expected, not a warning.)
  if (state.shuttingDown) { logger.info(`stdout closed too (${e.code || e.message})`); return; }
  logger.warn(`stdout error (${e.code || e.message}); Chrome went away`);
  shutdown('stdout closed');
});

const decoder = new Decoder(onExtensionMessage, (e) => {
  logger.error('native messaging:', e.message);
  // After an oversize frame every later frame would be misread, so start over: the extension reconnects.
  if (e.fatal) shutdown('unreadable input from the extension', 1);
});
process.stdin.on('data', (chunk) => decoder.push(chunk));
process.stdin.on('end', () => shutdown('stdin closed (Chrome disconnected)'));
process.stdin.on('close', () => shutdown('stdin closed (Chrome disconnected)'));
process.stdin.on('error', (e) => shutdown(`stdin error: ${e.message}`));

// The browser that started this helper (its parent process), looked up once: it names the browser better than
// its extension can in some (Arc, Vivaldi). Each hello's name is checked against it (nameBrowser).
let launcher;
launchingBrowser().then((b) => {
  launcher = b;
  if (b) logger.info(`started by ${b.name} (${b.exe})`);
  if (state.hello) nameBrowser();
}, () => { launcher = null; });

/**
 * The browser's name in state.hello, from its hello and from what started the helper. When the helper knows
 * what started it, the extension is told the name (a `browser` message): it then names the browser so in
 * its panel too, and keeps that name over its own guesses.
 */
function nameBrowser() {
  const h = state.hello;
  if (!h || launcher === undefined) return;
  const name = reconcileBrowser(h, launcher);
  if (name !== h.browser) logger.info(`the browser is ${name} (its extension said ${h.browser})`);
  h.browser = name;
  if (!launcher) return;
  if (!state.stdoutOpen) return;
  try { sendToExtension({ type: 'browser', name }); } catch (e) { logger.warn(`could not send the browser's name: ${e.message}`); }
}

function onExtensionMessage(msg) {
  if (!msg || typeof msg !== 'object') return logger.warn('ignoring non-object message from extension');
  switch (msg.type) {
    case 'hello':
      state.hello = {
        version: msg.version ?? null, userScripts: !!msg.userScripts, chrome: msg.chrome ?? null, browser: msg.browser ?? 'Chrome',
        // (since 0.3.2: the kind of browser, and its own version where that isn't Chromium's or Firefox's)
        family: browserFamily(msg), browserVersion: typeof msg.browserVersion === 'string' && msg.browserVersion ? msg.browserVersion.slice(0, 40) : null,
        installId: typeof msg.installId === 'string' && msg.installId ? msg.installId : null,
        // What this extension can do beyond 0.2.4's protocol ('modsParts': mods sets in parts).
        features: Array.isArray(msg.features) ? msg.features.filter((f) => typeof f === 'string') : [],
        // (which TRIF it is: from Chrome's own argument, not from anything the extension says)
        id: CALLER_ID, kind: CALLER_KIND,
      };
      state.helloAt = Date.now();
      // (Every mod whole after a hello: it may come from an extension that just started, with other mods.)
      state.sentMods = null;
      nameBrowser();
      logger.info(`hello from extension ${msg.version} on ${state.hello.browser} ${state.hello.browserVersion || msg.chrome}; userScripts=${!!msg.userScripts}`);
      syncMods('hello', true);
      sendIdentity();
      sendUpdate();
      // (mod files the user downloads: only when they switched it on, lib/downloads.js)
      if (ws.config?.watchDownloads === true) downloadsWatcher().start().catch((e) => logger.warn(`downloads: ${e.message}`));
      else sendDownloads();
      break;
    case 'twins':
      // Another TRIF in the same browser profile (the extension asked the other IDs: background.js
      // findTwins): the unpacked one stands down while the store's runs. Shown by trif doctor.
      state.twins = {
        others: (Array.isArray(msg.others) ? msg.others : []).filter((o) => o && extensionKind(o.id)).slice(0, 4)
          .map((o) => ({ id: o.id, kind: extensionKind(o.id), version: typeof o.version === 'string' ? o.version.slice(0, 20) : null })),
        standingDown: !!msg.standingDown,
        at: Date.now(),
      };
      if (!state.twins.others.length) state.twins = null;
      logger.info(state.twins ? `another TRIF in this browser profile: ${state.twins.others.map((o) => `${o.kind} ${o.id} ${o.version || ''}`).join(', ')}${msg.standingDown ? '; this one stands down' : ''}` : 'no other TRIF in this browser profile now');
      break;
    case 'requestWaiting':
      onRequestWaiting(msg);
      break;
    case 'response':
      onExtensionResponse(msg);
      break;
    case 'request':
      onExtensionRequest(msg);
      break;
    case 'modsResend':
      // A set in parts didn't arrive whole, or a mod sent without its code wasn't there (the extension
      // logged why). Sent again once; if that fails too, the next change or reconnect sends it again.
      logger.warn(`the extension asked for the mods again: ${String(msg.reason ?? 'no reason given').slice(0, 300)}`);
      // (Whole: what it has may not be what we think, if a set didn't arrive or a mod sent as `same` was missing.)
      state.sentMods = null;
      if (state.lastSignature && state.resentFor !== state.lastSignature) {
        state.resentFor = state.lastSignature;
        syncMods('resend', true);
      }
      break;
    case 'siteSettings': {
      // ("Agent on this site" or the sensitive list changed in the panel: a paired phone's next run goes by it)
      try {
        const who = `${state.hello ? browserKey(state.hello) : 'browser'}:${state.hello?.installId || process.pid}`;
        if (require('./lib/sitecombos').saveSiteSettings(ws.home, who, {
          visibility: msg.visibility && typeof msg.visibility === 'object' ? msg.visibility : undefined,
          agentSites: msg.agentSites && typeof msg.agentSites === 'object' ? msg.agentSites : undefined,
        })) logger.info('the browser\'s site settings changed');
      } catch (e) { logger.warn(`site settings: ${e.message}`); }
      break;
    }
    case 'modsApplied':
      state.modsApplied = {
        registered: Array.isArray(msg.registered) ? msg.registered : [],
        errors: Array.isArray(msg.errors) ? msg.errors : [],
        at: Date.now(),
      };
      logger.info(`extension registered ${state.modsApplied.registered.length} mod(s)`);
      for (const e of state.modsApplied.errors) logger.warn(`extension could not register ${e.id}: ${e.error}`);
      // (which boxed mods this browser runs: one not registered, and not held, is off here (switched off, its
      // group or its site off, paused); a site's union of powers counts only the ones on, and one switched on is worked out again: sitecombos.js)
      try {
        const boxed = (state.mods || []).filter((m) => m.sandboxed).map((m) => m.id);
        const on = new Set(state.modsApplied.registered);
        const off = boxed.filter((id) => !on.has(id) && !(state.held && state.held[id]));
        const who = `${state.hello ? browserKey(state.hello) : 'browser'}:${state.hello?.installId || process.pid}`;
        // (and the sensitive sites of their own it knows of: mail.google.com's mods are its own site's, not google.com's)
        const sw = require('./lib/sitecombos').saveSwitches(ws.home, who, boxed, off, Array.isArray(msg.splits) ? msg.splits : null,
          msg.visibility && typeof msg.visibility === 'object' ? msg.visibility : undefined, // (visibility.js: for runs that come without it)
          msg.agentSites && typeof msg.agentSites === 'object' ? msg.agentSites : undefined); // ("Agent on this site": for a paired phone's runs)
        if (sw.changed) { logger.info(`boxed mods off in ${state.hello?.browser || 'this browser'}: ${off.join(', ') || 'none'}${sw.switchedOn.length ? `; switched on: ${sw.switchedOn.join(', ')}` : ''}`); scheduleSync('switches'); }
      } catch (e) { logger.warn(`switches: ${e.message}`); }
      // (the phone twins' switches, for the phone sync (docs/PHONE-SYNC.md section 4b): an extension that doesn't say
      // has none synced. One changed since the last report: the phones are nudged)
      if (msg.phoneSwitches && typeof msg.phoneSwitches === 'object' && !Array.isArray(msg.phoneSwitches)) {
        const next = new Map();
        for (const [id, v] of Object.entries(msg.phoneSwitches).slice(0, 2000)) if (/^phone~/.test(id) && v && typeof v === 'object') next.set(id, v);
        // (not for the phone's own switches arriving: switchNews; that echo made each switch a second sync, refused busy)
        const was = state.phoneSwitches;
        state.phoneSwitches = next;
        if (require('./lib/phonelink/sync').switchNews(was, next, state.phoneSwitchesSent)) { try { link.syncChanged(); } catch (e) { logger.warn(`phone sync: ${e.message}`); } }
      }
      break;
    case 'log': {
      const level = ['error', 'warn', 'info', 'debug'].includes(msg.level) ? msg.level : 'info';
      logger.write(level, '[extension]', String(msg.message));
      break;
    }
    default:
      logger.warn(`unknown message type from extension: ${JSON.stringify(msg).slice(0, 200)}`);
  }
}

// ---------------------------------------------------------------- mods folder

let debounceTimer = null;
let pollTimer = null;
const watchers = new Map(); // dir -> FSWatcher
let watchMode = null; // 'recursive' | 'per-dir'
let watchedDirIno = null;

function scheduleSync(reason) {
  if (state.shuttingDown) return;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => syncMods(reason, false), DEBOUNCE_MS);
}

// What a sandboxed mod's code would be able to do as a page script (lib/powers.js), by hash.
const pageFactsCache = new Map();
function pageFactsOf(m) {
  const key = `${m.hash}:${m.id}`;
  if (!pageFactsCache.has(key)) {
    if (pageFactsCache.size > 500) pageFactsCache.clear();
    const { powersOf, modSites } = require('./lib/powers');
    let facts = [];
    try { facts = powersOf(m.code || '', { sites: modSites(m) }).map((p) => p.fact); } catch { facts = []; }
    pageFactsCache.set(key, facts);
  }
  return pageFactsCache.get(key);
}

/** The phone twins' mod files (sites/phone~<site>/<name>.js), by name, size and time: what a phone sync would see change. */
function twinStamp() {
  const out = [];
  let folders = [];
  try { folders = fs.readdirSync(ws.modsDir).filter(isPhoneSite).sort(); } catch { return ''; }
  for (const folder of folders) {
    let files = [];
    try { files = fs.readdirSync(path.join(ws.modsDir, folder)).filter((f) => f.endsWith('.js') && !isIgnoredName(f)).sort(); } catch { continue; }
    for (const f of files) {
      try { const st = fs.lstatSync(path.join(ws.modsDir, folder, f)); out.push(`${folder}/${f}:${st.size}:${st.mtimeMs}`); } catch { /* gone */ }
    }
  }
  return out.join('\n');
}

function syncMods(reason, force) {
  if (state.shuttingDown) return;
  clearTimeout(debounceTimer);
  ensureWatchers();
  state.lastFingerprint = fingerprint();
  // A phone twin changed here (an edit, a chat's change, a delete), not by the phone sync itself: the connected
  // phones are nudged (docs/PHONE-SYNC.md section 7; nothing when syncing is off, link.syncChanged).
  const twins = twinStamp();
  if (state.twinStamp !== undefined && twins !== state.twinStamp && !state.syncWriting) {
    try { link.syncChanged(); } catch (e) { logger.warn(`phone sync: ${e.message}`); }
  }
  state.twinStamp = twins;
  const scanned = scanMods(ws.modsDir);
  let { mods } = scanned;
  const { problems, warnings } = scanned;
  // A mod renamed since the last look (its stable id in the same folder, or the same code: mods.js findRenames, a
  // rename in the code card, an agent's mv, the phone sync's): what the helper keys by its id moves with it before
  // held.js judges it, so it's the same mod (lib/rename.js moveKeys; idempotent, origins follow in trackOrigins).
  if (state.mods && state.mods.length) {
    try {
      const renames = findRenames(state.mods, mods);
      if (renames.length && require('./lib/rename').moveKeys(ws, renames)) logger.info(`renamed: ${renames.map((r) => `${r.from} -> ${r.to}`).join(', ')} (what it was allowed and its history kept)`);
    } catch (e) { logger.warn(`renames: ${e.message}`); }
  }
  // (an error here mustn't let a new or changed mod through unchecked: those wait until a sync works)
  try { state.held = updateHeld(ws, mods, runs.scopes()); } catch (e) { logger.error(`held mods: ${e.message}`); state.held = heldOnError(ws, mods, state.held, e); }
  // A change waiting for the user's OK to a mod that was running: the version that last ran keeps
  // running meanwhile (held.js lastRun), sent as the mod, marked `pending` (the panel shows the change).
  const pendingIds = new Set();
  mods = mods.map((m) => {
    // (held for being switched on: the very version that ran, which waits, as a new one would)
    if (!state.held[m.id] || state.held[m.id].by === 'switch') return m;
    const before = lastRun(ws.home, m.id);
    if (before === null) return m;
    try {
      const old = buildMod({ site: m.site, file: m.file, code: before }).mod;
      pendingIds.add(m.id);
      // (and the waiting change's style section, which needs no OK, on it: its CSS, and its settings' values
      // where the running version's settings take them; lib/stylesection.js restyle. A boxed or free mod only.)
      if (!m.style || old.rules) return old;
      const style = restyle(old.style, m.style);
      if (JSON.stringify(style) === JSON.stringify(old.style || null)) return old;
      return { ...old, style, hash: sha1(`${old.hash}\nstyle ${JSON.stringify(style)}`) };
    } catch { return m; }
  });
  // An extension from before sets could go in parts takes 1 MB of mods in all (planModsMessage).
  const plan = takesParts() === false
    ? planModsMessage(mods, { who: `TRIF ${state.hello.version || '(an old version)'} in ${state.hello.browser}` })
    : planMods(mods);
  // What mods the user has can do that they haven't seen yet (held.js reviewItems): the panel asks once.
  try { state.review = reviewItems(ws.home, mods, state.held); } catch (e) { logger.error(`mods to review: ${e.message}`); state.review = {}; }
  const origins = trackOrigins(mods);
  const importedIds = require('./lib/share').loadImported(ws.home);
  // Held mods still go to the extension (the panel lists them with an Allow button), marked so they aren't
  // registered. Preinstalled mods are marked startOff: the extension switches them off when it first sees them.
  const startOff = startOffIds(ws.home);
  // A newer version of a shipped mod the user changed (preinstalled.js): the panel offers it on the mod.
  let updates = {};
  try { updates = pendingUpdates(ws.home, mods); } catch (e) { logger.warn(`shipped mod updates: ${e.message}`); }
  state.updates = updates;
  // Shipped mods folded into this one whose old copy went to the trash: each browser carries their
  // switches over, once (preinstalled.js retireShippedMods).
  let absorbed = {};
  try { absorbed = absorbedIds(ws.home); } catch (e) { logger.warn(`retired mods: ${e.message}`); }
  // Tim's mods the user deleted and got back (Settings' "Add the rest"): each browser switches each one as
  // listed once per stamp, as for a new one (preinstalled.js readded).
  let readded = {};
  try { readded = readdedIds(ws.home); } catch (e) { logger.warn(`Tim's mods: ${e.message}`); }
  // Shipped mods TRIF updated by itself: stamped, so a browser where that group's new mods start off
  // switches them off once (preinstalled.js autoUpdatedIds).
  let autoUpdated = {};
  try { autoUpdated = autoUpdatedIds(ws.home); } catch (e) { logger.warn(`Tim's mods: ${e.message}`); }
  let notShipped = {};
  try { notShipped = changedShipped(examplesDir(), mods, ws.home); } catch (e) { logger.warn(`Tim's mods: ${e.message}`); }
  const allowedNow = loadAllowed(ws.home);
  const splitsNow = splitsOf(ws.home); // (the sensitive sites of their own: each its own site, sitecombos.js)
  const sent = plan.mods.map((m) => {
    // (facts: TRIF's own reading of the code; claim: what the agent says it does, shown apart as the agent's)
    const h = state.held[m.id], r = state.review && state.review[m.id];
    const info = h ? { site: h.site, reason: h.reason, facts: h.facts || [h.reason], claim: h.claim || '', by: h.by || 'agent', hash: h.hash, needs: Array.isArray(h.needs) ? h.needs : [],
      ...(h.reach ? { reach: h.reach } : {}), ...(h.runId ? { runId: h.runId } : {}),
      // (a change the phone sync brought: the phone's name, for "From {phone}" on the card)
      ...(h.phone ? { phone: String(h.phone).slice(0, 80) } : {}),
      // (and the phone that allowed this very version there: the approval hint's words, never an approval here)
      ...(h.allowedOn ? { allowedOn: String(h.allowedOn).slice(0, 80) } : {}),
      // (a boxed mod asking for powers: what it asks for, which TRIF enforces, not what TRIF read in its code)
      ...(Array.isArray(h.needs) && h.needs.length && h.needs.every((k) => /^(power|site):/.test(k)) ? { asks: true } : {}) } : null;
    const out = h && pendingIds.has(m.id) ? { ...m, pending: info }
      : h ? { ...m, held: info }
      : r ? { ...m, review: { facts: r.facts, needs: r.needs || [], claim: r.claim, ...(r.reach ? { reach: r.reach } : {}) } } : m;
    const o = origins[m.id];
    const withOrigin0 = o ? { ...out, origin: { by: o.by, browser: o.browser, ...(o.live ? { live: true } : {}) } } : out;
    const withOrigin = importedIds[m.id] ? { ...withOrigin0, imported: true } : withOrigin0; // (lib/share.js importMod)
    const withUpdate = updates[m.id] ? { ...withOrigin, update: updates[m.id] } : withOrigin;
    const withAbsorbs = absorbed[m.id] ? { ...withUpdate, absorbs: absorbed[m.id] } : withUpdate;
    const withReadded0 = readded[m.id] ? { ...withAbsorbs, readded: readded[m.id] } : withAbsorbs;
    const withReadded1 = autoUpdated[m.id] ? { ...withReadded0, autoUpdated: autoUpdated[m.id] } : withReadded0;
    // (says it's Tim's, but isn't a version TRIF shipped: the panel says "changed" beside "Tim's mod")
    const withReadded = notShipped[m.id] ? { ...withReadded1, sourceChanged: true } : withReadded1;
    // A sandboxed mod: what its code could do as a page script, for a browser without TRIF's sandbox, which
    // holds it until the user allows that (extension/lib.js sandboxFallback)
    // (and for the row and code card: a boxed mod's powers in words; what TRIF read in a free mod's code)
    // (and what its sites' mods together are approved for: the sandbox lets their acts through beside those powers)
    const siteOk = m.sandboxed ? siteOkFor(m, scanned.mods, allowedNow, splitsNow) : [];
    // (and, for the code card's Details: what its sites' boxed mods are allowed to do together, as their holds showed it)
    const siteReach = m.sandboxed ? sitesOf(m, scanned.mods, splitsNow).map((s) => [s, approvedUnion(allowedNow, s)]).filter(([, u]) => u.length)
      .map(([s, u]) => siteReachOf(s, u, u, clickWordsOf([m]))) : [];
    const withFacts = m.sandboxed ? { ...withReadded, pageFacts: pageFactsOf(m), powerInfo: powerInfo(m), ...(siteOk.length ? { siteOk } : {}), ...(siteReach.length ? { siteReach } : {}) }
      : m.rules ? withReadded : { ...withReadded, found: [...new Set(powersFor(m).map((p) => String(p.key).split(':')[0]))] };
    return startOff.has(m.id) ? { ...withFacts, startOff: true } : withFacts;
  });
  // Sites TRIF starts on for (preinstalled.json): each browser turns each one on the first time it sees it.
  const sitesOn = startSitesOn(ws.home);
  // Tim's mods, site by site: which the user added (or chose none for), and what each site's are, for the
  // setup page's checklist, Settings and a site's "Add Tim's mods" link.
  let starter = null;
  try { starter = starterOffer(ws.home, examplesDir(), undefined, undefined, { modsDir: ws.modsDir }); } catch (e) { logger.warn(`Tim's mods: ${e.message}`); }
  // (everything the panel shows about a mod, so a change to any of it goes out: a review done, say)
  const signature = sent.map((m) => `${m.id}:${m.hash}${m.held ? `:held ${m.held.needs.join(',')}${m.held.allowedOn ? ` ok ${m.held.allowedOn}` : ''}` : ''}${m.pending ? `:pending ${m.pending.hash} ${m.pending.needs.join(',')}${m.pending.allowedOn ? ` ok ${m.pending.allowedOn}` : ''}` : ''}${m.siteOk ? `:site ${m.siteOk.join(',')}` : ''}${m.review ? `:review ${m.review.facts.join('|')}` : ''}${m.startOff ? ':off' : ''}${m.origin ? `:${m.origin.by}${m.origin.live ? '+live' : ''}` : ''}${m.update ? `:update ${JSON.stringify(m.update)}` : ''}${m.absorbs ? `:absorbs ${m.absorbs.join(',')}` : ''}${m.readded ? `:readded ${m.readded}` : ''}${m.autoUpdated ? `:auto ${m.autoUpdated}` : ''}`).join('|') +
    `|sites:${sitesOn.join(',')}|starter:${JSON.stringify(starter)}`;
  const errors = [...problems, ...plan.errors];
  const errorsChanged = JSON.stringify(errors) !== JSON.stringify(state.modErrors) || JSON.stringify(warnings) !== JSON.stringify(state.modWarnings);
  state.pending = [...pendingIds];
  state.mods = scanned.mods; // (the files as they are: a waiting change's own text, for Show code and the diff)
  state.modErrors = errors;
  state.modWarnings = warnings;
  if (errorsChanged) {
    for (const e of errors) logger.error(`mod ${e.id}: ${e.error}`);
    for (const w of warnings) logger.warn(`mod ${w.id}: ${w.warning}`);
  }
  if (!force && signature === state.lastSignature) return;
  state.lastSignature = signature;
  try {
    // (defaultOrder: the side panel's order for a site's shipped mods until the user drags them; preinstalled.js.)
    const t0 = Date.now();
    const r = sendMods({ type: 'mods', mods: sent, sitesOn, defaultOrder: DEFAULT_ORDER, ...(starter ? { starter } : {}) });
    const nHeld = sent.filter((m) => m.held).length;
    const kb = `${Math.ceil(r.bytes / 1024)} KB`;
    if (r.how === 'waiting') {
      // Before the hello (which syncs again) we don't know whether the extension can take parts.
      state.lastSignature = null;
      logger.info(`${sent.length} mod(s), ${kb}: too big for one message, waiting for the extension's hello (${reason})`);
    } else {
      logger.info(`sent ${sent.length} mod(s) to the extension${nHeld ? ` (${nHeld} held)` : ''}${r.same ? ` (${r.same} it has already, without their code)` : ''}, ${kb}${r.how === 'parts' ? ` in ${r.parts} parts` : ''}, in ${Date.now() - t0} ms (${reason})`);
    }
  } catch (e) {
    logger.error(`could not send mods: ${e.message}`);
  }
}

/**
 * Attribute mod ids this scan sees for the first time (not on the first scan: those existed before this
 * helper started) to the agent run that made them, and return all origins (lib/origins.js).
 */
function trackOrigins(mods) {
  const ids = new Set(mods.map((m) => m.id));
  if (state.knownIds) {
    // A renamed file (same code, same site folder; state.mods is the last scan) keeps its mod's origin.
    const renames = findRenames(state.mods, mods);
    if (renames.length) {
      try { if (renameOrigins(ws.home, renames)) logger.info(`kept where ${renames.map((r) => r.to).join(', ')} came from (renamed)`); } catch (e) { logger.error(`origins: ${e.message}`); }
    }
    const renamed = new Set(renames.map((r) => r.to));
    const fresh = [...ids].filter((id) => !state.knownIds.has(id) && !renamed.has(id));
    if (fresh.length) {
      // Every helper reads the same run markers (this one's runs included), so they all agree.
      const me = state.hello?.installId || null;
      let active = [];
      try { active = activeRuns(ws.home).map((r) => ({ ...r, own: !!me && r.by === me })); } catch (e) { logger.warn(`active runs: ${e.message}`); }
      active.sort((a, b) => Number(b.own) - Number(a.own));
      // (when each file was written: only one written while its run was going counts as that run's own, lib/origins.js live)
      const byId = new Map(mods.map((m) => [m.id, m]));
      const writtenAt = {};
      for (const id of fresh) { try { writtenAt[id] = fs.statSync(byId.get(id).file).mtimeMs; } catch { /* gone again */ } }
      try {
        if (recordOrigins(ws.home, fresh, active, Date.now(), writtenAt)) logger.info(`recorded where ${fresh.join(', ')} came from`);
      } catch (e) { logger.error(`origins: ${e.message}`); }
    }
  }
  state.knownIds = ids;
  return loadOrigins(ws.home);
}

function closeWatchers() {
  for (const w of watchers.values()) { try { w.close(); } catch { /* ignore */ } }
  watchers.clear();
}

function addWatcher(dir, recursive) {
  const w = fs.watch(dir, { recursive }, () => scheduleSync('change'));
  w.on('error', (e) => {
    logger.warn(`watcher error on ${dir}: ${e.message}`);
    try { w.close(); } catch { /* ignore */ }
    watchers.delete(dir);
    scheduleSync('watcher error');
  });
  watchers.set(dir, w);
}

function ensureWatchers() {
  if (state.shuttingDown) return;
  let st = null;
  try { st = fs.statSync(ws.modsDir); } catch { /* missing */ }
  if (!st) {
    try {
      fs.mkdirSync(ws.modsDir, { recursive: true });
      st = fs.statSync(ws.modsDir);
      logger.info(`created mods folder ${ws.modsDir}`);
    } catch (e) {
      if (watchers.size) closeWatchers();
      return;
    }
  }
  // The folder was deleted and recreated: old watchers point at nothing.
  if (watchedDirIno !== null && watchedDirIno !== st.ino) closeWatchers();
  watchedDirIno = st.ino;

  if (watchMode !== 'per-dir' && !watchers.has(ws.modsDir)) {
    try {
      addWatcher(ws.modsDir, true);
      watchMode = 'recursive';
      return;
    } catch (e) {
      if (watchMode === 'recursive') { logger.warn(`could not watch ${ws.modsDir}: ${e.message}`); return; }
      watchMode = 'per-dir'; // recursive fs.watch unsupported (Linux on Node < 20)
      logger.info('recursive fs.watch unavailable; watching folders individually');
    }
  }
  if (watchMode === 'per-dir') {
    const wanted = new Set([ws.modsDir]);
    try {
      for (const d of fs.readdirSync(ws.modsDir, { withFileTypes: true })) {
        if (d.isDirectory()) wanted.add(path.join(ws.modsDir, d.name));
      }
    } catch { /* ignore */ }
    for (const [dir, w] of watchers) if (!wanted.has(dir)) { try { w.close(); } catch { /* ignore */ } watchers.delete(dir); }
    for (const dir of wanted) if (!watchers.has(dir)) { try { addWatcher(dir, false); } catch { /* ignore */ } }
  }
}

// Safety net for missed events (editors doing atomic renames, folders deleted out from under us).
// What a sync depends on: the mods folder, held.json (another browser's helper may hold or approve a
// mod; this one must send the change on too), and preinstalled.json (setup, or the user's choice in
// another browser, changes which shipped mods have a new version waiting).
function fingerprint() {
  const stamp = (f) => { try { const st = fs.statSync(f); return `${st.mtimeMs}:${st.size}`; } catch { return ''; } };
  return `${folderFingerprint(ws.modsDir)}\nheld ${stamp(heldFile(ws.home))}\npreinstalled ${stamp(path.join(ws.home, 'preinstalled.json'))}`;
}

function poll() {
  if (state.shuttingDown) return;
  ensureWatchers();
  // The phone link: what another browser's helper changed in its file, and whether helper.sock is still ours.
  try {
    link.refresh();
    if (link.owner && !ownsSock()) { logger.info('phone link: helper.sock is another helper\'s now, so is the link'); link.stop(); }
  } catch (e) { logger.warn(`phone link: ${e.message}`); }
  const fp = fingerprint();
  if (fp !== state.lastFingerprint) scheduleSync('poll');
}

// ---------------------------------------------------------------- agent runs (side panel)

// config.json can change while Chrome runs (`trif setup` re-records PATH), so re-read it per run.
// The extension's install id rides along so runs mark themselves for the other browsers (lib/origins.js).
const runs = new Runs({
  getWorkspace: () => ({ ...workspace(ws.home), installId: state.hello?.installId || null, browser: state.hello?.browser || '' }),
  logger, onEvent: onAgentEvent, onRequest: onRunRequest,
  // A run's change copied into the mods folder (runs.js _syncStage): to the browser now, not at the watcher's next event.
  onStaged: () => syncMods('agent run', false),
  // The user's consent to run an agent under an organization's settings instead of TRIF's sandbox, read
  // fresh each time (another browser's helper may have changed it). Only agent.withoutSandbox sets it.
  withoutSandbox: {
    allowed: (agent) => withoutSandbox.allowed(ws.home, agent),
    consents: () => withoutSandbox.consents(ws.home),
    guard: (before) => withoutSandbox.guard(ws.home, before, { logger }),
  },
});

/**
 * A request from a run's mailbox (runs.js _serveBox). It's the run's, whatever it says: the run's token
 * goes in, so it's limited to the run's site like any request carrying it. Answered once, through
 * `respond`, by a stand-in for the socket the rest of this file replies on.
 */
function onRunRequest(run, line, respond) {
  let req;
  try { req = JSON.parse(line); } catch { return respond(JSON.stringify({ id: null, ok: false, error: 'bad request JSON' })); }
  if (!req || typeof req !== 'object' || Array.isArray(req)) return respond(JSON.stringify({ id: null, ok: false, error: 'bad request' }));
  const answer = { destroyed: false, writable: true, write(text) { if (this.destroyed) return; this.destroyed = true; this.writable = false; respond(text); } };
  onClientLine(answer, JSON.stringify({ ...req, token: run.token }));
}
const logins = new Logins({ getWorkspace: () => workspace(ws.home), logger, onEvent: onAgentEvent });
const runSubscribers = new Map(); // runId or loginId -> Set of CLI sockets that started it (see onClientLine)
const AGENT_COMMANDS = new Set(['mod.historyCode', 'mod.historyDiff', 'mod.historyRestore', 'mod.export', 'mod.exportSite', 'mod.toPhone', 'mod.import',
  'files.add', 'files.begin', 'files.slice', 'files.end', 'files.abort', 'files.list', 'files.remove', 'files.reveal', 'mod.reveal', 'agent.list', 'agent.start', 'agent.stop', 'agent.running', 'agent.login', 'agent.loginCode', 'agent.loginCancel', 'mod.approve', 'mod.reject', 'mod.review', 'mod.undo', 'mod.history',
  'mod.update', 'instructions.get', 'instructions.set', 'agent.models', 'agent.openModel', 'agent.openModel.set', 'agent.openModel.setKey', 'agent.openModel.removeKey', 'update.check', 'update.install', 'update.setAuto', 'report.build',
  'shipped.install', 'shipped.none', 'sensitive.split', 'mod.save', 'mod.undoEdit', 'mod.rename', 'mod.preview']);
// Only from the side panel, by a click there: never from the socket (the user's terminal, or `trif` in
// a run, which also has its mailbox), only from the extension's own connection (onExtensionRequest),
// whose background takes it from the panel page alone. Runs can't reach that connection: their
// sandboxes have no network and can't write the private folder, where the consent is kept.
// (agent.inject: a message the user sent from the panel while its run works, written into that run.)
// (inview.shot: the picture of what's in view as the person sent a message, extension/inview.js, lib/inview.js.)
const PANEL_COMMANDS = new Set(['agent.withoutSandbox', 'agent.logout', 'agent.inject', 'inview.shot', 'downloads.status', 'downloads.setWatch', 'downloads.take', 'downloads.done', 'downloads.ignore', ...PHONE_COMMANDS]);

// The phone link (lib/phonelink/link.js; docs/PHONE-LINK.md). Every helper has the store; the listener, the
// announcer and the phones' runs are in the helper that owns helper.sock alone (becomePrimary), and nothing
// listens there either until the user turns the link on in the side panel and connects a phone.
const link = new Link({
  home: ws.home, runs, version: VERSION, log: (line) => logger.info(line),
  getWorkspace: () => workspace(ws.home),
  // (the phone sync wrote a twin's file: the mods looked at again now, held.js judging it, and no nudge back)
  afterWrite: () => {
    state.syncWriting = true;
    try { syncMods('phone sync', false); } finally { state.syncWriting = false; }
    return state.held;
  },
  // (the phone twins' switches in this browser: what the extension last said, and the phone's sent to it; its next
  // report says they're in)
  switches: {
    get: () => state.phoneSwitches,
    set: (list) => {
      if (!state.stdoutOpen || state.shuttingDown) return false;
      sendToExtension({ type: 'phoneSwitches', set: list.map((x) => ({ id: x.modId, on: x.on, off: x.off, at: x.at })) });
      const { switchKey, readSwitch } = require('./lib/phonelink/sync');
      for (const x of list) { const v = readSwitch({ on: x.on, off: x.off }); if (v) state.phoneSwitchesSent.set(x.modId, { key: switchKey(v), when: Date.now() }); }
      logger.info(`phone sync: ${list.length} switch(es) from the phone: ${list.map((x) => `${x.modId} ${x.on ? 'on' : 'off'}${x.off.length ? ` (off on ${x.off.join(', ')})` : ''}`).join('; ').slice(0, 500)}`);
      return true;
    },
  },
  // (a phone's run uses this computer's default agent: the first one that is installed, as agent.list says)
  agent: () => {
    const r = agents.listAgents(workspace(ws.home), { version: false });
    const a = r.agents.find((x) => x.id === r.default);
    return a && a.available ? { id: a.id, name: a.name, model: null } : null;
  },
});
// The side panel is told when the link changes, once it has asked about it (an older extension never does).
let linkWatched = false;
function tellPanel(status) {
  if (!linkWatched || !state.stdoutOpen || state.shuttingDown) return;
  try { sendToExtension({ type: 'phoneLink', status }); } catch (e) { logger.warn(`could not send the phone link's status: ${e.message}`); }
}
link.on('change', () => {
  if (state.shuttingDown) return;
  if (link.owner) {
    const status = linkStatus();
    tellPanel(status);
    tellHelpers(status);
    return;
  }
  // (not the owner: what the owner says, so this panel shows its pairing window and its phones' syncs too)
  if (!linkWatched) return;
  phoneCommand('phone.status', {}).then(tellPanel, (e) => logger.warn(`phone link: ${e.message}`));
});

// ---- the phone link through another browser's helper (lib/phonelink/relay.js) ----
// Every browser's panel can connect a phone, list and remove phones and change the link's settings: a helper that
// doesn't own the link relays its panel's phone.* to the one that does (helper.sock's), which tells every helper
// when the link changes. When the owner goes (its browser quits), another helper takes helper.sock, and the link
// with it (becomePrimary): the same key and the same port, so the phones find it again with no pairing.

/** The link's status as this helper's panel is told it: the owner's browser's name with it. */
function linkStatus() {
  return { ...link.status(), browser: state.hello?.browser || null };
}
let relayKeyCache = null;
function relayKey() {
  if (!relayKeyCache) relayKeyCache = phoneRelay.relayKey(ws.private);
  return relayKeyCache;
}
/** The owner tells every other helper how the link is now (each tells its panel, if it has asked). */
let toldHelpers = Promise.resolve();
function tellHelpers(status) {
  const others = helperSockets(ws.home).filter((h) => h.pid !== process.pid).map((h) => h.sock);
  if (!others.length) return;
  let key;
  try { key = relayKey(); } catch (e) { logger.warn(`phone link: no relay key (${e.code || e.message})`); return; }
  toldHelpers = toldHelpers.then(() => Promise.all(others.map((sock) => phoneRelay.ask(sock, 'phone.relayed', { key, status }, 3000).catch(() => null)))).catch(() => {});
}
/**
 * A phone.* command of this helper's panel: the link's own, when this helper owns it; else relayed to the one that
 * does. When none answers as the owner (none there, or one from before the relay), the file's part here (on, off,
 * remove, the sync switch) and, for what needs the owner, the owner's browser's name in the error.
 */
async function phoneCommand(cmd, args) {
  if (link.owner) {
    const r = await link.command(cmd, args);
    return r && typeof r === 'object' ? { ...r, browser: state.hello?.browser || null } : r;
  }
  let answer = null;
  let why = null;
  try {
    answer = await phoneRelay.ask(ws.sock, 'phone.relay', { key: relayKey(), cmd, args }, cmd === 'phone.on' ? 60000 : 20000);
  } catch (e) {
    if (e.code === 'timeout') throw e; // (it may have done it: not done twice)
    why = e.message;
  }
  if (answer && answer.ok) return answer.result;
  // (the owner's own answer: an error of the link's, said as it is. Anything else, a helper from before the relay)
  if (answer && answer.relay && answer.code !== 'not-owner' && answer.code !== 'refused') { const e = new Error(String(answer.error || 'the other helper refused')); e.code = answer.code; throw e; }
  if (answer) why = answer.error;
  // (no relay: as before, with the owner's browser named)
  const owner = await ownerBrowser();
  logger.info(`phone link: ${cmd} here, not relayed (${why || 'no answer'})`);
  try {
    const r = await link.command(cmd, args);
    return r && typeof r === 'object' ? { ...r, browser: owner } : r;
  } catch (e) {
    if (e.code === 'elsewhere' && owner) e.message = `TRIF in ${owner} has the phone link just now: connect the phone from there, or quit ${owner}`;
    throw e;
  }
}
/** The browser whose helper serves helper.sock (its ping), or null. */
async function ownerBrowser() {
  try {
    const info = await phoneRelay.ask(ws.sock, 'ping', {}, 1500);
    return (info.ok && info.result && info.result.extension && info.result.extension.browser) || null;
  } catch { return null; }
}
/**
 * phone.relay and phone.relayed from another helper (the socket: never from a run, whose token isn't taken here,
 * nor from anyone without the relay key, which is in the private folder). Answers through `answer(msg)`.
 */
function onRelay(cmd, args, answer) {
  if (!phoneRelay.keyMatches(ws.private, args.key)) return answer({ ok: false, error: 'only another browser\'s TRIF helper can relay the phone link', code: 'refused' });
  if (cmd === 'phone.relayed') {
    // (the owner's news: this panel, if it has asked about the link)
    if (!link.owner && args.status && typeof args.status === 'object' && !Array.isArray(args.status)) {
      const { qr, ...status } = args.status; // (never a QR's text in news: it's only ever an answer to its panel)
      tellPanel(status);
    }
    return answer({ ok: true, result: {} });
  }
  if (!link.owner) return answer({ ok: false, error: 'this helper doesn\'t have the phone link', code: 'not-owner' });
  const inner = typeof args.cmd === 'string' ? args.cmd : '';
  if (!PHONE_COMMANDS.includes(inner)) return answer({ ok: false, error: `"${inner.slice(0, 40)}" isn't a phone link command`, code: 'refused' });
  const innerArgs = args.args && typeof args.args === 'object' && !Array.isArray(args.args) ? args.args : {};
  logger.info(`phone link: ${inner} from another browser's panel`);
  Promise.resolve().then(() => link.command(inner, innerArgs)).then(
    (r) => answer({ ok: true, result: r && typeof r === 'object' ? { ...r, browser: state.hello?.browser || null } : r }),
    (e) => answer({ ok: false, error: e.message, code: e.code || null }),
  );
}
/** helper.sock is still the one this helper made (a helper that lost it gives up the phone link). */
function ownsSock() {
  if (!server || serverIno === null) return !!server;
  try { return fs.statSync(ws.sock).ino === serverIno; } catch { return false; }
}
// Helper-local too, but a run may use them, on its own site's mods only (lib/trash.js siteInScope; runMod below).
// (mod.code and mod.diff only read: a mod's text, a waiting change against the version that ran)
const MOD_FILE_COMMANDS = new Set(['mod.delete', 'mod.restore', 'mod.code', 'mod.diff']);
// The page commands a run's `trif` sends (cli.js; AGENTS.md "The CLI"): the only ones that go on from a run
// to the extension, which holds each to the run's site (args.scope: background.js scopedTab, checkScopeUrl).
const RUN_PAGE_COMMANDS = new Set(['status', 'tabs', 'run', 'reload', 'navigate', 'open', 'close', 'text', 'sweep', 'screenshot',
  'record', 'requests', 'request', 'errors', 'logs', 'mod.enable', 'mod.notBroken']);
// Everything a run may ask, by its token or through its mailbox (onClientLine): the helper's own `ping` and
// `mods` (answered for the run's site alone: helperInfo, runMod), the mod-file commands and those page
// commands. Anything else from a run is refused there and never sent on to the extension, whatever the
// extension would make of it: a command added later is a run's only once it's named here.
const RUN_COMMANDS = new Set(['ping', 'mods', ...MOD_FILE_COMMANDS, ...RUN_PAGE_COMMANDS]);
// A phone's run (phonelink/remoterun.js): the helper's own of those (its page is on the phone, not in a tab here,
// so none of RUN_PAGE_COMMANDS) and `trif phone page|try|screenshot`, which are a phone run's alone.
const PHONE_RUN_COMMANDS = new Set([...[...RUN_COMMANDS].filter((c) => REMOTE_COMMANDS.has(c) && !RUN_PAGE_COMMANDS.has(c)), ...REMOTE_TOOLS.keys()]);

const siteOfId = (id) => String(id ?? '').trim().split('/')[0];
/**
 * Whether a mod is a run's site's, by its id: the rule its delete and restore go by (lib/trash.js siteInScope).
 * A phone view's run: its phone twin's mods only; a sensitive site of its own and its parent: each other's
 * aren't. `scope`, `splits`: the run's (onClientLine sets args.scope and args.scopeSplits from its token).
 */
function runMod(id, scope, splits) {
  return !!scope && siteInScope(siteOfId(id), scope, Array.isArray(splits) ? splits : []);
}
/**
 * A mod's text or diff asked for by id (mod.code, mod.diff): from a run, its own site's mods only, said before
 * the mod is looked up (so the answer doesn't tell which other mods there are). The side panel and the user's
 * terminal send no scope: every mod.
 */
function checkRunReads(id, args) {
  if (args.scope === undefined && args.agentRun === undefined) return;
  if (runMod(id, args.scope, args.scopeSplits)) return;
  throw new Error(`this chat can only show mods of ${args.scope || 'its own site'}; ${String(id || '(no id)').slice(0, 200)} is another site's`);
}

// Merges proposed in a side-panel chat (agent.start with `merge`): mod id -> {scope, hash, version,
// before} (preinstalled.js mergeRequest). The proposing run only explains and asks; the user's go-ahead
// is a later run in the same chat, which edits the file. So after every run on that site (runsOnScope),
// mergeSettled checks whether the user's copy now has the merge (changed since the proposal, with the
// new @version) and, if so, settles the update. In memory: after a helper restart, Merge proposes again.
const pendingMerges = new Map();
const mergeRunIds = new Map(); // runId -> the ids of pendingMerges that run may settle

function settleMerges(runId) {
  const ids = mergeRunIds.get(runId);
  mergeRunIds.delete(runId);
  for (const id of ids || []) {
    const m = pendingMerges.get(id);
    if (!m) continue;
    let r;
    try { r = mergeSettled(workspace(ws.home), id, m); } catch (e) { logger.warn(`couldn't check the merge of ${id}: ${e.message}`); continue; }
    if (r === 'merged') logger.info(`merged the new version of ${id} (run ${runId})`);
    if (r !== 'waiting') pendingMerges.delete(id);
  }
}

function onAgentEvent(runId, event) {
  // A run in a chat with a merge proposed may have done it: settle the update (before the mods go out
  // again below, so the panel's offer goes away with this run's done).
  if (event && event.kind === 'done' && mergeRunIds.has(runId)) settleMerges(runId);
  // Before the run's last event goes out: hold what it wrote for other sites, and say so in `done`.
  if (event && event.kind === 'done' && String(runId).startsWith('r')) {
    syncMods('agent done', false);
    const held = Object.entries(state.held).filter(([, h]) => h.runId === runId).map(([id, h]) => ({ id, reason: h.reason, facts: h.facts || [h.reason] }));
    if (held.length) event.held = held;
  }
  // (A run that found the agent logged out: runs.js tells lib/agents, so agent.list says so.)
  // A phone's run goes to its phone (phonelink/remote.js), never to the extension: the phone's chat isn't a
  // panel's. Every other run goes to the extension (panels ignore runs they didn't start).
  const phones = link.onEvent(runId, event);
  if (!phones && state.stdoutOpen) {
    try { sendToExtension({ type: 'agentEvent', runId, event }); } catch (e) { logger.warn(`could not send agent event: ${e.message}`); }
  }
  const subs = runSubscribers.get(runId);
  if (subs) for (const s of subs) reply(s, { type: 'agentEvent', runId, event });
  if (event.kind === 'done') { runSubscribers.delete(runId); stopRunRecording(runId); closeRunTabs(runId); }
}

// The network recorder keeps whole request and response bodies (logins, API calls) for as long as it's
// on, so recording an agent run switches on (`trif record <site> on` from the run) goes off again
// when that run ends: runId -> sites it switched on. Recording the user switched on from a terminal is
// theirs to switch off.
const recordingByRun = new Map();

function noteRecording(runId, result) {
  const site = result && typeof result.site === 'string' ? result.site : null;
  if (!site || !Array.isArray(result.recording)) return;
  if (!result.recording.includes(site)) {
    for (const sites of recordingByRun.values()) sites.delete(site); // off, whoever switched it on
  } else if (runId && result.changed) {
    if (!recordingByRun.has(runId)) recordingByRun.set(runId, new Set());
    recordingByRun.get(runId).add(site);
  }
}

// Tabs a run opened (`trif open`) are its own: closed when it ends, unless the user is looking at one
// (the extension's close refuses that tab) or closed it already. runId -> tab ids.
const tabsByRun = new Map();
function noteOpened(runId, result) {
  if (!runId || !result || !Number.isInteger(result.id)) return;
  if (!tabsByRun.has(runId)) tabsByRun.set(runId, new Set());
  tabsByRun.get(runId).add(result.id);
}
function closeRunTabs(runId) {
  const tabs = tabsByRun.get(runId);
  tabsByRun.delete(runId);
  if (!tabs || !state.stdoutOpen) return;
  for (const tab of tabs) {
    const extId = `h${++requestCounter}`;
    try { sendToExtension({ type: 'request', id: extId, cmd: 'close', args: { tab } }); } catch (e) { logger.warn(`couldn't close tab ${tab}: ${e.message}`); continue; }
    // (an answer that it's gone, or that the user is on it, is fine: nothing to do)
    const sink = { destroyed: false, writable: true, write(text) { const r = JSON.parse(text); if (r.ok) logger.info(`closed tab ${tab}: run ${runId} opened it and has ended`); } };
    pending.set(extId, { sock: sink, clientId: null, cmd: 'close', runId: null, timer: setTimeout(() => pending.delete(extId), DEFAULT_TIMEOUT_MS) });
  }
}

function stopRunRecording(runId) {
  const sites = recordingByRun.get(runId);
  recordingByRun.delete(runId);
  if (!sites) return;
  for (const site of sites) {
    if ([...recordingByRun.values()].some((other) => other.has(site))) continue; // another run still wants it
    logger.info(`recording on ${site} off: run ${runId} that switched it on has ended`);
    const extId = `h${++requestCounter}`;
    try { sendToExtension({ type: 'request', id: extId, cmd: 'record', args: { site, on: false } }); } catch (e) {
      logger.warn(`couldn't switch recording off on ${site}: ${e.message}`);
      continue;
    }
    const sink = { destroyed: false, writable: true, write(text) {
      const r = JSON.parse(text);
      if (!r.ok) logger.warn(`couldn't switch recording off on ${site}: ${r.error}`);
    } };
    pending.set(extId, { sock: sink, clientId: null, timer: setTimeout(() => pending.delete(extId), DEFAULT_TIMEOUT_MS), cmd: 'record', runId: null });
  }
}

// Helper-local agent commands, answered the same way for the extension and the CLI. Throws on error;
// agent.list returns a promise (it checks login status).
function agentCommand(cmd, args) {
  switch (cmd) {
    // (With the agents the user allowed to run without TRIF's sandbox: Settings shows them.)
    // (Windows: an agent TRIF can't fence there comes back unavailable, with why: agents/index.js detect)
    case 'agent.list': return agents.listAgentsWithLogin(workspace(ws.home)).then((r) => {
      const allowed = withoutSandbox.consents(ws.home);
      for (const a of r.agents) if (allowed[a.id]) a.withoutSandbox = true;
      return r;
    });
    case 'agent.models': return agents.agentModels(workspace(ws.home), String(args.agent || ''), { fresh: !!args.fresh, openModel: args.openModel || null });
    // Open models (agents/codex-oss.js): the defaults in config.json, which runs can't read or change.
    case 'agent.openModel': return agents.getAdapter('codex-oss').settings(workspace(ws.home));
    case 'agent.openModel.set': {
      const r = agents.getAdapter('codex-oss').saveSettings(ws.home, args);
      logger.info(`open model settings: ${r.provider}${r.model ? ` ${r.model}` : ''}`);
      return agents.getAdapter('codex-oss').settings(workspace(ws.home));
    }
    // The API key, into the keyring (keyring.js) and nowhere else: not logged, never sent back.
    case 'agent.openModel.setKey': {
      const oss = agents.getAdapter('codex-oss');
      return oss.setKey(workspace(ws.home), typeof args.key === 'string' ? args.key : '').then((r) => {
        logger.info(`open model: API key saved in the keyring (${r.account})`);
        return oss.settings(workspace(ws.home));
      });
    }
    case 'agent.openModel.removeKey': {
      const oss = agents.getAdapter('codex-oss');
      return oss.removeKey(workspace(ws.home)).then((r) => {
        logger.info(`open model: API key ${r.removed ? 'removed from' : 'wasn\'t in'} the keyring (${r.account})`);
        return oss.settings(workspace(ws.home));
      });
    }
    case 'agent.start': return startRun(args);
    case 'agent.stop': return runs.stop(args.runId);
    // Which runs are still going: an extension that was away (Safari unloads its background) finishes the
    // ones that ended meanwhile.
    case 'agent.running': return { runIds: runs.list().map((r) => r.runId) };
    case 'agent.login': return logins.start(args);
    case 'agent.loginCode': return logins.code(args.loginId, args.code);
    case 'mod.approve': {
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      if (!id) throw new Error('missing mod id');
      approveHeld(ws.home, id, typeof args.hash === 'string' ? args.hash : null);
      logger.info(`approved held mod ${id}`);
      syncMods('approve', false);
      return { id, approved: true };
    }
    case 'mod.reject': {
      // "Don't allow" on a waiting change: the version before back (the waiting one kept in history/)
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      if (!id) throw new Error('missing mod id');
      const r = rejectHeld(workspace(ws.home), id, typeof args.hash === 'string' ? args.hash : null);
      logger.info(`didn't allow the change to ${id} (${r.restored === 'removed' ? 'it was new: to the trash' : 'the version before is back'})`);
      syncMods('reject', false);
      return r;
    }
    case 'mod.diff': {
      // "Show what changed" on a waiting change: the version that last ran against the waiting one
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      checkRunReads(id, args);
      const m = state.mods.find((x) => x.id === id);
      if (!m) throw new Error(`no mod ${id || '(no id)'}`);
      const before = lastRun(ws.home, id);
      const { lineDiff } = require('./lib/diff');
      return { id, isNew: before === null, hash: m.hash, lines: lineDiff(before ?? '', m.text ?? m.code) };
    }
    case 'mod.undo': {
      // Put back what a side-panel run changed (lib/history.js): the newest kept version, or the trash
      // for a mod it created. The user's: refused from a run (AGENT_COMMANDS).
      const r = history.undoChange(workspace(ws.home), String(args.id ?? ''));
      logger.info(`undid the last change to ${r.id} (${r.restored === 'removed' ? 'it was new: to the trash' : 'the previous version back'})`);
      syncMods('undo', false);
      return r;
    }
    case 'mod.history': {
      return { id: String(args.id ?? ''), entries: history.listHistory(workspace(ws.home), String(args.id ?? '')).map((e) => ({ at: e.at, stamp: e.stamp, kind: e.kind, source: e.source })) };
    }
    // The code card's History (lib/history.js): a kept version's text, its diff with the current one, and
    // putting it back (the current one kept too; the next sync judges it like any change from outside)
    case 'mod.historyCode': {
      const id = String(args.id ?? '').trim();
      const code = history.entryText(workspace(ws.home), id, String(args.stamp ?? ''));
      return { id, stamp: String(args.stamp ?? ''), code: code.slice(0, 200000), truncated: code.length > 200000 };
    }
    case 'mod.historyDiff': {
      const id = String(args.id ?? '').trim();
      const m = state.mods.find((x) => x.id === id);
      if (!m) throw new Error(`no mod ${id || '(no id)'}`);
      const { lineDiff } = require('./lib/diff');
      return { id, lines: lineDiff(history.entryText(workspace(ws.home), id, String(args.stamp ?? '')), m.text ?? m.code) };
    }
    case 'mod.historyRestore': {
      const r = history.restoreEntry(workspace(ws.home), String(args.id ?? ''), String(args.stamp ?? ''));
      logger.info(`restored ${r.id} to its version from ${r.restored}`);
      syncMods('restore', false);
      return r;
    }
    // Export (lib/share.js): the mod's file, or a site's, copied to the downloads folder and shown there
    // (each asks where first, with the system's folder chooser opening in Downloads: Tim, 11-14; a cancel
    // exports nothing and says so: {cancelled: true})
    case 'mod.export': {
      const share = require('./lib/share');
      const id = String(args.id ?? '');
      const m = state.mods.find((x) => x.id === id);
      if (!m) throw new Error(`no mod ${id || '(no id)'}`);
      return require('./lib/choosefolder').chooseFolder(`Where should TRIF save “${m.name || id}”?`, { start: share.downloadsDir() }).then((to) => {
        if (!to) return { id, cancelled: true };
        const r = share.exportMod(ws, state.mods, id, { to });
        require('./lib/reveal').revealPath(r.file, 'folder');
        logger.info(`exported ${r.id} to ${r.file}`);
        return { id: r.id, file: path.basename(r.file), dir: path.dirname(r.file), where: homeShort(path.dirname(r.file)) };
      });
    }
    case 'mod.exportSite': {
      const share = require('./lib/share');
      const site = String(args.site ?? '');
      return require('./lib/choosefolder').chooseFolder(`Where should TRIF save the mods for ${site}?`, { start: share.downloadsDir() }).then((to) => {
        if (!to) return { site, cancelled: true };
        const r = share.exportSite(ws, state.mods, site, { to, ids: Array.isArray(args.ids) ? args.ids.map(String) : null });
        require('./lib/reveal').revealPath(r.dir, 'folder');
        logger.info(`exported ${r.ids.length} mod(s) of ${r.site} to ${r.dir}`);
        return { site: r.site, dir: path.basename(r.dir), ids: r.ids, where: homeShort(path.dirname(r.dir)) };
      });
    }
    // Send to iPhone (lib/tophone.js): a copy of the mod's file to the Mac's AirDrop, which the iPhone app opens
    // ("Add this mod?"); without AirDrop's window, the copy shown in Finder. No server.
    case 'mod.toPhone': {
      const id = String(args.id ?? '');
      if (!state.mods.find((x) => x.id === id)) throw new Error(`no mod ${id || '(no id)'}`);
      return require('./lib/tophone').sendToPhone(ws, state.mods, id, { logger }).then((r) => {
        logger.info(`sent ${r.id} to the phone: ${r.how}`);
        return { id: r.id, file: path.basename(r.file), how: r.how, ...(r.airdrop === false ? { airdrop: false } : {}) };
      });
    }
    // Import (lib/share.js): a mod's text from a file the user chose or dropped; written as from outside, so
    // the next sync holds it like any (held.js), and marked imported
    case 'mod.import': {
      const r = require('./lib/share').importMod(ws, { text: String(args.text ?? ''), name: String(args.name ?? ''), site: String(args.site ?? ''), choice: String(args.choice ?? ''), phone: args.phone === true });
      if (r.id) { logger.info(`imported ${r.id}${r.replaced ? ' (the one before is in its history)' : ''}`); syncMods('import', false); }
      return r.file ? { ...r, file: path.relative(ws.home, r.file) } : r;
    }
    // A site's files (lib/share.js): bytes and a name, never a path; data for the site's mods and runs
    case 'files.add': {
      const r = require('./lib/share').addFile(ws, { site: String(args.site ?? ''), name: String(args.name ?? ''), bytes: Buffer.from(String(args.data ?? ''), 'base64') });
      logger.info(`added ${r.rel} (${r.size} bytes)`);
      return r;
    }
    // (a file of any size, in slices: lib/share.js fileBegin)
    case 'files.begin': return require('./lib/share').fileBegin(ws, { site: String(args.site ?? ''), name: String(args.name ?? ''), size: args.size });
    case 'files.slice': return require('./lib/share').fileSlice(ws, { id: args.id, offset: args.offset, bytes: Buffer.from(String(args.data ?? ''), 'base64') });
    case 'files.end': { const r = require('./lib/share').fileEnd(ws, { id: args.id }); logger.info(`added ${r.rel} (${r.size} bytes)`); return r; }
    case 'files.abort': return require('./lib/share').fileAbort(ws, { id: args.id });
    case 'files.list': return { site: String(args.site ?? ''), files: require('./lib/share').listFiles(ws, String(args.site ?? '')) };
    case 'files.remove': return require('./lib/share').removeFile(ws, String(args.site ?? ''), String(args.name ?? ''));
    case 'files.reveal': return require('./lib/share').revealFiles(ws, String(args.site ?? '')) && { site: String(args.site ?? ''), shown: true };
    case 'mod.code': {
      // The panel's code viewer and "Show code": the mod's file as TRIF read it, capped for the panel. A style
      // mod: its rules (the file), not the code TRIF makes of them. `version: 'ran'`: a mod with a change
      // waiting, the version that's running meanwhile (held.js lastRun).
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      checkRunReads(id, args);
      const m = state.mods.find((x) => x.id === id);
      if (!m) throw new Error(`no mod ${id || '(no id)'}`);
      const CAP = 200000;
      let text = m.text ?? m.code;
      if (args.version === 'ran') {
        const before = lastRun(ws.home, id);
        if (before === null) throw new Error(`${id} has no earlier version that ran`);
        text = before;
      }
      // (`base`: the file's version, which the code card's Save sends back: lib/edit.js)
      return { id, code: text.slice(0, CAP), truncated: text.length > CAP, file: path.basename(String(m.file || `${id.split('/')[1]}.js`)),
        ...(args.version === 'ran' ? {} : { base: require('./lib/edit').fileHash(text) }) };
    }
    // The code card's Edit (lib/edit.js): Save checks the text as `trif check` does and writes it only if nothing's
    // wrong and the file is still the version the edit started from (`base`); the version before goes into the
    // mod's history; the sync right after judges the change (held.js: the user's edit). Not from a run.
    case 'mod.save': {
      const r = require('./lib/edit').saveEdit(workspace(ws.home), { id: String(args.id ?? ''), text: args.text, base: args.base });
      if (!r.saved) return r;
      syncMods('edit', false);
      const h = state.held[r.id];
      logger.info(`saved an edit of ${r.id}${h ? `, waiting for the user's OK (${(h.needs || []).join(', ')})` : ''}`);
      return { ...r, held: !!h, pending: (state.pending || []).includes(r.id) };
    }
    // The code card's Rename (lib/rename.js): the @name line set (an @id added if there's none), the file following
    // the name, what the helper keeps by the mod's id moved with it. Never waits for an OK: only those lines change.
    case 'mod.rename': {
      const r = require('./lib/rename').renameMod(workspace(ws.home), { id: String(args.id ?? ''), name: args.name });
      if (r.renamed) { syncMods('rename', false); logger.info(`renamed ${r.from} to "${r.name}" (${r.id})`); }
      return { ...r, held: !!state.held[r.id] };
    }
    // Undo right after Save: the version before back, if the file is still the edit
    case 'mod.undoEdit': {
      const r = require('./lib/edit').undoEdit(workspace(ws.home), { id: String(args.id ?? ''), stamp: String(args.stamp ?? ''), hash: args.hash });
      logger.info(`undid the edit of ${r.id} (its version from ${r.restored} is back)`);
      syncMods('undo edit', false);
      return r;
    }
    case 'mod.reveal': {
      // The code viewer's "Show in Finder" / "Open in editor", `trif reveal`: the mod's own file, found by
      // its id (never a path from the message), opened by the system (lib/reveal.js). Not from a run.
      return require('./lib/reveal').reveal(ws.modsDir, state.mods, typeof args.id === 'string' ? args.id : '', args.how === 'editor' ? 'editor' : 'folder');
    }
    case 'mod.review': {
      // "Looks right" on a mod's review: what TRIF found in it is allowed for that mod (held.js).
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      const m = state.mods.find((x) => x.id === id);
      if (!m) throw new Error(`no mod ${id || '(no id)'}`);
      if (state.held[id]) throw new Error(`${id} is on hold: allow it instead`);
      const allowed = reviewMod(ws.home, m, state.mods); // (and the combinations it adds to its site: sitecombos.js)
      logger.info(`reviewed ${id}: ${allowed.join(', ') || 'nothing to allow'}`);
      syncMods('review', false);
      return { id, allowed };
    }
    // "Keep TRIF on there" (the panel's question about a sensitive host after the update): the parent's mods
    // that reached it, copied into its own folder (lib/split.js). Not from a run.
    case 'sensitive.split': {
      const r = require('./lib/split').splitSensitive(ws, String(args.host ?? ''), Array.isArray(args.ids) ? args.ids : []);
      logger.info(`${r.host} is a site of its own: copied ${r.copies.map((c) => `${c.from} -> ${c.to}`).join(', ') || 'nothing'}`);
      syncMods('split', false);
      return r;
    }
    case 'mod.delete': {
      const r = deleteMod(ws, args.id, { scope: args.scope, splits: Array.isArray(args.scopeSplits) ? args.scopeSplits : [] });
      logger.info(`deleted mod ${r.id} (to ${r.trashed})`);
      syncMods('delete', false);
      return { id: r.id, deleted: true };
    }
    // Tim's mods, the user's choice (the setup page, Settings, a site's panel; never a run): `ids`, the mods
    // ticked on the setup page (a site's others are left out), or `sites` to add every mod of not added yet
    // (all of them without either); `others: 'none'` records none for every site not chosen yet.
    case 'shipped.install': {
      const ids = args.ids === undefined ? null : resolveIds(args.ids);
      const sites = ids ? [] : args.sites === undefined ? 'all' : resolveSites(Array.isArray(args.sites) ? args.sites : []);
      if (ids ? !ids.length : sites !== 'all' && !sites.length) throw new Error('nothing to add: no sites or mods of Tim\'s named');
      const r = installStarter(ws.home, ws.modsDir, examplesDir(), sites, { ids, othersNone: args.others === 'none' });
      logger.info(`Tim's mods added (${ids ? ids.join(', ') : sites === 'all' ? 'every site' : sites.join(', ')}): ${r.added.length} mod(s)${r.sites.length ? `; TRIF starts on for ${r.sites.join(', ')}` : ''}`);
      syncMods('Tim\'s mods', false);
      return { added: r.added, sitesOn: r.sites, starter: starterOffer(ws.home, examplesDir(), undefined, undefined, { modsDir: ws.modsDir }) };
    }
    case 'shipped.none': {
      chooseNoStarter(ws.home);
      logger.info('Tim\'s mods: none for the sites not chosen yet');
      syncMods('Tim\'s mods', false);
      return { starter: starterOffer(ws.home, examplesDir(), undefined, undefined, { modsDir: ws.modsDir }) };
    }
    case 'mod.update': {
      // The user's choice for a new version of a shipped mod they changed: 'new' (theirs goes to the
      // trash) or 'mine' (this version isn't offered again). Merging is a run: agent.start with `merge`.
      const id = typeof args.id === 'string' ? args.id.trim() : '';
      if (!id) throw new Error('missing mod id');
      if (args.choice !== 'new' && args.choice !== 'mine') throw new Error('choice must be "new" or "mine"');
      const r = args.choice === 'new' ? useNewVersion(ws, id) : keepMine(ws, id);
      logger.info(args.choice === 'new' ? `${r.id}: now the new version${r.trashed ? ` (the user's copy is in ${r.trashed})` : ''}` : `${r.id}: kept the user's copy over version ${r.version}`);
      syncMods('mod update', false);
      return args.choice === 'new' ? { id: r.id, choice: 'new', version: r.version, trashed: !!r.trashed } : { id: r.id, choice: 'mine', version: r.version };
    }
    case 'mod.restore': {
      const r = restoreMod(ws, args.id, { scope: args.scope, splits: Array.isArray(args.scopeSplits) ? args.scopeSplits : [] });
      logger.info(`restored mod ${r.id}`);
      syncMods('restore', false);
      return { id: r.id, restored: true, file: r.file };
    }
    case 'instructions.get': return { text: readInstructions(ws.home), file: instructionsFile(ws.home), max: MAX_LENGTH };
    case 'instructions.set': {
      const text = writeInstructions(ws.home, args.text);
      logger.info(text ? `instructions saved (${text.length} chars)` : 'instructions cleared');
      return { text, file: instructionsFile(ws.home), max: MAX_LENGTH };
    }
    case 'update.check': return checkForUpdate(args.force !== false);
    case 'update.install': return installUpdate('asked');
    case 'update.setAuto': {
      update.setConfigKey(ws.home, 'autoUpdate', args.on ? true : undefined);
      logger.info(`automatic updates ${args.on ? 'on' : 'off'}`);
      const info = updateInfo();
      sendUpdate(info);
      if (args.on && info.available) maybeAutoInstall(info);
      return info;
    }
    // A mod's text read as TRIF reads it, nothing written: the cards before an import, and "Try it here" (lib/preview.js)
    case 'mod.preview': return require('./lib/preview').previewMod(String(args.text ?? ''), { name: String(args.name ?? ''), site: String(args.site ?? ''), forTry: !!args.forTry });
    case 'report.build': return report(args);
    default: return logins.cancel(args.loginId);
  }
}

/**
 * agent.start. With `merge: "<mod id>"`, the run merges the new version of that shipped mod into the
 * user's copy: the helper adds where the three versions are to the prompt, and a run that finishes
 * well settles the update (onAgentEvent). An ordinary run otherwise, with the same scope and rules.
 */
function startRun(args) {
  const site = typeof args.site === 'string' && args.site.trim() ? args.site.trim() : agents.hostOf(args.url);
  const scope = runScope(site, args.scope);
  if (args.merge === undefined || args.merge === null || args.merge === '') {
    const r = runs.start(args);
    const ids = [...pendingMerges].filter(([, m]) => m.scope === scope).map(([id]) => id);
    if (ids.length) mergeRunIds.set(r.runId, ids);
    return r;
  }
  const id = String(args.merge).trim();
  // (its own site's mods only; from the phone view, its phone twin's: trash.js siteInScope)
  if (!require('./lib/trash').siteInScope(id.split('/')[0], scope, Array.isArray(args.splits) ? args.splits : [])) throw new Error(`${id} isn't a mod for ${scope || 'this site'}: merge it from its own site`);
  const m = mergeRequest(workspace(ws.home), id);
  const prompt = typeof args.prompt === 'string' && args.prompt.trim() ? `${args.prompt.trim()}\n\n${m.prompt}` : m.prompt;
  const r = runs.start({ ...args, prompt });
  pendingMerges.set(id, { scope, hash: m.hash, version: m.version, before: m.before });
  mergeRunIds.set(r.runId, [...pendingMerges].filter(([, x]) => x.scope === scope).map(([x]) => x));
  logger.info(`run ${r.runId} proposes a merge of the new version of ${id}`);
  return r;
}

// ---------------------------------------------------------------- updates (lib/update.js)

const UPDATE_FIRST_CHECK_MS = Number(envVar('UPDATE_DELAY')) >= 0 && envVar('UPDATE_DELAY') !== undefined
  ? Number(envVar('UPDATE_DELAY')) : 60000;
const UPDATE_EVERY_MS = 6 * 60 * 60 * 1000; // the feed itself is fetched at most every 20 hours
let updateTimers = [];

function updateInfo(summary = update.summary(workspace(ws.home))) {
  const info = { ...summary, installing: state.installing };
  // (and what went wrong with the mods feed's last check, if anything: Settings shows it under this)
  try { info.modsFeed = modsFeed.status(workspace(ws.home)); } catch (e) { logger.warn(`mods feed: ${e.message}`); }
  // Where the extension's own updates come from: with the helper ('helper': the unpacked one in
  // <home>/app, or a checkout's), or on the browser's schedule ('store': Chrome Web Store; 'browser':
  // Firefox's add-on feed). Panels from before 0.4.0 ignore it; the panel words Update and its after-note
  // by it (sidepanel.js renderUpdate), so a store user isn't told the extension updated.
  info.extensionUpdates = CALLER_KIND === 'store' ? 'store' : state.hello && browserFamily(state.hello) === 'firefox' ? 'browser' : 'helper';
  // The Firefox add-on and the Web Store extension update on their own schedule (the store's after Google's
  // review), so after an update they can lag behind the helper. The panel (old or new) shows an available
  // update with `why`, so that's how it's told.
  const behind = extensionBehind();
  if (behind && !info.available && !info.installing) Object.assign(info, { available: true, latest: VERSION, canInstall: false, why: behind, extensionBehind: true });
  return info;
}

/** Why the extension is behind the helper (a message for its panel), or null. Firefox and the Web Store's. */
function extensionBehind() {
  const h = state.hello;
  if (!h || !h.version || (browserFamily(h) !== 'firefox' && CALLER_KIND !== 'store')) return null;
  let older = false;
  try { older = update.compareVersions(String(h.version), VERSION) < 0; } catch { return null; }
  if (!older) return null;
  return browserFamily(h) === 'firefox'
    ? `The ${h.browser} add-on is still ${h.version} (the helper is ${VERSION}): open about:addons, click the gear, then Check for Updates.`
    : `The extension is still ${h.version} (the helper is ${VERSION}). Chrome updates it from the Chrome Web Store by itself, usually within a day or two of a release.`;
}

/**
 * Tells the extension which TRIF it is and the other TRIF IDs (dev, Web Store, config.json's), so it can
 * look for another one in the same profile (background.js findTwins). Older extensions ignore it.
 */
function sendIdentity() {
  if (!state.stdoutOpen || !CALLER_ID) return;
  const others = extensionIds(workspace(ws.home).config).ids.filter((id) => id !== CALLER_ID).map((id) => ({ id, kind: extensionKind(id) }));
  try { sendToExtension({ type: 'identity', id: CALLER_ID, kind: CALLER_KIND, others }); } catch (e) { logger.warn(`could not send identity: ${e.message}`); }
}

// Mod files the user downloads (lib/downloads.js): the panel's Settings switch, and its "Add this mod?" card. The
// side panel's alone (PANEL_COMMANDS): a terminal or a run can't switch it on or take a file from the user's downloads.
function downloadsCommand(cmd, args) {
  switch (cmd) {
    case 'downloads.status': return downloads ? downloads.status() : { on: false, state: 'off' };
    case 'downloads.setWatch': {
      update.setConfigKey(ws.home, 'watchDownloads', args.on ? true : undefined);
      ws.config = { ...(ws.config || {}), watchDownloads: args.on ? true : undefined };
      logger.info(`offering downloaded mod files ${args.on ? 'on' : 'off'}`);
      return args.on ? downloadsWatcher().start() : downloads ? downloads.stop() : { on: false, state: 'off' };
    }
    case 'downloads.take': {
      if (!downloads) throw new Error('TRIF isn\'t looking at your downloads');
      return downloads.take(String(args.id ?? ''));
    }
    case 'downloads.done': return downloads ? downloads.done(String(args.id ?? ''), args.how === 'added' ? 'added' : 'dismissed') : { on: false, state: 'off' };
    case 'downloads.ignore': return downloads ? downloads.ignore(String(args.id ?? '')) : { on: false, state: 'off' };
    default: throw new Error(`unknown command "${cmd}"`);
  }
}

let downloads = null;
function downloadsWatcher() {
  if (!downloads) {
    downloads = require('./lib/downloads').createWatcher({
      dir: require('./lib/share').downloadsDir(), stateFile: path.join(ws.private, 'downloads.json'), onChange: sendDownloads,
      log: (level, m) => (level === 'warn' ? logger.warn(m) : logger.info(m)),
    });
  }
  return downloads;
}
function sendDownloads(status = downloads ? downloads.status() : { on: false, state: 'off' }) {
  if (!state.stdoutOpen) return;
  try { sendToExtension({ type: 'downloads', downloads: status }); } catch (e) { logger.warn(`could not send the downloads offer: ${e.message}`); }
}

function sendUpdate(info = updateInfo()) {
  if (!state.stdoutOpen) return;
  try { sendToExtension({ type: 'update', update: info }); } catch (e) { logger.warn(`could not send update info: ${e.message}`); }
}

async function checkForUpdate(force) {
  const info = updateInfo(await update.check(workspace(ws.home), { force }));
  if (info.error) logger.warn(`update check: ${info.error}`);
  else if (info.available) logger.info(`update available: ${info.current} -> ${info.latest}`);
  sendUpdate(info);
  maybeAutoInstall(info);
  // (and the mods feed, with the same check: new versions of Tim's mods between releases)
  checkModsFeed(force).catch((e) => logger.warn(`mods feed: ${e.message}`));
  return info;
}

// The mods feed (lib/modsfeed.js): keeps the new versions of Tim's mods it has for this TRIF, then brings
// them to the user's copies the way a release's setup does (preinstalled.js updateShippedMods: an unchanged
// copy replaced with automatic updates on, else offered; a changed one offered). Not while TRIF itself is
// being installed: the new version's setup does it.
let modsFeedBusy = false;
async function checkModsFeed(force) {
  if (modsFeedBusy || state.installing || state.shuttingDown) return;
  modsFeedBusy = true;
  try {
    const w = workspace(ws.home);
    const r = await modsFeed.check(w, { force });
    if (r.error) logger.warn(`mods feed: ${r.error}`);
    if (state.installing || state.shuttingDown) return;
    const { updated, waiting } = modsFeed.apply(w);
    if (updated.length) logger.info(`mods feed: updated ${updated.map((m) => `${m.id} to version ${m.version}`).join(', ')}`);
    if (waiting.length) logger.info(`mods feed: new version waiting for the user: ${waiting.map((m) => `${m.id} (version ${m.version})`).join(', ')}`);
    if (updated.length || waiting.length) scheduleSync('mods feed');
  } finally {
    modsFeedBusy = false;
    sendUpdate(); // (the panel's Settings: what went wrong, or that nothing did now)
  }
}

// With "autoUpdate" on, install when nothing is running (else on a later check).
function maybeAutoInstall(info) {
  if (!info.auto || !info.available || !info.canInstall || state.installing || runs.list().length) return;
  installUpdate('automatic').catch((e) => logger.warn(`automatic update failed: ${e.message}`));
}

async function installUpdate(why) {
  if (state.installing) throw new Error('an update is already being installed');
  if (runs.list().length) throw new Error("a chat is still running; update when it's done");
  state.installing = true;
  sendUpdate();
  try {
    logger.info(`installing update (${why})`);
    const r = await update.install(workspace(ws.home));
    logger.info(`updated ${r.from} -> ${r.to}`);
    if (r.warning) logger.warn(`update to ${r.to}: ${r.warning}`);
    // The extension reloads (Chrome's unpacked copy from the new files), which starts the new helper.
    if (state.stdoutOpen) {
      try { sendToExtension({ type: 'updated', from: r.from, to: r.to, notes: r.notes }); } catch { /* gone */ }
      setTimeout(() => reloadExtension(`updated to ${r.to}`), 300);
    }
    return { from: r.from, to: r.to, notes: r.notes };
  } finally {
    state.installing = false;
  }
}

function reloadExtension(reason) {
  if (!state.stdoutOpen) return;
  logger.info(`asking the extension to reload: ${reason}`);
  try { sendToExtension({ type: 'reload', reason }); } catch (e) { logger.warn(`could not ask the extension to reload: ${e.message}`); }
}

// Another helper (the other browser's) or `npx timsrobot setup` replaced <home>/app under this one: this
// process is running old code, so reload onto the new version.
function checkAppReplaced() {
  checkCodeChanged();
  if (state.installing || state.shuttingDown || !update.installable(ws).ok) return;
  const now = update.installedVersion(ws);
  if (now && now !== VERSION && !runs.list().length) reloadExtension(`${ws.appDir} is now version ${now}`);
}

// This helper's code as it was when it started. When it changes on disk (a checkout being edited, or setup
// copying in a new version) and nothing is going on, exit, so the next helper runs the new code: Chrome
// and Firefox start one when the extension reconnects, and the Safari bridge on the next connection (it
// keeps a helper across Safari unloading the extension, so reloading the extension wouldn't do it).
const startedCode = codeStamp(__dirname);
// Likewise when the workspace this helper started on, a folder then, has become a link: setup moved it
// (~/.webmods to ~/.trif, lib/migrate.js). Everything still works through the link, but watching the mods
// folder by its old path may not, so the next helper starts on the new one.
const startedOnFolder = (() => { try { return !fs.lstatSync(ws.home).isSymbolicLink(); } catch { return false; } })();
function homeMoved() {
  if (!startedOnFolder) return false;
  try { return fs.lstatSync(ws.home).isSymbolicLink(); } catch { return false; }
}
function checkCodeChanged() {
  if (state.installing || state.shuttingDown || runs.list().length || logins.info() || pending.size) return;
  if (codeStamp(__dirname) > startedCode) shutdown("its code changed on disk; the next helper runs the new code");
  else if (homeMoved()) shutdown(`its workspace ${ws.home} moved (it's now a link); the next helper uses the new place`);
}

// ---------------------------------------------------------------- problem reports (lib/report.js)

function duration(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
}

async function report(args) {
  const { doctor } = require('./lib/doctor');
  const w = workspace(ws.home);
  const [doc, agentList] = await Promise.all([
    doctor({ home: ws.home }).catch(() => null),
    agents.listAgentsWithLogin(w, { version: true }).catch(() => null),
  ]);
  const mods = Array.isArray(args.mods) ? args.mods.slice(0, 40) : [];
  const text = buildReport({
    description: typeof args.description === 'string' ? args.description.slice(0, 4000) : '',
    site: typeof args.site === 'string' ? args.site : '', siteOn: !!args.siteOn,
    browser: state.hello ? require('./lib/browsers').browserLabel(state.hello) : null,
    extensionVersion: state.hello?.version || null,
    helper: { role: state.role, connectedFor: state.helloAt ? duration(Date.now() - state.helloAt) : null },
    agents: agentList ? agentList.agents : null,
    update: update.summary(w),
    mods, doctor: doc, logFile: ws.log,
  });
  return { text, email: reportEmail(), url: reportUrl() };
}

// Run an agent command and call done(error, result): synchronously when the command is synchronous,
// so agent.start / agent.login are answered before their first event.
/** A folder as people read it: ~/Desktop, not /Users/someone/Desktop. */
function homeShort(dir) {
  const home = require('os').homedir();
  return dir === home ? '~' : dir.startsWith(home + path.sep) ? `~${dir.slice(home.length)}` : dir;
}

function runAgentCommand(cmd, args, done) {
  let result;
  try { result = agentCommand(cmd, args); } catch (e) { return done(e); }
  if (result && typeof result.then === 'function') result.then((r) => done(null, r), (e) => done(e));
  else done(null, result);
}

// The extension asks the helper things too (side panel): {type:"request", id, cmd, args} -> response.
function onExtensionRequest(msg) {
  const id = msg.id;
  const args = msg.args && typeof msg.args === 'object' ? msg.args : {};
  const respond = (body) => {
    try { sendToExtension({ type: 'response', id, ...body }); } catch (e) { logger.warn(`could not answer extension request ${id}: ${e.message}`); }
  };
  if (PANEL_COMMANDS.has(msg.cmd)) {
    return Promise.resolve().then(() => panelCommand(msg.cmd, args)).then((result) => respond({ ok: true, result }), (e) => {
      logger.warn(`${msg.cmd} failed: ${e.message}`);
      respond({ ok: false, error: e.message });
    });
  }
  if (!AGENT_COMMANDS.has(msg.cmd) && !MOD_FILE_COMMANDS.has(msg.cmd)) return respond({ ok: false, error: `unknown command "${msg.cmd}"` });
  runAgentCommand(msg.cmd, args, (e, result) => {
    if (e) {
      logger.warn(`${msg.cmd} failed: ${e.message}`);
      return respond({ ok: false, error: e.message });
    }
    respond({ ok: true, result: result === undefined ? null : result });
  });
}

/**
 * agent.withoutSandbox {agent, allow}: "Use <agent> anyway" (allow: true) or Settings' "Stop allowing"
 * (false). Returns {agents: [ids allowed]}. agent.logout {agent}: Settings' Log out (agents/index.js
 * logout). (PANEL_COMMANDS: the extension's connection only, so a run can't log the user out.)
 * agent.inject {runId, text, id}: "Send now" on a message the user queued while the run works (runs.js inject).
 */
function panelCommand(cmd, args) {
  if (PHONE_COMMANDS.includes(cmd)) { linkWatched = true; return phoneCommand(cmd, args); }
  if (cmd === 'agent.inject') return runs.inject(typeof args.runId === 'string' ? args.runId : '', { text: args.text, id: args.id });
  if (cmd === 'inview.shot') return require('./lib/inview').saveInViewShot(workspace(ws.home), { scope: args.scope, dataUrl: args.dataUrl });
  if (cmd === 'agent.logout') {
    const agent = typeof args.agent === 'string' ? args.agent : '';
    return agents.logout(agent, workspace(ws.home)).then((r) => { logger.info(`${agent} logged out (Settings in the side panel)`); return r; });
  }
  if (cmd.startsWith('downloads.')) return downloadsCommand(cmd, args);
  if (cmd !== 'agent.withoutSandbox') throw new Error(`unknown command "${cmd}"`);
  const agent = typeof args.agent === 'string' ? args.agent : '';
  if (typeof args.allow !== 'boolean') throw new Error('allow must be true or false');
  const now = withoutSandbox.setAllowed(ws.home, agent, args.allow);
  if (args.allow) logger.warn(`${agent} may now run under an organization's settings instead of TRIF's sandbox (chosen in the side panel)`);
  else logger.info(`${agent} no longer runs without TRIF's sandbox (Settings in the side panel)`);
  return { agents: Object.keys(now) };
}

// ---------------------------------------------------------------- unix socket for the CLI

let server = null;
let serverIno = null;
let ownServer = null;
let secondaryTimer = null;
let lastSecondaryProbe = 0;
const pending = new Map(); // extension request id -> { sock, clientId, timer, cmd }
let requestCounter = 0;

function probe(sockPath) {
  return new Promise((resolve) => {
    const s = net.connect(sockPath);
    const done = (alive) => { s.destroy(); resolve(alive); };
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    setTimeout(() => done(false), 1000).unref();
  });
}

function listen(sockPath = ws.sock) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer(onClient);
    srv.once('error', reject);
    const oldMask = process.umask(0o177); // socket created as 0600
    try {
      srv.listen(sockPath, () => {
        srv.removeListener('error', reject);
        srv.on('error', (e) => logger.error(`socket server error: ${e.message}`));
        resolve(srv);
      });
    } finally {
      process.umask(oldMask);
    }
  });
}

// Returns 'primary', 'busy' (another live helper owns the socket) or 'error'.
async function becomePrimary() {
  if (PIPES) return becomePrimaryPipe();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (state.shuttingDown) return 'error';
    try {
      server = await listen();
      try { fs.chmodSync(ws.sock, 0o600); } catch { /* ignore */ }
      try { serverIno = fs.statSync(ws.sock).ino; } catch { serverIno = null; }
      state.role = 'primary';
      stopSecondaryChecks();
      link.start().catch((e) => logger.warn(`phone link: ${e.message}`)); // (the owner of helper.sock owns the link)
      logger.info(`serving CLI on ${ws.sock}`);
      return 'primary';
    } catch (e) {
      if (e.code !== 'EADDRINUSE') {
        logger.error(`can't listen on ${ws.sock}: ${e.message}` +
          (Buffer.byteLength(ws.sock) > 100 ? ' (the path is too long for a unix socket; use a shorter TRIF_HOME)' : ''));
        return 'error';
      }
      if (await probe(ws.sock)) return 'busy'; // someone live owns it
      logger.info(`removing stale socket ${ws.sock}`);
      try { fs.unlinkSync(ws.sock); } catch (u) {
        if (u.code !== 'ENOENT') { logger.error(`can't remove stale socket: ${u.message}`); return 'error'; }
      }
    }
  }
  return 'error';
}

// Windows: become the helper <home>\helper.pipe names, serving the CLI on this helper's own pipe.
async function becomePrimaryPipe() {
  if (state.shuttingDown || !ownServer) return 'error';
  const r = await pipes.claimPrimary(ws.home, ws.ownSock);
  if (r === 'busy') return 'busy';
  if (r !== 'primary') { logger.error(r.error); return 'error'; }
  state.role = 'primary';
  stopSecondaryChecks();
  logger.info(`serving CLI on ${ws.ownSock} (named in ${pipes.primaryMarker(ws.home)})`);
  return 'primary';
}

function stopSecondaryChecks() {
  clearInterval(secondaryTimer);
  secondaryTimer = null;
}

function startSecondaryChecks() {
  if (secondaryTimer) return;
  state.role = 'secondary';
  // (Windows: the pipe helper.pipe names; ws.sock there is only the CLI's name for "nobody")
  const serving = (PIPES && pipes.primaryPipe(ws.home)) || ws.sock;
  logger.info(`another helper is already serving ${serving} (another browser or Chrome profile); this one serves ${ws.ownSock} for its own browser's agent runs and \`trif --browser\``);
  let busy = false;
  secondaryTimer = setInterval(async () => {
    if (busy || state.shuttingDown) return;
    busy = true;
    try {
      // (Windows: whether a helper is named in helper.pipe; that pipe is probed below.)
      const primary = PIPES ? pipes.primaryPipe(ws.home) : ws.sock;
      const exists = PIPES ? !!primary : fs.existsSync(ws.sock);
      const now = Date.now();
      // Take over when the other helper goes away (socket removed, or left stale by a crash).
      if (!exists || now - lastSecondaryProbe > 5000) {
        lastSecondaryProbe = now;
        if (!exists || !(await probe(primary))) {
          if ((await becomePrimary()) === 'primary') logger.info('took over the CLI socket');
        }
      }
    } finally {
      busy = false;
    }
  }, SECONDARY_CHECK_MS);
}

function reply(sock, msg) {
  if (sock.destroyed || !sock.writable) return;
  try { sock.write(JSON.stringify(msg) + '\n'); } catch (e) { logger.warn(`reply failed: ${e.message}`); }
}

function onClient(sock) {
  sock.setEncoding('utf8');
  let buf = '';
  sock.on('data', (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (line.trim()) onClientLine(sock, line);
    }
  });
  sock.on('error', () => { /* client went away */ });
  sock.on('close', () => {
    for (const [id, p] of pending) {
      if (p.sock === sock) { clearTimeout(p.timer); pending.delete(id); }
    }
    for (const [runId, subs] of runSubscribers) {
      subs.delete(sock);
      if (!subs.size) runSubscribers.delete(runId);
    }
  });
}

/**
 * `ping`. For a run (`run`: the one whose token or mailbox asked), what the helper knows of its own mods alone:
 * its site's and the others it may change or made (runsOwn), itself of the runs, and no login. `trif status`
 * and `trif verify` in a run read their mod's hold, waiting change and errors from this.
 */
function helperInfo(run = null) {
  const info = allHelperInfo();
  if (!run) return info;
  const mine = (id) => runsOwn(run, id);
  const only = (o) => Object.fromEntries(Object.entries(o || {}).filter(([id]) => mine(id)));
  const byId = (list) => (Array.isArray(list) ? list : []).filter((e) => e && mine(e.id));
  return {
    ...info,
    mods: info.mods.filter(mine),
    modErrors: byId(info.modErrors),
    modWarnings: byId(info.modWarnings),
    modsApplied: info.modsApplied ? { ...info.modsApplied, registered: info.modsApplied.registered.filter(mine), errors: byId(info.modsApplied.errors) } : info.modsApplied,
    runs: info.runs.filter((r) => r.runId === run.id),
    held: only(info.held),
    pending: info.pending.filter(mine),
    review: only(info.review),
    updates: only(info.updates),
    login: null,
  };
}

/**
 * The mods a run is told about by `ping`: its site's (runMod), the other folders it may change (stage.js
 * ownFolder: all-sites/ for a run that isn't a phone view's), a folder it made for another site, and a mod held
 * as this chat's (held.js: its change to an every-site mod waits, what it wrote for another site is held; `trif
 * verify` says so from the hold). Other sites' mods, holds and updates aren't its to ask the helper about.
 */
function runsOwn(run, id) {
  const site = siteOfId(id);
  if (!site || typeof id !== 'string') return false;
  if (runMod(id, run.scope, run.splits) || ownFolder(site, run.scope, run.splits || [])) return true;
  if (run.stage && run.stage.newFolders && run.stage.newFolders.has(site)) return true;
  const h = state.held[id];
  return !!h && (h.runId === run.id || (!!h.scope && h.scope === run.scope));
}

/** name -> whether a run may not see that site (or folder) at all: visibility.js, as its copy (stage.js). */
function runHides(run) {
  return (run.stage && typeof run.stage.hidden === 'function') ? run.stage.hidden : hiddenFrom({ scope: run.scope, splits: run.splits || [], visibility: run.visibility });
}

/**
 * The extension's `status` as a run is told it: without the sites whose mods it may not read (visibility.js):
 * their mods (ids, switches, holds), and their names in the site lists, a mod's sites it's off on, the
 * groups off, the origins TRIF may reach, and the mods on the run's page. So `trif status` says nothing of
 * what isn't in the run's copy either.
 */
function statusForRun(st, hide) {
  if (!st || typeof st !== 'object' || Array.isArray(st)) return st;
  const keep = (site) => typeof site !== 'string' || !hide(site);
  const sites = (l) => (Array.isArray(l) ? l.filter(keep) : l);
  const mods = (l) => (Array.isArray(l) ? l.filter((m) => !m || typeof m.id !== 'string' || keep(siteOfId(m.id))) : l);
  const out = { ...st };
  if (Array.isArray(st.mods)) out.mods = mods(st.mods).map((m) => (m && Array.isArray(m.offSites) ? { ...m, offSites: sites(m.offSites) } : m));
  for (const k of ['sitesOn', 'disconnected', 'blockedSites', 'sensitiveBlocked', 'recording']) if (Array.isArray(st[k])) out[k] = sites(st[k]);
  if (st.groupsOff && typeof st.groupsOff === 'object') out.groupsOff = Object.fromEntries(Object.entries(st.groupsOff).filter(([site]) => keep(site)));
  const originSite = (o) => { const m = /^[^:]+:\/\/(?:\*\.)?([^/:]+)/.exec(String(o)); return m ? m[1] : String(o); };
  if (st.access && typeof st.access === 'object' && Array.isArray(st.access.origins)) out.access = { ...st.access, origins: st.access.origins.filter((o) => keep(originSite(o))) };
  if (st.page && typeof st.page === 'object' && Array.isArray(st.page.mods)) out.page = { ...st.page, mods: mods(st.page.mods) };
  return out;
}

function allHelperInfo() {
  return {
    helper: VERSION,
    pid: process.pid,
    node: process.version,
    role: state.role,
    home: ws.home,
    sock: ws.ownSock,
    modsDir: ws.modsDir,
    startedAt: state.startedAt,
    connected: state.stdoutOpen,
    extension: state.hello ? { ...state.hello, at: state.helloAt } : null,
    twins: state.twins,
    mods: state.mods.map((m) => m.id),
    modErrors: state.modErrors,
    modWarnings: state.modWarnings,
    modsApplied: state.modsApplied,
    pending: pending.size,
    runs: runs.list(),
    held: state.held,
    pending: state.pending || [],
    review: state.review,
    updates: state.updates,
    login: logins.info(),
  };
}


function onClientLine(sock, line) {
  let req;
  try { req = JSON.parse(line); } catch (e) {
    return reply(sock, { id: null, ok: false, error: `bad request JSON: ${e.message}` });
  }
  const { id, cmd } = req || {};
  // A plain object: an array's `scope` (set below for runs) wouldn't survive being sent on.
  const args = req && req.args && typeof req.args === 'object' && !Array.isArray(req.args) ? req.args : {};
  if (typeof cmd !== 'string' || !cmd) return reply(sock, { id, ok: false, error: 'missing cmd' });

  // Another browser's helper, for its panel (onRelay): with the relay key, never with a run's token.
  if (cmd === 'phone.relay' || cmd === 'phone.relayed') {
    if (req.token !== undefined) return reply(sock, { id, ok: false, error: `"${cmd}" isn't available inside an agent run` });
    return onRelay(cmd, args, (r) => reply(sock, { id, ...r, relay: 1 }));
  }
  // The side panel's alone, whoever asks here (PANEL_COMMANDS).
  if (PANEL_COMMANDS.has(cmd)) {
    const error = cmd.startsWith('phone.') ? 'only TRIF\'s side panel can show or change the phone link (Settings)'
      : cmd === 'agent.inject' ? 'only TRIF\'s side panel sends messages into a run while it works'
      : cmd === 'inview.shot' ? 'only TRIF\'s side panel saves what\'s in view as the user sends a message'
      : cmd.startsWith('downloads.') ? 'only a click in TRIF\'s side panel can do this (Settings: Offer to add mod files I download)'
        : 'only a click in TRIF\'s side panel can change this (Settings, under the agent)';
    return reply(sock, { id, ok: false, error });
  }
  // From inside an agent run (`trif` sends the run's token): only page commands, limited to its site.
  let run = null;
  if (req.token !== undefined) {
    run = runs.byToken(req.token);
    if (!run) return reply(sock, { id, ok: false, error: 'this agent run has ended (or its token is wrong)' });
    if (AGENT_COMMANDS.has(cmd)) {
      return reply(sock, { id, ok: false, error: cmd === 'mod.approve' || cmd === 'mod.review' || cmd === 'mod.reject'
        ? 'only the user can allow what a mod can do (in the side panel, or `trif approve` in their terminal)'
        : cmd === 'mod.update'
          ? 'only the user can choose what happens with a new version of a TRIF mod (in the side panel, or `trif mod-update` in their terminal)'
          : cmd.startsWith('shipped.')
            ? 'only the user adds Tim\'s mods (on the setup page, or in Settings in the side panel)'
            : `"${cmd}" isn't available inside an agent run` });
    }
    // (and nothing but what a run may ask: RUN_COMMANDS; a phone's run, PHONE_RUN_COMMANDS. Not sent on for the
    // extension to refuse.)
    if (!(run.remote ? PHONE_RUN_COMMANDS : RUN_COMMANDS).has(cmd)) {
      const anyRun = `"${cmd.slice(0, 60)}" isn't a command an agent run can send (\`trif help\` lists the ones there are)`;
      return reply(sock, { id, ok: false, error: run.remote ? (remoteRefusal(run, cmd, args) || anyRun) : REMOTE_TOOLS.has(cmd) ? NOT_REMOTE : anyRun });
    }
    // (a phone's run changes only its own phone twin's mods: phonelink/remoterun.js)
    const refused = remoteRefusal(run, cmd, args);
    if (refused) return reply(sock, { id, ok: false, error: refused });
    args.scope = run.scope;
    args.scopeSplits = run.splits || []; // (the sites of their own the run's extension knew of: scope.js scopeOf)
    args.agentRun = run.id; // ("Agent on this site": Just this once is for this run)
    // (the extension's own mark for a phone view's run: it sets it from the scope above, and trusts it when
    // it says whose mods a run may switch. Never the run's word.)
    delete args.phoneRun;
  }
  // `trif phone …`: a phone run's way to the page on its phone, answered by the phone link (phonelink/remote.js
  // Remote.tool, when this helper owns the link: `link.tool`), never by the extension. Refused for anyone else.
  const viaPhone = remoteCommand(run, cmd, args, link.tool);
  if (viaPhone) {
    viaPhone.then((result) => reply(sock, { id, ok: true, result }), (e) => reply(sock, { id, ok: false, error: e.message }));
    return;
  }

  // (an extension from before `run` could use the box would run box code in the page's own world: say so)
  if (cmd === 'run' && args.world === 'box' && !(state.hello && Array.isArray(state.hello.features) && state.hello.features.includes('boxRun'))) {
    return reply(sock, { id, ok: false, error: 'this browser\'s TRIF extension is from before `trif run` could use TRIF\'s box (it updates by itself; in Chrome, reload it on chrome://extensions). Until then: `trif run --page`, which runs in the page\'s own world (document, window) and pauses the site\'s posting until the tab reloads' });
  }
  if (cmd === 'ping') return reply(sock, { id, ok: true, result: helperInfo(run) });
  if (cmd === 'mods') {
    // (from a run: its own site's mods, and what's wrong with those, alone: runMod)
    const mine = run ? (e) => !!e && runMod(e.id, run.scope, run.splits) : () => true;
    return reply(sock, {
      id, ok: true,
      result: {
        modsDir: ws.modsDir, errors: state.modErrors.filter(mine), warnings: state.modWarnings.filter(mine),
        mods: state.mods.filter(mine).map((m) => ({
          ...summarize(m), ...(state.held[m.id] ? { held: state.held[m.id] } : {}), ...(state.updates[m.id] ? { update: state.updates[m.id] } : {}),
        })),
      },
    });
  }

  // Agent commands are helper-local. Streaming: after answering agent.start with {runId} (or
  // agent.login with {loginId}), the same connection receives {type:"agentEvent", runId, event} lines
  // (no `id`; runId is the loginId for a login), ending with the event whose kind is "done". The client
  // may send more requests on the connection meanwhile (agent.loginCode) and closes it after "done".
  if (AGENT_COMMANDS.has(cmd) || MOD_FILE_COMMANDS.has(cmd)) {
    runAgentCommand(cmd, args, (e, result) => {
      if (e) return reply(sock, { id, ok: false, error: e.message });
      reply(sock, { id, ok: true, result: result === undefined ? null : result });
      const streamId = result && ((cmd === 'agent.start' && result.runId) || (cmd === 'agent.login' && result.loginId));
      if (streamId) {
        if (!runSubscribers.has(streamId)) runSubscribers.set(streamId, new Set());
        runSubscribers.get(streamId).add(sock);
      }
    });
    return;
  }

  // Everything else is a page command for the extension (from a run: one of RUN_PAGE_COMMANDS, checked again
  // here, where it would go out). One that loads a page: a mod file changed since
  // the last sync (written just before `trif reload`, inside the 150 ms debounce, or before the watcher
  // fired) goes to the extension first, which registers it before loading the page (background.js).
  if (run && !RUN_PAGE_COMMANDS.has(cmd)) return reply(sock, { id, ok: false, error: `"${cmd.slice(0, 60)}" isn't a command an agent run can send` });
  if (LOADS_PAGE.has(cmd) && fingerprint() !== state.lastFingerprint) syncMods(`before ${cmd}`, false);
  const extId = `h${++requestCounter}`;
  const timeoutMs = typeof args.timeout === 'number' && args.timeout > 0 ? args.timeout + GRACE_MS : DEFAULT_TIMEOUT_MS;
  try {
    sendToExtension({ type: 'request', id: extId, cmd, args });
  } catch (e) {
    return reply(sock, { id, ok: false, error: `could not send "${cmd}" to the extension: ${e.message}` });
  }
  const expire = (ms) => setTimeout(() => {
    pending.delete(extId);
    logger.warn(`request ${extId} (${cmd}) timed out after ${ms}ms`);
    reply(sock, { id, ok: false, error: `timed out after ${ms}ms waiting for the extension to answer "${cmd}"` });
  }, ms);
  const timer = expire(timeoutMs);
  // (a run's `status`: without the other sites it may not read the mods of, statusForRun)
  pending.set(extId, { sock, clientId: id, timer, cmd, runId: run ? run.id : null, expire, timeoutMs, ...(run && cmd === 'status' ? { hide: runHides(run) } : {}) });
}

// The extension is waiting for the user (the panel asking whether an agent may run code on a site:
// background.js askToRun): the request gets that much longer before it times out here.
function onRequestWaiting(msg) {
  const p = pending.get(msg.id);
  if (!p || !p.expire) return;
  const ms = Math.min(Math.max(Number(msg.ms) || 0, 0), 60000) + p.timeoutMs;
  clearTimeout(p.timer);
  p.timer = p.expire(ms);
}

function onExtensionResponse(msg) {
  const p = pending.get(msg.id);
  if (!p) return logger.warn(`response for unknown or expired request ${msg.id}`);
  pending.delete(msg.id);
  clearTimeout(p.timer);
  if (p.cmd === 'record' && msg.ok) noteRecording(p.runId, msg.result);
  if (p.cmd === 'open' && msg.ok) noteOpened(p.runId, msg.result);
  if (msg.ok) reply(p.sock, { id: p.clientId, ok: true, result: msg.result === undefined ? null : p.hide ? statusForRun(msg.result, p.hide) : msg.result });
  else {
    let error = String(msg.error ?? 'unknown error from extension');
    // A command an older extension doesn't know yet (sweep, say): say how to get the newer one.
    if (/^unknown command\b/i.test(error) && state.hello?.version && state.hello.version !== VERSION) {
      error = `the ${state.hello.browser || 'browser'} extension is version ${state.hello.version} and doesn't know \`${p.cmd}\` yet (the helper is ${VERSION})` +
        (browserFamily(state.hello) === 'firefox' ? ': update the add-on (about:addons, the gear, Check for Updates)' : browserFamily(state.hello) === 'safari' ? ': build and open TRIF.app from this version'
          : CALLER_KIND === 'store' ? ': Chrome updates it from the Chrome Web Store by itself, usually within a day or two of a release' : ': reload TRIF on chrome://extensions');
    }
    reply(p.sock, { id: p.clientId, ok: false, error });
  }
}

// ---------------------------------------------------------------- lifecycle

function shutdown(reason, code = 0) {
  if (state.shuttingDown) return;
  state.shuttingDown = true;
  logger.info(`shutting down: ${reason}`);
  clearTimeout(debounceTimer);
  clearInterval(pollTimer);
  for (const t of updateTimers) clearTimeout(t);
  stopSecondaryChecks();
  closeWatchers();
  for (const [, p] of pending) {
    clearTimeout(p.timer);
    reply(p.sock, { id: p.clientId, ok: false, error: 'the browser disconnected from the helper before answering' });
  }
  pending.clear();
  // Agents die with the helper (SIGTERM, SIGKILL after a moment); their final events still go out.
  link.closing(); // (no announcement and no new phone run from here on)
  const agentsGone = Promise.all([runs.stopAll(), logins.stopAll()])
    // (after the runs: their last events are kept for their phones; a second at most, the exit doesn't wait on a phone)
    .then(() => Promise.race([link.stop(), new Promise((r) => setTimeout(r, 1000))])).catch(() => {});
  if (server) {
    try { server.close(); } catch { /* ignore */ }
    // Only remove the socket if it's still ours (a newer helper may have replaced it).
    try {
      if (serverIno === null || fs.statSync(ws.sock).ino === serverIno) fs.unlinkSync(ws.sock);
    } catch { /* already gone */ }
  }
  if (ownServer) {
    try { ownServer.close(); } catch { /* ignore */ }
    if (PIPES) pipes.release(ws.home, ws.ownSock); // its markers (the pipe goes with this process)
    if (!PIPES || pipes.pipeDir()) { try { fs.unlinkSync(ws.ownSock); } catch { /* already gone */ } }
  }
  agentsGone.then(() => setTimeout(() => process.exit(code), 50));
}

// (Windows has no such signals, beyond SIGHUP when a console closes: there the helper ends when the
// browser closes its stdin, above, and the browser ends it outright if it must.)
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGHUP', () => shutdown('SIGHUP'));
process.on('uncaughtException', (e) => logger.error('uncaught exception:', e && e.stack ? e.stack : e));
process.on('unhandledRejection', (e) => logger.error('unhandled rejection:', e && e.stack ? e.stack : e));

(async function main() {
  // Mods go out immediately on connect (and again after the extension's hello).
  syncMods('connect', true);
  pollTimer = setInterval(poll, POLL_MS);
  for (const s of removeStaleSockets(ws.home)) logger.info(`removed stale socket ${s}`);
  try { const n = emptyTrash(ws); if (n) logger.info(`emptied ${n} mod(s) from the trash (older than 30 days)`); } catch (e) { logger.warn(`could not empty the trash: ${e.message}`); }
  const updateCheck = () => checkForUpdate(false).catch((e) => logger.warn(`update check failed: ${e.message}`));
  updateTimers = [setTimeout(updateCheck, UPDATE_FIRST_CHECK_MS), setInterval(updateCheck, UPDATE_EVERY_MS), setInterval(checkAppReplaced, 30000)];
  try {
    if (PIPES) {
      ownServer = await listen(ws.ownSock);
      pipes.writeMarker(pipes.ownMarker(ws.home), ws.ownSock);
    } else {
      try { fs.unlinkSync(ws.ownSock); } catch { /* none */ }
      ownServer = await listen(ws.ownSock);
      fs.chmodSync(ws.ownSock, 0o600);
    }
  } catch (e) {
    logger.error(`can't listen on ${ws.ownSock}: ${e.message}`);
  }
  const role = await becomePrimary();
  if (role === 'busy' && !state.shuttingDown) startSecondaryChecks();
  else if (role === 'error') state.role = 'no-socket';
})();
