// El barrido de medidas de la guía (D-152): «listo» contra la geometría. Va en dos pruebas, por carrera, para que corran a la vez.
import { expect } from 'vitest';
import { MEDIDAS_MOTOR } from '../../../src/contratos/motor-chico';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { def, motorAMano, type MedidasMotor } from './ayudas';

/**
 * ¿Da la vuelta entera ese motor? Con la geometría y nada de la guía: se gira el cigüeñal grado a grado y en cada uno se busca dónde queda el pistón, que no puede asomar por
 * la boca de abajo (40 mm sobre el eje) ni por la de arriba. Y la biela mide de verdad 1,6 veces la carrera o más.
 */
export function giraDeVerdad({ carrera, largo, alto, diametro, diametroPiston }: Required<Omit<MedidasMotor, 'angulo'>>): boolean {
  if (diametroPiston > diametro || largo < 1.6 * carrera - 1e-9) return false;
  for (let g = 0; g < 360; g += 5) {
    const t = (g * Math.PI) / 180;
    const [y, z] = [(carrera / 2) * Math.cos(t), (carrera / 2) * Math.sin(t)];
    if (Math.abs(z) > largo) return false;
    const piston = y + Math.sqrt(largo * largo - z * z);
    if (piston - 20 < 40 - 1e-6 || piston + 20 > alto + 1e-6) return false;
  }
  return true;
}
export const pasos = (papel: 'bloque' | 'ciguenal' | 'biela', id: string) => {
  const m = MEDIDAS_MOTOR[papel].find((x) => x.id === id)!;
  return Array.from({ length: Math.round((m.max - m.min) / m.paso) + 1 }, (_, i) => m.min + i * m.paso);
};

/** Carrera × biela × alto en todos sus pasos, con las carreras que cumplan: dice listo cuando gira de verdad, y nunca cuando no. */
export function barrer(carreras: (mm: number) => boolean): void {
  const mal: string[] = [];
  let [listos, todos] = [0, 0];
  for (const carrera of pasos('ciguenal', 'carrera').filter(carreras))
    for (const largo of pasos('biela', 'largo'))
      for (const alto of pasos('bloque', 'alto')) {
        const op = { carrera, largo, alto, diametro: 50, diametroPiston: 50 };
        const gira = giraDeVerdad(op);
        const d = diagnosticarMotor(motorAMano(op), def)!;
        todos++;
        if (d.listo) listos++;
        if (d.listo !== gira) mal.push(`${carrera}/${largo}/${alto}: listo ${d.listo}, gira ${gira} (${d.faltas.map((f) => f.codigo).join()})`);
      }
  console.log(`[motor-chico] barrido: ${todos} motores, ${listos} listos`);
  expect(mal.slice(0, 10)).toEqual([]);
  expect(listos).toBeGreaterThan(100);
}
