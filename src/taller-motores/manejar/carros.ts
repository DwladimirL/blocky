// Taller de motores (F21) · «Manejar»: el carro en que va el motor. Lo que lo hace sentirse de una forma u otra no es el motor sino dónde lleva el peso, qué tan alto, qué tan duro es su resorte y
// cuánto más ancha es la llanta de atrás. De ahí sale solo si se va de trompa, si suelta la cola o si se sienta al salir. Puro.
import type { ConfigMotor } from '../modelo';

export type ClaveCarro = 'cupe' | 'musculo' | 'central' | 'ligero' | 'carreras' | 'kart' | 'camion';

export interface Carro {
  nombre: string;
  nota: string;
  /** Entre ejes y entre las ruedas de un eje, en metros. */
  batallaM: number;
  viaM: number;
  /** Parado, la parte del peso que va adelante; y la altura de su centro de peso, en metros. */
  delante: number;
  altoM: number;
  /** Lo que le cuesta girar: 1 es con el peso repartido a lo largo; con el motor en medio, menos. */
  gira: number;
  /** De lo que se ladea, la parte que aguanta el eje de adelante: más, más se va de trompa. */
  balanza: number;
  /** Lo mismo con la cola «Suelta»: la trompa aguanta menos, así que la de atrás llega antes a su límite. */
  suelta: number;
  /** Cuánto más agarra la llanta de atrás por ancha. */
  anchaAtras: number;
  /** Con cuánto de lo que agarran derecho se quedan de lado, y con cuánto frenan. */
  lado: number;
  frena: number;
  /** Lo que tarda el freno en morder, en segundos. */
  muerdeS: number;
  /** Lo que suelta el antibloqueo en cada pulso: menos, frena más parejo y se siente menos en el pedal. */
  pulsa: number;
  /** Lo que se inclina por cada g, en grados, y las veces por segundo que se mece; qué parte del vaivén se come en cada una. */
  cabeceo: number;
  ladeo: number;
  meceHz: { cabeceo: number; ladeo: number };
  amortigua: number;
  /** Cada rueda en su resorte, en veces por segundo. */
  resorteHz: number;
  /** Qué tan rápido responde la dirección: 1 es lo corriente. */
  direccion: number;
  /** Lo que el aire lo aprieta contra el piso, en N por cada (m/s)². */
  aprieta: number;
  /** Lo que una prueba publicada trae y el taller no cuenta, solo con llantas de calle: quien maneja y el tanque lleno, en kg; lo que el aire frena de más, en N por cada (m/s)²; y la parte del empuje que sí llega a las ruedas. */
  lleva: number;
  frente: number;
  rinde: number;
}

/**
 * Las medidas que se publican (entre ejes, vía, reparto, ancho de llanta) son las corrientes de cada clase de carro. `lado` y `frena` salen de pruebas de pista publicadas de tres carros de
 * esas clases: 0,96 a 1 g de lado y de 97 a 0 km/h en 31 a 35 m. La altura del peso, los resortes y la balanza son supuestos.
 */
export const CARROS: Record<ClaveCarro, Carro> = {
  cupe: { nombre: 'Cupé de pista', nota: 'Motor adelante, duro y ancho: frena plano, apunta rápido y la cola le hace caso al gas.', batallaM: 2.77, viaM: 1.6, delante: 0.54, altoM: 0.49, gira: 0.97, balanza: 0.6, suelta: 0.37, anchaAtras: 1.06, lado: 0.94, frena: 1, muerdeS: 0.035, pulsa: 0.05, cabeceo: 1.15, ladeo: 2, meceHz: { cabeceo: 2.3, ladeo: 2.4 }, amortigua: 0.42, resorteHz: 2.5, direccion: 1.1, aprieta: 0.35, lleva: 120, frente: 0.04, rinde: 0.95 },
  musculo: { nombre: 'Muscle', nota: 'Pesado de la trompa y más blando: se sienta al salir, se clava al frenar y avisa antes de irse.', batallaM: 2.72, viaM: 1.63, delante: 0.565, altoM: 0.54, gira: 1.08, balanza: 0.6, suelta: 0.39, anchaAtras: 1.07, lado: 0.92, frena: 0.95, muerdeS: 0.06, pulsa: 0.14, cabeceo: 2.1, ladeo: 3.3, meceHz: { cabeceo: 1.5, ladeo: 1.6 }, amortigua: 0.3, resorteHz: 1.9, direccion: 0.95, aprieta: 0.3, lleva: 0, frente: 0, rinde: 1 },
  central: { nombre: 'Motor en medio', nota: 'El peso va atrás y junto: entra solo a la curva; si sueltas el gas a media curva, gira.', batallaM: 2.65, viaM: 1.62, delante: 0.44, altoM: 0.46, gira: 0.82, balanza: 0.52, suelta: 0.46, anchaAtras: 1.2, lado: 0.88, frena: 0.87, muerdeS: 0.045, pulsa: 0.14, cabeceo: 1.4, ladeo: 2.3, meceHz: { cabeceo: 2, ladeo: 2.1 }, amortigua: 0.38, resorteHz: 2.2, direccion: 1.05, aprieta: 0.3, lleva: 0, frente: 0, rinde: 1 },
  ligero: { nombre: 'Deportivo ligero', nota: 'Poco peso y suspensión de calle: se ladea, pero cambia de dirección sin pensarlo.', batallaM: 2.52, viaM: 1.5, delante: 0.53, altoM: 0.5, gira: 0.92, balanza: 0.66, suelta: 0.45, anchaAtras: 1.02, lado: 0.92, frena: 0.95, muerdeS: 0.05, pulsa: 0.14, cabeceo: 1.7, ladeo: 3, meceHz: { cabeceo: 1.8, ladeo: 1.9 }, amortigua: 0.34, resorteHz: 2.1, direccion: 1.05, aprieta: 0.1, lleva: 0, frente: 0, rinde: 1 },
  carreras: { nombre: 'De carreras', nota: 'Bajo, tieso y con alerones: más rápido, más agarra; despacio, resbala.', batallaM: 2.9, viaM: 1.65, delante: 0.45, altoM: 0.3, gira: 0.85, balanza: 0.53, suelta: 0.48, anchaAtras: 1.18, lado: 0.94, frena: 1, muerdeS: 0.02, pulsa: 0.14, cabeceo: 0.4, ladeo: 0.55, meceHz: { cabeceo: 4.2, ladeo: 4.4 }, amortigua: 0.55, resorteHz: 4, direccion: 1.35, aprieta: 2.6, lleva: 0, frente: 0, rinde: 1 },
  kart: { nombre: 'Carrito', nota: 'Cortito y sin techo: gira en un plato y brinca con todo.', batallaM: 1.6, viaM: 1.2, delante: 0.42, altoM: 0.38, gira: 0.95, balanza: 0.6, suelta: 0.52, anchaAtras: 1.12, lado: 0.94, frena: 0.9, muerdeS: 0.03, pulsa: 0.14, cabeceo: 0.7, ladeo: 1, meceHz: { cabeceo: 3.4, ladeo: 3.6 }, amortigua: 0.4, resorteHz: 3.4, direccion: 1.4, aprieta: 0, lleva: 0, frente: 0, rinde: 1 },
  camion: { nombre: 'Camión', nota: 'Alto y blando: se ladea mucho, tarda en doblar y tarda en parar.', batallaM: 4.1, viaM: 2, delante: 0.52, altoM: 0.95, gira: 1.1, balanza: 0.57, suelta: 0.5, anchaAtras: 1.15, lado: 0.82, frena: 0.72, muerdeS: 0.16, pulsa: 0.14, cabeceo: 2.8, ladeo: 4.6, meceHz: { cabeceo: 1.1, ladeo: 1 }, amortigua: 0.26, resorteHz: 1.6, direccion: 0.65, aprieta: 0, lleva: 0, frente: 0, rinde: 1 },
};

/** El carro que le toca a un motor por lo que pesa, lo que agarra y las ruedas que empuja. */
export function carroDe(c: Pick<ConfigMotor, 'masaCarroKg' | 'agarre' | 'traccion'>): ClaveCarro {
  const { masaCarroKg: kg, agarre } = c;
  if (kg >= 2600) return 'camion';
  if (kg < 550) return 'kart';
  if (agarre >= 1.55) return kg < 1200 ? 'carreras' : 'central';
  if (c.traccion === 'cuatro' && kg < 1800) return 'central';
  return kg >= 1800 ? 'musculo' : kg >= 1480 ? 'cupe' : 'ligero';
}
