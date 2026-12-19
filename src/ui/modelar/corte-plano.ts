// Modelar de F11 (BL-VR-9): lo puro del modo «Plano» de Malla · Cuchilla. La Cuchilla tiene dos modos: «Libre» (por aristas o vértices elegidos, BL-T11-OPS-B)
// y «Plano», que quita de la pieza todo lo que queda de un lado de un plano. El plano se da «Por cara o eje» (X, Y, Z o una cara, distancia en mm,
// inclinación en grados, Invertir) o «Con una línea» (dos puntos en una vista exacta: el plano contiene la línea y la dirección de la vista, la regla de
// `cortarConLinea`). Aquí: los campos, los objetivos, el pedido del corte, la vista previa, la lectura y el dibujo del plano y su flecha (en m, marco del
// vehículo). Sin escena: se prueba en Node. El controlador (`controlador.ts`) lo engancha.
import type { Vec3 } from '../../contratos/comunes';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { IdCara, MallaPieza, ResultadoOperacion } from '../../contratos/malla';
import { volumenMallaMm3 } from '../../contratos/malla';
import type { PiezaColocada } from '../../contratos/vehiculo';
import {
  MOTIVOS_CORTE_PLANO,
  centroDeMalla,
  cortarPorPlano,
  cortarPorPlanoConEspejo,
  ladosDelPlano,
  normalUnitaria,
  planoPorCara,
  planoPorEje,
  planoPorLinea,
  type EjeCorte,
  type PedidoCortePlano,
} from '../../catalogo/malla/operaciones/plano';
import { vistaPreviaMoldear, type VistaPreviaPieza } from '../../editor/malla/booleanas';
import { localAVehiculoMm } from '../../editor/malla/pinceles';
import type { CampoHoja } from './hoja-modelar';

/** El modo de la Cuchilla: «Libre» (aristas o vértices) o «Plano». */
export type ModoCuchilla = 'libre' | 'plano';
/** Cómo se da el plano: por una cara o un eje, o con una línea en una vista exacta. */
export type ComoPlano = 'eje' | 'linea';

/** Lo abierto del modo Plano (va dentro de la operación en curso). Los puntos de la línea van en mm, marco de la pieza. */
export interface PlanoEnCurso {
  modo: ModoCuchilla;
  como: ComoPlano;
  invertir: boolean;
  linea: { aMm?: Vec3; bMm?: Vec3; vista?: Vec3 };
}

export const NOMBRE_MODO_CUCHILLA: Record<ModoCuchilla, string> = { libre: 'Libre', plano: 'Plano' };
export const NOMBRE_COMO_PLANO: Record<ComoPlano, string> = { eje: 'Por cara o eje', linea: 'Con una línea' };

/** Las medidas de partida del plano: por el centro, sin inclinar. Con una cara, la tajada de partida es de 100 mm. */
export const VALORES_PLANO = { distancia: 0, inclinacion: 0 } as const;
export const DISTANCIA_CARA_MM = 100;

export const CAMPOS_PLANO: Omit<CampoHoja, 'valor'>[] = [
  {
    id: 'distancia',
    nombre: 'Distancia',
    unidad: 'mm',
    min: -5000,
    max: 5000,
    paso: 10,
    queLoMueve: 'Corre el plano: desde el centro de la pieza por el eje, o hacia adentro desde la cara. Más hacia el lado de la flecha quita menos: la masa baja menos.',
  },
  {
    id: 'inclinacion',
    nombre: 'Inclinación',
    unidad: '°',
    min: -85,
    max: 85,
    paso: 5,
    queLoMueve: 'Inclina el plano (corte en bisel); 0° es derecho. Cambia cuánto se quita y la forma de la tapa.',
  },
];

/** Lo que se mueve el punto de la línea con cada flecha (mm), en el plano de la vista. */
export const PASO_PUNTO_LINEA_MM = 50;

/** El plano de partida al abrir la Cuchilla: Libre si hay 2 o más aristas o vértices elegidos; si no, Plano por el eje Y (o por la cara elegida). */
export function planoInicial(conPuntosLibres: boolean): PlanoEnCurso {
  return { modo: conPuntosLibres ? 'libre' : 'plano', como: 'eje', invertir: false, linea: {} };
}

/** Los objetivos del plano por cara o eje: los tres ejes y las caras con su nombre. Pura. */
export function objetivosPlano(caras: readonly { id: IdCara; nombre: string }[]): { id: string; nombre: string }[] {
  return [
    { id: 'eje:x', nombre: 'Eje X' },
    { id: 'eje:y', nombre: 'Eje Y' },
    { id: 'eje:z', nombre: 'Eje Z' },
    ...caras.map((c) => ({ id: `cara:${c.id}`, nombre: c.nombre })),
  ];
}

/** El objetivo de partida del plano: la cara elegida en la pieza, si hay una; si no, el eje Y. Pura. */
export function objetivoPlanoInicial(caraElegida: IdCara | null): string {
  return caraElegida === null ? 'eje:y' : `cara:${caraElegida}`;
}

/** Los campos del plano con sus valores. Pura. */
export function camposPlano(valores: Readonly<Record<string, number>>): CampoHoja[] {
  return CAMPOS_PLANO.map((c) => ({ ...c, valor: valores[c.id] ?? VALORES_PLANO[c.id as keyof typeof VALORES_PLANO] }));
}

/** Acota un campo del plano a su rango y paso entero. null si no es un campo del plano. Pura. */
export function acotarCampoPlano(id: string, valor: number): number | null {
  const c = CAMPOS_PLANO.find((x) => x.id === id);
  if (!c || !Number.isFinite(valor)) return null;
  return Math.min(c.max, Math.max(c.min, Math.round(valor)));
}

/** El pedido de corte por cara o eje, o el motivo. Pura. */
export function pedidoPorObjetivo(m: MallaPieza, objetivo: string, valores: Readonly<Record<string, number>>, invertir: boolean): PedidoCortePlano | { motivo: string } {
  const dist = valores.distancia ?? VALORES_PLANO.distancia;
  const inc = valores.inclinacion ?? VALORES_PLANO.inclinacion;
  const e = /^eje:([xyz])$/.exec(objetivo);
  if (e) return planoPorEje(m, e[1] as EjeCorte, dist, inc, invertir);
  const c = /^cara:(\d+)$/.exec(objetivo);
  if (c) return planoPorCara(m, Number(c[1]), dist, inc, invertir) ?? { motivo: 'esa cara ya no está' };
  return { motivo: 'elige un eje o una cara para el plano' };
}

/** El plano de la línea (sin elegir lado: la normal sale de línea × vista), o el motivo. Pura. */
export function pedidoPorLinea(linea: PlanoEnCurso['linea']): PedidoCortePlano | { motivo: string } {
  if (!linea.vista) return { motivo: 'pon una vista exacta (Frente, Izquierda, Arriba… teclas 1–6) para trazar la línea' };
  if (!linea.aMm || !linea.bMm) return { motivo: linea.aMm ? 'falta el segundo punto de la línea' : 'toca dos puntos para trazar la línea (o mueve el punto con las flechas y fíjalo con Intro)' };
  return planoPorLinea(linea.aMm, linea.bMm, linea.vista) ?? { motivo: 'traza una línea más larga (al menos 20 mm de través a la vista)' };
}

const volumen = (r: ResultadoOperacion) => (r.ok ? volumenMallaMm3(r.malla) : -1);

/**
 * Corta con la línea como `cortarConLinea`: se queda el lado más grande (se quita el más chico); con `invertir`, el otro. Devuelve el resultado y el pedido
 * con el lado que se quita (para dibujar la flecha). Pura.
 */
export function cortarConLineaMalla(
  m: MallaPieza,
  plano: PedidoCortePlano,
  invertir: boolean,
  cortar: (m: MallaPieza, p: PedidoCortePlano) => ResultadoOperacion,
): { resultado: ResultadoOperacion; pedido: PedidoCortePlano } {
  const otro: PedidoCortePlano = { puntoMm: plano.puntoMm, normal: [-plano.normal[0], -plano.normal[1], -plano.normal[2]] };
  const r1 = cortar(m, plano);
  // Si el plano no toca la pieza, de un lado «no corta» y del otro «se lo lleva todo»: se dice que no corta.
  if (!r1.ok && r1.motivo === MOTIVOS_CORTE_PLANO.todo) return { resultado: { ok: false, motivo: MOTIVOS_CORTE_PLANO.noCorta }, pedido: plano };
  if (!r1.ok && r1.motivo === MOTIVOS_CORTE_PLANO.noCorta) return { resultado: r1, pedido: plano };
  const r2 = cortar(m, otro);
  const queda1Mayor = volumen(r1) >= volumen(r2);
  // Sin invertir se queda el lado mayor; con invertir, el menor.
  const usa1 = invertir ? !queda1Mayor : queda1Mayor;
  return usa1 ? { resultado: r1, pedido: plano } : { resultado: r2, pedido: otro };
}

/**
 * La vista previa del modo Plano sobre una pieza (pasa a malla si hace falta, valida con el tope). `malla` es la de la pieza o la que tendrá. Con
 * `espejoEnSi`, corta también por el reflejo del plano en X = 0. Devuelve además el pedido con el lado que se quita (para el dibujo). Pura.
 */
export function previaPlano(
  p: PiezaColocada,
  d: DefinicionPieza | undefined,
  o: { objetivo: string; valores: Readonly<Record<string, number>>; plano: PlanoEnCurso },
  malla: MallaPieza,
  espejoEnSi = false,
): VistaPreviaPieza & { pedido: PedidoCortePlano | null } {
  const cortar = (m: MallaPieza, ped: PedidoCortePlano) => (espejoEnSi ? cortarPorPlanoConEspejo(m, ped) : cortarPorPlano(m, ped));
  const ped = o.plano.como === 'linea' ? pedidoPorLinea(o.plano.linea) : pedidoPorObjetivo(malla, o.objetivo, o.valores, o.plano.invertir);
  if ('motivo' in ped) {
    const v = vistaPreviaMoldear(p, d, (m) => ({ ok: true, malla: m }));
    return { resultado: { ok: false, motivo: ped.motivo }, antes: v.antes, pasoAMalla: false, pedido: null };
  }
  let usado = ped;
  const v = vistaPreviaMoldear(p, d, (m) => {
    if (o.plano.como !== 'linea') return cortar(m, ped);
    const r = cortarConLineaMalla(m, ped, o.plano.invertir, cortar);
    usado = r.pedido;
    return r.resultado;
  });
  return { ...v, pedido: usado };
}

const fmt = (n: number) => new Intl.NumberFormat('es', { maximumFractionDigits: 0 }).format(n).replace(/\u00a0/g, ' ');

/** La lectura del plano («Plano por el eje Y · 0 mm · 0°», «Plano con una línea · 2 puntos»). Pura. */
export function lecturaPlano(o: { objetivo: string; valores: Readonly<Record<string, number>>; plano: PlanoEnCurso }, nombreObjetivo: string): string {
  if (o.plano.como === 'linea') {
    const n = (o.plano.linea.aMm ? 1 : 0) + (o.plano.linea.bMm ? 1 : 0);
    return `Plano con una línea · ${n} de 2 puntos${o.plano.invertir ? ' · invertido' : ''}`;
  }
  const dist = o.valores.distancia ?? 0;
  const inc = o.valores.inclinacion ?? 0;
  return `Plano por ${nombreObjetivo.startsWith('Eje') ? `el eje ${nombreObjetivo.slice(4)}` : `la ${nombreObjetivo.toLowerCase()}`} · ${fmt(dist)} mm · ${fmt(inc)}°${o.plano.invertir ? ' · invertido' : ''}`;
}

/** El motivo del corte que marca un campo en rojo: si el plano no corta o se lo lleva todo, la distancia. Pura. */
export function camposMalosPlano(motivo: string | null): string[] {
  return motivo === MOTIVOS_CORTE_PLANO.noCorta || motivo === MOTIVOS_CORTE_PLANO.todo ? ['distancia'] : [];
}

// — Dibujo del plano —

/** El plano para dibujar, en m y marco del vehículo: las 4 esquinas de un cuadrado que cubre la pieza, y la flecha (de su centro al lado que se quita). */
export interface DibujoPlanoM {
  esquinas: [Vec3, Vec3, Vec3, Vec3];
  flecha: { desde: Vec3; hasta: Vec3 };
}

type Pose = Pick<PiezaColocada, 'posicion' | 'rotacion' | 'espejada'>;

/** El dibujo del plano de corte sobre la pieza (lo cubre con un 20 % de aire; la flecha mide un cuarto del lado). null sin plano. Pura. */
export function dibujoDelPlano(m: Pick<MallaPieza, 'vertices'>, pose: Pose, pedido: PedidoCortePlano | null): DibujoPlanoM | null {
  if (!pedido || !m.vertices.length) return null;
  const n = normalUnitaria(pedido.normal);
  const lados = ladosDelPlano(m, pedido);
  if (!n || !lados) return null;
  const c = centroDeMalla(m);
  let r = 0;
  for (const v of m.vertices) r = Math.max(r, Math.hypot(v.p[0] - c[0], v.p[1] - c[1], v.p[2] - c[2]));
  r = Math.max(r * 1.2, 50);
  const dc = (c[0] - pedido.puntoMm[0]) * n[0] + (c[1] - pedido.puntoMm[1]) * n[1] + (c[2] - pedido.puntoMm[2]) * n[2];
  const en: Vec3 = [c[0] - n[0] * dc, c[1] - n[1] * dc, c[2] - n[2] * dc];
  const ref: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalUnitaria([n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]])!;
  const w: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const punto = (a: number, b: number): Vec3 => [en[0] + (u[0] * a + w[0] * b) * r, en[1] + (u[1] * a + w[1] * b) * r, en[2] + (u[2] * a + w[2] * b) * r];
  const aM = (p: Vec3, dir = false): Vec3 => localAVehiculoMm(pose as Parameters<typeof localAVehiculoMm>[0], p, dir).map((x) => x / 1000) as Vec3;
  const largo = r / 2;
  return {
    esquinas: [aM(punto(-1, -1)), aM(punto(1, -1)), aM(punto(1, 1)), aM(punto(-1, 1))],
    flecha: { desde: aM(en), hasta: aM([en[0] + n[0] * largo, en[1] + n[1] * largo, en[2] + n[2] * largo]) },
  };
}

/** Un punto de la línea movido con las flechas por el plano de la vista: `derecha` y `arriba` son las direcciones de la pantalla (unitarias). Pura. */
export function moverPuntoLinea(p: Vec3, derecha: Vec3, arriba: Vec3, dx: number, dy: number, pasoMm = PASO_PUNTO_LINEA_MM): Vec3 {
  return [0, 1, 2].map((i) => Math.round(p[i]! + (derecha[i]! * dx + arriba[i]! * dy) * pasoMm)) as Vec3;
}

/** El punto de partida del cursor de la línea con teclado: el centro de la pieza (mm, marco de la pieza). Pura. */
export function cursorLineaInicial(m: Pick<MallaPieza, 'vertices'>): Vec3 {
  return centroDeMalla(m).map(Math.round) as Vec3;
}
