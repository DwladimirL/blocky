// Contrato del nodo `modelo-vehiculo` (MAPA.md, D-10): el grafo del vehículo y su JSON versionado.
import type { ConfiguracionMotorCilindros, EscapePieza, HelicePieza, IdMaterial, MecanicaMotor, MedidaAjustable, MedidasPieza, RangosRueda, TipoUnion } from './catalogo';
import { esUnionAcople, idMedidaBienFormado, IDS_MATERIAL, MAX_MEDIDAS_POR_PIEZA, problemaDeMedida } from './catalogo';
import type { Uid, Vec3 } from './comunes';
import type { DescarteF18, KitVehiculo } from './kit';
import type { ConfigTransmision, DescarteF19, Giro } from './transmision';
import { girosConSusPiezas } from './transmision';
import type { LogicaVehiculo } from './logica';
import type { MallaPieza } from './malla';
import type { ParejaUnida } from './conectores';
import { idConectorBienFormado, parejaUnidaBienFormada } from './conectores';
import { nombrePiezaBienFormado } from './nombres';
import type { RasgosPieza } from './rasgos';
import { cotasQueValen, problemaDeRasgos } from './rasgos';
import type { IdAcabadoPieza, IdColorPieza } from './aspecto';
import { acabadoBienFormado, colorBienFormado } from './aspecto';
import type { PasosPieza } from './pasos';
import { pasosConCotasQueValen, problemaDePasos } from './pasos';
import type { RelacionPosicion } from './relaciones';
import { relacionesAlDia, relacionesQueValen } from './relaciones';
import type { DescarteF24, MotorPropio, MotorPropioRoto } from './motor-propio';

// F5 (D-38): el nombre de una pieza y el validador de la lógica viven en sus archivos y se reexportan aquí, que es donde se busca todo lo del grafo.
export { nombrePieza, nombresDePiezas, nombrePiezaBienFormado, normalizarNombre, uidDePiezaPorNombre, LARGO_MAX_NOMBRE_PIEZA } from './nombres';
export { logicaBienFormada } from './logica';

export const VERSION_GRAFO = 1;
export const FORMATO_GRAFO = 'blocky.vehiculo';

/** Tamaño de la celda de la grilla, en m. */
export const CELDA_M = 0.5;

/** Parámetros de forma (`piezas-parametricas`, D-21). Solo piezas de estructura. */
export interface ParametrosForma {
  escala: Vec3;
  /** 0 = sin ahusado; 1 = la cara de arriba se reduce a un punto. */
  ahusado: number;
  densidadKgM3: number;
}

/**
 * Un punto de control de la forma esculpida (`esculpido-piezas`, D-29), en m, en el marco local de la pieza.
 * Las esquinas de la caja base son `v0`…`v7` (índice = arriba ? 4 : 0, +x ? 2 : 0, +z ? 1 : 0); los puntos sumados (en una arista o libres en una cara) se llaman `p1`, `p2`…
 */
export interface PuntoControl {
  id: string;
  posicion: Vec3;
  /** Solo en un punto sumado: los ids de los dos extremos de la arista en la que se sumó (al sumarlo). */
  arista?: [string, string];
  /**
   * BL-MOD (campo añadido, opcional): un punto libre dentro de una cara, que la parte en triángulos. Es el id de la cara de la caja base
   * (`x+`, `x-`, `y+`, `y-`, `z+`, `z-`). Un punto lleva `arista` o `cara`, nunca los dos.
   */
  cara?: string;
}

/**
 * Un hueco restado de la pieza (D-29): una caja o un cilindro alineados con los ejes de la pieza. Medidas y posición en m.
 * BL-MOD (variante añadida): `corte`, un corte plano que quita todo lo que queda del lado de `normal` (vector unitario, marco de la pieza)
 * del plano que pasa por `posicion`.
 */
export type Hueco =
  | { id: string; tipo: 'caja'; posicion: Vec3; medidas: Vec3 }
  | { id: string; tipo: 'cilindro'; posicion: Vec3; radio: number; largo: number; eje: 'x' | 'y' | 'z' }
  | { id: string; tipo: 'corte'; posicion: Vec3; normal: Vec3 };

/** La forma esculpida de una pieza de estructura: sus puntos de control y sus huecos. Ausente si la pieza tiene su forma de fábrica o solo parámetros. */
export interface Esculpido {
  puntos: PuntoControl[];
  huecos: Hueco[];
}

/**
 * Cómo se maneja un actuador colocado (D-39). `reposo` y `activo` van en la unidad de su actuador (grados en la bisagra con motor, m en el pistón)
 * y dentro de su recorrido. Con `alternar`, cada pulsación del botón del grupo lo lleva de una a otra; con `mantener`, va a `activo` mientras se sostiene
 * y vuelve a `reposo` al soltar.
 */
export interface ConfiguracionActuador {
  /** Grupo de acción, de 1 a 9 (botones `grupo1`…`grupo9`); null si ningún botón lo mueve. */
  grupo: number | null;
  modo: 'alternar' | 'mantener';
  reposo: number;
  activo: number;
  /**
   * Solo la bisagra con motor (BL-MEC, campo añadido, opcional): con él la bisagra gira sin tope, a `rpm` vueltas por minuto (el signo es el sentido), y no va de reposo a activo.
   * Con `alternar`, cada pulsación del botón la arranca o la para; con `mantener`, gira mientras se sostiene. Parada, sostiene donde quedó. `rpm` no pasa de la velocidad de la pieza.
   */
  giro?: { rpm: number };
}

/** Medida elegida para una rueda (D-43), en m, dentro de los `rangosRueda` de su definición. */
export interface ConfiguracionRueda {
  radioM: number;
  anchoM: number;
  /** BL-MOD parte 7 (aditivo): el radio de la llanta (el aro del centro), en % del radio de la rueda, de 0 a 85. Solo se ve: no cambia la física. Ausente: 60 %. */
  llantaPct?: number;
  /** F24, H12 (aditivo): la goma deportiva agarra más (`FACTOR_GOMA_DEPORTIVA`). Ausente: la de serie, como todos los vehículos de antes. */
  goma?: GomaRueda;
}

export type GomaRueda = 'serie' | 'deportiva';

export interface PiezaColocada {
  uid: Uid;
  /** id de la `DefinicionPieza`. */
  tipo: string;
  /** Centro de la pieza en el marco del vehículo, en m. */
  posicion: Vec3;
  /** Rotación en grados, ángulos de Euler XYZ: al colocar, pasos de 15° (D-21, angle snapping); al mover un grupo, libre de 1 a 90° (D-49). */
  rotacion: Vec3;
  /** true si está en la grilla; false si se colocó libre (free placement). */
  enGrilla: boolean;
  parametros?: ParametrosForma;
  /**
   * Forma esculpida (D-29, campo opcional: un plano anterior sigue cargando). Con ella, la malla, el volumen y la masa salen de los
   * puntos y los huecos; `parametros` solo aporta la densidad (la escala y el ahusado quedaron horneados en los puntos).
   */
  esculpido?: Esculpido;
  /** Material elegido para la pieza (D-31). Si falta, la pieza sigue con su densidad de siempre (D-33: campo añadido, opcional). */
  material?: IdMaterial;
  /** Configuración del motor de cilindros de esta pieza (D-32). Si falta, la de su definición (D-33: campo añadido, opcional). */
  motor?: ConfiguracionMotorCilindros;
  /** Id del grupo soldado (D-25): las piezas con el mismo id se mueven y se quitan juntas y son un solo cuerpo en la física. Ausente si no está soldada. */
  soldadura?: string;
  /** Solo actuadores (D-39, D-33: campo añadido, opcional). Si falta: sin grupo, `alternar`, reposo en el mínimo del recorrido y activo en el máximo. */
  actuador?: ConfiguracionActuador;
  /** Solo ruedas con `rangosRueda` (D-43, campo añadido, opcional). Si falta, la medida del collider de su definición. */
  rueda?: ConfiguracionRueda;
  /**
   * El nombre que el jugador da a la pieza (F5, D-38, D-33: campo añadido, opcional), único en el vehículo; hasta 24 caracteres. La lógica y su texto citan la pieza por él.
   * Si falta, `nombrePieza` da uno estable por defecto: `<nombre del tipo> <n>`. Un nombre repetido o vacío se descarta al leer el plano.
   */
  nombre?: string;
  /**
   * Solo piezas con `acople.escape` (F6, D-40, D-33: campo añadido, opcional): el escape ajustado de esta pieza (largo del péndulo en m y dientes de la rueda de escape).
   * Si falta, el de su definición. Fuera de `RANGOS_ESCAPE`, la física lo recorta y avisa; mal armado, se descarta al leer el plano.
   */
  escape?: EscapePieza;
  /**
   * F10 (D-92, campo añadido, opcional): la pieza está reflejada respecto de su plano X local (la copia espejada de otra del otro lado del plano X = 0 del vehículo).
   * El dibujo la refleja con escala −1 en X local, sus puntos de unión se leen con X local cambiada de signo (`aplicarEspejadaLocal`) y la física invierte el sentido
   * de lo que gira. La forma del catálogo y su `esculpido` no cambian. Ausente = sin reflejar; solo vale `true`.
   */
  espejada?: true;
  /**
   * F10 (D-92, campo añadido, opcional): uid de su pareja del otro lado del plano X = 0 (modo espejo). Recíproca: la gemela apunta de vuelta a esta pieza; nunca a sí misma
   * (`problemasGemelas`). Una gemela rota se descarta al leer el plano y el modo espejo sigue sin ella.
   */
  gemela?: Uid;
  /**
   * F11 (D-95, campo añadido, opcional): la forma de la pieza como malla en milímetros enteros (`src/contratos/malla.ts`). Con ella, la forma, el volumen, la masa
   * (con la densidad de `material` o de `parametros`) y el choque salen de la malla, no del catálogo ni de `esculpido`. Una pieza pasa a malla solo al aplicarle
   * una operación de F11, con aviso. Ausente = la forma de siempre; mal armada, se descarta al leer el plano (`mallasDescartadas`) y la pieza se abre sin ella.
   */
  malla?: MallaPieza;
  /**
   * F12 (D-106, campo añadido, opcional): solo piezas con `DefinicionPieza.cinta`: la velocidad elegida de la cinta (`ConfiguracionCinta`). Ausente: la `porDefectoMs`
   * de su definición. Mal armada, se descarta al leer el plano (`descartarCintasMalArmadas`, `cintasDescartadas`) y la pieza se abre con la de su definición.
   * Sin la bandera `?f12` (D-108), un plano con cinta carga igual y la cinta queda quieta.
   */
  cinta?: ConfiguracionCinta;
  /**
   * F13 (D-121, campo añadido, opcional): la abolladura que dejó un golpe en una prueba y que sigue en el taller hasta «Reparar» (`DanoPieza`). Solo cambia el dibujo:
   * la forma, la masa y el choque son los de siempre. La escribe `ModeloVehiculo` como una operación que se deshace. Mal armada, se descarta al leer el plano
   * (`descartarDanoMalArmado`, `danosDescartados`) y la pieza se abre intacta.
   */
  dano?: DanoPieza;
  /**
   * F13 (D-122, aditivo, BL-T13-CIERRE-A; `VERSION_GRAFO` sigue en 1): el diámetro y el paso de esta hélice colocada, para la hoja Ajustar · Hélice (BL-P11).
   * Ausente: los de su definición (`DefinicionPieza.helice`). Solo en piezas con `helice`.
   * BL-T13-ARREGLOS (resto de BL-VR-16, aditivo, `VERSION_GRAFO` sigue en 1): `sentido`, hacia dónde gira mirada desde atrás; ausente = `derecha`.
   */
  helice?: HelicePieza & { sentido?: SentidoHelice };
  /**
   * F16 (D-143, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): los dibujos de sus caras como receta, para cambiarlos después (`src/contratos/rasgos.ts`). La
   * forma sigue saliendo de `malla`, que es la que ellos producen. Mal armados, o si la malla cambió por otro camino, se descartan al leer el plano
   * (`descartarF16MalArmado`, `rasgosDescartados`) y la pieza conserva su malla.
   */
  rasgos?: RasgosPieza;
  /**
   * F17 (D-149, D-156, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): las medidas elegidas con − y + (id de la medida → valor en su unidad). Ausente, o sin una
   * de ellas: la de fábrica (`medidaDe` de `catalogo.ts`). La que no vale se quita al leer el plano (`descartarF17MalArmado`).
   */
  medidas?: MedidasPieza;
  /** F17 (D-148, D-156, campo añadido, opcional): el id del conjunto al que pertenece (`GrafoVehiculo.conjuntos`). Una pieza está en uno o en ninguno. */
  conjunto?: string;
  /**
   * F19 (D-174, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): lo que se cambió en un acople, una caja, un cardán o un diferencial. Ausente: a la medida del motor y con lo de
   * fábrica. Lo que no vale se quita al leer el plano (`descartarF19MalArmado` de `transmision.ts`).
   */
  transmision?: ConfigTransmision;
  /**
   * F20 (D-189, campos añadidos, opcionales; `VERSION_GRAFO` sigue en 1): el color y el acabado que se le pusieron, por su id (`src/contratos/aspecto.ts`). Ausentes: los de su material. No
   * cambian el peso. Uno que no vale se quita al leer el plano (`descartarF20MalArmado`).
   */
  color?: IdColorPieza;
  acabado?: IdAcabadoPieza;
  /**
   * F23 (D-199, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): lo que se le hizo, en orden, para cambiarlo después (`src/contratos/pasos.ts`). La forma que produjo va en `malla`. Una
   * pieza lleva `rasgos` o `pasos`, nunca los dos. Uno mal armado se quita al leer el plano (`descartarF20MalArmado`) y la pieza conserva su malla.
   */
  pasos?: PasosPieza;
  /**
   * F24 (D-202, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): el motor que se armó en el taller de motores, copiado entero. Solo en la pieza `motor-propio`; ausente, la pieza está
   * sin motor: no empuja ni suena. Uno que no vale se quita al leer el plano (`descartarF24MalArmado` de `src/motor-propio/limpiar.ts`) y la pieza queda.
   */
  motorPropio?: MotorPropio;
  /** F24 (D-207): el motor se rompió en una prueba. Lo escribe `ModeloVehiculo` con el daño de la prueba y lo quita «Reparar»; la copia de `motorPropio` no cambia. */
  motorPropioRoto?: MotorPropioRoto;
}

/**
 * F17 (D-148): un grupo de piezas que se arma en la mesa y que desde afuera se elige, se mueve, se copia y se quita como una sola. No une nada: las piezas se sujetan
 * con sus uniones de siempre, y la física no lo ve. No hay conjuntos dentro de conjuntos.
 */
export interface ConjuntoPiezas {
  /** Único en el vehículo; mismas reglas que el id de un conector (`idConectorBienFormado`). */
  id: string;
  /** Del jugador, o de quien mandó el plano: se trata como texto ajeno, nunca como HTML. Hasta 24 caracteres (`nombreConjuntoBienFormado`). */
  nombre: string;
  /** Su marco en el del vehículo, en m y en grados: con él se encuadra y se gira como una sola. */
  posicion: Vec3;
  rotacion: Vec3;
}

/** El nombre de un conjunto que no trae uno que valga. */
export const NOMBRE_CONJUNTO_POR_DEFECTO = 'Conjunto';

/** Caracteres que no se ven o que cambian el sentido de lectura: no van en un nombre que puede venir de otra persona. */
const INVISIBLES = /[\u0080-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/** ¿Vale como nombre de un conjunto? Como el de una pieza (hasta 24 caracteres, sin caracteres de control) y sin caracteres invisibles. Pura. */
export function nombreConjuntoBienFormado(x: unknown): x is string {
  return nombrePiezaBienFormado(x) && !INVISIBLES.test(x);
}

/** F18: ¿es un texto corto que puede venir de otra persona? No vacío, de hasta `largoMax` caracteres, sin caracteres de control ni invisibles. Pura. */
export function textoAjenoBienFormado(x: unknown, largoMax: number): x is string {
  return typeof x === 'string' && x.trim() !== '' && x.length <= largoMax && !/[\u0000-\u001f\u007f]/.test(x) && !INVISIBLES.test(x);
}

/** Las piezas de un conjunto, en el orden del vehículo. Pura. */
export function piezasDeConjunto(grafo: Pick<GrafoVehiculo, 'piezas'>, id: string): PiezaColocada[] {
  return grafo.piezas.filter((p) => p.conjunto === id);
}

/** El vehículo visto solo con las piezas que cumplen `ver`, con las uniones, los cables y los controles que quedan entre ellas. Para dibujar o tocar una parte; no se guarda. Pura. */
export function vehiculoParcial(grafo: GrafoVehiculo, ver: (p: PiezaColocada) => boolean): GrafoVehiculo {
  const piezas = grafo.piezas.filter(ver);
  const hay = new Set(piezas.map((p) => p.uid));
  const { giros: todos, relaciones: todas, ...resto } = grafo;
  const giros = girosConSusPiezas(todos ?? [], piezas);
  const uniones = grafo.uniones.filter((u) => hay.has(u.a.pieza) && hay.has(u.b.pieza));
  const relaciones = relacionesAlDia(todas ?? [], piezas, uniones);
  return {
    ...resto,
    piezas,
    uniones,
    cables: grafo.cables.filter((c) => hay.has(c.desde) && hay.has(c.hasta)),
    controles: grafo.controles.filter((c) => hay.has(c.pieza)),
    ...(giros.length ? { giros } : {}),
    ...(relaciones.length ? { relaciones } : {}),
  };
}

/** F17 (D-156): algo de los conjuntos o de las medidas que se quitó al leer un plano, y por qué. */
export interface DescarteF17 {
  /** `conjunto`: el conjunto entero. `nombre`: solo su nombre. `pertenencia`: una pieza que decía estar en uno que no existe. `medida`: una medida de una pieza. */
  que: 'conjunto' | 'nombre' | 'pertenencia' | 'medida';
  /** La pieza, en `pertenencia` y `medida`. */
  pieza?: Uid;
  /** En palabras del jugador. No repite texto del plano. */
  motivo: string;
}

/** Por qué un conjunto leído de un plano no vale (sin mirar su nombre ni sus piezas), o null. Pura. */
function problemaDeConjunto(x: unknown): string | null {
  if (!x || typeof x !== 'object') return 'no es un conjunto';
  const c = x as Partial<ConjuntoPiezas>;
  if (!idConectorBienFormado(c.id)) return 'su id no vale';
  if (!esVec3(c.posicion)) return 'no tiene una posición que valga';
  if (!Array.isArray(c.rotacion) || c.rotacion.length !== 3 || !c.rotacion.every((g) => esNumeroEn(g, -360, 360))) return 'no tiene un giro que valga';
  return null;
}

/** Las medidas de una pieza que valen, y por qué se quitaron las demás. Sin las medidas de su tipo (pieza faltante), solo mira la forma del dato. Pura. */
function medidasQueValen(x: unknown, ajustables: readonly MedidaAjustable[] | undefined): { medidas: MedidasPieza | undefined; motivos: string[] } {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { medidas: undefined, motivos: ['sus medidas no se pueden leer'] };
  const entradas = Object.entries(x);
  if (entradas.length > MAX_MEDIDAS_POR_PIEZA) return { medidas: undefined, motivos: ['trae más medidas de las que puede tener una pieza'] };
  const motivos: string[] = [];
  const buenas = entradas.filter(([id, valor]) => {
    const m = ajustables?.find((a) => a.id === id);
    let motivo: string | null = null;
    if (!idMedidaBienFormado(id) || (ajustables && !m)) motivo = 'trae una medida que esa pieza no tiene';
    else if (m) motivo = problemaDeMedida(m, valor);
    else if (!esNumeroEn(valor, -MAX_MEDIDA_ARCHIVO, MAX_MEDIDA_ARCHIVO)) motivo = 'trae una medida que no es un número';
    if (motivo) motivos.push(motivo);
    return motivo === null;
  });
  return { medidas: buenas.length ? (Object.fromEntries(buenas) as MedidasPieza) : undefined, motivos };
}

/** Tope de una medida de una pieza que ya no está en el catálogo: solo corta lo absurdo. */
const MAX_MEDIDA_ARCHIVO = 10000;

/**
 * F17 (D-156): quita lo que venga mal armado de los conjuntos y las medidas de un vehículo ya leído, y lo cuenta en `descartesF17`. Un conjunto con id, posición o giro que
 * no valen, con el id repetido (gana el primero) o sin piezas se quita entero; con un nombre que no vale, se queda como «Conjunto». Una pieza que dice estar en un
 * conjunto que no existe queda suelta de él. Una medida fuera de sus límites o de su paso se quita y vuelve a la de fábrica. `medidasDe` da las de un tipo, o
 * `undefined` si el tipo no está en el catálogo. Nada de esto quita una pieza ni una unión. Sin descartes, devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarF17MalArmado(r: ResultadoLectura, medidasDe: (tipo: string) => readonly MedidaAjustable[] | undefined): ResultadoLectura {
  if (!r.ok) return r;
  const descartesF17: DescarteF17[] = [];
  const conPiezas = new Set<unknown>(r.grafo.piezas.map((p) => p.conjunto));
  const validos = new Map<string, ConjuntoPiezas>();
  const leidos: unknown = r.grafo.conjuntos;
  if (leidos !== undefined && !Array.isArray(leidos)) descartesF17.push({ que: 'conjunto', motivo: 'la lista de conjuntos no se puede leer' });
  for (const x of Array.isArray(leidos) ? leidos : []) {
    const c = x as ConjuntoPiezas;
    const motivo = problemaDeConjunto(x) ?? (validos.has(c.id) ? 'su id está repetido' : conPiezas.has(c.id) ? null : 'no tiene piezas');
    if (motivo !== null) {
      descartesF17.push({ que: 'conjunto', motivo });
      continue;
    }
    const conNombre = nombreConjuntoBienFormado(c.nombre);
    if (!conNombre) descartesF17.push({ que: 'nombre', motivo: 'el nombre de un conjunto no se puede usar' });
    validos.set(c.id, conNombre ? c : { ...c, nombre: NOMBRE_CONJUNTO_POR_DEFECTO });
  }
  const piezas = r.grafo.piezas.map((p) => {
    let q = p;
    if (p.conjunto !== undefined && !validos.has(p.conjunto)) {
      descartesF17.push({ que: 'pertenencia', pieza: p.uid, motivo: 'su conjunto no existe' });
      const { conjunto: _quitado, ...resto } = q;
      q = resto;
    }
    if (p.medidas !== undefined) {
      const { medidas, motivos } = medidasQueValen(p.medidas, medidasDe(p.tipo));
      if (motivos.length) {
        for (const motivo of motivos) descartesF17.push({ que: 'medida', pieza: p.uid, motivo });
        const { medidas: _quitadas, ...resto } = q;
        q = medidas ? { ...resto, medidas } : resto;
      }
    }
    return q;
  });
  if (!descartesF17.length) return r;
  const { conjuntos: _antes, ...grafo } = r.grafo;
  return { ...r, grafo: { ...grafo, piezas, ...(validos.size ? { conjuntos: [...validos.values()] } : {}) }, descartesF17 };
}

/** F17 (D-156): el aviso al abrir un plano que perdió conjuntos o medidas: «» si no perdió nada. Pura. */
export function motivoDescartesF17(r: ResultadoLectura): string {
  if (!r.ok || !r.descartesF17?.length) return '';
  const cuantas = (que: DescarteF17['que']) => r.descartesF17!.filter((d) => d.que === que);
  const medidas = new Set(cuantas('medida').map((d) => d.pieza)).size;
  const conjuntos = cuantas('conjunto');
  const frases: string[] = [];
  if (medidas === 1) frases.push(`Una pieza traía una medida que no vale (${cuantas('medida')[0]!.motivo}): vuelve a la de fábrica.`);
  if (medidas > 1) frases.push(`${medidas} piezas traían medidas que no valen: vuelven a las de fábrica.`);
  if (conjuntos.length === 1) frases.push(`Un conjunto no se pudo leer (${conjuntos[0]!.motivo}): sus piezas siguen ahí, sueltas de él.`);
  if (conjuntos.length > 1) frases.push(`${conjuntos.length} conjuntos no se pudieron leer: sus piezas siguen ahí, sueltas de ellos.`);
  if (!conjuntos.length && cuantas('pertenencia').length) frases.push('Unas piezas eran de un conjunto que no está: siguen ahí, sueltas de él.');
  if (cuantas('nombre').length) frases.push(`Un nombre de conjunto no se podía usar: ahora se llama «${NOMBRE_CONJUNTO_POR_DEFECTO}».`);
  return frases.join(' ');
}

/**
 * BL-T13-ARREGLOS: el sentido de giro de una hélice, mirada desde atrás (desde la popa hacia la proa): `derecha` = horario (la de siempre), `izquierda` =
 * antihorario. Cambia hacia dónde gira en el dibujo; el empuje es el mismo (el paso de la hélice se fabrica para su sentido).
 */
export type SentidoHelice = 'derecha' | 'izquierda';

/** Los sentidos que se pueden elegir. */
export const SENTIDOS_HELICE: readonly SentidoHelice[] = ['derecha', 'izquierda'];

/** Un sentido leído de un plano: el que trae si es válido; si no, `derecha` (la de siempre). Pura. */
export function sentidoHeliceValido(x: unknown): SentidoHelice {
  return x === 'izquierda' ? 'izquierda' : 'derecha';
}

/** F13 (D-121): cuánto está abollada una pieza (más de 0, hasta 1) y dónde, en m en el marco local de la pieza. La misma forma que `AbolladuraPieza` de `dano.ts`, sin el uid. */
export interface DanoPieza {
  abolladura: number;
  punto: Vec3;
}

/** ¿Está bien armado el `dano` de una pieza? Abolladura de más de 0 a 1 y punto numérico. Pura. */
export function danoPiezaBienFormado(x: unknown): x is DanoPieza {
  if (!x || typeof x !== 'object') return false;
  const d = x as Partial<DanoPieza>;
  return typeof d.abolladura === 'number' && Number.isFinite(d.abolladura) && d.abolladura > 0 && d.abolladura <= 1 && esVec3(d.punto);
}

/**
 * Quita el daño mal armado de un vehículo ya leído (F13, D-121): el `dano` de una pieza que no pasa `danoPiezaBienFormado` y el `rota` de una unión que no es `true`.
 * Lista en `danosDescartados` los uids de esas piezas y uniones; el resto del resultado no cambia. Sin descartes, devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarDanoMalArmado(r: ResultadoLectura): ResultadoLectura {
  return descartarDano(r);
}

/** F16 (D-143): una pieza que perdió sus `rasgos` al leer el plano, y por qué (`problemaDeRasgos`). */
export interface RasgosDescartados {
  pieza: Uid;
  motivo: string;
}

/**
 * Quita lo de F16 que venga mal armado en un vehículo ya leído: los `rasgos` de una pieza que no pasan `problemaDeRasgos` (la pieza conserva su malla; van a
 * `rasgosDescartados` con su motivo) y el `conector` de una unión que no pasa `parejaUnidaBienFormada` (la unión sigue igual; su uid va a `conectoresDescartados`).
 * El resto del resultado no cambia. Sin descartes, devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarF16MalArmado(r: ResultadoLectura): ResultadoLectura {
  if (!r.ok) return r;
  const rasgosDescartados: RasgosDescartados[] = [];
  const conectoresDescartados: Uid[] = [];
  const piezas = r.grafo.piezas.map((p) => {
    if (p.rasgos === undefined) return p;
    const motivo = problemaDeRasgos(p.rasgos, p.malla);
    if (motivo === null) return p;
    rasgosDescartados.push({ pieza: p.uid, motivo });
    const { rasgos: _quitados, ...resto } = p;
    return resto;
  });
  const uniones = r.grafo.uniones.map((u) => {
    if (u.conector === undefined || parejaUnidaBienFormada(u.conector, u)) return u;
    conectoresDescartados.push(u.uid);
    const { conector: _quitado, ...resto } = u;
    return resto;
  });
  if (!rasgosDescartados.length && !conectoresDescartados.length) return r;
  return {
    ...r,
    grafo: { ...r.grafo, piezas, uniones },
    ...(rasgosDescartados.length ? { rasgosDescartados } : {}),
    ...(conectoresDescartados.length ? { conectoresDescartados } : {}),
  };
}

/** F16 (D-143): el aviso al abrir un plano que perdió dibujos: «» si no perdió ninguno. Lo del `conector` no se avisa: la unión es la misma. Pura. */
export function motivoRasgosDescartados(r: ResultadoLectura): string {
  if (!r.ok || !r.rasgosDescartados?.length) return '';
  const [primero, ...mas] = r.rasgosDescartados;
  return mas.length === 0
    ? `Los dibujos de una pieza ya no se pueden cambiar (${primero!.motivo}): la pieza conserva su forma.`
    : `Los dibujos de ${mas.length + 1} piezas ya no se pueden cambiar: las piezas conservan su forma.`;
}

/** F20, F22 y F23 (BL-T20-CONTRATOS): algo que se quitó al leer un plano, y por qué. */
export interface DescarteF20 {
  /** `relacion`: la relación entera. `en-relacion`: solo un dato suyo, y ella sigue. */
  que: 'relacion' | 'en-relacion' | 'color' | 'acabado' | 'cota' | 'pasos';
  /** La pieza, en lo que es de una. */
  pieza?: Uid;
  /** En palabras del jugador. No repite texto del plano. */
  motivo: string;
}

/**
 * Comprueba lo de F20, F22 y F23 de un vehículo ya leído, después de `descartarF16MalArmado`. Una relación que no vale se quita (gana la primera de dos con el mismo id); un color o un acabado
 * que el juego no tiene vuelven a los del material; una cota que no vale se quita y su dibujo sigue; los pasos que ya no son los de su malla se quitan enteros y la pieza conserva su forma. Nada
 * de esto quita una pieza ni una unión. Sin descartes, devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarF20MalArmado(r: ResultadoLectura): ResultadoLectura {
  if (!r.ok) return r;
  const descartesF20: DescarteF20[] = [];
  const relaciones = relacionesQueValen(r.grafo, (motivo, entera) => descartesF20.push({ que: entera ? 'relacion' : 'en-relacion', motivo }));
  const piezas = r.grafo.piezas.map((p) => {
    let q = p;
    if (p.color !== undefined && !colorBienFormado(p.color)) {
      descartesF20.push({ que: 'color', pieza: p.uid, motivo: 'es un color que el juego no tiene' });
      const { color: _quitado, ...resto } = q;
      q = resto;
    }
    if (p.acabado !== undefined && !acabadoBienFormado(p.acabado)) {
      descartesF20.push({ que: 'acabado', pieza: p.uid, motivo: 'es un acabado que el juego no tiene' });
      const { acabado: _quitado, ...resto } = q;
      q = resto;
    }
    if (p.pasos !== undefined) {
      const motivo = problemaDePasos(p.pasos, p.malla);
      if (motivo !== null) {
        descartesF20.push({ que: 'pasos', pieza: p.uid, motivo });
        const { pasos: _quitados, ...resto } = q;
        q = resto;
      } else {
        const { lista, motivos } = pasosConCotasQueValen(p.pasos.lista);
        for (const m of motivos) descartesF20.push({ que: 'cota', pieza: p.uid, motivo: m });
        const { rasgos: _viejos, ...resto } = q;
        if (lista !== p.pasos.lista || p.rasgos !== undefined) q = { ...resto, pasos: { ...p.pasos, lista: [...lista] } };
      }
    }
    if (q.rasgos !== undefined && p.rasgos !== undefined) {
      const { lista, motivos } = cotasQueValen(p.rasgos.lista);
      for (const motivo of motivos) descartesF20.push({ que: 'cota', pieza: p.uid, motivo });
      if (lista !== p.rasgos.lista) q = { ...q, rasgos: { ...p.rasgos, lista: [...lista] } };
    }
    return q;
  });
  if (!descartesF20.length && piezas.every((p, i) => p === r.grafo.piezas[i])) return r;
  const { relaciones: _antes, ...grafo } = r.grafo;
  return { ...r, grafo: { ...grafo, piezas, ...(relaciones.length ? { relaciones } : {}) }, ...(descartesF20.length ? { descartesF20 } : {}) };
}

/** El aviso al abrir un plano que perdió algo de F20, F22 o F23: «» si no perdió nada que se note. Pura. */
export function motivoDescartesF20(r: ResultadoLectura): string {
  if (!r.ok || !r.descartesF20?.length) return '';
  const cuantos = (que: DescarteF20['que']) => r.descartesF20!.filter((d) => d.que === que);
  const piezasCon = (...que: DescarteF20['que'][]) => new Set(que.flatMap(cuantos).map((d) => d.pieza)).size;
  const frases: string[] = [];
  const relaciones = cuantos('relacion');
  if (relaciones.length === 1) frases.push(`Una relación no se pudo leer (${relaciones[0]!.motivo}): sus piezas siguen en su sitio.`);
  if (relaciones.length > 1) frases.push(`${relaciones.length} relaciones no se pudieron leer: sus piezas siguen en su sitio.`);
  const aspecto = piezasCon('color', 'acabado');
  if (aspecto) frases.push(`${aspecto === 1 ? 'Una pieza traía un color o un acabado' : `${aspecto} piezas traían colores o acabados`} que el juego no tiene: ${aspecto === 1 ? 'vuelve al' : 'vuelven al'} de su material.`);
  const pasos = cuantos('pasos');
  if (pasos.length === 1) frases.push(`Los pasos de una pieza ya no se pueden cambiar (${pasos[0]!.motivo}): la pieza conserva su forma.`);
  if (pasos.length > 1) frases.push(`Los pasos de ${pasos.length} piezas ya no se pueden cambiar: las piezas conservan su forma.`);
  const cotas = cuantos('cota').length;
  if (cotas) frases.push(`${cotas === 1 ? 'Una medida de un dibujo no se pudo leer' : `${cotas} medidas de los dibujos no se pudieron leer`}: el dibujo conserva su forma.`);
  // `en-relacion` no se dice: la relación es la misma.
  return frases.join(' ');
}

function descartarDano(r: ResultadoLectura): ResultadoLectura {
  if (!r.ok) return r;
  const danosDescartados: Uid[] = [];
  const piezas = r.grafo.piezas.map((p) => {
    if (p.dano === undefined || danoPiezaBienFormado(p.dano)) return p;
    danosDescartados.push(p.uid);
    const { dano: _quitado, ...resto } = p;
    return resto;
  });
  const uniones = r.grafo.uniones.map((u) => {
    if (u.rota === undefined || (u.rota as unknown) === true) return u;
    danosDescartados.push(u.uid);
    const { rota: _quitada, ...resto } = u;
    return resto;
  });
  if (!danosDescartados.length) return r;
  return { ...r, grafo: { ...r.grafo, piezas, uniones }, danosDescartados };
}

/** F13 (D-121): las uniones del grafo que siguen unidas (sin `rota`). La física de la prueba siguiente usa solo estas; las rotas se dibujan en rojo en el taller. Pura. */
export function unionesSinRomper<U extends Pick<Union, 'rota'>>(uniones: readonly U[]): U[] {
  return uniones.filter((u) => u.rota !== true);
}

/** F12 (D-106): la velocidad de la superficie de una cinta colocada, en m/s, a lo largo del +Z local de la pieza; negativa corre al revés. */
export interface ConfiguracionCinta {
  velocidadMs: number;
}

/**
 * ¿Está bien armada la `cinta` de una pieza? Un objeto con `velocidadMs` numérica y, si se da el rango de su definición (`CintaPieza.velocidadMs`), dentro de él.
 * Pura.
 */
export function cintaBienFormada(x: unknown, rango?: [number, number]): x is ConfiguracionCinta {
  if (!x || typeof x !== 'object') return false;
  const v = (x as { velocidadMs?: unknown }).velocidadMs;
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  return !rango || (v >= rango[0] && v <= rango[1]);
}

/**
 * Quita la `cinta` mal armada de las piezas de un vehículo ya leído (F12, D-106) y lista sus uids en `cintasDescartadas`; el resto del resultado no cambia, y lo de
 * F11 (`malla`, `mallasDescartadas`) tampoco. `rangoDe(tipo)` da el rango de velocidad de la definición (o undefined: solo se comprueba que sea un número).
 * Una pieza cuya definición no es una cinta pierde su `cinta` igual (no la usaría nadie). Sin descartes, devuelve el mismo resultado. Pura: no cambia la entrada.
 */
export function descartarCintasMalArmadas(
  r: ResultadoLectura,
  esCinta: (tipo: string) => boolean,
  rangoDe?: (tipo: string) => [number, number] | undefined,
): ResultadoLectura {
  if (!r.ok) return r;
  const cintasDescartadas: Uid[] = [];
  const piezas = r.grafo.piezas.map((p) => {
    if (p.cinta === undefined) return p;
    if (esCinta(p.tipo) && cintaBienFormada(p.cinta, rangoDe?.(p.tipo))) return p;
    cintasDescartadas.push(p.uid);
    const { cinta: _quitada, ...resto } = p;
    return resto;
  });
  if (!cintasDescartadas.length) return r;
  return { ...r, grafo: { ...r.grafo, piezas }, cintasDescartadas };
}

/** F10 (D-90): el id de punto de un extremo de unión que no es un punto del catálogo sino un punto libre de la superficie, en `Union.ancla`. */
export const PUNTO_LIBRE = 'libre';

export interface ExtremoUnion {
  pieza: Uid;
  /** id del punto de unión del catálogo de la pieza, o `PUNTO_LIBRE` (F10, D-90): un punto cualquiera de su superficie, en `Union.ancla`. */
  punto: string;
  /**
   * F10 (D-90, campo añadido, opcional; solo con `punto: 'libre'`): la normal de la cara de esta pieza en el ancla, unitaria y hacia afuera de la pieza,
   * en el marco del vehículo tal como se armó (como `ancla`). Ausente: la del raycast no se guardó y quien la necesite la mide de nuevo.
   */
  normal?: Vec3;
}

export interface Union {
  uid: Uid;
  tipo: TipoUnion;
  a: ExtremoUnion;
  b: ExtremoUnion;
  /**
   * BL-MEC (campos añadidos, opcionales; uniones móviles hechas con «Unir»). `ancla`: el punto de giro o de arranque, en m en el marco del vehículo tal como se armó;
   * si falta, la posición del punto `a`. `eje`: la dirección de la bisagra o de la corredera (vector unitario en el marco del vehículo); si falta, la normal del punto `a`.
   * F10 (D-90): una unión `fija` también puede llevar `ancla`; es obligatoria si un extremo es `PUNTO_LIBRE` (el punto de la superficie donde se apoyó, `encaje-superficie`),
   * y entonces es ese punto (en una bisagra o corredera en un punto libre, también su punto de giro o de arranque).
   */
  ancla?: Vec3;
  eje?: Vec3;
  /** Solo `corredera`: [mínimo, máximo] de lo que se desliza la pieza `b` respecto de la `a`, en m, desde como se armó (0). mínimo ≤ 0 ≤ máximo. */
  recorrido?: [number, number];
  /**
   * F13 (D-121, campo añadido, opcional): la unión se cortó por un golpe en una prueba (D-111). Sigue en el grafo, en rojo en el taller, y no une en la prueba siguiente
   * (`unionesSinRomper`) hasta «Reparar», que la quita. Solo vale `true`; ausente, une como siempre.
   */
  rota?: true;
  /**
   * F16 (D-138, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): los conectores que encajaron, para volver a encontrarlos. No cambia lo que une ni cómo se mueve.
   * Ausente: una unión como las de siempre. Mal armado, se descarta solo él al leer el plano (`descartarF16MalArmado`).
   */
  conector?: ParejaUnida;
  /**
   * F19 (D-178, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): esta articulación se mueve también al manejar. La pone «Unir» desde F19; ausente, queda rígida fuera del
   * banco, como siempre. Que la lleve no basta: `mecanismos-vivos` puede dejarla rígida igual, y dice por qué (`src/contratos/vivos.ts`).
   */
  viva?: true;
}

/** Tope del recorrido de una corredera que acepta un archivo, en m. */
export const MAX_RECORRIDO_CORREDERA_M = 10;

/** ¿Son bien armados los campos BL-MEC de una unión (`ancla`, `eje`, `recorrido`)? Los que falten no cuentan. Valida la forma del dato, no si el lazo se puede cerrar. */
export function camposUnionBienFormados(u: Pick<Union, 'tipo' | 'ancla' | 'eje' | 'recorrido'>): boolean {
  if (u.ancla !== undefined && !esVec3(u.ancla)) return false;
  if (u.eje !== undefined && !(esVec3(u.eje) && Math.abs(Math.hypot(...u.eje) - 1) < 1e-3)) return false;
  if (u.recorrido !== undefined) {
    const r = u.recorrido;
    if (u.tipo !== 'corredera' || !Array.isArray(r) || r.length !== 2) return false;
    if (!esNumeroEn(r[0], -MAX_RECORRIDO_CORREDERA_M, 0) || !esNumeroEn(r[1], 0, MAX_RECORRIDO_CORREDERA_M) || !(r[1] > r[0])) return false;
  }
  return true;
}

/** ¿Está bien la `normal` de un extremo (F10)? Ausente, siempre; presente, solo en un extremo `PUNTO_LIBRE` y unitaria. Pura. */
export function normalExtremoBienFormada(e: ExtremoUnion): boolean {
  return e.normal === undefined || (e.punto === PUNTO_LIBRE && esUnitario(e.normal));
}

/** ¿Tiene esta unión algún extremo en un punto libre (F10, D-90)? */
export function esUnionEnPuntoLibre(u: Pick<Union, 'a' | 'b'>): boolean {
  return u.a.punto === PUNTO_LIBRE || u.b.punto === PUNTO_LIBRE;
}

/**
 * ¿Son bien armados los campos F10 de una unión (D-90)? Una unión sin extremo libre y sin `normal` en sus extremos vale siempre (las de antes).
 * Con un extremo `PUNTO_LIBRE`: lleva `ancla` (Vec3 finito) y no es un acople (engranaje, correa, leva: esos unen puntos del catálogo). Lo normal es `fija`;
 * también vale una bisagra, corredera o rótula (una rueda con su eje sobre una cara esculpida, criterio 14 de F10), con su `eje` y `recorrido` como en BL-MEC.
 * `normal` solo en un extremo libre, unitaria. Pura.
 */
export function unionLibreBienFormada(u: Pick<Union, 'tipo' | 'a' | 'b' | 'ancla' | 'eje' | 'recorrido'>): boolean {
  if (!normalExtremoBienFormada(u.a) || !normalExtremoBienFormada(u.b)) return false;
  if (!esUnionEnPuntoLibre(u)) return true;
  return !esUnionAcople(u.tipo) && u.ancla !== undefined && esVec3(u.ancla);
}

/** Una unión entera bien armada: los campos BL-MEC (`camposUnionBienFormados`) y los de F10 (`unionLibreBienFormada`). Pura. */
export function unionBienFormada(u: Union): boolean {
  return camposUnionBienFormados(u) && unionLibreBienFormada(u);
}

// — Simetría (F10, D-92) —

/** Cambia el signo de X de un vector (posición o dirección) en el marco del vehículo: el reflejo respecto del plano X = 0. Sin −0. Pura. */
export function espejarVec3(v: Vec3): Vec3 {
  return [v[0] === 0 ? 0 : -v[0], v[1], v[2]];
}

/**
 * La pose reflejada respecto del plano X = 0 del vehículo, la misma para simetría, encaje y dibujo. Con M = diag(−1, 1, 1): M·Rx(a)·M = Rx(a), M·Ry(b)·M = Ry(−b),
 * M·Rz(c)·M = Rz(−c), así que los ángulos de Euler XYZ (`PiezaColocada.rotacion`, grados) pasan de (a, b, c) a (a, −b, −c), y como el reflejo queda a la derecha
 * del giro (M·R = R'·M), la pieza reflejada alterna su marca `espejada`. Aplicarla dos veces da la pose de partida. Pura.
 */
export function poseEspejada(p: { posicion: Vec3; rotacion: Vec3; espejada?: boolean }): { posicion: Vec3; rotacion: Vec3; espejada: boolean } {
  const neg = (x: number) => (x === 0 ? 0 : -x);
  return { posicion: espejarVec3(p.posicion), rotacion: [p.rotacion[0], neg(p.rotacion[1]), neg(p.rotacion[2])], espejada: !p.espejada };
}

/** Un punto o una normal del marco local de la pieza (por ejemplo `PuntoUnionDef.posicion`) tal como queda en una pieza `espejada`: X local con signo cambiado. Pura. */
export function aplicarEspejadaLocal(v: Vec3, espejada: boolean | undefined): Vec3 {
  return espejada ? espejarVec3(v) : [v[0], v[1], v[2]];
}

/** Un problema de las gemelas de un grafo: la pieza `pieza` apunta a `gemela`, que no existe, es ella misma o no apunta de vuelta. */
export interface ProblemaGemela {
  pieza: Uid;
  gemela: Uid;
  motivo: 'no existe' | 'es ella misma' | 'no es recíproca';
}

/** Las gemelas rotas del grafo (D-92): vacío si todas existen, son recíprocas y ninguna apunta a sí misma. Pura. */
export function problemasGemelas(grafo: Pick<GrafoVehiculo, 'piezas'>): ProblemaGemela[] {
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const r: ProblemaGemela[] = [];
  for (const p of grafo.piezas) {
    if (p.gemela === undefined) continue;
    const g = p.gemela;
    if (typeof g !== 'string' || !porUid.has(g)) r.push({ pieza: p.uid, gemela: String(g), motivo: 'no existe' });
    else if (g === p.uid) r.push({ pieza: p.uid, gemela: g, motivo: 'es ella misma' });
    else if (porUid.get(g)!.gemela !== p.uid) r.push({ pieza: p.uid, gemela: g, motivo: 'no es recíproca' });
  }
  return r;
}

/** Cable de energía de una fuente (batería o generador) a un consumidor. */
export interface Cable {
  uid: Uid;
  desde: Uid;
  hasta: Uid;
}

/** Acciones de manejo a las que se asigna una pieza activa. */
export type AccionControl = 'acelerar' | 'girar' | 'frenar' | 'empujar' | 'cabeceo' | 'alabeo' | 'guinada';

export interface AsignacionControl {
  pieza: Uid;
  accion: AccionControl;
  invertir: boolean;
}

export interface GrafoVehiculo {
  nombre: string;
  piezas: PiezaColocada[];
  uniones: Union[];
  cables: Cable[];
  controles: AsignacionControl[];
  /** Solo en el banco de pruebas (D-44): el uid de la pieza que queda fija a la mesa. Ausente fuera del banco o si no se eligió. */
  anclaBanco?: Uid;
  /**
   * La lógica programable del jugador (F5, D-38, D-33: campo añadido, opcional): un grafo de bloques que cita las piezas por `uid`. Solo cambia por `ModeloVehiculo`;
   * probar el vehículo no la modifica (D-11). Ausente si el vehículo no tiene lógica; un plano de F4 sigue cargando igual y `VERSION_GRAFO` no sube.
   */
  logica?: LogicaVehiculo;
  /**
   * F17 (D-148, D-156, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): los conjuntos armados en la mesa; sus piezas los nombran con `PiezaColocada.conjunto`. Ausente si
   * no hay ninguno. Mal armados, se descartan al leer el plano (`descartarF17MalArmado`).
   */
  conjuntos?: ConjuntoPiezas[];
  /**
   * F18 (D-159, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): las etapas con que se arma este vehículo. Con él, el vehículo es un kit y también uno normal: abre, se
   * prueba y se comparte igual. Se lee con `etapasDe` (`src/contratos/kit.ts`), que lo ajusta a las piezas de ahora. Mal armado, se descarta al leer (`descartarF18MalArmado`).
   */
  kit?: KitVehiculo;
  /**
   * F19 (D-173, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): los giros que no sostienen nada, el extremo lejano de un cardán y los semiejes. Ausente si no hay ninguno. Uno
   * que no vale se quita al leer el plano (`descartarF19MalArmado`).
   */
  giros?: Giro[];
  /** F19 (D-180, campo añadido, opcional): la transmisión de este vehículo no se rompe por más que se le exija. Ausente: se puede romper. */
  irrompible?: true;
  /**
   * F19 (D-178, campo añadido, opcional): el jugador ya decidió qué articulaciones van rígidas: tocó «Dejar igual» en un plano de antes o «Rígida al manejar». Ausente, y con
   * articulaciones sin `viva`, el plano es de antes y se ofrece soltarlas.
   */
  vivasDecididas?: true;
  /**
   * F22 (D-193, campo añadido, opcional; `VERSION_GRAFO` sigue en 1): dónde queda cada pieza respecto de otra (`src/contratos/relaciones.ts`). No unen nada: la física no las ve. Ausente si no hay
   * ninguna. Una que no vale se quita al leer el plano (`descartarF20MalArmado`).
   */
  relaciones?: RelacionPosicion[];
}

/** Forma del JSON guardado. `version` sube cuando cambia el grafo; los planos viejos se migran al cargar. */
export interface GrafoSerializado {
  formato: typeof FORMATO_GRAFO;
  version: number;
  grafo: GrafoVehiculo;
}

/** Resultado de leer un JSON de vehículo. */
export type ResultadoLectura =
  | {
      ok: true;
      grafo: GrafoVehiculo;
      /** Piezas cuyo tipo ya no está en el catálogo: se cargan como «pieza faltante», visibles. */
      faltantes: Uid[];
      /** Piezas cuya forma esculpida venía rota (puntos que no son números, huecos sin medidas…): se abren sin esculpir. */
      esculpidosDescartados?: Uid[];
      /**
       * Piezas cuyo material, motor (o solo su `mecanica`, F6), escape, actuador, medida de rueda o nombre venían mal armados (el nombre, también si estaba vacío o repetido: gana la primera pieza): se abren sin ese campo.
       * Si la lógica venía mal armada y se descartó entera, la lista lleva además `UID_LOGICA_DESCARTADA` (no es el uid de ninguna pieza).
       */
      camposDescartados?: Uid[];
      /** F11 (D-95): piezas cuya `malla` venía mal armada (`mallaBienFormada`): se abren sin malla, con su forma de catálogo o esculpida. */
      mallasDescartadas?: Uid[];
      /** F12 (D-106): piezas cuya `cinta` venía mal armada (`cintaBienFormada`) o que no son una cinta: se abren con la velocidad de su definición. */
      cintasDescartadas?: Uid[];
      /** F13 (D-121): piezas con `dano` mal armado y uniones con `rota` que no es `true` (`descartarDanoMalArmado`): se abren intactas. */
      danosDescartados?: Uid[];
      /** F16 (D-143): piezas cuyos `rasgos` venían mal armados o ya no eran los de su malla, con el motivo: conservan su malla (`motivoRasgosDescartados`). */
      rasgosDescartados?: RasgosDescartados[];
      /** F16 (D-138): uniones cuyo `conector` venía mal armado: siguen uniendo igual, sin él. */
      conectoresDescartados?: Uid[];
      /** F17 (D-156): lo que se quitó de los conjuntos y de las medidas de las piezas, con su motivo (`motivoDescartesF17`). */
      descartesF17?: DescarteF17[];
      /** F18 (D-159): el kit que se quitó por venir roto, o el nombre de una etapa que no valía, con su motivo (`motivoDescartesF18` de `kit.ts`). */
      descartesF18?: DescarteF18[];
      /** F19: lo que se quitó de los giros, los ajustes de transmisión, `viva` e `irrompible`, con su motivo (`motivoDescartesF19` de `transmision.ts`). */
      descartesF19?: DescarteF19[];
      /** F20, F22 y F23: lo que se quitó de las relaciones, el color, el acabado, los pasos y las cotas, con su motivo (`motivoDescartesF20`). */
      descartesF20?: DescarteF20[];
      /** F24 (D-202): lo que se quitó de los motores propios, con su motivo (`motivoDescartesF24` de `motor-propio.ts`). */
      descartesF24?: DescarteF24[];
      /** true si el plano traía una lógica mal armada: se abrió sin ella (`grafo.logica` ausente). Va junto a `UID_LOGICA_DESCARTADA` en `camposDescartados`. */
      logicaDescartada?: boolean;
      /**
       * F10 (D-90): uniones en un punto libre que venían mal armadas (sin `ancla`, un acople, o con `eje` o `recorrido` mal armados): se quitan enteras, porque sin su ancla no dicen
       * dónde unen; la pieza queda suelta con el aviso de siempre. Una `normal` mal armada solo se quita ella (la unión sigue).
       */
      unionesDescartadas?: Uid[];
      /** true si vino de una versión anterior y se migró. */
      migrado: boolean;
      /** true si no se pudo migrar: se abre en solo lectura con `motivo`. */
      soloLectura: boolean;
      motivo?: string;
    }
  | { ok: false; motivo: string };

/** Lo que `leerGrafo` añade a `camposDescartados` cuando descarta la lógica entera (F5): un marcador, no el uid de una pieza. */
export const UID_LOGICA_DESCARTADA = '#logica';

export function grafoVacio(nombre = 'Vehículo sin nombre'): GrafoVehiculo {
  return { nombre, piezas: [], uniones: [], cables: [], controles: [] };
}

const esVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100);
const esUnitario = (v: unknown): v is Vec3 => esVec3(v) && Math.abs(Math.hypot(...v) - 1) < 1e-3;
const esTexto = (t: unknown): t is string => typeof t === 'string' && t.length > 0 && t.length <= 16;

/** Tope de puntos de control y de huecos por pieza (el teléfono tiene que aguantar la malla y los colliders). */
export const MAX_PUNTOS_CONTROL = 24;
export const MAX_HUECOS = 4;
/** BL-MOD: tope de cortes planos por pieza (no cuentan entre los `MAX_HUECOS`: un corte no reparte el choque en más formas). */
export const MAX_CORTES = 6;

/**
 * ¿Es una forma esculpida bien armada? Valida solo la forma del dato (números finitos, ids únicos, ocho esquinas, medidas positivas);
 * si la forma geométrica es válida (sin caras invertidas) lo dice `construirEsculpido`.
 */
export function esculpidoBienFormado(x: unknown): x is Esculpido {
  if (!x || typeof x !== 'object') return false;
  const e = x as Partial<Esculpido>;
  if (!Array.isArray(e.puntos) || !Array.isArray(e.huecos)) return false;
  if (e.puntos.length < 8 || e.puntos.length > MAX_PUNTOS_CONTROL || e.huecos.length > MAX_HUECOS + MAX_CORTES) return false;
  if (e.huecos.filter((h) => h?.tipo === 'corte').length > MAX_CORTES || e.huecos.filter((h) => h?.tipo !== 'corte').length > MAX_HUECOS) return false;
  const ids = new Set<string>();
  for (const p of e.puntos) {
    if (!p || typeof p !== 'object' || !esTexto(p.id) || !esVec3(p.posicion) || ids.has(p.id)) return false;
    ids.add(p.id);
    if (p.arista !== undefined && !(Array.isArray(p.arista) && p.arista.length === 2 && p.arista.every(esTexto))) return false;
    if (p.cara !== undefined && !(esTexto(p.cara) && p.arista === undefined)) return false;
  }
  for (let i = 0; i < 8; i++) if (!ids.has(`v${i}`)) return false;
  const idsHueco = new Set<string>();
  for (const h of e.huecos) {
    if (!h || typeof h !== 'object' || !esTexto(h.id) || idsHueco.has(h.id) || !esVec3(h.posicion)) return false;
    idsHueco.add(h.id);
    if (h.tipo === 'caja') {
      if (!esVec3(h.medidas) || h.medidas.some((m) => !(m > 0))) return false;
    } else if (h.tipo === 'cilindro') {
      if (!(Number.isFinite(h.radio) && h.radio > 0 && Number.isFinite(h.largo) && h.largo > 0) || !['x', 'y', 'z'].includes(h.eje)) return false;
    } else if (h.tipo === 'corte') {
      if (!(esVec3(h.normal) && Math.abs(Math.hypot(...h.normal) - 1) < 1e-3)) return false;
    } else return false;
  }
  return true;
}

/** ¿Es un id de material de la tabla de D-31? */
export function materialBienFormado(x: unknown): x is IdMaterial {
  return typeof x === 'string' && (IDS_MATERIAL as readonly string[]).includes(x);
}

const esNumeroEn = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;

/** Tope de cilindros que acepta un archivo (el rango del catálogo es 1–12; aquí solo se corta lo absurdo). */
const MAX_CILINDROS_ARCHIVO = 16;

/**
 * ¿Es la mecánica de un motor bien armada? (F6). Valida la forma del dato: los cuatro números finitos y dentro de un tope amplio que solo corta lo absurdo
 * (biela de 1 a 1000 mm, compresión de 1 a 30, λ de 0,1 a 5, avance de −90° a 90°). Fuera de `RANGOS_MECANICA` no es mal armada: el cálculo la recorta y avisa.
 */
export function mecanicaBienFormada(x: unknown): x is MecanicaMotor {
  if (!x || typeof x !== 'object') return false;
  const m = x as Partial<MecanicaMotor>;
  return esNumeroEn(m.largoBielaMm, 1, 1000) && esNumeroEn(m.compresion, 1, 30) && esNumeroEn(m.mezcla, 0.1, 5) && esNumeroEn(m.avanceGrados, -90, 90);
}

/** Tope del largo del péndulo y de los dientes que acepta un archivo (el rango de juego es `RANGOS_ESCAPE`, que la física recorta con aviso). */
const MAX_PENDULO_ARCHIVO_M = 100;
const MAX_DIENTES_ARCHIVO = 1000;

/** ¿Es el escape de una pieza bien armado? (F6, D-40). Largo positivo y finito (hasta 100 m) y dientes enteros de 1 a 1000; con `rangos` comprueba además que queden dentro. */
export function escapeBienFormado(x: unknown, rangos?: { largoPenduloM: [number, number]; dientes: [number, number] }): x is EscapePieza {
  if (!x || typeof x !== 'object') return false;
  const e = x as Partial<EscapePieza>;
  const largo = rangos?.largoPenduloM ?? [Number.MIN_VALUE, MAX_PENDULO_ARCHIVO_M];
  const dientes = rangos?.dientes ?? [1, MAX_DIENTES_ARCHIVO];
  return esNumeroEn(e.largoPenduloM, largo[0], largo[1]) && Number.isInteger(e.dientes) && esNumeroEn(e.dientes, dientes[0], dientes[1]);
}

/** ¿Es la configuración de un motor de cilindros bien armada? Valida la forma del dato (números finitos y acotados), no los rangos del catálogo. Con `mecanica` (F6), también ella. */
export function motorBienFormado(x: unknown): x is ConfiguracionMotorCilindros {
  if (!x || typeof x !== 'object') return false;
  const m = x as Partial<ConfiguracionMotorCilindros>;
  if (!Array.isArray(m.cilindros) || m.cilindros.length > MAX_CILINDROS_ARCHIVO) return false;
  if (m.material !== undefined && !materialBienFormado(m.material)) return false;
  if (m.mecanica !== undefined && !mecanicaBienFormada(m.mecanica)) return false;
  return m.cilindros.every(
    (c) =>
      !!c &&
      typeof c === 'object' &&
      esNumeroEn(c.posicionMm, 0, 10000) &&
      esNumeroEn(c.anguloBancadaGrados, -180, 180) &&
      esNumeroEn(c.diametroMm, 1, 1000) &&
      esNumeroEn(c.carreraMm, 1, 1000),
  );
}

/** Grupos de acción válidos (D-39): de 1 a 9, uno por botón `grupo1`…`grupo9`. */
export const GRUPO_MIN = 1;
export const GRUPO_MAX = 9;

/** Tope de las rpm del giro continuo que acepta un archivo (BL-MEC). */
const MAX_RPM_ARCHIVO = 10000;

/** Tope de lo que acepta un archivo en `reposo` y `activo` (grados o m): solo corta lo absurdo; el recorrido lo comprueba quien tiene el catálogo. */
const MAX_POSICION_ARCHIVO = 360;

/**
 * ¿Es la configuración de un actuador bien armada? (D-39). Valida la forma del dato: grupo entero de 1 a 9 o null, modo conocido y `reposo` y `activo` finitos.
 * Con `recorrido` (el de la definición) comprueba además que los dos queden dentro.
 */
export function actuadorBienFormado(x: unknown, recorrido?: [number, number]): x is ConfiguracionActuador {
  if (!x || typeof x !== 'object') return false;
  const a = x as Partial<ConfiguracionActuador>;
  if (!(a.grupo === null || (Number.isInteger(a.grupo) && (a.grupo as number) >= GRUPO_MIN && (a.grupo as number) <= GRUPO_MAX))) return false;
  if (a.modo !== 'alternar' && a.modo !== 'mantener') return false;
  const [min, max] = recorrido ?? [-MAX_POSICION_ARCHIVO, MAX_POSICION_ARCHIVO];
  if (a.giro !== undefined && !(a.giro && typeof a.giro === 'object' && esNumeroEn(a.giro.rpm, -MAX_RPM_ARCHIVO, MAX_RPM_ARCHIVO) && a.giro.rpm !== 0)) return false;
  return esNumeroEn(a.reposo, min, max) && esNumeroEn(a.activo, min, max);
}

/** La llanta de una rueda, en % de su radio (BL-MOD parte 7): sin elegir, 60 %; como mucho 85 % (queda goma a la vista). */
export const LLANTA_DEFECTO_PCT = 60;
export const LLANTA_MAX_PCT = 85;

/** Tope de radio y ancho que acepta un archivo, en m (el rango del catálogo es más estrecho). */
const MAX_MEDIDA_RUEDA_ARCHIVO = 5;

/**
 * ¿Es la medida de una rueda bien armada? (D-43). Valida radio y ancho positivos y finitos; con `rangos` (los de la definición) comprueba además que queden dentro.
 */
export function ruedaBienFormada(x: unknown, rangos?: RangosRueda): x is ConfiguracionRueda {
  if (!x || typeof x !== 'object') return false;
  const r = x as Partial<ConfiguracionRueda>;
  const radio = rangos?.radioM ?? [Number.MIN_VALUE, MAX_MEDIDA_RUEDA_ARCHIVO];
  const ancho = rangos?.anchoM ?? [Number.MIN_VALUE, MAX_MEDIDA_RUEDA_ARCHIVO];
  if (r.goma !== undefined && r.goma !== 'serie' && r.goma !== 'deportiva') return false;
  if (r.llantaPct !== undefined && !esNumeroEn(r.llantaPct, 0, LLANTA_MAX_PCT)) return false;
  return esNumeroEn(r.radioM, radio[0], radio[1]) && esNumeroEn(r.anchoM, ancho[0], ancho[1]);
}
