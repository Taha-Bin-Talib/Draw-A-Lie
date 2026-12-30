// Shared pieces of the 3D card room: the canvas, the first-person camera, the room, lamp and table.
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { clayBump, feltTexture, woodTexture } from './textures.ts';

export const R = 3; // table radius
export const SEAT_R = 3.9;

/** Seat k places from you (0 = you, where the camera sits); the next player in turn sits on your left. */
export function seatPos(k: number, n: number, r = SEAT_R): [number, number, number] {
  const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
  return [r * Math.cos(a), 0, r * Math.sin(a)];
}

/** Your eyes: sitting at your place at the table, looking across it. */
export function povCamera(portrait: boolean) {
  return portrait
    ? { pos: new THREE.Vector3(0, 4.0, 7.6), look: new THREE.Vector3(0, -0.2, -0.8), fov: 76 }
    : { pos: new THREE.Vector3(0, 2.5, 5.0), look: new THREE.Vector3(0, 0.15, -1.0), fov: 54 };
}

function CameraRig() {
  const { camera, size } = useThree();
  const portrait = size.width / size.height < 1;
  const look = useRef(new THREE.Vector3(0, 0, -1));
  useFrame(({ clock }, dt) => {
    const c = povCamera(portrait);
    // a gentle breathing sway, so it feels like you're sitting there
    const sway = new THREE.Vector3(Math.sin(clock.elapsedTime * 0.5) * 0.03, Math.sin(clock.elapsedTime * 0.8) * 0.02, 0);
    camera.position.lerp(c.pos.clone().add(sway), 1 - Math.exp(-dt * 3));
    look.current.lerp(c.look, 1 - Math.exp(-dt * 3));
    const cam = camera as THREE.PerspectiveCamera;
    if (Math.abs(cam.fov - c.fov) > 0.01) {
      cam.fov = THREE.MathUtils.damp(cam.fov, c.fov, 4, dt);
      cam.updateProjectionMatrix();
    }
    camera.lookAt(look.current);
  });
  return null;
}

/** A group that rides along with the camera: things held in your hands. */
export function InHands({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  useFrame(() => {
    if (!ref.current) return;
    ref.current.position.copy(camera.position);
    ref.current.quaternion.copy(camera.quaternion);
  });
  return <group ref={ref}>{children}</group>;
}

export function RoomCanvas({ children }: { children: ReactNode }) {
  const small = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 700;
  // Start sharp; if the device struggles, drop resolution and shadows to keep the game smooth.
  const [dpr, setDpr] = useState(small ? 1.5 : 2);
  const [shadows, setShadows] = useState(!small);
  return (
    <Canvas
      className="table3d-canvas"
      shadows={shadows}
      dpr={dpr}
      camera={{ position: [0, 2.5, 5], fov: 54, near: 0.05, far: 60 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <PerformanceMonitor onDecline={() => { setDpr(1); setShadows(false); }} flipflops={2} onFallback={() => setDpr(0.85)}>
        <CameraRig />
        <color attach="background" args={['#1a110e']} />
        <fog attach="fog" args={['#1a110e', 11, 24]} />
        <Room />
        <Lamp />
        <TableModel />
        {children}
      </PerformanceMonitor>
    </Canvas>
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
      <ambientLight intensity={0.2} color="#ffcfa0" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.9, 0]} receiveShadow>
        <circleGeometry args={[22, 48]} />
        <meshStandardMaterial map={wood} roughness={0.9} />
      </mesh>
      <mesh position={[0, 3, 0]}>
        <cylinderGeometry args={[16, 16, 14, 40, 1, true]} />
        <meshStandardMaterial color="#3b281f" side={THREE.BackSide} roughness={1} />
      </mesh>
      {/* a few shelves and jars in the gloom behind the far side, for depth */}
      {[-5, -2.4, 2.4, 5].map((x, i) => (
        <group key={x} position={[x, 0.4 + (i % 2) * 0.5, -9.5]}>
          <mesh castShadow>
            <boxGeometry args={[2.2, 0.12, 0.7]} />
            <meshStandardMaterial color="#4a3022" roughness={0.9} />
          </mesh>
          <mesh position={[-0.5, 0.35, 0]}>
            <cylinderGeometry args={[0.22, 0.22, 0.6, 14]} />
            <meshStandardMaterial color="#c9c0a8" roughness={0.7} />
          </mesh>
          <mesh position={[0.4, 0.28, 0]}>
            <cylinderGeometry args={[0.18, 0.2, 0.45, 14]} />
            <meshStandardMaterial color="#7a8a6a" roughness={0.7} />
          </mesh>
        </group>
      ))}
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
        angle={0.78}
        penumbra={0.65}
        intensity={62}
        distance={18}
        decay={1.6}
        color="#ffe2b8"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
      />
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
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <cylinderGeometry args={[R, R, 0.08, 72]} />
        <meshStandardMaterial map={felt} roughness={1} />
      </mesh>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[R * 0.84, R * 0.855, 96]} />
        <meshStandardMaterial color="#d59a8f" roughness={1} transparent opacity={0.6} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[R + 0.05, 0.17, 18, 96]} />
        <meshStandardMaterial map={rimWood} color="#9a6a50" roughness={0.6} bumpMap={clayBump()} bumpScale={0.3} />
      </mesh>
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

/** Your clay hand material. */
export function useSkin(color = '#e9b98f') {
  return useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.8, bumpMap: clayBump(), bumpScale: 0.6 }), [color]);
}
