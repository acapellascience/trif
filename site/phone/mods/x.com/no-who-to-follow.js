// ==WebMod==
// @name        No "Who to follow"
// @description Removes X's "Who to follow" suggestions from the Home timeline and the desktop sidebar
// @match       https://x.com/*
// @style
// @risk        0 only hides X's account suggestions
// ==/WebMod==
{
  "css": "[aria-label='Timeline: Your Home Timeline'] [data-testid=cellInnerDiv]:is(:has([data-testid=UserCell]), :has(h2), :has(a[href^='/i/connect_people'])) { height: 1px !important; min-height: 1px !important; max-height: 1px !important; overflow: hidden !important; } [aria-label='Timeline: Your Home Timeline'] [data-testid=cellInnerDiv]:is(:has([data-testid=UserCell]), :has(h2), :has(a[href^='/i/connect_people'])) > * { visibility: hidden !important; }",
  "hide": [
    "[data-testid=sidebarColumn] [aria-label='Who to follow']",
    "[data-testid=sidebarColumn] aside:has([data-testid=UserCell])"
  ]
}
