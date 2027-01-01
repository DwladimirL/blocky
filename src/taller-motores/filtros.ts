// Taller de motores (F21) · las piezas sueltas del sintetizador: tubos (líneas de retardo), filtros y el limitador. Sin nada del navegador.

/** Un tubo: lo que entra sale `d` muestras después, con fracciones de muestra. */
export class Linea {
  private readonly b: Float32Array;
  private readonly m: number;
  private i = 0;
  /** `n` tiene que ser potencia de dos. */
  constructor(n: number) {
    this.b = new Float32Array(n);
    this.m = n - 1;
  }
  lee(d: number): number {
    const p = this.i - Math.min(this.m, Math.max(0, d));
    const e = Math.floor(p);
    const a = this.b[e & this.m]!;
    return a + (this.b[(e + 1) & this.m]! - a) * (p - e);
  }
  mete(v: number): void {
    this.b[this.i] = v;
    this.i = (this.i + 1) & this.m;
  }
  vacia(): void {
    this.b.fill(0);
  }
}

/** Filtro de estado variable: graves, banda y agudos a la vez. `f` sale de `paraEstado`; `q` bajo timbra, `q` alto solo filtra. */
export class Estado {
  bajo = 0;
  banda = 0;
  alto = 0;
  paso(x: number, f: number, q: number): void {
    const k = Math.min(f, (2 - q) * 0.82);
    this.bajo += k * this.banda;
    this.alto = x - this.bajo - q * this.banda;
    this.banda += k * this.alto;
  }
  vacia(): void {
    this.bajo = this.banda = this.alto = 0;
  }
}
export const paraEstado = (hz: number, fs: number): number => Math.min(0.92, 2 * Math.sin((Math.PI * Math.min(hz, fs * 0.45)) / fs));

/** Filtro de dos polos con las fórmulas de Robert Bristow-Johnson (dominio público). */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;
  constructor(private readonly fs: number) {}
  fijar(tipo: 'bajo' | 'alto' | 'banda' | 'campana' | 'repisa-graves' | 'repisa-agudos', hz: number, q: number, db = 0): void {
    const w = (2 * Math.PI * Math.min(hz, this.fs * 0.45)) / this.fs;
    const al = Math.sin(w) / (2 * q);
    const co = Math.cos(w);
    const A = 10 ** (db / 40);
    if (tipo === 'bajo') this.pon((1 - co) / 2, 1 - co, (1 - co) / 2, 1 + al, -2 * co, 1 - al);
    else if (tipo === 'alto') this.pon((1 + co) / 2, -(1 + co), (1 + co) / 2, 1 + al, -2 * co, 1 - al);
    else if (tipo === 'banda') this.pon(al, 0, -al, 1 + al, -2 * co, 1 - al);
    else if (tipo === 'campana') this.pon(1 + al * A, -2 * co, 1 - al * A, 1 + al / A, -2 * co, 1 - al / A);
    else {
      const s = tipo === 'repisa-graves' ? 1 : -1;
      const b = 2 * Math.sqrt(A) * al;
      const mas = A + 1;
      const men = (A - 1) * s;
      this.pon(A * (mas - men * co + b), 2 * A * (men - mas * co), A * (mas - men * co - b), mas + men * co + b, -2 * (men + mas * co), mas + men * co - b);
    }
  }
  private pon(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): void {
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = a1 / a0;
    this.a2 = a2 / a0;
  }
  paso(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
  vacia(): void {
    this.z1 = this.z2 = 0;
  }
}

export type Banda = readonly [tipo: Parameters<Biquad['fijar']>[0], hz: number, q: number, db?: number];
/** Lo que se le suma a una entrada que puede quedarse en silencio: sin eso, un filtro acaba en números tan chicos que el procesador los hace muy despacio. No se oye. */
export const SUSURRO = 1e-15;
/** Un ecualizador paramétrico: sus bandas, una detrás de otra. */
export class Ecualizador {
  private readonly l: readonly Biquad[];
  constructor(fs: number, bandas: readonly Banda[]) {
    this.l = bandas.map(([tipo, hz, q, db = 0]) => {
      const b = new Biquad(fs);
      b.fijar(tipo, hz, q, db);
      return b;
    });
  }
  paso(x: number): number {
    let y = x;
    for (let i = 0; i < this.l.length; i++) y = this.l[i]!.paso(y);
    return y;
  }
  vacia(): void {
    for (const b of this.l) b.vacia();
  }
}

/** Pasa-todo: no cambia el tono, desordena los tiempos. Varios seguidos suenan a aire y no a lata. */
export class PasaTodo {
  private readonly l = new Linea(1024);
  constructor(private readonly d: number) {}
  paso(x: number, g: number): number {
    const y = this.l.lee(this.d);
    const w = x + y * g;
    this.l.mete(w);
    return y - w * g;
  }
  vacia(): void {
    this.l.vacia();
  }
}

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
