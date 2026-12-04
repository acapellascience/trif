'use strict';
// What a site is: the Public Suffix List in TRIF (helper/lib/psl.js with psl-data.js, the extension's copies,
// scripts/psl.js which makes them). Two neighbours on a shared host are two sites, in the helper and in the
// extension, and connecting one doesn't connect the other (docs/SECURITY.md "What a site is").

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const psl = require('../helper/lib/psl');
const data = require('../helper/lib/psl-data');
const scope = require('../helper/lib/scope');
const gen = require('../scripts/psl');
const ext = (file) => import(pathToFileURL(path.join(ROOT, 'extension', file)).href);

// host → its site; [host, site, in it]; [pattern, a run's site, inside it]: tests/psl-cases.json, for the phone's twins too
const CASES = require('./psl-cases.json');
const SITES = CASES.sites;

test('the site of a host: the Public Suffix List decides (github.io, atlassian.net, co.uk, a wildcard, an exception)', () => {
  for (const [host, site] of Object.entries(SITES)) assert.equal(psl.siteOf(host), site, host);
  assert.equal(psl.isSuffix('github.io'), true);
  assert.equal(psl.isSuffix('co.uk'), true);
  assert.equal(psl.isSuffix('example.ck'), true, 'a wildcard rule: every name right under ck');
  assert.equal(psl.isSuffix('www.ck'), false, 'the exception to it');
  assert.equal(psl.isSuffix('atlassian.net'), true, "TRIF's own addition");
  for (const h of ['tim.github.io', 'bbc.co.uk', 'x.com', 'localhost', 'nas.local', '127.0.0.1', 'intranet']) assert.equal(psl.isSuffix(h), false, h);
});

test('scopeFor (the helper\'s and the extension\'s) is the list\'s answer, www. and a port and a phone twin aside', async () => {
  const lib = await ext('lib.js');
  for (const [host, site] of Object.entries(SITES)) {
    assert.equal(scope.scopeFor(host), site, `helper ${host}`);
    assert.equal(lib.scopeFor(host), site, `extension ${host}`);
  }
  for (const f of [scope.scopeFor, lib.scopeFor]) {
    assert.equal(f('www.tim.github.io'), 'tim.github.io');
    assert.equal(f('WWW.News.BBC.co.uk.'), 'bbc.co.uk');
    assert.equal(f('acme.atlassian.net:8443'), 'acme.atlassian.net');
    assert.equal(f('phone~wiki.acme.atlassian.net'), 'phone~acme.atlassian.net');
    assert.equal(f('phone~x.tim.github.io'), 'phone~tim.github.io');
  }
});

test('the extension\'s lookup is the helper\'s: the same answers for a name under every rule of the list', async () => {
  const mine = await ext('psl.js');
  const theirs = await ext('psl-data.js');
  assert.equal(theirs.PSL, data.PSL, 'one tree, two module kinds');
  assert.deepEqual({ ...theirs.PSL_INFO }, data.PSL_INFO);
  const rules = gen.rulesOf(data.PSL);
  assert.equal(rules.length, data.PSL_INFO.rules);
  let n = 0;
  for (const rule of rules) {
    const name = rule.replace(/^!/, '').replace(/^\*/, 'any');
    for (const host of [name, `one.${name}`, `two.one.${name}`]) {
      const a = psl.siteOf(host);
      assert.equal(mine.siteOf(host), a, host);
      assert.equal(mine.isSuffix(host), psl.isSuffix(host), host);
      assert.equal(mine.ownsSubdomains(host), psl.ownsSubdomains(host), host);
      n++;
    }
    // (the list's own meaning, rule by rule: a plain rule is a suffix and one more label is a site; an exception is a site)
    if (rule.startsWith('!')) assert.equal(psl.siteOf(`one.${name}`), name, rule);
    else if (!rules.includes(`!one.${name}`)) { assert.equal(psl.isSuffix(name), name.includes('.'), rule); assert.equal(psl.siteOf(`two.one.${name}`), `one.${name}`, rule); }
  }
  assert.ok(n > 25000);
  assert.deepEqual([...mine.OWN_SUFFIXES], psl.OWN_SUFFIXES);
});

test('the shipped files: made by scripts/psl.js, in step, with the list\'s licence, under 100 KB a copy', () => {
  assert.deepEqual(gen.problems(), []);
  for (const file of ['helper/lib/psl-data.js', 'extension/psl-data.js', 'skill/trif/scripts/lib/psl-data.js']) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(text.includes(gen.LICENCE), `${file}: the Mozilla Public License header`);
    assert.ok(text.includes(gen.SOURCE), `${file}: where it came from`);
    assert.ok(text.length < 100 * 1024, `${file} is ${text.length} bytes`);
  }
  assert.ok(data.PSL_INFO.rules > 9000);
  assert.match(data.PSL_INFO.taken, /^\d{4}-\d\d-\d\d$/);
  assert.equal(gen.ageDays(Date.parse(`${data.PSL_INFO.taken}T12:00:00Z`) + 20 * 86400000), 20);
  // (nothing in the lookup needs Node: the phone's bundle and the extension take it as it is)
  const lookup = fs.readFileSync(path.join(ROOT, 'helper/lib/psl.js'), 'utf8');
  assert.deepEqual([...lookup.matchAll(/require\(([^)]*)\)/g)].map((m) => m[1]), ["'./psl-data'"]);
  assert.doesNotMatch(lookup, /\bprocess\.|\bBuffer\b|new URL\(/);
});

test('scripts/psl.js reads the list: both sections, names past ASCII as xn--, a label of digits as it is; and refuses a cut one', () => {
  const body = (n) => Array.from({ length: n }, (_, i) => `made-up-${i}.example`).join('\n');
  const list = (icann, priv) => `// This Source Code Form is subject to the terms of the Mozilla Public\n// License, v. 2.0.\n// VERSION: 2026-01-02_03-04-05_UTC\n// COMMIT: abc123\n// ===BEGIN ICANN DOMAINS===\n${icann}\n// ===END ICANN DOMAINS===\n// ===BEGIN PRIVATE DOMAINS===\n${priv}\n// ===END PRIVATE DOMAINS===\n`;
  const text = list(`com\nuk\nco.uk\n// a comment\nck\n*.ck\n!www.ck\nbg\n0.bg\nрф\n公司.cn  trailing words\n${body(8000)}`, 'github.io\n*.compute.example-cloud.com\n');
  const got = gen.readList(text);
  assert.equal(got.version, '2026-01-02_03-04-05_UTC');
  assert.equal(got.commit, 'abc123');
  for (const r of ['com', 'co.uk', '*.ck', '!www.ck', '0.bg', 'xn--p1ai', 'xn--55qx5d.cn', 'github.io', '*.compute.example-cloud.com']) assert.ok(got.rules.includes(r), r);
  const tree = gen.treeText(got.rules);
  assert.deepEqual(gen.rulesOf(tree), got.rules, 'the tree gives every rule back');
  assert.ok(tree.includes('ck(*,!www)') && tree.includes('uk(co)'), 'the shape psl.js reads');
  assert.match(gen.treeText(['*.ck', '!www.ck']), /^ck\?\(\*,!www\)$/, 'a label that is no rule itself');
  assert.throws(() => gen.readList(list('com\nco.uk\n*.ck\n!www.ck', 'github.io')), /cut short/);
  assert.throws(() => gen.readList(text.replace('// ===END PRIVATE DOMAINS===', '')), /no PRIVATE section/);
  assert.throws(() => gen.readList(text.replace('github.io\n', '')), /no rule github\.io/);
  assert.throws(() => gen.readList(text.replace('uk\n', 'u k.bad\x27quote\n'.replace(' ', ''))), /can't read/);
  // (the extension's lookup: helper/lib/psl.js with its require an import and its names exported)
  const es = gen.extLookup(fs.readFileSync(path.join(ROOT, 'helper/lib/psl.js'), 'utf8'));
  assert.ok(es.includes("import { PSL } from './psl-data.js';") && es.includes('export function siteOf(') && !/require\(|module\.exports|'use strict'/.test(es));
  assert.throws(() => gen.extLookup("const fs = require('fs');\nconst { PSL } = require('./psl-data');\nfunction siteOf() {}\nmodule.exports = { siteOf };\n"), /can't take/);
});

test('in a site: under it with no public suffix between (the helper and the extension)', async () => {
  const lib = await ext('lib.js');
  const cases = CASES.inSite;
  for (const [host, site, want] of cases) {
    assert.equal(scope.inSite(host, site), want, `helper: ${host} in ${site}`);
    assert.equal(lib.inSite(host, site), want, `extension: ${host} in ${site}`);
    if (!site.startsWith('phone~')) assert.equal(lib.urlInScope(`https://${host}/a`, site), want, `extension, a run's pages: ${host} in ${site}`);
  }
  // (the names alone still say "under": what a pattern's *.co.uk means)
  assert.equal(scope.hostInScope('bbc.co.uk', 'co.uk'), true);
  assert.equal(lib.hostInScope('tim.github.io', 'github.io'), true);
});

test('a run on one neighbour: the other\'s pages, patterns and folder aren\'t its own', async () => {
  const lib = await ext('lib.js');
  const { ownFolder } = require('../helper/lib/stage');
  const patterns = CASES.patterns;
  for (const [p, s, want] of patterns) {
    assert.equal(scope.patternInScope(p, s), want, `helper: ${p} in ${s}`);
    assert.equal(lib.patternInScope(p, s), want, `extension: ${p} in ${s}`);
  }
  assert.deepEqual(scope.outOfScope({ matches: ['*://tim.github.io/*', '*://other.github.io/*', '*://*.github.io/x/*'] }, 'tim.github.io'), ['*://other.github.io/*', '*://*.github.io/x/*']);
  // (the scope a run gets, whatever the extension asked for; and whose folder is whose)
  assert.equal(scope.runScope('other.github.io', 'tim.github.io'), 'other.github.io');
  assert.equal(scope.runScope('x.tim.github.io', 'github.io'), 'tim.github.io');
  assert.equal(scope.runScope('wiki.acme.atlassian.net', 'atlassian.net'), 'acme.atlassian.net');
  assert.equal(scope.scopeOf('bucket.s3.amazonaws.com', ['s3.amazonaws.com', 'amazonaws.com']), 'bucket.s3.amazonaws.com', 'no site of its own reaches across a public suffix');
  assert.deepEqual(scope.cleanSplits(['tim.github.io', 'mail.google.com', 'x.tim.github.io']), ['mail.google.com', 'x.tim.github.io']);
  for (const [folder, run, want] of [
    ['tim.github.io', 'tim.github.io', true], ['other.github.io', 'tim.github.io', false], ['github.io', 'tim.github.io', false], ['tim.github.io', 'github.io', false],
    ['acme.atlassian.net', 'acme.atlassian.net', true], ['other.atlassian.net', 'acme.atlassian.net', false], ['atlassian.net', 'acme.atlassian.net', false],
    ['phone~other.github.io', 'phone~tim.github.io', false], ['phone~tim.github.io', 'phone~tim.github.io', true],
  ]) assert.equal(ownFolder(folder, run, []), want, `sites/${folder}/ for a run on ${run}`);
});

test('connecting one neighbour doesn\'t connect the other: the switch, the browser\'s access, where mods run', async () => {
  const lib = await ext('lib.js');
  const sens = lib.sensitiveSites({});
  const reaches = (m, host) => !!m && m.matches.some((p) => lib.patternReachesHost(p, host)) && !(m.excludes || []).some((p) => lib.patternReachesHost(p, host));
  for (const [mine, other, suffix] of [['tim.github.io', 'other.github.io', 'github.io'], ['acme.atlassian.net', 'other.atlassian.net', 'atlassian.net'], ['bbc.co.uk', 'itv.co.uk', 'co.uk']]) {
    const on = [mine];
    // TRIF is on for one, off for the other (with the sensitive sites, as the extension runs, and without)
    for (const s of [sens, null]) {
      assert.equal(lib.siteOnFor(`https://${mine}/`, on, s), mine);
      assert.equal(lib.siteOnFor(`https://www.${mine}/x`, on, s), mine);
      assert.equal(lib.siteOnFor(`https://${other}/`, on, s), null, `${other} with ${mine} on`);
      assert.equal(lib.siteOnFor(`https://${suffix}/`, on, s), null);
      assert.equal(lib.siteOnFor(`https://${other}/`, [suffix], s), null, `${other} with ${suffix} itself on`);
    }
    // what TRIF asks the browser for: the one site
    assert.deepEqual(lib.siteOrigins(mine), [`*://*.${mine}/*`]);
    assert.deepEqual(lib.siteOrigins(suffix), [`*://${suffix}/*`], 'a public suffix that is a site: its own page only');
    const access = lib.normalizeAccess({ origins: lib.siteOrigins(mine) });
    assert.equal(lib.hasSiteAccess(access, mine), true);
    assert.equal(lib.hasSiteAccess(access, other), false);
    assert.deepEqual(lib.activeSites([mine, other], access), [mine]);
    assert.equal(lib.hasSiteAccess(lib.normalizeAccess({ origins: lib.siteOrigins(suffix) }), suffix), true);
    // where mods run: an every-site mod, one written for the whole shared host, and the neighbour's own
    for (const s of [sens, null]) {
      const everywhere = lib.limitToSites({ id: 'all-sites/a', matches: ['*://*/*'], hash: 'h' }, on, s);
      assert.deepEqual(everywhere.matches, [`*://*.${mine}/*`, `*://${mine}/*`]);
      assert.equal(reaches(everywhere, mine), true);
      assert.equal(reaches(everywhere, other), false);
      const wide = lib.limitToSites({ id: `${suffix}/old`, matches: [`*://*.${suffix}/*`], hash: 'h' }, on, s);
      assert.equal(reaches(wide, mine), true, 'a mod for every name there runs where TRIF is on');
      assert.equal(reaches(wide, other), false);
      assert.equal(reaches(wide, suffix), false);
      assert.equal(lib.limitToSites({ id: `${other}/x`, matches: [`*://${other}/*`], hash: 'h' }, on, s), null, "the neighbour's mod: nowhere");
      // the suffix's own page on: its mods and every-site mods stay on that page
      const apex = lib.limitToSites({ id: 'all-sites/a', matches: ['<all_urls>'], hash: 'h' }, [suffix], s);
      assert.deepEqual(apex.matches, [`*://${suffix}/*`]);
      assert.equal(apex.hash, `h|sites:${suffix}!`, 'a hash of its own: one registered under the old rule, with every name under it, goes again');
      assert.equal(everywhere.hash, `h|sites:${mine}`);
      const apexWide = lib.limitToSites({ id: `${suffix}/old`, matches: [`https://*.${suffix}/p/*`], hash: 'h' }, [suffix], s);
      assert.deepEqual(apexWide.matches, [`https://${suffix}/p/*`]);
      const both = lib.limitToSites({ id: `${suffix}/old`, matches: [`*://*.${suffix}/*`], hash: 'h' }, [suffix, mine], s);
      assert.equal(reaches(both, suffix) && reaches(both, mine), true);
      assert.equal(reaches(both, other), false);
    }
    // recording a site (the runtime's own pages): the same
    assert.deepEqual(lib.runtimeMatches([], [suffix]), [`*://${suffix}/*`]);
    assert.deepEqual(lib.runtimeMatches([], [mine]), [`*://*.${mine}/*`, `*://${mine}/*`]);
  }
});

test('the agent\'s level for a site: a choice for a shared host\'s own page isn\'t one for the names under it', async () => {
  const { agentLevel } = await ext('agentsites.js');
  const sites = { 'github.io': 'run', 'substack.com': 'run', 'atlassian.net': 'look', 'google.com': 'run', 'example.co.uk': 'look' };
  for (const host of ['tim.github.io', 'x.tim.github.io', 'writer.substack.com', 'acme.atlassian.net']) assert.deepEqual(agentLevel(host, { sites, sensitive: [] }), { level: 'ask', by: 'default', site: host }, host);
  assert.equal(agentLevel('github.io', { sites, sensitive: [] }).level, 'run');
  assert.deepEqual(agentLevel('docs.google.com', { sites, sensitive: [] }), { level: 'run', by: 'user', site: 'docs.google.com', from: 'google.com' });
  assert.deepEqual(agentLevel('a.b.example.co.uk', { sites, sensitive: [] }), { level: 'look', by: 'user', site: 'a.b.example.co.uk', from: 'example.co.uk' });
  assert.equal(agentLevel('a.nas.local', { sites: { 'nas.local': 'run' }, sensitive: [] }).level, 'run', 'an ending nobody registered: as before');
});

test('a public suffix inside a site that\'s on: its names are left out of that site\'s patterns', async () => {
  const lib = await ext('lib.js');
  const sens = lib.sensitiveSites({});
  assert.deepEqual(psl.suffixesUnder('bubble.io'), ['cdn.bubble.io']);
  assert.deepEqual(psl.suffixesUnder('google.com'), []);
  assert.deepEqual(psl.suffixesUnder('tim.github.io'), []);
  assert.ok(psl.suffixesUnder('amazonaws.com').includes('s3.amazonaws.com'));
  assert.equal(psl.ownsSubdomains('kawasaki.jp'), false, '*.kawasaki.jp: every name under it is a suffix');
  for (const s of [sens, null]) {
    const m = lib.limitToSites({ id: 'all-sites/a', matches: ['*://*/*'], hash: 'h' }, ['bubble.io'], s);
    assert.deepEqual(m.matches, ['*://*.bubble.io/*', '*://bubble.io/*']);
    assert.deepEqual(m.excludes, ['*://*.cdn.bubble.io/*', '*://cdn.bubble.io/*']);
    assert.match(m.hash, /apart:.*cdn\.bubble\.io/, 'in its hash: it registers again when the list changes');
    const own = lib.limitToSites({ id: 'bubble.io/x', matches: ['*://*.bubble.io/*'], excludes: ['*://bubble.io/private/*'], hash: 'h' }, ['bubble.io'], s);
    assert.deepEqual(own.excludes, ['*://bubble.io/private/*', '*://*.cdn.bubble.io/*', '*://cdn.bubble.io/*']);
    // (a site under that suffix on as well: a mod on both runs on both; the suffix's other names can't be left out)
    const both = lib.limitToSites({ id: 'all-sites/a', matches: ['*://*/*'], hash: 'h' }, ['bubble.io', 'x.cdn.bubble.io'], s);
    assert.equal(both.excludes, undefined);
    assert.equal(lib.limitToSites({ id: 'x.com/a', matches: ['*://*.x.com/*'], hash: 'h' }, ['x.com'], s).excludes, undefined, 'most sites: nothing to leave out');
  }
  assert.deepEqual(lib.suffixExcludes(['bubble.io', 'x.com']), ['*://*.cdn.bubble.io/*', '*://cdn.bubble.io/*']);
  assert.deepEqual(lib.runtimeExcludes([{ usedSites: ['bubble.io'] }], [], sens), ['*://*.cdn.bubble.io/*', '*://cdn.bubble.io/*']);
});
