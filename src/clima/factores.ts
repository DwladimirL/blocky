// Nodo `clima` (F13, D-115, BL-T13-CLIMA): la tabla de factores del clima, cada cifra con su fuente, y el factor de un clima con esa tabla.
// Pura: sin DOM ni física. La forma (`TablaFactoresClima`, `factorClima`, `multiplicadorDe`) es del contrato `src/contratos/clima.ts`; aquí van solo las cifras.
//
// Cómo salen las cifras: el juego tiene un agarre «seco» por pieza (μ de `ruedas.ts` y la fricción de `contacto.ts`). El clima no fija un μ nuevo: lo multiplica
// por la razón entre el coeficiente de adherencia en esa superficie y el de asfalto seco, con los valores medios de la tabla de referencia de abajo.
//   - Agarre de rueda (lo que da la frenada y la tracción): razón de los valores PICO (μp), los que usa una rueda que rueda sin bloquearse.
//   - Fricción con el suelo (piezas que se arrastran): razón de los valores DESLIZANDO (μs).
import { factorClima, multiplicadorDe, type EstadoClima, type FactorClima, type FilaFactorClima, type TablaFactoresClima } from '../contratos/clima';

/** Una fila de la tabla de referencia: el coeficiente pico (μp) y deslizando (μs), sin unidad, como los publica la fuente (rango → su punto medio). */
export interface AdherenciaReferencia {
  /** Coeficiente de adherencia pico, punto medio del rango publicado. */
  picoMu: number;
  /** Coeficiente deslizando, punto medio del rango publicado. */
  deslizandoMu: number;
  /** El rango tal como sale en la fuente, para el panel y la entrega. */
  textoFuente: string;
}

/** La referencia: J. Y. Wong, «Theory of Ground Vehicles», 3.ª ed., Wiley 2001, cap. 1, tabla 1.2 «Average Values of Coefficient of Road Adhesion». */
export const FUENTE_WONG = 'J. Y. Wong, Theory of Ground Vehicles (3.ª ed., Wiley, 2001), tabla 1.2 «Average Values of Coefficient of Road Adhesion»';

/** Contraste para la lluvia: Jones y Childers, citado en HyperPhysics «Friction and Automobile Tires»: ≈ 0,7 en seco y ≈ 0,4 en mojado (razón ≈ 0,57). */
export const FUENTE_CONTRASTE_MOJADO = 'HyperPhysics, «Friction and Automobile Tires» (Jones y Childers): ≈ 0,7 seco, ≈ 0,4 mojado';

export const ADHERENCIA_REFERENCIA = {
  /** Asfalto y hormigón secos: μp 0,8–0,9, μs 0,75. */
  seco: { picoMu: 0.85, deslizandoMu: 0.75, textoFuente: 'asfalto y hormigón secos: μp 0,8–0,9 · μs 0,75' },
  /** Asfalto mojado: μp 0,5–0,7, μs 0,45–0,6. */
  mojado: { picoMu: 0.6, deslizandoMu: 0.525, textoFuente: 'asfalto mojado: μp 0,5–0,7 · μs 0,45–0,6' },
  /** Nieve compactada: μp 0,2, μs 0,15. */
  nieve: { picoMu: 0.2, deslizandoMu: 0.15, textoFuente: 'nieve compactada: μp 0,2 · μs 0,15' },
} as const satisfies Record<string, AdherenciaReferencia>;

/** La razón entre dos coeficientes, redondeada a 2 decimales (lo que se muestra con «×»). */
function razon(clima: number, seco: number): number {
  return Math.round((clima / seco) * 100) / 100;
}

const R = ADHERENCIA_REFERENCIA;

/**
 * La tabla del juego (D-115), a intensidad 1. Lluvia 1,0 = asfalto mojado de la tabla; nieve 1,0 = nieve compactada (sin acumular, fuera de alcance).
 * Lluvia: agarre ×0,71 (0,6 / 0,85), fricción ×0,70 (0,525 / 0,75). Nieve: agarre ×0,24 (0,2 / 0,85), fricción ×0,20 (0,15 / 0,75).
 */
export const TABLA_FACTORES_CLIMA: TablaFactoresClima = {
  lluvia: {
    agarreRueda: razon(R.mojado.picoMu, R.seco.picoMu),
    friccionSuelo: razon(R.mojado.deslizandoMu, R.seco.deslizandoMu),
    fuente: `${FUENTE_WONG}: ${R.mojado.textoFuente} contra ${R.seco.textoFuente}. Contraste: ${FUENTE_CONTRASTE_MOJADO}.`,
  },
  nieve: {
    agarreRueda: razon(R.nieve.picoMu, R.seco.picoMu),
    friccionSuelo: razon(R.nieve.deslizandoMu, R.seco.deslizandoMu),
    fuente: `${FUENTE_WONG}: ${R.nieve.textoFuente} contra ${R.seco.textoFuente}.`,
  },
};

/** El factor del clima con la tabla del juego. Pura. Es lo que el cierre (BL-T13-CIERRE-A) pasa a `ruedas.ts` y `contacto.ts`. */
export function factorDelClima(clima: EstadoClima): FactorClima {
  return factorClima(clima, TABLA_FACTORES_CLIMA);
}

/** Los dos multiplicadores como números, para la física: agarre de rueda y fricción con el suelo (1 sin clima o sin cifra). Pura. */
export function multiplicadoresClima(clima: EstadoClima): { agarre: number; friccion: number } {
  const f = factorDelClima(clima);
  return { agarre: multiplicadorDe(f.agarre), friccion: multiplicadorDe(f.friccion) };
}

/** Una fila de la tabla, para quien la muestre entera (panel o ayuda). */
export function filaDe(tipo: keyof TablaFactoresClima): FilaFactorClima {
  return TABLA_FACTORES_CLIMA[tipo];
}
