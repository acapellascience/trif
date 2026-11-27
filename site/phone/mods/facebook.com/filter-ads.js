// ==WebMod==
// @name        Filter: ads
// @description Removes ads and sponsored posts everywhere, Marketplace's ad cards included
// @match       https://*.facebook.com/*
// @run-at      document-start
// @risk        1 hides ads, so their impressions never report
// ==/WebMod==

// Hands one rule to "Mod helper", which does the hiding (it must be on too). Everywhere: Home, the
// Feeds screens, profiles, groups, the Menu, Marketplace.
// In feeds, an ad says "<name>Ad" or "<name>Sponsored" followed by Facebook's separator glyph (U+F078B),
// or "Paid for by …" (political and issue ads).
// On Marketplace, an ad card has
// the advertiser's name with "Ad" on a line of its own under it, no separator after it. Mod helper hands
// Marketplace's rows (two cards side by side) to this rule there; a row holding an ad card goes. That
// check runs only on Marketplace, so a feed post with the word "Ad" alone in it is left alone.
(() => {
  const AD = /(Ad|Sponsored)\s*\u{F078B}|\bPaid for by\b/u;

  // Text as shown, without Facebook's direction marks and icon glyphs (private-use characters).
  const plain = (s) => (s || '')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\uE000-\uF8FF]|[\u{F0000}-\u{FFFFD}]|[\u{100000}-\u{10FFFD}]/gu, '')
    .trim();
  const LABEL = /^(Ad|Sponsored)[\s·]*$/;                       // "Ad" alone on its line
  const ARIA = /(^|[,·]\s*)(Ad|Sponsored)\s*([,·]|$)/;           // "<name>, Ad, …" in a label
  const marketAd = (post) => {
    if (!location.pathname.startsWith('/marketplace')) return false;
    for (const el of post.querySelectorAll('*')) {
      const a = el.getAttribute('aria-label');
      if (a && ARIA.test(plain(a))) return true;
      if (el.childElementCount === 0 && LABEL.test(plain(el.textContent))) return true;
    }
    return false;
  };

  (window.__trifFeedRules = window.__trifFeedRules || []).push({
    id: 'ad', scope: 'everywhere', quietFill: false,
    test: (post) => AD.test(post.textContent || '') || marketAd(post),
  });
})();
