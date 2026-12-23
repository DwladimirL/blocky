// Ayudas de BL-T17-GIRO (D-150, D-155): motores armados a mano de varias formas, el motor chico sobre el carro, y una escena de verdad (`src/render/escena.ts`) sin
// GPU, para leer dónde queda cada pieza dibujada y contar llamadas y triángulos.
import { Mesh, Vector3, type LineSegments, type Object3D } from 'three';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { unir } from '../../../src/editor/unir';
import type { Escena } from '../../../src/render/escena';
import type { DanoEnPrueba } from '../../../src/fisica/dano';
import type { SesionPrueba } from '../../../src/manejo/prueba';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { conMotor, carroSinMotor } from '../hoja-armado/ayudas';
import { junto, motorAMano, sin, UIDS } from '../motor-chico/ayudas';

export const def = cargarCatalogo(CATALOGO_F13).obtener;

/** `n` tramos del motor chico en línea, con el pasador de cada uno a `paso` grados del anterior, un solo cigüeñal y un solo tanque. */
export function chicoEnLinea(n: number, paso: number): GrafoVehiculo {
  let g = motorAMano();
  for (let i = 1; i < n; i++) {
    g = junto(g, sin(motorAMano({ angulo: (i * paso) % 360 }), 'b1', 't1'), `z${i}`, [0.1 * i, 0, 0]);
    const antes = i === 1 ? '' : `z${i - 1}`;
    g.uniones.push(
      { uid: `fc${i}`, tipo: 'fija', a: { pieza: `${antes}c1`, punto: 'punta-2' }, b: { pieza: `z${i}c1`, punto: 'punta-1' } },
      { uid: `fm${i}`, tipo: 'fija', a: { pieza: `${antes}m1`, punto: 'lado-2' }, b: { pieza: `z${i}m1`, punto: 'lado-1' } },
    );
  }
  return g;
}

/** El carro de ejemplo con el motor chico de un cilindro como único motor (sus uid con «a»). */
export const carroChico = (motor: GrafoVehiculo = motorAMano()): GrafoVehiculo => conMotor(carroSinMotor(), motor, 'a', [0, 0.5, 0]);

/** El lienzo que `Escena` y `OrbitControls` esperan. */
export function lienzoFalso(): HTMLCanvasElement {
  const nada = () => {};
  const l = { style: {}, clientWidth: 1280, clientHeight: 800, addEventListener: nada, removeEventListener: nada, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }) };
  return { ...l, getRootNode: () => l, ownerDocument: l } as unknown as HTMLCanvasElement;
}

interface Interior {
  piezasManejo: Map<Uid, { malla: Mesh; contorno: LineSegments }>;
  grupoManejo: Object3D;
}
export const interior = (e: Escena) => e as unknown as Interior;

/** Lo que cuesta dibujar el vehículo de la prueba con la cámara de siempre, sin sombras: una llamada por malla o contorno a la vista. */
export function costoDeDibujo(e: Escena): { llamadas: number; triangulos: number } {
  e.dibujar();
  let [llamadas, triangulos] = [0, 0];
  const camara = e.camaraManejo;
  const ver = (o: Object3D) => {
    if (!o.visible) return;
    const m = o as Mesh;
    if (m.geometry && o.layers.test(camara.layers)) {
      llamadas++;
      if (m.isMesh) triangulos += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
    }
    o.children.forEach(ver);
  };
  ver(interior(e).grupoManejo);
  return { llamadas, triangulos };
}

/** Dónde se dibuja en el mundo un punto de la pieza `uid`, dado en el marco del vehículo tal como se armó. */
export function puntoDibujado(e: Escena, g: GrafoVehiculo, uid: Uid, armado: Vec3): Vector3 {
  const { malla } = interior(e).piezasManejo.get(uid)!;
  const copia = new Mesh();
  const p = g.piezas.find((x) => x.uid === uid)!;
  copia.position.set(...p.posicion);
  copia.quaternion.copy(malla.quaternion);
  copia.scale.copy(malla.scale);
  copia.updateMatrixWorld();
  malla.updateWorldMatrix(true, false);
  return copia.worldToLocal(new Vector3(...armado)).applyMatrix4(malla.matrixWorld);
}

/** `g` con un engranaje de 8 dientes fijo a la punta 2 de su cigüeñal, que mueve uno de 24 puesto en el chasis. */
export function conEngranaje(g: GrafoVehiculo): GrafoVehiculo {
  const [, y, z] = g.piezas.find((p) => p.uid === UIDS.ciguenal)!.posicion;
  const x = 0.2;
  const con: GrafoVehiculo = {
    ...g,
    piezas: [
      ...g.piezas,
      { uid: 'g8', tipo: 'engranaje-8', posicion: [x, y, z], rotacion: [0, 90, 0], enGrilla: false },
      { uid: 'g24', tipo: 'engranaje-24', posicion: [x, y, z + 0.4], rotacion: [0, 90, 0], enGrilla: false },
    ],
    uniones: [
      ...g.uniones,
      { uid: 'ug8', tipo: 'fija', a: { pieza: UIDS.ciguenal, punto: 'punta-2' }, b: { pieza: 'g8', punto: 'z-' } },
      { uid: 'ug24', tipo: 'bisagra', a: { pieza: UIDS.chasis, punto: 'x+' }, b: { pieza: 'g24', punto: 'z-' }, ancla: [x, y, z + 0.4], eje: [1, 0, 0] },
    ],
  };
  const r = unir(con, def, 'g8', 'g24', { tipo: 'engranaje' });
  if (!r.ok) throw new Error(r.motivo);
  return r.grafo;
}

/** El carro chico con un camino del cigüeñal a las ruedas de atrás: caja que reduce, y un eje a cada rueda. */
export function carroConCamino(caja = 'caja-cambios'): GrafoVehiculo {
  const g = carroChico();
  const fija = (uid: string, a: [string, string], b: [string, string]) => ({ uid, tipo: 'fija' as const, a: { pieza: a[0], punto: a[1] }, b: { pieza: b[0], punto: b[1] } });
  const gira = { tipo: 'bisagra' as const };
  const pieza = (uid: string, tipo: string, posicion: Vec3) => ({ uid, tipo, posicion, rotacion: [0, 0, 0] as Vec3, enGrilla: false });
  return {
    ...g,
    piezas: [...g.piezas, pieza('cj', caja, [0.4, 1.08, 0]), pieza('ei', 'eje-transmision', [0.4, 0.9, -0.3]), pieza('ed', 'eje-transmision', [-0.4, 0.9, -0.3])],
    uniones: [
      ...g.uniones,
      { ...fija('uc', ['ac1', 'punta-2'], ['cj', 'entrada']), ...gira },
      fija('ui', ['cj', 'salida'], ['ei', 'x-']),
      fija('ud', ['cj', 'salida'], ['ed', 'x+']),
      { ...fija('ri', ['ei', 'x+'], ['r3', 'eje']), ...gira },
      { ...fija('rd', ['ed', 'x-'], ['r4', 'eje']), ...gira },
    ],
  };
}

/** Da un golpe enorme a la pieza `uid` en el próximo paso, por el mismo camino que uno de verdad: el daño decide qué uniones corta. */
export function golpear(s: SesionPrueba, uid: Uid): void {
  const dano = (s.sim as unknown as { dano: DanoEnPrueba }).dano;
  const paso = dano.paso.bind(dano);
  dano.paso = (contactos, aLocal, dtS) => {
    dano.paso = paso;
    return paso([...contactos, { pieza: uid, fuerzaN: 1e9, punto: [0, 1, 0] }], aLocal, dtS);
  };
}

/** El vehículo de la medida (`D-155`): 100 piezas que ruedan, 42 de ellas un motor armado de ocho cilindros; o las otras 58, sin él. */
export function carroGrande(conMotorArmado = true): GrafoVehiculo {
  const g = structuredClone(CARRO_EJEMPLO);
  let previa = 'b3';
  for (let i = 0; g.piezas.length < 58; i++) {
    const uid = `t${i}`;
    g.piezas.push({ uid, tipo: 'bloque', posicion: [i % 2 ? 0.25 : -0.25, 1.25 + 0.5 * Math.floor(i / 6), 0.5 * ((Math.floor(i / 2) % 3) - 1)], rotacion: [0, 0, 0], enGrilla: true, material: 'madera' });
    g.uniones.push({ uid: `ut${i}`, tipo: 'fija', a: { pieza: previa, punto: 'y+' }, b: { pieza: uid, punto: 'y-' } });
    previa = uid;
  }
  return conMotorArmado ? conMotor(g, chicoEnLinea(8, 90), 'a', [-0.35, 0.5, 1]) : g;
}
