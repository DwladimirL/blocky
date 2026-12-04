// BL-MEC parte 2: trenes de engranajes armados con piezas sueltas para las pruebas (una viga de 2 m sobre la bancada, ejes Z en sus agujeros).
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { unir } from '../../../src/editor/unir';
import { def } from '../actuadores/ayudas';

/** Altura de la viga (y de los ejes de los engranajes). */
export const VIGA_Y = 1.1;
/** Los ejes van en agujeros de la viga de 2 m (cada 0,2 m desde −0,9): a 0,4 m uno de otro, lo que separa un engranaje de 8 y uno de 24. */
export const EJES_X = [-0.7, -0.3, 0.1, 0.5];
/** Cada par engranado va en su plano: uno detrás del otro sobre el eje Z. */
const PLANO_Z = [0.35, 0.45, 0.55];

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const giraEn = (uid: string, soporte: string, pieza: string, x: number, z: number, lado: 1 | -1): Union => ({
  uid,
  tipo: 'bisagra',
  a: { pieza: soporte, punto: lado > 0 ? 'z+' : 'z-' },
  b: { pieza, punto: lado > 0 ? 'z-' : 'z+' },
  ancla: [x, VIGA_Y, z],
  eje: [0, 0, 1],
});

/**
 * Un reloj de `ejes` ejes (2 a 4): el motor `m1` mueve un engranaje de 8 en el eje 1; en cada eje siguiente, uno de 24 (movido) pegado a uno de 8 (que mueve al
 * siguiente). Cada paso reduce 3 veces: el eje 4 da 1 vuelta por cada 27 del eje 1. Los acoples se hacen con «Unir» → Engranaje.
 */
export function reloj(op: { ejes?: number; rpm?: number; carga?: boolean; lado?: 1 | -1 } = {}): GrafoVehiculo {
  const n = op.ejes ?? 4;
  // `lado` −1 arma el tren detrás de la viga (hacia −Z), del lado que mira la cámara del taller.
  const s = op.lado ?? 1;
  const mas = s > 0 ? 'z+' : 'z-';
  const menos = s > 0 ? 'z-' : 'z+';
  const piezas: PiezaColocada[] = [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'b2', tipo: 'bloque', posicion: [0, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'v1', tipo: 'viga', posicion: [0, VIGA_Y, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [2, 1, 1], ahusado: 0, densidadKgM3: 600 } },
    { uid: 'e1', tipo: 'bateria', posicion: [0, 0.75, -0.375], rotacion: [0, 0, 0], enGrilla: true },
    // Motor sobre la cara de adelante de la viga, con su salida hacia +Z: el engranaje g1 va pegado a la salida.
    { uid: 'm1', tipo: 'bisagra-motor', posicion: [EJES_X[0]!, VIGA_Y, s * 0.175], rotacion: [s * 90, 0, 0], enGrilla: false, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90, giro: { rpm: op.rpm ?? 15 } } },
    { uid: 'g1', tipo: 'engranaje-8', posicion: [EJES_X[0]!, VIGA_Y, s * PLANO_Z[0]!], rotacion: [0, 0, 0], enGrilla: false },
  ];
  const uniones: Union[] = [fija('u0', 'b1', 'y+', 'b2', 'y-'), fija('u1', 'b2', 'y+', 'v1', 'y-'), fija('u2', 'v1', `agujero-1${s > 0 ? '+' : '-'}`, 'm1', 'base'), fija('u3', 'm1', 'salida', 'g1', menos), fija('u4', 'b2', 'z-', 'e1', 'base')];
  for (let k = 1; k < n; k++) {
    const x = EJES_X[k]!;
    const z = s * PLANO_Z[k - 1]!;
    piezas.push({ uid: `g${k + 1}`, tipo: 'engranaje-24', posicion: [x, VIGA_Y, z], rotacion: [0, 0, 0], enGrilla: false });
    uniones.push(giraEn(`ue${k}`, 'v1', `g${k + 1}`, x, z, s));
    if (k < n - 1) {
      // El de 8 del mismo eje, un plano más adelante, pegado al de 24.
      piezas.push({ uid: `h${k + 1}`, tipo: 'engranaje-8', posicion: [x, VIGA_Y, z + s * 0.1], rotacion: [0, 0, 0], enGrilla: false });
      uniones.push(fija(`uh${k}`, `g${k + 1}`, mas, `h${k + 1}`, menos));
    }
  }
  if (op.carga) {
    // Un brazo pesado pegado al último eje (fuera de su centro): el par de la carga pasa por todo el tren hasta el motor.
    piezas.push({ uid: 'w1', tipo: 'bloque', posicion: [EJES_X[n - 1]! + 0.25, VIGA_Y, s * (PLANO_Z[n - 2]! + 0.3)], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [1, 0.2, 0.2], ahusado: 0, densidadKgM3: 2000 } });
    uniones.push(fija('uw', `g${n}`, mas, 'w1', menos));
  }
  let g: GrafoVehiculo = { nombre: 'Reloj de prueba', piezas, uniones, cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }], controles: [], anclaBanco: 'b1' };
  const acoplar = (a: string, b: string) => {
    const r = unir(g, def, a, b, { tipo: 'engranaje' });
    if (!r.ok) throw new Error(`${a}–${b}: ${r.motivo}`);
    g = r.grafo;
  };
  for (let k = 1; k < n; k++) acoplar(k === 1 ? 'g1' : `h${k}`, `g${k + 1}`);
  return g;
}
