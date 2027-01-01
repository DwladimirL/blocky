// Taller de motores (F21) · «Manejar»: la cámara que va detrás del carro (chase camera). Va en metros de pista, no en el aire: así dobla con el camino y nunca se mete en la baranda ni en el cerro.
// Mira hacia donde el carro va, no hacia donde apunta: por eso un derrape se ve de lado. Puro.

export interface VaElCarro {
  sM: number;
  xM: number;
  /** A dónde apunta contra la pista, en radianes, y lo que se mueve de lado, en m/s: positivos a la izquierda. */
  desvia: number;
  ladoMs: number;
  /** Lo que avanza hacia donde apunta, en m/s: negativo, de reversa. */
  vMs: number;
  ejeG: number;
}
export interface SitioM {
  sM: number;
  xM: number;
  altoM: number;
}

const PERSIGUE = {
  /** Lo lejos que va del centro del carro, lo que se queda al acelerar y se acerca al frenar por cada g, y lo que gana a 250 km/h. */
  atrasM: 5.7, porG: 0.42, porRapidezM: 0.5,
  altoM: 1.72,
  /** Cuánto manda hacia dónde se mueve, y cuánto hacia dónde apunta. */
  rumbo: 0.72,
  /** Lo rápido que gira alrededor del carro, y lo que tarda en alejarse o acercarse. */
  giraRadS: 5.2, acercaS: 0.34,
  /** A dónde mira: por delante del carro y a la altura de sus vidrios. */
  miraM: 2.6, miraAltoM: 0.98,
  /** Lo que se queda de la baranda. */
  paredM: 0.55,
} as const;

const vuelta = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const limita = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

export class Persigue {
  /** El ángulo desde el que persigue, contra la pista: 0, derecho por detrás. */
  giro = 0;
  atrasM: number = PERSIGUE.atrasM;
  private va = 0;
  private topeM = 0;
  private nueva = true;

  saltar(): void {
    this.nueva = true;
  }

  /** `movimiento`: de 0 a 1, lo que se aleja y se acerca con los jalones. `paredM`: lo que hay del eje de la pista a la baranda. */
  avanzar(dt: number, k: VaElCarro, movimiento: number, paredM: number): { en: SitioM; mira: SitioM } {
    // Despacio o de reversa no hay hacia dónde va: se queda detrás de donde apunta.
    const anda = limita((k.vMs - 2) / 6, 0, 1);
    const quiere = vuelta(k.desvia + anda * PERSIGUE.rumbo * Math.atan2(k.ladoMs, Math.max(4, k.vMs)));
    const lejos = PERSIGUE.atrasM + PERSIGUE.porRapidezM * Math.min(1, Math.abs(k.vMs) / 70) + movimiento * PERSIGUE.porG * limita(k.ejeG, -1.4, 1.2);
    const tope = Math.max(0.5, paredM - PERSIGUE.paredM);
    if (this.nueva) {
      this.nueva = false;
      this.topeM = tope;
      [this.giro, this.va, this.atrasM] = [quiere, 0, lejos];
    } else if (dt > 0) {
      const n = Math.ceil(dt / 0.01);
      const h = dt / n;
      const w = PERSIGUE.giraRadS;
      // Amortiguado justo: llega sin pasarse, y por el lado corto.
      for (let i = 0; i < n; i++) {
        this.va += (w * w * vuelta(quiere - this.giro) - 2 * w * this.va) * h;
        this.giro = vuelta(this.giro + this.va * h);
      }
      this.atrasM += (lejos - this.atrasM) * (1 - Math.exp(-dt / PERSIGUE.acercaS));
    }
    // La baranda se acerca y se aleja por tramos: la cámara, no de golpe.
    this.topeM += (tope - this.topeM) * (1 - Math.exp(-Math.max(0, dt) / 0.12));
    const { giro, atrasM, topeM } = this;
    return {
      en: { sM: k.sM - atrasM * Math.cos(giro), xM: limita(k.xM - atrasM * Math.sin(giro), -topeM, topeM), altoM: PERSIGUE.altoM },
      mira: { sM: k.sM + PERSIGUE.miraM * Math.cos(giro), xM: k.xM + PERSIGUE.miraM * Math.sin(giro), altoM: PERSIGUE.miraAltoM },
    };
  }
}
