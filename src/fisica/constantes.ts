// Constantes de la física simplificada (D-9). Las usan `simulacion-fisica` y `calculo-stats`,
// para que la estimación (D-6) y la medida salgan de las mismas fórmulas.
import { Box3, Vector3 } from 'three';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaPieza } from '../vehiculo/geometria';
import { datosDeAleta } from './aletas';
import type { AletaDatos } from './cohete';

export const PASO_FISICA_S = 1 / 60;
export const DENSIDAD_AIRE_NIVEL_MAR = 1.225;
/** Resistencia a la rodadura (adimensional). */
export const COEF_RODADURA = 0.015;
/** Coeficiente de arrastre por el área frontal de la caja envolvente. */
export const COEF_ARRASTRE = 0.9;

/** Área frontal (vista desde adelante) de la caja del vehículo, en m². */
export function areaFrontalM2(caja: Box3): number {
  if (caja.isEmpty()) return 0;
  return Math.max(0, caja.max.x - caja.min.x) * Math.max(0, caja.max.y - caja.min.y);
}

/**
 * Área de frente del cuerpo del vehículo, en m² (BL-T8-AIRE, decisión 2b, criterio 3 de F8): la de la caja de sus piezas vista desde adelante,
 * **sin** las piezas que ya llevan su propio arrastre: las aletas (toda pieza que declara `cn`, a las que la física les aplica su fuerza normal y
 * de canto) y las de categoría `ala`. Es el mismo criterio que el cohete con su cuerpo («las aletas no cuentan para la forma del cuerpo»).
 * La usan las cuatro lecturas del arrastre del cuerpo: la física (`simulacion.ts`), las stats del carro y del tren (`stats/`) y la capa de aire
 * del taller (`vistas/aire.ts`). Sin piezas de cuerpo, 0: el aire solo empuja a las aletas.
 */
export function areaFrontalCuerpoM2(grafo: GrafoVehiculo, def: BuscarDef): number {
  const caja = new Box3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d || d.categoria === 'ala' || datosDeAleta(d, p)) continue;
    caja.union(cajaPieza(d, p));
  }
  return areaFrontalM2(caja);
}

/** CdA del cuerpo de un vehículo sin propulsor, en m²: `COEF_ARRASTRE` × `areaFrontalCuerpoM2`. */
export function cdACuerpoVehiculoM2(grafo: GrafoVehiculo, def: BuscarDef): number {
  return COEF_ARRASTRE * areaFrontalCuerpoM2(grafo, def);
}

/**
 * Fuerza del aire sobre una aleta, en N y en el marco en que vienen `vel` (m/s, la de la aleta respecto del aire) y la aleta: la de la física
 * (`aplicarAletasTierra`) y la capa de aire: normal −½·ρ·CN·A·|v|·(v·n)·n y de canto −½·ρ·Cd·A·|v|·v. La usa la sustentación de las stats.
 */
export function fuerzaAireAletaN(a: AletaDatos, vel: Vector3, rho: number): Vector3 {
  const rapidez = vel.length();
  if (!(rapidez >= 0.01) || !(rho > 0)) return new Vector3();
  const n = a.normalLocal.clone().normalize();
  return n.multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * rapidez * vel.dot(n)).addScaledVector(vel, -0.5 * rho * a.cdCanto * a.areaM2 * rapidez);
}

// — Carro (BL-T1-CARRO): suspensión, agarre, dirección y freno por rueda. Las usan la física y las cifras de stats. —

/** Par de freno por rueda con el pedal a fondo, en N·m. El agarre lo limita antes en suelo firme. */
export const PAR_FRENO_NM = 700;
/** Ángulo de las ruedas delanteras con el carro quieto, en grados. */
export const ANGULO_GIRO_MAX_GRADOS = 32;
/** A esta velocidad el ángulo máximo baja a la mitad (m/s). Más rápido, la dirección se cierra: menos vuelco. */
export const VELOCIDAD_GIRO_REF_MS = 12;
/** El volante no pasa del ángulo con que el carro pediría esta fracción de μ·g de aceleración lateral: pasado eso, derrapa sin girar sobre su eje. */
export const FACTOR_GIRO_AGARRE = 1.3;
/** Qué tan rápido gira el volante hacia lo pedido, en °/s. */
export const VELOCIDAD_VOLANTE_GRADOS_S = 220;
/** Una rueda delantera está a más de esto por delante del centro de masa, en m. */
export const UMBRAL_DELANTERA_M = 0.1;

/** Rigidez y recorrido de suspensión si la pieza no los declara (carros de ejemplo viejos). */
export const RIGIDEZ_DEFECTO_NM = 30000;
export const RECORRIDO_DEFECTO_M = 0.2;
/** Agarre de neumático (μ) si la pieza no lo declara. */
export const AGARRE_DEFECTO = 1;
/** Fracción del amortiguamiento crítico de cada rueda. */
export const AMORTIGUAMIENTO_RELATIVO = 0.55;
/** Con el recorrido agotado, la suspensión se endurece (tope de goma): múltiplo de la rigidez. */
export const FACTOR_TOPE = 8;

/** Deslizamiento lateral (v lateral / v adelante) donde el neumático llega a su tope de agarre. */
export const DESLIZAMIENTO_PICO = 0.18;
/** Las ruedas que no giran agarran de lado un poco más que las delanteras: al límite el carro empuja recto (subvira) en vez de girar sobre sí mismo. */
export const FACTOR_AGARRE_LATERAL_TRASERO = 1.2;
/** Velocidad mínima con que se mide el deslizamiento, en m/s: evita dividir por ~0 al arrancar. */
export const VELOCIDAD_MIN_DESLIZAMIENTO_MS = 2;
/** El freno y la tracción nunca bajan de esta fracción del agarre aunque el neumático derrape de lado. */
export const PISO_LONGITUDINAL = 0.25;
/** Altura (fracción de la que hay al centro de masa) donde actúan las fuerzas del neumático: 1 = sin cabeceo. */
export const ALTURA_FUERZA_LONGITUDINAL = 1;
export const ALTURA_FUERZA_LATERAL = 0.45;

// — Ruedas técnicas (BL-T4-RUEDAS, D-43): cómo el radio y el ancho de cada rueda cambian su masa y su agarre. Las usan la física y las cifras de stats. —

/** Cuánto sube el agarre (μ) con cada unidad de ancho relativo sobre el de referencia: 1 + K·(ancho ÷ ancho de referencia − 1). Un neumático el doble de ancho agarra un 40 % más (modelo simple, declarado). */
export const AGARRE_POR_ANCHO = 0.4;
/** Tope del factor de agarre por ancho: una rueda muy fina no pierde más de un 30 % de μ, una muy gorda no gana más de un 40 %. */
export const FACTOR_AGARRE_ANCHO_MIN = 0.7;
export const FACTOR_AGARRE_ANCHO_MAX = 1.4;

/** Factor sobre el agarre (μ) de una rueda según su ancho frente al de referencia (el de su collider en el catálogo). 1 con el ancho de referencia. */
export function factorAgarrePorAncho(anchoM: number, anchoRefM: number): number {
  if (!(anchoRefM > 0) || !(anchoM > 0)) return 1;
  return Math.min(FACTOR_AGARRE_ANCHO_MAX, Math.max(FACTOR_AGARRE_ANCHO_MIN, 1 + AGARRE_POR_ANCHO * (anchoM / anchoRefM - 1)));
}

/**
 * Cuánto más agarra la goma deportiva que la de serie al acelerar y al frenar (F24, H12). Regla del juego, no cifra medida de una llanta: con el V8 6.2 y
 * 1.710 kg, el 0 a 100 km/h baja de 8,0 a 5,2 s. De lado no suma: con más agarre de lado, ese mismo carro se volcaba al girar a fondo.
 */
export const FACTOR_GOMA_DEPORTIVA = 1.7;

/**
 * Masa de una rueda con su medida, en kg: la de referencia por (radio ÷ radio de referencia) × (ancho ÷ ancho de referencia). Es la masa de un
 * neumático hueco (cáscara cuya superficie crece con el radio y con el ancho), no la de un disco macizo, que crecería con el cuadrado del radio.
 */
export function masaRuedaPorMedidaKg(masaRefKg: number, radioM: number, anchoM: number, radioRefM: number, anchoRefM: number): number {
  if (!(radioRefM > 0) || !(anchoRefM > 0)) return masaRefKg;
  return masaRefKg * (radioM / radioRefM) * (anchoM / anchoRefM);
}

/** Velocidad de referencia para la distancia de frenado y el radio de giro, en km/h. */
export const VELOCIDAD_FRENADO_REF_KMH = 60;
export const VELOCIDAD_GIRO_CIFRA_KMH = 10;

// — Cohete (BL-T2-COHETE): empuje, aire y control. Las usan la física y las cifras de stats (misma fórmula para estimar y medir). —

/** Un vehículo con propulsor puede ir mucho más rápido que un carro: la simulación no se «dispara» antes de esta velocidad, en m/s. */
export const VELOCIDAD_EXPLOSION_COHETE_MS = 5000;
/** Fuerza lateral del aire sobre el cuerpo (flujo cruzado): la fuerza es ½·ρ·CN·área lateral·v_lateral². Un cilindro de lado vale cerca de 1. */
export const CN_CUERPO = 0.8;
/** Cuánto baja el arrastre un cono con la punta a tope (ahusado 0,9): fracción del coeficiente de arrastre del cuerpo. */
export const REDUCCION_CONO_MAX = 0.75;
/** Ahusado con el que un cono llega a su reducción máxima (el tope de la pieza). */
export const AHUSADO_CONO_MAX = 0.9;
/** El eje de un cono cuenta si apunta al del cohete con este coseno o más (unos 26°): al revés o de lado no ayuda. */
export const COSENO_CONO_ALINEADO = 0.9;
/** Desalineación fija del empuje de cada propulsor, en grados: nada es perfecto. Sin aletas ni control, el cohete se va torciendo. */
export const DESALINEACION_EMPUJE_GRADOS = 0.02;
/** Un paso de la estimación de la altitud máxima, en s. */
export const PASO_ESTIMACION_S = 0.05;
/** La estimación de la altitud no sigue más allá de este tiempo de vuelo, en s. */
export const TIEMPO_MAX_ESTIMACION_S = 1800;
/** Velocidad de giro que pide el mando a tope (cabeceo o guiñada), en rad/s: unos 29 °/s. Soltar el mando frena el giro (control arcade). */
export const VELOCIDAD_GIRO_CONTROL_RAD_S = 0.5;
/** En cuánto tiempo el control lleva la velocidad de giro a la pedida, en s. */
export const RESPUESTA_CONTROL_S = 0.25;
