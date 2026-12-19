// Nodo `dano-choques` (F13, D-111, D-116, D-118): qué hace cada golpe de la prueba. Puro: no toca Rapier, la escena ni el grafo (D-11).
// La física (BL-T13-CIERRE-B) le pasa en cada paso las fuerzas de contacto de cada pieza, tal como las da Rapier (`TempContactForceEvent.totalForceMagnitude`,
// un evento por par de colliders: con un collider por pieza, es la fuerza sobre esa pieza). Este módulo decide nada · abolla · suelta, dice qué uniones cortar
// en la copia y qué piezas quedan colgando de cada corte (para partir el cuerpo con la misma velocidad), y al final devuelve `DanoDePrueba`.
//
// Golpe y carga: la fuerza de un golpe es lo que pasa por encima de la carga de base de la pieza (lo que venía aguantando en los pasos de antes, suavizado
// en `TAU_CARGA_S`). Así el peso apoyado, empujar una pared con el motor o la carga en marcha nunca cortan (D-111 enmienda D-35 solo para golpes); el par del
// motor no es una fuerza de contacto y no entra.
//
// Qué unión carga un golpe: la pieza más pesada del vehículo es el núcleo (el chasis). Un golpe en otra pieza pasa a él por las uniones de esa pieza que
// llevan al núcleo; trabajan en paralelo, así que el golpe se compara con la suma de sus capacidades, y si la pasa se cortan todas y la pieza se suelta con
// todo lo que cuelga de ella. Un golpe en el núcleo, o en una pieza que ya se soltó, solo abolla.
import type { TipoUnion } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { DanoDePrueba, EstadoDanoPieza, EventoGolpe, LineaResumenDano, ResumenDano } from '../contratos/dano';
import { consecuenciaGolpe, UMBRAL_ABOLLADURA_FRACCION } from '../contratos/dano';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { CapacidadUnionDetalle } from '../catalogo/capacidad-union';
import { capacidadesDeUniones, FACTOR_UNION, materialDePieza } from '../catalogo/capacidad-union';
import { material, seccionDePieza } from '../catalogo/materiales';
import type { BuscarDef } from '../vehiculo/geometria';
import { escalaDe, masaKg } from '../vehiculo/geometria';

/** Constante de tiempo de la carga de base, en s: lo que una pieza aguanta de forma sostenida (peso, empuje) no cuenta como golpe. */
export const TAU_CARGA_S = 0.5;

/** Las uniones que sostienen una pieza contra otra (las que cuentan para saber qué cuelga de qué). Los acoples no sostienen. */
const SOSTIENEN: ReadonlySet<TipoUnion> = new Set<TipoUnion>(['fija', 'bisagra', 'corredera', 'rotula']);

/** Un contacto de un paso sobre una pieza: lo que da un evento de fuerza de contacto de Rapier para el collider de esa pieza. */
export interface ContactoPieza {
  pieza: Uid;
  /** `totalForceMagnitude` del par de colliders, en N. */
  fuerzaN: number;
  /** Dónde pegó, en m en el marco del mundo (por ejemplo, el punto del contacto más fuerte). */
  punto: Vec3;
}

/** Una unión o un grupo de uniones en paralelo que se cortó en un paso, y todo lo que queda colgando de ella (para partir el cuerpo en la copia). */
export interface CorteUniones {
  /** La pieza golpeada. */
  pieza: Uid;
  /** Las uniones que se cortan (las de la pieza que llevaban al núcleo). */
  uniones: Uid[];
  /** Todas las piezas que dejan de estar unidas al núcleo con este corte, la golpeada incluida. Siguen con la velocidad que tenían. */
  cuelga: Uid[];
  fuerzaN: number;
  capacidadN: number;
}

/** Lo que pasó en un paso: los golpes que abollaron o soltaron algo, y los cortes que la física aplica a la copia. */
export interface PasoDano {
  golpes: EventoGolpe[];
  cortes: CorteUniones[];
}

export interface OpcionesDano {
  /** Capacidades ya calculadas (por ejemplo, en una prueba de unidades). Si falta, se calculan del grafo con `capacidadesDeUniones`. */
  capacidades?: ReadonlyMap<Uid, Pick<CapacidadUnionDetalle, 'union' | 'capacidadN'> & Partial<CapacidadUnionDetalle>>;
  /** Masa de cada pieza, en kg (para elegir el núcleo). Si falta, `masaKg` del catálogo. */
  masaPiezaKg?: (uid: Uid) => number;
}

/** Junta los contactos de un paso por pieza: suma las fuerzas y promedia el punto pesado por la fuerza. Pura. */
export function juntarContactos(contactos: readonly ContactoPieza[]): Map<Uid, { fuerzaN: number; punto: Vec3 }> {
  const r = new Map<Uid, { fuerzaN: number; punto: Vec3 }>();
  for (const c of contactos) {
    if (!(c.fuerzaN > 0) || !Number.isFinite(c.fuerzaN)) continue;
    const a = r.get(c.pieza);
    if (!a) {
      r.set(c.pieza, { fuerzaN: c.fuerzaN, punto: [...c.punto] as Vec3 });
      continue;
    }
    const t = a.fuerzaN + c.fuerzaN;
    a.punto = [0, 1, 2].map((i) => (a.punto[i]! * a.fuerzaN + c.punto[i]! * c.fuerzaN) / t) as Vec3;
    a.fuerzaN = t;
  }
  return r;
}

/** Cuánto abolla un golpe de 0 a 1: 0 en el umbral de abolladura, 1 en la capacidad (o por encima). Pura. */
export function fraccionAbolladura(fuerzaN: number, umbralAbolladuraN: number, umbralCorteN: number): number {
  if (fuerzaN < umbralAbolladuraN) return 0;
  const tramo = umbralCorteN - umbralAbolladuraN;
  if (!(tramo > 0)) return 1;
  // Un golpe justo en el umbral ya deja una marca: de 0,05 a 1.
  return Math.min(1, 0.05 + 0.95 * ((fuerzaN - umbralAbolladuraN) / tramo));
}

/** Suma de dos abolladuras de golpes distintos: crece con cada golpe sin pasar de 1 (1 − (1 − a)(1 − b)). Pura. */
export function sumarAbolladura(a: number, b: number): number {
  return Math.min(1, 1 - (1 - a) * (1 - b));
}

/** Piezas alcanzables desde `inicio` por uniones que sostienen y no están cortadas, sin pasar por `sin`. Pura. */
function alcanzables(inicio: Uid, vecinos: ReadonlyMap<Uid, { union: Uid; otra: Uid }[]>, rotas: ReadonlySet<Uid>, sin?: Uid): Set<Uid> {
  const vistas = new Set<Uid>([inicio]);
  const pila = [inicio];
  while (pila.length) {
    const p = pila.pop()!;
    for (const v of vecinos.get(p) ?? []) {
      if (rotas.has(v.union) || v.otra === sin || vistas.has(v.otra)) continue;
      vistas.add(v.otra);
      pila.push(v.otra);
    }
  }
  return vistas;
}

const fmtN = (n: number): string => {
  const s = String(Math.round(n));
  return s.length <= 4 ? s : s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

/**
 * El daño de una prueba: se crea con la copia del grafo al empezar y recibe los contactos de cada paso. No escribe el grafo: lleva aparte las uniones
 * cortadas y la abolladura de cada pieza.
 */
export class DanoEnPrueba {
  private readonly capacidades: Map<Uid, { capacidadN: number | null }>;
  private readonly vecinos = new Map<Uid, { union: Uid; otra: Uid }[]>();
  private readonly orden: Uid[];
  readonly nucleo: Uid | null;
  private readonly rotas = new Set<Uid>();
  private readonly estados = new Map<Uid, EstadoDanoPieza>();
  private readonly cargaBase = new Map<Uid, number>();
  private readonly capacidadPropia = new Map<Uid, number | null>();
  private readonly lineas: LineaResumenDano[] = [];
  private tiempoS = 0;

  constructor(
    private readonly grafo: Readonly<GrafoVehiculo>,
    private readonly buscar: BuscarDef,
    opciones: OpcionesDano = {},
  ) {
    const caps = opciones.capacidades ?? capacidadesDeUniones(grafo, buscar);
    this.capacidades = new Map([...caps].map(([k, c]) => [k, { capacidadN: c.capacidadN }]));
    this.orden = grafo.piezas.map((p) => p.uid);
    for (const uid of this.orden) this.vecinos.set(uid, []);
    for (const u of grafo.uniones) {
      // Una unión que ya llegó rota (de una prueba anterior, D-121) no sostiene nada.
      if (u.rota === true) this.rotas.add(u.uid);
      if (!SOSTIENEN.has(u.tipo) || u.a.pieza === u.b.pieza) continue;
      this.vecinos.get(u.a.pieza)?.push({ union: u.uid, otra: u.b.pieza });
      this.vecinos.get(u.b.pieza)?.push({ union: u.uid, otra: u.a.pieza });
    }
    const masa = opciones.masaPiezaKg ?? ((uid: Uid) => {
      const p = grafo.piezas.find((x) => x.uid === uid);
      const d = p && buscar(p.tipo);
      return p && d ? masaKg(d, p) : 0;
    });
    let nucleo: Uid | null = null;
    let mayor = -Infinity;
    for (const uid of this.orden) {
      const m = masa(uid);
      if (m > mayor) {
        mayor = m;
        nucleo = uid;
      }
    }
    this.nucleo = nucleo;
  }

  /** Lo que aguanta una unión, en N, o null si no se corta por golpes. */
  capacidad(union: Uid): number | null {
    return this.capacidades.get(union)?.capacidadN ?? null;
  }

  /** ¿Se cortó ya esta unión? */
  estaRota(union: Uid): boolean {
    return this.rotas.has(union);
  }

  /** Las uniones que llevan de la pieza al núcleo (las que cargan un golpe en ella), o [] si es el núcleo o ya no está unida a él. */
  unionesHaciaNucleo(pieza: Uid): Uid[] {
    if (this.nucleo === null || pieza === this.nucleo) return [];
    // Lo que queda unido al núcleo sin pasar por la pieza.
    const lado = alcanzables(this.nucleo, this.vecinos, this.rotas, pieza);
    if (!alcanzables(pieza, this.vecinos, this.rotas).has(this.nucleo)) return [];
    return (this.vecinos.get(pieza) ?? []).filter((v) => !this.rotas.has(v.union) && lado.has(v.otra)).map((v) => v.union);
  }

  /** Todo lo que no está unido al núcleo por uniones sin cortar, en el orden del grafo. */
  sueltas(): Uid[] {
    if (this.nucleo === null) return [];
    const unidas = alcanzables(this.nucleo, this.vecinos, this.rotas);
    return this.orden.filter((uid) => !unidas.has(uid));
  }

  /** Lo que aguanta la propia pieza (su sección con su material, con el factor de una unión fija): umbral para abollar el núcleo o una pieza suelta. */
  private capacidadDePieza(uid: Uid): number | null {
    if (this.capacidadPropia.has(uid)) return this.capacidadPropia.get(uid)!;
    const p = this.grafo.piezas.find((x) => x.uid === uid);
    const d = p && this.buscar(p.tipo);
    const m = p && d ? materialDePieza(p, d) : undefined;
    let c: number | null = null;
    if (p && d && m) {
      const s = seccionDePieza(d, escalaDe(p));
      const area = s.forma === 'redonda' ? (Math.PI * s.diametroM ** 2) / 4 : s.anchoM * s.altoM;
      c = area > 0 ? area * material(m)!.resistenciaMPa * 1e6 * FACTOR_UNION.fija! : null;
    }
    this.capacidadPropia.set(uid, c);
    return c;
  }

  /** Umbrales del golpe sobre una pieza: la unión que se nombra (la más débil de las que llevan al núcleo), todas las que cortaría y la capacidad. */
  private umbrales(pieza: Uid): { union: Uid | null; uniones: Uid[]; capacidadN: number | null } {
    const hacia = this.unionesHaciaNucleo(pieza);
    if (hacia.length > 0) {
      const caps = hacia.map((u) => this.capacidad(u));
      // Una sola unión sin cifra en paralelo sostiene la pieza: no se suelta por golpes; se abolla con lo que aguanta la propia pieza.
      if (caps.every((c): c is number => c !== null && c > 0)) {
        let debil = 0;
        caps.forEach((c, i) => {
          if (c < caps[debil]!) debil = i;
        });
        return { union: hacia[debil]!, uniones: hacia, capacidadN: caps.reduce((s, c) => s + c, 0) };
      }
    }
    return { union: null, uniones: [], capacidadN: this.capacidadDePieza(pieza) };
  }

  private estado(pieza: Uid): EstadoDanoPieza {
    let e = this.estados.get(pieza);
    if (!e) {
      e = { pieza, abolladura: 0, suelta: false };
      this.estados.set(pieza, e);
    }
    return e;
  }

  /**
   * Un paso de la prueba. `contactos`: los de este paso (varios por pieza se juntan). `aLocal`: pasa un punto del mundo al marco local de la pieza, con su pose
   * de este paso (lo da la física). `dtS`: el paso de la física. Devuelve los golpes que abollaron o soltaron algo y los cortes que hay que aplicar a la copia.
   */
  paso(contactos: readonly ContactoPieza[], aLocal: (pieza: Uid, puntoMundo: Vec3) => Vec3, dtS: number): PasoDano {
    this.tiempoS += dtS;
    const porPieza = juntarContactos(contactos);
    const golpes: EventoGolpe[] = [];
    const cortes: CorteUniones[] = [];
    const k = 1 - Math.exp(-dtS / TAU_CARGA_S);
    for (const uid of this.orden) {
      const c = porPieza.get(uid);
      const fuerzaTotal = c?.fuerzaN ?? 0;
      const base = this.cargaBase.get(uid) ?? 0;
      // La carga de base se actualiza con lo de este paso después de medir el golpe.
      this.cargaBase.set(uid, base + (fuerzaTotal - base) * k);
      if (!c) continue;
      const fuerzaN = Math.max(0, fuerzaTotal - base);
      if (fuerzaN <= 0) continue;
      const u = this.umbrales(uid);
      if (u.capacidadN === null || !(u.capacidadN > 0)) continue;
      const golpe: EventoGolpe = {
        pieza: uid,
        union: u.union,
        fuerzaN,
        umbralAbolladuraN: UMBRAL_ABOLLADURA_FRACCION * u.capacidadN,
        umbralCorteN: u.capacidadN,
        punto: [...c.punto] as Vec3,
        tiempoS: this.tiempoS,
      };
      const que = consecuenciaGolpe(golpe);
      if (que === 'nada') continue;
      golpes.push(golpe);
      const e = this.estado(uid);
      const antes = e.abolladura;
      e.abolladura = sumarAbolladura(e.abolladura, fraccionAbolladura(fuerzaN, golpe.umbralAbolladuraN, golpe.umbralCorteN));
      if (e.abolladura > antes || !e.punto) e.punto = aLocal(uid, golpe.punto);
      if (que === 'suelta') {
        const antesSueltas = new Set(this.sueltas());
        for (const id of u.uniones) this.rotas.add(id);
        const cuelga = this.sueltas().filter((p) => !antesSueltas.has(p));
        for (const p of cuelga) this.estado(p).suelta = true;
        cortes.push({ pieza: uid, uniones: [...u.uniones], cuelga, fuerzaN, capacidadN: u.capacidadN });
        this.lineas.push({
          tipo: 'suelta',
          pieza: uid,
          union: u.union!,
          cifra: {
            nombre: 'Golpe',
            valor: Math.round(fuerzaN),
            unidad: 'N',
            estimada: true,
            queLaMueve: 'Lo sube chocar más rápido o con más masa detrás; lo que aguanta la unión sube con más superficie en común y un material más fuerte.',
            decimales: 0,
          },
          motivo: `Golpe de ${fmtN(fuerzaN)} N contra ${fmtN(u.capacidadN)} N que aguanta la unión`,
        });
      }
    }
    return { golpes, cortes };
  }

  /** El estado de daño de una pieza (intacta si nunca la golpearon). */
  estadoDe(pieza: Uid): EstadoDanoPieza {
    const e = this.estados.get(pieza);
    return e ? { ...e, ...(e.punto ? { punto: [...e.punto] as Vec3 } : {}) } : { pieza, abolladura: 0, suelta: false };
  }

  /** Lo que la prueba devuelve al taller (D-121): abolladuras por pieza (en el orden del grafo) y uniones cortadas en esta prueba. Dato puro. */
  danoDePrueba(): DanoDePrueba {
    const abolladuras = this.orden
      .map((uid) => this.estados.get(uid))
      .filter((e): e is EstadoDanoPieza => !!e && e.abolladura > 0 && !!e.punto)
      .map((e) => ({ pieza: e.pieza, abolladura: e.abolladura, punto: [...e.punto!] as Vec3 }));
    const yaRotas = new Set(this.grafo.uniones.filter((u) => u.rota === true).map((u) => u.uid));
    return { abolladuras, unionesRotas: this.grafo.uniones.map((u) => u.uid).filter((id) => this.rotas.has(id) && !yaRotas.has(id)) };
  }

  /** El resumen para la prueba, el diagnóstico y el taller: cada pieza suelta con su golpe contra la capacidad, y cada abollada con su porcentaje. */
  resumen(): ResumenDano {
    const abolladas: LineaResumenDano[] = this.orden
      .map((uid) => this.estados.get(uid))
      .filter((e): e is EstadoDanoPieza => !!e && e.abolladura > 0)
      .map((e) => ({
        tipo: 'abollada',
        pieza: e.pieza,
        cifra: {
          nombre: 'Abolladura',
          valor: Math.round(e.abolladura * 100),
          unidad: '%',
          estimada: true,
          queLaMueve: 'La sube un golpe más fuerte o repetido; la baja una unión con más superficie en común o un material más fuerte.',
          decimales: 0,
        },
        motivo: `Golpe desde la mitad de lo que aguanta su unión`,
      }));
    return { lineas: [...this.lineas, ...abolladas] };
  }
}
