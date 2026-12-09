// MakoyX Snake and Ladder logo, drawn in SVG.
const ladder = `<g transform="translate(58 100) rotate(-14)" stroke="#4a2406" stroke-width="4">
  ${[-52, -26, 0, 26, 52].map((y) => `<rect x="-24" y="${y - 5}" width="48" height="10" rx="4" fill="#d9903f"/>`).join('')}
  <rect x="-31" y="-76" width="13" height="152" rx="6" fill="#b86d28"/><rect x="18" y="-76" width="13" height="152" rx="6" fill="#b86d28"/></g>`;
const body = 'M548 172C612 176 628 128 588 112C548 96 556 70 590 62';
const snake = `<g fill="none" stroke-linecap="round"><path d="${body}" stroke="#123d12" stroke-width="30"/><path d="${body}" stroke="#43b53c" stroke-width="22"/><path d="${body}" stroke="#d7f55a" stroke-width="22" stroke-dasharray="8 20" stroke-linecap="butt"/></g>
  <g stroke="#123d12" stroke-width="4"><path d="M566 62l-26 4-10-8M540 66l-10 8" fill="none" stroke="#e0113c"/><ellipse cx="590" cy="56" rx="29" ry="23" fill="#43b53c"/><circle cx="580" cy="46" r="9" fill="#fff"/><circle cx="601" cy="46" r="9" fill="#fff"/></g><circle cx="578" cy="47" r="4"/><circle cx="599" cy="47" r="4"/>`;

export const logo = (cls = '') => `<svg class="brand ${cls}" viewBox="0 0 640 200" role="img" aria-label="MakoyX Snake and Ladder">
  <defs><linearGradient id="mxGold" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff7a8"/><stop offset=".5" stop-color="#ffd21f"/><stop offset="1" stop-color="#ff7a00"/></linearGradient></defs>
  ${ladder}${snake}
  <g text-anchor="middle" font-family="Fredoka, 'Trebuchet MS', sans-serif" font-weight="700" paint-order="stroke" stroke-linejoin="round">
    <text x="320" y="122" font-size="118" textLength="410" lengthAdjust="spacingAndGlyphs" fill="#5a1e02" stroke="#5a1e02" stroke-width="20">MakoyX</text>
    <text x="320" y="113" font-size="118" textLength="410" lengthAdjust="spacingAndGlyphs" fill="url(#mxGold)" stroke="#7a2c00" stroke-width="12">MakoyX</text>
    <rect x="102" y="136" width="436" height="52" rx="26" fill="#d32f2f" stroke="#fff" stroke-width="5"/>
    <text x="320" y="174" font-size="34" textLength="380" lengthAdjust="spacingAndGlyphs" fill="#fff" stroke="#6d0f0f" stroke-width="6">SNAKE &amp; LADDER</text>
  </g></svg>`;
