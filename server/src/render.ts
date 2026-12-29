// Server-side card renderer.
// Every card that lands on the table — real or painted — goes through this one pipeline and is
// flattened to a PNG, so clients never receive the hidden card underneath a paint job.
import { Resvg } from '@resvg/resvg-js';
import { createRequire } from 'node:module';
import path from 'node:path';
import { CARD_H, CARD_W, RANK_LABEL, cardCode, type Card, type Stroke, type Suit } from '../../shared/types.ts';

const require = createRequire(import.meta.url);
const fontDir = path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf');
const FONT_FILES = [path.join(fontDir, 'DejaVuSans-Bold.ttf'), path.join(fontDir, 'DejaVuSerif-Bold.ttf')];

export const RED = '#c8102e';
export const BLACK = '#111111';
const suitColor = (s: Suit) => (s === 'H' || s === 'D' ? RED : BLACK);

/** Suit shapes drawn in a 100×100 box. */
const SUIT_SHAPES: Record<Suit, string> = {
  D: '<path d="M50 2 L90 50 L50 98 L10 50 Z"/>',
  H: '<path d="M50 94 C20 72 3 54 3 32 C3 14 16 4 30 4 C40 4 47 10 50 19 C53 10 60 4 70 4 C84 4 97 14 97 32 C97 54 80 72 50 94 Z"/>',
  S: '<path d="M50 3 C36 24 5 40 5 62 C5 78 18 86 30 86 C38 86 44 82 47 76 C46 86 42 92 33 98 L67 98 C58 92 54 86 53 76 C56 82 62 86 70 86 C82 86 95 78 95 62 C95 40 64 24 50 3 Z"/>',
  C: '<circle cx="50" cy="27" r="21"/><circle cx="27" cy="58" r="21"/><circle cx="73" cy="58" r="21"/><circle cx="50" cy="50" r="12"/><path d="M46 56 C46 78 42 90 33 98 L67 98 C58 90 54 78 54 56 Z"/>',
};

const pip = (suit: Suit, cx: number, cy: number, size: number, flip = false) => {
  const s = size / 100;
  const rot = flip ? ` rotate(180 50 50)` : '';
  return `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${s})${rot}">${SUIT_SHAPES[suit]}</g>`;
};

const L = 80, C = 125, R = 170;
const PIP_LAYOUT: Record<number, [number, number][]> = {
  2: [[C, 72], [C, 278]],
  3: [[C, 72], [C, 175], [C, 278]],
  4: [[L, 72], [R, 72], [L, 278], [R, 278]],
  5: [[L, 72], [R, 72], [C, 175], [L, 278], [R, 278]],
  6: [[L, 72], [R, 72], [L, 175], [R, 175], [L, 278], [R, 278]],
  7: [[L, 72], [R, 72], [C, 123], [L, 175], [R, 175], [L, 278], [R, 278]],
  8: [[L, 72], [R, 72], [C, 123], [L, 175], [R, 175], [C, 227], [L, 278], [R, 278]],
  9: [[L, 72], [R, 72], [L, 141], [R, 141], [C, 175], [L, 209], [R, 209], [L, 278], [R, 278]],
  10: [[L, 72], [R, 72], [C, 106], [L, 141], [R, 141], [L, 209], [R, 209], [C, 244], [L, 278], [R, 278]],
};

function centre(card: { rank: number; suit: Suit }): string {
  const { rank, suit } = card;
  if (rank === 1) return pip(suit, C, 175, 120);
  if (rank <= 10) return PIP_LAYOUT[rank].map(([x, y]) => pip(suit, x, y, 42, y > 176)).join('');
  // Court cards: a framed panel with a big serif letter.
  const col = suitColor(suit);
  return `
    <rect x="52" y="56" width="146" height="238" rx="10" fill="none" stroke="${col}" stroke-width="5"/>
    <rect x="62" y="66" width="126" height="218" rx="6" fill="none" stroke="${col}" stroke-width="2"/>
    ${pip(suit, C, 104, 46)}
    <text x="${C}" y="218" font-family="DejaVu Serif" font-weight="bold" font-size="104" text-anchor="middle">${RANK_LABEL[rank]}</text>
    ${pip(suit, C, 264, 26, true)}`;
}

function corner(card: { rank: number; suit: Suit }): string {
  const label = RANK_LABEL[card.rank];
  const size = label.length > 1 ? 30 : 36;
  return `<text x="27" y="46" font-family="DejaVu Sans" font-weight="bold" font-size="${size}" text-anchor="middle" letter-spacing="-2">${label}</text>${pip(card.suit, 27, 70, 26)}`;
}

export function cardSvgBody(card: { rank: number; suit: Suit }): string {
  const col = suitColor(card.suit);
  return `
  <rect x="1.5" y="1.5" width="${CARD_W - 3}" height="${CARD_H - 3}" rx="16" fill="#ffffff" stroke="#c9c2b4" stroke-width="3"/>
  <g fill="${col}">
    ${corner(card)}
    <g transform="rotate(180 ${CARD_W / 2} ${CARD_H / 2})">${corner(card)}</g>
    ${centre(card)}
  </g>`;
}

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
const clipped = (body: string) =>
  `<defs><clipPath id="card"><rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" rx="16"/></clipPath></defs><g clip-path="url(#card)">${body}</g>`;

const SCALE = 2; // render at 2× for crisp zoom

function toPng(svg: string, width: number): Buffer {
  const r = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' },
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

/** PNG of a card as it appears on the table: the real face plus any paint, flattened. */
export function tableCardPng(card: Card, strokes: Stroke[]): Buffer {
  if (strokes.length === 0) return baseCardPng(card);
  return toPng(wrap(clipped(cardSvgBody(card) + strokesSvg(strokes))), CARD_W * SCALE);
}

/** PNG of a free drawing (Impostor mode end-of-game gallery or moderation). */
export function drawingPng(strokes: Stroke[]): Buffer {
  return toPng(wrap(`<rect width="${CARD_W}" height="${CARD_H}" fill="#fffdf7"/>` + strokesSvg(strokes)), CARD_W * SCALE);
}

export const toDataUrl = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;
