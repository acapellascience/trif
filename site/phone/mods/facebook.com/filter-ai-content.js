// ==WebMod==
// @name        Filter: AI content
// @description Removes posts labelled as AI-made everywhere
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        0 render-only
// ==/WebMod==

// Hands one rule to "Feed filter", which does the hiding (it must be on too). Everywhere.
// Facebook labels them "AI content", "AI info" or "Made with AI", as a button or in the post's header.
(() => {
  const AI = "[aria-label^='AI content,' i], [aria-label^='AI info,' i], [aria-label^='Made with AI,' i]";
  const AI_TEXT = /^[^\u200E]{0,160}\u200E(AI content|AI info|Made with AI)\u200E/;
  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'ai', scope: 'everywhere', quietFill: false,
    test: (post) => !!post.querySelector(AI) || AI_TEXT.test(post.textContent || ''),
  });
})();
