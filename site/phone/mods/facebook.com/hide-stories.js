// ==WebMod==
// @name        Hide stories
// @description Removes the stories row from the feed
// @match       https://*.facebook.com/*
// @style
// @risk        0 render-only
// ==/WebMod==
// Hidden twice on purpose: "hide" so the row never flashes, and "filter" so it carries the inline
// "display: none" that Feed scroll fix goes by to keep the feed scrolling normally.
{
  "hide": [
    "[data-type=vscroller] > div:not([data-tracking-duration-id]):has([aria-label='Create story' i], [aria-label^='View ' i][aria-label*='s story' i])"
  ],
  "filter": [
    { "items": "[data-type=vscroller] > div:not([data-tracking-duration-id])", "hideIfHas": "[aria-label='Create story' i], [aria-label^='View ' i][aria-label*='s story' i]" }
  ]
}
