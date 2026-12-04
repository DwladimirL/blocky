// Nodo `render-escena` (D-43): con qué medida se dibuja una rueda. Pura (sin WebGL) para probarla en Node.
// La rueda se dibuja con la misma medida con que la usa la física (`medidaDeRueda`, que es la que lee `parametrosDeRueda`): la elegida en su panel,
// recortada a `rangosRueda`; sin medida elegida, la de su collider de serie.
import type { DefinicionPieza } from '../contratos/catalogo';
import type { PiezaColocada } from '../contratos/vehiculo';
import { LLANTA_DEFECTO_PCT, LLANTA_MAX_PCT } from '../contratos/vehiculo';
import { medidaDeRueda } from '../fisica/ruedas';
import { colliderEscalado } from '../vehiculo/geometria';

export interface MedidaDibujoRueda {
  radioM: number;
  anchoM: number;
  /** Eje del cilindro: por donde pasa el eje de giro de la rueda. */
  eje: 'x' | 'y' | 'z';
  /** La llanta, en % del radio (BL-MOD parte 7). */
  llantaPct: number;
}

/** La medida con que se dibuja una rueda (con su llanta), o null si la pieza no es una rueda de medida ajustable (entonces se dibuja con su collider de siempre). Sin medida elegida, la de serie con la llanta por defecto. */
export function medidaDeRuedaDibujada(def: DefinicionPieza | undefined, p: PiezaColocada): MedidaDibujoRueda | null {
  if (!def || def.categoria !== 'rueda' || !def.rangosRueda) return null;
  const c = colliderEscalado(def, p);
  if (c.tipo !== 'cilindro') return null;
  const m = medidaDeRueda(def, p);
  const l = p.rueda?.llantaPct;
  const llantaPct = typeof l === 'number' && Number.isFinite(l) ? Math.min(LLANTA_MAX_PCT, Math.max(0, l)) : LLANTA_DEFECTO_PCT;
  return { radioM: m.radioM, anchoM: m.anchoM, eje: c.eje, llantaPct };
}
