// Nodo `rieles` (D-76, F8 tanda 4, BL-T8-ENGANCHE): el enganche entre dos creaciones sobre la vía, como unión propia de la prueba (no es una `Union` del grafo).
// Un resorte-amortiguador corto entre los extremos de las dos creaciones: transmite tracción y empuje; pasado `fuerzaMaxN` se suelta (no se rompe: D-17) con el aviso
// `enganche-suelto`, y vuelve a engancharse al tocarse (a `DISTANCIA_ENGANCHE_M` o menos), como el enganche automático de una maqueta. Suelto o sin enganchar, los
// topes siguen: si los extremos se enciman, se empujan (las creaciones no chocan entre sí en la física, así que sin topes pasarían una a través de la otra).
// Puro (sin Rapier): la física (`src/fisica/simulacion.ts`) le pasa la separación y su ritmo en cada paso y aplica la fuerza que devuelve.
import type { EngancheCreaciones, EstadoEnganche } from '../contratos/rieles';
import { DISTANCIA_ENGANCHE_M } from '../contratos/rieles';

/** Frecuencia del resorte del enganche, en Hz (con la masa reducida de los dos cuerpos): la misma que la pestaña de la guía; firme y estable con el paso de 1/60 s. */
export const FRECUENCIA_ENGANCHE_HZ = 4;
/** Amortiguamiento del enganche, fracción del crítico: sin rebote entre vagones. */
export const AMORTIGUAMIENTO_ENGANCHE = 1;
/** Desde esta fracción de lo que aguanta, el enganche está cerca de su límite (`--diag-cerca` en la pantalla, `TrenEnVia.md`); desde 1, se suelta. */
export const FRACCION_CERCA_ENGANCHE = 0.8;

/** Lo que el enganche necesita de la física en un paso. */
export interface LecturaEnganche {
  /** Separación firmada entre los dos extremos, en m: positiva si hay hueco, negativa si quedaron encimados. */
  separacionM: number;
  /** Ritmo al que crece la separación, en m/s. */
  ritmoMs: number;
  /** Masas de los dos cuerpos que une, en kg. */
  masaAKg: number;
  masaBKg: number;
  dt: number;
}

/** Lo que devuelve un paso: la fuerza a lo largo del enganche (positiva tira de los dos hacia el otro, negativa los separa), en N, y si se soltó en este paso. */
export interface PasoEnganche {
  fuerzaN: number;
  /** Sin enganchar: la fuerza de los topes (≤ 0, separa), en N; 0 si no se enciman. Se aplica como la del enganche pero no se publica como suya. */
  topeN?: number;
  seSolto: boolean;
  seEngancho: boolean;
}

/** El resorte-amortiguador del enganche, en N, con la masa reducida de los dos cuerpos: k·(s − s₀) + c·ṡ. */
export function fuerzaResorteEngancheN(estiramientoM: number, ritmoMs: number, masaAKg: number, masaBKg: number): number {
  const mA = Math.max(masaAKg, 1);
  const mB = Math.max(masaBKg, 1);
  const m = (mA * mB) / (mA + mB);
  const w = 2 * Math.PI * FRECUENCIA_ENGANCHE_HZ;
  return m * w * w * estiramientoM + 2 * AMORTIGUAMIENTO_ENGANCHE * m * w * ritmoMs;
}

/** Un enganche durante la prueba: su estado, su largo de reposo y lo que transmite. Vive en la física de la prueba, nunca en el grafo (D-11). */
export class EnganchePrueba {
  estado: EstadoEnganche['estado'] = 'esperando';
  fuerzaN = 0;
  separacionM = Infinity;
  /** La fuerza que lo soltó la última vez, en N (con signo: positiva tiraba); null si nunca se soltó. Para el aviso con su cifra. */
  fuerzaAlSoltarN: number | null = null;
  /** Largo de reposo del resorte, en m: la separación a la que quedó al engancharse (entre 0 y `DISTANCIA_ENGANCHE_M`). */
  private reposoM = 0;
  /** Después de soltarse: si ya se alejó más que la distancia de enganche (entonces se engancha al volver a tocarse; así no se engancha y se suelta en cada paso). */
  private armado = false;

  constructor(readonly def: EngancheCreaciones) {}

  get id(): string {
    return this.def.id;
  }

  /** Un paso: engancha si se tocan, calcula la fuerza si está enganchado y lo suelta si pasa `fuerzaMaxN`. */
  paso(l: LecturaEnganche): PasoEnganche {
    this.separacionM = l.separacionM;
    let seEngancho = false;
    if (this.estado !== 'enganchado') {
      if (l.separacionM > DISTANCIA_ENGANCHE_M) this.armado = true;
      const seTocan = l.separacionM <= DISTANCIA_ENGANCHE_M;
      if (seTocan && (this.estado === 'esperando' || this.armado)) {
        this.estado = 'enganchado';
        this.reposoM = Math.min(DISTANCIA_ENGANCHE_M, Math.max(0, l.separacionM));
        seEngancho = true;
      } else {
        // Sin enganchar, solo los topes: empujan si los extremos se enciman, nunca tiran. No es la fuerza del enganche (que queda en 0).
        this.fuerzaN = 0;
        const tope = l.separacionM < 0 ? Math.min(0, fuerzaResorteEngancheN(l.separacionM, l.ritmoMs, l.masaAKg, l.masaBKg)) : 0;
        return { fuerzaN: 0, topeN: tope, seSolto: false, seEngancho: false };
      }
    }
    const f = fuerzaResorteEngancheN(l.separacionM - this.reposoM, l.ritmoMs, l.masaAKg, l.masaBKg);
    if (Math.abs(f) > this.def.fuerzaMaxN) {
      this.estado = 'suelto';
      this.fuerzaAlSoltarN = f;
      this.armado = false;
      this.fuerzaN = 0;
      return { fuerzaN: 0, seSolto: true, seEngancho };
    }
    this.fuerzaN = f;
    return { fuerzaN: f, seSolto: false, seEngancho };
  }

  /** Vuelve al estado del principio (al reiniciar la prueba). */
  reiniciar(): void {
    this.estado = 'esperando';
    this.fuerzaN = 0;
    this.separacionM = Infinity;
    this.reposoM = 0;
    this.armado = false;
    this.fuerzaAlSoltarN = null;
  }

  /** Para `Telemetria.enganches`. */
  leer(): EstadoEnganche {
    return {
      id: this.def.id,
      estado: this.estado,
      fuerzaN: this.fuerzaN,
      fuerzaMaxN: this.def.fuerzaMaxN,
      separacionM: Number.isFinite(this.separacionM) ? this.separacionM : 0,
    };
  }
}

/** Cuánto de lo que aguanta usa un enganche en este paso (0 a 1, más si se soltó en él): |fuerza| ÷ `fuerzaMaxN`. */
export function usoEnganche(e: Pick<EstadoEnganche, 'fuerzaN' | 'fuerzaMaxN'>): number {
  return e.fuerzaMaxN > 0 ? Math.abs(e.fuerzaN) / e.fuerzaMaxN : 0;
}
