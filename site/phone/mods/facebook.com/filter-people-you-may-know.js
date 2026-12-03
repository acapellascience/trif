// ==WebMod==
// @name        Filter: People You May Know
// @description Removes People You May Know boxes everywhere
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        0 render-only
// ==/WebMod==

// Hands one rule to "Feed filter", which does the hiding (it must be on too). Everywhere.
(() => {
  const PYMK = /^\s*People [Yy]ou [Mm]ay [Kk]now/;
  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'pymk', scope: 'everywhere', quietFill: false,
    test: (post) => PYMK.test(post.textContent || ''),
  });
})();
