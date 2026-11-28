// Shared look for the pages Kiln serves in development: the dashboard and the error overlay.
// Warm charcoal ground, bone-coloured text, and one ember accent that means "look here".
// It follows the colours used on kiln-js.vercel.app (ember #ff5a1f on warm near-black).

export const DEV_FONT_SANS = `ui-sans-serif, "Segoe UI Variable Text", system-ui, -apple-system, "Helvetica Neue", sans-serif`;
export const DEV_FONT_MONO = `ui-monospace, "Cascadia Code", "SF Mono", Menlo, Consolas, monospace`;

// Inline mark: the arch of a kiln opening. Painted with currentColor.

// Colour and spacing tokens. Pass ":root" for a page or ":host" for a shadow root.
export function devTokens(selector: string): string {
  return `
${selector} {
  color-scheme: dark;
  --bg: #0c0c0e;
  --surface: #1a1917;
  --raised: #211f1c;
  --rule: #2e2b27;
  --rule-soft: #24211e;
  --text: #f5f5f4;
  --muted: #a8a29e;
  --faint: #78716c;
  --ember: #ff5a1f;
  --ember-text: #ff7a45;
  --ember-wash: rgba(255, 90, 31, 0.11);
  --ok: #86c79a;
  --info: #9ec5e8;
  --warn: #e0b04f;
  --focus: #ffb08f;
  --sans: ${DEV_FONT_SANS};
  --mono: ${DEV_FONT_MONO};
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 24px; --s6: 32px; --s7: 48px; --s8: 72px;
  --r-sm: 4px; --r-md: 8px;
  --ease: cubic-bezier(0.2, 0.7, 0.2, 1);
}
@media (prefers-color-scheme: light) {
  ${selector} {
    color-scheme: light;
    --bg: #faf8f5;
    --surface: #f3f0ea;
    --raised: #ece8e0;
    --rule: #d9d3c8;
    --rule-soft: #e6e1d7;
    --text: #1c1917;
    --muted: #5f5953;
    --faint: #8a8279;
    --ember: #ff5a1f;
    --ember-text: #b93c0a;
    --ember-wash: rgba(255, 90, 31, 0.1);
    --ok: #2c6b3f;
    --info: #1f5c91;
    --warn: #86550a;
    --focus: #b93c0a;
  }
}
`;
}

export const DEV_THEME_CSS = `
${devTokens(":root")}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0; background: var(--bg); color: var(--text);
  font: 15px/1.55 var(--sans); font-feature-settings: "tnum" 1;
  padding-top: env(safe-area-inset-top, 0px);
}
a { color: inherit; }
code, pre, .mono { font-family: var(--mono); }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: var(--r-sm); }
.mark { color: var(--ember); flex: none; }
.btn {
  font: 500 13px/1 var(--sans); color: var(--text); background: transparent; cursor: pointer;
  padding: 8px 12px; border: 1px solid var(--rule); border-radius: var(--r-sm);
  transition: border-color 120ms var(--ease), background-color 120ms var(--ease);
}
.btn:hover { border-color: var(--faint); background: var(--surface); }
.btn:active { background: var(--raised); }
.eyebrow { margin: 0; font: 600 11px/1 var(--mono); letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
}
`;
