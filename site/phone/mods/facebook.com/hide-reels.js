// ==WebMod==
// @name        Hide Reels
// @description Removes the Reels tab and Reels blocks in the feed
// @match       https://*.facebook.com/*
// @style
// @risk        0 render-only
// ==/WebMod==
// The Reels block in the feed is hidden twice on purpose: "hide" so it never flashes, and "filter" so it
// carries the inline "display: none" that Feed scroll fix goes by to keep the feed scrolling normally.
{
  "css": "[role=tablist]:has(> [role=tab][aria-label^='reels' i]) { display: flex !important; flex-direction: row !important; flex-wrap: wrap !important; justify-content: space-around !important; align-items: flex-start !important; } [role=tablist]:has(> [role=tab][aria-label^='reels' i]) > [role=tab] { margin: 0 !important; flex: 0 0 auto !important; } [role=tablist]:has(> [role=tab][aria-label^='reels' i]) > :not([role=tab]) { flex: 0 0 100% !important; margin-left: 0 !important; margin-top: 0 !important; } div:has(> [role=listitem] [role=button][aria-label='Reels']) { flex-direction: row !important; flex-wrap: wrap !important; align-content: flex-start !important; height: auto !important; padding: 0 12px !important; box-sizing: border-box !important; column-gap: 8px !important; } div:has(> [role=listitem] [role=button][aria-label='Reels']) > [role=listitem] { margin: 0 !important; } div:has(> div > [role=listitem] [role=button][aria-label='Reels']) { height: auto !important; }",
  "hide": [
    "[role=tablist] > [role=tab][aria-label^='reels' i]",
    "[role=listitem]:has([role=button][aria-label='Reels'])",
    "[data-type=vscroller] > div:has([aria-label^='View reel video' i])"
  ],
  "filter": [
    { "items": "[data-type=vscroller] > div", "hideIfHas": "[aria-label^='View reel video' i]" }
  ]
}
