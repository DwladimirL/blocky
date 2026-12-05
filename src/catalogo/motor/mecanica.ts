// `mecanica-motor` (D-47): el motor por dentro. De los cuatro parámetros de `MecanicaMotor` (biela, compresión, mezcla, avance) salen unos factores
// que `calcularMotorCilindros` aplica al par, a las rpm y al consumo; la detonación con su causa; la forma de la curva de par contra rpm;
// y la cinemática de cada cilindro (`posesMotor`). Funciones puras, sin termodinámica a la vista (RD-7): cada factor es una cuenta corta con su porqué.
// Con `mecanicaPorDefecto(config)` todos los factores valen 1: el motor da las cifras de antes de F6 (criterio 3).
// Las mismas funciones las usan el vehículo, el banco y el motor armado a mano (D-63): nada aquí sabe qué pieza o qué ejemplo las llama (criterio 10).
import type {
  AvisoMotor,
  CausaDetonacion,
  CilindroMotor,
  DetonacionMotor,
  MecanicaMotor,
  PuntoCurvaMotor,
  ResultadoMotorCilindros,
} from '../../contratos/catalogo';
import {
  MECANICA_POR_DEFECTO,
  PUNTOS_CURVA_MOTOR,
  RANGOS_MECANICA,
  RELACION_BIELA_CARRERA_DEFECTO,
  RPM_RALENTI,
  potenciaDeParKW,
  rpmDePuntoCurva,
} from '../../contratos/catalogo';

const limitar = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

// — Compresión —
/**
 * Exponente de la cuenta de rendimiento: rendimiento ∝ 1 − compresión^(−0,3). Comprimir más saca más trabajo de la misma mezcla, cada vez menos por punto:
 * de 10:1 a 14:1 sube el par ≈ 10 %; de 10:1 a 6:1 lo baja ≈ 17 %.
 */
const EXPONENTE_RENDIMIENTO = 0.3;
const rendimiento = (compresion: number) => 1 - compresion ** -EXPONENTE_RENDIMIENTO;

// — Mezcla (λ) —
/** La mezcla que da más par: un poco rica. Más rica que esto ya sobra combustible que no se quema. */
export const MEZCLA_MAX_PAR = 0.9;
/** Par extra en la mezcla de más par (λ 0,9) respecto de la justa. */
const PAR_EXTRA_RICA = 0.05;
/** Cuánto par vuelve a perder por cada 0,1 más rica que λ 0,9 (combustible que ya no se quema). */
const PERDIDA_MUY_RICA_POR_DECIMA = 0.03;
/** Cuánto par pierde por cada 0,1 de λ por encima de 1 (pobre: falta combustible para todo el aire). */
const PERDIDA_POBRE_POR_DECIMA = 0.08;

// — Avance —
/** El avance de más par para estos motores, en grados antes del punto muerto superior. Antes de él la mezcla se quema tarde; pasado él empuja contra el pistón que sube y detona. */
export const AVANCE_OPTIMO_GRADOS = 25;
/** Cuánto par se pierde con 20° de distancia al óptimo (la pérdida crece con el cuadrado de la distancia). */
const PERDIDA_AVANCE_20_GRADOS = 0.15;

// — Biela —
/** Par extra por cada 0,4 de biela ÷ carrera por encima de 1,8 (biela larga: menos empuje de costado del pistón contra la pared, menos roce). */
const ROCE_POR_RELACION = 0.05;
/** Cuánto bajan las rpm máximas por cada 0,4 de biela ÷ carrera por encima de 1,8 (biela larga: más pesada, el motor gira menos). */
const RPM_POR_RELACION = 0.1;

// — Detonación —
/** Desde qué compresión empieza el riesgo, y cuántos puntos de compresión suman 1 de riesgo. 14:1 sola llega a fuerte. */
const COMPRESION_SIN_RIESGO = 11;
const COMPRESION_POR_RIESGO = 1.5;
/** Grados de avance pasado el óptimo que suman 1 de riesgo. 40° solos llegan a fuerte. */
const AVANCE_POR_RIESGO = 7.5;
/** Desde qué λ la mezcla pobre empieza a detonar (quema más caliente), y cuánto λ suma 1 de riesgo. λ 1,2 sola llega a fuerte. */
const MEZCLA_SIN_RIESGO = 1.05;
const MEZCLA_POR_RIESGO = 0.075;
/** Cuánto riesgo quita cada 0,1 de mezcla rica (el combustible de más enfría la carga). */
const ALIVIO_RICA_POR_DECIMA = 0.5;
/** Umbrales de nivel sobre el riesgo total: hasta 0,5 nada, hasta 1,5 leve, desde 1,5 fuerte. */
export const RIESGO_LEVE = 0.5;
export const RIESGO_FUERTE = 1.5;
/** Cuánto baja el par por cada punto de riesgo pasado `RIESGO_LEVE`: par × 1 ÷ (1 + 0,15 × exceso). Nunca llega a 0: falla sin romper (D-17). */
const PERDIDA_POR_RIESGO = 0.15;

/** Forma de la curva a plena carga, como fracción del par máximo: al ralentí, desde dónde está plana, hasta dónde, y en las rpm máximas. */
export const FORMA_CURVA = { alRalenti: 0.75, planaDesde: 0.5, planaHasta: 0.8, enRpmMax: 0.7 } as const;

/** Los factores que la mecánica aplica al motor. Todos 1 con la mecánica de referencia. */
export interface FactoresMecanica {
  /** Multiplica el par de todo el motor (compresión × mezcla × avance × detonación; la biela va por cilindro). */
  par: number;
  /** Multiplica el consumo: 1 ÷ λ (el aire que entra es el mismo; con menos λ se le echa más combustible). */
  consumo: number;
  /** Riesgo de detonación (0 = nada) y lo que aporta cada causa. */
  riesgo: number;
  riesgoPorCausa: Record<CausaDetonacion, number>;
  detonacion: DetonacionMotor;
}

/** Recorta la mecánica a `RANGOS_MECANICA` y a lo que la biela puede con estos cilindros (biela ÷ carrera dentro del rango con cada uno). Avisa lo que cambió. */
export function recortarMecanica(m: MecanicaMotor, cilindros: CilindroMotor[]): { mecanica: MecanicaMotor; avisos: AvisoMotor[] } {
  const avisos: AvisoMotor[] = [];
  const fmt = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
  const campo = (clave: keyof MecanicaMotor, nombre: string, unidad: string, min: number, max: number): number => {
    const pedido = m[clave];
    const ok = Number.isFinite(pedido) ? pedido : MECANICA_POR_DEFECTO[clave];
    const v = limitar(ok, min, max);
    if (v !== pedido) avisos.push({ cilindro: 0, tipo: 'recortado', mensaje: `${nombre} ${Number.isFinite(pedido) ? fmt(pedido) : '—'}${unidad} queda en ${fmt(v)}${unidad}.` });
    return v;
  };
  const r = RANGOS_MECANICA;
  const compresion = campo('compresion', 'La compresión', ':1', ...r.compresion);
  const mezcla = campo('mezcla', 'La mezcla λ', '', ...r.mezcla);
  const avanceGrados = campo('avanceGrados', 'El avance', '°', ...r.avanceGrados);
  // La biela: primero su propio rango, después lo que cumple biela ÷ carrera con todos los cilindros (si los cilindros piden cosas imposibles a la vez, gana el rango propio).
  let bMin = r.largoBielaMm[0];
  let bMax = r.largoBielaMm[1];
  const carreras = cilindros.map((c) => c.carreraMm);
  if (carreras.length > 0) {
    const min = Math.max(bMin, r.relacionBielaCarrera[0] * Math.max(...carreras));
    const max = Math.min(bMax, r.relacionBielaCarrera[1] * Math.min(...carreras));
    if (min <= max) [bMin, bMax] = [min, max];
  }
  const largoBielaMm = campo('largoBielaMm', 'La biela', ' mm', bMin, bMax);
  return { mecanica: { largoBielaMm, compresion, mezcla, avanceGrados }, avisos };
}

/** Factor de par de la mezcla: sube hasta λ 0,9 (+5 %), más rica vuelve a bajar un poco (λ 0,8: +2 %); pobre baja 8 % por cada 0,1. */
function factorMezcla(l: number): number {
  if (l >= 1) return 1 - PERDIDA_POBRE_POR_DECIMA * ((l - 1) / 0.1);
  if (l >= MEZCLA_MAX_PAR) return 1 + PAR_EXTRA_RICA * ((1 - l) / (1 - MEZCLA_MAX_PAR));
  return 1 + PAR_EXTRA_RICA - PERDIDA_MUY_RICA_POR_DECIMA * ((MEZCLA_MAX_PAR - l) / 0.1);
}

/** Pérdida por estar lejos del avance óptimo (0 en el óptimo). */
const perdidaAvance = (a: number) => PERDIDA_AVANCE_20_GRADOS * ((a - AVANCE_OPTIMO_GRADOS) / 20) ** 2;

const MENSAJE_CAUSA: Record<CausaDetonacion, string> = {
  compresion: 'la compresión es muy alta: bájala',
  avance: 'el encendido va muy adelantado: baja el avance',
  mezcla: 'la mezcla es muy pobre: enriquécela (baja λ)',
};

/** Riesgo de detonación de una mecánica ya recortada: lo que aporta cada causa, menos el alivio de la mezcla rica. */
export function riesgoDetonacion(m: MecanicaMotor): { riesgo: number; porCausa: Record<CausaDetonacion, number> } {
  const porCausa: Record<CausaDetonacion, number> = {
    compresion: Math.max(0, (m.compresion - COMPRESION_SIN_RIESGO) / COMPRESION_POR_RIESGO),
    avance: Math.max(0, (m.avanceGrados - AVANCE_OPTIMO_GRADOS) / AVANCE_POR_RIESGO),
    mezcla: Math.max(0, (m.mezcla - MEZCLA_SIN_RIESGO) / MEZCLA_POR_RIESGO),
  };
  const alivio = Math.max(0, (1 - m.mezcla) / 0.1) * ALIVIO_RICA_POR_DECIMA;
  const riesgo = Math.max(0, porCausa.compresion + porCausa.avance + porCausa.mezcla - alivio);
  return { riesgo, porCausa };
}

/** Nivel, causa (la que más aporta) y mensaje de un riesgo. */
export function detonacionDeRiesgo(riesgo: number, porCausa: Record<CausaDetonacion, number>): DetonacionMotor {
  if (riesgo <= RIESGO_LEVE) return { nivel: 'ninguna', mensaje: 'Sin detonación: la mezcla se quema pareja.' };
  const causa = (Object.keys(porCausa) as CausaDetonacion[]).reduce((a, b) => (porCausa[b] > porCausa[a] ? b : a));
  const nivel = riesgo >= RIESGO_FUERTE ? 'fuerte' : 'leve';
  const efecto = nivel === 'fuerte' ? 'Detona fuerte y pierde par' : 'Detona un poco y pierde algo de par';
  return { nivel, causa, mensaje: `${efecto}: ${MENSAJE_CAUSA[causa]}.` };
}

/** Los factores de una mecánica ya recortada. */
export function factoresMecanica(m: MecanicaMotor): FactoresMecanica {
  const ref = MECANICA_POR_DEFECTO;
  const { riesgo, porCausa } = riesgoDetonacion(m);
  const compresion = rendimiento(m.compresion) / rendimiento(ref.compresion);
  const mezcla = factorMezcla(m.mezcla) / factorMezcla(ref.mezcla);
  const avance = (1 - perdidaAvance(m.avanceGrados)) / (1 - perdidaAvance(ref.avanceGrados));
  const detona = 1 / (1 + PERDIDA_POR_RIESGO * Math.max(0, riesgo - RIESGO_LEVE));
  return { par: compresion * mezcla * avance * detona, consumo: ref.mezcla / m.mezcla, riesgo, riesgoPorCausa: porCausa, detonacion: detonacionDeRiesgo(riesgo, porCausa) };
}

/** Biela ÷ carrera de un cilindro, llevada al rango (si la biela no cumple con este cilindro, se cuenta con el borde). */
export const relacionBiela = (largoBielaMm: number, carreraMm: number) => limitar(largoBielaMm / carreraMm, ...RANGOS_MECANICA.relacionBielaCarrera);
/** Factor de par por cilindro de la biela: 1 en la relación de referencia; +5 % por cada 0,4 más larga. */
export const factorParBiela = (rel: number) => 1 + (ROCE_POR_RELACION * (rel - RELACION_BIELA_CARRERA_DEFECTO)) / 0.4;
/** Factor de rpm máximas por cilindro de la biela: 1 en la relación de referencia; −10 % por cada 0,4 más larga. */
export const factorRpmBiela = (rel: number) => 1 - (RPM_POR_RELACION * (rel - RELACION_BIELA_CARRERA_DEFECTO)) / 0.4;

/** Fracción del par máximo a `rpm` en un motor de `rpmMax`, con la forma de `FORMA_CURVA` (rectas entre sus puntos). */
export function formaCurva(rpm: number, rpmMax: number): number {
  const f = FORMA_CURVA;
  const x = limitar(rpm, RPM_RALENTI, rpmMax) / rpmMax;
  const x0 = Math.min(RPM_RALENTI / rpmMax, f.planaDesde);
  if (x <= f.planaDesde) return f.planaDesde - x0 <= 0 ? 1 : f.alRalenti + ((1 - f.alRalenti) * (x - x0)) / (f.planaDesde - x0);
  if (x <= f.planaHasta) return 1;
  return 1 + ((f.enRpmMax - 1) * (x - f.planaHasta)) / (1 - f.planaHasta);
}

/** Par a plena carga a `rpm` de un motor sin mecánica (como antes de F6): el par máximo hasta donde la potencia llega a su tope, y después potencia ÷ giro. */
export function parSinMecanicaNm(r: Pick<ResultadoMotorCilindros, 'parMaxNm' | 'potenciaKW'>, rpm: number): number {
  const omega = Math.max((rpm * 2 * Math.PI) / 60, 1);
  return Math.min(r.parMaxNm, (r.potenciaKW * 1000) / omega);
}

/** La curva de `PUNTOS_CURVA_MOTOR` puntos de un motor: con mecánica, con `formaCurva`; sin ella, con `parSinMecanicaNm` (la de antes de F6). */
export function curvaMotor(r: Pick<ResultadoMotorCilindros, 'parMaxNm' | 'potenciaKW' | 'rpmMax'>, conMecanica: boolean): PuntoCurvaMotor[] {
  const puntos: PuntoCurvaMotor[] = [];
  for (let i = 0; i < PUNTOS_CURVA_MOTOR; i++) {
    const rpm = rpmDePuntoCurva(i, r.rpmMax);
    const parNm = conMecanica ? r.parMaxNm * formaCurva(rpm, r.rpmMax) : parSinMecanicaNm(r, rpm);
    puntos.push({ rpm, parNm, potenciaKW: potenciaDeParKW(parNm, rpm) });
  }
  return puntos;
}

/**
 * Par a plena carga a `rpm` (N·m), el que usa el tren motriz. Con mecánica (el resultado trae `detonacion`), la curva interpolada en línea entre sus puntos
 * (antes del ralentí, el del ralentí; desde las rpm máximas, 0: el motor no pasa de ahí). Sin mecánica, `parSinMecanicaNm` (igual que antes de F6).
 */
export function parACurvaNm(r: ResultadoMotorCilindros, rpm: number): number {
  if (r.cilindros.length === 0) return 0;
  if (rpm >= r.rpmMax) return 0;
  if (!r.detonacion || !r.curva || r.curva.length === 0) return parSinMecanicaNm(r, rpm);
  const c = r.curva;
  if (rpm <= c[0]!.rpm) return c[0]!.parNm;
  for (let i = 1; i < c.length; i++) {
    const b = c[i]!;
    if (rpm <= b.rpm) {
      const a = c[i - 1]!;
      return a.parNm + ((b.parNm - a.parNm) * (rpm - a.rpm)) / (b.rpm - a.rpm);
    }
  }
  return c[c.length - 1]!.parNm;
}
