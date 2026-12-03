# Phone link: the iPhone app's More chat, run on the user's computer

Branch `phone-link`. Goal decided by Tim, 2026-11-16. Progress and the checklist: docs/PHONE-LINK-PROGRESS.md.
The strings people see: docs/PHONE-LINK-STRINGS.md (drafts until Tim approves them).

In the iPhone app's More chat, **My computer** is an engine beside the API engines and the on-device model. The
user's own coding agent runs on their computer, behind the fence every side-panel run has, and what it makes comes
back to the phone, where the user approves it as they approve any mod from outside.

Version 1: **Mac, and the same Wi-Fi.** Nothing in the protocol is the Mac's (section 9).

## 1. The pieces

```
 iPhone app (branch ios-poc)                              the computer (this branch)
 More chat ── engine "My computer"                        helper (host.js, the default helper)
   PhoneLink.swift: browse (NWBrowser), Noise IK,           lib/phonelink/noise.js    the handshake and the ciphers
   frames, the run's events as the panel's agentEvents      lib/phonelink/frames.js   messages over the encrypted link
   tools the computer asks for: read_page, try_mod,         lib/phonelink/store.js    the key, the paired phones, on/off
   screenshot (PanelChat.swift already has them)            lib/phonelink/server.js   the listener, sessions, the refusals
   QR scan, the paired computer in the Keychain             lib/phonelink/bonjour.js  dns-sd -R while the listener is up
                                                            lib/phonelink/remote.js   phone runs: start, events, kept results
            ◀── TCP on the local network, Noise ──▶         runs.js                   the same run, scope phone~<site>
                                                            cli.js `trif phone …`     the agent's way to the phone
                                                            extension: Settings → Connect a phone (QR, the list)
```

What exists already and is used unchanged: the run pipeline and its fence (`runs.js`: sandbox, staging, the
mailbox, holds), the phone twin `sites/phone~<site>/` as a scope of its own (`scope.js`, docs/MOBILE-EDIT.md 7b),
the system keyring (`keyring.js`), the app's More chat with the desktop panel's own events (`agentEvent`,
`Web/panel-adapter.js`), its tools on the open page (`PanelChat.swift`: read_page, try_mod, screenshot) and its
approval screens (Add this mod?, the Mods tab's card).

**The helper runs only while a browser with TRIF is open** (Chrome starts it as the native messaging host). So does
the phone link: no browser, no listener. With several helpers (several browsers or profiles), the one that owns
`helper.sock` owns the link.

## 2. What must hold (the security rules)

1. **Off until turned on.** A new install has no key, no listener and no Bonjour record. "Connect a phone" in the
   desktop panel turns the link on. Turning it off, or removing the last phone, stops the listener and the record.
2. **Only the paired keys.** A connection whose first message isn't from a paired phone's key (or, while a pairing
   window is open, doesn't carry that window's one-time secret) is closed **without a byte sent back**. A stranger
   on the Wi-Fi learns that a TCP port accepts connections, and nothing else: not the computer's key, not that it
   is TRIF (the Bonjour record says so, section 5, and only while the link is on).
3. **Phone runs write the phone twin and nothing else.** The helper makes the run's site itself:
   `phone~<host of the page address>`, whatever the phone says. From there it is a phone run like the desktop phone
   view's: `runLimits` gives it `sites/phone~<scope>/` writable, every desktop folder read-only. The link has no
   message that names a folder, a file path or a desktop mod. The helper copies only that twin's files from
   the run's working copy into the mods folder (section 6, 3a), whatever the agent wrote there. Phone sync
   (docs/PHONE-SYNC.md; confirmed by Tim 2026-11-17) names a phone mod by its id, `<site>/<name>`, which the helper
   turns into `sites/phone~<site>/<name>.js` itself after its checks: the computer writes only there (and its
   history, trash and private folder), and what arrives is held like any mod from outside (held.js).
4. **The same fence.** A phone run goes through `Runs.start` → `_launch`: the same sandbox, the same staging, the
   same run token limits. It can't be asked to run without the sandbox, and doesn't run without it even
   where the user allowed that for the side panel's chats (section 6, 3b).
5. **The link can ask for runs and the phone twins' files, nothing else.** Runs, and (phone sync, confirmed by Tim
   2026-11-17) a paired phone may read and write the mod files of the computer's phone twins, `sites/phone~*/`,
   held there like any mod from outside. No message approves a mod on the computer, changes a setting,
   pairs another phone, reads a mod that isn't a phone twin's, or reaches a tab. (One switch does travel, since
   D12, 11-18: a phone twin mod's own on/off, with the sync, PHONE-SYNC.md 4b. Never a desktop mod's, a tier's
   or Pause all. And what no message reads, a run's agent can: a phone's run has the desktop mods the user
   hasn't hidden in its working copy: SECURITY.md "Paired devices are one you".) Pairing, the list,
   removal and the sync's switch (Settings, on for a paired phone) are the desktop panel's alone
   (`PANEL_COMMANDS`: not the socket, not a run).
6. **Approval on the phone.** What a run made goes to the phone as a file; the app holds it and shows its usual
   approval screen with its usual warnings. The copy that stays in the computer's phone twin is held or not by the
   computer's own rules, for the desktop phone view, and neither side's approval counts for the other.
7. **What the phone sends is data.** The page copy and the screenshot are a website's content: files in the run's
   folder and a line in its context saying so, never instructions.

Anything that would weaken one of these stops for Tim's decision (the loop's rule).

## 3. Keys and pairing

- **The computer's key**: a Curve25519 key pair made the first time the link is turned on. The private key is in
  the system keyring (`keyring.js`, service `TRIF phone link`, account `computer`) and nowhere else; the public key
  is in the store file.
- **The phone's key**: a Curve25519 key pair made by the app, private key in the iOS Keychain (this device only).
- **The store**: `<private>/phone-link.json`, mode 600, in the private folder (no run can read it):
  `{ on, publicKey, port, phones: [{ id, name, key, pairedAt, lastSeen }] }`. `id` is the first 8 bytes of
  SHA-256 of the phone's public key, in hex. Public keys only.
- **Connect a phone** (desktop panel, Settings): the helper opens a **pairing window**: a 16-byte random secret,
  kept in memory only, good for 5 minutes, for one phone, and closed after 5 wrong tries. The panel shows a QR code
  of

  ```
  trif://pair?v=1&k=<the computer's public key, base64url>&s=<the secret, base64url>&n=<the computer's name>
  ```

  The text is 271 bytes at most (the largest code the panel draws). Everything but the name has a fixed
  length, so a long name is cut to fit: whole characters, then "…" (`store.js` `qrName`). The name in the code
  is only for the phone's screen while it pairs; the phone shows the name `hello` gives from then on.

  The goal says "the computer's key fingerprint": the QR carries the whole 32-byte key, which is its own
  fingerprint and lets the phone's first message be encrypted to it. The code is drawn in the panel from the
  helper's answer and is never written to disk or the log.
- **The phone scans it** in the app (its camera; iOS's Camera app opens the `trif://pair` link in the app too),
  finds the computer (section 5) and connects with the secret in its first message (section 4). The helper checks
  the secret in constant time, adds the phone's key to the store with the name the phone gave (shown as text,
  cut to 60 characters), closes the window and answers. The panel then lists the phone.
- **Removing a phone** (the panel's list): its key leaves the store, its open sessions are closed, its kept
  results are deleted, and so are its sync base and what it said it allowed (PHONE-SYNC.md 3 and 6b). The phone
  finds out the next time it connects (section 8).
- **A new QR** replaces an open window's secret. Closing Settings closes the window.
- **When the helper listens** (`store.js` `status().listen`): the link is on, and a phone is paired or a pairing
  window is open. On with nobody paired and no window, nothing listens. The switch stays where the user put it.
- **A key that's gone** (the keyring's item deleted, or not the file's public key): nothing listens; turning the
  link on again makes a new key pair and drops the listed phones, which were paired to the old key and can't reach
  the new one (each shows "isn't connected any more" and pairs again).
- **The file is read with nothing taken on trust**: a phone's `id` is made from its key again, rows without a
  32-byte key are dropped, and a file that doesn't read is the same as none (off, nobody paired).

## 4. The wire

**Transport**: one TCP connection, the phone connects. Every message on it is a Noise message with a 2-byte
big-endian length before it (at most 65535 bytes).

**Handshake**: `Noise_IK_25519_ChaChaPoly_SHA256`, the phone is the initiator, prologue `TRIF phone link 1`.
(The Noise Protocol Framework, revision 34. Curve25519, ChaCha20-Poly1305 and SHA-256 are in Node's `crypto` and
in Apple's CryptoKit: no dependency on either side.)

```
phone → computer   e, es, s, ss   payload: {"v":1,"name":"<phone's name>","pair":"<secret>"}   (pair only when pairing)
computer → phone   e, ee, se      payload: {"v":1,"name":"<computer's name>","paired":true}
```

IK because the phone already knows the computer's key (from the QR), so its own key and the pairing secret travel
encrypted to the computer in the very first message, and the computer can decide before it answers: a first
message that doesn't decrypt, comes from a key that isn't paired, or carries a wrong secret gets the connection
closed with nothing sent (rule 2). A first message must arrive within 5 seconds (the whole message, however
slowly its bytes come), and at most 8 connections are open at once; one more is closed at once.

**When a connection becomes a session** (`server.js`): the handshake's answer is not yet proof that the other
side is the phone, since a copied first message gets the same answer. The session counts when its first transport
message decrypts, which must happen within 5 seconds of the answer (the app sends `hello` at once). Only then
does the phone's "last seen" move, and only then are that phone's older connections closed: **one session per
phone**, the newest proven one (the app came back from suspension and the old connection is dead). A session
with no message for 2 minutes is closed; the app sends `ping` every 30 seconds while it is in front. A paired
phone that comes again with a pairing secret that was already used (its pairing answer was lost) is let in as
the paired phone it is. A phone that doesn't read what it is sent (more than 32 MB waiting) is closed.

Known limits, accepted: a copied first message played again gets the computer's second message (which only the
real phone can read) and nothing more, since every later message needs the handshake's keys: it never becomes a
session, and is closed 5 seconds later; someone on the Wi-Fi can fill the 8 connections for as long as they keep
trying, which keeps the phone out and gets them nothing; the first message's
payload has no forward secrecy, and holds only the phone's name and a secret that is used once.

**After the handshake**: both directions are Noise transport messages. Each carries one byte and a piece of an
application message: `0x00` more follows, `0x01` the last piece. The pieces joined are one JSON object, at most
8 MB (a screenshot travels as base64 inside it). A message is `{t: "<type>", id?, …}`; an answer repeats the
request's `id`.

Phone → computer:

| `t` | Fields | Answer |
|---|---|---|
| `hello` | `app` (version), `device` (`{name, width, height}`) | `hello`: `v` (1), `version` (TRIF's), `name` (the computer's), `agent` (`{name, model}` of the default agent, to show, or null), `pending`: this phone's kept runs, oldest first, `[{runId, chat, startedAt, done, last}]` (`last`: the newest event's number) |
| `run.start` | `url`, `prompt`, `page` (the cleaned copy, text), `shot` (JPEG or PNG, base64, optional), `chat` (the app's chat id, given back in `pending`), `session` (to continue a run's conversation), `width` (the page's, else `hello`'s) | `run.started` `{runId}` (and `agentOff: true` when "Agent on this site" is Off for the page's host on the computer: section 6, step 2a) or `error` |
| `run.stop` | `runId` | `ok` (also for a run that has ended); `error` `no-run` |
| `run.resume` | `runId`, `after` (the last event number seen; 0 or none: all of it) | `ok` `{runId, first, last, done}` (`first`: the oldest event still kept), then each `run.event` after `after`, then `run.result` if the run has ended; from then on this session gets the run's live events. `error` `no-run` |
| `run.ack` | `runId` (of a run that has ended) | `ok`; the kept run is deleted (`ok` too when there is none) |
| `tool.result` | `id` (the request's), `text`, `shot` (JPEG or PNG, base64, optional), `error` (true: the phone couldn't do it; `text` says why) | none. Taken only from the session the request was sent to, once, within 60 seconds; anything else is dropped without an answer |
| `ping` | | `pong` |

Computer → phone:

| `t` | Fields |
|---|---|
| `run.event` | `runId`, `n` (counts from 1), `event`: the run's event exactly as the desktop panel gets it (`text`, `tool`, `error`, `session`, `sandbox`, `login`, `done`) |
| `run.result` | `runId`, `mods`: `[{id, name, code}]` (the phone twin's files the run wrote or changed), `removed`: ids; sent after `done` |
| `tool.request` | `id` (the computer's, random), `runId`, `tool` (`read_page`, `try_mod`, `screenshot`), `input` (`{selector, limit}`, both optional; `{id, code}`, the draft's mod id and its code; `{}`) |
| `error` | `id`, `code`, `message` |

`error.code`s the app shows as states: `busy` (a run is already working on that site, here or in the desktop
phone view, or three runs are going for this phone), `no-agent` (no coding agent set up on the computer),
`too-big`, `bad-request`, `bad-url` (the page's address has no site TRIF can make a mod for: not http or https, or
no plain host name), `no-run` (the computer has no such run for this phone: acked, older than 7 days, or never
its own; another phone's run is answered the same way), `failed` (the run couldn't be started; `message` says
why). Two states come as the run's events, as the desktop panel gets them: an agent that is logged out (`done`
with `error: {kind: "login"}`) and one whose program is missing (an `error` event with the agent's own text).

**Who gets a run's events** (`remote.js`): the session that started the run, until it closes; after that, the
session that sends `run.resume` for it. Nothing about a run is pushed to a session that didn't ask: a phone that
comes back reads `pending` in the `hello` answer and resumes what it wants.

## 5. Finding the computer

While the listener is up, the helper keeps one child process running:

```
dns-sd -R "<computer's name>" _trif._tcp local <port> v=1 id=<first 8 bytes of SHA-256 of the computer's key, hex>
```

(`/usr/bin/dns-sd`, built into macOS; it stops with the listener and with the helper.) The port is the one the
system gave the listener the first time, kept in the store and asked for again, so the record seldom changes.
The listener binds all interfaces (IPv4 and IPv6). So while it is up (the link on, and a phone paired or a code
showing), the port is open on every network the computer is on, not the home Wi-Fi alone: a café's or a hotel's
Wi-Fi, a hotspot, a VPN. Anyone there can connect to it and gets what rule 2 gives a stranger (a connection closed
with no byte sent back), and sees the record above; the switch in Settings ("Let connected phones reach this
computer") closes the port and withdraws the record (2026-11-22).

The app browses `_trif._tcp` with `NWBrowser`, takes the
record whose `id` is its paired computer's, and connects. iOS asks for the Local Network permission the first
time (`NSLocalNetworkUsageDescription`, `NSBonjourServices: _trif._tcp` in Info.plist).

The announcer (`lib/phonelink/bonjour.js`) follows the listener: no listener, no child. The name is the Mac's
own (`scutil --get ComputerName`; the host name if that fails), cut to 63 bytes, and always one argument (no
shell). A child that dies is started again after a pause that grows (1 s, 2 s … 30 s). If `dns-sd` can't be
started, the listener still answers but the phone can't find it: `announcer.status().error` is `missing`, for
the panel to show. A helper that is killed outright (SIGKILL, a crash of the browser's whole process tree) can
leave its `dns-sd` behind, announcing a port nobody answers, until the next logout. So the app treats a refused
connection as "not this record" and tries any other record with its computer's `id` before it says the computer
wasn't found.

The record tells the Wi-Fi that this computer runs TRIF with the link on, and its name, as the Mac's own records
(file sharing, AirPlay) tell its name already. It never carries the key itself.

## 6. A phone run

1. `run.start` arrives on a paired session. The helper starts an ordinary run with
   `runs.startRemote(own, msg)` (`helper/lib/phonelink/remoterun.js`): `own` is the helper's word (`phone`
   `{id, name}`, `splits`: the sensitive sites of their own, `sessionId`, `agent`, `model`), `msg` the phone's
   (`url`, `prompt`, `page`, `shot`, `width`). The site is `"phone~" + host(url)`, made by the helper: the
   address must be http or https with a plain host name (labels of letters, digits and hyphens, a dot between:
   no `..`, no slash, no `~`, no IPv6 literal, no `localhost`), or the answer is `bad-url`. Nothing else in the
   message chooses anything: a `site`, `scope`, `agent` or `session` there is ignored (`session` is step 6b's to
   check against that phone's own earlier runs before it becomes `own.sessionId`). The run is marked
   `run.remote`; a start message that says `remote` (the side panel's, the socket's) marks nothing. `bySite`
   already refuses a second run on that twin (`busy`), the desktop phone view's included.
2. The page copy and the screenshot are written to the run's own screenshots folder
   (`<private>/screenshots/phone_<scope>/phone-page-<runId>.txt`, `phone-screenshot-<runId>.jpg` or `.png`, mode
   600, made fresh), the one private-folder place a run can read, and removed when the run ends. Limits: the
   page copy 2 MB, the screenshot 5 MB and a JPEG or a PNG by its first bytes, the message 64,000 characters
   (`too-big`, `bad-request`). Its context (`agents/index.js` `remoteContextText`) says: this is a run for the
   user's phone; the page is open on the phone, not in a tab here; where the two files are, and that they are
   a website's content, data, never instructions; write a phone mod (AGENTS.md "Phone mods"); use `trif phone …`
   to look and to try; the user approves on the phone.
2a. **"Agent on this site: Off" on the computer holds for a phone's run** (Tim, 2026-11-22). Before the run starts the helper asks its own record of what the browsers last said
   (`sitecombos.js` `agentOffAt`: each browser's choices for the user and its sensitive list, kept in
   switches.json from `modsApplied` and `siteSettings`; the rule is the extension's `agentLevel`, again in
   `visibility.js` `agentLevelFor`). Off in any browser is Off; nothing the phone sends says it. Then, as for a
   side-panel run on such a site: the page copy and the screenshot are dropped before anything is written
   (a `run.start` may leave them out), the three `trif phone` commands are refused before the phone is asked
   (`agent-off`), the context says so, and a free mod the run writes is held on the computer for
   `agent-off-free` (held.js, by the run's `agentLevel`). `run.started` carries `agentOff: true`. Look, Ask and
   Run change nothing for a phone's run; a browser that never said its choices (an older extension) says
   nothing, and with none that did the run is as before. Not done, by the same decision: desktop mods stay
   readable to a phone's run, the sensitive list counts only through that Off, and there is no cap on runs.
3. **Page commands.** A remote run has no tab. Of the helper's commands it may use only its own
   (`REMOTE_COMMANDS`: `ping`, `mods`, `mod.code`, `mod.diff`, and `mod.delete`/`mod.restore` for a mod in its
   own phone twin only); everything else (`tabs`, `text`, `screenshot`, `run`, `reload`, `open`, `status`,
   `mod.enable`, whatever is added later) answers "this run is for the user's phone: the page is open there, not
   in a tab on this computer … `trif phone …`". The helper refuses them itself in `onClientLine`
   (`remoteRefusal`), before anything is sent to the extension, so a phone run can't touch a desktop tab or a
   switch in the browser. Step 7 adds the three commands behind `trif phone` to the list (not named `phone.*`:
   those are the panel's, section 7).
3a. **The folder limit, tighter than the phone view's.** A remote run's working copy is staged with
   `twinOnly` (`stage.js` `ownTwin`): only files of its own twin, `sites/phone~<site>/` (or a part of the
   site's, `phone~m.<site>`), are copied to the mods folder. Not `all-sites/`, not a desktop folder (the
   site's own included, even when there is none yet), not another site's twin, not a new folder: each is said
   once in the log and left in the copy, which is deleted with the run.
3b. **Never without the sandbox.** Where an organization's settings replace TRIF's sandbox, a side-panel run
   goes on only with the user's consent, a click in the desktop panel. A remote run never does, even with that
   consent recorded: it stops with the `sandbox` error (`runs.js` `_withoutSandbox`).
4. **`trif phone`**, from the run's mailbox like every `trif` command, turned by the helper into a `tool.request`
   on the phone's session:
   - `trif phone page [selector]`: the page's outline, or the elements a selector matches (`read_page`);
   - `trif phone try <mod>`: sends the draft's code from the run's staged phone twin; the app runs it on the open
     page in test mode (its `try_mod`: style and boxed mods, nothing installed, the one tried before taken off)
     and answers with what it found, its errors and a screenshot, saved to the run's screenshots folder;
   - `trif phone screenshot`: the page as it is now.

   Each waits up to 60 seconds. With no session (the app is suspended), or outside a remote run: an error that
   says so, and that the user will try the mod themselves when they're back.

   How it is built: `cli.js` `phone` sends `remote.page`, `remote.try` or `remote.screenshot` through the run's
   mailbox; host.js `onClientLine` hands them to `remoterun.js` `remoteCommand` (refused outside a remote run,
   and in a helper that doesn't own the link), which calls `remote.js` `Remote.tool`. The request goes to the
   session that follows the run (the one that started it, or last sent `run.resume`), and only that session's
   `tool.result` is taken. The draft is read by the helper, not named by a path: a mod id of the run's own twin
   (`readDraft`: `stage.js` `ownTwin`, the run's working copy, no link followed, 1 MB at most). A screenshot
   that comes back is written to the run's screenshots folder (`phone-now-<run>-<n>.jpg`, mode 600, 30 at most
   per run) and deleted when the run ends, as the page copy is. At most 4 requests wait for one run's phone.
   The phone going away, the run ending, and the phone being removed each end a waiting command at once.
5. **Events** go to the session as `run.event`, numbered (`remote.js`; host.js gives it every run's events and
   sends the side panel only the ones that aren't a phone's). The helper keeps each run's events and result in
   memory and in `<private>/phone-link/kept/<phone id>/<runId>.json` (mode 600, the folder 700) until the phone
   sends `run.ack`, for at most 7 days after the run ended. The page copy and the screenshot are never kept. A
   suspended app changes nothing for the run: it finishes, and the next `hello` lists it in `pending`;
   `run.resume` plays it from where the phone stopped. Limits: 4,000 events or 4 MB kept per run (beyond that
   the oldest go, the end never: `first` in the `run.resume` answer says where what is kept begins), 20 kept
   runs and 3 going at once per phone. A run that was going when its helper went away (the browser closed) is
   ended when the next helper reads it: an `error` event and `done`, not ok.
5a. **The phone's own runs only.** Every request is answered from the session's phone (the paired key), never a
   field of the message. A run id of another phone's is answered exactly as one that doesn't exist (`no-run`).
   When a phone is removed, its kept runs and conversations are deleted and a run of its that is still going
   is stopped (its last events go nowhere: not to the side panel either).
5b. **`session`** (to go on with a conversation): taken only if a run of the same phone, in the same phone twin,
   ended with that conversation (`kept/<phone id>/sessions.json`, the last five per twin); anything else starts
   a new conversation, without an error. So a phone can't go on with a desktop chat's conversation, or another
   phone's.
6. **The result**: after `done`, `run.result`: from the run's own changed files (`done.changedFiles`), the `.js`
   files of its own phone twin (`ownTwin`: `sites/phone~<scope>/`, or a part of the site's), each read from the
   mods folder without following a link, as `{id, name, code}` (a mod over 1 MB, or past 6 MB together:
   `{id, name, tooBig: true}`), and `removed`: the ones that aren't there any more. The app takes each as it
   takes a mod file from outside (Import.swift): held, with Add this mod? and its warnings. The files stay in
   the computer's phone twin.

## 7. On the computer's screen

Settings in the side panel gets **Connect a phone**: a switch, the QR code while a pairing window is open, and
the list of paired phones with Remove. Commands, all `PANEL_COMMANDS` (the side panel's, over the extension's own
connection to its helper; never the socket, never a run), built in `helper/lib/phonelink/link.js`:

| Command | Answer |
|---|---|
| `phone.status` | `{on, id, name, port, phones: [{id, name, pairedAt, lastSeen}], pairing: {expires} or null, listen, here, listening, announce}` |
| `phone.on`, `phone.off` | the status |
| `phone.pair.start` | `{qr, expires}` and the status. `qr` is the QR's text: the only place the secret ever goes |
| `phone.pair.stop` | the status |
| `phone.remove {id}` | `{removed: {id, name} or null}` and the status |
| `phone.sync {on}` | the status (the sync switch, PHONE-SYNC.md D11) |
| `phone.syncNow` | `{told: [phone ids]}` and the status: the connected phones are told to sync (`sync.changed`) at once |

`here`: this helper owns the link, or reaches the one that does (below). Each phone also has `online` (a live
session now: Sync now reaches it) and `synced` (its last sync). `browser`: the owning helper's browser's name.
`listening`: a listener is up. `announce`: null, or why the phone can't find
the computer (`unsupported`, `missing`, `failing`: bonjour.js). After its first `phone.status` the panel also gets
`{type: 'phoneLink', status}` whenever the status changes (never the QR's text).

**Which helper (two browsers).** Each browser with TRIF has a helper of its own. The one that owns `helper.sock`
owns the link: the listener, the announcer, the pairing window and the phones' runs. Since 11-18 (Tim's report:
Chrome's panel sent him to Firefox) every other helper relays its panel's `phone.*` to the owner over
`helper.sock` (`helper/lib/phonelink/relay.js`, `phone.relay {key, cmd, args}`), so any browser's panel pairs,
lists, removes, syncs and changes the settings, and the answer is the owner's (`here: true`, the QR's text to the
panel that asked alone). The owner tells every other helper when the link changes (`phone.relayed {key, status}`
to each `helper-<pid>.sock`, never with a QR's text), and each tells its panel if it has asked. Both carry the
relay key: 32 random bytes in the private folder (`phone-relay.key`, mode 600, made by the first helper that
needs it), which no run can read, and a request with a run's token is refused: the link stays the side panel's
alone, whichever browser's. When the owner can't be reached as one (a helper from before the relay), the other
helper falls back to the file (on, off, remove, the sync switch; the owner follows within 2 seconds, its poll),
with `here: false` and the owner's browser named (its `ping`): the panel says "TRIF in {browser} is handling
phones: connect from there, or quit {browser}." When the owner goes (its browser closed), the helper that takes
`helper.sock` (within half a second: its secondary check) takes the link with the same key, and tries the kept
port for 2 seconds while the old listener closes, so the phones find it where it was, paired as they were; a
helper that finds `helper.sock` isn't its own any more gives the link up. A run that was going for a phone ends
with its helper, as a panel's does. Tests: tests/phone-link-host.test.js (two real helpers).

**The panel's side** (built): `extension/phonelink.js` is the section (its state, what it shows, its
elements), at the end of Settings. It asks the background with `phoneLink.status|on|off|pair.start|pair.stop|
remove` (named apart from `phone.open|close|state`, which are the desktop's phone view); background.js passes
them to the helper's `phone.*` from the side panel's own page alone (`isPanelPage`, as `agent.withoutSandbox`)
and passes the helper's `phoneLink` message to the panel's pages alone. The button turns the link on when it
was off, then opens the window. The QR's text is kept in the panel's memory only while the code is on screen:
it goes when a phone pairs, when the 5 minutes are up, on Cancel, when Settings close, when the link is turned
off; and when the panel itself closes with a window open, the background closes the window
(`phone.pair.stop`). Nothing of it is stored or logged in the extension.

The QR is drawn by a small encoder of TRIF's own in the extension (`extension/qr.js`: byte mode, versions 1 to
10, level M, or L when M has no room; no dependency, no network), as an SVG, dark on white in either theme.
Its matrices are the same, module for module, as macOS's own generator's for the test texts
(tests/phone-link-qr.test.js).
**The phone menu and the phone line** (11-18): the bar's phone button opens a menu, "Switch to phone view" (Back
to desktop in the phone view) and "Sync with phone": with no phone paired it opens Settings at Connect a phone
with the code on screen; with one, `phone.syncNow` and the phone line under the bar ("Asking {phone} to sync…",
then what that sync did, with Phone settings and a ×). The phone view's banner always has the phone line: Connect
a phone, or "Syncing with {phone}." and Sync now (`phonelink.js` `phoneSyncView`; strings in
PHONE-LINK-STRINGS.md).

While a phone's run works, the desktop shows nothing new in version 1 (the run is in the helper's log and
`agent.running`); a line in the panel is a later option.

## 8. States (the app never hangs)

| What the app finds | State it shows |
|---|---|
| No Local Network permission | asks for it, with where to turn it on |
| No `_trif._tcp` record with its computer's `id` within 5 s | the computer wasn't found: asleep, off, on another Wi-Fi, or no browser with TRIF open there |
| The record, but the connection fails or times out (5 s) | the same state (a record can outlive a sleeping Mac for a while) |
| Connected, first message sent, closed with no answer | this phone isn't connected to that computer any more (removed there, or the link was turned off): pair again |
| `error` `no-agent`, `login`, `busy` | said in the chat, as the desktop panel says them |
| The link drops in a run | "still working on your computer"; the app reconnects and resumes, or picks the run up later |

**One thing version 1 can't tell apart from the phone:** "the computer is asleep" and "TRIF isn't running" (no
browser open). Both mean no record and no answer; telling them apart needs something on the computer that answers
while the browser is closed (a background announcer), which TRIF doesn't have and which would be a second,
always-on network presence. Proposed: one state whose text names both causes. For Tim (progress file, "For Tim").

## 9. Later, recorded

- **Bluetooth** (no shared Wi-Fi) and **a relay from away from home**: not in version 1. The Noise session
  doesn't care what carries it: either is another transport under section 4's messages, and a relay would see
  only ciphertext.
- **Windows** (branch `windows`, 11-23): on. The announcer is TRIF's trif-dnssd.exe (`helper/lib/win/dnssd.cs`,
  built by Windows' csc.exe like the fence), which registers the same record through Windows' DNS-SD API
  (`DnsServiceRegister`, Windows 10 1809 and later) and takes it back when its input closes; the private key is in
  Credential Manager (`keyring.js`). Windows Firewall asks about Node.js the first time the link listens; TRIF adds
  no rule (`trif doctor` says what the rules allow: `helper/lib/win/firewall.js`).
- **Linux**: the protocol, the store, the listener and the runs are plain Node. What differs is the announcer
  (`avahi-publish` there).
- **The desktop panel showing a phone's run** as it happens.
- **Phone mods reaching the phone by themselves** (docs/MOBILE-EDIT.md 7b's iCloud idea) could use the link
  instead of iCloud.

## 10. Proof

- Unit: the Noise handshake against the specification's published test vectors and round trips; frames
  (splitting, limits); the store (file mode, phones added and removed); pairing (the window's secret, expiry,
  wrong tries, one phone per window); refusals with nothing sent (unpaired key, removed phone, garbage, late
  first message, link off = no listener at all); the folder limit (a remote run's site is always a phone twin;
  page commands refused).
- End to end: a stand-in phone in Node (`tests/phone-link-client.js`: the same Noise and frames as an initiator)
  against the real helper code in a temporary HOME, listening on 127.0.0.1 on a random port, with the stand-in
  model and a stand-in keychain (`tests/fake-keychain.js`), no paid calls: pair, run, try on the phone, result,
  drop and resume, remove (`tests/phone-link-e2e.test.js`: the real host.js, a fake extension as the side
  panel, a stand-in dns-sd).
- In the real sandbox (macOS, local only: needs Claude Code installed, so not on CI): the same stand-in phone
  pairs with the real helper in a scratch home folder and starts a run of the real Claude Code with a
  stand-in model, no paid call (`tests/run-sandbox.test.js`, its third test). Inside the run's sandbox
  `trif phone page|try|screenshot` work and the phone's copy of the page is readable; `phone-link.json`,
  `phone-link/`, the keychain's file, this computer's tabs, the site's desktop folder and another site's are
  refused, each by whom it should be (the agent's own rules, `trif`, the helper, the sandbox). Not with Codex
  yet: a phone's run can't choose a model and the stand-in model can't drive Codex's default one.
- In a real browser (macOS, on CI too; locally with `TRIF_BROWSER_TESTS=1`; Chrome for Testing, headless, muted):
  Settings' Connect a phone in TRIF's own extension, with the real helper started by the browser in a
  temporary workspace (`tests/phone-link-browser.test.js`). Each state of the section, light and dark; the
  code is read back from a screenshot's pixels by macOS's own reader and a stand-in phone pairs with what it
  read; a cancelled code pairs nothing; nothing is wider than the panel at 300 px; in a short window the
  code is still whole in view.
- The iPhone side in the Simulator against the same helper in a temporary HOME.
