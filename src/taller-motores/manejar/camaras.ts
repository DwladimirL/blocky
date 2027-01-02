// Taller de motores (F21) · «Manejar»: quién filma la repetición. Unas cámaras esperan detrás de la baranda y siguen al carro con el lente (trackside pan and zoom); entre una y otra, las que viajan
// con él. Las de la orilla están donde también se oye: por eso el motor sube de tono al venir y baja al irse (Doppler). Puro.
import { orejaDe } from './oido';
import type { SitioM } from './persigue';
import type { Pista } from './pista';

export type Toma = 'orilla' | 'rueda' | 'trompa' | 'persigue' | 'costado';
export interface Encuadre {
  toma: Toma;
  en: SitioM;
  mira: SitioM;
  /** Lo que abarca el lente de arriba a abajo, en grados. */
  campo: number;
  /** ¿Acaba de cambiar de cámara? */
  corta: boolean;
}

/** Dónde va cada cámara que viaja con el carro y a dónde mira, en su marco: a la izquierda, hacia arriba y hacia adelante, en metros. */
const VIAJAN: Record<Exclude<Toma, 'orilla'>, { en: readonly [number, number, number]; mira: readonly [number, number, number]; campo: number }> = {
  rueda: { en: [2.3, 0.55, -3.4], mira: [0.55, 0.6, 0.6], campo: 46 },
  trompa: { en: [-1.5, 0.75, 6], mira: [0.1, 0.62, 0], campo: 40 },
  persigue: { en: [0.5, 1.15, -6.4], mira: [0, 0.85, 1.5], campo: 46 },
  costado: { en: [3.7, 0.8, 1.6], mira: [0, 0.62, -0.1], campo: 50 },
};
const TURNO = ['trompa', 'rueda', 'persigue', 'costado'] as const;
/** Desde cuántos metros antes y hasta cuántos después lo sigue la de la orilla; y lo que dura una toma de las que viajan. */
const ORILLA = { antesM: 75, despuesM: 48, altoM: 1.55, atrasM: 0.65, campo: [9, 46], cuerpoM: 2.9 } as const;
const DURA_S = { menos: 1.5, mas: 5.5 } as const;
const PARED_M = 0.45;
const limita = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

export class Realizador {
  private toma: Toma = 'persigue';
  private lleva = Infinity;
  private turno = 0;
  /** A dónde apunta quien filma: va una pizca atrás del carro. */
  private ojoS = 0;
  private ojoX = 0;
  private puesto: SitioM = { sM: 0, xM: 0, altoM: 0 };
  private readonly estorban: readonly number[];

  /** `estorbos`: lo que hay clavado junto a la baranda de la derecha, en metros de pista: ahí no se para nadie a filmar. */
  constructor(private readonly pista: Pista, estorbos: readonly { sM: number; xM: number }[] = []) {
    this.estorban = estorbos.filter((o) => o.xM < 0).map((o) => o.sM);
  }

  empieza(): void {
    this.lleva = Infinity;
    this.turno = 0;
  }

  /** La cámara de la orilla que toca por ahí: detrás de la baranda, o arriba si es puente o túnel, donde detrás no hay nada. */
  puestoDe(sM: number): SitioM {
    let s = orejaDe('orilla', { sM, xM: 0, altoM: 0 }).sM;
    for (const d of [0, 2, -2, 4, -4, 6, -6, 8, -8])
      if (this.estorban.every((e) => Math.abs(e - this.enVuelta(s + d)) > 1.6)) {
        s += d;
        break;
      }
    const pared = this.pista.paredM(s);
    const libre = pared > 6.5;
    return { sM: s, xM: -(libre ? pared + ORILLA.atrasM : pared - 0.35), altoM: libre ? ORILLA.altoM : 2.5 };
  }
  private enVuelta(s: number): number {
    const n = this.pista.largoM;
    return ((s % n) + n) % n;
  }

  /** ¿Se ve derecho, sin que el monte o los árboles de una curva tapen? */
  seVe(a: SitioM, sM: number, xM: number): boolean {
    const { pista } = this;
    const aire = (s: number, x: number) => {
      const p = pista.punto(s);
      return [p.x + Math.cos(p.rumbo) * x, p.z - Math.sin(p.rumbo) * x, p.rumbo] as const;
    };
    const [x0, z0] = aire(a.sM, a.xM);
    const [x1, z1] = aire(sM, xM);
    for (const u of [0.25, 0.5, 0.75]) {
      const s = a.sM + (sM - a.sM) * u;
      const [cx, cz, rumbo] = aire(s, 0);
      const lado = (x0 + (x1 - x0) * u - cx) * Math.cos(rumbo) - (z0 + (z1 - z0) * u - cz) * Math.sin(rumbo);
      if (Math.abs(lado) > Math.max(-a.xM, pista.paredM(s)) + 0.4) return false;
    }
    return true;
  }

  avanzar(dt: number, k: { sM: number; xM: number; desvia: number; vMs: number }): Encuadre {
    const { pista } = this;
    this.lleva += dt;
    const nueva = this.lleva === Infinity;
    const p = this.puestoDe(k.sM);
    const falta = p.sM - k.sM;
    const toca = Math.abs(k.vMs) > 4 && falta < ORILLA.antesM && falta > -ORILLA.despuesM && this.seVe(p, k.sM, k.xM);
    const antes = this.toma;
    if (this.toma === 'orilla' ? !toca : toca && (nueva || this.lleva > DURA_S.menos) && falta > 8) this.pasa(toca);
    else if (this.toma !== 'orilla' && (nueva || this.lleva > DURA_S.mas)) this.pasa(false);
    const corta = nueva || antes !== this.toma || this.lleva === 0;
    const t = corta ? 1 : 1 - Math.exp(-Math.max(0, dt) / 0.045);
    this.ojoS += (k.sM - this.ojoS) * t;
    this.ojoX += (k.xM - this.ojoX) * t;
    if (this.toma === 'orilla') {
      if (corta) this.puesto = p;
      const q = this.puesto;
      const lejos = Math.hypot(q.sM - k.sM, q.xM - k.xM, 1);
      return { toma: 'orilla', en: q, mira: { sM: this.ojoS, xM: this.ojoX, altoM: 0.72 }, campo: limita((2 * Math.atan(ORILLA.cuerpoM / lejos) * 180) / Math.PI, ...ORILLA.campo), corta };
    }
    const v = VIAJAN[this.toma];
    const [c, s] = [Math.cos(k.desvia), Math.sin(k.desvia)];
    const enPista = ([x, y, z]: readonly [number, number, number]): SitioM => {
      const S = k.sM + z * c - x * s;
      const tope = pista.paredM(S) - PARED_M;
      return { sM: S, xM: limita(k.xM + z * s + x * c, -tope, tope), altoM: y };
    };
    return { toma: this.toma, en: enPista(v.en), mira: enPista(v.mira), campo: v.campo, corta };
  }

  private pasa(aLaOrilla: boolean): void {
    this.lleva = 0;
    if (aLaOrilla) this.toma = 'orilla';
    else this.toma = TURNO[this.turno++ % TURNO.length]!;
  }
}
