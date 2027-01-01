// Taller de motores (F21) · «Manejar»: dónde lleva las manos quien maneja. Agarradas giran con el volante; si se acaba el brazo, una suelta y vuelve a agarrar más allá mientras la otra sostiene
// (hand-over-hand), y al enderezar las dos regresan a su sitio. Puro: los ángulos son contra el carro, desde el costado de cada mano y hacia arriba.
const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Su sitio, un poco arriba del rayo: las tres menos cuarto. */
export const SITIO = 0.36;
/** Hasta dónde acompaña al volante sin soltar, para arriba y para abajo de su sitio; y dónde vuelve a agarrar si se le acabó por abajo o por arriba. Más allá de `resbala` el aro corre dentro del guante. */
const ALCANZA = { arriba: 1.65, abajo: 1.25, desdeArriba: -0.6, desdeAbajo: 0.85, resbala: 0.5 };
/** Lo que tarda una mano en el aire, en segundos. Con el volante casi derecho y quieto vuelven a su sitio. */
const AIRE_S = 0.2;
const DERECHO = { rad: 0.5, radS: 2 };

export interface Mano {
  /** Dónde está, y lo que se separó del aro: 0 agarrada, 1 en lo más alto del paso. */
  rad: number;
  suelta: number;
  /** A qué parte del aro se agarra: ahí la lleva el volante. */
  aro: number;
  /** Lo que lleva en el aire, de dónde salió y a dónde va; `casa`: de regreso a su sitio en el aro. */
  paso: { t: number; de: number; a: number; casa: boolean } | null;
}

export class Manos {
  /** La izquierda y la derecha. */
  readonly manos: readonly [Mano, Mano] = [Manos.una(), Manos.una()];
  private giro = 0;
  private static una(): Mano {
    return { rad: SITIO, suelta: 0, aro: SITIO, paso: null };
  }

  /** `giro`: lo que va girado el volante, en radianes, positivo a la izquierda. */
  avanzar(dt: number, giro: number): void {
    if (dt <= 0) return;
    const ritmo = (giro - this.giro) / dt;
    this.giro = giro;
    const calma = Math.abs(giro) < DERECHO.rad && Math.abs(ritmo) < DERECHO.radS;
    this.manos.forEach((m, i) => {
      // Girando a la izquierda baja la izquierda y sube la derecha.
      const gira = i ? -giro : giro;
      if (m.paso) {
        const p = m.paso;
        p.t = Math.min(1, p.t + dt / AIRE_S);
        const k = p.t * p.t * (3 - 2 * p.t);
        m.rad = p.de + ((p.casa ? SITIO - gira : p.a) - p.de) * k;
        m.suelta = Math.sin(Math.PI * p.t);
        if (p.t < 1) return;
        m.paso = null;
        m.suelta = 0;
        m.aro = m.rad + gira;
        return;
      }
      m.rad = m.aro - gira;
      const d = m.rad - SITIO;
      const otra = this.manos[1 - i]!;
      const pasada = d > ALCANZA.arriba ? ALCANZA.desdeArriba : d < -ALCANZA.abajo ? ALCANZA.desdeAbajo : null;
      const aCasa = calma && Math.abs(m.aro - SITIO) > 0.1;
      if (!otra.paso && (pasada !== null || aCasa)) m.paso = { t: 0, de: m.rad, a: SITIO + (pasada ?? 0), casa: pasada === null };
      const queda = limita(d, -ALCANZA.abajo - ALCANZA.resbala, ALCANZA.arriba + ALCANZA.resbala);
      if (queda !== d) {
        m.rad = SITIO + queda;
        m.aro = m.rad + gira;
        if (m.paso) m.paso.de = m.rad;
      }
    });
  }

  /** Si esa mano tiene la leva a la mano: agarrada y cerca de su sitio en el aro. */
  alcanzaLeva(i: 0 | 1): boolean {
    const m = this.manos[i];
    return !m.paso && Math.abs(m.aro - SITIO) < 0.3;
  }
}
