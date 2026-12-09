// =============================================================================
// theme.js — read chart colors from CSS (styles/palette.css)
// =============================================================================
// Colors are defined once as CSS custom properties on :root. D3 needs real
// color strings (scales and transitions can't interpolate "var(--x)"), so this
// reads each variable's value once and caches it.
//
//   Team6Theme.color("--state-fill")         -> "#e8eef5"
//   Team6Theme.colors("--choro-poverty", 4)   -> [--choro-poverty-1 … -4]
// =============================================================================
(() => {
  "use strict";

  const cache = new Map();

  function color(name) {
    if (!cache.has(name)) {
      const value = getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .trim();
      if (!value) console.warn(`Missing CSS color variable ${name} (styles/palette.css)`);
      cache.set(name, value);
    }
    return cache.get(name);
  }

  // A numbered series: prefix-1 … prefix-count.
  function colors(prefix, count) {
    return Array.from({ length: count }, (_, i) => color(`${prefix}-${i + 1}`));
  }

  window.Team6Theme = { color, colors };
})();
