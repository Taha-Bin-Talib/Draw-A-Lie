// A clay person sitting at the table, built from simple shapes and animated in code.
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { lookFor, type Mood } from '../components/clay.tsx';
import { cardBackTexture, clayBump } from './textures.ts';

interface Props {
  seat: number;
  name: string;
  isMe: boolean;
  cards: number;
  stars: number;
  mood: Mood;
  /** 'to play', 'painting', 'deciding' … shown as a badge when it's their turn. */
  turn: string | null;
  away: boolean;
  /** Where this person sits, and the point they should look at. */
  position: [number, number, number];
  lookAt: THREE.Vector3;
  /** Impostor mode: the drawing they hold up instead of cards. */
  board?: THREE.Texture | null;
  /** Extra label under the name, like 'voted' or 'impostor'. */
  badge?: string | null;
  /** Ringed: e.g. the person you voted for. */
  marked?: boolean;
  onClick?: () => void;
}

function useClay(color: string) {
  return useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, bumpMap: clayBump(), bumpScale: 0.6 }),
    [color],
  );
}

const ink = new THREE.MeshStandardMaterial({ color: '#1e1512', roughness: 0.5 });
const eyeWhite = new THREE.MeshStandardMaterial({ color: '#fbf7ef', roughness: 0.25 });

export function Person3D({ seat, name, isMe, cards, stars, mood, turn, away, position, lookAt, board, badge, marked, onClick }: Props) {
  const look = lookFor(seat);
  const skin = useClay(look.skin);
  const sweater = useClay(look.sweater);
  const sweaterDark = useClay(look.sweaterDark);
  const hair = useClay(look.hair);
  const backMat = useMemo(() => new THREE.MeshStandardMaterial({ map: cardBackTexture(), roughness: 0.7 }), []);

  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const pupils = useRef<THREE.Group>(null);
  const moodStart = useRef({ mood, t: 0 });
  const phase = useMemo(() => seat * 1.7, [seat]);

  // Face the table centre.
  const facing = useMemo(() => Math.atan2(-position[0], -position[2]), [position]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (moodStart.current.mood !== mood) moodStart.current = { mood, t };
    const since = t - moodStart.current.t;
    if (body.current) {
      // breathing, and a lean in when it's their turn
      body.current.scale.y = 1 + Math.sin(t * 1.6 + phase) * 0.015;
      const lean = turn ? 0.16 : 0.04;
      body.current.rotation.x = THREE.MathUtils.damp(body.current.rotation.x, lean, 4, dt);
    }
    if (head.current && root.current) {
      // turn the head toward whatever matters right now
      const local = root.current.worldToLocal(lookAt.clone());
      const yaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -1.0, 1.0);
      head.current.rotation.y = THREE.MathUtils.damp(head.current.rotation.y, yaw + Math.sin(t * 0.7 + phase) * 0.06, 3, dt);
      head.current.rotation.z = Math.sin(t * 0.9 + phase) * 0.03;
      // reactions
      let hop = 0;
      if (mood === 'shock') hop = Math.max(0, Math.sin(since * 12)) * Math.exp(-since * 2.5) * 0.25;
      if (mood === 'happy') hop = Math.abs(Math.sin(since * 7)) * Math.exp(-since * 1.2) * 0.12;
      head.current.position.y = 1.02 + hop;
    }
    if (pupils.current) {
      const target = mood === 'sly' ? 0.035 : 0;
      pupils.current.position.x = THREE.MathUtils.damp(pupils.current.position.x, target, 6, dt);
      const s = mood === 'shock' ? 0.7 : 1;
      pupils.current.scale.setScalar(THREE.MathUtils.damp(pupils.current.scale.x, s, 8, dt));
    }
  });

  const fan = Math.min(5, Math.max(1, Math.ceil(cards / 4)));

  return (
    <group
      ref={root}
      position={position}
      rotation={[0, facing, 0]}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
      onPointerOver={onClick ? () => (document.body.style.cursor = 'pointer') : undefined}
      onPointerOut={onClick ? () => (document.body.style.cursor = '') : undefined}
    >
      <group ref={body}>
        {/* chair back */}
        <mesh position={[0, 0.05, -0.55]} castShadow>
          <boxGeometry args={[1.1, 1.6, 0.12]} />
          <meshStandardMaterial color="#3d2519" roughness={0.8} />
        </mesh>
        {/* torso: a chunky sweater */}
        <mesh position={[0, 0.15, 0]} castShadow material={sweater}>
          <capsuleGeometry args={[0.46, 0.55, 8, 18]} />
        </mesh>
        <mesh position={[0, 0.62, 0.05]} rotation={[Math.PI / 2, 0, 0]} material={sweaterDark}>
          <torusGeometry args={[0.2, 0.07, 10, 20]} />
        </mesh>
        {/* arms reaching to the table edge */}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh position={[side * 0.46, 0.28, 0.32]} rotation={[1.15, 0, side * -0.35]} castShadow material={sweater}>
              <capsuleGeometry args={[0.13, 0.5, 6, 12]} />
            </mesh>
            <mesh position={[side * 0.34, 0.05, 0.72]} castShadow material={skin} scale={[1, 0.7, 1.15]}>
              <sphereGeometry args={[0.14, 16, 12]} />
            </mesh>
          </group>
        ))}
        {/* a fan of cards held in the left hand, backs out */}
        {board && (
          <group position={[0, 0.72, 0.86]} rotation={[-0.28, 0, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.0, 1.36, 0.04]} />
              <meshStandardMaterial color="#8a5a3a" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0, 0.022]}>
              <planeGeometry args={[0.9, 1.26]} />
              <meshStandardMaterial map={board} roughness={0.9} />
            </mesh>
          </group>
        )}
        {!board && cards > 0 && (
          <group position={[-0.3, 0.3, 0.78]} rotation={[-0.9, 0.2, 0]}>
            {Array.from({ length: fan }, (_, i) => (
              <mesh key={i} position={[0, 0.12, i * 0.004]} rotation={[0, 0, (i - (fan - 1) / 2) * 0.22]} material={backMat} castShadow>
                <boxGeometry args={[0.26, 0.36, 0.004]} />
              </mesh>
            ))}
          </group>
        )}
        {/* head */}
        <group ref={head} position={[0, 1.02, 0.02]}>
          <mesh castShadow material={skin} scale={[1, 1.1, 0.96]}>
            <sphereGeometry args={[0.4, 28, 22]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.39, -0.02, 0]} material={skin} scale={[0.5, 1, 0.8]}>
              <sphereGeometry args={[0.12, 12, 10]} />
            </mesh>
          ))}
          {/* lumpy nose */}
          <mesh position={[0, -0.04, 0.4]} material={skin} scale={[1, 1.1, 1]}>
            <sphereGeometry args={[0.1, 14, 12]} />
          </mesh>
          {/* googly eyes */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.15, 0.08, 0.33]} material={eyeWhite} scale={mood === 'shock' ? 1.18 : 1}>
              <sphereGeometry args={[0.1, 16, 12]} />
            </mesh>
          ))}
          <group ref={pupils}>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * 0.15, 0.08, 0.425]} material={ink}>
                <sphereGeometry args={[0.042, 12, 10]} />
              </mesh>
            ))}
          </group>
          {/* brows */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.15, 0.22, 0.34]} rotation={[0, 0, mood === 'sly' ? side * 0.35 : mood === 'shock' ? side * -0.2 : 0]} material={look.style === 'bald' || look.style === 'cap' ? ink : hair}>
              <capsuleGeometry args={[0.022, 0.1, 4, 8]} />
            </mesh>
          ))}
          <Mouth mood={mood} />
          <Hair style={look.style} hair={hair} cap={sweaterDark} />
        </group>
      </group>
      <Html position={[0, board ? 2.0 : 1.78, 0]} center distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div className={`tag3d ${turn ? 'active' : ''} ${away ? 'away' : ''} ${isMe ? 'me' : ''} ${marked ? 'marked' : ''}`}>
          {turn && <span className="seat-turn">{turn}</span>}
          <b>{name}</b>
          {board === undefined ? (
            <span className="seat-meta">
              <span className="mini-back" /> {cards}
              {stars > 0 && <span className="stars">{'★'.repeat(stars)}</span>}
            </span>
          ) : (
            badge && <span className="seat-meta">{badge}</span>
          )}
        </div>
      </Html>
    </group>
  );
}

function Mouth({ mood }: { mood: Mood }) {
  if (mood === 'shock')
    return (
      <mesh position={[0, -0.2, 0.36]} material={ink} scale={[0.8, 1, 0.5]}>
        <sphereGeometry args={[0.06, 12, 10]} />
      </mesh>
    );
  if (mood === 'happy' || mood === 'sly')
    return (
      <mesh position={[mood === 'sly' ? 0.03 : 0, -0.2, 0.35]} rotation={[0.25, 0, Math.PI + (mood === 'sly' ? 0.25 : 0)]} material={ink}>
        <torusGeometry args={[0.09, 0.018, 6, 16, Math.PI]} />
      </mesh>
    );
  return (
    <mesh position={[0, -0.21, 0.36]} rotation={[0, 0, Math.PI / 2]} material={ink}>
      <capsuleGeometry args={[0.016, 0.1, 4, 8]} />
    </mesh>
  );
}

function Hair({ style, hair, cap }: { style: string; hair: THREE.Material; cap: THREE.Material }) {
  const dome = (
    <mesh position={[0, 0.06, -0.02]} material={hair} scale={[1.04, 1.06, 1.02]}>
      <sphereGeometry args={[0.41, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2.4]} />
    </mesh>
  );
  switch (style) {
    case 'short':
      return dome;
    case 'beard':
      return (
        <>
          {dome}
          <mesh position={[0, -0.18, 0.12]} material={hair} scale={[1, 0.8, 0.9]}>
            <sphereGeometry args={[0.36, 20, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          </mesh>
        </>
      );
    case 'bun':
      return (
        <>
          {dome}
          <mesh position={[0, 0.48, -0.12]} material={hair}>
            <sphereGeometry args={[0.15, 16, 12]} />
          </mesh>
        </>
      );
    case 'curly':
      return (
        <>
          {Array.from({ length: 11 }, (_, i) => {
            const a = (i / 11) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.3, 0.3 + Math.sin(i * 1.7) * 0.04, Math.sin(a) * 0.28 - 0.04]} material={hair}>
                <sphereGeometry args={[0.13, 12, 10]} />
              </mesh>
            );
          })}
          <mesh position={[0, 0.36, -0.04]} material={hair}>
            <sphereGeometry args={[0.2, 14, 12]} />
          </mesh>
        </>
      );
    case 'mop':
      return (
        <>
          <mesh position={[0, 0.1, -0.02]} material={hair} scale={[1.12, 1.05, 1.1]}>
            <sphereGeometry args={[0.41, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2.1]} />
          </mesh>
          {[-0.2, -0.07, 0.07, 0.2].map((x) => (
            <mesh key={x} position={[x, 0.2, 0.36]} material={hair} scale={[1, 1.4, 0.7]}>
              <sphereGeometry args={[0.08, 10, 8]} />
            </mesh>
          ))}
        </>
      );
    case 'bob':
      return (
        <>
          {dome}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.37, -0.08, -0.04]} material={hair} scale={[0.5, 1.4, 0.9]}>
              <sphereGeometry args={[0.2, 14, 12]} />
            </mesh>
          ))}
        </>
      );
    case 'cap':
      return (
        <>
          <mesh position={[0, 0.14, 0]} material={cap} scale={[1.05, 0.9, 1.05]}>
            <sphereGeometry args={[0.41, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2.2]} />
          </mesh>
          <mesh position={[0, 0.2, 0.42]} rotation={[0.25, 0, 0]} material={cap}>
            <boxGeometry args={[0.42, 0.03, 0.26]} />
          </mesh>
        </>
      );
    default:
      return null;
  }
}
