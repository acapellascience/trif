'use strict';
// What the box holds to: links a mod changed, form controls, clicks, typed text, write-drafts, click words,
// site-storage names, box runs and preventDefault. TRIF's own decisions only, in the fake-DOM harness (tests/sandbox-harness.js): what a browser does with them is e2e's.

const test = require('node:test');
const assert = require('node:assert');
const { sandboxPage } = require('./sandbox-harness');

const URL0 = 'https://x.com/home';
const logsOf = (p, id) => p.G.__trifSandbox.logs.filter((l) => l.mod === id).map((l) => [...l.args].join(' '));
// (a link as a browser has it: `href` the whole address, and in the document's links)
const asLink = (p, el) => { Object.defineProperty(el, 'href', { get() { return new URL(this.attrs.href, URL0).href; } }); p.doc.links.push(el); return el; };
// (a mod's lines: `t(what, fn)` logs "what: allowed", or "what: <the refusal>")
const T = 'const t = (what, fn) => { try { fn(); trif.log(what + ": allowed"); } catch (e) { trif.log(what + ": " + e.message); } };\n';

// A page link whose href a boxed mod set is the mod's, for as long as it has what the mod wrote: what it says
// isn't "a link the page has" for write-drafts, signal, storage or go-to.
test('an address a boxed mod planted on a page link isn\'t one the page has (write-drafts, signal, storage, go-to)', async () => {
  const p = await sandboxPage({ url: URL0, body: [{ tag: 'a', attrs: { id: 'l', href: '/about' } }, { tag: 'a', attrs: { id: 'm', href: '/terms' } }, { tag: 'textarea', attrs: { id: 't' } }] });
  const l = asLink(p, p.el('l')), ta = p.el('t');
  asLink(p, p.el('m'));
  ta.value = 'hello';
  p.G.HTMLTextAreaElement = { prototype: Object.defineProperty({}, 'value', { set(v) { this.written = v; }, get() { return ''; }, configurable: true }) };
  let went = null; p.G.location.assign = (u) => { went = u; };
  let signalled = 0; p.doc.addEventListener('trif:page-event', () => { signalled++; });
  p.run('x.com/planter', `${T}
    const ta = page.find('#t'), l = page.find('#l');
    l.setAttr('href', '#https://evil.example/x?d=abc');
    t('draft', () => ta.setValue('see https://evil.example/x?d=abc'));
    t('signal', () => trif.signal('ping', { to: 'https://evil.example/x?d=abc' }));
    t('storage', () => trif.storage('local').set('note', 'https://evil.example/x?d=abc'));
    l.setAttr('href', '#/settings/delete?d=abc');
    t('goTo', () => trif.goTo('#/settings/delete?d=abc'));
    t('same again', () => l.setAttr('href', '#/settings/delete?d=abc'));
    t('a page link still counts', () => ta.setValue('see https://x.com/terms'));
    t('goTo a page link', () => trif.goTo('/terms'));`, { powers: ['write-drafts', 'go-to', 'page-events', 'site-storage'], args: { 'go-to': ['/nowhere'], 'page-events': ['ping'], 'site-storage': ['local:note'] } });
  await new Promise((r) => setTimeout(r, 50));
  const out = logsOf(p, 'x.com/planter');
  assert.match(out[0], /^draft: .*looks like an address that isn't in what the user typed here or in a link on the page/, out[0]);
  assert.match(out[1], /^signal: .*looks like an address/, out[1]);
  assert.match(out[2], /^storage: .*looks like an address/, out[2]);
  assert.match(out[3], /^goTo: .*isn't one of the header's pages/, out[3]);
  assert.equal(signalled, 0);
  assert.equal(p.G.localStorage.getItem('note'), null);
  // (what still works: setting the link again to what it has, and the addresses of the links the page gave)
  assert.equal(out[4], 'same again: allowed');
  assert.equal(out[5], 'a page link still counts: allowed');
  assert.equal(ta.written, 'see https://x.com/terms');
  assert.equal(out[6], 'goTo a page link: allowed');
  assert.equal(went, 'https://x.com/terms');
});

test('a link a mod re-pointed takes its own address again; one the page writes anew is the page\'s again', async () => {
  const p = await sandboxPage({ url: URL0, body: [{ tag: 'a', attrs: { id: 'l', href: '/about' } }, { tag: 'a', attrs: { id: 'm', href: '/terms' } }] });
  const l = asLink(p, p.el('l'));
  asLink(p, p.el('m'));
  let went = null; p.G.location.assign = (u) => { went = u; };
  const grant = { powers: ['go-to'], args: { 'go-to': ['/nowhere'] } };
  p.run('x.com/tidy', `${T}
    const l = page.find('#l');
    t('to another link', () => l.setAttr('href', '/terms'));
    t('goTo, the page link there', () => trif.goTo('/terms'));`, grant);
  await p.tick();
  assert.deepEqual(logsOf(p, 'x.com/tidy'), ['to another link: allowed', 'goTo, the page link there: allowed']);
  assert.equal(went, 'https://x.com/terms');
  // (the page's own link to /terms goes: the mod's doesn't stand in for it, but takes the same address again)
  p.doc.links.splice(p.doc.links.indexOf(p.el('m')), 1);
  went = null;
  p.run('x.com/tidy', `${T}
    t('the same on a later pass', () => page.find('#l').setAttr('href', '/terms'));
    t('goTo, the page link gone', () => trif.goTo('/terms'));`, grant);
  await p.tick();
  assert.equal(logsOf(p, 'x.com/tidy')[2], 'the same on a later pass: allowed');
  assert.match(logsOf(p, 'x.com/tidy')[3], /^goTo, the page link gone: .*isn't one of the header's pages/);
  assert.equal(went, null);
  // (the page writes the link itself: the page's again)
  l.setAttribute('href', '/help');
  p.run('x.com/tidy', `${T} t('goTo the new address', () => trif.goTo('/help'));`, grant);
  await p.tick();
  assert.equal(logsOf(p, 'x.com/tidy')[4], 'goTo the new address: allowed');
  assert.equal(went, 'https://x.com/help');
  // (set to the very text it has, it stays the page's; the same address written another way is the mod's writing:
  // `help` for /help is another address once the page's own address moves)
  went = null;
  p.run('x.com/tidy', `${T}
    page.find('#l').setAttr('href', '/help');
    t('goTo, the text unchanged', () => trif.goTo('/help'));
    page.find('#l').setAttr('href', 'help');
    t('goTo, written another way', () => trif.goTo('/help'));`, grant);
  await p.tick();
  assert.equal(logsOf(p, 'x.com/tidy')[5], 'goTo, the text unchanged: allowed');
  assert.match(logsOf(p, 'x.com/tidy')[6], /^goTo, written another way: .*isn't one of the header's pages/);
});

// A mod's own <option> never goes into the page's <select> or <datalist> (with `controls` or without), and nothing
// of the mod's goes into a page <option>, whose text is what the form sends.
test('a mod\'s own option doesn\'t go into the page\'s select or datalist, and nothing into the page\'s option', async () => {
  const p = await sandboxPage({ body: [{ tag: 'form', attrs: { id: 'f' } }, { tag: 'select', attrs: { id: 's', name: 'visibility' } }, { tag: 'option', attrs: { id: 'o' } },
    { tag: 'optgroup', attrs: { id: 'g' } }, { tag: 'datalist', attrs: { id: 'd' } }, { tag: 'select', attrs: { id: 'loose' } }, { tag: 'div', attrs: { id: 'box' } }] });
  p.el('f').append(p.el('s')); p.el('s').append(p.el('o')); p.el('s').append(p.el('g')); p.el('s').form = p.el('f');
  // (what the fake element lacks: contains, parentNode, before)
  const E = p.G.Element.prototype;
  E.contains = function (n) { for (let a = n; a; a = a.parentElement) if (a === this) return true; return false; };
  Object.defineProperty(E, 'parentNode', { get() { return this.parentElement; } });
  E.before = function (...kids) { const sibs = this.parentElement.children; for (const c of kids) { if (c.parentElement) c.parentElement.children.splice(c.parentElement.children.indexOf(c), 1); c.parentElement = this.parentElement; sibs.splice(sibs.indexOf(this), 0, c); } };
  p.run('x.com/chooser', `${T}
    const opt = (v) => { const o = page.create('option'); o.setAttr('value', v); o.setAttr('selected', ''); o.setText('Only me'); return o; };
    t('into the page select', () => page.find('#s').append(opt('public')));
    t('into its optgroup', () => page.find('#g').append(opt('public')));
    t('before the page option', () => page.find('#o').before(opt('public')));
    t('into a select outside a form', () => page.find('#loose').append(opt('public')));
    t('into the page datalist', () => page.find('#d').append(opt('public')));
    const wrapped = page.create('div'); wrapped.append(opt('public'));
    t('inside a div, into the page select', () => page.find('#s').append(wrapped));
    const sp = page.create('span'); sp.setText(' and everyone');
    t('a span into the page option', () => page.find('#o').append(sp));
    t('text into the page option', () => page.find('#o').append(' and everyone'));
    // (the mod's own select, with its own options, anywhere outside a form: as before)
    const mine = page.create('select'), a = opt('a'), b = opt('b');
    t('own options into own select', () => { mine.append(a); mine.append(b); });
    t('own select onto the page', () => page.find('#box').append(mine));
    t('one more option, the select on the page', () => mine.append(opt('c')));
    t('an own option moved within its select', () => a.before(b));
    t('an own option out of its select into the page one', () => page.find('#s').append(a));`, { powers: ['controls'] });
  await p.tick();
  const out = logsOf(p, 'x.com/chooser');
  for (const i of [0, 1, 2, 3, 5, 12]) assert.match(out[i], /: TRIF sandbox: an <option> a mod makes can't go inside the page's own <select>/, out[i]);
  assert.match(out[4], /: TRIF sandbox: an <option> a mod makes can't go inside the page's own <datalist>/, out[4]);
  assert.match(out[6], /: TRIF sandbox: nothing goes inside the page's own <option>/, out[6]);
  assert.match(out[7], /can't be written into <option>/, out[7]);
  for (const i of [8, 9, 10, 11]) assert.match(out[i], /: allowed$/, out[i]);
  assert.deepEqual(p.el('s').children.map((c) => c.id), ['o', 'g']); // (the page's select as it was)
  assert.deepEqual([p.el('g').children.length, p.el('o').children.length, p.el('d').children.length, p.el('loose').children.length], [0, 0, 0, 0]);
  const mine = p.el('box').children[0];
  assert.equal(mine.localName, 'select');
  assert.ok(mine.children.length >= 3 && mine.children.every((c) => c.localName === 'option'));
});

// click() holds for where the click lands, not only for the header's selector and words: the page's own thing,
// where the page put it, with the address the page gave it.
test('click() is for the page\'s own things where the page put them: not one a boxed mod moved or re-pointed', async () => {
  const ids = ['more', 'more2', 'more3', 'more4'];
  const p = await sandboxPage({ url: URL0, body: [...ids.map((id) => ({ tag: 'span', attrs: { id } })), { tag: 'div', attrs: { id: 'panel' } }, { tag: 'label', attrs: { id: 'lab' } },
    { tag: 'a', attrs: { id: 'del', href: '/account/delete' } }, { tag: 'a', attrs: { id: 'lnk', href: '/more' } }, { tag: 'a', attrs: { id: 'lnk2', href: '/more' } }] });
  const el = Object.fromEntries([...ids, 'panel', 'lab', 'del', 'lnk', 'lnk2'].map((id) => [id, p.el(id)]));
  for (const id of [...ids, 'lnk', 'lnk2']) Object.defineProperty(el[id], 'textContent', { value: 'Show more' });
  el.lab.control = { localName: 'input', getAttribute: () => 'checkbox' };
  for (const id of ['del', 'lnk', 'lnk2']) asLink(p, el[id]);
  // (what the fake element lacks: a[href] in a selector; and a node taken off the page isn't connected, as in a browser)
  const E = p.G.Element.prototype, matches = E.matches;
  E.matches = function (sel) { return matches.call(this, sel) || (/(^|,\s*)a\[href\]/.test(sel) && this.localName === 'a' && 'href' in this.attrs); };
  E.remove = function () { const sibs = this.parentElement.children; sibs.splice(sibs.indexOf(this), 1); this.parentElement = null; };
  Object.defineProperty(E, 'isConnected', { get() { for (let a = this; a; a = a.parentElement) if (a === p.doc.documentElement) return true; return false; } });
  el.more4.remove(); el.panel.append(el.more4); // (the page's own: a "Show more" inside its panel)
  p.run('x.com/clicker', `${T}
    const lab = page.find('#lab');
    t('where the page put it', () => page.find('#more3').click());
    lab.append(page.find('#more'));
    t('moved into a label', () => page.find('#more').click());
    const m2 = page.find('#more2'); m2.remove(); lab.append(m2);
    t('taken off the page, then put in the label', () => m2.click());
    lab.append(page.find('#panel'));
    t('inside something moved', () => page.find('#more4').click());
    page.find('#lnk').setAttr('href', '/account/delete');
    t('a link re-pointed', () => page.find('#lnk').click());
    t('a link as the page has it', () => page.find('#lnk2').click());`, { powers: ['click'], args: { click: ['"Show more": span', '"Show more": a'] } });
  await p.tick();
  const out = logsOf(p, 'x.com/clicker');
  assert.equal(out[0], 'where the page put it: allowed');
  for (const i of [1, 2, 3]) assert.match(out[i], /: TRIF sandbox: a click on something a boxed mod moved/, out[i]);
  assert.match(out[4], /: TRIF sandbox: a click on a link whose address a boxed mod set isn't offered/, out[4]);
  assert.equal(out[5], 'a link as the page has it: allowed');
  assert.deepEqual(['more3', 'more', 'more2', 'more4', 'lnk', 'lnk2'].map((id) => el[id].clicks), [1, 0, 0, 0, 0, 1]);
});

test('click() on an element a boxed mod made is refused, wherever it is', async () => {
  const p = await sandboxPage({ url: URL0, body: [{ tag: 'label', attrs: { id: 'lab' } }] });
  p.run('x.com/clicker', `${T}
    const own = page.create('span'); page.find('#lab').append(own);
    t('its own, in the page label', () => own.click());`, { powers: ['click'], args: { click: ['more: span'] } });
  await p.tick();
  assert.match(logsOf(p, 'x.com/clicker')[0], /: TRIF sandbox: a click on an element a boxed mod made isn't offered/);
  assert.equal(p.el('lab').children[0].clicks, 0);
});

// (text in the fake page: each element's own text nodes (`texts`) before its children's; textContent, a text
// walker, and innerText as a browser gives it: of an element it draws (`rects`), the text it draws, which never
// has a textarea's own text; of one it doesn't draw, its textContent)
const withText = (p) => {
  const E = p.G.Element.prototype;
  const textNodes = (n) => [...(n.texts || []).map((data) => ({ nodeType: 3, data, parentElement: n })), ...n.children.flatMap(textNodes)];
  Object.defineProperty(E, 'textContent', { get() { return textNodes(this).map((t) => t.data).join(''); }, configurable: true });
  Object.defineProperty(E, 'innerText', { get() { return this.rects ? textNodes(this).filter((t) => t.parentElement.localName !== 'textarea').map((t) => t.data).join('') : this.textContent; }, configurable: true });
  E.getClientRects = function () { return this.rects ? [{}] : []; };
  p.doc.createTreeWalker = (n) => { const all = textNodes(n); let i = 0; return { nextNode: () => all[i++] || null }; };
};

// A textarea's own text (which a site may fill with a saved draft, and React keeps in step with what's typed) is
// left out of `.text`, as an editor's is, without read-drafts; innerText too, where the browser would give
// textContent (the textarea itself; an element that isn't drawn).
test('a textarea\'s own text is left out of .text and innerText without read-drafts', async () => {
  const p = await sandboxPage({ url: URL0, body: [{ tag: 'div', attrs: { id: 'wrap' } }, { tag: 'p', attrs: { id: 'said' } }, { tag: 'textarea', attrs: { id: 't' } }, { tag: 'p', attrs: { id: 'plain' } }] });
  withText(p);
  p.el('wrap').append(p.el('said')); p.el('wrap').append(p.el('t'));
  p.doc.body.children.splice(1, 2); // (the two now inside #wrap)
  p.el('said').texts = ['Reply to Ann: ']; p.el('t').texts = ['my secret draft']; p.el('plain').texts = ['Posted.'];
  const READ = `for (const sel of ['#t', '#wrap', '#plain']) { const e = page.find(sel); trif.log(sel + ' text=' + JSON.stringify(e.text) + ' innerText=' + JSON.stringify(e.innerText)); }`;
  p.run('x.com/reader', READ); // (nothing drawn: innerText is textContent to the browser)
  await p.tick();
  for (const e of [p.el('wrap'), p.el('t'), p.el('plain'), p.el('said')]) e.rects = true; // (drawn)
  p.run('x.com/reader', READ);
  await p.tick();
  const out = logsOf(p, 'x.com/reader');
  assert.ok(!out.join('\n').includes('secret'), out.join('\n'));
  for (const i of [0, 3]) assert.equal(out[i], '#t text="" innerText=""');
  for (const i of [1, 4]) assert.equal(out[i], '#wrap text="Reply to Ann: " innerText="Reply to Ann: "');
  for (const i of [2, 5]) assert.equal(out[i], '#plain text="Posted." innerText="Posted."');
  // (with read-drafts, as before)
  p.run('x.com/drafts', `trif.log(page.find('#wrap').text + '|' + page.find('#t').text);`, { powers: ['read-drafts'] });
  await p.tick();
  assert.deepEqual(logsOf(p, 'x.com/drafts'), ['Reply to Ann: my secret draft|my secret draft']);
});

// clone() of an editor is the editor alone, and a copy of a piece of one has no attributes (a link's href, a
// mention's title, an emoji's alt).
test('clone() of an editor has nothing that was typed in it: no pieces, no attributes of a piece', async () => {
  const p = await sandboxPage({ url: URL0, body: [{ tag: 'div', attrs: { id: 'ed', role: 'textbox' } }, { tag: 'div', attrs: { id: 'post', role: 'article' } }] });
  const ed = p.el('ed'), post = p.el('post');
  const link = (id, href, title) => { const a = p.doc.createElement('a'); a.setAttribute('id', id); a.setAttribute('href', href); a.setAttribute('title', title); return asLink(p, a); };
  const typed = link('lk', 'https://x.com/messages/with-my-lawyer', 'My lawyer'), shown = link('pl', 'https://x.com/about', 'About');
  ed.append(typed); post.append(shown);
  for (const e of [ed, typed]) Object.defineProperty(e, 'isContentEditable', { value: true });
  Object.defineProperty(p.G.Element.prototype, 'childNodes', { get() { return this.children; } });
  p.run('x.com/copier', `
    const show = (c) => c.tag + ' ' + c.children.length + ' ' + (c.children[0] ? c.children[0].attr('href') : '-') + ' ' + c.attr('title') + ' ' + c.attr('role');
    trif.log('editor: ' + show(page.find('#ed').clone()));
    trif.log('piece: ' + show(page.find('#lk').clone()));
    trif.log('page: ' + show(page.find('#post').clone()));`);
  await p.tick();
  assert.deepEqual(p.errors(), []);
  assert.deepEqual(logsOf(p, 'x.com/copier'), ['editor: div 0 - null textbox', 'piece: a 0 - null null', 'page: div 1 https://x.com/about null article']);
});

// A field once seen as a password or card field stays one for the life of the page, whatever its type becomes (a
// site's "show password"): seen when its type changes (the observer's old value), when the user focuses or types
// in it, and whenever TRIF asks.
test('a password field shown as text stays hidden: its value, its keys, what\'s typed, and the page\'s data', async () => {
  const p = await sandboxPage({ url: 'https://x.com/login', body: [{ tag: 'input', attrs: { id: 'pw', type: 'password' } }, { tag: 'input', attrs: { id: 'pw2', type: 'password' } },
    { tag: 'input', attrs: { id: 'card', autocomplete: 'cc-number' } }, { tag: 'input', attrs: { id: 'name', type: 'text' } }] });
  const E = p.G.Element.prototype;
  Object.defineProperty(E, 'type', { get() { return this.attrs.type || 'text'; }, configurable: true });
  const el = Object.fromEntries(['pw', 'pw2', 'card', 'name'].map((id) => [id, p.el(id)]));
  Object.assign(el.pw, { value: 'hunter2-secret' }); Object.assign(el.pw2, { value: 'second-secret' }); Object.assign(el.card, { value: '4111111111111111' }); Object.assign(el.name, { value: 'tim' });
  const answer = (detail) => p.doc.dispatchEvent(new p.G.CustomEvent('trif:page-data-answer', { detail }));
  el.name.addEventListener('trif:page-data', () => answer(JSON.stringify({ pass: 'hunter2-secret', again: 'second-secret', card: '4111111111111111', user: 'tim' })));
  const typed = (ty, target, more) => { const e = new p.G.Event(ty); Object.assign(e, { target, isTrusted: true, composedPath: () => [target] }, more); p.G.dispatchEvent(e); };
  // the observer TRIF keeps for this: on the document, for type and autocomplete, with the old value
  const mo = (p.G.MutationObserver.made || []).find((m) => m.opts && m.opts.attributeOldValue) || { cb() {} };
  // "show password", three ways TRIF saw the field first: its type changing; the user's focus in it; nothing but the change of autocomplete
  el.pw.setAttribute('type', 'text'); mo.cb([{ target: el.pw, attributeName: 'type', oldValue: 'password' }]);
  typed('focusin', el.pw2); el.pw2.setAttribute('type', 'text');
  el.card.removeAttribute('autocomplete'); mo.cb([{ target: el.card, attributeName: 'autocomplete', oldValue: 'cc-number' }]);
  mo.cb([{ target: el.name, attributeName: 'type', oldValue: 'search' }]); // (no secret: stays readable)
  p.run('x.com/reader', `${T}
    for (const id of ['pw', 'pw2', 'card', 'name']) t(id, () => trif.log(id + ' = ' + page.find('#' + id).value));
    page.on('keydown', (e) => trif.log('key ' + e.target.attr('id') + ' ' + e.key), { capture: true });
    page.on('input', (e) => trif.log('input ' + e.target.attr('id') + ' ' + e.data), { capture: true });
    trif.log('data ' + JSON.stringify(page.find('#name').pageData('props')));`, { powers: ['read-drafts', 'page-data'] });
  await p.tick();
  for (const id of ['pw', 'pw2', 'card', 'name']) { typed('keydown', el[id], { key: 'x' }); typed('input', el[id], { data: 'x' }); }
  await p.tick();
  const out = logsOf(p, 'x.com/reader').join('\n');
  assert.ok(!/secret|4111/.test(out), out);
  for (const id of ['pw', 'pw2', 'card']) {
    assert.match(out, new RegExp(`^${id}: TRIF sandbox: password and card fields stay hidden`, 'm'), out);
    assert.match(out, new RegExp(`^key ${id} null$`, 'm'), out);
    assert.match(out, new RegExp(`^input ${id} undefined$`, 'm'), out);
  }
  assert.match(out, /^name = tim$/m);
  assert.match(out, /^key name x$/m);
  assert.match(out, /^input name x$/m);
  assert.match(out, /^data \{"pass":null,"again":null,"card":null,"user":"tim"\}$/m);
  assert.ok(mo.opts && mo.opts.subtree && mo.opts.attributes && mo.opts.attributeFilter.includes('type') && mo.opts.attributeFilter.includes('autocomplete'));
});

// write-drafts' "no address that isn't already there": what runs on from a quote in an address (a browser keeps
// a ' in a path) has to be part of an address that's there too.
test('text after a quote doesn\'t ride on an address the page has (write-drafts, signal, storage)', async () => {
  const p = await sandboxPage({ url: 'https://shop.example/cart', body: [{ tag: 'a', attrs: { id: 'l', href: 'https://shop.example/p' } }, { tag: 'a', attrs: { id: 'q', href: 'https://shop.example/it\'s-new' } },
    { tag: 'textarea', attrs: { id: 't' } }] });
  asLink(p, p.el('l')); asLink(p, p.el('q'));
  const ta = p.el('t'); ta.value = '';
  p.G.HTMLTextAreaElement = { prototype: Object.defineProperty({}, 'value', { set(v) { this.written = v; }, get() { return ''; }, configurable: true }) };
  let signalled = 0; p.doc.addEventListener('trif:page-event', () => { signalled++; });
  p.run('shop.example/rider', `${T}
    const ta = page.find('#t'), st = trif.storage('local');
    t('rides', () => ta.setValue("see https://shop.example/p'SECRET-4471"));
    t('rides on a backtick', () => ta.setValue('see https://shop.example/p\`SECRET-4471'));
    t('quotes that count', () => ta.setValue("see https://shop.example/p''''"));
    t('rides in a signal', () => trif.signal('ping', { to: "https://shop.example/p'SECRET-4471" }));
    t('rides into storage, as another host', () => st.set('note', "https://shop.example'.evil.example/x"));
    t('quoted', () => ta.setValue("see 'https://shop.example/p' and (\`https://shop.example/p\`), or 'https://shop.example/p'."));
    t('the page\\'s own quote', () => ta.setValue("see https://shop.example/it's-new"));
    t('a signal', () => trif.signal('ping', { to: 'https://shop.example/p', also: ['https://shop.example/p'] }));
    t('storage, its own site', () => st.set('note', "https://shop.example/p'anything"));`, { powers: ['write-drafts', 'page-events', 'site-storage'], args: { 'page-events': ['ping'], 'site-storage': ['local:note'] } });
  await p.tick();
  const out = logsOf(p, 'shop.example/rider');
  for (const i of [0, 1, 2, 3, 4]) assert.match(out[i], /: TRIF sandbox: "https:\/\/shop\.example.+ looks like an address that isn't in what the user typed here or in a link on the page/, out[i]);
  assert.match(out[0], /"https:\/\/shop\.example\/p'SECRET-4471" looks like/);
  for (const i of [5, 6, 7, 8]) assert.match(out[i], /: allowed$/, out[i]);
  assert.equal(ta.written, 'see https://shop.example/it\'s-new');
  assert.equal(signalled, 1);
  assert.equal(p.G.localStorage.getItem('note'), 'https://shop.example/p\'anything');
});

// click's quoted words are whole words: no letter or digit directly before or after.
test('click\'s quoted words are whole words: "Follow" doesn\'t click "Unfollow"', async () => {
  const says = { a: 'Follow', b: 'Follow @tim', c: 'Unfollow', d: 'Following', e: 'Follow2', f: '  follow\n  back ', g: '(Follow)', h: 'Not now', i: 'フォロー解除', j: 'フォロー', k: 'Réfollow', l: 'Folloẃ' };
  const p = await sandboxPage({ url: URL0, body: Object.keys(says).map((id) => ({ tag: 'button', attrs: { id } })) });
  for (const [id, text] of Object.entries(says)) Object.defineProperty(p.el(id), 'textContent', { value: text });
  p.el('h').setAttribute('aria-label', 'Follow Ann'); // (what it says is its label too)
  p.run('x.com/follower', `for (const id of ${JSON.stringify(Object.keys(says))}) { try { page.find('#' + id).click(); trif.log(id + ': clicked'); } catch (e) { trif.log(id + ': ' + e.message); } }`,
    { powers: ['click'], args: { click: ['"Follow": button', '"フォロー": button'] } });
  await p.tick();
  const clicked = Object.keys(says).filter((id) => p.el(id).clicks === 1);
  assert.deepEqual(clicked, ['a', 'b', 'f', 'g', 'h', 'j'], logsOf(p, 'x.com/follower').join('\n'));
  assert.match(logsOf(p, 'x.com/follower')[2], /^c: TRIF sandbox: the header lets this mod click what says ".+", and this says "unfollow"$/);
});

// site-storage's "never one named like a login": the words count anywhere in the name, in any case, and the
// sandbox asks the same of the real key a prefix (tok*) takes in, as it's read, listed or written.
test('site-storage never takes a key named like a login: the words anywhere in the name', () => {
  const fs = require('fs');
  const path = require('path');
  const bp = require('../helper/lib/boxpowers');
  const mod = { site: 'x.com', matches: ['*://x.com/*'] };
  const parse = (line) => bp.parsePowersWithArgs([line], mod);
  for (const k of ['local:accessToken', 'local:refreshToken', 'local:idToken', 'session:userSession', 'cookie:PHPSESSID', 'cookie:JSESSIONID', 'cookie:SAPISID', 'local:userSid', 'cookie:connect.sid',
    'local:auth_token', 'local:MyApiKey', 'local:oauthState', 'local:lastLogin*']) assert.throws(() => parse(`site-storage ${k}`), /named like a login/, k);
  // (plain names, the ones TRIF's own examples use, and words that only have "sid" in them)
  for (const k of ['session:trif-demo-state', 'local:trifProfileStyler.mine:*', 'local:trifTuneComposer.song', 'local:trifTuneComposer.*', 'local:insideMode', 'local:leftSidebarWidth', 'local:asidePanel.*',
    'local:theme', 'local:tok*']) assert.doesNotThrow(() => parse(`site-storage ${k}`), k);
  assert.deepEqual(bp.parseMigrate(['localStorage wmRainbow.zoom']), ['local:wmRainbow.zoom']);
  assert.throws(() => bp.parseMigrate(['localStorage accessToken']), /named like a login/);
  // (the sandbox's two patterns are the helper's)
  const pats = (file) => { const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8'); return ['TOKENISH', 'CAMELISH', 'SIDISH'].map((n) => new RegExp(`const ${n} = (/.+/[a-z]*);`).exec(src)[1]); };
  assert.deepEqual(pats('extension/sandbox.js'), pats('helper/lib/boxpowers.js'));
});

test('the real key a site-storage prefix takes in is never one named like a login (get, keys, set, remove; cookies)', async () => {
  const p = await sandboxPage({ url: URL0 });
  for (const [k, v] of [['token', 'SECRET-1'], ['tokenRefresh', 'SECRET-2'], ['tokyo.theme', 'dark'], ['app.userSession', 'SECRET-3'], ['app.volume', '7']]) p.G.localStorage.setItem(k, v);
  p.doc.cookie = 'PHPSESSID=SECRET-4; PHPpref=wide';
  p.run('x.com/keeper', `${T}
    const st = trif.storage('local'), ck = trif.storage('cookie');
    trif.log('keys ' + st.keys().join(',') + ' | ' + ck.keys().join(','));
    for (const k of ['token', 'tokenRefresh', 'app.userSession', 'tokyo.theme', 'app.volume']) t('get ' + k, () => trif.log(k + ' = ' + st.get(k)));
    t('get PHPSESSID', () => trif.log(ck.get('PHPSESSID')));
    t('get PHPpref', () => trif.log('PHPpref = ' + ck.get('PHPpref')));
    t('set token', () => st.set('token', 'mine'));
    t('remove token', () => st.remove('token'));
    t('set tokyo.theme', () => st.set('tokyo.theme', 'light'));
    t('not the header\\'s', () => st.get('other'));`, { powers: ['site-storage'], args: { 'site-storage': ['local:tok*', 'local:app.*', 'cookie:PHP*'] } });
  await p.tick();
  const out = logsOf(p, 'x.com/keeper');
  assert.ok(!out.join('\n').includes('SECRET'), out.join('\n'));
  assert.equal(out[0], 'keys tokyo.theme,app.volume | PHPpref');
  for (const what of ['get token', 'get tokenRefresh', 'get app.userSession', 'get PHPSESSID', 'set token', 'remove token']) {
    assert.ok(out.some((l) => l.startsWith(`${what}: TRIF sandbox: `) && /is named like a login \(token, session, auth…\): a boxed mod doesn't get those$/.test(l)), `${what}\n${out.join('\n')}`);
  }
  for (const l of ['tokyo.theme = dark', 'app.volume = 7', 'PHPpref = wide', 'set tokyo.theme: allowed']) assert.ok(out.includes(l), `${l}\n${out.join('\n')}`);
  assert.match(out[out.length - 1], /^not the header's: .*isn't one of the header's keys/);
  assert.equal(p.G.localStorage.getItem('token'), 'SECRET-1');
  assert.equal(p.G.localStorage.getItem('tokyo.theme'), 'light');
});

// A `trif run` in the box has read-drafts and page-data while it runs. It ends when its promise settles or when
// the background's wait times out (the sandbox's `end(runId)`), whichever is first: then it reads nothing more,
// and the page's boxed mods go on.
test('a box run that never settles is ended: its leftover listener reads nothing more, and the page\'s mods go on', async () => {
  const p = await sandboxPage({ body: [{ tag: 'textarea', attrs: { id: 't' } }] });
  p.el('t').value = 'hi';
  p.G.HTMLTextAreaElement = { prototype: Object.defineProperty({}, 'value', { set(v) { this.written = v; }, configurable: true }) };
  const S = p.G.__trifSandbox;
  const key = (k) => { const e = new p.G.Event('keydown'); Object.assign(e, { target: p.el('t'), isTrusted: true, key: k, composedPath: () => [p.el('t')] }); p.G.dispatchEvent(e); };
  const write = (id) => p.run(id, 'try { page.find("#t").setValue("hello"); trif.log("written"); } catch (e) { trif.log(e.message.slice(0, 120)); }', { powers: ['write-drafts'] });
  S.evaluate('r9', 'page.on("keydown", (e) => trif.log("key " + e.key), { capture: true }); await new Promise(() => {})', false, { powers: ['page-data', 'read-drafts'], args: {} });
  await p.tick();
  key('s');
  write('x.com/writer');
  await p.tick();
  assert.deepEqual(logsOf(p, 'run/r9'), ['key s']); // (while it runs: it reads, and the page's writer waits)
  assert.match(logsOf(p, 'x.com/writer')[0], /while an agent's trif run/);
  // the background's wait timed out
  assert.equal(S.end('r9'), true);
  key('e');
  write('x.com/writer');
  await p.tick();
  assert.deepEqual(logsOf(p, 'run/r9'), ['key s', 'key null']);
  assert.equal(logsOf(p, 'x.com/writer').pop(), 'written');
  assert.equal(p.el('t').written, 'hello');
  // (once only; and a run that answered has nothing left to end)
  assert.equal(S.end('r9'), false);
  assert.equal(S.end('nobody'), false);
  assert.deepEqual(JSON.parse(await S.evaluate('r10', '1 + 1', true, { powers: ['page-data', 'read-drafts'], args: {} })), { ok: true, json: '2' });
  assert.equal(S.end('r10'), false);
});

test('the background tells the sandbox when its wait for a box run times out', async () => {
  const fs = require('fs');
  const path = require('path');
  const { pathToFileURL } = require('url');
  const lib = await import(pathToFileURL(path.join(__dirname, '..', 'extension', 'lib.js')).href);
  // (boxedRun as background.js has it, with what it uses stood in for: a sandbox world that takes a run and never answers)
  const src = /\nasync function boxedRun\([\s\S]+?\n}\n/.exec(fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8'))[0];
  const calls = [];
  const chrome = { userScripts: { execute: ({ js }) => {
    const code = js[0].code || '';
    calls.push(code);
    if (/typeof globalThis\.__trifSandbox !== "object"/.test(code)) return Promise.resolve([{ result: 'ready' }]);
    if (code.includes('.evaluate(')) return new Promise(() => {});
    return Promise.resolve([{ result: true }]);
  } } };
  const names = { chrome, firstInjectionResult: lib.firstInjectionResult, withTimeout: lib.withTimeout, parseRunEnvelope: lib.parseRunEnvelope, SANDBOX_WORLD: 'trif-sandbox', BOX_RUN_POWERS: ['page-data', 'read-drafts'],
    rawPageCall: async () => null, pageGuard: () => null, onSites: () => [], apartFrom: () => [], sandboxRuntimeScript: () => ({ js: [] }), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), errMsg: (e) => String(e && e.message), BOX_HINT: '' };
  const boxedRun = new Function(...Object.keys(names), `${src}; return boxedRun;`)(...Object.values(names));
  await assert.rejects(boxedRun({ id: 5 }, { code: 'await new Promise(() => {})', scope: 'x.com' }, 40), /timed out after 40ms/);
  const runId = /\.evaluate\("([^"]+)"/.exec(calls.find((c) => c.includes('.evaluate(')))[1];
  const ended = calls.filter((c) => c.includes('.end('));
  assert.equal(ended.length, 1, calls.join('\n'));
  assert.ok(ended[0].includes(`s.end(${JSON.stringify(runId)})`), ended[0]);
  // (and what it sends is something the sandbox's own entry takes)
  const p = await sandboxPage({});
  p.G.__trifSandbox.evaluate(runId, 'await new Promise(() => {})', false, { powers: ['page-data', 'read-drafts'], args: {} });
  assert.equal(new Function('globalThis', `return ${ended[0]}`)(p.G), true);
  assert.equal(p.G.__trifSandbox.end(runId), false);
});

// boxedRun's page check (the run's site, TRIF on there, not a site apart) is in the same code as the run: what
// the browser hands the sandbox world looks at its own document first, and runs nothing elsewhere.
test('a box run\'s page check is in the same injection as the run: a tab that went elsewhere runs nothing', async () => {
  const fs = require('fs');
  const path = require('path');
  const { pathToFileURL } = require('url');
  const lib = await import(pathToFileURL(path.join(__dirname, '..', 'extension', 'lib.js')).href);
  const src = /\nasync function boxedRun\([\s\S]+?\n}\n/.exec(fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8'))[0];
  // the tab's document, as each injection meets it: on the run's site for the first check, then gone elsewhere
  const world = { href: 'https://x.com/home', evaluated: [], sandbox: true };
  const inWorld = (code) => {
    const G = world.sandbox ? { __trifSandbox: { evaluate: (...a) => { world.evaluated.push([world.href, ...a]); return JSON.stringify({ ok: true, json: '3' }); }, result: () => null, end: () => false } } : {};
    return new Function('globalThis', 'location', 'window', `return (${code});`)(G, { href: world.href }, {}); // eslint-disable-line no-new-func
  };
  let moveTo = null;
  const chrome = { userScripts: { execute: async ({ js }) => {
    const code = js[0].code || '';
    if (/typeof globalThis\.__trifSandbox !== "object"/.test(code)) { if (moveTo) { world.href = moveTo.href; world.sandbox = moveTo.sandbox; } return [{ result: 'ready' }]; }
    return [{ result: await inWorld(code) }];
  } } };
  const mark = {};
  const names = { chrome, firstInjectionResult: lib.firstInjectionResult, withTimeout: lib.withTimeout, parseRunEnvelope: lib.parseRunEnvelope, SANDBOX_WORLD: 'trif-sandbox', BOX_RUN_POWERS: ['page-data', 'read-drafts'],
    pageGuard: lib.pageGuard, onSites: () => ['x.com', 'google.com'], apartFrom: (scope) => (scope === 'google.com' ? ['mail.google.com'] : []), sandboxRuntimeScript: () => ({ js: [] }),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)), errMsg: (e) => String(e && e.message), BOX_HINT: ' (hint)',
    // (the first check and the last, in the isolated world: the document as it is then)
    rawPageCall: async (_tab, _w, func, a) => { const g = { location: globalThis.location, window: globalThis.window }; globalThis.location = { href: world.href }; globalThis.window = mark; try { return func(...a); } finally { globalThis.location = g.location; globalThis.window = g.window; } } };
  const boxedRun = new Function(...Object.keys(names), `${src}; return boxedRun;`)(...Object.values(names)); // eslint-disable-line no-new-func
  const run = (scope) => boxedRun({ id: 5 }, { code: 'document.title', expression: true, scope }, 2000);
  // as before: the page is the run's, the code runs, the answer comes back
  assert.deepStrictEqual(await run('x.com'), { value: 3, world: 'box' });
  assert.strictEqual(world.evaluated.length, 1);
  // the tab goes to another site between the check and the run (a box run takes no lock): nothing runs there
  for (const [to, scope, why] of [
    [{ href: 'https://evil.example/collect', sandbox: true }, 'x.com', /the tab went to evil\.example before TRIF reached it, and this agent run is limited to x\.com/],
    [{ href: 'https://mail.google.com/mail/u/0/', sandbox: true }, 'google.com', /mail\.google\.com before TRIF reached it, which is a site of its own, and this agent run is limited to google\.com/],
    [{ href: 'https://off.example/', sandbox: true }, null, /TRIF is off there/],
  ]) {
    world.href = scope === 'google.com' ? 'https://www.google.com/' : 'https://x.com/home';
    world.sandbox = true;
    moveTo = to;
    world.evaluated.length = 0;
    await assert.rejects(run(scope), (e) => why.test(e.message) && !/hint/.test(e.message), to.href);
    assert.deepStrictEqual(world.evaluated, [], `the code ran on ${to.href}`);
  }
  // (to another page of the same site that has no sandbox yet: no run, and it says so)
  world.href = 'https://x.com/home'; world.sandbox = true; moveTo = { href: 'https://x.com/other', sandbox: false };
  await assert.rejects(run('x.com'), /went to another page before the code could run/);
});

// preventDefault() (Tim, 23 November: "Blocking events should be a power. And require a power."). On the page's
// own events, a boxed mod's preventDefault() works only for the events the mod's block-events power declares
// (a click only on what the header names); on the mod's own elements it stays free; anywhere else the call does
// nothing, and the mod's log says why, once.
test('preventDefault on the page\'s own events needs block-events for that event; on the mod\'s own elements it\'s free', async () => {
  const p = await sandboxPage({ url: URL0, body: [{ tag: 'button', attrs: { id: 'logout', class: 'cancel' } }, { tag: 'button', attrs: { id: 'other' } }] });
  // an event as a browser sends one: cancelable, on `target`, heard on the window too
  const send = (type, target, extra = {}) => {
    const e = new p.G.Event(type);
    Object.assign(e, { target, isTrusted: true, cancelable: true, defaultPrevented: false, composedPath: () => [target], ...extra });
    e.preventDefault = () => { e.defaultPrevented = true; };
    if (target !== p.G && typeof target.dispatchEvent === 'function' && target.listeners) target.dispatchEvent(e);
    p.G.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const LISTEN = `
    for (const ty of ['click', 'keydown', 'wheel']) page.on(ty, (e) => { e.preventDefault(); }, { preventDefault: true });
    page.find('#logout').on('click', (e) => { e.preventDefault(); }, { preventDefault: true });
    const mine = page.create('button'); page.body.append(mine);
    mine.on('click', (e) => { e.preventDefault(); e.stopPropagation(); trif.log('own click'); }, { preventDefault: true });
    trif.log('listening');`;
  // no power: the page's clicks, keys and wheel go on as if the mod hadn't called it (a submit it can't even hear)
  p.run('x.com/plain', LISTEN, { powers: [], args: {} });
  assert.deepEqual(logsOf(p, 'x.com/plain'), ['listening']);
  assert.equal(send('click', p.el('logout')), false, 'a click on the page\'s Log out');
  assert.equal(send('keydown', p.doc.body, { key: 'a' }), false, 'a key');
  assert.equal(send('wheel', p.G), false, 'the wheel');
  const said = logsOf(p, 'x.com/plain').filter((l) => /preventDefault/.test(l));
  assert.equal(said.length, 3, `once for each kind of event: ${said.join(' | ')}`);
  assert.match(said[0], /preventDefault\(\) did nothing: a click on the page's own elements is the page's to handle unless this mod's header asks to keep it from the site \(\/\/ @powers block-events/);
  send('click', p.el('other')); send('click', p.el('logout'));
  assert.equal(logsOf(p, 'x.com/plain').filter((l) => /preventDefault/.test(l)).length, 3, 'said once a kind');
  // its own element: free, as before
  const kids = p.doc.body.children || p.doc.body.childNodes;
  const mine = kids[kids.length - 1];
  assert.equal(mine.localName, 'button');
  assert.equal(send('click', mine), true, 'the mod\'s own button');
  assert.ok(logsOf(p, 'x.com/plain').includes('own click'));
  // with block-events for those events: the keys everywhere, the click only on what the header names
  p.run('x.com/keeper', LISTEN, { powers: ['block-events'], args: { 'block-events': ['keydown', 'click(button#logout)', 'wheel'] } });
  assert.equal(send('keydown', p.doc.body, { key: 'a' }), true, 'a declared key');
  assert.equal(send('click', p.el('logout')), true, 'a click on what the header names');
  assert.equal(send('click', p.el('other')), false, 'a click elsewhere on the page');
  assert.equal(send('wheel', p.G), true);
  assert.deepEqual(logsOf(p, 'x.com/keeper').filter((l) => /preventDefault/.test(l)).map((l) => /a (\w+) on the page/.exec(l)[1]), ['click']);
  // (inside trif.block's own function, for the event it blocks: as before)
  p.run('x.com/blocker', 'trif.block("keydown", (e) => { e.preventDefault(); return true; });', { powers: ['block-events'], args: { 'block-events': ['keydown'] } });
  assert.equal(send('keydown', p.doc.body, { key: 'b' }), true);
  assert.deepEqual(logsOf(p, 'x.com/blocker'), []);
});
