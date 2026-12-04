// `motor-cilindros` (D-32): de la configuración de cilindros salen cilindrada, par, potencia, rpm, consumo y masa.
// Función pura. Fórmulas simplificadas (RD-7): una constante de par por litro, un tope de velocidad del pistón y un gasto por kW; sin termodinámica a la vista.
// F6 (`mecanica-motor`, D-47): con `mecanica`, sus factores (`mecanica.ts`) cambian el par, las rpm y el consumo, y salen la curva y la detonación.
import type { AvisoMotor, CilindroMotor, ConfiguracionMotorCilindros, IdMaterial, ResultadoMotorCilindros } from '../../contratos/catalogo';
import { MATERIAL_POR_DEFECTO, esIdMaterial, material } from '../materiales';
import { curvaMotor, factorParBiela, factorRpmBiela, factoresMecanica, recortarMecanica, relacionBiela } from './mecanica';
import { PARED_ENTRE_CILINDROS_MM, RADIO_DEL_BLOQUE_MM, RANGOS_MOTOR } from './rangos';

/** Par por litro de cilindrada con un cilindro cuadrado (carrera = diámetro), en N·m/L. */
export const PAR_POR_LITRO_NM = 100;
/** Cuánto sube el par por litro con carreras largas y baja con carreras cortas: factor = base + pendiente × (carrera ÷ diámetro). */
const FACTOR_PAR_BASE = 0.85;
const FACTOR_PAR_PENDIENTE = 0.25;
/** Velocidad media del pistón que el motor aguanta, en m/s: de ahí salen las rpm máximas (carrera larga, menos rpm). */
export const VELOCIDAD_PISTON_MAX_MS = 20;
export const RPM_TOPE = 12000;
/** Fracción de las rpm máximas donde el motor da su potencia máxima. */
const FRACCION_RPM_POTENCIA = 0.8;
/** Gasto a plena potencia, en litros por kWh. */
export const CONSUMO_L_POR_KWH = 0.3;
/** Gasto al ralentí, en L/h por litro de cilindrada. */
export const RALENTI_L_POR_LITRO = 0.8;
/** Masa: metal del bloque por cm³ de cilindrada (m³ de metal por m³ de cilindrada), partes móviles por cm³ y base fija. */
const METAL_POR_CILINDRADA = 9;
const MOVILES_KG_POR_CM3 = 0.012;
const BASE_FIJA_KG = 10;
const BASE_POR_CILINDRO_KG = 0.5;

const clamp = (x: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, x));

/** Cilindrada de un cilindro, en cm³: π/4 · diámetro² · carrera. */
export function cilindradaDeCilindroCm3(diametroMm: number, carreraMm: number): number {
  return (Math.PI / 4) * (diametroMm / 10) ** 2 * (carreraMm / 10);
}

/** true si dos cilindros se tocan: se pisan a lo largo del cigüeñal y sus bancadas están demasiado cerca una de otra. */
export function cilindrosChocan(a: CilindroMotor, b: CilindroMotor): boolean {
  const separacionAxial = Math.abs(a.posicionMm - b.posicionMm);
  const radios = (a.diametroMm + b.diametroMm) / 2 + PARED_ENTRE_CILINDROS_MM;
  if (separacionAxial >= radios) return false;
  const dAngulo = ((Math.abs(a.anguloBancadaGrados - b.anguloBancadaGrados) % 360) * Math.PI) / 180;
  // Distancia entre los dos ejes a la altura del bloque (cuerda del arco).
  const cuerda = 2 * RADIO_DEL_BLOQUE_MM * Math.abs(Math.sin(dAngulo / 2));
  return cuerda < radios;
}

/** Recorta un cilindro a los rangos y dice qué cambió. Los ángulos se llevan al paso de 15° más cercano. */
export function recortarCilindro(c: CilindroMotor, indice: number): { cilindro: CilindroMotor; avisos: AvisoMotor[] } {
  const avisos: AvisoMotor[] = [];
  const num = (x: number) => (Number.isFinite(x) ? x : 0);
  const cambio = (campo: string, de: number, a: number, unidad: string) =>
    avisos.push({ cilindro: indice, tipo: 'recortado', mensaje: `Cilindro ${indice + 1}: ${campo} ${Math.round(de * 10) / 10} ${unidad} queda en ${Math.round(a * 10) / 10} ${unidad}.` });

  const diametroMm = clamp(num(c.diametroMm), RANGOS_MOTOR.diametroMm);
  if (diametroMm !== c.diametroMm) cambio('el diámetro', c.diametroMm, diametroMm, 'mm');
  const carreraMm = clamp(num(c.carreraMm), RANGOS_MOTOR.carreraMm);
  if (carreraMm !== c.carreraMm) cambio('la carrera', c.carreraMm, carreraMm, 'mm');

  const paso = RANGOS_MOTOR.pasoAnguloGrados;
  const anguloMin = RANGOS_MOTOR.anguloBancadaGrados;
  const anguloBancadaGrados = clamp(Math.round(num(c.anguloBancadaGrados) / paso) * paso, anguloMin);
  if (anguloBancadaGrados !== c.anguloBancadaGrados) cambio('el ángulo de bancada', c.anguloBancadaGrados, anguloBancadaGrados, '°');

  // El cilindro entero tiene que caber en el bloque.
  const mitad = diametroMm / 2;
  const posicionMm = clamp(num(c.posicionMm), [mitad, RANGOS_MOTOR.largoBloqueMm - mitad]);
  if (posicionMm !== c.posicionMm) cambio('la posición', c.posicionMm, posicionMm, 'mm');

  return { cilindro: { posicionMm, anguloBancadaGrados, diametroMm, carreraMm }, avisos };
}

function vacio(avisos: AvisoMotor[], motivo: string): ResultadoMotorCilindros {
  return { cilindros: [], avisos, cilindradaCm3: 0, parMaxNm: 0, potenciaKW: 0, rpmMax: 0, consumoLh: 0, consumoRalentiLh: 0, masaKg: BASE_FIJA_KG, motivoSinPar: motivo };
}

/** Recorta cada cilindro y deja fuera el que choca con uno anterior y el que pasa de 12. Devuelve los que entran, sus avisos y su posición en la lista pedida. */
function armarCilindros(config: ConfiguracionMotorCilindros): { aceptados: CilindroMotor[]; avisos: AvisoMotor[] } {
  const avisos: AvisoMotor[] = [];
  const aceptados: CilindroMotor[] = [];
  /** Posición en la lista pedida de cada cilindro aceptado: los avisos usan los números que el jugador ve. */
  const origen: number[] = [];
  const maximo = RANGOS_MOTOR.cilindros[1];

  config.cilindros.forEach((pedido, i) => {
    if (aceptados.length >= maximo) {
      avisos.push({ cilindro: i, tipo: 'sobra', mensaje: `Cilindro ${i + 1}: un motor lleva como máximo ${maximo} cilindros; este no entra.` });
      return;
    }
    const { cilindro, avisos: a } = recortarCilindro(pedido, i);
    const choca = aceptados.findIndex((otro) => cilindrosChocan(cilindro, otro));
    if (choca >= 0) {
      avisos.push({ cilindro: i, tipo: 'choca', mensaje: `Cilindro ${i + 1} choca con el cilindro ${(origen[choca] ?? 0) + 1}: no entra. Sepáralos o cambia su ángulo.` });
      return;
    }
    avisos.push(...a);
    aceptados.push(cilindro);
    origen.push(i);
  });
  return { aceptados, avisos };
}

/** Los cilindros que entran al motor (recortados), los mismos que `calcularMotorCilindros` deja en `cilindros`. */
export const cilindrosQueEntran = (config: ConfiguracionMotorCilindros): CilindroMotor[] => armarCilindros(config).aceptados;

/**
 * Arma el motor: recorta lo que sale de rango (con aviso), rechaza el cilindro que choca con uno anterior y el que pasa de 12,
 * y calcula las cifras de lo que quedó. Sin cilindros no hay par, y `motivoSinPar` dice por qué.
 */
export function calcularMotorCilindros(config: ConfiguracionMotorCilindros): ResultadoMotorCilindros {
  const { aceptados, avisos } = armarCilindros(config);

  if (aceptados.length === 0) {
    const r = vacio(avisos, config.cilindros.length === 0 ? 'el motor no tiene cilindros' : 'ningún cilindro entró: todos chocan o salen del bloque');
    // Con mecánica, la curva va vacía (el motor no da par) y no hay detonación que avisar.
    if (config.mecanica) {
      r.curva = [];
      r.detonacion = { nivel: 'ninguna', mensaje: 'Sin cilindros no hay combustión.' };
    }
    return r;
  }

  const idMaterial: IdMaterial = esIdMaterial(config.material) ? config.material : MATERIAL_POR_DEFECTO;
  const densidad = material(idMaterial)!.densidadKgM3;

  // La mecánica, si la hay, recortada a sus rangos y a la carrera de estos cilindros (con aviso), y sus factores. Sin ella, todo vale 1 (como antes de F6).
  const recorte = config.mecanica ? recortarMecanica(config.mecanica, aceptados) : undefined;
  if (recorte) avisos.push(...recorte.avisos);
  const mecanica = recorte?.mecanica;
  const factores = mecanica ? factoresMecanica(mecanica) : undefined;

  let cilindradaCm3 = 0;
  /** Par sin la mecánica (el del aire que entra): de él sale el consumo, que no depende de cuánto de ese aire se vuelve par. */
  let parAireNm = 0;
  let parMaxNm = 0;
  let masaKg = BASE_FIJA_KG;
  let rpmMax = RPM_TOPE;
  for (const c of aceptados) {
    const cm3 = cilindradaDeCilindroCm3(c.diametroMm, c.carreraMm);
    cilindradaCm3 += cm3;
    const factorPar = FACTOR_PAR_BASE + FACTOR_PAR_PENDIENTE * (c.carreraMm / c.diametroMm);
    const parCilindro = (cm3 / 1000) * PAR_POR_LITRO_NM * factorPar;
    // La biela va por cilindro: cada uno tiene su carrera, así que su relación biela ÷ carrera es propia.
    const rel = mecanica ? relacionBiela(mecanica.largoBielaMm, c.carreraMm) : undefined;
    parAireNm += parCilindro;
    parMaxNm += parCilindro * (rel === undefined ? 1 : factorParBiela(rel));
    // Metal del bloque: un múltiplo de la cilindrada (m³) por la densidad del material.
    masaKg += cm3 * 1e-6 * METAL_POR_CILINDRADA * densidad + cm3 * MOVILES_KG_POR_CM3 + BASE_POR_CILINDRO_KG;
    const rpmCilindro = (30 * VELOCIDAD_PISTON_MAX_MS) / (c.carreraMm / 1000);
    rpmMax = Math.min(rpmMax, rpmCilindro * (rel === undefined ? 1 : factorRpmBiela(rel)));
  }
  parMaxNm *= factores?.par ?? 1;
  const omegaPotencia = (rpmMax * FRACCION_RPM_POTENCIA * 2 * Math.PI) / 60;
  const potenciaKW = (parMaxNm * omegaPotencia) / 1000;
  // Consumo: el combustible que se le echa al aire que entra (par del aire × giro de la potencia máxima), por 1 ÷ λ. La compresión y el avance no cambian
  // cuánto se gasta sino cuánto par sale de eso: con más compresión el mismo gasto da más potencia.
  const consumoLh = ((parAireNm * omegaPotencia) / 1000) * CONSUMO_L_POR_KWH * (factores?.consumo ?? 1);
  const resultado: ResultadoMotorCilindros = {
    cilindros: aceptados,
    avisos,
    cilindradaCm3,
    parMaxNm,
    potenciaKW,
    rpmMax,
    consumoLh,
    consumoRalentiLh: (cilindradaCm3 / 1000) * RALENTI_L_POR_LITRO * (factores?.consumo ?? 1),
    masaKg,
  };
  // La curva y la detonación salen solo con mecánica: un motor de antes de F6 queda como estaba (su par por rpm lo da `parACurvaNm` sin curva).
  if (factores) {
    resultado.curva = curvaMotor(resultado, true);
    resultado.detonacion = factores.detonacion;
    if (factores.detonacion.nivel !== 'ninguna') avisos.push({ cilindro: 0, tipo: 'detona', mensaje: factores.detonacion.mensaje });
  }
  return resultado;
}

/** Consumo con una carga de 0 a 1, en L/h: va del ralentí a plena carga. Sin cilindros, 0. */
export function consumoConCargaLh(r: ResultadoMotorCilindros, carga: number): number {
  const c = Math.min(1, Math.max(0, Number.isFinite(carga) ? carga : 0));
  return r.consumoRalentiLh + (r.consumoLh - r.consumoRalentiLh) * c;
}

/**
 * Lo que da el motor en un paso: con la fracción de combustible que recibió (0 a 1) y la carga pedida (0 a 1).
 * Sin combustible (fracción 0) el par y la potencia son 0 y el motor se detiene.
 */
export function salidaMotor(r: ResultadoMotorCilindros, carga: number, fraccionCombustible: number): { parNm: number; potenciaKW: number; consumoLh: number } {
  const f = Math.min(1, Math.max(0, Number.isFinite(fraccionCombustible) ? fraccionCombustible : 0));
  const c = Math.min(1, Math.max(0, Number.isFinite(carga) ? carga : 0));
  if (f <= 0 || r.cilindros.length === 0) return { parNm: 0, potenciaKW: 0, consumoLh: 0 };
  return { parNm: r.parMaxNm * c * f, potenciaKW: r.potenciaKW * c * f, consumoLh: consumoConCargaLh(r, c) };
}
