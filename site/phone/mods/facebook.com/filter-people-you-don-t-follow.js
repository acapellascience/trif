// ==WebMod==
// @name        Filter: people you don't follow
// @description Removes suggested posts from people you don't follow
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        0 render-only
// ==/WebMod==

// Hands one rule to "Feed filter", which does the hiding (it must be on too). On Home and the Feeds
// screens only: on a profile or group page you visit, every post would say "Follow" or "Join".
// A suggested post says "<name> • Follow" (or Join, Add friend) in its header, or starts with
// "Suggested for you / groups / pages".
(() => {
  const UNFOLLOWED = /^[^\u200E]{0,160} \u2022 (Follow|Join|Add friend)\s*\u200E/;
  const SUGGESTED = /^.{0,4}Suggested (for you|groups|pages)/;
  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'unfollowed', scope: 'feeds', quietFill: false,
    test: (post) => { const t = post.textContent || ''; return UNFOLLOWED.test(t) || SUGGESTED.test(t); },
  });
})();
