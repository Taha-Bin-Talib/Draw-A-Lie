import { useEffect, useRef, useState } from 'react';
import { BRUSH_SIZES, CARD_H, CARD_W, MAX_POINTS_PER_STROKE, type Stroke } from '../../../shared/types.ts';

interface Props {
  /** Image painted over (a card face). Omit for a blank sheet. */
  background?: string;
  strokes: Stroke[];
  /** Strokes being drawn by someone else right now (live preview). */
  liveStroke?: Stroke | null;
  palette?: readonly string[];
  editable: boolean;
  onStroke?: (s: Stroke) => void;
  onUndo?: () => void;
  onLive?: (s: Stroke) => void;
  className?: string;
  /** Show the brush toolbar under the canvas. */
  tools?: boolean;
  extraTools?: React.ReactNode;
}

const SCALE = 2; // backing store resolution

export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  for (const s of strokes) {
    const p = s.points;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (p.length === 2) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], s.width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  }
}

export function PaintCanvas({
  background, strokes, liveStroke, palette, editable, onStroke, onUndo, onLive, className, tools = true, extraTools,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef<Stroke | null>(null);
  const lastLive = useRef(0);
  const [color, setColor] = useState<string>(palette?.[0] ?? '#111111');
  const [width, setWidth] = useState<number>(BRUSH_SIZES[1]);
  const [bg, setBg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (palette && !palette.includes(color)) setColor(palette[0]);
  }, [palette, color]);

  useEffect(() => {
    if (!background) return setBg(null);
    const img = new Image();
    img.onload = () => setBg(img);
    img.src = background;
  }, [background]);

  const redraw = () => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    ctx.save();
    roundRect(ctx, 0, 0, CARD_W, CARD_H, 16);
    ctx.clip();
    if (bg) ctx.drawImage(bg, 0, 0, CARD_W, CARD_H);
    else {
      ctx.fillStyle = '#fffdf7';
      ctx.fillRect(0, 0, CARD_W, CARD_H);
    }
    drawStrokes(ctx, strokes);
    if (liveStroke) drawStrokes(ctx, [liveStroke]);
    if (current.current) drawStrokes(ctx, [current.current]);
    ctx.restore();
  };

  useEffect(redraw);

  const toCard = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * CARD_W, ((e.clientY - r.top) / r.height) * CARD_H];
  };

  const down = (e: React.PointerEvent) => {
    if (!editable) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const [x, y] = toCard(e);
    current.current = { color, width, points: [x, y] };
    redraw();
  };

  const move = (e: React.PointerEvent) => {
    const s = current.current;
    if (!s) return;
    const [x, y] = toCard(e);
    const n = s.points.length;
    if (Math.hypot(x - s.points[n - 2], y - s.points[n - 1]) < 1.5) return;
    if (n / 2 >= MAX_POINTS_PER_STROKE) return finish();
    s.points.push(x, y);
    redraw();
    if (onLive && Date.now() - lastLive.current > 60) {
      lastLive.current = Date.now();
      onLive({ ...s, points: s.points.slice() });
    }
  };

  const finish = () => {
    const s = current.current;
    current.current = null;
    if (!s) return;
    onStroke?.({ ...s, points: s.points.map((v) => Math.round(v * 10) / 10) });
  };

  useEffect(() => {
    if (!editable) return;
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        onUndo?.();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [editable, onUndo]);

  return (
    <div className={`paint ${className ?? ''}`}>
      <canvas
        ref={canvas}
        width={CARD_W * SCALE}
        height={CARD_H * SCALE}
        className={editable ? 'paint-canvas editable' : 'paint-canvas'}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      {editable && tools && (
        <div className="toolbar">
          <div className="swatches">
            {(palette ?? ['#111111']).map((c) => (
              <button
                key={c}
                className={`swatch ${c === color ? 'on' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Colour ${c}`}
                title={c}
              />
            ))}
          </div>
          <div className="sizes">
            {BRUSH_SIZES.map((w) => (
              <button key={w} className={`size ${w === width ? 'on' : ''}`} onClick={() => setWidth(w)} aria-label={`Brush ${w}`}>
                <span style={{ width: w * 0.8 + 3, height: w * 0.8 + 3, background: color }} />
              </button>
            ))}
          </div>
          {onUndo && (
            <button className="btn ghost small" onClick={onUndo} disabled={!strokes.length} title="Undo (Ctrl+Z)">
              ↶ Undo
            </button>
          )}
          {extraTools}
        </div>
      )}
    </div>
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
