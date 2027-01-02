// Taller de motores (F21) · «Manejar»: los relojes del tablero. Salen del motor puesto: hasta dónde llega el cuentavueltas, dónde empieza el rojo, hasta cuánto marca el velocímetro y si lleva
// reloj de turbo. Lo fijo se pinta una vez; lo que cambia, aparte.
import { llevaCompresor, llevaTurbo, type ConfigMotor } from '../../modelo';
import { HP_POR_KW, type ResultadoMotor } from '../../calculo';
import { resisteN } from '../../tren-motriz';
import { diceAgarre } from '../despeja';
import { UNIDADES, leida, type Unidad } from '../unidades';
import { lienzo } from './texturas';

export type EstiloReloj = 'clasico' | 'americano' | 'aluminio';

export interface Escala {
  corte: number;
  /** Las vueltas de más potencia: ahí empieza el ámbar. */
  potenciaRpm: number;
  /** Cuentavueltas, en miles. */
  rpmMax: number;
  rpmPaso: number;
  /** Lo más que corre con este motor y esta caja, y hasta dónde marca. */
  topeKmh: number;
  kmhMax: number;
  /** En qué se lee, y lo último y el paso de los números de esa cara. */
  unidad: Unidad;
  velMax: number;
  velPaso: number;
  /** Presión que alcanza el turbo o el compresor, en bar; 0 si no lleva. */
  bar: number;
  soplador: 'turbo' | 'compresor';
  estilo: EstiloReloj;
}

/** Lo más que corre: donde la potencia ya no le gana al aire, o donde la marcha más larga llega al corte. */
export function topeMs(c: ConfigMotor, r: ResultadoMotor): number {
  const larga = Math.min(...c.marchas) * c.relacionFinal;
  const porMarcha = (c.rpmCorte * Math.PI * c.radioRuedaM) / 30 / larga;
  const w = r.potenciaKW * 1000 * 0.88;
  let v = 1;
  while (v < 160 && resisteN(c.masaCarroKg, v) * v < w) v += 0.25;
  return Math.min(porMarcha, v);
}

const sube = (v: number, paso: number) => Math.ceil(v / paso - 1e-9) * paso;

export function escalaDe(c: ConfigMotor, r: ResultadoMotor, unidad: Unidad = 'kmh'): Escala {
  const corte = c.rpmCorte;
  const rpmPaso = corte > 12500 ? 2 : corte < 1600 ? 0.2 : corte < 3400 ? 0.5 : 1;
  const tope = topeMs(c, r);
  const topeKmh = tope * 3.6;
  const lee = leida(tope, unidad);
  const velPaso = lee * 1.04 > 400 ? 40 : lee < 130 ? 10 : 20;
  const velMax = Math.max(6 * velPaso, sube(lee * 1.04, 2 * velPaso));
  const bar = llevaTurbo(c) || llevaCompresor(c) ? Math.max(0, ...r.curva.map((p) => p.presionBar)) : 0;
  return {
    corte,
    potenciaRpm: Math.min(r.rpmPotencia || corte * 0.9, corte * 0.97),
    rpmMax: sube((corte * 1.055) / 1000, rpmPaso),
    rpmPaso,
    topeKmh,
    kmhMax: velMax / UNIDADES[unidad].porKmh,
    unidad,
    velMax,
    velPaso,
    bar,
    soplador: llevaTurbo(c) ? 'turbo' : 'compresor',
    estilo: bar > 0 || r.potenciaKW * HP_POR_KW > 900 ? 'americano' : corte >= 8000 ? 'aluminio' : 'clasico',
  };
}

/** Lo que se lee en este momento. */
export interface Lectura {
  rpm: number;
  kmh: number;
  marcha: string;
  bar: number;
  aceiteC: number;
  aguaC: number;
  /** Cuánto de su agarre usan las llantas, en %. */
  agarre: number;
}

type Lapiz = CanvasRenderingContext2D;
const F = (peso: string, px: number) => `${peso} ${px}px "Barlow Semi Condensed","Arial Narrow",Arial,sans-serif`;
/** Los números con coma, como en el resto del juego. */
const coma = (v: number, dec = 0) => v.toFixed(dec).replace('.', ',');

const ESTILO: Record<EstiloReloj, { cara: [string, string]; aro: string[]; tinta: string; aguja: string; num: string }> = {
  clasico: { cara: ['#17191c', '#08090a'], aro: ['#f2f4f5', '#6b7176', '#dfe3e5', '#4c5156'], tinta: '#f3f1ea', aguja: '#ff3b1f', num: '600' },
  americano: { cara: ['#101417', '#050607'], aro: ['#3a3f44', '#0f1113', '#5a6066', '#14171a'], tinta: '#dff1ff', aguja: '#ff2a2a', num: 'italic 600' },
  aluminio: { cara: ['#1b1d20', '#0b0c0d'], aro: ['#fbfcfd', '#9aa1a7', '#ffffff', '#7a8187'], tinta: '#f6f6f4', aguja: '#ff4a26', num: '500' },
};
export const colorAguja = (e: EstiloReloj): string => ESTILO[e].aguja;

/** La aguja barre 270°: de abajo a la izquierda a abajo a la derecha. */
const A0 = (135 * Math.PI) / 180;
const BARRE = (270 * Math.PI) / 180;
export const anguloAguja = (v: number, max: number): number => A0 + BARRE * Math.min(1.02, Math.max(0, v / max));

/** El cuadro mide el doble de ancho que de alto. Dónde va cada reloj, en partes de su alto. */
export const CENTRO = { izq: 0.444, der: 1.556, y: 0.52, radio: 0.43 } as const;
export const LUCES = 9;
export const luzEn = (i: number): [number, number] => [1 + (i - (LUCES - 1) / 2) * 0.031, 0.13];
/** Cuántas luces de cambio van prendidas: se llenan entre la potencia máxima y el corte. */
export const lucesDe = (e: Escala, rpm: number): number => Math.round(Math.min(1, Math.max(0, (rpm - e.potenciaRpm * 0.86) / (e.corte * 0.99 - e.potenciaRpm * 0.86))) * LUCES);
export const COLOR_LUZ = (i: number): string => (i < 4 ? '#3fd36b' : i < 7 ? '#ffb11f' : '#ff2f24');

interface Cara {
  max: number;
  paso: number;
  mini: number;
  /** Un número cada tantas rayas grandes. */
  salta: number;
  rojo?: number;
  ambar?: number;
  rotulo: string;
  letra: number;
}

function cara(x: Lapiz, cx: number, cy: number, R: number, estilo: EstiloReloj, o: Cara): void {
  const E = ESTILO[estilo];
  const an = (v: number) => anguloAguja(v, o.max);
  x.save();
  x.translate(cx, cy);
  const disco = (r: number, color: string | CanvasGradient) => {
    x.fillStyle = color;
    x.beginPath();
    x.arc(0, 0, r, 0, 6.3);
    x.fill();
  };
  const aro = x.createConicGradient(0.6, 0, 0);
  [...E.aro, E.aro[0]!].forEach((c, i, l) => aro.addColorStop(i / (l.length - 1), c));
  disco(R, aro);
  disco(R * 0.945, '#050607');
  const fondo = x.createRadialGradient(0, -R * 0.3, R * 0.1, 0, 0, R * 0.93);
  fondo.addColorStop(0, E.cara[0]);
  fondo.addColorStop(1, E.cara[1]);
  disco(R * 0.925, fondo);
  const arco = (a: number, b: number, r: number, w: number, c: string) => {
    x.strokeStyle = c;
    x.lineWidth = w;
    x.beginPath();
    x.arc(0, 0, r, an(a), an(b));
    x.stroke();
  };
  if (o.ambar && o.rojo) arco(o.ambar, o.rojo, R * 0.885, R * 0.028, '#d9921a');
  if (o.rojo) arco(o.rojo, o.max, R * 0.865, R * 0.07, '#d4201c');
  const n = Math.round(o.max / o.paso) * o.mini;
  for (let i = 0; i <= n; i++) {
    const v = (i / o.mini) * o.paso;
    const a = an(v);
    const grande = i % o.mini === 0;
    const media = !grande && i % (o.mini / 2) === 0;
    const r0 = R * (grande ? 0.77 : media ? 0.82 : 0.852);
    x.strokeStyle = o.rojo && v >= o.rojo - 1e-6 ? '#ffd9d2' : E.tinta;
    x.lineWidth = R * (grande ? 0.022 : media ? 0.014 : 0.008);
    x.beginPath();
    x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    x.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
    x.stroke();
    if (!grande || (i / o.mini) % o.salta) continue;
    x.fillStyle = o.rojo && v >= o.rojo ? '#ff5a48' : E.tinta;
    x.font = F(E.num, R * o.letra);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(coma(v, v % 1 ? 1 : 0), Math.cos(a) * R * 0.635, Math.sin(a) * R * 0.635 + R * 0.008);
  }
  x.fillStyle = E.tinta;
  x.globalAlpha = 0.72;
  x.font = F('500', R * 0.092);
  x.fillText(o.rotulo, 0, -R * 0.34);
  x.restore();
}

/** Lo que no cambia: las dos caras con sus números, su ámbar y su rojo. */
export function cuadroFijo(H: number, e: Escala): HTMLCanvasElement {
  return lienzo(2 * H, H, (x) => {
    const f = x.createLinearGradient(0, 0, 0, H);
    f.addColorStop(0, '#0c0e10');
    f.addColorStop(1, '#030404');
    x.fillStyle = f;
    x.fillRect(0, 0, 2 * H, H);
    const R = H * CENTRO.radio;
    cara(x, H * CENTRO.izq, H * CENTRO.y, R, e.estilo, { max: e.rpmMax, paso: e.rpmPaso, mini: 10, salta: 1, rojo: e.corte / 1000, ambar: e.potenciaRpm / 1000, rotulo: '1/min × 1000', letra: e.rpmMax / e.rpmPaso > 9 ? 0.16 : 0.2 });
    cara(x, H * CENTRO.der, H * CENTRO.y, R, e.estilo, { max: e.velMax, paso: e.velPaso, mini: 4, salta: 2, rotulo: UNIDADES[e.unidad].nombre, letra: 0.15 });
    for (let i = 0; i < LUCES; i++) {
      const [a, b] = luzEn(i);
      x.fillStyle = '#1d2124';
      x.beginPath();
      x.arc(a * H, b * H, H * 0.014, 0, 6.3);
      x.fill();
    }
  });
}

/** Un reloj chico de arco. `caliente`: desde dónde es demasiado. */
function chico(x: Lapiz, cx: number, cy: number, R: number, o: { v: number; max: number; rotulo: string; texto: string; color: string; caliente: number }): void {
  x.save();
  x.translate(cx, cy);
  const a = (q: number) => ((150 + 240 * q) * Math.PI) / 180;
  const arco = (r: number, desde: number, hasta: number, w: number, c: string) => {
    x.strokeStyle = c;
    x.lineWidth = w;
    x.beginPath();
    x.arc(0, 0, r, a(desde), a(hasta));
    x.stroke();
  };
  x.lineCap = 'round';
  arco(R, 0, 1, R * 0.13, 'rgba(255,255,255,.14)');
  arco(R, 0, Math.min(1, Math.max(0.001, o.v / o.max)), R * 0.13, o.color);
  arco(R * 1.14, Math.min(1, o.caliente / o.max), 1, R * 0.05, '#d4201c');
  x.fillStyle = '#f3f1ea';
  x.textAlign = 'center';
  x.font = F('600', R * 0.62);
  x.fillText(o.texto, 0, R * 0.2);
  x.globalAlpha = 0.7;
  x.font = F('500', R * 0.36);
  x.fillText(o.rotulo, 0, R * 0.86);
  x.restore();
}

/** Lo que cambia, sin las agujas ni las luces. */
export function cuadroVivo(x: Lapiz, H: number, e: Escala, d: Lectura): void {
  x.clearRect(0, 0, 2 * H, H);
  const R = H * CENTRO.radio;
  const y = H * CENTRO.y;
  const dice = (t: string, cx: number, cy: number, font: string, color = '#f3f1ea', alfa = 1) => {
    x.globalAlpha = alfa;
    x.fillStyle = color;
    x.font = font;
    x.fillText(t, cx, cy);
    x.globalAlpha = 1;
  };
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  dice(d.marcha, H * CENTRO.izq, y + R * 0.56, F('600', R * 0.46), d.rpm > e.potenciaRpm ? '#ff5a48' : undefined);
  dice(String(Math.round(d.kmh * UNIDADES[e.unidad].porKmh)), H * CENTRO.der, y + R * 0.47, F('600', R * 0.45));
  dice(UNIDADES[e.unidad].nombre, H * CENTRO.der, y + R * 0.74, F('500', R * 0.095), undefined, 0.65);
  x.textBaseline = 'alphabetic';
  const g = H * 0.105;
  if (e.bar) chico(x, H, H * 0.345, g, { v: Math.max(0, d.bar), max: e.bar * 1.2, rotulo: `bar de ${e.soplador === 'turbo' ? 'turbo' : 'soplo'}`, texto: coma(Math.max(0, d.bar), 1), color: '#5fc4ff', caliente: e.bar * 1.02 });
  else {
    dice('Agarre', H, H * 0.28, F('500', H * 0.05), undefined, 0.7);
    const como = diceAgarre(d.agarre);
    dice(como, H, H * 0.37, F('600', H * (como === 'bien' ? 0.07 : 0.085)), { bien: undefined, 'al límite': '#ffb11f', derrapa: '#ff5a48' }[como], como === 'bien' ? 0.75 : 1);
  }
  chico(x, H, H * 0.66, g, { v: d.aceiteC - 50, max: 100, rotulo: 'aceite', texto: `${Math.round(d.aceiteC)}°`, color: '#ffb11f', caliente: 80 });
  dice(`Agua ${Math.round(d.aguaC)} °C`, H, H * 0.9, F('500', H * 0.045), undefined, 0.65);
}

/** Las agujas y las luces, para el recuadro plano; en la cabina son piezas de verdad. */
export function cuadroAgujas(x: Lapiz, H: number, e: Escala, d: Lectura): void {
  const R = H * CENTRO.radio;
  for (const [cx, v, max] of [[CENTRO.izq, d.rpm / 1000, e.rpmMax], [CENTRO.der, d.kmh, e.kmhMax]] as const) {
    x.save();
    x.translate(cx * H, CENTRO.y * H);
    x.rotate(anguloAguja(v, max));
    x.fillStyle = colorAguja(e.estilo);
    x.beginPath();
    x.moveTo(-R * 0.2, -R * 0.03);
    x.lineTo(R * 0.84, -R * 0.01);
    x.lineTo(R * 0.84, R * 0.01);
    x.lineTo(-R * 0.2, R * 0.03);
    x.fill();
    x.fillStyle = '#2a2e32';
    x.beginPath();
    x.arc(0, 0, R * 0.11, 0, 6.3);
    x.fill();
    x.restore();
  }
  const n = lucesDe(e, d.rpm);
  for (let i = 0; i < n; i++) {
    const [a, b] = luzEn(i);
    x.fillStyle = COLOR_LUZ(i);
    x.beginPath();
    x.arc(a * H, b * H, H * 0.018, 0, 6.3);
    x.fill();
  }
}

// — La pantalla del centro: por dónde vas y la fuerza en el cuerpo —
export interface Mapa {
  fijo: HTMLCanvasElement;
  /** Dónde queda en la pantalla cada punto de la pista. */
  en(x: number, z: number): [number, number];
}
export const CENTRAL = { w: 500, h: 280 } as const;

export function mapaDe(pista: { puntos: number; cadaM: number; punto(s: number): { x: number; z: number } }): Mapa {
  const { w, h } = CENTRAL;
  const P = Array.from({ length: Math.floor(pista.puntos / 8) }, (_, i) => {
    const q = pista.punto(i * 8 * pista.cadaM);
    return [-q.x, -q.z] as const;
  });
  const [xs, ys] = [P.map((p) => p[0]), P.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((w * 0.54) / (x1 - x0), (h * 0.8) / (y1 - y0));
  const en = (x: number, z: number): [number, number] => [w * 0.315 + (-x - (x0 + x1) / 2) * k, h * 0.5 + (-z - (y0 + y1) / 2) * k];
  const fijo = lienzo(w, h, (c) => {
    const f = c.createLinearGradient(0, 0, 0, h);
    f.addColorStop(0, '#0c1116');
    f.addColorStop(1, '#05080b');
    c.fillStyle = f;
    c.fillRect(0, 0, w, h);
    c.lineJoin = c.lineCap = 'round';
    for (const [color, ancho] of [['#59646e', 0.046], ['#dfe5e9', 0.022]] as const) {
      c.strokeStyle = color;
      c.lineWidth = h * ancho;
      c.beginPath();
      for (const [x, y] of P) c.lineTo(...en(-x, -y));
      c.closePath();
      c.stroke();
    }
    const R = h * 0.28;
    c.translate(w * 0.81, h * 0.4);
    c.strokeStyle = '#4a555f';
    c.lineWidth = 1.5;
    for (const q of [1, 0.5]) {
      c.beginPath();
      c.arc(0, 0, R * q, 0, 6.3);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-R, 0);
    c.lineTo(R, 0);
    c.moveTo(0, -R);
    c.lineTo(0, R);
    c.stroke();
  });
  return { fijo, en };
}

/** `ladoG` y `ejeG`: lo que empuja al cuerpo; el punto se va hacia donde uno se siente jalado. */
export function pintarCentro(c: Lapiz, m: Mapa, d: { x: number; z: number; ladoG: number; ejeG: number }): void {
  const { w, h } = CENTRAL;
  c.drawImage(m.fijo, 0, 0);
  const punto = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 6.3);
    c.fill();
  };
  const [x, y] = m.en(d.x, d.z);
  punto(x, y, h * 0.045, '#0c1116');
  punto(x, y, h * 0.034, '#f2b705');
  const R = (h * 0.28) / 1.5;
  const topa = (v: number) => Math.max(-1.6, Math.min(1.6, v));
  punto(w * 0.81 + topa(d.ladoG) * R, h * 0.4 + topa(d.ejeG) * R, h * 0.045, '#ff5a3c');
  c.fillStyle = '#eef2f4';
  c.textAlign = 'center';
  c.font = F('600', h * 0.12);
  c.fillText(`${coma(Math.hypot(d.ladoG, d.ejeG), 1)} g`, w * 0.81, h * 0.87);
}
