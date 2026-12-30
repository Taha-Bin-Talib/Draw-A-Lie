// Who's the Impostor? in 3D: everyone around the table holds up a sketch board with their drawing,
// updating live as they draw. Your own board is in your hands at the bottom of the view.
import { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { CARD_H, CARD_W, type ImpostorState, type PublicPlayer, type Stroke } from '../../../shared/types.ts';
import type { Mood } from '../components/clay.tsx';
import { drawStrokes } from '../components/PaintCanvas.tsx';
import { Person3D } from './Person3D.tsx';
import { InHands, RoomCanvas, seatPos, useSkin } from './scene.tsx';

export interface Impostor3DProps {
  players: PublicPlayer[];
  me: string;
  g: ImpostorState;
  live: { playerId: string; stroke: Stroke } | null;
  canVote: (id: string) => boolean;
  onVote: (id: string) => void;
}

export default function Impostor3D(props: Impostor3DProps) {
  return (
    <RoomCanvas>
      <Scene {...props} />
    </RoomCanvas>
  );
}

/** A texture of a player's drawing, redrawn whenever a stroke lands (or is being drawn live). */
function useBoard(strokes: Stroke[], live: Stroke | null) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = CARD_W * 2;
    c.height = CARD_H * 2;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { canvas: c, texture: t };
  }, []);
  useEffect(() => {
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    drawStrokes(ctx, strokes);
    if (live) drawStrokes(ctx, [live]);
    texture.needsUpdate = true;
  }, [canvas, texture, strokes, strokes.length, live]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Scene({ players, me, g, live, canVote, onVote }: Impostor3DProps) {
  const n = players.length;
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  const seatOf = (id: string) => seatPos((players.findIndex((p) => p.id === id) - myIdx + n) % n, n);
  const center = useMemo(() => new THREE.Vector3(0, 0.6, 0), []);
  const focus = useMemo(() => {
    if (g.drawerId && g.drawerId !== me) return new THREE.Vector3(...seatOf(g.drawerId)).setY(1.2);
    if (g.guessBy && g.guessBy !== me) return new THREE.Vector3(...seatOf(g.guessBy)).setY(1.2);
    return new THREE.Vector3(0, 1.2, 4.6); // look at you
  }, [g.drawerId, g.guessBy, n, myIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const moodOf = (id: string): Mood => {
    if (g.impostorIds?.includes(id)) return g.winner === 'impostors' ? 'happy' : 'shock';
    if (g.phase === 'voteResult' && g.lastVote?.targetId === id) return 'shock';
    if (g.phase === 'draw' && g.drawerId === id) return 'sly';
    if (g.winner === 'innocents' && !g.impostorIds?.includes(id)) return 'happy';
    return 'neutral';
  };
  const badgeOf = (id: string) => {
    if (g.impostorIds?.includes(id)) return 'impostor';
    if (g.out.includes(id)) return 'caught';
    if (g.phase === 'voteResult' && g.lastVote?.tally[id]) return `${g.lastVote.tally[id]} vote${g.lastVote.tally[id] > 1 ? 's' : ''}`;
    if (g.phase === 'discuss' && g.voted.includes(id)) return 'voted';
    return null;
  };

  return (
    <>
      {players.map((p) =>
        p.id === me ? null : (
          <BoardHolder
            key={p.id}
            p={p}
            strokes={g.canvases[p.id] ?? []}
            live={live && live.playerId === p.id && g.drawerId === p.id ? live.stroke : null}
            position={seatOf(p.id)}
            lookAt={g.drawerId === p.id ? center : focus}
            mood={moodOf(p.id)}
            turn={g.phase === 'draw' && g.drawerId === p.id ? 'drawing' : g.phase === 'guess' && g.guessBy === p.id ? 'guessing' : null}
            badge={badgeOf(p.id)}
            marked={g.you.votedFor === p.id && g.phase === 'discuss'}
            onClick={canVote(p.id) ? () => onVote(p.id) : undefined}
          />
        ),
      )}
      <InHands>
        <MyBoard strokes={g.canvases[me] ?? []} seat={players[myIdx]?.seat ?? 0} />
      </InHands>
    </>
  );
}

function BoardHolder({ p, strokes, live, ...rest }: {
  p: PublicPlayer; strokes: Stroke[]; live: Stroke | null; position: [number, number, number]; lookAt: THREE.Vector3; mood: Mood;
  turn: string | null; badge: string | null; marked: boolean; onClick?: () => void;
}) {
  const board = useBoard(strokes, live);
  return <Person3D seat={p.seat} name={p.name} isMe={false} cards={0} stars={0} away={!p.connected} board={board} {...rest} />;
}

/** Your own sketch board, held low in front of you. */
function MyBoard({ strokes, seat }: { strokes: Stroke[]; seat: number }) {
  const board = useBoard(strokes, null);
  const skin = useSkin(['#e9b98f', '#d9a77c', '#f0caa2', '#c48b62', '#e7b48a', '#f2c9a0', '#a8714c', '#ebbd94'][seat % 8]);
  const ref = useRef<THREE.Group>(null);
  return (
    <group ref={ref} position={[0.55, -0.95, -1.7]} rotation={[-0.35, -0.25, 0.08]}>
      <mesh>
        <boxGeometry args={[0.62, 0.84, 0.03]} />
        <meshStandardMaterial color="#8a5a3a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.017]}>
        <planeGeometry args={[0.56, 0.78]} />
        <meshStandardMaterial map={board} roughness={0.9} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.31, -0.18, 0.03]} material={skin} scale={[0.7, 1, 0.6]}>
          <sphereGeometry args={[0.09, 14, 12]} />
        </mesh>
      ))}
    </group>
  );
}
