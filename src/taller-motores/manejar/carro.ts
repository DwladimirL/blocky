// Taller de motores (F21) · «Manejar»: el carro que dobla, resbala y se mece sobre la pista. El motor y las llantas que empujan ya los lleva `Marcha`; aquí va lo demás: cuánto pesa cada eje,
// cuánto agarra de lado, el volante y las ayudas electrónicas. Es el modelo de bicicleta: las dos ruedas de cada eje cuentan como una, menos para saber cuánto pierde el eje cuando la curva
// le carga todo el peso a una. Pasos de 1 ms. Puro.
import type { ConfigMotor } from '../modelo';
import { PASO_S, type Marcha } from '../marcha';
import { CARROS, carroDe, type Carro } from './carros';
import { PesoCarro } from './peso';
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

/** Resbalando de verdad, la goma se calienta y agarra menos cuanto más rápido se arrastra: esta parte, y a cuántos m/s ya casi la perdió toda. De ahí que un derrape siga de largo. Valores corrientes. */
const ARRASTRA = { pierde: 0.17, aMs: 5 };
/** Una llanta con el doble de peso no agarra el doble: esta parte se pierde por cada vez que se le suma lo suyo. Por eso un eje ladeado agarra menos que uno parejo. */
const CARGADA = 0.2;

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
  /** Hasta dónde deja doblar las ruedas de adelante: 1 es donde agarran más; pasadas de ahí, se van de trompa. */
  dobla: number;
  /** Con el freno de mano jalado, el ángulo de la cola en que la computadora lo afloja para que no acabe en trompo, en radianes; `null`: nunca. */
  mano: number | null;
}
export const AYUDAS: Record<ClaveAyuda, Ayuda> = {
  normal: { nombre: 'Normal', nota: 'La computadora quita gas y frena la cola en cuanto algo resbala.', patinaMs: 0.8, patinaPorMs: 0.03, cola: 0.9, contravolante: 0.7, dobla: 1.05, mano: 0.45 },
  deportivo: { nombre: 'Deportivo', nota: 'Deja que la cola salga un poco y la sujeta antes del trompo.', patinaMs: 2.5, patinaPorMs: 0.12, cola: 2.6, contravolante: 0.6, dobla: 1.25, mano: 0.6 },
  apagado: { nombre: 'Apagado', nota: 'Nadie te cuida: mucho gas en la curva y la cola se va.', patinaMs: null, patinaPorMs: 0, cola: null, contravolante: 0.4, dobla: 1.45, mano: null },
};

export type ClaveCola = 'firme' | 'suelta';
/** Cómo se porta la cola, aparte de quien la cuida. `amarra`: lo rápido, por segundo, que el carro deja de girar más de lo que dobla. Supuesto: con 0, a alta velocidad se mece hasta irse. */
export const COLAS: Record<ClaveCola, { nombre: string; nota: string; amarra: number }> = {
  firme: { nombre: 'Firme', nota: 'Al límite se abre de trompa y avisa. La cola sale con gas o con el freno de mano.', amarra: 2 },
  suelta: { nombre: 'Suelta', nota: 'Más difícil: la cola sale sola al límite, y a alta velocidad el carro se cruza sin avisar.', amarra: 0 },
};
/** Hasta cuántas veces el ángulo en que la llanta más agarra ayuda `amarra`: entera hasta 1, y ahí ya nada. */
const AMARRA_HASTA = 2.5;

/** Lo más que gira el volante las ruedas, en radianes, y lo rápido que lo mueven las manos: en recorridos completos por segundo, al doblar y al enderezar. */
const GIRO_MAX = 0.6;
/** Lo más que frena, en g. */
const FRENO_MAX = 3;
const MANOS = { dobla: 3.2, endereza: 5.5 };
/**
 * Lo más rápido que giran las ruedas de adelante por lo que hace el volante, en radianes por segundo: unas manos con prisa dan una vuelta de volante por segundo, y cada vuelta son unos 27°.
 * Despacio, donde las ruedas giran mucho, eso manda; rápido, donde giran poco, ni se nota. `calmaS`: lo que tardan las manos en agarrar vuelo y en parar, también despacio.
 */
const GIRAN = { doblaRadS: 0.5, enderezaRadS: 1, calmaS: 0.1, calmaMs: 10 };
/** Lo que rueda la goma, en metros, antes de torcerse del todo y jalar de lado (relaxation length). Despacio, menos: así el carro no se mece sobre sus llantas. */
const TUERCE = { m: 0.5, aMs2: 0.01 };
/** Fuera del asfalto agarra esta parte y las ruedas se hunden: frena como esta parte de su peso. */
const PASTO = { agarra: 0.45, frenaG: 0.12 };
/** Cuándo patea el empuje: lo que tiene que saltar, en g, contra el de hace un momento, y a cuántos g por segundo patea entero. Medido en los cambios de los tres V8. */
const PATADA = { desdeG: 0.13, lentoS: 0.025, cercaS: 0.008, enteraGs: 18 };
/** Ancho del piano, por fuera de la raya. */
export const PIANO_M = 0.9;
/** De su centro a su costado, y lo que le hace la baranda: cuánto rebota y cuánto frena al rasparla. */
export const COSTADO_M = 0.95;
const BARANDA = { rebota: 0.22, raspa: 0.35 };
/** Debajo de esto, en m/s, apoyarse en la baranda no es un golpe. */
const TOCA_MS = 0.6;
/**
 * Lo que jala el volante de regreso (self-aligning torque) crece con la curva hasta que la llanta de adelante se acerca a su límite, y de ahí se cae: el volante se afloja y avisa que ya no dobla más.
 * De `desde` a `hasta` veces el ángulo en que más agarra, a más de `aMs`. `tardaS`: lo que tarda en notarse.
 */
const AFLOJA = { desde: 0.85, hasta: 1.45, aMs: 8, tardaS: 0.06 };
/** Lo que tarda el peso en pasarse de un eje al otro, y de un lado al otro, en segundos. */
const PASA_S = { largo: 0.07, lado: 0.05 };
/** Lo que se frena un trompo por cada (rad/s)², en rad/s². Supuesto: a fondo da una vuelta en unos dos segundos. */
const RASPAN = 0.06;
/** Cuánto más se ladea la carrocería por el par del motor que por la curva: lo aguantan solo los resortes. */
const MOTOR_LADEA = 6;
/** Lo que la computadora deja resbalar las ruedas al salir derecho y a fondo, hasta qué velocidad, y desde cuánto gas: con menos, sale sin chillar. */
const SALE = { hastaMs: 10, patinaMs: 2.5, desde: 0.75 };
/** El antibloqueo suelta y aprieta el freno estas veces por segundo. */
const ABS_HZ = 11;

/**
 * El freno de mano: traba las de atrás cuando quien maneja, además, gira. `desde` y `hasta`, cuánto volante hace falta; `agarra` y `suelta`, lo que tarda, en segundos: al soltarlo la cola vuelve a
 * agarrar de a poco. `ve`, con cuántos segundos de anticipo mira la computadora la cola; `aMs`, desde qué velocidad la deja salir cada vez menos. Trabado, las de adelante frenan esta parte de lo suyo, para que puedan doblar. Con ayudas, arriba de cierta velocidad (en m/s) la computadora no deja trabar. Supuestos.
 */
const MANO = { desde: 0.25, hasta: 0.55, agarra: 0.07, suelta: 0.3, delante: 0.45, ve: 0.3, aMs: 20, dejaMs: [28, 36] } as const;

export type Piso = 'asfalto' | 'piano' | 'pasto';

/** Un golpe contra la baranda. */
export interface Choque {
  /** Lo que le cambió de golpe la velocidad (delta-v), en m/s: lo que siente quien va adentro. */
  deltaMs: number;
  /** Eso mismo, contra el carro: hacia la izquierda y hacia adelante. */
  izqMs: number;
  adelanteMs: number;
  /** Con qué lado pegó (1, el izquierdo), a cuánto iba y qué tan de frente a la baranda, en radianes. */
  lado: number;
  ibaMs: number;
  deFrente: number;
}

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
  /** El freno de mano, de 0 a 1, y cuánto volante pone quien maneja, sin la guía: derecho, solo frena. */
  mano = 0;
  gira = 0;
  volante = 0;
  /** El ángulo de las ruedas de adelante, en radianes. */
  ruedasRad = 0;
  ayuda: ClaveAyuda = 'normal';
  /** En el límite de la curva, si se abre de trompa o suelta la de atrás. */
  cola: ClaveCola = 'firme';
  /** Hasta dónde deja doblar las ruedas, si el modo de manejo lo cambia; `null`: lo de la ayuda. Y cuánto más rápido que lo suyo van las manos. */
  dobla: number | null = null;
  manos = 1;
  /** Cuánto de su agarre usa cada eje, 1 es el tope; lo que la jala la curva, en g; lo que pesa ahora contra parado. */
  usoDelante = 0;
  usoAtras = 0;
  ladoG = 0;
  /** Lo que se siente a lo largo, en g: positivo, empuja hacia la trompa. Girando de lado, parte de la velocidad solo cambia de eje sin que nadie empuje: eso no se siente y va descontado. */
  ejeG = 0;
  private cambiaDeEjeG = 0;
  carga = 1;
  /** Con cuánto gas se queda el control de tracción, y si está frenando la cola. */
  deja = 1;
  sujeta = false;
  /** ¿Va pulsando el antibloqueo? */
  abs = false;
  /** Cuánto van trabadas las ruedas de atrás, de 0 a 1. */
  traba = 0;
  /** Cuánto resbala cada eje contra donde agarra más (1 es el tope de la llanta; más, ya patina), y a cuántos m/s se arrastra su goma. */
  resbalaDelante = 0;
  resbalaAtras = 0;
  arrastraDelanteMs = 0;
  arrastraAtrasMs = 0;
  /** Giró más de media vuelta y va de espaldas: el embrague queda pisado hasta que se endereza o se para. */
  trompo = false;
  piso: Piso = 'asfalto';
  /** El golpe de la suspensión que falta oír, de 0 a 1: quien lo lee lo pone en 0. */
  golpe = 0;
  /** El empujón que acaba de entrar de golpe, de 0 a 1, al agarrar la marcha: quien lo lee lo pone en 0. */
  patada = 0;
  /** ¿Va raspando la baranda? Positivo por la izquierda, negativo por la derecha, 0 si no. */
  raspa = 0;
  /** El golpe contra ella que falta sentir, el más fuerte: quien lo lee lo pone en `null`. */
  choque: Choque | null = null;
  /** Cuánto pesa el volante, de 0 a 1, y cuánto se aflojó porque las de adelante ya no dan más. */
  pesa = 0;
  flojo = 0;
  /** Lo que sube la carrocería sobre sus resortes, en metros. */
  altoM = 0;
  peso!: PesoCarro;
  carro!: Carro;
  readonly punto: PuntoPista;
  private readonly alturas = new Float64Array(4);
  private readonly rapidez = new Float64Array(4);
  private readonly masaKg: number;
  private resto = 0;
  /** El ángulo de la cola hace un paso, sin signo, y lo rápido que crece, en rad/s. */
  private colaAntes = 0;
  private seVa = 0;

  /** Del centro de peso a cada eje, en metros. */
  private lD = 0;
  private lA = 0;
  /** El peso que ya se pasó de eje y de lado, en g. */
  private ejeSiente = 0;
  private ladoSiente = 0;
  /** Lo rápido que va girando el volante, en recorridos por segundo. */
  private vaVolante = 0;
  /** Cuánto va torcida ya la goma de cada eje, en radianes. */
  private gomaD = 0;
  private gomaA = 0;
  /** Cuánto muerde ya el freno, y por dónde va el pulso del antibloqueo. */
  private muerde = 0;
  private pulso = 0;
  /** Con las de atrás trabadas, la parte de la frenada que ponen ellas. */
  private frenaAtras = 0;
  /** La marcha que traía al dar el trompo: 0 si iba en punto muerto. */
  private traia = 0;
  /** El empuje, seguido de lejos y de cerca: de su diferencia sale si entró de golpe, y qué tan de golpe. */
  private empujeLento = 0;
  private empujeCerca = 0;
  private pateo = false;

  constructor(readonly marcha: Marcha, readonly pista: Pista, private readonly c: Pick<ConfigMotor, 'agarre' | 'masaCarroKg' | 'traccion' | 'marchas' | 'rpmCorte'>, public agarre = c.agarre, carro: Carro = CARROS[carroDe(c)]) {
    this.masaKg = c.masaCarroKg;
    this.ponerCarro(carro);
    this.punto = pista.punto(0);
    marcha.enCamino = true;
  }

  /** Con llantas de calle: uno de carreras ya se pesa con su piloto, y su caja pierde menos. */
  private get deCalle(): boolean {
    return this.c.agarre < 1.4;
  }

  /** El mismo motor en otro carro: sigue donde iba. */
  ponerCarro(carro: Carro): void {
    if (this.carro === carro) return;
    this.carro = carro;
    this.lD = carro.batallaM * (1 - carro.delante);
    this.lA = carro.batallaM * carro.delante;
    this.peso = new PesoCarro(carro);
    this.marcha.tren.rinde = this.deCalle ? carro.rinde : 1;
  }

  /** Lo que avanza hacia donde apunta, en m/s: negativo si va para atrás. */
  get vMs(): number {
    const { atras, velMs } = this.marcha;
    return atras ? -velMs : velMs;
  }
  /** Lo rápido que se mueve, vaya para donde vaya. */
  get rapidezMs(): number {
    return Math.hypot(this.marcha.velMs, this.ladoMs);
  }

  /** El ángulo con que la cola se sale, en radianes: 0 va derecho; positivo, la cola se va a la derecha. */
  get derrape(): number {
    return this.rapidezMs < 3 ? 0 : -Math.atan2(this.ladoMs - this.lA * this.giraRadS, this.vMs);
  }

  /** Lo más que giran las ruedas de adelante a esa velocidad, en radianes: lo que pide la curva más cerrada que aguantan, y un poco más. */
  alcanzaRad(v = this.vMs): number {
    const agarra = this.agarre * this.carro.lado * 0.88 * (Math.max(0.3, this.carga) + this.aire(v));
    return Math.min(GIRO_MAX, (this.carro.batallaM * agarra * G) / Math.max(1, v * v) + (this.dobla ?? AYUDAS[this.ayuda].dobla) * picoRad(this.agarre));
  }
  /** Lo que el aire lo aprieta contra el piso, contra su peso. */
  private aire(v: number): number {
    return (this.carro.aprieta * v * v) / (this.masaKg * G);
  }

  /** Lo pone en la pista, parado o rodando, derecho. */
  poner(sM: number, xM = 0, velMs = 0): void {
    this.sM = sM;
    this.xM = xM;
    this.desvia = this.ladoMs = this.giraRadS = this.volante = this.vaVolante = this.ruedasRad = this.colaAntes = this.seVa = this.raspa = 0;
    this.ejeG = this.cambiaDeEjeG = this.ejeSiente = this.ladoSiente = this.gomaD = this.gomaA = this.muerde = this.pulso = this.traba = this.pesa = this.flojo = 0;
    this.choque = null;
    this.trompo = this.abs = false;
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
    const { marcha: m, masaKg, agarre: mu0, carro, lD, lA } = this;
    const { tren } = m;
    const a = AYUDAS[this.ayuda];
    const p = this.pista.punto(this.sM, this.punto);
    const v = this.vMs;
    /** Hacia dónde rueda: lo que pide el tren va contra esto. */
    const va = m.atras ? -1 : 1;
    const medio = this.pista.anchoM / 2;
    const fuera = Math.abs(this.xM) - medio;
    this.piso = fuera > PIANO_M ? 'pasto' : fuera > 0 ? 'piano' : 'asfalto';
    const mu = mu0 * (this.piso === 'pasto' ? PASTO.agarra : 1);

    // — Lo que pesa: menos en una cresta, más en un valle, y las curvas con peralte también lo aprietan contra el piso —
    const jalaCurva = v * v * p.curva;
    this.resortes(dt, v, p);
    this.carga = Math.max(0, (G * Math.cos(p.peralte) + v * v * p.valle + jalaCurva * Math.sin(p.peralte)) / G + this.rebota);
    const pesoN = masaKg * G * (this.carga + this.aire(v));
    // Lo que le llega a los resortes: lo que se siente y lo que jala la cuesta.
    const ejeG = this.ejeG + p.cuesta;
    // Frenando se carga la trompa y acelerando la cola, pero no de golpe: primero se comprime el resorte.
    this.ejeSiente += (ejeG - this.ejeSiente) * Math.min(1, dt / PASA_S.largo);
    this.ladoSiente += (this.ladoG - this.ladoSiente) * Math.min(1, dt / PASA_S.lado);
    const atras = limita(1 - carro.delante + (this.ejeSiente * carro.altoM) / carro.batallaM, 0.03, 0.97);
    const pasaN = (masaKg * G * this.ladoSiente * carro.altoM) / carro.viaM;
    const ancha = 2 / (1 + carro.anchaAtras);
    const balanza = this.cola === 'suelta' ? carro.suelta : carro.balanza;
    const [topeD, topeA] = [
      mu * carro.lado * ancha * this.ladeado(pesoN * (1 - atras), pasaN * balanza),
      mu * carro.lado * ancha * carro.anchaAtras * this.ladeado(pesoN * atras, pasaN * (1 - balanza)),
    ];

    // — El volante: las manos llegan poco a poco, y a más velocidad cada vuelta mueve menos las ruedas —
    const falta = this.pideVolante - this.volante;
    const vuelve = Math.abs(this.pideVolante) < Math.abs(this.volante);
    const alcanza = this.alcanzaRad(v);
    const ritmo = carro.direccion * Math.min((vuelve ? MANOS.endereza : MANOS.dobla) * this.manos, (vuelve ? GIRAN.enderezaRadS : GIRAN.doblaRadS) / alcanza);
    const calma = Math.max(2 * dt, GIRAN.calmaS / (1 + (v / GIRAN.calmaMs) ** 2));
    this.vaVolante += (limita(falta / (2 * calma), -ritmo, ritmo) - this.vaVolante) * (dt / calma);
    this.volante = limita(this.volante + this.vaVolante * dt, -1, 1);
    const pico = picoRad(mu0);
    const ladoA = this.ladoMs - lA * this.giraRadS;
    const cola = Math.atan2(ladoA, Math.max(Math.abs(v), 1));
    // Si la cola se sale, el volante la sigue: es lo que hacen solas las ruedas de adelante cuando uno lo suelta.
    const sigue = v > 3 ? a.contravolante * cola * limita((Math.abs(cola) - 0.02) / 0.06, 0, 1) : 0;
    this.ruedasRad = limita(this.volante * alcanza + sigue, -GIRO_MAX, GIRO_MAX);

    // — Las llantas, de lado: cada eje mira a dónde va de verdad contra a dónde apunta, también de costado o de espaldas —
    const [cosD, sinD] = [Math.cos(this.ruedasRad), Math.sin(this.ruedasRad)];
    const ladoD = this.ladoMs + lD * this.giraRadS;
    const cruzaD = ladoD * cosD - v * sinD;
    const ruedaD = Math.max(Math.abs(v * cosD + ladoD * sinD), 1);
    const ruedaA = Math.max(Math.abs(v), 1);
    const rueda2 = v * v + this.ladoMs ** 2;
    const tuerce = Math.min(1, (dt * Math.sqrt(rueda2)) / Math.max(1e-6, Math.min(TUERCE.m, TUERCE.aMs2 * rueda2)));
    const angD = (this.gomaD += (-Math.atan2(cruzaD, ruedaD) - this.gomaD) * tuerce);
    const angA = (this.gomaA += (-cola - this.gomaA) * tuerce);
    // Quien maneja también aprieta las llantas: de lo que empujan, esa parte no les quita agarre para doblar.
    const llevan = this.deCalle ? carro.lleva : 0;
    const empujaN = (va * tren.empujaN) / (1 + llevan / masaKg);
    const frenaN = m.freno * masaKg * G;
    const cuatro = this.c.traccion === 'cuatro';
    // Los frenos de atrás aprietan menos de lo que su peso aguanta, para que la cola no se suelte al frenar.
    const frenaA = this.traba > 0 ? this.frenaAtras : 0.85 * atras;
    const largoD = (cuatro ? empujaN * (1 - atras) : 0) - va * frenaN * (1 - frenaA);
    const largoA = empujaN * (cuatro ? atras : ancha) - va * frenaN * frenaA;
    // Una llanta que patina se va para donde gira: de lado le queda lo que su arrastre tenga de lado, y derecho lo demás.
    const corre = Math.max(0, Math.abs(tren.deslizaMs) - 0.08 * ruedaA);
    const eje = (ang: number, cruzaMs: number, rueda: number, tope: number, largo: number, patina: number) => {
      const parte = deLado(ang, mu0);
      const deLadoMs = Math.abs(cruzaMs);
      const arrastra = Math.hypot(Math.max(0, deLadoMs - rueda * Math.tan(pico)), patina);
      const goma = 1 - ARRASTRA.pierde * (1 - Math.exp(-arrastra / ARRASTRA.aMs));
      const libre = Math.sqrt(Math.max(0.04, 1 - (largo / Math.max(1, tope / carro.lado)) ** 2));
      const suyo = (0.4 + deLadoMs) / Math.hypot(0.4 + deLadoMs, patina);
      return { parte, arrastra, goma, n: tope * goma * parte * (patina > 0 ? Math.min(Math.max(libre, 0.5), suyo) : libre), resbala: Math.hypot(ang / pico, patina / (1 + 0.05 * rueda)), suyo };
    };
    const D = eje(angD, cruzaD, ruedaD, topeD, largoD, cuatro ? corre : 0);
    const A = eje(angA, ladoA, ruedaA, topeA, largoA, corre);
    const fD = D.n;
    // — El freno de mano: una rueda trabada no sabe de lado ni de derecho, solo raspa contra donde va. Por eso la cola se suelta —
    this.jalar(dt, v, cola, pico);
    const raspaMs = Math.hypot(v, ladoA);
    const raspaN = (topeA / carro.lado) * (1 - ARRASTRA.pierde * (1 - Math.exp(-raspaMs / ARRASTRA.aMs))) * Math.min(1, raspaMs);
    const fA = A.n + this.traba * ((-raspaN * ladoA) / Math.max(raspaMs, 0.1) - A.n);
    const rapidez = Math.hypot(v, this.ladoMs);
    const rodando = Math.min(1, rapidez / 2);
    // Frenando a fondo, el antibloqueo las deja girar un poco más lento que el piso: también resbalan, y más las de adelante.
    const pega = this.abs ? 1.16 : 0.85 * this.muerde;
    const jala = this.abs ? 0.07 * Math.abs(v) : 0;
    this.resbalaDelante = Math.hypot(D.resbala, pega) * rodando;
    this.resbalaAtras = Math.max(Math.hypot(A.resbala, 0.8 * pega) * Math.max(rodando, Math.min(1, corre)), 2.5 * this.traba * rodando);
    this.arrastraDelanteMs = Math.hypot(D.arrastra, jala);
    this.arrastraAtrasMs = Math.max(Math.hypot(A.arrastra, 0.5 * jala), this.traba * raspaMs);
    const uso = (ang: number, parte: number, largo: number, tope: number) => Math.hypot(Math.abs(ang) > pico ? Math.abs(ang) / pico : parte, limita((largo * carro.lado) / Math.max(1, tope), -1, 1));
    this.usoDelante = uso(angD, D.parte, largoD, topeD);
    this.usoAtras = uso(angA, A.parte, largoA, topeA);
    const mueve = limita((Math.abs(v) - 2) / AFLOJA.aMs, 0, 1);
    const suelta = limita((Math.abs(angD) / pico - AFLOJA.desde) / (AFLOJA.hasta - AFLOJA.desde), 0, 1);
    this.flojo += (mueve * suelta * suelta * (3 - 2 * suelta) - this.flojo) * Math.min(1, dt / AFLOJA.tardaS);
    this.pesa = Math.abs(D.parte) * mueve * (1 - 0.7 * this.flojo);

    // — El control de estabilidad: si la cola se va más de lo que deja, frena una rueda y lo endereza —
    // Mira también lo rápido que se está yendo: así llega antes del trompo y no después.
    this.seVa += ((Math.abs(cola) - this.colaAntes) / dt - this.seVa) * Math.min(1, dt / 0.03);
    this.colaAntes = Math.abs(cola);
    // Con el freno de mano puesto no se mete: la cola se va porque la pidieron.
    const pasa = a.cola === null || v < 5 ? 0 : (1 - this.traba) * Math.max(0, Math.abs(cola) + 0.12 * Math.max(0, this.seVa) - a.cola * pico);
    this.sujeta = pasa > 0;
    const enderezaNm = -Math.sign(this.giraRadS - v * p.curva) * Math.min(1, pasa / 0.07) * 0.5 * mu * pesoN * (carro.viaM / 2);

    // — Cómo se mueve —
    const ladoN = fD * cosD + fA;
    const cae = -G * Math.sin(p.peralte);
    const seAbreMs2 = ladoN / masaKg - v * this.giraRadS - cae;
    this.ladoMs += seAbreMs2 * dt;
    // Parejo en la curva esto vale cero: solo frena el vaivén, y no cambia cuánto dobla. Con la cola ya ida no ayuda: de ahí lo saca quien maneja.
    if (Math.abs(v) > 8) this.giraRadS += (COLAS[this.cola].amarra * limita((AMARRA_HASTA - Math.abs(cola) / pico) / (AMARRA_HASTA - 1), 0, 1) * (1 - this.traba) * seAbreMs2 * dt) / v;
    // Girando sobre sí mismo, las cuatro ruedas raspan de lado.
    const raspan = RASPAN * this.giraRadS * Math.abs(this.giraRadS);
    this.giraRadS += ((fD * cosD * lD - fA * lA + enderezaNm) / (masaKg * lD * lA * carro.gira) - raspan) * dt;
    if (rapidez < 1.5) {
      // Casi parado las llantas ruedan sin resbalar: el carro va por donde apuntan.
      const k = Math.min(1, dt * 14 * (1 - rapidez / 1.5));
      const gira = (v * Math.tan(this.ruedasRad)) / carro.batallaM;
      this.giraRadS += (gira - this.giraRadS) * k;
      this.ladoMs += (gira * lA - this.ladoMs) * k;
    }
    this.ladoG = ladoN / masaKg / G;
    const avanza = (v * Math.cos(this.desvia) - this.ladoMs * Math.sin(this.desvia)) / Math.max(0.3, 1 - p.curva * this.xM);
    this.xM += (v * Math.sin(this.desvia) + this.ladoMs * Math.cos(this.desvia)) * dt;
    this.desvia += (this.giraRadS - p.curva * avanza) * dt;
    if (Math.abs(this.desvia) > Math.PI) this.desvia -= Math.sign(this.desvia) * 2 * Math.PI;
    this.sM += avanza * dt;
    this.baranda(v);
    // El motor también empuja a la carrocería para el otro lado: un acelerón la mece, aun parado.
    this.peso.avanzar(dt, { ejeG, ladoG: this.ladoG + (MOTOR_LADEA * m.parJunto) / (masaKg * G * carro.viaM) });

    // — Lo que le toca al tren: cuánto pesan las ruedas que empujan, descontado lo que gastan en doblar, y cuánto frenan la cuesta y la curva —
    const queda = corre > 0 ? Math.sqrt(Math.max(0, 1 - A.suyo ** 2)) * A.goma : 0;
    const gastan = Math.max(0.15, queda, Math.sqrt(Math.max(0, 1 - (0.95 * A.parte) ** 2)));
    // Quien maneja pesa: aprieta las llantas y hay que empujarlo. Frenando no se nota, porque lo que empuja de más también lo agarra de más.
    tren.pisa = ((this.carga + this.aire(v) + llevan / masaKg) * (cuatro ? 1 : atras * carro.anchaAtras) * gastan * mu) / this.c.agarre;
    const rueda = Math.abs(v) > 0.5;
    // De espaldas, dar gas hace girar las ruedas contra lo que viene: lo van parando.
    const contra = this.trompo && m.atras ? 0.8 * this.gas * mu * pesoN * (cuatro ? 1 : atras) : 0;
    tren.jalaN = va * (masaKg * G * p.cuesta + fD * sinD - masaKg * this.ladoMs * this.giraRadS) + (this.piso === 'pasto' && rueda ? PASTO.frenaG * pesoN : 0) + (pasa > 0 ? 0.2 * mu * pesoN * Math.min(1, pasa / 0.1) : 0) + (this.raspa && rueda ? BARANDA.raspa * pesoN : 0) + contra + llevan * G * Math.max(0, tren.empujeG) + (this.deCalle ? carro.frente * v * v : 0);

    // — Los pedales, con quien los cuida —
    // Saliendo derecho, la llanta empuja más si resbala un poco: la computadora deja eso y no ahoga el motor.
    const sale = Math.max(0, 1 - Math.abs(v) / SALE.hastaMs) * Math.max(0, 1 - 3 * Math.abs(this.volante)) * limita((this.gas - SALE.desde) / (1 - SALE.desde), 0, 1);
    const libre = a.patinaMs === null ? Infinity : Math.max(a.patinaMs, a.patinaMs + (SALE.patinaMs - a.patinaMs) * sale) + a.patinaPorMs * Math.abs(v);
    const meta = Math.min(1 - Math.min(1, pasa / 0.04), limita(1 - (tren.deslizaMs - libre) / 2.5, 0.45, 1));
    this.deja += (meta - this.deja) * Math.min(1, dt / (meta < this.deja ? 0.03 : 0.09));
    m.gas = this.gas * this.deja * (1 - this.traba);
    [m.pisa, m.curvaG] = [this.gas, Math.abs(this.ladoG) / mu];
    // El antibloqueo frena hasta donde agarran las llantas, y en curva guarda para doblar. Al tope, suelta y aprieta: se siente en el pedal y se oye.
    this.muerde += (this.freno - this.muerde) * Math.min(1, dt / carro.muerdeS);
    const tope = mu * carro.frena * (this.carga + this.aire(v)) * Math.max(0.35, Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(D.parte)) ** 2 * 0.8)));
    this.abs = this.muerde > 0.9 && Math.abs(v) > 3;
    this.pulso = this.abs ? (this.pulso + dt * ABS_HZ) % 1 : 0;
    // Lo que agarra la llanta ya no cambia: si el motor empuja por lo que pesa girando, el freno pone eso de más; si ayuda a frenar, pone menos.
    const motorG = this.gas > 0.05 ? 0 : limita(tren.empujaN / (masaKg * G), -0.3, 0.3);
    m.freno = limita(this.muerde * (tope * (this.abs && this.pulso > 0.6 ? 1 - carro.pulsa : 1) + motorG), 0, FRENO_MAX);
    if (this.traba > 0) {
      const [adelante, deAtras] = [m.freno * (1 - 0.85 * atras) * (1 - (1 - MANO.delante) * this.traba), m.freno * 0.85 * atras * (1 - this.traba) + (this.traba * raspaN * Math.abs(v)) / Math.max(raspaMs, 0.1) / (masaKg * G)];
      m.freno = adelante + deAtras;
      this.frenaAtras = deAtras / Math.max(0.01, m.freno);
    }
    // Con la misma suavidad que `empujeG`, para que se descuente a la vez.
    this.cambiaDeEjeG += ((this.ladoMs * this.giraRadS) / G - this.cambiaDeEjeG) * Math.min(1, dt / 0.02);
    m.avanzar(dt);
    this.ejeG = va * tren.empujeG - this.cambiaDeEjeG;
    this.sentirEmpuje(dt, va * this.ejeG);
    this.girarse(va);
  }

  /** El cuerpo no siente el empuje, sino que entre de golpe (onset cue): pisar poco a poco no patea. */
  private sentirEmpuje(dt: number, e: number): void {
    this.empujeLento += ((e - this.empujeLento) * dt) / PATADA.lentoS;
    this.empujeCerca += ((e - this.empujeCerca) * dt) / PATADA.cercaS;
    const salto = e - this.empujeLento;
    if (salto < PATADA.desdeG / 3) this.pateo = false;
    else if (!this.pateo && salto > PATADA.desdeG) {
      this.pateo = true;
      this.patada = Math.max(this.patada, Math.min(1, (e - this.empujeCerca) / PATADA.cercaS / PATADA.enteraGs));
    }
  }

  /** Traba las de atrás, o las suelta. Una vez que la cola se fue, siguen trabadas aunque se enderece el volante para corregir. */
  private jalar(dt: number, v: number, cola: number, pico: number): void {
    const [desde, hasta] = MANO.dejaMs;
    const deja = this.ayuda === 'apagado' ? 1 : limita((hasta - Math.abs(v)) / (hasta - desde), 0, 1);
    const pide = Math.max(limita((this.gira - MANO.desde) / (MANO.hasta - MANO.desde), 0, 1), this.traba > 0.5 && Math.abs(cola) > pico ? 1 : 0);
    const falta = AYUDAS[this.ayuda].mano;
    const cabe = falta === null ? 1 : limita((falta * Math.min(1, MANO.aMs / Math.max(1, Math.abs(v))) - Math.abs(cola) - MANO.ve * Math.max(0, this.seVa)) / 0.15, 0, 1);
    const meta = this.mano * deja * pide * cabe;
    this.traba += limita(meta - this.traba, -dt / MANO.suelta, dt / MANO.agarra);
  }

  /** Lo que agarra un eje con ese peso cuando la curva le pasa esto de una rueda a la otra, en N. */
  private ladeado(pesoN: number, pasaN: number): number {
    const d = Math.min(Math.abs(pasaN), pesoN / 2);
    return Math.max(0.3 * pesoN, pesoN * (1 + CARGADA) - (CARGADA * (pesoN ** 2 / 2 + 2 * d ** 2)) / ((this.masaKg * G) / 4));
  }

  /** En un trompo el carro pasa de ir de frente a ir de espaldas sin perder lo que llevaba. Mientras, el embrague va pisado; derecho otra vez, entra la marcha que toca. */
  private girarse(va: number): void {
    const { marcha: m } = this;
    if (m.velMs <= 0 && Math.abs(this.ladoMs) > 2 && va * this.ladoMs * this.giraRadS < 0) {
      if (!this.trompo) {
        this.trompo = true;
        this.traia = m.haciaMarcha;
        m.cambiando = 0;
        m.pedirMarcha(0);
      }
      m.atras = !m.atras;
      return;
    }
    if (!this.trompo) return;
    const quieto = this.rapidezMs < 1.2;
    if (!quieto && (m.atras || Math.abs(this.derrape) > 0.5)) return;
    this.trompo = m.atras = false;
    if (quieto) m.velMs = 0;
    if (!this.traia || m.estado !== 'encendido' || m.haciaMarcha !== 0) return;
    let g = 1;
    while (g < this.c.marchas.length && m.rpmRueda(g) > 0.75 * this.c.rpmCorte) g++;
    m.pedirMarcha(g);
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
    const ibaMs = Math.hypot(v, this.ladoMs);
    // Un roce sigue de largo; de frente, se queda casi parado.
    const { atras } = this.marcha;
    const largo = v * c - this.ladoMs * s;
    const sigue = atras ? Math.min(0, largo + 0.5 * hacia) : Math.max(0, largo - 0.5 * hacia);
    // De reversa pega con la cola y se queda como iba.
    if (!atras) this.desvia *= hacia > 1 ? 0.35 : 0.98;
    this.giraRadS *= hacia > 1 ? 0.3 : 0.9;
    const [c2, s2] = [Math.cos(this.desvia), Math.sin(this.desvia)];
    const vuelve = -lado * BARANDA.rebota * hacia;
    if (hacia > TOCA_MS) {
      const [quita, aLoLargo] = [vuelve - lado * hacia, sigue - largo];
      const deltaMs = Math.hypot(quita, aLoLargo);
      if (deltaMs > (this.choque?.deltaMs ?? 0)) this.choque = { deltaMs, izqMs: quita * c - aLoLargo * s, adelanteMs: aLoLargo * c + quita * s, lado, ibaMs, deFrente: Math.asin(limita(hacia / Math.max(ibaMs, 1e-3), 0, 1)) };
    }
    this.ladoMs = vuelve * c2 - sigue * s2;
    if (hacia > 1) this.marcha.velMs = Math.max(0, (atras ? -1 : 1) * (sigue * c2 + vuelve * s2));
  }

  private rebota = 0;
  /** Las cuatro esquinas sobre sus resortes, cada una con el asfalto que pisa. */
  private resortes(dt: number, v: number, p: PuntoPista): void {
    const { resorteHz, amortigua, batallaM, viaM, delante } = this.carro;
    const w = 2 * Math.PI * resorteHz;
    let [suma, alto] = [0, 0];
    for (let i = 0; i < 4; i++) {
      // `sM` es donde va el peso: cada eje pisa lo suyo, adelante o atrás de ahí.
      const s = this.sM + batallaM * (i < 2 ? 1 - delante : -delante);
      const x = this.xM + (i % 2 ? -viaM : viaM) / 2;
      let piso = this.pista.bacheM(s, x, p.gastado);
      if (this.piso === 'pasto') piso += 0.02 * Math.sin(s * 1.9 + i) + 0.012 * Math.sin(s * 4.3 + 2 * i);
      const y = this.alturas[i]!;
      const f = w * w * (piso - y) - 2 * amortigua * w * this.rapidez[i]!;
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
