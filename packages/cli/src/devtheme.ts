// Shared look for the pages Kiln serves in development: the dashboard and the error overlay.
// A tool, not a landing page: warm charcoal ground, bone text, hairline rules instead of boxes,
// and one ember accent that means "look here". Mono type carries every value a developer copies.

export const DEV_FONT_SANS = `ui-sans-serif, "Segoe UI Variable Text", system-ui, -apple-system, "Helvetica Neue", sans-serif`;
export const DEV_FONT_MONO = `ui-monospace, "Cascadia Code", "SF Mono", Menlo, Consolas, monospace`;

// Colour and spacing tokens. Pass ":root" for a page or ":host" for a shadow root.
export function devTokens(selector: string): string {
  return `
${selector} {
  color-scheme: dark;
  --bg: #0c0c0e;
  --surface: #161513;
  --raised: #1f1d1a;
  --rule: #2e2b27;
  --rule-soft: #211f1c;
  --text: #f5f5f4;
  --muted: #a8a29e;
  --faint: #78716c;
  --ember: #ff5a1f;
  --ember-text: #ff7a45;
  --ember-wash: rgba(255, 90, 31, 0.1);
  --ok: #86c79a;
  --info: #9ec5e8;
  --warn: #e0b04f;
  --focus: #ffb08f;
  --sans: ${DEV_FONT_SANS};
  --mono: ${DEV_FONT_MONO};
  --s1: 4px; --s2: 8px; --s3: 12px; --s4: 16px; --s5: 24px; --s6: 32px; --s7: 48px;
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
    --ember-text: #b93c0a;
    --ember-wash: rgba(255, 90, 31, 0.08);
    --ok: #2c6b3f;
    --info: #1f5c91;
    --warn: #86550a;
    --focus: #b93c0a;
  }
}
`;
}

// The Kiln mark: a flame over a kiln base, traced from the logo. The gradient is
// the brand's amber-to-rose, running top to bottom. Pass the gradient id it uses
// so a page can hold one definition.
export function kilnMark(size: number, title?: string): string {
  const label = title ? `role="img" aria-label="${title}"` : `aria-hidden="true" focusable="false"`;
  const height = Math.round((size * 380) / 350);
  return `<svg class="mark" viewBox="0 0 350 380" width="${size}" height="${height}" ${label}>` +
    `<defs><linearGradient id="kiln-flame" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="380">` +
    `<stop offset="0" stop-color="#ffb11f"/><stop offset="0.55" stop-color="#ff5a1f"/><stop offset="1" stop-color="#ff2e5b"/>` +
    `</linearGradient></defs>` +
    `<g fill="url(#kiln-flame)">` +
    `<path d="M165 2c30 23 63 60 61 110-2 38-30 66-56 88-27 22-42 40-40 68-46-30-94-54-98-104-3-52 37-75 55-100 8-14 17-36 18-62z"/>` +
    `<path d="M255 95c13 20 27 45 25 75-2 25-22 42-52 60-20 12-28 28-28 52-4-22-2-48 12-62 20-22 30-38 33-62 2-18 0-37 10-63z"/>` +
    `<path d="M4 216l42-20v72l120 50 2 60-148-66Q2 302 2 288z"/>` +
    `<path d="M346 216l-42-20v72l-120 50-2 60 148-66q18-10 18-24z"/>` +
    `</g></svg>`;
}
