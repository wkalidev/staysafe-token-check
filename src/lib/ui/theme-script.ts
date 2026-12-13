// Runs in <head> before first paint so a saved light theme never flashes dark.
// A fixed, first-party constant: it never contains user or API data. Keep it tiny and dependency-free.
// The Content-Security-Policy allows it through the per-request nonce (src/proxy.ts, src/app/layout.tsx).
export const THEME_STORAGE_KEY = "theme";

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}})()`;
