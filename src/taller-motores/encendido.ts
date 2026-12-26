// Taller de motores (F21) · cuándo enciende cada cilindro. De la disposición, el ángulo y el cigüeñal salen los grados de encendido (0 a 720: dos vueltas) y la bancada de
// cada cilindro. De aquí salen el sonido (los pulsos del escape) y el dibujo (dónde va cada muñón). Puro.
import { adelantoDe, admiteDescanso, admiteOrden, deCarter, esDosTiempos, esGiratoria, esOpuesto, esRotativo, esTriangulo, type ConfigMotor } from './modelo';

/** `siempre`: desconectado. `a-ratos`: de los que descansan con poco gas. */
export type Sueno = 'no' | 'siempre' | 'a-ratos';

export type Eje = 0 | 1 | 2;
export interface CilindroEncendido {
  /** Número del cilindro, desde 1. */
  numero: number;
  /** Lado: 0 o 1 (en línea y en estrella, siempre 0; en una H, 0 arriba y 1 abajo). Decide a qué tubo de escape va. */
  bancada: 0 | 1;
  /** Puesto a lo largo del cigüeñal, desde 0. */
  puesto: number;
  /** Qué cigüeñal lo mueve: 0, o 1 el de abajo cuando hay dos. En un triángulo, 0 arriba a la izquierda, 1 arriba a la derecha y 2 abajo. */
  eje: Eje;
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

/** Un motor en X son cuatro bancos en un cigüeñal: arriba a la izquierda, arriba a la derecha, abajo a la derecha y abajo a la izquierda. Los cuatro cilindros de un puesto comparten muñón. */
const LADOS_X = [0, 1, 1, 0] as const;
/** Hacia dónde apunta cada muñón, por cilindros en cada banco. El de seis puestos es simétrico: no cabecea. */
const MUNONES_X: Record<number, number[]> = { 2: [0, 180], 3: [0, 120, 240], 4: [0, 180, 45, 225], 6: [0, 120, 240, 240, 120, 0] };
/** Entre todos los órdenes parejos que permiten esos muñones, el que más turna los lados. */
const ORDEN_X: Record<number, number[]> = {
  8: [3, 2, 4, 1, 8, 5, 7, 6],
  12: [4, 11, 6, 10, 5, 1, 8, 3, 7, 2, 9, 12],
  16: [7, 14, 11, 2, 8, 13, 12, 1, 16, 5, 4, 9, 15, 6, 3, 10],
  24: [14, 7, 3, 20, 13, 9, 2, 19, 15, 8, 1, 21, 17, 12, 4, 23, 18, 10, 5, 24, 16, 11, 6, 22],
};
const ORDEN_X12_ANCHO = [8, 3, 7, 2, 9, 1, 12, 4, 11, 6, 10, 5];
/** El ángulo entre bancos con el que una X enciende pareja: 90°, y con doce cilindros 60° o 120°. */
export const anguloIdealX = (cilindros: number, anguloV: number): number => (cilindros === 12 ? (anguloV < 90 ? 60 : 120) : 90);

/** Triángulo: cuánto después de la primera fila enciende cada una. La fila 0 es la de arriba; la 1, la de la derecha; la 2, la de la izquierda. */
const ENTRE_FILAS = [0, -40, 40] as const;
/** Hacia dónde gira cada cigüeñal: 1, como el motor; −1, al revés. En un triángulo el de abajo va al revés; si no, los pistones de las tres filas no podrían encontrarse. */
export const giraHacia = (c: Pick<ConfigMotor, 'disposicion'>, eje: Eje): 1 | -1 => (esTriangulo(c) && eje === 2 ? -1 : 1);
/** En qué fila de un triángulo va un cilindro, de 0 a 2. */
export const filaTriangulo = (cilindros: number, numero: number): number => Math.floor((numero - 1) / (cilindros / 3));

const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Grados que se corre la segunda bancada cuando el ángulo de la V no es un múltiplo del intervalo de encendido (0 si los muñones van partidos). */
export function desfaseV(anguloV: number, cilindros: number, partidos: boolean, ciclo = 720): number {
  if (partidos) return 0;
  const intervalo = ciclo / cilindros;
  return anguloV - Math.round(anguloV / intervalo) * intervalo;
}

type ParaEncender = Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'cilindros' | 'anguloV' | 'ciguenal' | 'munonesPartidos'> & Partial<Pick<ConfigMotor, 'orden' | 'duermen' | 'descansa' | 'giraEntera'>>;
type Puesto = Omit<CilindroEncendido, 'duerme' | 'eje'> & { eje?: Eje };

export function encendidos(c: ParaEncender): CilindroEncendido[] {
  const n = c.cilindros;
  const ciclo = cicloGrados(c);
  const paso = ciclo / n;
  const enX = c.disposicion === 'x';
  /** Lo que se corre la segunda bancada por un ángulo que no es el ideal; en una X, los bancos 2 y 4. */
  const corre = c.disposicion === 'v' || c.disposicion === 'w' ? desfaseV(c.anguloV, n, c.munonesPartidos, ciclo) : enX && !c.munonesPartidos ? c.anguloV - anguloIdealX(n, c.anguloV) : 0;
  const correDe = (x: Pick<Puesto, 'numero' | 'bancada'>) => ((enX ? bancoX(n, x.numero) % 2 : x.bancada) ? corre : 0);
  let r: Puesto[] = [];
  if (c.disposicion === 'rotativo') {
    // Los rotores van repartidos en el eje, primero los opuestos: con cuatro, 1-3-2-4.
    const orden = n === 4 ? [1, 3, 2, 4] : n === 6 ? [1, 3, 5, 2, 4, 6] : Array.from({ length: n }, (_, i) => i + 1);
    r = orden.map((numero, k) => ({ numero, bancada: 0, puesto: numero - 1, inclinacion: 0, enciende: k * paso }));
  } else if (esTriangulo(c)) {
    // Cada puesto lleva tres cilindros, uno por fila, y tres muñones que comparten. De ahí salen sus golpes: a 0, a 40 y a 320°. Con nueve o dieciocho cilindros los huecos se llenan y queda parejo.
    const m = n / 3;
    const orden = ORDEN_LINEA[m]!;
    r = orden.flatMap((p, k) => ENTRE_FILAS.map((g, fila) => ({ numero: p + fila * m, bancada: 0 as const, puesto: p - 1, inclinacion: 90 + 120 * fila, eje: fila as Eje, enciende: (k * ciclo) / m + g })));
  } else if (c.disposicion === 'linea' || esOpuesto(c)) {
    const orden = ORDEN_LINEA[n] ?? Array.from({ length: n }, (_, i) => i + 1);
    const cruzado = c.ciguenal === 'cruzado' && !esOpuesto(c) ? (n === 4 ? [0, 270, 450, 540] : n === 2 ? [0, 270] : null) : null;
    r = orden.map((numero, k) => ({ numero, bancada: 0, puesto: numero - 1, inclinacion: 0, enciende: cruzado?.[k] ?? k * paso }));
  } else if (c.disposicion === 'radial') {
    // Un solo muñón para todos: se enciende uno sí y uno no, dos vueltas a la estrella.
    // Con dos estrellas, la de atrás va volteada, en el muñón opuesto y a media fase: cada cilindro cae en el hueco de los de adelante.
    const filas = n % 2 ? 1 : 2;
    const m = n / filas;
    // Si la que gira es la estrella, sus cilindros pasan por el muñón en el otro sentido.
    const va = esGiratoria(c) ? -1 : 1;
    r = Array.from({ length: n }, (_, j) => {
      const atras = j >= m ? 1 : 0;
      const k = j % m;
      const i = (2 * k) % m;
      return { numero: i + 1 + atras * m, bancada: 0 as const, puesto: atras, inclinacion: (va * i * 360) / m + atras * 180, enciende: k * paso * filas + atras * 360 };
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
  } else if (enX) {
    const m = n / 4;
    const ideal = anguloIdealX(n, c.anguloV);
    const apunta = (banco: number, a: number) => [-a / 2, a / 2, 180 - a / 2, 180 + a / 2][banco]!;
    const orden = n === 12 && ideal === 120 ? ORDEN_X12_ANCHO : ORDEN_X[n]!;
    const banco = (numero: number) => bancoX(n, numero);
    const primero = apunta(banco(orden[0]!), ideal) - MUNONES_X[m]![(orden[0]! - 1) % m]!;
    r = orden.map((numero, k) => {
      const x = { numero, bancada: LADOS_X[banco(numero)]!, puesto: (numero - 1) % m, inclinacion: apunta(banco(numero), c.anguloV) };
      return { ...x, enciende: primero + k * paso + correDe(x) };
    });
  } else if (c.disposicion === 'h') {
    // Dos bóxer. El de abajo cae en los huecos del de arriba, o explota con él si van a la par; va una vuelta corrido, para que los de un mismo costado no vayan seguidos.
    const m = n / 2;
    const plano = encendidos({ disposicion: 'boxer', ciclo: 'cuatro', cilindros: m, anguloV: 180, ciguenal: 'normal', munonesPartidos: false });
    r = ([undefined, 1] as const).flatMap((eje) => plano.map(({ numero, puesto, inclinacion, enciende }) => ({ numero: numero + (eje ? m : 0), bancada: eje ?? 0, puesto, inclinacion, eje, enciende: enciende + (eje ? 360 + (c.ciguenal === 'cruzado' ? 0 : paso) : 0) })));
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
    const huecos = r.map((x) => mod(x.enciende - correDe(x), ciclo)).sort((a, b) => a - b);
    r = c.orden.map((numero, k) => {
      const x = r.find((y) => y.numero === numero)!;
      return { ...x, enciende: huecos[k]! + correDe(x) };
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
    .map((x) => ({ ...x, eje: x.eje ?? 0, duerme: fuera.has(x.numero) ? 'siempre' : turno++ % 2 && ratos ? 'a-ratos' : 'no' }));
}

/** Un pistón con el cigüeñal que lo mueve: hacia dónde apunta y a qué grados llega a su punto más alto. */
export type Piston = Omit<CilindroEncendido, 'duerme'>;
/** Todos los pistones que suben y bajan. En uno de pistones opuestos son dos por cilindro: el de abajo, que destapa el escape, va adelantado; el de arriba destapa la entrada. */
export function pistones(c: ParaEncender & Pick<ConfigMotor, 'adelantoGrados'>): Piston[] {
  const es = encendidos(c);
  if (!esOpuesto(c)) return es;
  const medio = adelantoDe(c) / 2;
  // En un triángulo, el pistón de la entrada cuelga del cigüeñal de la esquina siguiente.
  const enTres = esTriangulo(c);
  return es.flatMap((e) => [
    { ...e, eje: enTres ? e.eje : (1 as const), enciende: mod(e.enciende - medio, 360) },
    { ...e, inclinacion: e.inclinacion + 180, eje: enTres ? (((e.eje + 1) % 3) as Eje) : (0 as const), enciende: mod(e.enciende + medio, 360) },
  ]);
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

/** En qué banco de una X va un cilindro, de 0 a 3. */
export const bancoX = (cilindros: number, numero: number): number => Math.floor((numero - 1) / (cilindros / 4));

/** Los que encienden en cada vuelta no fallan al azar: el gas quemado que se queda adentro los hace encender a tandas. Al de pistones opuestos el soplador lo deja limpio. */
export interface Cojera {
  tipo: 'rotor' | 'dos-tiempos';
  /** Cilindros o rotores: con cuántos golpes se completa una vuelta. */
  de: number;
}
export const cojeraDe = (c: Pick<ConfigMotor, 'disposicion' | 'ciclo' | 'cilindros'>): Cojera | null => (esRotativo(c) ? { tipo: 'rotor', de: c.cilindros } : deCarter(c) ? { tipo: 'dos-tiempos', de: c.cilindros } : null);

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
  id: 'fabrica' | 'cruzado' | 'espejo' | 'turnados' | 'pares' | 'lados' | 'fila';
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
    const planos = c.disposicion === 'boxer' ? 1 : c.disposicion === 'h' ? 2 : 0;
    if (planos && c.cilindros / planos >= 8) pon('espejo', 'En espejo', 'Cada pistón sube a la vez que el que tiene enfrente: se compensan y casi no tiembla.', enEspejo(c.cilindros / planos, planos));
    pon('turnados', 'Turnados', 'Un golpe por lado, siempre: parejo y agudo.', a.flatMap((x, i) => [x, b[i]!]));
    if (a.length % 2 === 0) pon('pares', 'De dos en dos', 'Dos golpes por lado: galopa.', a.flatMap((x, i) => (i % 2 ? [] : [x, a[i + 1]!, b[i]!, b[i + 1]!])));
    pon('lados', 'Por lados', 'Primero un lado entero y luego el otro: suena a ráfagas.', [...a, ...b]);
  }
  pon('fila', 'En fila', 'Uno tras otro a lo largo del motor: cabecea.', suyo.map((x) => x.numero).sort((x, y) => x - y));
  return l;
}

/** En un motor plano, el que está enfrente enciende una vuelta después; de un puesto al siguiente se cambia de lado. Con dos planos, los de abajo caen en medio. */
function enEspejo(m: number, planos: number): number[] {
  const mitad = m / 2;
  const orden = ORDEN_LINEA[mitad]!;
  const plano = Array.from({ length: m }, (_, k) => orden[k % mitad]! + ((k % mitad) % 2 === (k < mitad ? 0 : 1) ? 0 : mitad));
  return plano.flatMap((x) => Array.from({ length: planos }, (_, p) => x + p * m));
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
