// ==WebMod==
// @name        Hide Open app
// @description Removes the "Open app" bar at the bottom
// @match       https://*.facebook.com/*
// @style
// @risk        0 render-only
// ==/WebMod==
{
  "filter": [
    { "items": ".fixed-container.bottom", "hideIfText": "Open app" }
  ]
}
