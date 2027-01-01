// Taller de motores (F21, BL-T24-F21) · de un motor del taller a la copia que va en la pieza de un vehículo (`MotorPropio`, D-202), y de vuelta. Sin three.js, DOM ni audio.
import { LARGO_MAX_NOMBRE_MOTOR, type MotorPropio } from '../contratos/motor-propio';
import { configPropia, huellaDeMotor } from '../motor-propio/limpiar';
import { calcular } from './calculo';
import { tonoDe } from './guardados';
import { medidasMotorM } from './medidas';
import { motorBase, normalizar, type ConfigMotor } from './modelo';
import { transmisionALaMedida } from './modificaciones';
import { copiarTono, esPropio, type Tono } from './receta';

/** Hacia arriba, para que el dibujo siga cabiendo: al milímetro. */
const mm = (m: number) => Math.ceil(m * 1000 - 1e-6) / 1000;

/** La copia de un motor con lo que mide y pesa, sin su transmisión ni su carro. El sonido va solo si se le armó uno. Es la misma para «Copiar motor» y para tomarlo de «Mis motores». */
export function copiaDeMotor(c: ConfigMotor, tono: Tono | null = null): MotorPropio {
  const { anchoM, altoM, largoM, ciguenalM } = medidasMotorM(c);
  return {
    config: configPropia(c),
    cajaM: [mm(anchoM), mm(altoM), mm(largoM)],
    ciguenalM: mm(ciguenalM),
    masaKg: Math.round(calcular(c).masaKg * 10) / 10,
    ...(tono && esPropio(tono) ? { tono: copiarTono(tono) } : {}),
  };
}

/** El motor de una copia, entero y con cada medida en sus límites. La transmisión y el carro los pone `con`, que es con lo que se prueba en el taller de motores: el vehículo no los mira. */
export const motorDeCopia = (m: MotorPropio, con: ConfigMotor = motorBase()): ConfigMotor => normalizar({ ...con, ...m.config });

/** El mismo motor con una transmisión a su medida, para probarlo en el taller: la de otro puede quedarle chica. */
export const probable = (c: ConfigMotor): ConfigMotor => normalizar({ ...c, ...transmisionALaMedida(c) });

/** La copia de un motor guardado en este navegador: dice de cuál salió, para que el vehículo avise si el guardado cambia. */
export function copiaDeGuardado(c: ConfigMotor, tono: Tono | null = null): MotorPropio {
  const m = copiaDeMotor(c, tono);
  return { ...m, origen: { nombre: c.nombre, huella: huellaDeMotor(m) } };
}
/** ¿Son el mismo motor con el mismo sonido, se llamen como se llamen? */
export const mismoMotor = (a: MotorPropio, b: MotorPropio): boolean => huellaDeMotor(a) === huellaDeMotor(b);

/** Ese nombre, o el que sigue si ya está tomado: «Mi V8», «Mi V8 2»… Nunca pasa del largo que cabe. */
export function nombreLibre(nombre: string, tomados: readonly string[]): string {
  if (!tomados.includes(nombre)) return nombre;
  for (let i = 2; ; i++) {
    const n = `${[...nombre].slice(0, LARGO_MAX_NOMBRE_MOTOR - 1 - String(i).length).join('').trimEnd()} ${i}`;
    if (!tomados.includes(n)) return n;
  }
}

/** El sonido de una copia; el que le toca por sus piezas, si no trae uno suyo. */
export const tonoDeCopia = (m: MotorPropio): Tono => tonoDe(m.tono);

/** La copia con todo vuelto a calcular: lo que trae una ajena (límites, combinaciones imposibles, medida y peso) queda como lo daría el taller. */
export const copiaAlDia = (m: MotorPropio): MotorPropio => copiaDeMotor(motorDeCopia(m), m.tono ? tonoDeCopia(m) : null);
