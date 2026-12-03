// Qué cifras muestra el panel de stats del taller. Puro (sin DOM) para probarlo en Node.
import type { ClaveStat, HojaStats } from '../contratos/stats';
import { CLAVES_STAT } from '../contratos/stats';

/** Las dos cifras del cohete: solo tienen sentido con un propulsor, así que el panel las oculta en un carro (la hoja las trae con «—» y su motivo). */
export const CLAVES_DE_COHETE: readonly ClaveStat[] = ['tiempoEmpuje', 'altitudMax'];

/** Las siete cifras del motor de cilindros (D-33): solo tienen sentido con un motor de cilindros, así que el panel las oculta sin él. */
export const CLAVES_DE_MOTOR: readonly ClaveStat[] = ['cilindrada', 'parMotor', 'potenciaMotor', 'rpmMotor', 'consumoMotor', 'combustibleRestante', 'autonomiaCombustible'];

/** Las dos cifras del tren motriz (D-34): como las del motor, solo tienen sentido con un motor de cilindros. */
export const CLAVES_DE_TREN: readonly ClaveStat[] = ['parRueda', 'aceleracion'];

/**
 * Las cifras de F4 que el panel muestra solo cuando tienen valor (D-34, D-39, D-43): `tiempoDespliegue` sale «—» sin mecanismos,
 * y las dos de la suspensión salen «—» hasta que la tanda 3 traiga las ruedas técnicas.
 */
export const CLAVES_SOLO_CON_VALOR: readonly ClaveStat[] = ['tiempoDespliegue', 'frecuenciaSuspension', 'hundimientoSuspension'];

/**
 * Las claves del panel, en el orden del contrato; con `conPropulsor` falso se omiten las del cohete y con `conMotor` falso las del motor de cilindros y las del tren motriz.
 * Las de `CLAVES_SOLO_CON_VALOR` salen solo si `hoja` las trae con valor; sin `hoja`, no salen.
 */
export function clavesDelPanel(conPropulsor: boolean, conMotor = true, hoja?: HojaStats): ClaveStat[] {
  return CLAVES_STAT.filter(
    (k) =>
      (conPropulsor || !CLAVES_DE_COHETE.includes(k)) &&
      (conMotor || !(CLAVES_DE_MOTOR.includes(k) || CLAVES_DE_TREN.includes(k))) &&
      (!CLAVES_SOLO_CON_VALOR.includes(k) || (hoja !== undefined && hoja[k].valor !== null)),
  );
}
