#!/usr/bin/env node
'use strict';
// Organization settings on a real Windows (Tim's VM; docs/WINDOWS-PROGRESS.md): does TRIF read an
// organization's Claude Code policy where Claude Code itself reads it, and Codex's files where the docs put
// them? From whole-box's tests/whole-box/win-managed-probe.js (round 12, passed on windows-latest), made safe
// for a computer someone uses: it refuses to start if any policy is already there, and takes out all it wrote.
//
//   node tests\windows-managed-probe.js            an ordinary PowerShell: what TRIF reads with nothing set
//                                                  (no source, nothing unreadable: listing HKLM\SOFTWARE\
//                                                  Policies works without administrator rights), Program
//                                                  Files as this node.exe sees it, and reg.exe's real export of
//                                                  a REG_SZ and a REG_EXPAND_SZ value in a scratch HKCU key
//   node tests\windows-managed-probe.js --admin    PowerShell run as administrator: each of Claude Code's
//        [--claude <claude.exe>]                   sources in turn (the file in Program Files, HKLM, HKCU)
//                                                  names a stand-in API; the real claude.exe shows which it
//                                                  used, and TRIF's check must list that one and ask about it;
//                                                  then Codex's requirements.toml in ProgramData, as TRIF reads it
// Claude Code runs with a scratch CLAUDE_CONFIG_DIR and a stand-in key: never the person's own login.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync, execFileSync } = require('child_process');
const managed = require('../helper/lib/agents/claude-managed');
const codexManaged = require('../helper/lib/agents/codex-managed');
const registry = require('../helper/lib/win/registry');

if (process.platform !== 'win32') { console.error('windows-managed-probe: Windows only'); process.exit(2); }
for (const k of ['TRIF_CLAUDE_MANAGED_DIR', 'TRIF_CODEX_MANAGED_DIR']) delete process.env[k]; // (the real places)
const admin = process.argv.includes('--admin');
const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
const KEY = 'SOFTWARE\\Policies\\ClaudeCode';
const verdict = {};
const learned = {};
const say = (k, v) => { learned[k] = v; };
const real = () => managed.check({ platform: 'win32', dir: null });

function finish() {
  console.log(`\n--- LEARNED (not checked)\n${Object.entries(learned).map(([k, x]) => `${k}: ${typeof x === 'string' ? x : JSON.stringify(x)}`).join('\n')}`);
  console.log(`\n--- VERDICT\n${Object.entries(verdict).map(([k, x]) => `${String(!!x).padEnd(6)} ${k}`).join('\n')}`);
  const short = Object.entries(verdict).filter(([, x]) => !x).map(([k]) => k);
  if (short.length) console.log(`\nNOT SHOWN: ${short.join('; ')}`);
  process.exit(short.length ? 1 : 0);
}

say('node', `${process.version} ${process.arch}`);
say('ProgramFiles / ProgramW6432', `${process.env.ProgramFiles} / ${process.env.ProgramW6432}`);
say('folders TRIF reads', managed.systemDirs('win32'));
say('Codex files TRIF reads', codexManaged.files({ dir: '' }));
const before = real();
const codexBefore = codexManaged.check({ dir: '' });
say('with what is there now', { sources: before.sources, errors: before.errors, unreadable: before.unreadable, codex: codexBefore.sources });
const clean = !before.sources.length && !before.errors.length && !codexBefore.sources.length && !codexBefore.unreadable.length;

if (!admin) {
  verdict['nothing TRIF can’t read (listing HKLM\\SOFTWARE\\Policies, HKCU’s, the folders) as this user'] = !before.unreadable.length && !codexBefore.unreadable.length;
  verdict['Program Files as 64-bit programs see it is among the folders'] = managed.systemDirs('win32').some((d) => d.toLowerCase() === path.win32.join(process.env.ProgramW6432 || process.env.ProgramFiles || 'C:\\Program Files', 'ClaudeCode').toLowerCase());
  // reg.exe's real layout: a scratch key of TRIF's own under HKCU\SOFTWARE, taken out at the end
  const sub = 'TRIF-sr45-probe\\ClaudeCode';
  const full = `HKCU\\SOFTWARE\\${sub}`;
  const json = JSON.stringify({ permissions: { allow: ['Bash'] }, env: { NOTE: 'Zoë’s policy, %USERPROFILE% kept as written, long enough for several lines of hex in the export' } });
  try {
    for (const type of ['REG_SZ', 'REG_EXPAND_SZ']) {
      const w = spawnSync(reg, ['add', full, '/v', 'Settings', '/t', type, '/d', json, '/f'], { encoding: 'utf8' });
      const r = registry.readValue('HKCU', sub, 'Settings');
      say(`readValue ${type}`, w.status === 0 ? { type: r.type, same: r.value === json, error: r.error } : `reg add failed: ${w.stderr}`);
      verdict[`reg.exe’s real ${type} export reads back as written (letters beyond ASCII, %VARS% unexpanded)`] = w.status === 0 && r.type === 'string' && r.value === json;
    }
    verdict['a key that isn’t there is absent, not unreadable'] = !!registry.readValue('HKCU', 'TRIF-sr45-probe\\Nothing', 'Settings').absent;
  } finally { spawnSync(reg, ['delete', 'HKCU\\SOFTWARE\\TRIF-sr45-probe', '/f'], { encoding: 'utf8' }); }
  finish();
}

// ---- --admin: the real claude.exe against each source
if (!clean) { console.error('windows-managed-probe --admin: a policy is already on this computer (above); the probe changes nothing then.'); process.exit(2); }
const bin = (() => {
  const i = process.argv.indexOf('--claude');
  if (i > 0) return process.argv[i + 1];
  let found = [];
  try { found = execFileSync('where.exe', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).map((l) => l.trim()).filter(Boolean); } catch { return ''; }
  // (npm puts only claude/claude.cmd shims on PATH: the exe they start is in the package beside them)
  const npmExe = (cmd) => path.join(path.dirname(cmd), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  return found.find((l) => /\.exe$/i.test(l)) || found.filter((l) => /\.cmd$/i.test(l)).map(npmExe).find((f) => fs.existsSync(f)) || '';
})();
if (!bin) { console.error('--claude <path to claude.exe>: not found on PATH'); process.exit(2); }
say('claude.exe', `${bin} (${spawnSync(bin, ['--version'], { encoding: 'utf8' }).stdout.trim()})`);
const { startFakeAnthropic } = require('./fake-anthropic-server');
const dir = managed.systemDirs('win32')[0];
const file = path.join(dir, 'managed-settings.json');
const madeDir = !fs.existsSync(dir);
const codexFile = codexManaged.files({ dir: '' })[0];
// (the topmost folder the probe makes for Codex's file, if any: taken out at the end)
const codexMade = [path.dirname(path.dirname(codexFile)), path.dirname(codexFile)].find((d) => !fs.existsSync(d));
// (a ClaudeCode key that's there already, without a Settings value: only the value is taken out after)
const keyThere = Object.fromEntries(['HKLM', 'HKCU'].map((h) => [h, spawnSync(reg, ['query', `${h}\\${KEY}`], { encoding: 'utf8' }).status === 0]));
const setReg = (hive, json) => spawnSync(reg, ['add', `${hive}\\${KEY}`, '/v', 'Settings', '/t', 'REG_SZ', '/d', json, '/f'], { encoding: 'utf8' });
const delReg = (hive) => spawnSync(reg, keyThere[hive] ? ['delete', `${hive}\\${KEY}`, '/v', 'Settings', '/f'] : ['delete', `${hive}\\${KEY}`, '/f'], { encoding: 'utf8' });
const policy = (api) => JSON.stringify({ env: { ANTHROPIC_BASE_URL: api.url, CLAUDE_CODE_MAX_RETRIES: '0' }, permissions: { allow: ['Bash'] } });

function runClaude(own) {
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'trif-probe-cfg-'));
  return new Promise((resolve) => {
    const env = { ...process.env, ANTHROPIC_BASE_URL: own.url, ANTHROPIC_API_KEY: 'trif-stand-in-key', CLAUDE_CONFIG_DIR: cfg, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
    const c = spawn(bin, ['-p', '--output-format', 'json', '--model', 'claude-haiku-stand-in'], { env, cwd: cfg, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { out += d; });
    const t = setTimeout(() => c.kill(), 90000);
    c.on('close', (code) => { clearTimeout(t); fs.rmSync(cfg, { recursive: true, force: true }); resolve({ code, out: out.slice(-600) }); });
    c.stdin.end('Say hi.');
  });
}

(async () => {
  const apis = {};
  for (const k of ['own', 'file', 'hklm', 'hkcu']) apis[k] = await startFakeAnthropic({ script: [{ say: `hi from ${k}` }] });
  const used = () => Object.entries(apis).filter(([, a]) => a.requests.length).map(([k]) => k);
  const reset = () => { for (const a of Object.values(apis)) a.requests.length = 0; };
  const cases = [
    { name: 'the file only', set() { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, policy(apis.file)); }, want: 'file', source: file },
    { name: 'the file and HKLM', set() { setReg('HKLM', policy(apis.hklm)); }, want: 'hklm', source: `HKLM\\${KEY}` },
    { name: 'HKCU only', set() { fs.rmSync(file, { force: true }); delReg('HKLM'); setReg('HKCU', policy(apis.hkcu)); }, want: 'hkcu', source: `HKCU\\${KEY}` },
  ];
  try {
    for (const c of cases) {
      c.set();
      reset();
      const r = await runClaude(apis.own);
      const u = used();
      const trif = real();
      say(`${c.name}: claude.exe`, `exit ${r.code}; asked ${u.join(', ') || '(none)'}; ${r.out.replace(/\s+/g, ' ').slice(0, 200)}`);
      say(`${c.name}: TRIF`, { sources: trif.sources, loosens: trif.loosens, unreadable: trif.unreadable });
      verdict[`${c.name}: Claude Code used ${c.want}`] = u.length === 1 && u[0] === c.want;
      verdict[`${c.name}: TRIF lists ${c.source}`] = trif.sources.some((s) => s.toLowerCase().includes(c.source.toLowerCase()));
      verdict[`${c.name}: TRIF asks (allow \`Bash\`)`] = trif.loosens.some((x) => /allow `Bash` without asking/.test(x)) && !trif.unreadable.length;
    }
    // Codex: a requirements.toml where the docs put it, as TRIF reads it
    fs.mkdirSync(path.dirname(codexFile), { recursive: true });
    fs.writeFileSync(codexFile, 'allowed_sandbox_modes = ["read-only"]\n');
    const cx = codexManaged.check({ dir: '' });
    say('Codex requirements.toml: TRIF', cx);
    verdict[`Codex: TRIF lists ${codexFile} and asks`] = cx.sources.includes(codexFile) && cx.loosens.length === 1;
  } finally {
    fs.rmSync(file, { force: true });
    if (madeDir) fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(codexFile, { force: true });
    if (codexMade) fs.rmSync(codexMade, { recursive: true, force: true });
    delReg('HKLM');
    delReg('HKCU');
    for (const a of Object.values(apis)) await a.close();
  }
  const after = real();
  verdict['everything the probe wrote is gone'] = !after.sources.length && !codexManaged.check({ dir: '' }).sources.length;
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
