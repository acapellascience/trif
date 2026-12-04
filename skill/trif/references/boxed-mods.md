# Boxed mods and their powers

<!-- Cut from TRIF's agent guide (BOXED.md in helper/workspace/) by skill/build.js: don't edit here. -->

> From TRIF's own guide for coding agents. Where it says `trif <command>`, that's TRIF's command line on the
> user's computer: use it if you have it (Claude Code with TRIF installed). If you don't, do the same with your own
> tools: references/live-test.md says how. "The side panel" is TRIF's, and "a side-panel run" is TRIF's own chat,
> not you.

When a style mod can't do it but the mod doesn't need the page's own code.

## Boxed mods: when a style mod isn't enough

A boxed mod is JavaScript that TRIF runs in its own sandbox, not in the page: the language plus TRIF's API,
and nothing else (no `window`, `document`, `fetch`, storage). It can't send, navigate or click by itself, so
it never waits for the user's OK. Use it for logic, new elements, animation or drawing; a free mod only for
what needs the page's own code.

```js
// ==WebMod==
// @name        Calm feed
// @description Hides promoted posts and marks long threads
// @match       https://x.com/*
// @boxed
// @risk        1 hides promoted posts, so their ad impressions never report
// ==/WebMod==
// ==Style==
// {
//   "css": [".trif-box-long { outline: 2px solid var(--color); }"],
//   "settings": { "color": { "type": "colour", "value": "#ffe696" }, "longAt": { "type": "number", "value": 3, "min": 1, "max": 20 } }
// }
// ==/Style==
trif.observe('article', (post) => {
  if (post.text.includes('Promoted')) return post.hide();
  if (post.findAll('[data-testid=tweetText]').length > trif.style.longAt) post.classes.add('trif-box-long');
});
```

Fixed CSS, hides and tweakable values go in the style section (AGENTS.md); `trif.css` is for CSS the code
works out; `trif.settings` for what the mod keeps as it runs. The code runs inside an async function (top-level
`return` and `await` work). `trif check` lists anything you used that isn't there.

**`trif`**: `css(text, {shadow?: hostSelector})` (returns `{remove}`), `hide(sel)`, `observe(sel, fn,
{attributes?})` (each match now and later; returns stop), `changes(sel, fn)` (batches of changed elements),
`text(sel, fn)` (replace text), `wrap(sel, /re/, fn)` (split text into your own elements), `onUrl(fn)`,
`ready`, `loaded`, `settings(key, defaults)` (→ `{value, save}`, per site, up to 1 MB), `style`, `log`,
`warn`, `error`.

**`page`**: `find`, `findAll`, `create(tag)` (harmless tags: `div`, `span`, `a`, `button`, `img`, lists,
tables, `canvas`, …), `createSvg(tag)`, `on(type, fn)` (input events as plain data; `visibilitychange`,
`pagehide`, and custom events named in `// @events`), `url`, `title`, `width`, `height`, `scrollX/Y`, `root`,
`body`, `prefersDark`, `prefersReducedMotion`, `matchMedia(q)`, `elementFromPoint(x, y)`, `styleSheets()`.
A `<script src>`'s text is empty in the box: to read a site's code, fetch it with `trif run --page` or open
its URL with `trif navigate`. An empty result doesn't mean the feature isn't there.

**Elements** are stand-ins: `text`, `innerText`, `setText`, `attr`, `setAttr`/`removeAttr` (safe attributes:
`title`, `role`, `hidden`, `alt`, `aria-*`, `data-trif-box-*`, `trif-box-` ids; links only `#…` or an address
already on the page; images only `data:`/`blob:` or one the page shows), `classes` (add/remove `trif-box-`
classes), `style(prop[, value])`, `hide`/`show`, `find`, `closest`, `parent`, `children`, `append`/`prepend`/
`before`/`after`, `remove`, `clone`, `rect()` and the size properties, `animate(keyframes, timing)`,
`onResize`, `onVisible`, `on(type, fn)`; on your own elements also pointer capture, `focus`, and drag and drop.

**Events**: `type`, `key`/`code`, modifiers, `x`/`y`, `deltaX/Y`, `button`, `target`, `preventDefault()`. On your
own elements `preventDefault()` is free; on the page's own events it works only for an event your header's
`block-events` names (`keydown`, `click(button.cancel)`), else it does nothing and `trif logs` says so once.

**`canvas()`** on your own `<canvas>`: 2D drawing, gradients, `drawImage` (your canvases and the page's
images), `getImageData`/`putImageData`, `toDataURL`.

Also: timers, `requestAnimationFrame`, `Math`, `Date`, typed arrays, `URL`, `Intl`, `TextEncoder`/`Decoder`,
`structuredClone`, `atob`/`btoa`, `performance.now()`.

Limits to know:
- Name only your own things: `trif-box-` ids and classes, `data-trif-box-*`. Never change the page's ids,
  classes or framework attributes.
- No selector `\` escapes; no `value` attribute or `:autofill` in selectors.
- The page's forms and fields are its own: you can hide them, not move or overwrite them.
- Keys are reported only outside fields and editors; editors' contents are invisible and can't be written.
- Source with `import(` or an HTML comment marker is refused, even in a string.
- If no power covers what's needed, say so and write a free mod; don't contort the boxed one.

### Powers: what a boxed mod can ask for

One exception goes in the header, `// @powers sound, read-drafts`. TRIF holds the mod until the user
approves that set once; an update that adds a power waits again. The quiet ones (`sound`, `controls`,
`mods`, `preload`, `embeds`, `media`) don't make it wait alone. **Ask only for powers the mod uses.** Data from
another server is `load`; anything else on the network (posting, a socket) is a free mod's, whose requests
follow the page's Content Security Policy.

- `sound`: `trif.audio()`: `tone()`, `play(dataUrl)`, oscillator/gain/filter/delay/panner/noise/buffer nodes,
  `render()` offline. Sounds only from embedded `data:audio`. Starts after the user clicks or types.
- `controls`: your own `input` (range, color, checkbox, number, text), `select`, `label`; `.value`, `setValue`,
  `on('input')`. Never in the page's forms.
- `keys`: key events wherever the focus is, except fields and editors.
- `read-drafts`: what the user types in the page's fields and editors (never passwords or cards).
- `write-drafts`: `setValue`/`setText` on the page's fields and editors, as the user types (not while they
  press Send); no addresses that weren't already there. Usually with `read-drafts`.
- `site-data`: `trif.filterResponse(urlGlob, (data, {url}) => data)`: the site's JSON responses, before the
  page sees them. **Take out, reorder and move whole items only**: each value you keep stays where the site
  put it (a whole object or list may move intact into a list, or up in place of what it was inside); nothing
  moves between fields or items, else TRIF keeps the original and `trif errors` says where. Synchronous. Also `trif.filterEmbedded(sel, fn)` and
  `trif.filterGlobal(name, fn)` for globals named in the header.
- `page-data`: `el.pageData('props.…' | 'fiber.…')`: React data behind an element, as a plain copy.
- `search-box`: `trif.searchBox({placeholder})`; Enter goes to the header's address
  (`// @powers search-box https://example.com/search?q={query}`).
- `media`: `play`, `pause`, `setMuted`, `setVolume`, `seek`, `.media` on the page's video and audio.
- `go-to`: `trif.goTo(path)` to paths listed in the header, or a link's address on the page.
- `click`: `el.click()` on what the header names, with words the user reads:
  `// @click "Show more": button.more`. Never form submits or links to other sites.
- `block-events`: `trif.block(type, fn?)` hides events named in the header from the site.
- `page-events`: `trif.signal(name, detail)` for the header's signal names.
- `site-storage`: `trif.storage('local'|'session'|'cookie')` for keys named in the header (never login
  keys); `// @migrate localStorage key` brings a free version's data into settings.
- `rewrite-requests`: TRIF rewrites the site's own requests as the header says
  (`// @powers rewrite-requests HomeTimeline variables.sort=Top→Recent`); existing fields and values only.
- `image-variants`: `trif.imageVariant(img)`: another size of a picture, by the header's literal change.
- `edit-uploads`: `trif.onUpload((canvas) => canvas)` to edit pictures the user attaches.
- `embeds`: `trif.embed(link)`: a play button for a linked video, from the header's player.
- `load`: `await trif.load(url, {as})` → `{ok, status, type: 'json' | 'text', data}`: data from another server, fetched by TRIF
  outside the page (the page's CSP doesn't apply), GET with no cookies. The header lists each address whole:
  `// @powers load https://tweetstack.app/api/feed?cursor={next_cursor}&limit=[20|50]`; a part that changes is
  `[words]`, `{min-max}` (at most 1000 apart) or `{key}` (what that server last sent back under that key; `null` ends it). At
  most 1024 forms an address; all local or all on the internet; https; 2 MB, 15 s, 30 a minute; no redirects.
  Nothing the mod read can go into an address. Not in Safari or the phone apps yet.
- `local-fonts`: `await trif.localFonts()` after a click.
- `preload`: `el.loadSooner()` on lazy images.
- `mods`: `trif.channel(name)` to talk to your other boxed mods on the page.

**A feed from another service, with `load`** (a tab of its own on x.com, say). The answers' shape here is made
up: read the service's own documentation, and `trif.log` what comes back the first time.

```js
// ==WebMod==
// @name        Archive feed
// @description The Community Archive's feed, beside the timeline
// @match       https://x.com/*
// @boxed
// @powers      load https://tweetstack.app/api/feed?cursor={next_cursor}&limit=[20|50]
// ==/WebMod==
const box = page.create('section');
box.setAttr('id', 'trif-box-archive');
const more = page.create('button');
more.setText('More');
let next = null; // (the cursor tweetstack.app last sent: the only one TRIF lets back into an address)
const load = async () => {
  const q = next ? `&cursor=${encodeURIComponent(next)}` : '';
  const { ok, status, data } = await trif.load(`https://tweetstack.app/api/feed?limit=20${q}`);
  if (!ok) return trif.warn('the archive answered', status);
  for (const post of data.posts || []) {
    const p = page.create('p');
    p.setText(`${post.author}: ${post.text}`);
    more.before(p);
  }
  next = data.next_cursor;
  if (!next) more.hide();
};
more.on('click', () => load().catch((e) => trif.error(e.message)));
box.append(more);
trif.observe('[data-testid=primaryColumn]', (col) => { if (!page.find('#trif-box-archive')) col.prepend(box); });
await load();
```

Some pairs warn the user on the hold (`trif check` says which). A mod's act can be refused while another
boxed mod on the site has a power that would make a warned pair; the user approves the site's combined set
once. Don't add unused powers to get around that.
