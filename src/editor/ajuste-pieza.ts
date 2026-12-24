// Nodo `editor-construccion` (F6, cierre de la tanda 3): ajustar una pieza cilindro de combustión (D-63) y una pieza escape (D-50) ya colocadas.
// Puro: da las filas que se ajustan (valor, rango, paso, unidad y qué lo mueve), la pieza con el valor nuevo (recortado al rango, con aviso) y las cifras de
// antes y después. No toca el modelo: el taller aplica por `ModeloVehiculo` (un solo paso de deshacer). General: sirve a cualquier pieza con `cilindro` o
// con `acople.escape`, sea cual sea su id (criterio 10).
import { ajusteDeCilindro } from '../catalogo/motor/armado';
import { calcularMotorCilindros } from '../catalogo/motor/calculo';
import type { DefinicionPieza, EscapePieza, MecanicaMotor } from '../contratos/catalogo';
import { medidasAjustablesDe, GRAVEDAD_PENDULO_MS2, META_VUELTA_POR_DEFECTO_S, periodoPenduloS, RANGOS_ESCAPE, RANGOS_MECANICA } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { CambioStat, Cifra } from '../contratos/stats';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { escapeDePieza } from '../vehiculo/acoples';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { filaDeCambio, TEXTOS_BARRA } from './motor';

export type TipoAjustePieza = 'cilindro' | 'escape' | 'cinta';
export type CampoAjustePieza = 'diametroMm' | 'compresion' | 'mezcla' | 'avanceGrados' | 'largoPenduloM' | 'dientes' | 'velocidadMs';

/** Una fila que se ajusta con − , deslizador y +. */
export interface FilaAjustePieza {
  campo: CampoAjustePieza;
  nombre: string;
  unidad: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  decimales: number;
  /** Qué lo sube y qué lo baja (RD-10). */
  queLaMueve: string;
}

/** ¿Qué se ajusta de esta pieza aquí? `null` si no es un cilindro ni un escape. */
export function tipoDeAjustePieza(d: DefinicionPieza | undefined): TipoAjustePieza | null {
  if (!d) return null;
  if (d.cilindro) return 'cilindro';
  if (d.acople?.clase === 'engranaje' && d.acople.escape) return 'escape';
  if (d.cinta) return 'cinta';
  return null;
}

/** La carrera que se guarda en `PiezaColocada.motor` de un cilindro: no cuenta (la da la manivela armada), pero el contrato la pide. */
const CARRERA_GUARDADA_MM = 80;

const TEXTO_DIAMETRO = 'Más ancho: más cilindrada, más par y más consumo. Más angosto: al revés. La carrera y la biela no se ajustan aquí: las da lo que armaste.';
const TEXTO_LARGO = 'Más largo: el péndulo tarda más en ir y volver (período más largo, T = 2π·√(largo ÷ g)). Más corto: marca más rápido.';
const TEXTO_VELOCIDAD_CINTA = 'Lo que se apoya en la cinta va hacia la velocidad de la lona; llega si la fricción alcanza. Sube con la barra; negativa corre al revés (atrás).';

/** La velocidad de la lona de una Cinta colocada: la suya acotada al rango de su definición, o la de fábrica. */
function velocidadCinta(d: DefinicionPieza, p: PiezaColocada): number {
  const [min, max] = d.cinta!.velocidadMs;
  const v = p.cinta?.velocidadMs ?? d.cinta!.porDefectoMs;
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d.cinta!.porDefectoMs;
}

const TEXTO_DIENTES = 'Más dientes: la rueda de escape tarda más en dar una vuelta (dientes × período). No cambia el período del péndulo.';

const enPaso = (v: number, min: number, max: number, paso: number) => {
  const x = Math.min(max, Math.max(min, Math.round((v - min) / paso) * paso + min));
  return Math.round(x * 1e6) / 1e6;
};

function escapeActual(d: DefinicionPieza, p: PiezaColocada): EscapePieza {
  return escapeDePieza(p, d)?.escape ?? { ...d.acople!.escape! };
}

/** Las filas que se ajustan de la pieza, con sus valores de ahora. Vacío si la pieza no es un cilindro ni un escape. */
export function filasAjustePieza(d: DefinicionPieza, p: PiezaColocada): FilaAjustePieza[] {
  const tipo = tipoDeAjustePieza(d);
  if (tipo === 'cilindro') {
    const a = ajusteDeCilindro(d, p);
    const [dMin, dMax] = d.cilindro!.rangoDiametroMm;
    const barra = (campo: 'compresion' | 'mezcla' | 'avanceGrados'): FilaAjustePieza => {
      const t = TEXTOS_BARRA[campo];
      const [min, max] = RANGOS_MECANICA[campo];
      return { campo, nombre: t.nombre, unidad: t.unidad, valor: a.mecanica[campo], min, max, paso: campo === 'compresion' ? 0.5 : campo === 'mezcla' ? 0.01 : 1, decimales: t.decimales, queLaMueve: t.queLaMueve };
    };
    // F17 (D-151): el bloque chico lleva su diámetro entre sus medidas, que cambian también el pistón y la culata.
    const conSuMedida = medidasAjustablesDe(d).some((m) => m.id === 'diametro');
    const diametro: FilaAjustePieza[] = conSuMedida ? [] : [
      { campo: 'diametroMm', nombre: 'Diámetro', unidad: 'mm', valor: a.diametroMm, min: dMin, max: dMax, paso: 1, decimales: 0, queLaMueve: TEXTO_DIAMETRO },
    ];
    return [
      ...diametro,
      barra('compresion'),
      barra('mezcla'),
      barra('avanceGrados'),
    ];
  }
  if (tipo === 'cinta') {
    const [min, max] = d.cinta!.velocidadMs;
    return [{ campo: 'velocidadMs', nombre: 'Velocidad', unidad: 'm/s', valor: velocidadCinta(d, p), min, max, paso: 0.1, decimales: 1, queLaMueve: TEXTO_VELOCIDAD_CINTA }];
  }
  if (tipo === 'escape') {
    const e = escapeActual(d, p);
    return [
      { campo: 'largoPenduloM', nombre: 'Largo del péndulo', unidad: 'm', valor: e.largoPenduloM, min: RANGOS_ESCAPE.largoPenduloM[0], max: RANGOS_ESCAPE.largoPenduloM[1], paso: 0.01, decimales: 2, queLaMueve: TEXTO_LARGO },
      { campo: 'dientes', nombre: 'Dientes de la rueda', unidad: 'dientes', valor: e.dientes, min: RANGOS_ESCAPE.dientes[0], max: RANGOS_ESCAPE.dientes[1], paso: 1, decimales: 0, queLaMueve: TEXTO_DIENTES },
    ];
  }
  return [];
}

export interface CambioAjustePieza {
  /** La pieza con el valor nuevo (copia). */
  pieza: PiezaColocada;
  /** Si el valor pedido pasaba el rango: qué se usó. */
  aviso?: string;
}

const coma = (x: number, dec: number) => x.toFixed(dec).replace('.', ',');

/** La pieza con `campo` en `valor`: al paso de la fila y dentro de su rango (recortado con aviso). Un valor que no es número no cambia nada. */
export function cambiarAjustePieza(d: DefinicionPieza, p: PiezaColocada, campo: CampoAjustePieza, valor: number): CambioAjustePieza {
  const filas = filasAjustePieza(d, p);
  const f = filas.find((x) => x.campo === campo);
  const copia = structuredClone(p);
  if (!f || !Number.isFinite(valor)) return { pieza: copia };
  const v = enPaso(valor, f.min, f.max, f.paso);
  const fuera = valor < f.min - 1e-9 || valor > f.max + 1e-9;
  const aviso = fuera ? `${f.nombre} va de ${coma(f.min, f.decimales)} a ${coma(f.max, f.decimales)} ${f.unidad}: se usa ${coma(v, f.decimales)} ${f.unidad}.` : undefined;
  if (tipoDeAjustePieza(d) === 'cilindro') {
    const a = ajusteDeCilindro(d, p);
    const diametroMm = campo === 'diametroMm' ? v : a.diametroMm;
    const mecanica: MecanicaMotor = { ...a.mecanica, ...(campo !== 'diametroMm' ? { [campo]: v } : {}) };
    copia.motor = { cilindros: [{ posicionMm: 0, anguloBancadaGrados: 0, diametroMm, carreraMm: CARRERA_GUARDADA_MM }], mecanica };
  } else if (tipoDeAjustePieza(d) === 'cinta') {
    copia.cinta = { velocidadMs: v };
  } else {
    const e = escapeActual(d, p);
    copia.escape = { ...e, [campo]: campo === 'dientes' ? Math.round(v) : v };
  }
  return { pieza: copia, ...(aviso ? { aviso } : {}) };
}

/** El grafo con esa pieza reemplazada (copia; no toca el original). */
export function grafoConPieza(grafo: GrafoVehiculo, pieza: PiezaColocada): GrafoVehiculo {
  const g = structuredClone(grafo);
  g.piezas = g.piezas.map((x) => (x.uid === pieza.uid ? structuredClone(pieza) : x));
  return g;
}

const SIN_MOTOR = 'el cilindro todavía no es un motor: une pistón, biela y manivela con «Unir»';

/** Las cifras del motor armado que lleva ese cilindro (cilindrada, par máx., potencia, consumo); «—» con su motivo si no forma un motor. */
function cifrasDelCilindro(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): Cifra[] {
  const m = motoresArmados(grafo, def).find((x) => x.cilindros.some((c) => c.cilindro === uid));
  const r = m ? calcularMotorCilindros(m.configuracion) : null;
  const c = (nombre: string, valor: number | null, unidad: string, decimales: number, queLaMueve: string): Cifra => ({
    nombre,
    valor,
    unidad,
    estimada: true,
    decimales,
    queLaMueve,
    ...(valor === null ? { motivo: SIN_MOTOR } : {}),
  });
  return [
    c('Cilindrada del motor', r ? r.cilindradaCm3 : null, 'cm³', 0, 'Sube con un cilindro más ancho o una manivela más larga (más carrera); baja al achicarlos.'),
    c('Par máximo del motor', r ? r.parMaxNm : null, 'N·m', 1, 'Sube con más cilindrada, más compresión, mezcla algo rica y avance cerca de 25°; baja con mezcla pobre o detonación.'),
    c('Potencia del motor', r ? r.potenciaKW : null, 'kW', 1, 'Sube con más par y más giro; baja con detonación o mezcla pobre.'),
    c('Consumo a pleno', r ? r.consumoLh : null, 'L/h', 1, 'Sube con más cilindrada o mezcla rica (λ < 1); baja con mezcla pobre.'),
  ];
}

/** Cuánto atrasa o adelanta un escape contra su meta de vuelta (BL-T7-PULIR, `BancoMotor.md` v3 RJ3). */
export interface MarchaEscape {
  /** Segundos por minuto: positivo atrasa, negativo adelanta. `60 · (1 − meta ÷ vuelta)`, con vuelta = dientes × período. */
  segundosPorMinuto: number;
  /** «Atrasa 5,4 s por minuto», «Adelanta 3,3 s por minuto» o «En hora». */
  texto: string;
  /** Qué lo mueve (RD-10). */
  queLaMueve: string;
  /** «En hora con 0,99 m», o qué cambiar si ningún largo del rango lo pone en hora con esos dientes. */
  pista: string;
}

/** Bajo este desvío (s por minuto) el reloj va «En hora». */
export const EN_HORA_S_POR_MIN = 0.05;
export const TEXTO_MARCHA = 'Lo mueven el largo del péndulo y los dientes de la rueda';

/** La marcha del reloj con ese escape: cuánto atrasa o adelanta por minuto contra `metaVueltaS` (60 s si falta). Pura. */
export function marchaDelEscape(e: EscapePieza): MarchaEscape {
  const meta = e.metaVueltaS !== undefined && Number.isFinite(e.metaVueltaS) && e.metaVueltaS > 0 ? e.metaVueltaS : META_VUELTA_POR_DEFECTO_S;
  const vueltaS = periodoPenduloS(e.largoPenduloM) * e.dientes;
  const n = 60 * (1 - meta / vueltaS);
  const texto = !Number.isFinite(n) ? '—' : Math.abs(n) < EN_HORA_S_POR_MIN ? 'En hora' : `${n > 0 ? 'Atrasa' : 'Adelanta'} ${coma(Math.abs(n), 1)} s por minuto`;
  // El largo que da período = meta ÷ dientes: L = g · (T ÷ 2π)².
  const largo = GRAVEDAD_PENDULO_MS2 * (meta / e.dientes / (2 * Math.PI)) ** 2;
  const [lMin, lMax] = RANGOS_ESCAPE.largoPenduloM;
  const pista =
    largo >= lMin && largo <= lMax
      ? `En hora con ${coma(largo, 2)} m`
      : `Con ${e.dientes} dientes ningún péndulo de ${coma(lMin, 2)} a ${coma(lMax, 2)} m lo pone en hora: cambia los dientes`;
  return { segundosPorMinuto: n, texto, queLaMueve: TEXTO_MARCHA, pista };
}

/** La marcha del escape de esa pieza (con su ajuste), o null si no es un escape. */
export function marchaDePieza(d: DefinicionPieza, p: PiezaColocada): MarchaEscape | null {
  return tipoDeAjustePieza(d) === 'escape' ? marchaDelEscape(escapeActual(d, p)) : null;
}

/** Las cifras del escape: período del péndulo en s y vuelta de su eje en s, con qué las mueve. */
function cifrasDelEscape(d: DefinicionPieza, p: PiezaColocada): Cifra[] {
  return escapeDePieza(p, d)?.cifras ?? [];
}

/** Las filas ▲▼ de antes y después de un ajuste de cilindro o de escape. */
export function filasDeAjustePieza(grafo: GrafoVehiculo, def: BuscarDef, antes: PiezaColocada, despues: PiezaColocada): CambioStat[] {
  const d = def(antes.tipo);
  const tipo = tipoDeAjustePieza(d);
  if (!d || !tipo) return [];
  if (tipo === 'cinta') {
    const c = (p: PiezaColocada): Cifra => ({ nombre: 'Velocidad de la lona', valor: velocidadCinta(d, p), unidad: 'm/s', estimada: false, decimales: 1, queLaMueve: TEXTO_VELOCIDAD_CINTA });
    return [filaDeCambio('velocidadCinta', c(antes), c(despues), 'neutro')];
  }
  if (tipo === 'escape') {
    const a = cifrasDelEscape(d, antes);
    const b = cifrasDelEscape(d, despues);
    return a.map((c, i) => filaDeCambio(i === 0 ? 'periodoEscape' : 'vueltaEscape', c, b[i]!, 'neutro'));
  }
  const a = cifrasDelCilindro(grafoConPieza(grafo, antes), def, antes.uid);
  const b = cifrasDelCilindro(grafoConPieza(grafo, despues), def, despues.uid);
  const claves = ['cilindrada', 'parMotor', 'potenciaMotor', 'consumoMotor'] as const;
  const mejor = ['neutro', 'sube', 'sube', 'baja'] as const;
  return a.map((c, i) => filaDeCambio(claves[i]!, c, b[i]!, mejor[i]!));
}
