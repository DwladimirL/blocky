// La página de `siluetas.cjs` (BL-T24-DIBUJO): dibuja en Chromium el motor suelto del taller de motores y el fundido, los dos con la misma cámara, y los compara píxel a píxel.
import { Box3, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, type Object3D, OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene, SRGBColorSpace, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import '../../../src/estilo/tokens.css';
import { crearMotoresPropios } from '../../../src/perezoso/dibujo-motor';
import { materialDePieza } from '../../../src/render/escena/materiales';
import { DibujoMotorPropio } from '../../../src/render/motor-propio/dibujo';
import { armarMolde, type Molde } from '../../../src/render/motor-propio/molde';
import { dibujarMotor } from '../../../src/taller-motores/armado';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';

const LADO = 600;
const r = new WebGLRenderer({ antialias: true });
r.setSize(LADO, LADO);
r.shadowMap.enabled = true;
r.shadowMap.type = PCFShadowMap;
const escena = new Scene();
escena.background = new Color('#ffffff');
const sol = new DirectionalLight('#ffffff', 2.2);
sol.position.set(3, 6, 2);
escena.add(new HemisphereLight('#ffffff', '#8a8f84', 1.6), sol);
const camara = new OrthographicCamera();
const negro = new MeshBasicMaterial({ color: '#000000', side: DoubleSide });
const blanco = { t: new WebGLRenderTarget(LADO, LADO, { colorSpace: SRGBColorSpace }) };

const motor = (id: string) => normalizar(DE_FABRICA.find((m) => m.id === id)!.config);
function moldeDe(id: string): Molde {
  const p = armarMolde(() => dibujarMotor(motor(id)));
  for (;;) {
    const x = p.next();
    if (x.done) return x.value;
  }
}
function mirar(caja: Box3, desde: Vector3): void {
  const c = caja.getCenter(new Vector3());
  const radio = (caja.getSize(new Vector3()).length() / 2) * 1.04;
  Object.assign(camara, { left: -radio, right: radio, top: radio, bottom: -radio, near: 0.01, far: radio * 4 });
  camara.position.copy(c).addScaledVector(desde.clone().normalize(), radio * 2);
  camara.lookAt(c);
  camara.updateProjectionMatrix();
}
function silueta(o: Object3D): Uint8Array {
  escena.add(o);
  escena.overrideMaterial = negro;
  r.setRenderTarget(blanco.t);
  r.render(escena, camara);
  const b = new Uint8Array(LADO * LADO * 4);
  r.readRenderTargetPixels(blanco.t, 0, 0, LADO, LADO, b);
  r.setRenderTarget(null);
  escena.overrideMaterial = null;
  o.removeFromParent();
  return b;
}
function foto(o: Object3D): string {
  escena.add(o);
  r.render(escena, camara);
  o.removeFromParent();
  return r.domElement.toDataURL('image/png');
}
const VISTAS = { 'tres-cuartos': new Vector3(1, 0.7, 1.2), frente: new Vector3(0, 0, 1), lado: new Vector3(1, 0, 0), arriba: new Vector3(0.001, 1, 0) };

/** Compara un motor: por vista, qué parte de la silueta no coincide y a cuántos píxeles queda lo que más se aleja. */
function comparar(id: string, grados: number) {
  const molde = moldeDe(id);
  const fundido = new DibujoMotorPropio(molde, () => materialDePieza({ donde: 'prueba', parte: 'motor' }));
  const suelto = dibujarMotor(motor(id));
  suelto.poner(grados, 3000);
  fundido.poner(grados, 3000, false);
  const vistas = Object.entries(VISTAS).map(([nombre, desde]) => {
    mirar(molde.caja, desde);
    const [a, b] = [silueta(suelto.grupo), silueta(fundido.grupo)];
    let [juntos, todos, lejos] = [0, 0, 0];
    const lleno = (x: Uint8Array, i: number, j: number) => i >= 0 && j >= 0 && i < LADO && j < LADO && x[(j * LADO + i) * 4]! < 128;
    for (let j = 0; j < LADO; j++)
      for (let i = 0; i < LADO; i++) {
        const [p, q] = [lleno(a, i, j), lleno(b, i, j)];
        if (p || q) todos++;
        if (p && q) juntos++;
        if (p === q) continue;
        const otro = p ? b : a;
        let d = 1;
        while (d < 30 && !(() => { for (let y = -d; y <= d; y++) for (let x = -d; x <= d; x++) if (lleno(otro, i + x, j + y)) return true; return false; })()) d++;
        lejos = Math.max(lejos, d);
      }
    return { nombre, distinto: 1 - juntos / todos, lejosPx: lejos, mmPorPx: ((camara.right - camara.left) / LADO) * 1000 };
  });
  mirar(molde.caja, VISTAS['tres-cuartos']);
  suelto.verCerrado(true);
  const antes = foto(suelto.grupo);
  const despues = foto(fundido.grupo);
  const gasto = { ...r.info.render };
  // Con sombras, lo que gasta de verdad en un cuadro.
  const suelo = new Mesh(new PlaneGeometry(0.001, 0.001), negro);
  sol.castShadow = true;
  escena.add(fundido.grupo, suelo);
  r.render(escena, camara);
  const conSombra = { llamadas: r.info.render.calls - 1, triangulos: r.info.render.triangles - 2 };
  fundido.grupo.removeFromParent();
  suelo.removeFromParent();
  sol.castShadow = false;
  suelto.verCerrado(false);
  const abiertoAntes = foto(suelto.grupo);
  fundido.opacidadDelBloque(0.16);
  const abierto = foto(fundido.grupo);
  fundido.poner(grados, 0, true);
  const roto = foto(fundido.grupo);
  const r1 = { id, vistas, fotos: { antes, despues, abiertoAntes, abierto, roto }, llamadas: gasto.calls, triangulos: gasto.triangles, conSombra, errorMm: molde.errorMm };
  fundido.liberar();
  molde.liberar();
  suelto.liberar();
  return r1;
}

/** Pone y quita un motor `veces` veces con la escena de verdad de por medio: lo que queda vivo en la tarjeta de video. */
function ponerYQuitar(veces: number) {
  const m = crearMotoresPropios(() => {});
  const grupo = new Group();
  escena.add(grupo);
  mirar(new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)), VISTAS['tres-cuartos']);
  const vivo = () => ({ geometrias: r.info.memory.geometries, texturas: r.info.memory.textures, programas: r.info.programs!.length });
  r.render(escena, camara);
  const antes = vivo();
  let lleno = antes;
  for (let i = 0; i < veces; i++) {
    const malla = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial());
    grupo.add(malla);
    const config = motor(['v8-cruzado', 'rotativo', 'dragster'][i % 3]!);
    m.poner({ pieza: { uid: 'a', tipo: 'motor-propio', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false, motorPropio: { config, cajaM: [0.7, 0.4, 0.6], ciguenalM: 0.14, masaKg: 200 } }, malla, contorno: null, donde: i % 2 ? 'taller' : 'prueba', manejando: false });
    while (m.avanzar(() => Infinity));
    r.render(escena, camara);
    if (i === 3) lleno = vivo();
    m.soltar(grupo);
    malla.geometry.dispose();
    malla.material.dispose();
    grupo.clear();
    r.render(escena, camara);
    m.barrer();
  }
  return { antes, lleno, despues: vivo() };
}
Object.assign(window, { comparar, ponerYQuitar });
