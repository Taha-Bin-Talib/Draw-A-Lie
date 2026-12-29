// Server-side card renderer.
// Every card that lands on the table — real or painted — goes through this one pipeline and is
// flattened to a PNG, so clients never receive the hidden card underneath a paint job.
import { Resvg } from '@resvg/resvg-js';
import { CARD_COLORS, CARD_H, CARD_W, cardCode, type Card, type Stroke, type Suit } from '../../shared/types.ts';
import { densify, flatten, hashString, place, rng, roundedRect, toD, wobble, type Poly } from './handdrawn.ts';

// The look of every card is built from the same ingredients a painter has: round brush strokes
// in the game's red and black on white paper. That keeps a good forgery hard to spot.
// Card look: cream paper, a thin double border, a framed suit in the middle and a painted rank in the top-left.
// The colours are the same ones the painter gets, so a careful forgery matches the print.
export const RED = CARD_COLORS.red;
export const BLACK = CARD_COLORS.ink;
const PAPER = CARD_COLORS.paper;
const LINE = '#8e8574'; // the printed frame lines
const EDGE = '#b5ab98'; // the card's cut edge
/** Stroke width of the rank lettering — the same as one of the paint brush sizes. */
export const INK_WIDTH = 10;
const suitColor = (s: Suit) => (s === 'H' || s === 'D' ? RED : BLACK);

/** Painted ranks: rounded brush strokes in a 30×46 box. */
const GLYPHS: Record<number, { d: string; w: number }> = {
  1: { w: 28, d: 'M2 46 L14 0 L26 46 M6.5 30 L21.5 30' },
  2: { w: 28, d: 'M3 11 C3 2 25 -2 25 12 C25 22 10 32 3 46 L27 46' },
  3: { w: 28, d: 'M3 5 C10 -2 26 0 24 11 C23 19 15 21 10 22 C18 22 27 26 26 35 C25 46 8 48 2 41' },
  4: { w: 28, d: 'M20 46 L20 0 L2 32 L28 32' },
  5: { w: 28, d: 'M25 2 L6 2 L4 20 C12 15 27 17 26 31 C25 46 8 48 2 40' },
  6: { w: 28, d: 'M22 3 C10 0 3 14 3 30 C3 42 10 46 15 46 C23 46 27 40 27 33 C27 25 21 21 15 21 C9 21 4 25 3 30' },
  7: { w: 28, d: 'M2 2 L27 2 L11 46' },
  8: { w: 28, d: 'M14 22 C6 22 4 15 4 11 C4 4 9 0 14 0 C19 0 24 4 24 11 C24 15 22 22 14 22 C5 22 2 29 2 34 C2 41 8 46 14 46 C20 46 26 41 26 34 C26 29 23 22 14 22 Z' },
  9: { w: 28, d: 'M25 15 C25 24 20 28 14 28 C8 28 3 24 3 15 C3 6 8 1 14 1 C21 1 25 6 25 15 L24 46' },
  10: { w: 40, d: 'M2 6 L8 0 L8 46 M28 0 C20 0 18 12 18 23 C18 34 20 46 28 46 C36 46 38 34 38 23 C38 12 36 0 28 0 Z' },
  11: { w: 28, d: 'M6 0 L28 0 M20 0 L20 34 C20 46 4 46 3 36' },
  12: { w: 30, d: 'M14 0 C4 0 1 12 1 22 C1 34 6 44 15 44 C24 44 28 34 28 22 C28 10 24 0 14 0 Z M17 33 L29 46' },
  13: { w: 28, d: 'M4 0 L4 46 M26 0 L5 26 M12 18 L28 46' },
};

/** Suit shapes in a 100×100 box. */
const SUIT_SHAPES: Record<Suit, string> = {
  H: 'M50 90 C36 78 8 62 8 38 C8 22 19 12 31 12 C40 12 46 18 50 26 C54 18 60 12 69 12 C81 12 92 22 92 38 C92 62 64 78 50 90 Z',
  D: 'M50 6 C60 24 74 38 90 50 C74 62 60 76 50 94 C40 76 26 62 10 50 C26 38 40 24 50 6 Z',
  S: 'M50 6 C40 26 12 42 12 62 C12 74 22 80 32 78 C40 77 45 72 48 66 C47 78 42 86 34 92 L68 92 C58 86 53 78 52 66 C55 72 60 77 68 78 C78 80 88 74 88 62 C88 42 60 26 50 6 Z',
  C: 'M50 6 C38 6 30 15 30 26 C30 32 32 36 35 40 C31 38 27 37 23 37 C12 37 5 46 5 56 C5 67 13 75 24 75 C33 75 40 70 45 62 C45 72 42 82 34 92 L66 92 C58 82 55 72 55 62 C60 70 67 75 76 75 C87 75 95 67 95 56 C95 46 88 37 77 37 C73 37 69 38 65 40 C68 36 70 32 70 26 C70 15 62 6 50 6 Z',
};

// ---------- painted marks ----------

const seedFor = (card: { rank: number; suit: Suit }) => hashString(`draw-a-lie:${cardCode(card)}`);

/** One shaky marker line: a main pass plus a thinner, slightly offset second pass, so the width wavers. */
function markerLine(poly: Poly, width: number, color: string, r: () => number) {
  const second = wobble(poly, width * 0.1, r, 14);
  return (
    `<path d="${toD(poly)}" fill="none" stroke="${color}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${toD(second)}" fill="none" stroke="${color}" stroke-width="${(width * (0.72 + r() * 0.14)).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}

/** A hand-written rank: a slow wobble for the uneven letter shape plus a fine tremor, like a marker in an unsteady hand. */
function rankMarks(rank: number, x: number, y: number, scale: number, color: string, r: () => number) {
  const g = GLYPHS[rank];
  const cx = g.w / 2, cy = 23;
  const angle = (r() - 0.5) * 10;
  const sx = scale * (0.93 + r() * 0.12), sy = scale * (0.93 + r() * 0.12);
  return flatten(g.d)
    .map((poly) => {
      let p = wobble(densify(poly, 1.5), 1.1, r, 30); // uneven shape
      p = wobble(p, 0.35, r, 5); // tremor
      p = place(p, [cx, cy], angle, sx, sy, x + cx * scale - cx + (r() - 0.5) * 3, y + cy * scale - cy + (r() - 0.5) * 3);
      return markerLine(p, INK_WIDTH * (0.9 + r() * 0.2), color, r);
    })
    .join('');
}

/** A hand-painted suit: lopsided, with a shaky edge where the colouring-in stopped. */
function suitMarks(suit: Suit, color: string, cx: number, cy: number, size: number, r: () => number) {
  const angle = (r() - 0.5) * 12;
  const k = (size / 100) * (0.94 + r() * 0.1);
  return flatten(SUIT_SHAPES[suit])
    .map((poly) => {
      const base = wobble(densify(poly, 2), 2.6, r, 55); // lopsided
      return [
        [0.9, 16],
        [0.6, 11],
      ]
        .map(([amp, wl]) => {
          const p = place(wobble(base, amp, r, wl), [50, 50], angle, k, k, cx - 50 + (r() - 0.5) * 5, cy - 50 + (r() - 0.5) * 5);
          return `<path d="${toD(p)}" fill="${color}" stroke="${color}" stroke-width="3.5" stroke-linejoin="round"/>`;
        })
        .join('');
    })
    .join('');
}

/** A thin printed frame line, very slightly hand-drawn. */
function frameLine(x: number, y: number, w: number, h: number, radius: number, width: number, color: string, r: () => number) {
  const poly = wobble(densify(roundedRect(x, y, w, h, [radius, radius, radius, radius]), 8), 0.5, r, 220);
  return `<path d="${toD(poly)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"/>`;
}

/** The card's outer shape (also the clip for paint). */
const OUTER = { x: 2, y: 2, w: CARD_W - 4, h: CARD_H - 4, r: 12 };
const outerPath = () => toD(roundedRect(OUTER.x, OUTER.y, OUTER.w, OUTER.h, [OUTER.r, OUTER.r, OUTER.r, OUTER.r]));
/** The box around the suit. */
const FRAME = { x: 58, y: 108, w: 134, h: 180 };

/** Everything that can be painted over: paper, the rank, the suit frame and the suit. */
function cardFace(card: { rank: number; suit: Suit }): string {
  const r = rng(seedFor(card));
  const col = suitColor(card.suit);
  const scale = card.rank === 10 ? 1.15 : 1.3;
  return (
    `<path d="${outerPath()}" fill="${PAPER}"/>` +
    frameLine(FRAME.x, FRAME.y, FRAME.w, FRAME.h, 2, 2.4, LINE, r) +
    rankMarks(card.rank, 28, 26, scale, col, r) +
    suitMarks(card.suit, col, FRAME.x + FRAME.w / 2, FRAME.y + FRAME.h / 2, 112, r)
  );
}

/** The cut edge and the printed double border sit above the paint, so they can't be erased and give a fake away. */
function borderFor(card: { rank: number; suit: Suit }) {
  const r = rng(seedFor(card) ^ 0x51ed27);
  return `<path d="${outerPath()}" fill="none" stroke="${EDGE}" stroke-width="3"/>` + frameLine(12, 12, CARD_W - 24, CARD_H - 24, 5, 2.4, LINE, r);
}

export const cardSvgBody = (card: { rank: number; suit: Suit }) => cardFace(card) + borderFor(card);

export function strokesSvg(strokes: Stroke[]): string {
  return strokes
    .map((s) => {
      const pts = s.points;
      if (pts.length === 2) {
        return `<circle cx="${pts[0].toFixed(1)}" cy="${pts[1].toFixed(1)}" r="${s.width / 2}" fill="${s.color}"/>`;
      }
      let d = `M${pts[0].toFixed(1)} ${pts[1].toFixed(1)}`;
      for (let i = 2; i < pts.length; i += 2) d += ` L${pts[i].toFixed(1)} ${pts[i + 1].toFixed(1)}`;
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');
}

const wrap = (body: string, w = CARD_W, h = CARD_H) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** Clip paint to the card shape so nobody can paint outside the card. */
/** Clip paint to the card's own outline so nobody can paint outside the card. */
const clipped = (_card: { rank: number; suit: Suit }, body: string) =>
  `<defs><clipPath id="card"><path d="${outerPath()}"/></clipPath></defs><g clip-path="url(#card)">${body}</g>`;

const SCALE = 2; // render at 2× for crisp zoom

function toPng(svg: string, width: number): Buffer {
  const r = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: false },
  });
  return r.render().asPng();
}

const baseCache = new Map<string, Buffer>();

/** PNG of an unpainted card face (public: faces are not secret, only which card sits under the paint). */
export function baseCardPng(card: { rank: number; suit: Suit }): Buffer {
  const code = cardCode(card);
  let png = baseCache.get(code);
  if (!png) {
    png = toPng(wrap(cardSvgBody(card)), CARD_W * SCALE);
    baseCache.set(code, png);
  }
  return png;
}

const borderCache = new Map<string, Buffer>();

/** Just the hand-drawn outline on a transparent sheet. The paint canvas lays it over the strokes,
 *  so the painter sees exactly what the table will show: paint never covers the border. */
export function borderPng(card: { rank: number; suit: Suit }): Buffer {
  const code = cardCode(card);
  let png = borderCache.get(code);
  if (!png) {
    png = toPng(wrap(borderFor(card)), CARD_W * SCALE);
    borderCache.set(code, png);
  }
  return png;
}

/** PNG of a card as it appears on the table: the real face plus any paint, flattened. */
export function tableCardPng(card: Card, strokes: Stroke[]): Buffer {
  if (strokes.length === 0) return baseCardPng(card);
  return toPng(wrap(clipped(card, cardFace(card) + strokesSvg(strokes)) + borderFor(card)), CARD_W * SCALE);
}

/** PNG of a free drawing (Impostor mode end-of-game gallery or moderation). */
export function drawingPng(strokes: Stroke[]): Buffer {
  return toPng(wrap(`<rect width="${CARD_W}" height="${CARD_H}" fill="#ffffff"/>` + strokesSvg(strokes)), CARD_W * SCALE);
}

export const toDataUrl = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;
