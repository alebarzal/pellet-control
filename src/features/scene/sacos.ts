// Muestra los sacos de pellet guardados, apilados en palets. Metros, Y hacia arriba, frente hacia +Z.
// Copia sacos.glb en public/ (Vite lo sirve como "sacos.glb").
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const SACOS_POR_CAPA = 5;
export const CAPAS_POR_PALET = 12;
export const SACOS_POR_PALET = SACOS_POR_CAPA * CAPAS_POR_PALET; // 60 sacos = 900 kg

const PALETS_POR_FILA = 3;
export const ALTO_PALET = 0.144;
export const ALTO_CAPA = 0.1185;
const G = Math.PI / 2;
// Cada saco: x, z, giro. Las capas se alternan para trabar la pila. Se llena de atrás hacia delante.
const CAPAS: [number, number, number][][] = [
  [[-0.352, -0.176, G], [0, -0.176, G], [0.352, -0.176, G], [-0.265, 0.265, 0], [0.265, 0.265, 0]],
  [[-0.265, -0.265, 0], [0.265, -0.265, 0], [-0.352, 0.176, G], [0, 0.176, G], [0.352, 0.176, G]],
];
/** Azar fijo de -1 a 1, para que cada saco quede siempre igual. */
const azar = (i: number, k: number) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

export async function cargarSacos(url = `${import.meta.env?.BASE_URL ?? '/'}sacos.glb`) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const pieza = (nombre: string) => {
    const o = scene.getObjectByName(nombre) as THREE.Mesh | undefined;
    if (!o) throw new Error(`Falta la pieza "${nombre}" en sacos.glb`);
    const m = o.material as THREE.MeshStandardMaterial;
    for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 8;
    return o;
  };
  const palet = pieza('palet_madera');
  const partes = ['saco_cuerpo', 'saco_banda', 'saco_costura'].map(pieza);
  const objeto = new THREE.Group();
  objeto.name = 'sacos';

  let copias: THREE.InstancedMesh[] = [];
  const crear = (base: THREE.Mesh, cuantos: number) => {
    const m = new THREE.InstancedMesh(base.geometry, base.material, cuantos);
    m.name = base.name;
    m.castShadow = m.receiveShadow = true;
    objeto.add(m);
    copias.push(m);
    return m;
  };
  const sitioPalet = (p: number) =>
    new THREE.Vector3((p % PALETS_POR_FILA) * 1.35, 0, -Math.floor(p / PALETS_POR_FILA) * 1.1);

  const sacos = {
    objeto,
    /** Muestra n sacos. Con 0 queda el palet vacío, y cada 60 empieza otro palet. */
    mostrar(n: number) {
      const total = Math.max(0, Math.floor(n) || 0);
      const palets = Math.max(1, Math.ceil(total / SACOS_POR_PALET));
      for (const m of copias) { objeto.remove(m); m.dispose(); }
      copias = [];

      const t = new THREE.Object3D();
      const maderas = crear(palet, palets);
      for (let p = 0; p < palets; p++) {
        t.position.copy(sitioPalet(p));
        t.updateMatrix();
        maderas.setMatrixAt(p, t.matrix);
      }
      if (!total) return;

      const mallas = partes.map((b) => crear(b, total));
      const tono = new THREE.Color();
      for (let i = 0; i < total; i++) {
        const enPalet = i % SACOS_POR_PALET;
        const capa = Math.floor(enPalet / SACOS_POR_CAPA);
        const [x, z, giro] = CAPAS[capa % 2][enPalet % SACOS_POR_CAPA];
        t.position.copy(sitioPalet(Math.floor(i / SACOS_POR_PALET)));
        t.position.x += 0.06 + x + azar(i, 1) * 0.005;
        t.position.y = ALTO_PALET + capa * ALTO_CAPA;
        t.position.z += z + azar(i, 2) * 0.005;
        t.rotation.set(0, giro + azar(i, 3) * 0.02, 0);
        t.scale.set(1 + azar(i, 4) * 0.01, 1 + azar(i, 5) * 0.015, 1 + azar(i, 6) * 0.01);
        t.updateMatrix();
        for (const m of mallas) m.setMatrixAt(i, t.matrix);
        mallas[0].setColorAt(i, tono.setScalar(0.93 + azar(i, 7) * 0.07));
      }
    },
  };
  sacos.mostrar(0);
  return sacos;
}
