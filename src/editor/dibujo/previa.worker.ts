// El Web Worker de la vista previa de «Dibujar» (F16 · BL-T16-RITMO): solo pasa los mensajes; el cálculo está en `previa.ts` y la malla dibujada, en
// `src/render/malla-dibujada.ts`. Los arreglos de la malla dibujada pasan de hilo sin copiarse.
import { buffersDe, dibujarMalla } from '../../render/malla-dibujada';
import { atenderPrevia, type AvisoPrevia, type MensajePrevia } from './previa';

const hilo = globalThis as unknown as { onmessage: ((e: { data: MensajePrevia }) => void) | null; postMessage(m: AvisoPrevia, pasar?: ArrayBufferLike[]): void };
const atender = atenderPrevia(dibujarMalla);
hilo.onmessage = (e) => {
  const a = atender(e.data);
  hilo.postMessage(a, 'r' in a && a.r.ok && a.r.dibujada ? buffersDe(a.r.dibujada) : []);
};
hilo.postMessage({ listo: true });
