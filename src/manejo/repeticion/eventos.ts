// Nodo `repeticion-prueba` (F15, D-131): lo que en la prueba cambia de golpe y no es una pose. Cada suceso guarda su antes y su después: hacia adelante se
// aplica el después y hacia atrás se deshace con el antes, así saltar a un instante da siempre la misma escena. Lo que sale de los 10 s se suma al estado
// base, para que la repetición empiece con lo que ya estaba roto. Puro: sin física ni Three.js (D-124).
import type { SesionClima } from '../../contratos/clima';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { MarcaRepeticion } from '../../contratos/repeticion';

/** Cómo está abollada una pieza: de 0 a 1 y dónde (m, marco local de la pieza). null = con su forma. */
export type NivelAbolladura = { abolladura: number; punto: Vec3 } | null;

export type Suceso = { tS: number } & (
  | { tipo: 'cuerpo'; pieza: Uid; antes: number; despues: number }
  | { tipo: 'abolladura'; pieza: Uid; antes: NivelAbolladura; despues: NivelAbolladura; porReaparicion?: boolean }
  | { tipo: 'clima'; antes: SesionClima; despues: SesionClima }
  /** Solo para la barra de tiempo: qué se soltó, y el corte de una reaparición. */
  | { tipo: 'se-solto'; piezas: Uid[] }
  | { tipo: 'reaparicion' }
);

/** Lo discreto de la escena en un instante. */
export interface EstadoDiscreto {
  /** En qué cuerpo va cada pieza. */
  cuerpoDe: Map<Uid, number>;
  abolladuras: Map<Uid, NonNullable<NivelAbolladura>>;
  clima: SesionClima | null;
}

/** Un roce seguido hunde una pieza un poco en cada paso: los cambios de la misma pieza a menos de esto se juntan en uno, para que la lista no crezca sin fin. */
export const JUNTAR_ABOLLADURA_S = 0.1;
/** Las marcas del mismo tipo a menos de esto se ven como una en la barra. */
export const JUNTAR_MARCAS_S = 0.25;

function aplicar(e: EstadoDiscreto, s: Suceso, lado: 'antes' | 'despues'): void {
  if (s.tipo === 'cuerpo') e.cuerpoDe.set(s.pieza, s[lado]);
  else if (s.tipo === 'abolladura') {
    const n = s[lado];
    if (n) e.abolladuras.set(s.pieza, n);
    else e.abolladuras.delete(s.pieza);
  } else if (s.tipo === 'clima') e.clima = s[lado];
}

const copiar = (e: EstadoDiscreto): EstadoDiscreto => ({ cuerpoDe: new Map(e.cuerpoDe), abolladuras: new Map(e.abolladuras), clima: e.clima });

/** Los sucesos de una grabación, en orden, con el estado de antes del primero (`base`) y el de ahora (`actual`). */
export class Sucesos {
  readonly lista: Suceso[] = [];
  private readonly base: EstadoDiscreto;
  private readonly actual: EstadoDiscreto;
  /** La última abolladura anotada de cada pieza, para juntar las seguidas. */
  private readonly ultimaAbolladura = new Map<Uid, Extract<Suceso, { tipo: 'abolladura' }>>();

  constructor(cuerpoDe: ReadonlyMap<Uid, number>, clima: SesionClima | null) {
    this.base = { cuerpoDe: new Map(cuerpoDe), abolladuras: new Map(), clima };
    this.actual = copiar(this.base);
  }

  private anotar(s: Suceso): void {
    aplicar(this.actual, s, 'despues');
    this.lista.push(s);
  }

  /** Una pieza pasó a otro cuerpo. Sin cambio, nada. */
  cuerpo(tS: number, pieza: Uid, id: number): void {
    const antes = this.actual.cuerpoDe.get(pieza);
    if (antes === undefined || antes === id) return;
    this.anotar({ tipo: 'cuerpo', tS, pieza, antes, despues: id });
  }

  /** Una pieza quedó más abollada. Sin cambio, nada. */
  abolladura(tS: number, pieza: Uid, abolladura: number, punto: Vec3): void {
    const antes = this.actual.abolladuras.get(pieza) ?? null;
    if (antes && antes.abolladura === abolladura && antes.punto.every((x, i) => x === punto[i])) return;
    const despues = { abolladura, punto: [...punto] as Vec3 };
    const ultima = this.ultimaAbolladura.get(pieza);
    if (ultima && tS - ultima.tS < JUNTAR_ABOLLADURA_S) {
      ultima.despues = despues;
      this.actual.abolladuras.set(pieza, despues);
      return;
    }
    const s = { tipo: 'abolladura' as const, tS, pieza, antes, despues };
    this.ultimaAbolladura.set(pieza, s);
    this.anotar(s);
  }

  clima(tS: number, despues: SesionClima): void {
    const antes = this.actual.clima;
    if (antes) this.anotar({ tipo: 'clima', tS, antes, despues });
  }

  seSolto(tS: number, piezas: readonly Uid[]): void {
    if (piezas.length > 0) this.anotar({ tipo: 'se-solto', tS, piezas: [...piezas] });
  }

  /** El vehículo volvió entero al inicio: cada pieza a su cuerpo de salida y sin abolladuras. */
  reaparicion(tS: number, cuerpoDe: (pieza: Uid) => number | undefined): void {
    this.anotar({ tipo: 'reaparicion', tS });
    for (const pieza of [...this.actual.cuerpoDe.keys()]) {
      const id = cuerpoDe(pieza);
      if (id !== undefined) this.cuerpo(tS, pieza, id);
    }
    for (const [pieza, antes] of [...this.actual.abolladuras]) this.anotar({ tipo: 'abolladura', tS, pieza, antes, despues: null, porReaparicion: true });
    this.ultimaAbolladura.clear();
  }

  /** Suma al estado base lo que pasó hasta `tS` (ya fuera de los 10 s). */
  podar(tS: number): void {
    let n = 0;
    while (n < this.lista.length && this.lista[n]!.tS <= tS) {
      const s = this.lista[n++]!;
      aplicar(this.base, s, 'despues');
      if (s.tipo === 'abolladura' && this.ultimaAbolladura.get(s.pieza) === s) this.ultimaAbolladura.delete(s.pieza);
    }
    if (n > 0) this.lista.splice(0, n);
  }

  /** El estado de ahora (el de la última muestra), como copia. */
  estadoActual(): EstadoDiscreto {
    return copiar(this.actual);
  }

  /** Las marcas de la barra, con el tiempo contado desde `desdeS`. Las del mismo tipo casi juntas salen como una. */
  marcas(desdeS: number, duracionS: number): Omit<MarcaRepeticion, 'nombres'>[] {
    const r: Omit<MarcaRepeticion, 'nombres'>[] = [];
    for (const s of this.lista) {
      if (s.tipo === 'cuerpo' || s.tipo === 'clima' || (s.tipo === 'abolladura' && s.porReaparicion)) continue;
      const instanteS = Math.min(duracionS, Math.max(0, s.tS - desdeS));
      const tipo = s.tipo === 'abolladura' ? 'se-abollo' : s.tipo;
      const piezas = s.tipo === 'abolladura' ? [s.pieza] : s.tipo === 'se-solto' ? s.piezas : [];
      const junta = r.filter((m) => m.tipo === tipo).at(-1);
      if (junta && tipo !== 'reaparicion' && instanteS - junta.instanteS < JUNTAR_MARCAS_S) {
        for (const p of piezas) if (!junta.piezas.includes(p)) junta.piezas.push(p);
      } else r.push({ tipo, instanteS, piezas: [...piezas] });
    }
    return r;
  }
}

/**
 * Recorre los sucesos con la escena a cuestas: `irA(t)` aplica o deshace los que hay entre donde estaba y `t`, y devuelve solo lo que quedó distinto
 * (abollar una malla cuesta: con diez golpes de por medio se dibuja uno). Empieza en el estado de la última muestra, que es el de la escena al abrir.
 */
export class CursorSucesos {
  private readonly estado: EstadoDiscreto;
  private i: number;

  constructor(private readonly sucesos: Sucesos) {
    this.estado = sucesos.estadoActual();
    this.i = sucesos.lista.length;
  }

  /** Lleva el estado a `tS` (los sucesos de ese mismo instante ya cuentan) y devuelve lo que cambió. */
  irA(tS: number): { cuerpos: [Uid, number][]; abolladuras: [Uid, NivelAbolladura][]; clima: SesionClima | null } {
    const lista = this.sucesos.lista;
    const cuerposAntes = new Map<Uid, number | undefined>();
    const abolladurasAntes = new Map<Uid, NivelAbolladura>();
    const climaAntes = this.estado.clima;
    const mover = (s: Suceso, lado: 'antes' | 'despues') => {
      if (s.tipo === 'cuerpo' && !cuerposAntes.has(s.pieza)) cuerposAntes.set(s.pieza, this.estado.cuerpoDe.get(s.pieza));
      if (s.tipo === 'abolladura' && !abolladurasAntes.has(s.pieza)) abolladurasAntes.set(s.pieza, this.estado.abolladuras.get(s.pieza) ?? null);
      aplicar(this.estado, s, lado);
    };
    while (this.i < lista.length && lista[this.i]!.tS <= tS) mover(lista[this.i++]!, 'despues');
    while (this.i > 0 && lista[this.i - 1]!.tS > tS) mover(lista[--this.i]!, 'antes');
    const cuerpos: [Uid, number][] = [];
    for (const [pieza, antes] of cuerposAntes) {
      const id = this.estado.cuerpoDe.get(pieza)!;
      if (id !== antes) cuerpos.push([pieza, id]);
    }
    const abolladuras: [Uid, NivelAbolladura][] = [];
    for (const [pieza, antes] of abolladurasAntes) {
      const ahora = this.estado.abolladuras.get(pieza) ?? null;
      if (ahora !== antes) abolladuras.push([pieza, ahora]);
    }
    return { cuerpos, abolladuras, clima: this.estado.clima !== climaAntes ? this.estado.clima : null };
  }

  /** Cuándo llegó una pieza al cuerpo en que va ahora, en s; null si ya estaba ahí en el estado base. */
  llegoS(pieza: Uid): number | null {
    for (let j = this.i - 1; j >= 0; j--) {
      const s = this.sucesos.lista[j]!;
      if (s.tipo === 'cuerpo' && s.pieza === pieza) return s.tS;
    }
    return null;
  }
}
