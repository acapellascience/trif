# Tim's Robot Internet Fixer (TRIF)

Customize any website by asking your coding agent. Open the TRIF side panel in Chrome (or Firefox, or
Safari), say what you want ("hide the trending sidebar", "only show people I follow"), and your agent
writes a small mod that runs every time that site loads. Mods are small files on your computer; switch each one off
and on from the side panel.

TRIF uses the coding agent you already have (Claude Code or Codex), on your own account, or an open model
through Codex (see [Open models](#open-models)).
TRIF collects nothing: the only thing that ever reaches its developer is a problem report you choose to send.

**Beta.** Expect rough edges, and please send feedback.

**It used to be called WebMods.** Version 0.2.0 renamed it and moved some things. Updating moves your
mods to `~/.trif` (and leaves `~/.webmods` as a link to it, so keep that link), and TRIF's own settings,
logs and screenshots to `~/Library/Application Support/TRIF`, where your agent can't read them. The
command is now `trif` (`webmods` still works). In Chrome and Firefox the extension, its settings and your
switches stay as they were; in Safari, install the new TRIF.app (see Safari below).

## What you need

- A Mac (or Linux, or Windows 10/11: see [Windows](#windows)).
- Google Chrome 138 or newer (or Firefox 153, or Safari 27.2: see below).
- A coding agent: [Claude Code](https://claude.com/claude-code) (you can log in from the side panel), or
  [Codex](https://github.com/openai/codex) 0.138 or newer (`brew install codex`, then `codex login` in a terminal).
  Pick one in the side panel's settings when you have both (each site's chat keeps its own choice of
  agent and model). If you use an Anthropic or OpenAI API key instead of logging in, save it with `trif agent key --agent claude --set-key` (or `--agent codex`):
  it's kept in your Mac's Keychain, and TRIF adds it to the agent's requests itself, so neither the agent
  nor its commands ever get it. (A key you put in TRIF's `config.json` before moves there by itself.)
  - Or an open model, on your computer or from a provider like OpenRouter, through Codex: see
    [Open models](#open-models).

## Install

These steps install the latest release, **0.3.1**. GitHub's `main` branch is where work in progress
lands: it can have features the release doesn't (and new bugs), so don't install from a checkout of it
unless you're working on TRIF.

1. **Install the helper.** In a terminal:

   ```sh
   curl -fsSL https://timsrobot.com/install.sh | sh
   ```

   You don't need Node.js: this brings TRIF's own copy, kept in `~/.trif/runtime` and used only by
   TRIF (it doesn't change a Node you have, or your PATH). Already have Node 18 or newer?
   `npx timsrobot setup` does the same (npx asks once whether to install the package: type `y`). If you
   were sent a file (`timsrobot-0.3.1.tgz`) instead, run this from the folder it's in (it needs Node):

   ```sh
   npx --yes --package ./timsrobot-0.3.1.tgz trif setup
   ```

   This creates `~/.trif` (your mods live in `~/.trif/sites`) and connects it to Chrome. It's safe to run
   again. On a Mac it then shows the extension folder in Finder and opens `chrome://extensions`, ready
   for you to load it unpacked, and waits, saying as each of the next steps gets done (Ctrl-C skips
   that).

2. **Add the extension to Chrome** from the Chrome Web Store:
   [Add TRIF to Chrome](https://timsrobot.com/chrome). (Until the listing is public, that link comes
   back here: load it unpacked, below.)

   <a id="load-it-unpacked"></a>**Or load it unpacked** (from a checkout, or if you'd rather): on
   `chrome://extensions`, turn on **Developer mode** (top right), then drag the `extension` folder from
   the Finder window onto the page. (Or click **Load unpacked**, press ⌘⇧G and paste: setup put the
   folder's path, `~/.trif/app/extension`, on your clipboard.) TRIF's updates update this one too.

   **Moving from the unpacked TRIF to the Web Store's:** install the Web Store's, turn your sites on in
   its side panel, then remove the unpacked one. While you have both, the unpacked one leaves the sites
   the Web Store's runs mods on to it, so nothing runs twice, and both side panels say what's left to do.
   (Each keeps its own switches and chats: Chrome keeps every extension's apart.)

3. **Allow it to run mods.** On the **TRIF setup** tab that opens, click **Open TRIF’s Chrome
   settings** and turn on **Allow User Scripts**.

4. **Pick Tim's mods, if you want them.** The same tab lists the mods Tim made for a few sites (X,
   Google, Amazon, Instagram): tick the sites you want and click **Add these**, or **Start with none**.
   Nothing of his is on your computer until you do, and you can add any site's later in **Settings** in
   the side panel.

5. **Open the side panel.** Click the TRIF icon in the toolbar (pin it from the puzzle-piece menu). If
   it asks you to log in to Claude, click **Log in** and follow the steps.

### Firefox

TRIF also runs in Firefox 153 or newer. Open Firefox once before installing the helper, so setup finds
it (or run `curl -fsSL https://timsrobot.com/install.sh | sh -s -- --browser firefox`, or
`~/.trif/bin/trif setup --browser firefox` if TRIF is already installed). If Firefox was open during setup, quit it
completely and reopen it. Then open
[trif-firefox.xpi](https://github.com/acapellascience/trif/releases/latest/download/trif-firefox.xpi)
in Firefox and click **Add** to install the add-on (if Firefox downloads it instead, drag the file onto
a Firefox window). On the TRIF tab Firefox opens, click **Allow user scripts** (the TRIF sidebar, from
its toolbar button, offers it too).

Chrome and Firefox can both be open: they share your mods, and each sidebar or side panel chat works
on its own browser. Switching a mod off is per browser.

### Safari (Mac, test builds)

TRIF runs in Safari 27.2 or newer on a Mac. It isn't available as a download yet: you build it from a
checkout of this repo, and until it's signed by Apple it only runs on the Mac it was built on. So for now
this is for trying it out:

1. From a checkout of this repo, `node scripts/build-safari.js` (needs Xcode) makes
   `dist/safari-app/TRIF.app`. Open it once: it adds the TRIF extension to Safari.
2. `curl -fsSL https://timsrobot.com/install.sh | sh -s -- --browser safari` starts the Safari bridge, a small background program
   Safari's extension talks to (Safari can't start the helper itself the way Chrome does). It starts again
   whenever you log in.
3. In Safari: Settings → Advanced, tick "Show features for web developers"; Settings → Developer, tick
   "Allow unsigned extensions" (Safari turns this off whenever it quits); Settings → Extensions, tick
   TRIF and allow it on every website.
4. Click the TRIF toolbar button. Safari has no side panel, so the panel opens in a window of its own,
   following the tabs of the window you opened it from.

**Upgrading from WebMods in Safari:** do steps 1 to 3 with the new TRIF.app (the old WebMods app looks for
TRIF's key in the old place, so it can't connect any more). Safari sees TRIF as a new extension, so its
chats, switches and sites start over (your mods are still in `~/.trif/sites`). Then untick WebMods in
Settings → Extensions and delete the old WebMods app.

### Windows

TRIF's extension, helper and `trif` command work on Windows 10 and 11, in Chrome, Edge, Brave and Firefox.
In PowerShell, run:

```powershell
irm https://timsrobot.com/install.ps1 | iex
```

then follow its next steps (the extension folder is `%USERPROFILE%\.trif\app\extension`). You don't need
Node.js: this brings TRIF's own copy, kept in `~\.trif\runtime` and used only by TRIF. Already have Node 18
or newer? `npx timsrobot setup` does the same, in PowerShell or Command Prompt. Setup adds `~\.trif\bin` to
your PATH: open a new terminal afterwards to use `trif`. `trif uninstall` takes TRIF off again (your mods and
settings stay unless you add `--all`).

Chats from the side panel work with Claude Code and Codex. On Windows TRIF gives them no shell: they
change mods with file tools and run TRIF's commands through a tool of TRIF's, inside a fence TRIF builds on
your computer the first time (with the C# compiler that comes with Windows). Log in to your coding agent in
a terminal first (`claude`, then `/login`; or `codex login`): logging in from the panel isn't there on
Windows yet. Open models can't be used from the panel on Windows yet; in a terminal in `~\.trif` they work
as anywhere.
API keys you save with `trif agent key` go to Windows Credential Manager.

## Using it

- TRIF is off on every site until you turn it on there: the side panel says "The robot is off."
  and a "Fix <site>" button that turns it on (the first time, your browser asks for that site's
  permission: TRIF never asks for every site). Until then nothing from TRIF runs on the site or reads
  it, not even a mod for all sites, and agents (in the panel or a terminal) can't touch its tabs. The
  power button at the top of the panel turns it on and off.
- Go to a site, open the side panel, and tell it what to fix. The agent looks at the page,
  writes a mod, and reloads the tab so you can see it. Keep chatting to adjust it.
- Each mod has a switch in the side panel, so you can turn it off without deleting it. Its trash icon
  deletes it, leaving a line in the chat with an Undo; deleted mods stay in `~/.trif/trash` for 30 days (`trif restore`
  brings one back). A mod can run on
  several sites (a badge says how many): its switch in the side panel is for the site you're on, and
  the Setup page has a switch for the whole mod and one for each site.
- To change every site at once (dark mode everywhere, say), just ask. The mod waits for your **Allow**,
  like any side-panel mod that reaches beyond the site you're on.
- A side-panel agent can only touch the site you opened it on. If it writes a mod that would also run on
  other sites, or one that changes what the site receives, that mod waits for you to click **Allow**.
- Some mods are easier for a site to notice than others. A badge says so: **detectable** (for example, it
  hides ads, so they never report being seen) or **changes requests** (the site could see unusual
  traffic). The agent tells you before it builds anything in the second group.
- Standing instructions for your agent ("talk like a caveman", "don't bring up detectability") go in
  the box in the side panel's settings (the gear). Every chat reads them, and so does Claude Code when
  you run it in `~/.trif`. They're saved in `~/.trif/instructions.md`.
- Commands: `/model sonnet` (or `opus`, `haiku`, `default`: Opus for Claude Code, Codex's own for Codex) switches the model, `/clear` starts a new
  chat, `/compact` shrinks a long conversation, `/context` shows how full it is, `/help` lists these.

### On your phone

TRIF is also a browser app for your phone (iPhone only for now, in beta). It runs your phone mods, makes new
ones, and syncs them with TRIF on your computer. To get it, open Settings in the side panel and, under
**Connect a phone**, click **Get it**. How it all works: [Using TRIF on your phone](docs/PHONE-GUIDE.md).

### Tim's starter mods

Optional: the setup page asks, site by site, before adding them (or `trif setup --examples [sites]`;
Settings in the side panel can add any site's later). They're small files in `~/.trif/sites` (style mods,
boxed mods and a few free mods), which you can read first ([examples/sites](examples/sites)). TRIF starts on
for each of Google, X, Amazon and Instagram you add, and the mods start off: switch each one on in the side
panel on its site.

- **Google:** AI Banisher (no AI Overview, AI Mode or Gemini promo), Just Results (no sponsored results
  or extra sections), DVD Logo (the logo on the home page bounces around like an old DVD screensaver), and
  Oppish (Google in Oppish).
- **X:** **Detox Timeline**: Home is just the people you follow, newest first, with no ads or suggestions. It
  starts as plain as it gets (only original text posts from people who follow you back); the **Filters**
  menu turns each kind back on (reposts, quotes, replies, links, videos, images, non-mutuals…). It also hides the
  trends column, tidies post pages, and turns Explore into a plain search field. Rainbow Rave, for fun.
- **Amazon:** Simple Home (just a search box) and Simple Shopping (results show only picture, price and
  stars; no sponsored items, ads or recommendations).
- **Instagram:** Only Following (no suggested posts or ads), Hide Reposts, Hide AI, and
  Desaturate (colours down to 35%).

## Open models

Instead of Claude Code or Codex's own models, a chat can run on an **open model**: one on your own
computer, or one from a provider like OpenRouter, with your own key. It runs through Codex, so you need
Codex installed (`brew install codex`), but not an OpenAI account. In the side panel's Settings, pick
**Open model (via Codex)** as the agent, then where the model comes from, then the model. (From a
terminal: `trif agent open-model --provider ollama|lmstudio|openrouter|custom --model <name>`, and
`trif agent run --agent codex-oss "…"`.) It works within the same walls as any chat: only the site
you're on, no internet for its commands.

Be warned: small local models are much weaker at this kind of work than Claude Code or Codex. They
misread pages, skip checks and give up early. The bigger hosted ones (Qwen3-Coder, GLM, DeepSeek, Kimi)
do better.

**On your computer, with Ollama.** Nothing leaves your computer.

1. Install Ollama: `brew install ollama` (then `ollama serve`), or the app from [ollama.com](https://ollama.com).
2. Get a model: `ollama pull gpt-oss:20b` (about 14 GB; it wants about 16 GB of free memory, so a Mac
   with 32 GB). Others worth trying, if you have room: `qwen3-coder:30b`, `gpt-oss:120b` (big),
   `devstral`, `gemma4`. The panel lists what you've installed, these first.
3. In Settings: Open model (via Codex) → From: Ollama → Model.

**On your computer, with LM Studio.** Download a model in [LM Studio](https://lmstudio.ai) (gpt-oss 20B
is a good start), start its server (Developer tab, or `lms server start`), then pick LM Studio in Settings.

**OpenRouter** (or another provider). Make a key at [openrouter.ai](https://openrouter.ai). In
Settings pick From: OpenRouter, paste the key in the **API key** field and click **Save**, then pick a
model (the cheapest, gpt-oss-120b, cost under half a cent per message in testing; Qwen3-Coder 480B about
5 cents). From a terminal: `trif agent open-model --provider openrouter --set-key` (it asks for the key
without showing it, or reads it from stdin; `--remove-key` removes it).

The key is kept in your Mac's **Keychain** (on Linux, your keyring, through `secret-tool`), and nowhere
else: not in TRIF's files, not in the extension. Before each chat the helper reads it and adds it to
Codex's requests itself, through a small proxy on your Mac that only lives for the chat, so neither Codex
nor your agent's commands ever get it, and it's kept out of TRIF's logs. The panel only ever shows
whether a key is saved.

**Don't export API keys in your shell profile** (`export OPENROUTER_API_KEY=…` in `~/.zshrc`). Every
program you start from a terminal then carries the key in its environment, and on a Mac any program of
yours can read other programs' environments, a chat agent's sandboxed commands included. If you had
one there for TRIF, save the key as above, delete the `export` line, and open new terminals (and restart
anything started from the old ones, Chrome included if you launched it from a terminal). `trif doctor`
warns when it sees such a variable. Keep a spending limit on the key anyway.

A **Custom URL** works for any server that speaks OpenAI's Responses API; once its address is set you
can save a key for it the same way (each server has its own), and with a key its address must be
`https://` unless it's on this computer.

`trif doctor` checks the setup: Ollama or LM Studio running, the model installed, the key saved in the
Keychain (without showing it).

## Updates

When a new version is out, the TRIF panel says so: click **Update** to install it, or **What's new**
to read what changed first. In Settings, **Install updates automatically** lets it update by itself when
no chat is running (it's off unless you turn it on). That updates the helper and, if you loaded the
extension unpacked, the extension too. The Chrome Web Store's extension updates from the store, by
itself, once Google has reviewed the new version (usually within a day or two), so for a while it can be
a version behind the helper; the panel says so. Firefox updates the add-on itself, like any other
add-on, about once a day; if the panel says the add-on is older than the rest of TRIF, open about:addons,
click the gear, then **Check for Updates**. From a terminal: `~/.trif/bin/trif update` (or
`update --install`).

Updates are signed: TRIF installs only versions signed with its release key, so a copy from anywhere
else is refused.

TRIF runs on its own copy of Node, and an update brings a new one when TRIF needs it. If you installed
TRIF before it had its own (with `npx timsrobot setup`), the next update downloads it once (about 30 MB)
and moves TRIF onto it; the Node you installed is left alone, and TRIF no longer needs it.

Tim's mods can also get fixes between TRIF releases, checked along with TRIF's updates and signed the same
way. With **Install updates automatically** on, a mod you haven't changed gets the new version (marked
"updated", switched off until you turn it on); otherwise its row offers **Use the new version**. A mod you
changed is never replaced, and a new version that can do more than the one TRIF shipped waits for your OK.
If the check fails, Settings says why under the update status. `"checkForUpdates": false` in config.json
stops both checks.

## If something's wrong

```sh
~/.trif/bin/trif doctor
```

checks every piece and says how to fix what's broken. Common fixes:

- **"Helper isn't connected"**: quit the browser completely and reopen it. If that doesn't help, run
  `curl -fsSL https://timsrobot.com/install.sh | sh` again (it keeps your mods and settings), then restart
  the browser.
- **Mods don't run**: make sure **Allow User Scripts** is on (step 3), then reload the page.
- **Claude Code isn't found**: install it, then run `~/.trif/bin/trif setup` in the same terminal.
- **"rg" Not Opened** while Codex works: a search tool that ships with Codex hasn't been checked by
  Apple. It's harmless: click Done (Codex works without it).

Still stuck? **Report a problem** (in the panel's Settings, or on the "helper isn't connected" notice)
opens the report form at [timsrobot.com/report](https://timsrobot.com/report) with your setup and recent
errors filled in (no names, email addresses or full page addresses). Nothing is sent until you press
Send. `trif report --open` does the same from a terminal; the form also works on its own.

To use the `trif` command directly (as your agent does), add it to your PATH:

```sh
echo 'export PATH="$HOME/.trif/bin:$PATH"' >> ~/.zshrc
```

## Uninstall

```sh
~/.trif/bin/trif uninstall
```

removes TRIF's helper, its `trif` command, its own Node and its connections to your browsers. Your mods
(`~/.trif`) and settings stay, so installing TRIF again picks them up; `trif uninstall --all` deletes
those too, with your paired phones and the API keys TRIF saved. Then remove the extension from
`chrome://extensions` (Firefox: about:addons; Safari: delete TRIF.app).

If `trif` is already gone, by hand: remove TRIF from `chrome://extensions` (Firefox: about:addons;
Safari: delete TRIF.app). Remove the API keys you saved from the Keychain (Keychain Access lists them as
"TRIF API key" and "TRIF open model key"). Then delete:

- `~/.trif`, your mods and TRIF's files (keep a copy of `~/.trif/sites` if you want your mods later),
  and `~/.webmods`, the link to it, if you used TRIF when it was called WebMods;
- TRIF's private folder, with its settings, logs and screenshots: `~/Library/Application Support/TRIF`
  (on Linux, `~/.local/state/trif`; on Windows, `%LOCALAPPDATA%\TRIF`, and the registry keys named
  `com.webmods.helper` under `HKEY_CURRENT_USER\Software\…\NativeMessagingHosts`);
- `~/Library/Caches/TRIF` (chats' mailboxes; on Linux `~/.cache/trif`);
- the file that lets each browser start TRIF's helper, `com.webmods.helper.json`: in
  `~/Library/Application Support/Google/Chrome/NativeMessagingHosts` (Chrome's, which Arc reads too) and,
  for Firefox, `~/Library/Application Support/Mozilla/NativeMessagingHosts` (for Chromium, Brave, Edge or
  Arc, also in `NativeMessagingHosts` in that browser's folder in `~/Library/Application Support`, Arc's
  in `Arc/User Data`; on Linux, in `~/.config/<browser>/NativeMessagingHosts` and
  `~/.mozilla/native-messaging-hosts`);
- `/usr/local/bin/trif`, if setup linked it there;
- if you used Safari, its bridge: `launchctl bootout gui/$(id -u)/com.timsrobot.trif.safari-bridge`, then
  delete `~/Library/LaunchAgents/com.timsrobot.trif.safari-bridge.plist`.

## Privacy

Your mods and chats stay on your computer. A chat's agent can read your mods folder, `~/.trif`, and your
agents' skill folders (read only), but not TRIF's settings, logs or other sites' screenshots, which are
kept apart, in `~/Library/Application Support/TRIF`. When you ask for a change, your coding agent reads the page
you're on, and sends what it reads to its provider (Anthropic for Claude Code, OpenAI for Codex, the provider
you picked for an open model; nobody for a model on your own computer) under that provider's
terms. See [store/PRIVACY.md](store/PRIVACY.md).

## Security

How TRIF keeps an agent that reads the web, and the mods it writes, from acting as you, and what's still
open: [docs/SECURITY.md](docs/SECURITY.md). A shorter brief for reviewers, on the three kinds of mod and
what each one guarantees: [docs/SECURITY-TIERS.md](docs/SECURITY-TIERS.md). Found a hole? Please send it
through [timsrobot.com/report](https://timsrobot.com/report), not a public issue.

## For developers

How the pieces fit together, and the full CLI, are in [docs/PROTOCOL.md](docs/PROTOCOL.md). Run the tests
with `node --test --test-concurrency=2 --test-timeout=120000`.

Before a release, also run the end-to-end browser suite, which installs the npm package into a scratch
home and drives a throwaway Firefox (and Chrome for Testing) profile through setup, the panel, switches,
Detox Timeline and real agent runs, saving screenshots:
`node tests/e2e/run.js firefox --agent --codex --upgrade-from <previous release .tgz>`. It never touches
your real browsers, profiles or `~/.trif`. What it covers and what stays manual (Safari, a real X
timeline, look and feel): [docs/TESTING.md](docs/TESTING.md).

`node scripts/build-extension.js firefox` builds the Firefox add-on into `dist/firefox` (try it with
`npx web-ext run -s dist/firefox`). Firefox only keeps signed add-ons installed; sign it as unlisted with
`npx web-ext sign -s dist/firefox --channel unlisted` and your addons.mozilla.org API key.

### Trying the code in this checkout in each browser

With `trif setup` run from this checkout (it links the helper here), every browser's helper runs
this folder's code from its next start. The extension itself loads differently in each browser:

- **Chrome:** chrome://extensions, the reload button on TRIF (it's loaded unpacked from `extension/`).
- **Firefox:** `node scripts/build-extension.js firefox`, then about:debugging#/runtime/this-firefox →
  **Load Temporary Add-on…** → `dist/firefox/manifest.json`. It stands in for the installed TRIF
  (same add-on ID) until Firefox quits; build and load again after changes.
- **Safari:** `node scripts/build-safari.js`, open `dist/safari-app/TRIF.app` once, then Safari →
  Settings → Developer → **Allow unsigned extensions** (off again whenever Safari quits), and untick and
  tick TRIF in Settings → Extensions. `trif setup --browser safari` once, for its bridge.

### timsrobot.com

`site/` is the report form's website, a Cloudflare Worker: `node site/dev.js` runs it locally (reports
are printed instead of emailed); see [site/README.md](site/README.md) to deploy it.

### Releasing

`node scripts/release.js <version>` makes a release, after a `## <version>` section in
[CHANGELOG.md](CHANGELOG.md) (that text is what the panel shows as "What's new"). It checks everything,
bumps the version, runs the tests, builds both extensions and the npm package, has Mozilla sign the
Firefox add-on, makes the beta zips (from `beta/`), and writes the update feeds in `updates/`. Then it asks
before publishing: a tagged commit, a GitHub release with the files, and the feeds last. `--dry-run`
builds everything into `dist/release/<version>` and publishes nothing. It also writes `install.sh`, the no-Node
installer filled in with this release's package and the Node pins in `helper/runtime.json`, each pinned by
SHA-256, into `site/src/install.js` once the published package checks out: timsrobot.com/install.sh serves it
after the site is deployed from that commit (never a file on the GitHub release). `node scripts/release.js refresh-runtime --dry-run`
shows the pins for the newest Node of the pinned major (without `--dry-run` it rewrites
`helper/runtime.json`; commit that before releasing).

Two things it doesn't do, both yours: **rename the GitHub repo** from `acapellascience/WebMods` to
`acapellascience/trif` before releasing 0.2.0 (package.json points installs at the new name; the script
stops while the git remote and package.json disagree), then check that the old
`raw.githubusercontent.com/acapellascience/WebMods/main/updates/…` URLs redirect, since installs from
before the rename fetch updates there; and **publish `trif` on npm** (`npm publish` the release's .tgz),
which `npx timsrobot setup` above needs. The script also stops while CHANGELOG.md has a non-empty
"## Unreleased" section.

It needs, on the releasing Mac: `gh auth login`; the addons.mozilla.org API key and secret in the
keychain as `trif-amo-issuer` and `trif-amo-secret`; and the release signing key, made once with
`node scripts/release.js keygen` (private half in the keychain as `trif-release-key`, public half in
`helper/lib/release-key.js`). Back the private key up: installs only accept updates signed with it.
Installs also refuse a feed signed more than 8 weeks ago, so with no release for about six weeks, run
`node scripts/release.js refresh-feed` (it signs updates/latest.json and updates/mods.json again, nothing
else changed) and push `updates/` on main. To ship a fixed or improved shipped mod without a release, bump
its `@version`, commit it on main, and run `node scripts/release.js mods-feed` (`--dry-run` first; `--only
<ids>` to pick): it signs updates/mods.json with every shipped mod changed since the last release, and asks
before committing and pushing it.
(Keychain items under their WebMods-era names, `webmods-amo-issuer`, `webmods-amo-secret` and
`webmods-release-key`, are found too.)
