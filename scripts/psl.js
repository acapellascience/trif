#!/usr/bin/env node
'use strict';
// The Public Suffix List in TRIF (docs/SECURITY.md "What a site is"): which part of a host name is one site.
// TRIF ships the list's ICANN and PRIVATE sections as one compact tree, so two neighbours on a shared host
// (a.github.io and b.github.io) are two sites, and bbc.co.uk isn't "co.uk".
//
//   node scripts/psl.js                 fetch the list from publicsuffix.org and write the files below
//   node scripts/psl.js --from <file>   the same from a copy of public_suffix_list.dat already on disk
//   node scripts/psl.js --copies        only make the extension's copies again (after an edit to helper/lib/psl.js)
//   node scripts/psl.js --check         exit 1 if the copies aren't what helper/lib gives (no network)
//   node scripts/psl.js --age           print the shipped list's date (scripts/release.js asks: a release
//                                       older than MAX_AGE_DAYS stops until this has been run)
//
// It writes:
//   helper/lib/psl-data.js   the tree, CommonJS (the helper, the skill's copy, the phone's bundle)
//   extension/psl-data.js    the same tree, an ES module (the extension)
//   extension/psl.js         helper/lib/psl.js, the lookup, as an ES module: one lookup, two module kinds
// The two data files are the list itself in another shape, so they keep its licence (MPL 2.0) and say so at
// the top; the lookup (helper/lib/psl.js) is TRIF's own.
//
// The tree's text: a label, then its children in brackets, commas between: "uk(co,org)" is the rules uk,
// co.uk and org.uk. "?" after a label: no rule itself, only on the way to one ("ck?(*,!www)": *.ck and
// !www.ck, and no rule "ck"). "*" is the list's wildcard, "!" before a label its exception. Names are in
// their ASCII form (xn--…), as a URL's host name is.

const fs = require('fs');
const path = require('path');
const https = require('https');
const { domainToASCII } = require('url');

const ROOT = path.join(__dirname, '..');
const SOURCE = 'https://publicsuffix.org/list/public_suffix_list.dat';
const HELPER_DATA = path.join(ROOT, 'helper', 'lib', 'psl-data.js');
const HELPER_LOOKUP = path.join(ROOT, 'helper', 'lib', 'psl.js');
const EXT_DATA = path.join(ROOT, 'extension', 'psl-data.js');
const EXT_LOOKUP = path.join(ROOT, 'extension', 'psl.js');
const MAX_AGE_DAYS = 14;
const LICENCE = '// This Source Code Form is subject to the terms of the Mozilla Public\n' +
  '// License, v. 2.0. If a copy of the MPL was not distributed with this\n' +
  '// file, You can obtain one at https://mozilla.org/MPL/2.0/.\n';

function fetchList() {
  return new Promise((resolve, reject) => {
    const req = https.get(SOURCE, { headers: { 'user-agent': 'psl-refresh' }, timeout: 60000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`${SOURCE} answered HTTP ${res.statusCode}`)); return; }
      const parts = [];
      let size = 0;
      res.on('data', (c) => { size += c.length; if (size > 5e6) req.destroy(new Error('the list is over 5 MB: not taking it')); else parts.push(c); });
      res.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    });
    req.on('timeout', () => req.destroy(new Error(`${SOURCE} didn't answer in a minute`)));
    req.on('error', reject);
  });
}

/** The list's rules, in ASCII, with its version: {rules: ['co.uk', '*.ck', '!www.ck', …], version, commit}. */
function readList(text) {
  const begin = (name) => text.indexOf(`// ===BEGIN ${name} DOMAINS===`);
  const end = (name) => text.indexOf(`// ===END ${name} DOMAINS===`);
  for (const name of ['ICANN', 'PRIVATE']) if (begin(name) === -1 || end(name) < begin(name)) throw new Error(`the list has no ${name} section: not the Public Suffix List, or cut short`);
  if (!text.includes('Mozilla Public')) throw new Error('the list has no licence header: not the Public Suffix List');
  const rules = new Set();
  for (const name of ['ICANN', 'PRIVATE']) {
    for (const line of text.slice(begin(name), end(name)).split('\n')) {
      const raw = line.trim().split(/\s/)[0];
      if (!raw || raw.startsWith('//')) continue;
      const mark = raw[0] === '!' ? '!' : '';
      const labels = raw.slice(mark.length).toLowerCase().split('.');
      // (only the labels past ASCII: a label of digits alone, 0.bg, would be read as an address)
      const ascii = labels.map((l) => (/^[\x00-\x7f]*$/.test(l) ? l : domainToASCII(l)));
      if (ascii.some((l) => !l || !/^(\*|[a-z0-9-]+)$/.test(l)) || ascii.indexOf('*') > 0 || (mark && ascii[0] === '*')) throw new Error(`a rule this can't read: ${raw}`);
      rules.add(mark + ascii.join('.'));
    }
  }
  const list = [...rules].sort();
  if (list.length < 8000) throw new Error(`only ${list.length} rules: the list is cut short`);
  for (const must of ['com', 'co.uk', 'github.io', '*.ck', '!www.ck']) if (!rules.has(must)) throw new Error(`the list has no rule ${must}: not taking it`);
  return { rules: list, version: (/^\/\/ VERSION: (\S+)/m.exec(text) || [])[1] || '', commit: (/^\/\/ COMMIT: ([0-9a-f]+)/m.exec(text) || [])[1] || '' };
}

/** The rules as the tree's text (see the top of this file). */
function treeText(rules) {
  const root = { kids: new Map() };
  for (const rule of rules) {
    const exception = rule[0] === '!';
    const labels = (exception ? rule.slice(1) : rule).split('.').reverse();
    let node = root;
    for (const l of labels) {
      if (!node.kids.has(l)) node.kids.set(l, { kids: new Map(), rule: false, exception: false });
      node = node.kids.get(l);
    }
    node.rule = true;
    if (exception) node.exception = true;
  }
  const write = (node) => [...node.kids.keys()].sort().map((l) => {
    const k = node.kids.get(l);
    return `${k.exception ? '!' : ''}${l}${k.rule ? '' : '?'}${k.kids.size ? `(${write(k)})` : ''}`;
  }).join(',');
  return write(root);
}

/** The rules a tree's text holds (the way back: the check that nothing was lost on the way in). */
function rulesOf(text) {
  const out = [];
  const stack = [];
  let last = null;
  for (const m of text.matchAll(/[(),]|[^(),]+/g)) {
    const t = m[0];
    if (t === '(') stack.push(last);
    else if (t === ')') stack.pop();
    else if (t !== ',') {
      const exception = t[0] === '!';
      const rule = !t.endsWith('?');
      last = [t.slice(exception ? 1 : 0, rule ? undefined : -1), ...(stack.length ? stack[stack.length - 1].split('.') : [])].join('.');
      if (rule) out.push((exception ? '!' : '') + last);
    }
  }
  return out.sort();
}

function header(info, how) {
  return `// Made by scripts/psl.js from ${SOURCE}: don't edit (node scripts/psl.js makes it again).\n` +
    `// The Public Suffix List (https://publicsuffix.org/), version ${info.version || 'unknown'}, commit ${info.commit || 'unknown'}, taken ${info.taken}:\n` +
    `// its ICANN and PRIVATE sections, ${info.count} rules, in another shape (a tree: scripts/psl.js says how to read it).\n` +
    `// ${how}\n//\n${LICENCE}`;
}

const META = (info) => `{ version: ${JSON.stringify(info.version)}, commit: ${JSON.stringify(info.commit)}, taken: ${JSON.stringify(info.taken)}, rules: ${info.count} }`;
const helperData = (tree, info) => `${header(info, 'CommonJS: the helper\'s copy (helper/lib/psl.js reads it); extension/psl-data.js is the same tree.')}'use strict';\n` +
  `module.exports = {\n  PSL_INFO: ${META(info)},\n  PSL: '${tree}',\n};\n`;
const extData = (tree, info) => `${header(info, 'An ES module: the extension\'s copy (extension/psl.js reads it); helper/lib/psl-data.js is the same tree.')}` +
  `export const PSL_INFO = ${META(info)};\nexport const PSL = '${tree}';\n`;

/** helper/lib/psl.js as an ES module: its require becomes an import, its exported names `export`. */
function extLookup(source) {
  const names = (/^module\.exports = \{([^}]*)\};\s*$/m.exec(source) || [])[1];
  if (!names) throw new Error('helper/lib/psl.js: no module.exports = { … } line');
  if (!source.includes("const { PSL } = require('./psl-data');")) throw new Error('helper/lib/psl.js: no require of ./psl-data');
  let out = source.replace(/^'use strict';\n/, '')
    .replace("const { PSL } = require('./psl-data');", "import { PSL } from './psl-data.js';")
    .replace(/^module\.exports = \{[^}]*\};\s*$/m, '');
  for (const name of names.split(',').map((x) => x.trim()).filter(Boolean)) {
    const re = new RegExp(`^(function|const) ${name}\\b`, 'm');
    if (!re.test(out)) throw new Error(`helper/lib/psl.js: ${name} isn't a top-level function or const`);
    out = out.replace(re, `export $1 ${name}`);
  }
  if (/\brequire\(|module\.exports/.test(out)) throw new Error('helper/lib/psl.js: something the ES copy can\'t take (another require?)');
  return `// Made by scripts/psl.js from helper/lib/psl.js: don't edit. The same lookup, as an ES module.\n${out.trimEnd()}\n`;
}

/** What helper/lib/psl-data.js holds now: {tree, info}. */
function shipped() {
  delete require.cache[require.resolve(HELPER_DATA)];
  const d = require(HELPER_DATA);
  return { tree: d.PSL, info: { version: d.PSL_INFO.version, commit: d.PSL_INFO.commit, taken: d.PSL_INFO.taken, count: d.PSL_INFO.rules } };
}

/** The copies as helper/lib's files give them: [[file, text], …]. */
function copies() {
  const { tree, info } = shipped();
  return [[EXT_DATA, extData(tree, info)], [EXT_LOOKUP, extLookup(fs.readFileSync(HELPER_LOOKUP, 'utf8'))]];
}

/** What's wrong with the files as they are ([]: nothing). */
function problems() {
  const out = [];
  let have;
  try { have = shipped(); } catch (e) { return [`helper/lib/psl-data.js can't be read: ${e.message}`]; }
  const rules = rulesOf(have.tree);
  if (rules.length !== have.info.count) out.push(`helper/lib/psl-data.js says ${have.info.count} rules and holds ${rules.length}`);
  if (treeText(rules) !== have.tree) out.push('helper/lib/psl-data.js: the tree isn\'t as scripts/psl.js writes it (edited by hand?)');
  if (fs.readFileSync(HELPER_DATA, 'utf8') !== helperData(have.tree, have.info)) out.push('helper/lib/psl-data.js isn\'t as scripts/psl.js writes it');
  if (!fs.readFileSync(HELPER_DATA, 'utf8').includes(LICENCE)) out.push('helper/lib/psl-data.js has lost the list\'s licence header');
  for (const [file, text] of copies()) if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) out.push(`${path.relative(ROOT, file)} is out of date: run node scripts/psl.js --copies`);
  return out;
}

/** How old the shipped list is, in days (from the day it was taken). */
function ageDays(now = Date.now()) {
  return Math.floor((now - Date.parse(`${shipped().info.taken}T00:00:00Z`)) / 86400000);
}

async function main(argv) {
  if (argv.includes('--check')) {
    const bad = problems();
    for (const b of bad) console.error(b);
    process.exit(bad.length ? 1 : 0);
  }
  if (argv.includes('--age')) { const { info } = shipped(); console.log(`the Public Suffix List in TRIF: version ${info.version}, taken ${info.taken} (${ageDays()} days ago), ${info.count} rules`); return; }
  if (!argv.includes('--copies')) {
    const from = argv.includes('--from') ? argv[argv.indexOf('--from') + 1] : null;
    const { rules, version, commit } = readList(from ? fs.readFileSync(from, 'utf8') : await fetchList());
    const tree = treeText(rules);
    if (rulesOf(tree).join('\n') !== rules.join('\n')) throw new Error('the tree doesn\'t give the rules back: not writing it');
    if (tree.includes("'") || tree.includes('\\') || /[^\x21-\x7e]/.test(tree)) throw new Error('the tree has a character a quoted string can\'t take');
    let before = null;
    try { before = shipped(); } catch { /* the first time */ }
    if (before && rules.length < before.info.count * 0.9 && !argv.includes('--force')) throw new Error(`the list went from ${before.info.count} rules to ${rules.length}: not taking it (--force if that's right)`);
    const same = before && before.tree === tree;
    // (the same rules: the day it was taken moves, so a release knows the list was looked at)
    const info = { version, commit, taken: new Date().toISOString().slice(0, 10), count: rules.length };
    fs.writeFileSync(HELPER_DATA, helperData(tree, info));
    console.log(`wrote helper/lib/psl-data.js: ${rules.length} rules, ${(tree.length / 1024).toFixed(0)} KB${same ? ' (the same rules as before)' : before ? ` (${before.info.count} before)` : ''}`);
  }
  for (const [file, text] of copies()) { fs.writeFileSync(file, text); console.log(`wrote ${path.relative(ROOT, file)}`); }
}

if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error(`psl: ${e.message}`); process.exit(1); });
module.exports = { readList, treeText, rulesOf, extLookup, problems, ageDays, shipped, MAX_AGE_DAYS, SOURCE, LICENCE };
