// Lo que dice la placa de la barra de la mano, para las pruebas de las piezas chicas (BL-T17-KIT).
import type { ResultadoMano } from '../../../src/editor/conectores/mano';
import type { VistaMano } from '../../../src/editor/conectores/taller-mano';
import { textoPlaca } from '../../../src/ui/mano-encaje';
import { def } from './ayudas';

/** Lo que dice la placa de la barra con ese resultado. */
export function placa(tipo: string, r: ResultadoMano, forma: 'entra' | 'recibe' | 'botones' | null = null): string {
  const v = { tipo, nombre: def(tipo)!.nombre, pegando: false, encaje: r.encaje, valida: !!r.candidata?.valida, motivo: null, nota: null, luces: r.luces, chica: true, engrane: r.engrane, suelto: false, eje: null, espejo: false, gemela: false } satisfies VistaMano;
  return textoPlaca(v, { enVivo: true, hayPiezas: true, forma, nombreDe: () => 'Viga chica' }).texto;
}
