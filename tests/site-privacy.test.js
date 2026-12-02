'use strict';
// timsrobot.com/privacy: the privacy policy page, made from store/PRIVACY.md (site/build-pages.js, run by
// site/build-demo.js, writes site/src/pages-data.js), so the page and the file can't drift apart.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const POLICY = path.join(__dirname, '..', 'store', 'PRIVACY.md');
const get = async (p) => {
  const { default: worker } = await import('../site/src/index.js');
  return worker.fetch(new Request(`https://timsrobot.com${p}`), {});
};
// (as build-pages.js escapes text)
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('/privacy and /privacy/: the policy as a plain page with the site\'s strict headers', async () => {
  const md = fs.readFileSync(POLICY, 'utf8');
  const updated = /^Last updated: (\w+ \d{1,2}, \d{4})$/m.exec(md);
  assert.ok(updated, 'PRIVACY.md has a "Last updated: Month D, YYYY" line');
  for (const p of ['/privacy', '/privacy/']) {
    const res = await get(p);
    assert.equal(res.status, 200, p);
    assert.match(res.headers.get('Content-Type'), /^text\/html; charset=utf-8/, p);
    assert.match(res.headers.get('Content-Security-Policy'), /default-src 'none'; script-src 'self'/, p);
    assert.equal(res.headers.get('Referrer-Policy'), 'no-referrer', p);
    assert.equal(res.headers.get('Set-Cookie'), null, p);
    const html = await res.text();
    assert.match(html, /<title>Privacy policy · TRIF<\/title>/, p);
    assert.match(html, /<h1>Privacy policy<\/h1>/, `${p}: the policy's title`);
    assert.ok(html.includes(`<p class="lead">Last updated: ${updated[1]}</p>`), `${p}: the date`);
    assert.match(html, /<h2 id="the-trif-browser-app-phone">The TRIF browser app \(phone\)<\/h2>/, `${p}: the phone app's part`);
    assert.match(html, /<h3 id="what-stays-on-your-phone">What stays on your phone<\/h3>/, p);
    assert.match(html, /<a href="mailto:privacy@timsrobot.com">privacy@timsrobot.com<\/a>/, p);
    // Nothing to run and nothing from anywhere else: no script, no pictures, no styles or frames from elsewhere.
    assert.ok(!/<script|<img|<iframe|<object|<embed|<form|<link rel="stylesheet"/i.test(html), `${p}: no script or outside files`);
    assert.ok(!/\b(src|srcset)=/i.test(html), `${p}: loads nothing`);
  }
  // The home page's footer links to it.
  assert.match(await (await get('/')).text(), /<footer>.*<a href="\/privacy">Privacy<\/a>.*<\/footer>/);
});

test('/privacy is made from store/PRIVACY.md: the bundled copy is up to date, and every heading and word of it is on the page', async () => {
  const { pagesModule, OUT } = await import('../site/build-pages.js');
  assert.equal(fs.readFileSync(OUT, 'utf8'), pagesModule(), 'run node site/build-demo.js');
  const md = fs.readFileSync(POLICY, 'utf8');
  const html = await (await get('/privacy')).text();
  const headings = [...md.matchAll(/^(#{1,6})\s+(.+?)\s*$/gm)];
  assert.ok(headings.length >= 20, 'the policy\'s parts');
  assert.equal(headings[0][2], 'TRIF privacy policy', 'the title (the page shows it as "Privacy policy")');
  for (const [, hashes, text] of headings.slice(1)) {
    const n = hashes.length;
    assert.match(html, new RegExp(`<h${n} id="[a-z0-9-]+">${reEsc(esc(text))}</h${n}>`), text);
  }
  // Every word of it is there, in order: the page's text with tags taken out is the file's with its markdown
  // marks taken out (the title, which the page words its own way, aside).
  const words = (s) => s.split(/\s+/).filter(Boolean);
  const main = html.split('<main class="doc">')[1].split('</main>')[0].replace(/<nav>.*?<\/nav>|<h1>.*?<\/h1>/g, '');
  const pageText = main.replace(/<\/?(strong|em|code|a)\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const mdText = md.replace(/^# .*$/m, '').replace(/^#{2,6}\s+/gm, '').replace(/^\|[\s:|-]+\|$/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '').replace(/\*\*/g, '').replace(/`/g, '').replace(/\|/g, ' ');
  assert.deepEqual(words(pageText), words(mdText));
});

test('the policy\'s markdown is escaped: HTML in it shows as text, and only http(s), mailto and the site\'s own pages are linked', async () => {
  const { markdownToHtml } = await import('../site/build-pages.js');
  const out = markdownToHtml([
    '## <script>alert(1)</script>',
    '',
    'A <b>tag</b>, an <img src=x onerror=alert(1)> and "quotes" & \'apostrophes\'.',
    '',
    '- [bad](javascript:alert(1)) and [ok](https://example.com/a?b=1&c=2) and `<code>` and **bold <i>**',
    '- https://example.com/"onmouseover="alert(1) and someone@example.com',
    '',
    '| <th> | b |',
    '|---|---|',
    '| <td onclick=x> | **c** |',
  ].join('\n'));
  assert.ok(!/<script|<b>|<img|<i>|<td onclick/.test(out), out);
  assert.ok(out.includes('<h2 id="script-alert-1-script">&lt;script&gt;alert(1)&lt;/script&gt;</h2>'), out);
  assert.ok(out.includes('A &lt;b&gt;tag&lt;/b&gt;, an &lt;img src=x onerror=alert(1)&gt; and &quot;quotes&quot; &amp;'), out);
  assert.ok(!/href="javascript:/i.test(out), 'no javascript: links');
  assert.ok(out.includes('<a href="https://example.com/a?b=1&amp;c=2">ok</a>'), out);
  assert.ok(out.includes('<code>&lt;code&gt;</code>') && out.includes('<strong>bold &lt;i&gt;</strong>'), out);
  assert.ok(out.includes('<a href="mailto:someone@example.com">someone@example.com</a>'), out);
  assert.ok(out.includes('<th>&lt;th&gt;</th>') && out.includes('<td>&lt;td onclick=x&gt;</td>'), out);
  // Only plain tags with href, id or class, each value in double quotes with no quote inside it.
  for (const [, tag, attrs] of out.matchAll(/<([a-z0-9]+)([^>]*)>/g)) {
    assert.ok(['h2', 'p', 'ul', 'ol', 'li', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'strong', 'em', 'code', 'a'].includes(tag), `<${tag}>`);
    assert.match(attrs, /^(\s(href|id|class)="[^"<>]*")*$/, `<${tag}${attrs}>`);
    for (const [, href] of attrs.matchAll(/href="([^"]*)"/g)) assert.match(href, /^(https?:\/\/|mailto:|\/)/, href);
  }
});
