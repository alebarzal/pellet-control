// Carga y mueve caldera.glb. Todo va en metros, con Y hacia arriba y el frente hacia +Z.
// Copia caldera.glb en public/ (Vite lo sirve como "caldera.glb").
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Kilos estimados: los que caben en el embudo, bajo la parte recta, y de ahí al borde de la ventana.
const KG_EMBUDO = 16;
const KG_VENTANA = 193;
const limitar = (v: number) => Math.min(1, Math.max(0, v));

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

  // La textura del lateral es propia, para que los pellets no se aplasten al bajar el nivel.
  const lado = pellets.material as THREE.MeshStandardMaterial;
  lado.map = lado.map!.clone();
  lado.normalMap = lado.normalMap!.clone();
  const techo = pieza('pellets_superficie').material as THREE.MeshStandardMaterial;
  for (const x of [lado.map, lado.normalMap, techo.map!, techo.normalMap!]) x.anisotropy = 8; // nítido también de refilón

  // Altura del pellet: 1 = hasta el borde de arriba de la ventana.
  const ponerAltura = (alto: number) => {
    const s = Math.max(0.02, alto);
    pellets.scale.y = s;
    lado.map!.repeat.y = s;
    lado.normalMap!.repeat.y = s;
  };

  const caldera = {
    objeto: scene,

    /** Nivel de pellet en la ventana: 0 = vacía, 1 = llena. */
    nivelPellet(v: number) { ponerAltura(0.1437 + 0.8563 * limitar(v)); },
    /** Kilos en la tolva, de 0 a 240. La ventana va, aproximadamente, de 44 kg (vacía) a 209 kg (llena). */
    kilosPellet(kg: number) { ponerAltura((Math.min(240, kg) - KG_EMBUDO) / KG_VENTANA); },
    /** Ceniza en el cajón: 0 = vacío, 1 = lleno. */
    nivelCeniza(v: number) {
      ceniza.visible = v > 0.01;
      ceniza.scale.y = Math.max(0.01, 1.3 * limitar(v));
    },
    /** 0 = cerrado, 1 = abierto. Llámalos en cada fotograma para animarlos. */
    abrirCenicero(v: number) { cenicero.position.z = cerrado + 0.42 * limitar(v); },
    abrirPuerta(v: number) { puerta.rotation.y = THREE.MathUtils.degToRad(105) * limitar(v); },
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
