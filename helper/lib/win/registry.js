'use strict';
// Native messaging registration on Windows. Browsers there don't look in folders for native host
// manifests: each looks up a registry key named after the host, whose default value is the manifest
// file's full path. Per user (no admin needed), under HKEY_CURRENT_USER:
//   Chrome     HKCU\Software\Google\Chrome\NativeMessagingHosts\com.webmods.helper
//   Chromium   HKCU\Software\Chromium\NativeMessagingHosts\...
//   Edge       HKCU\Software\Microsoft\Edge\NativeMessagingHosts\...   (seen with Edge 156; Edge also reads
//              Chromium's and Chrome's)
//   Brave      Chrome's key (seen: Brave 157 finds the host there, and doesn't with only
//              HKCU\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\...; setup writes both)
//   Firefox    HKCU\Software\Mozilla\NativeMessagingHosts\...
// (browsers.js has which keys each browser gets.) The manifests themselves are files setup writes as on
// the other systems, in %LOCALAPPDATA%\TRIF\NativeMessagingHosts\<browser>.
//
// Written and read with Windows' own reg.exe (%SystemRoot%\System32\reg.exe, never one from PATH): no
// native module, and nothing secret goes through it. Synchronous, like setup.
//
// TRIF_REG_ROOT (tests): the key that stands in for HKCU\Software, e.g. HKCU\Software\TRIF-test-1234, so a
// test on a real Windows computer never touches the browsers' real keys. TRIF_REG_BIN: a stand-in for
// reg.exe (one ending in .js runs with this Node).

const path = require('path');
const { spawnSync } = require('child_process');
const { envVar } = require('../env');

const SOFTWARE = 'HKCU\\Software';

function regBin({ env = process.env } = {}) {
  const forced = envVar('REG_BIN', env);
  if (forced) return forced.endsWith('.js') ? { file: process.execPath, prefix: [forced] } : { file: forced, prefix: [] };
  const root = env.SystemRoot || env.SYSTEMROOT || env.windir || 'C:\\Windows';
  return { file: path.win32.join(root, 'System32', 'reg.exe'), prefix: [] };
}

/** The full key for `sub` (e.g. "Google\\Chrome\\NativeMessagingHosts\\com.webmods.helper"). */
function fullKey(sub, { env = process.env } = {}) {
  const root = envVar('REG_ROOT', env);
  return `${root && /^HKCU\\Software\\[^\\]+/i.test(root) ? root.replace(/\\+$/, '') : SOFTWARE}\\${sub}`;
}

function reg(args, { env = process.env, run = spawnSync } = {}) {
  const { file, prefix } = regBin({ env });
  try {
    const r = run(file, [...prefix, ...args], { encoding: 'utf8', timeout: 20000, windowsHide: true });
    if (r.error) return { code: null, out: r.error.message };
    return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  } catch (e) {
    return { code: null, out: e.message };
  }
}

function complaint(r) {
  return (String(r.out || '').trim().split(/\r?\n/).filter(Boolean).pop() || (r.code === null ? 'couldn\'t run reg.exe' : `reg.exe exited ${r.code}`)).replace(/^ERROR:\s*/, '').slice(0, 300);
}

/** Sets the key's default value to `value` (a string). Returns null, or why it failed. */
function setDefault(key, value, opts) {
  const r = reg(['add', key, '/ve', '/t', 'REG_SZ', '/d', value, '/f'], opts);
  return r.code === 0 ? null : complaint(r);
}

/**
 * The key's default value: {value, error}. value null when the key or its value isn't there.
 * Read from `reg.exe export`, which writes a file in UTF-16: what `reg.exe query` prints is in the
 * console's code page, where a path like C:\Users\Zoë\… comes out garbled (and letters the code page
 * doesn't have, as "?").
 */
function getDefault(key, opts) {
  const fs = require('fs');
  const os = require('os');
  const file = path.join(os.tmpdir(), `trif-reg-${process.pid}-${require('crypto').randomBytes(6).toString('hex')}.reg`);
  try {
    const r = reg(['export', key, file, '/y'], opts);
    if (r.code !== 0) return { value: null, error: null };
    let buf;
    try { buf = fs.readFileSync(file); } catch { return { value: null, error: null }; }
    return { value: exportedDefault(buf), error: null };
  } finally {
    try { fs.rmSync(file, { force: true }); } catch { /* left in the temp folder */ }
  }
}

/** The default value (`@="…"`) of the first key in an exported .reg file's bytes, or null. */
function exportedDefault(buf) {
  // (UTF-16LE with a byte order mark, as regedit version 5 files are; anything else, as UTF-8)
  const text = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe ? buf.slice(2).toString('utf16le') : buf.toString('utf8');
  let seenKey = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\[.*\]$/.test(line)) { if (seenKey) break; seenKey = true; continue; }
    const m = /^@="((?:[^"\\]|\\.)*)"$/.exec(line);
    if (seenKey && m) return m[1].replace(/\\(.)/g, '$1') || null;
  }
  return null;
}

/** Deletes the key (tests, and uninstalling by hand). Returns null, or why it failed. */
function deleteKey(key, opts) {
  const r = reg(['delete', key, '/f'], opts);
  return r.code === 0 ? null : complaint(r);
}

// ---------------------------------------------------------------- a policy value (read only)
//
// Claude Code's managed settings on Windows include the JSON in a value named `Settings` under
// HKLM\SOFTWARE\Policies\ClaudeCode (and HKCU's, user-writable): agents/claude-managed.js. A key that isn't
// there must be told from one that can't be read, whatever language Windows speaks (reg.exe's messages are
// translated, and it exits 1 for both): so each key on the way is looked for among its parent's subkeys
// (`reg query <parent>` lists them by their full names, which aren't translated), from <hive>\SOFTWARE down,
// which every Windows has. A parent that can't be listed, or a key that's listed but can't be exported, is
// unreadable.
const HIVES = { HKLM: 'HKEY_LOCAL_MACHINE', HKCU: 'HKEY_CURRENT_USER' };

function hasSubkey(parent, name, longParent, opts) {
  const r = reg(['query', parent], opts);
  if (r.code !== 0) return { error: complaint(r) };
  const want = `${longParent}\\${name}`.toLowerCase();
  return { found: String(r.out || '').split(/\r?\n/).some((l) => l.trim().toLowerCase() === want) };
}

/**
 * A value of a key under <hive>\SOFTWARE, as reg.exe exports it: {absent: true} (no such key or value),
 * {type: 'string' | 'other', value} ('string': REG_SZ or REG_EXPAND_SZ, unexpanded), or {error} (couldn't be
 * read). `sub`: the path below SOFTWARE ('Policies\\ClaudeCode'). opts: reg's ({env, run}).
 */
function readValue(hive, sub, name, opts = {}) {
  const long = HIVES[hive];
  if (!long) throw new Error(`unknown hive ${hive}`);
  let parent = `${hive}\\SOFTWARE`;
  let longParent = `${long}\\SOFTWARE`;
  for (const part of sub.split('\\')) {
    const h = hasSubkey(parent, part, longParent, opts);
    if (h.error) return { error: `${parent}: ${h.error}` };
    if (!h.found) return { absent: true };
    parent += `\\${part}`;
    longParent += `\\${part}`;
  }
  const fs = require('fs');
  const os = require('os');
  const file = path.join(os.tmpdir(), `trif-reg-${process.pid}-${require('crypto').randomBytes(6).toString('hex')}.reg`);
  try {
    const r = reg(['export', parent, file, '/y'], opts);
    if (r.code !== 0) return { error: `${parent}: ${complaint(r)}` };
    let buf;
    try { buf = fs.readFileSync(file); } catch (e) { return { error: `${parent}: ${e.message}` }; }
    return exportedValue(buf, name);
  } finally {
    try { fs.rmSync(file, { force: true }); } catch { /* left in the temp folder */ }
  }
}

/** The value `name` of the first key in an exported .reg file's bytes: as readValue's answers. */
function exportedValue(buf, name) {
  const text = buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe ? buf.slice(2).toString('utf16le') : buf.toString('utf8');
  // (a long hex value goes on over lines ending in a backslash)
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    if (lines.length && lines[lines.length - 1].endsWith('\\') && /^\s/.test(raw)) lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + raw.trim();
    else lines.push(raw);
  }
  let seenKey = false;
  const head = `"${String(name).replace(/([\\"])/g, '\\$1')}"=`.toLowerCase();
  for (const line of lines) {
    if (/^\[.*\]$/.test(line)) { if (seenKey) break; seenKey = true; continue; }
    if (!seenKey || !line.toLowerCase().startsWith(head)) continue;
    const data = line.slice(head.length);
    const sz = /^"((?:[^"\\]|\\.)*)"$/.exec(data);
    if (sz) return { type: 'string', value: sz[1].replace(/\\(.)/g, '$1') };
    const ex = /^hex\(2\):([0-9a-f,\s]*)$/i.exec(data);
    if (ex) {
      const bytes = Buffer.from(ex[1].split(',').map((b) => b.trim()).filter(Boolean).map((b) => parseInt(b, 16)));
      return { type: 'string', value: bytes.toString('utf16le').replace(/\0+$/, '') };
    }
    return { type: 'other', value: data };
  }
  return { absent: true };
}

module.exports = { SOFTWARE, regBin, fullKey, reg, setDefault, getDefault, exportedDefault, deleteKey, readValue, exportedValue };
