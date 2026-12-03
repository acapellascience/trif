'use strict';
// Getting the phone app (extension/phoneapp.js PHONE_APP_URL, TestFlight's public link once it exists): Settings'
// Connect a phone shows a line and the app's code only while there is a link, and only while no phone is
// connected; while the constant is null nothing link-shaped shows. The docs name no other link for the app.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const URL_SET = 'https://testflight.apple.com/join/AbCd1234';
const QR = 'trif://pair?v=1&k=q83vEjRWeJCrze8SNFZ4kKvN7xI0VniQq83vEjRWeJA&s=Zm9vYmFyYmF6cXV1eHF1dXV4&n=Study%20Mac';
const PHONE = { id: 'a1b2c3d4e5f60718', name: 'Tim’s iPhone', pairedAt: Date.UTC(2026, 10, 16, 12), lastSeen: Date.UTC(2026, 10, 16, 12) };
const status = (over = {}) => ({ on: false, id: null, name: 'Study Mac', port: 0, phones: [], pairing: null, listen: false, here: true, listening: false, announce: null, ...over });
const tick = () => new Promise((r) => setImmediate(r));

function setup(mod, appUrl, answers = {}) {
  const asked = [];
  const link = mod.createPhoneLink({
    appUrl,
    request: async (msg) => {
      asked.push(msg.type);
      const a = answers[msg.type];
      if (a === undefined) throw new Error(`unknown command "${msg.type}"`);
      return typeof a === 'function' ? a(msg) : a;
    },
    now: () => 1000,
    setTimer: () => ({}),
    clearTimer: () => {},
  });
  return { link, asked };
}
const answers = () => ({
  'phoneLink.status': status(),
  'phoneLink.on': status({ on: true, id: 'c0ffee', listen: true }),
  'phoneLink.pair.start': { qr: QR, expires: 301000, ...status({ on: true, listening: true, port: 50123, pairing: { expires: 301000 } }) },
  'phoneLink.pair.stop': status({ on: true, listening: true, port: 50123 }),
});

function fakeDoc() {
  const make = (tag) => {
    const attrs = new Map();
    const listeners = {};
    const e = {
      tagName: tag.toUpperCase(), children: [], className: '', textContent: '', hidden: false, disabled: false, type: '', id: '',
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      append: (...c) => e.children.push(...c.map((x) => (typeof x === 'string' ? { textContent: x } : x))),
      replaceChildren: (...c) => { e.children = c; },
      addEventListener: (t, f) => (listeners[t] ||= []).push(f),
      click: () => (listeners.click || []).forEach((f) => f({ stopPropagation() {}, preventDefault() {} })),
      all: () => [e, ...e.children.flatMap((c) => (c.all ? c.all() : []))],
      querySelectorAll: (sel) => e.all().slice(1).filter((c) => sel.split('.').filter(Boolean).every((cls) => ` ${c.className || c.getAttribute?.('class') || ''} `.includes(` ${cls} `))),
      querySelector: (sel) => e.querySelectorAll(sel)[0] || null,
      text: () => e.textContent + e.children.map((c) => (c.text ? c.text() : c.textContent || '')).join(''),
    };
    return e;
  };
  return { createElement: make, createElementNS: (ns, tag) => make(tag) };
}
/** Everything the section's elements carry: text, links, attributes. */
const seen = (root) => JSON.stringify(root.all().map((e) => [e.textContent, e.href, e.getAttribute?.('aria-label'), e.className, e.getAttribute?.('class')]));

test('the phone app\'s link: one constant, null or an https link; phoneAppLink takes nothing else', async () => {
  const { PHONE_APP_URL, phoneAppLink } = await import('../extension/phoneapp.js');
  assert.ok(PHONE_APP_URL === null || (typeof PHONE_APP_URL === 'string' && phoneAppLink(PHONE_APP_URL) === PHONE_APP_URL), `PHONE_APP_URL: ${PHONE_APP_URL}`);
  // (TestFlight's public links are https://testflight.apple.com/join/<code>)
  if (PHONE_APP_URL) assert.match(PHONE_APP_URL, /^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/);
  assert.strictEqual(phoneAppLink(URL_SET), URL_SET);
  for (const bad of [null, '', 'http://testflight.apple.com/join/x', 'javascript:alert(1)', 'trif://pair', 'https://x.com/a b', 'https://x.com/"><b>', 42, {}, `https://x.com/${'a'.repeat(300)}`]) {
    assert.strictEqual(phoneAppLink(bad), null, String(bad));
  }
  // The only place it is written: no other module of the extension spells out a TestFlight link
  for (const f of fs.readdirSync(path.join(ROOT, 'extension')).filter((n) => n.endsWith('.js') && n !== 'phoneapp.js')) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'extension', f), 'utf8'), /testflight\.apple\.com/i, f);
  }
});

test('the phone app, no link yet (null): Connect a phone shows nothing for it, in any state', async () => {
  const mod = await import('../extension/phonelink.js');
  for (const appUrl of [null, 'not a link', 'javascript:void 0']) {
    const s = setup(mod, appUrl, answers());
    await s.link.open(true);
    let v = s.link.view();
    assert.deepStrictEqual([v.app, v.appLine], [null, null], String(appUrl));
    await s.link.getApp(); // (nothing calls it without the line; even so, nothing shows)
    assert.deepStrictEqual([s.link.view().app, s.link.view().appLine], [null, null]);
    await s.link.connect();
    v = s.link.view();
    assert.ok(v.qr);
    assert.deepStrictEqual([v.app, v.appLine], [null, null]);
    const doc = fakeDoc();
    const root = doc.createElement('div');
    mod.renderPhoneLink(root, s.link, { doc });
    assert.deepStrictEqual([root.querySelector('.pl-app'), root.querySelector('.pl-app-line'), root.querySelector('.pl-app-link')], [null, null, null]);
    assert.doesNotMatch(seen(root), /testflight|https?:|No TRIF app|Get it/i);
  }
  // The real constant, unless the release has filled it in: the same
  const { PHONE_APP_URL } = await import('../extension/phoneapp.js');
  if (PHONE_APP_URL === null) {
    const s = setup(mod, undefined, answers());
    await s.link.open(true);
    assert.deepStrictEqual([s.link.view().app, s.link.view().appLine], [null, null]);
  }
});

test('the phone app, with its link: a line under the button and the code; Get it shows the app\'s code in place of a pairing code', async () => {
  const mod = await import('../extension/phonelink.js');
  const s = setup(mod, URL_SET, answers());
  await s.link.open(true);
  let v = s.link.view();
  assert.deepStrictEqual(v.appLine, { text: 'No TRIF app on your phone yet?', get: 'Get it' });
  assert.strictEqual(v.app, null);
  assert.deepStrictEqual(v.button, { label: 'Connect a phone', disabled: false });

  // While the pairing code is on screen (Sync with phone with no phone opens it at once): the line is under it
  await s.link.connect();
  v = s.link.view();
  assert.ok(v.qr);
  assert.ok(v.appLine);
  // Get it: the pairing window ends (one code at a time), the app's code shows, the button is back for afterwards
  await s.link.getApp();
  v = s.link.view();
  assert.strictEqual(v.qr, null);
  assert.strictEqual(s.link.state.pairing, null);
  assert.deepStrictEqual(s.asked.slice(-1), ['phoneLink.pair.stop']);
  assert.deepStrictEqual(v.app, {
    text: URL_SET,
    over: 'Scan this with your iPhone’s camera to get the TRIF app.',
    under: 'It’s a free beta, through Apple’s TestFlight app. iPhone only for now. Then connect your phone here.',
    open: 'Open the link',
    close: 'Close',
  });
  assert.strictEqual(v.appLine, null);
  assert.deepStrictEqual(v.button, { label: 'Connect a phone', disabled: false });

  // Its elements: the code as a picture, the link, Close; the click opens it through the panel's openUrl
  const doc = fakeDoc();
  const root = doc.createElement('div');
  const opened = [];
  const draw = () => mod.renderPhoneLink(root, s.link, { doc, openUrl: (u) => opened.push(u) });
  draw();
  const box = root.querySelector('.pl-app');
  assert.ok(box);
  const svg = box.querySelector('.pl-qr');
  assert.deepStrictEqual([svg.tagName, svg.getAttribute('aria-label')], ['SVG', 'The code for the TRIF app']);
  const a = box.querySelector('.pl-app-link');
  assert.deepStrictEqual([a.tagName, a.href, a.target, a.rel, a.textContent], ['A', URL_SET, '_blank', 'noopener', 'Open the link']);
  a.click();
  assert.deepStrictEqual(opened, [URL_SET]);
  assert.strictEqual(root.querySelector('.pl-app-line'), null);

  // Close: the line again. Connect a phone: the app's code goes, the pairing code comes
  box.children.find((c) => c.textContent === 'Close').click();
  draw();
  assert.strictEqual(root.querySelector('.pl-app'), null);
  root.querySelector('.pl-get-app').click();
  await tick();
  draw();
  assert.ok(root.querySelector('.pl-app'));
  await s.link.connect();
  v = s.link.view();
  assert.ok(v.qr);
  assert.strictEqual(v.app, null);
  assert.ok(v.appLine);
  // Settings closed: nothing open next time
  await s.link.getApp();
  await s.link.close();
  await s.link.open(true);
  assert.strictEqual(s.link.view().app, null);
});

test('the phone app, with its link: not once a phone is connected (it has the app)', async () => {
  const mod = await import('../extension/phonelink.js');
  const on = status({ on: true, listening: true, port: 50123, phones: [PHONE] });
  const s = setup(mod, URL_SET, { 'phoneLink.status': on });
  await s.link.open(true);
  await s.link.getApp();
  const v = s.link.view();
  assert.deepStrictEqual([v.app, v.appLine], [null, null]);
});

test('the phone app\'s words are in docs/PHONE-LINK-STRINGS.md; the docs name no other link for the app', async () => {
  const { TEXT } = await import('../extension/phonelink.js');
  const { PHONE_APP_URL } = await import('../extension/phoneapp.js');
  const plain = (x) => x.replace(/’/g, '\'');
  const strings = plain(fs.readFileSync(path.join(ROOT, 'docs', 'PHONE-LINK-STRINGS.md'), 'utf8'));
  for (const k of ['appLine', 'appGet', 'appOver', 'appUnder', 'appOpen', 'appClose', 'appQrAlt']) assert.ok(strings.includes(plain(TEXT[k])), k);
  // A TestFlight link in what people read is the constant's, or none while it is null (the guide points at
  // Settings' Get it, which follows the constant)
  for (const f of ['README.md', 'docs/PHONE-GUIDE.md', 'CHANGELOG.md']) {
    const links = fs.readFileSync(path.join(ROOT, f), 'utf8').match(/https?:\/\/testflight\.apple\.com\/[^\s)>\]"']*/gi) || [];
    for (const l of links) assert.strictEqual(l, PHONE_APP_URL, `${f} links ${l}`);
  }
});
