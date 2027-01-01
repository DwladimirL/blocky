// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-COTAS-LOGICA): los tipos de una cota son los de `src/contratos/rasgos.ts`; aquí solo lo que comparte este nodo.
import type { ContornoPendiente, Cota } from '../../../contratos/rasgos';

export type { Cota, ParteDibujo, TipoCota } from '../../../contratos/rasgos';

/** Un dibujo, con hondo o recién soltado: los dos pueden llevar cotas. */
export type DibujoConCotas = ContornoPendiente & { cotas?: Cota[] };
