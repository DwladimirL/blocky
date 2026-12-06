// Datos de ejemplo del contrato `rieles` (F8, BL-T8-CONTRATOS): vías, la rueda de tren, un tren de 3 cuerpos con rótula (4a) y un convoy de creaciones aparte (4b).
// Ninguno es caso especial: la física y el editor los tratan como cualquier otra vía o tren (criterio 13 de F8).
import type { DefinicionPieza } from '../catalogo';
import type { EscenarioMundo } from '../mundo';
import type { PlanoGuardado } from '../planos';
import type { ConvoyEnVia, TramoVia, Via } from '../rieles';
import { FUERZA_ENGANCHE_DEFECTO_N } from '../rieles';
import type { AccionControl, AsignacionControl, GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';
import { FORMATO_GRAFO, VERSION_GRAFO } from '../vehiculo';
import { ESCENARIO_EJEMPLO } from './mundo';

/** La rueda de tren de ejemplo: 0,3 m de radio, 0,25 m de ancho (como la rueda de siempre, así un chasis de 2 celdas da `ANCHO_VIA_M`) y pestaña de 3 cm. */
export const RUEDA_TREN_EJEMPLO: DefinicionPieza = {
  id: 'rueda-tren',
  nombre: 'Rueda de tren',
  descripcion: 'Rueda de acero con pestaña: la vía la guía. Se une con bisagra a un costado, como la rueda de siempre.',
  categoria: 'rueda-tren',
  masa: { modo: 'fija', kg: 40 },
  collider: { tipo: 'cilindro', radio: 0.3, alto: 0.25, eje: 'x' },
  puntosUnion: [{ id: 'eje', posicion: [0.125, 0, 0], normal: [1, 0, 0], tipos: ['bisagra'] }],
  stats: [
    { clave: 'rigidez', nombre: 'Rigidez de suspensión', valor: 60000, unidad: 'N/m' },
    { clave: 'recorrido', nombre: 'Recorrido de suspensión', valor: 0.05, unidad: 'm' },
    { clave: 'agarre', nombre: 'Agarre', valor: 0.35, unidad: 'μ' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'girar',
  material: 'acero',
  ruedaTren: { alturaPestanaM: 0.03 },
};

const tramo = (id: string, forma: TramoVia['forma'], posicion: [number, number, number], rumboGrados: number): TramoVia => ({ id, forma, posicion, rumboGrados });

/**
 * Un óvalo de 8 tramos fijos que sube 0,5 m por una pendiente (12,5 %) y baja por otra: rectos de 2 m, curvas de 4 m de radio y 90°.
 * Cierra sobre sí mismo (el fin de «h» toca el inicio de «a»), así que no tiene final de vía.
 */
export const OVALO_EJEMPLO: Via = {
  id: 'ovalo-ejemplo',
  nombre: 'Óvalo con cuesta',
  tramos: [
    tramo('a', { tipo: 'pendiente', largoM: 4, desnivelM: 0.5 }, [0, 0, 0], 0),
    tramo('b', { tipo: 'recto', largoM: 2 }, [0, 0.5, 4], 0),
    tramo('c', { tipo: 'curva', radioM: 4, anguloGrados: 90 }, [0, 0.5, 6], 0),
    tramo('d', { tipo: 'curva', radioM: 4, anguloGrados: 90 }, [4, 0.5, 10], 90),
    tramo('e', { tipo: 'recto', largoM: 2 }, [8, 0.5, 6], 180),
    tramo('f', { tipo: 'pendiente', largoM: 4, desnivelM: -0.5 }, [8, 0.5, 4], 180),
    tramo('g', { tipo: 'curva', radioM: 4, anguloGrados: 90 }, [8, 0, 0], 180),
    tramo('h', { tipo: 'curva', radioM: 4, anguloGrados: 90 }, [4, 0, -4], 270),
  ],
};

/** Una vía libre de 5 puntos (una ese suave que sube 0,5 m), con radio sobre el mínimo y pendiente bajo el máximo. Abierta: tiene dos finales de vía. */
export const VIA_LIBRE_EJEMPLO: Via = {
  id: 'libre-ejemplo',
  nombre: 'Ese libre',
  tramos: [
    tramo(
      'l1',
      {
        tipo: 'libre',
        puntos: [
          [0, 0, 0],
          [0, 0, 5],
          [2, 0.25, 10],
          [2, 0.5, 15],
          [0, 0.5, 20],
        ],
      },
      [20, 0, 0],
      0,
    ),
  ],
};

/**
 * F9 (BL-T9-VIA, `?via=cuesta`): una cuesta larga para ver «Falta fuerza» en vivo. Un recto de 10 m (cabe el convoy detrás de la aparición, en el origen), cinco
 * pendientes de 4 m que suben 0,75 m cada una (18,75 %, bajo `PENDIENTE_MAX_PCT`; 20 m de cuesta y 3,75 m de desnivel) y un recto arriba. Abierta: tiene dos finales.
 * La locomotora de ejemplo sola la sube (su «Sube hasta» pasa del máximo de la vía); con dos vagones (`?convoy=2`) no: se queda en la cuesta y sale «Falta fuerza».
 */
export const CUESTA_EJEMPLO: Via = {
  id: 'cuesta-ejemplo',
  nombre: 'Cuesta larga',
  tramos: [
    tramo('c0', { tipo: 'recto', largoM: 10 }, [0, 0, -8], 0),
    ...[0, 1, 2, 3, 4].map((i) => tramo(`c${i + 1}`, { tipo: 'pendiente', largoM: 4, desnivelM: 0.75 }, [0, 0.75 * i, 2 + 4 * i], 0)),
    tramo('c6', { tipo: 'recto', largoM: 6 }, [0, 3.75, 22], 0),
  ],
};

/** El escenario de ejemplo con el óvalo puesto para la prueba. */
export const ESCENARIO_VIA_EJEMPLO: EscenarioMundo = { ...ESCENARIO_EJEMPLO, id: 'via-ejemplo', nombre: 'Suelo con óvalo de ejemplo', via: OVALO_EJEMPLO };

// — Trenes —

const bloquesCuerpo: [string, number, number][] = [
  ['b1', 0.25, 0.5],
  ['b2', -0.25, 0.5],
  ['b3', 0.25, 0],
  ['b4', -0.25, 0],
  ['b5', 0.25, -0.5],
  ['b6', -0.25, -0.5],
];
const union = (uid: string, tipo: Union['tipo'], a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo, a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const controles = (pieza: string, acciones: AccionControl[]): AsignacionControl[] => acciones.map((accion) => ({ pieza, accion, invertir: false }));

/**
 * Un cuerpo de tren: chasis de 2 × 3 bloques (1 m × 1,5 m) con 4 ruedas de tren a los costados (planos medios a ±0,625 m: `ANCHO_VIA_M`), corrido `dz` m en Z.
 * `p` antecede los uid para que tres cuerpos convivan en un vehículo. Con `motor`, lleva motor y batería y sus ruedas aceleran.
 */
function cuerpo(p: string, dz: number, motor: boolean): Pick<GrafoVehiculo, 'piezas' | 'uniones' | 'cables' | 'controles'> {
  const piezas: PiezaColocada[] = [
    ...bloquesCuerpo.map(([uid, x, z]) => ({ uid: p + uid, tipo: 'bloque', posicion: [x, 0.25, z + dz] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true })),
    { uid: p + 'r1', tipo: 'rueda-tren', posicion: [0.625, 0.25, 0.5 + dz], rotacion: [0, 180, 0], enGrilla: true },
    { uid: p + 'r2', tipo: 'rueda-tren', posicion: [-0.625, 0.25, 0.5 + dz], rotacion: [0, 0, 0], enGrilla: true },
    { uid: p + 'r3', tipo: 'rueda-tren', posicion: [0.625, 0.25, -0.5 + dz], rotacion: [0, 180, 0], enGrilla: true },
    { uid: p + 'r4', tipo: 'rueda-tren', posicion: [-0.625, 0.25, -0.5 + dz], rotacion: [0, 0, 0], enGrilla: true },
  ];
  const uniones: Union[] = [
    union(p + 'u1', 'fija', p + 'b1', 'x-', p + 'b2', 'x+'),
    union(p + 'u2', 'fija', p + 'b3', 'x-', p + 'b4', 'x+'),
    union(p + 'u3', 'fija', p + 'b5', 'x-', p + 'b6', 'x+'),
    union(p + 'u4', 'fija', p + 'b1', 'z-', p + 'b3', 'z+'),
    union(p + 'u5', 'fija', p + 'b3', 'z-', p + 'b5', 'z+'),
    union(p + 'u6', 'fija', p + 'b2', 'z-', p + 'b4', 'z+'),
    union(p + 'u7', 'fija', p + 'b4', 'z-', p + 'b6', 'z+'),
    union(p + 'u8', 'bisagra', p + 'b1', 'x+', p + 'r1', 'eje'),
    union(p + 'u9', 'bisagra', p + 'b2', 'x-', p + 'r2', 'eje'),
    union(p + 'u10', 'bisagra', p + 'b5', 'x+', p + 'r3', 'eje'),
    union(p + 'u11', 'bisagra', p + 'b6', 'x-', p + 'r4', 'eje'),
  ];
  const ruedas = ['r1', 'r2', 'r3', 'r4'].map((r) => p + r);
  if (!motor) return { piezas, uniones, cables: [], controles: ruedas.flatMap((r) => controles(r, ['frenar'])) };
  // BL-T8-CIERRE (BL-F8-VIVO 2): el piso bajo el motor y la batería va lastrado (400 kg/m³, +50 kg): el motor de 400 N·m sobre ruedas de 0,3 m pide 1333 N y, sin lastre,
  // el agarre del acero (0,35 × su peso) daba ~1300 N: la rueda de tren marcaba 102–104 % a fondo en cualquier tramo. Con lastre queda en ~90 %.
  for (const uid of ['b3', 'b4']) piezas.find((x) => x.uid === p + uid)!.parametros = { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 400 };
  piezas.push(
    { uid: p + 'm1', tipo: 'motor-electrico', posicion: [-0.25, 0.65, dz], rotacion: [0, 0, 0], enGrilla: true },
    { uid: p + 'e1', tipo: 'bateria', posicion: [0.25, 0.625, dz], rotacion: [0, 0, 0], enGrilla: true },
  );
  uniones.push(union(p + 'u12', 'fija', p + 'b4', 'y+', p + 'm1', 'base'), union(p + 'u13', 'fija', p + 'b3', 'y+', p + 'e1', 'base'));
  return {
    piezas,
    uniones,
    cables: [{ uid: p + 'c1', desde: p + 'e1', hasta: p + 'm1' }],
    controles: [...controles(p + 'm1', ['acelerar']), ...ruedas.flatMap((r) => controles(r, ['acelerar', 'frenar']))],
  };
}

/**
 * Opción 4a: un tren de 3 cuerpos en un solo vehículo (locomotora y dos vagones), unidos con rótula (uniones libres de BL-MEC, sin sistema nuevo).
 * Entre dos cuerpos va un bloque de enganche (`*k`) fijo a la cola del de adelante, con una rótula a la cabeza del de atrás: cada cuerpo sigue la curva por su cuenta.
 */
export const TREN_ROTULA_EJEMPLO: GrafoVehiculo = (() => {
  const partes = [cuerpo('', 0, true), cuerpo('v1', -2, false), cuerpo('v2', -4, false)];
  const enganche = (k: string, delante: string, dz: number, detras: string): { pieza: PiezaColocada; uniones: Union[] } => ({
    pieza: { uid: k, tipo: 'bloque', posicion: [0.25, 0.25, dz], rotacion: [0, 0, 0], enGrilla: true },
    uniones: [union(k + 'f', 'fija', delante + 'b5', 'z-', k, 'z+'), union(k + 'r', 'rotula', k, 'z-', detras + 'b1', 'z+')],
  });
  const k1 = enganche('k1', '', -1, 'v1');
  const k2 = enganche('k2', 'v1', -3, 'v2');
  return {
    nombre: 'Tren de tres cuerpos',
    piezas: [...partes.flatMap((x) => x.piezas), k1.pieza, k2.pieza],
    uniones: [...partes.flatMap((x) => x.uniones), ...k1.uniones, ...k2.uniones],
    cables: partes.flatMap((x) => x.cables),
    controles: partes.flatMap((x) => x.controles),
  };
})();

/** Opción 4b: una locomotora sola (un cuerpo con motor). */
export const LOCOMOTORA_EJEMPLO: GrafoVehiculo = { nombre: 'Locomotora', ...cuerpo('', 0, true) };
/** Opción 4b: un vagón solo (un cuerpo sin motor; sus ruedas solo frenan). */
export const VAGON_EJEMPLO: GrafoVehiculo = { nombre: 'Vagón', ...cuerpo('', 0, false) };

const plano = (id: string, grafo: GrafoVehiculo): PlanoGuardado => ({
  id,
  nombre: grafo.nombre,
  creado: '2026-12-05T00:00:00.000Z',
  actualizado: '2026-12-05T00:00:00.000Z',
  miniatura: null,
  vehiculo: { formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo },
});

/** Los planos que cita el convoy de ejemplo, guardados como cualquier otro plano (no cambian por ir en un convoy). */
export const PLANOS_CONVOY_EJEMPLO: PlanoGuardado[] = [plano('plano-locomotora', LOCOMOTORA_EJEMPLO), plano('plano-vagon', VAGON_EJEMPLO)];

/**
 * Opción 4b: una locomotora y dos vagones como creaciones aparte sobre el óvalo, en fila hacia adelante en la cuesta «a» y el recto «b», con sus enganches.
 * Los centros van a 1,8 m sobre la vía (1,6 m de largo con las ruedas + 0,2 m, menos que `DISTANCIA_ENGANCHE_M`): se enganchan solos al empezar. El mismo plano de vagón va dos veces.
 */
export const CONVOY_EJEMPLO: ConvoyEnVia = {
  creaciones: [
    { id: 'locomotora', plano: 'plano-locomotora', inicio: { tramo: 'b', distanciaM: 1, sentido: 1 } },
    { id: 'vagon-1', plano: 'plano-vagon', inicio: { tramo: 'a', distanciaM: Math.hypot(4, 0.5) - 0.8, sentido: 1 } },
    { id: 'vagon-2', plano: 'plano-vagon', inicio: { tramo: 'a', distanciaM: Math.hypot(4, 0.5) - 2.6, sentido: 1 } },
  ],
  enganches: [
    { id: 'g1', a: { creacion: 'locomotora', lado: 'atras' }, b: { creacion: 'vagon-1', lado: 'delante' }, fuerzaMaxN: FUERZA_ENGANCHE_DEFECTO_N },
    { id: 'g2', a: { creacion: 'vagon-1', lado: 'atras' }, b: { creacion: 'vagon-2', lado: 'delante' }, fuerzaMaxN: FUERZA_ENGANCHE_DEFECTO_N },
  ],
};

/** El escenario con el óvalo y el convoy de la opción 4b. */
export const ESCENARIO_CONVOY_EJEMPLO: EscenarioMundo = { ...ESCENARIO_VIA_EJEMPLO, id: 'convoy-ejemplo', nombre: 'Óvalo con convoy de ejemplo', convoy: CONVOY_EJEMPLO };
