// Taller de motores (F21) · «Manejar»: lo que las manos hacen sin querer (secondary motion): los codos se van con la inercia y vuelven, aprietan el volante cuando el carro jala, respiran, y de rato en
// rato, en lo derecho, una mano afloja los dedos y vuelve a agarrar. Puro.
import { semilla } from './vista/texturas';

export interface Jala {
  /** Lo que jala el carro hacia la izquierda y hacia adelante, y lo que brinca hacia arriba, en g. */
  ladoG: number;
  ejeG: number;
  brincoG: number;
  /** Lo que va girado el volante, en radianes. */
  giro: number;
  /** De 0 a 1: el ajuste «Movimiento de la cabeza». */
  cuanto: number;
}
/** El codo cuelga del hombro: unas dos idas y vueltas por segundo, y se calma en una. */
const CODO = { radS: 2 * Math.PI * 2.1, calma: 0.5, metrosPorG: [0.02, 0.014, 0.016], tope: 0.045 } as const;
const RESPIRA = { porS: 0.24, metros: 0.0016 } as const;
/** Cada cuánto reacomoda una mano, y lo que tarda. */
const ACOMODA = { deS: 11, aS: 24, duraS: 0.75, abre: 0.34 } as const;

export class Pulso {
  /** Lo que se corre cada codo, en metros: a la izquierda, hacia arriba y hacia adelante. */
  readonly codo: [number, number, number][] = [[0, 0, 0], [0, 0, 0]];
  /** Con qué fuerza agarran, de 0 a 1; y lo que afloja los dedos cada mano. */
  aprieta = 0;
  readonly afloja: [number, number] = [0, 0];
  private readonly va: [number, number, number][] = [[0, 0, 0], [0, 0, 0]];
  private readonly azar = semilla(83);
  private t = 0;
  private falta = 9;
  private cual = 0;
  private acomoda = 0;

  avanzar(dt: number, q: Jala): void {
    if (dt <= 0) return;
    this.t += dt;
    // Con la pestaña trabada un cuadro puede durar mucho: el resorte va en pasos cortos.
    const n = Math.ceil(dt / 0.008);
    const h = dt / n;
    const aire = RESPIRA.metros * Math.sin(2 * Math.PI * RESPIRA.porS * this.t);
    const jala = [-q.ladoG, -q.brincoG, -q.ejeG];
    this.codo.forEach((c, i) => {
      for (let e = 0; e < 3; e++) {
        // Cada brazo pesa distinto: que no se muevan como uno solo.
        const w = CODO.radS * (i ? 1.07 : 0.96);
        const quiere = q.cuanto * (CODO.metrosPorG[e]! * jala[e]! + (e === 1 ? aire : 0));
        for (let k = 0; k < n; k++) {
          this.va[i]![e]! += (w * w * (quiere - c[e]!) - 2 * CODO.calma * w * this.va[i]![e]!) * h;
          c[e]! += this.va[i]![e]! * h;
        }
        if (Math.abs(c[e]!) > CODO.tope) {
          c[e] = Math.sign(c[e]!) * CODO.tope;
          this.va[i]![e] = 0;
        }
      }
    });
    const g = Math.hypot(q.ladoG, q.ejeG);
    const quiere = Math.min(1, Math.max(0, (g - 0.25) / 0.9));
    // Aprieta en cuanto lo jalan y suelta con calma.
    this.aprieta += (quiere - this.aprieta) * Math.min(1, dt * (quiere > this.aprieta ? 9 : 1.6));
    const tranquilo = Math.abs(q.giro) < 0.14 && g < 0.45;
    if (this.acomoda > 0) this.acomoda = Math.max(0, this.acomoda - dt / ACOMODA.duraS);
    else if (tranquilo && q.cuanto > 0 && (this.falta -= dt) <= 0) {
      this.acomoda = 1;
      this.cual = 1 - this.cual;
      this.falta = ACOMODA.deS + (ACOMODA.aS - ACOMODA.deS) * this.azar();
    }
    // Si a medio acomodarse hay que girar, agarra ya.
    if (!tranquilo) this.acomoda = Math.max(0, this.acomoda - dt * 5);
    this.afloja[this.cual] = ACOMODA.abre * Math.sin(Math.PI * this.acomoda) ** 2;
    this.afloja[1 - this.cual] = 0;
  }
}
