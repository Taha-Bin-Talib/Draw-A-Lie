// Helpers that turn clean vector paths into marker-on-paper drawings:
// paths are flattened to points, then nudged by smooth seeded noise so every card has its own
// small imperfections while staying the same from one render to the next.

export type Pt = [number, number];
export interface Poly {
  pts: Pt[];
  closed: boolean;
}

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Flattens an SVG path made of M, L, C and Z commands (absolute) into polylines. */
export function flatten(d: string, samplesPerCurve = 14): Poly[] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+/g) ?? [];
  const polys: Poly[] = [];
  let cur: Poly | null = null;
  let i = 0;
  let cmd = '';
  const num = () => Number(tokens[i++]);
  let last: Pt = [0, 0];
  while (i < tokens.length) {
    if (/[MLCZ]/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'M') {
      last = [num(), num()];
      cur = { pts: [last], closed: false };
      polys.push(cur);
      cmd = 'L'; // implicit lineto after moveto
    } else if (cmd === 'L') {
      last = [num(), num()];
      cur!.pts.push(last);
    } else if (cmd === 'C') {
      const p0 = last;
      const p1: Pt = [num(), num()], p2: Pt = [num(), num()], p3: Pt = [num(), num()];
      for (let k = 1; k <= samplesPerCurve; k++) {
        const t = k / samplesPerCurve, u = 1 - t;
        cur!.pts.push([
          u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ]);
      }
      last = p3;
    } else if (cmd === 'Z') {
      if (cur) cur.closed = true;
      cmd = '';
    } else i++;
  }
  return polys;
}

/** Inserts points so no segment is longer than `step`, which lets the wobble bend straight lines. */
export function densify(poly: Poly, step: number): Poly {
  const out: Pt[] = [poly.pts[0]];
  const pts = poly.closed ? [...poly.pts, poly.pts[0]] : poly.pts;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 1; j <= n; j++) out.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]);
  }
  if (poly.closed) out.pop();
  return { pts: out, closed: poly.closed };
}

/** Smooth wobble: each point is pushed by low-frequency noise that depends on distance along the line. */
export function wobble(poly: Poly, amp: number, r: () => number, wavelength = 30): Poly {
  const ph = Array.from({ length: 4 }, () => r() * Math.PI * 2);
  const w2 = wavelength * (0.45 + r() * 0.2);
  let s = 0;
  const pts = poly.pts.map((p, k) => {
    if (k > 0) s += Math.hypot(p[0] - poly.pts[k - 1][0], p[1] - poly.pts[k - 1][1]);
    const nx = 0.65 * Math.sin(s / wavelength * 2 * Math.PI + ph[0]) + 0.35 * Math.sin(s / w2 * 2 * Math.PI + ph[1]);
    const ny = 0.65 * Math.sin(s / wavelength * 2 * Math.PI + ph[2]) + 0.35 * Math.sin(s / w2 * 2 * Math.PI + ph[3]);
    return [p[0] + nx * amp, p[1] + ny * amp] as Pt;
  });
  return { pts, closed: poly.closed };
}

/** Rotate, scale and move points: rotation and scale happen around `origin`. */
export function place(poly: Poly, origin: Pt, angleDeg: number, sx: number, sy: number, dx: number, dy: number): Poly {
  const a = (angleDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return {
    closed: poly.closed,
    pts: poly.pts.map(([x, y]) => {
      const px = (x - origin[0]) * sx, py = (y - origin[1]) * sy;
      return [px * c - py * s + origin[0] + dx, px * s + py * c + origin[1] + dy] as Pt;
    }),
  };
}

/** Smooth SVG path through the points (Catmull-Rom converted to cubic Béziers). */
export function toD(poly: Poly): string {
  const p = poly.pts;
  if (p.length < 2) return '';
  const f = (n: number) => n.toFixed(1);
  const at = (k: number) => (poly.closed ? p[(k + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, k))]);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  const n = poly.closed ? p.length : p.length - 1;
  for (let k = 0; k < n; k++) {
    const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return poly.closed ? d + ' Z' : d;
}

/** Points along a rounded rectangle with a different radius at each corner. */
export function roundedRect(x: number, y: number, w: number, h: number, radii: [number, number, number, number]): Poly {
  const [tl, tr, br, bl] = radii;
  const pts: Pt[] = [];
  const arc = (cx: number, cy: number, r: number, a0: number) => {
    for (let k = 0; k <= 8; k++) {
      const a = ((a0 + (90 * k) / 8) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  arc(x + w - tr, y + tr, tr, -90);
  arc(x + w - br, y + h - br, br, 0);
  arc(x + bl, y + h - bl, bl, 90);
  arc(x + tl, y + tl, tl, 180);
  return { pts, closed: true };
}
