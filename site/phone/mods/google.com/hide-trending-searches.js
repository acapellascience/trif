// ==WebMod==
// @name        Hide trending searches
// @description Removes the Trending searches list from the Google homepage
// @match       https://www.google.com/*
// @style
// @risk        0 render-only
// ==/WebMod==
{
  "hide": [
    "body:has(#hplogoo) #main > :has(li[role=link]):not(:has(#tsf)):not(:has(#belowsb))",
    "body:has(#hplogoo) #main div[role=heading]:not(#tsf *)",
    "body:has(#hplogoo) #main g-dropdown-menu:not(#tsf *)",
    "body:has(#hplogoo) #main ul:has(> li[role=link]):not(#tsf *)"
  ]
}
