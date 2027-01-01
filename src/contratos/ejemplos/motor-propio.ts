// Datos de ejemplo del contrato `motor-propio` (F24, BL-T24-CONTRATOS): un motor de cada forma rara, un carro con su transmisión completa, cómo se ve un motor en la prueba y copias a mala
// fe. SONIDO y DIBUJO trabajan con ellos sin esperar a FUERZA. Sale de los motores de fábrica y por eso trae código del taller de motores: se importa directo, no va en `index.ts`, para
// que nada de la carga inicial lo arrastre (D-210).
import { cajaDeChoqueM } from '../../catalogo/motor-propio';
import { chasisDeEscalera } from '../../catalogo/transmision-armada/ejemplo';
import { configPropia } from '../../motor-propio/limpiar';
import { DE_FABRICA, normalizar } from '../../taller-motores/modelo';
import { TONO_NORMAL, copiarTono, type Tono } from '../../taller-motores/receta';
import { ID_PIEZA_MOTOR_PROPIO, type EstadoMotorPropio, type MedidasMotorPropio, type MotorPropio, type RoturaMotorPropio } from '../motor-propio';
import type { Vec3 } from '../comunes';
import type { Giro } from '../transmision';
import type { GrafoVehiculo, PiezaColocada, Union } from '../vehiculo';

/** La copia de un motor de fábrica, con lo que mide y pesa. */
function copia(id: string, [ancho, alto, largo]: [number, number, number], masaKg: number, ciguenalM: number): MotorPropio {
  return { config: configPropia(normalizar(DE_FABRICA.find((m) => m.id === id)!.config)), cajaM: [ancho, alto, largo], ciguenalM, masaKg };
}

/** Las medidas y los pesos son los de `RD-88`; los de los tres últimos y la altura del cigüeñal de todos son de muestra: manda `medidasMotorM` del taller de motores. */
export const MOTORES_PROPIOS_EJEMPLO = {
  v8: copia('v8-cruzado', [0.71, 0.38, 0.61], 200, 0.14),
  rotativo: copia('rotativo', [0.34, 0.28, 0.36], 108, 0.14),
  estrella: copia('radial', [1.15, 1.14, 0.35], 695, 0.57),
  dosTiempos: copia('dos-tiempos', [0.18, 0.29, 0.16], 23, 0.07),
  v24: copia('v24', [0.76, 0.4, 1.48], 420, 0.14),
  triangulo: copia('triangulo', [1.31, 1.22, 1.23], 3950, 0.2),
  giratoria: copia('giratoria', [0.95, 0.95, 0.3], 150, 0.47),
  hibrido: copia('cuatro-electrico', [0.5, 0.55, 0.55], 180, 0.12),
  dragster: copia('dragster', [0.75, 0.7, 0.8], 250, 0.15),
} satisfies Record<string, MotorPropio>;

/** Un sonido armado en «Crear sonido»: más grave, con otro carácter mezclado y sin el aire de la toma. */
export const TONO_EJEMPLO: Tono = { ...copiarTono(TONO_NORMAL), mezcla: 'clasico', toque: { voz: 'agudo', cuanto: 0.35 }, perillas: { ...TONO_NORMAL.perillas, grave: 1.4, petardos: 0.5 }, apagadas: ['aspiracion'] };
export const MOTOR_CON_TONO_EJEMPLO: MotorPropio = { ...MOTORES_PROPIOS_EJEMPLO.v8, tono: TONO_EJEMPLO };

/** A qué altura va el giro del carro de ejemplo, en m, y dónde termina su motor. */
const GIRO_Y = 0.7;
const FONDO_MOTOR_Z = 0.75;
const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const atornillada = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ ...fija(uid, a, pa, b, pb), conector: { a: { id: pa, clase: 'brida' }, b: { id: pb, clase: 'brida' } } });
const giro = (uid: string, a: string, pa: string, b: string, pb: string): Giro => ({ uid, a: { pieza: a, brida: pa }, b: { pieza: b, brida: pb } });

/** La pieza del motor en `CARRO_MOTOR_PROPIO_EJEMPLO`. */
export const UID_MOTOR_PROPIO_EJEMPLO = 'm1';
/** El chasis de escalera con su V8 propio y la transmisión completa: acople, caja, cardán y diferencial, con las bridas en su sitio, y el tanque conectado al motor. */
export const CARRO_MOTOR_PROPIO_EJEMPLO: GrafoVehiculo = (() => {
  const g = chasisDeEscalera();
  const motor = MOTOR_CON_TONO_EJEMPLO;
  const [, alto, largo] = cajaDeChoqueM(motor.cajaM);
  const abajo = GIRO_Y - motor.ciguenalM;
  const una = (uid: string, tipo: string, posicion: Vec3, mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion: posicion.map((x) => Math.round(x * 1e4) / 1e4) as Vec3, rotacion: [0, 0, 0], enGrilla: false, ...mas });
  const base = abajo - 0.45;
  return {
    ...g,
    nombre: 'Carro con tu motor',
    piezas: [
      ...g.piezas.filter((p) => p.uid !== 'm1'),
      // Lo que sube el motor hasta la altura del acople.
      una('b4', 'bloque', [0, 0.45 + base / 2, 1], { parametros: { escala: [1, Math.round((base / 0.5) * 1e4) / 1e4, 1], ahusado: 0, densidadKgM3: 600 } }),
      una(UID_MOTOR_PROPIO_EJEMPLO, ID_PIEZA_MOTOR_PROPIO, [0, abajo + alto / 2, FONDO_MOTOR_Z + largo / 2], { motorPropio: motor }),
      una('a1', 'acople', [0, GIRO_Y, 0.625]),
      una('c2', 'caja-marchas', [0, GIRO_Y, 0.125]),
      una('c3', 'cardan', [0, 0.6468, -0.5], { rotacion: [-12.002, 0, 0], parametros: { escala: [1, 1, 0.511175], ahusado: 0, densidadKgM3: 7850 } }),
      una('d1', 'diferencial', [0, 0.5937, -1]),
    ],
    uniones: [
      ...g.uniones.filter((u) => u.uid !== 'u3'),
      fija('u3', 'b1', 'y+', 'b4', 'y-'),
      fija('u9', 'b4', 'y+', 'm1', 'apoyo-1'),
      atornillada('u10', 'm1', 'giro', 'a1', 'z+'),
      atornillada('u11', 'a1', 'z-', 'c2', 'z+'),
      atornillada('u12', 'c2', 'z-', 'c3', 'z+'),
      { uid: 'u13', tipo: 'fija', a: { pieza: 'b3', punto: 'libre', normal: [0, 1, 0] }, b: { pieza: 'd1', punto: 'base' }, ancla: [0, 0.45, -1] },
    ],
    giros: [giro('g1', 'd1', 'x+', 'r3', 'eje'), giro('g2', 'd1', 'x-', 'r4', 'eje'), giro('g3', 'c3', 'z-', 'd1', 'z+')],
  };
})();

// — En la prueba —

/** A fondo en tercera, con el turbo soplando y justo al entrar la marcha. */
export const ESTADO_EN_MARCHA_EJEMPLO: EstadoMotorPropio = {
  pieza: UID_MOTOR_PROPIO_EJEMPLO,
  estado: 'encendido',
  causa: '',
  rpm: 5200,
  grados: 187_345.5,
  gas: 1,
  aire: 0.97,
  par: 590,
  parJunto: 590,
  parMaxNm: 630,
  carga: 590 / 630,
  chispa: true,
  cortando: false,
  bar: 0.6,
  turbo: 0.6,
  compresor: 0,
  antilag: 0,
  chorro: 0,
  botella: 1,
  nitrosoS: null,
  electrico: 0,
  bateria: 1,
  descanso: 0,
  callada: false,
  flotan: 8100,
  dano: 0.05,
  esfuerzo: { uso: 0.72, cifras: { que: 'Vueltas', valor: 5200, limite: 7200, unidad: 'rpm' } },
  gastoLh: 96,
  marcha: 3,
  haciaMarcha: 3,
  cambiando: 0,
  subiendo: false,
  tiron: 0.3,
  golpeHolgura: 0.1,
  rpmCardan: 3600,
  velMs: 31,
  trenRoto: null,
  sostiene: 0,
  sucesos: ['engrana'],
};
/** Con el óxido nitroso entrando y media botella: 4,5 kg dan para 30 s a 250 hp. */
export const ESTADO_CON_NITROSO_EJEMPLO: EstadoMotorPropio = { ...ESTADO_EN_MARCHA_EJEMPLO, chorro: 1, botella: 0.5, nitrosoS: 15, sucesos: [] };
/** Roto en este mismo cuadro: todavía gira y ya no empuja. */
export const ESTADO_ROTO_EJEMPLO: EstadoMotorPropio = {
  ...ESTADO_EN_MARCHA_EJEMPLO,
  estado: 'roto',
  causa: 'Una biela se partió: giró más rápido de lo que aguantan las piezas.',
  rpm: 2400,
  gas: 0,
  aire: 0,
  par: 0,
  parJunto: 0,
  carga: 0,
  chispa: false,
  bar: 0,
  turbo: 0,
  dano: 1,
  esfuerzo: { uso: 1.11, cifras: { que: 'Vueltas', valor: 8000, limite: 7200, unidad: 'rpm' } },
  gastoLh: 0,
  sucesos: ['revienta'],
};
export const ROTURA_EJEMPLO: RoturaMotorPropio = { pieza: UID_MOTOR_PROPIO_EJEMPLO, causa: ESTADO_ROTO_EJEMPLO.causa };

// — A mala fe: nada de esto entra a un vehículo —

const B = MOTORES_PROPIOS_EJEMPLO.v8;
const con = (config: object): unknown => ({ ...B, config: { ...B.config, ...config } });
/** Copias que no valen: la pieza queda sin motor y el vehículo abre. */
export const MOTORES_A_MALA_FE: Record<string, unknown> = {
  nulo: null,
  texto: 'un V8',
  lista: [B],
  'sin config': { cajaM: B.cajaM, masaKg: 1, ciguenalM: 0 },
  'de otra versión': { ...B, version: 2 },
  'le falta un campo': { ...B, config: Object.fromEntries(Object.entries(B.config).filter(([k]) => k !== 'rpmCorte')) },
  'un campo heredado': { ...B, config: Object.create(B.config) },
  'número como texto': con({ cilindros: '8' }),
  'número no finito': con({ rpmCorte: Infinity }),
  'no es un número': con({ presionBar: NaN }),
  'número nulo, como sale de un JSON': con({ volanteKg: null }),
  'número enorme': con({ nitrosoHp: 1e300 }),
  'número negativo': con({ carreraMm: -80 }),
  'opción con HTML': con({ combustible: '<img src=x onerror=alert(1)>' }),
  'opción de los objetos': con({ disposicion: 'constructor' }),
  'sí o no como número': con({ antilag: 1 }),
  'orden larguísimo': con({ orden: new Array(100_000).fill(1) }),
  'orden con fracciones': con({ orden: [1.5, 2] }),
  'duermen que no es lista': con({ duermen: { length: 1e9 } }),
  'caja sin medidas': { ...B, cajaM: [1, 1] },
  'caja no finita': { ...B, cajaM: [1, NaN, 1] },
  'sin peso': { ...B, masaKg: undefined },
};
/** Sonidos que no valen: el motor queda, sin ellos. */
export const TONOS_A_MALA_FE: Record<string, unknown> = {
  nulo: null,
  'sin perillas': { ...TONO_EJEMPLO, perillas: undefined },
  'perilla fuera de lugar': { ...TONO_EJEMPLO, perillas: { ...TONO_EJEMPLO.perillas, grave: 1e9 } },
  'capas enormes': { ...TONO_EJEMPLO, capas: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`c${i}`, 1])) },
  'mezcla con HTML': { ...TONO_EJEMPLO, mezcla: '<b>' },
  'toque sin voz': { ...TONO_EJEMPLO, toque: { cuanto: 1 } },
  'apagadas que no son': { ...TONO_EJEMPLO, apagadas: [{}] },
};
