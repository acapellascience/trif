// ==WebMod==
// @name        No "open in app" pop-up
// @description Never shows X's "See this post in the app" pop-up on the signed-out site, and keeps the page scrollable and tappable behind it
// @match       https://x.com/*
// @style
// @risk        0 only hides X's prompt to open the app
// ==/WebMod==
{
  "css": "html:has([role=dialog] > .bg-overlay-normal ~ * a.x-button), html:has([role=dialog] > .bg-overlay-normal ~ * a.x-button) body { overflow: visible !important; pointer-events: auto !important; }",
  "hide": [
    "[role=dialog]:has(> .bg-overlay-normal):has(a.x-button)"
  ]
}
