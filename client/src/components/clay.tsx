// Clay people for the table: big googly eyes, lumpy noses, chunky sweaters. Each seat gets its own look.

interface Look {
  skin: string;
  skinDark: string;
  sweater: string;
  sweaterDark: string;
  hair: string;
  style: 'bald' | 'short' | 'beard' | 'bun' | 'curly' | 'mop' | 'bob' | 'cap';
}

export const LOOKS: Look[] = [
  { skin: '#e9b98f', skinDark: '#b9825a', sweater: '#a83a3a', sweaterDark: '#6f2424', hair: '#5a3a24', style: 'short' },
  { skin: '#d9a77c', skinDark: '#a8744c', sweater: '#2f7f8a', sweaterDark: '#1d545c', hair: '#b4562a', style: 'beard' },
  { skin: '#f0caa2', skinDark: '#c0936a', sweater: '#7c8a3a', sweaterDark: '#525c24', hair: '#c9c4bb', style: 'bun' },
  { skin: '#c48b62', skinDark: '#8f5d3a', sweater: '#d0a03a', sweaterDark: '#8f6a1e', hair: '#2a211c', style: 'curly' },
  { skin: '#e7b48a', skinDark: '#b37e55', sweater: '#5d4a8a', sweaterDark: '#3b2e5c', hair: '#d27a3a', style: 'mop' },
  { skin: '#f2c9a0', skinDark: '#c4966b', sweater: '#3a6a3f', sweaterDark: '#244428', hair: '#e2c06a', style: 'bob' },
  { skin: '#a8714c', skinDark: '#764a2e', sweater: '#b8653a', sweaterDark: '#7c3f20', hair: '#2a211c', style: 'cap' },
  { skin: '#ebbd94', skinDark: '#ba875e', sweater: '#6a4434', sweaterDark: '#432a1f', hair: '#2a1d18', style: 'bald' },
];
export const lookFor = (seat: number) => LOOKS[seat % LOOKS.length];
/** Sweater colours, used to tint a player's name. */
export const clayColour = (seat: number) => {
  const l = lookFor(seat);
  return { main: l.sweater, dark: l.sweaterDark };
};

export type Mood = 'neutral' | 'happy' | 'sly' | 'shock';

/** A clay head drawn around (cx, cy), about 70 wide. */
function Head({ look, mood, cx, cy }: { look: Look; mood: Mood; cx: number; cy: number }) {
  const ink = '#2a1d18';
  const eyeR = mood === 'shock' ? 10 : 9;
  const pupil = mood === 'sly' ? 3.6 : 4.4;
  const lookX = mood === 'sly' ? 3 : 0;
  const brow = look.style === 'bald' || look.style === 'cap' ? ink : look.hair;
  return (
    <g>
      {look.style === 'bun' && <circle cx={cx} cy={cy - 38} r={12} fill={look.hair} />}
      {look.style === 'curly' && [-26, -13, 0, 13, 26].map((d) => <circle key={d} cx={cx + d} cy={cy - 28 + Math.abs(d) * 0.35} r={11} fill={look.hair} />)}
      <ellipse cx={cx - 33} cy={cy + 4} rx={7} ry={10} fill={look.skin} stroke={look.skinDark} strokeWidth="2.5" />
      <ellipse cx={cx + 33} cy={cy + 4} rx={7} ry={10} fill={look.skin} stroke={look.skinDark} strokeWidth="2.5" />
      <path
        d={`M${cx} ${cy - 36} C${cx + 24} ${cy - 37} ${cx + 34} ${cy - 18} ${cx + 33} ${cy + 4} C${cx + 32} ${cy + 26} ${cx + 18} ${cy + 38} ${cx} ${cy + 38} C${cx - 19} ${cy + 38} ${cx - 33} ${cy + 25} ${cx - 33} ${cy + 3} C${cx - 33} ${cy - 19} ${cx - 23} ${cy - 36} ${cx} ${cy - 36} Z`}
        fill={look.skin}
        stroke={look.skinDark}
        strokeWidth="2.5"
      />
      <ellipse cx={cx - 12} cy={cy - 22} rx={10} ry={5} fill="#fff" opacity=".16" />
      {look.style === 'short' && <path d={`M${cx - 31} ${cy - 8} C${cx - 33} ${cy - 34} ${cx - 10} ${cy - 42} ${cx + 6} ${cy - 40} C${cx + 26} ${cy - 38} ${cx + 34} ${cy - 22} ${cx + 31} ${cy - 8} C${cx + 20} ${cy - 22} ${cx - 16} ${cy - 24} ${cx - 31} ${cy - 8} Z`} fill={look.hair} />}
      {look.style === 'beard' && (
        <>
          <path d={`M${cx - 30} ${cy - 12} C${cx - 28} ${cy - 36} ${cx + 28} ${cy - 36} ${cx + 30} ${cy - 12} C${cx + 14} ${cy - 24} ${cx - 14} ${cy - 24} ${cx - 30} ${cy - 12} Z`} fill={look.hair} />
          <path d={`M${cx - 30} ${cy + 6} C${cx - 28} ${cy + 36} ${cx + 28} ${cy + 36} ${cx + 30} ${cy + 6} C${cx + 18} ${cy + 22} ${cx - 18} ${cy + 22} ${cx - 30} ${cy + 6} Z`} fill={look.hair} />
        </>
      )}
      {look.style === 'bun' && <path d={`M${cx - 32} ${cy - 2} C${cx - 34} ${cy - 34} ${cx + 34} ${cy - 34} ${cx + 32} ${cy - 2} C${cx + 22} ${cy - 22} ${cx - 22} ${cy - 22} ${cx - 32} ${cy - 2} Z`} fill={look.hair} />}
      {look.style === 'curly' && <path d={`M${cx - 32} ${cy - 6} C${cx - 30} ${cy - 30} ${cx + 30} ${cy - 30} ${cx + 32} ${cy - 6} C${cx + 18} ${cy - 18} ${cx - 18} ${cy - 18} ${cx - 32} ${cy - 6} Z`} fill={look.hair} />}
      {look.style === 'mop' && <path d={`M${cx - 36} ${cy} C${cx - 40} ${cy - 40} ${cx + 40} ${cy - 44} ${cx + 36} ${cy} L${cx + 26} ${cy - 10} L${cx + 14} ${cy - 2} L${cx + 4} ${cy - 12} L${cx - 8} ${cy - 2} L${cx - 20} ${cy - 12} Z`} fill={look.hair} />}
      {look.style === 'bob' && <path d={`M${cx - 36} ${cy + 18} C${cx - 42} ${cy - 40} ${cx + 42} ${cy - 40} ${cx + 36} ${cy + 18} L${cx + 26} ${cy + 18} C${cx + 28} ${cy - 10} ${cx + 10} ${cy - 20} ${cx - 4} ${cy - 18} C${cx - 18} ${cy - 16} ${cx - 28} ${cy - 6} ${cx - 26} ${cy + 18} Z`} fill={look.hair} />}
      {look.style === 'cap' && (
        <>
          <path d={`M${cx - 32} ${cy - 10} C${cx - 32} ${cy - 40} ${cx + 32} ${cy - 40} ${cx + 32} ${cy - 10} Z`} fill={look.sweaterDark} />
          <path d={`M${cx + 4} ${cy - 12} L${cx + 44} ${cy - 8} C${cx + 46} ${cy - 3} ${cx + 30} ${cy - 2} ${cx + 4} ${cy - 6} Z`} fill={look.sweaterDark} />
        </>
      )}
      <circle cx={cx - 13} cy={cy - 2} r={eyeR} fill="#fbf7ef" stroke={look.skinDark} strokeWidth="1.5" />
      <circle cx={cx + 13} cy={cy - 2} r={eyeR} fill="#fbf7ef" stroke={look.skinDark} strokeWidth="1.5" />
      <circle cx={cx - 13 + lookX} cy={cy - 1} r={pupil} fill={ink} />
      <circle cx={cx + 13 + lookX} cy={cy - 1} r={pupil} fill={ink} />
      {mood === 'sly' && (
        <>
          <path d={`M${cx - 23} ${cy - 9} L${cx - 4} ${cy - 5}`} stroke={look.skin} strokeWidth="7" strokeLinecap="round" />
          <path d={`M${cx + 4} ${cy - 5} L${cx + 23} ${cy - 9}`} stroke={look.skin} strokeWidth="7" strokeLinecap="round" />
          <path d={`M${cx - 23} ${cy - 14} L${cx - 5} ${cy - 10}`} stroke={brow} strokeWidth="3.5" strokeLinecap="round" />
          <path d={`M${cx + 5} ${cy - 10} L${cx + 23} ${cy - 14}`} stroke={brow} strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
      <ellipse cx={cx + 1} cy={cy + 10} rx={6} ry={7} fill={look.skin} stroke={look.skinDark} strokeWidth="2" />
      {mood === 'happy' && <path d={`M${cx - 11} ${cy + 21} Q${cx} ${cy + 31} ${cx + 11} ${cy + 21}`} fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />}
      {mood === 'sly' && <path d={`M${cx - 10} ${cy + 24} Q${cx + 2} ${cy + 29} ${cx + 12} ${cy + 20}`} fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />}
      {mood === 'neutral' && <path d={`M${cx - 8} ${cy + 24} L${cx + 8} ${cy + 24}`} stroke={ink} strokeWidth="3" strokeLinecap="round" />}
      {mood === 'shock' && <ellipse cx={cx} cy={cy + 25} rx={5} ry={6.5} fill={ink} />}
    </g>
  );
}

/** Head-and-shoulders clay person for player chips. */
export function ClayAvatar({ seat, size = 40, mood = 'neutral' }: { seat: number; size?: number; mood?: Mood }) {
  const look = lookFor(seat);
  const id = `av-${seat}-${size}`;
  return (
    <svg className="clay-avatar" width={size} height={size} viewBox="0 0 128 128" aria-hidden>
      <defs>
        <clipPath id={id}>
          <circle cx="64" cy="64" r="62" />
        </clipPath>
      </defs>
      <circle cx="64" cy="64" r="62" fill="#4a3328" />
      <g clipPath={`url(#${id})`}>
        <path d="M14 132 C14 100 34 88 64 88 C94 88 114 100 114 132 Z" fill={look.sweater} stroke={look.sweaterDark} strokeWidth="3" />
        <Head look={look} mood={mood} cx={64} cy={56} />
      </g>
    </svg>
  );
}

/** Full clay person for illustrations: a forger with a brush or a detective with a magnifier. */
export function ClayPainter({ seat, variant, size = 160 }: { seat: number; variant: 'forger' | 'detective'; size?: number }) {
  const look = lookFor(seat);
  const forger = variant === 'forger';
  return (
    // Both variants share one viewBox centred on the body, so the two mirror each other side by side.
    <svg className="clay-painter" width={size} height={size * (200 / 220)} viewBox="-46 0 220 200" aria-hidden>
      <ellipse cx="64" cy="188" rx="56" ry="10" fill="#000" opacity=".25" />
      <path d="M18 184 C16 124 34 96 64 96 C94 96 112 124 110 184 Z" fill={look.sweater} stroke={look.sweaterDark} strokeWidth="3" />
      <path d="M40 104 L64 124 L88 104" fill="none" stroke={look.sweaterDark} strokeWidth="3" strokeLinecap="round" />
      <Head look={look} mood={forger ? 'sly' : 'neutral'} cx={64} cy={58} />
      {forger ? (
        <>
          <line x1="100" y1="136" x2="150" y2="92" stroke="#8a6a4a" strokeWidth="7" strokeLinecap="round" />
          <path d="M148 94 C156 80 168 84 160 98 Z" fill="#c3202b" />
          <ellipse cx="102" cy="136" rx="12" ry="10" fill={look.skin} stroke={look.skinDark} strokeWidth="2.5" />
        </>
      ) : (
        <>
          <line x1="28" y1="136" x2="-8" y2="100" stroke="#8a6a4a" strokeWidth="7" strokeLinecap="round" />
          <circle cx="-20" cy="88" r="20" fill="#e0f2fe" fillOpacity=".5" stroke="#c9a35a" strokeWidth="5" />
          <ellipse cx="26" cy="136" rx="12" ry="10" fill={look.skin} stroke={look.skinDark} strokeWidth="2.5" />
        </>
      )}
    </svg>
  );
}
