// Taller de motores (F21) · la estrella que gira entera, de los primeros aviones: el cigüeñal va atornillado y lo que da vueltas es el motor. Aquí, lo que eso le hace: batir el aire, pesar como un
// volante enorme y querer soltar los cilindros. Puro.
import { INTERNOS, type ConfigMotor } from './modelo';

type Medidas = Pick<ConfigMotor, 'carreraMm' | 'diametroMm' | 'cilindros'>;

/** Del eje a la punta de un cilindro, en metros. Afinado con una de nueve cilindros de 112 × 170 mm, que medía 1,005 m de lado a lado. */
export const radioM = (c: Pick<Medidas, 'carreraMm' | 'diametroMm'>): number => (2.15 * c.carreraMm + 1.22 * c.diametroMm) / 1000;
/** A qué velocidad van las puntas de los cilindros, en m/s. */
export const puntaMs = (c: Pick<Medidas, 'carreraMm' | 'diametroMm'>, rpm: number): number => (radioM(c) * rpm * Math.PI) / 30;
/** La que aguantan los cilindros en su sitio: atornillados al cárter, tiran hacia afuera con el cuadrado de las vueltas. Supuesto: cinco veces la velocidad de pistón de esas piezas. */
export const aguantaPuntaMs = (c: Pick<ConfigMotor, 'internos'>): number => 5 * INTERNOS[c.internos].pistonMs;
export const rpmSuelta = (c: Pick<ConfigMotor, 'carreraMm' | 'diametroMm' | 'internos'>): number => (aguantaPuntaMs(c) * 30) / Math.PI / radioM(c);

/** Lo que frena batir el aire, en N·m: con el cuadrado de las vueltas y la quinta potencia del tamaño, como un ventilador. El 0,087 es un supuesto que da unos 12 hp a 1350 rpm en la de 112 × 170. */
export const bateNm = (c: Medidas, rpm: number, aireKgM3: number): number => 0.087 * (c.cilindros > 9 ? 1.6 : 1) * aireKgM3 * ((rpm * Math.PI) / 30) ** 2 * radioM(c) ** 5;

/** Casi todo el motor es volante. La masa va repartida: parte en el cárter, parte en los cilindros. Supuesto. */
export const inerciaKgM2 = (c: Medidas, masaKg: number): number => 0.7 * masaKg * (0.62 * radioM(c)) ** 2;

/** Un trompo que no quiere que lo tuerzan: al doblar, empuja la trompa hacia arriba o hacia abajo. Aquí, en N·m, doblando un cuarto de vuelta en tres segundos. */
export const trompoNm = (c: Medidas, masaKg: number, rpm: number): number => (inerciaKgM2(c, masaKg) * ((rpm * Math.PI) / 30) * (Math.PI / 2)) / 3;

/** Segundos que dura una vuelta del interruptor de la chispa, con el pedal a medias. */
export const TURNO_S = 0.42;
