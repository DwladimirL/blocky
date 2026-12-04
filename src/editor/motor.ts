// Nodo `editor-construccion`: ajustar el motor de cilindros y el material de una pieza ya colocada (D-31, D-32, D-33).
// Puro: calcula el grafo nuevo y las cifras de antes y después; no toca el modelo. El taller lo usa para la vista previa ▲▼ y para aplicar
// (el cambio entra por `ModeloVehiculo.ajustarPieza`, un solo paso de deshacer).
import { admiteMaterial, capacidadDePieza, material } from '../catalogo/materiales';
import { calcularMotorCilindros, cilindrosChocan, recortarCilindro } from '../catalogo/motor/calculo';
import { RANGOS_MOTOR } from '../catalogo/motor/rangos';
import type { CilindroMotor, ConfiguracionMotorCilindros, DefinicionPieza, IdMaterial } from '../contratos/catalogo';
import { IDS_MATERIAL } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { CambioStat, Cifra, CifraStat, ClaveStat, MejorSi } from '../contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { esMotorCilindros } from '../energia/combustible';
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

export type TipoAjuste = 'motor' | 'material' | 'actuador' | 'rueda' | 'ninguno';

/** Qué muestra el panel para esta pieza: el motor de cilindros (y su material), el mecanismo (D-39), la rueda con radio y ancho (D-43; también su material), el material, o nada. */
export function tipoDeAjuste(def: DefinicionPieza | undefined): TipoAjuste {
  if (!def) return 'ninguno';
  if (def.categoria === 'motor-cilindros') return 'motor';
  if (def.actuador) return 'actuador';
  if (def.categoria === 'rueda' && def.rangosRueda) return 'rueda';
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
