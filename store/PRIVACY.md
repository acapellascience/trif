# TRIF privacy policy

Last updated: December 2, 2026

Tim's Robot Internet Fixer (TRIF, called WebMods before version 0.2.0) is a browser extension (for
Chrome, Firefox and Safari) that runs website customizations ("mods") written by **your own coding
agent** (for example Claude Code or OpenAI Codex) on your own computer, or mods you add yourself. It
also has a phone app, TRIF browser (in beta), covered in "The TRIF browser app (phone)" below. This
policy explains what the extension, its helper and the phone app do with your data. In short, **TRIF
collects nothing.** Nothing reaches its developer, Tim Blais, unless you choose to send it: a problem
report, only when you fill in the report form and press Send, or, from the phone app's beta, feedback
through TestFlight.

## Who handles your data

There are three parties:

1. **The TRIF extension**, running in your browser.
2. **The TRIF helper**, a small program you install on your computer. The extension talks only
   to the helper (apart from data a boxed mod you allowed loads, below), through the browser's "native
   messaging" channel (in Safari, a connection to the helper on your own computer, 127.0.0.1). Neither
   goes over the network.
3. **Your coding agent** (Claude Code, Codex…). It runs on your computer under your own account with
   its AI provider (for example Anthropic or OpenAI), or with a model you chose (see "Open models"
   below). The helper starts it when you send a message in the TRIF side panel.

The TRIF developer is none of these at run time. There is no TRIF account, analytics, telemetry,
automatic crash reporting, advertising or tracking of any kind. Neither the extension nor the helper
sends anything about you, your pages or your mods to the developer or anyone else on its own. Apart
from your agent's own traffic (below), the only network traffic TRIF causes on your computer is (the phone
app's is under "The TRIF browser app (phone)" below):

- **Updates.** The helper checks for a newer TRIF about once a day by downloading a small public file
  from GitHub (`raw.githubusercontent.com`), and downloads the new version from GitHub when you choose to
  install it. With the same check it downloads a second public file from there, listing fixes to Tim's
  mods (below), and the fixed versions, each signed like TRIF's updates and checked before it's used;
  it's the same for everyone and doesn't say which of Tim's mods you use. Setting up TRIF, or an update
  that moves it to a newer Node.js, downloads TRIF's own copy of Node.js from nodejs.org, checked against
  a fingerprint that comes with TRIF. GitHub and nodejs.org see an ordinary download request (your IP
  address, and "trif/<version>" or, from the install command, curl's name); nothing about your mods,
  pages or chats is sent. You can turn the checks (both files) off with `"checkForUpdates": false` in
  TRIF's `config.json` (`~/Library/Application Support/TRIF/config.json` on a Mac). If you installed the
  extension from the Chrome Web Store, Chrome updates it from there, as it does for any extension
  (Google's terms apply to that). In Firefox, the browser itself checks a similar public file on GitHub
  for new versions of the add-on, as it does for any add-on.
- **Pages you're already on.** In Chrome, a screenshot of a tab you're not looking at loads that page
  again (see the table below). Nothing goes anywhere the page wouldn't go by itself.
- **The microphone, only while you use it.** The side panel's microphone (not in Firefox) turns what you
  say into text with your browser's own speech recognition, not TRIF's: Chrome sends the audio to Google
  for that and Edge to Microsoft (another browser, to its own speech service); Safari uses Apple's, which,
  like Dictation on your Mac, can send it to Apple. That service's own terms and privacy policy apply.
  TRIF never records or keeps the audio, only the text, which goes into the message box as if you'd
  typed it.
- **Mods do what their code does.** A mod runs on the sites it's for, like the page's own scripts. Style
  mods and boxed mods can't send anything anywhere (TRIF's box stops them, unless you allow a power that
  says otherwise). One such power lets a boxed mod load data from the addresses its header lists: the
  extension fetches them itself, without your cookies, and the mod can only choose which of them it loads
  and when, not put what's on the page into them. A free mod can do whatever the page could, and TRIF
  asks before running a new or changed one whose code it finds can send or act. Tim's mods (below) only load things from the site they're on:
  Profile Styler, for one, loads people's profile pictures again from X's own image server.
- **The phone link, only if you pair a phone.** While a phone is paired, the helper talks to it over
  your local network, encrypted; see "TRIF on your computer (the phone link)" below.
- **Problem reports, only when you send one.** "Report a problem" opens the report form at
  timsrobot.com/report with details from TRIF filled in: version numbers, setup checks, the mods for
  the site you're on, and recent errors, with your name, email addresses and full page addresses removed.
  You see exactly what's included and can leave it out. Nothing is sent until you press Send. Then the
  report, what you typed, the email address you give (if any) and your browser's name go to the
  developer by email. They're used only to fix problems and to reply to you, and kept until the problem
  is fixed and you've had a reply, then deleted; ask at privacy@timsrobot.com to have a report deleted
  sooner. To stop floods of reports, the form counts how many come from your IP address in a minute;
  the address isn't stored.

## What the extension handles, and why

| Data | When | Where it goes |
|---|---|---|
| **Your mods** (JavaScript files, with the sites each one runs on) | Always | Read from a folder on your computer (`~/.trif/sites/`) by the helper. The extension keeps a copy in the browser's local extension storage so mods work before the helper connects. The helper keeps each mod's earlier versions (for Undo and Restore) in `~/.trif/history/` and deleted mods in `~/.trif/trash/`, each for 30 days. **Export** writes a mod to a folder you choose; nothing else leaves the folder unless you send it somewhere. |
| **Tim's mods** (mods the developer wrote, for X, Google, Amazon and Instagram) | Only the sites you tick | They come with the helper, not the extension (fixes between releases come from GitHub, signed: see Updates above), and none is in your mods folder until you choose its site. Each starts switched off until you turn it on, and an updated one starts off again. They're files in your mods folder like your own: read, change or delete them. |
| **Files you drop on or paste into the panel** | When you drop or paste one | Saved in that site's mods folder (`~/.trif/sites/<site>/files/`) for your agent to use, which can send them to its AI provider like anything else it reads. Delete them there. |
| **Tab addresses and titles** | When the side panel is open, and when your agent asks | The side panel uses them to show the mods and chat for the current site. Your agent gets them when it lists tabs or targets one. |
| **Page content**: visible text, screenshots, the result of scripts the agent runs on the page, and errors or log messages from mods | When your agent asks, while working on a request from you, and with each message you send from the side panel; only on sites you turned TRIF on for and where you let your agent look (each site's "Agent" setting: Off, Look, Ask first or Run code; sensitive sites such as email, banking and password managers start blocked) | Passed through the helper to your agent. Each message you send from the side panel carries what's in view as you press Send: a screenshot of the visible part of the page (never on a sensitive site), an outline of it (its elements and their text) and the text you've selected, going to your agent with your message. Screenshots are saved in TRIF's private folder (below), one folder per site, and deleted after 30 days. In Firefox a screenshot can be of a tab you're not looking at. In Chrome, a screenshot is of the tab you're looking at, after you click TRIF's toolbar button there. Only if you've given TRIF access to every site (in Chrome's settings for it; TRIF itself asks site by site), for a tab you're not looking at your agent can ask for a copy of the page: TRIF loads the page again, with your cookies (so signed in as you), in a window of its own that shows for a moment at the edge of your screen, captures it and closes it; it refuses addresses that look like one-time links (sign-in, confirm, unsubscribe). |
| **Recorded network requests** (address, method, status, request body and response text) | Only on sites where you or your agent turn recording on. It's off by default. | Kept in the page's memory and cleared on every reload. Passed to your agent when it asks. These can include sensitive data such as login tokens, so turn recording on only where you need it. |
| **Your chat messages** in the side panel, and your agent's replies | When you use the side panel | Your messages, with what was in view and the files you attached (above), go through the helper to your agent. The chat history for each site is saved in the browser's local extension storage. The helper keeps a record of each of the last 50 agent runs (what the agent saw and said) in its private folder. |
| **Errors from mods** (messages and line numbers, when a mod breaks) | When a mod on a page breaks | The browser's local extension storage, so the mod's row can say it broke. They go to your agent only when you ask it to fix the mod. |
| **Settings**: chosen agent and model (for each site's chat), which mods you switched off, which sites TRIF is on for, blocked, or being recorded, what your agent may do on each site, and the powers you allowed boxed mods | When you change them | The browser's local extension storage. The helper's own settings, including open-model choices (provider, model, server address; never the key), are in `config.json` in its private folder; the mods you allowed to send or act, in `~/.trif/allowed.json`. |
| **Another TRIF in the same browser** (the one loaded unpacked and the Chrome Web Store's, while you move from one to the other) | While both are installed | Each tells the other, inside the browser, which sites it runs mods on, so no mod runs twice. Nothing leaves the browser. |

TRIF doesn't use browser sync storage, cookies, or any remote storage. **Robotless mode** (Settings in the
side panel) runs your mods with no agent at all: then nothing goes to any AI provider.

**The private folder.** The helper keeps its settings, logs, agent run records and screenshots in
`~/Library/Application Support/TRIF` on a Mac (`~/.local/state/trif` on Linux), outside the folder your
agent works in. Side-panel agents can't read it.

## Your coding agent and its AI provider

When you ask your agent for a change, it reads the page it needs, which can include the text,
address and screenshots described above, and sends it to **its own AI provider** to do the work.
This is the same as any other time you use that agent, and it's covered by **that provider's terms
and privacy policy**, not by TRIF:

- Claude Code (Anthropic): https://www.anthropic.com/legal/privacy
- Codex (OpenAI): https://openai.com/policies/privacy-policy

The agent uses your own login, or an API key you saved. A saved key is kept in your Mac's Keychain (on
Linux, your keyring) and nowhere else: before each chat the helper reads it and adds it to the agent's
requests itself, through a small proxy on your computer that lasts only for that chat, so the agent and
its commands never get it, and it's kept out of TRIF's files and logs. Those requests, with whatever
page content your agent sends, then go from the helper to the provider: Anthropic or OpenAI. TRIF never
sees your login, and the TRIF developer receives no copy of anything.

Avoid asking the agent to work on pages that show information you don't want to send to your AI
provider, such as banking or medical records. The agent only reads pages while it is working on
something you asked for.

**Open models.** If you pick "Open model (via Codex)", your agent's requests go to the
model you chose: to **Ollama or LM Studio on your own computer**, in which case nothing leaves your
computer; or to **OpenRouter** or **another server you name** (a custom URL), with the key you saved
(kept and sent as above), under that provider's terms.

Web pages can contain text written to mislead AI agents ("prompt injection"). TRIF limits what
the agent can do, with walls your operating system enforces: it can change mods only for the site
you're on, run TRIF commands only on that site's tabs, read the TRIF folder and your agents' skill
folders (read only) but not TRIF's private folder or the rest of your home folder, and its commands get
no network access. If your organization's settings for your agent would loosen those walls, TRIF stops
the run and says so, and it goes on without them only if you choose to. But TRIF commands can run scripts
in that site's tabs, so review what the agent does on sensitive sites.

## The TRIF browser app (phone)

TRIF browser is a web browser for your phone with TRIF built in (iPhone only for now, in beta through Apple's
TestFlight). It has **no TRIF account, no analytics, no advertising, no tracking and no crash reporting**, and it
contains no third-party code that collects anything. It comes with no chatbot built in and sends nothing to any AI
until you set one up and ask. The TRIF developer receives nothing from it except a problem report you choose to send,
or feedback you send through TestFlight (below).

### What stays on your phone

- **Your browsing:** your tabs, your history (addresses, page titles and times, up to the last 20,000 pages), and the
  websites' own cookies and storage, as in any browser. History and tabs aren't included in your phone's backups.
  History's Clear deletes it. If you import history (Safari's or Chrome's exported History.json, a
  file you choose), it's added only after you tap Add.
- **Your mods and harnesses**, their versions and their on/off switches, and which sites you've connected TRIF on.
- **Chats with More** (below) and their settings.
- **API keys you add** (for Claude API, OpenAI API or OpenRouter): kept in the phone's Keychain, only on this phone
  (never in iCloud Keychain or a backup), and sent only to that key's own service.
- **TRIF's log** (what went wrong recently: which pages loaded, mod errors, memory warnings, and how many cookies each
  site has, never their contents). It stays on the phone unless you send it in a report or share it yourself, and what
  leaves is a shortened copy (below).
- **Speech:** the microphone button turns what you say into text on the phone itself. No audio leaves the phone.
  (On some iOS versions Apple downloads its own speech model the first time; iOS may also show its own line about
  speech data and Apple, which TRIF can't change.)
- **The on-phone model** ("On this iPhone"), once downloaded, runs on the phone. What you ask it, and the page it
  reads, never leave the phone.

### When you ask for a change

On a site where you haven't connected TRIF, nothing of TRIF's mods or chats touches the page. On a connected site,
when you ask for a change, TRIF gathers **your request, the page's address, an outline of its text (each part's words
and where it is on the page), and a screenshot**, plus, for a mod you're changing, that mod's code and errors. It goes
**only to the one you set up and chose**, and nowhere until you ask. The first time on each route, TRIF shows what it
sends and to whom, and sends nothing unless you tap Continue:

- **A chatbot's website, with a harness you added** (below): the chatbot's own site, opened inside TRIF, signed in to
  **your own account** with it. TRIF puts your request and the page's details in its message box; **you** tap its
  Send. TRIF never presses Send, and never reads or uses your sign-in. The site may receive the screenshot and the
  outline as soon as they're in its box, before you tap Send (the first-time notice says so). What you send is covered
  by that service's own terms and privacy policy, as if you'd used its website yourself. Its pages share the app's
  cookies with your other tabs, as one browser does. Without a harness, a chatbot's site is an ordinary tab: TRIF
  puts nothing in it (TRIF can copy its request for you to paste there yourself; the copy stays on this phone).
- **More, with an API key:** sent straight to that service (api.anthropic.com, api.openai.com or openrouter.ai) with
  your key, when you send. With OpenAI, TRIF asks it not to store the conversation. Covered by that service's terms.
- **More, My computer:** sent over your Wi-Fi, encrypted, to the computer you paired (below), where your own coding
  agent does the work; that agent sends it on to its own AI provider, as on the computer (see "Your coding agent and its
  AI provider").
- **More, On this iPhone:** stays on the phone. No notice: nothing leaves.

TRIF never takes a screenshot of a site on its list of sensitive sites (email, banking, payments, password managers,
AI chats for other kinds of mods, and the ones you add), or while a password field is showing.

### Harnesses and mods you add

The app comes with none. You can add them from a page (such as timsrobot.com/phone), a file, AirDrop or a QR code's
link. TRIF shows each one (what it's for, what it can do, its code) and adds it only when you tap Add it. Adding one
sends nothing anywhere: a link carries the whole file, and the page you got it from sees an ordinary visit or
download, as any website does. A harness runs only in its own chatbot's pages inside TRIF; a mod runs only on the
sites it's for, once you've connected TRIF there. The harnesses on timsrobot.com aren't made or endorsed by the
chatbots' makers.

### TRIF on your computer (the phone link)

If you pair the app with TRIF on your computer (Connect a phone, a code you scan), the two talk directly over your
local network, encrypted with keys made when you paired (they're kept in each device's Keychain and never leave it).
Nothing goes through the internet or the TRIF developer. While the app is open and paired, it stays in touch with the
computer and **keeps your phone mods in step**: each mod's code, the site it's for, and its switches go both ways. Page
content goes to the computer only when you ask it for a change (above). To stop: Remove the phone on the computer, or
Forget the computer in the app.

### Home Screen icons

To put a site on your Home Screen, the app fetches that site's own icons (without your cookies), then hands iOS a small
profile with the icon, through a page on timsrobot.com that receives nothing of it (the profile travels in the part of
the address browsers never send), or through your phone itself. timsrobot.com sees an ordinary request, as any
website does. The icon's link carries a key of this install's, kept in the Keychain on this phone only, so only icons
TRIF made open full screen.

### Downloads

"On this iPhone" downloads its model once, when you tap Download, from Hugging Face (huggingface.co), which sees an
ordinary download request. The app checks for nothing else and downloads nothing else by itself.

### Search

Words typed into the address bar that aren't an address are searched on Google, when you tap Go, as Safari does by
default. Nothing is sent as you type: suggestions come from your own history, on the phone.

### Problem reports

••• → Report opens the report form on timsrobot.com in a tab, with details from TRIF filled in, **nothing sent** until
you tap Send report. What's sent: what you typed, the site (unless it's a sensitive one), your email if you add it, and,
if you leave Include details from TRIF ticked, TRIF's log, with full page addresses cut to the site's name, only the
sites you've connected, sensitive sites left out, cookies only counted and the install's own ids replaced by numbers,
plus the phone's model and the iOS and app versions. The form also sees your country and browser, as any website
does. It goes to the developer by email, through Cloudflare, and is handled as described under problem reports in
"Who handles your data" above.

TestFlight's own feedback (screenshots and comments you send from TestFlight) goes to the developer through Apple,
under Apple's terms, with whatever TestFlight adds (your email and device details).

### Keeping and deleting

- **History:** History's Clear.
- **Cookies and website data** (your sign-ins included): ••• → Clear website data….
- **Mods:** delete them in the Mods tab (they go to Recently deleted first). **Harnesses:** the bin on a harness's row.
- **API keys:** remove them in More → Settings → API keys.
- **The pairing:** Forget the computer in More → Settings → My computer, and Remove the phone on the computer.
- **Everything else:** delete the app. iOS deletes its files, cookies and website data with it. Keychain items (the API
  keys, the pairing, the icon key) can outlive the app on iOS; if you install TRIF again, it clears them first.

## Sharing and sale

The TRIF developer receives nothing except what you choose to send (problem reports, the Windows
waitlist, and feedback from the phone app's beta through TestFlight), and doesn't share or sell it. Data
reaches a third party only when you ask, and only for the purpose you asked for: your AI provider, when
you send a request through your own agent; your browser's speech service, when you use the side panel's
microphone; and, in the phone app, the services described in "The TRIF browser app (phone)" above (a
chatbot's website, an AI service with your own key, Google for what you search, Hugging Face for the
model download). Reports pass through Cloudflare, which hosts the report form and delivers its email. It
isn't used for advertising, profiling, or creditworthiness or lending.

## The website

timsrobot.com has no analytics, no tracking and no cookies. Its demo keeps its state only in your
browser (nothing is sent anywhere). Cloudflare, which hosts it, sees ordinary requests (your IP address, the pages you load)
as any web host does.

## The Windows waitlist (the website, not the extension)

The timsrobot.com website has a waitlist for the Windows version at timsrobot.com/windows. The extension
has nothing to do with it and never sends anything to it. If you join, the email address you enter and
the time go to the developer by email. The address is used only to tell you when TRIF is ready for
Windows, nothing else, and isn't shared or sold. Ask at privacy@timsrobot.com to be removed and it's
deleted. The form counts signups from your IP address the same way the report form does. Like reports, it passes through Cloudflare, which hosts the website and delivers its email.

## Keeping and deleting your data

On your computer, everything stays until you delete it (the phone app's part is under "The TRIF browser
app (phone)" above):

- **Chat history:** use "New chat" in the side panel to clear a site's conversation.
- **Mods:** switch them off in the side panel, or delete the files in `~/.trif/sites/` (earlier versions
  in `~/.trif/history/` and deleted ones in `~/.trif/trash/` go by themselves after 30 days, or delete
  those folders).
- **Everything the extension stored:** remove the extension from your browser. That deletes its local
  storage and all registered mods.
- **Helper files** (`~/.trif/`, your mods; and the private folder, `~/Library/Application Support/TRIF/`
  on a Mac or `~/.local/state/trif/` on Linux: settings, logs, screenshots and the agent run records in
  `runs/`): delete those folders. Screenshots go by themselves after 30 days, run records after 50 runs.
- **API keys you saved:** `trif agent key --remove-key` (and `--agent codex`), `trif agent open-model
  --remove-key`, or delete "TRIF API key" and "TRIF open model key" in Keychain Access.
- **What your agent sent to its provider:** see that provider's controls (linked above).

## Children

TRIF isn't directed at children under 13 and doesn't knowingly handle their data.

## Changes

If what TRIF does with data changes, this policy will be updated and its date changed before the
new version is published. Any change that sends data somewhere new will be described in the release
notes.

## Contact

TRIF is made by Tim Blais. Questions about privacy, or requests to see or delete your data:
privacy@timsrobot.com
