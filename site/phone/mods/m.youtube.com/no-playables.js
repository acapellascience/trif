// ==WebMod==
// @name        No Playables
// @description Removes YouTube Playables (the games shelf) from the feed
// @match       https://m.youtube.com/*
// @style
// @risk        1 hides the Playables shelf, so its impressions never report
// ==/WebMod==
{
  "hide": [
    "ytm-mini-game-card-view-model",
    "mini-game-card-view-model"
  ],
  "filter": [
    { "items": "ytm-rich-section-renderer", "hideIfHas": "a[href*='/playables'], ytm-mini-game-card-view-model, mini-game-card-view-model" },
    { "items": "ytm-rich-section-renderer", "hideIfText": "Playables" },
    { "items": "ytm-rich-item-renderer", "hideIfHas": "a[href*='/playables']" }
  ]
}
