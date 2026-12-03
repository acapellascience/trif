import { PRIVACY_HTML, PRIVACY_TITLE, PRIVACY_UPDATED, STORE_URL } from './pages-data.js';

// The pages timsrobot.com serves. Plain HTML and a few small scripts (the report and waitlist forms', and the
// home page's demo tab: demo.js); nothing loaded from anywhere else.

// The phone app's link (TestFlight's public link) is the extension's own constant, so the release fills it in
// once: while it is null the home page has no line for it and /phone isn't there (index.js).
import { PHONE_APP_URL, phoneAppLink } from '../../extension/phoneapp.js';
import { qrMatrix, qrPath } from '../../extension/qr.js';
// /phone's harnesses and Tim's mods (site/phone/, built by site/build-phone.js).
import { HARNESSES as PHONE_HARNESSES, MODS as PHONE_MODS, PACKAGES as PHONE_PACKAGES } from './phone-files.js';

// The colours: dark only, whatever the visitor's system is set to. The home page's mods (neon, the rave, the
// robot's glow) are made for a dark page, and the demo's panel matches it (demo/panel.css).
export const TOKENS = `
:root { color-scheme: dark; --bg: #18181a; --card: #222225; --fg: #ececea; --muted: #a2a29d;
  --line: #3a3a3e; --accent: #43c98d; --on-accent: #04291c; --bad: #ff8a80; }
* { box-sizing: border-box; }`;

const STYLE = `${TOKENS}
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.5 -apple-system, system-ui, "Segoe UI", sans-serif; }
main { max-width: 640px; margin: 0 auto; padding: 48px 16px 64px; }
h1 { font-size: 28px; margin: 0 0 4px; letter-spacing: -0.01em; }
.lead { color: var(--muted); margin: 0 0 28px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 20px; }
label { display: block; font-weight: 600; margin: 0 0 6px; }
.hint { font-weight: 400; color: var(--muted); }
textarea, input[type=text], input[type=email] { width: 100%; font: inherit; color: inherit; background: var(--bg);
  border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
textarea:focus, input:focus { outline: 2px solid var(--accent); outline-offset: -1px; border-color: transparent; }
.field { margin: 0 0 18px; }
pre { margin: 8px 0 0; max-height: 260px; overflow: auto; background: var(--bg); border: 1px solid var(--line);
  border-radius: 8px; padding: 10px 12px; font: 12px/1.45 ui-monospace, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
details summary { cursor: pointer; color: var(--muted); }
.check { display: flex; gap: 8px; align-items: center; font-weight: 400; }
button { font: inherit; font-weight: 600; border: 0; border-radius: 8px; padding: 10px 20px; background: var(--accent);
  color: var(--on-accent); cursor: pointer; }
button:disabled { opacity: .6; cursor: default; }
.note { color: var(--muted); font-size: 13px; margin: 12px 0 0; }
.error { color: var(--bad); }
.done h2 { margin: 0 0 6px; font-size: 20px; }
.trap { position: absolute; left: -10000px; width: 1px; height: 1px; overflow: hidden; }
a { color: var(--accent); }
code { font: 13px ui-monospace, Menlo, monospace; }
`;

// Every page's icons and link preview: the robot in the tab (favicon.svg, favicon.ico for browsers without
// SVG icons), on a home screen (apple-touch-icon.png), and the card a link to the site shows in iMessage,
// Slack, X… (og.png; site/build-images.js draws the PNGs into src/images.js).
export const SITE = 'https://timsrobot.com';
export const HEAD_TAGS = `<meta name="description" content="Fix any website with your own coding agent. Free and open source.">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Tim's Robot Internet Fixer">
<meta property="og:title" content="Tim's Robot Internet Fixer">
<meta property="og:description" content="Fix any website with your own coding agent.">
<meta property="og:url" content="${SITE}/">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The TRIF robot: Tim's Robot Internet Fixer. Fix any website with your own coding agent.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}/og.png">`;

export function page(title, body, { script = '', style = '', after = '', head = '' } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${HEAD_TAGS}
<style>${STYLE}${style}</style>${head}
</head>
<body>
<main>
${body}
</main>${after}${script ? `\n<script src="${script}"></script>` : ''}
</body>
</html>
`;
}

// The side panel's big shaded robot (extension/icons/robot-shaded.svg, drawn by scripts/render-icon.js),
// inline so the page loads nothing else; tests/site.test.js checks it still matches the extension's.
export const ROBOT_SVG = `<svg class="robot" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#44e0a8"/><stop offset="1" stop-color="#1e9a6c"/></linearGradient>
    <radialGradient id="e" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#a7f3d0"/><stop offset="1" stop-color="#2fc58d"/></radialGradient>
    <filter id="h" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur in="SourceGraphic" stdDeviation="1.5" result="b"/><feColorMatrix in="b" type="matrix" values="0 0 0 0 0.204  0 0 0 0 0.827  0 0 0 0 0.6  0 0 0 0.5 0" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <polygon points="115,64 115,64.89 115,65.78 115,66.67 114.99,67.57 114.99,68.46 114.98,69.36 114.97,70.26 114.95,71.16 114.93,72.07 114.91,72.98 114.88,73.89 114.84,74.81 114.79,75.73 114.74,76.65 114.68,77.58 114.61,78.51 114.52,79.45 114.43,80.39 114.32,81.33 114.21,82.27 114.07,83.22 113.93,84.17 113.76,85.12 113.58,86.08 113.38,87.03 113.17,87.98 112.93,88.93 112.67,89.88 112.4,90.83 112.09,91.77 111.77,92.7 111.42,93.63 111.05,94.55 110.65,95.46 110.22,96.36 109.77,97.25 109.29,98.13 108.78,98.99 108.25,99.83 107.69,100.66 107.1,101.47 106.48,102.25 105.84,103.02 105.17,103.76 104.48,104.48 103.76,105.17 103.02,105.84 102.25,106.48 101.47,107.1 100.66,107.69 99.83,108.25 98.99,108.78 98.13,109.29 97.25,109.77 96.36,110.22 95.46,110.65 94.55,111.05 93.63,111.42 92.7,111.77 91.77,112.09 90.83,112.4 89.88,112.67 88.93,112.93 87.98,113.17 87.03,113.38 86.08,113.58 85.12,113.76 84.17,113.93 83.22,114.07 82.27,114.21 81.33,114.32 80.39,114.43 79.45,114.52 78.51,114.61 77.58,114.68 76.65,114.74 75.73,114.79 74.81,114.84 73.89,114.88 72.98,114.91 72.07,114.93 71.16,114.95 70.26,114.97 69.36,114.98 68.46,114.99 67.57,114.99 66.67,115 65.78,115 64.89,115 64,115 63.11,115 62.22,115 61.33,115 60.43,114.99 59.54,114.99 58.64,114.98 57.74,114.97 56.84,114.95 55.93,114.93 55.02,114.91 54.11,114.88 53.19,114.84 52.27,114.79 51.35,114.74 50.42,114.68 49.49,114.61 48.55,114.52 47.61,114.43 46.67,114.32 45.73,114.21 44.78,114.07 43.83,113.93 42.88,113.76 41.92,113.58 40.97,113.38 40.02,113.17 39.07,112.93 38.12,112.67 37.17,112.4 36.23,112.09 35.3,111.77 34.37,111.42 33.45,111.05 32.54,110.65 31.64,110.22 30.75,109.77 29.87,109.29 29.01,108.78 28.17,108.25 27.34,107.69 26.53,107.1 25.75,106.48 24.98,105.84 24.24,105.17 23.52,104.48 22.83,103.76 22.16,103.02 21.52,102.25 20.9,101.47 20.31,100.66 19.75,99.83 19.22,98.99 18.71,98.13 18.23,97.25 17.78,96.36 17.35,95.46 16.95,94.55 16.58,93.63 16.23,92.7 15.91,91.77 15.6,90.83 15.33,89.88 15.07,88.93 14.83,87.98 14.62,87.03 14.42,86.08 14.24,85.12 14.07,84.17 13.93,83.22 13.79,82.27 13.68,81.33 13.57,80.39 13.48,79.45 13.39,78.51 13.32,77.58 13.26,76.65 13.21,75.73 13.16,74.81 13.12,73.89 13.09,72.98 13.07,72.07 13.05,71.16 13.03,70.26 13.02,69.36 13.01,68.46 13.01,67.57 13,66.67 13,65.78 13,64.89 13,64 13,63.11 13,62.22 13,61.33 13.01,60.43 13.01,59.54 13.02,58.64 13.03,57.74 13.05,56.84 13.07,55.93 13.09,55.02 13.12,54.11 13.16,53.19 13.21,52.27 13.26,51.35 13.32,50.42 13.39,49.49 13.48,48.55 13.57,47.61 13.68,46.67 13.79,45.73 13.93,44.78 14.07,43.83 14.24,42.88 14.42,41.92 14.62,40.97 14.83,40.02 15.07,39.07 15.33,38.12 15.6,37.17 15.91,36.23 16.23,35.3 16.58,34.37 16.95,33.45 17.35,32.54 17.78,31.64 18.23,30.75 18.71,29.87 19.22,29.01 19.75,28.17 20.31,27.34 20.9,26.53 21.52,25.75 22.16,24.98 22.83,24.24 23.52,23.52 24.24,22.83 24.98,22.16 25.75,21.52 26.53,20.9 27.34,20.31 28.17,19.75 29.01,19.22 29.87,18.71 30.75,18.23 31.64,17.78 32.54,17.35 33.45,16.95 34.37,16.58 35.3,16.23 36.23,15.91 37.17,15.6 38.12,15.33 39.07,15.07 40.02,14.83 40.97,14.62 41.92,14.42 42.88,14.24 43.83,14.07 44.78,13.93 45.73,13.79 46.67,13.68 47.61,13.57 48.55,13.48 49.49,13.39 50.42,13.32 51.35,13.26 52.27,13.21 53.19,13.16 54.11,13.12 55.02,13.09 55.93,13.07 56.84,13.05 57.74,13.03 58.64,13.02 59.54,13.01 60.43,13.01 61.33,13 62.22,13 63.11,13 64,13 64.89,13 65.78,13 66.67,13 67.57,13.01 68.46,13.01 69.36,13.02 70.26,13.03 71.16,13.05 72.07,13.07 72.98,13.09 73.89,13.12 74.81,13.16 75.73,13.21 76.65,13.26 77.58,13.32 78.51,13.39 79.45,13.48 80.39,13.57 81.33,13.68 82.27,13.79 83.22,13.93 84.17,14.07 85.12,14.24 86.08,14.42 87.03,14.62 87.98,14.83 88.93,15.07 89.88,15.33 90.83,15.6 91.77,15.91 92.7,16.23 93.63,16.58 94.55,16.95 95.46,17.35 96.36,17.78 97.25,18.23 98.13,18.71 98.99,19.22 99.83,19.75 100.66,20.31 101.47,20.9 102.25,21.52 103.02,22.16 103.76,22.83 104.48,23.52 105.17,24.24 105.84,24.98 106.48,25.75 107.1,26.53 107.69,27.34 108.25,28.17 108.78,29.01 109.29,29.87 109.77,30.75 110.22,31.64 110.65,32.54 111.05,33.45 111.42,34.37 111.77,35.3 112.09,36.23 112.4,37.17 112.67,38.12 112.93,39.07 113.17,40.02 113.38,40.97 113.58,41.92 113.76,42.88 113.93,43.83 114.07,44.78 114.21,45.73 114.32,46.67 114.43,47.61 114.52,48.55 114.61,49.49 114.68,50.42 114.74,51.35 114.79,52.27 114.84,53.19 114.88,54.11 114.91,55.02 114.93,55.93 114.95,56.84 114.97,57.74 114.98,58.64 114.99,59.54 114.99,60.43 115,61.33 115,62.22 115,63.11" fill="#18181a" stroke="url(#r)" stroke-width="10" stroke-linejoin="round"/>
  <g filter="url(#h)"><polygon points="57.35,63 57.35,63.22 57.35,63.43 57.34,63.65 57.34,63.86 57.33,64.08 57.32,64.3 57.31,64.51 57.3,64.73 57.29,64.95 57.27,65.16 57.25,65.38 57.22,65.6 57.2,65.82 57.17,66.03 57.14,66.25 57.1,66.47 57.06,66.69 57.02,66.91 56.98,67.12 56.93,67.34 56.88,67.56 56.83,67.78 56.77,68 56.71,68.21 56.64,68.43 56.57,68.64 56.5,68.86 56.42,69.07 56.34,69.29 56.25,69.5 56.16,69.71 56.07,69.92 55.97,70.13 55.87,70.33 55.76,70.54 55.65,70.74 55.54,70.94 55.42,71.14 55.3,71.34 55.17,71.53 55.04,71.73 54.9,71.92 54.76,72.1 54.62,72.29 54.47,72.47 54.31,72.64 54.16,72.82 53.99,72.99 53.83,73.16 53.66,73.32 53.49,73.48 53.31,73.64 53.13,73.79 52.94,73.94 52.76,74.08 52.57,74.22 52.37,74.35 52.18,74.48 51.97,74.61 51.77,74.73 51.57,74.85 51.36,74.96 51.15,75.06 50.93,75.17 50.72,75.26 50.5,75.36 50.28,75.44 50.06,75.53 49.84,75.61 49.62,75.68 49.39,75.75 49.16,75.81 48.94,75.87 48.71,75.93 48.48,75.98 48.25,76.03 48.02,76.07 47.79,76.11 47.56,76.14 47.32,76.18 47.09,76.2 46.86,76.23 46.63,76.25 46.39,76.26 46.16,76.27 45.93,76.28 45.7,76.29 45.46,76.3 45.23,76.3 45,76.3 44.77,76.3 44.54,76.3 44.3,76.29 44.07,76.28 43.84,76.27 43.61,76.26 43.37,76.25 43.14,76.23 42.91,76.2 42.68,76.18 42.44,76.14 42.21,76.11 41.98,76.07 41.75,76.03 41.52,75.98 41.29,75.93 41.06,75.87 40.84,75.81 40.61,75.75 40.38,75.68 40.16,75.61 39.94,75.53 39.72,75.44 39.5,75.36 39.28,75.26 39.07,75.17 38.85,75.06 38.64,74.96 38.43,74.85 38.23,74.73 38.03,74.61 37.82,74.48 37.63,74.35 37.43,74.22 37.24,74.08 37.06,73.94 36.87,73.79 36.69,73.64 36.51,73.48 36.34,73.32 36.17,73.16 36.01,72.99 35.84,72.82 35.69,72.64 35.53,72.47 35.38,72.29 35.24,72.1 35.1,71.92 34.96,71.73 34.83,71.53 34.7,71.34 34.58,71.14 34.46,70.94 34.35,70.74 34.24,70.54 34.13,70.33 34.03,70.13 33.93,69.92 33.84,69.71 33.75,69.5 33.66,69.29 33.58,69.07 33.5,68.86 33.43,68.64 33.36,68.43 33.29,68.21 33.23,68 33.17,67.78 33.12,67.56 33.07,67.34 33.02,67.12 32.98,66.91 32.94,66.69 32.9,66.47 32.86,66.25 32.83,66.03 32.8,65.82 32.78,65.6 32.75,65.38 32.73,65.16 32.71,64.95 32.7,64.73 32.69,64.51 32.68,64.3 32.67,64.08 32.66,63.86 32.66,63.65 32.65,63.43 32.65,63.22 32.65,63 32.65,62.78 32.65,62.57 32.66,62.35 32.66,62.14 32.67,61.92 32.68,61.7 32.69,61.49 32.7,61.27 32.71,61.05 32.73,60.84 32.75,60.62 32.78,60.4 32.8,60.18 32.83,59.97 32.86,59.75 32.9,59.53 32.94,59.31 32.98,59.09 33.02,58.88 33.07,58.66 33.12,58.44 33.17,58.22 33.23,58 33.29,57.79 33.36,57.57 33.43,57.36 33.5,57.14 33.58,56.93 33.66,56.71 33.75,56.5 33.84,56.29 33.93,56.08 34.03,55.87 34.13,55.67 34.24,55.46 34.35,55.26 34.46,55.06 34.58,54.86 34.7,54.66 34.83,54.47 34.96,54.27 35.1,54.08 35.24,53.9 35.38,53.71 35.53,53.53 35.69,53.36 35.84,53.18 36.01,53.01 36.17,52.84 36.34,52.68 36.51,52.52 36.69,52.36 36.87,52.21 37.06,52.06 37.24,51.92 37.43,51.78 37.63,51.65 37.82,51.52 38.03,51.39 38.23,51.27 38.43,51.15 38.64,51.04 38.85,50.94 39.07,50.83 39.28,50.74 39.5,50.64 39.72,50.56 39.94,50.47 40.16,50.39 40.38,50.32 40.61,50.25 40.84,50.19 41.06,50.13 41.29,50.07 41.52,50.02 41.75,49.97 41.98,49.93 42.21,49.89 42.44,49.86 42.68,49.82 42.91,49.8 43.14,49.77 43.37,49.75 43.61,49.74 43.84,49.73 44.07,49.72 44.3,49.71 44.54,49.7 44.77,49.7 45,49.7 45.23,49.7 45.46,49.7 45.7,49.71 45.93,49.72 46.16,49.73 46.39,49.74 46.63,49.75 46.86,49.77 47.09,49.8 47.32,49.82 47.56,49.86 47.79,49.89 48.02,49.93 48.25,49.97 48.48,50.02 48.71,50.07 48.94,50.13 49.16,50.19 49.39,50.25 49.62,50.32 49.84,50.39 50.06,50.47 50.28,50.56 50.5,50.64 50.72,50.74 50.93,50.83 51.15,50.94 51.36,51.04 51.57,51.15 51.77,51.27 51.97,51.39 52.18,51.52 52.37,51.65 52.57,51.78 52.76,51.92 52.94,52.06 53.13,52.21 53.31,52.36 53.49,52.52 53.66,52.68 53.83,52.84 53.99,53.01 54.16,53.18 54.31,53.36 54.47,53.53 54.62,53.71 54.76,53.9 54.9,54.08 55.04,54.27 55.17,54.47 55.3,54.66 55.42,54.86 55.54,55.06 55.65,55.26 55.76,55.46 55.87,55.67 55.97,55.87 56.07,56.08 56.16,56.29 56.25,56.5 56.34,56.71 56.42,56.93 56.5,57.14 56.57,57.36 56.64,57.57 56.71,57.79 56.77,58 56.83,58.22 56.88,58.44 56.93,58.66 56.98,58.88 57.02,59.09 57.06,59.31 57.1,59.53 57.14,59.75 57.17,59.97 57.2,60.18 57.22,60.4 57.25,60.62 57.27,60.84 57.29,61.05 57.3,61.27 57.31,61.49 57.32,61.7 57.33,61.92 57.34,62.14 57.34,62.35 57.35,62.57 57.35,62.78" fill="url(#e)"/><polygon points="95.35,63 95.35,63.22 95.35,63.43 95.34,63.65 95.34,63.86 95.33,64.08 95.32,64.3 95.31,64.51 95.3,64.73 95.29,64.95 95.27,65.16 95.25,65.38 95.22,65.6 95.2,65.82 95.17,66.03 95.14,66.25 95.1,66.47 95.06,66.69 95.02,66.91 94.98,67.12 94.93,67.34 94.88,67.56 94.83,67.78 94.77,68 94.71,68.21 94.64,68.43 94.57,68.64 94.5,68.86 94.42,69.07 94.34,69.29 94.25,69.5 94.16,69.71 94.07,69.92 93.97,70.13 93.87,70.33 93.76,70.54 93.65,70.74 93.54,70.94 93.42,71.14 93.3,71.34 93.17,71.53 93.04,71.73 92.9,71.92 92.76,72.1 92.62,72.29 92.47,72.47 92.31,72.64 92.16,72.82 91.99,72.99 91.83,73.16 91.66,73.32 91.49,73.48 91.31,73.64 91.13,73.79 90.94,73.94 90.76,74.08 90.57,74.22 90.37,74.35 90.18,74.48 89.97,74.61 89.77,74.73 89.57,74.85 89.36,74.96 89.15,75.06 88.93,75.17 88.72,75.26 88.5,75.36 88.28,75.44 88.06,75.53 87.84,75.61 87.62,75.68 87.39,75.75 87.16,75.81 86.94,75.87 86.71,75.93 86.48,75.98 86.25,76.03 86.02,76.07 85.79,76.11 85.56,76.14 85.32,76.18 85.09,76.2 84.86,76.23 84.63,76.25 84.39,76.26 84.16,76.27 83.93,76.28 83.7,76.29 83.46,76.3 83.23,76.3 83,76.3 82.77,76.3 82.54,76.3 82.3,76.29 82.07,76.28 81.84,76.27 81.61,76.26 81.37,76.25 81.14,76.23 80.91,76.2 80.68,76.18 80.44,76.14 80.21,76.11 79.98,76.07 79.75,76.03 79.52,75.98 79.29,75.93 79.06,75.87 78.84,75.81 78.61,75.75 78.38,75.68 78.16,75.61 77.94,75.53 77.72,75.44 77.5,75.36 77.28,75.26 77.07,75.17 76.85,75.06 76.64,74.96 76.43,74.85 76.23,74.73 76.03,74.61 75.82,74.48 75.63,74.35 75.43,74.22 75.24,74.08 75.06,73.94 74.87,73.79 74.69,73.64 74.51,73.48 74.34,73.32 74.17,73.16 74.01,72.99 73.84,72.82 73.69,72.64 73.53,72.47 73.38,72.29 73.24,72.1 73.1,71.92 72.96,71.73 72.83,71.53 72.7,71.34 72.58,71.14 72.46,70.94 72.35,70.74 72.24,70.54 72.13,70.33 72.03,70.13 71.93,69.92 71.84,69.71 71.75,69.5 71.66,69.29 71.58,69.07 71.5,68.86 71.43,68.64 71.36,68.43 71.29,68.21 71.23,68 71.17,67.78 71.12,67.56 71.07,67.34 71.02,67.12 70.98,66.91 70.94,66.69 70.9,66.47 70.86,66.25 70.83,66.03 70.8,65.82 70.78,65.6 70.75,65.38 70.73,65.16 70.71,64.95 70.7,64.73 70.69,64.51 70.68,64.3 70.67,64.08 70.66,63.86 70.66,63.65 70.65,63.43 70.65,63.22 70.65,63 70.65,62.78 70.65,62.57 70.66,62.35 70.66,62.14 70.67,61.92 70.68,61.7 70.69,61.49 70.7,61.27 70.71,61.05 70.73,60.84 70.75,60.62 70.78,60.4 70.8,60.18 70.83,59.97 70.86,59.75 70.9,59.53 70.94,59.31 70.98,59.09 71.02,58.88 71.07,58.66 71.12,58.44 71.17,58.22 71.23,58 71.29,57.79 71.36,57.57 71.43,57.36 71.5,57.14 71.58,56.93 71.66,56.71 71.75,56.5 71.84,56.29 71.93,56.08 72.03,55.87 72.13,55.67 72.24,55.46 72.35,55.26 72.46,55.06 72.58,54.86 72.7,54.66 72.83,54.47 72.96,54.27 73.1,54.08 73.24,53.9 73.38,53.71 73.53,53.53 73.69,53.36 73.84,53.18 74.01,53.01 74.17,52.84 74.34,52.68 74.51,52.52 74.69,52.36 74.87,52.21 75.06,52.06 75.24,51.92 75.43,51.78 75.63,51.65 75.82,51.52 76.03,51.39 76.23,51.27 76.43,51.15 76.64,51.04 76.85,50.94 77.07,50.83 77.28,50.74 77.5,50.64 77.72,50.56 77.94,50.47 78.16,50.39 78.38,50.32 78.61,50.25 78.84,50.19 79.06,50.13 79.29,50.07 79.52,50.02 79.75,49.97 79.98,49.93 80.21,49.89 80.44,49.86 80.68,49.82 80.91,49.8 81.14,49.77 81.37,49.75 81.61,49.74 81.84,49.73 82.07,49.72 82.3,49.71 82.54,49.7 82.77,49.7 83,49.7 83.23,49.7 83.46,49.7 83.7,49.71 83.93,49.72 84.16,49.73 84.39,49.74 84.63,49.75 84.86,49.77 85.09,49.8 85.32,49.82 85.56,49.86 85.79,49.89 86.02,49.93 86.25,49.97 86.48,50.02 86.71,50.07 86.94,50.13 87.16,50.19 87.39,50.25 87.62,50.32 87.84,50.39 88.06,50.47 88.28,50.56 88.5,50.64 88.72,50.74 88.93,50.83 89.15,50.94 89.36,51.04 89.57,51.15 89.77,51.27 89.97,51.39 90.18,51.52 90.37,51.65 90.57,51.78 90.76,51.92 90.94,52.06 91.13,52.21 91.31,52.36 91.49,52.52 91.66,52.68 91.83,52.84 91.99,53.01 92.16,53.18 92.31,53.36 92.47,53.53 92.62,53.71 92.76,53.9 92.9,54.08 93.04,54.27 93.17,54.47 93.3,54.66 93.42,54.86 93.54,55.06 93.65,55.26 93.76,55.46 93.87,55.67 93.97,55.87 94.07,56.08 94.16,56.29 94.25,56.5 94.34,56.71 94.42,56.93 94.5,57.14 94.57,57.36 94.64,57.57 94.71,57.79 94.77,58 94.83,58.22 94.88,58.44 94.93,58.66 94.98,58.88 95.02,59.09 95.06,59.31 95.1,59.53 95.14,59.75 95.17,59.97 95.2,60.18 95.22,60.4 95.25,60.62 95.27,60.84 95.29,61.05 95.3,61.27 95.31,61.49 95.32,61.7 95.33,61.92 95.34,62.14 95.34,62.35 95.35,62.57 95.35,62.78" fill="url(#e)"/></g>
</svg>`;


const REPO = 'https://github.com/acapellascience/trif';
// Where Chrome's extension comes from: the Web Store listing once it's public (helper/lib/paths.js
// STORE_LISTED, via build-pages.js), else the README's Load unpacked steps. /chrome redirects there.
export const CHROME_INSTALL = STORE_URL || `${REPO}#install`;

// The home page: the robot, the name and what it does, two links, what you need. Wider than the form.
const HOME_STYLE = `
main.home { max-width: 920px; padding-top: 56px; display: grid; gap: 56px; }
.hero { display: grid; justify-items: center; text-align: center; gap: 12px; }
.robot { width: 112px; height: 112px; }
.hero h1 { font-size: clamp(30px, 5vw, 44px); line-height: 1.1; margin: 6px 0 0; letter-spacing: -0.02em; }
.tagline { font-size: clamp(18px, 2.4vw, 22px); margin: 0; }
.small { color: var(--muted); margin: 0; font-size: 14px; }
.links { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }
.btn { font-weight: 600; text-decoration: none; border-radius: 9px; padding: 10px 20px; background: var(--accent); color: var(--on-accent); }
.btn.plain { background: var(--card); color: var(--fg); border: 1px solid var(--line); }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
.two h2 { font-size: 22px; margin: 0 0 14px; letter-spacing: -0.01em; }
.two ul { margin: 0; padding-left: 18px; color: var(--muted); display: grid; gap: 6px; }
.two ul b { color: var(--fg); font-weight: 600; }
.two p { margin: 0; color: var(--muted); }
.two code { background: var(--card); border: 1px solid var(--line); padding: 1px 6px; border-radius: 5px; }
footer { max-width: 920px; margin: 0 auto; padding: 22px 16px 40px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; display: flex; gap: 18px; flex-wrap: wrap; }
footer a { color: var(--muted); }
/* On a computer, the space between the parts follows the window's height (once more each time it changes):
   what the content leaves free (the window less about 560px, the page with no space between its parts)
   shared out above the hero, between the sections, before the footer and around it, each within limits,
   so the footer shows in a laptop's window and a big screen isn't all empty below. Space only: sizes
   stay. (Mods find the page's parts and measure them as they are, so they see the new space.) */
@media (min-width: 701px) {
  :root { --home-free: calc(100dvh - var(--home-content, 560px)); } /* (site/demo/space.js measures the content) */
  main.home { padding-top: clamp(16px, calc(var(--home-free) * .24), 150px); gap: clamp(20px, calc(var(--home-free) * .30), 150px);
    padding-bottom: clamp(12px, calc(var(--home-free) * .16), 90px); }
  main.home + footer { padding-top: clamp(12px, calc(var(--home-free) * .12), 48px); padding-bottom: clamp(12px, calc(var(--home-free) * .18), 72px); }
}
/* (on a phone: less space between the hero and What you need, and less before the footer) */
@media (max-width: 720px) { .two { grid-template-columns: 1fr; } main.home { gap: 20px; padding-bottom: 36px; } }
/* (a narrow phone: the title and the line under it a little smaller, so each stays on one line, the home
   page's mods included: the neon title's letters, the typing tagline's cursor) */
@media (max-width: 420px) { .hero h1 { font-size: 28px; } .tagline { font-size: 16.5px; } }
`;

// The demo: a tab on the right edge, shown by demo.js (site/demo/tab.js), opens the real side panel docked
// to the right of the page (in the top layer, above mods' full-window layers); the page moves over to make
// room. At phone width the panel is a sheet over the bottom of the page.
const DEMO_STYLE = `
/* (The tab and the panel are moved out of <body> by demo.js, into the top layer where there is one: mods
   that take the page apart leave them alone. Their own styles say everything, so page-wide ones don't.) */
.demo-tab { position: fixed; z-index: 2147483646; inset: 50% 0 auto auto; margin: 0; transform: translateY(-50%); writing-mode: vertical-rl;
  padding: 14px 7px; background: var(--card); color: var(--fg); border: 1px solid var(--line); border-right: 0;
  border-radius: 8px 0 0 8px; font: 600 13px/1 -apple-system, system-ui, "Segoe UI", sans-serif; cursor: pointer; overflow: visible; }
.demo-tab:hover { color: var(--accent); }
.demo-tab[hidden] { display: none; }
.demo-under { display: none; }
/* the phone keyboard is up for the demo's message box: the page itself can't scroll meanwhile (demo.js:
   keyboardUp), or the phone moves it, and the sheet and its text cursor with it, a frame apart */
html.demo-kb, html.demo-kb body { overflow: hidden !important; overscroll-behavior: none !important; }
/* and the page's own background (what shows past its edges when the phone slides or bounces it) is the
   sheet's colour meanwhile */
html.demo-kb { background: var(--card) !important; }
/* and the whole page is gone: only the sheet shows, on the sheet's colour (the phone slides the page
   about with the keyboard up, whatever a page says) */
html.demo-kb > :not(.demo-panel, head) { visibility: hidden !important; }
.demo-panel { position: fixed; z-index: 2147483647; inset: 0 0 0 auto; width: 360px; height: auto; max-width: 100%; max-height: none;
  margin: 0; padding: 0; border: 0; border-left: 1px solid var(--line); background: var(--card); color: var(--fg);
  font: 13px/1.4 -apple-system, system-ui, "Segoe UI", sans-serif; display: none; flex-direction: column; overflow: hidden; }
.demo-panel:popover-open { display: flex; }
.demo-panel:not([popover]):not([hidden]) { display: flex; }
.demo-panel-top { display: flex; align-items: center; justify-content: space-between; padding: 3px 6px 3px 12px;
  border-bottom: 1px solid var(--line); color: var(--muted); font-size: 12px; }
.demo-close { padding: 2px 8px; background: none; color: var(--muted); font-size: 18px; font-weight: 400; line-height: 1.2; border-radius: 6px; }
.demo-close:hover { background: var(--bg); color: var(--fg); }
.demo-panel iframe { flex: 1; min-height: 0; width: 100%; border: 0; display: block; }
.demo-panel-note { margin: 0; padding: 6px 12px; border-top: 1px solid var(--line); color: var(--muted); font-size: 11px; line-height: 1.4; }
@media (min-width: 701px) { html.demo-open body { margin-right: 360px; } }
/* (Mods' full-window layers, the shooter's banner among them, size and place themselves by the window as
   innerWidth / innerHeight measure it, which demo.js narrows to the part beside the panel or above the sheet.) */
@media (max-width: 700px) {
  .demo-panel { inset: auto 0 0 0; width: auto; height: 40vh; height: calc(40dvh + var(--demo-grow, 0px)); min-height: calc(260px + var(--demo-grow, 0px)); max-height: 85dvh; border-left: 0; border-top: 1px solid var(--line);
    border-radius: 12px 12px 0 0; transition: height .25s ease;
    /* its shadow, and two copies of itself below it (off the screen, normally): with the keyboard up, an
       iPhone can leave a gap between the sheet and the keyboard, which would show the page behind (a
       rainbow stripe under Rainbow Rave) */
    box-shadow: 0 -6px 24px rgb(0 0 0 / 0.15); }
  /* under the open sheet, to the bottom of the whole screen, in the sheet's colour (demo.js: under) */
  /* (the layer under the open sheet, demo.js: under, is off: .demo-under stays hidden) */
  /* the top bar is the handle: swipe it down to tuck the sheet away, up (or tap it) to bring it back (demo.js) */
  .demo-panel-top { position: relative; height: 34px; flex: none; padding: 4px 6px 0 14px; touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
  .demo-panel-top::before { content: ''; position: absolute; left: 50%; top: 6px; width: 36px; height: 4px; margin-left: -18px;
    border-radius: 2px; background: var(--line); }
  .demo-close { font-size: 20px; padding: 0 12px; }
  /* sandbox mode (after You Win): nearly full height, so the open mod list and the note both show */
  html.demo-tall .demo-panel { height: 88dvh; max-height: 88dvh; }
  html.demo-open.demo-tall body { padding-bottom: 88dvh; }
  html.demo-min .demo-panel { height: 35px; min-height: 0; }
  /* room under the page for the sheet, so the end of it (the footer) can scroll up above the sheet */
  html.demo-open body { padding-bottom: max(40vh, 260px); padding-bottom: max(calc(40dvh + var(--demo-grow, 0px)), calc(260px + var(--demo-grow, 0px))); }
  html.demo-open.demo-min body { padding-bottom: 35px; }
  /* (no room for it on a phone: the page says what the demo is) */
  .demo-panel-note { display: none; }
}
`;

/** The home page, with the demo's tab, and `head` and `tail` (the mods the demo switched on: demo.js). */
export function homePage({ head = '', tail = '', appUrl = PHONE_APP_URL } = {}) {
  return page("Tim's Robot Internet Fixer", `
<section class="hero">
  ${ROBOT_SVG}
  <h1>Tim's Robot Internet Fixer</h1>
  <p class="tagline">Fix any website with your own coding agent.</p>
  <p class="small">Free and open source. In beta, for Mac.</p>${phoneAppLink(appUrl) ? `
  <p class="small phone-line">And for your phone: <a href="/phone">TRIF browser</a>, in beta on iPhone.</p>` : ''}
  <p class="links">${STORE_URL ? `<a class="btn" href="${STORE_URL}" target="_blank" rel="noopener">Add to Chrome</a>` : `<a class="btn" href="${REPO}#install" target="_blank" rel="noopener">Get it</a>`}<a class="btn plain" href="${REPO}" target="_blank" rel="noopener">GitHub</a></p>
</section>
<section class="two">
  <div>
    <h2>What you need</h2>
    <ul>
      <li><b>A Mac</b> (Linux works too; not Windows yet)</li>
      <li><b>Chrome</b> 138 or newer, or <b>Firefox</b></li>
      <li><b>Node</b> 18 or newer</li>
      <li><b>A coding agent:</b> Claude Code or Codex, on your own account, or an open model</li>
    </ul>
  </div>
  <div>
    <h2>Yours, on your computer</h2>
    <p>Mods are plain JavaScript files in <code>~/.trif</code>: you can read them, edit them, share them, or switch them off. TRIF collects nothing. The only thing that ever reaches me is a problem report, if you choose to send one.</p>
  </div>
</section>`, {
    style: HOME_STYLE + DEMO_STYLE,
    head,
    after: `\n<footer><a href="/notes/the-internet-is-bad" title="the internet is bad but now we can fix it">TIIBBNWCFI</a><a href="${REPO}" target="_blank" rel="noopener">GitHub</a><a href="/report" target="_blank" rel="noopener">Report a problem</a><a href="/windows" target="_blank" rel="noopener">Windows</a><a href="/support">Support</a><a href="/privacy">Privacy</a></footer>` +
      '\n<button type="button" class="demo-tab" hidden>Try the demo</button>\n<script src="/space.js" defer></script>\n<script src="/demo.js" defer></script>' + tail,
  }).replace('<main>', '<main class="home">');
}

export const HOME = homePage();


export const REPORT = page('Report a problem · TRIF', `
<h1>Report a problem</h1>
<p class="lead">Tell the TRIF developer what went wrong.</p>
<form id="form" class="card" novalidate>
  <div class="field">
    <label for="what">What went wrong?</label>
    <textarea id="what" rows="6" maxlength="5000" required
      placeholder="What you did, what you expected, and what happened instead."></textarea>
  </div>
  <div class="field">
    <label for="site">Which site? <span class="hint">(optional)</span></label>
    <input id="site" type="text" maxlength="200" placeholder="e.g. x.com" autocomplete="off">
  </div>
  <div class="field">
    <label for="email">Your email <span class="hint">(optional, if you'd like a reply)</span></label>
    <input id="email" type="email" maxlength="200" autocomplete="email">
  </div>
  <div class="field" id="details-field" hidden>
    <label class="check"><input id="include" type="checkbox" checked> Include details from TRIF</label>
    <details>
      <summary>What's included</summary>
      <pre id="details"></pre>
    </details>
  </div>
  <div class="field" id="paste-field">
    <label for="pasted">Details from TRIF <span class="hint">(optional)</span></label>
    <textarea id="pasted" rows="4" maxlength="30000"
      placeholder="If you can, paste what this Terminal command prints: ~/.trif/bin/trif report"></textarea>
  </div>
  <div class="trap" aria-hidden="true"><label for="website">Website</label><input id="website" type="text" tabindex="-1" autocomplete="off"></div>
  <button id="send" type="submit">Send report</button>
  <p id="status" class="note" role="status">The report goes to the TRIF developer and nowhere else. It doesn't ask
    who you are: your email only if you add it, and your country and browser, as every website sees them. The details
    list versions, recent errors and the sites involved, without your name or full page addresses.</p>
</form>
<div id="done" class="card done" hidden>
  <h2>Thanks, it's sent.</h2>
  <p style="margin:0">Thanks for helping make TRIF better. If you left your email, you may hear back.</p>
</div>`, { script: '/report.js' });

// The form's script. Details from TRIF arrive after the # (r=<report>&s=<site>): browsers never send
// that part to a server, so nothing leaves the computer until the person presses Send.
export const REPORT_JS = `(() => {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.hash.slice(1));
  const details = params.get('r') || '';
  if (params.get('s')) $('site').value = params.get('s');
  if (details) {
    $('details').textContent = details;
    $('details-field').hidden = false;
    $('paste-field').hidden = true;
  }
  if (location.hash) history.replaceState(null, '', location.pathname); // not kept in the address bar or history
  $('what').focus();

  const status = (msg, bad) => { $('status').textContent = msg; $('status').classList.toggle('error', !!bad); };
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if ($('what').value.trim().length < 3) { status('Please say what went wrong.', true); $('what').focus(); return; }
    $('send').disabled = true;
    status('Sending…');
    const body = {
      what: $('what').value, site: $('site').value, email: $('email').value, website: $('website').value,
      details: details ? ($('include').checked ? details : '') : $('pasted').value,
    };
    try {
      const res = await fetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) throw new Error(r.error || 'The report couldn’t be sent (' + res.status + ').');
      $('form').hidden = true;
      $('done').hidden = false;
    } catch (err) {
      $('send').disabled = false;
      status(err.message + ' You can also email it to reports@timsrobot.com.', true);
    }
  });
})();
`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const THANKS = `<h2>Thanks, you're on the list.</h2>
  <p style="margin:0">Tim will email you when TRIF works on Windows.</p>`;

/**
 * The Windows waitlist page. With no options, the form. After a plain form post (no script): { thanks }
 * for the thanks page, or { error, email } for the form again with what was wrong and what was typed.
 */
export function windowsPage({ thanks = false, error = '', email = '' } = {}) {
  const body = thanks ? `<div class="card done">
  ${THANKS}
</div>` : `<form id="form" class="card" method="post" action="/windows">
  <div class="field">
    <label for="email">Your email</label>
    <input id="email" name="email" type="email" maxlength="200" autocomplete="email" required value="${esc(email)}">
  </div>
  <div class="trap" aria-hidden="true"><label for="website">Website</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
  <button id="send" type="submit">Join the waitlist</button>
  <p id="status" class="note error" role="status"${error ? '' : ' hidden'}>${esc(error)}</p>
  <p class="note">Your email is used only to tell you when TRIF is ready for Windows, nothing else.
    To be removed, ask at <a href="mailto:reports@timsrobot.com">reports@timsrobot.com</a>.</p>
</form>
<div id="done" class="card done" hidden>
  ${THANKS}
</div>`;
  return page('Windows waitlist · TRIF', `
<h1>Windows waitlist</h1>
<p class="lead">TRIF works on Mac and Linux for now. Windows is coming.</p>
${body}`, { script: thanks ? '' : '/windows.js' });
}

export const WINDOWS = windowsPage();

// The waitlist form's script: sends the signup without leaving the page. Without it, the form posts and
// the Worker answers with a page.
export const WINDOWS_JS = `(() => {
  const $ = (id) => document.getElementById(id);
  const status = (msg) => { $('status').textContent = msg; $('status').hidden = !msg; };
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('send').disabled = true;
    status('');
    try {
      const res = await fetch('/windows', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: $('email').value, website: $('website').value }) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) throw new Error(r.error || 'You couldn’t be added just now. Please try again later.');
      $('form').hidden = true;
      $('done').hidden = false;
    } catch (err) {
      $('send').disabled = false;
      status(err instanceof TypeError ? 'You couldn’t be added just now. Please try again later.' : err.message);
    }
  });
})();
`;

// The privacy policy (store/PRIVACY.md, made into HTML by build-pages.js) and the support page: what the Chrome
// Web Store listing (and, the policy, the phone app's TestFlight page) link to, so they must load (and say what
// TRIF does: store/REVIEW_RISKS.md).
const DOC_STYLE = `
main.doc { max-width: 760px; }
.doc h2 { font-size: 20px; margin: 32px 0 8px; letter-spacing: -0.01em; }
.doc h3 { font-size: 16px; margin: 24px 0 6px; }
.doc p, .doc li { color: var(--fg); }
.doc ul, .doc ol { padding-left: 22px; display: grid; gap: 6px; }
.doc .table { overflow-x: auto; margin: 12px 0; border: 1px solid var(--line); border-radius: 10px; }
.doc table { border-collapse: collapse; width: 100%; font-size: 14px; }
.doc th, .doc td { text-align: left; vertical-align: top; padding: 8px 10px; border-bottom: 1px solid var(--line); }
.doc tr:last-child td { border-bottom: 0; }
.doc th { background: var(--card); }
.doc code { background: var(--card); border: 1px solid var(--line); padding: 0 4px; border-radius: 4px; overflow-wrap: anywhere; }
.doc nav { margin: 0 0 24px; font-size: 14px; }
.doc nav a { color: var(--muted); }
`;

const DOC_NAV = '<nav><a href="/">Tim\'s Robot Internet Fixer</a></nav>';

export const PRIVACY = page(`Privacy policy · TRIF`, `
${DOC_NAV}
<h1>${PRIVACY_TITLE.replace(/^TRIF privacy policy$/, 'Privacy policy')}</h1>
<p class="lead">Last updated: ${PRIVACY_UPDATED}</p>
${PRIVACY_HTML}`, { style: DOC_STYLE }).replace('<main>', '<main class="doc">');

export const SUPPORT = page('Support · TRIF', `
${DOC_NAV}
<h1>Support</h1>
<p class="lead">Help with Tim's Robot Internet Fixer.</p>
<h2>Installing</h2>
<ol>
  <li>${STORE_URL ? `Add TRIF to Chrome from the <a href="${STORE_URL}">Chrome Web Store</a>.` : `Add TRIF to Chrome: the <a href="${REPO}#install">install steps</a> say how.`}</li>
  <li>Install the helper, the small program on your computer that TRIF talks to. In a terminal: <code>curl -fsSL https://timsrobot.com/install.sh | sh</code> (no Node.js needed; with Node 18 or newer, <code>npx timsrobot setup</code> works too)</li>
  <li>On the TRIF setup tab, turn on <b>Allow User Scripts</b>, then open any website and click the TRIF icon.</li>
</ol>
<p>Firefox, Safari and Linux: see the <a href="${REPO}#install">install steps</a>.</p>
<h2>If something's wrong</h2>
<ul>
  <li>In a terminal, <code>~/.trif/bin/trif doctor</code> checks every part of TRIF and says how to fix what isn't working.</li>
  <li>The side panel says "The TRIF helper isn't connected": run <code>curl -fsSL https://timsrobot.com/install.sh | sh</code> again (it keeps your mods and settings), then restart Chrome.</li>
  <li>Mods don't run: turn on <b>Allow User Scripts</b> for TRIF on its page in <code>chrome://extensions</code>, and turn TRIF on for the site in its side panel.</li>
  <li>TRIF is installed twice (loaded unpacked and from the Chrome Web Store): turn your sites on in the Web Store's TRIF, then remove the other one. Its side panel says when.</li>
</ul>
<h2>Asking for help</h2>
<ul>
  <li><b>Report a problem</b> in the side panel, or the <a href="/report">report form</a>: it goes to Tim, and you see everything it includes before you send it.</li>
  <li>Email <a href="mailto:reports@timsrobot.com">reports@timsrobot.com</a>.</li>
  <li>Bugs and ideas on <a href="${REPO}/issues">GitHub</a>.</li>
</ul>
<p>What TRIF does with your data: the <a href="/privacy">privacy policy</a>.</p>`, { style: DOC_STYLE }).replace('<main>', '<main class="doc">');

// /phone: the phone app (its link, with a code beside it on a computer) and, both optional, what can be added to it:
// harnesses and Tim's mods (site/phone/, built into phone-files.js by build-phone.js). Plain HTML, no script: each
// item's Add to TRIF is its trif://add link (built at build time), and on a computer, where that link goes nowhere, a
// code of this page's address at that item takes the place of the button. (A trif://add link holds the whole file:
// a harness's is about 5,000 characters, more than any QR code holds, so the code opens the page on the phone, at
// the item, and its button does the rest.)
//
// Tim's mods come as packages (site/phone/packages.json): one site's set each, with one link for them all (the app's
// v=2 package link), a code of /phone#<package> on a computer, a .zip of its files, and inside, folded, each mod with
// its own link and file.
//
// DRAFT (Tim's words, marked "DRAFT" where they are): the packages' descriptions (packages.json) and the Tim's mods
// line. The empty line and the line while there's no link yet: settled 12-02 (functional, Claude; Tim delegated), as
// is "Harness your chatbot into a TRIFbot." here (the app's line, as a sentence).
// The rest (how to, labels, buttons) is functional copy; the lead, the beta lines and "With your computer" are the
// planned page's (site-main's phone-app-site.patch); "Harness your chatbot into a TRIFbot" is the app's own setup line.
const PHONE_STYLE = `
main.phone { max-width: 720px; }
.small { color: var(--muted); margin: 0; font-size: 14px; }
footer { max-width: 720px; margin: 0 auto; padding: 22px 16px 40px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; display: flex; gap: 18px; flex-wrap: wrap; }
footer a { color: var(--muted); }
.btn { display: inline-block; font-weight: 600; text-decoration: none; border-radius: 9px; padding: 10px 20px; background: var(--accent); color: var(--on-accent); }
.phone-get { display: flex; gap: 24px; align-items: center; flex-wrap: wrap; margin: 22px 0 8px; }
.phone-qr { display: flex; gap: 14px; align-items: center; }
.phone-qr svg { width: 132px; height: 132px; border-radius: 8px; flex: none; }
.phone-qr p { margin: 0; color: var(--muted); max-width: 220px; font-size: 14px; }
.phone-line a, main.phone a:not(.btn) { color: var(--accent); }
main.phone h2 { font-size: 22px; margin: 44px 0 10px; letter-spacing: -0.01em; }
main.phone h3 { font-size: 18px; margin: 30px 0 8px; }
main.phone ul { padding-left: 18px; color: var(--muted); display: grid; gap: 6px; }
main.phone ul b { color: var(--fg); font-weight: 600; }
main.phone p { color: var(--muted); }
main.phone .lead { color: var(--fg); }
main.phone .tagline { color: var(--fg); font-weight: 600; margin: 0 0 6px; }
.items { display: grid; gap: 14px; margin: 16px 0; }
.item { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 18px 20px; display: grid; gap: 6px; scroll-margin-top: 16px; }
.item:target { border-color: var(--accent); }
.item h4 { margin: 0; font-size: 17px; }
.item .for { margin: 0; color: var(--muted); font-size: 14px; }
.item .for b { color: var(--fg); font-weight: 600; }
.item .desc { margin: 0; color: var(--fg); }
.item .act { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; margin-top: 8px; }
.item .file { font-size: 14px; color: var(--muted); }
.item .file a { overflow-wrap: anywhere; }
.pack details { margin-top: 10px; border-top: 1px solid var(--line); padding-top: 10px; }
.pack summary { color: var(--accent); font-size: 15px; }
.pack .mods { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 12px; }
.pack .mods li { display: grid; gap: 2px; scroll-margin-top: 16px; }
.pack .mods li b { color: var(--fg); }
.pack .mods li span { font-size: 14px; }
.pack .mods .links { display: flex; gap: 16px; flex-wrap: wrap; font-size: 14px; }
.pack .mods .links .add { font-weight: 600; }
.empty { border: 1px dashed var(--line); border-radius: 12px; padding: 16px 20px; margin: 16px 0; }
.note { color: var(--muted); font-size: 14px; }
/* On a computer: the code, not Add to TRIF (a trif:// link opens nothing there). On a phone: the button, not the
   code (no use on the screen that would scan it). */
.add { display: none; }
@media (max-width: 720px), (pointer: coarse) { .phone-qr { display: none; } .add { display: inline-block; } }
`;
function qrSvg(text, label) {
  const { d, size } = qrPath(qrMatrix(text));
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
const KB = (n) => `${n < 10240 ? (n / 1024).toFixed(1) : Math.round(n / 1024)} KB`;
const PHONE_IDS = new Set(['get', 'add', 'harnesses', 'mods', 'how']);

/** One harness or mod (phone-files.js) as the page lists it. */
function phoneItem(it) {
  if (PHONE_IDS.has(it.id) || !/^[a-z0-9][a-z0-9.-]*$/.test(it.id)) throw new Error(`/phone: ${it.id} can't be an item's id`);
  const sites = it.sites.map((s) => `<b>${esc(s)}</b>`).join(', ');
  return `
<article class="item" id="${it.id}">
  <h4>${esc(it.name)}</h4>
  <p class="for">For ${sites}${it.version ? ` · version ${esc(it.version)}` : ''}</p>
  ${it.description ? `<p class="desc">${esc(it.description)}</p>` : ''}
  <div class="act">
    <a class="btn add" href="${esc(it.link)}">Add to TRIF</a>
    <div class="phone-qr">${qrSvg(`${SITE}/phone#${it.id}`, `The code for ${it.name} on this page`)}<p>Scan with your phone's camera: this opens on your phone, at ${esc(it.name)}. Then tap Add to TRIF.</p></div>
    <span class="file"><a href="/phone/files/${esc(it.file)}" download="${esc(it.file)}">Download the file</a> (${esc(it.file)}, ${KB(it.bytes)})</span>
  </div>
</article>`;
}

/** One of Tim's packages: its link, code and zip, and its mods (`mods`: phone-files.js MODS), folded. */
function phonePackage(p, mods) {
  if (PHONE_IDS.has(p.id) || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) throw new Error(`/phone: ${p.id} can't be a package's id`);
  const its = p.mods.map((id) => mods.find((m) => m.id === id) || (() => { throw new Error(`/phone: ${p.id}: no mod ${id}`); })());
  const n = its.length;
  return `
<article class="item pack" id="${p.id}">
  <h4>${esc(p.name)}</h4>
  <p class="for">For <b>${esc(p.site)}</b> · ${n} mod${n === 1 ? '' : 's'}</p>
  <!-- DRAFT (Tim's words): site/phone/packages.json -->
  <p class="desc">${esc(p.description)}</p>
  <div class="act">
    <a class="btn add" href="${esc(p.link)}">Add all to TRIF</a>
    <div class="phone-qr">${qrSvg(`${SITE}/phone#${p.id}`, `The code for ${p.name} on this page`)}<p>Scan with your phone's camera: this opens on your phone, at ${esc(p.name)}. Then tap Add all to TRIF.</p></div>
    <span class="file"><a href="/phone/files/${esc(p.zipFile)}" download="${esc(p.zipFile)}">Download all (.zip)</a> (${n} files, ${KB(p.zipBytes)})</span>
  </div>
  <details>
    <summary>The ${n} mod${n === 1 ? '' : 's'} in it</summary>
    <ul class="mods">${its.map((m) => `
      <li id="${m.id}"><b>${esc(m.name)}</b>${m.description ? `<span>${esc(m.description)}</span>` : ''}<span class="links"><a class="add" href="${esc(m.link)}">Add to TRIF</a><a href="/phone/files/${esc(m.file)}" download="${esc(m.file)}">Download</a></span></li>`).join('')}
    </ul>
  </details>
</article>`;
}

/** The /phone page for the app's link `appUrl` (none yet: a line saying it's coming), and the items to add. */
export function phonePage(appUrl = PHONE_APP_URL, { harnesses = PHONE_HARNESSES, mods = PHONE_MODS, packages = PHONE_PACKAGES } = {}) {
  const packed = new Set(packages.flatMap((p) => p.mods));
  const loose = mods.filter((m) => !packed.has(m.id));
  const url = phoneAppLink(appUrl);
  const get = url ? `
<div class="phone-get">
  <a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Get the beta</a>
  <div class="phone-qr">${qrSvg(url, 'The code for the TRIF app')}<p>On your computer? Scan this with your iPhone's camera.</p></div>
</div>
<p class="small">Free, through Apple's TestFlight app. iPhone only for now.</p>` : `
<p class="small">The public beta's link is coming soon. iPhone only for now.</p>`;
  return page('TRIF on your phone · TRIF', `
<h1>TRIF on your phone</h1>
<p class="lead">TRIF is a full web browser for your phone with TRIF built in: tap the robot and fix the site you're on.</p>
<section id="get">
<h2>Get the app</h2>${get}
<h3>What you need</h3>
<ul>
  <li>An iPhone with iOS 17 or newer</li>
  <li>Apple's free TestFlight app${url ? ' (the link above takes you there first)' : ''}</li>
  <li>For your own mods, any one of: a chatbot's website you sign in to (with copy and paste, or a harness below), your own API key (Anthropic, OpenAI or OpenRouter), TRIF on your computer (0.4 or newer) with a coding agent, or the small model that runs on the phone itself, for simpler changes.</li>
</ul>
<h3>With your computer</h3>
<p>TRIF on your computer edits phone mods with the full toolkit and keeps them in step with your phone. In the side panel, click the phone button, then <b>Sync with phone</b>, and scan the code with your phone's camera. <a href="${REPO}/blob/main/docs/PHONE-GUIDE.md" target="_blank" rel="noopener">How it works</a></p>
</section>
<section id="add">
<h2>Optional: add to TRIF</h2>
<p>The app comes with no harnesses and no mods. Everything here is optional: TRIF works without any of it, and you can add or delete any of it at any time.</p>
<h3 id="harnesses">Harnesses</h3>
<p class="tagline">Harness your chatbot into a TRIFbot.</p>
<p>A harness plugs a chatbot's website into TRIF's chat. TRIF puts your request in the chatbot's message box, you press Send, and the mod in its reply comes back to TRIF, which asks before adding it. Without a harness, a chatbot's site still works with copy and paste.</p>
<p class="note">Unofficial: these harnesses aren't made or endorsed by Anthropic or OpenAI. You sign in to your own account on the chatbot's site, and you press Send yourself.</p>
<div class="items">${harnesses.map(phoneItem).join('')}
</div>
<h3 id="mods">Tim's mods</h3>
${mods.length ? `<!-- DRAFT (Tim's words) -->
<p>The mods Tim made for his own phone, one package for each site. Add a whole package, or open it and pick.</p>
<div class="items">${packages.map((p) => phonePackage(p, mods)).join('')}${loose.map(phoneItem).join('')}
</div>` : `<p class="empty">None here yet: Tim is picking which of his mods to share.</p>`}
<h3 id="how">How adding works</h3>
<ul>
  <li><b>On your phone:</b> tap <b>Add to TRIF</b>, or <b>Add all to TRIF</b> for a package. TRIF opens and shows what it is, what it can do and its code. Nothing is added until you say so.</li>
  <li><b>On a computer:</b> scan an item's code with your phone's camera. This page opens on your phone at that item; tap <b>Add to TRIF</b> there.</li>
  <li><b>In TRIF's own browser:</b> tap <b>Download the file</b> (or a package mod's <b>Download</b>). TRIF asks about it right away. A package's .zip is for Files.</li>
  <li><b>Or keep the file:</b> download it (a .zip for a package), then open it with TRIF (in Files, share it to TRIF), or AirDrop it to your phone. Mods brought in this way start switched off.</li>
</ul>
<p class="note">Add to TRIF needs the app on your phone.</p>
</section>`, {
    style: PHONE_STYLE,
    after: `\n<footer><a href="/">Home</a><a href="${REPO}" target="_blank" rel="noopener">GitHub</a><a href="/report" target="_blank" rel="noopener">Report a problem</a><a href="${REPO}/blob/main/store/PRIVACY.md" target="_blank" rel="noopener">Privacy</a></footer>`,
  }).replace('<main>', '<main class="phone">');
}
export const PHONE = phonePage();

/** A file /phone offers, by its name: {body, type}, or null. A harness's or mod's .js, or a package's .zip. */
export function phoneFile(file) {
  const it = [...PHONE_HARNESSES, ...PHONE_MODS].find((i) => i.file === file);
  if (it) return { body: it.text, type: 'text/javascript; charset=utf-8' };
  const p = PHONE_PACKAGES.find((x) => x.zipFile === file);
  return p ? { body: Uint8Array.from(atob(p.zip), (c) => c.charCodeAt(0)), type: 'application/zip' } : null;
}
