// The Art of Lying in 3D, seen from your own seat: the others around the table, the latest play
// flying onto the felt, and your own cards fanned in your hand at the bottom of the view.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { cardImageUrl, type Card, type LieState, type PublicPlayer } from '../../../shared/types.ts';
import type { Mood } from '../components/clay.tsx';
import { Person3D } from './Person3D.tsx';
import { InHands, RoomCanvas, seatPos, useSkin } from './scene.tsx';
import { CARD_CREAM, urlTexture } from './textures.ts';

const CARD = { w: 0.86, h: 1.2, t: 0.01 };
/** Every play is thrown onto one pile in the middle of the table, on top of the cards already there. */
const PILE_AT = new THREE.Vector3(0, 0, -0.15);
const LAYER = 0.012; // height of each layer in the pile
const SPREAD = 0.4; // the newest play fans out a little so each of its cards can be tapped

interface PastPlay { key: string; images: string[]; spin: number; dx: number; dz: number }

export interface Table3DProps {
  players: PublicPlayer[];
  me: string;
  g: LieState;
  moodOf: (id: string) => Mood;
  turnLabel: (id: string) => string | null;
  picking: boolean;
  onCard: (i: number) => void;
  /** Your hand, held in 3D. */
  selectable: boolean;
  selected: number[];
  onToggle: (id: number) => void;
  /** What's on the target card lying on the table, e.g. '7' or '7♥'; null shows a '?'. */
  targetText: string | null;
  targetRed: boolean;
}

export default function Table3D(props: Table3DProps) {
  return (
    <RoomCanvas>
      <Scene {...props} />
    </RoomCanvas>
  );
}

function Scene({ players, me, g, moodOf, turnLabel, picking, onCard, selectable, selected, onToggle, targetText, targetRed }: Table3DProps) {
  const n = players.length;
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  const seatOf = (id: string) => seatPos((players.findIndex((p) => p.id === id) - myIdx + n) % n, n);
  const activePos = useMemo(() => new THREE.Vector3(...seatOf(g.activeId)).setY(1.1), [g.activeId, n, myIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  const center = useMemo(() => new THREE.Vector3(0, 0, 0.3), []);
  const mySeat = players[myIdx]?.seat ?? 0;

  // The last few plays of this trick stay visible face up under the newest one, like a real pile.
  const playKey = g.play?.images ? `${g.round}-${g.trick.plays}-${g.play.playerId}` : null;
  const [past, setPast] = useState<PastPlay[]>([]);
  const prev = useRef<{ key: string; images: string[] } | null>(null);
  useEffect(() => {
    if (g.pileCount === 0) {
      setPast([]);
      prev.current = null;
      return;
    }
    if (!playKey || !g.play?.images) return;
    const before = prev.current;
    if (before && before.key !== playKey) {
      const h = hash(before.key);
      setPast((p) => [...p, { key: before.key, images: before.images, spin: Math.sin(h) * 0.5, dx: Math.sin(h * 1.7) * 0.12, dz: Math.cos(h * 2.3) * 0.1 }].slice(-3));
    }
    prev.current = { key: playKey, images: g.play.images };
  }, [playKey, g.pileCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownPast = g.pileCount === 0 ? [] : past;
  const newest = g.play?.images?.length ?? 0;
  const blank = Math.max(0, g.pileCount - newest - shownPast.reduce((a, p) => a + p.images.length, 0));
  const blankLayers = Math.min(24, Math.ceil(blank / 2));
  const topY = blankLayers * LAYER + shownPast.length * LAYER + 0.012;

  return (
    <>
      <Pile layers={blankLayers} />
      {shownPast.map((p, k) => (
        <PastCards key={p.key} play={p} y={blankLayers * LAYER + k * LAYER + 0.008} />
      ))}
      <TargetCard text={targetText} red={targetRed} />
      <PlayedCards g={g} topY={topY} from={g.play ? (g.play.playerId === me ? new THREE.Vector3(0, 1.4, 4.2) : new THREE.Vector3(...seatOf(g.play.playerId)).setY(1)) : center} picking={picking} onCard={onCard} />
      {players.map((p) =>
        p.id === me ? null : (
          <Person3D
            key={p.id}
            seat={p.seat}
            name={p.name}
            isMe={false}
            cards={g.handCounts[p.id] ?? 0}
            stars={g.roundWins[p.id] ?? 0}
            mood={moodOf(p.id)}
            turn={turnLabel(p.id)}
            away={!p.connected}
            position={seatOf(p.id)}
            lookAt={p.id === g.activeId ? center : activePos}
          />
        ),
      )}
      <InHands>
        <HandFan cards={g.you.hand} seat={mySeat} selectable={selectable} selected={selected} onToggle={onToggle} target={g.targetCalled ? g.target : null} />
      </InHands>
    </>
  );
}

const creamMat = new THREE.MeshStandardMaterial({ color: CARD_CREAM, roughness: 0.75 });
const edgeMat = new THREE.MeshBasicMaterial({ color: '#8e8574' });

/** The trick's target, written on a card lying on the felt to the left of the pile. */
function TargetCard({ text, red }: { text: string | null; red: boolean }) {
  const tex = useMemo(() => {
    const W = 256, H = 356;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ece6d8';
    x.beginPath();
    x.roundRect(4, 4, W - 8, H - 8, 22);
    x.fill();
    x.strokeStyle = '#b5ab98';
    x.lineWidth = 6;
    x.stroke();
    x.strokeStyle = '#900020';
    x.lineWidth = 4;
    x.beginPath();
    x.roundRect(22, 22, W - 44, H - 44, 14);
    x.stroke();
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#900020';
    x.font = '700 34px "Lilita One", system-ui, sans-serif';
    x.fillText('TARGET', W / 2, 64);
    x.fillStyle = text ? (red ? '#c3202b' : '#2b2622') : '#8e8574';
    const big = text ?? '?';
    x.font = `700 ${big.length > 2 ? 104 : 140}px "Lilita One", system-ui, sans-serif`;
    x.fillText(big, W / 2, H / 2 + 26);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [text, red]);
  useEffect(() => () => tex.dispose(), [tex]);
  const ref = useRef<THREE.Group>(null);
  const born = useRef(0);
  useEffect(() => {
    born.current = performance.now();
  }, [text]);
  // A little drop when the target is called, so you notice it change.
  useFrame(() => {
    if (!ref.current) return;
    const t = Math.min(1, (performance.now() - born.current) / 380);
    ref.current.position.y = 0.02 + (1 - t) * (1 - t) * 0.5;
  });
  return (
    <group ref={ref} position={[-1.95, 0.02, 0.25]} rotation={[-Math.PI / 2, 0, 0.3]} scale={1.25}>
      <mesh receiveShadow castShadow>
        <planeGeometry args={[CARD.w * 1.05, CARD.h * 1.05]} />
        <meshBasicMaterial map={tex} transparent />
      </mesh>
    </group>
  );
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003;
  return h;
}

/** The bottom of the pile in the middle of the table: older cards, a loose stack. */
function Pile({ layers }: { layers: number }) {
  const rots = useMemo(() => Array.from({ length: 24 }, (_, i) => Math.sin(i * 12.9898) * 0.5), []);
  return (
    <group position={[PILE_AT.x, 0.005, PILE_AT.z]}>
      {Array.from({ length: layers }, (_, i) => (
        <mesh key={i} position={[Math.sin(i * 3.1) * 0.05, i * 0.012, Math.cos(i * 2.3) * 0.05]} rotation={[0, rots[i], 0]} material={creamMat} castShadow receiveShadow>
          <boxGeometry args={[CARD.w, CARD.t, CARD.h]} />
        </mesh>
      ))}
    </group>
  );
}

/** Earlier plays in this trick, lying face up under the newest one. */
function PastCards({ play, y }: { play: PastPlay; y: number }) {
  const n = play.images.length;
  return (
    <group position={[PILE_AT.x + play.dx, y, PILE_AT.z + play.dz]} rotation={[0, play.spin, 0]}>
      {play.images.map((src, i) => (
        <StillCard key={i} url={src} x={(i - (n - 1) / 2) * SPREAD} y={i * 0.002} />
      ))}
    </group>
  );
}

function StillCard({ url, x, y }: { url: string; x: number; y: number }) {
  const face = useMemo(() => new THREE.MeshStandardMaterial({ map: urlTexture(url), roughness: 0.7 }), [url]);
  return (
    <group position={[x, y, 0]}>
      <mesh castShadow receiveShadow material={creamMat}>
        <boxGeometry args={[CARD.w, CARD.t, CARD.h]} />
      </mesh>
      <mesh position={[0, CARD.t / 2 + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} material={face}>
        <planeGeometry args={[CARD.w, CARD.h]} />
      </mesh>
    </group>
  );
}

/** The most recent play: each card flies from the player's seat onto the top of the pile, face up. Only these can be called. */
function PlayedCards({ g, from, topY, picking, onCard }: { g: LieState; from: THREE.Vector3; topY: number; picking: boolean; onCard: (i: number) => void }) {
  const play = g.play;
  if (!play?.images) return null;
  const key = `${g.round}-${g.trick.plays}-${play.playerId}`;
  const n = play.images.length;
  return (
    <group key={key}>
      {play.images.map((src, i) => (
        <FlyingCard
          key={i}
          url={src}
          revealUrl={play.revealed?.index === i ? play.revealed.realImage : null}
          from={from}
          to={new THREE.Vector3(PILE_AT.x + (i - (n - 1) / 2) * SPREAD, topY + i * 0.003, PILE_AT.z + 0.08)}
          spin={Math.sin(i * 7.7 + n) * 0.08}
          delay={i * 0.09}
          picking={picking}
          fresh={g.phase === 'respond'}
          onClick={() => onCard(i)}
        />
      ))}
    </group>
  );
}

function FlyingCard({ url, revealUrl, from, to, spin, delay, picking, fresh, onClick }: {
  url: string; revealUrl: string | null; from: THREE.Vector3; to: THREE.Vector3; spin: number; delay: number;
  picking: boolean; fresh: boolean; onClick: () => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const start = useRef<number | null>(null);
  const revealStart = useRef<number | null>(null);
  const [hover, setHover] = useState(false);
  const face = useMemo(() => new THREE.MeshStandardMaterial({ map: urlTexture(url), roughness: 0.7 }), [url]);
  const real = useMemo(() => (revealUrl ? new THREE.MeshStandardMaterial({ map: urlTexture(revealUrl), roughness: 0.7 }) : null), [revealUrl]);
  const faceMesh = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const grp = ref.current;
    if (!grp) return;
    const now = clock.elapsedTime;
    if (start.current === null) start.current = now + delay;
    const t = THREE.MathUtils.clamp((now - start.current) / 0.55, 0, 1);
    const e = 1 - Math.pow(1 - t, 3);
    // thrown: an arc from the seat to the felt with a spin that settles
    grp.position.lerpVectors(from, to, e);
    grp.position.y += Math.sin(e * Math.PI) * 0.9 + (hover && t === 1 ? 0.06 : 0);
    grp.rotation.set(0, spin + (1 - e) * 2.4, 0);
    // a call lifts the card toward you and flips it to show what's really under the paint
    if (revealUrl) {
      if (revealStart.current === null) revealStart.current = now;
      const r = THREE.MathUtils.clamp((now - revealStart.current) / 1.1, 0, 1);
      grp.position.y += Math.min(1, r * 2) * 0.9;
      grp.position.z += r * 0.8;
      grp.rotation.x = Math.min(1, r * 2) * 1.0; // tip the face up toward you
      grp.rotation.z = (Math.PI / 2) * Math.sin(r * Math.PI); // edge-on halfway, where the face is swapped
      if (faceMesh.current && real && r > 0.5 && faceMesh.current.material !== real) faceMesh.current.material = real;
    }
  });

  return (
    <group
      ref={ref}
      position={from}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh castShadow receiveShadow material={creamMat}>
        <boxGeometry args={[CARD.w, CARD.t, CARD.h]} />
      </mesh>
      <mesh ref={faceMesh} position={[0, CARD.t / 2 + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} material={face}>
        <planeGeometry args={[CARD.w, CARD.h]} />
      </mesh>
      {/* A warm edge marks the newest play: the only cards that can be called. */}
      {fresh && !picking && (
        <mesh position={[0, -CARD.t / 2 - 0.0005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[CARD.w + 0.06, CARD.h + 0.06]} />
          <meshBasicMaterial color="#e8a13a" transparent opacity={0.85} />
        </mesh>
      )}
      {picking && (
        <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.66, 0.72, 4, 1, Math.PI / 4]} />
          <meshBasicMaterial color="#e8a13a" />
        </mesh>
      )}
    </group>
  );
}

// ---------- your hand: cards fanned in a clay hand, like holding them for real ----------

const HAND_CARD = { w: 0.34, h: 0.476 };
const SKINS = ['#e9b98f', '#d9a77c', '#f0caa2', '#c48b62', '#e7b48a', '#f2c9a0', '#a8714c', '#ebbd94'];

function HandFan({ cards, seat, selectable, selected, onToggle, target }: {
  cards: Card[]; seat: number; selectable: boolean; selected: number[]; onToggle: (id: number) => void; target: LieState['target'] | null;
}) {
  const { size, gl } = useThree();
  const portrait = size.width / size.height < 1;
  const skin = useSkin(SKINS[seat % SKINS.length]);
  // Where the hand sits in front of your eyes (camera space: -z is ahead).
  const pivot = portrait ? new THREE.Vector3(0, -1.42, -1.45) : new THREE.Vector3(0.3, -1.24, -1.6);
  const radius = portrait ? 0.86 : 0.78;
  const n = cards.length;
  // Spread the fan, but never so tight that a card is hard to tap; past that, drag to scroll the fan.
  const minStep = portrait ? 0.12 : 0.085;
  const step = n > 1 ? Math.max(minStep, Math.min(0.15, 1.1 / (n - 1))) : 0;
  const span = step * Math.max(0, n - 1);
  const maxAngle = portrait ? 0.5 : 0.7; // how far round the fan you can see
  const scrollMax = Math.max(0, span / 2 - maxAngle + step);
  const [scroll, setScroll] = useState(0);
  const drag = useRef<{ x: number; s: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);

  useEffect(() => {
    setScroll((s) => THREE.MathUtils.clamp(s, -scrollMax, scrollMax));
  }, [scrollMax]);

  useEffect(() => {
    const el = gl.domElement;
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 8) d.moved = true;
      if (d.moved) setScroll(THREE.MathUtils.clamp(d.s - dx * (2.2 / size.width), -scrollMax, scrollMax));
    };
    const up = () => {
      if (drag.current?.moved) {
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false), 60);
      }
      drag.current = null;
    };
    el.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      el.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [gl, scrollMax, size.width]);

  const isTarget = (c: Card) => !!target && c.rank === target.rank && (!target.suit || c.suit === target.suit);

  return (
    <group position={pivot} rotation={[0.28, 0, 0]}>
      {cards.map((c, i) => {
        const angle = (i - (n - 1) / 2) * step - scroll;
        if (Math.abs(angle) > maxAngle + step * 0.5) return null;
        return (
          <HandCard
            key={c.id}
            card={c}
            angle={angle}
            radius={radius}
            z={i * 0.004}
            selected={selected.includes(c.id)}
            match={selectable && isTarget(c)}
            selectable={selectable}
            onDown={(x) => (drag.current = { x, s: scroll, moved: false })}
            onTap={() => {
              if (!justDragged.current && selectable) onToggle(c.id);
            }}
          />
        );
      })}
      {/* the clay hand holding them: a palm behind, a thumb pressing on the front */}
      {n > 0 && (
        <>
          <mesh position={[0.02, 0.1, -0.06]} material={skin} scale={[1.1, 0.95, 0.55]}>
            <sphereGeometry args={[0.25, 22, 16]} />
          </mesh>
          <mesh position={[0.08, 0.34, n * 0.004 + 0.05]} rotation={[0, 0, -0.55]} material={skin}>
            <capsuleGeometry args={[0.07, 0.24, 8, 14]} />
          </mesh>
          <mesh position={[0.17, 0.44, n * 0.004 + 0.07]} material={skin} scale={[1, 0.8, 0.5]}>
            <sphereGeometry args={[0.06, 12, 10]} />
          </mesh>
          <mesh position={[0.06, -0.28, -0.08]} rotation={[0.2, 0, 0.1]} material={skin}>
            <capsuleGeometry args={[0.14, 0.36, 8, 14]} />
          </mesh>
        </>
      )}
    </group>
  );
}

function HandCard({ card, angle, radius, z, selected, match, selectable, onDown, onTap }: {
  card: Card; angle: number; radius: number; z: number; selected: boolean; match: boolean; selectable: boolean;
  onDown: (x: number) => void; onTap: () => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  // Unlit, so the cards in your hand read clearly whatever the lamp is doing.
  const face = useMemo(() => new THREE.MeshBasicMaterial({ map: urlTexture(cardImageUrl(card)), color: '#ece4d4' }), [card]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const out = radius + (selected ? 0.13 : hover && selectable ? 0.04 : 0);
    g.position.x = THREE.MathUtils.damp(g.position.x, Math.sin(angle) * out, 14, dt);
    g.position.y = THREE.MathUtils.damp(g.position.y, Math.cos(angle) * out, 14, dt);
    g.position.z = z + (selected ? 0.05 : 0);
    g.rotation.z = THREE.MathUtils.damp(g.rotation.z, -angle, 14, dt);
  });
  return (
    <group
      ref={ref}
      onPointerDown={(e) => {
        e.stopPropagation();
        onDown(e.clientX);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        if (selectable) document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh material={face}>
        <planeGeometry args={[HAND_CARD.w, HAND_CARD.h]} />
      </mesh>
      <mesh position={[0, 0, -0.002]} material={edgeMat}>
        <planeGeometry args={[HAND_CARD.w + 0.006, HAND_CARD.h + 0.006]} />
      </mesh>
      {(selected || match) && (
        <mesh position={[0, 0, -0.003]}>
          <planeGeometry args={[HAND_CARD.w + 0.04, HAND_CARD.h + 0.04]} />
          <meshBasicMaterial color={selected ? '#f6d77a' : '#e8a13a'} transparent opacity={selected ? 1 : 0.45} />
        </mesh>
      )}
    </group>
  );
}
