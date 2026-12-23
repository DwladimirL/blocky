// Contrato de los nodos `piezas-motor` y `guia-motor` (F17, D-151, D-152, BL-T17-CONTRATOS): las seis piezas con que se arma un motor por tramos, sus medidas, lo que le
// puede faltar a uno a medio armar y lo que da «Completar». Solo tipos, constantes y validadores puros: las definiciones van en `src/catalogo/motor-chico/`, el
// diagnóstico en `src/vehiculo/guia-motor.ts` y «Completar» en `src/vehiculo/completar-motor.ts`.
import type { DefinicionPieza, MedidaAjustable } from './catalogo';
import { problemaDeMedida } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import { idConectorBienFormado } from './conectores';
import type { GrafoVehiculo } from './vehiculo';

// — Las seis piezas (D-151) —

/** Lo que hace cada pieza en el motor. El tanque no es una de ellas: es el de siempre, cableado al bloque. */
export type PapelMotor = 'bloque' | 'ciguenal' | 'biela' | 'piston' | 'culata' | 'volante';
/** En el orden en que se arma. */
export const PAPELES_MOTOR = ['bloque', 'ciguenal', 'biela', 'piston', 'culata', 'volante'] as const satisfies readonly PapelMotor[];
/** Lo mínimo que gira, más un tanque cableado: el volante es opcional. */
export const PAPELES_MINIMOS = ['bloque', 'ciguenal', 'biela', 'piston', 'culata'] as const satisfies readonly PapelMotor[];

/** El id de cada pieza en el catálogo. Es una lista cerrada: que un id empiece por `motor-` no dice nada (`motor-electrico` ya existía). */
export const TIPO_DE_PAPEL = {
  bloque: 'motor-bloque',
  ciguenal: 'motor-ciguenal',
  biela: 'motor-biela',
  piston: 'motor-piston',
  culata: 'motor-culata',
  volante: 'motor-volante',
} as const satisfies Record<PapelMotor, string>;

const PAPEL_DE_TIPO = new Map<string, PapelMotor>(PAPELES_MOTOR.map((p) => [TIPO_DE_PAPEL[p], p]));
/** El papel de una pieza por su tipo, o null si no es una de las seis. Pura. */
export function papelDeTipo(tipo: string): PapelMotor | null {
  return PAPEL_DE_TIPO.get(tipo) ?? null;
}

/** Cómo se nombra cada pieza dentro de una frase: «falta el cigüeñal». */
export const NOMBRE_DE_PAPEL: Record<PapelMotor, string> = {
  bloque: 'el bloque',
  ciguenal: 'el cigüeñal',
  biela: 'la biela',
  piston: 'el pistón',
  culata: 'la culata',
  volante: 'el volante',
};

// — Los conectores (D-151): los ids que comparten el catálogo, la guía y «Completar» —

/** Los conectores de cada pieza. Los que llevan número (`bloque-1`, `bloque-2`) son los que siguen con el tramo de al lado. */
export const CONECTORES_MOTOR = {
  /** `apoyo`: agujero donde gira el cigüeñal. `cilindro`: camisa. `tapa`: botón donde va la culata. `lado-1` y `lado-2`: botones a los tramos vecinos. */
  bloque: { apoyo: 'apoyo', cilindro: 'cilindro', tapa: 'tapa', lado1: 'lado-1', lado2: 'lado-2' },
  /** `munon`: eje que va en el apoyo. `munequilla`: eje de la biela. `punta-1` y `punta-2`: botones al tramo vecino o al volante. */
  ciguenal: { munon: 'munon', munequilla: 'munequilla', punta1: 'punta-1', punta2: 'punta-2' },
  /** `pie`: agujero de la muñequilla. `cabeza`: agujero del bulón. */
  biela: { pie: 'pie', cabeza: 'cabeza' },
  /** `bulon`: eje que va en la cabeza de la biela. `costado`: émbolo. */
  piston: { bulon: 'bulon', costado: 'costado' },
  culata: { base: 'base' },
  volante: { cubo: 'cubo' },
} as const satisfies Record<PapelMotor, Record<string, string>>;

// — Las medidas (D-151). Los pasos y los límites del alto, el tramo y el volante son propuestos: `D-151` no los da. —

const DIAMETRO = (queCambia: string): MedidaAjustable => ({ id: 'diametro', nombre: 'Diámetro', unidad: 'mm', porDefecto: 50, min: 40, max: 120, paso: 5, queCambia, principal: true });
const TRAMO: MedidaAjustable = { id: 'tramo', nombre: 'Tramo', unidad: 'mm', porDefecto: 100, min: 75, max: 150, paso: 25, queCambia: 'Más largo pesa más y deja más sitio entre cilindros; bloque, cigüeñal y culata llevan el mismo.' };

/**
 * Las medidas que se cambian en cada pieza, dentro de `RANGOS_MOTOR` y `RANGOS_MECANICA`. Una medida que comparten dos piezas (`diametro`, `tramo`) tiene el mismo id, los
 * mismos límites y el mismo valor de fábrica en las dos.
 */
export const MEDIDAS_MOTOR: Record<PapelMotor, readonly MedidaAjustable[]> = {
  bloque: [
    DIAMETRO('Más ancho da más cilindrada, más par y más consumo, y pesa más; el pistón y la culata llevan el mismo.'),
    { id: 'alto', nombre: 'Alto', unidad: 'mm', porDefecto: 150, min: 100, max: 350, paso: 5, queCambia: 'Del cigüeñal a la culata. Más alto deja sitio a una biela o una carrera más larga, y pesa más.' },
    TRAMO,
  ],
  ciguenal: [
    { id: 'carrera', nombre: 'Carrera', unidad: 'mm', porDefecto: 50, min: 40, max: 120, paso: 5, queCambia: 'Más larga da más cilindrada y más par; pide una biela más larga y un bloque más alto.', principal: true },
    { id: 'angulo', nombre: 'Ángulo', unidad: '°', porDefecto: 0, min: 0, max: 345, paso: 15, queCambia: 'Cuánto va girado este tramo respecto del vecino: reparte los empujes de los cilindros y cambia la vibración.' },
    TRAMO,
  ],
  biela: [{ id: 'largo', nombre: 'Largo', unidad: 'mm', porDefecto: 100, min: 65, max: 260, paso: 5, queCambia: 'Más larga sube el pistón y lo mueve más suave; va de 1,6 a 2,2 veces la carrera.', principal: true }],
  piston: [DIAMETRO('Va igual que el del cilindro: más ancho no entra.')],
  culata: [DIAMETRO('Va igual que el del cilindro. Más ancha pesa más.'), TRAMO],
  volante: [{ id: 'diametro', nombre: 'Diámetro', unidad: 'mm', porDefecto: 150, min: 100, max: 250, paso: 25, queCambia: 'Más ancho pesa más: el motor gira más parejo y tarda más en subir de vueltas.', principal: true }],
};

/** Biela ÷ carrera (D-151). */
export const RELACION_BIELA_MOTOR: readonly [number, number] = [1.6, 2.2];

/** De qué largo a qué largo puede ser la biela con esa carrera, en mm y en el paso de la biela; null si ninguna sirve. Pura. */
export function rangoBielaMm(carreraMm: number): [number, number] | null {
  const m = MEDIDAS_MOTOR.biela[0]!;
  if (!(Number.isFinite(carreraMm) && carreraMm > 0)) return null;
  const min = Math.max(m.min, Math.ceil((RELACION_BIELA_MOTOR[0] * carreraMm) / m.paso - 1e-6) * m.paso);
  const max = Math.min(m.max, Math.floor((RELACION_BIELA_MOTOR[1] * carreraMm) / m.paso + 1e-6) * m.paso);
  return min <= max ? [min, max] : null;
}

/** Los errores de una definición como pieza de motor (vacío si cumple el contrato): tipo, medidas, conectores y, en el bloque, su `cilindro`. Pura. */
export function erroresDePiezaMotor(d: DefinicionPieza): string[] {
  const papel = papelDeTipo(d.id);
  if (!papel) return [`«${d.id}» no es una pieza de motor`];
  const errores: string[] = [];
  for (const m of MEDIDAS_MOTOR[papel]) {
    const suya = d.medidas?.find((x) => x.id === m.id);
    if (!suya) errores.push(`le falta la medida «${m.id}»`);
    else if (suya.min !== m.min || suya.max !== m.max || suya.paso !== m.paso || suya.porDefecto !== m.porDefecto || suya.unidad !== m.unidad) errores.push(`la medida «${m.id}» no es la del contrato`);
  }
  for (const id of Object.values(CONECTORES_MOTOR[papel])) if (!d.conectores?.some((c) => c.id === id)) errores.push(`le falta el conector «${id}»`);
  if ((papel === 'bloque') !== !!d.cilindro) errores.push(papel === 'bloque' ? 'el bloque necesita su `cilindro`' : 'solo el bloque lleva `cilindro`');
  return errores;
}

// — Lo que puede faltar (D-152) —

/** Todo lo que la guía puede decir que falta. Lista cerrada, en el orden en que se dice: la primera falta es el primer eslabón.
 * `biela-no-da-la-vuelta` es también la biela más corta que 1,6 veces la carrera: con estas medidas el lazo cierra, pero el pistón pegaría con el cigüeñal al bajar. */
export type CodigoFalta =
  | 'sin-ciguenal'
  | 'sin-biela'
  | 'sin-piston'
  | 'sin-culata'
  | 'sin-unir'
  | 'biela-no-da-la-vuelta'
  | 'tope-corta-la-carrera'
  | 'ciguenal-choca'
  | 'sin-tanque'
  | 'tanque-sin-cable'
  | 'tanque-vacio';
export const CODIGOS_FALTA = [
  'sin-ciguenal',
  'sin-biela',
  'sin-piston',
  'sin-culata',
  'sin-unir',
  'biela-no-da-la-vuelta',
  'tope-corta-la-carrera',
  'ciguenal-choca',
  'sin-tanque',
  'tanque-sin-cable',
  'tanque-vacio',
] as const satisfies readonly CodigoFalta[];

/** De qué clase es cada falta: una pieza, una unión, una medida o el combustible. */
export type ClaseFalta = 'pieza' | 'union' | 'medida' | 'combustible';
export const CLASE_DE_FALTA: Record<CodigoFalta, ClaseFalta> = {
  'sin-ciguenal': 'pieza',
  'sin-biela': 'pieza',
  'sin-piston': 'pieza',
  'sin-culata': 'pieza',
  'sin-unir': 'union',
  'biela-no-da-la-vuelta': 'medida',
  'tope-corta-la-carrera': 'medida',
  'ciguenal-choca': 'medida',
  'sin-tanque': 'combustible',
  'tanque-sin-cable': 'combustible',
  'tanque-vacio': 'combustible',
};

/** La pieza que falta, en los códigos de clase `pieza`. */
export const PAPEL_QUE_FALTA: Partial<Record<CodigoFalta, PapelMotor>> = { 'sin-ciguenal': 'ciguenal', 'sin-biela': 'biela', 'sin-piston': 'piston', 'sin-culata': 'culata' };

/** El botón que arregla una falta («Tomar la biela»). Lo ofrece la guía; lo ejecuta quien arma, con el jugador. */
export type AccionDeFalta =
  /** Poner esa pieza en la mano, lista para soltarse en `punto`. */
  | { tipo: 'tomar'; papel: PapelMotor }
  /** Unir las dos piezas de la falta por sus conectores. */
  | { tipo: 'juntar' }
  /** Cambiar una medida de una pieza al valor que lo arregla. */
  | { tipo: 'ajustar'; pieza: Uid; medida: string; valor: number }
  /** Elegir la pieza que estorba, para moverla o quitarla (BL-T17-GUIA). */
  | { tipo: 'elegir'; pieza: Uid }
  | { tipo: 'poner-tanque' }
  | { tipo: 'cablear' }
  | { tipo: 'llenar' };

/** «Completar» (G4, por autoavance): lo que pondría, o por qué no puede. Sin el campo, la falta no se completa sola. */
export type OfertaCompletar = { puede: true; piezas: PapelMotor[] } | { puede: false; motivo: string; choca: Uid | null };

/** Una falta del motor, con el lugar que marca. */
export interface FaltaMotor {
  codigo: CodigoFalta;
  /** La pieza puesta de la que se habla: donde va lo que falta, o la que hay que cambiar. */
  pieza: Uid;
  /** La otra pieza de la pareja (`sin-unir`, `ciguenal-choca`, `tanque-sin-cable`), o null. */
  con: Uid | null;
  /** El conector de `pieza` que se marca, o null si se marca la pieza entera. */
  conector: string | null;
  /** Dónde se marca, en m en el marco del vehículo. */
  punto: Vec3;
  /** Corto, para la fila: «Falta la biela». */
  titulo: string;
  /** La frase entera, con la medida que lo arregla si es de medidas. */
  texto: string;
  accion?: AccionDeFalta;
  completar?: OfertaCompletar;
}

/** Los eslabones de la cadena, del cigüeñal al combustible: la lista de la guía. */
export type EslabonMotor = 'apoyo' | 'munequilla' | 'bulon' | 'cilindro' | 'culata' | 'combustible';
export const ESLABONES_MOTOR = ['apoyo', 'munequilla', 'bulon', 'cilindro', 'culata', 'combustible'] as const satisfies readonly EslabonMotor[];
/** `ahora`: el de la primera falta. Como mucho uno. */
export type EstadoEslabon = 'hecho' | 'ahora' | 'pendiente';

/** Lo que la guía sabe de un motor a medio armar o listo. */
export interface DiagnosticoMotor {
  /** El bloque del que habla. */
  bloque: Uid;
  /** De la primera que hay que arreglar a la última. Vacía solo si `listo`. */
  faltas: FaltaMotor[];
  /** Los seis eslabones, en el orden de `ESLABONES_MOTOR`. */
  cadena: { eslabon: EslabonMotor; estado: EstadoEslabon }[];
  /** Reconocido (`motoresArmados`), da la vuelta y su tanque cableado tiene combustible. */
  listo: boolean;
  /** Cuántos motores del vehículo no están listos, con este. */
  aMedias: number;
}

/** Busca la definición de una pieza por su tipo. */
type BuscarDefinicion = (tipo: string) => DefinicionPieza | undefined;

export interface OpcionesDiagnostico {
  /** La pieza elegida o la última puesta: con dos motores a medias, habla del suyo. */
  cerca?: Uid;
  /** Litros de cada tanque, en la prueba. Ausente: los de fábrica. */
  litros?: Readonly<Record<Uid, number>>;
}

/** La firma de `diagnosticarMotor` (`src/vehiculo/guia-motor.ts`): null si el vehículo no tiene ningún bloque de motor. Pura, sin memoria. */
export type DiagnosticarMotor = (grafo: GrafoVehiculo, def: BuscarDefinicion, op?: OpcionesDiagnostico) => DiagnosticoMotor | null;

/** Lo que da «Completar»: el grafo con lo que faltaba puesto y unido, para un solo paso de deshacer, o por qué no se pudo. */
export type ResultadoCompletar =
  | {
      ok: true;
      grafo: GrafoVehiculo;
      /** El nombre del paso en el historial: «Completar: biela y pistón». */
      nombre: string;
      /** Las piezas nuevas; la primera queda elegida. */
      piezas: Uid[];
    }
  | { ok: false; motivo: string; choca: Uid | null };

/** La firma de `completarMotor` (`src/vehiculo/completar-motor.ts`). No cambia el grafo que recibe. Pura. */
export type CompletarMotor = (grafo: GrafoVehiculo, def: BuscarDefinicion, falta: FaltaMotor) => ResultadoCompletar;

// — Validadores —

const esTexto = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const esPunto = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));

/** Por qué una falta no está bien armada para este grafo, o null. Pura. */
export function problemaDeFalta(f: FaltaMotor, grafo: Pick<GrafoVehiculo, 'piezas'>): string | null {
  const hay = (u: Uid) => grafo.piezas.some((p) => p.uid === u);
  if (!(CODIGOS_FALTA as readonly unknown[]).includes(f?.codigo)) return `código desconocido «${String(f?.codigo)}»`;
  if (!hay(f.pieza)) return `habla de una pieza que no está («${f.pieza}»)`;
  if (f.con !== null && (!hay(f.con) || f.con === f.pieza)) return 'la otra pieza de la pareja no está o es la misma';
  if ((f.codigo === 'sin-unir' || f.codigo === 'tanque-sin-cable') && f.con === null) return 'no dice con qué pieza falta unirla';
  if (f.conector !== null && !idConectorBienFormado(f.conector)) return 'el conector no tiene un id que valga';
  if (!esPunto(f.punto)) return 'no dice dónde se marca';
  if (!esTexto(f.titulo) || !esTexto(f.texto)) return 'le falta su frase';
  if (f.accion?.tipo === 'ajustar') {
    const { pieza, medida, valor } = f.accion;
    const papel = papelDeTipo(grafo.piezas.find((p) => p.uid === pieza)?.tipo ?? '');
    const m = papel && MEDIDAS_MOTOR[papel].find((x) => x.id === medida);
    if (!m) return 'propone ajustar una medida que la pieza no tiene';
    const malo = problemaDeMedida(m, valor);
    if (malo) return `propone una medida que no vale: ${malo}`;
  }
  if (f.accion?.tipo === 'elegir' && !hay(f.accion.pieza)) return 'propone elegir una pieza que no está';
  if (f.completar?.puede === true && f.completar.piezas.length === 0) return 'ofrece completar sin decir qué pondría';
  if (f.completar?.puede === false && !esTexto(f.completar.motivo)) return 'no dice por qué no se puede completar';
  return null;
}

/** Los errores de un diagnóstico (vacío si está bien): faltas bien armadas, `listo` solo sin faltas y la cadena entera con su «ahora». Pura. */
export function erroresDeDiagnostico(d: DiagnosticoMotor, grafo: Pick<GrafoVehiculo, 'piezas'>): string[] {
  const errores: string[] = [];
  if (papelDeTipo(grafo.piezas.find((p) => p.uid === d.bloque)?.tipo ?? '') !== 'bloque') errores.push('no habla de un bloque de motor');
  if (d.listo !== (d.faltas.length === 0)) errores.push(d.listo ? 'dice listo y le faltan cosas' : 'no está listo y no dice qué le falta');
  for (const f of d.faltas) {
    const p = problemaDeFalta(f, grafo);
    if (p) errores.push(`${f.codigo}: ${p}`);
  }
  if (d.cadena.length !== ESLABONES_MOTOR.length || d.cadena.some((c, i) => c.eslabon !== ESLABONES_MOTOR[i])) errores.push('la cadena no trae los seis eslabones en su orden');
  const ahora = d.cadena.filter((c) => c.estado === 'ahora').length;
  if (d.listo ? d.cadena.some((c) => c.estado !== 'hecho') : ahora !== 1) errores.push(d.listo ? 'dice listo y la cadena no está hecha' : 'la cadena necesita un solo eslabón «ahora»');
  if (!Number.isInteger(d.aMedias) || d.aMedias < (d.listo ? 0 : 1)) errores.push('no cuenta bien los motores a medias');
  return errores;
}
