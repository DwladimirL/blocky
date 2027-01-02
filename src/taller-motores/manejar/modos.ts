// Taller de motores (F21) · «Manejar»: los modos de manejo. Un modo cambia cómo llega al carro lo que se pide; el carro, las llantas y las ayudas son los mismos. El filtro de las teclas está en
// `src/entrada/manejar.ts`; aquí, cómo se llaman y lo que le toca al carro. Puro.
import type { EntradaManejar, ModoManejo, Siente } from '../../entrada/manejar';
import type { CarroEnPista } from './carro';

export type { ModoManejo };
export const MANEJOS: Record<ModoManejo, { nombre: string; nota: string }> = {
  piloto: { nombre: 'Piloto', nota: 'Las teclas giran más fino cuanto más rápido vas, y en la curva el gas entra de a poco.' },
  directo: { nombre: 'Directo', nota: 'Las teclas llegan enteras y de golpe, igual despacio que a toda velocidad: responde más y perdona menos.' },
  manual: { nombre: 'Manual', nota: 'El ratón es el volante y su rueda cambia de marcha. La W pisa de a poco y Mayús a fondo. La A y la D también giran.' },
};
export const ORDEN_MANEJOS = Object.keys(MANEJOS) as readonly ModoManejo[];

/** Con «Piloto» o «Manual» y la ayuda normal, las ruedas de adelante doblan solo hasta esta parte de donde más agarran: a fondo ya no se arrastran ni menean la trompa. */
const DOBLA_PILOTO = 0.7;

/** Lo que el modo le pide al carro. Con los dedos no hay nada que cambiar: todos van como «Directo». */
export function acomodar(k: CarroEnPista, { modo, medio, mano, volante }: Pick<EntradaManejar, 'modo' | 'medio' | 'mano' | 'volante'>): void {
  k.mano = mano;
  k.gira = Math.abs(volante);
  const fino = modo !== 'directo' && medio !== 'dedos';
  k.dobla = fino && k.ayuda === 'normal' ? DOBLA_PILOTO : null;
  // Las teclas filtradas, el ratón y la palanca ya traen su ritmo: que las manos del carro no lo retrasen otra vez.
  k.manos = fino ? 3 : 1;
}

/** Lo que necesita el filtro de las teclas para saber cuánto apurarse. */
export const siente = (k: CarroEnPista): Siente => ({ kmh: k.rapidezMs * 3.6, ladoG: k.ladoG, direccion: k.carro.direccion, frenaG: k.agarre * k.carro.frena });
