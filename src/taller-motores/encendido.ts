// Taller de motores (F21) · cuándo enciende cada cilindro. De la disposición, el ángulo y el cigüeñal salen los grados de encendido (0 a 720: dos vueltas) y la bancada de
// cada cilindro. De aquí salen el sonido (los pulsos del escape) y el dibujo (dónde va cada muñón). Puro.
import { admiteDescanso, admiteOrden, esDosTiempos, esRotativo, type ConfigMotor } from './modelo';

/** `siempre`: desconectado. `a-ratos`: de los que descansan con poco gas. */
export type Sueno = 'no' | 'siempre' | 'a-ratos';

export interface CilindroEncendido {
  /** Número del cilindro, desde 1. */
  numero: number;
  /** Bancada: 0 o 1 (en línea y en estrella, siempre 0). Decide a qué tubo de escape va. */
  bancada: 0 | 1;
  /** Puesto a lo largo del cigüeñal, desde 0. */
  puesto: number;
  /** Hacia dónde apunta el cilindro, en grados desde la vertical. */
  inclinacion: number;
  /** Grados de cigüeñal en que enciende, de 0 a 720 (de 0 a 360 si enciende en cada vuelta). */
  enciende: number;
  duerme: Sueno;
}

/** Cada cuántos grados vuelve a encender el mismo cilindro. Un rotor también da un golpe por vuelta del eje: gira a un tercio y tiene tres caras. */
export const cicloGrados = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo'>): 360 | 720 => (esRotativo(c) || esDosTiempos(c) ? 360 : 720);
/** Golpes de todo el motor en dos vueltas: los que daría un cuatro tiempos con esa cantidad de cilindros. */
export const golpesPorCiclo = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'cilindros'>): number => (c.cilindros * 720) / cicloGrados(c);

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
/** Lo que se abren las dos filas de cada bancada de un motor en W, en grados a cada lado. Los de verdad abren unos 7,5: aquí más, para que quepan sin correrlos del eje. */
const ABRE_W = 10.5;
/** Orden 1-5-4-2-6-3-7-8: el del V8 de cigüeñal cruzado de referencia (1 a 4 en una bancada, 5 a 8 en la otra). */
const ORDEN_V8_CRUZADO = [1, 5, 4, 2, 6, 3, 7, 8];
const ORDEN_BOXER: Record<number, number[]> = { 2: [1, 2], 4: [1, 3, 2, 4], 6: [1, 6, 2, 4, 3, 5] };

const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Grados que se corre la segunda bancada cuando el ángulo de la V no es un múltiplo del intervalo de encendido (0 si los muñones van partidos). */
export function desfaseV(anguloV: number, cilindros: number, partidos: boolean, ciclo = 720): number {
  if (partidos) return 0;
  const intervalo = ciclo / cilindros;
  return anguloV - Math.round(anguloV / intervalo) * intervalo;
}

type ParaEncender = Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'cilindros' | 'anguloV' | 'ciguenal' | 'munonesPartidos'> & Partial<Pick<ConfigMotor, 'orden' | 'duermen' | 'descansa'>>;
type Puesto = Omit<CilindroEncendido, 'duerme'>;

export function encendidos(c: ParaEncender): CilindroEncendido[] {
  const n = c.cilindros;
  const ciclo = cicloGrados(c);
  const paso = ciclo / n;
  /** Lo que se corre la segunda bancada por un ángulo que no es el ideal. */
  const corre = c.disposicion === 'v' || c.disposicion === 'w' ? desfaseV(c.anguloV, n, c.munonesPartidos, ciclo) : 0;
  let r: Puesto[] = [];
  if (c.disposicion === 'rotativo') {
    // Los rotores van repartidos en el eje, primero los opuestos: con cuatro, 1-3-2-4.
    const orden = n === 4 ? [1, 3, 2, 4] : n === 6 ? [1, 3, 5, 2, 4, 6] : Array.from({ length: n }, (_, i) => i + 1);
    r = orden.map((numero, k) => ({ numero, bancada: 0, puesto: numero - 1, inclinacion: 0, enciende: k * paso }));
  } else if (c.disposicion === 'linea') {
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
    } else r = enV(n, 0, 180, ciclo);
  } else if (n === 8 && c.ciguenal === 'cruzado') {
    r = ORDEN_V8_CRUZADO.map((numero, k) => {
      const b = (numero <= 4 ? 0 : 1) as 0 | 1;
      return { numero, bancada: b, puesto: (numero - 1) % 4, inclinacion: (b ? 1 : -1) * (c.anguloV / 2), enciende: k * paso + (b ? corre : 0) };
    });
  } else {
    r = enV(n, corre, c.anguloV, ciclo);
    // Una W son dos V angostas: en cada bancada los cilindros se turnan entre dos filas casi juntas.
    if (c.disposicion === 'w') r = r.map((x) => ({ ...x, inclinacion: x.inclinacion + (x.puesto % 2 ? ABRE_W : -ABRE_W) }));
  }
  if (c.orden?.length === n && admiteOrden(c)) {
    // Los golpes caen en los mismos huecos; lo que cambia es a quién le toca cada uno. El cigüeñal se forja para ese orden: el dibujo pone cada muñón donde haga falta.
    const huecos = r.map((x) => x.enciende - (x.bancada ? corre : 0)).sort((a, b) => a - b);
    r = c.orden.map((numero, k) => {
      const x = r.find((y) => y.numero === numero)!;
      return { ...x, enciende: huecos[k]! + (x.bancada ? corre : 0) };
    });
  }
  if (c.ciguenal === 'juntos') r = r.map((x, k) => ({ ...x, enciende: k * Math.min(12, 90 / n) }));
  const fuera = new Set(c.duermen);
  const ratos = c.descansa === true && admiteDescanso(c);
  let turno = 0;
  return r
    .map((x) => ({ ...x, enciende: mod(x.enciende, ciclo) }))
    .sort((a, b) => a.enciende - b.enciende)
    // Descansan uno sí y uno no, en el orden en que encienden: los que quedan siguen llevando el compás.
    .map((x) => ({ ...x, duerme: fuera.has(x.numero) ? 'siempre' : turno++ % 2 && ratos ? 'a-ratos' : 'no' }));
}

/** Una V corriente: cada bancada es un motor en línea y la segunda enciende justo después de su pareja. */
function enV(n: number, corre: number, angulo: number, ciclo: number): Puesto[] {
  const m = n / 2;
  const orden = ORDEN_LINEA[m] ?? Array.from({ length: m }, (_, i) => i + 1);
  const paso = ciclo / n;
  return orden.flatMap((o, k) => [
    { numero: o, bancada: 0 as const, puesto: o - 1, inclinacion: -angulo / 2, enciende: 2 * k * paso },
    { numero: o + m, bancada: 1 as const, puesto: o - 1, inclinacion: angulo / 2, enciende: (2 * k + 1) * paso + corre },
  ]);
}

/** Los intervalos entre encendidos seguidos, en grados: todos iguales si el motor es parejo. */
export function intervalos(e: readonly { enciende: number }[]): number[] {
  return e.map((x, i) => (i + 1 < e.length ? e[i + 1]!.enciende - x.enciende : 720 - x.enciende + e[0]!.enciende));
}

/** Un golpe del escape: cuándo cae en dos vueltas (0 a 720), por qué tubo sale y de qué cilindro es (su lugar en la lista de `encendidos`). */
export interface Pulso {
  enciende: number;
  bancada: 0 | 1;
  de: number;
  duerme: Sueno;
}

/** Todos los golpes de dos vueltas. El que enciende en cada vuelta sale dos veces. */
export function pulsos(c: ParaEncender): Pulso[] {
  const es = encendidos(c).map((e, de) => ({ enciende: e.enciende, bancada: e.bancada, de, duerme: e.duerme }));
  return cicloGrados(c) === 720 ? es : [...es, ...es.map((e) => ({ ...e, enciende: e.enciende + 360 }))];
}

/** Los que encienden en cada vuelta no fallan al azar: el gas quemado que se queda adentro los hace encender a tandas. */
export interface Cojera {
  tipo: 'rotor' | 'dos-tiempos';
  /** Cilindros o rotores: con cuántos golpes se completa una vuelta. */
  de: number;
}
export const cojeraDe = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'cilindros'>): Cojera | null => (esRotativo(c) ? { tipo: 'rotor', de: c.cilindros } : esDosTiempos(c) ? { tipo: 'dos-tiempos', de: c.cilindros } : null);

/** Un rotor da dos golpes buenos, uno flojo y falla: «brap». Un dos tiempos enciende fuerte una vuelta de cada dos o tres: «rin, din, din». */
const TANDAS = { rotor: [1.8, 1.25, 0.3, 0.05], 'dos-tiempos': [1.4, 0.18, 0.95, 0.15, 0.9, 0.2] };
function aTandas(ciclo: number, i: number, cojea: number, { tipo, de }: Cojera): number {
  const vuelta = 2 * ciclo + (i >= de ? 1 : 0);
  const cual = i % de;
  const l = TANDAS[tipo];
  // Cada ocho tandas se le va una vuelta: si fuera exacto, sonaría a máquina.
  const h = Math.imul((vuelta >> 5) + 7, 0x9e3779b1) >>> 28;
  // Los rotores respiran del mismo múltiple y van juntos; los cilindros de un dos tiempos, cada uno por su lado.
  const k = vuelta + h + (tipo === 'rotor' ? 0 : cual * 2);
  const a = (Math.imul(vuelta * 8 + cual + 1, 0x85ebca6b) >>> 16) / 65536;
  return 1 + Math.min(1, cojea * 1.3) * (l[k % l.length]! - 1) + 0.05 * (a - 0.5);
}

/**
 * Cuánto se llena un cilindro en un ciclo dado (1 es normal). Con levas bravas y poco gas, unos ciclos se llenan mal y otros casi fallan. El sonido y el temblor del dibujo
 * preguntan aquí: el cilindro que se oye fallar es el que sacude el bloque.
 */
export function llenaCiclo(ciclo: number, i: number, temblor: number, gas: number, cojera?: Cojera | null): number {
  if (cojera) return aTandas(ciclo, i, temblor * (1 - Math.min(1, gas * 2.5)), cojera);
  let h = Math.imul(ciclo * 32 + i + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  const a = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  const cojea = temblor * (1 - Math.min(1, gas * 2.5));
  if (a < cojea * 0.28) return 0.2;
  return 1 + (0.03 + 0.45 * cojea) * (((a * 97) % 1) * 2 - 1);
}

export interface OrdenPosible {
  id: 'fabrica' | 'cruzado' | 'turnados' | 'pares' | 'lados' | 'fila';
  nombre: string;
  nota: string;
  orden: number[];
}

/** Órdenes con nombre para este motor, sin repetir. El primero es el de fábrica, vacío. */
export function ordenesPosibles(c: ParaEncender): OrdenPosible[] {
  if (!admiteOrden(c)) return [];
  const suyo = encendidos({ ...c, orden: [], duermen: [] });
  const de = (b: 0 | 1) => suyo.filter((x) => x.bancada === b).map((x) => x.numero);
  const [a, b] = [de(0), de(1)];
  const l: OrdenPosible[] = [{ id: 'fabrica', nombre: 'El de fábrica', nota: 'El que trae este motor.', orden: [] }];
  const pon = (id: OrdenPosible['id'], nombre: string, nota: string, orden: number[]) => {
    const es = (x: number[]) => x.join();
    if (es(orden) !== es(suyo.map((x) => x.numero)) && !l.some((x) => es(x.orden) === es(orden))) l.push({ id, nombre, nota, orden });
  };
  if (b.length) {
    if (c.disposicion === 'v' && c.cilindros === 8) pon('cruzado', 'El otro V8', 'La otra manera de los V8 de cigüeñal cruzado: ronca distinto.', [1, 3, 7, 2, 6, 5, 4, 8]);
    pon('turnados', 'Turnados', 'Un golpe por lado, siempre: parejo y agudo.', a.flatMap((x, i) => [x, b[i]!]));
    if (a.length % 2 === 0) pon('pares', 'De dos en dos', 'Dos golpes por lado: galopa.', a.flatMap((x, i) => (i % 2 ? [] : [x, a[i + 1]!, b[i]!, b[i + 1]!])));
    pon('lados', 'Por lados', 'Primero un lado entero y luego el otro: suena a ráfagas.', [...a, ...b]);
  }
  pon('fila', 'En fila', 'Uno tras otro a lo largo del motor: cabecea.', suyo.map((x) => x.numero).sort((x, y) => x - y));
  return l;
}

/** Cuántos golpes seguidos, como mucho, salen por el mismo lado, contando que el ciclo se repite. */
export function seguidos(es: readonly Pick<CilindroEncendido, 'bancada' | 'duerme'>[]): number {
  const l = es.filter((x) => x.duerme !== 'siempre').map((x) => x.bancada);
  if (new Set(l).size < 2) return l.length;
  let mas = 0;
  let van = 0;
  for (let i = 0; i < l.length * 2; i++) {
    van = i && l[i % l.length] === l[(i - 1) % l.length] ? van + 1 : 1;
    mas = Math.max(mas, van);
  }
  return mas;
}
