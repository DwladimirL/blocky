// Taller de motores (F21) · lo que ocupa un motor, en metros, sin dibujarlo: la caja donde cabe girando, para que un vehículo sepa qué sitio le da. Sale del mismo trazo que el dibujo
// (`trazo.ts`) y una prueba compara los dos. Sin three.js.
import { encendidos, pistones, type CilindroEncendido, type Piston } from './encendido';
import { esDosTiempos, esGiratoria, esOpuesto, esTriangulo, llevaCompresor, llevaTurbo, llevaValvulas, type ConfigMotor } from './modelo';
import { MM, dosBancadas, enH, fueraDe, ladoDe, ladoTurbo, parRotores, puntoColector, radioHaz, rutaEscape, sitioCompresor, tallaCompresor, trazoDe, yEntrada, type Trazo } from './trazo';
import { sinLevas } from './valvulas';

const RAD = Math.PI / 180;
/** Cada unidad del trazo son 100 mm. */
export const M_POR_UNIDAD = 0.1;

export interface MedidasMotor {
  /** La caja donde cabe, sin la cola del escape. El cigüeñal queda en medio de su ancho, aunque a un lado sobre sitio. */
  anchoM: number;
  altoM: number;
  largoM: number;
  /** Del fondo de la caja al eje por donde sale la fuerza. */
  ciguenalM: number;
  /** Lo que el medio de la caja queda delante (+) o detrás (−) del medio del cigüeñal. */
  medioZM: number;
}

/** Va juntando lo que ocupa cada pieza. */
class Caja {
  x = 0;
  y0 = 0;
  y1 = 0;
  z0 = 0;
  z1 = 0;
  mete(x: number, y: number, z0: number, z1 = z0): void {
    this.x = Math.max(this.x, Math.abs(x));
    this.y0 = Math.min(this.y0, y);
    this.y1 = Math.max(this.y1, y);
    this.z0 = Math.min(this.z0, z0);
    this.z1 = Math.max(this.z1, z1);
  }
  /** Algo redondo que gira o que va a lo largo del cigüeñal. */
  disco(x: number, y: number, r: number, z0: number, z1: number): void {
    this.mete(x - r, y - r, z0, z1);
    this.mete(x + r, y + r, z0, z1);
  }
}

/** Un cilindro, para poner cosas en sus propias medidas: +y hacia la culata. */
class Sitio {
  private readonly s: number;
  private readonly c: number;
  constructor(private readonly caja: Caja, private readonly ex: number, private readonly ey: number, readonly z: number, inclinacion: number) {
    this.s = Math.sin(inclinacion * RAD);
    this.c = Math.cos(inclinacion * RAD);
  }
  private punto(x: number, y: number): [number, number] {
    return [this.ex + x * this.c + y * this.s, this.ey - x * this.s + y * this.c];
  }
  redondo(x: number, y: number, r: number, medioZ: number): void {
    this.caja.disco(...this.punto(x, y), r, this.z - medioZ, this.z + medioZ);
  }
  bloque(x0: number, x1: number, y0: number, y1: number, medioZ: number): void {
    for (const x of [x0, x1]) for (const y of [y0, y1]) this.caja.mete(...this.punto(x, y), this.z - medioZ, this.z + medioZ);
  }
}

function valvulas(c: ConfigMotor, s: Sitio, t: Trazo, e: CilindroEncendido, techo: number, primero: boolean): void {
  const { d, paso, r } = t;
  const rVal = d * 0.17;
  if (sinLevas(c)) return s.bloque(-d * 0.455, d * 0.455, techo, techo + d * 0.92, paso * 0.5);
  const alza = (mm: number, tope: number) => Math.min(d * tope, mm * MM * 1.4);
  /** Lo lejos que llega la leva al dar la vuelta. */
  const leva = Math.max(rVal * 0.74 + alza(c.levaAlzadaMm, 0.25), c.levaDoble ? rVal * 0.8 + alza(c.levaAltaMm, 0.3) : 0, c.resortes === 'sin' ? rVal * 1.2 : 0);
  const medio = paso * (c.disposicion === 'radial' ? 0.15 : 0.5);
  const fuera = fueraDe(c, e);
  if (c.mando === 'varillas') {
    const b = r * 1.5 + d * 0.3;
    const tan = c.disposicion === 'v' ? Math.tan(Math.min(80, Math.abs(e.inclinacion)) * RAD) : 0;
    s.redondo(-fuera * Math.min(d * 1.2, Math.max(d * 0.66, b * tan)), b, leva, medio);
    s.bloque(-d * 0.72, d * 0.72, techo, techo + d * 0.87, paso * 0.25);
  } else for (const lado of [-1, 1]) s.redondo(lado * d * 0.23, techo + d * 0.62 + rVal * 0.8, leva, medio);
  // El variador, al frente de su banco.
  if (c.levaVariable !== 'fija' && primero) s.bloque(-d * 0.46, d * 0.46, techo + d * 0.5, techo + d * 0.98, paso * 0.5 + d * 0.12);
}

function compresor(c: ConfigMotor, caja: Caja, t: Trazo): void {
  const { d, h, largo, suelto } = t;
  const centrifugo = c.compresorTipo === 'centrifugo';
  const frente = largo / 2 + d * 0.36;
  const { talla, alto } = tallaCompresor(c, d);
  const { x, y, rc } = sitioCompresor(c, t);
  let polea = rc * 0.36;
  let eje = x;
  if (centrifugo) {
    const z = suelto ? largo / 2 + d * 0.95 : frente - rc * 1.25;
    const [z0, z1] = suelto ? [z - rc * 1.8, z + rc * 0.35] : [z - rc * 0.95, z + rc * 1.2];
    caja.disco(x, y, rc * 1.21, z0, z1);
    caja.mete(x + (suelto ? 1 : -1) * rc * 1.21, y + rc * 1.3, z0, z1);
  } else {
    const lobulos = c.compresorTipo === 'lobulos';
    const l = Math.max(d, largo * (lobulos ? 0.78 : 0.66));
    const p = parRotores(lobulos ? 'lobulos' : 'tornillo', alto * 1.75);
    const sobra = p.sube + alto * 0.17;
    const z = suelto ? largo / 2 + l / 2 + d * 0.35 : 0;
    const medio = l / 2 + alto * 0.12;
    caja.mete(x - p.p2 - p.p1 - sobra, y - p.p1 - sobra, z - medio, z + medio);
    caja.mete(x + p.p1 + p.p2 + sobra, y + p.p1 + sobra, z - medio, z + medio);
    const techo = p.p1 + p.sube + alto * 0.12;
    if (lobulos) caja.mete(x - alto * 0.725, y + techo + alto * 0.82, z);
    else caja.mete(x, y + techo * 0.75 + alto * 0.46, z - l / 2 - alto * 0.55);
    polea = Math.min(p.p1 * 0.95, d * 0.3);
    eje = x - p.p2;
  }
  if (suelto) return;
  // La correa con sus dos poleas.
  const ancho = d * 0.13 * talla;
  for (const [px, py, pr] of [[0, h, polea * (centrifugo ? 1.9 : 1.45)], [eje, y, polea]] as const) caja.disco(px, py, pr + d * 0.05, frente - ancho, frente + ancho);
}

/** Lo que ocupa un motor montado. Cuesta menos de un milisegundo. */
export function medidasMotorM(c: ConfigMotor): MedidasMotor {
  const es = encendidos(c);
  const t = trazoDe(c, es);
  const { rotor, d, r, altoP, radioPin, arriba, paso, largo, h, baja, volante, electrico } = t;
  const caja = new Caja();
  const tri = esTriangulo(c);
  const opuesto = esOpuesto(c);
  const dosT = esDosTiempos(c);
  const entera = esGiratoria(c);
  // — Cigüeñales, cárter, volante y lo que va detrás —
  const eje = largo / 2 + d * (entera ? 0.1 : 0.45);
  const gira = rotor ? rotor.e * 4.1 : Math.max(r * 0.95 + radioPin * 1.4, Math.hypot(r + radioPin, radioPin * 1.3));
  const carter = rotor ? 0 : c.disposicion === 'radial' ? r * 1.6 + 0.2 : (r + radioPin) * (c.disposicion === 'x' ? 1.2 : tri ? 1.32 : 1.25);
  for (const k of tri ? ([0, 1, 2] as const) : h ? ([0, 1] as const) : ([0] as const)) {
    const [x, y] = t.enEje(k);
    caja.disco(x, y, Math.max(gira, carter), -eje, eje);
  }
  caja.disco(0, 0, volante.radio, volante.z - 0.06 - 0.006 * volante.kg, volante.z + volante.ancho / 2);
  if (electrico) caja.disco(0, 0, electrico.radio, t.zElectrico - electrico.ancho * 0.58, t.zElectrico + electrico.ancho * 0.58);
  if (tri) {
    caja.mete(baja * 1.3, baja * 0.75, t.zEngranes - d * 0.15);
    caja.mete(0, -baja * 1.5, t.zEngranes - d * 0.15);
  } else if (h) {
    const re = (enH(c) ? h / 2 : h / 4) * 1.15;
    caja.mete(re, h + re, t.zEngranes - d * 0.15);
    caja.mete(re, -h - re, t.zEngranes - d * 0.15);
  }
  const medidas = { ...t, arriba };
  // — Cada cilindro, con su culata, sus válvulas, su toma y su tubo —
  const trompeta = c.toma === 'trompetas' && c.aspiracion === 'natural';
  const gr = Math.max(0.09, Math.min(d * 0.2, c.escapeDiametroMm * MM * 0.28));
  const todos = pistones(c);
  const masAdelante = Math.max(...es.map((e) => t.z(e)));
  for (const e of es) {
    const p: Piston = todos.find((x) => x.numero === e.numero) ?? e;
    const [ex, ey] = rotor ? [0, 0] : t.enEje(p.eje);
    const s = new Sitio(caja, ex, ey, t.z(rotor ? e : p), rotor ? 0 : p.inclinacion);
    const fuera = fueraDe(c, e);
    const medio = paso * 0.49;
    if (rotor) {
      const [x, y] = [rotor.R - rotor.e + rotor.pared, rotor.R + rotor.e + rotor.pared];
      s.bloque(-x - rotor.R * 0.28, x, -y, y, (rotor.b + rotor.placa) / 2);
      // La toma, abajo a la derecha, y el tubo, arriba a la derecha.
      const n = rotor.R * (trompeta ? 0.6 : 0.29);
      s.redondo(x * 0.98 + n * 0.94, -rotor.R * 0.6 - n * 0.3, rotor.R * (trompeta ? 0.16 : 0.1), rotor.R * (trompeta ? 0.27 : 0.15));
      s.redondo(x * 0.95 + d * 0.72, rotor.R * 0.85, gr, gr);
      continue;
    }
    if (entera) {
      // Da vueltas entera: barre un disco.
      const punta = arriba + altoP * 0.5 + d * 1.08;
      caja.disco(0, 0, punta, s.z - d * 0.62, s.z + d * 0.62);
      continue;
    }
    const techo = opuesto ? h : arriba + altoP * 0.5 + d * 0.07;
    let sale = techo + d * 0.12;
    if (opuesto) {
      const camisa = r * 2 + altoP * 1.1;
      s.bloque(-d * 0.89, d * 0.6, h - camisa, h + camisa, medio);
      sale = h - yEntrada(t);
      // La galería del aire.
      const g = tri ? 1 : -1;
      if (e.puesto === 0) caja.mete(0, 0, -largo * 0.49, largo * 0.49);
      s.bloque(g * d * 0.54, g * d * 0.94, h + yEntrada(t) - d * 0.31, h + yEntrada(t) + d * 0.31, medio);
    } else if (dosT) {
      s.bloque(-d * 0.6, d * 0.6, techo, techo + d * 0.54, medio);
      s.redondo(0, techo + d * 0.72, d * 0.075, d * 0.075);
      sale = techo - r;
    } else {
      s.bloque(-d * 0.56, d * 0.56, techo, techo + d * 0.52, medio);
      if (llevaValvulas(c)) valvulas(c, s, t, e, techo, t.z(e) >= masAdelante - paso * 0.5);
    }
    if (trompeta) {
      const [x, y, giro] = opuesto ? [-d * 1.25, techo + yEntrada(t), 90] : dosT ? [-fuera * d * 0.95, r * 0.4 + d * 0.3, fuera * 66] : enH(c) ? [0, techo + d, 0] : [-fuera * d * 0.62, techo + d * 0.5, fuera * 26];
      s.redondo(x - Math.sin(giro * RAD) * d * 0.33, y + Math.cos(giro * RAD) * d * 0.33, d * 0.25, d * 0.25);
    }
    s.redondo(fuera * d * (1 + (c.tubosParejos ? 0 : 0.12 * (e.puesto % 3))), sale + d * 0.03, gr * 1.1, gr * 1.1);
    if (t.suelto) {
      const q = puntoColector(c, e, medidas);
      caja.disco(q.x, q.y, gr, q.z - gr * 0.5, q.z);
    }
  }
  // — El escape hasta donde empieza la cola, y los turbos —
  if (!t.suelto)
    for (const lado of new Set(es.map((e) => ladoDe(c, e)))) {
      const q = rutaEscape(c, es, lado, medidas);
      // La boca que abraza los tubos, o la brida por donde sigue la cola, si es más ancha.
      const R = Math.max(radioHaz(q.tubos, q.r) * 1.16, q.sale * 1.28);
      caja.disco(q.boca.x, q.boca.y, R, q.boca.z - q.cono - d * 0.04, q.boca.z + 0.12);
    }
  if (llevaTurbo(c)) {
    const { rt } = rutaEscape(c, es, 1, medidas);
    for (let k = 0; k < c.turbos; k++) {
      const enFila = (k - (c.turbos - 1) / 2) * rt * 2.7;
      const q = tri
        ? { x: enFila, y: h / Math.sqrt(3) + d * 1.5 + rt, z: -largo * 0.2 }
        : t.suelto
          ? { x: enFila, y: puntoColector(c, es[0]!, medidas).y + rt * 0.5, z: -d * 1.6 }
          : (({ x, y, z }) => ({ x, y, z: z + rt * 1.15 }))(rutaEscape(c, es, dosBancadas(c) ? ladoTurbo(c, k) : 1, medidas).turbinas[Math.floor(dosBancadas(c) ? k / 2 : k)]!);
      caja.disco(q.x, q.y, rt * 1.23, q.z - rt * 1.49, q.z + rt * 0.95);
    }
  }
  if (llevaCompresor(c)) compresor(c, caja, t);
  else if (opuesto) compresor({ ...c, compresorTipo: tri ? 'centrifugo' : 'tornillo', presionBar: 0.1 }, caja, t);
  const u = M_POR_UNIDAD;
  return { anchoM: caja.x * 2 * u, altoM: (caja.y1 - caja.y0) * u, largoM: (caja.z1 - caja.z0) * u, ciguenalM: -caja.y0 * u, medioZM: ((caja.z0 + caja.z1) / 2) * u };
}
