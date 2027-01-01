// Contrato del nodo `transmision-armada` (F19, D-172 a D-181, BL-T19-CONTRATOS): la transmisión que se arma con piezas. Aquí viven el árbol de giro, lo que entra y sale en cada
// paso, las marchas, lo que falta, lo que limita y lo que se rompe, la configuración de cada pieza y los giros del grafo con sus descartes. Solo tipos, constantes y funciones
// puras: la fuerza la calcula `src/transmision/`, y las piezas las pone `src/catalogo/transmision-armada/`.
import type { Uid } from './comunes';
import { idConectorBienFormado } from './conectores';
import type { GrafoVehiculo, PiezaColocada, ResultadoLectura, Union } from './vehiculo';

// — Las piezas y su configuración (D-174) —

/** Las cuatro piezas que se colocan entre el motor y las ruedas. */
export const PAPELES_TRANSMISION = ['acople', 'caja', 'cardan', 'diferencial'] as const;
export type PapelTransmision = (typeof PAPELES_TRANSMISION)[number];

export type TipoAcopleTransmision = 'embrague' | 'convertidor';
export type DientesCaja = 'helicoidales' | 'rectos';
export type MaterialCardan = 'acero' | 'aluminio' | 'carbono';
export type TipoDiferencial = 'abierto' | 'autoblocante' | 'bloqueado';

/** Todo lo que se puede elegir en las cuatro piezas, con las mismas claves y unidades que las fórmulas de F21. El largo del cardán no está: sale de dónde están sus dos bridas. */
export interface ConfigTransmisionCompleta {
  acople: TipoAcopleTransmision;
  embragueDiametroMm: number;
  embragueDiscos: number;
  convertidorDiametroMm: number;
  /** Con él, el convertidor se vuelve rígido al rodar y deja de patinar. */
  convertidorBloqueo: boolean;
  /** Relación de cada marcha hacia adelante, de la 1.ª en adelante: vueltas que entran por cada vuelta que sale. */
  marchas: number[];
  /** Relación de la reversa, también positiva. */
  reversa: number;
  cambioMs: number;
  engranes: DientesCaja;
  /** Separación entre los dos ejes de la caja: el tamaño de los engranes. */
  engraneTamanoMm: number;
  engraneAnchoMm: number;
  cardanMaterial: MaterialCardan;
  cardanDiametroMm: number;
  cardanParedMm: number;
  diferencial: TipoDiferencial;
  /** Diámetro de la corona, la rueda grande del diferencial. */
  coronaMm: number;
  relacionFinal: number;
}
export type CampoTransmision = keyof ConfigTransmisionCompleta;

/** Qué campos son de cada pieza. */
export const CAMPOS_TRANSMISION = {
  acople: ['acople', 'embragueDiametroMm', 'embragueDiscos', 'convertidorDiametroMm', 'convertidorBloqueo'],
  caja: ['marchas', 'reversa', 'cambioMs', 'engranes', 'engraneTamanoMm', 'engraneAnchoMm'],
  cardan: ['cardanMaterial', 'cardanDiametroMm', 'cardanParedMm'],
  diferencial: ['diferencial', 'coronaMm', 'relacionFinal'],
} as const satisfies Record<PapelTransmision, readonly CampoTransmision[]>;

/** Los campos que siguen al motor mientras no se cambien a mano (D-174). Los demás los elige el jugador, y sin elegir valen los de fábrica. */
export const CAMPOS_A_LA_MEDIDA = ['embragueDiametroMm', 'embragueDiscos', 'convertidorDiametroMm', 'engraneTamanoMm', 'engraneAnchoMm', 'cardanDiametroMm', 'cardanParedMm', 'coronaMm'] as const satisfies readonly CampoTransmision[];
export type CampoALaMedida = (typeof CAMPOS_A_LA_MEDIDA)[number];

/**
 * `PiezaColocada.transmision`: lo que se cambió en esa pieza, y nada más. Un campo de `CAMPOS_A_LA_MEDIDA` que falta sigue al motor; el que está quedó a mano. Otro campo que
 * falta es el de fábrica. Solo lleva los campos de su pieza (`CAMPOS_TRANSMISION`).
 */
export type ConfigTransmision = Partial<ConfigTransmisionCompleta>;

export type ConfigDePapel<P extends PapelTransmision> = Pick<ConfigTransmisionCompleta, (typeof CAMPOS_TRANSMISION)[P][number]>;

/** `DefinicionPieza.piezaTransmision`: qué es la pieza, por qué brida entra y sale el giro, y su configuración de fábrica. */
export type PiezaTransmision = {
  [P in PapelTransmision]: {
    papel: P;
    /** Id del conector de clase `brida` del lado del motor. */
    entrada: string;
    /** Los del lado de las ruedas: uno, o los dos semiejes de un diferencial. */
    salidas: string[];
    fabrica: ConfigDePapel<P>;
  };
}[PapelTransmision];

/** `DefinicionPieza.collarin` (D-177): desliza `carreraM` a cada lado del centro sobre su eje, gira con él y traba el engranaje que toca con sus dientes de cara. */
export interface CollarinPieza {
  carreraM: number;
  /** El par que aguantan sus dientes, en N·m. */
  parMaxNm: number;
}

export interface RangoTransmision {
  min: number;
  max: number;
  paso: number;
}
/** Los límites de cada número. Fuera de ellos no se guarda ni se lee. */
export const RANGOS_CONFIG_TRANSMISION = {
  embragueDiametroMm: { min: 120, max: 500, paso: 5 },
  embragueDiscos: { min: 1, max: 6, paso: 1 },
  convertidorDiametroMm: { min: 180, max: 600, paso: 5 },
  reversa: { min: 0.4, max: 8, paso: 0.01 },
  cambioMs: { min: 40, max: 900, paso: 10 },
  engraneTamanoMm: { min: 40, max: 300, paso: 1 },
  engraneAnchoMm: { min: 6, max: 90, paso: 1 },
  cardanDiametroMm: { min: 25, max: 250, paso: 1 },
  cardanParedMm: { min: 1, max: 15, paso: 0.1 },
  coronaMm: { min: 80, max: 600, paso: 5 },
  relacionFinal: { min: 1.5, max: 8, paso: 0.01 },
} as const satisfies Partial<Record<CampoTransmision, RangoTransmision>>;
/** El de cada número de `marchas`. */
export const RANGO_MARCHA_TRANSMISION: RangoTransmision = { min: 0.4, max: 8, paso: 0.01 };
export const MAX_MARCHAS = 9;

const OPCIONES: Partial<Record<CampoTransmision, readonly unknown[]>> = {
  acople: ['embrague', 'convertidor'] satisfies TipoAcopleTransmision[],
  convertidorBloqueo: [true, false],
  engranes: ['helicoidales', 'rectos'] satisfies DientesCaja[],
  cardanMaterial: ['acero', 'aluminio', 'carbono'] satisfies MaterialCardan[],
  diferencial: ['abierto', 'autoblocante', 'bloqueado'] satisfies TipoDiferencial[],
};

const enRango = (x: unknown, r: RangoTransmision): x is number => typeof x === 'number' && Number.isFinite(x) && x >= r.min && x <= r.max;

/** ¿Vale ese valor en ese campo? Pura. */
export function valorTransmisionVale(campo: CampoTransmision, x: unknown): boolean {
  if (campo === 'marchas') return Array.isArray(x) && x.length >= 1 && x.length <= MAX_MARCHAS && x.every((r) => enRango(r, RANGO_MARCHA_TRANSMISION));
  const opciones = OPCIONES[campo];
  if (opciones) return opciones.includes(x);
  return enRango(x, RANGOS_CONFIG_TRANSMISION[campo as keyof typeof RANGOS_CONFIG_TRANSMISION]) && (campo !== 'embragueDiscos' || Number.isInteger(x));
}

/**
 * Lo que vale de una `PiezaColocada.transmision` y cuántos campos se quitaron. `papel`, el de su tipo: solo quedan los campos de esa pieza; `undefined`, si el tipo no está en el
 * catálogo: queda todo campo conocido que valga, para no perderlo. `config` es null si no queda ninguno. Pura.
 */
export function configTransmisionQueVale(x: unknown, papel: PapelTransmision | undefined): { config: ConfigTransmision | null; quitados: number } {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { config: null, quitados: 1 };
  const campos: readonly string[] = papel ? CAMPOS_TRANSMISION[papel] : Object.values(CAMPOS_TRANSMISION).flat();
  const entradas = Object.entries(x);
  const buenas = entradas.filter(([k, v]) => campos.includes(k) && valorTransmisionVale(k as CampoTransmision, v));
  return { config: buenas.length ? (Object.fromEntries(buenas) as ConfigTransmision) : null, quitados: entradas.length - buenas.length };
}

/** Por qué no vale la parte de transmisión de una definición (vacío si vale). La usa `erroresDePieza`. Pura. */
export function erroresDePiezaTransmision(t: PiezaTransmision, bridas: readonly string[]): string[] {
  const campos = CAMPOS_TRANSMISION[t.papel] as readonly CampoTransmision[] | undefined;
  if (!campos) return ['su papel en la transmisión no existe'];
  const errores: string[] = [];
  const fabrica = t.fabrica as ConfigTransmision;
  for (const c of campos) if (!valorTransmisionVale(c, fabrica[c])) errores.push(`su \`${c}\` de fábrica falta o no vale`);
  if (Object.keys(fabrica).some((c) => !(campos as readonly string[]).includes(c))) errores.push('trae de fábrica un campo de otra pieza de la transmisión');
  const salidas = t.papel === 'diferencial' ? 2 : 1;
  if (t.salidas.length !== salidas) errores.push(`necesita ${salidas === 1 ? 'una salida' : 'dos salidas'} de giro`);
  const usadas = [t.entrada, ...t.salidas];
  if (new Set(usadas).size !== usadas.length) errores.push('repite una brida entre su entrada y sus salidas');
  for (const b of usadas) if (!bridas.includes(b)) errores.push(`la brida «${b}» de la transmisión no existe`);
  return errores;
}

/** Los campos cambiados a mano: los que ya no siguen al motor. Pura. */
export function camposAMano(config: ConfigTransmision | undefined): CampoALaMedida[] {
  return CAMPOS_A_LA_MEDIDA.filter((c) => config?.[c] !== undefined);
}
/** De cada medida de una pieza, quién la decide ahora: el motor, o el jugador, que la cambió a mano. Pura. */
export function origenDeMedidas(papel: PapelTransmision, config: ConfigTransmision | undefined): { campo: CampoALaMedida; origen: 'motor' | 'mano' }[] {
  const suyos = CAMPOS_TRANSMISION[papel] as readonly CampoTransmision[];
  return CAMPOS_A_LA_MEDIDA.filter((c) => suyos.includes(c)).map((campo) => ({ campo, origen: config?.[campo] === undefined ? 'motor' : 'mano' }));
}
/** «A la medida»: la misma configuración sin lo puesto a mano, o null si no queda nada. Pura. */
export function configALaMedida(config: ConfigTransmision | undefined): ConfigTransmision | null {
  const resto = Object.entries(config ?? {}).filter(([c]) => !(CAMPOS_A_LA_MEDIDA as readonly string[]).includes(c));
  return resto.length ? (Object.fromEntries(resto) as ConfigTransmision) : null;
}
/** La configuración entera de una pieza: manda lo suyo, después las medidas que le tocan al motor (`aLaMedida`, si hay) y al final la fábrica. Pura. */
export function configCompleta<P extends PapelTransmision>(fabrica: ConfigDePapel<P>, propia?: ConfigTransmision, aLaMedida?: Partial<Pick<ConfigTransmisionCompleta, CampoALaMedida>>): ConfigDePapel<P> {
  const de = (x: object | undefined) => Object.fromEntries(Object.entries(x ?? {}).filter(([k, v]) => k in fabrica && v !== undefined));
  return { ...fabrica, ...de(aLaMedida), ...de(propia) };
}

// — Colocar el cardán y el diferencial (D-173, D-174) —

/** Lo que puede medir un cardán entre sus dos bridas, en m. */
export const LARGO_CARDAN_M = { min: 0.25, max: 3 } as const;
/** El ángulo de cada junta del cardán, en grados: avisa desde el primero y no se une pasado el segundo. */
export const ANGULO_CARDAN_GRADOS = { aviso: 20, max: 30 } as const;
/** Hasta cuánto pueden no estar en línea el diferencial y una rueda, en alto y en largo, para que nazca su semieje, en m. */
export const TOLERANCIA_SEMIEJE_M = 0.25;

/** Lo que hay que decir de una pieza de la transmisión mientras se coloca, con su dato. Las frases las pone la pantalla. */
export type AvisoAlColocar =
  /** Un diferencial sin dos ruedas en línea. `faltaM`: cuánto correrlo hasta las más cercanas, adelante si es positivo; null si no hay ningunas. */
  | { codigo: 'sin-ruedas'; faltaM: number | null }
  /** El ángulo mayor de las dos juntas de un cardán, pasado `ANGULO_CARDAN_GRADOS.aviso`. */
  | { codigo: 'angulo'; grados: number }
  /** El largo que tendría un cardán, fuera de `LARGO_CARDAN_M`. */
  | { codigo: 'largo'; largoM: number }
  /** Las dos piezas que cierran el círculo: la que ya mueve y la que ya es movida. */
  | { codigo: 'ciclo'; piezas: [mueve: Uid, movida: Uid] }
  /** Una pieza simple, donde la brida no entra. */
  | { codigo: 'brida'; pieza: Uid };

/** Lo que dice el ángulo de un cardán, o null si va bien. Uno que no es un número no deja ponerlo. Pura. */
export const avisoDeAngulo = (grados: number): AvisoAlColocar | null => (grados <= ANGULO_CARDAN_GRADOS.aviso ? null : { codigo: 'angulo', grados });
/** Lo que dice el largo de un cardán, o null si va bien. Pura. */
export const avisoDeLargo = (largoM: number): AvisoAlColocar | null => (largoM >= LARGO_CARDAN_M.min && largoM <= LARGO_CARDAN_M.max ? null : { codigo: 'largo', largoM });
/** ¿Impide ponerla? Un diferencial sin ruedas y un cardán inclinado hasta el máximo se pueden poner igual. Pura. */
export const impideColocar = (a: AvisoAlColocar): boolean => a.codigo !== 'sin-ruedas' && !(a.codigo === 'angulo' && a.grados <= ANGULO_CARDAN_GRADOS.max);

// — Los giros del grafo (D-173) —

export interface ExtremoGiro {
  pieza: Uid;
  /** Id del conector de clase `brida`; en una rueda, el punto de unión de su eje. */
  brida: string;
}

/**
 * `GrafoVehiculo.giros`: dos piezas que giran juntas sin que una sostenga a la otra, como un cable lleva energía sin sostener. Es el extremo lejano de un cardán o un semieje. Dos
 * bridas atornilladas no van aquí: son una unión `fija` con su `conector`. `a` es la del lado del motor cuando se puso; quien arma el árbol no depende de eso.
 */
export interface Giro {
  uid: Uid;
  a: ExtremoGiro;
  b: ExtremoGiro;
  /** Se rompió en una prueba (D-180): ya no lleva giro. «Reparar» lo quita. */
  rota?: true;
}

/** Los que admite un vehículo: de sobra para el más grande que abre un enlace. */
export const MAX_GIROS = 600;

const claveExtremo = (e: ExtremoGiro): string => JSON.stringify([e.pieza, e.brida]);

/** Por qué un giro no vale, o null. `hayPieza` dice si esa pieza está en el vehículo. No mira la lista (ids o bridas repetidos). Pura. */
export function problemaDeGiro(x: unknown, hayPieza: (uid: Uid) => boolean): string | null {
  if (!x || typeof x !== 'object') return 'no se puede leer';
  const g = x as Partial<Giro>;
  const extremo = (e: Partial<ExtremoGiro> | undefined): boolean => !!e && typeof e === 'object' && typeof e.pieza === 'string' && idConectorBienFormado(e.brida);
  if (!idConectorBienFormado(g.uid) || !extremo(g.a) || !extremo(g.b)) return 'no dice bien qué piezas une';
  if (!hayPieza(g.a!.pieza) || !hayPieza(g.b!.pieza)) return 'une una pieza que no está';
  if (g.a!.pieza === g.b!.pieza) return 'une una pieza consigo misma';
  return null;
}

/** ¿Cabe este giro con los que ya hay? El motivo si no: repite id, usa una brida ocupada o pasa el tope. Pura. */
export function choqueDeGiro(g: Giro, otros: readonly Giro[]): string | null {
  if (otros.length >= MAX_GIROS) return `hay más de ${MAX_GIROS}`;
  if (otros.some((o) => o.uid === g.uid)) return 'su id está repetido';
  const usadas = new Set(otros.flatMap((o) => [claveExtremo(o.a), claveExtremo(o.b)]));
  return usadas.has(claveExtremo(g.a)) || usadas.has(claveExtremo(g.b)) ? 'esa brida ya lleva otro giro' : null;
}

/** Los giros cuyas dos piezas están. Pura. */
export function girosConSusPiezas(giros: readonly Giro[], piezas: readonly Pick<PiezaColocada, 'uid'>[]): Giro[] {
  const hay = new Set(piezas.map((p) => p.uid));
  return giros.filter((g) => hay.has(g.a.pieza) && hay.has(g.b.pieza));
}

// — Leer lo de F19 de un archivo o de un enlace —

/** Algo de F19 que se quitó al leer un plano, y por qué. */
export interface DescarteF19 {
  que: 'giro' | 'transmision' | 'viva' | 'vivasDecididas' | 'irrompible';
  /** La pieza en `transmision`, o la unión en `viva`. */
  uid?: Uid;
  /** En palabras del jugador. No repite texto del plano. */
  motivo: string;
}

const PUEDE_VIVIR: readonly Union['tipo'][] = ['bisagra', 'corredera', 'rotula'];
/** ¿Puede esta unión moverse al manejar (`Union.viva`)? Solo una articulación. Pura. */
export const puedeSerViva = (u: Pick<Union, 'tipo'>): boolean => PUEDE_VIVIR.includes(u.tipo);

/**
 * Comprueba los campos de F19 de un vehículo ya leído. Un giro que no vale se quita (gana el primero de dos que chocan), una configuración pierde solo los campos que no valen, y
 * `viva`, `vivasDecididas` e `irrompible` solo valen `true`. Nada de esto quita una pieza ni una unión: el vehículo abre. `papelDe` da el papel de un tipo: null si el tipo no es de la transmisión,
 * `undefined` si no está en el catálogo. Sin descartes devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarF19MalArmado(r: ResultadoLectura, papelDe: (tipo: string) => PapelTransmision | null | undefined): ResultadoLectura {
  if (!r.ok) return r;
  const descartesF19: DescarteF19[] = [];
  const giros = girosQueValen(r.grafo, descartesF19);
  const piezas = r.grafo.piezas.map((p) => {
    if (p.transmision === undefined) return p;
    const papel = papelDe(p.tipo);
    const { config, quitados } = papel === null ? { config: null, quitados: 1 } : configTransmisionQueVale(p.transmision, papel);
    if (!quitados && config) return p;
    descartesF19.push({ que: 'transmision', uid: p.uid, motivo: papel === null ? 'esa pieza no lleva ajustes de transmisión' : 'tiene un ajuste que no vale' });
    const { transmision: _quitada, ...resto } = p;
    return config ? { ...resto, transmision: config } : resto;
  });
  const uniones = r.grafo.uniones.map((u) => {
    if (u.viva === undefined || ((u.viva as unknown) === true && puedeSerViva(u))) return u;
    descartesF19.push({ que: 'viva', uid: u.uid, motivo: 'esa unión no se puede mover al manejar' });
    const { viva: _quitada, ...resto } = u;
    return resto;
  });
  const irrompible: unknown = r.grafo.irrompible;
  if (irrompible !== undefined && irrompible !== true) descartesF19.push({ que: 'irrompible', motivo: 'no se entiende si es irrompible' });
  const decididas: unknown = r.grafo.vivasDecididas;
  if (decididas !== undefined && decididas !== true) descartesF19.push({ que: 'vivasDecididas', motivo: 'no se entiende si ya se eligió qué va rígido' });
  if (!descartesF19.length) return r;
  const { giros: _giros, irrompible: _irrompible, vivasDecididas: _decididas, ...grafo } = r.grafo;
  return { ...r, grafo: { ...grafo, piezas, uniones, ...(decididas === true ? { vivasDecididas: decididas } : {}), ...(giros.length ? { giros } : {}), ...(irrompible === true ? { irrompible } : {}) }, descartesF19 };
}

function girosQueValen(grafo: GrafoVehiculo, descartes: DescarteF19[]): Giro[] {
  const leidos: unknown = grafo.giros;
  if (leidos === undefined) return [];
  if (!Array.isArray(leidos) || !leidos.length) {
    descartes.push({ que: 'giro', motivo: 'la lista de giros está vacía o no se puede leer' });
    return [];
  }
  const hay = new Set(grafo.piezas.map((p) => p.uid));
  const deUniones = new Set(grafo.uniones.map((u) => u.uid));
  // Los ids y las bridas ya vistos, y no `choqueDeGiro` por cada uno: una lista enorme no puede costar el cuadrado de su largo.
  const vistos = new Set<string>();
  const buenos: Giro[] = [];
  for (const x of leidos) {
    if (buenos.length === MAX_GIROS) {
      descartes.push({ que: 'giro', motivo: `hay más de ${MAX_GIROS}` });
      break;
    }
    const problema = problemaDeGiro(x, (u) => hay.has(u));
    if (problema) {
      descartes.push({ que: 'giro', motivo: problema });
      continue;
    }
    const g = x as Giro;
    const claves = [claveExtremo(g.a), claveExtremo(g.b)];
    if (deUniones.has(g.uid) || vistos.has(g.uid) || claves.some((c) => vistos.has(c))) {
      descartes.push({ que: 'giro', motivo: 'repite el id o la brida de otro' });
      continue;
    }
    for (const c of [g.uid, ...claves]) vistos.add(c);
    if (g.rota !== undefined && (g.rota as unknown) !== true) descartes.push({ que: 'giro', motivo: 'no se entiende si está roto: se abre entero' });
    const limpio: Giro = { uid: g.uid, a: { pieza: g.a.pieza, brida: g.a.brida }, b: { pieza: g.b.pieza, brida: g.b.brida } };
    if ((g.rota as unknown) === true) limpio.rota = true;
    buenos.push(limpio);
  }
  return buenos;
}

/** El aviso al abrir un plano que perdió algo de F19: «» si no perdió nada. Pura. */
export function motivoDescartesF19(r: ResultadoLectura): string {
  if (!r.ok || !r.descartesF19?.length) return '';
  const cuantos = (que: DescarteF19['que']) => r.descartesF19!.filter((d) => d.que === que);
  const frases: string[] = [];
  const [giros, piezas, vivas] = [cuantos('giro'), cuantos('transmision'), cuantos('viva')];
  if (giros.length === 1) frases.push(`Un giro de la transmisión no se pudo leer (${giros[0]!.motivo}).`);
  if (giros.length > 1) frases.push(`${giros.length} giros de la transmisión no se pudieron leer: revisa que la fuerza llegue a las ruedas.`);
  if (piezas.length) frases.push(`${piezas.length === 1 ? 'Una pieza de la transmisión traía' : `${piezas.length} piezas de la transmisión traían`} ajustes que no valen: vuelven a los de fábrica.`);
  if (vivas.length) frases.push(`${vivas.length === 1 ? 'Una unión queda rígida' : `${vivas.length} uniones quedan rígidas`} al manejar.`);
  if (cuantos('irrompible').length) frases.push('El vehículo se puede romper: su interruptor «Irrompible» no se pudo leer.');
  // Sin `vivasDecididas` no se pierde nada: el juego vuelve a preguntar por los mecanismos.
  return frases.join(' ');
}

// — El árbol de giro (D-173) —

export type PapelGiro = 'motor' | PapelTransmision | 'rueda';

/** Qué puede venir después de cada pieza, del motor a las ruedas. Un diferencial puede dar giro a otro. */
export const SIGUE_A: Record<PapelGiro, readonly PapelGiro[]> = {
  motor: ['acople'],
  acople: ['caja'],
  caja: ['cardan', 'diferencial'],
  cardan: ['diferencial'],
  diferencial: ['rueda', 'cardan', 'diferencial'],
  rueda: [],
};

/** Por dónde llega el giro a una pieza: una unión de dos bridas o un giro del grafo. */
export interface TramoGiro {
  por: 'union' | 'giro';
  uid: Uid;
}

export interface NodoGiro {
  pieza: Uid;
  papel: PapelGiro;
  /** Desde la pieza de antes; null en el motor. */
  llega: TramoGiro | null;
  salidas: NodoGiro[];
}

/** Por qué la fuerza no llega. `sigue`: en su lugar hay una pieza que no va ahí. */
export type CodigoFalta = `falta-${PapelTransmision | 'rueda'}` | 'sigue' | 'rota' | 'ciclo' | 'no-finita';

/** El orden en que se ponen las que faltan: el diferencial antes que el cardán, que se estira entre dos puntas. */
export const ORDEN_DE_PONER = ['acople', 'caja', 'diferencial', 'cardan'] as const satisfies readonly PapelTransmision[];

/** Una pieza que falta y sus dos vecinas en el camino, del motor a las ruedas; null si esa vecina tampoco está. */
export interface PiezaPorPoner {
  papel: PapelTransmision;
  desde: Uid | null;
  hasta: Uid | null;
}

/** Las que faltan con lo que ya hay en el camino de un motor, en el orden de ponerlas. Pura. */
export function piezasPorPoner(motor: Uid, puestas: Partial<Record<PapelTransmision, Uid>>): PiezaPorPoner[] {
  const lugar = (i: number): Uid | null => (i < 0 ? motor : (puestas[PAPELES_TRANSMISION[i]!] ?? null));
  return ORDEN_DE_PONER.filter((p) => puestas[p] === undefined).map((papel) => {
    const i = PAPELES_TRANSMISION.indexOf(papel);
    return { papel, desde: lugar(i - 1), hasta: i + 1 < PAPELES_TRANSMISION.length ? lugar(i + 1) : null };
  });
}

/** Lo primero que corta el camino. */
export interface FaltaGiro {
  codigo: CodigoFalta;
  /** Dónde: la última pieza a la que llega el giro, la rota o, en un ciclo, la que lo cierra. */
  pieza: Uid;
  /** La brida que quedó libre, si se sabe. */
  brida?: string;
  /** En un ciclo, la otra pieza que lo cierra: a la que el giro vuelve. */
  con?: Uid;
  /** Todas las que faltan, en el orden de ponerlas (`piezasPorPoner`); ausente si el corte no es por una que falta. */
  porPoner?: PiezaPorPoner[];
  motivo: string;
}

/** La frase de cada una, igual en la hoja, en el diagnóstico y en la prueba. */
export const MOTIVOS_FALTA: Record<CodigoFalta, string> = {
  'falta-acople': 'Falta el acople: va pegado al motor.',
  'falta-caja': 'Falta la caja de cambios: va después del acople.',
  'falta-cardan': 'Falta el cardán: lleva el giro de la caja al diferencial.',
  'falta-diferencial': 'Falta el diferencial: reparte el giro entre las ruedas.',
  'falta-rueda': 'El diferencial no mueve ninguna rueda: ponlo en línea con dos.',
  sigue: 'Esta pieza no va aquí: el orden es motor, acople, caja, cardán, diferencial y ruedas.',
  rota: 'Está rota: no pasa fuerza. Repárala en el taller.',
  ciclo: 'El giro vuelve a una pieza por la que ya pasó: quita esta.',
  'no-finita': 'Una cifra se salió de cuenta: la transmisión se detuvo.',
};
export const faltaGiro = (codigo: CodigoFalta, pieza: Uid, mas: Pick<FaltaGiro, 'brida' | 'con' | 'porPoner'> = {}): FaltaGiro => ({ codigo, pieza, ...mas, motivo: MOTIVOS_FALTA[codigo] });

/** El camino de un motor: hasta donde llega el giro, y lo que falta si no llega a las ruedas. Con `falta`, el motor no mueve nada. */
export interface ArbolGiro {
  motor: Uid;
  raiz: NodoGiro;
  /** Las ruedas motrices, en el orden del árbol. Vacío si falta algo. */
  ruedas: Uid[];
  falta: FaltaGiro | null;
}

/** Los nodos de un árbol, cada pieza antes que lo que mueve. Pura. */
export function nodosDeGiro(raiz: NodoGiro): NodoGiro[] {
  const r: NodoGiro[] = [];
  const pila = [raiz];
  while (pila.length) {
    const n = pila.pop()!;
    r.push(n);
    pila.push(...[...n.salidas].reverse());
  }
  return r;
}

/** Los errores de un árbol armado (vacío si vale): una pieza dos veces, una que no va ahí, o ruedas y falta que no cuadran. Pura. */
export function problemasDeArbol(a: ArbolGiro): string[] {
  const errores: string[] = [];
  const nodos = nodosDeGiro(a.raiz);
  if (a.raiz.papel !== 'motor' || a.raiz.pieza !== a.motor || a.raiz.llega !== null) errores.push('no empieza en su motor');
  if (new Set(nodos.map((n) => n.pieza)).size !== nodos.length) errores.push('una pieza sale dos veces');
  for (const n of nodos) {
    for (const s of n.salidas) {
      if (!SIGUE_A[n.papel].includes(s.papel)) errores.push(`${s.papel} no va después de ${n.papel}`);
      if (!s.llega) errores.push(`no dice por dónde llega el giro a ${s.papel}`);
    }
    if (n.papel !== 'diferencial' && n.salidas.length > 1) errores.push(`${n.papel} tiene más de una salida`);
  }
  const ruedas = a.falta ? [] : nodos.filter((n) => n.papel === 'rueda').map((n) => n.pieza);
  if (JSON.stringify(ruedas) !== JSON.stringify(a.ruedas)) errores.push('sus ruedas no son las del árbol');
  if (!a.falta && !a.ruedas.length) errores.push('no mueve ruedas y no dice qué falta');
  return errores;
}

// — Las marchas (D-179) —

export type ModoMarcha = 'automatico' | 'manual';
/** Con cuál empieza una prueba (D-185). Se cambia solo aquí. */
export const MODO_MARCHA_INICIAL: ModoMarcha = 'automatico';
/** El número de una marcha: −1 la reversa, 0 el neutro y de 1 en adelante las demás. */
export const REVERSA = -1;
export const NEUTRO = 0;
/** En automático, lo menos que pasa entre dos cambios, en s. */
export const ENTRE_CAMBIOS_S = 0.5;

/** Lo que pide `manejo-vehiculo`: puede ir por delante de la que está puesta mientras dura el cambio. */
export interface MarchaPedida {
  modo: ModoMarcha;
  pedida: number;
}
/** Lo que dice `transmision-armada`: la que de verdad está puesta. */
export interface MarchaPuesta {
  puesta: number;
  /** El cambio en curso, de cuál a cuál; null si no hay. Mientras dura no pasa fuerza, y `puesta` sigue siendo la de antes. */
  cambio: { de: number; a: number } | null;
}
/** Lo que se le puede pedir a la caja desde una tecla, un botón o la lógica: subir, bajar o poner una. */
export type PedidoMarcha = 'subir' | 'bajar' | number;

/** ¿Es una marcha de una caja con `cuantas` hacia adelante? Pura. */
export function marchaValida(n: unknown, cuantas: number = MAX_MARCHAS): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= REVERSA && n <= cuantas;
}
export const pedidoMarchaBienFormado = (x: unknown): x is PedidoMarcha => x === 'subir' || x === 'bajar' || marchaValida(x);

/** La marcha que queda tras un pedido, en el orden R, N, 1, 2…, sin pasarse de los extremos. Una que la caja no tiene deja la de ahora. Pura. */
export function marchaTras(ahora: number, pedido: PedidoMarcha, cuantas: number): number {
  if (typeof pedido === 'number') return marchaValida(pedido, cuantas) ? pedido : ahora;
  return Math.max(REVERSA, Math.min(cuantas, ahora + (pedido === 'subir' ? 1 : -1)));
}

/** «R», «N», «1»… como sale en la placa y en la lógica. Pura. */
export const nombreMarcha = (n: number): string => (n === REVERSA ? 'R' : n === NEUTRO ? 'N' : String(n));
/** La marcha que nombra ese texto: R, N o un número, con mayúsculas o sin ellas; null si ninguna. Pura. */
export function leerMarcha(texto: string): number | null {
  const t = texto.trim().toUpperCase();
  if (t === 'R') return REVERSA;
  if (t === 'N') return NEUTRO;
  return /^[1-9]$/.test(t) && marchaValida(Number(t)) ? Number(t) : null;
}

// — Una caja armada en la mesa (D-177) —

export interface MarchaDeCaja {
  /** Como en `MarchaPuesta`: −1 la reversa, de 1 en adelante las demás. */
  marcha: number;
  /** Vueltas que entran por cada vuelta que sale; siempre positiva. */
  relacion: number;
  /** El engranaje suelto que traba el collarín para ponerla. */
  engranaje: Uid;
  /** Lo más que aguantan sus dientes, medido en la salida, en N·m; null si no se sabe. */
  aguantaNm: number | null;
  /** El collarín la tiene trabada ahora. */
  puesta: boolean;
}
/** Una caja que se reconoció. Sin ninguna `puesta`, está en neutro. */
export interface CajaArmada {
  /** Las bridas chicas. */
  entrada: Uid;
  salida: Uid;
  collarin: Uid;
  /** De la 1.ª a la última, y al final la reversa si la hay. */
  marchas: MarchaDeCaja[];
}

/** Lo que le falta a algo que es casi una caja. `sin-marchas`: hay collarín y bridas, pero ningún engranaje al alcance que llegue a la entrada. */
export type CodigoCasiCaja = 'engranaje-fijo' | 'collarin-suelto' | 'falta-collarin' | 'falta-brida-entrada' | 'falta-brida-salida' | 'sin-marchas';
/** Lo que lo arregla de un toque: cambiar una unión entre fija al eje y suelta, o poner una pieza en ese eje. */
export type ArregloDeCaja = { que: 'soltar' | 'fijar'; union: Uid } | { que: 'poner'; tipo: string; eje: Uid };
export interface CasiCaja {
  codigo: CodigoCasiCaja;
  /** La que se marca: la que está mal, o el eje al que le falta algo. */
  pieza: Uid;
  arreglo: ArregloDeCaja | null;
}
/** Lo que da mirar un conjunto de la mesa; null si no se parece a una caja. */
export type LecturaDeCaja = { caja: CajaArmada; casi?: undefined } | { caja?: undefined; casi: CasiCaja } | null;

// — El paso (D-172, D-176, D-181) —

/** Pasos del cálculo por cada paso de la física: cerca de 1 ms cada uno. */
export const PASOS_TRANSMISION = 17;

/** El motor visto desde la transmisión: da igual si es de catálogo, armado o eléctrico. */
export interface MotorDeTransmision {
  /** Par en el cigüeñal a esas vueltas con ese acelerador (de 0 a 1), en N·m; negativo si retiene. */
  parNm: (rpm: number, gas: number) => number;
  /** De todo lo que gira con él, volante incluido. */
  inerciaKgM2: number;
  rpmCorte: number;
  /** Las vueltas a las que se sostiene solo; 0 en uno eléctrico. */
  ralentiRpm: number;
  // F24 (D-204, campos añadidos, opcionales): un motor vivo, con su turbo, su parte eléctrica y su desgaste. Sin ellos, todo sigue igual.
  /**
   * Lleva el motor `dtS` segundos a las vueltas `rpm` que ya trae la transmisión y da el par medio de ese rato en el cigüeñal, en N·m, con la parte eléctrica; negativo si retiene. Con él, cada
   * paso del cálculo (`PASOS_TRANSMISION`) lo llama una vez en vez de `parNm`. `parNm` sigue dando el par de la curva, para la hoja y las estimaciones, y no lo adelanta.
   */
  llevar?: (dtS: number, rpm: number, e: EntradaDeMotorVivo) => number;
  /** Las vueltas desde las que conviene que agarre el acople al salir, en rpm. Ausente: las de siempre, cerca de la marcha lenta. Cambia con el gas y las vueltas: se lee en cada paso. */
  readonly rpmAgarre?: number;
}

/** F24 (D-204): lo que un motor vivo necesita saber en cada paso. Sin importarla del taller de motores: quien arma el motor la traduce a la suya. */
export interface EntradaDeMotorVivo {
  /** El acelerador, de 0 a 1. */
  gas: number;
  /** ¿Está apretado el botón del óxido nitroso? */
  nitroso: boolean;
  /** La marcha puesta: 0 es punto muerto y −1 la reversa. */
  marcha: number;
  /** El corte entre cambios: true mientras dura un cambio hacia una marcha más larga con embrague. El motor se queda sin chispa y solo retiene. */
  cortaChispa: boolean;
  /** Con un cambio en curso, las vueltas que tendrá el motor en la marcha nueva; null sin cambio. */
  rpmCambio: number | null;
  /** Lo que avanza el vehículo, en m/s. */
  velMs: number;
}

/** Una rueda motriz en este paso, como la ve la física. */
export interface RuedaDeTransmision {
  pieza: Uid;
  /** Lo que avanza el suelo bajo ella hacia adelante, en m/s. */
  sueloMs: number;
  radioM: number;
  inerciaKgM2: number;
  /** Lo que la carga contra el suelo, en N; 0 en el aire. */
  cargaN: number;
  agarreMu: number;
  /** El freno que se le pide, en N·m, 0 o más. */
  frenoNm: number;
}

export interface EntradaTransmision {
  /** Lo que dura el paso de la física, en s. */
  dtS: number;
  /** El acelerador, de 0 a 1. Hacia dónde anda lo dice la marcha, no el signo. */
  gas: number;
  marcha: MarchaPedida;
  /** En el orden de `ArbolGiro.ruedas`. */
  ruedas: RuedaDeTransmision[];
}

/** Lo que sale por cada rueda motriz. Entra a la física por el mismo camino que el par de hoy. */
export interface SalidaRueda {
  pieza: Uid;
  parNm: number;
  /** Las suyas: con el diferencial abierto, cada rueda tiene las propias. */
  rpm: number;
}

/** Cuánto se le exige a una pieza. */
export interface UsoPieza {
  pieza: Uid;
  papel: PapelTransmision;
  /** Lo que le llega y lo que aguanta, en la misma unidad: par, o vueltas en un cardán que latiguea. */
  llega: number;
  aguanta: number;
  unidad: 'N·m' | 'rpm';
  /** `llega` ÷ `aguanta`: 1 es el límite. */
  uso: number;
}

/** Por qué se le exige: `gira` demasiado rápido o se `tuerce` con demasiado par. Pura. */
export const causaDeUso = (u: Pick<UsoPieza, 'unidad'>): 'gira' | 'tuerce' => (u.unidad === 'rpm' ? 'gira' : 'tuerce');

/** D-180: avisa desde este uso, y se rompe pasado 1 durante `ROMPE_TRAS_S` seguidos. El embrague no se rompe: patina. */
export const USO_AVISO = 0.85;
export const ROMPE_TRAS_S = 0.25;

/** La pieza que limita: la de más uso, o null sin ninguna. Si empatan, la que está antes. Pura. */
export function piezaQueLimita(usos: readonly UsoPieza[]): UsoPieza | null {
  return usos.reduce<UsoPieza | null>((m, u) => (Number.isFinite(u.uso) && (!m || u.uso > m.uso) ? u : m), null);
}

/** Una pieza que se rompió en la prueba, con lo que le llegaba y lo que aguantaba en ese momento. `tramo`: la unión o el giro que se corta; con él entra al taller como daño (`Union.rota`, `Giro.rota`). */
export interface RoturaTransmision extends UsoPieza {
  tramo: TramoGiro;
}

/** Lo que se ve de la transmisión de un motor en cada paso (`Telemetria.transmisiones`). */
export interface TelemetriaTransmision extends MarchaPuesta {
  motor: Uid;
  modo: ModoMarcha;
  /** Cuántas marchas hacia adelante tiene la caja. */
  marchas: number;
  rpmMotor: number;
  /** null sin cardán. */
  rpmCardan: number | null;
  /** Cuánto patina el acople: 0, nada; 1, el motor gira y la caja no. */
  patina: number;
  /** El de cada pieza del camino, en orden. */
  usos: UsoPieza[];
  rotas: RoturaTransmision[];
  /** Por qué no pasa fuerza ahora, o null. */
  falta: FaltaGiro | null;
}

export interface PasoTransmision {
  ruedas: SalidaRueda[];
  telemetria: TelemetriaTransmision;
}

/** La transmisión de un motor durante una prueba. Guarda su giro, su cambio en curso y cuánto lleva cada pieza pasada de su límite. */
export interface TransmisionEnPrueba {
  readonly arbol: ArbolGiro;
  paso(e: EntradaTransmision): PasoTransmision;
}
