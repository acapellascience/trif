// ==WebMod==
// @name        Never Get the App
// @id a01934ec-85c4-4445-bb34-951c39ea696f
// @description Hides recurring X app download prompts
// @match       https://x.com/*
// @match       https://*.x.com/*
// @style
// @risk        0 hides the download prompt visually
// ==/WebMod==
{
  "filter": [
    {
      "items": "[data-testid='inlinePrompt']",
      "hideIfText": "Get the app"
    },
    {
      "items": "[data-testid='cellInnerDiv'] > *",
      "hideIfHas": "[data-testid='inlinePrompt']"
    }
  ],
  "css": "[data-testid='inlinePrompt']:has([data-testid='inlinePrompt-primaryAction']) { display: none !important; }"
}