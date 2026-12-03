// ==WebMod==
// @name        Background Play
// @description Keeps YouTube from pausing when you leave, and adds a one-tap picture-in-picture button on video pages so playback survives iOS backgrounding
// @match       https://m.youtube.com/*
// @risk        1 tells YouTube the page is always visible, so it doesn't pause when you leave
// ==/WebMod==
(() => {
  // The real visibility, kept for ourselves before we hide it from YouTube
  const realDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  const reallyHidden = () => (realDesc && realDesc.get ? realDesc.get.call(document) : false);

  // Note when the page really goes to the background (registered before the blocker below)
  let hiddenAt = 0;
  window.addEventListener('visibilitychange', () => {
    if (reallyHidden()) hiddenAt = performance.now();
  }, true);

  // 1. Always look visible
  const fake = { hidden: false, webkitHidden: false, visibilityState: 'visible', webkitVisibilityState: 'visible' };
  for (const [name, value] of Object.entries(fake)) {
    try { Object.defineProperty(document, name, { get: () => value, configurable: true }); } catch (e) {}
  }
  try { document.hasFocus = () => true; } catch (e) {}

  // 2. Swallow "you're hidden now" before YouTube's listeners hear it
  for (const type of ['visibilitychange', 'webkitvisibilitychange']) {
    window.addEventListener(type, (e) => e.stopImmediatePropagation(), true);
  }

  // 3. Safety net: if something pauses the video right as you leave, start it again.
  //    Only within 2 s of leaving, so pausing from the lock screen or PiP window still works.
  document.addEventListener('pause', (e) => {
    const v = e.target;
    if (!(v instanceof HTMLMediaElement) || v.ended) return;
    if (reallyHidden() && performance.now() - hiddenAt < 2000) {
      v.play().catch(() => {});
    }
  }, true);

  // 4. One-tap picture-in-picture (iOS only allows it from a tap)
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };

  const btn = document.createElement('button');
  btn.id = 'trif-pip-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Picture in picture');
  const icon = svgEl('svg', { viewBox: '0 0 24 24', width: '22', height: '22', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linejoin': 'round' });
  icon.append(
    svgEl('rect', { x: '2.5', y: '4.5', width: '19', height: '15', rx: '2.5' }),
    svgEl('rect', { x: '12', y: '11.5', width: '7', height: '5.5', rx: '1', fill: 'currentColor', stroke: 'none' })
  );
  btn.append(icon);
  Object.assign(btn.style, {
    position: 'fixed',
    right: '16px',
    bottom: 'calc(20px + env(safe-area-inset-bottom))',
    width: '48px',
    height: '48px',
    borderRadius: '50%',
    border: 'none',
    padding: '0',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
    backgroundColor: 'rgba(20, 20, 20, 0.72)',
    webkitBackdropFilter: 'blur(10px)',
    backdropFilter: 'blur(10px)',
    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.3)',
    zIndex: '2147483000',
    webkitTapHighlightColor: 'transparent',
  });

  btn.addEventListener('click', () => {
    const v = document.querySelector('#movie_player video') || document.querySelector('video');
    if (!v) return;
    v.removeAttribute('disablepictureinpicture');
    try { v.disablePictureInPicture = false; } catch (e) {}
    try {
      if (typeof v.webkitSetPresentationMode === 'function') {
        // iOS / Safari: synchronous, inside the tap
        v.webkitSetPresentationMode(v.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
      } else if (document.pictureInPictureElement) {
        document.exitPictureInPicture().catch(() => {});
      } else if (v.requestPictureInPicture) {
        v.requestPictureInPicture().catch((err) => console.warn('[Background Play] PiP refused', err));
      }
    } catch (err) {
      console.warn('[Background Play] PiP failed', err);
    }
    if (v.paused) v.play().catch(() => {});
  });

  const mount = () => { if (!btn.isConnected && document.body) document.body.append(btn); };
  const update = () => {
    mount();
    btn.style.display = location.pathname.startsWith('/watch') ? 'flex' : 'none';
  };
  if (document.body) update();
  else document.addEventListener('DOMContentLoaded', update);
  setInterval(update, 600);   // YouTube changes pages without reloading
})();
