// Taller de motores (F21) · el sonido, muestra por muestra y sin grabaciones. Cada variable del motor tiene su peso, como en el banco de sonido propio del que sale esta
// versión propia: el gas que suelta cada cilindro entra a su tubo, los tubos se juntan en el colector y se empujan entre sí, pasan por las cámaras, la cola y el silenciador,
// y aparte llegan el hierro del bloque, la caja y la correa. No usa nada del navegador: corre en el hilo de audio, en el principal (respaldo) y en Node (pruebas).
import { Biquad, Estado, Limitador, Linea, PasaTodo, paraEstado } from './filtros';
import { llenaCiclo, type Cojera, type Sueno } from './encendido';
import { CILINDROS_MAX } from './modelo';
import { CAPAS_NORMALES, CLAVES_CAPA, type NivelCapas } from './capas';

export interface PulsoCilindro {
  enciende: number;
  bancada: 0 | 1;
  duerme?: Sueno;
}

/** El carácter del motor: lo que no cambia mientras anda. Sale de las piezas (`caracter.ts`) y de las perillas. */
export interface Caracter {
  /** Largo de los tubos de cada cilindro, en m. */
  primarios: number;
  /** Del colector a la punta, en m: la nota grave. */
  cola: number;
  resonancia: number;
  /** Cuánto agudo deja pasar el silenciador. */
  apertura: number;
  camara: number;
  dual: number;
  tuboH: number;
  /** Cuánto se empujan los cilindros entre sí en la unión. */
  colector: number;
  radiacion: number;
  asimetria: number;
  /** Mariposas del escape que abren con gas y vueltas. */
  valvula: number;
  turbinas: number;
  rasgado: number;
  /** Frentes de onda que se afilan a mucha presión. */
  restallido: number;
  grave: number;
  cajaHz: number;
  cajaQ: number;
  flujo: number;
  barrido: number;
  desequilibrio: number;
  /** Cuánto cambia de ronco a metálico al subir de vueltas. */
  mutacion: number;
  aspiracion: number;
  /** Admisión que abre por escalones a 36 % y 63 % del giro. */
  etapas: number;
  mecanico: number;
  metal: number;
  metalHz: number;
  petardos: number;
  petardoHz: number;
  petardoSeco: number;
  /** 0: la mezcla prende en la punta; 1: en el colector. */
  petardoDentro: number;
  /** Órdenes del motor (vueltas del cigüeñal) que se generan o se realzan. */
  oscA: number;
  oscANivel: number;
  oscB: number;
  oscBNivel: number;
  ordenA: number;
  ordenADb: number;
  ordenB: number;
  ordenBDb: number;
  /** 0 cabina, 1 en la punta del tubo. */
  microfono: number;
  ancho: number;
  espacio: number;
  difusion: number;
  aireHz: number;
  opacidad: number;
  corteGraves: number;
  dbGrave: number;
  dbGolpe: number;
  dbMedio: number;
  dbTrompeta: number;
  dbRasgado: number;
  rasgadoHz: number;
  dbFilo: number;
  dbAgudo: number;
  compensa: number;
  /** Dónde resuena cada parte, como el tamaño de una garganta: menos de 1, más grande y grave; más de 1, más chica y aguda. */
  vozGolpe: number;
  vozTubo: number;
  vozFilo: number;
}

/** Cómo canta un compresor. */
export interface VozCompresor {
  /** Veces que su nota se repite en cada vuelta del motor. */
  porVuelta: number;
  /** Cuánto pesan la nota y sus tres armónicos. */
  peso: readonly [number, number, number, number];
  /** 0: suena desde abajo. 1: crece con el cuadrado del giro. */
  crece: number;
  /** Aire que se oye, y cuánto late al paso de los lóbulos, de 0 a 1. */
  aire: number;
  late: number;
}

/** Lo que cambia al cambiar piezas o mover perillas. */
export interface ConfigSonido {
  cilindros: PulsoCilindro[];
  rpmCorte: number;
  caracter: Caracter;
  /** Cuánto se oye cada capa (1 = tal cual). */
  capas: NivelCapas;
  /** Cuántas veces se puede acercar como mucho lo que suena, para oír bien una capa sola. 1: nada. */
  sola: number;
  /** Levas bravas: cuánto cojea en ralentí, de 0 a 1. */
  temblor: number;
  /** Cómo cojea uno que enciende en cada vuelta; `null` en los de cuatro tiempos. */
  cojera: Cojera | null;
  tubosParejos: boolean;
  /** Cuánto más cerca del oído está una bancada que la otra, de 0 a 1: si los lados se turnan casi no se nota; si disparan a ráfagas, se oye cuál truena. */
  cercania: number;
  /** 1: cilindros de 776 cm³. Menos: golpes más cortos y agudos. */
  tamano: number;
  /** Engranes rectos: aúllan. Los helicoidales apenas cantan. */
  rectos: boolean;
  /** Los engranes que unen dos cigüeñales: dientes que pasan en cada vuelta y qué tan fuerte cantan. `null`: hay uno solo. */
  cadena: { dientes: number; nivel: number } | null;
  /** El motor eléctrico: tirones de sus imanes en cada vuelta y qué tan fuerte cantan. `null`: no lleva. */
  electrico: { porVuelta: number; nivel: number } | null;
  /** Lo que se oye de mover las válvulas: qué tan fuerte es cada golpecito al cerrar, su tono y lo que dura. `null`: levas arriba con resorte, que no se oyen aparte. */
  valvulas: { nivel: number; hz: number; duraS: number } | null;
  /** Los cilindros de una estrella giratoria, que baten el aire: cuántos pasan por vuelta y qué tan fuerte se oyen en el corte. `null`: el motor está quieto. */
  aspas: { cuantas: number; nivel: number } | null;
  /** 0: caja de carreras, seca. 1: caja vieja, con juego. */
  cambioLento: number;
  diesel: boolean;
  turbo: boolean;
  compresor: VozCompresor | null;
  nivelSoplador: number;
  /** El aire del turbo o del compresor y el de su válvula: 1 se oye, 0 apagado. El silbido va aparte. */
  siseo: number;
  soplo: number;
  turboTamano: number;
  /** Tono del motor de arranque. */
  arranqueHz: number;
}

/** Lo que cambia mientras anda. Es el mismo estado que mueve el dibujo. */
export interface EstadoSonido {
  rpm: number;
  /** Grados girados por el cigüeñal desde que se encendió: el sonido y el dibujo van por el mismo cilindro. */
  grados: number;
  gas: number;
  /** Par que da ahora sobre el que puede dar, de 0 a 1. */
  carga: number;
  /** La misma, como se oye: contra el limitador, la que llevaba al tocarlo. Solo para el sonido: el calor, el humo y el temblor van con `carga`. Sin ella, `carga`. */
  cargaOida?: number;
  /** Fracción de cilindros sin chispa: corte de vueltas y cambios. */
  corte: number;
  /** Rebotes por segundo contra el limitador; 0 si no lo toca. */
  limite: number;
  /** 1 mientras la mitad de los cilindros descansa. */
  descanso: number;
  encendido: boolean;
  arrancando: boolean;
  /** Gasolina que se quema en el escape, de 0 a 1. */
  petardeo: number;
  /** Carga fresca tras un corte, de 0 a 1. */
  reentrada: number;
  /** Válvulas al límite, de 0 a 1. */
  estres: number;
  /** Válvulas que ya no siguen a la leva y rebotan en su asiento, de 0 a 1. */
  flota: number;
  /** Presión del turbo o compresor sobre su tope. */
  soplo: number;
  /** Cuánto trabaja el compresor: 0 si su embrague lo suelta. */
  compresor: number;
  /** Dientes que pasan por cada vuelta del motor en la marcha puesta; 0 en punto muerto. */
  dientes: number;
  /** Dientes por segundo del piñón del diferencial: sigue a las ruedas, no al motor. */
  pinionHz: number;
  /** Fuerza que pasa por los engranes, de 0 a 1. */
  parCaja: number;
  /** Vueltas del cardán por segundo, y cuánto latiguea, de 0 a 1. */
  cardanHz: number;
  latigo: number;
  /** La leva brava ya entró, o el dos tiempos ya está en su banda, de 0 a 1. */
  despierta: number;
  /** Óxido nitroso que entra, de 0 a 1. */
  nitroso: number;
  /** Fuerza del motor eléctrico sobre su tope: positiva si empuja, negativa si frena y recarga. */
  electrico: number;
  /** Puntos de detonación (0: no cascabelea). */
  detona: number;
}

export const EN_SILENCIO: EstadoSonido = { rpm: 0, grados: 0, gas: 0, carga: 0, corte: 0, limite: 0, descanso: 0, encendido: false, arrancando: false, petardeo: 0, reentrada: 0, estres: 0, flota: 0, soplo: 0, compresor: 0, dientes: 0, pinionHz: 0, parCaja: 0, cardanHz: 0, latigo: 0, despierta: 0, nitroso: 0, electrico: 0, detona: 0 };

/**
 * horquilla: la marcha que sale · sincro: los conos que igualan las vueltas · dientes: el engrane que entra y rebota en su juego ·
 * ladrido: el golpe de presión del cambio · bufido: la mariposa que cierra · soplo: la válvula del turbo · holgura: los dientes de la caja al chocar ·
 * acople: la marcha que agarra · petardo: una explosión en el escape · revienta: se rompió.
 */
export type TipoGolpe = 'ladrido' | 'bufido' | 'soplo' | 'horquilla' | 'sincro' | 'dientes' | 'holgura' | 'acople' | 'petardo' | 'revienta';
export interface GolpeSonido {
  /** Dentro de cuánto, en segundos. Solo los petardos. */
  en?: number;
  tipo: TipoGolpe;
  fuerza: number;
}

const DOSPI = 2 * Math.PI;
/** Cada cuántas muestras se recalcula lo que depende de las vueltas. */
const CONTROL = 32;
const TRAMO = 128;
/**
 * El motor contra su limitador: en cada rebote prende esta parte del tiempo (`prende`) y el resto solo sopla (`sopla`). Al volver, las primeras explosiones llevan `fuerza` de más, que se va en
 * `fuerzaS`, y `truena` es la probabilidad de que estalle además lo que quedó en el escape (`estallido`, corto: `hondo`). `varia`: cuánto cambia de un rebote a otro. Afinado por espectro.
 */
const TOPE = { prende: 0.56, sopla: 0.28, fuerza: 0.55, fuerzaS: 0.03, truena: 0.7, estallido: 0.36, hondo: 0.08, varia: 0.3 } as const;
/** Deja lo sostenido por debajo del limitador. */
const MARGEN = 0.41;
/** Energía media (los dos canales) desde la que actúa el nivelador. */
const TECHO_FONDO = 0.05;
/** El trago de cada cilindro: a cuántos grados de su explosión es más fuerte, cuánto dura para cada lado, lo que sopla entre uno y otro y cuánto destaca el más cercano. */
const TRAGO_A = 440;
const TRAGO_MEDIO = 120;
const TRAGO_FILO = 14;
const TRAGO_PISO = 0.12;
const CERCANO = 0.3;
/** Del aire que entra, cuánto es soplo y cuánto es la nota de los tragos. Medido: la aspiración suena igual de fuerte que antes, pero late con el motor. */
const SOPLO_ADMISION = 0.85;
const VOZ_ADMISION = 0.48;
/** Lo que se oye del motor en una bocina chica: entre estos dos. Un ralentí es casi todo más grave; y más arriba queda el soplo, que subido tapa el tic de las válvulas. */
const CERCA_HZ = 300;
const CERCA_HASTA_HZ = 1100;
/** Nivel de esa parte desde el que ya no hace falta acercarse, y cuánto se acerca como mucho (14 dB). */
const CERCA_DESDE = 0.045;
const CERCA_MAX = 5;
/** Energía hasta la que se acerca una capa sola. */
const SOLA_HASTA = 0.012;
/** Modos propios de un bloque de fundición: [veces la frecuencia base, Q, peso]. */
const MODOS: readonly (readonly [number, number, number])[] = [
  [1, 22, 1],
  [1.67, 26, 0.66],
  [2.58, 24, 0.45],
  [4.04, 19, 0.27],
  [5.87, 15, 0.15],
];
/** Modos de una caja de cambios: el cárter abajo y los engranes de acero arriba. [Hz, Q, peso]. A oído, sin medir en una caja real. */
const MODOS_CAJA: readonly (readonly [number, number, number])[] = [
  [148, 6, 1],
  [236, 9, 0.95],
  [392, 13, 0.8],
  [655, 17, 0.6],
  [1130, 24, 0.42],
  [1195, 26, 0.3],
  [1980, 28, 0.16],
];
/** Cuándo toca cada diente al entrar, en segundos, y con cuánta fuerza: entra, rebota en su juego y asienta. */
const REBOTES: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.0085, 0.5],
  [0.0205, 0.24],
];
/** Un golpe de acero: medio seno de `ancho` segundos. Corto, agudo; largo, sordo. */
const golpeSeco = (t: number, ancho: number): number => (t >= 0 && t < ancho ? Math.sin((Math.PI * t) / ancho) : 0);

const GOLPE_CAJA = 0.55;

/** Lo que pierde el silenciador según cuánto abre, medido en el banco: así abrirlo cambia el color y no el volumen. */
const PIERDE = [1.19, 0.82, 0.83, 0.89, 1.05, 1.3];
function compensaSilenciador(o: number): number {
  const x = Math.max(0, Math.min(1, o)) * 5;
  const i = Math.floor(x);
  return PIERDE[i]! + (PIERDE[Math.min(5, i + 1)]! - PIERDE[i]!) * (x - i);
}

/** Un golpe suelto que se apaga solo. */
interface Suelto {
  f: number;
  t: number;
}
const suelto = (): Suelto => ({ f: 0, t: 0 });

export class Sintetizador {
  readonly tope: Limitador;
  private readonly fs: number;
  private cfg: ConfigSonido | null = null;
  private readonly meta: EstadoSonido = { ...EN_SILENCIO };
  private semilla = 22222;
  // — Cigüeñal —
  private grados = 0;
  private ciclo = 0;
  private corrige = 0;
  private rpm = 0;
  private gas = 0;
  private carga = 0;
  private despierta = 0;
  // — Cilindros —
  private n = 0;
  private readonly bancos: [number[], number[]] = [[], []];
  private readonly angulo = new Float64Array(CILINDROS_MAX);
  private readonly fuerza = new Float64Array(CILINDROS_MAX);
  /** 0: trabaja. 1: desconectado. 2: de los que descansan. */
  private readonly sueno = new Uint8Array(CILINDROS_MAX);
  private vivos = 1;
  private readonly anchura = new Float64Array(CILINDROS_MAX);
  private readonly largo = new Float64Array(CILINDROS_MAX);
  private readonly tubos = Array.from({ length: CILINDROS_MAX }, () => new Linea(4096));
  private readonly lpTubo = new Float64Array(CILINDROS_MAX);
  private readonly llega = new Float64Array(CILINDROS_MAX);
  private readonly envA = new Float64Array(CILINDROS_MAX);
  private readonly envD = new Float64Array(CILINDROS_MAX);
  private readonly envE = new Float64Array(CILINDROS_MAX);
  private readonly kA = new Float64Array(CILINDROS_MAX);
  private readonly kD = new Float64Array(CILINDROS_MAX);
  private readonly kE = new Float64Array(CILINDROS_MAX);
  private readonly banco = new Float64Array(2);
  private readonly vuelve = new Float64Array(CILINDROS_MAX);
  private ecoCamaras = 0;
  // — Escape —
  private readonly colas = [new Linea(16384), new Linea(16384)] as const;
  private readonly camaras = [new Linea(4096), new Linea(4096)] as const;
  private readonly lpCola = new Float64Array(2);
  private readonly lpCamara = new Float64Array(2);
  private readonly radia = new Float64Array(2);
  private dP = 0;
  private dC = 0;
  private dK = 0;
  private calor = 0.35;
  private deriva = 0;
  private readonly sil1: Biquad;
  private readonly sil2: Biquad;
  /** El silenciador del viento, aparte para poder oírlo solo. */
  private readonly sil3: Biquad;
  private readonly sil4: Biquad;
  private readonly cabina: Biquad;
  private readonly fTurbulencia = new Estado();
  private readonly fTurbulencia2 = new Estado();
  private readonly fTurbina = new Estado();
  private readonly fRasgado = new Estado();
  private readonly fCaja = new Estado();
  private readonly fSub = new Estado();
  private readonly fAdmision = new Estado();
  private energia = 0;
  // — Hierro, caja y correa —
  private readonly modos = MODOS.map(() => new Estado());
  private readonly fModos = new Estado();
  private faseAdm = 0;
  private readonly modosCaja = MODOS_CAJA.map(() => new Estado());
  private cajaViva = 0;
  private faseEngrane = 0;
  private fasePinon = 0;
  private dientes = 0;
  private canta = 0;
  private pinionHz = 0;
  private faseCardan = 0;
  private latigo = 0;
  private readonly horquilla = suelto();
  private readonly dientesGolpe = suelto();
  private readonly sincro = suelto();
  private readonly fSincro = new Estado();
  private readonly fNitroso: Biquad;
  private nitroso = 0;
  private faseEje = 0;
  private faseCadena = 0;
  private faseElectrico = 0;
  private electrico = 0;
  private faseValvulas = 0;
  private tic = 0;
  private flota = 0;
  private esperaRebote = 0;
  private faseAspas = 0;
  private readonly fAspas: Biquad;
  private readonly fTic: Biquad;
  private faseCorrea = 0;
  private faseArranque = 0;
  private faseEstres = 0;
  private faseSoplador = 0;
  private faseCompresor = 0;
  private compresor = 0;
  private toc = 0;
  private esperaToc = 0;
  /** Por dónde va el rebote contra el limitador, de 0 a 1, lo que dura este, y la fuerza de más con que vuelve la chispa. */
  private rebote = 0;
  private reboteDura = 1;
  private vuelve1 = 0;
  private cascabel = 0;
  private arranca = 0;
  private giroTurbo = 0;
  private readonly fArranque = new Estado();
  private readonly fToc = new Estado();
  private readonly fClac: Biquad;
  private readonly fCascabel: Biquad;
  private readonly fAire: Biquad;
  /** Cuánto traga el motor en cada grado del ciclo (1 = lo que tragaría parejo). */
  private readonly tragos = new Float32Array(721);
  private readonly oyeCapa: NivelCapas = { ...CAPAS_NORMALES };
  /** Con `mide`, lo fuerte que suena cada capa, en el orden de `CLAVES_CAPA`. Apagado no cuesta nada. */
  mide = false;
  readonly medidas = new Float32Array(CLAVES_CAPA.length);
  private readonly deMecanica = { metal: 0, caja: 0, soplador: 0 };
  private sube = 1;
  private tragoSoplo = 1;
  private tragoVoz = 0;
  // — Golpes —
  /** Hasta cuatro petardos a la vez: uno nuevo ya no corta la cola del anterior. */
  private readonly petardos = [0, 1, 2, 3].map(() => ({ f: 0, t: 0, g: 0 }));
  private tocaPetardo = 0;
  private revientan = 0;
  private readonly fPetardo = new Estado();
  private readonly fPetardo2 = new Estado();
  private readonly ladrido = suelto();
  private readonly bufido = suelto();
  private readonly fBufido = new Estado();
  private readonly soplo = suelto();
  private readonly fSoplo = new Estado();
  private readonly holgura = suelto();
  private readonly acople = suelto();
  private readonly fAcople = new Estado();
  private boom = 0;
  private chatarra = 0;
  private readonly fBoom: Biquad;
  // — Salida —
  private readonly eq: [Biquad[], Biquad[]];
  private readonly sala = [new Linea(1024), new Linea(1024)] as const;
  private readonly retraso = new Linea(64);
  private readonly aires = [
    [new PasaTodo(149), new PasaTodo(359), new PasaTodo(787)],
    [new PasaTodo(173), new PasaTodo(421), new PasaTodo(907)],
  ] as const;
  private continua = 0;
  private fondo = 0;
  private bajoCerca = 0;
  private bajoCerca2 = 0;
  private medios = 0;
  private oye = 0;
  private acerca = 0;

  constructor(fs: number) {
    this.fs = fs;
    this.tope = new Limitador(fs);
    const b = () => new Biquad(fs);
    const f = (t: 'bajo' | 'alto' | 'banda', hz: number, q: number) => {
      const x = b();
      x.fijar(t, hz, q);
      return x;
    };
    this.sil1 = b();
    this.sil2 = b();
    this.sil3 = b();
    this.sil4 = b();
    this.cabina = b();
    this.fClac = f('banda', 1700, 2);
    this.fAspas = f('banda', 620, 0.6);
    this.fTic = f('banda', 1700, 2);
    this.fCascabel = f('banda', 6200, 9);
    this.fAire = f('alto', 3800, 0.7);
    this.fBoom = f('bajo', 170, 0.9);
    this.fNitroso = f('banda', 5200, 0.8);
    this.eq = [Array.from({ length: 13 }, b), Array.from({ length: 13 }, b)];
  }

  configurar(c: ConfigSonido): void {
    this.cfg = c;
    this.n = Math.min(CILINDROS_MAX, c.cilindros.length);
    this.bancos[0] = [];
    this.bancos[1] = [];
    // Cada cilindro es ESE cilindro: su mezcla, su tubo y su carbón son siempre los mismos, y el oído lo aprende. Al azar en cada golpe sería ruido.
    let s = 20260812;
    const azar = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    const puesto = [0, 0];
    this.vivos = Math.max(1, c.cilindros.filter((x) => x.duerme !== 'siempre').length);
    for (let i = 0; i < CILINDROS_MAX; i++) {
      const [g, d, w, l] = [azar(), azar(), azar(), azar()];
      const x = c.cilindros[i];
      if (!x || i >= this.n) {
        this.envA[i] = this.envD[i] = this.envE[i] = this.lpTubo[i] = 0;
        this.tubos[i]!.vacia();
        continue;
      }
      this.bancos[x.bancada].push(i);
      this.sueno[i] = x.duerme === 'siempre' ? 1 : x.duerme === 'a-ratos' ? 2 : 0;
      this.angulo[i] = (x.enciende + (d - 0.5) * 2.6 + 720) % 720;
      this.fuerza[i] = 0.88 + 0.24 * g;
      this.anchura[i] = 0.84 + 0.32 * w;
      // Tubos disparejos: cada golpe llega cuando puede.
      this.largo[i] = c.tubosParejos ? 0.86 + 0.28 * l : 0.7 + 0.75 * ((puesto[x.bancada]! * 3) % 4);
      puesto[x.bancada]!++;
    }
    if (!this.bancos[1].length) this.banco[1] = 0;
    this.ponerTragos(c);
    this.fClac.fijar('banda', 1700 / c.tamano ** 0.3, 2);
    this.fTic.fijar('banda', c.valvulas?.hz ?? 2600, 3.2);
  }

  /** El aire no entra parejo: cada cilindro da su trago al bajar, una vuelta después de explotar, y el ruido crece mucho más rápido que la velocidad del aire. */
  private ponerTragos(c: ConfigSonido): void {
    const t = this.tragos.fill(0);
    // Con muchos cilindros los tragos se encimarían hasta quedar parejos: cada uno se oye más corto.
    const cuantos = c.cilindros.length;
    const filo = TRAGO_FILO * Math.max(1, cuantos / 8) ** 2;
    c.cilindros.forEach((x, i) => {
      if (x.duerme === 'siempre') return;
      // El más cercano a la boca se oye un poco más: es lo que lo hace ronco.
      const cerca = 1 + CERCANO * Math.cos((2 * Math.PI * i) / cuantos);
      for (let g = 0; g < 720; g++) {
        const d = ((g - x.enciende - TRAGO_A + 1080 + 1440) % 720) - 360;
        if (Math.abs(d) < TRAGO_MEDIO) t[g]! += cerca * Math.cos((Math.PI * d) / (2 * TRAGO_MEDIO)) ** filo;
      }
    });
    const media = t.reduce((a, b) => a + b, 0) / 720 || 1;
    for (let g = 0; g < 720; g++) t[g]! /= media;
    t[720] = t[0]!;
    // El soplo de un trago lleva la misma fuerza que si entrara parejo.
    let [suma, late] = [0, 0];
    for (let g = 0; g < 720; g++) {
      suma += (TRAGO_PISO + (1 - TRAGO_PISO) * t[g]!) ** 2;
      late += (t[g]! - 1) ** 2;
    }
    this.tragoSoplo = SOPLO_ADMISION / Math.sqrt(suma / 720);
    // Y su nota cae justo donde resuena la caja de aire: sin bajarla, silbaría como una sirena.
    this.tragoVoz = (VOZ_ADMISION * Math.min(1, (7 / cuantos) ** 2)) / Math.max(0.3, Math.sqrt(late / 720));
  }

  fijar(e: EstadoSonido): void {
    // Se copia en el mismo objeto: recibir uno distinto cada vez obliga al navegador a recompilar el bucle del audio.
    Object.assign(this.meta, e);
    // El dibujo y el sonido giran con las mismas vueltas; aquí se pone además la misma fase, despacio para que no se oiga.
    const falta = e.grados - (this.ciclo * 720 + this.grados);
    const ciclos = Math.round(falta / 720);
    this.ciclo += ciclos;
    const resto = falta - ciclos * 720;
    if (this.rpm < 60) this.grados = (((this.grados + resto) % 720) + 720) % 720;
    else this.corrige += (resto - this.corrige) * 0.1;
  }

  golpe(g: GolpeSonido): void {
    const { tipo, fuerza } = g;
    if (tipo === 'revienta') {
      this.boom = this.chatarra = 1;
      return;
    }
    if (tipo === 'petardo') {
      this.prender(fuerza, Math.min(1, fuerza * 0.7), g.en ?? 0);
      return;
    }
    if (tipo === 'horquilla' || tipo === 'sincro' || tipo === 'dientes' || tipo === 'holgura') this.cajaViva = 1;
    const s = tipo === 'dientes' ? this.dientesGolpe : this[tipo];
    s.f = fuerza;
    s.t = 0;
  }

  private prender(f: number, g: number, en: number): void {
    const p = this.petardos[this.tocaPetardo]!;
    this.tocaPetardo = (this.tocaPetardo + 1) % this.petardos.length;
    p.f = f;
    p.g = g;
    p.t = -Math.round(en * this.fs);
    this.revientan = 1;
  }

  /** De −1 a 1. xorshift: barato y siempre igual, así las pruebas dan lo mismo cada vez. */
  private ruido(): number {
    let s = this.semilla;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.semilla = s;
    return s / 2147483648;
  }
  private azar(): number {
    return this.ruido() * 0.5 + 0.5;
  }

  procesar(izq: Float32Array, der: Float32Array): void {
    if (!this.cfg) {
      izq.fill(0);
      der.fill(0);
      return;
    }
    for (let a = 0; a < izq.length; a += TRAMO) this.tramo(this.cfg, izq, der, a, Math.min(izq.length, a + TRAMO));
  }

  private tramo(c: ConfigSonido, izq: Float32Array, der: Float32Array, desde: number, hasta: number): void {
    const { fs, meta: m, n, banco } = this;
    const p = c.caracter;
    const dt = 1 / fs;
    const paso = (hasta - desde) * dt;
    const ff = (hz: number) => paraEstado(hz, fs);
    const regimen = this.rpm / c.rpmCorte;
    const rg = Math.min(1.15, regimen);
    // Con pocas vueltas manda el grave; al subir le cede el sitio al filo.
    const mu = p.mutacion * Math.min(1, Math.max(0, (regimen - 0.32) / 0.56));
    const grave = p.grave * (1 - mu * 0.58);
    this.despierta += (m.despierta - this.despierta) * Math.min(1, paso / 0.03);
    const rasga = p.rasgado * (1 + mu * 0.85) * (1 + 0.35 * this.despierta);
    // El escape tarda unos 12 s en calentarse y 45 en enfriarse; caliente, el sonido corre más por el tubo y los petardos prenden.
    const empuja = m.cargaOida ?? m.carga;
    const metaCalor = m.encendido ? Math.min(1, (0.18 + 0.52 * m.gas + 0.34 * empuja) * (0.35 + 0.65 * Math.min(1, regimen / 0.78))) : 0;
    this.calor += (metaCalor - this.calor) * (paso / (metaCalor > this.calor ? 12.3 : 45));
    this.deriva = Math.max(-1, Math.min(1, (this.deriva + this.ruido() * 0.0009) * 0.9992));
    const vel = (508 + 192 * this.calor) * (1 + this.deriva * 0.022);
    const dP = Math.max(4, Math.min(2700, (fs * p.primarios) / vel));
    const dC = Math.max(8, Math.min(12000, (fs * p.cola) / vel));
    const dK = Math.max(6, Math.min(3800, (fs * (0.1 + p.camara * 0.34)) / vel));
    if (this.dP === 0) [this.dP, this.dC, this.dK] = [dP, dC, dK];
    const vuelveP = (0.4 + 0.46 * p.resonancia) * 0.92 * p.colector;
    const vuelveC = 0.46 + 0.44 * p.resonancia;
    const apagaP = 0.4 - 0.22 * p.resonancia;
    const apagaC = 0.3 - 0.2 * p.resonancia;
    const abre = Math.min(0.98, p.apertura + 0.14 * this.despierta + p.valvula * (0.95 - p.apertura) * Math.min(1, (0.55 * m.gas + 0.45 * empuja) * (0.22 + 0.88 * Math.min(1, regimen))));
    const silHz = 240 * 38 ** abre;
    const compensa = compensaSilenciador(abre) * 1.22;
    this.sil1.fijar('bajo', silHz, 0.72);
    this.sil2.fijar('bajo', silHz * 1.35, 0.72);
    this.sil3.fijar('bajo', silHz, 0.72);
    this.sil4.fijar('bajo', silHz * 1.35, 0.72);
    this.cabina.fijar('bajo', 480 + 8200 * p.microfono, 0.78);
    const fCaja = ff(p.cajaHz);
    const fSub = ff(p.cajaHz * 0.56);
    const qCaja = 0.34 - 0.28 * (p.cajaQ * (1 - mu * 0.45));
    const fRas = ff((1300 + 1700 * rasga) * (0.7 + 0.62 * rg));
    const orden = Math.max(20, this.rpm / 60);
    const opaca = -p.opacidad * 14 * Math.min(1, Math.max(0, (regimen - 0.35) / 0.55));
    for (const e of this.eq) {
      e[0]!.fijar('repisa-graves', 90, Math.SQRT1_2, p.dbGrave - mu * 3);
      e[1]!.fijar('campana', 205 * p.vozGolpe, 1.05, p.dbGolpe);
      e[2]!.fijar('campana', 440 * p.vozTubo, 0.9, p.dbMedio);
      e[3]!.fijar('campana', 780 * p.vozTubo, 1.15, p.dbTrompeta);
      e[4]!.fijar('campana', p.rasgadoHz * p.vozFilo, 0.8, p.dbRasgado);
      e[5]!.fijar('alto', p.corteGraves, 0.707);
      e[6]!.fijar('campana', 3200 * Math.sqrt(p.vozFilo), 1, p.dbFilo + mu * 5.5);
      e[7]!.fijar('repisa-agudos', 5200, Math.SQRT1_2, p.dbAgudo);
      e[8]!.fijar('campana', orden * p.ordenA, 4.5, p.ordenADb);
      e[9]!.fijar('campana', orden * p.ordenB, 4.5, p.ordenBDb);
      e[10]!.fijar('repisa-agudos', 2600, Math.SQRT1_2, opaca);
      e[11]!.fijar('bajo', p.aireHz, 0.707);
      e[12]!.fijar('bajo', p.aireHz * 1.28, 0.707);
    }
    const micEscape = 0.62 + 0.62 * p.microfono;
    const micMotor = 1.5 - 1.42 * p.microfono;
    const micGrave = 1.6 - 0.8 * p.microfono;
    const razon = 0.16 - p.rasgado * 0.1;
    const norma = 0.72 / Math.max(0.05, razon ** (razon / (1 - razon)) - razon ** (1 / (1 - razon)));
    const fPet = ff(p.petardoHz);
    const fPet2 = ff(p.petardoHz * 0.48);
    const seco = p.petardoSeco;
    const cruza = p.tuboH * 0.5;
    const cil = this.vivos * (1 - 0.5 * m.descanso);
    // En ralentí el micrófono se acerca: si no, en una tablet no se oiría al lado de un motor a fondo.
    const nivel = 0.52 * 1.95 * MARGEN * p.compensa * (1 + 0.8 * Math.max(0, 1 - this.gas - regimen * 1.4));
    const kFondo = 1 - Math.exp(-dt / 0.25);
    const kCerca = 1 - Math.exp(-2 * Math.PI * CERCA_HZ * dt);
    const kMedios = 1 - Math.exp(-2 * Math.PI * CERCA_HASTA_HZ * dt);
    const kOyeSube = 1 - Math.exp(-dt / 0.015);
    const kOyeBaja = 1 - Math.exp(-dt / 0.45);
    const kRpm = 1 - Math.exp(-dt / 0.02);
    const kMide = 1 - Math.exp(-dt / 0.06);
    const kGas = 1 - Math.exp(-dt / 0.006);
    const gAire = 0.45 + 0.25 * p.difusion;
    const [ladoA, ladoB] = this.aires;
    const fCajaModos = MODOS_CAJA.map((x) => ff(x[0] * (c.rectos ? 1.18 : 1) * (1 - 0.14 * c.cambioLento)));
    const fModo = MODOS.map((x) => ff(p.metalHz * x[0]));
    // Al cambiar de fase hacia la del dibujo, nunca más de medio por ciento: no se oye.
    const alcanza = Math.max(-0.005, Math.min(0.005, this.corrige / 1500));
    this.corrige *= 1 - Math.min(1, paso);
    let fTurb = 0;
    let fAdm = 0;
    let nivelAdm = 1;
    let turbulencia = 0;
    const g = this.oyeCapa;
    for (let k = desde; k < hasta; k++) {
      this.rpm += (m.rpm - this.rpm) * kRpm;
      this.gas += (m.gas - this.gas) * kGas;
      this.carga += (empuja - this.carga) * kGas;
      const { rpm, gas } = this;
      const giro = rpm / c.rpmCorte;
      if ((k - desde) % CONTROL === 0) {
        // Se abren y se cierran en unas centésimas, para que no truenen.
        for (const x of CLAVES_CAPA) g[x] += (c.capas[x] - g[x]) * 0.06;
        // Cubre la mitad de lo que le falta: un ralentí flojo sigue siendo más flojo, pero se oye.
        const va = rpm > 60 ? Math.min(CERCA_MAX, Math.max(1, Math.sqrt(CERCA_DESDE / Math.max(1e-5, Math.sqrt(this.oye) * nivel)))) - 1 : 0;
        this.acerca += (va - this.acerca) * 0.05;
        const tau = Math.max(8, (55 * fs * c.tamano ** 0.25) / (Math.max(1, rpm) * 6));
        for (let i = 0; i < n; i++) {
          const t = tau * this.anchura[i]!;
          this.kA[i] = Math.exp(-1 / Math.max(3, t * razon));
          this.kD[i] = Math.exp(-1 / t);
          this.kE[i] = Math.exp(-1 / (t * 3.1));
        }
        const flujo = gas * Math.min(1, giro / 0.83);
        fTurb = ff(88 + 230 * flujo);
        turbulencia = p.flujo * flujo * flujo * 1.5;
        let hz = 340 + Math.min(1, giro * 0.8) * 680;
        nivelAdm = 1;
        if (p.etapas > 0.5) {
          const e1 = 1 / (1 + Math.exp(-(giro - 0.364) / 0.028));
          const e2 = 1 / (1 + Math.exp(-(giro - 0.63) / 0.033));
          hz = 250 + 400 * e1 + 540 * e2;
          nivelAdm = 0.42 + 0.58 * e1 + 0.8 * e2;
        }
        // Al entrar la leva brava, la admisión se abre de golpe: ese es el grito.
        nivelAdm *= 1 + 1.3 * this.despierta;
        fAdm = ff((hz * (1 + 0.22 * this.despierta)) / c.tamano ** 0.3);
      }
      this.dP += (dP - this.dP) * 0.0009;
      this.dC += (dC - this.dC) * 0.0009;
      this.dK += (dK - this.dK) * 0.0009;
      // — El rebote contra el limitador: cada vez que vuelve la chispa, la mezcla fresca y la que quedó en el escape prenden juntas —
      if (m.limite > 0) {
        this.rebote += (m.limite * dt) / this.reboteDura;
        this.vuelve1 *= 1 - dt / TOPE.fuerzaS;
        if (this.rebote >= 1) {
          this.rebote -= 1;
          this.reboteDura = 1 + TOPE.varia * (this.azar() - 0.5);
          this.vuelve1 = 1;
          if (this.azar() < TOPE.truena) this.prender(TOPE.estallido * Math.min(1.3, p.petardos) * (0.6 + 0.6 * this.azar()), TOPE.hondo, 0);
        }
      } else this.rebote = this.vuelve1 = 0;
      // — Cada cilindro, cuando le toca —
      const antes = this.grados;
      this.grados += rpm * 6 * dt * (1 + alcanza);
      let vuelta = false;
      if (this.grados >= 720) {
        this.grados -= 720;
        this.ciclo++;
        vuelta = true;
      }
      const fase = (this.grados * Math.PI) / 360;
      let banda = 0;
      for (let i = 0; i < n; i++) {
        const a = this.angulo[i]!;
        let entra = 0;
        if (vuelta ? a > antes || a <= this.grados : a > antes && a <= this.grados) entra = this.explota(c, m, i, giro, fase);
        const A = (this.envA[i] = this.envA[i]! * this.kA[i]! + entra);
        const D = (this.envD[i] = this.envD[i]! * this.kD[i]! + entra);
        const E = (this.envE[i] = this.envE[i]! * this.kE[i]! + entra);
        this.llega[i] = (D - A + (E - D) * 0.38) * norma;
      }
      // — Colector: los tubos de una bancada se juntan y cada golpe entra también en los tubos de los demás —
      for (let b = 0; b < 2; b++) {
        const lista = this.bancos[b]!;
        const q = lista.length;
        if (!q) continue;
        const lado = b ? 0.58 + p.asimetria * 0.42 : 1;
        let suma = 0;
        for (let j = 0; j < q; j++) {
          const i = lista[j]!;
          const v = this.tubos[i]!.lee(this.dP * this.largo[i]! * lado);
          this.vuelve[i] = v;
          suma += v;
        }
        const union = (2 * suma) / (q + 1);
        for (let j = 0; j < q; j++) {
          const i = lista[j]!;
          this.lpTubo[i] = this.lpTubo[i]! + apagaP * (union - this.vuelve[i]! - this.lpTubo[i]!);
          let w = this.llega[i]! + this.lpTubo[i]! * vuelveP;
          w *= 1 + p.restallido * 0.5 * Math.tanh(Math.abs(w) * 1.3);
          this.tubos[i]!.mete(Math.tanh(w * 0.85) * 1.18);
        }
        banco[b] = union;
      }
      // — Petardos y golpe del cambio: entran al tubo, así que resuenan —
      let pop = 0;
      if (this.revientan) {
        this.revientan = 0;
        let chispa = 0;
        let hondo = 0;
        for (let q = 0; q < 4; q++) {
          const e = this.petardos[q]!;
          if (e.f <= 1e-4) continue;
          this.revientan = 1;
          if (e.t++ < 0) continue;
          const tau = fs * (0.0016 + 0.003 * e.g);
          const x = e.f * Math.exp(-e.t / tau);
          // El estallido empuja y luego chupa: una sola onda, más larga cuanto más grande. Encima, el chasquido.
          const w = e.t / (fs * (0.0011 + 0.0026 * e.g));
          chispa += x * this.ruido() + (w < 2 ? e.f * Math.sin(Math.PI * w) * (1 - 0.35 * w) * (0.35 + 0.75 * e.g) : 0);
          hondo += x * e.g;
          if (e.t > tau * 22) e.f = 0;
        }
        this.fPetardo.paso(chispa, fPet, 0.13);
        this.fPetardo2.paso(chispa * Math.min(1, hondo * 4 + 0.2), fPet2, 0.1);
        pop = (chispa * (0.22 + 1.05 * seco) + this.fPetardo.banda * (2.5 - 1.3 * seco) + this.fPetardo2.banda * (2.2 - 1.4 * seco)) * 1.1;
      }
      let ladra = 0;
      if (this.ladrido.f > 1e-4) {
        const tb = fs * 0.0045;
        ladra = this.ladrido.f * Math.min(1, this.ladrido.t / (fs * 0.0009)) * Math.exp(-this.ladrido.t / tb) * 2.4;
        if (++this.ladrido.t > tb * 7) this.ladrido.f = 0;
      }
      this.fTurbulencia.paso(this.ruido(), fTurb, 0.34);
      pop *= g.petardos;
      const dentro = pop * p.petardoDentro;
      const solo = this.bancos[1].length ? 1 : 0;
      const eA = banco[0]! * 0.5 + dentro * 0.5 + ladra * 0.5;
      const eB = solo ? banco[1]! * 0.5 + dentro * 0.45 + ladra * 0.5 : eA;
      const mA = (eA * (1 - cruza) + eB * cruza) * (1 + c.cercania);
      const mB = (eB * (1 - cruza) + eA * cruza) * (1 - c.cercania);
      const sA = this.cola(0, mA, 1, apagaC, vuelveC, p);
      const sB = solo ? this.cola(1, mB, p.asimetria, apagaC, vuelveC, p) : sA;
      const junto = (mA + mB) * 0.5;
      // — El hierro del bloque timbra con cada golpe y no pasa por el silenciador —
      let hierro = 0;
      if (p.metal > 0.004) {
        this.fModos.paso(junto, ff380(fs), 0.85);
        for (let q = 0; q < 5; q++) {
          const [, Q, peso] = MODOS[q]!;
          this.modos[q]!.paso(this.fModos.alto, fModo[q]!, 1 / Q);
          hierro += (this.modos[q]!.banda * peso) / Q;
        }
        hierro *= p.metal * 7.5;
      }
      const costado = (sA - sB) * 0.5 * p.dual;
      let esc = (sA + sB) * 0.475 + junto * 0.45 + this.ecoCamaras * 0.25;
      esc = esc > 0 ? Math.tanh(esc * 1.15) : Math.tanh(esc * 0.88);
      if (p.turbinas > 0.01) {
        this.fTurbina.paso(esc, ff(1500 - 850 * Math.min(1, m.soplo)), 0.82);
        esc = esc * (1 - p.turbinas * 0.78) + this.fTurbina.bajo * p.turbinas * 1.45;
      }
      this.fTurbulencia2.paso(this.fTurbulencia.banda * turbulencia, ff430(fs), 0.85);
      this.fRasgado.paso(esc, fRas, 0.6);
      const ras = Math.tanh(this.fRasgado.banda * 2.2) * rasga * 4.16 * (0.3 + 0.7 * gas) * (0.82 + 0.35 * rg);
      // Dos tonos enganchados al cigüeñal: sostienen el cuerpo sin meter ruido.
      const cig = 2 * fase;
      const vivo = Math.min(1, rpm / 300);
      const osc = (Math.sin(cig * p.oscA) * p.oscANivel + Math.sin(cig * p.oscB) * p.oscBNivel) * (0.25 + 0.75 * Math.max(gas, this.carga)) * 0.42 * vivo * (m.encendido ? 1 : 0.2);
      const tubo = this.sil2.paso(this.sil1.paso(esc + ras + osc)) * compensa;
      const viento = p.flujo > 0 ? this.sil4.paso(this.sil3.paso(this.fTurbulencia2.bajo * 1.7)) * compensa * micEscape * g.viento : 0;
      const ae = Math.abs(esc);
      this.energia += (ae - this.energia) * (ae > this.energia ? 0.006 : 0.00035);
      this.fCaja.paso(junto * 1.35 + this.ruido() * this.energia * 0.45, fCaja, qCaja);
      this.fSub.paso(junto * 1.25 + this.ruido() * this.energia * 0.35, fSub, qCaja * 1.3);
      const cuerpo = this.fCaja.banda * grave * 1.19 * micGrave * (0.45 + qCaja * 2.2) + this.fSub.banda * (0.3 + grave * 1.5) * 0.35 * micGrave * (0.5 + qCaja * 2.6);
      // — Admisión —
      const g0 = this.grados | 0;
      const trago = this.tragos[g0]! + (this.tragos[g0 + 1]! - this.tragos[g0]!) * (this.grados - g0);
      this.fAdmision.paso(this.ruido() * (TRAGO_PISO + (1 - TRAGO_PISO) * trago) * this.tragoSoplo + (trago - 1) * this.tragoVoz, fAdm, 0.4);
      let bufa = 0;
      if (this.bufido.f > 1e-4) {
        const tc = fs * 0.013;
        const x = this.bufido.t / tc;
        this.fBufido.paso(this.ruido(), ff(650 + 2400 * Math.exp(-x * 1.6)), 0.78);
        bufa = this.fBufido.banda * this.bufido.f * Math.exp(-x * 1.8) * 3.4;
        if (++this.bufido.t > tc * 5) this.bufido.f = 0;
      }
      const traga = this.fAdmision.banda * 0.45 * nivelAdm * p.aspiracion * gas * (0.25 + Math.min(1, giro * 0.8)) * micMotor + (p.aspiracion > 0 ? bufa * (0.5 + 0.55 * micMotor) : 0);
      const mec = this.mecanica(c, m, p, rpm, giro, cil, dt);
      let golpes = hierro * g.metal;
      let engranes = 0;
      if (this.cajaViva > 1e-3) engranes += this.golpesDeCaja(c, fCajaModos, dt) * g.caja;
      if (this.acople.f > 1e-4) {
        const tt = fs * 0.01;
        const x = this.acople.t / tt;
        this.fAcople.paso(this.ruido(), ff(78 + 34 * p.mecanico), 0.12);
        engranes += this.fAcople.banda * this.acople.f * Math.exp(-x * 1.15) * 3.4 * g.caja;
        if (++this.acople.t > tt * 8) this.acople.f = 0;
      }
      if (this.boom > 0.001) {
        const r = this.ruido();
        golpes += (Math.tanh(this.fBoom.paso(r) * 14) * this.boom + r * this.boom ** 6 * 0.8) * 1.4;
        this.boom *= 1 - dt / 0.42;
        if (this.chatarra > 0.05 && this.azar() < dt * 15) this.golpe({ tipo: 'holgura', fuerza: 1.4 * this.chatarra });
        this.chatarra *= 1 - dt / 0.7;
      }
      // Solo el escape y el bloque: los petardos, los golpes de la caja y el tic de las válvulas ya se oyen a cualquier volumen.
      let motor = tubo * micEscape + cuerpo;
      // De un polo, para que al sumarse no se cancele con los graves; el segundo es solo para medir.
      this.bajoCerca += (motor - this.bajoCerca) * kCerca;
      const medios = motor - this.bajoCerca;
      this.bajoCerca2 += (medios - this.bajoCerca2) * kCerca;
      const oye = (medios - this.bajoCerca2) ** 2;
      this.oye += (oye - this.oye) * (oye > this.oye ? kOyeSube : kOyeBaja);
      this.medios += (medios - this.medios) * kMedios;
      motor += this.medios * this.acerca;
      const cerca = 0.85 - 0.28 * p.microfono;
      let s = motor * g.escape + viento + pop * (1 - p.petardoDentro) * 1.15 * micEscape + traga * g.aspiracion + mec + (golpes + engranes) * cerca;
      if (this.mide) {
        const { metal, caja, soplador } = this.deMecanica;
        this.medir(0, motor * g.escape, kMide);
        this.medir(1, pop * 1.15 * micEscape, kMide);
        this.medir(2, traga * g.aspiracion, kMide);
        this.medir(3, viento, kMide);
        this.medir(4, soplador, kMide);
        this.medir(5, metal + golpes * cerca, kMide);
        this.medir(6, caja + engranes * cerca, kMide);
      }
      s = this.cabina.paso(s) * (1.1 - 0.3 * p.microfono) + s * (0.05 + 0.32 * p.microfono);
      let l = s + costado * p.ancho * g.escape;
      let r = s - costado * p.ancho * g.escape;
      if (p.espacio > 0.01) {
        let a = this.sala[0].lee(331);
        let b = this.sala[1].lee(419);
        for (let q = 0; q < 3; q++) {
          a = ladoA[q]!.paso(a, gAire);
          b = ladoB[q]!.paso(b, gAire);
        }
        l += a * p.espacio * 0.85;
        r += b * p.espacio * 0.85;
      }
      this.sala[0].mete(s);
      this.sala[1].mete(s);
      this.retraso.mete(s);
      r = r * 0.84 + this.retraso.lee(23) * 0.28;
      this.continua += 0.00035 * ((l + r) * 0.5 - this.continua);
      l -= this.continua;
      r -= this.continua;
      const [el, er] = this.eq;
      for (let q = 0; q < 13; q++) {
        l = el[q]!.paso(l);
        r = er[q]!.paso(r);
      }
      l *= nivel;
      r *= nivel;
      if (!Number.isFinite(l + r)) {
        this.limpiar();
        l = r = 0;
      }
      // Un motor inventado puede dar justo la nota de su escape y retumbar de más: el nivelador lo baja despacio (un cuarto de segundo), sin tocar la forma de la onda.
      this.fondo += (l * l + r * r - this.fondo) * kFondo;
      const baja = this.fondo > TECHO_FONDO ? (TECHO_FONDO / this.fondo) ** 0.35 : 1;
      const sube = c.sola > 1 ? Math.min(c.sola, Math.max(1, Math.sqrt(SOLA_HASTA / Math.max(1e-7, this.fondo)))) : 1;
      this.sube += (sube - this.sube) * kFondo;
      izq[k] = l * baja * this.sube;
      der[k] = r * baja * this.sube;
      this.tope.paso(izq, der, k);
    }
  }

  /** Cámara y cola de una bancada. En la punta los graves rebotan hacia dentro y los agudos salen: por eso suena el tubo. */
  private cola(b: 0 | 1, x: number, largo: number, apaga: number, vuelve: number, p: Caracter): number {
    const v = this.camaras[b].lee(this.dK * (b ? 1.06 : 1));
    this.lpCamara[b] = this.lpCamara[b]! + 0.28 * (v - this.lpCamara[b]!);
    this.camaras[b].mete(x - this.lpCamara[b]! * 0.7);
    const eco = v * p.camara * 1.3;
    this.ecoCamaras = b ? this.ecoCamaras + eco : this.bancos[1].length ? eco : eco * 2;
    const t = this.colas[b].lee(this.dC * largo);
    this.lpCola[b] = this.lpCola[b]! + apaga * (t - this.lpCola[b]!);
    this.colas[b].mete(x + eco - this.lpCola[b]! * vuelve);
    this.radia[b] = this.radia[b]! + 0.055 * (t - this.radia[b]!);
    return this.radia[b]! * (1 - p.radiacion * 0.5) + (t - this.radia[b]!) * (1 + p.radiacion * 0.8);
  }

  /** Se abre la válvula de escape del cilindro `i`: con cuánta fuerza sale el gas. */
  private explota(c: ConfigSonido, m: EstadoSonido, i: number, giro: number, fase: number): number {
    const p = c.caracter;
    const sueno = this.sueno[i]!;
    // Con las válvulas cerradas o sin chispa, por ese tubo no sale nada.
    if (sueno === 1 || (sueno === 2 && m.descanso > 0.5)) return 0;
    // En el tope callan todos a la vez y vuelven todos a la vez: así cada ráfaga trae la nota entera. En un cambio calla una parte, sin orden.
    const enTope = m.limite > 0;
    const apagado = !m.encendido || (enTope ? this.rebote > TOPE.prende : m.corte > 0.005 && this.azar() < m.corte);
    // Sin chispa pero con el acelerador abierto y a muchas vueltas, el cilindro sigue soplando aire por el escape.
    let f = 0.135 + (enTope ? TOPE.sopla * this.gas * Math.min(1, giro) : 0);
    if (!apagado) {
      f = (0.26 + 0.74 * this.gas) * (0.72 + 0.48 * Math.min(1, giro / 0.76)) * (1 + m.reentrada * 0.85 + TOPE.fuerza * this.vuelve1) * (0.8 + 0.34 * this.carga) * (1 + 0.1 * m.descanso);
      // El mismo llenado que sacude el bloque en el dibujo.
      f *= llenaCiclo(this.ciclo, i, c.temblor, this.gas, c.cojera);
    } else if (m.encendido && !enTope && !this.revientan && this.azar() < 0.16 * p.petardos) {
      const g = 0.45 + 0.55 * this.azar();
      this.prender(0.55 + 0.9 * g, g, 0);
    }
    if (c.diesel) this.toc = apagado ? 0 : 0.75 + 0.25 * this.ruido();
    else if (this.esperaToc <= 0 && this.azar() < 0.4) {
      this.toc = 0.5 + 0.5 * this.azar();
      this.esperaToc = this.fs * 0.011;
    }
    if (m.detona > 0.3 && this.gas > 0.5 && !apagado && this.azar() > 0.4) this.cascabel = Math.min(1, 0.35 + 0.2 * m.detona);
    // El cigüeñal se tuerce siempre igual en cada ciclo: da órdenes bajos limpios, sin niebla.
    const tuerce = 1 + p.desequilibrio * (0.44 * Math.sin(fase) + 0.27 * Math.sin(fase * 2 + 1.1) + 0.16 * Math.sin(fase * 3 + 2.4));
    // La onda que vuelve ayuda a vaciar el cilindro o lo ahoga, según cuándo llegue.
    const barre = 1 - p.barrido * Math.max(-0.7, Math.min(0.7, this.lpTubo[i]! * 2.4));
    return f * this.fuerza[i]! * tuerce * barre * (0.96 + 0.08 * this.azar());
  }

  /** Lo que no sale por el escape: engranes, correa, válvulas, motor de arranque y turbo o compresor. */
  private mecanica(c: ConfigSonido, m: EstadoSonido, p: Caracter, rpm: number, giro: number, cil: number, dt: number): number {
    const alto = Math.min(1, giro * 0.8);
    const vuelta = (f: number, hz: number) => {
      const x = f + DOSPI * hz * dt;
      return x > DOSPI ? x - DOSPI * Math.floor(x / DOSPI) : x;
    };
    const enciendeHz = (rpm / 120) * cil;
    this.faseAdm = vuelta(this.faseAdm, enciendeHz * 1.5);
    let y = Math.sin(this.faseAdm) * 0.018 * alto;
    let caja = 0;
    let sopla = 0;
    // — Los engranes cantan: dientes × vueltas. Cada marcha tiene su nota, y al cambiar se desliza a la siguiente —
    if (m.dientes > 0) this.dientes = this.dientes > 0 ? this.dientes + (m.dientes - this.dientes) * dt * 45 : m.dientes;
    this.canta += ((m.dientes > 0 ? 0.3 + 0.7 * m.parCaja : 0) - this.canta) * dt * 30;
    this.pinionHz += (m.pinionHz - this.pinionHz) * dt * 30;
    if (this.canta > 0.002) {
      this.faseEngrane = vuelta(this.faseEngrane, (rpm / 60) * this.dientes);
      this.faseEje = vuelta(this.faseEje, rpm / 60);
      this.fasePinon = vuelta(this.fasePinon, this.pinionHz);
      const e = this.faseEngrane;
      // Los rectos chocan diente a diente: más fuertes y con más armónicos. El eje un poco descentrado los hace latir.
      const nota = c.rectos ? Math.sin(e) * 0.6 + Math.sin(2 * e) * 0.34 + Math.sin(3 * e) * 0.2 : Math.sin(e) * 0.85 + Math.sin(2 * e) * 0.15;
      const nivel = c.rectos ? 0.075 : 0.017;
      caja += (nota * (1 + 0.3 * Math.sin(this.faseEje)) * Math.min(1, giro / 0.3) + Math.sin(this.fasePinon) * 0.4 * Math.min(1, this.pinionHz / 300)) * nivel * this.canta * (0.6 + p.mecanico);
    }
    if (c.cadena) {
      // Los que unen dos cigüeñales nunca descansan: rectos, siempre con carga, y un poco descentrados.
      this.faseCadena = vuelta(this.faseCadena, Math.min(this.fs * 0.2, (rpm / 60) * c.cadena.dientes));
      const e = this.faseCadena;
      y += (Math.sin(e) * 0.62 + Math.sin(2 * e) * 0.27 + Math.sin(3 * e + 0.8) * 0.12) * (1 + 0.35 * Math.sin((m.grados * Math.PI) / 180)) * Math.min(1, giro / 0.35) * (0.2 + 0.8 * this.carga) * c.cadena.nivel * (0.6 + p.mecanico);
    }
    if (c.electrico) {
      // Los imanes jalan los dientes del estator: un silbido que sube con las vueltas y solo se oye haciendo fuerza, para empujar o para frenar.
      this.electrico += (Math.abs(m.electrico) - this.electrico) * dt * 40;
      if (this.electrico > 0.002) {
        this.faseElectrico = vuelta(this.faseElectrico, Math.min(this.fs * 0.16, (rpm / 60) * c.electrico.porVuelta * 0.5));
        const e = this.faseElectrico;
        y += (Math.sin(e) * 0.24 + Math.sin(2 * e) * 0.6 + Math.sin(4 * e + 0.5) * 0.2) * Math.min(1, rpm / 900) * this.electrico ** 0.7 * c.electrico.nivel;
      }
    }
    if (c.aspas && rpm > 30) {
      // Cada cilindro empuja el aire al pasar: un tono al ritmo de los que pasan y, encima, el soplo que late con él.
      this.faseAspas = vuelta(this.faseAspas, (rpm / 60) * c.aspas.cuantas);
      const pasa = 0.5 + 0.5 * Math.sin(this.faseAspas);
      y += (this.fAspas.paso(this.ruido()) * (0.35 + 1.5 * pasa * pasa) + 0.3 * Math.sin(this.faseAspas) + 0.12 * Math.sin(2 * this.faseAspas)) * c.aspas.nivel * Math.min(1.6, giro) ** 2.5;
    }
    this.latigo += (m.latigo - this.latigo) * dt * 12;
    if (this.latigo > 0.003) {
      this.faseCardan = vuelta(this.faseCardan, m.cardanHz);
      caja += (Math.sin(this.faseCardan) + 0.5 * Math.sin(2 * this.faseCardan) + 0.25 * Math.sin(3 * this.faseCardan)) * 0.16 * this.latigo;
    }
    this.nitroso += (m.nitroso - this.nitroso) * dt * 60;
    if (this.nitroso > 0.003) y += this.fNitroso.paso(this.ruido()) * 0.16 * this.nitroso;
    this.arranca += ((m.arrancando ? 1 : 0) - this.arranca) * dt * 40;
    if (this.arranca > 0.003) {
      this.faseArranque = vuelta(this.faseArranque, c.arranqueHz * 0.081 + rpm * 0.12);
      this.fArranque.paso(Math.sin(this.faseArranque) * 0.7 + this.ruido() * 0.3, paraEstado(c.arranqueHz, this.fs), 0.28);
      // El eléctrico lo enciende de un tirón, sin el motor de arranque de siempre.
      y += this.fArranque.banda * (c.electrico ? 0.05 : 0.34) * this.arranca;
    }
    this.faseCorrea = vuelta(this.faseCorrea, (rpm / 60) * 2.62);
    y += (Math.sin(this.faseCorrea) * 0.55 + Math.sin(this.faseCorrea * 2) * 0.24 + Math.sin(this.faseCorrea * 3) * 0.11) * p.mecanico * 0.03 * (0.3 + 0.7 * alto) * Math.min(1, rpm / 300);
    if (this.esperaToc > 0) this.esperaToc--;
    if (this.toc > 1e-4) {
      if (c.diesel) {
        // El diésel enciende de golpe: ese martilleo es suyo.
        y += this.fClac.paso(this.ruido() * this.toc) * (0.8 + 0.5 * this.carga) * 0.5;
        this.toc *= 1 - dt / 0.0022;
      } else {
        this.fToc.paso(this.ruido(), paraEstado(1500, this.fs), 1.25);
        y += this.fToc.banda * this.toc * p.mecanico * 0.055;
        this.toc *= 0.993;
      }
    }
    if (c.valvulas || m.flota > 0) this.flota += (m.flota - this.flota) * dt * 25;
    if (c.valvulas || this.flota > 0.003) {
      // Cada cilindro cierra dos veces por ciclo, admisión y escape: un tic por vuelta y cilindro, uno fuerte y uno flojo. Flotando, además rebotan en su asiento a destiempo.
      const v = c.valvulas ?? { nivel: 0, hz: 2600, duraS: 0.0022 };
      const antes = this.faseValvulas;
      this.faseValvulas = vuelta(this.faseValvulas, (rpm / 60) * cil * 0.5);
      if (rpm > 60 && (this.faseValvulas < antes || (antes < Math.PI && this.faseValvulas >= Math.PI))) this.tic = Math.max(this.tic, v.nivel * (this.faseValvulas < antes ? 1 : 0.72) * (0.85 + 0.3 * this.azar()));
      if (this.flota > 0.003 && --this.esperaRebote <= 0) {
        this.esperaRebote = (this.fs / Math.max(40, enciendeHz)) * (0.25 + 1.1 * this.azar());
        this.tic = Math.max(this.tic, 0.55 * this.flota * (0.4 + 0.6 * this.azar()));
      }
      if (this.tic > 1e-4) {
        y += this.fTic.paso(this.ruido() * this.tic) * 2.4;
        this.tic *= 1 - dt / v.duraS;
      }
    }
    if (this.cascabel > 0.002) {
      y += this.fCascabel.paso(this.ruido() * this.cascabel) * 1.1;
      this.cascabel *= 1 - dt / 0.004;
    }
    if (m.estres > 0.01) {
      this.faseEstres = vuelta(this.faseEstres, enciendeHz * 2.5);
      y += Math.sin(this.faseEstres) * (0.55 + 0.45 * Math.sin(this.faseEstres * 3)) * m.estres * 0.11;
    }
    let aire = 0;
    if (c.turbo) {
      const t = c.turboTamano / 100;
      this.giroTurbo += (m.soplo - this.giroTurbo) * dt * 7;
      const g = this.giroTurbo;
      this.faseSoplador = vuelta(this.faseSoplador, 3200 - 1200 * t + (8200 - 3200 * t) * g);
      sopla += (Math.sin(this.faseSoplador) * 0.72 + Math.sin(this.faseSoplador * 2) * 0.2) * 0.04 * g * c.nivelSoplador;
      aire = 0.03 * g * (0.3 + this.gas);
      if (this.soplo.f > 1e-4) {
        const tb = this.fs * 0.045;
        const x = this.soplo.t / tb;
        this.fSoplo.paso(this.ruido(), paraEstado(1900 + 2600 * Math.exp(-x * 2.2), this.fs), 0.5);
        sopla += this.fSoplo.banda * this.soplo.f * Math.exp(-x * 1.7) * 2 * c.nivelSoplador * c.soplo;
        if (++this.soplo.t > tb * 5) this.soplo.f = 0;
      }
    }
    const v = c.compresor;
    if (v) {
      this.compresor += (m.compresor - this.compresor) * dt * 18;
      this.faseCompresor = vuelta(this.faseCompresor, Math.min(this.fs * 0.12, (rpm / 60) * v.porVuelta));
      const w = this.faseCompresor;
      const g = Math.min(1, giro);
      const cuanto = g * (1 - v.crece + v.crece * g) * (0.25 + 0.75 * this.gas) * this.compresor;
      sopla += (Math.sin(w) * v.peso[0] + Math.sin(2 * w) * v.peso[1] + Math.sin(3 * w) * v.peso[2] + Math.sin(4 * w) * v.peso[3]) * 0.1 * cuanto * c.nivelSoplador;
      aire += v.aire * cuanto * (1 - v.late * (0.5 + 0.5 * Math.sin(w)));
    }
    if (aire > 1e-4) sopla += this.fAire.paso(this.ruido()) * aire * c.nivelSoplador * c.siseo;
    const d = this.deMecanica;
    d.metal = y * this.oyeCapa.metal;
    d.caja = caja * this.oyeCapa.caja;
    d.soplador = sopla * this.oyeCapa.soplador;
    return d.metal + d.caja + d.soplador;
  }

  /** La energía de una capa, sin su nivel final: sirve para comparar unas con otras. */
  private medir(i: number, x: number, k: number): void {
    this.medidas[i] = this.medidas[i]! + (x * x - this.medidas[i]!) * k;
  }

  /** Los golpes de la caja: pulsos cortos que hacen timbrar el cárter y los engranes. Es metal que resuena, no ruido filtrado. */
  private golpesDeCaja(c: ConfigSonido, f: readonly number[], dt: number): number {
    let x = 0;
    let roza = 0;
    const paso = (s: Suelto, dura: number): number => {
      const t = s.t * dt;
      if (++s.t * dt > dura) s.f = 0;
      return t;
    };
    if (this.horquilla.f > 0) {
      const f0 = this.horquilla.f;
      const t = paso(this.horquilla, 0.02);
      x += f0 * 0.42 * (golpeSeco(t, 0.0006) + 0.5 * golpeSeco(t - 0.006, 0.0008));
    }
    if (this.dientesGolpe.f > 0) {
      const f0 = this.dientesGolpe.f;
      const t = paso(this.dientesGolpe, 0.05);
      // Con más juego, los rebotes llegan más separados.
      for (const [en, cuanto] of REBOTES) x += f0 * cuanto * golpeSeco(t - en * (0.8 + 0.7 * c.cambioLento), 0.0009);
    }
    if (this.holgura.f > 0) {
      const f0 = this.holgura.f;
      const t = paso(this.holgura, 0.03);
      x += f0 * 0.7 * (golpeSeco(t, 0.0014) + 0.4 * golpeSeco(t - 0.011, 0.0016));
    }
    if (this.sincro.f > 0) {
      // Dos conos que se frotan hasta girar igual: un roce que sube y se calla.
      const f0 = this.sincro.f;
      const dura = 0.05 + 0.09 * c.cambioLento;
      const t = paso(this.sincro, dura) / dura;
      this.fSincro.paso(this.ruido(), paraEstado(420 + 520 * t, this.fs), 0.16);
      roza = this.fSincro.banda * f0 * Math.sin(Math.PI * Math.min(1, t)) * 0.05;
    }
    let y = 0;
    for (let q = 0; q < MODOS_CAJA.length; q++) {
      const [, Q, peso] = MODOS_CAJA[q]!;
      const m = this.modosCaja[q]!;
      m.paso(x, f[q]!, 1 / Q);
      y += m.banda * peso;
    }
    const callados = this.horquilla.f + this.dientesGolpe.f + this.holgura.f + this.sincro.f === 0;
    this.cajaViva = callados ? this.cajaViva * (1 - dt / 0.06) : 1;
    return y * GOLPE_CAJA + roza;
  }

  /** Si un número roto se cuela, vacía todo: si no, el motor quedaría mudo para siempre. */
  private limpiar(): void {
    for (const x of [...this.tubos, ...this.colas, ...this.camaras, ...this.sala, this.retraso, ...this.modos, ...this.eq[0], ...this.eq[1], ...this.aires[0], ...this.aires[1], this.sil1, this.sil2, this.sil3, this.sil4, this.fAspas, this.cabina, this.fTurbulencia, this.fTurbulencia2, this.fTurbina, this.fRasgado, this.fCaja, this.fSub, this.fAdmision, this.fModos, this.fPetardo, this.fPetardo2, this.fBufido, this.fSoplo, this.fSincro, this.fNitroso, ...this.modosCaja, this.fAcople, this.fToc, this.fArranque, this.fClac, this.fCascabel, this.fAire, this.fBoom]) x.vacia();
    for (const v of [this.lpTubo, this.vuelve, this.envA, this.envD, this.envE, this.banco, this.lpCola, this.lpCamara, this.radia]) v.fill(0);
    this.continua = this.fondo = this.energia = this.ecoCamaras = this.oye = this.acerca = this.bajoCerca = this.bajoCerca2 = this.medios = 0;
  }
}

/**
 * Pasa una vez por todo lo que puede sonar (arranque, cambios, petardos, corte, turbo, compresor, rotura) sin que se oiga. El navegador compila cada parte la primera vez que la usa,
 * y eso tardaba más que un bloque de audio: el sonido se cortaba justo al meter primera o al soltar el gas.
 */
export function calentar(fs: number, c: ConfigSonido): void {
  const izq = new Float32Array(128);
  const der = new Float32Array(128);
  const s = new Sintetizador(fs);
  for (let i = 0; i < 360; i++) {
    if (i % 120 === 0) s.configurar({ ...c, turbo: i < 240 || c.turbo, compresor: i < 240 ? { porVuelta: 6.5, peso: [0.5, 0.4, 0.2, 0.1], crece: 0.5, aire: 0.05, late: 0.5 } : c.compresor, rectos: i === 120, cadena: i < 240 ? { dientes: 28, nivel: 0.03 } : c.cadena, electrico: i < 240 ? { porVuelta: 24, nivel: 0.03 } : c.electrico, valvulas: i < 240 ? { nivel: 0.03, hz: 2400, duraS: 0.002 } : c.valvulas, aspas: i < 240 ? { cuantas: 9, nivel: 0.03 } : c.aspas, cojera: i === 0 ? { tipo: 'rotor', de: 2 } : c.cojera });
    const u = (i % 120) / 120;
    const gas = i % 90 < 50 ? 1 : 0;
    if (i % 13 === 0) s.golpe({ tipo: GOLPES[(i / 13) % GOLPES.length]!, fuerza: 0.8 });
    s.fijar({ ...EN_SILENCIO, rpm: c.rpmCorte * (0.1 + 0.9 * u), grados: i * 97.3, gas, carga: gas * 0.9, corte: i % 60 > 50 ? 0.6 : 0, descanso: i % 50 > 40 ? 1 : 0, encendido: u > 0.1, arrancando: u <= 0.1, petardeo: gas ? 0 : 0.9, reentrada: i % 40 === 0 ? 1 : 0, estres: u > 0.8 ? 0.5 : 0, flota: u > 0.9 ? 0.5 : 0, soplo: u, compresor: u, dientes: u > 0.2 ? 13 + 0.5 * (i % 3) : 0, pinionHz: 300 * u, parCaja: gas, cardanHz: 60 * u, latigo: u > 0.7 ? 0.4 : 0, despierta: u > 0.6 ? 1 : 0, nitroso: u > 0.6 ? 1 : 0, electrico: gas ? 1 : -0.6, detona: u > 0.5 ? 1 : 0 });
    s.procesar(izq, der);
  }
}
const GOLPES: readonly TipoGolpe[] = ['ladrido', 'horquilla', 'sincro', 'dientes', 'acople', 'bufido', 'petardo', 'holgura', 'soplo', 'dientes', 'petardo', 'sincro', 'revienta'];

const ff380 = (fs: number) => (2 * Math.PI * 380) / fs;
const ff430 = (fs: number) => (2 * Math.PI * 430) / fs;
