// Server-side card renderer.
// Every card that lands on the table — real or painted — goes through this one pipeline and is
// flattened to a PNG, so clients never receive the hidden card underneath a paint job.
import { Resvg } from '@resvg/resvg-js';
import { CARD_H, CARD_W, cardCode, type Card, type Stroke, type Suit } from '../../shared/types.ts';
import { densify, flatten, hashString, place, rng, roundedRect, toD, wobble, type Poly } from './handdrawn.ts';

// The look of every card is built from the same ingredients a painter has: round brush strokes
// in the game's red and black on white paper. That keeps a good forgery hard to spot.
export const RED = '#900020';
export const BLACK = '#000000';
/** Stroke width of the rank lettering — the same as one of the paint brush sizes. */
export const INK_WIDTH = 8;
const suitColor = (s: Suit) => (s === 'H' || s === 'D' ? RED : BLACK);

/** Hand-lettered ranks, drawn as brush strokes in a 30×46 box. */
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

/** Suit shapes in a 100×100 box, slightly uneven like a hand-painted pip. */
const SUIT_SHAPES: Record<Suit, string> = {
  H: 'M50 90 C38 79 14 66 10 45 C6 25 17 12 30 12 C40 12 47 20 50 29 C54 18 62 10 74 11 C88 12 95 26 91 43 C87 64 64 77 50 90 Z',
  D: 'M52 6 C62 22 76 36 92 50 C76 62 62 76 50 94 C40 78 26 64 8 50 C24 38 40 24 52 6 Z',
  S: 'M50 6 C40 26 12 42 12 62 C12 74 22 80 32 78 C40 77 45 72 48 66 C47 78 42 86 34 92 L68 92 C58 86 53 78 52 66 C55 72 60 77 68 78 C78 80 88 74 88 62 C88 42 60 26 50 6 Z',
  C: 'M50 8 C38 8 31 17 31 27 C31 33 33 37 36 40 C31 37 27 36 23 37 C13 38 7 46 8 56 C9 66 17 72 26 71 C35 70 41 64 45 57 C45 68 42 80 36 90 L65 90 C59 80 55 68 55 57 C59 64 65 70 74 71 C84 72 92 65 92 55 C92 45 85 37 76 37 C72 37 68 38 64 40 C67 37 69 32 69 27 C69 16 62 8 50 8 Z',
};

// ---------- marker drawing ----------

/** One marker line: a main pass plus a thinner, slightly offset second pass, so the width varies a little. */
function markerLine(poly: Poly, width: number, color: string, r: () => number) {
  const second = wobble(poly, width * 0.08, r, 45);
  return (
    `<path d="${toD(poly)}" fill="none" stroke="${color}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${toD(second)}" fill="none" stroke="${color}" stroke-width="${(width * (0.78 + r() * 0.12)).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}

/** A hand-lettered rank. (x, y) is the top-left of the glyph box; `flip` turns it upside down in place. */
function rankMarks(rank: number, x: number, y: number, scale: number, flip: boolean, color: string, r: () => number) {
  const g = GLYPHS[rank];
  const cx = g.w / 2, cy = 23;
  const angle = (flip ? 180 : 0) + (r() - 0.5) * 9;
  const sx = scale * (0.95 + r() * 0.1), sy = scale * (0.95 + r() * 0.1);
  return flatten(g.d)
    .map((poly) => {
      let p = wobble(densify(poly, 3), 0.55, r, 45); // wobble in glyph units, before scaling
      p = place(p, [cx, cy], angle, sx, sy, x + cx * scale - cx + (r() - 0.5) * 2, y + cy * scale - cy + (r() - 0.5) * 2);
      return markerLine(p, INK_WIDTH * (0.92 + r() * 0.16), color, r);
    })
    .join('');
}

function suitMarks(suit: Suit, color: string, r: () => number) {
  const size = 1.16 + r() * 0.08;
  const angle = (r() - 0.5) * 12;
  const dx = CARD_W / 2 - 50 + (r() - 0.5) * 6, dy = CARD_H / 2 - 50 + (r() - 0.5) * 6;
  return flatten(SUIT_SHAPES[suit])
    .map((poly) => {
      const base = densify(poly, 3);
      // Two slightly different fills overlap, which leaves the uneven edge of a coloured-in shape.
      return [[2.0, 90], [1.3, 55]]
        .map(([amp, wl]) => {
          const p = place(wobble(base, amp, r, wl), [50, 50], angle, size, size, dx, dy);
          return `<path d="${toD(p)}" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>`;
        })
        .join('');
    })
    .join('');
}

/** The card outline, drawn like a rounded rectangle traced by hand with a black marker. */
const seedFor = (card: { rank: number; suit: Suit }) => hashString(`draw-a-lie:${cardCode(card)}`);

/** This card's hand-drawn outline: uneven corner radii and gently bowed sides. */
function outline(card: { rank: number; suit: Suit }): Poly {
  const r = rng(seedFor(card) ^ 0x9e3779b9);
  const radii = [0, 0, 0, 0].map(() => 24 + r() * 14) as [number, number, number, number];
  return wobble(densify(roundedRect(5, 5, CARD_W - 10, CARD_H - 10, radii), 6), 2.2, r, 260);
}

/** Everything printed inside the border: paper, ranks and suit. */
function cardFace(card: { rank: number; suit: Suit }): string {
  const r = rng(seedFor(card));
  const col = suitColor(card.suit);
  const top = card.rank === 10 ? 1.1 : 1.25;
  const g = GLYPHS[card.rank];
  const bottom = top * 0.8; // the bottom-right rank is a smaller copy
  return (
    `<path d="${toD(outline(card))}" fill="#ffffff"/>` +
    rankMarks(card.rank, 22, 22, top, false, col, r) +
    rankMarks(card.rank, CARD_W - 24 - g.w * bottom, CARD_H - 24 - 46 * bottom, bottom, true, col, r) +
    suitMarks(card.suit, col, r)
  );
}

/** The border sits above the paint layer, so the eraser can't rub it off and give a fake away. */
const borderFor = (card: { rank: number; suit: Suit }) => markerLine(outline(card), 6, BLACK, rng(seedFor(card) ^ 0x51ed27));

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
const clipped = (card: { rank: number; suit: Suit }, body: string) =>
  `<defs><clipPath id="card"><path d="${toD(outline(card))}"/></clipPath></defs><g clip-path="url(#card)">${body}</g>`;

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
