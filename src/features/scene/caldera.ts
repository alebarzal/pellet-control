// Carga y mueve caldera.glb. Todo va en metros, con Y hacia arriba y el frente hacia +Z.
// Copia caldera.glb en public/ (Vite lo sirve como "caldera.glb").
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Cristal de la ventana (medido en la caldera real: 54 × 564 mm con la junta) y bloque de pellet a escala 1.
const CRISTAL_ABAJO = 0.646;
const CRISTAL_ARRIBA = 1.202;
const PELLET_BASE = 0.302;
const PELLET_ALTO = 1.058;
const limitar = (v: number) => Math.min(1, Math.max(0, v));

/** Interior oscuro de la tolva, como se ve por la ventana por encima del pellet. */
function interiorTolva() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.363, 1.235, 0.79), new THREE.MeshStandardMaterial({ color: '#15130f', roughness: 1, side: THREE.BackSide }));
  m.name = 'interior_tolva';
  m.position.set(0.2745, 0.9175, 0.0425);
  return m;
}

/** Placa de registro atornillada en la parte baja de la tolva. */
function placaRegistro(chapa: THREE.Material) {
  const [w, h, r] = [0.0865, 0.0485, 0.011];
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, 1.5 * Math.PI, false);
  const g = new THREE.Group();
  g.name = 'placa_registro';
  g.position.set(0.2745, 0.2335, 0.46);
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.0015, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 2 }), chapa));
  const negro = new THREE.MeshStandardMaterial({ color: '#1c1d1e', roughness: 0.5 });
  const cabeza = new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 16).rotateX(Math.PI / 2);
  for (const x of [-0.071, 0.071])
    for (const y of [-0.034, 0.034]) {
      const t = new THREE.Mesh(cabeza, negro);
      t.position.set(x, y, 0.004);
      g.add(t);
    }
  return g;
}

/** Junta horizontal entre la tapa frontal de arriba y el panel del visor. */
function juntaFrontal() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.357, 0.003), new THREE.MeshStandardMaterial({ color: '#17191a', roughness: 0.9 }));
  m.name = 'junta_frontal';
  m.position.set(0.2745, 1.457, 0.4606);
  return m;
}

/** Rótulo de la marca sobre la placa blanca de la puerta. */
function rotulo(placa: THREE.Mesh) {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 128;
  const x = c.getContext('2d');
  if (!x) return;
  x.fillStyle = '#f3f4f5';
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#1d4f9c';
  x.font = '700 72px Arial, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('DOMUSA', c.width / 2, c.height / 2 + 4, 344);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  placa.geometry.computeBoundingBox();
  const b = placa.geometry.boundingBox!;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b.max.x - b.min.x, b.max.y - b.min.y), new THREE.MeshStandardMaterial({ map, roughness: 0.4 }));
  b.getCenter(m.position);
  m.position.z += 0.0006;
  placa.add(m);
}

export async function cargarCaldera(url = `${import.meta.env?.BASE_URL ?? '/'}caldera.glb`) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const pieza = (nombre: string) => {
    const o = scene.getObjectByName(nombre);
    if (!o) throw new Error(`Falta la pieza "${nombre}" en caldera.glb`);
    return o as THREE.Mesh;
  };

  const pellets = pieza('pellets');
  const ceniza = pieza('ceniza');
  const cenicero = pieza('cenicero');
  const puerta = pieza('puerta');
  const tapa = pieza('tapa_tolva');
  const llama = pieza('mirilla_llama').material as THREE.MeshStandardMaterial;
  const pantalla = pieza('pantalla').material as THREE.MeshStandardMaterial;
  const cerrado = cenicero.position.z;
  scene.add(interiorTolva(), juntaFrontal(), placaRegistro(tapa.material as THREE.Material));
  rotulo(pieza('placa'));

  // La textura del lateral es propia, para que los pellets no se aplasten al bajar el nivel.
  const lado = pellets.material as THREE.MeshStandardMaterial;
  lado.map = lado.map!.clone();
  lado.normalMap = lado.normalMap!.clone();
  const techo = pieza('pellets_superficie').material as THREE.MeshStandardMaterial;
  for (const x of [lado.map, lado.normalMap, techo.map!, techo.normalMap!]) x.anisotropy = 8; // nítido también de refilón

  // Altura a la que llega el pellet, en metros desde el suelo.
  const ponerAltura = (y: number) => {
    const s = Math.max(0.02, (y - PELLET_BASE) / PELLET_ALTO);
    pellets.scale.y = s;
    lado.map!.repeat.y = s;
    lado.normalMap!.repeat.y = s;
  };

  const caldera = {
    objeto: scene,

    /** Nivel de pellet en la ventana: 0 = vacía, 1 = llena. */
    nivelPellet(v: number) { ponerAltura(CRISTAL_ABAJO + (CRISTAL_ARRIBA - CRISTAL_ABAJO) * limitar(v)); },
    /** Ceniza en el cajón: 0 = vacío, 1 = lleno. */
    nivelCeniza(v: number) {
      ceniza.visible = v > 0.01;
      ceniza.scale.y = Math.max(0.01, 1.3 * limitar(v));
    },
    /** 0 = cerrado, 1 = abierto. Llámalos en cada fotograma para animarlos. */
    abrirCenicero(v: number) { cenicero.position.z = cerrado + 0.42 * limitar(v); },
    abrirPuerta(v: number) { puerta.rotation.y = -THREE.MathUtils.degToRad(105) * limitar(v); },
    abrirTapa(v: number) { tapa.rotation.x = -THREE.MathUtils.degToRad(80) * limitar(v); },
    /** Brillo de la llama tras la mirilla (se ve con la puerta abierta). */
    encendida(si: boolean) { llama.emissiveIntensity = si ? 1.6 : 0; llama.color.set(si ? '#e8832f' : '#2a2320'); },
    /** Dibuja un canvas 2:1 en la pantalla, por ejemplo con la temperatura. */
    ponerPantalla(canvas: HTMLCanvasElement) {
      const t = new THREE.CanvasTexture(canvas);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      pantalla.map = pantalla.emissiveMap = t;
      pantalla.color.set('#ffffff');
      pantalla.emissive.set('#ffffff');
      pantalla.emissiveIntensity = 0.6;
      pantalla.needsUpdate = true;
      return t; // t.needsUpdate = true cuando cambies el canvas
    },
  };
  caldera.nivelPellet(1);
  caldera.nivelCeniza(0.5);
  return caldera;
}
