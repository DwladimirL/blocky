// Taller de motores (F21) · el sonido, muestra por muestra y sin grabaciones. Cada cilindro suelta un golpe de presión cuando abre su válvula de escape; los golpes viajan por
// los tubos de su bancada, rebotan en la punta, se cruzan con la otra bancada, pasan por el silenciador y salen al aire. El borboteo de un V8 cruzado no se programa: sale solo
// de que a cada bancada los golpes le llegan disparejos. No usa nada del navegador: corre en el hilo de audio, en el principal (respaldo) y en Node (pruebas).

export interface PulsoCilindro {
  enciende: number;
  bancada: 0 | 1;
}

/** Lo que cambia al cambiar piezas. */
export interface ConfigSonido {
  cilindros: PulsoCilindro[];
  cilindroCm3: number;
  rpmCorte: number;
  largoM: number;
  diametroMm: number;
  silenciador: number;
  tubosParejos: boolean;
  cruce: 'separados' | 'h' | 'x' | 'junto';
  duracionLeva: number;
  temblor: number;
  petardeo: number;
  diesel: boolean;
  /** 0 nada, 1 turbo, 2 compresor. */
  soplador: 0 | 1 | 2;
  presionBar: number;
  turboTamano: number;
  /** Volumen de cada parte, 1 = como sale del cálculo. */
  mezcla: MezclaSonido;
}

export interface MezclaSonido {
  escape: number;
  admision: number;
  mecanica: number;
  soplador: number;
  /** Más grave y lleno. */
  ronco: number;
  /** Más áspero. */
  aspero: number;
}

export const MEZCLA_NORMAL: MezclaSonido = { escape: 1, admision: 1, mecanica: 1, soplador: 1, ronco: 1, aspero: 1 };

/** Lo que cambia mientras anda. */
export interface EstadoSonido {
  rpm: number;
  /** Pedal, de 0 a 1. */
  gas: number;
  chispa: boolean;
  bar: number;
  arrancando: boolean;
  /** Puntos de detonación (0: no cascabelea). */
  detona: number;
}

export type GolpeSonido = 'cambio' | 'soplo' | 'revienta';

const LARGO_LINEA = 8192;
const MASCARA = LARGO_LINEA - 1;
/** Velocidad del sonido en el gas caliente del escape, en m/s. */
const C_ESCAPE = 520;

/** Filtro de dos polos con la fórmula de Robert Bristow-Johnson (dominio público). */
class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;
  constructor(private readonly fs: number) {}
  fijar(tipo: 'bajo' | 'alto' | 'banda', hz: number, q: number): void {
    const w = (2 * Math.PI * Math.min(hz, this.fs * 0.45)) / this.fs;
    const al = Math.sin(w) / (2 * q);
    const co = Math.cos(w);
    const a0 = 1 + al;
    if (tipo === 'bajo') {
      this.b0 = (1 - co) / 2 / a0;
      this.b1 = (1 - co) / a0;
      this.b2 = this.b0;
    } else if (tipo === 'alto') {
      this.b0 = (1 + co) / 2 / a0;
      this.b1 = -(1 + co) / a0;
      this.b2 = this.b0;
    } else {
      this.b0 = al / a0;
      this.b1 = 0;
      this.b2 = -al / a0;
    }
    this.a1 = (-2 * co) / a0;
    this.a2 = (1 - al) / a0;
  }
  paso(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** Volumen general: deja margen para que lo sostenido no llegue al limitador. */
const NIVEL = 0.52;

/**
 * Limitador que mira hacia delante (lookahead limiter): baja el volumen antes de que llegue el pico, sin doblar la onda. Los dos canales bajan juntos.
 * La ganancia es el mínimo de la ventana pasado por su media, así que en el pico ya bajó del todo.
 */
export class Limitador {
  /** Cuánto baja ahora: 1 es nada. */
  ganancia = 1;
  private readonly n: number;
  private readonly l: Float32Array;
  private readonly r: Float32Array;
  private readonly g: Float32Array;
  private suma: number;
  private i = 0;
  private minimo = 1;
  /** Lo que pide cada muestra de la ventana, solo los que aún pueden ser el mínimo (cola monótona): su valor y cuándo entró. */
  private readonly pide: Float32Array;
  private readonly cuando: Float64Array;
  private cabeza = 0;
  private cola = 0;
  private t = 0;
  private readonly suelta: number;
  constructor(fs: number, private readonly techo = 0.89) {
    this.n = Math.round(fs * 0.003);
    this.l = new Float32Array(this.n);
    this.r = new Float32Array(this.n);
    this.g = new Float32Array(this.n).fill(1);
    this.suma = this.n;
    this.pide = new Float32Array(this.n + 2);
    this.cuando = new Float64Array(this.n + 2);
    this.suelta = 1 / (fs * 0.18);
  }
  paso(izq: Float32Array, der: Float32Array, k: number): void {
    const x = izq[k]!;
    const y = der[k]!;
    const pico = Math.max(Math.abs(x), Math.abs(y));
    const pide = pico > this.techo ? this.techo / pico : 1;
    const m = this.pide.length;
    while (this.cola !== this.cabeza && this.pide[(this.cola + m - 1) % m]! >= pide) this.cola = (this.cola + m - 1) % m;
    this.pide[this.cola] = pide;
    this.cuando[this.cola] = this.t;
    this.cola = (this.cola + 1) % m;
    if (this.cuando[this.cabeza]! < this.t - this.n) this.cabeza = (this.cabeza + 1) % m;
    this.t++;
    this.minimo = Math.min(this.pide[this.cabeza]!, this.minimo + (1 - this.minimo) * this.suelta);
    const i = this.i;
    this.suma += this.minimo - this.g[i]!;
    this.g[i] = this.minimo;
    this.ganancia = this.suma / this.n;
    izq[k] = this.l[i]! * this.ganancia;
    der[k] = this.r[i]! * this.ganancia;
    this.l[i] = x;
    this.r[i] = y;
    this.i = (i + 1) % this.n;
  }
}

interface Tubo {
  /** Lo que sueltan los cilindros, con el retraso de su tubo. */
  entrada: Float32Array;
  /** La onda que va y vuelve entre el colector y la punta. */
  onda: Float32Array;
  lp: number;
  silencio1: Biquad;
  silencio2: Biquad;
  ronco: Biquad;
  grunido: Biquad;
  aire: Biquad;
  previa: number;
  petardo: number;
  petardoFiltro: Biquad;
}

export class Sintetizador {
  private readonly fs: number;
  private cfg: ConfigSonido | null = null;
  private grados = 0;
  private rpm = 0;
  private gas = 0;
  private bar = 0;
  private carga = 0;
  private meta: EstadoSonido = { rpm: 0, gas: 0, chispa: false, bar: 0, arrancando: false, detona: 0 };
  private n = 0;
  private sale = new Float32Array(16);
  private banda = new Uint8Array(16);
  private retraso = new Int32Array(16);
  private previo = new Float32Array(16);
  private fuerza = new Float32Array(16);
  private entraPrevio = new Float32Array(16);
  private readonly tubos: [Tubo, Tubo];
  private i = 0;
  private semilla = 22222;
  readonly tope: Limitador;
  private norma = 0.2;
  private ida = 200;
  private metaIda = 200;
  private rebota = 0.5;
  private filtraPunta = 0.4;
  private desdeSoltar = 9;
  private golpeCambio = 0;
  private soplo = 0;
  private boom = 0;
  private chatarra = 0;
  private faseSilbido = 0;
  private faseMotorArranque = 0;
  private arranque = 0;
  private giroTurbo = 0;
  private toc = 0;
  private cascabel = 0;
  private readonly fAdmision: Biquad;
  private readonly fAdmisionTono: Biquad;
  private readonly fToc: Biquad;
  private readonly fCascabel: Biquad;
  private readonly fSoplo: Biquad;
  private readonly fSopla: Biquad;
  private readonly fBoom: Biquad;
  private readonly fArranque: Biquad;
  private dc = 0;
  private dcD = 0;
  private vibra = 0;
  private lentoRuido = 0;
  /** Ruido del gas: el blanco sin sus agudos (dos filtros de un polo). */
  private gris = 0;
  private gris2 = 0;

  constructor(fs: number) {
    this.fs = fs;
    this.tope = new Limitador(fs);
    const tubo = (): Tubo => ({
      entrada: new Float32Array(LARGO_LINEA),
      onda: new Float32Array(LARGO_LINEA),
      lp: 0,
      silencio1: new Biquad(fs),
      silencio2: new Biquad(fs),
      ronco: new Biquad(fs),
      grunido: new Biquad(fs),
      aire: new Biquad(fs),
      previa: 0,
      petardo: 0,
      petardoFiltro: new Biquad(fs),
    });
    this.tubos = [tubo(), tubo()];
    const f = (t: 'bajo' | 'alto' | 'banda', hz: number, q: number) => {
      const b = new Biquad(fs);
      b.fijar(t, hz, q);
      return b;
    };
    this.fAdmision = f('bajo', 900, 0.8);
    this.fAdmisionTono = f('banda', 230, 1.6);
    this.fToc = f('banda', 2900, 3);
    this.fCascabel = f('banda', 6200, 9);
    this.fSoplo = f('banda', 2600, 1.1);
    this.fSopla = f('alto', 3800, 0.7);
    this.fBoom = f('bajo', 170, 0.9);
    this.fArranque = f('banda', 900, 1.2);
  }

  configurar(c: ConfigSonido): void {
    const { fs } = this;
    this.cfg = c;
    this.n = Math.min(16, c.cilindros.length);
    const puesto: [number, number] = [0, 0];
    for (let k = 0; k < this.n; k++) {
      const x = c.cilindros[k]!;
      // La válvula de escape abre unos 130° después de encender; con más leva, antes.
      this.sale[k] = (x.enciende + 130 - (c.duracionLeva - 250) * 0.25 + 720) % 720;
      this.banda[k] = x.bancada;
      const p = puesto[x.bancada]++;
      // Tubos parejos: casi igual de largos. Disparejos: cada uno llega cuando puede.
      const largo = c.tubosParejos ? 0.55 + 0.012 * ((p * 7) % 5) : 0.35 + 0.33 * ((p * 3) % 4);
      this.retraso[k] = Math.round((largo / C_ESCAPE) * fs);
    }
    this.metaIda = Math.min(LARGO_LINEA - 2, Math.max(8, ((2 * c.largoM) / C_ESCAPE) * fs));
    const s = Math.min(1, Math.max(0, c.silenciador / 100));
    this.rebota = 0.58 - 0.25 * s;
    this.filtraPunta = Math.min(0.9, 0.22 + 0.0035 * c.diametroMm);
    // Cilindros grandes y tubos anchos suenan más graves.
    const tamano = Math.cbrt(c.cilindroCm3 / 776);
    for (const t of this.tubos) {
      const corte = 4600 * (1 - s) ** 1.5 + 480;
      t.silencio1.fijar('bajo', corte, 0.75);
      t.silencio2.fijar('bajo', corte * 1.5, 0.7);
      t.ronco.fijar('banda', Math.min(260, 105 / tamano), 0.9);
      t.grunido.fijar('banda', Math.min(1400, 430 / Math.sqrt(tamano)), 1.1);
      t.aire.fijar('alto', 900, 0.7);
      t.petardoFiltro.fijar('banda', 620, 0.6);
    }
    this.norma = 0.62 / Math.sqrt(Math.max(1, this.n) / 8) ** 0.35;
    this.fAdmisionTono.fijar('banda', Math.min(700, 230 / Math.sqrt(tamano)), 1.6);
    this.fToc.fijar('banda', c.diesel ? 1700 : 2900, c.diesel ? 2 : 3);
  }

  fijar(e: EstadoSonido): void {
    if (this.meta.gas > 0.35 && e.gas <= 0.15) this.desdeSoltar = 0;
    this.meta = e;
  }

  golpe(g: GolpeSonido): void {
    if (g === 'cambio') this.golpeCambio = 1;
    else if (g === 'soplo') this.soplo = 1;
    else {
      this.boom = 1;
      this.chatarra = 1;
    }
  }

  private azar(): number {
    // xorshift: barato y siempre igual, así las pruebas dan lo mismo cada vez.
    let s = this.semilla;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.semilla = s;
    return s / 2147483648;
  }

  procesar(izq: Float32Array, der: Float32Array): void {
    const c = this.cfg;
    if (!c) {
      izq.fill(0);
      der.fill(0);
      return;
    }
    const { fs, tubos, meta: m } = this;
    const dt = 1 / fs;
    const mz = c.mezcla;
    const sil = Math.min(1, c.silenciador / 100);
    const kRpm = 1 - Math.exp(-dt / 0.025);
    const kGas = 1 - Math.exp(-dt / 0.02);
    const [A, B] = tubos;
    const cruza = c.cruce === 'x' ? 0.5 : c.cruce === 'h' ? 0.22 : c.cruce === 'junto' ? 0.5 : 0;
    const altoGiro = Math.min(1, this.rpm / c.rpmCorte);
    // El golpe de apertura dura casi lo mismo en tiempo, así que en grados se estira con las vueltas.
    const anchoGolpe = 8 + Math.min(39, this.rpm * 0.0049);
    const grano = 0.04 + 0.12 * this.carga * mz.aspero;
    const empuja = (0.85 + 1.5 * this.carga * (1 - 0.6 * sil)) * mz.aspero ** 0.5;
    const kGris = 1 - Math.exp((-2 * Math.PI * 1300) / fs);
    const largoSilbido = c.turboTamano / 100;
    for (let k = 0; k < izq.length; k++) {
      this.rpm += (m.rpm - this.rpm) * kRpm;
      this.gas += (m.gas - this.gas) * kGas;
      this.bar += (m.bar - this.bar) * kGas;
      const objetivoCarga = m.chispa ? 0.3 + 0.7 * this.gas : 0.07;
      this.carga += (objetivoCarga - this.carga) * kGas * 1.6;
      this.desdeSoltar += dt;
      const ruido = this.azar();
      this.gris += (ruido - this.gris) * kGris;
      this.gris2 += (this.gris - this.gris2) * kGris;
      const soplido = this.gris2 * 3.2;
      this.lentoRuido += (ruido - this.lentoRuido) * 0.0004;
      // Con levas bravas el giro no es parejo: sube y baja en cada vuelta.
      const tiembla = c.temblor * (1 - Math.min(1, this.gas * 3)) * 0.05 * Math.sin((this.grados * Math.PI) / 360);
      this.grados += this.rpm * 6 * dt * (1 + tiembla + this.lentoRuido * 0.6);
      if (this.grados >= 720) this.grados -= 720;
      const i = this.i;
      let entra = 0;
      let mecanico = 0;
      if (this.rpm > 5) {
        for (let q = 0; q < this.n; q++) {
          let pos = this.grados - this.sale[q]!;
          if (pos < 0) pos += 720;
          const b = this.banda[q]! ? B : A;
          if (pos < this.previo[q]!) {
            // Se abre esta válvula: cuánta fuerza trae este golpe.
            const varia = 0.05 + 0.22 * (1 - this.carga) + 0.5 * c.temblor * (1 - Math.min(1, this.gas * 2));
            let f = this.carga * (1 + varia * this.azar());
            if (c.temblor > 0.2 && this.gas < 0.12 && this.azar() > 1 - c.temblor * 0.5) f *= 0.25;
            if (m.arrancando) f = 0.22 + 0.1 * this.azar();
            const caliente = altoGiro > 0.32 && c.petardeo > 0;
            // Gasolina que se quema en el tubo: al soltar el gas, en el corte y en cada cambio.
            if (caliente && this.gas < 0.12 && m.chispa) {
              const prob = (c.petardeo / 100) * 0.3 * Math.exp(-this.desdeSoltar / 1.3) * altoGiro;
              if (this.azar() * 0.5 + 0.5 < prob) b.petardo = Math.max(b.petardo, 0.5 + 0.5 * Math.abs(this.azar()));
            } else if (caliente && !m.chispa && this.gas > 0.3 && this.azar() * 0.5 + 0.5 < (c.petardeo / 100) * 0.3) b.petardo = Math.max(b.petardo, 0.55);
            if (this.golpeCambio > 0.3) {
              f = Math.max(f, 1.55 * this.golpeCambio);
              b.petardo = Math.max(b.petardo, (0.3 + 0.7 * (c.petardeo / 100)) * this.golpeCambio);
              this.golpeCambio *= 0.45;
            }
            this.fuerza[q] = Math.max(0.02, f);
            this.toc = c.diesel ? 0.75 + 0.25 * this.azar() : 0.28 + 0.1 * this.azar();
            if (m.detona > 0.3 && this.gas > 0.5 && m.chispa && this.azar() > 0.2) this.cascabel = Math.min(1, 0.35 + 0.2 * m.detona);
          }
          this.previo[q] = pos;
          if (pos < 250) {
            const u = pos / anchoGolpe;
            const f = this.fuerza[q]!;
            const golpe = u < 12 ? u * Math.exp(1 - u) : 0;
            const barre = 0.2 * Math.sin((Math.PI * pos) / 250);
            const p = f * (golpe + barre);
            const j = (i + this.retraso[q]!) & MASCARA;
            b.entrada[j] = b.entrada[j]! + p * (1 + grano * soplido * 1.6);
          }
          // Admisión: el cilindro traga unas 230° después de que empieza a salir el escape.
          let traga = pos - 230;
          if (traga < 0) traga += 720;
          if (traga < 220) entra += Math.sin((Math.PI * traga) / 220);
          this.entraPrevio[q] = traga;
        }
      }
      // — Los tubos —
      // El largo cambia de a poco: saltar de golpe al mover el deslizador sonaría a chasquido.
      this.ida += (this.metaIda - this.ida) * dt * 12;
      let sa = 0;
      let sb = 0;
      for (let t = 0; t < 2; t++) {
        const T = t ? B : A;
        let x = T.entrada[i]!;
        T.entrada[i] = 0;
        if (T.petardo > 0.002) {
          x += T.petardoFiltro.paso(ruido) * T.petardo * 3 + T.petardo * 0.8;
          T.petardo *= 1 - dt / 0.009;
        }
        const j = i - this.ida;
        const e = Math.floor(j);
        const fr = j - e;
        const vuelve = T.onda[e & MASCARA]! * (1 - fr) + T.onda[(e + 1) & MASCARA]! * fr;
        T.lp += (vuelve - T.lp) * this.filtraPunta;
        const y = x - this.rebota * T.lp;
        T.onda[i] = y;
        if (t) sb = y;
        else sa = y;
      }
      const ma = sa + (sb - sa) * cruza;
      const mb = sb + (sa - sb) * cruza;
      const a = this.punta(A, ma, empuja, mz);
      const d = this.punta(B, mb, empuja, mz);
      // — Lo demás —
      const adm = this.fAdmision.paso(entra * (0.1 + 0.9 * this.gas) * (0.55 + 0.7 * ruido * (0.3 + this.gas)));
      const admision = (this.fAdmisionTono.paso(adm) * 1.5 + adm * 0.12) * (0.12 + this.gas ** 1.3) * mz.admision * 0.5;
      if (this.toc > 0.002) {
        mecanico += this.fToc.paso(ruido * this.toc) * (c.diesel ? 0.8 + 0.5 * this.carga : 0.13);
        this.toc *= 1 - dt / (c.diesel ? 0.0022 : 0.0012);
      } else mecanico += this.fToc.paso(0);
      if (this.cascabel > 0.002) {
        mecanico += this.fCascabel.paso(ruido * this.cascabel) * 2.2;
        this.cascabel *= 1 - dt / 0.004;
      }
      let extra = mecanico * mz.mecanica * 0.5;
      if (c.soplador === 1) {
        const giro = Math.min(1.2, (this.bar / Math.max(0.3, c.presionBar)) * 0.8 + 0.2 * altoGiro * this.gas);
        this.giroTurbo += (giro - this.giroTurbo) * dt * 7;
        this.faseSilbido += (2100 - 900 * largoSilbido + (7200 - 3600 * largoSilbido) * this.giroTurbo) * dt;
        if (this.faseSilbido > 1) this.faseSilbido -= 1;
        const g2 = this.giroTurbo * this.giroTurbo;
        extra += (Math.sin(2 * Math.PI * this.faseSilbido) * 0.045 * g2 + this.fSopla.paso(ruido) * 0.05 * g2 * (0.3 + this.gas)) * mz.soplador * 1.3;
        if (this.soplo > 0.002) {
          this.vibra += dt * 27;
          const alet = c.petardeo > 70 ? 0.55 + 0.45 * Math.sin(2 * Math.PI * this.vibra) : 1;
          extra += this.fSoplo.paso(ruido) * this.soplo * alet * 0.75 * Math.min(1.3, 0.5 + 0.5 * c.presionBar) * mz.soplador;
          this.soplo *= 1 - dt / 0.13;
        } else this.vibra = 0;
      } else if (c.soplador === 2) {
        this.faseSilbido += (this.rpm / 60) * 9.2 * dt;
        if (this.faseSilbido > 1) this.faseSilbido -= Math.floor(this.faseSilbido);
        const w = 2 * Math.PI * this.faseSilbido;
        extra += (Math.sin(w) * 0.6 + Math.sin(2 * w) * 0.35 + Math.sin(3 * w) * 0.15) * 0.13 * altoGiro * (0.25 + 0.75 * this.gas) * mz.soplador;
      }
      this.arranque += ((m.arrancando ? 1 : 0) - this.arranque) * dt * 40;
      if (this.arranque > 0.003) {
        this.faseMotorArranque += (this.rpm / 60) * 118 * dt;
        if (this.faseMotorArranque > 1) this.faseMotorArranque -= Math.floor(this.faseMotorArranque);
        extra += this.fArranque.paso((this.faseMotorArranque * 2 - 1) * 0.55 + ruido * 0.25) * this.arranque * 0.55;
      }
      if (this.boom > 0.001) {
        extra += Math.tanh(this.fBoom.paso(ruido) * 14) * this.boom + (ruido * this.boom ** 6) * 0.8;
        this.boom *= 1 - dt / 0.42;
        if (this.chatarra > 0.05 && this.azar() > 1 - dt * 30) this.toc = 3 * this.chatarra;
        this.chatarra *= 1 - dt / 0.7;
      }
      const medio = admision + extra;
      izq[k] = this.sinContinua((a * 0.78 + d * 0.42) * this.norma + medio, 0) * NIVEL;
      der[k] = this.sinContinua((d * 0.78 + a * 0.42) * this.norma + medio, 1) * NIVEL;
      this.tope.paso(izq, der, k);
      this.i = (i + 1) & MASCARA;
    }
  }

  /** De la punta del tubo al aire: silenciador, cuerpo, aspereza y lo que el aire deja oír. */
  private punta(T: Tubo, x: number, empuja: number, mz: MezclaSonido): number {
    const y = T.silencio2.paso(T.silencio1.paso(x));
    // Lo que se oye lejos del tubo es el cambio del flujo, no el flujo: los agudos ganan.
    const cambio = (y - T.previa) * this.fs * 0.00014;
    T.previa = y;
    const cuerpo = T.ronco.paso(y) * 1.7 * mz.ronco + T.grunido.paso(y) * 1.5;
    // Nada recorta aquí: sumar golpes y volver a recortarlos es lo que lo hacía sonar saturado y roto.
    return (cuerpo + cambio * 0.9 + T.aire.paso(y) * 0.25) * empuja * mz.escape;
  }

  /** Quita la continua (nadie oye 0 Hz y se come el margen). */
  private sinContinua(x: number, canal: 0 | 1): number {
    if (canal) return x - (this.dcD += (x - this.dcD) * 0.0007);
    return x - (this.dc += (x - this.dc) * 0.0007);
  }
}
