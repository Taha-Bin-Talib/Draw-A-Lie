// Procedural textures, drawn once on a canvas: no image files to download.
import * as THREE from 'three';

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Soft lumpy noise used as a bump map, so every surface looks hand-pressed like clay. */
let clay: THREE.Texture | null = null;
export function clayBump() {
  if (clay) return clay;
  clay = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 2 + Math.random() * 10;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() > 0.5 ? 255 : 0;
      g.addColorStop(0, `rgba(${v},${v},${v},0.18)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }, false);
  clay.wrapS = clay.wrapT = THREE.RepeatWrapping;
  return clay;
}

/** Felt cloth: maroon with fine fibres and the soft wavy grain of the reference table. */
let felt: THREE.Texture | null = null;
export function feltTexture() {
  if (felt) return felt;
  felt = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#6a2a2e';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 3) {
      ctx.strokeStyle = `rgba(${Math.random() > 0.5 ? '255,220,210' : '40,10,12'},${0.03 + Math.random() * 0.04})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 16) ctx.lineTo(x, y + Math.sin(x / 40 + y / 25) * 3);
      ctx.stroke();
    }
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(255,230,220,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 1, 2);
    }
  });
  felt.wrapS = felt.wrapT = THREE.RepeatWrapping;
  felt.repeat.set(3, 3);
  return felt;
}

/** Warm wood planks for the floor and table rim. */
let wood: THREE.Texture | null = null;
export function woodTexture() {
  if (wood) return wood;
  wood = canvasTexture(512, 512, (ctx) => {
    for (let i = 0; i < 8; i++) {
      const base = 52 + Math.random() * 14;
      ctx.fillStyle = `rgb(${base + 22},${base},${base - 18})`;
      ctx.fillRect(0, i * 64, 512, 64);
      for (let k = 0; k < 40; k++) {
        ctx.strokeStyle = `rgba(20,10,5,${0.05 + Math.random() * 0.08})`;
        ctx.beginPath();
        const y = i * 64 + Math.random() * 64;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(170, y + Math.random() * 6 - 3, 340, y + Math.random() * 6 - 3, 512, y);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(0, i * 64, 512, 2);
    }
  });
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  return wood;
}

/** The back of a card: brown cardboard with a pale frame, like the cards people hold in the references. */
let back: THREE.Texture | null = null;
export function cardBackTexture() {
  if (back) return back;
  back = canvasTexture(128, 180, (ctx) => {
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(0, 0, 128, 180);
    ctx.strokeStyle = '#d9b38a';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 108, 160);
    ctx.strokeStyle = 'rgba(217,179,138,.5)';
    ctx.lineWidth = 2;
    for (let i = -180; i < 180; i += 14) {
      ctx.beginPath();
      ctx.moveTo(14, 14 + i + 100);
      ctx.lineTo(114, 14 + i);
      ctx.stroke();
    }
  });
  return back;
}

/** Plain cream card edge / pile card face. */
export const CARD_CREAM = '#ece6d8';

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
/** A texture from a (data) URL, cached. */
export function urlTexture(url: string) {
  let t = cache.get(url);
  if (!t) {
    t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    cache.set(url, t);
    if (cache.size > 60) {
      const first = cache.keys().next().value as string;
      cache.get(first)?.dispose();
      cache.delete(first);
    }
  }
  return t;
}
