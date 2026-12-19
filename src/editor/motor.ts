// Nodo `editor-construccion`: ajustar el motor de cilindros y el material de una pieza ya colocada (D-31, D-32, D-33).
// Puro: calcula el grafo nuevo y las cifras de antes y después; no toca el modelo. El taller lo usa para la vista previa ▲▼ y para aplicar
// (el cambio entra por `ModeloVehiculo.ajustarPieza`, un solo paso de deshacer).
import { admiteMaterial, capacidadDePieza, material } from '../catalogo/materiales';
import { calcularMotorCilindros, cilindrosChocan, cilindrosQueEntran, recortarCilindro } from '../catalogo/motor/calculo';
import { tramosDetonacion } from '../catalogo/motor/ayudas-pantalla';
import type { TramoDetonacion } from '../catalogo/motor/ayudas-pantalla';
import { recortarMecanica } from '../catalogo/motor/mecanica';
import { RANGOS_MOTOR } from '../catalogo/motor/rangos';
import type { CilindroMotor, ConfiguracionMotorCilindros, DefinicionPieza, DetonacionMotor, IdMaterial, MecanicaMotor, PuntoCurvaMotor, ResultadoMotorCilindros } from '../contratos/catalogo';
import { IDS_MATERIAL, RANGOS_MECANICA, mecanicaPorDefecto } from '../contratos/catalogo';
import { MOTOR_4_CON_MECANICA_EJEMPLO } from '../contratos/ejemplos/motor';
import type { Uid } from '../contratos/comunes';
import type { CambioStat, Cifra, CifraStat, ClaveStat, MejorSi } from '../contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { esMotorCilindros, esTanque } from '../energia/combustible';
import { esMejorDe, sentidoDe } from '../stats/calculo';
import { cifrasMotor } from '../stats/motor';
import type { BuscarDef } from '../vehiculo/geometria';
import { configuracionDeMotorPieza, escalaDe, masaKg } from '../vehiculo/geometria';

// ——— Los cuatro números de cada cilindro ———

export type CampoCilindro = 'posicionMm' | 'anguloBancadaGrados' | 'diametroMm' | 'carreraMm';
export const CAMPOS_CILINDRO: readonly CampoCilindro[] = ['posicionMm', 'anguloBancadaGrados', 'diametroMm', 'carreraMm'];

export interface TextoCampo {
  nombre: string;
  unidad: string;
  /** Una línea: qué lo sube y qué lo baja (toda cifra lo dice, RD-10). */
  queLaMueve: string;
}

export const TEXTOS_CAMPO: Record<CampoCilindro, TextoCampo> = {
  posicionMm: { nombre: 'Posición', unidad: 'mm', queLaMueve: 'Dónde está el cilindro a lo largo del bloque. Sepáralo de los vecinos para que no choquen; no cambia el par.' },
  anguloBancadaGrados: { nombre: 'Ángulo', unidad: '°', queLaMueve: 'Inclina la bancada: 0° es en línea, ±45° una V a 90°, ±90° un bóxer. Dos cilindros en la misma posición solo caben si sus ángulos están separados.' },
  diametroMm: { nombre: 'Diámetro', unidad: 'mm', queLaMueve: 'Sube la cilindrada, el par y la masa; baja las rpm solo si el cilindro choca y hay que separarlo.' },
  carreraMm: { nombre: 'Carrera', unidad: 'mm', queLaMueve: 'Sube la cilindrada y el par; baja las rpm máximas (carrera larga, menos giro).' },
};

export interface RangoCampo {
  min: number;
  max: number;
  paso: number;
}

/** Hasta dónde se mueve cada número (los rangos del catálogo, `src/catalogo/motor/rangos.ts`). La posición depende del diámetro: el cilindro entero cabe en el bloque. */
export function rangoDeCampo(campo: CampoCilindro, c?: Pick<CilindroMotor, 'diametroMm'>): RangoCampo {
  switch (campo) {
    case 'posicionMm': {
      const mitad = (c?.diametroMm ?? RANGOS_MOTOR.diametroMm[0]) / 2;
      return { min: Math.ceil(mitad), max: Math.floor(RANGOS_MOTOR.largoBloqueMm - mitad), paso: 10 };
    }
    case 'anguloBancadaGrados':
      return { min: RANGOS_MOTOR.anguloBancadaGrados[0], max: RANGOS_MOTOR.anguloBancadaGrados[1], paso: RANGOS_MOTOR.pasoAnguloGrados };
    case 'diametroMm':
      return { min: RANGOS_MOTOR.diametroMm[0], max: RANGOS_MOTOR.diametroMm[1], paso: 5 };
    case 'carreraMm':
      return { min: RANGOS_MOTOR.carreraMm[0], max: RANGOS_MOTOR.carreraMm[1], paso: 5 };
  }
}

const CILINDRO_NUEVO = { anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 };

/** La configuración de un motor de la pieza tal como está (la suya, o la de su definición), con el material elegido. */
export function configuracionDe(def: DefinicionPieza, p: PiezaColocada): ConfiguracionMotorCilindros {
  return structuredClone(configuracionDeMotorPieza(def, p));
}

export interface CambioConfig {
  config: ConfiguracionMotorCilindros;
  /** Lo que se recortó o no cupo, en frases para la pantalla. */
  notas: string[];
}

/** Cambia un número de un cilindro. Un valor fuera de rango se recorta al límite y se avisa; el ángulo va al paso de 15° más cercano. */
export function cambiarCilindro(config: ConfiguracionMotorCilindros, indice: number, campo: CampoCilindro, valor: number): CambioConfig {
  const actual = config.cilindros[indice];
  if (!actual || !Number.isFinite(valor)) return { config, notas: [] };
  const { cilindro, avisos } = recortarCilindro({ ...actual, [campo]: valor }, indice);
  const cilindros = config.cilindros.map((c, i) => (i === indice ? cilindro : c));
  return { config: { ...config, cilindros }, notas: avisos.map((a) => a.mensaje) };
}

/** Pone un cilindro nuevo en el primer hueco donde no choque con ninguno (primero detrás del último, luego desde el principio). null si no cabe. */
function cilindroNuevo(existentes: CilindroMotor[]): CilindroMotor | null {
  const ultimo = existentes[existentes.length - 1];
  const base = { ...CILINDRO_NUEVO, ...(ultimo ? { anguloBancadaGrados: ultimo.anguloBancadaGrados, diametroMm: ultimo.diametroMm, carreraMm: ultimo.carreraMm } : {}) };
  const { min, max } = rangoDeCampo('posicionMm', base);
  const desde = ultimo ? Math.min(max, Math.max(min, ultimo.posicionMm + 100)) : min;
  const candidatos: number[] = [];
  for (let x = desde; x <= max; x += 10) candidatos.push(x);
  for (let x = min; x < desde; x += 10) candidatos.push(x);
  // Mismo ángulo que el último; si no cabe, las bancadas de una V y de un bóxer.
  for (const angulo of [base.anguloBancadaGrados, 45, -45, 90, -90]) {
    for (const x of candidatos) {
      const c: CilindroMotor = { ...base, anguloBancadaGrados: angulo, posicionMm: x };
      if (!existentes.some((o) => cilindrosChocan(c, o))) return c;
    }
  }
  return null;
}

/** Cambia cuántos cilindros tiene (de 1 a 12). Al sumar, el nuevo copia al último y busca un hueco; al quitar, sale el último. */
export function fijarNumeroDeCilindros(config: ConfiguracionMotorCilindros, n: number): CambioConfig {
  const [min, max] = RANGOS_MOTOR.cilindros;
  const quiere = Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : config.cilindros.length)));
  const notas: string[] = [];
  if (quiere !== Math.round(n)) notas.push(`Un motor lleva de ${min} a ${max} cilindros: queda en ${quiere}.`);
  let cilindros = config.cilindros.slice(0, quiere);
  while (cilindros.length < quiere) {
    const c = cilindroNuevo(cilindros);
    if (!c) {
      notas.push(`No cabe otro cilindro: el motor se queda con ${cilindros.length}. Achica o separa los que hay.`);
      break;
    }
    cilindros = [...cilindros, c];
  }
  return { config: { ...config, cilindros }, notas };
}

export interface EvaluacionMotor {
  /** false si algún cilindro choca con otro o no entra: no se aplica. */
  valida: boolean;
  /** Por qué no es válida (los avisos de choque y de sobra, juntos). */
  motivo?: string;
  /** Lo que se recortaría al aplicar. */
  notas: string[];
}

/** ¿Se puede aplicar este motor? Un cilindro que choca o sobra lo vuelve inválido (Fallos de `motor-cilindros`: se marca y no se aplica). */
export function evaluarMotor(config: ConfiguracionMotorCilindros): EvaluacionMotor {
  const r = calcularMotorCilindros(config);
  const graves = r.avisos.filter((a) => a.tipo === 'choca' || a.tipo === 'sobra');
  const notas = r.avisos.filter((a) => a.tipo === 'recortado').map((a) => a.mensaje);
  if (graves.length) return { valida: false, motivo: graves.map((a) => a.mensaje).join(' '), notas };
  if (config.cilindros.length === 0) return { valida: false, motivo: 'el motor no tiene cilindros', notas };
  return { valida: true, notas };
}

// ——— Material ———

export interface OpcionMaterial {
  id: IdMaterial;
  nombre: string;
  /** false si la pieza no admite este material (se muestra apagado con su motivo). */
  permitido: boolean;
  densidadKgM3: number;
  resistenciaMPa: number;
}

/** Los cuatro materiales de D-31, con cuáles admite la pieza. */
export function opcionesDeMaterial(def: DefinicionPieza): OpcionMaterial[] {
  return IDS_MATERIAL.map((id) => {
    const m = material(id)!;
    return { id, nombre: m.nombre, permitido: admiteMaterial(def, id), densidadKgM3: m.densidadKgM3, resistenciaMPa: m.resistenciaMPa };
  });
}

/** ¿Hay algo que elegir? Una pieza con un solo material permitido (o ninguno) no tiene selector: solo se muestra el suyo. */
export function puedeElegirMaterial(def: DefinicionPieza): boolean {
  return opcionesDeMaterial(def).filter((o) => o.permitido).length > 1;
}

// ——— Qué se puede ajustar ———

export type TipoAjuste = 'motor' | 'material' | 'actuador' | 'rueda' | 'cilindro' | 'escape' | 'cinta' | 'ninguno';

/** Qué muestra el panel para esta pieza: el motor de cilindros (y su material), el mecanismo (D-39), la rueda con radio y ancho (D-43; también su material), el material, o nada. */
export function tipoDeAjuste(def: DefinicionPieza | undefined): TipoAjuste {
  if (!def) return 'ninguno';
  if (def.categoria === 'motor-cilindros') return 'motor';
  if (def.actuador) return 'actuador';
  if (def.categoria === 'rueda' && def.rangosRueda) return 'rueda';
  // F6 (cierre de la tanda 3): el cilindro armado a mano (diámetro y mecánica) y el escape (péndulo y dientes).
  if (def.cilindro) return 'cilindro';
  if (def.acople?.clase === 'engranaje' && def.acople.escape) return 'escape';
  // F12 (BL-T12-ARREGLOS, BL-F12-VIVO 7): la Cinta ajusta la velocidad de su lona (`Cinta.md` C3).
  if (def.cinta) return 'cinta';
  return def.material || (def.materialesPermitidos?.length ?? 0) > 0 ? 'material' : 'ninguno';
}

export interface ResultadoAjuste {
  ok: boolean;
  grafo: GrafoVehiculo;
  /** Por qué no se puede aplicar. */
  motivo?: string;
  notas: string[];
}

function conPieza(grafo: GrafoVehiculo, uid: Uid): { g: GrafoVehiculo; p: PiezaColocada } | null {
  const g = structuredClone(grafo);
  const p = g.piezas.find((x) => x.uid === uid);
  return p ? { g, p } : null;
}

/** El grafo con otra configuración de motor en esa pieza. Inválida (choque, sin cilindros) devuelve el grafo igual y el motivo. */
export function grafoConMotor(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, config: ConfiguracionMotorCilindros): ResultadoAjuste {
  const e = conPieza(grafo, uid);
  const d = e && def(e.p.tipo);
  if (!e || !d) return { ok: false, grafo, motivo: 'esa pieza ya no existe', notas: [] };
  if (!esMotorCilindros(e.p.tipo, def)) return { ok: false, grafo, motivo: `${d.nombre} no es un motor de cilindros`, notas: [] };
  const ev = evaluarMotor(config);
  // El material del bloque y el de la pieza son el mismo: se guardan juntos para que las dos lecturas (masa y stats) coincidan.
  const material = e.p.material && admiteMaterial(d, e.p.material) ? e.p.material : config.material;
  e.p.motor = { ...structuredClone(config), ...(material ? { material } : {}) };
  return { ok: ev.valida, grafo: e.g, ...(ev.motivo ? { motivo: ev.motivo } : {}), notas: ev.notas };
}

/** El grafo con ese material en la pieza (`null` la devuelve al de su definición). Un material que la pieza no admite no se aplica. */
export function grafoConMaterial(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, id: IdMaterial | null): ResultadoAjuste {
  const e = conPieza(grafo, uid);
  const d = e && def(e.p.tipo);
  if (!e || !d) return { ok: false, grafo, motivo: 'esa pieza ya no existe', notas: [] };
  if (id !== null && !admiteMaterial(d, id)) return { ok: false, grafo, motivo: `${d.nombre} no admite ${material(id)?.nombre.toLowerCase() ?? id}`, notas: [] };
  if (id === null) delete e.p.material;
  else e.p.material = id;
  // El bloque de un motor de cilindros lleva el mismo material que su pieza.
  if (esMotorCilindros(e.p.tipo, def) && (id !== null || e.p.motor)) {
    const motor = structuredClone(e.p.motor ?? d.motorCilindros ?? { cilindros: [] });
    const deFabrica = d.motorCilindros?.material;
    if (id) motor.material = id;
    else if (deFabrica) motor.material = deFabrica;
    else delete motor.material;
    e.p.motor = motor;
  }
  return { ok: true, grafo: e.g, notas: [] };
}

/** Lo que el modelo tiene que guardar para llegar a ese grafo en esa pieza (los dos campos, o `null` si no los tiene). */
export function ajusteDe(grafo: GrafoVehiculo, uid: Uid): { material: IdMaterial | null; motor: ConfiguracionMotorCilindros | null } | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  return p ? { material: p.material ?? null, motor: p.motor ? structuredClone(p.motor) : null } : null;
}

// ——— Cifras de antes y después ———

/** Una fila de la vista previa ▲▼ (la misma forma que `CambioStat`, así se pinta igual que la vista previa del taller). */
export function filaDeCambio(clave: string, antes: Cifra, despues: Cifra, mejorSi: MejorSi): CambioStat {
  const a: CifraStat = { ...antes, clave: clave as ClaveStat, mejorSi };
  const d: CifraStat = { ...despues, clave: clave as ClaveStat, mejorSi };
  const sentido = sentidoDe(antes.valor, despues.valor);
  return { clave: clave as ClaveStat, antes: a, despues: d, delta: antes.valor !== null && despues.valor !== null ? despues.valor - antes.valor : null, sentido, esMejor: esMejorDe(sentido, mejorSi) };
}

function masaDePieza(def: DefinicionPieza, p: PiezaColocada, nombre: string): Cifra {
  return { nombre, valor: masaKg(def, p), unidad: 'kg', estimada: true, decimales: 1, queLaMueve: 'Sube con más cilindrada o un material más denso; baja con cilindros más chicos o un material más ligero.' };
}

/** Las cifras de un motor armado: cilindrada, par, potencia, rpm, consumo y masa, cada una con unidad y qué la mueve. Solo de ESTE motor. */
export function cifrasDeUnMotor(def: BuscarDef, p: PiezaColocada): Cifra[] {
  const d = def(p.tipo);
  if (!d) return [];
  const solo: GrafoVehiculo = { nombre: '', piezas: [p], uniones: [], cables: [], controles: [] };
  const h = cifrasMotor(solo, def, { configs: { [p.uid]: configuracionDeMotorPieza(d, p) } });
  const masa = masaDePieza(d, p, 'Masa del motor');
  return [h.cilindrada, h.parMotor, h.potenciaMotor, h.rpmMotor, h.consumoMotor, masa];
}

const MEJOR_SI_MOTOR: MejorSi[] = ['neutro', 'sube', 'sube', 'sube', 'baja', 'baja'];

/** Antes → después de un motor: seis filas ▲▼ (consumo en L/h; el consumo y la masa son «mejores» si bajan). */
export function filasDeMotor(def: BuscarDef, antes: PiezaColocada, despues: PiezaColocada): CambioStat[] {
  const a = cifrasDeUnMotor(def, antes);
  const d = cifrasDeUnMotor(def, despues);
  const claves = ['cilindrada', 'parMotor', 'potenciaMotor', 'rpmMotor', 'consumoMotor', 'masaMotor'];
  return a.map((c, i) => filaDeCambio(claves[i]!, c, d[i]!, MEJOR_SI_MOTOR[i]!));
}

/** Antes → después de un material: la masa de la pieza, lo que aguanta en N·m de par y en kg de carga. */
export function filasDeMaterial(def: BuscarDef, antes: PiezaColocada, despues: PiezaColocada): CambioStat[] {
  const d = def(antes.tipo);
  if (!d) return [];
  const capacidad = (p: PiezaColocada, cual: 'parMaxNm' | 'cargaMaxKg', nombre: string, unidad: string, queLaMueve: string): Cifra => {
    const c = capacidadDePieza(d, p.material, escalaDe(p));
    return { nombre, valor: c ? c[cual] : null, unidad, estimada: true, decimales: 0, queLaMueve, ...(c ? {} : { motivo: 'la pieza no tiene material' }) };
  };
  const par = (p: PiezaColocada) => capacidad(p, 'parMaxNm', 'Par que aguanta', 'N·m', 'Sube con un material más fuerte y con más sección; baja con uno más débil. Si se le pide más, limita (no se rompe).');
  const carga = (p: PiezaColocada) => capacidad(p, 'cargaMaxKg', 'Carga que aguanta', 'kg', 'Sube con un material más fuerte y con más sección; baja con uno más débil.');
  return [
    filaDeCambio('masaPieza', masaDePieza(d, antes, 'Masa de la pieza'), masaDePieza(d, despues, 'Masa de la pieza'), 'baja'),
    filaDeCambio('parAguanta', par(antes), par(despues), 'sube'),
    filaDeCambio('cargaAguanta', carga(antes), carga(despues), 'sube'),
  ];
}

// ——— Por dentro (F6, D-46, D-47; contrato visual `PanelMotor.md`) ———

export type BarraMecanica = keyof MecanicaMotor;
export const BARRAS_MECANICA: readonly BarraMecanica[] = ['largoBielaMm', 'compresion', 'mezcla', 'avanceGrados'];

export const TEXTOS_BARRA: Record<BarraMecanica, TextoCampo & { decimales: number; corto: string }> = {
  largoBielaMm: { nombre: 'Largo de biela', corto: 'Biela', unidad: 'mm', decimales: 0, queLaMueve: 'Más larga: menos roce de lado (algo más de par) y menos rpm máximas. Más corta: al revés. No detona.' },
  compresion: { nombre: 'Compresión', corto: 'Compresión', unidad: ':1', decimales: 1, queLaMueve: 'Más alta: más par con el mismo combustible, y más riesgo de detonar. Más baja: menos par, más tranquilo.' },
  mezcla: { nombre: 'Mezcla', corto: 'Mezcla', unidad: 'λ', decimales: 2, queLaMueve: 'λ menos de 1 (rica): algo más de par, más consumo y alivia la detonación. Más de 1 (pobre): gasta menos, menos par y detona antes.' },
  avanceGrados: { nombre: 'Avance de encendido', corto: 'Avance', unidad: '°', decimales: 0, queLaMueve: 'Sube el par hasta 25°; pasado eso enciende antes de tiempo y arriesga detonar. Menos avance: menos par, más seguro.' },
};

/** La mecánica que el panel muestra: la del motor, o la de referencia (que da las mismas cifras que antes de F6, criterio 3). */
export function mecanicaDe(config: ConfiguracionMotorCilindros): MecanicaMotor {
  const cilindros = cilindrosQueEntran(config);
  return recortarMecanica(config.mecanica ?? mecanicaPorDefecto({ cilindros }), cilindros).mecanica;
}

/** Hasta dónde se mueve cada barra y de a cuánto. La biela, lo que cumple biela ÷ carrera con todos los cilindros (dentro de `RANGOS_MECANICA`). */
export function rangoDeBarra(barra: BarraMecanica, config: Pick<ConfiguracionMotorCilindros, 'cilindros'>): RangoCampo {
  if (barra === 'largoBielaMm') {
    const carreras = config.cilindros.map((c) => c.carreraMm).filter((c) => c > 0);
    const [bMin, bMax] = RANGOS_MECANICA.largoBielaMm;
    const [rMin, rMax] = RANGOS_MECANICA.relacionBielaCarrera;
    const min = carreras.length ? Math.max(bMin, Math.ceil(rMin * Math.max(...carreras))) : bMin;
    const max = carreras.length ? Math.min(bMax, Math.floor(rMax * Math.min(...carreras))) : bMax;
    return min <= max ? { min, max, paso: 2 } : { min: bMin, max: bMax, paso: 2 };
  }
  const [min, max] = RANGOS_MECANICA[barra];
  return { min, max, paso: barra === 'compresion' ? 0.5 : barra === 'mezcla' ? 0.01 : 1 };
}

const textoValor = (barra: BarraMecanica, v: number) => {
  const t = TEXTOS_BARRA[barra];
  const n = v.toFixed(t.decimales).replace('.', ',');
  return barra === 'compresion' ? `${n}:1` : barra === 'mezcla' ? `λ ${n}` : barra === 'avanceGrados' ? `${n}°` : `${n} ${t.unidad}`;
};

export interface CambioMecanica extends CambioConfig {
  /** La frase del recorte si el valor pedido pasaba el rango («Compresión 16:1 pasa el máximo: se usa 14:1.»), para el aviso `[data-recortado]`. */
  recortado?: string;
}

/** Cambia una barra del motor por dentro. Un valor fuera de rango se recorta al tope y se avisa; el valor va al paso de la barra. */
export function cambiarMecanica(config: ConfiguracionMotorCilindros, barra: BarraMecanica, valor: number): CambioMecanica {
  const actual = mecanicaDe(config);
  if (!Number.isFinite(valor)) return { config, notas: [] };
  const r = rangoDeBarra(barra, config);
  const enPaso = Math.round(valor / r.paso) * r.paso;
  const v = Math.min(r.max, Math.max(r.min, Number(enPaso.toFixed(4))));
  let recortado: string | undefined;
  if (valor > r.max + 1e-9) recortado = `${TEXTOS_BARRA[barra].nombre} ${textoValor(barra, valor)} pasa el máximo: se usa ${textoValor(barra, r.max)}.`;
  if (valor < r.min - 1e-9) recortado = `${TEXTOS_BARRA[barra].nombre} ${textoValor(barra, valor)} no llega al mínimo: se usa ${textoValor(barra, r.min)}.`;
  const mecanica = { ...actual, [barra]: v };
  return { config: { ...config, mecanica }, notas: recortado ? [recortado] : [], ...(recortado ? { recortado } : {}) };
}

/** Una cifra del panel por dentro, con su clave para la vista previa ▲▼. */
export interface CifraPorDentro extends Cifra {
  clave: 'parMax' | 'potenciaMax' | 'consumo';
  mejorSi: MejorSi;
}

export interface DatosPorDentro {
  resultado: ResultadoMotorCilindros;
  mecanica: MecanicaMotor;
  /** La curva del motor con esta mecánica (vacía sin combustible: se dibujan los ejes y el motivo). */
  curva: PuntoCurvaMotor[];
  /** La de antes del cambio en curso (vista previa), o null. */
  curvaAntes: PuntoCurvaMotor[] | null;
  detonacion: DetonacionMotor;
  /** El aviso escrito: título y detalle, con la barra que baja la detonación y hasta cuánto (o el margen si no detona). */
  aviso: { nivel: 'ninguna' | 'leve' | 'fuerte' | 'vacia'; titulo: string; detalle: string };
  tramos: TramoDetonacion[];
  bajaEsta: BarraMecanica | null;
  cifras: CifraPorDentro[];
  /** Las de antes (vista previa), en el mismo orden, o null. */
  cifrasAntes: CifraPorDentro[] | null;
  sinCombustible: boolean;
}

const MOTIVO_SIN_COMBUSTIBLE = 'sin combustible: cablea un tanque al motor';

function cifrasDeResultado(r: ResultadoMotorCilindros, curva: PuntoCurvaMotor[], sinCombustible: boolean): CifraPorDentro[] {
  const sin = sinCombustible || curva.length === 0;
  const motivo = sinCombustible ? MOTIVO_SIN_COMBUSTIBLE : (r.motivoSinPar ?? 'el motor no da par');
  const conMotivo = (c: CifraPorDentro): CifraPorDentro => (sin ? { ...c, valor: null, motivo } : c);
  return [
    conMotivo({ clave: 'parMax', mejorSi: 'sube', nombre: 'Par máx.', valor: Math.max(0, ...curva.map((p) => p.parNm)), unidad: 'N·m', estimada: true, decimales: 0, queLaMueve: 'El más alto de la curva. Sube con más compresión, avance cerca de 25°, mezcla algo rica y biela larga; baja si detona fuerte.' }),
    conMotivo({ clave: 'potenciaMax', mejorSi: 'sube', nombre: 'Potencia máx.', valor: Math.max(0, ...curva.map((p) => p.potenciaKW)), unidad: 'kW', estimada: true, decimales: 0, queLaMueve: 'Par por giro, en su punto más alto. Sube con más par arriba y con biela corta (más rpm); baja si detona fuerte.' }),
    conMotivo({ clave: 'consumo', mejorSi: 'baja', nombre: 'Consumo a fondo', valor: r.consumoLh, unidad: 'L/h', estimada: true, decimales: 1, queLaMueve: 'Lo que gasta a plena carga. Sube con mezcla rica (λ menor) y más cilindrada; baja con mezcla pobre.' }),
  ];
}

function avisoPorDentro(det: DetonacionMotor, mec: MecanicaMotor, tramos: TramoDetonacion[], baja: BarraMecanica | null, sinCombustible: boolean): DatosPorDentro['aviso'] {
  if (sinCombustible) return { nivel: 'vacia', titulo: 'Curva vacía', detalle: 'Sin combustible: cablea un tanque al motor. Sin él, el motor no da par.' };
  if (det.nivel === 'ninguna') {
    // El margen más corto que queda en avance o compresión antes de que empiece a detonar.
    const avance = tramos.find((t) => t.barra === 'avanceGrados')?.leveDesde;
    const compresion = tramos.find((t) => t.barra === 'compresion')?.leveDesde;
    const margen =
      avance != null
        ? `${Math.max(0, Math.floor(avance - mec.avanceGrados))}° de avance antes de detonar`
        : compresion != null
          ? `${Math.max(0, compresion - mec.compresion).toFixed(1).replace('.', ',')} de compresión antes de detonar`
          : 'no detona en todo el rango';
    return { nivel: 'ninguna', titulo: 'Sin detonación', detalle: `Margen: ${margen}.` };
  }
  // El remedio con cifra: la barra que sola deja de detonar (la de la causa primero) y hasta cuánto. Si ninguna sola alcanza, se dice.
  const solas = tramos.filter((t) => t.leveDesde !== null && t.leveDesde > rangoDeBarra(t.barra, { cilindros: [] }).min && mec[t.barra] >= t.leveDesde);
  const elegida = solas.find((t) => t.barra === baja) ?? solas[0];
  const cifra = (b: BarraMecanica, v: number) => textoValor(b, b === 'mezcla' ? Math.floor(v * 100) / 100 - 0.01 : b === 'compresion' ? Math.floor(v * 2) / 2 - 0.5 : Math.floor(v) - 1);
  const remedio = elegida
    ? ` Baja ${TEXTOS_BARRA[elegida.barra].corto} a ${cifra(elegida.barra, elegida.leveDesde!)} o menos.`
    : ' Ninguna barra sola lo quita: baja la compresión y el avance, o enriquece la mezcla (λ menor).';
  return { nivel: det.nivel, titulo: det.nivel === 'fuerte' ? 'Detona fuerte' : 'Detona leve', detalle: `${det.mensaje}${remedio}` };
}

/**
 * Todo lo que muestra la pestaña «Por dentro» de un motor: curva, cifras, aviso de detonación con su remedio y el tramo de cada barra que detona.
 * Con `antes` (la configuración aplicada mientras se arrastra una barra), también la curva y las cifras de antes. Sin combustible, la curva queda vacía con su motivo.
 */
export function datosPorDentro(config: ConfiguracionMotorCilindros, opciones: { antes?: ConfiguracionMotorCilindros | null; sinCombustible?: boolean } = {}): DatosPorDentro {
  const mecanica = mecanicaDe(config);
  const conMec = { ...config, mecanica };
  const resultado = calcularMotorCilindros(conMec);
  const sinCombustible = !!opciones.sinCombustible;
  const curvaDe = (r: ResultadoMotorCilindros) => (sinCombustible ? [] : (r.curva ?? []));
  const curva = curvaDe(resultado);
  const detonacion = resultado.detonacion ?? { nivel: 'ninguna', mensaje: 'Sin detonación.' };
  const { tramos, bajaEsta } = tramosDetonacion(conMec);
  let curvaAntes: PuntoCurvaMotor[] | null = null;
  let cifrasAntes: CifraPorDentro[] | null = null;
  if (opciones.antes) {
    const ra = calcularMotorCilindros({ ...opciones.antes, mecanica: mecanicaDe(opciones.antes) });
    curvaAntes = curvaDe(ra);
    cifrasAntes = cifrasDeResultado(ra, curvaAntes, sinCombustible);
  }
  return {
    resultado,
    mecanica,
    curva,
    curvaAntes,
    detonacion,
    aviso: avisoPorDentro(detonacion, mecanica, tramos, bajaEsta, sinCombustible),
    tramos,
    bajaEsta,
    cifras: cifrasDeResultado(resultado, curva, sinCombustible),
    cifrasAntes,
    sinCombustible,
  };
}

/** ¿Le llega combustible por cable a este motor? (un cable entre él y un tanque, en cualquier sentido). */
export function tieneTanqueCableado(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): boolean {
  const tipoDe = new Map(grafo.piezas.map((p) => [p.uid, p.tipo]));
  return grafo.cables.some((c) => {
    const otro = c.desde === uid ? c.hasta : c.hasta === uid ? c.desde : null;
    const tipo = otro ? tipoDe.get(otro) : undefined;
    return tipo !== undefined && esTanque(tipo, def);
  });
}

/** El nivel de detonación de cada motor de cilindros del grafo (solo los que detonan), para pintarlos en la escena (D-35). */
export function detonacionesDeGrafo(grafo: GrafoVehiculo, def: BuscarDef, previa?: { uid: Uid; config: ConfiguracionMotorCilindros } | null): Map<Uid, 'leve' | 'fuerte'> {
  const res = new Map<Uid, 'leve' | 'fuerte'>();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d || !esMotorCilindros(p.tipo, def)) continue;
    const config = previa && previa.uid === p.uid ? previa.config : configuracionDeMotorPieza(d, p);
    if (!config.mecanica) continue;
    const nivel = calcularMotorCilindros(config).detonacion?.nivel;
    if (nivel === 'leve' || nivel === 'fuerte') res.set(p.uid, nivel);
  }
  return res;
}

// ——— Ejemplo del banco: un motor de 4 cilindros anclado, con su tanque (contrato visual `BancoMotor.md`, «Cómo se abre») ———

export const ID_EJEMPLO_MOTOR_BANCO = 'motor-banco';

/** Un motor de 4 cilindros con mecánica, un tanque cableado debajo y el acelerador asignado; el motor queda anclado a la mesa del banco. Son datos. */
export function motorEnBanco(config: ConfiguracionMotorCilindros = MOTOR_4_CON_MECANICA_EJEMPLO): GrafoVehiculo {
  return {
    nombre: 'Motor en el banco',
    piezas: [
      { uid: 'motor', tipo: 'motor-cilindros', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: false, motor: structuredClone(config) },
      { uid: 'tanque', tipo: 'tanque-combustible', posicion: [0, 0.25, -0.5], rotacion: [0, 0, 0], enGrilla: false },
    ],
    uniones: [{ uid: 'u-motor-tanque', tipo: 'fija', a: { pieza: 'motor', punto: 'z-' }, b: { pieza: 'tanque', punto: 'z+' } }],
    cables: [{ uid: 'c-tanque-motor', desde: 'tanque', hasta: 'motor' }],
    controles: [{ pieza: 'motor', accion: 'acelerar', invertir: false }],
    anclaBanco: 'motor',
  };
}

/**
 * BL-T6-CIERRE (criterio 4 de F6, BL-F6-VIVO hallazgo 4): un plano guardado o importado con la mecánica de un motor fuera de `RANGOS_MECANICA`
 * (compresión 16:1, por ejemplo) se recorta al abrirlo, y se dice qué cambió. Vale para el motor de cilindros y para el cilindro armado a mano.
 * Devuelve el grafo recortado (el mismo objeto si nada cambió) y, por pieza, la frase del recorte para el aviso `[data-recortado]` de «Por dentro».
 */
export function recortarMecanicaDeGrafo(g: GrafoVehiculo, def: BuscarDef): { grafo: GrafoVehiculo; recortes: Map<Uid, string> } {
  const recortes = new Map<Uid, string>();
  const piezas = g.piezas.map((p) => {
    const m = p.motor?.mecanica;
    if (!p.motor || !m) return p;
    const d = def(p.tipo);
    // El cilindro armado toma la biela de lo que se armó: aquí solo cuenta el rango propio de cada campo.
    const cilindros = d?.categoria === 'motor-cilindros' ? cilindrosQueEntran(p.motor) : [];
    const r = recortarMecanica(m, cilindros);
    if (r.avisos.length === 0) return p;
    recortes.set(p.uid, `${r.avisos.map((a) => a.mensaje).join(' ')} El plano pedía un valor fuera de rango.`);
    return { ...p, motor: { ...p.motor, mecanica: r.mecanica } };
  });
  return { grafo: recortes.size ? { ...g, piezas } : g, recortes };
}
