// Made by skill/build.js from helper/lib/scope.js (TRIF's own, as it is): don't edit here.
'use strict';
// Side-panel agent runs are limited to one site: the "scope", the registrable domain of the page the
// chat is about (en.wikipedia.org -> wikipedia.org). Page commands from a run may only touch tabs in
// the scope (enforced by the extension, see extension/lib.js `hostInScope`), and mods a run writes
// that match pages outside it are held until the user approves them (host.js). See docs/PROTOCOL.md
// "Run scope".

// What "the registrable domain" is comes from the Public Suffix List (psl.js: bbc.co.uk under co.uk, and
// tim.github.io under github.io, where every name is someone else's): the extension's copy is the same list.
const psl = require('./psl');

// Phone mods (the phone view, extension/phone.js; docs/MOBILE-EDIT.md "Phone mods, a sandbox of their own") live in
// a site's phone twin, the folder sites/phone~<site>/: a site of its own for runs, holds and lists (a desktop run
// on x.com can't write sites/phone~x.com/, nor a phone run sites/x.com/, which it reads), for the same pages.
const PHONE_PREFIX = 'phone~';
const isPhoneSite = (s) => String(s || '').startsWith(PHONE_PREFIX);
const phoneBase = (s) => (isPhoneSite(s) ? String(s).slice(PHONE_PREFIX.length) : String(s || ''));

function cleanHost(host) {
  return String(host || '').trim().toLowerCase().replace(/\.$/, '').replace(/:\d+$/, '');
}

/** The scope for a host or site name: "www.news.bbc.co.uk" -> "bbc.co.uk", "x.com" -> "x.com". */
function scopeFor(host) {
  if (isPhoneSite(cleanHost(host))) return PHONE_PREFIX + scopeFor(phoneBase(cleanHost(host)));
  const h = cleanHost(host).replace(/^www\./, '');
  if (!h || !h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return h;
  return psl.siteOf(h);
}

/** Whether `host` is `scope` or a name under it, by the names alone ("api.x.com" under "x.com"; "bbc.co.uk" under "co.uk" too). */
function hostInScope(host, scope) {
  scope = phoneBase(scope); // (a phone twin's pages are its site's)
  const h = cleanHost(host);
  return !!scope && (h === scope || h.endsWith('.' + scope));
}

/**
 * Whether `host` is in the site `site`: under it with no public suffix between (psl.js inSite). tim.github.io
 * isn't in github.io, nor a bucket under s3.amazonaws.com in amazonaws.com: those are sites of their own.
 */
function inSite(host, site) {
  return psl.inSite(cleanHost(host), phoneBase(cleanHost(site)));
}

// Whether a Chrome match pattern only matches pages in `scope` (no <all_urls>, any-host patterns, file://…).
function patternInScope(pattern, scope) {
  const m = /^(\*|https?):\/\/([^/]*)\//i.exec(String(pattern || '').trim());
  if (!m) return false;
  let host = cleanHost(m[2].replace(/:(\*|\d+)$/, ''));
  const wild = host.startsWith('*.');
  if (wild) host = host.slice(2);
  if (!host || host.includes('*')) return false;
  // (`*.github.io`, or `*.amazonaws.com` with every bucket under s3.amazonaws.com: it reaches other people's sites)
  const site = phoneBase(cleanHost(scope));
  return wild ? psl.wildInSite(host, site) : psl.inSite(host, site);
}

// A sensitive host under a registrable domain (mail.google.com) is a site of its own (extension/lib.js
// "sensitive sites"): the extension sends a run the host as its scope, and the sites of their own it knows
// of (`splits`), so the run's folder is sites/mail.google.com/ and sites/google.com/ is another site's, and
// the other way round.

const cleanSite = (h) => cleanHost(h).replace(/^www\./, '');
const SITE_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** A list of sites of their own from a message: clean host names, each under a longer registrable domain. */
function cleanSplits(list) {
  return [...new Set((Array.isArray(list) ? list : []).map((x) => cleanSite(x)).filter((x) => SITE_RE.test(x) && scopeFor(x) !== x && x.endsWith(`.${scopeFor(x)}`)))].slice(0, 500).sort();
}

/** The site `host` is in: the longest of `splits` it's in, else its registrable domain. */
function scopeOf(host, splits = []) {
  if (isPhoneSite(cleanSite(host))) return PHONE_PREFIX + scopeOf(phoneBase(cleanSite(host)), splits);
  const h = cleanSite(host);
  let best = null;
  for (const s of splits || []) if (inSite(h, s) && (!best || s.length > best.length)) best = s;
  return best || scopeFor(h);
}

/**
 * A run's scope: the one the extension sent when it's the site itself or a part of it under the same
 * registrable domain (mail.google.com for inbox.mail.google.com), else the site's registrable domain.
 */
function runScope(site, asked) {
  // (a run from the phone view: the phone twin of the scope it would have)
  if (isPhoneSite(cleanSite(asked))) return PHONE_PREFIX + runScope(phoneBase(cleanSite(site)), phoneBase(cleanSite(asked)));
  const s = cleanSite(site);
  const a = cleanSite(asked);
  if (a && SITE_RE.test(a) && hostInScope(s, a) && scopeFor(a) === scopeFor(s) && (a === scopeFor(s) || a.endsWith(`.${scopeFor(s)}`))) return a;
  return scopeFor(s);
}

/** The mod's @match patterns that reach outside `scope` (empty: the mod stays inside it). */
function outOfScope(mod, scope) {
  const matches = Array.isArray(mod && mod.matches) ? mod.matches : [];
  return matches.filter((p) => !patternInScope(p, scope));
}

module.exports = { scopeFor, hostInScope, inSite, patternInScope, outOfScope, scopeOf, runScope, cleanSplits, PHONE_PREFIX, isPhoneSite, phoneBase };
