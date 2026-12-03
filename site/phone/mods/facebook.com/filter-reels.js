// ==WebMod==
// @name        Filter: Reels
// @description Removes Reels posts from feeds everywhere
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        0 render-only
// ==/WebMod==

// Hands one rule to "Feed filter", which does the hiding (it must be on too). Everywhere. (The Reels tab
// and the Menu's Reels shortcut are hidden by "Hide Reels".)
(() => {
  const REEL = "[aria-label^='View reel video' i]";
  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'reels', scope: 'everywhere', quietFill: false,
    test: (post) => !!post.querySelector(REEL),
  });
})();
