// El Web Worker de la vista previa de «Dibujar» (F16 · BL-T16-RITMO): solo pasa los mensajes; el cálculo está en `previa.ts`.
import { atenderPrevia, type AvisoPrevia, type MensajePrevia } from './previa';

const hilo = globalThis as unknown as { onmessage: ((e: { data: MensajePrevia }) => void) | null; postMessage(m: AvisoPrevia): void };
const atender = atenderPrevia();
hilo.onmessage = (e) => hilo.postMessage(atender(e.data));
hilo.postMessage({ listo: true });
