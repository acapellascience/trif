// ==WebMod==
// @name        Subscriptions First
// @description Opening youtube.com goes straight to your Subscriptions feed instead of Home
// @match       https://m.youtube.com/*
// @risk        1 sends youtube.com/ to /feed/subscriptions when the page first loads
// ==/WebMod==
if (location.pathname === '/') {
  location.replace('/feed/subscriptions' + location.search + location.hash);
}
