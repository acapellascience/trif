'use strict';
// Fail closed: an agent's preflight (its organization's settings, read before the run: claude.js and codex.js
// preflight, agents/claude-managed.js, agents/codex-managed.js) that throws, or gives no answer TRIF can use,
// stops the run with why, before the agent starts. Before 0.4.0 runs.js logged it and let the run go on, as if
// no organization's settings were there. The real Runs, in this process, in a temp workspace, with a stand-in
// `claude` (tests/phone-link-agent.js: no model, no paid call).
const test = require('./on-windows')(__filename);
const assert = require('node:assert');
const fs = require('fs');
const { waitFor } = require('./fake-extension');
const { standInAgent } = require('./phone-link-agent');

// Before runs.js is loaded: this process is the helper of a workspace of its own (never ~/.trif).
const { home, calls } = standInAgent('wm-prefl-');

const P = require('../helper/lib/paths');
const { Runs } = require('../helper/lib/runs');
const claude = require('../helper/lib/agents/claude');

const events = new Map(); // runId -> [event]
const warnings = [];
const runs = new Runs({
  getWorkspace: () => P.workspace(home),
  logger: { info() {}, debug() {}, error() {}, warn: (m) => warnings.push(String(m)) },
  onEvent: (runId, ev) => { if (!events.has(runId)) events.set(runId, []); events.get(runId).push(ev); },
  onRequest: (run, line, respond) => respond(JSON.stringify({ id: null, ok: true })),
  withoutSandbox: { allowed: () => true, consents: () => ({}), guard: () => [] }, // (even with consent)
});
const realPreflight = claude.preflight;
test.after(async () => {
  claude.preflight = realPreflight;
  await runs.stopAll(300);
  try { fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(`${home}-private`, { recursive: true, force: true }); } catch { /* left */ }
});

const done = (runId) => waitFor(() => (events.get(runId) || []).find((e) => e.kind === 'done'), { timeout: 15000, message: `run ${runId} to end` });
let n = 0;
const start = () => runs.start({ site: `x${++n}.example`, url: `https://x${n}.example/`, agent: 'claude', prompt: 'hide the bar' }).runId;

test('a preflight that throws stops the run before the agent starts, with why', async () => {
  claude.preflight = () => { throw new Error('plutil hung'); };
  const id = start();
  const end = await done(id);
  assert.equal(end.ok, false);
  const errs = events.get(id).filter((e) => e.kind === 'error');
  assert.equal(errs.length, 1, JSON.stringify(events.get(id)));
  assert.equal(errs[0].message, "TRIF couldn't check your organization's Claude Code settings (plutil hung), so it stopped the run before Claude Code started. " +
    'Try another agent, or work with Claude Code in a terminal in ~/.trif.');
  assert.equal(calls().length, 0, 'the agent never started');
  assert.ok(warnings.some((w) => /couldn't check Claude Code's managed settings: plutil hung: stopped/.test(w)), warnings.join('\n'));
});

test('a preflight with no answer TRIF can use stops the run too', async () => {
  for (const answer of [undefined, null, {}, { loosens: 'x', breaks: [] }, { loosens: [], breaks: null }]) {
    claude.preflight = () => answer;
    const id = start();
    const end = await done(id);
    assert.equal(end.ok, false, JSON.stringify(answer));
    assert.match(events.get(id).find((e) => e.kind === 'error').message, /^TRIF couldn't check your organization's Claude Code settings \(no answer\), so it stopped the run/);
  }
  assert.equal(calls().length, 0, 'the agent never started');
});

test('a preflight that finds nothing: the run goes on (the stand-in runs)', async () => {
  claude.preflight = () => ({ loosens: [], breaks: [], sources: [], errors: [] });
  const id = start();
  const end = await done(id);
  assert.equal(end.ok, true, JSON.stringify(events.get(id)));
  assert.equal(calls().length, 1);
});
