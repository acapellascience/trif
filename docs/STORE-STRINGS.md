# Chrome Web Store: strings (branch store)

Every string people see that this branch adds or changes, exact, old → new. Listed for Tim 2026-11-15; all settled 12-02.
They're in the code meanwhile. **Settled 12-02 (functional, Claude; Tim delegated 12-02):** the side panel's,
the terminal's (setup's steps and wait line, `trif update`), the README's and timsrobot.com's strings below,
checked against the code: as built, but for two changes marked "changed 12-02" (README step 1, /support). The
listing (Summary, Description and its 0.4.0 lines) and the privacy policy: settled 12-02 too (Tim approved the Description). Agent-only text (code comments, test names, `trif doctor`'s internal wording
for agents) isn't listed; doctor's and setup's lines are, since people read them in a terminal.

## How it works (decisions to check)

- **One place for the store ID:** `helper/lib/paths.js` `STORE_EXTENSION_ID` ('' until the first upload) and
  `STORE_LISTED` (false until the listing is public). With the ID, setup writes it into every native host
  manifest (the store's TRIF can reach the helper). Only with both does anything point people at the store:
  setup's steps, doctor's fix lines, the site's "Add to Chrome" button and `timsrobot.com/chrome`. Until then
  everything says Load unpacked, as today. A checkout (`trif setup` linked) always says Load unpacked.
- **Two TRIFs in one Chrome profile** (the unpacked one and the store's, while someone moves): each asks the
  other (only the TRIF IDs the helper names) where it runs mods; the unpacked one stops running mods on the
  sites the store's runs them on, and keeps the rest, so nothing runs twice and nothing stops before the
  store's TRIF has it. Both panels say to remove the unpacked one. Switches and chats don't carry over (Chrome
  keeps each extension's apart); carrying them is a possible follow-up.
- **Updates for store users:** Update in the panel updates the helper; the store's extension updates from the
  store after Google's review. The panel, `trif update` and `trif doctor` say so instead of "TRIF updated".

## Side panel (new)

The "installed twice" notice (red, above the other notices):

| Where | Words |
|---|---|
| Title (both) | **TRIF is installed twice** |
| In the unpacked TRIF | You also have TRIF from the Chrome Web Store. It runs your mods on the sites you’ve turned on there, and this copy (loaded unpacked) runs them on the rest. Turn your sites on there, then remove this copy. |
| Its button | **Remove this copy** (Chrome then asks to confirm) |
| In the store's TRIF, the unpacked one still running some sites | TRIF is also loaded unpacked in Chrome. It runs your mods on the sites you haven’t turned on here yet. Once they’re on here, remove it. |
| In the store's TRIF, the unpacked one running nothing | TRIF is also loaded unpacked in Chrome. It doesn’t run any mods now: remove it. |
| Its button | **Show it** (opens chrome://extensions at the unpacked TRIF) |

Updates, only for the store's TRIF:

| Where | Old | New |
|---|---|---|
| After Update | TRIF updated to 0.3.2 | **TRIF’s helper updated to 0.3.2** + note (while the extension is older): The extension itself updates from the Chrome Web Store. |
| Settings, the update line | TRIF 0.3.2, up to date. | TRIF 0.3.2, up to date. **The extension updates from the Chrome Web Store.** (added to every form of the line) |
| The update card when the extension is behind (`why`, from the helper; as Firefox's) | (none for Chrome) | The extension is still 0.3.1 (the helper is 0.3.2). Chrome updates it from the Chrome Web Store by itself, usually within a day or two of a release. |
| A command the extension doesn't know yet (agent/CLI error tail) | …: reload TRIF on chrome://extensions | …: Chrome updates it from the Chrome Web Store by itself, usually within a day or two of a release |

## Terminal

`trif setup`, next steps, **once the store is listed** (copy installs; the URL is the listing's):

```
  1. Install the extension from the Chrome Web Store (it just opened in Chrome): click "Add to Chrome".
       https://chromewebstore.google.com/detail/<id>
     Already have TRIF loaded unpacked? Install this one too, turn your sites on in it, then remove
     the unpacked one (its side panel says when). Or, to keep loading it unpacked: on chrome://extensions,
     turn on "Developer mode", click "Load unpacked" and choose <folder>
  2. Turn on "Allow User Scripts": … (unchanged)
  3. Check everything with: trif doctor
```

("(it just opened in Chrome)" only when it did: a Mac, at a terminal, Chrome installed.) Unlisted: unchanged.
From a checkout, step 1's first line: old **Install the extension. Until TRIF is on the Chrome Web Store, load
it unpacked:** → new **Install the extension. From a checkout, load it unpacked:**

Setup's wait line: old `Waiting for Chrome: drag the folder onto chrome://extensions…` → with the store:
`Waiting for Chrome: add TRIF from the Chrome Web Store…`

`trif update --install`, when a store TRIF is connected, after "updated TRIF a -> b…":
> The extension from the Chrome Web Store isn't updated here: Chrome updates it by itself once Google has reviewed the new version, usually within a day or two.

`trif doctor`:

| Check | Words |
|---|---|
| The extension line | `extension v0.3.1 on Chrome 142 (from the Chrome Web Store)` / `(loaded unpacked)` / `(loaded unpacked, a test build)` added |
| Install fix (helper not running), once listed | install the TRIF extension and turn it on at chrome://extensions/?id=… (from the Chrome Web Store, <url> (or Load unpacked from <folder>; its ID must be …)) |
| warn: installed twice | TRIF is installed twice in this Chrome profile: from the Chrome Web Store and loaded unpacked (the unpacked one leaves the sites the Web Store's runs mods on to it) · fix: turn your sites on in the Web Store's TRIF (its side panel), then remove the unpacked one: open chrome://extensions/?id=… and click Remove |
| warn: both connected, neither knows (an unpacked one older than 0.4.0) | Chrome has the unpacked TRIF (v…) and the Web Store's (v…) connected: if they're in the same profile, both run your mods · fix: remove the unpacked one in that profile: open chrome://extensions/?id=… and click Remove (turn your sites on in the Web Store's TRIF first) |
| info: store extension behind | the extension is v0.3.1 and the helper v0.3.2: Chrome updates the extension from the Chrome Web Store by itself, usually within a day or two of a release · fix: until it does, anything new in this release that needs the new extension waits (the helper's side works with the older one) |
| Mods too big for the extension, store | wait for Chrome to update TRIF from the Chrome Web Store (it does by itself, usually within a day or two of a release) |
| "Allow User Scripts" off / `trif status` | now opens the connected extension's own chrome://extensions page (the store's ID when it's the store's) |

## README

- Install step 1's last sentence: changed 12-02: "On a Mac it then opens TRIF's page on the Chrome Web Store in
  Chrome (or, to load it unpacked, shows the extension folder in Finder and opens `chrome://extensions`), and
  waits…" → "On a Mac it then shows the extension folder in Finder and opens `chrome://extensions`, ready for you
  to load it unpacked, and waits…" (setup opens the store's page only once `STORE_LISTED` is true: false in
  0.4.0, so 0.4.0's setup never does). When a release turns `STORE_LISTED` on, put the store's page back here.
- Step 2: **Add the extension to Chrome** from the Chrome Web Store: [Add TRIF to Chrome](https://timsrobot.com/chrome).
  (Until the listing is public, that link comes back here: load it unpacked, below.) — then the old Load
  unpacked text as **Or load it unpacked** (from a checkout, or if you'd rather), ending "TRIF's updates
  update this one too."
- New paragraph: **Moving from the unpacked TRIF to the Web Store's** (install it, turn your sites on, remove
  the unpacked one; nothing runs twice meanwhile; switches and chats stay with each).
- Updates: added "That updates the helper and, if you loaded the extension unpacked, the extension too. The
  Chrome Web Store's extension updates from the store, by itself, once Google has reviewed the new version
  (usually within a day or two), so for a while it can be a version behind the helper; the panel says so."
- After go-live: remove the "(Until the listing is public…)" sentence.

## timsrobot.com

- New pages: **/privacy** (store/PRIVACY.md as a page: "Privacy policy", "Last updated: …") and **/support**
  (Installing / If something's wrong / Asking for help: all the words in `site/src/pages.js` SUPPORT).
  /support changed 12-02, to 0.4.0's install (as the README): step 2 "In a terminal (it needs Node 18 or
  newer): `npx timsrobot setup`" → "In a terminal: `curl -fsSL https://timsrobot.com/install.sh | sh` (no
  Node.js needed; with Node 18 or newer, `npx timsrobot setup` works too)"; "`trif doctor`" →
  "`~/.trif/bin/trif doctor`" (`trif` isn't on the PATH unless you add it); the helper-isn't-connected fix "run
  `npx timsrobot setup` again" → "run `curl -fsSL https://timsrobot.com/install.sh | sh` again (it keeps your
  mods and settings)", the panel's own command.
- New: **/chrome** redirects to the listing once it's public, else to the README's install steps.
- Home page footer: **Privacy** now links /privacy (was the GitHub file); new **Support** link.
- Home page button, once listed: **Add to Chrome** (to the listing) in place of **Get it**.

## The privacy policy (store/PRIVACY.md), brought up to 0.3.0

Changed: the date ("November 15, 2026 (TRIF 0.3.0)"); "or mods you add yourself"; "what the extension and its
helper do". Added: the Web Store's own updates; **Mods do what their code does** (style and boxed can't send;
free mods wait for OK; Tim's mods load only from their site, Profile Styler's pictures from X's image server);
rows **Tim's mods**, **Files you drop on the panel**, **Errors from mods**, **Another TRIF in the same
browser**; history and trash (30 days) in Your mods and in Keeping and deleting; the agent's per-site levels and
sensitive sites in Page content; screenshots in Chrome are of the tab you're on (copy windows only with every
site given in Chrome's settings); allowed.json and boxed mods' powers in Settings; **Robotless mode**.

## The store listing

All of `CHROMEWEBSTORE.md`'s Description, single purpose, permission justifications and test instructions
(new, for 0.3.x), in the old listing's voice. The images in `store/images/` (made-up site "The Daily Example",
a sample chat).

## 0.4.0 (merged into release-0.4.0, 2026-12-02): the listing's facts brought up to 0.4.0, settled 12-02

The store work now ships in 0.4.0 (there's no store 0.3.1). These `CHROMEWEBSTORE.md` changes are facts 0.4.0
changed, but they change what the listing says, so they went to Tim: settled 12-02 (Tim approved the Description). Old → new.

Description:

| Where | Old | New |
|---|---|---|
| WHAT YOU NEED, the helper | …talks to: run "npx timsrobot setup" in a terminal (it needs Node 18 or newer). It talks… | …talks to. In a terminal: curl -fsSL https://timsrobot.com/install.sh \| sh (no Node.js needed; with Node 18 or newer, "npx timsrobot setup" works too). It talks… |
| HOW TO USE 1 | Add TRIF to Chrome, then run "npx timsrobot setup" in a terminal. | Add TRIF to Chrome, then install the helper in a terminal: curl -fsSL https://timsrobot.com/install.sh \| sh |
| PRIVACY | The extension talks only to the helper on your own computer. | The extension talks only to the helper on your own computer, and, for a boxed mod you allowed to load data, to the addresses that mod lists. |
| PRIVACY | The helper checks GitHub once a day for TRIF updates. | The helper checks GitHub once a day for TRIF updates and fixes to Tim's mods. **If you pair a phone, the helper talks to it over your local network, encrypted. The microphone button uses Chrome's own speech recognition.** |
| PERMISSIONS, "Block content on any page" | only blocking, never reading. A tab your agent ran code in… | never reading. A tab your agent ran code in can't post, send or save as you until it reloads. **In phone view, the sites in that tab are told it's a phone, so they show their phone pages.** |
| Last line | New in 0.3: three kinds of mods (style, boxed, free); … export and import. | New in 0.4: TRIF on your phone (an iPhone app in beta) and sync with phone; phone view, to make a site's phone mods on your computer; no Node.js needed to install; a better chat box (paste screenshots and files, talk instead of typing, send more while your agent works); edit a mod's code in the panel. (From the CHANGELOG's 0.4.0 summary, approved by Tim 12-02.) |

Reviewer-only fields (the reviewer reads them; changed because 0.4.0's code changed):

| Field | Change |
|---|---|
| nativeMessaging | "The extension makes no network requests itself." → "The extension's only network requests of its own are for a boxed mod the user allowed to load data: read-only GETs, without cookies, to the addresses that mod's header lists." |
| activeTab | adds "or presses TRIF's keyboard shortcut there ("Let TRIF see this tab")" and "and a message the user sends from the side panel can include a screenshot of it" |
| declarativeNetRequest | "Used only to block requests, never to read or redirect them." → two numbered uses, both one tab's session rules: 1) the tab lock's blocking (as before), 2) phone view's User-Agent and client hints, only where TRIF has access |
| Remote code | "…and makes no network requests." → its only requests are boxed mods' data loads, data never run as code; Tim's mods: adds "Fixes to them between TRIF releases also come through the helper, from a feed signed with TRIF's release key (never a new mod, and never over a copy the user changed)." |
| Data usage, Personal communications (why) | adds dictation and pasted files |
| Test instructions | opening line drops "Node.js 18 or newer"; step 1 gives `curl -fsSL https://timsrobot.com/install.sh \| sh` first, `npx timsrobot setup` as the Node way |

## Privacy policy for 0.4.0, settled 12-02

`store/PRIVACY.md` (timsrobot.com/privacy) was right for 0.3.1 and the phone app; these are the changes desktop
0.4.0 needs, committed on release-0.4.0, settled 12-02. The date stays December 2,
2026. Old → new; "…" is text that didn't change.

| Where | Old | New |
|---|---|---|
| Who handles your data, 2 (the helper) | The extension talks only to the helper, through the browser's "native messaging" channel… | The extension talks only to the helper (apart from data a boxed mod you allowed loads, below), through the browser's "native messaging" channel… |
| Network traffic, **Updates** (after "…when you choose to install it.") | GitHub sees an ordinary download request (your IP address and "trif/<version>"); nothing about your mods, pages or chats is sent. You can turn the checks off with… | With the same check it downloads a second public file from there, listing fixes to Tim's mods (below), and the fixed versions, each signed like TRIF's updates and checked before it's used; it's the same for everyone and doesn't say which of Tim's mods you use. Setting up TRIF, or an update that moves it to a newer Node.js, downloads TRIF's own copy of Node.js from nodejs.org, checked against a fingerprint that comes with TRIF. GitHub and nodejs.org see an ordinary download request (your IP address, and "trif/<version>" or, from the install command, curl's name); nothing about your mods, pages or chats is sent. You can turn the checks (both files) off with… |
| Network traffic, new bullet after **Pages you're already on** | (none) | **The microphone, only while you use it.** The side panel's microphone (not in Firefox) turns what you say into text with your browser's own speech recognition, not TRIF's: Chrome sends the audio to Google for that and Edge to Microsoft (another browser, to its own speech service); Safari uses Apple's, which, like Dictation on your Mac, can send it to Apple. That service's own terms and privacy policy apply. TRIF never records or keeps the audio, only the text, which goes into the message box as if you'd typed it. |
| Network traffic, **Mods do what their code does** | …(TRIF's box stops them, unless you allow a power that says otherwise); a free mod can do whatever the page could… | …(TRIF's box stops them, unless you allow a power that says otherwise). One such power lets a boxed mod load data from the addresses its header lists: the extension fetches them itself, without your cookies, and the mod can only choose which of them it loads and when, not put what's on the page into them. A free mod can do whatever the page could… |
| Table, **Tim's mods** | They come with the helper, not the extension, and none is on your computer until you choose its site. | They come with the helper, not the extension (fixes between releases come from GitHub, signed: see Updates above), and none is in your mods folder until you choose its site. |
| Table, files row | **Files you drop on the panel** \| When you drop one | **Files you drop on or paste into the panel** \| When you drop or paste one |
| Table, **Page content**, When | Only when your agent asks, while working on a request from you, and only on sites you turned TRIF on for… | When your agent asks, while working on a request from you, and with each message you send from the side panel; only on sites you turned TRIF on for… |
| Table, **Page content**, Where it goes | Passed through the helper to your agent. Screenshots are saved… | Passed through the helper to your agent. Each message you send from the side panel carries what's in view as you press Send: a screenshot of the visible part of the page (never on a sensitive site), an outline of it (its elements and their text) and the text you've selected, going to your agent with your message. Screenshots are saved… |
| Table, **Your chat messages** | Your messages go through the helper to your agent. | Your messages, with what was in view and the files you attached (above), go through the helper to your agent. |
| Your coding agent, the prompt-injection paragraph (after "…its commands get no network access.") | (none) | If your organization's settings for your agent would loosen those walls, TRIF stops the run and says so, and it goes on without them only if you choose to. |
| Sharing and sale | …your AI provider, when you send a request through your own agent; and, in the phone app,… | …your AI provider, when you send a request through your own agent; your browser's speech service, when you use the side panel's microphone; and, in the phone app,… |
| Opening paragraph (12-02, at the merge with main) | This policy explains what the extension and its helper do with your data. … The only thing that ever reaches its developer, Tim Blais, is a problem report, and only when you fill in the report form and press Send. | This policy explains what the extension, its helper and the phone app do with your data. … Nothing reaches its developer, Tim Blais, unless you choose to send it: a problem report, only when you fill in the report form and press Send, or, from the phone app's beta, feedback through TestFlight. |
| Network traffic, the list's first line (12-02) | …the only network traffic TRIF causes is: | …the only network traffic TRIF causes on your computer is (the phone app's is under "The TRIF browser app (phone)" below): |
| The TRIF browser app (phone), first paragraph (12-02) | The TRIF developer receives nothing from it except a problem report you choose to send. | The TRIF developer receives nothing from it except a problem report you choose to send, or feedback you send through TestFlight (below). |

Checked and left as they are: "TRIF collects nothing"; nothing sent "on its own"; no sync or remote storage
(storage.session is the browser's memory); Robotless mode (no message box, so no microphone); screenshots'
30 days (the in-view ones are in the same folder); reading organization settings (local files, read only,
nothing sent); problem reports (unchanged but for log line cutting); Tim's mods "only load things from the
site they're on" (none uses the load power); Keeping and deleting (the Node copy and the fixes feed are in
`~/.trif/`).
