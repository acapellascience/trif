// Made by skill/build.js from helper/lib/rules.js (TRIF's own, as it is): don't edit here.
'use strict';
// Rules mods: mods that are data, not code (docs/SAFE-MODS.md, the "rules" tier). The file is an ordinary
// mod file whose header says `// @rules`, with a JSON object where the code would be:
//
//   // ==WebMod==
//   // @name   Hide promos
//   // @match  https://x.com/*
//   // @rules
//   // ==/WebMod==
//   {
//     "css": "[data-testid=sidebarColumn] { opacity: .6 }",
//     "hide": ["[data-testid=placementTracking]"],
//     "replace": [{ "in": "article", "find": "Grok", "with": "the robot" }],
//     "filter": [{ "items": "[data-testid=cellInnerDiv]", "hideIfText": "Promoted" }]
//   }
//
// The helper checks it here and sends, as the mod's code, TRIF's own fixed runtime (rulesRuntime, below)
// with the checked rules as data. Nothing the mod's author wrote runs as code, so a rules mod can't send,
// click, navigate or reach the page's code, whoever wrote it, and it never waits for the user's OK (held.js).
// Its strings only ever become: CSS that passed checkCss (nothing loads from anywhere but data:), selectors
// handed to querySelectorAll, text set as text, and regular expressions (capped, compiled here first).

const MAX = { css: 200000, list: 500, selector: 1000, find: 200, with: 2000, text: 500 };
const KEYS = new Set(['css', 'hide', 'replace', 'filter']);

class RulesError extends Error {}

/** The rules object in a rules mod's file: the JSON after the header (optionally in parentheses). */
function parseRules(code) {
  const text = String(code).replace(/^﻿/, '');
  const end = text.search(/^\s*\/\/\s*==\/WebMod==\s*$/m);
  let body = end === -1 ? text : text.slice(text.indexOf('\n', end) + 1);
  body = body.replace(/^\s*\/\/.*$/gm, '').trim().replace(/^\(([\s\S]*)\)\s*;?$/, '$1').trim();
  if (!body) throw new RulesError('a style mod needs a JSON object after its header');
  let spec;
  try { spec = JSON.parse(body); } catch (e) { throw new RulesError(`the rules aren't valid JSON: ${e.message}`); }
  return checkRules(spec);
}

/** Checks a rules object; returns it normalized, or throws with every problem found. */
function checkRules(spec) {
  const problems = [];
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new RulesError('the rules must be a JSON object');
  for (const k of Object.keys(spec)) if (!KEYS.has(k)) problems.push(`unknown rule "${k}" (style mods have ${[...KEYS].join(', ')})`);
  const out = { css: '', hide: [], replace: [], filter: [] };
  if (spec.css !== undefined) {
    if (typeof spec.css !== 'string' || spec.css.length > MAX.css) problems.push(`"css" must be text, at most ${MAX.css} characters`);
    else { const p = checkCss(spec.css); if (p) problems.push(`"css": ${p}`); else out.css = spec.css; }
  }
  const list = (key) => {
    const v = spec[key];
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > MAX.list) { problems.push(`"${key}" must be a list of at most ${MAX.list}`); return []; }
    return v;
  };
  for (const [i, sel] of list('hide').entries()) {
    const p = checkSelector(sel);
    if (p) problems.push(`"hide"[${i}]: ${p}`); else out.hide.push(sel);
  }
  for (const [i, r] of list('replace').entries()) {
    const at = `"replace"[${i}]`;
    if (!r || typeof r !== 'object') { problems.push(`${at} must be an object { in?, find, regex?, caseless?, with }`); continue; }
    for (const k of Object.keys(r)) if (!['in', 'find', 'regex', 'caseless', 'with'].includes(k)) problems.push(`${at}: unknown key "${k}"`);
    if (r.in !== undefined) { const p = checkSelector(r.in); if (p) problems.push(`${at}.in: ${p}`); }
    if (typeof r.find !== 'string' || !r.find || r.find.length > MAX.find) { problems.push(`${at}.find must be text, 1 to ${MAX.find} characters`); continue; }
    if (typeof r.with !== 'string' || r.with.length > MAX.with) { problems.push(`${at}.with must be text, at most ${MAX.with} characters`); continue; }
    if (r.regex) { const p = checkRegex(r.find); if (p) { problems.push(`${at}.find: ${p}`); continue; } }
    out.replace.push({ in: r.in || 'body', find: r.find, regex: !!r.regex, caseless: !!r.caseless, with: r.with });
  }
  for (const [i, f] of list('filter').entries()) {
    const at = `"filter"[${i}]`;
    if (!f || typeof f !== 'object') { problems.push(`${at} must be an object { items, hideIfText | hideIfRegex | hideIfHas }`); continue; }
    for (const k of Object.keys(f)) if (!['items', 'hideIfText', 'hideIfRegex', 'hideIfHas'].includes(k)) problems.push(`${at}: unknown key "${k}"`);
    const p = checkSelector(f.items);
    if (p) { problems.push(`${at}.items: ${p}`); continue; }
    const ways = ['hideIfText', 'hideIfRegex', 'hideIfHas'].filter((k) => f[k] !== undefined);
    if (ways.length !== 1) { problems.push(`${at} needs exactly one of hideIfText, hideIfRegex, hideIfHas`); continue; }
    if (f.hideIfText !== undefined && (typeof f.hideIfText !== 'string' || !f.hideIfText || f.hideIfText.length > MAX.text)) { problems.push(`${at}.hideIfText must be text, 1 to ${MAX.text} characters`); continue; }
    if (f.hideIfRegex !== undefined) { const q = typeof f.hideIfRegex === 'string' ? checkRegex(f.hideIfRegex) : 'must be text'; if (q) { problems.push(`${at}.hideIfRegex: ${q}`); continue; } }
    if (f.hideIfHas !== undefined) { const q = checkSelector(f.hideIfHas); if (q) { problems.push(`${at}.hideIfHas: ${q}`); continue; } }
    out.filter.push({ items: f.items, ...(f.hideIfText !== undefined ? { hideIfText: f.hideIfText } : {}), ...(f.hideIfRegex !== undefined ? { hideIfRegex: f.hideIfRegex } : {}), ...(f.hideIfHas !== undefined ? { hideIfHas: f.hideIfHas } : {}) });
  }
  if (problems.length) throw new RulesError(problems.join('; '));
  return out;
}

// Reads CSS as a browser reads it, as far as what loads goes (extension/sandbox.js cssScan is the same
// reading; tests/rules.test.js keeps the two in step). Three things a checker must read the browser's way, or
// text it takes for a string's or a comment's is live CSS to the browser, unseen by every check below:
//   - a quoted string ends at a line break, as CSS ends it (reading on to the next quote would swallow rules);
//   - an unquoted url(…) is one token, its text the address whatever is in it (a /* there starts no comment);
//   - a backslash outside a string is refused (an escape can spell a function's or rule's name: u\72l( is url().
// Returns {error}, or {flat, urls}: the text outside strings and comments (a string and a comment each a
// space, a url() as `url()`), and each url()'s address as written.
function cssScan(css) {
  css = String(css);
  let flat = '', tight = ''; // (tight: the same with comments as nothing at all, which is how CSS reads them between tokens)
  const urls = [];
  const WS = ' \t\n\r\f';
  const stringEnd = (i) => { // (i: the opening quote; the index after the closing one, or -1)
    const q = css[i];
    for (let j = i + 1; j < css.length; j++) {
      const c = css[j];
      if (c === '\\') { j++; continue; }
      if (c === '\n' || c === '\r' || c === '\f') return -1;
      if (c === q) return j + 1;
    }
    return -1;
  };
  for (let i = 0; i < css.length;) {
    const c = css[i];
    if (c === '"' || c === "'") { const e = stringEnd(i); if (e === -1) return { error: 'a quoted string that isn\'t closed on its line' }; flat += ' '; tight += ' '; i = e; continue; }
    if (c === '\\') return { error: 'a backslash escape outside a string' };
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); if (e === -1) return { error: 'an unclosed comment' }; flat += ' '; i = e + 2; continue; }
    if ((c === 'u' || c === 'U') && /^url\($/i.test(css.slice(i, i + 4))) {
      let j = i + 4, arg;
      while (j < css.length && WS.includes(css[j])) j++;
      if (css[j] === '"' || css[j] === "'") {
        const e = stringEnd(j);
        if (e === -1) return { error: 'a quoted string that isn\'t closed on its line' };
        arg = css.slice(j + 1, e - 1);
        if (arg.includes('\\')) return { error: 'a backslash escape in a url()' };
        j = e;
        while (j < css.length && WS.includes(css[j])) j++;
        if (css[j] !== ')') return { error: 'a url() that isn\'t closed after its address' };
      } else {
        const e = css.indexOf(')', j);
        if (e === -1) return { error: 'a url() that isn\'t closed' };
        arg = css.slice(j, e).replace(/[ \t\n\r\f]+$/, '');
        if (/["'()\\]|\/\*|[\s\u0000-\u001f\u007f]/.test(arg)) return { error: 'a url() whose address has a quote, a space, a bracket, a backslash or /* in it (put the address in quotes)' };
        j = e;
      }
      urls.push(arg);
      flat += 'url()'; tight += 'url()';
      i = j + 1;
      continue;
    }
    flat += c; tight += c;
    i++;
  }
  return { flat, tight, urls };
}

// Selectors that read what's typed in a field: the value attribute (React keeps it in step with what's typed,
// passwords too) and :autofill. Refused in style mods' selectors and CSS as in boxed mods' (sandbox.js
// READS_FIELDS): nothing a style mod has can carry the answer anywhere, and this keeps it that way.
const READS_FIELDS = /\[\s*(?:[\w*-]*\|)?value\b|:(?:-webkit-)?autofill\b/i;
// (asked of the text both ways cssScan gives it: a comment as a space, and as nothing, which is what it is to CSS
// between two tokens: `[/**/value` is `[value`, `:/**/autofill` is `:autofill`)
const readsFields = (r) => READS_FIELDS.test(r.flat) || READS_FIELDS.test(r.tight);

/**
 * CSS a rules mod may have: anything that changes how the page looks, but nothing that loads from an
 * address (which can carry what the page shows to another site): url() only with data:, and no @import,
 * image-set(), image(), cross-fade(), element(), src(), or the old script-running properties. null when fine.
 */
function checkCss(css) {
  const r = cssScan(css);
  if (r.error) return r.error === 'a backslash escape outside a string' ? 'a backslash escape outside a string (an escape can spell url( or @import)' : r.error;
  const text = r.flat.toLowerCase();
  if (/@import\b/.test(text)) return '@import loads from an address; put the CSS here instead';
  if (/(?:^|[^a-z-])(?:-webkit-)?(image-set|image|cross-fade|element|src)\s*\(/.test(text)) return 'image-set(), image(), cross-fade(), element() and src() can load from an address';
  // (behavior: the whole property's name, not the end of overscroll-behavior or scroll-behavior)
  if (/expression\s*\(|-moz-binding|(?<![\w-])(?:-ms-)?behavior\s*:/.test(text)) return 'that property runs code';
  // url(…): only data:
  for (const a of r.urls) if (!/^\s*data:/i.test(a)) return 'url() loads from an address: only data: is allowed in a style mod';
  if (readsFields(r)) return 'CSS can\'t select by the value attribute or :autofill (it would read what\'s typed in a field)';
  return null;
}

// A selector: it goes into querySelectorAll, and into generated CSS (`sel { display: none !important }`),
// so it may not close the rule or start another, and no escapes (as in checkCss).
function checkSelector(sel) {
  if (typeof sel !== 'string' || !sel.trim() || sel.length > MAX.selector) return `a selector must be text, 1 to ${MAX.selector} characters`;
  const r = cssScan(sel);
  if (r.error) return r.error;
  const bad = /[{};@]/.exec(r.flat);
  if (bad) return `"${bad[0]}" can't be in a selector here`;
  if (r.urls.length) return 'a selector has no url()';
  if (readsFields(r)) return 'a selector can\'t name the value attribute or :autofill (it would read what\'s typed in a field)';
  return null;
}

function checkRegex(src) {
  if (typeof src !== 'string' || !src || src.length > MAX.find) return `a pattern must be text, 1 to ${MAX.find} characters`;
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(src)) return 'nested repeats ((a+)+ and the like) can make a page hang';
  try { new RegExp(src, 'u'); } catch (e) { return `not a valid pattern: ${e.message}`; }
  return null;
}

/**
 * TRIF's own code for a rules mod: what runs in the page. It reads `spec` (checked by checkRules) and
 * only ever puts its strings into a style element (the CSS, and the hide selectors as CSS), into
 * querySelectorAll / matches, into regular expressions, and into text nodes' text.
 */
function rulesRuntime(spec, id) {
  const css = spec.css + (spec.hide.length ? `\n${spec.hide.join(',\n')} { display: none !important; }` : '');
  if (css.trim()) {
    const style = document.createElement('style');
    // (whose it is, for TRIF's clickjacking guard: extension/runtime.js clickGuard)
    if (id) style.setAttribute('data-trif-style', String(id));
    style.textContent = css;
    const put = () => (document.head || document.documentElement).append(style);
    if (document.documentElement) put(); else document.addEventListener('readystatechange', put, { once: true });
  }
  if (!spec.replace.length && !spec.filter.length) return;
  const MAX_TEXT = 20000; // (characters of one text node a pattern looks at)
  const replacers = spec.replace.map((r) => ({
    in: r.in, re: r.regex ? new RegExp(r.find, `gu${r.caseless ? 'i' : ''}`) : null,
    find: r.caseless ? r.find.toLowerCase() : r.find, caseless: r.caseless, with: r.with,
  }));
  const filters = spec.filter.map((f) => ({ ...f, re: f.hideIfRegex ? new RegExp(f.hideIfRegex, 'iu') : null, text: f.hideIfText ? f.hideIfText.toLowerCase() : null }));
  const done = new WeakMap(); // text node -> the text it had after every rule had replaced in it
  const replaceIn = (root) => {
    // (whether each text node met here is replaced in this time: once TRIF's rules have all been through a
    // node, it's left alone until its text changes. Asked once a pass and kept for every rule, then noted when
    // the last rule is done: noted after the first rule, it kept the rules after it from the node)
    const fresh = new Map();
    for (const r of replacers) {
      let scopes;
      try { scopes = root.matches && root.matches(r.in) ? [root] : [...(root.querySelectorAll ? root.querySelectorAll(r.in) : [])]; } catch { continue; }
      if (!scopes.length && root.closest) { try { if (root.closest(r.in)) scopes = [root]; } catch { /* bad selector */ } }
      for (const scope of scopes) {
        const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          let go = fresh.get(n);
          if (go === undefined) { go = done.get(n) !== n.data; fresh.set(n, go); }
          if (!go || n.data.length > MAX_TEXT) continue;
          const p = n.parentElement;
          // (never what the user is typing: an editor by what the browser says it is, not by how its attribute
          // is spelled: contenteditable="plaintext-only", "TRUE", and a page in design mode are editors too)
          if (p && (p.closest('script,style,textarea') || p.isContentEditable || document.designMode === 'on')) continue;
          let t = n.data;
          if (r.re) t = t.replace(r.re, () => r.with);
          else if (r.caseless) { let i, lower = t.toLowerCase(), out = '', from = 0; while ((i = lower.indexOf(r.find, from)) !== -1) { out += t.slice(from, i) + r.with; from = i + r.find.length; } t = out + t.slice(from); }
          else t = t.split(r.find).join(r.with);
          if (t !== n.data) n.data = t;
        }
      }
    }
    for (const [n, go] of fresh) if (go) done.set(n, n.data);
  };
  const filterIn = (root) => {
    for (const f of filters) {
      let items;
      try { items = [...(root.querySelectorAll ? root.querySelectorAll(f.items) : [])]; if (root.matches && root.matches(f.items)) items.push(root); if (root.closest) { const up = root.closest(f.items); if (up) items.push(up); } } catch { continue; }
      for (const el of items) {
        let hide = false;
        const text = (el.textContent || '').slice(0, MAX_TEXT);
        if (f.text) hide = text.toLowerCase().includes(f.text);
        else if (f.re) hide = f.re.test(text);
        else if (f.hideIfHas) { try { hide = !!el.querySelector(f.hideIfHas); } catch { /* bad selector */ } }
        if (hide) el.style.setProperty('display', 'none', 'important');
      }
    }
  };
  const pending = new Set();
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    const roots = [...pending];
    pending.clear();
    for (const r of roots) { if (!r.isConnected) continue; replaceIn(r); filterIn(r); }
  };
  const schedule = (n) => { pending.add(n); if (!scheduled) { scheduled = true; requestAnimationFrame(flush); } };
  const start = () => {
    schedule(document.body || document.documentElement);
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') { if (m.target.parentElement) schedule(m.target.parentElement); }
        else for (const n of m.addedNodes) schedule(n.nodeType === 1 ? n : n.parentElement || document.body);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
}

/** The code a rules mod runs: TRIF's runtime with the checked rules as data. */
function rulesCode(spec, id) {
  // (the id in a comment: only its plain characters, as a line break in it would end the comment)
  return `// TRIF rules mod ${JSON.stringify(String(id || '').replace(/[^\x20-\x7e]/g, '?'))}: TRIF's own code, the mod's rules as data (helper/lib/rules.js)\n` +
    `(${rulesRuntime.toString()})(${JSON.stringify(spec)}, ${JSON.stringify(String(id || ''))});\n`;
}

// (a selector list's own items: split at its commas, not those inside (), [] or quotes)
function topLevelList(list) {
  const out = [];
  let depth = 0, quote = '', from = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
    if (c === '\\') i++;
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (c === ',' && depth === 0) { out.push(list.slice(from, i)); from = i + 1; }
  }
  out.push(list.slice(from));
  return out;
}

/**
 * What a style mod looks for on the page (extension/modhealth.js: a mod whose selectors stop matching may be
 * broken): its hide and filter selectors, replace's `in`, and the selectors of its CSS rules; not the ones
 * every page has (html, body, :root, *). At most 40. A rule's selector list is split at its own commas only,
 * not those inside :is(), :not(), :has() or quotes: split there, `a:is(b, c):not([hidden]) d` became
 * `a:is(b`, which the browser closes for itself and finds whenever an `a` b is anywhere, hidden or not
 * (a single-page site's page kept in the page hidden: YouTube's Home grid on /watch), and a piece that's no
 * selector at all.
 */
function selectorsOf(rules) {
  const out = new Set();
  const add = (s) => { const t = String(s || '').trim(); if (t && t.length <= 300 && !/^(html|body|:root|\*)$/i.test(t)) out.add(t); };
  for (const s of rules.hide || []) add(s);
  for (const f of rules.filter || []) add(f.items);
  for (const r of rules.replace || []) if (r.in && r.in !== 'body') add(r.in);
  const css = String(rules.css || '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/(?:^|[{};])\s*([^{}@;]+)\{/g)) {
    for (const sel of topLevelList(m[1])) { const t = sel.trim(); if (t && !/^(from|to|\d+(\.\d+)?%)$/i.test(t)) add(t.replace(/::?(before|after|placeholder|selection|marker|first-line|first-letter|hover|focus|active|visited|focus-visible|focus-within)\b(\([^)]*\))?/gi, '') || t); }
  }
  return [...out].slice(0, 40);
}

/**
 * Whether a style mod only hides things (extension/modhealth.js: such a mod is flagged "may be broken" only
 * after a much longer absence, as what it hides is often shown only sometimes): a hide list, and CSS rules
 * (if any) that only set display: none, as the hide list does; no filter (it hides items by what's in them,
 * which are there whenever the page is), no replace, no other CSS. Not other ways to hide (visibility,
 * opacity, sizes): those rules restyle as often as they hide.
 */
function hidesOnly(rules) {
  if ((rules.filter || []).length || (rules.replace || []).length) return false;
  const css = String(rules.css || '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/@(?!media\b)/i.test(css)) return false;
  let blocks = 0;
  for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    blocks += 1;
    const decls = m[2].split(';').map((d) => d.trim()).filter(Boolean);
    if (/^\s*@/.test(m[1]) || !decls.length || !decls.every((d) => /^display\s*:\s*none\s*(!\s*important)?$/i.test(d))) return false;
  }
  return blocks > 0 || (rules.hide || []).length > 0;
}

module.exports = { selectorsOf, topLevelList, hidesOnly, parseRules, checkRules, checkCss, checkSelector, checkRegex, cssScan, rulesRuntime, rulesCode, RulesError };
