// Taller de motores (F21) · dónde va cada cosa de un motor: lo que miden y dónde quedan sus cilindros, cigüeñales, volante, escape y turbos, sacado de las medidas elegidas. Lo usan el dibujo
// (`armado.ts`) y `medidasMotorM`; por eso aquí no entra three.js. 1 unidad = 100 mm; el cigüeñal va en el origen, adelante es +Z y arriba +Y.
import { ROTOR_K, cilindradaCm3 } from './calculo';
import { llevaElectrico } from './electrico';
import { bancoX, encendidos, filaTriangulo, type CilindroEncendido, type Eje, type Piston } from './encendido';
import { dosCiguenales, esDosTiempos, esGiratoria, esOpuesto, esRotativo, esTriangulo, llevaTurbo, type ConfigMotor } from './modelo';

const RAD = Math.PI / 180;
export const MM = 0.01;

export interface Punto {
  x: number;
  y: number;
  z: number;
}

/** Dónde entra cada tubo en la boca del colector: en rueda; con siete o más, unos van por dentro. De arriba a abajo. */
export function haz(n: number, r: number): { x: number; y: number }[] {
  const dentro = n < 7 ? 0 : n < 9 ? 1 : n < 11 ? 2 : 3;
  const rueda = (k: number, minimo: number) => {
    const R = k < 2 ? minimo : Math.max(minimo, (r * 1.04) / Math.sin(Math.PI / k));
    return Array.from({ length: k }, (_, i) => {
      const a = (2 * Math.PI * (i + 0.5)) / k;
      return { x: R * Math.sin(a), y: R * Math.cos(a) };
    });
  };
  const l = rueda(dentro, 0);
  const R = dentro === 0 ? 0 : Math.hypot(l[0]!.x, l[0]!.y) + 2.08 * r;
  return [...l, ...rueda(n - dentro, n - dentro === 1 ? 0 : R)].sort((a, b) => b.y - a.y || a.x - b.x);
}

/** Lo que mide el haz por fuera, del centro al borde. */
export const radioHaz = (tubos: readonly { x: number; y: number }[], r: number): number => Math.max(...tubos.map((t) => Math.hypot(t.x, t.y))) + r;

export interface MedidasRotor {
  /** Del centro del rotor a una punta. */
  R: number;
  /** Lo que se aparta el centro del rotor del eje. */
  e: number;
  /** Ancho del rotor. */
  b: number;
  pared: number;
  /** La placa entre dos rotores. */
  placa: number;
}

export function medidasRotor(diametro: number, ancho: number): MedidasRotor {
  const R = diametro / 2;
  return { R, e: R / ROTOR_K, b: ancho, pared: R * 0.17, placa: R * 0.4 };
}

/** Radio y ancho del motor: con el doble de par, un cuarto más de radio. */
export function medidasElectrico(c: ConfigMotor): { radio: number; ancho: number } | null {
  if (!llevaElectrico(c)) return null;
  return { radio: 1.32 * Math.cbrt(c.electricoNm / 320), ancho: Math.max(0.35, 0.62 * Math.sqrt(c.electricoKw / 150)) };
}

/** Un par de rotores. `p1` y `p2`: radio donde uno rueda sobre el otro. `sube`: cuánto asoman los lóbulos. */
export interface ParRotores {
  n1: number;
  n2: number;
  p1: number;
  p2: number;
  sube: number;
  /** Grados que se retuerce el primero de punta a punta. */
  tuerce: number;
}

/** Los de lóbulos son iguales y casi rectos; en los de tornillo, uno de cuatro filos entra en otro de seis. `ancho`: de lado a lado de los dos juntos. */
export function parRotores(tipo: 'lobulos' | 'tornillo', ancho: number): ParRotores {
  const [n1, n2, tuerce, k] = tipo === 'lobulos' ? [3, 3, 50, 0.46] : [4, 6, 210, 0.26];
  // ancho = 2·p1 + 2·p2 + 2·sube, con los radios en la proporción de los lóbulos.
  const p1 = ancho / 2 / (1 + n2 / n1 + k);
  return { n1, n2, p1, p2: (p1 * n2) / n1, sube: k * p1, tuerce };
}

/** Los que tienen un solo lado de escape lo llevan a la derecha. En una H los lados son arriba (1) y abajo (−1). */
export const unSoloLado = (c: ConfigMotor) => c.disposicion === 'linea' || esOpuesto(c) || esRotativo(c);
export const enH = (c: ConfigMotor) => c.disposicion === 'h';
export const ladoDe = (c: ConfigMotor, e: Pick<CilindroEncendido, 'bancada'>): 1 | -1 => (enH(c) ? (e.bancada ? -1 : 1) : unSoloLado(c) || e.bancada ? 1 : -1);
export const conValle = (c: ConfigMotor) => c.disposicion === 'v' || c.disposicion === 'w' || c.disposicion === 'x';
export const dosBancadas = (c: ConfigMotor) => conValle(c) || c.disposicion === 'boxer' || enH(c);
/** Los que no llevan cola: cada tubo sopla por su lado. */
export const sinCola = (c: ConfigMotor) => c.disposicion === 'radial' || esTriangulo(c);
/** Con dos lados, los turbos se turnan. El primero de una H va arriba: abajo quedaría colgando. */
export const ladoTurbo = (c: ConfigMotor, k: number): 1 | -1 => (k % 2 === 0 === enH(c) ? 1 : -1);
/** Hacia qué costado de su cilindro sale el escape, para que el tubo no pase por encima del motor. */
export function fueraDe(c: ConfigMotor, e: CilindroEncendido): 1 | -1 {
  // Dando vueltas, por detrás: el viento se lleva el gas.
  if (esGiratoria(c)) return -1;
  if (enH(c)) return e.inclinacion > 0 === (e.eje === 1) ? 1 : -1;
  if (esTriangulo(c)) return -1;
  // En una X, los dos bancos de cada costado echan el gas al valle que queda entre ellos.
  if (c.disposicion === 'x') return e.bancada === 1 === Math.cos(e.inclinacion * RAD) > 0 ? 1 : -1;
  return e.bancada === 0 && c.disposicion !== 'linea' && c.disposicion !== 'radial' && !esOpuesto(c) ? -1 : 1;
}

/** Lo que mide y dónde queda lo principal. `es`: los cilindros, si ya los tiene quien llama. */
export function trazoDe(c: ConfigMotor, es: readonly CilindroEncendido[] = encendidos(c)) {
  const rotor = esRotativo(c) ? medidasRotor(c.diametroMm * MM, c.carreraMm * MM) : null;
  // En un rotativo, `d` solo da la talla de lo que va alrededor: ejes, patas y tubos.
  const d = rotor ? rotor.R * 0.85 : c.diametroMm * MM;
  const r = rotor ? rotor.e : (c.carreraMm * MM) / 2;
  const l = r * 2 * 1.65;
  const esRadial = c.disposicion === 'radial';
  const tri = esTriangulo(c);
  const esW = c.disposicion === 'w';
  const esX = c.disposicion === 'x';
  const opuesto = esOpuesto(c);
  const altoP = Math.max(d * 0.5, 0.25);
  const radioPin = Math.max(0.12, d * 0.2);
  // En estrella los cilindros no caben tan cerca del eje: se alejan hasta que no se pisan. En W, para que las dos filas quepan una al lado de la otra; en X, según lo que se abren los bancos.
  const abreX = Math.max(40, Math.min(c.anguloV, 180 - c.anguloV)) * RAD;
  const aleja = esX ? Math.max(0, r + altoP * 0.6 + (d * 0.56) / Math.tan(abreX / 2) - l) : esRadial ? Math.max(0, d * 0.62 / Math.sin(Math.PI / (c.cilindros > 9 ? c.cilindros / 2 : c.cilindros)) - l) : esW ? d * 0.5 : 0;
  const L = l + aleja;
  const arriba = rotor ? rotor.R + rotor.e + rotor.pared : r + L;
  const paso = rotor ? rotor.b + rotor.placa : d * (esW ? 0.84 : 1.18);
  const puestos = Math.max(...es.map((e) => e.puesto)) + 1;
  const largo = puestos * paso;
  const enPuesto = (p: number) => (p - (puestos - 1) / 2) * paso;
  /** Las bielas que comparten muñón van una al lado de la otra: dos en una V, cuatro en una X. */
  const z = (e: Piston) => enPuesto(e.puesto) + (esX ? (bancoX(c.cilindros, e.numero) - 1.5) * 0.13 * d : tri ? (filaTriangulo(c.cilindros, e.numero) - 1) * 0.13 * d : enH(c) ? Math.sign(e.inclinacion) * 0.11 * d : dosBancadas(c) ? (e.bancada ? 0.11 : -0.11) * d : 0);
  // — Dónde queda cada cigüeñal —
  const doble = dosCiguenales(c);
  const h = opuesto ? r + L + altoP * 0.5 + d * 0.06 : enH(c) ? Math.max(d * 0.74, (r + radioPin) * 1.12) : 0;
  /** Con tres, las esquinas de un triángulo: arriba a la izquierda, arriba a la derecha y abajo. */
  const enEje = (eje: Eje): [number, number] => (tri ? [[-h, h, 0][eje]!, (eje === 2 ? -2 : 1) * (h / Math.sqrt(3))] : [0, doble ? (eje ? -h : h) : 0]);
  /** Lo que baja el cigüeñal de más abajo. */
  const baja = tri ? (2 * h) / Math.sqrt(3) : h;
  /** Lo que ocupan, detrás del motor, los engranes que unen dos cigüeñales. */
  const zEngranes = -largo / 2 - d * 0.34;
  const electrico = medidasElectrico(c);
  const atrasEngranes = doble ? d * 0.34 : 0;
  /** Lo que se corre hacia atrás el volante, con la caja, para que quepan los engranes y el motor eléctrico. */
  const atras = atrasEngranes + (electrico ? electrico.ancho * 1.3 : 0);
  const entera = esGiratoria(c);
  // Una estrella giratoria no lleva volante, solo un plato que la une con la caja.
  const volanteKg = entera ? 4 : c.volanteKg;
  const radioVol = rotor ? rotor.R * (0.7 + 0.008 * volanteKg) : Math.min(arriba * 0.75, r * (esDosTiempos(c) || entera ? 1.15 : 1.5) + (esDosTiempos(c) ? 0.1 : 0.25) + 0.02 * volanteKg);
  const zElectrico = -largo / 2 - d * 0.42 - atrasEngranes - (electrico ? electrico.ancho * 0.58 : 0);
  const volante = { kg: volanteKg, radio: radioVol, ancho: 0.08 + 0.012 * volanteKg, z: -largo / 2 - d * 0.42 - atras };
  return { rotor, d, r, L, altoP, radioPin, arriba, paso, puestos, largo, h, baja, z, enPuesto, enEje, electrico, zEngranes, zElectrico, atras, volante, suelto: sinCola(c) };
}
export type Trazo = ReturnType<typeof trazoDe>;
type Talla = Pick<Trazo, 'd' | 'r' | 'h' | 'arriba' | 'largo' | 'suelto' | 'z'>;

/** En uno de pistones opuestos, a qué altura del centro está la entrada de aire (el escape, a la misma pero hacia abajo). */
export const yEntrada = (m: Pick<Talla, 'r' | 'd'>): number => m.r * 1.65 + m.d * 0.1;

/** Dónde está la boca del colector de un cilindro; en los que no llevan cola, la punta de su propio tubo. */
export function puntoColector(c: ConfigMotor, e: CilindroEncendido, m: Talla): Punto {
  if (esTriangulo(c)) {
    // De cada fila, por fuera y cerca de la esquina que la mueve: el tubo sale derecho y mira un poco hacia atrás.
    const fila = (e.inclinacion * Math.PI) / 180;
    const enFila = m.h - yEntrada(m);
    const k = e.eje;
    const sale = m.d * 1.55;
    return { x: [-m.h, m.h, 0][k]! + Math.sin(fila) * enFila + Math.sin(k * 120 * RAD) * sale, y: (k === 2 ? -2 : 1) * (m.h / Math.sqrt(3)) + Math.cos(fila) * enFila + Math.cos(k * 120 * RAD) * sale, z: m.z(e) - m.d * 0.3 };
  }
  if (m.suelto) {
    const a = (e.inclinacion + 180 / (c.cilindros > 9 ? c.cilindros / 2 : c.cilindros)) * RAD;
    return { x: Math.sin(a) * m.arriba, y: Math.cos(a) * m.arriba, z: -m.d * 0.9 };
  }
  const lado = ladoDe(c, e);
  const zz = -m.largo * 0.5 - m.d * 0.25;
  // Uno encima y otro debajo: entre los dos planos no cabe nada.
  if (enH(c)) return { x: 0, y: lado * (m.h + m.d * 1.5), z: zz };
  if (c.disposicion === 'x') return { x: lado * (Math.sin((c.anguloV / 2) * RAD) * m.arriba + m.d * 0.9), y: 0, z: zz };
  if (esOpuesto(c)) return { x: m.d * 1.35, y: -yEntrada(m) - m.d * 0.9, z: zz };
  if (esRotativo(c)) return { x: m.arriba * 1.12, y: m.arriba * 0.42, z: -m.largo * 0.5 - m.d * 0.25 };
  const abre = c.disposicion === 'v' || c.disposicion === 'w' ? Math.sin((c.anguloV / 2) * RAD) * m.arriba * 0.75 : c.disposicion === 'boxer' ? m.arriba * 0.72 : 0;
  return { x: lado * (abre + m.d * 1.35), y: c.disposicion === 'boxer' ? -m.d * 1.05 : m.d * 0.1, z: -m.largo * 0.5 - m.d * 0.25 };
}

/** Por dónde va el escape de un lado: el haz de tubos, el colector y, si lleva, sus turbos. */
export interface RutaEscape {
  /** Boca del colector. Los tubos llegan de +Z y sale hacia −Z. */
  boca: Punto;
  tubos: { x: number; y: number }[];
  /** Radio de los tubos de cada cilindro y de la salida del colector. */
  r: number;
  sale: number;
  cono: number;
  rt: number;
  /** Centro de la turbina de cada turbo de este lado. */
  turbinas: Punto[];
  /** Donde empieza la cola. */
  cola: Punto;
}

export function rutaEscape(c: ConfigMotor, es: readonly CilindroEncendido[], lado: number, m: Talla): RutaEscape {
  const enLinea = unSoloLado(c);
  const n = es.filter((e) => ladoDe(c, e) === lado).length;
  const r = Math.max(0.09, Math.min(m.d * 0.2, c.escapeDiametroMm * MM * 0.28));
  const tubos = haz(n, r);
  const R = radioHaz(tubos, r);
  const boca = puntoColector(c, { ...es[0]!, bancada: lado > 0 === enH(c) ? 0 : 1 }, m);
  if (enH(c)) boca.y += lado * Math.max(0, R - m.d * 0.4);
  else boca.x += lado * Math.max(0, R - m.d * 0.4);
  const cuantos = !llevaTurbo(c) ? 0 : enLinea ? c.turbos : Array.from({ length: c.turbos }, (_, k) => ladoTurbo(c, k)).filter((s) => s === lado).length;
  // Del tamaño que pide el aire de este motor, repartido entre los turbos.
  const rt = (0.32 + 0.0075 * c.turboTamano) * Math.cbrt(cilindradaCm3(c) / Math.max(1, c.turbos) / 2000) ** 0.9;
  const cola = c.escapeDiametroMm * MM * 0.5;
  const sale = cuantos ? Math.min(cola, rt * 0.32) : cola;
  const cono = Math.min(m.d * 1.7, Math.max(m.d * 0.55, 2.4 * Math.abs(R - sale)));
  const fin = { ...boca, z: boca.z - cono };
  // El codo sube por fuera y entra de lado al caracol: el gas hace girar la turbina.
  const alto = Math.max(rt * 1.95, R + rt * 1.35);
  const turbinas = Array.from({ length: cuantos }, (_, k) => ({ x: fin.x + lado * rt * 0.75, y: fin.y + (enH(c) ? lado : 1) * (alto + k * rt * 2.75), z: fin.z - sale * 1.7 }));
  return { boca, tubos, r, sale, cono, rt, turbinas, cola: cuantos ? { ...turbinas[0]!, z: turbinas[0]!.z - rt * 0.3 } : fin };
}

/** Más grande cuanto más aire tiene que meter. */
export function tallaCompresor(c: ConfigMotor, d: number): { talla: number; alto: number } {
  const talla = Math.min(1.5, 0.82 + 0.2 * c.presionBar);
  return { talla, alto: d * 0.78 * talla };
}

/** Dónde va el compresor, visto de frente: encima de una V, al costado de uno en línea y en la nariz de una estrella. `rc`: el radio del caracol, si es centrífugo. */
export function sitioCompresor(c: ConfigMotor, m: Talla): { x: number; y: number; rc: number; deLado: boolean } {
  const { d } = m;
  const { talla, alto } = tallaCompresor(c, d);
  const enV = conValle(c);
  const deLado = c.disposicion === 'linea' || (esOpuesto(c) && !m.suelto);
  const encima = enH(c) ? m.h + d * 2.6 : enV ? Math.cos((c.anguloV / 2) * RAD) * m.arriba * 0.95 + (c.anguloV < 70 ? d * 1.1 : d * 0.35) : c.disposicion === 'boxer' ? d * 1.3 : 0;
  const rc = d * 0.5 * talla * (m.suelto ? 1.5 : 1);
  const x = deLado ? -d * 1.35 - alto * 0.5 : 0;
  const y = m.suelto ? 0 : esOpuesto(c) ? yEntrada(m) : c.disposicion === 'linea' ? m.arriba * 0.72 : esRotativo(c) ? m.arriba + alto * 0.62 : encima + alto * 0.12;
  if (c.compresorTipo !== 'centrifugo' || m.suelto) return { x, y, rc, deLado };
  // En una V cabe en el valle; en los demás va a un costado.
  if (enV) return { x: 0, y: encima + rc * 0.35, rc, deLado };
  if (enH(c)) return { x: 0, y: encima - d * 0.2, rc, deLado };
  return { x: -d * (deLado ? 1.5 : 1.25), y: Math.max(y, rc * 1.6), rc, deLado };
}
