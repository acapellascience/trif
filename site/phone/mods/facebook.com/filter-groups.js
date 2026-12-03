// ==WebMod==
// @name        Filter: groups
// @description Keeps group posts off the Home feed
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        0 render-only
// ==/WebMod==

// Hands one rule to "Feed filter", which does the hiding (it must be on too). Facebook's own Home feed
// only: not the Feeds screens (Friends, Groups, Pages…), where the Groups tab is meant to show them.
// In a quiet spell (no post shown for a while: Feed filter's "quietAfter" setting) one is let through.
// Only the post's own header (its first block) counts: a friend sharing a group's post has the group
// further down.
(() => {
  const GROUP = ":scope > div:first-child :is([aria-label$='group profile picture' i], [aria-label$=', Public group' i], [aria-label$=', Private group' i])";
  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'group', scope: 'home', quietFill: true,
    test: (post) => !!post.querySelector(GROUP),
  });
})();
