// Taller de motores (F21) · cuándo enciende cada cilindro. De la disposición, el ángulo y el cigüeñal salen los grados de encendido (0 a 720: dos vueltas) y la bancada de
// cada cilindro. De aquí salen el sonido (los pulsos del escape) y el dibujo (dónde va cada muñón). Puro.
import type { ConfigMotor } from './modelo';

export interface CilindroEncendido {
  /** Número del cilindro, desde 1. */
  numero: number;
  /** Bancada: 0 o 1 (en línea y en estrella, siempre 0). Decide a qué tubo de escape va. */
  bancada: 0 | 1;
  /** Puesto a lo largo del cigüeñal, desde 0. */
  puesto: number;
  /** Hacia dónde apunta el cilindro, en grados desde la vertical. */
  inclinacion: number;
  /** Grados de cigüeñal en que enciende, de 0 a 720. */
  enciende: number;
}

const ORDEN_LINEA: Record<number, number[]> = {
  1: [1],
  2: [1, 2],
  3: [1, 3, 2],
  4: [1, 3, 4, 2],
  5: [1, 2, 4, 5, 3],
  6: [1, 5, 3, 6, 2, 4],
  8: [1, 6, 2, 5, 8, 3, 7, 4],
  // En 10 y 12, un cilindro y su reflejo (1 y el último…) van a la par y encienden con una vuelta de diferencia: el cigüeñal no cabecea.
  10: [1, 8, 5, 7, 2, 10, 3, 6, 4, 9],
  12: [1, 9, 5, 11, 3, 7, 12, 4, 8, 2, 10, 6],
};
/** Orden 1-5-4-2-6-3-7-8: el del V8 de cigüeñal cruzado de referencia (1 a 4 en una bancada, 5 a 8 en la otra). */
const ORDEN_V8_CRUZADO = [1, 5, 4, 2, 6, 3, 7, 8];
const ORDEN_BOXER: Record<number, number[]> = { 2: [1, 2], 4: [1, 3, 2, 4], 6: [1, 6, 2, 4, 3, 5] };

const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Grados que se corre la segunda bancada cuando el ángulo de la V no es un múltiplo del intervalo de encendido (0 si los muñones van partidos). */
export function desfaseV(anguloV: number, cilindros: number, partidos: boolean): number {
  if (partidos) return 0;
  const intervalo = 720 / cilindros;
  return anguloV - Math.round(anguloV / intervalo) * intervalo;
}

export function encendidos(c: Pick<ConfigMotor, 'disposicion' | 'cilindros' | 'anguloV' | 'ciguenal' | 'munonesPartidos'>): CilindroEncendido[] {
  const n = c.cilindros;
  const paso = 720 / n;
  let r: CilindroEncendido[] = [];
  if (c.disposicion === 'linea') {
    const orden = ORDEN_LINEA[n] ?? Array.from({ length: n }, (_, i) => i + 1);
    const cruzado = c.ciguenal === 'cruzado' ? (n === 4 ? [0, 270, 450, 540] : n === 2 ? [0, 270] : null) : null;
    r = orden.map((numero, k) => ({ numero, bancada: 0, puesto: numero - 1, inclinacion: 0, enciende: cruzado?.[k] ?? k * paso }));
  } else if (c.disposicion === 'radial') {
    // Un solo muñón para todos: se enciende uno sí y uno no, dos vueltas a la estrella.
    // Con dos estrellas, la de atrás va volteada, en el muñón opuesto y a media fase: cada cilindro cae en el hueco de los de adelante.
    const filas = n % 2 ? 1 : 2;
    const m = n / filas;
    r = Array.from({ length: n }, (_, j) => {
      const atras = j >= m ? 1 : 0;
      const k = j % m;
      const i = (2 * k) % m;
      return { numero: i + 1 + atras * m, bancada: 0 as const, puesto: atras, inclinacion: (i * 360) / m + atras * 180, enciende: k * paso * filas + atras * 360 };
    });
  } else if (c.disposicion === 'boxer') {
    const orden = ORDEN_BOXER[n];
    if (orden) {
      r = orden.map((numero, k) => {
        // Con 4, los impares van a un lado; con 6, del 1 al 3.
        const b = (n === 6 ? (numero <= 3 ? 0 : 1) : numero % 2 ? 0 : 1) as 0 | 1;
        const puesto = n === 6 ? numero - 1 - (b ? 3 : 0) : Math.floor((numero - 1) / 2);
        return { numero, bancada: b, puesto, inclinacion: b ? 90 : -90, enciende: k * paso };
      });
    } else r = enV(n, 0, 180);
  } else if (n === 8 && c.ciguenal === 'cruzado') {
    const corre = desfaseV(c.anguloV, n, c.munonesPartidos);
    r = ORDEN_V8_CRUZADO.map((numero, k) => {
      const b = (numero <= 4 ? 0 : 1) as 0 | 1;
      return { numero, bancada: b, puesto: (numero - 1) % 4, inclinacion: (b ? 1 : -1) * (c.anguloV / 2), enciende: k * paso + (b ? corre : 0) };
    });
  } else r = enV(n, desfaseV(c.anguloV, n, c.munonesPartidos), c.anguloV);
  if (c.ciguenal === 'juntos') r = r.map((x, k) => ({ ...x, enciende: k * Math.min(12, 90 / n) }));
  return r.map((x) => ({ ...x, enciende: mod(x.enciende, 720) })).sort((a, b) => a.enciende - b.enciende);
}

/** Una V corriente: cada bancada es un motor en línea y la segunda enciende justo después de su pareja. */
function enV(n: number, corre: number, angulo: number): CilindroEncendido[] {
  const m = n / 2;
  const orden = ORDEN_LINEA[m] ?? Array.from({ length: m }, (_, i) => i + 1);
  const paso = 720 / n;
  return orden.flatMap((o, k) => [
    { numero: o, bancada: 0 as const, puesto: o - 1, inclinacion: -angulo / 2, enciende: 2 * k * paso },
    { numero: o + m, bancada: 1 as const, puesto: o - 1, inclinacion: angulo / 2, enciende: (2 * k + 1) * paso + corre },
  ]);
}

/** Los intervalos entre encendidos seguidos, en grados: todos iguales si el motor es parejo. */
export function intervalos(e: readonly CilindroEncendido[]): number[] {
  return e.map((x, i) => (i + 1 < e.length ? e[i + 1]!.enciende - x.enciende : 720 - x.enciende + e[0]!.enciende));
}

/**
 * Cuánto se llena un cilindro en un ciclo dado (1 es normal). Con levas bravas y poco gas, unos ciclos se llenan mal y otros casi fallan. El sonido y el temblor del dibujo
 * preguntan aquí: el cilindro que se oye fallar es el que sacude el bloque.
 */
export function llenaCiclo(ciclo: number, i: number, temblor: number, gas: number): number {
  let h = Math.imul(ciclo * 32 + i + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  const a = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  const cojea = temblor * (1 - Math.min(1, gas * 2.5));
  if (a < cojea * 0.28) return 0.2;
  return 1 + (0.03 + 0.45 * cojea) * (((a * 97) % 1) * 2 - 1);
}
