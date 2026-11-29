// Qué cifras muestra el panel de stats del taller. Puro (sin DOM) para probarlo en Node.
import type { ClaveStat } from '../contratos/stats';
import { CLAVES_STAT } from '../contratos/stats';

/** Las dos cifras del cohete: solo tienen sentido con un propulsor, así que el panel las oculta en un carro (la hoja las trae con «—» y su motivo). */
export const CLAVES_DE_COHETE: readonly ClaveStat[] = ['tiempoEmpuje', 'altitudMax'];

/** Las claves del panel, en el orden del contrato; con `conPropulsor` falso se omiten las del cohete. */
export function clavesDelPanel(conPropulsor: boolean): ClaveStat[] {
  return CLAVES_STAT.filter((k) => conPropulsor || !CLAVES_DE_COHETE.includes(k));
}
