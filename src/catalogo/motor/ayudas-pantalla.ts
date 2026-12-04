// `mecanica-motor` (D-47): cuentas que piden el panel del motor y el banco (contratos visuales PanelMotor y BancoMotor de BL-P4) y que no son campos de contrato:
// el tramo de cada barra donde el motor detona, la fase del ciclo de cuatro tiempos de cada cilindro y la curva calculada en pasos parejos de rpm (la referencia del barrido).
// Puras, sobre las mismas fórmulas del vehículo; nada sabe qué motor ni qué ejemplo las llama.
import type { CausaDetonacion, ConfiguracionMotorCilindros, MecanicaMotor, PuntoCurvaMotor, ResultadoMotorCilindros } from '../../contratos/catalogo';
import { RANGOS_MECANICA, RPM_RALENTI, mecanicaPorDefecto, potenciaDeParKW } from '../../contratos/catalogo';
import { cilindrosQueEntran } from './calculo';
import { RIESGO_LEVE, RIESGO_FUERTE, parACurvaNm, recortarMecanica, riesgoDetonacion } from './mecanica';

/** Las barras que pueden detonar y su causa. La biela no detona: no tiene tramo. */
const BARRA_DE_CAUSA: Record<CausaDetonacion, keyof MecanicaMotor> = { compresion: 'compresion', avance: 'avanceGrados', mezcla: 'mezcla' };

export interface TramoDetonacion {
  barra: keyof MecanicaMotor;
  /** Desde dónde detona (leve o fuerte) esta barra con las otras tres como están, en las unidades de la barra; null si en todo su rango no detona. */
  leveDesde: number | null;
  /** Desde dónde detona fuerte; null si no llega. */
  fuerteDesde: number | null;
}

/**
 * El tramo de cada barra donde el motor detona, con las otras barras quietas (para rayar el riel), y la barra que más baja la detonación ahora (la de la causa).
 * Las tres causas crecen con su barra (más compresión, más avance, λ más pobre), así que cada tramo va de un valor al máximo del rango.
 * Busca el borde con 40 pasos de bisección: exacto a la precisión de la pantalla.
 */
export function tramosDetonacion(config: ConfiguracionMotorCilindros): { tramos: TramoDetonacion[]; bajaEsta: keyof MecanicaMotor | null } {
  const cilindros = cilindrosQueEntran(config);
  const { mecanica } = recortarMecanica(config.mecanica ?? mecanicaPorDefecto({ cilindros }), cilindros);
  const borde = (barra: keyof MecanicaMotor, umbral: number): number | null => {
    const [min, max] = RANGOS_MECANICA[barra];
    const riesgo = (v: number) => riesgoDetonacion({ ...mecanica, [barra]: v }).riesgo;
    if (riesgo(max) <= umbral) return null;
    if (riesgo(min) > umbral) return min;
    let [a, b] = [min, max];
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2;
      if (riesgo(m) > umbral) b = m;
      else a = m;
    }
    return b;
  };
  const tramos = (Object.values(BARRA_DE_CAUSA) as (keyof MecanicaMotor)[]).map((barra) => ({
    barra,
    leveDesde: borde(barra, RIESGO_LEVE),
    fuerteDesde: borde(barra, RIESGO_FUERTE - 1e-12),
  }));
  const { riesgo, porCausa } = riesgoDetonacion(mecanica);
  let bajaEsta: keyof MecanicaMotor | null = null;
  if (riesgo > RIESGO_LEVE) {
    const causa = (Object.keys(porCausa) as CausaDetonacion[]).reduce((x, y) => (porCausa[y] > porCausa[x] ? y : x));
    bajaEsta = BARRA_DE_CAUSA[causa];
  }
  return { tramos, bajaEsta };
}

/** Los cuatro tiempos, de 180° de cigüeñal cada uno, empezando por la admisión. */
export type FaseCiclo = 'admision' | 'compresion' | 'explosion' | 'escape';
const FASES: FaseCiclo[] = ['admision', 'compresion', 'explosion', 'escape'];

/**
 * La fase del ciclo de cuatro tiempos de cada cilindro (los que entran) con el cigüeñal en `anguloCicloGrados` (0 a 720: un ciclo son dos vueltas).
 * El cilindro i va (720 ÷ n) × i grados detrás del primero, sin el módulo 360 de `desfaseCilindroGrados` (que solo da la pose): dos cilindros con la misma pose
 * pueden estar en fases distintas (en el 4 en línea, el 1 explota cuando el 3 admite). A 0° el primer cilindro empieza la admisión.
 */
export function fasesCiclo(config: ConfiguracionMotorCilindros, anguloCicloGrados: number): FaseCiclo[] {
  const n = cilindrosQueEntran(config).length;
  const giro = Number.isFinite(anguloCicloGrados) ? anguloCicloGrados : 0;
  return Array.from({ length: n }, (_, i) => {
    const a = (((giro - (720 / n) * i) % 720) + 720) % 720;
    return FASES[Math.min(3, Math.floor(a / 180))]!;
  });
}

/**
 * La curva calculada en pasos parejos de `pasoRpm` desde el primer múltiplo del paso que no baja del ralentí hasta antes de las rpm máximas (el banco la compara
 * con lo que mide al barrer). Usa `parACurvaNm`, la misma cuenta que el tren motriz. Vacía sin cilindros o con un paso que no es positivo.
 */
export function curvaEnPasos(r: ResultadoMotorCilindros, pasoRpm: number): PuntoCurvaMotor[] {
  if (r.cilindros.length === 0 || !(pasoRpm > 0)) return [];
  const puntos: PuntoCurvaMotor[] = [];
  for (let rpm = Math.ceil(RPM_RALENTI / pasoRpm) * pasoRpm; rpm < r.rpmMax; rpm += pasoRpm) {
    const parNm = parACurvaNm(r, rpm);
    puntos.push({ rpm, parNm, potenciaKW: potenciaDeParKW(parNm, rpm) });
  }
  return puntos;
}
