// Taller de motores (F21) · dibuja «Lo que suena»: cada nota, una línea que sigue a las vueltas; detrás, un velo con lo que no es nota. El trazo de antes queda a la derecha hasta que el nuevo lo pisa.
import { fmt } from './calculo';
import { MUESTRA_S } from './muestra';
import { Adelgaza, columna, notaHz, ordenes, seVe, techo, topeHz, trazo } from './notas';
import type { SonidoMotor } from './sonido';

/** Lo que cabe de lado a lado. */
export const ANCHO_S = MUESTRA_S + 0.2;
/** Una columna cada tanto. */
const CADA_S = 1 / 32;
const COLUMNAS = Math.floor(ANCHO_S / CADA_S);
const FILAS = 96;
/** Lo que se ve del velo: poco, que las líneas manden. */
const VELO = 0.24;
/** Lo que tarda en oírse lo que ya pasó en el motor: la mitad del trozo que se analiza y lo que tarda el sintetizador en seguirlo. */
const TARDA_S = 0.1;
/** Dónde se escriben las vueltas y dónde va el letrero de las explosiones, de 0 a 1. */
const MARCAS = [0.08, 0.35, 0.53, 0.7, 0.92] as const;
const LETRERO = 0.5;
/** Una nota se empieza a dibujar cuando ya se oye bien y se sigue hasta que casi se pierde: así la línea sale entera y no a pedazos. */
const NACE = 0.2;
const MUERE = 0.05;

interface Columna {
  giroHz: number;
  /** De 0 a 1, la fuerza de cada media vuelta. */
  notas: Float32Array;
  velo: Uint8ClampedArray;
  /** Sigue a la columna de al lado: entre las dos se traza la línea. */
  seguida: boolean;
}

export class Grafica {
  private readonly lienzo: HTMLCanvasElement;
  private readonly pluma: CanvasRenderingContext2D;
  private readonly tira = document.createElement('canvas');
  private readonly plumaTira: CanvasRenderingContext2D;
  private readonly pixeles: ImageData;
  private readonly cols: (Columna | null)[] = new Array<Columna | null>(COLUMNAS).fill(null);
  private va = -1;
  private espera = 0;
  private reloj = 0;
  private giros: { t: number; rpm: number }[] = [];
  private techoDb = -90;
  private fuerte = 0;
  private antes: Float32Array | null = null;
  /** Explosiones cada dos vueltas. */
  private golpes = 8;
  private tope = 1000;
  private flaco: Adelgaza | null = null;
  /** Los de la pantalla (`tokens.css`), leídos una vez. */
  private colores: Record<'ink' | 'oro' | 'naranja' | 'fondo', readonly number[]> | null = null;

  constructor(private readonly caja: HTMLElement) {
    caja.innerHTML = `<canvas aria-hidden="true"></canvas><i class="cs-ahora"></i><span class="cs-letrero" hidden></span>${[1, 2, 3].map(() => '<span class="cs-hz"></span>').join('')}${MARCAS.map((x) => `<span class="cs-vu" style="left:${x * 100}%"></span>`).join('')}`;
    this.lienzo = caja.querySelector('canvas')!;
    this.pluma = this.lienzo.getContext('2d')!;
    [this.tira.width, this.tira.height] = [2, FILAS];
    this.plumaTira = this.tira.getContext('2d')!;
    this.pixeles = this.plumaTira.createImageData(2, FILAS);
    new ResizeObserver(() => this.medir()).observe(caja);
  }

  /** `golpes`: explosiones cada dos vueltas del cigüeñal. */
  configurar(golpes: number, rpmCorte: number): void {
    const tope = topeHz(notaHz(rpmCorte, golpes / 2));
    if (tope === this.tope && golpes === this.golpes && this.colores) return;
    [this.golpes, this.tope, this.flaco] = [golpes, tope, null];
    this.cols.fill(null);
    this.caja.querySelectorAll('.cs-vu').forEach((e) => (e.textContent = ''));
    this.letrero().hidden = true;
    this.caja.querySelectorAll<HTMLElement>('.cs-hz').forEach((e, i) => {
      e.textContent = `${fmt((tope * (i + 1)) / 4)} Hz`;
      e.style.top = `${75 - 25 * i}%`;
    });
    this.repintar();
  }

  private letrero = (): HTMLElement => this.caja.querySelector<HTMLElement>('.cs-letrero')!;

  private medir(): void {
    const r = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(this.caja.clientWidth * r), Math.round(this.caja.clientHeight * r)];
    if (!w || !h || (w === this.lienzo.width && h === this.lienzo.height)) return;
    [this.lienzo.width, this.lienzo.height] = [w, h];
    this.repintar();
  }

  /** Empieza otra vez por la izquierda. Lo de antes se queda hasta que lo pisa lo nuevo. */
  empezar(): void {
    this.va = -1;
    this.espera = 0;
    this.antes = null;
  }

  avanzar(dt: number, rpm: number, corre: boolean, sonido: SonidoMotor): void {
    this.reloj += dt;
    this.giros.push({ t: this.reloj, rpm });
    while (this.giros.length > 2 && this.giros[1]!.t < this.reloj - TARDA_S - 0.1) this.giros.shift();
    if (!corre || (this.espera += dt) < CADA_S) return;
    const oye = sonido.oir();
    if (!oye || !this.lienzo.width) return;
    // Un cuadro lento salta columnas en vez de atrasar la línea.
    const pasa = Math.min(8, Math.floor(this.espera / CADA_S));
    this.espera -= pasa * CADA_S;
    this.flaco ??= new Adelgaza(oye.fs, this.tope);
    const { rpm: aqui, sube } = this.giroEn(this.reloj - TARDA_S);
    const giroHz = aqui / 60;
    const y = this.flaco.pasa(oye.onda);
    const cuantas = giroHz > 1 ? Math.min(96, Math.floor((2 * this.tope) / giroHz)) : 0;
    const v = ordenes(y, this.flaco.fs, giroHz, sube / 60, cuantas);
    this.fuerte = Math.max(this.fuerte * 10 ** ((-5 * pasa * CADA_S) / 20), 1e-5, ...v);
    const dura = y.length / this.flaco.fs;
    const notas = v.map((x, i) => (seVe(i + 1, giroHz, dura, this.golpes) ? trazo(x, this.fuerte) : 0));
    const previas = this.antes;
    for (let i = 0; i < notas.length; i++) {
      const era = previas?.[i] ?? 0;
      // Un poco de calma entre columnas: la línea respira, no tiembla.
      if (era > 0 && notas[i]! > 0) notas[i] = notas[i]! * 0.45 + era * 0.55;
      if (notas[i]! < (era > 0 ? MUERE : NACE)) notas[i] = 0;
    }
    this.antes = notas;
    this.techoDb = techo(this.techoDb, oye.db, pasa * CADA_S);
    const de = this.va;
    let a = de + pasa;
    if (a >= COLUMNAS) a = 0;
    const col: Columna = { giroHz, notas, velo: columna(oye.db, oye.fs, FILAS, this.techoDb, this.tope), seguida: de >= 0 && a > de };
    if (col.seguida) for (let i = de + 1; i < a; i++) this.cols[i] = null;
    this.cols[a] = col;
    this.va = a;
    this.borrar(a, 4);
    this.pintar(a, col.seguida ? de : a - 1);
    this.escribir(col.seguida ? de : -1, a, aqui);
  }

  private giroEn(t: number): { rpm: number; sube: number } {
    const g = this.giros;
    const i = Math.max(1, g.findIndex((x) => x.t >= t));
    const [p, q] = [g[i - 1]!, g[i] ?? g[i - 1]!];
    const f = q.t > p.t ? Math.min(1, Math.max(0, (t - p.t) / (q.t - p.t))) : 0;
    const [uno, otro] = [g[0]!, g.at(-1)!];
    return { rpm: p.rpm + (q.rpm - p.rpm) * f, sube: otro.t > uno.t ? (otro.rpm - uno.rpm) / (otro.t - uno.t) : 0 };
  }

  private x = (i: number): number => ((i + 1) / COLUMNAS) * this.lienzo.width;

  private borrar(desde: number, cuantas: number): void {
    for (let i = desde + 1; i <= Math.min(COLUMNAS - 1, desde + cuantas); i++) this.cols[i] = null;
    const a = this.x(desde);
    this.pluma.clearRect(a, 0, this.x(desde + cuantas) - a, this.lienzo.height);
  }

  private pintar(i: number, de: number): void {
    const { pluma: g, cols, lienzo } = this;
    const col = cols[i]!;
    const [x0, x1, alto] = [this.x(de), this.x(i), lienzo.height];
    const { ink, oro, naranja, fondo } = (this.colores ??= this.leerColores());
    g.clearRect(x0, 0, x1 - x0, alto);
    const previa = col.seguida ? cols[de] : null;
    // De una columna a la siguiente se funde: es un velo, no cuadritos.
    for (let j = 0; j < FILAS; j++) {
      const q = (FILAS - 1 - j) * 8;
      this.pixeles.data[q + 3] = VELO * (previa ?? col).velo[j]!;
      this.pixeles.data[q + 7] = VELO * col.velo[j]!;
    }
    this.plumaTira.putImageData(this.pixeles, 0, 0);
    g.globalAlpha = 1;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.tira, 0.5, 0, 1, FILAS, x0, 0, x1 - x0, alto);
    if (!previa) return;
    const r = Math.max(1, lienzo.width / Math.max(1, this.caja.clientWidth));
    const y = (hz: number) => alto * (1 - hz / this.tope);
    g.lineCap = 'round';
    for (let m = 1; m <= col.notas.length; m++) {
      const pura = m % this.golpes === 0;
      const principal = m === this.golpes;
      // Va de una columna a la siguiente si se oye en las dos. La de las explosiones se dibuja siempre: es la guía.
      const v = principal ? Math.max(0.1, col.notas[m - 1]!) : Math.min(col.notas[m - 1]!, previa.notas[m - 1] ?? 0);
      if (v <= 0) continue;
      const color = principal ? ink : pura ? oro : naranja;
      // Mezclado con el fondo, y no transparente: donde un trazo pisa al anterior no queda un punto.
      const k = principal ? 0.6 + 0.4 * v : 0.22 + 0.78 * v;
      g.strokeStyle = `rgb(${color.map((x, i) => Math.round(fondo[i]! + (x - fondo[i]!) * k)).join()})`;
      g.lineWidth = r * ((principal ? 1.4 : 0.7) + 2.4 * v * v);
      g.beginPath();
      g.moveTo(x0, y((previa.giroHz * m) / 2));
      g.lineTo(x1, y((col.giroHz * m) / 2));
      g.stroke();
    }
  }

  private leerColores() {
    const e = getComputedStyle(this.caja);
    const g = this.plumaTira;
    /** El navegador convierte el color por nosotros: se pinta un punto y se lee. */
    const lee = (v: string): readonly number[] => {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = e.getPropertyValue(v);
      g.fillRect(0, 0, 1, 1);
      return [...g.getImageData(0, 0, 1, 1).data.subarray(0, 3)];
    };
    const c = { ink: lee('--hud-ink'), oro: lee('--accent'), naranja: lee('--piece-motor'), fondo: lee('--hud-bg') };
    // El velo va en el mismo naranja; lo que cambia es qué tan transparente.
    for (let j = 0; j < 2 * FILAS; j++) this.pixeles.data.set(c.naranja, j * 4);
    return c;
  }

  private escribir(de: number, a: number, rpm: number): void {
    const [p, q] = [(de + 1) / COLUMNAS, (a + 1) / COLUMNAS];
    this.caja.querySelector<HTMLElement>('.cs-ahora')!.style.left = `${q * 100}%`;
    MARCAS.forEach((x, i) => {
      if (x > p && x <= q) this.caja.querySelectorAll('.cs-vu')[i]!.textContent = `${fmt(Math.round(rpm / 50) * 50)}${i ? '' : ' rpm'}`;
    });
    if (LETRERO > p && LETRERO <= q) {
      const e = this.letrero();
      const alto = 1 - notaHz(rpm, this.golpes / 2) / this.tope;
      e.hidden = alto < 0.1 || rpm < 60;
      e.style.left = `${LETRERO * 100}%`;
      e.style.top = `${alto * 100}%`;
      e.textContent = `Explosiones: ${fmt(this.golpes / 2, this.golpes % 2)} por vuelta`;
    }
  }

  private repintar(): void {
    this.pluma.clearRect(0, 0, this.lienzo.width, this.lienzo.height);
    let de = -1;
    this.cols.forEach((c, i) => {
      if (!c) return;
      this.pintar(i, c.seguida ? de : i - 1);
      de = i;
    });
  }
}
