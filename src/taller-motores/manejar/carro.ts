// Taller de motores (F21) · «Manejar»: el carro que dobla, resbala y se mece sobre la pista. El motor y las llantas que empujan ya los lleva `Marcha`; aquí va lo demás: cuánto pesa cada eje,
// cuánto agarra de lado, el volante y las ayudas electrónicas. Es el modelo de bicicleta: las dos ruedas de cada eje cuentan como una. Pasos de 1 ms. Puro.
import type { ConfigMotor } from '../modelo';
import { PASO_S, type Marcha } from '../marcha';
import { BATALLA_M, PesoCarro, cargaAtras } from './peso';
import type { Pista, PuntoPista } from './pista';

const G = 9.81;
const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export type ClaveLlanta = 'dura' | 'calle' | 'deportiva' | 'pista';
/** Con cuánto agarra cada una, en g. Lo demás sale de ahí: la que más agarra avisa menos y suelta más de golpe. */
export const LLANTAS: Record<ClaveLlanta, { nombre: string; nota: string; agarre: number }> = {
  dura: { nombre: 'Dura', nota: 'Goma seca y vieja: resbala por todo, despacio y avisando.', agarre: 0.75 },
  calle: { nombre: 'Calle', nota: 'La de todos los días: chilla mucho antes de soltarse.', agarre: 1 },
  deportiva: { nombre: 'Deportiva', nota: 'La que trae un carro rápido: aguanta más y avisa menos.', agarre: 1.25 },
  pista: { nombre: 'Pista', nota: 'Casi lisa y muy pegajosa: aguanta mucho y se suelta de golpe.', agarre: 1.6 },
};

/** El ángulo, en radianes, entre a dónde apunta la llanta y a dónde va, con el que agarra más; y la parte de su agarre que pierde al resbalar del todo. Valores corrientes. */
export const picoRad = (agarre: number): number => limita(0.19 - 0.05 * agarre, 0.07, 0.17);
export const pierde = (agarre: number): number => limita(0.03 + 0.1 * agarre, 0.08, 0.25);

/** Parte de su agarre que pone de lado una llanta con ese ángulo, de −1 a 1 (la fórmula de Pacejka, reducida). */
export function deLado(angulo: number, agarre: number): number {
  const c = 2 - (2 / Math.PI) * Math.asin(1 - pierde(agarre));
  return Math.sin(c * Math.atan((Math.tan(Math.PI / (2 * c)) / picoRad(agarre)) * angulo));
}

export type ClaveAyuda = 'normal' | 'deportivo' | 'apagado';
export interface Ayuda {
  nombre: string;
  nota: string;
  /** Lo que deja patinar a las ruedas que empujan, en m/s, y cuánto más por cada m/s que lleva el carro; `null`: todo. */
  patinaMs: number | null;
  patinaPorMs: number;
  /** Hasta dónde deja que la cola se vaya antes de frenarla: 1 es donde la llanta agarra más; `null`: hasta donde llegue. */
  cola: number | null;
  /** Qué parte del derrape corrige solo el volante. */
  contravolante: number;
}
export const AYUDAS: Record<ClaveAyuda, Ayuda> = {
  normal: { nombre: 'Normal', nota: 'La computadora quita gas y frena la cola en cuanto algo resbala.', patinaMs: 0.8, patinaPorMs: 0.03, cola: 0.9, contravolante: 0.7 },
  deportivo: { nombre: 'Deportivo', nota: 'Deja que la cola salga un poco y la sujeta antes del trompo.', patinaMs: 2.5, patinaPorMs: 0.12, cola: 2, contravolante: 0.6 },
  apagado: { nombre: 'Apagado', nota: 'Nadie te cuida: mucho gas en la curva y la cola se va.', patinaMs: null, patinaPorMs: 0, cola: null, contravolante: 0.4 },
};

/** Lo más que gira el volante las ruedas, en radianes, y lo rápido que lo mueven las manos: en recorridos completos por segundo, al doblar y al enderezar. */
const GIRO_MAX = 0.6;
const MANOS = { dobla: 3.2, endereza: 5.5 };
/** Fuera del asfalto agarra esta parte y las ruedas se hunden: frena como esta parte de su peso. */
const PASTO = { agarra: 0.45, frenaG: 0.12 };
/** Ancho del piano, por fuera de la raya. */
export const PIANO_M = 0.9;
const VIA_M = 1.6;
/** De su centro a su costado, y lo que le hace la baranda: cuánto rebota y cuánto frena al rasparla. */
const COSTADO_M = 0.95;
const BARANDA = { rebota: 0.22, raspa: 0.35 };
/** Cada esquina del carro sobre su resorte: las veces que rebota por segundo y qué parte del vaivén se come en cada una. */
const RESORTE_HZ = 2.1;
const AMORTIGUA = 0.32;

export type Piso = 'asfalto' | 'piano' | 'pasto';

export class CarroEnPista {
  /** Metros recorridos por el eje de la pista y a la izquierda de él. */
  sM = 0;
  xM = 0;
  /** A dónde apunta contra la pista, en radianes: positivo a la izquierda. */
  desvia = 0;
  /** Lo que se mueve de lado, en m/s, y lo que gira, en rad/s: positivos a la izquierda. */
  ladoMs = 0;
  giraRadS = 0;
  /** Lo que se pide, de −1 (derecha) a 1 (izquierda) y de 0 a 1; y a dónde llegó el volante. */
  pideVolante = 0;
  gas = 0;
  freno = 0;
  volante = 0;
  /** El ángulo de las ruedas de adelante, en radianes. */
  ruedasRad = 0;
  ayuda: ClaveAyuda = 'normal';
  /** Cuánto de su agarre usa cada eje, 1 es el tope; lo que la jala la curva, en g; lo que pesa ahora contra parado. */
  usoDelante = 0;
  usoAtras = 0;
  ladoG = 0;
  carga = 1;
  /** Con cuánto gas se queda el control de tracción, y si está frenando la cola. */
  deja = 1;
  sujeta = false;
  piso: Piso = 'asfalto';
  /** El golpe de la suspensión que falta oír, de 0 a 1: quien lo lee lo pone en 0. */
  golpe = 0;
  /** ¿Va raspando la baranda? Positivo por la izquierda, negativo por la derecha, 0 si no. */
  raspa = 0;
  /** Lo que sube la carrocería sobre sus resortes, en metros. */
  altoM = 0;
  readonly peso: PesoCarro;
  readonly punto: PuntoPista;
  private readonly alturas = new Float64Array(4);
  private readonly rapidez = new Float64Array(4);
  private readonly masaKg: number;
  private resto = 0;
  /** El ángulo de la cola hace un paso, sin signo, y lo rápido que crece, en rad/s. */
  private colaAntes = 0;
  private seVa = 0;

  constructor(readonly marcha: Marcha, readonly pista: Pista, private readonly c: Pick<ConfigMotor, 'agarre' | 'masaCarroKg' | 'traccion'>, public agarre = c.agarre) {
    this.masaKg = c.masaCarroKg;
    this.peso = new PesoCarro(c.masaCarroKg);
    this.punto = pista.punto(0);
    marcha.enCamino = true;
  }

  /** Lo que avanza hacia donde apunta, en m/s: negativo en reversa. */
  get vMs(): number {
    const { atras, velMs } = this.marcha;
    return atras ? -velMs : velMs;
  }

  /** El ángulo con que la cola se sale, en radianes: 0 va derecho; positivo, la cola se va a la derecha. */
  get derrape(): number {
    const v = this.vMs;
    return v < 3 ? 0 : -Math.atan2(this.ladoMs - (BATALLA_M / 2) * this.giraRadS, v);
  }

  /** Lo pone en la pista, parado o rodando, derecho. */
  poner(sM: number, xM = 0, velMs = 0): void {
    this.sM = sM;
    this.xM = xM;
    this.desvia = this.ladoMs = this.giraRadS = this.volante = this.ruedasRad = this.colaAntes = this.seVa = this.raspa = 0;
    this.marcha.atras = false;
    this.marcha.velMs = velMs;
    this.pista.punto(sM, this.punto);
  }

  avanzar(dtS: number): void {
    this.resto += Math.min(dtS, 0.1);
    while (this.resto >= PASO_S) {
      this.resto -= PASO_S;
      this.paso(PASO_S);
    }
  }

  private paso(dt: number): void {
    const { marcha: m, masaKg, agarre: mu0 } = this;
    const { tren } = m;
    const a = AYUDAS[this.ayuda];
    const p = this.pista.punto(this.sM, this.punto);
    const v = this.vMs;
    /** Hacia dónde empuja la marcha: lo que pide el tren va contra esto. */
    const va = m.atras ? -1 : 1;
    const medio = this.pista.anchoM / 2;
    const fuera = Math.abs(this.xM) - medio;
    this.piso = fuera > PIANO_M ? 'pasto' : fuera > 0 ? 'piano' : 'asfalto';
    const mu = mu0 * (this.piso === 'pasto' ? PASTO.agarra : 1);

    // — Lo que pesa: menos en una cresta, más en un valle, y las curvas con peralte también lo aprietan contra el piso —
    const jalaCurva = v * v * p.curva;
    this.resortes(dt, v, p);
    this.carga = Math.max(0, (G * Math.cos(p.peralte) + v * v * p.valle + jalaCurva * Math.sin(p.peralte)) / G + this.rebota);
    const pesoN = masaKg * G * this.carga;
    const ejeG = va * tren.empujeG + p.cuesta;
    const atras = cargaAtras(ejeG);
    const [topeD, topeA] = [mu * pesoN * (1 - atras), mu * pesoN * atras];

    // — El volante: las manos llegan poco a poco, y a más velocidad cada vuelta mueve menos las ruedas —
    const falta = this.pideVolante - this.volante;
    const ritmo = Math.abs(this.pideVolante) < Math.abs(this.volante) ? MANOS.endereza : MANOS.dobla;
    this.volante += limita(falta, -ritmo * dt, ritmo * dt);
    const u = Math.max(Math.abs(v), 1);
    const alcanza = Math.min(GIRO_MAX, (BATALLA_M * mu * G * Math.max(0.3, this.carga)) / (u * u) + 1.25 * picoRad(mu0));
    // En reversa va despacio y sin resbalar: las llantas ruedan para donde apuntan.
    const cola = m.atras ? 0 : Math.atan2(this.ladoMs - (BATALLA_M / 2) * this.giraRadS, u);
    // Si la cola se sale, el volante la sigue: es lo que hacen solas las ruedas de adelante cuando uno lo suelta.
    const sigue = v > 4 ? a.contravolante * cola * limita((Math.abs(cola) - 0.02) / 0.06, 0, 1) : 0;
    this.ruedasRad = limita(this.volante * alcanza + sigue, -GIRO_MAX, GIRO_MAX);

    // — Las llantas, de lado —
    const angD = m.atras ? 0 : this.ruedasRad - Math.atan2(this.ladoMs + (BATALLA_M / 2) * this.giraRadS, u);
    const angA = -cola;
    const empujaN = tren.empujaN;
    const frenaN = m.freno * masaKg * G;
    const cuatro = this.c.traccion === 'cuatro';
    // Los frenos de atrás aprietan menos de lo que su peso aguanta, para que la cola no se suelte al frenar.
    const frenaA = 0.85 * atras;
    const largoD = (cuatro ? empujaN * (1 - atras) : 0) - frenaN * (1 - frenaA);
    const largoA = empujaN * (cuatro ? atras : 1) - frenaN * frenaA;
    // Una llanta que patina se va para donde gira: de lado le queda poco.
    const corre = Math.max(0, Math.abs(tren.deslizaMs) - 0.08 * u);
    const queda = (largo: number, tope: number, patina: boolean, ang: number) => {
      const libre = Math.sqrt(Math.max(0.04, 1 - (largo / Math.max(1, tope)) ** 2));
      const deLadoMs = 0.4 + u * Math.abs(ang);
      return patina ? Math.min(libre, deLadoMs / Math.hypot(deLadoMs, corre)) : libre;
    };
    const parteD = deLado(angD, mu0);
    const parteA = deLado(angA, mu0);
    const fD = topeD * parteD * queda(largoD, topeD, cuatro, angD);
    const fA = topeA * parteA * queda(largoA, topeA, true, angA);
    this.usoDelante = Math.hypot(Math.abs(angD) / picoRad(mu0) > 1 ? Math.abs(angD) / picoRad(mu0) : parteD, largoD / Math.max(1, topeD));
    this.usoAtras = Math.hypot(Math.abs(angA) / picoRad(mu0) > 1 ? Math.abs(angA) / picoRad(mu0) : parteA, limita(largoA / Math.max(1, topeA), -1, 1));

    // — El control de estabilidad: si la cola se va más de lo que deja, frena una rueda y lo endereza —
    // Mira también lo rápido que se está yendo: así llega antes del trompo y no después.
    this.seVa += ((Math.abs(cola) - this.colaAntes) / dt - this.seVa) * Math.min(1, dt / 0.03);
    this.colaAntes = Math.abs(cola);
    const pasa = a.cola === null || v < 5 ? 0 : Math.max(0, Math.abs(cola) + 0.12 * Math.max(0, this.seVa) - a.cola * picoRad(mu0));
    this.sujeta = pasa > 0;
    const enderezaNm = -Math.sign(this.giraRadS - v * p.curva) * Math.min(1, pasa / 0.05) * 0.5 * mu * pesoN * (VIA_M / 2);

    // — Cómo se mueve —
    const ladoN = fD * Math.cos(this.ruedasRad) + fA;
    const cae = -G * Math.sin(p.peralte);
    this.ladoMs += (ladoN / masaKg - v * this.giraRadS - cae) * dt;
    this.giraRadS += (((fD * Math.cos(this.ruedasRad) - fA) * (BATALLA_M / 2) + enderezaNm) / (masaKg * (BATALLA_M / 2) ** 2)) * dt;
    if (v < 4) {
      // Casi parado las llantas ruedan sin resbalar: el carro va por donde apuntan.
      const k = Math.min(1, dt * 20) * Math.min(1, 1 - v / 4);
      const gira = (v * Math.tan(this.ruedasRad)) / BATALLA_M;
      this.giraRadS += (gira - this.giraRadS) * k;
      this.ladoMs += ((gira * BATALLA_M) / 2 - this.ladoMs) * (m.atras ? 1 : k);
    }
    this.ladoG = m.atras ? (v * this.giraRadS) / G : ladoN / masaKg / G;
    const avanza = (v * Math.cos(this.desvia) - this.ladoMs * Math.sin(this.desvia)) / Math.max(0.3, 1 - p.curva * this.xM);
    this.xM += (v * Math.sin(this.desvia) + this.ladoMs * Math.cos(this.desvia)) * dt;
    this.desvia += (this.giraRadS - p.curva * avanza) * dt;
    this.sM += avanza * dt;
    this.baranda(v);
    this.peso.avanzar(dt, { ejeG, ladoG: this.ladoG });

    // — Lo que le toca al tren: cuánto pesan las ruedas que empujan, descontado lo que gastan en doblar, y cuánto frenan la cuesta y la curva —
    const gastan = Math.max(0.15, Math.sqrt(Math.max(0, 1 - (0.95 * parteA) ** 2)));
    tren.pisa = (this.carga * (cuatro ? 1 : atras) * gastan * mu) / this.c.agarre;
    const rueda = Math.abs(v) > 0.5;
    tren.jalaN = va * masaKg * G * p.cuesta + (m.atras ? 0 : fD * Math.sin(this.ruedasRad) - masaKg * this.ladoMs * this.giraRadS) + (this.piso === 'pasto' && rueda ? PASTO.frenaG * pesoN : 0) + (pasa > 0 ? 0.2 * mu * pesoN * Math.min(1, pasa / 0.1) : 0) + (this.raspa && rueda ? BARANDA.raspa * pesoN : 0);

    // — Los pedales, con quien los cuida —
    const libre = a.patinaMs === null ? Infinity : a.patinaMs + a.patinaPorMs * Math.abs(v);
    const meta = Math.min(1 - Math.min(1, pasa / 0.04), limita(1 - (tren.deslizaMs - libre) / 1.5, 0.05, 1));
    this.deja += (meta - this.deja) * Math.min(1, dt / (meta < this.deja ? 0.03 : 0.25));
    m.gas = this.gas * this.deja;
    // El antibloqueo frena hasta donde agarran las llantas, y en curva guarda para doblar.
    m.freno = Math.min(1, this.freno * mu * this.carga * 0.95 * Math.max(0.35, Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(parteD)) ** 2 * 0.8))));
    m.avanzar(dt);
  }

  /** La baranda no lo deja pasar: le quita lo que llevaba hacia ella, lo empareja con la pista y lo frena. */
  private baranda(v: number): void {
    const tope = this.pista.paredM(this.sM) - COSTADO_M;
    const lado = Math.sign(this.xM);
    this.raspa = 0;
    if (Math.abs(this.xM) < tope) return;
    this.xM = lado * tope;
    const [c, s] = [Math.cos(this.desvia), Math.sin(this.desvia)];
    const hacia = lado * (v * s + this.ladoMs * c);
    if (hacia <= 0) return;
    this.raspa = lado;
    this.golpe = Math.max(this.golpe, limita((hacia - 0.4) / 5, 0, 1));
    // Un roce sigue de largo; de frente, se queda casi parado.
    const { atras } = this.marcha;
    const largo = v * c - this.ladoMs * s;
    const sigue = atras ? Math.min(0, largo + 0.5 * hacia) : Math.max(0, largo - 0.5 * hacia);
    // De reversa pega con la cola y se queda como iba.
    if (!atras) this.desvia *= hacia > 1 ? 0.35 : 0.98;
    this.giraRadS *= hacia > 1 ? 0.3 : 0.9;
    const [c2, s2] = [Math.cos(this.desvia), Math.sin(this.desvia)];
    const vuelve = -lado * BARANDA.rebota * hacia;
    this.ladoMs = vuelve * c2 - sigue * s2;
    if (hacia > 1) this.marcha.velMs = Math.max(0, (atras ? -1 : 1) * (sigue * c2 + vuelve * s2));
  }

  private rebota = 0;
  /** Las cuatro esquinas sobre sus resortes, cada una con el asfalto que pisa. */
  private resortes(dt: number, v: number, p: PuntoPista): void {
    const w = 2 * Math.PI * RESORTE_HZ;
    let [suma, alto] = [0, 0];
    for (let i = 0; i < 4; i++) {
      const s = this.sM + (i < 2 ? BATALLA_M : 0);
      const x = this.xM + (i % 2 ? -VIA_M : VIA_M) / 2;
      let piso = this.pista.bacheM(s, x, p.gastado);
      if (this.piso === 'pasto') piso += 0.02 * Math.sin(s * 1.9 + i) + 0.012 * Math.sin(s * 4.3 + 2 * i);
      const y = this.alturas[i]!;
      const f = w * w * (piso - y) - 2 * AMORTIGUA * w * this.rapidez[i]!;
      this.rapidez[i]! += f * dt;
      this.alturas[i]! += this.rapidez[i]! * dt;
      suma += f;
      alto += this.alturas[i]!;
    }
    this.rebota = v < 0.5 ? 0 : limita(suma / 4 / G, -0.6, 0.6);
    this.altoM = alto / 4 - (v * v * p.valle) / (w * w);
    this.golpe = Math.max(this.golpe, limita((Math.abs(suma / 4 / G) - 0.12) / 0.4, 0, 1));
  }
}
