// Taller de motores (F21) · «Manejar»: el volante con guía. Sigue la curva por su cuenta y quien maneja lo acomoda: con teclas o con el dedo, llevar un carro a 200 km/h sin esto pide mucha
// práctica. No frena ni acelera: entrar rápido a una curva sigue saliendo caro. Puro.
import { picoRad, type CarroEnPista } from './carro';
import { BATALLA_M } from './peso';

const G = 9.81;
const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export type ClaveGuia = 'mucha' | 'poca' | 'nada';
/** Qué parte del trabajo hace. */
export const GUIAS: Record<ClaveGuia, { nombre: string; nota: string; cuanto: number }> = {
  mucha: { nombre: 'Mucha', nota: 'El volante sigue la pista solo: tú pones el gas y el freno.', cuanto: 0.9 },
  poca: { nombre: 'Poca', nota: 'Te ayuda a seguir la curva, pero el que manda eres tú.', cuanto: 0.5 },
  nada: { nombre: 'Nada', nota: 'El volante es todo tuyo.', cuanto: 0 },
};
/** Desde cuántos metros del eje empieza a regresarlo. */
const LIBRE_M = 2.4;
const GIRO_MAX = 0.6;

/** El volante que pediría la curva, de −1 a 1. */
export function guiaVolante(k: CarroEnPista): number {
  const v = k.marcha.velMs;
  if (v < 2) return 0;
  const p = k.pista.punto(k.sM + 2 + 0.16 * v);
  const mu = k.agarre * Math.max(0.3, k.carga);
  const pico = picoRad(k.agarre);
  const alcanza = Math.min(GIRO_MAX, (BATALLA_M * mu * G) / (v * v) + 1.25 * pico);
  const seSale = Math.sign(k.xM) * Math.max(0, Math.abs(k.xM) - LIBRE_M);
  const ruedas = BATALLA_M * p.curva + ((v * v * p.curva) / (mu * G)) * 0.1 * pico - 0.9 * k.desvia - (0.6 * seSale) / (4 + 0.5 * v) - 0.1 * (k.giraRadS - v * p.curva);
  return limita(ruedas / alcanza, -1, 1);
}

/** Lo que llega al volante: lo de quien maneja manda, y la guía le deja el sitio cuanto más gira. */
export const conGuia = (pide: number, guia: number, cuanto: number): number => limita(pide + cuanto * guia * (1 - 0.7 * Math.abs(pide)), -1, 1);
