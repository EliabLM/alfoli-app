/**
 * The mark of Alfolí (spec #78): a white «A» of Source Serif 4 Bold on the
 * brand green, the same in both themes. The glyph is a path (font units, y
 * upwards) so it never waits for the font. The files of the icon (app/icon.svg,
 * app/favicon.ico, app/apple-icon.png, public/icon-512.png) draw this same «A».
 */
export const BRAND_COLOR = '#1f5c45';

/** The «A» of the logo and of the large icons (optical size 32). */
export const LOGO_GLYPH =
  'M9 0L9 47L106 61L123 61L216 47L216 0ZM66 0L289 659L386 659L608 0L442 0L274 535L292 535L287 520L120 0ZM166 196L166 248L457 248L457 196ZM348 0L348 46L460 61L531 61L651 46L651 0Z';

/** The heavier «A» of the browser tab (optical size 8), legible at 16 px. */
export const FAVICON_GLYPH =
  'M14 0L14 75L118 75L142 75L249 75L249 0ZM57 0L289 658L450 658L689 0L495 0L310 560L297 560L261 370L144 0ZM176 183L176 251L512 251L512 183ZM386 0L386 75L511 75L609 75L734 75L734 0Z';
