// Nodo `calculo-stats`, parte del motor por dentro (F6, `mecanica-motor`, D-47): riesgo de detonación y gasto por kWh de cada motor con mecánica.
// Salen como `Cifra` con clave propia, como las del motor (`motor.ts`): sumarlas a `CLAVES_STAT` es un cambio de contrato (se pide en la entrega).
import { RIESGO_FUERTE, calcularMotorCilindros, factoresMecanica, recortarMecanica } from '../catalogo/motor';
import type { ConfiguracionMotorCilindros, DetonacionMotor } from '../contratos/catalogo';
import type { Cifra, MejorSi } from '../contratos/stats';

export const CLAVES_MECANICA_MOTOR = ['riesgoDetonacion', 'gastoPorKWh'] as const;
export type ClaveMecanicaMotor = (typeof CLAVES_MECANICA_MOTOR)[number];

export interface CifraMecanicaMotor extends Cifra {
  clave: ClaveMecanicaMotor;
  mejorSi: MejorSi;
}

export interface HojaMecanicaMotor {
  riesgoDetonacion: CifraMecanicaMotor;
  gastoPorKWh: CifraMecanicaMotor;
  /** Nivel, causa y mensaje (para pintar el motor en amarillo o rojo); ausente sin mecánica. */
  detonacion?: DetonacionMotor;
}

const PLANTILLAS: Record<ClaveMecanicaMotor, Omit<CifraMecanicaMotor, 'clave' | 'valor' | 'motivo'>> = {
  riesgoDetonacion: {
    nombre: 'Riesgo de detonación',
    unidad: '%',
    estimada: true,
    queLaMueve: 'Sube con compresión de más de 11:1, avance de más de 25° o mezcla pobre (λ > 1,05); baja con mezcla rica. Desde 33 % detona leve; desde 100 %, fuerte.',
    mejorSi: 'baja',
    decimales: 0,
  },
  gastoPorKWh: {
    nombre: 'Gasto por energía',
    unidad: 'L/kWh',
    estimada: true,
    queLaMueve: 'Baja con más compresión y con el avance cerca de 25°; sube con mezcla rica (λ < 1), biela corta o detonación.',
    mejorSi: 'baja',
    decimales: 2,
  },
};

const cifra = (clave: ClaveMecanicaMotor, valor: number | null, motivo?: string): CifraMecanicaMotor =>
  valor === null ? { clave, ...PLANTILLAS[clave], valor, motivo: motivo ?? 'no se puede calcular' } : { clave, ...PLANTILLAS[clave], valor };

/**
 * Las cifras del motor por dentro de una configuración. Sin `mecanica` salen «—» con su motivo (un motor de antes de F6 no tiene estos parámetros);
 * sin cilindros, «—» porque no hay combustión.
 */
export function cifrasMecanicaMotor(config: ConfiguracionMotorCilindros): HojaMecanicaMotor {
  if (!config.mecanica) {
    const motivo = 'el motor no tiene mecánica por dentro: ajusta biela, compresión, mezcla o avance';
    return { riesgoDetonacion: cifra('riesgoDetonacion', null, motivo), gastoPorKWh: cifra('gastoPorKWh', null, motivo) };
  }
  const r = calcularMotorCilindros(config);
  if (r.cilindros.length === 0) {
    const motivo = r.motivoSinPar ?? 'el motor no tiene cilindros';
    return { riesgoDetonacion: cifra('riesgoDetonacion', null, motivo), gastoPorKWh: cifra('gastoPorKWh', null, motivo), detonacion: r.detonacion };
  }
  const f = factoresMecanica(recortarMecanica(config.mecanica, r.cilindros).mecanica);
  return {
    riesgoDetonacion: cifra('riesgoDetonacion', (f.riesgo / RIESGO_FUERTE) * 100),
    gastoPorKWh: r.potenciaKW > 0 ? cifra('gastoPorKWh', r.consumoLh / r.potenciaKW) : cifra('gastoPorKWh', null, 'el motor no da potencia'),
    detonacion: r.detonacion,
  };
}
