// ==WebMod==
// @name        No Shorts
// @description Removes the Shorts tab from the bottom bar and every Shorts shelf or Shorts item from the feed
// @match       https://m.youtube.com/*
// @style
// @risk        1 hides Shorts shelves, so their impressions never report
// ==/WebMod==
{
  "hide": [
    "ytm-reel-shelf-renderer",
    "ytm-shorts-lockup-view-model",
    "ytm-shorts-lockup-view-model-v2"
  ],
  "filter": [
    { "items": "ytm-pivot-bar-item-renderer", "hideIfHas": ".pivot-shorts, a[href^='/shorts']" },
    { "items": "ytm-pivot-bar-item-renderer", "hideIfText": "Shorts" },
    { "items": "ytm-rich-section-renderer", "hideIfHas": "ytm-reel-shelf-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, a[href^='/shorts/']" },
    { "items": "ytm-rich-item-renderer", "hideIfHas": "a[href^='/shorts/']" },
    { "items": "ytm-item-section-renderer", "hideIfHas": "ytm-reel-shelf-renderer" }
  ]
}
