// timsrobot.com (a Cloudflare Worker): the home page, the problem report form, and POST /report, which
// emails the report to the maintainer (the EMAIL send_email binding, to the REPORT_TO secret). Also the
// Windows waitlist: /windows, whose POST emails each signup the same way (the maintainer's inbox is the list).
//
// And the home page's demo (demo.js): the home page with the mods it switched on (/?mods=a,b), the
// extension's side panel files (/demo/ext/…, from the ASSETS binding's ext/: wrangler.toml, stage-assets.js),
// the demo's scripts and its mods. And the notes (notes.js): /notes/<slug>, Tim's posts from X, with their
// pictures and videos (/notes/<slug>/<file>, from the ASSETS binding). And /privacy, the privacy policy (from
// store/PRIVACY.md: build-pages.js), /support, and /chrome (the Web Store listing: pages.js CHROME_INSTALL). The side panel may be framed by this
// site only; everything else by nothing.
//
// It also answers for webmods.dev, TRIF's address before 0.2.0 (when it was called WebMods), sending
// everything there to the same path on timsrobot.com: older installs open webmods.dev/report#r=… (a
// browser keeps the # part across the redirect).

import { PHONE, REPORT, phoneFile, REPORT_JS, WINDOWS, WINDOWS_JS, windowsPage, PRIVACY, SUPPORT, CHROME_INSTALL } from './pages.js';
import { FAVICON_SVG } from './favicon.js';
import { LIMITS, ReportError, parseReport, parseSignup, reportEmail, signupEmail } from './report.js';
import { DEMO_FILES, EXTENSION_FILES, homeWith, modScript, pageWith, panelHtml, typeFor } from './demo.js';
import { IMAGES } from './images.js';
import { noteHasFile, notePage } from './notes.js';
import { CLIP, CLIP_JS } from './clip.js';
import { INSTALL_SH } from './install.js';
import { INSTALL_PS1 } from './install-windows.js';

const CSP = {
  'default-src': "'none'", 'script-src': "'self'", 'style-src': "'unsafe-inline'", 'connect-src': "'self'", 'img-src': "'self'",
  'form-action': "'self'", 'base-uri': "'none'", 'frame-ancestors': "'none'",
};
/** The Content-Security-Policy: CSP with `changes` (a page that frames the demo, or is framed by it). */
export const csp = (changes = {}) => Object.entries({ ...CSP, ...changes }).map(([k, v]) => `${k} ${v}`).join('; ');

const SECURITY_HEADERS = {
  'Content-Security-Policy': csp(),
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

// The demo: the home page frames the side panel.
const FRAMES_DEMO = { 'Content-Security-Policy': csp({ 'frame-src': "'self'" }) };
const PANEL = { 'Content-Security-Policy': csp({ 'style-src': "'self' 'unsafe-inline'", 'frame-ancestors': "'self'" }) };
const CACHE = { 'Cache-Control': 'public, max-age=300' };

const respond = (body, type, status = 200, extra = {}) =>
  new Response(body, { status, headers: { 'Content-Type': type, ...SECURITY_HEADERS, ...extra } });
const json = (obj, status = 200) => respond(JSON.stringify(obj), 'application/json; charset=utf-8', status, { 'Cache-Control': 'no-store' });
const html = (body, status = 200, cache = 'public, max-age=300', extra = {}) => respond(body, 'text/html; charset=utf-8', status, { 'Cache-Control': cache, ...extra });
// A page with a plain form (no script needed) that posts back here: under 'no-referrer' a browser sends
// "Origin: null" with the post, which the origin check can't tell from another site's. 'same-origin'
// still sends nothing to other sites.
const FORM_PAGE = { 'Referrer-Policy': 'same-origin' };
const script = (body) => respond(body, 'text/javascript; charset=utf-8', 200, CACHE);
const bodyType = (request) => (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
const notFound = () => respond('Not found', 'text/plain', 404);

/** /install.sh: the script as release.js wrote it (`text`, or null before a release has one). GET and HEAD. */
export function installer(request, text) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return respond('Method not allowed', 'text/plain', 405);
  if (typeof text !== 'string' || !text.startsWith('#!/bin/sh\n')) return notFound();
  return respond(request.method === 'HEAD' ? null : text, 'text/x-shellscript; charset=utf-8', 200, { 'Cache-Control': 'public, max-age=300' });
}

/**
 * /install.ps1: Windows' installer as release.js wrote it (`text`, or null before a release has one), as
 * text/plain (what `irm` returns as a string). Only a filled-in install.ps1, its package pinned. GET and HEAD.
 */
export function installerWindows(request, text) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return respond('Method not allowed', 'text/plain', 405);
  if (typeof text !== 'string' || !text.startsWith('# Installs TRIF ') || !/^ {2}\$PackageSha256 = '[0-9a-f]{64}'$/m.test(text)) return notFound();
  return respond(request.method === 'HEAD' ? null : text, 'text/plain; charset=utf-8', 200, { 'Cache-Control': 'public, max-age=300' });
}

/** A side panel file from the extension's folder (ext/ in the ASSETS binding), if the panel uses it. */
// (no-cache, with the asset's ETag: the browser asks again every time and gets a 304 when nothing changed.
// The panel's files import each other, so a phone holding some of them from before a deploy (max-age) and
// fetching the rest fresh got a mix: a new sidepanel.js importing what an old lib.js doesn't have, and the
// demo's mods stopped applying until the browser was restarted.)
const EXT_CACHE = 'no-cache';
async function extensionFile(request, env, file) {
  if (!EXTENSION_FILES.has(file) || !env.ASSETS) return notFound();
  const html_ = file === 'sidepanel.html';
  const ask = !html_ && request.headers.get('If-None-Match') ? { 'If-None-Match': request.headers.get('If-None-Match') } : {};
  const res = await env.ASSETS.fetch(new Request(new URL(`/ext/${file}`, request.url), { headers: ask }));
  const etag = res.headers.get('ETag');
  if (res.status === 304) return new Response(null, { status: 304, headers: { 'Cache-Control': EXT_CACHE, ...(etag ? { ETag: etag } : {}) } });
  if (!res.ok) return notFound();
  if (html_) return html(panelHtml(await res.text()), 200, EXT_CACHE, PANEL);
  return respond(res.body, typeFor(file), 200, { 'Cache-Control': EXT_CACHE, ...(etag ? { ETag: etag } : {}) });
}

// A note's page: its videos and pictures are this site's own files.
// The iPhone app's Home Screen icon page (clip.js): it asks for nothing at all, and is framed by nothing.
const CLIP_PAGE = { 'Content-Security-Policy': csp({ 'connect-src': "'none'", 'form-action': "'none'" }) };

const NOTE_PAGE = { 'Content-Security-Policy': csp({ 'media-src': "'self'" }) };
const MEDIA_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4' };

/**
 * A note's picture or video (notes/<slug>/<file> in the ASSETS binding), whole or the byte range asked for
 * (a video player asks for ranges to start and to seek; if the binding sends the whole file, the range is cut
 * from it here).
 */
async function noteFile(request, env, slug, file) {
  const type = MEDIA_TYPES[file.split('.').pop().toLowerCase()];
  if (!type || !noteHasFile(slug, file) || !env.ASSETS) return notFound();
  const asked = request.headers.get('Range');
  const res = await env.ASSETS.fetch(new Request(new URL(`/notes/${slug}/${file}`, request.url), { headers: asked ? { Range: asked } : {} }));
  if (res.status === 416) return respond(null, type, 416, { 'Content-Range': res.headers.get('Content-Range') || '' });
  if (!res.ok) return notFound();
  const headers = { 'Cache-Control': 'public, max-age=86400', 'Accept-Ranges': 'bytes' };
  if (res.status === 206) {
    return respond(res.body, type, 206, { ...headers, 'Content-Range': res.headers.get('Content-Range'), ...(res.headers.get('Content-Length') ? { 'Content-Length': res.headers.get('Content-Length') } : {}) });
  }
  const range = asked && /^bytes=(\d*)-(\d*)$/.exec(asked);
  if (range && (range[1] || range[2])) {
    const body = new Uint8Array(await res.arrayBuffer());
    const start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    if (start >= body.length || start > end) return respond(null, type, 416, { 'Content-Range': `bytes */${body.length}` });
    return respond(body.subarray(start, end + 1), type, 206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Content-Length': String(end - start + 1) });
  }
  return respond(res.body, type, 200, { ...headers, ...(res.headers.get('Content-Length') ? { 'Content-Length': res.headers.get('Content-Length') } : {}) });
}

/**
 * The rate limit's key for an address: IPv4 as is, IPv6 by its /64 (one household or server usually
 * has a whole /64, so each of its addresses mustn't count separately).
 */
export function limitKey(ip) {
  if (!ip || !ip.includes(':')) return ip || 'unknown';
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const groups = [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/**
 * What a form's POST must pass before its body is read: the body type, that it came from this site, its
 * size, and the rate limit (the one REPORT_LIMIT binding, counted separately for each form by `name`).
 * Returns { status, error } to refuse it, or null.
 *
 * Only the forms on this site may post. A JSON body makes a browser ask first (CORS preflight, which this
 * Worker doesn't answer) before another site's page could post one; a plain form post doesn't, so the
 * origin check covers it and anything else that slips past (a browser always sends Origin with a POST;
 * see FORM_PAGE).
 * Tools that send no Origin are left to the rate limit.
 */
async function admit(request, env, { name, types, max, says }) {
  if (!types.includes(bodyType(request))) return { status: 415, error: types.length > 1 ? 'expected JSON or a form' : 'expected JSON' };
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return { status: 403, error: says.elsewhere };
  if (Number(request.headers.get('Content-Length')) > max) return { status: 413, error: says.tooLarge };
  if (env.REPORT_LIMIT) {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await env.REPORT_LIMIT.limit({ key: `${name}:${limitKey(ip)}` });
    if (!success) return { status: 429, error: says.tooMany };
  }
  return null;
}

async function receiveReport(request, env) {
  const tooLarge = 'The report is too large.';
  const refused = await admit(request, env, {
    name: 'report', types: ['application/json'], max: LIMITS.body,
    says: { elsewhere: 'Reports are sent from the form on this site.', tooLarge, tooMany: 'Too many reports from here just now. Please try again in a minute.' },
  });
  if (refused) return json({ ok: false, error: refused.error }, refused.status);
  const raw = await request.text();
  if (raw.length > LIMITS.body) return json({ ok: false, error: tooLarge }, 413);
  let report;
  try {
    let body;
    try { body = JSON.parse(raw); } catch { throw new ReportError('expected JSON'); }
    report = parseReport(body);
  } catch (e) {
    if (e instanceof ReportError) return json({ ok: false, error: e.message }, e.status);
    throw e;
  }
  if (report.spam) return json({ ok: true }); // say nothing to bots
  if (!env.REPORT_TO || !env.EMAIL) return json({ ok: false, error: "Reports aren't set up on this server yet." }, 503);
  const mail = reportEmail(report, { country: request.cf?.country, userAgent: request.headers.get('User-Agent') || '', at: new Date().toISOString() });
  try {
    await env.EMAIL.send({
      to: env.REPORT_TO,
      from: { email: env.REPORT_FROM || 'reports@timsrobot.com', name: 'TRIF reports' },
      subject: mail.subject,
      text: mail.text,
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
    });
  } catch (e) {
    console.error('sending a report failed:', e.code || '', e.message);
    return json({ ok: false, error: 'The report couldn’t be sent right now.' }, 502);
  }
  return json({ ok: true });
}

const FORM = 'application/x-www-form-urlencoded';

// A Windows waitlist signup: JSON from the page's script (answered with JSON), or a plain form post when
// the script doesn't run (answered with the thanks page, or the form again with what was wrong).
async function receiveSignup(request, env) {
  const asForm = bodyType(request) === FORM;
  let email = '';
  const reply = (status, error) => {
    if (!asForm) return json(error ? { ok: false, error } : { ok: true }, status);
    return html(windowsPage(error ? { error, email } : { thanks: true }), status, 'no-store', FORM_PAGE);
  };
  const tooLarge = 'That’s too much to send.';
  const refused = await admit(request, env, {
    name: 'windows', types: ['application/json', FORM], max: LIMITS.signup,
    says: { elsewhere: 'Please sign up with the form on timsrobot.com.', tooLarge, tooMany: 'Too many signups from here just now. Please try again in a minute.' },
  });
  if (refused) return reply(refused.status, refused.error);
  const raw = await request.text();
  if (raw.length > LIMITS.signup) return reply(413, tooLarge);
  let signup;
  try {
    let body;
    if (asForm) body = Object.fromEntries(new URLSearchParams(raw));
    else try { body = JSON.parse(raw); } catch { throw new ReportError('expected JSON'); }
    email = typeof body?.email === 'string' ? body.email.trim().slice(0, LIMITS.email) : '';
    signup = parseSignup(body);
  } catch (e) {
    if (e instanceof ReportError) return reply(e.status, e.message);
    throw e;
  }
  if (signup.spam) return reply(200); // say nothing to bots
  if (!env.REPORT_TO || !env.EMAIL) return reply(503, 'The waitlist isn’t set up on this server yet.');
  const mail = signupEmail(signup, { at: new Date().toISOString() });
  try {
    await env.EMAIL.send({
      to: env.REPORT_TO,
      from: { email: env.REPORT_FROM || 'reports@timsrobot.com', name: 'TRIF waitlist' },
      subject: mail.subject,
      text: mail.text,
      replyTo: mail.replyTo,
    });
  } catch (e) {
    console.error('sending a waitlist signup failed:', e.code || '', e.message);
    return reply(502, 'You couldn’t be added just now. Please try again later.');
  }
  return reply(200);
}

export const HOME_HOST = 'timsrobot.com';
// (and www.timsrobot.com, to the bare name)
const OLD_HOSTS = new Set(['webmods.dev', 'www.webmods.dev', 'www.timsrobot.com']);

/** The redirect for a request to an old address (OLD_HOSTS), or null. */
export function redirectFor(url) {
  const u = new URL(url);
  if (!OLD_HOSTS.has(u.hostname)) return null;
  // 308 keeps the method and body (an older form's POST /report still arrives).
  return new Response(null, { status: 308, headers: { Location: `https://${HOME_HOST}${u.pathname}${u.search}`, 'Cache-Control': 'public, max-age=3600' } });
}

export default {
  async fetch(request, env) {
    const moved = redirectFor(request.url);
    if (moved) return moved;
    const { pathname, searchParams } = new URL(request.url);
    // The no-Node installers, served from this site's own code (install.js and install-windows.js, written by
    // release.js for each release): never a redirect to a release file, which would run whatever was last uploaded there.
    if (pathname === '/install.sh') return installer(request, INSTALL_SH);
    if (pathname === '/install.ps1') return installerWindows(request, INSTALL_PS1);
    if (pathname === '/report' && request.method === 'POST') return receiveReport(request, env);
    if (pathname === '/windows' && request.method === 'POST') return receiveSignup(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD') return respond('Method not allowed', 'text/plain', 405);
    if (pathname === '/') return html(homeWith(searchParams.get('mods')), 200, undefined, FRAMES_DEMO);
    if (pathname === '/report' || pathname === '/report/') return html(pageWith(REPORT, searchParams.get('mods')));
    if (pathname === '/report.js') return script(REPORT_JS);
    if (pathname === '/windows' || pathname === '/windows/') return html(pageWith(WINDOWS, searchParams.get('mods')), 200, undefined, FORM_PAGE);
    if (pathname === '/windows.js') return script(WINDOWS_JS);
    // The privacy policy (pages.js PRIVACY, from store/PRIVACY.md): what the Chrome Web Store listing and the
    // phone app's TestFlight page link to. /support too, and /chrome, the README's install link (to the listing
    // once it's public: pages.js CHROME_INSTALL).
    if (pathname === '/privacy' || pathname === '/privacy/') return html(pageWith(PRIVACY, searchParams.get('mods')));
    if (pathname === '/support' || pathname === '/support/') return html(pageWith(SUPPORT, searchParams.get('mods')));
    if (pathname === '/chrome' || pathname === '/chrome/') return new Response(null, { status: 302, headers: { Location: CHROME_INSTALL, 'Cache-Control': 'public, max-age=300' } });
    // The phone app's page: the app's link (extension/phoneapp.js; until there is one, a line saying it's coming) and,
    // optional, the harnesses and Tim's mods (site/phone/), each file served as a download for the app to take.
    // /harnesses is the app's own link for its setup line (Harness.swift HarnessWords.setupLink).
    if (pathname === '/phone' || pathname === '/phone/') return html(PHONE);
    if (pathname === '/harnesses' || pathname === '/harnesses/') return new Response(null, { status: 302, headers: { Location: '/phone#harnesses', ...SECURITY_HEADERS, ...CACHE } });
    if (pathname.startsWith('/phone/files/')) {
      const name = pathname.slice('/phone/files/'.length);
      const it = phoneFile(name);
      return it ? respond(it.body, it.type, 200, { ...CACHE, 'Content-Disposition': `attachment; filename="${name}"` }) : notFound();
    }
    if (pathname === '/clip' || pathname === '/clip/') return html(CLIP, 200, undefined, CLIP_PAGE);
    if (pathname === '/clip.js') return script(CLIP_JS);
    // The icons and the link preview card (pages.js HEAD_TAGS).
    if (pathname === '/favicon.svg') return respond(FAVICON_SVG, 'image/svg+xml', 200, CACHE);
    if (pathname === '/favicon.ico') return extensionFile(request, env, 'icons/robot-32.png');
    if (Object.hasOwn(IMAGES, pathname)) return respond(Uint8Array.from(atob(IMAGES[pathname]), (c) => c.charCodeAt(0)), 'image/png', 200, CACHE);
    if (Object.hasOwn(DEMO_FILES, pathname)) return respond(DEMO_FILES[pathname].body, DEMO_FILES[pathname].type, 200, { 'Cache-Control': EXT_CACHE }); // (as the panel's files: one version)
    if (pathname.startsWith('/demo/mods/')) {
      const code = modScript(pathname.slice('/demo/mods/'.length));
      return code ? respond(code, 'text/javascript; charset=utf-8', 200, { 'Cache-Control': EXT_CACHE }) : notFound();
    }
    if (pathname.startsWith('/demo/ext/')) return extensionFile(request, env, pathname.slice('/demo/ext/'.length));
    const note = /^\/notes\/([a-z0-9-]+)\/?$/.exec(pathname);
    if (note) {
      const page = notePage(note[1]);
      return page ? html(page, 200, undefined, NOTE_PAGE) : notFound();
    }
    const noteMedia = /^\/notes\/([a-z0-9-]+)\/([\w.-]+)$/.exec(pathname);
    if (noteMedia) return noteFile(request, env, noteMedia[1], noteMedia[2]);
    return notFound();
  },
};
