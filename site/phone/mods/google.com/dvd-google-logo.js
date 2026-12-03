// ==WebMod==
// @name        DVD Google logo
// @description The Google homepage logo starts in its usual spot, then drifts and bounces off the screen edges: over the top and bottom bars, behind the search box and the unicorn
// @match       https://www.google.com/*
// @boxed
// @risk        0 render-only
// ==/WebMod==

// The logo stays in the page's layout (so nothing else moves); it's only shifted on screen with a
// transform. Layering: the logo sits above the header and footer, and the middle of the page (#main:
// the search box, "Google offered in" and the unicorn) is lifted above the logo.
if (page.prefersReducedMotion) return;

trif.css('#hplogoo { position: relative !important; z-index: 1 !important; pointer-events: none !important; will-change: transform; } body:has(#hplogoo) #main { position: relative !important; z-index: 2 !important; }');

await trif.loaded;
const logo = page.find('#hplogoo');
if (!logo) return;   // not the homepage

const SPEED_X = 80;   // pixels per second, sideways
const SPEED_Y = 60;   // pixels per second, up and down

// Where the logo sits in the page, and where it is on screen now: it starts right there.
const r = logo.rect();
const baseX = r.left + page.scrollX;
const baseY = r.top + page.scrollY;
let x = r.left;
let y = r.top;
let dx = Math.random() < 0.5 ? -SPEED_X : SPEED_X;
let dy = Math.random() < 0.5 ? -SPEED_Y : SPEED_Y;
let last = 0;

const step = () => {
  const now = performance.now();
  // Time since the last frame, capped so it doesn't jump after the tab was in the background.
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
  last = now;

  const maxX = Math.max(0, page.width - r.width);
  const maxY = Math.max(0, page.height - r.height);
  x += dx * dt;
  y += dy * dt;
  if (x <= 0) { x = 0; dx = Math.abs(dx); }
  else if (x >= maxX) { x = maxX; dx = -Math.abs(dx); }
  if (y <= 0) { y = 0; dy = Math.abs(dy); }
  else if (y >= maxY) { y = maxY; dy = -Math.abs(dy); }

  // From its own spot in the page to (x, y) on screen, wherever the page is scrolled.
  const tx = x + page.scrollX - baseX;
  const ty = y + page.scrollY - baseY;
  logo.style('transform', `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`);
  requestAnimationFrame(step);
};

// A moment in its usual place first, then off it goes.
setTimeout(() => requestAnimationFrame(step), 1000);
