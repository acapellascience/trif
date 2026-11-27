// ==WebMod==
// @name        Solid bottom bar
// @description Keeps X's bottom bar and its round post button fully opaque while you scroll, instead of fading them when you scroll down
// @match       https://x.com/*
// @style
// @risk        0 only stops X fading its own bottom bar and post button
// ==/WebMod==
{
  "css": "[data-testid=BottomBar], [data-testid=BottomBar] *, header[role=banner] div:has([data-testid=BottomBar]), [data-testid=FloatingActionButtons_Tweet_Button], [data-testid=FloatingActionButtons_Tweet_Button] *, a[href='/compose/post'][aria-label], div:has(> [data-testid=FloatingActionButtons_Tweet_Button]), div:has(> div > [data-testid=FloatingActionButtons_Tweet_Button]), div:has(> div > div > [data-testid=FloatingActionButtons_Tweet_Button]) { opacity: 1 !important; }"
}
