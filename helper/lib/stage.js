'use strict';
// A side-panel run's own copy of the workspace (docs/STAGING.md). The agent works in it (its working
// folder: the guides, `.shipped/`, and `sites/` with the mods it may change), and its sandbox lets it write
// only the copy's `sites/`, never the user's mods folder. The helper copies what the run changes there into
// the mods folder (push), and what changes in the mods folder meanwhile into the copy (pull: a mod the run
// deleted with `trif delete`, the user's own edit), as it happens, so the browser has each mod the moment
// it's saved. So which changes are the run's is a fact (`written`: what the helper copied in for it), not
// worked out afterwards from snapshots and a time window; and once the run has ended nothing in its copy
// is read again: a process it left behind writes nowhere.
//
//   sites/<own site>/...     every file, files/ included: the run's site's folders (and a sensitive site of
//                            its own's), and all-sites/. Changes go to the mods folder.
//   sites/<other site>/...   every file but files/, to read: the sandboxes make these folders read-only, and
//                            a change found in one anyway isn't copied.
//   sites/<new folder>/      a folder for another site the run makes (as today, its mods are held).
// From all-sites/ and from a new folder, only mods go to the mods folder: sites/<folder>/<mod>.js, as the scanner
// takes it and can load it (mods.js), so that held.js judges each. Every later chat's copy has what's in those
// two, whatever its site: notes, tests and data the run leaves there stay in its copy. And a change that
// would stop a mod that loads from loading isn't copied over it, there or in the run's own folder: the scanner
// would drop the mod and held.js forget it, with nothing waiting, though the run may not delete it (_keptOut).
// Not there at all: another site whose mods chats on other sites may not read (visibility.js: the user's
// choice, off by default for a sensitive site), its phone twin with it.
// Never copied either way: links, files with other names (hard links), names TRIF doesn't take
// (pathcheck.js), files agents read as instructions (CLAUDE.md, AGENTS.md, .claude/, .codex/...), files
// directly in sites/, and .git and node_modules folders.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { scopeFor, scopeOf, isPhoneSite, phoneBase } = require('./scope');
const { within, ignoresCase, unsafeName, badName, joinInside } = require('./pathcheck');
const { hiddenFrom } = require('./visibility');
const { buildMod, planMods } = require('./mods');

const ALL_SITES = 'all-sites';
// Files an agent reads as instructions for the folder they're in (runs.js instructionFiles).
const INSTRUCTION_NAME = /^(CLAUDE(\.local)?\.md|AGENTS(\.override)?\.md|GEMINI\.md|\.claude|\.codex|\.cursorrules|\.cursor)$/i;
// The workspace's files a run reads, copied into its working folder (`.claude/settings.json` is written:
// Claude Code's project settings, as `trif setup` writes them).
const DOCS = ['AGENTS.md', 'TECHNIQUES.md', 'BOXED.md', 'CLAUDE.md', 'instructions.md'];
const SKIP_DIR = /^(\.git|node_modules)$/;
const MAX_DEPTH = 6; // below sites/<site>/
const MAX_FILES = 20000;

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
const lstatOrNull = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0; // (not on Windows: `x | undefined` is x, so nothing would say)
const statKey = (st) => `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`;

/** Whether the folder `name` under sites/ is the run's own (its site, a part of it, or all-sites/). */
function ownFolder(name, scope, splits = []) {
  if (isPhoneSite(scope)) return ownTwin(name, scope, splits); // (a phone view's run: its phone twin's folder only)
  if (name === ALL_SITES) return true;
  return scopeOf(name, [...splits, ...(scope !== scopeFor(scope) ? [scope] : [])]) === scope;
}

/**
 * Whether the folder `name` under sites/ is the phone twin a run for a phone writes (`twinOnly`: runs.js
 * startRemote, docs/PHONE-LINK.md): its own site's twin, sites/phone~<site>/ (or a part of the site's), and
 * nothing else: not all-sites/, no desktop folder, not a new folder for another site.
 */
function ownTwin(name, scope, splits = []) {
  if (!isPhoneSite(name) || !isPhoneSite(scope)) return false;
  const base = phoneBase(scope);
  // (as ownFolder: the scope counts as a site of its own only when it isn't its registrable site already, or a
  // run on substack.com would own every phone~<someone>.substack.com)
  return scopeOf(phoneBase(name), [...splits, ...(base !== scopeFor(base) ? [base] : [])]) === base;
}

// Why a path under sites/ (`parts`: its names) is never staged, or ''.
function nameRefused(parts) {
  if (parts.length < 2) return 'a file directly in sites/';
  if (parts.length > MAX_DEPTH + 1) return 'too deep';
  for (const p of parts) {
    if (unsafeName(p) || badName(p)) return `the name ${JSON.stringify(p.slice(0, 80))} isn't one TRIF takes`;
    if (INSTRUCTION_NAME.test(p)) return `${p} is a file agents read as instructions`;
  }
  return '';
}

/**
 * Every regular file under `root` (a plain folder), as rel -> fs.Stats, walking plain folders only (links,
 * and folders `skipDir(parts)` says, aren't followed). `want(parts)` decides for each file.
 */
function walk(root, { want = (parts) => !nameRefused(parts), skipDir = () => false } = {}) {
  const out = new Map();
  const go = (dir, parts) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.size >= MAX_FILES) return;
      const p = path.join(dir, e.name);
      const here = [...parts, e.name];
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        // (not .git, nor node_modules below a site's folder: sites/node_modules/ is a site folder to the scanner)
        if (here.length <= MAX_DEPTH && !(SKIP_DIR.test(e.name) && (e.name === '.git' || here.length > 1)) && !INSTRUCTION_NAME.test(e.name) && !skipDir(here)) go(p, here);
        continue;
      }
      if (!e.isFile() || !want(here)) continue;
      const st = lstatOrNull(p);
      if (st && st.isFile()) out.set(here.join(path.sep), st);
    }
  };
  go(root, []);
  return out;
}

// `root`/`rel`, for the functions below: `rel` is given by the caller, and what it names must be under
// `root` whoever the caller is (pathcheck.js joinInside: relative, no `..`, no drive, none of the names
// Windows reads as another; throws otherwise). Today's callers take `rel` from the names found in a folder,
// which can't be any of those: this is so that a caller with a path from elsewhere is held too. (Without
// it `..\outside\secret.txt` read a file outside `root`: its real path was what the two joined said.)
const under = (root, rel, ci) => joinInside(root, rel, { ci });
// The folder of `rel` ('' for a file directly in the root).
const dirOf = (rel) => (path.dirname(rel) === '.' ? '' : path.dirname(rel));

// The real path of `dir` is `root` + `rel` (no link on the way), compared as the volume does. (`rel`: ''
// for `root` itself; one that isn't under `root` is false.)
function plainUnder(root, rel, ci) {
  let want, real;
  try { want = joinInside(root, rel, { ci, orRoot: true }); } catch { return false; }
  try { real = fs.realpathSync.native(want); } catch { return false; }
  return within(real, want, { ci, orEqual: true }) && within(want, real, { ci, orEqual: true });
}

// (opened to read only what's there to read: a FIFO put where a file was would hold the helper's one thread until
// something wrote to it; with O_NONBLOCK it opens at once and isn't a file)
const READ_FLAGS = fs.constants.O_RDONLY | NOFOLLOW | (fs.constants.O_NONBLOCK || 0);
// (a path of the run's copy as the log shows it: the run chooses its files' names, and a line break in one would
// start a line of its own in the helper's log, which the problem report reads back)
const cleaned = (text) => String(text).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '?');
const shownRel = (rel) => cleaned(String(rel).split(path.sep).join('/')).slice(0, 300);

/**
 * Runs `fn(at)` from inside the folder `root`/`relDir`, where `at(name)` is a file's name there, with no folder
 * left on the way to it. A run writes its copy, and Codex runs any command in its sandbox: it can swap a folder
 * of the copy for a link between any two of the helper's file calls, and "check the path, then use the path" loses
 * that race (the check sees the folder, the write goes through the link, to wherever the helper may write: TRIF's
 * own code, another site's mods). So the helper goes into the folder (chdir, which holds on to the folder itself,
 * wherever its name points afterwards), asks the system where that is (the folder's real place: `root` is a real
 * path), and only then touches names in it. A link's target is another place: refused before anything is touched.
 * Synchronous, and the helper's own folder is put back before anything else runs. (Windows: by path, `relDir`
 * held under `root` (under), and each function below checks the names it uses (plainUnder, the file opened
 * being the one looked at); its runs are fenced otherwise.)
 */
function inFolder(root, relDir, ci, fn) {
  const want = relDir ? under(root, relDir, ci) : root;
  if (process.platform === 'win32') return fn((name) => path.join(want, name));
  let back = null;
  try { back = process.cwd(); } catch { /* the helper's own folder is gone: the home folder after */ }
  process.chdir(want);
  try {
    const here = process.cwd();
    if (!(within(here, want, { ci, orEqual: true }) && within(want, here, { ci, orEqual: true }))) throw new Error('reached through a link');
    return fn((name) => name);
  } finally {
    try { process.chdir(back || os.homedir()); } catch { try { process.chdir(path.parse(want).root); } catch { /* stays */ } }
  }
}

/**
 * A file's bytes, only if it's a plain file with one name, in a folder reached through plain folders from `root`
 * (a real path): opened from inside its folder (inFolder), without following a link. Throws otherwise. (The run
 * can swap a folder of its copy for a link, or make a hard link there to a file it may not read: the helper,
 * which no sandbox limits, mustn't read through either.) `max`: bytes, refused beyond.
 */
function readPlain(root, rel, ci, { max = Infinity } = {}) {
  under(root, rel, ci);
  return inFolder(root, dirOf(rel), ci, (at) => {
    const file = at(path.basename(rel));
    const fd = fs.openSync(file, READ_FLAGS);
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile()) throw new Error('not a file');
      if (st.nlink > 1) throw new Error('a file with more than one name (a hard link)');
      if (st.size > max) throw Object.assign(new Error('too big'), { tooBig: true });
      // (Windows has no O_NOFOLLOW, and opens what a link points at: there a link is told by its real path, and
      // by the name being a plain file that's the one opened)
      if (!plainUnder(root, rel, ci)) throw new Error('reached through a link');
      const rst = lstatOrNull(file);
      if (!rst || !rst.isFile() || rst.ino !== st.ino || rst.dev !== st.dev) throw new Error('changed while it was read');
      return { buf: fs.readFileSync(fd), st };
    } finally { fs.closeSync(fd); }
  });
}

// Makes the folders of `rel` under `root` (real), each a plain folder, each made from inside the one above it:
// a link or a file on the way refuses.
function plainFolders(root, rel, ci) {
  under(root, rel, ci);
  let dir = '';
  for (const p of rel.split(path.sep).slice(0, -1)) {
    inFolder(root, dir, ci, (at) => {
      const st = lstatOrNull(at(p));
      if (!st) fs.mkdirSync(at(p));
      else if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`${path.join(dir, p)} isn't a folder`);
    });
    dir = path.join(dir, p);
  }
  return path.join(root, dir);
}

/** Writes `buf` as `root`/`rel` (a new file, then renamed into place, both from inside its folder), never through a link. */
function writePlain(root, rel, buf, ci) {
  under(root, rel, ci);
  plainFolders(root, rel, ci);
  inFolder(root, dirOf(rel), ci, (at) => {
    const name = path.basename(rel);
    const st = lstatOrNull(at(name));
    if (st && !st.isFile()) throw new Error('not a file there');
    const tmp = `.trif-stage-${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(at(tmp), buf, { flag: 'wx', mode: 0o644 });
    // (Windows, by path: the folder swapped for a link meanwhile, and the new file isn't where it should be)
    if (!plainUnder(root, dirOf(rel), ci)) { try { fs.unlinkSync(at(tmp)); } catch { /* ignore */ } throw new Error('reached through a link'); }
    try { fs.renameSync(at(tmp), at(name)); } catch (e) { try { fs.unlinkSync(at(tmp)); } catch { /* ignore */ } throw e; }
  });
}

function removePlain(root, rel, ci) {
  under(root, rel, ci);
  try {
    inFolder(root, dirOf(rel), ci, (at) => {
      const name = path.basename(rel);
      const st = lstatOrNull(at(name));
      if (!st) return;
      if (!st.isFile() && !st.isSymbolicLink()) throw new Error('not a file');
      if (!plainUnder(root, dirOf(rel), ci)) throw new Error('reached through a link');
      fs.unlinkSync(at(name));
    });
  } catch (e) { if (e.code !== 'ENOENT') throw e; /* its folder is gone already */ }
}

function copyTree(from, to) {
  for (const [rel] of walk(from)) {
    const dest = path.join(to, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(from, rel), dest, fs.constants.COPYFILE_FICLONE);
  }
}

class Stage {
  /**
   * ws: the workspace; dir: the run's working folder (made here, fresh); scope, splits: the run's;
   * liveReal: the mods folder's real path (runs.js checkModsFolder); settings: the text of the copy's
   * .claude/settings.json; visibility: the run's (visibility.js: which other sites' mods it may read).
   */
  constructor({ ws, dir, scope, splits = [], liveReal, settings = null, logger = null, visibility = null }) {
    this.ws = ws;
    this.scope = scope;
    this.splits = splits;
    // (another site whose mods chats on other sites may not read: not copied, nor followed, at all)
    this.hidden = hiddenFrom({ scope, splits, visibility });
    this.hiddenNames = new Set(); // such folders in the mods folder when the run started (runs.js runLimits denies them)
    this.logger = logger || { info() {}, warn() {} };
    this.settings = settings;
    this.dirPath = dir;
    this.liveReal = liveReal;
    this.closed = false;
    this.entries = new Map(); // rel (under sites/) -> {s, l}: the copy's and the mods folder's sha1 at the last sync (null: no file)
    this.cache = { s: new Map(), l: new Map() }; // rel -> {key, hash}
    this.otherAtStart = new Set(); // other sites' folders there when the run started: read-only
    this.newFolders = new Set(); // folders for other sites this run made
    this.created = new Set(); // rels this run made (none in the mods folder when it wrote them)
    this.written = new Map(); // path relative to the workspace (as held.js names mods) -> sha1 the run put there
    this.touched = new Set(); // paths relative to the workspace the run changed (pushes, and its trif delete/restore)
    this.refused = new Map(); // rel -> why (said once in the log)
    this.twinOnly = false; // a run for a phone: only its phone twin's folder goes to the mods folder (ownTwin)
  }

  /** Makes the working folder and copies what the run may read and change into it. */
  create() {
    fs.mkdirSync(this.dirPath, { mode: 0o700 }); // (fresh: not recursive, so it can't already be anything)
    this.dir = fs.realpathSync.native(this.dirPath);
    this.ci = ignoresCase(this.dir);
    this.liveCi = ignoresCase(this.liveReal);
    this.sites = path.join(this.dir, 'sites');
    fs.mkdirSync(this.sites);
    for (const name of DOCS) {
      const from = path.join(this.ws.home, name);
      const st = lstatOrNull(from);
      if (st && st.isFile()) fs.copyFileSync(from, path.join(this.dir, name), fs.constants.COPYFILE_FICLONE);
    }
    if (this.settings !== null) {
      fs.mkdirSync(path.join(this.dir, '.claude'));
      fs.writeFileSync(path.join(this.dir, '.claude', 'settings.json'), this.settings);
    }
    const shipped = path.join(this.ws.home, '.shipped');
    const sst = lstatOrNull(shipped);
    if (sst && sst.isDirectory()) copyTree(shipped, path.join(this.dir, '.shipped'));
    let names = [];
    try { names = fs.readdirSync(this.liveReal, { withFileTypes: true }); } catch { /* none yet */ }
    for (const d of names) {
      if (!d.isDirectory() || nameRefused([d.name, 'x'])) continue;
      if (this.hidden(d.name)) { this.hiddenNames.add(d.name); continue; } // (not even its name)
      fs.mkdirSync(path.join(this.sites, d.name)); // (every site folder, an empty one too)
      if (!ownFolder(d.name, this.scope, this.splits)) this.otherAtStart.add(d.name);
    }
    for (const [rel, st] of this._walkLive()) {
      let buf;
      try { buf = this._readLive(rel, st); } catch { continue; }
      plainFolders(this.sites, rel, this.ci);
      fs.writeFileSync(path.join(this.sites, rel), buf, { flag: 'wx', mode: 0o644 });
      const h = sha1(buf);
      const cst = lstatOrNull(path.join(this.sites, rel));
      if (cst) this.cache.s.set(rel, { key: statKey(cst), hash: h });
      this.entries.set(rel, { s: h, l: h });
    }
    return this;
  }

  /** The workspace-relative path held.js and history.js name `rel` (under sites/) by. */
  homeRel(rel) { return path.relative(this.ws.home, path.join(this.ws.modsDir, rel)); }

  // The mods folder's files this copy follows: every site folder there but another site's files/, and
  // another site's folder that wasn't there when the run started (unless the run made it): so never a
  // hidden one (create: not in otherAtStart).
  _walkLive() {
    return walk(this.liveReal, {
      skipDir: (parts) => {
        const site = parts[0];
        if (parts.length === 1) {
          if (nameRefused([site, 'x'])) return true;
          return !(ownFolder(site, this.scope, this.splits) || this.otherAtStart.has(site) || this.newFolders.has(site));
        }
        return parts.length === 2 && parts[1] === 'files' && !ownFolder(site, this.scope, this.splits) && !this.newFolders.has(site);
      },
    });
  }

  _walkStage() {
    // (files TRIF won't copy are found too, so that their refusal is logged)
    return walk(this.sites, {
      want: () => true,
      skipDir: (parts) => parts.length === 2 && parts[1] === 'files' && this.otherAtStart.has(parts[0]),
    });
  }

  // A file of the mods folder, never through a link: `st` is what the walk saw there (looked at here when
  // it's not given), and what's opened must be that file. (Not left to O_NOFOLLOW, which Windows hasn't.)
  _readLive(rel, st) {
    const file = under(this.liveReal, rel, this.liveCi);
    const seen = st || fs.lstatSync(file);
    if (!seen.isFile()) throw new Error('not a file');
    const fd = fs.openSync(file, READ_FLAGS);
    try {
      const fst = fs.fstatSync(fd);
      if (!fst.isFile() || fst.ino !== seen.ino || fst.dev !== seen.dev) throw new Error('changed');
      return fs.readFileSync(fd);
    } finally { fs.closeSync(fd); }
  }

  // sha1 of each file found, by its stat (read again only when that changes). which: 's' (the copy) or 'l'.
  // One that can't be read is in `out.failed` (taken as unchanged: never as deleted).
  _hashes(which, found) {
    const cache = this.cache[which];
    const out = new Map();
    out.failed = new Set();
    for (const [rel, st] of found) {
      const key = statKey(st);
      const hit = cache.get(rel);
      if (hit && hit.key === key) { out.set(rel, hit.hash); continue; }
      try {
        const buf = which === 's' ? readPlain(this.sites, rel, this.ci).buf : this._readLive(rel, st);
        const hash = sha1(buf);
        cache.set(rel, { key, hash });
        out.set(rel, hash);
      } catch (e) {
        out.failed.add(rel);
        if (which === 's') this._refuse(rel, e.message);
      }
    }
    for (const rel of cache.keys()) if (!found.has(rel)) cache.delete(rel);
    return out;
  }

  _refuse(rel, why) {
    if (this.refused.get(rel) === why) return;
    this.refused.set(rel, why);
    this.logger.warn(`run copy ${path.basename(this.dir || this.dirPath)}: sites/${shownRel(rel)} not copied to the mods folder: ${why}`);
  }

  // Why the run's change to `rel` isn't copied to the mods folder, or ''. `gone`: the change is that it deleted it.
  _pushRefused(rel, gone = false) {
    const parts = rel.split(path.sep);
    const why = nameRefused(parts);
    if (why) return why;
    const site = parts[0];
    if (this.twinOnly) return ownTwin(site, this.scope, this.splits) ? '' : `a run for a phone writes its phone twin's folder only, not ${site}/`;
    // (a site whose mods this run may not read: nothing of the run's goes there either, a folder that isn't there
    // yet included: a file planted in its files/ would be in front of the next chat on that site)
    if (this.hidden(site)) return `${site} is another site's folder`;
    if (!ownFolder(site, this.scope, this.splits) && !this.newFolders.has(site)) {
      // (a phone view's run, scope phone~x.com: no all-sites/, desktop folder or new folder either, ownFolder)
      if (isPhoneSite(this.scope)) return `a phone view's run writes its phone twin's folder only (sites/${this.scope}/), not ${site}/`;
      if (this.otherAtStart.has(site)) return `${site} is another site's folder`;
      const st = lstatOrNull(path.join(this.liveReal, site));
      if (st) return `${site} is another site's folder`; // (made meanwhile, not by this run)
    }
    // (all-sites/, and a folder this run makes for another site: mod files only. A file that isn't one (in files/,
    // a `_` file, notes) is held by nothing, and every later chat's copy would have it. Deleting one that was
    // there goes as it did, to the trash: nothing is left for anyone by that.)
    if (this._shared(site) && !gone && !this._modOf(rel)) {
      return `${site === ALL_SITES ? `${site}/` : `${site}/ is a folder for another site, which`} takes only mod files from a chat (sites/${site}/<mod>.js): keep notes, tests and data in this chat's own folder, sites/${this.scope}/`;
    }
    return '';
  }

  // The first of a path's names (`parts`, under sites/) that the mods folder has under another spelling, or ''.
  // Where the volume takes two spellings for one name (APFS: EVIL.com is evil.com, GUARD.js is guard.js), the
  // run's copy can name the user's file by its other one. Written there it would replace that file as a new one
  // of the run's: _keptOut wouldn't see the mod it replaces, and held.js, which knows the run's changes by their
  // names (`written`), would take the change for someone else's, so a mod of the run's for another site would
  // run without waiting. (What's there, by the system's own answer; how it's spelled, by the folder's list.)
  _otherSpelling(parts) {
    let dir = this.liveReal;
    for (const p of parts) {
      if (!lstatOrNull(path.join(dir, p))) return ''; // (nothing there by any spelling: the rest is new)
      let names;
      try { names = fs.readdirSync(dir); } catch { return ''; }
      if (!names.includes(p)) return p;
      dir = path.join(dir, p);
    }
    return '';
  }

  // Whether sites/<site>/ is a folder whose files chats on other sites have in their copies too: all-sites/, and
  // another site's (which this run made, or it writes nothing there: _pushRefused).
  _shared(site) { return site === ALL_SITES || !ownFolder(site, this.scope, this.splits); }

  // Why the bytes `buf` wouldn't be the mod `m` (_modOf, of `rel`) once in the mods folder, or '': the scanner
  // drops a file whose header mods.js buildMod refuses (scanMods), and a mod over the size for one isn't sent to
  // the browser (planMods). The words are the header's own in part, so the run's: cleaned for the log, and cut.
  _wontLoad(rel, m, buf) {
    try {
      const { mod } = buildMod({ site: m.site, file: path.join(this.ws.modsDir, rel), code: buf.toString('utf8') });
      const over = planMods([mod]).errors[0];
      return over ? cleaned(over.error).slice(0, 200) : '';
    } catch (e) { return cleaned(e.message).slice(0, 200) || 'its header can\'t be read'; }
  }

  /**
   * Why the run's version of the mod `m` (`buf`; `l`: the hash of the one in the mods folder, null for none) isn't
   * copied there, or ''. A mod that was there and loads isn't replaced by a version that can't be loaded:
   * the scanner would drop it and held.js forget it, with nothing waiting for the user, so a run could take a mod
   * that runs on every site out of service on all of them, which `trif delete` refuses it. (Not a mod this run
   * made, which it may delete outright; nor one that didn't load anyway.) And all-sites/ and a new folder for
   * another site take only what can be loaded, new files too: one that can't be is no mod to held.js, and would
   * sit there for every later chat like any other file (_pushRefused). The run's file stays in its copy, to fix.
   */
  _keptOut(rel, m, buf, l) {
    const shared = this._shared(m.site);
    if (!shared && (l === null || this.created.has(rel))) return '';
    const err = this._wontLoad(rel, m, buf);
    if (!err) return '';
    const id = `${m.site}/${m.mod}`;
    const fix = `Fix the file and save it again (trif check ${id} says what's wrong)`;
    if (shared) return `this version of ${id} can't be loaded (${err}), and ${m.site}/ takes only mods TRIF can load from a chat${l !== null ? ': the version in the user\'s mods stays as it is' : ''}. ${fix}`;
    if (this._wontLoad(rel, m, this._readLive(rel))) return ''; // (the one there doesn't load either)
    return `this version of ${id} can't be loaded (${err}), and the one in the user's mods can: that one stays as it is. ${fix}; to remove the mod, use trif delete ${id}`;
  }

  /**
   * Copies the run's changes to the mods folder, and the mods folder's to the copy. `touch`: count what
   * comes from the mods folder as the run's doing too (its own `trif delete` or `trif restore`, done by the
   * helper). Returns {pushed, pulled, refused}: paths relative to the workspace.
   */
  sync({ touch = false } = {}) {
    const res = { pushed: [], pulled: [], refused: [] };
    if (this.closed || !this.dir) return res;
    const stageNow = this._hashes('s', this._walkStage());
    const liveFound = this._walkLive();
    const liveNow = this._hashes('l', liveFound);
    const rels = new Set([...this.entries.keys(), ...stageNow.keys(), ...liveNow.keys()]);
    for (const rel of [...rels].sort()) {
      const e = this.entries.get(rel) || { s: null, l: null };
      const s = stageNow.has(rel) ? stageNow.get(rel) : stageNow.failed.has(rel) ? e.s : null;
      const l = liveNow.has(rel) ? liveNow.get(rel) : liveNow.failed.has(rel) ? e.l : null;
      if (s !== e.s) {
        if (s === l) { this._set(rel, s, l); continue; }
        const why = this._pushRefused(rel, s === null);
        if (why) {
          this._refuse(rel, why);
          res.refused.push(this.homeRel(rel));
          // (a file it may not delete: back in its copy)
          if (s === null && l !== null) { if (this._pull(rel, l)) this._set(rel, l, l); } else this._set(rel, s, l);
          continue;
        }
        try {
          if (s === null) this._deleteLive(rel, l);
          else this._writeLive(rel, s, l !== e.l ? l : undefined, l);
        } catch (err) {
          this._refuse(rel, err.message);
          res.refused.push(this.homeRel(rel));
          // (a mod it may not delete, trif delete's rule: back in its copy; anything else is tried again)
          if (s === null && l !== null && err.trash) { if (this._pull(rel, l)) this._set(rel, l, l); }
          // (a version that can't be loaded, _keptOut: stays in its copy, and isn't read again until it changes)
          else if (err.keptOut) this._set(rel, s, l);
          continue;
        }
        this.refused.delete(rel);
        const site = rel.split(path.sep)[0];
        if (!ownFolder(site, this.scope, this.splits) && !this.otherAtStart.has(site)) this.newFolders.add(site);
        const hr = this.homeRel(rel);
        if (s === null) { this.written.delete(hr); this.created.delete(rel); } else { this.written.set(hr, s); if (l === null) this.created.add(rel); }
        this.touched.add(hr);
        res.pushed.push(hr);
        this._set(rel, s, s);
      } else if (l !== e.l) {
        // Changed in the mods folder (the user, the helper for this run, another browser), not in the copy
        // since the last sync: the copy follows. (Only the folders it follows: _walkLive.)
        // (couldn't: tried again at the next sync)
        if (this._pull(rel, l)) {
          res.pulled.push(this.homeRel(rel));
          if (touch) this.touched.add(this.homeRel(rel));
          this._set(rel, l, l);
        }
      }
    }
    return res;
  }

  _set(rel, s, l) {
    if (s === null && l === null) this.entries.delete(rel);
    else this.entries.set(rel, { s, l });
  }

  // The run's version of `rel` into the mods folder. `theirs`: the mods folder's version changed since the
  // last sync (someone else's edit): kept in history before it's replaced. `l`: the mods folder's version now.
  _writeLive(rel, hash, theirs, l = null) {
    const { buf } = readPlain(this.sites, rel, this.ci);
    if (sha1(buf) !== hash) throw new Error('changed again while it was copied (copied at the next sync)');
    // (tried again at each sync: once the run's rename has taken the old spelling away, to the trash, this is new)
    const other = this._otherSpelling(rel.split(path.sep));
    if (other) throw new Error(`the mods folder has ${other} under another spelling (capitals count): use the name as it's spelled there`);
    const m = this._modOf(rel);
    // (judged on the bytes that would be written, not on a second read of the run's file)
    const out = m ? this._keptOut(rel, m, buf, l) : '';
    if (out) throw Object.assign(new Error(out), { keptOut: true });
    if (theirs !== undefined && theirs !== null && m) {
      try { require('./history').writeEntry(this.ws, m.site, m.mod, this._readLive(rel), Date.now(), 'chat'); } catch { /* not kept */ }
    }
    writePlain(this.liveReal, rel, buf, this.liveCi);
    const st = lstatOrNull(path.join(this.liveReal, rel));
    if (st) this.cache.l.set(rel, { key: statKey(st), hash });
  }

  // The run deleted `rel` in its copy: a mod goes to the trash (as `trif delete`: only one that stays on
  // the run's site, unless this run made it), any other file to trash/<site>/files/ (one the run made: gone).
  _deleteLive(rel, l) {
    if (l === null) return;
    under(this.liveReal, rel, this.liveCi); // (before anything is made or moved by its names)
    const trash = require('./trash');
    const m = this._modOf(rel);
    const mine = this.created.has(rel);
    if (m) {
      try {
        trash.deleteMod(this.ws, `${m.site}/${m.mod}`, mine ? {} : { scope: this.scope, splits: this.splits });
      } catch (e) { throw Object.assign(new Error(e.message), { trash: e instanceof trash.TrashError }); }
    } else if (mine) {
      removePlain(this.liveReal, rel, this.liveCi);
    } else {
      const parts = rel.split(path.sep);
      const to = path.join(this.ws.home, 'trash', parts[0], 'files');
      fs.mkdirSync(to, { recursive: true });
      const base = parts.slice(parts[1] === 'files' && parts.length > 2 ? 2 : 1).join('_');
      let name = base;
      for (let n = 2; fs.existsSync(path.join(to, name)); n++) name = `${n}-${base}`;
      if (!plainUnder(this.liveReal, dirOf(rel), this.liveCi)) throw new Error('reached through a link');
      fs.renameSync(under(this.liveReal, rel, this.liveCi), path.join(to, name));
    }
    this.cache.l.delete(rel);
  }

  // The mods folder's version of `rel` (null: none) into the copy. False when it couldn't be.
  _pull(rel, l) {
    try {
      if (l === null) removePlain(this.sites, rel, this.ci);
      else {
        const buf = this._readLive(rel);
        writePlain(this.sites, rel, buf, this.ci);
        const st = lstatOrNull(path.join(this.sites, rel));
        if (st) this.cache.s.set(rel, { key: statKey(st), hash: sha1(buf) });
      }
      return true;
    } catch (e) {
      this.logger.warn(`run copy ${path.basename(this.dir)}: couldn't bring sites/${shownRel(rel)} into the run's copy: ${e.message}`);
      return false;
    }
  }

  _modOf(rel) {
    const parts = rel.split(path.sep);
    if (parts.length !== 2 || !parts[1].endsWith('.js') || parts[1] === '.js' || /^[_.]/.test(parts[0]) || /^[_.]/.test(parts[1])) return null;
    return { site: parts[0], mod: parts[1].slice(0, -3) };
  }

  /** No more syncs; the copy is removed. What a process of the run writes there from now on goes nowhere. */
  close() {
    this.closed = true;
    try { fs.rmSync(this.dirPath, { recursive: true, force: true }); } catch { /* the sweep of old boxes takes it */ }
  }
}

module.exports = { Stage, ownFolder, ownTwin, nameRefused, readPlain, writePlain, removePlain, plainUnder, INSTRUCTION_NAME, ALL_SITES, DOCS };
