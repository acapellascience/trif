'use strict';
// helper/lib/powers.js, the walks that ask where a bracket or an expression ends, answered from one pass over the
// tokens. Two things are held here: the time grows with the code's size and no faster, and each answer is a plain
// walk's, token for token. The plain walks are below (only punctuation counts as a bracket, a template's ${ } with
// it: tests/powers.test.js has the cases).
const test = require('node:test');
const assert = require('node:assert');
const { powersOf, tokenize, walks, assignFact, exprHasUrl, htmlIsSafe, forTests } = require('../helper/lib/powers');
const { literalValue, LOAD_PROPS } = forTests;

// ---- the walks as they were ---------------------------------------------------------------------------------

function closeWas(toks, k) {
  let depth = 0, j = k;
  for (; j < toks.length; j++) {
    if (toks[j].t === 'p' && (toks[j].v === '[' || toks[j].v === '(' || toks[j].v === '{' || toks[j].v === '${')) depth++;
    if (toks[j].t === 'p' && (toks[j].v === ']' || toks[j].v === ')' || toks[j].v === '}' || toks[j].v === '}$')) { depth--; if (!depth) break; }
  }
  return j;
}
function assignWas(ts, k) {
  let depth = 0;
  for (let j = k + 1; j < ts.length; j++) {
    const x = ts[j];
    if (depth === 2 && x.t === 'p' && x.v === '[' && (ts[j - 1]?.v === '{' || ts[j - 1]?.v === ',')) return ['loads', 'Object.assign with a property name worked out at run time'];
    if (x.t === 'p' && ['(', '[', '{', '${'].includes(x.v)) depth++;
    if (x.t === 'p' && [')', ']', '}', '}$'].includes(x.v)) { depth--; if (!depth) break; }
    if (depth === 2 && ts[j - 1]?.v !== '.' && (x.t === 'id' || x.t === 'str') && ts[j + 1]?.v === ':' && (ts[j - 1]?.v === '{' || ts[j - 1]?.v === ',')) {
      if (LOAD_PROPS.has(x.v) && !literalValue(ts, j + 2)) return ['loads', `Object.assign with ${x.v}`];
      if (/^(innerHTML|outerHTML|srcdoc)$/.test(x.v) || /^on[a-z]+$/.test(x.v) && x.v !== 'once') return ['hidden', `Object.assign with ${x.v}`];
    }
  }
  return null;
}
function commaWas(ts, from) {
  let j = from, depth = 0;
  for (; j < ts.length; j++) {
    const t = ts[j];
    if (t.t === 'p' && ['(', '[', '{', '${'].includes(t.v)) depth++;
    if (t.t === 'p' && [')', ']', '}', '}$'].includes(t.v)) { if (!depth) return ts.length; depth--; } // (the call's own closer: no comma)
    if (!depth && t.t === 'p' && t.v === ',') break;
  }
  return j;
}
function exprHasUrlWas(ts, k) {
  let depth = 0;
  for (let j = k; j < ts.length; j++) {
    const t = ts[j];
    if (t.t === 'p' && ['(', '[', '{', '${'].includes(t.v)) depth++;
    if (t.t === 'p' && [')', ']', '}', '}$'].includes(t.v)) { if (!depth) return false; depth--; }
    if (!depth && t.t === 'p' && (t.v === ';' || t.v === ',')) return false;
    if ((t.t === 'str' || t.t === 'tpl') && /url\(|image-set\(|@import/i.test(t.v)) return true;
  }
  return false;
}
function htmlIsSafeWas(ts, k) {
  let depth = 0;
  for (let j = k; j < ts.length; j++) {
    const t = ts[j];
    if (t.t === 'p' && ['(', '[', '{', '${'].includes(t.v)) depth++;
    if (t.t === 'p' && [')', ']', '}', '}$'].includes(t.v)) { if (!depth) return true; depth--; }
    if (!depth && t.t === 'p' && (t.v === ';' || t.v === ',')) return true;
    if (t.t === 'tpl' && t.interp) {
      const pieces = t.v.split('\u0000');
      for (let p = 0; p < pieces.length - 1; p++) {
        const before = pieces.slice(0, p + 1).join('');
        const lastOpen = before.lastIndexOf('<'), lastClose = before.lastIndexOf('>');
        if (lastOpen > lastClose) return false;
      }
    }
    if (t.t === 'p' && t.v === '+') {
      const s = ts[j - 1];
      if (s && (s.t === 'str' || s.t === 'tpl')) {
        const lastOpen = s.v.lastIndexOf('<'), lastClose = s.v.lastIndexOf('>');
        if (lastOpen > lastClose) return false;
      }
    }
  }
  return true;
}

// ---- code shaped like what the walks read, with noise (brackets that don't close, walks that run past their end) ----

function make(seed) {
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const STR = ["'src'", "'href'", "'('", "')'", "'['", "']'", "','", "';'", "'{'", "'}'", "'<img src='", "'<b>'", "'</b>'", "'url(x)'", "'url('", "'onclick'", "'fe'", "'tch'", "'style'", "'innerHTML'", "'https://evil.example/x'", "'xlink:href'", "'a'", '`a`', '`url(x)`', '`<p>`'];
  const TPL = ['`<a ${X}>`', '`<b>${X}</b>`', '`${X,X}`', '`${X}, ${X}`', '`url(${X})`', '`${"s"}rc`', '`<i ${X}>${[X]}</i>${(X)}`', '`<a href=${X}>`', '`//h.example/${X}`', '`>${X}<${X}`'];
  const NAME = ['a', 'x', 'el', 'k', 'window', 'document', 'u', 'null', 'undefined', '1', '0'];
  const PROP = ['src', 'href', 'onclick', 'innerHTML', 'a', "'src'", "'onload'", 'srcdoc', 'once', 'poster', "'b'"];
  const list = (d) => Array.from({ length: Math.floor(rnd() * 4) }, () => expr(d)).join(', ');
  const props = (d) => Array.from({ length: Math.floor(rnd() * 4) }, () => (rnd() < 0.15 ? `[${expr(d)}]: ${expr(d)}` : `${pick(PROP)}: ${expr(d)}`)).join(', ');
  function expr(d) {
    const r = rnd();
    if (d > 4 || r < 0.22) return pick(NAME);
    if (r < 0.36) return pick(STR);
    if (r < 0.44) return pick(TPL).replace(/X/g, () => expr(d + 1));
    if (r < 0.52) return `${expr(d + 1)} + ${expr(d + 1)}`;
    if (r < 0.58) return `(${expr(d + 1)})`;
    if (r < 0.63) return `[${list(d + 1)}]`;
    if (r < 0.68) return `{ ${props(d + 1)} }`;
    if (r < 0.73) return `${pick(NAME)}[${expr(d + 1)}]${pick(['', '', `(${list(d + 1)})`, ` = ${expr(d + 1)}`])}`;
    if (r < 0.78) return `f(${list(d + 1)})`;
    if (r < 0.80) return `${expr(d + 1)}, ${expr(d + 1)}`;
    return stmt(d + 1, true);
  }
  function stmt(d, inner) {
    const r = rnd();
    const one =
      r < 0.14 ? `Object.assign(${expr(d + 1)}, { ${props(d + 1)} }${rnd() < 0.3 ? `, ${expr(d + 1)}` : ''})` :
      r < 0.24 ? `el.setAttributeNS(${list(d + 1)})` :
      r < 0.32 ? `el.setAttribute(${list(d + 1)})` :
      r < 0.46 ? `el.${pick(['innerHTML', 'outerHTML'])} = ${expr(d + 1)}` :
      r < 0.52 ? `el.insertAdjacentHTML(${pick(STR)}, ${expr(d + 1)})` :
      r < 0.64 ? `el.style.${pick(['cssText', 'background', 'backgroundImage', 'content', 'cursor'])} = ${expr(d + 1)}` :
      r < 0.70 ? `el.style.setProperty(${list(d + 1)})` :
      r < 0.80 ? `${pick(['x', 'window', 'el', 'f()', 'a[0]'])}[${expr(d + 1)}]${pick(['', `(${list(d + 1)})`, ` = ${expr(d + 1)}`])}` :
      r < 0.86 ? `el.${pick(['src', 'href', 'poster'])} = ${expr(d + 1)}` :
      r < 0.90 ? `document.write(${expr(d + 1)})` :
      `${pick(NAME)} = ${expr(d + 1)}`;
    return inner ? one : one + pick([';', ';', ';\n', '\n', ',', '']);
  }
  let code = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => stmt(0)).join(' ');
  const NOISE = ['(', ')', '[', ']', '{', '}', ',', ';', "'('", "')'", "','", '+', '=', '.', ':'];
  if (rnd() < 0.5) for (let n = Math.floor(rnd() * 4); n > 0; n--) {
    const at = Math.floor(rnd() * (code.length + 1));
    code = rnd() < 0.5 ? `${code.slice(0, at)} ${pick(NOISE)} ${code.slice(at)}` : code.slice(0, at) + code.slice(at + 1 + Math.floor(rnd() * 3));
  }
  return code;
}

test('each walk answers as the walk it replaced did, at every token of 4,000 generated pieces of code', () => {
  let read = 0;
  const asked = { close: 0, assign: 0, comma: 0, url: 0, html: 0 }, yes = { assign: 0, url: 0, unsafe: 0 };
  for (let seed = 1; seed <= 4000; seed++) {
    const code = make(seed * 7919);
    let ts;
    try { ts = tokenize(code); } catch { continue; }
    read++;
    const w = walks(ts);
    for (let k = 0; k <= ts.length; k++) {
      const t = ts[k], nx = ts[k + 1];
      if (t && t.t === 'p' && t.v === '[') { asked.close++; assert.strictEqual(w.code.under[k + 1], closeWas(ts, k), `the ] of the [ at token ${k} of: ${code}`); }
      if (nx && nx.t === 'p' && nx.v === '(') {
        asked.assign++;
        const now = assignFact(ts, k);
        if (now) yes.assign++;
        assert.deepStrictEqual(now, assignWas(ts, k), `Object.assign at token ${k} of: ${code}`);
      }
      asked.comma++; assert.strictEqual(w.comma(k), commaWas(ts, k), `the first , from token ${k} of: ${code}`);
      asked.url++; const u = exprHasUrl(ts, k); if (u) yes.url++; assert.strictEqual(u, exprHasUrlWas(ts, k), `url( in the expression at token ${k} of: ${code}`);
      asked.html++; const h = htmlIsSafe(ts, k); if (!h) yes.unsafe++; assert.strictEqual(h, htmlIsSafeWas(ts, k), `the HTML at token ${k} of: ${code}`);
    }
  }
  // (the cases reach what they're for)
  assert.ok(read > 3000 && asked.close > 5000 && yes.assign > 500 && yes.url > 5000 && yes.unsafe > 5000, JSON.stringify({ read, asked, yes }));
});

// One piece of code repeated: read at two sizes, the time may grow as the size does (4 times) and a good deal for
// the machine's noise, never as its square (16 times). In the old walks each of these did.
const SHAPES = {
  'x.setAttributeNS(); again and again': (n) => 'x.setAttributeNS();\n'.repeat(n),
  'a[a[a[…]]] nested': (n) => `a${'[a'.repeat(n)}${']'.repeat(n)};\n`,
  'Object.assign(a, Object.assign(a, …)) nested': (n) => `${'Object.assign(a,'.repeat(n)}b${')'.repeat(n)};\n`,
  'a.cssText = a.cssText = … with no ;': (n) => `${'a.cssText='.repeat(n)}x\n`,
  'a.innerHTML = a.innerHTML = … with no ;': (n) => `${'a.innerHTML='.repeat(n)}x\n`,
  'many strings, many x[k]()': (n) => Array.from({ length: n }, (_, i) => `q("s${i}");x[k]();`).join('\n'),
  'a template with many ${} given to innerHTML': (n) => `a.innerHTML=\`${'${a}<'.repeat(n)}\`;\n`,
};
for (const [name, shape] of Object.entries(SHAPES)) {
  test(`the reader's time grows with the code, not its square: ${name}`, () => {
    const time = (n) => { const code = shape(n); const t0 = process.hrtime.bigint(); powersOf(code, { sites: ['a.example'] }); return Number(process.hrtime.bigint() - t0) / 1e6; };
    time(4000); // (warm)
    // (five of each, taken in turns so a busy moment of the machine falls on both sizes, and the middle one of each
    // compared: one slow look, a collection or a recompile, doesn't decide it (CI 12-04: 3.5 ms against 40.4 ms, the
    // lesser of two, for a reader that's 4,000 to 16,000 in about 2 times here), and the square's 16 times still fails)
    const smalls = [], bigs = [];
    for (let i = 0; i < 5; i++) { smalls.push(time(4000)); bigs.push(time(16000)); }
    const middle = (a) => [...a].sort((x, y) => x - y)[2];
    const small = middle(smalls), big = middle(bigs);
    assert.ok(big < 3000, `16,000 pieces took ${big.toFixed(0)} ms`);
    assert.ok(big < Math.max(small, 2) * 10, `4,000 pieces ${small.toFixed(1)} ms, 16,000 pieces ${big.toFixed(1)} ms`);
  });
}
