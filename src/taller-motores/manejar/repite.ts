// Taller de motores (F21) · «Manejar»: la repetición (replay buffer). Guarda lo que hizo el carro y lo que hacía su motor en los últimos segundos, y lo vuelve a pasar: de ahí salen otra vez el dibujo y
// el sonido, sin simular nada. Puro.
import type { LecturaMotor, Suceso } from '../motor-vivo';
import type { CarroEnPista, Choque, Piso } from './carro';

/** Lo que el dibujo y el sonido miran del carro: lo da el de verdad, o lo que quedó grabado de él. */
export type CarroVisto = Pick<CarroEnPista, (typeof NUMEROS)[number] | 'abs' | 'piso' | 'choque' | 'vMs' | 'rapidezMs' | 'derrape' | 'punto' | 'carro'> & {
  readonly marcha: { readonly rpm: number; readonly freno: number; readonly velMs: number; readonly atras: boolean; readonly tren: { readonly deslizaMs: number } };
  readonly peso: { readonly cabeceo: number; readonly ladeo: number };
};

const NUMEROS = ['sM', 'xM', 'desvia', 'ladoMs', 'giraRadS', 'ruedasRad', 'gas', 'freno', 'mano', 'usoDelante', 'usoAtras', 'ladoG', 'ejeG', 'carga', 'traba', 'resbalaDelante', 'resbalaAtras', 'arrastraDelanteMs', 'arrastraAtrasMs', 'altoM', 'flojo', 'pesa', 'raspa', 'golpe', 'patada'] as const;
/** Estos son de un instante: entre dos fotos no se promedian, suenan una vez. */
const DE_GOLPE: ReadonlySet<string> = new Set(['golpe', 'patada', 'raspa']);
/** Lo que no es número o no se puede promediar del motor: va de foto en foto. */
const SUAVES = ['rpm', 'aire', 'par', 'parJunto', 'electrico', 'chorro', 'bar', 'turbo', 'compresor', 'antilag', 'flotan', 'tiron', 'golpeHolgura', 'sostiene', 'velMs', 'rpmCardan', 'cambiando'] as const;
const DE_FOTO = ['estado', 'grados', 'cortando', 'callada', 'descanso', 'marcha', 'haciaMarcha', 'subiendo', 'trenRoto'] as const;
type Motor = { -readonly [K in keyof LecturaMotor]: LecturaMotor[K] };

/** Cuánto se guarda, y cada cuánto como mucho: más seguido que eso no se nota. */
export const GUARDA_S = 25;
const CADA_S = 1 / 65;
const PARADO_S = 1.5;

interface Foto {
  t: number;
  n: Float64Array;
  cabeceo: number;
  ladeo: number;
  frenaMarcha: number;
  deslizaMs: number;
  atras: boolean;
  abs: boolean;
  piso: Piso;
  choque: Choque | null;
  motor: Motor;
  sucesos: Suceso[];
}

export class Grabadora {
  private readonly fotos: Foto[] = [];
  private t = 0;
  private ultima = -1;
  private parado = 0;
  private golpe = 0;
  private patada = 0;
  private choque: Choque | null = null;
  private sucesos: Suceso[] = [];

  /** Lo que hay guardado, en segundos. */
  get duraS(): number {
    const { fotos } = this;
    return fotos.length < 2 ? 0 : fotos[fotos.length - 1]!.t - fotos[0]!.t;
  }

  olvida(): void {
    this.fotos.length = 0;
    this.ultima = -1;
    this.sucesos = [];
    this.golpe = this.patada = 0;
    this.choque = null;
  }

  /** Lo que pasó en el motor en este cuadro: un cambio, un corte, algo que truena. */
  suceso(l: readonly Suceso[]): void {
    if (l.length && this.parado <= PARADO_S) this.sucesos.push(...l);
  }

  avanzar(dt: number, k: CarroVisto, m: LecturaMotor): void {
    if (dt <= 0) return;
    // Esperando parado no hay nada que volver a ver.
    this.parado = Math.abs(m.velMs) < 0.3 && !k.choque ? this.parado + dt : 0;
    if (this.parado > PARADO_S) return;
    this.t += dt;
    this.golpe = Math.max(this.golpe, k.golpe);
    this.patada = Math.max(this.patada, k.patada);
    if (k.choque && (!this.choque || k.choque.deltaMs > this.choque.deltaMs)) this.choque = { ...k.choque };
    if (this.t - this.ultima < CADA_S && this.fotos.length) return;
    this.ultima = this.t;
    const { fotos } = this;
    // La más vieja se vuelve a usar: después de medio minuto ya no se estrena memoria.
    const f: Foto = fotos.length && this.t - fotos[0]!.t > GUARDA_S ? fotos.shift()! : { t: 0, n: new Float64Array(NUMEROS.length), cabeceo: 0, ladeo: 0, frenaMarcha: 0, deslizaMs: 0, atras: false, abs: false, piso: 'asfalto', choque: null, motor: {} as Motor, sucesos: [] };
    f.t = this.t;
    NUMEROS.forEach((c, i) => (f.n[i] = k[c]));
    f.n[NUMEROS.indexOf('golpe')] = this.golpe;
    f.n[NUMEROS.indexOf('patada')] = this.patada;
    [f.cabeceo, f.ladeo, f.frenaMarcha, f.deslizaMs, f.atras, f.abs, f.piso, f.choque] = [k.peso.cabeceo, k.peso.ladeo, k.marcha.freno, k.marcha.tren.deslizaMs, k.marcha.atras, k.abs, k.piso, this.choque];
    for (const c of SUAVES) f.motor[c] = m[c];
    for (const c of DE_FOTO) (f.motor as Record<string, unknown>)[c] = m[c];
    f.sucesos = this.sucesos;
    this.sucesos = [];
    this.golpe = this.patada = 0;
    this.choque = null;
    fotos.push(f);
  }

  /** Una copia de lo guardado, lista para pasarla; `null` si es muy poco. `de`: el carro del que salió. */
  repetir(de: Pick<CarroVisto, 'punto' | 'carro'>, pista: { punto(sM: number, p?: CarroVisto['punto']): CarroVisto['punto'] }, minimoS = 2): Repeticion | null {
    return this.duraS < minimoS ? null : new Repeticion([...this.fotos], de, pista);
  }
}

const vuelta = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Lo grabado, pasando: `carro` y `motor` son los de siempre, pero de hace un rato. */
export class Repeticion {
  t = 0;
  /** Lo rápido que pasa: 1, como fue; menos, en cámara lenta, y el motor baja de tono como una cinta. */
  ritmo = 1;
  readonly carro: CarroVisto & { -readonly [K in (typeof NUMEROS)[number]]: number } & { choque: Choque | null };
  readonly motor: Motor;
  private i = 0;
  private readonly marcha = { rpm: 0, freno: 0, velMs: 0, atras: false, tren: { deslizaMs: 0 } };
  private readonly peso = { cabeceo: 0, ladeo: 0 };

  constructor(private readonly fotos: readonly Foto[], de: Pick<CarroVisto, 'punto' | 'carro'>, private readonly pista: { punto(sM: number, p?: CarroVisto['punto']): CarroVisto['punto'] }) {
    const { marcha, peso } = this;
    this.motor = { ...fotos[0]!.motor };
    this.carro = {
      ...(Object.fromEntries(NUMEROS.map((c) => [c, 0])) as Record<(typeof NUMEROS)[number], number>),
      abs: false, piso: 'asfalto', choque: null, vMs: 0, rapidezMs: 0, derrape: 0, punto: { ...de.punto }, carro: de.carro, marcha, peso,
    };
    this.pone(fotos[0]!, fotos[0]!, 0);
  }

  get duraS(): number {
    return this.fotos[this.fotos.length - 1]!.t - this.fotos[0]!.t;
  }
  get acabo(): boolean {
    return this.t >= this.duraS;
  }

  /** Pasa un rato y devuelve lo que sonó en él. */
  avanzar(dt: number): Suceso[] {
    const { fotos, carro } = this;
    const pasaron: Suceso[] = [];
    this.t = Math.min(this.duraS, this.t + dt * this.ritmo);
    const t = fotos[0]!.t + this.t;
    let [golpe, patada] = [0, 0];
    let choque: Choque | null = null;
    while (this.i + 1 < fotos.length && fotos[this.i + 1]!.t <= t) {
      const f = fotos[++this.i]!;
      pasaron.push(...f.sucesos);
      golpe = Math.max(golpe, f.n[NUMEROS.indexOf('golpe')]!);
      patada = Math.max(patada, f.n[NUMEROS.indexOf('patada')]!);
      choque = f.choque ?? choque;
    }
    const a = fotos[this.i]!;
    const b = fotos[Math.min(fotos.length - 1, this.i + 1)]!;
    this.pone(a, b, b.t > a.t ? (t - a.t) / (b.t - a.t) : 0);
    [carro.golpe, carro.patada, carro.choque] = [golpe, patada, choque];
    return pasaron;
  }

  private pone(a: Foto, b: Foto, u: number): void {
    const { carro: k, motor: m, marcha, peso, ritmo } = this;
    // Si entre las dos fotos lo devolvieron a la pista, no hay camino entre una y otra.
    const salto = Math.abs(b.n[0]! - a.n[0]!) + Math.abs(b.n[1]! - a.n[1]!) > 1.5 + 2 * (b.t - a.t) * Math.max(Math.abs(a.motor.velMs), Math.abs(b.motor.velMs));
    const w = salto ? 0 : u;
    const de = (x: number, y: number) => x + (y - x) * w;
    NUMEROS.forEach((c, i) => {
      const [x, y] = [a.n[i]!, b.n[i]!];
      k[c] = DE_GOLPE.has(c) ? x : c === 'desvia' ? vuelta(x + vuelta(y - x) * w) : de(x, y);
    });
    for (const c of SUAVES) m[c] = de(a.motor[c], b.motor[c]);
    for (const c of DE_FOTO) (m as Record<string, unknown>)[c] = a.motor[c];
    // En cámara lenta todo lo que gira y corre va más despacio, y así se oye.
    const v = de(a.atras ? -a.motor.velMs : a.motor.velMs, b.atras ? -b.motor.velMs : b.motor.velMs) * ritmo;
    for (const c of ['rpm', 'velMs', 'rpmCardan', 'turbo'] as const) m[c] *= ritmo;
    for (const c of ['ladoMs', 'giraRadS', 'arrastraDelanteMs', 'arrastraAtrasMs'] as const) k[c] *= ritmo;
    [peso.cabeceo, peso.ladeo] = [de(a.cabeceo, b.cabeceo), de(a.ladeo, b.ladeo)];
    [marcha.rpm, marcha.freno, marcha.velMs, marcha.atras] = [m.rpm, de(a.frenaMarcha, b.frenaMarcha), m.velMs, a.atras];
    marcha.tren.deslizaMs = de(a.deslizaMs, b.deslizaMs) * ritmo;
    const o = k as { -readonly [K in keyof CarroVisto]: CarroVisto[K] };
    [o.abs, o.piso, o.vMs] = [a.abs, a.piso, v];
    o.rapidezMs = Math.hypot(v, k.ladoMs);
    o.derrape = o.rapidezMs < 3 * ritmo ? 0 : -Math.atan2(k.ladoMs - 1.3 * k.giraRadS, v);
    this.pista.punto(k.sM, k.punto);
  }
}
