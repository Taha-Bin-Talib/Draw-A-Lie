// Clay-style painter characters, drawn as SVG.

export const CLAY = [
  { main: '#ff8668', body: '#ff6b4a', dark: '#c83718', beret: '#7c3aed', beretDark: '#4c1d95' }, // coral
  { main: '#38bdf8', body: '#0ea5e9', dark: '#0369a1', beret: '#f59e0b', beretDark: '#b45309' }, // sky
  { main: '#4ade80', body: '#22c55e', dark: '#15803d', beret: '#ef4444', beretDark: '#991b1b' }, // mint
  { main: '#a78bfa', body: '#8b5cf6', dark: '#5b21b6', beret: '#fde047', beretDark: '#a16207' }, // violet
  { main: '#fcd34d', body: '#fbbf24', dark: '#b45309', beret: '#0ea5e9', beretDark: '#075985' }, // sun
  { main: '#f9a8d4', body: '#f472b6', dark: '#9d174d', beret: '#14b8a6', beretDark: '#115e59' }, // pink
  { main: '#fdba74', body: '#fb923c', dark: '#9a3412', beret: '#1e293b', beretDark: '#0f172a' }, // orange
  { main: '#5eead4', body: '#2dd4bf', dark: '#0f766e', beret: '#e11d48', beretDark: '#881337' }, // teal
];
export const clayColour = (seat: number) => CLAY[seat % CLAY.length];

export type Mood = 'neutral' | 'happy' | 'sly' | 'shock';

function Face({ mood, cx, cy }: { mood: Mood; cx: number; cy: number }) {
  const ink = '#1e293b';
  return (
    <g>
      <circle cx={cx - 13} cy={cy} r={5} fill={ink} />
      <circle cx={cx + 13} cy={cy} r={5} fill={ink} />
      <circle cx={cx - 11.5} cy={cy - 1.5} r={1.5} fill="#fff" />
      <circle cx={cx + 14.5} cy={cy - 1.5} r={1.5} fill="#fff" />
      {mood === 'sly' && (
        <>
          <path d={`M${cx - 20} ${cy - 11} L${cx - 7} ${cy - 8}`} stroke={ink} strokeWidth={3} strokeLinecap="round" />
          <path d={`M${cx + 7} ${cy - 8} L${cx + 20} ${cy - 11}`} stroke={ink} strokeWidth={3} strokeLinecap="round" />
          <path d={`M${cx - 12} ${cy + 15} Q${cx + 2} ${cy + 23} ${cx + 13} ${cy + 12}`} fill="none" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
        </>
      )}
      {mood === 'happy' && (
        <path d={`M${cx - 13} ${cy + 12} Q${cx} ${cy + 25} ${cx + 13} ${cy + 12}`} fill="none" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
      )}
      {mood === 'neutral' && <path d={`M${cx - 9} ${cy + 16} L${cx + 9} ${cy + 16}`} stroke={ink} strokeWidth={3.2} strokeLinecap="round" />}
      {mood === 'shock' && <ellipse cx={cx} cy={cy + 17} rx={5.5} ry={7} fill={ink} />}
    </g>
  );
}

/** Head-and-shoulders clay painter for player chips. */
export function ClayAvatar({ seat, size = 40, mood = 'neutral', beret = true }: { seat: number; size?: number; mood?: Mood; beret?: boolean }) {
  const c = clayColour(seat);
  return (
    <svg className="clay-avatar" width={size} height={size} viewBox="0 0 128 128" aria-hidden>
      <circle cx="64" cy="64" r="62" fill="#fff4e8" />
      <path d="M18 128 C18 98 36 86 64 86 C92 86 110 98 110 128 Z" fill={c.body} stroke={c.dark} strokeWidth="3" />
      <circle cx="64" cy="60" r="34" fill={c.main} stroke={c.dark} strokeWidth="3" />
      <ellipse cx="55" cy="70" rx="7" ry="4" fill="#fff" opacity=".18" />
      <Face mood={mood} cx={64} cy={58} />
      {beret && (
        <g transform="rotate(-10 62 30)">
          <ellipse cx="62" cy="30" rx="35" ry="12" fill={c.beret} stroke={c.beretDark} strokeWidth="2.5" />
          <path d="M62 18 L64 11" stroke={c.beretDark} strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/** Full-body clay character for illustrations: a forger with a brush or a detective with a magnifier. */
export function ClayPainter({ seat, variant, size = 160 }: { seat: number; variant: 'forger' | 'detective'; size?: number }) {
  const c = clayColour(seat);
  return (
    // Both variants share one viewBox centred on the body, so a forger and a detective placed side by side mirror each other.
    <svg className="clay-painter" width={size} height={size * (200 / 220)} viewBox="-46 0 220 200" aria-hidden>
      <ellipse cx="64" cy="186" rx="54" ry="12" fill="#cbd5e1" opacity=".6" />
      <path d="M22 176 C20 116 34 88 64 88 C94 88 108 116 106 176 Z" fill={c.body} stroke={c.dark} strokeWidth="3" />
      <circle cx="64" cy="58" r="38" fill={c.main} stroke={c.dark} strokeWidth="3" />
      <ellipse cx="52" cy="70" rx="8" ry="5" fill="#fff" opacity=".18" />
      {variant === 'forger' ? (
        <>
          <Face mood="sly" cx={64} cy={56} />
          <g transform="rotate(-8 62 26)">
            <ellipse cx="62" cy="26" rx="40" ry="14" fill={c.beret} stroke={c.beretDark} strokeWidth="2.5" />
            <path d="M62 12 L64 5" stroke={c.beretDark} strokeWidth="4" strokeLinecap="round" />
          </g>
          <line x1="96" y1="130" x2="146" y2="88" stroke="#78350f" strokeWidth="7" strokeLinecap="round" />
          <path d="M144 90 C154 76 166 80 158 96 Z" fill="#900020" />
          <circle cx="98" cy="130" r="9" fill={c.main} stroke={c.dark} strokeWidth="3" />
        </>
      ) : (
        <>
          <Face mood="neutral" cx={64} cy={56} />
          <line x1="32" y1="130" x2="-8" y2="96" stroke="#92400e" strokeWidth="7" strokeLinecap="round" />
          <circle cx="-20" cy="86" r="20" fill="#e0f2fe" fillOpacity=".7" stroke="#f59e0b" strokeWidth="5" />
          <circle cx="30" cy="130" r="9" fill={c.main} stroke={c.dark} strokeWidth="3" />
          <path d="M28 20 C40 4 88 4 100 20 L94 28 L34 28 Z" fill="#78350f" stroke="#451a03" strokeWidth="2.5" />
        </>
      )}
    </svg>
  );
}
