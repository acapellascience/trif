// timsrobot.com/phone's optional extras for the phone app, as one module the Worker imports: site/src/phone-files.js.
// Run after changing anything in site/phone/: node site/build-phone.js (build-demo.js and dev.js run it too, so a
// deploy's [build] keeps it current, and tests/phone-page.test.js checks the module is up to date).
//
// site/phone/harnesses/*.harness.js: the harnesses (a mod of the kind `@kind harness` that plugs one chatbot's
//   website into the app's chat slots; docs/HARNESS.md on branch harness). Copied as they are from branch harness at
//   HARNESSES_FROM (below): to take newer ones, copy them again (git show <rev>:harnesses/<name>.harness.js) and
//   change HARNESSES_FROM.
// site/phone/mods/<site>/<mod>.js: Tim's mods for the phone, laid out as desktop keeps them (~/.trif/sites/<site>/
//   <mod>.js), so adding one is dropping its file in. <site> is the site the app files the mod under (its @match's
//   host, without *. and www.: the phone's modfile.js siteFor), so a link's name, <site>-<mod>.js, ties it there. A
//   browser-origin line in a header (@origin, @browser, @made-in) is left out: what's published carries no browser
//   info (desktop keeps that in ~/.trif/origins.json, never in the file).
// site/phone/packages.json: Tim's packages, each one site's set of those mods (name, a one-line description, the mods
//   in order, and where they came from). Each gets one link for them all, trif://add?v=2&pack=<name>&z=<z>&h=<h>,
//   where z packs the UTF-8 JSON {"pack": <name>, "files": [{"name": "<site>-<mod>.js", "text": <file>}, …]} as above
//   and h is the first 16 hex of that JSON's SHA-256 (1 MB of JSON and 64 files at most: the app's package link,
//   being added beside v=1), and a .zip of its files (the download: Files → TRIF imports a zip of mods).
//
// Each one gets, at build time, the app's own link for it: trif://add?v=1&name=<site>-<mod>.js&z=<z>&h=<h>, where
// z is the file's UTF-8 bytes, raw deflate (RFC 1951), base64url without padding, and h the first 16 hex of the
// SHA-256 of those same (unpacked) bytes; 256 KB unpacked at most. That's what the app's decoder reads
// (mobile/browser-probe/TrifProbe/FolderWatch.swift ModLinkInURL on branch harness: the name's last path part, .js
// added if missing; - and _ back to + and /, = padding added; Apple's COMPRESSION_ZLIB, which is raw deflate; the
// SHA-256 of the unpacked bytes starting with h, h at least 8 long; at most 256 * 1024 bytes unpacked).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

// (the repo's own small ZIP writer, the skill's: deflate, fixed dates, so the bytes depend only on the files)
const { zip } = createRequire(import.meta.url)('../skill/package.js');

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PHONE_DIR = path.join(HERE, 'phone');
export const HARNESS_DIR = path.join(PHONE_DIR, 'harnesses');
export const MODS_DIR = path.join(PHONE_DIR, 'mods');
export const OUT = path.join(HERE, 'src', 'phone-files.js');

/** Where the harness files were copied from: branch harness at this commit. */
export const HARNESSES_FROM = { branch: 'harness', commit: '3b8651f03bfe2ad108e6d7e2476189409df8fdca' };

/** The app's limit on a link's file, unpacked (FolderWatch.swift ModLinkInURL.maxSize). */
export const MAX_BYTES = 256 * 1024;
/** A package link's limits: its JSON, unpacked, and its files. */
export const MAX_PACK_BYTES = 1024 * 1024;
export const MAX_PACK_FILES = 64;
export const PACKAGES_FILE = path.join(PHONE_DIR, 'packages.json');

// Header lines that say which browser a mod was made in: never published.
const ORIGIN_KEYS = new Set(['origin', 'browser', 'made-in']);

/** A file's header lines, in order: [{key, value}] (null: no ==WebMod== header). */
export function header(text) {
  const block = /^[ \t]*\/\/[ \t]*==WebMod==[ \t]*\r?\n([\s\S]*?)^[ \t]*\/\/[ \t]*==\/WebMod==[ \t]*$/m.exec(text);
  if (!block) return null;
  const out = [];
  for (const line of block[1].split('\n')) {
    const m = /^\s*\/\/\s*@(\S+)(?:\s+(.*?))?\s*$/.exec(line);
    if (m) out.push({ key: m[1], value: m[2] || '' });
  }
  return out;
}
const first = (h, key) => h.find((l) => l.key === key)?.value;
const all = (h, key) => h.filter((l) => l.key === key).map((l) => l.value);

/** `text` without its header's browser-origin lines (the rest byte for byte). */
export function withoutOrigins(text) {
  let inside = false;
  return text.split('\n').filter((line) => {
    if (/^\s*\/\/\s*==WebMod==\s*$/.test(line)) inside = true;
    else if (/^\s*\/\/\s*==\/WebMod==\s*$/.test(line)) inside = false;
    else if (inside) {
      const m = /^\s*\/\/\s*@(\S+)/.exec(line);
      if (m && ORIGIN_KEYS.has(m[1].toLowerCase())) return false;
    }
    return true;
  }).join('\n');
}

/** The sites a header's @match lines are for (their hosts, a leading *. dropped), in order, once each. */
export function sitesOf(matches) {
  const out = [];
  for (const m of matches) {
    const host = /^[a-z*]+:\/\/([^/:]+)/i.exec(m)?.[1]?.replace(/^\*\./, '').toLowerCase();
    if (host && host !== '*' && !out.includes(host)) out.push(host);
  }
  return out;
}

/** The site the app files a mod under (mobile/shared/modfile.js siteFor, with no page: its @match's one host, *. and
 *  www. dropped; for several, the first). */
export function appSite(matches) {
  const hosts = [];
  for (const m of matches) {
    const host = /^(?:\*|https?|file|ftp):\/\/([^/]+)\//.exec(m)?.[1]?.toLowerCase().replace(/^\*\./, '').replace(/^www\./, '');
    if (host && !hosts.includes(host)) hosts.push(host);
  }
  return hosts.includes('*') ? 'all-sites' : hosts[0] || null;
}

/** A name made plain, as the app makes a harness's id ("ChatGPT" → "chatgpt"). */
export const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * The app's link for a file: trif://add?v=1&name=…&z=…&h=…. Throws if the file is over MAX_BYTES or the name isn't
 * `<site>-<mod>.js` in plain letters.
 */
export function addLink(name, text) {
  if (!/^[a-z0-9][a-z0-9.-]*\.js$/.test(name)) throw new Error(`${name}: a link's name is <site>-<mod>.js (a-z, 0-9, . and -)`);
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length > MAX_BYTES) throw new Error(`${name}: ${bytes.length} bytes, over the app's ${MAX_BYTES} for a link`);
  const z = zlib.deflateRawSync(bytes, { level: 9 }).toString('base64url');
  const h = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  return `trif://add?v=1&name=${encodeURIComponent(name)}&z=${z}&h=${h}`;
}

/**
 * A package's link: trif://add?v=2&pack=…&z=…&h=… for `files` ([{file, text}]). Throws past the app's limits.
 * Returns {link, bytes} (bytes: the JSON's, unpacked).
 */
export function packLink(pack, files) {
  if (!files.length || files.length > MAX_PACK_FILES) throw new Error(`${pack}: ${files.length} files; a package link holds 1 to ${MAX_PACK_FILES}`);
  for (const f of files) if (!/^[a-z0-9][a-z0-9.-]*\.js$/.test(f.file)) throw new Error(`${pack}: ${f.file}: a file's name is <site>-<mod>.js`);
  const json = Buffer.from(JSON.stringify({ pack, files: files.map((f) => ({ name: f.file, text: f.text })) }), 'utf8');
  if (json.length > MAX_PACK_BYTES) throw new Error(`${pack}: ${json.length} bytes of JSON, over the app's ${MAX_PACK_BYTES} for a package link`);
  const z = zlib.deflateRawSync(json, { level: 9 }).toString('base64url');
  const h = crypto.createHash('sha256').update(json).digest('hex').slice(0, 16);
  return { link: `trif://add?v=2&pack=${encodeURIComponent(pack)}&z=${z}&h=${h}`, bytes: json.length };
}

function item(kind, text, { site, mod, source }) {
  const h = header(text);
  if (!h) throw new Error(`${source}: no ==WebMod== header`);
  const isHarness = first(h, 'kind')?.toLowerCase() === 'harness';
  if (kind === 'harness' && !isHarness) throw new Error(`${source}: not a harness (no @kind harness)`);
  if (kind === 'mod' && isHarness) throw new Error(`${source}: a harness: it goes in site/phone/harnesses/`);
  const name = first(h, 'name');
  if (!name) throw new Error(`${source}: no @name`);
  const matches = all(h, 'match');
  const sites = sitesOf(matches);
  if (!sites.length) throw new Error(`${source}: no @match with a site`);
  if (kind === 'harness') {
    for (const k of ['home', 'harness']) if (!first(h, k)) throw new Error(`${source}: no @${k}`);
    site = sites[0];
    mod = plain(name);
  }
  if (kind === 'mod' && appSite(matches) !== site) throw new Error(`${source}: the app files it under ${appSite(matches)} (its @match), not ${site}: move it to mods/${appSite(matches)}/`);
  const file = `${site}-${mod}.js`;
  const bytes = Buffer.byteLength(text, 'utf8');
  return {
    kind, id: kind === 'harness' ? plain(name) : `${site}-${mod}`, site, slug: mod, name, description: first(h, 'description') || '',
    sites, version: first(h, 'version') || '', file, bytes,
    sha256: crypto.createHash('sha256').update(text, 'utf8').digest('hex'),
    link: addLink(file, text), text,
  };
}

const jsFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('.')).sort() : []);

/** The harnesses and Tim's mods, as the page lists them (from site/phone/, or the folders given). */
export function phoneItems({ harnessDir = HARNESS_DIR, modsDir = MODS_DIR, packagesFile = PACKAGES_FILE } = {}) {
  const harnesses = jsFiles(harnessDir).map((f) => item('harness', fs.readFileSync(path.join(harnessDir, f), 'utf8'), { source: `harnesses/${f}` }));
  const mods = [];
  for (const site of fs.existsSync(modsDir) ? fs.readdirSync(modsDir).filter((s) => !s.startsWith('.')).sort() : []) {
    if (!fs.statSync(path.join(modsDir, site)).isDirectory()) throw new Error(`mods/${site}: a site's folder (mods/<site>/<mod>.js)`);
    if (!/^[a-z0-9][a-z0-9.-]*$/.test(site)) throw new Error(`mods/${site}: a site's folder is its name (a-z, 0-9, . and -)`);
    for (const f of jsFiles(path.join(modsDir, site))) {
      const mod = f.replace(/\.js$/, '');
      if (!/^[a-z0-9][a-z0-9-]*$/.test(mod)) throw new Error(`mods/${site}/${f}: a mod's file name is a-z, 0-9 and -`);
      const text = withoutOrigins(fs.readFileSync(path.join(modsDir, site, f), 'utf8'));
      mods.push(item('mod', text, { site, mod, source: `mods/${site}/${f}` }));
    }
  }
  const files = [...harnesses, ...mods].map((i) => i.file);
  if (new Set(files).size !== files.length) throw new Error('two items have the same file name');
  return { harnesses, mods, packages: phonePackages(mods, packagesFile) };
}

/** Tim's packages (packages.json) over his mods: each one site's, its own link and zip. Every mod in one at most. */
export function phonePackages(mods, packagesFile = PACKAGES_FILE) {
  if (!fs.existsSync(packagesFile)) return [];
  const { packages = [] } = JSON.parse(fs.readFileSync(packagesFile, 'utf8'));
  const taken = new Set();
  return packages.map((p) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(p.id || '')) throw new Error(`packages.json: ${p.id}: an id is a-z, 0-9 and -`);
    if (!p.name || !p.description || !Array.isArray(p.mods) || !p.mods.length) throw new Error(`packages.json: ${p.id}: a name, a description and its mods`);
    const its = p.mods.map((slug) => {
      const found = mods.filter((m) => m.slug === slug);
      if (found.length !== 1) throw new Error(`packages.json: ${p.id}: ${found.length ? 'more than one' : 'no'} mod ${slug} in site/phone/mods/`);
      if (taken.has(found[0].id)) throw new Error(`packages.json: ${found[0].id} is in two packages`);
      taken.add(found[0].id);
      return found[0];
    });
    const { site } = its[0];
    if (its.some((m) => m.site !== site)) throw new Error(`packages.json: ${p.id}: a package is one site's mods`);
    const { link, bytes } = packLink(p.name, its);
    const archive = zip(its.map((m) => [`${p.name}/${m.file}`, Buffer.from(m.text, 'utf8')]));
    return { kind: 'package', id: p.id, name: p.name, description: p.description, site, mods: its.map((m) => m.id), link, bytes,
      zipFile: `${p.id}.zip`, zipBytes: archive.length, zip: archive.toString('base64') };
  });
}

export function phoneModule() {
  const { harnesses, mods, packages } = phoneItems();
  return `// Generated by site/build-phone.js from site/phone/: don't edit. Run node site/build-phone.js instead.
// The harnesses are branch ${HARNESSES_FROM.branch}'s at ${HARNESSES_FROM.commit.slice(0, 7)}.
export const HARNESSES_FROM = ${JSON.stringify(HARNESSES_FROM)};
export const HARNESSES = ${JSON.stringify(harnesses, null, 1)};
export const MODS = ${JSON.stringify(mods, null, 1)};
export const PACKAGES = ${JSON.stringify(packages, null, 1)};
`;
}

export function writePhoneModule() {
  const text = phoneModule();
  const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : null;
  if (old !== text) fs.writeFileSync(OUT, text);
  return old !== text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  console.log(writePhoneModule() ? `wrote ${path.relative(process.cwd(), OUT)}` : 'up to date');
}
