// Taller de motores (F21) · «Manejar»: el eco de un lugar. Puro.
import { Linea } from '../filtros';

/** Lo que miden las ocho vueltas del eco, en milisegundos: sin divisores comunes, para que no canten una nota. */
const VUELTAS_MS = [29.7, 37.1, 41.3, 45.7, 53.9, 61.1, 71.7, 83.3];
const NADA = 1e-5;
const porTramo = (hz: number, fs: number): number => 1 - Math.exp((-2 * Math.PI * hz) / fs);

/** El eco: ocho vueltas de largos distintos que se cruzan entre sí (feedback delay network). */
export class SalaEco {
  private readonly l: Linea[];
  private readonly d: number[];
  private readonly g = new Float64Array(8);
  private readonly lp = new Float64Array(8);
  private readonly y = new Float64Array(8);
  private claro = 0.4;
  private parejo = 1;
  private vivo = 0;
  izq = 0;
  der = 0;
  constructor(private readonly fs: number) {
    this.d = VUELTAS_MS.map((ms) => Math.round((ms / 1000) * fs));
    const n = 2 ** Math.ceil(Math.log2(this.d.at(-1)! + 2));
    this.l = this.d.map(() => new Linea(n));
  }
  fijar(segundos: number, brilloHz: number): void {
    const t = Math.max(0.2, segundos);
    let suma = 0;
    for (let i = 0; i < 8; i++) {
      this.g[i] = 10 ** ((-3 * this.d[i]!) / this.fs / t);
      suma += 1 - this.g[i]! ** 2;
    }
    this.claro = porTramo(brilloHz, this.fs);
    // Un eco más largo junta más sonido: se divide por eso para que su fuerza sea la que se pidió.
    this.parejo = Math.sqrt(suma / 8);
  }
  paso(x: number, y: number): void {
    this.izq = this.der = 0;
    if (Math.abs(x) + Math.abs(y) > NADA) this.vivo = this.fs * 6;
    else if (this.vivo <= 0) return;
    this.vivo--;
    const s = this.y;
    let suma = 0;
    for (let i = 0; i < 8; i++) {
      this.lp[i]! += (this.l[i]!.lee(this.d[i]!) - this.lp[i]!) * this.claro;
      s[i] = this.lp[i]! * this.g[i]!;
      suma += s[i]!;
    }
    suma *= 0.25;
    for (let i = 0; i < 8; i++) this.l[i]!.mete(s[i]! - suma + (i & 1 ? x : y) * (i & 2 ? -1 : 1) * this.parejo);
    this.izq = (s[0]! - s[2]! + s[4]! - s[6]!) * 0.5;
    this.der = (s[1]! - s[3]! + s[5]! - s[7]!) * 0.5;
  }
}
