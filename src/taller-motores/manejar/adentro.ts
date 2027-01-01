// Taller de motores (F21) · «Manejar»: lo que solo oye quien va sentado. El viento contra el parabrisas, los espejos y las ventanas; la carrocería, que retumba, cruje y deja pasar los frenos; y el
// vidrio, que se come los agudos de afuera y zumba con el motor. Cada cosa lleva su ecualizador. Puro.
import { Ecualizador, SUSURRO, type Banda } from '../filtros';

const suave = (x: number): number => {
  const y = Math.min(1, Math.max(0, x));
  return y * y * (3 - 2 * y);
};

/** Ruido de −1 a 1 que se puede repetir. */
export class Ruido {
  constructor(private s: number) {}
  da(): number {
    this.s = (Math.imul(this.s, 1664525) + 1013904223) | 0;
    return this.s / 2147483648;
  }
}
/** Ruido que pierde 3 dB por octava, como el del aire (filtro de Paul Kellet). */
class Rosa {
  private a = 0;
  private b = 0;
  private c = 0;
  constructor(private readonly r: Ruido, private readonly k: number) {}
  da(): number {
    const x = this.r.da();
    const { k } = this;
    this.a += (x * 42 - this.a) * 0.00235 * k;
    this.b += (x * 8 - this.b) * 0.037 * k;
    this.c += (x * 1.84 - this.c) * Math.min(0.9, 0.43 * k);
    return 0.3 * (this.a + this.b + this.c);
  }
}

/** Contra el motor a fondo. */
const NIVEL = { aire: 0.075, pilar: 0.03, sello: 0.012, ventana: 0.16, retumba: 0.255, patada: 0.42, cruje: 0.16, disco: 0.03, pastilla: 0.022, abs: 0.1, vidrio: 0.35 };
/** A 200 km/h, casi 1. Lo que suena el aire sube unos 55 dB por cada diez veces más de velocidad: por eso a 60 casi no se oye y a 250 compite con el motor. */
export function sopla(velMs: number): number {
  const x = (Math.abs(velMs) / 55.6) ** 2.75;
  return x / (1 + 0.15 * x);
}

/** El ecualizador de cada voz, afinado por espectro y no a oído. Las dos notas bajas (62 y 118 Hz) son las de una cabina de carro: el largo y el ancho del aire encerrado. */
const ECUALIZA: Record<'aire' | 'arriba' | 'ventana' | 'retumba' | 'pastilla', readonly Banda[]> = {
  aire: [['alto', 70, 0.7], ['campana', 190, 0.8, 4], ['campana', 620, 1, -3], ['repisa-agudos', 2400, 0.7, -8]],
  // Con los vidrios arriba queda el soplo grave, y un filo fino que se cuela por el sello.
  arriba: [['campana', 62, 1.4, 5], ['campana', 118, 2, 4], ['repisa-agudos', 900, 0.6, -15]],
  ventana: [['alto', 55, 0.7], ['campana', 130, 0.9, 6], ['campana', 480, 1, 2], ['repisa-agudos', 1900, 0.6, -10]],
  // Rodar por dentro: lo que sube del piso por los resortes y la lámina (structure-borne road noise). La nota de 215 Hz es la del aire encerrado en la llanta.
  retumba: [['alto', 38, 0.7], ['campana', 64, 1.5, 6], ['campana', 118, 2, 6], ['campana', 215, 4, 7], ['bajo', 300, 0.7], ['bajo', 420, 0.7]],
  pastilla: [['alto', 900, 0.7], ['campana', 2100, 1.2, 5], ['bajo', 5200, 0.7]],
};
/** Lo que el vidrio le hace a todo lo de afuera: se come los agudos, menos cerca de 3 kHz, donde él mismo vibra, y encierra las dos notas de la cabina. */
export const VIDRIO: readonly Banda[] = [['campana', 62, 1.4, 3.5], ['campana', 118, 2.2, 2.5], ['campana', 420, 0.9, -2.5], ['repisa-agudos', 2100, 0.7, -4], ['campana', 3200, 2.6, 2.5]];

export interface EstadoAdentro {
  /** Lo rápido que pasa el aire, vaya el carro para donde vaya, y cuánto le pega de lado, de 0 a 1. */
  velMs: number;
  deLado: number;
  /** 0 con las ventanas abajo, 1 con ellas arriba. */
  cierra: number;
  /** Lo que aprieta el freno, de 0 a 1, y si pulsa el antibloqueo. */
  freno: number;
  abs: boolean;
  /** Lo áspero del asfalto que pisa ahora: 1 es lo corriente. */
  aspero?: number;
}

/** Lo que retumba el piso, según la velocidad y lo áspero del asfalto. Crece más despacio que el viento, así que a media velocidad se oye más que él. */
export const retumbo = (velMs: number, aspero = 1): number => Math.min(2, (Math.abs(velMs) / 45) ** 1.25 * aspero);

export class Viento {
  izq = 0;
  der = 0;
  private readonly r = [new Ruido(99173), new Ruido(40127), new Ruido(7331)] as const;
  private readonly rosa: readonly [Rosa, Rosa];
  private readonly aire: readonly [Ecualizador, Ecualizador];
  private readonly arriba: readonly [Ecualizador, Ecualizador];
  private readonly ventana: Ecualizador;
  private nivel = 0;
  private cierra = 0;
  private lado = 0;
  private rafaga = 0;
  private rafagaMeta = 0;
  private fase = 0;
  /** Dos resonadores que se afinan con la velocidad: el filo del pilar y el del sello. */
  private p1 = 0;
  private p2 = 0;
  private q1 = 0;
  private q2 = 0;
  private e: EstadoAdentro = { velMs: 0, deLado: 0, cierra: 0, freno: 0, abs: false };
  constructor(private readonly fs: number) {
    const k = 44100 / fs;
    this.rosa = [new Rosa(this.r[0], k), new Rosa(this.r[1], k)];
    const dos = (b: readonly Banda[]) => [new Ecualizador(fs, b), new Ecualizador(fs, b)] as const;
    this.aire = dos(ECUALIZA.aire);
    this.arriba = dos(ECUALIZA.arriba);
    this.ventana = new Ecualizador(fs, ECUALIZA.ventana);
  }
  fijar(e: EstadoAdentro): void {
    this.e = e;
  }
  paso(): void {
    const { fs, e } = this;
    this.nivel += ((sopla(e.velMs) - this.nivel) * 6) / fs;
    this.cierra += ((e.cierra - this.cierra) * 8) / fs;
    this.lado += ((e.deLado - this.lado) * 5) / fs;
    this.izq = this.der = 0;
    if (this.nivel < 2e-4) return;
    const r = this.r[2].da();
    // Las ráfagas: el aire nunca pega parejo.
    if (Math.abs(r) < 3.2 / fs) this.rafagaMeta = this.r[2].da();
    this.rafaga += ((this.rafagaMeta - this.rafaga) * 3.5) / fs;
    const n = this.nivel * (1 + 0.28 * this.rafaga) * (1 + 1.3 * this.lado);
    const [a, b] = [this.rosa[0].da(), this.rosa[1].da()];
    let x = NIVEL.aire * n * this.aire[0].paso(a);
    let y = NIVEL.aire * n * this.aire[1].paso(b);
    // El pilar y el espejo silban más agudo cuanto más rápido.
    const w = 2 * Math.sin((Math.PI * Math.min(0.2 * fs, 420 + 15 * Math.abs(e.velMs))) / fs);
    this.p1 += w * this.p2;
    this.p2 += w * (a - this.p1 - 0.5 * this.p2);
    const silba = NIVEL.pilar * n * this.p2;
    x += 1.25 * silba;
    y += 0.7 * silba;
    const abierta = 1 - this.cierra;
    if (abierta > 1e-3) {
      // Una ventana abierta hace de botella: el aire de la cabina late unas 17 veces por segundo, más fuerte entre 60 y 110 km/h.
      this.fase = (this.fase + (17 + 2 * this.rafaga) / fs) % 1;
      const late = suave((e.velMs - 9) / 10) * (1 - 0.6 * suave((e.velMs - 30) / 25));
      const v = NIVEL.ventana * abierta * (n + 0.05 * late) * this.ventana.paso(b + 0.5 * a) * (1 + 0.75 * late * Math.sin(2 * Math.PI * this.fase));
      x += 1.2 * v;
      y += 0.75 * v;
    }
    if (this.cierra > 1e-3) {
      const ws = 2 * Math.sin((Math.PI * Math.min(0.2 * fs, 2700 + 6 * Math.abs(e.velMs))) / fs);
      this.q1 += ws * this.q2;
      this.q2 += ws * (b - this.q1 - 0.16 * this.q2);
      const sello = NIVEL.sello * this.cierra * n * suave((e.velMs - 28) / 22) * this.q2;
      x += (3 * this.arriba[0].paso(x) + sello - x) * this.cierra;
      y += (3 * this.arriba[1].paso(y) + 0.5 * sello - y) * this.cierra;
    }
    this.izq = x;
    this.der = y;
  }
}

/** Tres piezas sueltas de plástico y lámina que suenan al golpearlas: su nota y lo que duran. */
const PLASTICOS = [[610, 46], [1130, 62], [1870, 80]] as const;
const DISCO_M = 0.33;
/** Lo que avanza una vuelta de llanta. */
const VUELTA_M = 2.1;
/** Filas de agujeros del disco de freno: al pasar por la pastilla cantan. */
const AGUJEROS = 24;

export class Carroceria {
  izq = 0;
  der = 0;
  private readonly r = new Ruido(60013);
  private readonly retumba: Ecualizador;
  private readonly pastilla: Ecualizador;
  private e: EstadoAdentro = { velMs: 0, deLado: 0, cierra: 0, freno: 0, abs: false };
  private rueda = 0;
  private freno = 0;
  private cierra = 0;
  /** Los crujidos que faltan, cuándo toca el que sigue y lo que queda sonando. */
  private faltan = 0;
  private espera = 0;
  private fuerza = 0;
  private porLado = 0;
  private suena = 0;
  private cual = 0;
  private f1 = 0;
  /** La vuelta de la llanta: el retumbo late con ella, y así no suena a viento. */
  private vuelta = 0;
  private cabecea = 0;
  /** El empujón que entra de golpe: cuánto queda y por dónde va su onda. */
  private patea = 0;
  private pateaFase = 0;
  private disco = 0;
  private valvula = 0;
  private tope = 0;
  private topeFase = 0;
  /** Lo que el motor empuja al vidrio. */
  private m1 = 0;
  private m2 = 0;
  private empuja = 0;
  private b1 = 0;
  private b2 = 0;
  private readonly wMotor: number;
  private readonly wVidrio: number;
  constructor(private readonly fs: number) {
    this.retumba = new Ecualizador(fs, ECUALIZA.retumba);
    this.pastilla = new Ecualizador(fs, ECUALIZA.pastilla);
    this.wMotor = 2 * Math.sin((Math.PI * 96) / fs);
    this.wVidrio = 2 * Math.sin((Math.PI * Math.min(0.2 * fs, 2900)) / fs);
  }
  fijar(e: EstadoAdentro): void {
    this.e = e;
  }
  /** Un golpe de la suspensión o un tirón de la carrocería, de 0 a 1: los plásticos de adentro responden con dos a cinco crujidos seguidos. */
  cruje(fuerza: number): void {
    if (fuerza < 0.06 || fuerza < 0.7 * this.fuerza * Math.min(1, this.faltan + this.suena)) return;
    this.fuerza = Math.min(1, fuerza);
    this.faltan = 2 + Math.round(3 * Math.abs(this.r.da()) * this.fuerza);
    this.espera = 0;
    this.porLado = this.r.da();
  }
  /** El empuje entra de golpe, de 0 a 1: el cardán se tuerce y la patada sube por el asiento. */
  patada(fuerza: number): void {
    if (fuerza < 0.05 || fuerza < this.patea) return;
    this.patea = Math.min(1, fuerza);
    this.pateaFase = 0;
  }
  /** `motor`: lo que suena el motor en este instante. */
  paso(motor: number): void {
    const { fs, e } = this;
    const r = this.r.da();
    const v = Math.abs(e.velMs);
    this.cierra += ((e.cierra - this.cierra) * 8) / fs;
    this.rueda += ((retumbo(v, e.aspero) - this.rueda) * 8) / fs;
    this.freno += ((e.freno * suave(v / 6) - this.freno) * 18) / fs;
    let s = 0;
    if (this.rueda > 1e-3) {
      this.vuelta = (this.vuelta + v / VUELTA_M / fs) % 1;
      this.cabecea += ((r - this.cabecea) * 9) / fs;
      s = NIVEL.retumba * this.rueda * (1 + 0.5 * this.cierra) * (1 + 0.16 * Math.sin(2 * Math.PI * this.vuelta) + 20 * this.cabecea) * this.retumba.paso(r);
    }
    if (this.patea > 1e-3) {
      // Un golpe sordo que cae de nota, con el resorte de las gomas que sostienen la transmisión.
      this.pateaFase += (2 * Math.PI * (44 + 34 * this.patea)) / fs;
      s += NIVEL.patada * this.patea * (Math.sin(this.pateaFase) + 0.12 * r);
      this.patea *= 1 - 19 / fs;
    }
    // — Crujidos: golpecitos secos que hacen sonar una pieza y luego otra —
    if (this.faltan > 0 && --this.espera <= 0) {
      this.faltan--;
      this.espera = Math.round(fs * (0.014 + 0.022 * Math.abs(r)));
      this.cual = Math.floor(Math.abs(this.r.da()) * 2.999);
      this.suena = this.fuerza * (0.5 + 0.5 * Math.abs(this.r.da()));
      this.f1 = 0;
    }
    let c = 0;
    if (this.suena > 1e-4) {
      const [hz, dura] = PLASTICOS[this.cual]!;
      this.f1 += (2 * Math.PI * hz) / fs;
      c = NIVEL.cruje * this.suena * (Math.sin(this.f1) + 0.5 * Math.sin(2.76 * this.f1) + 0.5 * r);
      this.suena *= 1 - dura / fs;
    }
    // — Los frenos: los agujeros del disco cantan y bajan de nota al ir parando; la pastilla raspa; y el antibloqueo golpea —
    if (this.freno > 1e-3) {
      this.disco = (this.disco + ((v / (2 * Math.PI * DISCO_M)) * AGUJEROS) / fs) % 1;
      const w = 2 * Math.PI * this.disco;
      s += this.freno * (NIVEL.disco * (Math.sin(w) + 0.4 * Math.sin(2 * w + 0.5)) * (0.8 + 0.5 * r) + NIVEL.pastilla * this.pastilla.paso(r));
    }
    if (e.abs) {
      this.valvula += 11 / fs;
      if (this.valvula >= 1) {
        this.valvula %= 1;
        this.tope = 1;
        this.topeFase = 0;
      }
    }
    if (this.tope > 1e-3) {
      this.topeFase += (2 * Math.PI * 74) / fs;
      s += NIVEL.abs * this.tope * (Math.sin(this.topeFase) + 0.25 * r);
      this.tope *= 1 - 34 / fs;
    }
    // — El vidrio cerrado zumba cuando el motor empuja justo donde resuena la cabina —
    if (this.cierra > 1e-3) {
      this.m1 += this.wMotor * this.m2;
      this.m2 += this.wMotor * (motor + SUSURRO * r - this.m1 - 0.5 * this.m2);
      this.empuja += (Math.max(0, Math.abs(this.m2) - 0.06) - this.empuja) * (400 / fs);
      this.b1 += this.wVidrio * this.b2;
      this.b2 += this.wVidrio * (r - this.b1 - 0.35 * this.b2);
      s += NIVEL.vidrio * this.cierra * Math.min(0.12, this.empuja) * this.b2;
    }
    this.izq = s + c * (1 + 0.5 * this.porLado);
    this.der = s + c * (1 - 0.5 * this.porLado);
  }
}
