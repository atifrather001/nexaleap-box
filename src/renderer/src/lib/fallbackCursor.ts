import RFB, { type RfbCursorImage } from '@novnc/novnc';

// X = black, o = white, anything else = transparent.
const ARROW = [
  'o           ',
  'oo          ',
  'oXo         ',
  'oXXo        ',
  'oXXXo       ',
  'oXXXXo      ',
  'oXXXXXo     ',
  'oXXXXXXo    ',
  'oXXXXXXXo   ',
  'oXXXXXXXXo  ',
  'oXXXXXXXXXo ',
  'oXXXXXXooooo',
  'oXXXoXXo    ',
  'oXXooXXo    ',
  'oXo  oXXo   ',
  'oo   oXXo   ',
  'o     oXXo  ',
  '      oXXo  ',
  '       oo   '
];

export function arrowCursor(): RfbCursorImage {
  const h = ARROW.length;
  const w = ARROW[0].length;
  const rgbaPixels = new Uint8Array(w * h * 4);
  ARROW.forEach((row, y) => {
    for (let x = 0; x < w; x += 1) {
      if (row[x] !== 'X' && row[x] !== 'o') continue;
      const shade = row[x] === 'o' ? 255 : 0;
      rgbaPixels.set([shade, shade, shade, 255], (y * w + x) * 4);
    }
  });
  return { rgbaPixels, w, h, hotx: 0, hoty: 0 };
}

/**
 * noVNC hides the local pointer and draws the one the server describes. If the
 * server sends no shape, or a blank one, there is no pointer at all. noVNC can
 * show a tiny dot in that case; use a normal arrow instead.
 */
export function showFallbackCursor(rfb: RFB): void {
  if (RFB.cursors) RFB.cursors.dot = arrowCursor();
  rfb.showDotCursor = true;
}