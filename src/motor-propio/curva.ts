// Nodo `motor-propio` (F24): leer la curva de un motor. Aparte de `puerto.ts` para no sumar a la carga inicial: solo lo usa el trozo.
import type { CifrasMotorPropio } from './puerto';

/** Par a esas vueltas en una curva de puntos a pasos iguales; fuera de ella, el del extremo. */
export function enCurva(curva: CifrasMotorPropio['curva'], rpm: number, que: 'parNm' | 'frenoNm'): number {
  const n = curva.length;
  if (!n) return 0;
  const x = n > 1 ? Math.min(n - 1, Math.max(0, ((rpm - curva[0]!.rpm) / (curva[n - 1]!.rpm - curva[0]!.rpm)) * (n - 1))) : 0;
  const i = Math.floor(x);
  return curva[i]![que] + (curva[Math.min(n - 1, i + 1)]![que] - curva[i]![que]) * (x - i);
}
