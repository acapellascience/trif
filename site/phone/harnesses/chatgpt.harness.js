// ==WebMod==
// @name          ChatGPT
// @kind          harness
// @description   Turns chatgpt.com into a TRIFbot: fills TRIF's request into the message box (you press Send), watches the reply and hands its code blocks to TRIF.
// @match         https://chatgpt.com/*
// @home          https://chatgpt.com/
// @version       1.0
// @harness       1
// @slots         chat, robot, quick, project, watch
// @conversation  ^/(c|uc)/[^/]+|^/g/g-p-[^/]+/c/[^/]+
// @provisional   ^(/g/g-p-[^/]+)?/c/local-chatgpt(:|%3A)
// @project-page  ^/g/g-p-[^/]+(/project)?/?$
// @project-id    ^/g/(g-p-[0-9a-f]{32}|g-p-[^/]+)
// @project-limit 8000
// @project-saves person
// @effort        Medium
// @code-line     yes
// ==/WebMod==
//
// chatgpt.com's page, as TRIF knows it (11-16 to 11-22; signed-in markup seen in the Simulator with Tim's account and
// in saved pages, nothing sent): what TRIF's chat kit (trif.kit) needs to know of it. The kit does the filling, the
// watching and TRIF's own things; this file only says where chatgpt.com keeps them. It never presses Send.
//
//   - The message box: #prompt-textarea, a ProseMirror ("Ask ChatGPT") in form[data-chatgpt-composer]; its Send
//     button[data-testid="send-button"] / #composer-submit-button / a type=submit "Send" (signed in, 11-19), "Send
//     prompt" before; the voice button [data-testid="composer-speech-button"]. A file's tile is a
//     span.group/composer-attachment; a picture's, signed in (11-19), a div[role=button].composer-attachment-surface
//     named by its aria-label and its img's alt ("(n)" before the extension on a name used before). Logged out, its
//     file inputs take pictures only; on Tim's phone (11-16) a pasted file went in as its text (the kit then tries
//     the file input and a drop).
//   - Messages: [data-message-author-role="user"|"assistant"]; its mobile page (11-16) li[data-message-role], the
//     reply's li marked data-message-complete when done, a pause of seconds mid-reply while it searches or thinks.
//     Redesigned 11-20, signed in: no author roles, no article. Each message starts with a heading for screen readers,
//     h4[data-conversation-role="user"|"assistant"] ("You said:", "ChatGPT said:"), a child of the message's own box,
//     which is also [data-chatgpt-search-unit-key="…:user"|"…:assistant"]; the reply's text in [data-response-body] >
//     [data-markdown-text-style="assistant-message"]; one turn, div[data-talvt-turn-state] ("complete" seen), holds
//     both, inside [data-turn-key] / [data-virtualized-turn]; a "Thinking" line, [data-response-starting], before the
//     reply's first words; the person's own pictures "User attachment". Stop: "Stop streaming",
//     data-testid="stop-button", "Stop generating" before, since 11-20 a plain "Stop" in the composer's form, where
//     Send was. Code in a widget ([data-code-block] around a pre).
//   - Conversations /c/<id>, /uc/<id> logged out, a project's /g/g-p-<id>-<name>/c/<id>; a new conversation's first
//     address is a provisional /c/local-chatgpt:<uuid> (%3A in the address), replaced by its own once the server has
//     it. The page it leaves stays in the document, display:none (the kit reads only the page shown).
//   - Its own suggested prompts on a new chat ([class*="home-suggestions"]) are hidden: noise beside TRIF's greeting.
//   - A canvas over the chat ([data-testid="canvas"], …/canvas).
//   - Projects: the side bar's + (button[data-app-action-sidebar-project-create], "Add new project"; the side bar
//     opened first) opens "Create project" (#chatgpt-project-name); instructions in the project's options → Project
//     settings, saved by the person's Save.
//   - The thinking effort (Tim 11-22): button[aria-label="Select ChatGPT model"][data-selected-reasoning-effort]
//     showing "Medium" (signed in, 11-20), or a ModelPickerTrigger; its menu, per OpenAI's help (11-22): one entry
//     with a Thinking slider, Plus Instant / Medium / High, Pro up to Extra High, Free and Go Instant and "Think".

/** The last reply isn't marked finished yet: the mobile page's li without data-message-complete; the 11-20 page's
 *  turn whose data-talvt-turn-state isn't a finished word (what it says while writing isn't known); a "Thinking" line. */
const TURN_ENDED = /complete|done|finish|idle|error|fail|stop|cancel|interrupt|abort/i;
function incomplete(k) {
  const all = k.all('li[data-message-role="assistant"]');
  const last = all[all.length - 1];
  if (last && !last.hasAttribute('data-message-complete')) return true;
  const turns = k.all('[data-talvt-turn-state]');
  const turn = turns[turns.length - 1];
  if (turn && !TURN_ENDED.test(turn.getAttribute('data-talvt-turn-state') || '')) return true;
  return k.anyLive('[data-response-starting]');
}

/** TRIF's pills on chatgpt.com's tiles: a file's span (its picture and name hidden, the label before them, its
 *  remove button kept); a picture's tile signed in (Tim, 11-19: "the ChatGPT page still doesn't condense the
 *  screenshot into a pill": a fixed box with the picture on a layer inside it and the remove button over its corner;
 *  the box made a pill, nothing clipped, the picture's layer hidden); and its Send in TRIF's green (Tim, 11-14). */
const PIC = '[class*="composer-attachment-surface"][role="button"][aria-label]';
function css({ pills, pageOnly }) {
  const words = (on, list) => Object.entries(list).map(([k, w]) => `
    ${on}span[data-trif-chip="${k}"][class*="composer-attachment"]::before, ${on}div[data-trif-chip="${k}"]${PIC}::before { content: "${w}"; }`).join('');
  return words('', pills) + words(':root[data-trif-pageonly] ', pageOnly) + `
    button[data-testid="send-button"]:not(:disabled), #composer-submit-button:not(:disabled),
    button[aria-label="Send"]:not(:disabled), button[data-testid="composer-speech-button"], button[aria-label*="voice" i] {
      background: #34d399 !important; background-color: #34d399 !important; border-color: transparent !important;
    }
    button[data-testid="send-button"]:not(:disabled), #composer-submit-button:not(:disabled), button[aria-label="Send"]:not(:disabled),
    button[data-testid="composer-speech-button"], button[aria-label*="voice" i] { color: #04291c !important; }
    :is(button[aria-label="Send"], button[data-testid="composer-speech-button"], button[aria-label*="voice" i]) svg { color: #04291c !important; }
    span[data-trif-chip][class*="composer-attachment"] { width: auto !important; height: auto !important; }
    span[data-trif-chip][class*="composer-attachment"] > .composer-attachment-surface.flex { display: none !important; }
    span[data-trif-chip][class*="composer-attachment"]::before {
      display: inline-block; padding: 7px 16px; border-radius: 999px; background: #e3f7ee; color: #0f6b4a;
      font: 600 13px/1.2 -apple-system, system-ui, sans-serif; white-space: nowrap;
    }
    div[data-trif-chip]${PIC} { min-height: 0 !important; max-width: none !important; max-height: none !important; overflow: visible !important;
      background: none !important; box-shadow: none !important; border: 0 !important; }
    div[data-trif-chip]${PIC} > span { display: none !important; }
    div[data-trif-chip]${PIC}::before {
      display: inline-block; padding: 7px 16px; border-radius: 999px; background: #e3f7ee; color: #0f6b4a;
      font: 600 13px/1.2 -apple-system, system-ui, sans-serif; white-space: nowrap;
    }
    :root[data-trif-tone="dark"] :is(span[data-trif-chip][class*="composer-attachment"], div[data-trif-chip]${PIC})::before { background-color: rgba(52, 211, 153, 0.16); color: #34d399; }`;
}
/** TRIF's robot before the pills' words (url: the robot as a CSS picture). */
function robotCss(url) {
  return `
    span[data-trif-chip][class*="composer-attachment"]::before, div[data-trif-chip]${PIC}::before {
      display: inline-block; background-image: ${url}; background-repeat: no-repeat; background-size: 16px 16px;
      background-position: 12px center; padding-left: 34px !important; }`;
}

const P = {
  editor: 'div.ProseMirror[contenteditable="true"], #prompt-textarea',
  composer: 'div.ProseMirror, #prompt-textarea',
  composerAround: 'form[data-chatgpt-composer], .ProseMirror',
  user: '[data-message-author-role="user"], [data-message-role="user"], :has(> [data-conversation-role="user"]), [data-chatgpt-search-unit-key$=":user"]',
  reply: '[data-message-author-role="assistant"], [data-message-role="assistant"], :has(> [data-conversation-role="assistant"]), '
    + '[data-chatgpt-search-unit-key$=":assistant"], [data-response-body], [data-markdown-text-style="assistant-message"]',
  turn: '[data-turn-key], [data-virtualized-turn], [data-message-author-role="user"], [data-message-role="user"]',
  messages: '[data-message-author-role], [data-message-role]',
  stop: 'button[aria-label="Stop streaming"], button[aria-label="Stop generating"], button[data-testid="stop-button"], form button[aria-label="Stop"]',
  send: 'button[data-testid="send-button"], #composer-submit-button, button[aria-label="Send prompt"], button[aria-label="Send"], button[aria-label="Send message"]',
  incomplete,
  watchAttributes: ['data-message-complete', 'data-talvt-turn-state'],
  tiles: 'span[class*="group/composer-attachment"]',
  pictureTile: PIC,
  codeBlocks: '[data-code-block]',
  viewer: '[data-testid="canvas"]',
  viewerRoute: /\/canvas\b/i,
  convo: /\/(?:c|uc)\/[^/?#]+/,
  provisional: /^\/c\/local[-%:]/i,
  ownPicture: /user attachment/i,
  brand: /chatgpt|openai/i,
  css,
  robotCss,
  chipStyled: ['[class*="composer-attachment"]'],
  // (on chatgpt.com itself only: a stand-in's suggestions are measured around, not hidden)
  hide: () => (/(^|\.)chatgpt\.com$/.test(location.hostname) ? [...document.querySelectorAll('[class*="home-suggestions"]')] : []),
  projectName: '#chatgpt-project-name',
  projectCreate: 'button[data-app-action-sidebar-project-create]',
  openSidebar: true,
  effortButton: 'button[aria-label="Select ChatGPT model"], button[data-selected-reasoning-effort], button:has([class*="ModelPickerTrigger"])',
  effortAttr: 'data-selected-reasoning-effort',
};

return trif.kit.chat(P);
