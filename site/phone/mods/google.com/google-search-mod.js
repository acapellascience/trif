// ==WebMod==
// @name        Google Search Mod
// @description Hides the AI overview, app boxes, sponsored results, "People also search for" and "People also ask" on Google search results
// @match       https://www.google.com/*
// @style
// @risk        1 hides ads, so their impressions never report
// ==/WebMod==
{
  "hide": [
    "#rso > div:has(#m-x-content)",
    "#m-x-content",
    "#m-x-content ~ .Jzkafd",
    "#m-x-content ~ .Jzkafd + div[role=button]",
    "#ai-overview",
    "#ai-result",
    "#tads",
    "#tadsb",
    "#bottomads",
    "div.Fychqf",
    "#rso > div:has(w-ad-creative-spacer)",
    "#rso > div:has([data-text-ad])",
    "#rso > div:has(div.LDDHO):has(span[aria-label='About the source'])",
    "div.qs-ic.aig-grd",
    "#rso > div:has(a[aria-label^='Install '])",
    "#bres",
    "#rso > div:has(div.tcXopd):not(:has(div[role=heading]))",
    "div.tcXopd",
    "#rso > div:has(div.related-question-pair):not(:has(div[role=heading]))",
    "[data-initq]",
    "div.related-question-pair"
  ],
  "filter": [
    { "items": "#rso > div", "hideIfText": "Find related products & services" }
  ]
}