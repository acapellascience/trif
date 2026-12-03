// ==WebMod==
// @name        Filter: Dating notifications
// @id 88f1fc80-0fe0-4317-9fe4-eae42391bdf0
// @description Removes Facebook Dating notifications from your notifications
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        0 render-only
// ==/WebMod==

// Hands one rule to "Mod helper", which does the hiding (it must be on too). Only on the notifications
// page. A Dating notification says so: "…on Dating", "Facebook Dating", "Dating profile" (capital D, a
// word of its own), which other notifications don't. Mod helper hands the notifications list's rows to
// the rules there, as it does Marketplace's.
(() => {
  const DATING = /\bDating\b/;
  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'dating', scope: 'everywhere', quietFill: false,
    test: (post) => location.pathname.startsWith('/notifications') && DATING.test(post.textContent || ''),
  });
})();
