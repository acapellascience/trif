// Made by skill/build.js from helper/lib/psl.js (TRIF's own, as it is): don't edit here.
'use strict';
// Which part of a host name is one site: the Public Suffix List's answer (docs/SECURITY.md "What a site is").
// A public suffix is a name under which other people register names (com, co.uk, github.io): the site is the
// suffix and one more label (bbc.co.uk, tim.github.io), so two neighbours on a shared host are two sites.
// The list is helper/lib/psl-data.js (scripts/psl.js makes it, and says how its tree reads). Nothing here
// needs Node: the extension's copy (extension/psl.js) is this file as an ES module, made by scripts/psl.js,
// and the phone's bundle takes it as it is.

const { PSL } = require('./psl-data');

// Shared hosts the list doesn't have, where each name under them is someone else's: TRIF's own, kept by hand.
// (TRIF split the first five before it had the list; atlassian.net: each customer's Jira is a name under it.)
const OWN_SUFFIXES = ['atlassian.net', 'glitch.me', 'neocities.org', 'substack.com', 'tumblr.com', 'wordpress.com'];

let ROOT = null;
/** The list as a tree, read once: a node is {rule, exception, kids: Map(label → node) or null}. */
function tree() {
  if (ROOT) return ROOT;
  const root = { rule: false, exception: false, kids: new Map() };
  const stack = [root];
  let last = root;
  for (const m of PSL.matchAll(/[(),]|[^(),]+/g)) {
    const t = m[0];
    if (t === '(') stack.push(last);
    else if (t === ')') stack.pop();
    else if (t !== ',') {
      const exception = t[0] === '!';
      const rule = t[t.length - 1] !== '?';
      last = { rule, exception, kids: null };
      const parent = stack[stack.length - 1];
      (parent.kids || (parent.kids = new Map())).set(t.slice(exception ? 1 : 0, rule ? undefined : -1), last);
    }
  }
  for (const name of OWN_SUFFIXES) {
    let node = root;
    for (const l of name.split('.').reverse()) {
      if (!node.kids) node.kids = new Map();
      if (!node.kids.has(l)) node.kids.set(l, { rule: false, exception: false, kids: null });
      node = node.kids.get(l);
    }
    node.rule = true;
  }
  ROOT = root;
  return root;
}

const lower = (host) => String(host || '').toLowerCase();
/** A host name the list can say something about: not empty, an address, or a single label (localhost). */
const isName = (h) => !!h && h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') && !h.startsWith('[');

/**
 * How many of a name's labels are its public suffix, the list's way: the longest rule wins, a wildcard
 * stands for one label, an exception takes one label off; no rule at all: the last label (the list's own
 * default). `listed`: a rule of the list said so, not that default.
 */
function suffixLength(labels) {
  let node = tree();
  let n = 0;
  for (let depth = 1; depth <= labels.length && node.kids; depth++) {
    const next = node.kids.get(labels[labels.length - depth]);
    if (next && next.exception) return { n: depth - 1, listed: true };
    if (node.kids.has('*')) n = depth;
    if (!next) break;
    if (next.rule) n = depth;
    node = next;
  }
  return n ? { n, listed: true } : { n: 1, listed: false };
}

/**
 * The site a host name is in: its public suffix and one more label (www.news.bbc.co.uk → bbc.co.uk,
 * a.b.github.io → b.github.io). A name that is a public suffix itself (github.io) is its own site, and so is
 * anything that isn't a name with a dot (an address, localhost): as given.
 */
function siteOf(host) {
  const h = lower(host);
  if (!isName(h)) return h;
  const labels = h.split('.');
  const { n } = suffixLength(labels);
  return labels.length > n ? labels.slice(-(n + 1)).join('.') : h;
}

/** Whether a name is itself a public suffix the list (or TRIF) names: github.io, co.uk, foo.ck. */
function isSuffix(host) {
  const h = lower(host);
  if (!isName(h)) return false;
  const labels = h.split('.');
  const { n, listed } = suffixLength(labels);
  return listed && n === labels.length;
}

/** The tree's node for a name, each label there as itself (no wildcards), or null. */
function nodeAt(h) {
  let node = tree();
  for (const l of h.split('.').reverse()) {
    node = node.kids ? node.kids.get(l) : null;
    if (!node) return null;
  }
  return node;
}

/**
 * Whether the names under a site are the site's own (mail.example.com under example.com). Not under a
 * public suffix (the names under github.io are other people's), nor where the list has a wildcard right
 * under it (*.kawasaki.jp).
 */
function ownsSubdomains(site) {
  const s = lower(site);
  if (!isName(s)) return true;
  if (isSuffix(s)) return false;
  const node = nodeAt(s);
  return !(node && node.kids && node.kids.has('*'));
}

/**
 * The public suffixes inside a site, the topmost ones: the names under it that, with everything under
 * them, are other people's (my.salesforce.com under salesforce.com, s3.amazonaws.com under amazonaws.com).
 * None for most sites. (Where the list has a wildcard, *.compute.amazonaws.com, the name it hangs on is
 * given: that name's own page then counts as someone else's too, which it isn't, the careful way round.)
 */
function suffixesUnder(site) {
  const s = lower(site);
  const out = [];
  if (!isName(s)) return out;
  const top = nodeAt(s);
  const collect = (node, name) => {
    if (!node.kids) return;
    for (const [label, kid] of node.kids) {
      if (label === '*' || kid.exception) continue;
      const below = `${label}.${name}`;
      if (kid.rule || (kid.kids && kid.kids.has('*'))) out.push(below);
      else collect(kid, below);
    }
  };
  if (top) collect(top, s);
  return out.sort();
}

/**
 * Whether `host` is in `site`: the site itself, or a name under it with no public suffix between
 * (inbox.mail.google.com is in mail.google.com and in google.com; tim.github.io isn't in github.io, nor
 * acme.my.salesforce.com in salesforce.com). Names the list has no rule for (app.localhost) go by their
 * ending alone, as before TRIF had the list.
 */
function inSite(host, site) {
  const h = lower(host);
  const s = lower(site);
  if (!s || !h) return false;
  if (h === s) return true;
  if (!h.endsWith(`.${s}`)) return false;
  if (!isName(h)) return false; // (an address is only itself)
  const labels = h.split('.');
  const { n, listed } = suffixLength(labels);
  if (!listed) return true;
  const own = labels.length > n ? labels.slice(-(n + 1)).join('.') : h;
  return s === own || s.endsWith(`.${own}`);
}

/** Whether `*.base` (base and every name under it) stays inside `site`: base in it, and no public suffix under base. */
function wildInSite(base, site) {
  return inSite(base, site) && ownsSubdomains(base) && suffixesUnder(base).length === 0;
}

module.exports = { siteOf, isSuffix, inSite, ownsSubdomains, suffixesUnder, wildInSite, OWN_SUFFIXES };
