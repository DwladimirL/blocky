// Taller de motores (F21) · «Manejar»: lo que se oye de la velocidad, aparte del viento parejo: el soplo de cada poste, letrero y arco al pasar junto a él (pass-by whoosh), la grava que pega por
// debajo al salirse, y el golpe de presión en los oídos al entrar a un túnel (pressure pop). Afinado por espectro, no a oído. Puro.
import { Estado, paraEstado } from '../filtros';
import { Ruido } from './adentro';
import type { ClaseOrilla, EnLaOrilla, Franja } from './orilla';

/** Una cosa que está por pasar junto al carro. */
export interface PorPasar {
  /** De qué lado: 1 a la izquierda, −1 a la derecha y 0 por arriba. */
  lado: number;
  /** Qué tan fuerte sopla, de 0 a 1, sin contar la velocidad. */
  fuerza: number;
  /** En cuántos segundos queda justo al lado, y lo que tarda en pasar: más lejos o más despacio, más largo. */
  enS: number;
  duraS: number;
  /** La nota del soplo, en Hz: una cosa ancha suena más grave. */
  hz: number;
}

/** Cuánto sopla cada cosa pegada al carro, y en qué nota. */
const SOPLA: Record<ClaseOrilla, { fuerza: number; hz: number }> = { poste: { fuerza: 0.5, hz: 1250 }, letrero: { fuerza: 0.85, hz: 760 }, consejo: { fuerza: 0.85, hz: 700 }, flecha: { fuerza: 0.72, hz: 880 }, arco: { fuerza: 1, hz: 360 } };
/** Con cuántos segundos de anticipación se avisa: el soplo empieza antes de que la cosa llegue al lado. */
const AVISA_S = 0.28;
/** Por dónde pasa un arco, en metros sobre la cabeza. */
const ARCO_M = 3.4;
/** Debajo de esto, en m/s, nada sopla al pasar. */
const DESDE_MS = 7;

/** Las cosas que quedan entre dos metros de recorrido, aunque en medio se cierre la vuelta. Vienen en orden de pista; `f` recibe cada una y los metros recorridos donde está. */
function cruza<T extends { sM: number }>(cosas: readonly T[], largoM: number, de: number, hasta: number, f: (c: T, enM: number) => void): void {
  const vuelta = Math.floor(de / largoM) * largoM;
  for (const d of [vuelta, vuelta + largoM]) {
    if (d > hasta) break;
    // La primera que no queda atrás.
    let [a, b] = [0, cosas.length];
    while (a < b) {
      const m = (a + b) >> 1;
      if (cosas[m]!.sM < de - d) a = m + 1;
      else b = m;
    }
    for (; a < cosas.length && cosas[a]!.sM + d < hasta; a++) f(cosas[a]!, cosas[a]!.sM + d);
  }
}

/** Con cuánto se avisa de una franja, y a cuántos metros del centro van las ruedas de adelante. */
const PISA = { avisaS: 0.1, ejeM: 1.38 } as const;
/** Va mirando qué franja pintada sigue: dice en cuántos segundos la pisan las ruedas de adelante, una sola vez por cada una. */
export class PisaFranjas {
  private va = NaN;
  constructor(private readonly cosas: readonly Franja[], private readonly largoM: number) {}
  mira(sM: number, velMs: number): number[] {
    const aqui = sM + PISA.ejeM;
    const hasta = aqui + velMs * PISA.avisaS;
    if (!(this.va <= hasta + 1) || hasta - this.va > 40) this.va = hasta;
    if (velMs < 2 || hasta <= this.va) return [];
    const l: number[] = [];
    cruza(this.cosas, this.largoM, this.va, hasta, (_, en) => l.push(Math.max(0, (en - aqui) / velMs)));
    this.va = hasta;
    return l;
  }
}

/** Va mirando qué cosa de la orilla sigue y avisa de cada una, una sola vez. Trabaja fuera del sonido. */
export class Vecindad {
  private va = NaN;
  constructor(private readonly cosas: readonly EnLaOrilla[], private readonly largoM: number) {}

  /** `sM`: metros recorridos, que siguen creciendo vuelta tras vuelta. */
  mira(sM: number, xM: number, velMs: number): PorPasar[] {
    const hasta = sM + velMs * AVISA_S;
    // De reversa, parado o puesto en otro sitio: lo que quedó en medio no pasó a su lado.
    if (!(this.va <= hasta + 1) || hasta - this.va > 40) this.va = hasta;
    if (velMs < DESDE_MS || hasta <= this.va) return [];
    const l: PorPasar[] = [];
    cruza(this.cosas, this.largoM, this.va, hasta, (c, en) => {
      const lejos = c.clase === 'arco' ? ARCO_M : Math.max(1, Math.abs(c.xM - xM));
      const { fuerza, hz } = SOPLA[c.clase];
      l.push({ lado: c.clase === 'arco' ? 0 : Math.sign(c.xM - xM), fuerza: fuerza * Math.min(1, 2.6 / lejos), enS: (en - sM) / velMs, duraS: Math.min(0.3, Math.max(0.05, (1.5 * lejos) / velMs)), hz });
    });
    this.va = hasta;
    return l;
  }
}

const NIVEL = { pasa: 0.75, grava: 0.085, panza: 0.14, presion: 0.5 };
/** Cuánto llega al oído del otro lado. */
const OTRO = 0.34;

class Soplo {
  t = 1;
  hasta = 0;
  private f = 0;
  private readonly e = new Estado();
  private p: PorPasar = { lado: 0, fuerza: 0, enS: 0, duraS: 0.1, hz: 800 };
  constructor(private readonly fs: number) {}
  empieza(p: PorPasar): void {
    this.p = p;
    this.t = -p.enS;
    this.hasta = p.duraS;
    this.f = 0;
  }
  paso(ruido: number, v: number, sale: Float64Array): void {
    const { p, e, fs } = this;
    this.t += 1 / fs;
    const x = this.t / p.duraS;
    if (x < -1 || x > 1) return;
    // Al venir suena un poco más agudo y al irse más grave: se corrige cada tanto, que no hace falta en cada muestra.
    if (this.f-- <= 0) {
      this.f = 16;
      this.k = paraEstado(p.hz * (1 - 0.3 * x) * (0.7 + 0.45 * v), fs);
    }
    e.paso(ruido, this.k, 0.75);
    const y = NIVEL.pasa * p.fuerza * (1 - x * x) ** 2 * e.banda;
    // Viene de adelante y se va hacia atrás: el lado se abre justo al pasar.
    const abre = p.lado * (1 - 0.55 * x * x);
    sale[0]! += y * (abre >= 0 ? 1 : 1 + (1 - OTRO) * abre);
    sale[1]! += y * (abre <= 0 ? 1 : 1 - (1 - OTRO) * abre);
  }
  private k = 0;
}

/** Una piedrita contra la lámina: una nota corta que se apaga. */
class Piedra {
  vive = 0;
  private a = 0;
  private b = 0;
  private y1 = 0;
  private y2 = 0;
  i = 1;
  d = 1;
  pega(fs: number, hz: number, duraS: number, fuerza: number, lado: number): void {
    const w = (2 * Math.PI * hz) / fs;
    const r = 10 ** (-3 / (duraS * fs));
    this.a = 2 * r * Math.cos(w);
    this.b = r * r;
    this.y1 = fuerza * Math.sin(w);
    this.y2 = 0;
    this.vive = Math.round(duraS * fs);
    this.i = 1 - 0.6 * Math.max(0, -lado);
    this.d = 1 - 0.6 * Math.max(0, lado);
  }
  paso(): number {
    const y = this.a * this.y1 - this.b * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    this.vive--;
    return y;
  }
}

/** Cuántas piedras por segundo saltan a esta velocidad, en m/s; y cuánto tardan en soltarse las que se quedaron en la goma al volver al asfalto. */
const PIEDRAS = { porS: 19, conMs: 20, sueltaS: 1.1 } as const;
/** El golpe de presión: lo que dura, su nota, cuánto lleva del triple de ella, que es lo que alcanza a dar una bocina chica, y cuánto tardan en destaparse los oídos. */
const PRESION = { hz: 31, duraS: 0.06, tres: 0.55, tapaS: 0.5 } as const;

export class VozPasa {
  /** Lo que sopla afuera, que todavía cruza los vidrios. */
  readonly afuera = new Float64Array(2);
  /** Lo que pega en la lámina. */
  readonly grava = new Float64Array(2);
  /** El golpe en los oídos, y cuánto los tapa, de 0 a 1. */
  presion = 0;
  tapa = 0;
  private readonly soplos: readonly Soplo[];
  private readonly piedras = Array.from({ length: 5 }, () => new Piedra());
  private readonly r = new Ruido(60493);
  private readonly azar = new Ruido(21701);
  private v = 0;
  private ritmo = 0;
  private metaRitmo = 0;
  private lado = 0;
  private ola = 1;
  private olaFuerza = 0;
  private claro = 0;
  private readonly lp = new Float64Array(2);

  constructor(private readonly fs: number) {
    this.soplos = Array.from({ length: 6 }, () => new Soplo(fs));
    this.claro = 1 - Math.exp((-2 * Math.PI * 900) / fs);
  }

  /** `tierra`: ¿van ruedas fuera del asfalto?, y de qué lado (1 el izquierdo). */
  fijar(velMs: number, tierra: boolean, lado: number, pasan: readonly PorPasar[]): void {
    this.v = Math.min(1.25, Math.abs(velMs) / 50);
    this.metaRitmo = tierra ? PIEDRAS.porS * Math.min(1, Math.abs(velMs) / PIEDRAS.conMs) : 0;
    if (tierra) this.ritmo = Math.max(this.ritmo, 0.6 * this.metaRitmo);
    this.lado = lado;
    for (const p of pasan) {
      // El que ya terminó; si todos suenan, el que va más adelantado.
      const libre = this.soplos.find((s) => s.t > s.hasta) ?? this.soplos.reduce((a, b) => (b.t / b.hasta > a.t / a.hasta ? b : a));
      libre.empieza(p);
    }
  }

  /** ¿Hay algo que oír? Se pregunta una vez por bloque: casi siempre no hay nada, y callado no cuesta. */
  get suena(): boolean {
    return this.ola < 1 || this.tapa > 1e-3 || this.metaRitmo > 0 || this.ritmo > 0.15 || this.soplos.some((s) => s.t <= s.hasta) || this.piedras.some((p) => p.vive > 0);
  }

  /** Cruza la boca de un túnel a esta velocidad: al entrar, el aire empujado vuelve de golpe; al salir, se suelta. */
  boca(velMs: number, entra: boolean): void {
    const f = Math.min(1.15, (Math.abs(velMs) / 50) ** 1.7);
    if (f < 0.04) return;
    this.ola = 0;
    this.olaFuerza = entra ? f : -0.55 * f;
    if (entra) this.tapa = Math.max(this.tapa, 0.75 * Math.min(1, f));
  }

  paso(): void {
    const { fs, afuera, grava, piedras } = this;
    afuera[0] = afuera[1] = grava[0] = grava[1] = 0;
    const ruido = this.r.da();
    const fuerza = this.v ** 1.6;
    for (const s of this.soplos) if (s.t <= s.hasta) s.paso(ruido * fuerza, this.v, afuera);
    this.ritmo += (this.metaRitmo - this.ritmo) * ((this.metaRitmo > this.ritmo ? 6 : 1 / PIEDRAS.sueltaS) / fs);
    if (this.ritmo > 0.15 && Math.abs(this.azar.da()) < this.ritmo / fs) {
      const libre = piedras.find((p) => p.vive <= 0);
      if (libre) {
        const [a, b, c] = [Math.abs(this.azar.da()), Math.abs(this.azar.da()), this.azar.da()];
        // Casi todas son chicas; una de cada seis es de las que retumban en la panza.
        if (a < 0.17) libre.pega(fs, 190 + 260 * b, 0.07, (NIVEL.panza * (0.5 + 0.5 * b) * fs) / 48000, 0.5 * c + 0.5 * this.lado);
        else libre.pega(fs, 1500 + 3900 * b * b, 0.012 + 0.02 * a, NIVEL.grava * (0.15 + 0.85 * a * a), 0.6 * c + 0.4 * this.lado);
      }
    }
    for (const p of piedras)
      if (p.vive > 0) {
        const y = p.paso();
        grava[0]! += y * p.i;
        grava[1]! += y * p.d;
      }
    this.presion = 0;
    if (this.ola < 1) {
      const t = this.ola * PRESION.duraS;
      this.presion = NIVEL.presion * this.olaFuerza * Math.sin(Math.PI * this.ola) ** 2 * (Math.sin(2 * Math.PI * PRESION.hz * t) + PRESION.tres * Math.sin(6 * Math.PI * PRESION.hz * t));
      this.ola += 1 / (PRESION.duraS * fs);
    }
    if (this.tapa > 1e-3) this.tapa *= 1 - 3 / (PRESION.tapaS * fs);
  }

  /** Los oídos tapados: los agudos se van y vuelven solos. */
  tapados(x: number, i: 0 | 1): number {
    this.lp[i]! += (x - this.lp[i]!) * this.claro;
    return this.tapa > 1e-3 ? x + (this.lp[i]! - x) * this.tapa : x;
  }
}
