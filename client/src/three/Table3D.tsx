// The 3D card room: a round felt table under a hanging lamp, clay people in their chairs,
// and real cards that fly onto the table and flip over when someone calls Bluff.
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { LieState, PublicPlayer } from '../../../shared/types.ts';
import type { Mood } from '../components/clay.tsx';
import { Person3D } from './Person3D.tsx';
import { CARD_CREAM, clayBump, feltTexture, urlTexture, woodTexture } from './textures.ts';

const R = 3; // table radius
const SEAT_R = 3.9;
const CARD = { w: 0.86, h: 1.2, t: 0.01 };

export interface Table3DProps {
  players: PublicPlayer[];
  me: string;
  g: LieState;
  moodOf: (id: string) => Mood;
  turnLabel: (id: string) => string | null;
  picking: boolean;
  onCard: (i: number) => void;
}

/** Seat k places from you (0 = you, at the camera side); the next player in turn sits on your left. */
function seatPos(k: number, n: number, r = SEAT_R): [number, number, number] {
  const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
  return [r * Math.cos(a), 0, r * Math.sin(a)];
}

export default function Table3D(props: Table3DProps) {
  const small = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 700;
  // Start sharp; if the device struggles, drop resolution and shadows to keep the game smooth.
  const [dpr, setDpr] = useState(small ? 1.5 : 2);
  const [shadows, setShadows] = useState(!small);
  return (
    <Canvas
      className="table3d-canvas"
      shadows={shadows}
      dpr={dpr}
      camera={{ position: [0, 4.6, 6.6], fov: 42, near: 0.1, far: 60 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <PerformanceMonitor onDecline={() => { setDpr(1); setShadows(false); }} flipflops={2} onFallback={() => setDpr(0.85)}>
        <Scene {...props} />
      </PerformanceMonitor>
    </Canvas>
  );
}

function CameraRig() {
  const { camera, size } = useThree();
  const portrait = size.width / size.height < 1;
  useFrame((_, dt) => {
    // On a phone held upright, step back and look down more so the whole table and everyone fits.
    const pos = portrait ? new THREE.Vector3(0, 6.9, 7.9) : new THREE.Vector3(0, 4.6, 6.4);
    camera.position.lerp(pos, 1 - Math.exp(-dt * 3));
    (camera as THREE.PerspectiveCamera).fov = portrait ? 50 : 42;
    camera.updateProjectionMatrix();
    camera.lookAt(0, portrait ? 0 : 0.25, portrait ? -0.3 : 0.3);
  });
  return null;
}

function Scene({ players, me, g, moodOf, turnLabel, picking, onCard }: Table3DProps) {
  const n = players.length;
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  const seatOf = (id: string) => {
    const i = players.findIndex((p) => p.id === id);
    return seatPos((i - myIdx + n) % n, n);
  };
  const activePos = useMemo(() => new THREE.Vector3(...seatOf(g.activeId)).setY(1.1), [g.activeId, n, myIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  const center = useMemo(() => new THREE.Vector3(0, 0, 0.3), []);

  return (
    <>
      <CameraRig />
      <color attach="background" args={['#1a110e']} />
      <fog attach="fog" args={['#1a110e', 11, 24]} />
      <Room />
      <Lamp />
      <TableModel />
      <Pile count={g.pileCount} />
      <PlayedCards g={g} from={g.play ? new THREE.Vector3(...seatOf(g.play.playerId)).setY(1) : center} picking={picking} onCard={onCard} />
      {players.map((p) => {
        if (p.id === me) return null; // you are the camera
        const pos = seatOf(p.id);
        const lookAt = p.id === g.activeId ? center : activePos;
        return (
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
            position={pos}
            lookAt={lookAt}
          />
        );
      })}
      <MyHands cards={g.handCounts[me] ?? 0} />
    </>
  );
}

function Room() {
  const wood = useMemo(() => {
    const t = woodTexture().clone();
    t.repeat.set(6, 6);
    t.needsUpdate = true;
    return t;
  }, []);
  return (
    <>
      <hemisphereLight args={['#ffd9b0', '#2a1610', 0.45]} />
      <ambientLight intensity={0.18} color="#ffcfa0" />
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.9, 0]} receiveShadow>
        <circleGeometry args={[22, 48]} />
        <meshStandardMaterial map={wood} roughness={0.9} />
      </mesh>
      {/* far walls, dim and warm */}
      <mesh position={[0, 3, 0]}>
        <cylinderGeometry args={[16, 16, 14, 40, 1, true]} />
        <meshStandardMaterial color="#3b281f" side={THREE.BackSide} roughness={1} />
      </mesh>
    </>
  );
}

function Lamp() {
  const light = useRef<THREE.SpotLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    if (light.current) light.current.target = target;
  }, [target]);
  return (
    <group>
      <primitive object={target} position={[0, 0, 0]} />
      <spotLight
        ref={light}
        position={[0, 6.2, 0]}
        angle={0.72}
        penumbra={0.65}
        intensity={62}
        distance={18}
        decay={1.6}
        color="#ffe2b8"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
      />
      {/* the shade and cord */}
      <mesh position={[0, 9.5, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 6, 6]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh position={[0, 6.6, 0]}>
        <coneGeometry args={[1.1, 0.9, 32, 1, true]} />
        <meshStandardMaterial color="#2f4a3a" side={THREE.DoubleSide} roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 6.35, 0]}>
        <sphereGeometry args={[0.22, 16, 12]} />
        <meshStandardMaterial color="#fff3d6" emissive="#ffd9a0" emissiveIntensity={3} />
      </mesh>
    </group>
  );
}

function TableModel() {
  const felt = feltTexture();
  const rimWood = useMemo(() => {
    const t = woodTexture().clone();
    t.repeat.set(8, 1);
    t.needsUpdate = true;
    return t;
  }, []);
  return (
    <group>
      {/* felt top */}
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <cylinderGeometry args={[R, R, 0.08, 72]} />
        <meshStandardMaterial map={felt} roughness={1} />
      </mesh>
      {/* painted pale ring */}
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[R * 0.84, R * 0.855, 96]} />
        <meshStandardMaterial color="#d59a8f" roughness={1} transparent opacity={0.6} />
      </mesh>
      {/* padded wooden rim */}
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[R + 0.05, 0.17, 18, 96]} />
        <meshStandardMaterial map={rimWood} color="#9a6a50" roughness={0.6} bumpMap={clayBump()} bumpScale={0.3} />
      </mesh>
      {/* apron and pedestal */}
      <mesh position={[0, -0.32, 0]} castShadow>
        <cylinderGeometry args={[R - 0.1, R - 0.35, 0.5, 64]} />
        <meshStandardMaterial map={rimWood} color="#6a4430" roughness={0.8} />
      </mesh>
      <mesh position={[0, -1.15, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.5, 1.5, 24]} />
        <meshStandardMaterial color="#3d2519" roughness={0.8} />
      </mesh>
      <mesh position={[0, -1.85, 0]} receiveShadow>
        <cylinderGeometry args={[1.3, 1.4, 0.12, 32]} />
        <meshStandardMaterial color="#3d2519" roughness={0.8} />
      </mesh>
    </group>
  );
}

const creamMat = new THREE.MeshStandardMaterial({ color: CARD_CREAM, roughness: 0.75 });

/** The face-up pile, a loose stack behind the latest play. */
function Pile({ count }: { count: number }) {
  const layers = Math.min(24, Math.ceil(count / 2));
  const rots = useMemo(() => Array.from({ length: 24 }, (_, i) => Math.sin(i * 12.9898) * 0.5), []);
  return (
    <group position={[0, 0.005, -1.45]}>
      {Array.from({ length: layers }, (_, i) => (
        <mesh key={i} position={[Math.sin(i * 3.1) * 0.05, i * 0.012, Math.cos(i * 2.3) * 0.05]} rotation={[0, rots[i], 0]} material={creamMat} castShadow receiveShadow>
          <boxGeometry args={[CARD.w, CARD.t, CARD.h]} />
        </mesh>
      ))}
    </group>
  );
}

/** The most recent play: each card flies from the player's seat and lands flat, face up. */
function PlayedCards({ g, from, picking, onCard }: { g: LieState; from: THREE.Vector3; picking: boolean; onCard: (i: number) => void }) {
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
          painted={!!play.revealed?.painted && play.revealed.index === i}
          from={from}
          to={new THREE.Vector3((i - (n - 1) / 2) * (CARD.w + 0.18), 0.014 + i * 0.002, 0.55)}
          spin={Math.sin(i * 7.7 + n) * 0.12}
          delay={i * 0.09}
          picking={picking}
          onClick={() => onCard(i)}
        />
      ))}
    </group>
  );
}

function FlyingCard({ url, revealUrl, painted, from, to, spin, delay, picking, onClick }: {
  url: string; revealUrl: string | null; painted: boolean; from: THREE.Vector3; to: THREE.Vector3; spin: number; delay: number;
  picking: boolean; onClick: () => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const start = useRef<number | null>(null);
  const revealStart = useRef<number | null>(null);
  const [hover, setHover] = useState(false);
  const face = useMemo(() => new THREE.MeshStandardMaterial({ map: urlTexture(url), roughness: 0.7 }), [url]);
  const real = useMemo(() => (revealUrl ? new THREE.MeshStandardMaterial({ map: urlTexture(revealUrl), roughness: 0.7 }) : null), [revealUrl]);
  const faceMesh = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const now = clock.elapsedTime;
    if (start.current === null) start.current = now + delay;
    const t = THREE.MathUtils.clamp((now - start.current) / 0.55, 0, 1);
    const e = 1 - Math.pow(1 - t, 3);
    // throw: an arc from the seat to the table with a spin that settles
    g.position.lerpVectors(from, to, e);
    g.position.y += Math.sin(e * Math.PI) * 0.9 + (hover && t === 1 ? 0.06 : 0);
    g.rotation.set(0, spin + (1 - e) * 2.4, 0);
    // a call lifts the card toward you and flips it to show what's really under the paint
    if (revealUrl) {
      if (revealStart.current === null) revealStart.current = now;
      const r = THREE.MathUtils.clamp((now - revealStart.current) / 1.1, 0, 1);
      const lift = Math.sin(Math.min(r, 0.5) * Math.PI) * 0.8 + (r > 0.5 ? 0.8 - (r - 0.5) * 1.2 : 0);
      g.position.y += Math.max(0, lift);
      g.position.z += r * 0.6;
      g.rotation.x = Math.min(1, r * 2) * 1.05; // tip the face up toward you
      g.rotation.z = (Math.PI / 2) * Math.sin(r * Math.PI); // edge-on halfway, where the face is swapped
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
      {picking && (
        <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.5, 0.56, 4, 1, Math.PI / 4]} />
          <meshBasicMaterial color="#e8a13a" />
        </mesh>
      )}
    </group>
  );
}

/** Your own clay hands resting on the rim at the bottom of the view. */
function MyHands({ cards }: { cards: number }) {
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e9b98f', roughness: 0.8, bumpMap: clayBump(), bumpScale: 0.6 }), []);
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (g.current) g.current.position.y = 0.12 + Math.sin(clock.elapsedTime * 1.4) * 0.01;
  });
  if (cards === 0) return null;
  return (
    <group ref={g} position={[0, 0.12, R + 0.35]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 1.1, 0, -0.05]} material={skin} scale={[1.1, 0.55, 1.3]} castShadow>
          <sphereGeometry args={[0.16, 16, 12]} />
        </mesh>
      ))}
    </group>
  );
}
