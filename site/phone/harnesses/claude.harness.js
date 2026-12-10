// ==WebMod==
// @name          Claude
// @kind          harness
// @description   Turns claude.ai into a TRIFbot: fills TRIF's request into the message box (you press Send), watches the reply and hands its code blocks to TRIF.
// @match         https://claude.ai/*
// @home          https://claude.ai/new
// @version       1.1
// @harness       1
// @slots         chat, robot, quick, project, watch
// @conversation  ^/chat/[^/]+
// @project-page  ^/(code/)?project/[^/]+/?$
// @project-id    ^/(?:code/)?project/([^/]+)
// @project-new   /projects/create
// @project-moved ^/code/project/[^/]+/?$
// @project-limit 16000
// @project-saves self
// ==/WebMod==
//
// claude.ai's page, as TRIF knows it (11-13 to 11-22; logged-in markup seen on Tim's phone and in saved pages): what
// TRIF's chat kit (trif.kit) needs to know of it. The kit does the filling, the watching and TRIF's own things; this
// file only says where claude.ai keeps them. It never presses Send.
//
//   - The message box: a ProseMirror editor (div.ProseMirror, data-testid="chat-input"); its attachments' row
//     [data-cds="MessageAttachments"], each tile [data-testid="file-thumbnail"] or a [data-cds^="MessageAttachments…"]
//     of its own (a PDF's shows only "PDF"); a picture-preview tile [class*="group/thumbnail"]; the Send
//     button[aria-label="Send message"][data-testid="chat-input-send"], painted on a layer inside it
//     ([data-cds-part="paint"]) until 12-10, since then on its own ::before (background: var(--fill)); the voice
//     button[aria-label="Use voice mode"][data-testid="voice-mode-button"].
//   - The person's messages [data-testid="user-message"]; a reply .font-claude-response (.font-claude-message before),
//     marked data-is-streaming="true" while it's written, with "Stop response" meanwhile. Code blocks since 11-18:
//     pre.code-block__code > code.language-js with a code of line numbers inside (the kit reads code without them).
//   - Conversations /chat/<id>; a new chat /new. A file a reply attaches opens in a viewer over the chat (an
//     artifact, a file viewer), sometimes at /chat/<id>/files/… or /artifacts/….
//   - Signed in (11-19), its greeting is no heading: "Hello, night owl" with its starburst, a div of display type.
//   - Projects: /projects/create (a "New project" dialog); since 11-22 a project's page is /code/project/chan_<id>, its
//     instructions in Project settings → Memory, a box that saves itself (no Save button), its "Tell Claude what to
//     change or remove" composer (a message to Claude, with its own Send) never touched. The left side bar is the
//     person's chat list and is never opened.

/** claude.ai's Context tree row for the project's instructions (11-22: li[data-testid=overview-library-tree-row], its
 *  key ending "group:instructions:instructions"); its last words say what's there ("None yet" when nothing). */
function instructionsRow() {
  return [...document.querySelectorAll('li[data-testid="overview-library-tree-row"][data-row-key$="group:instructions:instructions"]')].find((r) => !r.closest('nav')) || null;
}
const rowSays = (r) => { const b = r ? r.querySelectorAll('bdi') : []; return b.length > 1 ? b[b.length - 1].textContent.trim() : ''; };

/** claude.ai's 11-22 project page, one step a round (each control once): Project settings open → its Memory tab; else
 *  the Context tree's "Project instructions" row (its name: the row opens Project settings; never its "Actions for"
 *  menu); its Instructions group folded → unfolded; the side panel on Threads → Context; the side panel shut → "Toggle
 *  side panel"; else the project's own "More options for <name>" (its name from "<name>, rename project"), whose menu's
 *  settings item the kit finds. 'wait' while the settings are open at Memory (nothing behind them is pressed). Never
 *  the left side bar ("Show sidebar", nav): the person's chats. */
function openSettings(tried, k) {
  const { shownNow, wordsOf, press } = k;
  const tabs = [...document.querySelectorAll('[role="tablist"][aria-label="Settings sections"]')].find(shownNow);
  if (tabs) {
    const mem = [...tabs.querySelectorAll('[role="tab"]')].find((t) => /^memory$/i.test(wordsOf(t)));
    if (mem && mem.getAttribute('aria-selected') !== 'true' && !tried.has(mem)) { tried.add(mem); press(mem); return 'Memory'; }
    return 'wait';
  }
  const off = (el) => el && shownNow(el) && !tried.has(el) && !el.closest('nav, [data-trif]');
  const row = instructionsRow();
  const rowShown = !!row && shownNow(row);
  const group = [...document.querySelectorAll('li[data-testid="overview-library-tree-row"][data-row-key$="group:instructions"]')].find(shownNow);
  const name = [...document.querySelectorAll('button[aria-label]')].map((b) => /^(.+), rename project$/i.exec(b.getAttribute('aria-label') || '')).find(Boolean);
  const buttons = [...document.querySelectorAll('button, [role="tab"]')];
  const steps = [
    [row && row.querySelector('bdi'), 'Project instructions'],
    [group && group.getAttribute('aria-expanded') === 'false' && group.querySelector('[data-testid="overview-library-tree-caret"]'), 'Instructions'],
    [!rowShown && buttons.find((b) => /^context$/i.test(wordsOf(b)) && off(b)), 'Context'],
    [!rowShown && !buttons.some((b) => /^(context|threads)$/i.test(wordsOf(b)) && shownNow(b)) && buttons.find((b) => /^toggle side panel$/i.test(b.getAttribute('aria-label') || '') && off(b)), 'Toggle side panel'],
    [name && buttons.find((b) => b.getAttribute('aria-label') === `More options for ${name[1]}` && off(b)), 'More options'],
  ];
  for (const [el, why] of steps) if (el && off(el)) { tried.add(el); press(el); return why; }
  return null;
}

/** TRIF's pills on claude.ai's tiles: a file's card ([data-cds-card-body], its words after it), a picture-preview or
 *  PDF tile ([class*="group/thumbnail"]: a fixed box made a pill, its insides hidden, the remove button kept: Tim,
 *  11-14); and its Send in TRIF's green, on the layer it paints (Tim, 11-14). Dark by the page's own colours where the
 *  message box is (data-trif-tone, set by the kit), not the phone's setting. */
function css({ pills, pageOnly }) {
  const words = (on, list) => Object.entries(list).map(([k, w]) => `
    ${on}[data-trif-chip="${k}"] [data-cds-card-body]::after,
    ${on}[data-trif-chip="${k}"][class*="group/thumbnail"] > div:first-child::before { content: "${w}"; }`).join('');
  return words('', pills) + words(':root[data-trif-pageonly] ', pageOnly) + `
    button[data-testid="chat-input-send"]:not(:disabled) [data-cds-part="paint"], button[aria-label*="voice" i],
    button[data-testid="chat-input-send"]:not(:disabled):not([aria-disabled="true"])::before {
      background: #34d399 !important; background-color: #34d399 !important; border-color: transparent !important;
    }
    button[data-testid="chat-input-send"]:not(:disabled):not([aria-disabled="true"]) { --fill: #34d399 !important; }
    button[data-testid="chat-input-send"]:not(:disabled), button[aria-label*="voice" i] { color: #04291c !important; }
    button[aria-label*="voice" i] svg { color: #04291c !important; }
    [data-trif-chip] [data-cds-card-body] { padding: 6px 14px !important; flex-direction: row !important; align-items: center !important; }
    [data-trif-chip] [data-cds-card-body] > div { display: none !important; }
    [data-trif-chip] [data-cds-card-body]::after {
      font: 600 13px/1.2 -apple-system, system-ui, sans-serif; color: #0f6b4a; white-space: nowrap;
    }
    [data-trif-chip] .cds-card-fill { background: #e3f7ee !important; }
    [data-trif-chip][class*="group/thumbnail"] > div:first-child {
      width: auto !important; height: auto !important; min-width: 0 !important; min-height: 0 !important;
      border-radius: 999px !important; border: 0 !important; box-shadow: none !important; background: #e3f7ee !important;
      padding: 7px 16px !important; font: 600 13px/1.2 -apple-system, system-ui, sans-serif; color: #0f6b4a; white-space: nowrap;
    }
    [data-trif-chip][class*="group/thumbnail"] > div:first-child > * { display: none !important; }
    :root[data-trif-tone="dark"] [data-trif-chip] .cds-card-fill { background: rgba(52, 211, 153, 0.16) !important; }
    :root[data-trif-tone="dark"] [data-trif-chip] [data-cds-card-body]::after { color: #34d399; }
    :root[data-trif-tone="dark"] [data-trif-chip][class*="group/thumbnail"] > div:first-child { background: rgba(52, 211, 153, 0.16) !important; color: #34d399; }`;
}
/** TRIF's robot before the pills' words (url: the robot as a CSS picture). */
function robotCss(url) {
  return `
    [data-trif-chip] [data-cds-card-body]::after, [data-trif-chip][class*="group/thumbnail"] > div:first-child::before {
      display: inline-block; background-image: ${url}; background-repeat: no-repeat; background-size: 16px 16px;
      background-position: 0 center; padding-left: 22px !important; }`;
}

const P = {
  editor: 'div.ProseMirror[contenteditable="true"]',
  composer: 'div.ProseMirror, [data-testid="chat-input"]',
  composerAround: '.ProseMirror',
  user: '[data-testid="user-message"]',
  reply: '[data-is-streaming], .font-claude-response, .font-claude-message',
  streaming: '[data-is-streaming="true"]',
  turn: '[data-testid="user-message"]',
  stop: 'button[aria-label="Stop response"]',
  send: 'button[aria-label="Send message"], button[data-testid="chat-input-send"]',
  watchAttributes: ['data-is-streaming'],
  tiles: '[data-testid="file-thumbnail"], [data-cds^="MessageAttachments"]:not([data-cds="MessageAttachments"])',
  tileRow: '[data-cds="MessageAttachments"]',
  viewer: '[data-testid*="artifact" i], [data-testid*="file-viewer" i], [data-testid*="file-preview" i], [data-testid*="code-viewer" i], '
    + '[class*="artifact-panel" i], [class*="file-viewer" i], [id*="artifact" i], section[aria-label*="artifact" i]',
  viewerRoute: /\/(files|artifacts?)\b/i,
  convo: /\/chat\/[^/?#]+/,
  brand: /claude|anthropic/i,
  css,
  robotCss,
  chipStyled: ['[class*="group/thumbnail"]', ':has([data-cds-card-body])'],
  neverFill: '[data-testid="project-memory-composer"], [role="group"][aria-label^="Tell Claude" i]',
  openSidebar: false,
  openGuide: openSettings,
  guideSaved: () => rowSays(instructionsRow()),
};

return trif.kit.chat(P);
