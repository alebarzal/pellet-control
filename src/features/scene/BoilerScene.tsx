/**
 * Escena 3D de la instalación: la caldera real (caldera.glb) con su tolva y su cenicero, y los sacos
 * guardados en palets (sacos.glb).
 */
import { ContactShadows, Environment, Html, Lightformer, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Suspense, use, useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from 'react';
import * as THREE from 'three';
import { fmtBags } from '../../domain/format';
import { cargarCaldera } from './caldera';
import { ALTO_CAPA, ALTO_PALET, CAPAS_POR_PALET, cargarSacos, SACOS_POR_CAPA, SACOS_POR_PALET } from './sacos';

/** Separación entre palets y palets por fila, como en sacos.ts. */
const PALLET_STEP = 1.35;
const PALLETS_PER_ROW = 3;
/** Centro del palet pegado a la caldera. */
const PALLET_X = -1.3;
const BOILER_RIGHT = 0.48;
const BOILER_HEIGHT = 1.6;
/** Ángulo desde la vertical con el que se ve el interior del cenicero. */
const LOOK_DOWN = 0.72;

/** Guarda la promesa de carga para no repetirla en cada montaje; si falla, se vuelve a intentar la próxima vez. */
function once<T>(load: () => Promise<T>) {
  let p: Promise<T> | null = null;
  return () =>
    (p ??= load().catch((e) => {
      p = null;
      throw e;
    }));
}
const loadBoiler = once(cargarCaldera);
const loadBags = once(cargarSacos);

export type BoilerPart = 'cenicero' | 'puerta' | 'tapa';
export type OpenParts = Record<BoilerPart, boolean>;

/** A qué pieza móvil pertenece la malla tocada. */
function partOf(o: THREE.Object3D | null): BoilerPart | null {
  for (; o; o = o.parent) {
    if (o.name === 'cenicero' || o.name === 'puerta') return o.name;
    if (o.name === 'tapa_tolva') return 'tapa';
  }
  return null;
}

function Boiler({ level, ash: fill, lit, open, onToggle }: { level: number; ash: number | null; lit: boolean; open: OpenParts; onToggle: (p: BoilerPart) => void }) {
  const boiler = use(loadBoiler());
  const ash = fill ?? 0;
  const now = useRef({ level, ash, cenicero: 0, puerta: 0, tapa: 0 });
  const led = useRef<THREE.Mesh>(null);
  const drawer = useMemo(() => boiler.objeto.getObjectByName('cenicero')!, [boiler]);

  useLayoutEffect(() => {
    boiler.objeto.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const glass = (o.material as THREE.Material).transparent;
      o.castShadow = !glass;
      o.receiveShadow = !glass;
    });
  }, [boiler]);
  useLayoutEffect(() => boiler.encendida(lit), [boiler, lit]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const n = now.current;
    n.level = THREE.MathUtils.damp(n.level, THREE.MathUtils.clamp(level, 0, 1), 4, dt);
    n.ash = THREE.MathUtils.damp(n.ash, THREE.MathUtils.clamp(ash, 0, 1), 3, dt);
    for (const p of ['cenicero', 'puerta', 'tapa'] as const) n[p] = THREE.MathUtils.damp(n[p], open[p] ? 1 : 0, 6, dt);
    // Altura en el visor, igual que la lee la foto: 0 % abajo del visor, 100 % arriba.
    boiler.nivelPellet(n.level);
    boiler.nivelCeniza(n.ash);
    boiler.abrirCenicero(n.cenicero);
    boiler.abrirPuerta(n.puerta);
    boiler.abrirTapa(n.tapa);
    // El piloto acompaña al cajón.
    led.current?.position.set(drawer.position.x + 0.175, drawer.position.y + 0.196, drawer.position.z + 0.002);
  });

  const ledColor = ash >= 1 ? '#d2553a' : ash >= 0.75 ? '#e3a43a' : '#9cc25a';
  return (
    <group>
      <primitive
        object={boiler.objeto}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          // Girar la escena no cuenta como toque.
          const part = e.delta <= 6 ? partOf(e.object) : null;
          if (part) onToggle(part);
        }}
      />
      {/* Piloto del cenicero: verde, ámbar desde el 75 %, rojo lleno */}
      <mesh ref={led}>
        <circleGeometry args={[0.009, 20]} />
        <meshStandardMaterial color={ledColor} emissive={ledColor} emissiveIntensity={1.1} />
      </mesh>
      {/* Con el cenicero abierto, cuánto lleva, justo encima de la ceniza */}
      {open.cenicero && (
        <Html position={[-0.2065, 0.68, 0.54]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <p role="status" className="num flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1.5 text-sm font-bold whitespace-nowrap text-ink shadow-soft">
            <span className="size-2 shrink-0 rounded-full" style={{ background: fill == null ? '#a8a394' : ledColor }} aria-hidden />
            {fill == null ? 'Sin datos' : `${Math.round(fill * 100)} % lleno`}
          </p>
        </Html>
      )}
    </group>
  );
}

function palletColumns(bags: number) {
  return Math.min(PALLETS_PER_ROW, Math.max(1, Math.ceil(bags / SACOS_POR_PALET)));
}

/** Sacos guardados, uno a uno, en palets de 60 a la izquierda de la caldera. Al tocarlos dicen cuántos hay. */
function Bags({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const bags = use(loadBags());
  useLayoutEffect(() => bags.mostrar(count), [bags, count]);
  const columns = palletColumns(count);
  const layers = Math.min(CAPAS_POR_PALET, Math.ceil(Math.floor(count) / SACOS_POR_CAPA));
  return (
    <group position={[PALLET_X - (columns - 1) * PALLET_STEP, 0, 0]}>
      <primitive
        object={bags.objeto}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.delta <= 6) onToggle();
        }}
      />
      {open && (
        <Html position={[((columns - 1) * PALLET_STEP) / 2, ALTO_PALET + layers * ALTO_CAPA + 0.12, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <p role="status" className="num flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1.5 text-sm font-bold whitespace-nowrap text-ink shadow-soft">
            <span className="size-2 shrink-0 rounded-full bg-[#9a7444]" aria-hidden />
            {fmtBags(count)}
          </p>
        </Html>
      )}
    </group>
  );
}

/** Aleja la cámara lo justo para que quepan la caldera y los palets, también en formatos estrechos (móvil). */
function CameraRig({ columns, lookDown }: { columns: number; lookDown: boolean }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const goal = useRef<number | null>(null);
  const { camera, size } = useThree();
  const left = PALLET_X - (columns - 1) * PALLET_STEP - 0.62;
  const cx = (left + BOILER_RIGHT) / 2;
  const target = useMemo(() => new THREE.Vector3(cx, 0.66, 0), [cx]);
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const dir = new THREE.Vector3(0.26, 0.26, 1).normalize();
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const tanH = tanV * (size.width / size.height);
    cam.position.copy(target).add(dir);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const inv = cam.quaternion.clone().invert();
    // Distancia mínima con la que cada esquina de la instalación entra en el encuadre.
    let dist = 0;
    for (const x of [left, BOILER_RIGHT])
      for (const y of [0, BOILER_HEIGHT])
        for (const z of [-0.46, 0.46]) {
          const p = new THREE.Vector3(x, y, z).sub(target).applyQuaternion(inv);
          dist = Math.max(dist, p.z + Math.abs(p.x) / (tanH * 0.95), p.z + Math.abs(p.y) / (tanV * 0.62));
        }
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.lookAt(target);
  }, [camera, size.width, size.height, left, target]);
  // Con el cenicero abierto la vista sube para que se vea la ceniza; al cerrarlo vuelve.
  const before = useRef<number | null>(null);
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (lookDown) {
      before.current = c.getPolarAngle();
      goal.current = Math.min(before.current, LOOK_DOWN);
    } else if (before.current != null) {
      goal.current = before.current;
      before.current = null;
    }
  }, [lookDown]);
  useFrame((_, delta) => {
    const c = controls.current;
    if (!c || goal.current == null) return;
    const next = THREE.MathUtils.damp(c.getPolarAngle(), goal.current, 5, Math.min(delta, 0.1));
    const offset = camera.position.clone().sub(target);
    const s = new THREE.Spherical().setFromVector3(offset);
    s.phi = next;
    camera.position.copy(target).add(offset.setFromSpherical(s));
    if (Math.abs(next - goal.current) < 0.004) goal.current = null;
  });
  return (
    <OrbitControls
      ref={controls}
      onStart={() => (goal.current = null)}
      target={target}
      enablePan={false}
      enableZoom={false}
      enableDamping
      minPolarAngle={LOOK_DOWN - 0.05}
      maxPolarAngle={Math.PI / 2.1}
      minAzimuthAngle={-Math.PI / 4}
      maxAzimuthAngle={Math.PI / 2.6}
    />
  );
}

/** Avisa cuando la escena ya ha dibujado sus primeros fotogramas (para quitar el indicador de carga). */
function ReadySignal({ onReady }: { onReady?: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    frames.current++;
    if (frames.current === 3) onReady?.();
  });
  return null;
}

export default function BoilerScene({
  level,
  windowLevel,
  storedBags,
  ash = null,
  lit = false,
  open,
  onToggle,
  bagsOpen,
  onToggleBags,
  onReady,
}: {
  /** Nivel de la tolva (0–1). */
  level: number;
  /** Altura del pellet en el visor (0–1): no es lo mismo, bajo el visor también hay pellet. */
  windowLevel: number;
  storedBags: number;
  /** Parte llena del cenicero (0–1); null si aún no se puede calcular. */
  ash?: number | null;
  lit?: boolean;
  open: OpenParts;
  onToggle: (p: BoilerPart) => void;
  /** Se ve cuántos sacos hay. */
  bagsOpen: boolean;
  onToggleBags: () => void;
  onReady?: () => void;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [2.1, 1.55, 3.3], fov: 32 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      aria-label={`Caldera en 3D con la tolva al ${Math.round(level * 100)} %, ${ash == null ? 'el cenicero sin datos' : `el cenicero al ${Math.round(ash * 100)} %`} y ${Math.floor(storedBags)} sacos guardados`}
      role="img"
    >
      <color attach="background" args={['#ede7d9']} />
      <hemisphereLight args={['#fffaf0', '#cfc6b2', 0.9]} />
      <directionalLight
        position={[1.5, 5, 4.5]}
        intensity={2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-5}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <Environment resolution={128}>
        <Lightformer intensity={1.6} position={[0, 4, 2]} scale={[6, 2, 1]} rotation-x={Math.PI / 2} color="#fff6e6" />
        <Lightformer intensity={1.2} position={[0, 1.5, 6]} scale={[6, 3, 1]} rotation-y={Math.PI} color="#fff9ee" />
        <Lightformer intensity={0.8} position={[-4, 1.5, 1]} scale={[3, 3, 1]} rotation-y={Math.PI / 2} color="#f2efe6" />
        <Lightformer intensity={0.7} position={[4, 1, 1]} scale={[3, 2, 1]} rotation-y={-Math.PI / 2} color="#e4ead2" />
      </Environment>

      <Suspense fallback={null}>
        <Boiler level={windowLevel} ash={ash} lit={lit} open={open} onToggle={onToggle} />
        <Bags count={storedBags} open={bagsOpen} onToggle={onToggleBags} />
        <ReadySignal onReady={onReady} />
      </Suspense>

      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial color="#ede7d9" toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.0005} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <shadowMaterial transparent opacity={0.16} />
      </mesh>
      <ContactShadows position={[-0.8, 0.001, 0]} opacity={0.45} scale={8} blur={2.4} far={2} />
      <CameraRig columns={palletColumns(storedBags)} lookDown={open.cenicero} />
    </Canvas>
  );
}
