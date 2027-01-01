// Taller de motores (F21) · «Manejar»: la cabeza de quien maneja. Se va para atrás al acelerar, para adelante al frenar y hacia afuera en la curva, y mira hacia donde va la pista. Puro.
import type { Pista } from '../pista';
import type { Choque } from '../carro';
import { Muelle } from '../peso';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Lo que se mueve por cada g, en metros: cuello y asiento ceden poco. */
const POR_G = { lado: 0.034, largo: 0.042, alto: 0.026 };
/** Lo que cabecea el cuello por cada g, en radianes: al frenar la barba se va al pecho; en la curva la cabeza se cuelga hacia afuera. */
const CUELLO = { baja: 0.045, ladea: 0.028 };
const HZ = { lado: 1.9, largo: 2.1, alto: 3.2, cuello: 2.7 };
/** El cuello ayuda: la cabeza llega a donde la empujan, se pasa apenas y se queda, sin mecerse de lado a lado. Los baches sí la dejan rebotar. */
const SOSTIENE = { lado: 0.72, largo: 0.6, alto: 0.45, cuello: 0.65 };
/** Lo que no alcanza a sentirse con el peso sino con el golpe: el empuje que se corta o entra de repente sacude la cabeza, aunque los g sean los mismos (onset cue). Por cada g de salto; `lavaS`, lo que tarda en dejar de ser novedad. */
const GOLPE = { largo: 0.045, baja: 0.018, lavaS: 0.1, hz: 5, freno: 0.42 };
/**
 * Lo que tiembla el carro alrededor de quien mira, en metros y en radianes, a 100 km/h con resortes corrientes y pavimento nuevo; y lo que suman las llantas que se arrastran y el antibloqueo.
 * `ojos`: la parte que les queda a los ojos. El resto lo deshacen solos, clavados en la pista (reflejo vestíbulo-ocular): por eso se ve temblar el tablero y no el camino.
 */
const TIEMBLA = { m: 0.0009, rad: 0.0012, ojos: 0.1, arrastra: 0.6, abs: 1.6, raspa: 2 };
/** Lo que deshacen los ojos cuando se mece la carrocería, para no soltar el horizonte: casi todo si es un brinco, menos si se queda inclinada, como en una curva larga. `tardaS` separa lo uno de lo otro. */
const FIJA = { brinco: 0.95, seQueda: 0.45, tardaS: 0.45 };
/**
 * A dónde mira. Despacio, hacia donde va doblando el carro: lo que girará en `antesS` segundos, sin pasar de `dobla`, en radianes. Más rápido, hacia la pista que viene (`pista`: cuánto de ese ángulo;
 * `max`, lo más que gira). De `desdeMs` a `hastaMs` pasa de lo uno a lo otro. `tardaS`: lo que le toma girar, arrancando y llegando de a poco.
 */
const MIRA = { antesS: 0.35, dobla: 0.15, pista: 0.62, max: 0.42, desdeMs: 7, hastaMs: 20, tardaS: 0.15 };
/**
 * Lo que se siente de la loma. `largo`: la cuesta recuesta o despega del asiento, en metros por cada g. `flota`: en la cresta el cuerpo se aligera y la cabeza sube; `hunde`: en el valle baja, menos,
 * porque abajo está el asiento. Por cada g, en metros. Solo cuenta lo que dura más de `tardaS`: los baches van aparte. `mira`: los ojos buscan el asfalto que sube o que se cae más adelante; cuánto de ese
 * ángulo, y lo más.
 */
const LOMA = { largo: 0.1, flota: 0.075, hunde: 0.022, tardaS: 0.16, hz: 1.7, sostiene: 0.55, mira: 0.55, max: 0.075 };
/**
 * El golpe contra la baranda: la cabeza sigue hacia donde iba y el cuello la regresa. `mueve`, `ladea` y `baja`: lo más que se va, en metros y en radianes; con `conMs` metros por segundo de golpe llega a
 * dos tercios, y de ahí casi no crece. `tiembla`: lo que se sacude todo, contra ir a 100 km/h, y lo que tarda en calmarse; `ojos`: lo que entonces se les escapa.
 */
const CHOCA = { mueve: 0.15, ladea: 0.16, baja: 0.14, conMs: 11, hz: 2.6, freno: 0.35, tiembla: 9, calmaS: 0.2, ojos: 0.45 };
/** Qué tan fuerte pega un golpe, de 0 a 1: un roce casi nada, y uno durísimo no pasa de ahí. */
export const fuerzaChoque = (deltaMs: number): number => 1 - Math.exp(-((Math.max(0, deltaMs) / CHOCA.conMs) ** 1.3));

export interface Siente {
  ejeG: number;
  ladoG: number;
  /** Lo que pesa contra parado. */
  carga: number;
  velMs: number;
  /** Lo que se mueve la carrocería, en radianes. */
  cabeceo: number;
  ladeo: number;
  sM: number;
  xM: number;
  desvia: number;
  /** Lo que gira el carro, en radianes por segundo: positivo a la izquierda. */
  giraRadS?: number;
  /** Lo rápido que se arrastran las llantas, en m/s; cuánto pulsa el antibloqueo y cuánto sacude el piso o la baranda, de 0 a 1; y lo duros que son los resortes: 1 es lo corriente. */
  arrastraMs?: number;
  abs?: number;
  sucio?: number;
  duro?: number;
  /** Lo gastado del pavimento: 1 es nuevo. */
  gastado?: number;
  /** Lo que sube la pista, en metros por metro. */
  cuesta?: number;
  /** El golpe contra la baranda que acaba de dar. */
  choque?: Choque | null;
}

/** Un temblor sin dibujo que se repita: tres vaivenes que nunca coinciden. */
const temblor = (t: number, k: number): number => (Math.sin(6.283 * 11.3 * t + k) + 0.8 * Math.sin(6.283 * 17.9 * t + 2.1 * k) + 0.6 * Math.sin(6.283 * 7.1 * t + 3.7 * k)) / 1.6;

export class Cabeza {
  /** Lo que se aparta de su sitio, en metros, y lo que gira, en radianes: positivo a la izquierda, hacia arriba y hacia adelante; `baja` mira al piso y `ladea` levanta el lado derecho. */
  x = 0;
  y = 0;
  z = 0;
  mira = 0;
  baja = 0;
  ladea = 0;
  /** Lo que se sacude la cabina contra los ojos, en lo mismo: se suma a lo de arriba para verla a ella, no al mundo. `fuerza`: cuánto, 1 es a 100 km/h. */
  readonly tiembla = { x: 0, y: 0, baja: 0, ladea: 0, fuerza: 0 };
  private cabeceoQueda = 0;
  private ladeoQueda = 0;
  private readonly lado = new Muelle();
  private readonly largo = new Muelle();
  private readonly alto = new Muelle();
  private readonly cabecea = new Muelle();
  private readonly cuelga = new Muelle();
  private readonly golpe = new Muelle();
  private readonly flota = new Muelle();
  private readonly tira = { lado: new Muelle(), largo: new Muelle() };
  private cargaLenta = 1;
  private sacude = 0;
  private sube = 0;
  private subia = 0;
  private alza = 0;
  private miraba = 0;
  private sabido = 0;
  private t = 0;
  private nervio = 0;

  constructor(private readonly pista: Pick<Pista, 'punto'>) {}

  /** Hacia dónde queda la pista un segundo más adelante, contra el frente del carro. */
  busca(e: Pick<Siente, 'velMs' | 'sM' | 'xM' | 'desvia'>): number {
    const lejos = limita(0.95 * e.velMs, 9, 55);
    const p = this.pista.punto(e.sM);
    const q = this.pista.punto(e.sM + lejos);
    const [dx, dz] = [q.x - p.x - Math.cos(p.rumbo) * e.xM, q.z - p.z + Math.sin(p.rumbo) * e.xM];
    const a = Math.atan2(dx, dz) - p.rumbo - e.desvia;
    this.alza = Math.atan2(q.y - p.y, Math.hypot(dx, dz)) - Math.atan(p.cuesta);
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  private chocar({ deltaMs, izqMs, adelanteMs }: Choque, cuanto: number): void {
    const f = (cuanto * fuerzaChoque(deltaMs)) / deltaMs;
    this.tira.lado.empuja(-izqMs * f, CHOCA.hz, CHOCA.freno);
    this.tira.largo.empuja(-adelanteMs * f, CHOCA.hz, CHOCA.freno);
    this.sacude = Math.max(this.sacude, f * deltaMs);
  }

  /** `cuanto`: de 0 (quieta, para quien se marea) a 1. */
  avanzar(dt: number, e: Siente, cuanto = 1): void {
    const g = (x: number) => limita(x, -1.6, 1.6) * cuanto;
    if (e.choque) this.chocar(e.choque, cuanto);
    const { tira } = this;
    tira.lado.paso(dt, 0, CHOCA.hz, CHOCA.freno);
    tira.largo.paso(dt, 0, CHOCA.hz, CHOCA.freno);
    this.sacude *= Math.exp(-dt / CHOCA.calmaS);
    this.cargaLenta += (e.carga - this.cargaLenta) * Math.min(1, dt / LOMA.tardaS);
    const ligera = -g(this.cargaLenta - 1);
    this.flota.paso(dt, ligera * (ligera > 0 ? LOMA.flota : LOMA.hunde), LOMA.hz, LOMA.sostiene);
    this.lado.paso(dt, -g(e.ladoG) * POR_G.lado, HZ.lado, SOSTIENE.lado);
    this.largo.paso(dt, -g(e.ejeG) * POR_G.largo, HZ.largo, SOSTIENE.largo);
    this.alto.paso(dt, -g(e.carga - 1) * POR_G.alto, HZ.alto, SOSTIENE.alto);
    this.cabecea.paso(dt, -g(e.ejeG) * CUELLO.baja * (e.ejeG > 0 ? 0.6 : 1), HZ.cuello, SOSTIENE.cuello);
    this.cuelga.paso(dt, -g(e.ladoG) * CUELLO.ladea, HZ.cuello, SOSTIENE.cuello);
    this.sabido += ((e.ejeG - this.sabido) * Math.min(1, dt / GOLPE.lavaS));
    this.golpe.paso(dt, -g(e.ejeG - this.sabido), GOLPE.hz, GOLPE.freno);
    // El piso que pasa, la goma que se arrastra y el antibloqueo llegan al asiento: cuanto más duro el carro, más.
    const rueda = Math.min(4, (Math.abs(e.velMs) / 27.8) ** 1.5) * (0.7 + 0.3 * (e.gastado ?? 1));
    const pide = cuanto * ((0.6 + 0.4 * (e.duro ?? 1)) * rueda + TIEMBLA.arrastra * Math.min(2.5, (e.arrastraMs ?? 0) / 4) + TIEMBLA.abs * (e.abs ?? 0) + TIEMBLA.raspa * (e.sucio ?? 0)) + CHOCA.tiembla * this.sacude;
    this.nervio += (pide - this.nervio) * Math.min(1, dt / 0.06);
    this.t += dt;
    const [a, b] = [this.nervio * TIEMBLA.m, this.nervio * TIEMBLA.rad];
    const s = this.tiembla;
    s.fuerza = this.nervio;
    s.x = 0.6 * a * temblor(this.t, 1);
    s.y = a * temblor(this.t, 2);
    s.ladea = 0.8 * b * temblor(this.t, 3);
    s.baja = b * temblor(this.t, 4);
    const ojos = TIEMBLA.ojos + (CHOCA.ojos - TIEMBLA.ojos) * Math.min(1, 2 * this.sacude);
    this.x = this.lado.x + CHOCA.mueve * tira.lado.x;
    this.y = this.alto.x + this.flota.x;
    this.z = this.largo.x + GOLPE.largo * this.golpe.x + CHOCA.mueve * tira.largo.x - LOMA.largo * g(e.cuesta ?? 0);
    // Los ojos se quedan con el horizonte: deshacen lo que se mece el carro, y todo para quien se marea.
    const queda = Math.min(1, dt / FIJA.tardaS);
    this.cabeceoQueda += (e.cabeceo - this.cabeceoQueda) * queda;
    this.ladeoQueda += (e.ladeo - this.ladeoQueda) * queda;
    const [brinco, seQueda] = [1 - (1 - FIJA.brinco) * cuanto, 1 - (1 - FIJA.seQueda) * cuanto];
    this.ladea = (e.ladeo - this.ladeoQueda) * brinco + this.ladeoQueda * seQueda + this.cuelga.x + CHOCA.ladea * tira.lado.x + ojos * s.ladea;
    this.baja = (e.cabeceo - this.cabeceoQueda) * brinco + this.cabeceoQueda * seQueda + this.cabecea.x + GOLPE.baja * this.golpe.x + CHOCA.baja * tira.largo.x - this.sube + ojos * s.baja;
    const aprisa = limita((e.velMs - MIRA.desdeMs) / (MIRA.hastaMs - MIRA.desdeMs), 0, 1);
    const dobla = e.velMs > 0 ? limita((e.giraRadS ?? 0) * MIRA.antesS, -MIRA.dobla, MIRA.dobla) : 0;
    const pista = limita(this.busca(e) * MIRA.pista, -MIRA.max, MIRA.max);
    const meta = (dobla + (pista - dobla) * aprisa * aprisa * (3 - 2 * aprisa)) * (0.5 + 0.5 * cuanto);
    const paso = Math.min(1, dt / MIRA.tardaS);
    this.miraba += (meta - this.miraba) * paso;
    this.mira += (this.miraba - this.mira) * paso;
    this.subia += (cuanto * aprisa * limita(this.alza * LOMA.mira, -LOMA.max, LOMA.max) - this.subia) * paso;
    this.sube += (this.subia - this.sube) * paso;
  }

  /** De vuelta a su sitio de golpe: al volver a la pista. */
  calmar(): void {
    for (const m of [this.lado, this.largo, this.alto, this.cabecea, this.cuelga, this.golpe, this.flota, this.tira.lado, this.tira.largo]) m.quieto();
    this.cargaLenta = 1;
    this.nervio = this.sabido = this.sacude = this.sube = this.subia = this.miraba = this.cabeceoQueda = this.ladeoQueda = 0;
    Object.assign(this.tiembla, { x: 0, y: 0, baja: 0, ladea: 0, fuerza: 0 });
    this.x = this.y = this.z = this.mira = this.baja = this.ladea = 0;
  }
}
