// Server-safe (no "use client"): the root layout inlines APPEARANCE_SCRIPT into <head>.
export const THEME_KEY = "wtflo.theme";
export const PALETTE_KEY = "wtflo.palette";

/** Applies the saved theme and colour style before React loads. Keep it tiny and dependency-free. */
export const APPEARANCE_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}")||"light";var p=localStorage.getItem("${PALETTE_KEY}")||"blue";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light";e.dataset.palette=p;}catch(_){}})();`;
