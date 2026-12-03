// ==WebMod==
// @name        Hide Google promos
// @description Removes the promo line under the search box on the Google homepage (Gemini and the like)
// @match       https://www.google.com/*
// @style
// @risk        0 render-only
// ==/WebMod==
{
  "hide": [
    "#belowsb div.yp:has(promo-middle-slot)",
    "promo-middle-slot"
  ]
}
