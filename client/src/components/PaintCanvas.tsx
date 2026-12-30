import { useEffect, useRef, useState } from 'react';
import { BRUSH_DEFAULT, BRUSH_MAX, BRUSH_MIN, CARD_COLORS, CARD_H, CARD_W, MAX_POINTS_PER_STROKE, type Stroke } from '../../../shared/types.ts';

interface Props {
  /** Image painted over (a card face). Omit for a blank sheet. */
  background?: string;
  /** Image drawn above the paint (the card's border, which paint can't cover). */
  overlay?: string;
  strokes: Stroke[];
  /** Strokes being drawn by someone else right now (live preview). */
  liveStroke?: Stroke | null;
  palette?: readonly string[];
  editable: boolean;
  onStroke?: (s: Stroke) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canRedo?: boolean;
  onLive?: (s: Stroke) => void;
  className?: string;
  /** Show the painting tools. */
  tools?: boolean;
  /** 'studio': paint pots down the left and tool tiles on top (card painting). 'bar': one row underneath. */
  layout?: 'studio' | 'bar';
  extraTools?: React.ReactNode;
  /**
   * The eraser. Left out: there is one whenever the palette holds the paper colour. Given: shown,
   * and usable only when enabled (otherwise locked, with the hint saying how to earn it).
   */
  eraser?: { enabled: boolean; hint: string; badge?: string };
}

const SCALE = 2; // backing store resolution
const SHEET = '#ffffff'; // a blank drawing sheet

const NAMES: Record<string, string> = {
  [CARD_COLORS.red]: 'Red', [CARD_COLORS.ink]: 'Black', [CARD_COLORS.green]: 'Green', '#111111': 'Black', '#ffffff': 'White',
};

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

const Icon = {
  undo: <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />,
  redo: <path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" />,
  eraser: <path d="M7 20h12M5.5 14.5l8-8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L12 18H8.5z" />,
};
const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

export function PaintCanvas({
  background, overlay, strokes, liveStroke, palette, editable, onStroke, onUndo, onRedo, canRedo, onLive, className, tools = true,
  layout = 'bar', extraTools, eraser,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef<Stroke | null>(null);
  const lastLive = useRef(0);
  // On a card the eraser paints the card's own paper colour; on a blank sheet, white.
  const paper = background ? CARD_COLORS.paper : SHEET;
  const [color, setColor] = useState<string>(palette?.[0] ?? '#111111');
  const [erasing, setErasing] = useState(false);
  const showErase = eraser ? true : !!palette?.includes(paper);
  const canErase = eraser ? eraser.enabled : showErase;
  const inks = (palette ?? ['#111111']).filter((c) => c !== paper);
  // The brush and the eraser keep their own sizes, set with a slider.
  const [brushW, setBrushW] = useState<number>(BRUSH_DEFAULT);
  const [eraseW, setEraseW] = useState<number>(24);
  const [bg, setBg] = useState<HTMLImageElement | null>(null);
  const [over, setOver] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (palette && !palette.includes(color)) setColor(palette[0]);
  }, [palette, color]);
  useEffect(() => {
    if (erasing && !canErase) setErasing(false);
  }, [erasing, canErase]);
  const width = erasing ? eraseW : brushW;
  const setWidth = (w: number) => (erasing ? setEraseW(w) : setBrushW(w));

  useEffect(() => {
    if (!background) return setBg(null);
    const img = new Image();
    img.onload = () => setBg(img);
    img.src = background;
  }, [background]);

  useEffect(() => {
    if (!overlay) return setOver(null);
    const img = new Image();
    img.onload = () => setOver(img);
    img.src = overlay;
  }, [overlay]);

  const redraw = () => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    ctx.save();
    if (background) roundRect(ctx, 2, 2, CARD_W - 4, CARD_H - 4, 12);
    else roundRect(ctx, 0, 0, CARD_W, CARD_H, 16);
    ctx.clip();
    if (bg) ctx.drawImage(bg, 0, 0, CARD_W, CARD_H);
    else {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, CARD_W, CARD_H);
    }
    drawStrokes(ctx, strokes);
    if (liveStroke) drawStrokes(ctx, [liveStroke]);
    if (current.current) drawStrokes(ctx, [current.current]);
    ctx.restore();
    if (over) ctx.drawImage(over, 0, 0, CARD_W, CARD_H);
  };

  useEffect(redraw);

  const toCard = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    // Pin to the card: a finger sliding past the edge keeps painting along it.
    const x = ((e.clientX - r.left) / r.width) * CARD_W;
    const y = ((e.clientY - r.top) / r.height) * CARD_H;
    return [Math.min(CARD_W, Math.max(0, x)), Math.min(CARD_H, Math.max(0, y))];
  };

  const down = (e: React.PointerEvent) => {
    if (!editable) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const [x, y] = toCard(e);
    current.current = erasing ? { color: paper, width, points: [x, y], erase: true } : { color, width, points: [x, y] };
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
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        onUndo?.();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        onRedo?.();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [editable, onUndo, onRedo]);

  const pickInk = (c: string) => {
    setColor(c);
    setErasing(false);
  };
  const dot = Math.min(26, width * 0.62 + 3);
  const sizeSlider = (small = false) => (
    <label className={`size-slider ${small ? 'small' : ''}`} title={erasing ? 'Eraser size' : 'Brush size'}>
      <span className="size-dot" style={{ width: dot, height: dot, background: erasing ? paper : color }} />
      <input
        type="range" min={BRUSH_MIN} max={BRUSH_MAX} step={1} value={width}
        onChange={(e) => setWidth(Number(e.target.value))}
        aria-label={erasing ? 'Eraser size' : 'Brush size'}
      />
    </label>
  );
  const eraserTile = (small = false) => showErase && (
    <button
      className={`tile ${small ? 'small' : ''} ${erasing ? 'on' : ''} ${canErase ? '' : 'locked'}`}
      onClick={() => canErase && setErasing((x) => !x)}
      aria-label={canErase ? 'Eraser' : `Eraser locked: ${eraser?.hint ?? ''}`}
      aria-pressed={erasing}
      aria-disabled={!canErase}
      title={canErase ? (eraser?.hint ?? 'Eraser: rubs ink back to bare paper') : eraser?.hint}
    >
      <Svg>{Icon.eraser}</Svg>
      {eraser?.badge && <span className="tile-badge">{eraser.badge}</span>}
    </button>
  );

  const canvasEl = (
    <canvas
      ref={canvas}
      width={CARD_W * SCALE}
      height={CARD_H * SCALE}
      className={`paint-canvas ${editable ? 'editable' : ''} ${editable && erasing ? 'erasing' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
    />
  );

  if (editable && tools && layout === 'studio') {
    return (
      <div className={`studio ${className ?? ''}`}>
        <div className="studio-top">
          <span className="studio-label">Paint</span>
          {onUndo && (
            <button className="tile" onClick={onUndo} disabled={!strokes.length} aria-label="Undo" title="Undo (Ctrl+Z)">
              <Svg>{Icon.undo}</Svg>
            </button>
          )}
          {onRedo && (
            <button className="tile" onClick={onRedo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Y)">
              <Svg>{Icon.redo}</Svg>
            </button>
          )}
          {eraserTile()}
          {sizeSlider()}
        </div>
        <div className="studio-body">
          <div className="pots" role="radiogroup" aria-label="Paint colour">
            {inks.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={c === color && !erasing}
                aria-label={NAMES[c] ?? c}
                className={`pot ${c === color && !erasing ? 'on' : ''}`}
                style={{ ['--pot' as string]: c }}
                onClick={() => pickInk(c)}
              />
            ))}
          </div>
          {canvasEl}
        </div>
        {extraTools && <div className="studio-actions">{extraTools}</div>}
      </div>
    );
  }

  return (
    <div className={`paint ${className ?? ''}`}>
      {canvasEl}
      {editable && tools && (
        <div className="toolbar">
          <div className="swatches">
            {inks.map((c) => (
              <button key={c} className={`pot small ${c === color && !erasing ? 'on' : ''}`} style={{ ['--pot' as string]: c }} onClick={() => pickInk(c)} aria-label={NAMES[c] ?? `Colour ${c}`} />
            ))}
          </div>
          {eraserTile(true)}
          {sizeSlider(true)}
          {onUndo && (
            <button className="tile small" onClick={onUndo} disabled={!strokes.length} aria-label="Undo">
              <Svg>{Icon.undo}</Svg>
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
