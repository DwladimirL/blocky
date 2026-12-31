// Nodo `piezas-chicas` (F17, D-149): lo que comparten las piezas chicas. En m salvo que el nombre diga mm. Puro.
import type { DefinicionPieza, TipoUnion } from '../../contratos/catalogo';

export const AMBAS: TipoUnion[] = ['fija', 'bisagra'];

/** El eje chico y el pasador miden 20 mm de diámetro, igual que todos los agujeros chicos. */
export const RADIO_EJE_CHICO_M = 0.01;
/** El grueso de la viga, del engranaje y del casquillo: quedan a ras uno de otro. */
export const GRUESO_CHICO_M = 0.025;

export const ACERO_KG_M3 = 7850;
export const ALUMINIO_KG_M3 = 2700;

export const enMm = (m: number): number => Math.round(m * 1e5) / 100;
/** Una masa de catálogo, al gramo. */
export const alGramo = (kg: number): number => Math.round(kg * 1000) / 1000;

/** Lo que no cambia entre ellas: ni gastan ni hacen nada solas. */
export const DE_ARMAR = {
  categoria: 'estructura',
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
} as const satisfies Partial<DefinicionPieza>;

/** Las del juego chico que no se ajustan. Las demás se reconocen por sus medidas. */
const DE_UNA_MEDIDA: ReadonlySet<string> = new Set(['pasador', 'casquillo', 'collarin', 'brida-chica']);

/** ¿Es una pieza del juego chico (o de motor)? Encaja con botones cada 25 mm, y el imán y el choque van a su escala (D-149). Las de antes de F17, nunca. Pura. */
export function esChica(d: Pick<DefinicionPieza, 'id' | 'medidas' | 'segunMedidas' | 'acople'>): boolean {
  return !!d.medidas?.length || !!d.segunMedidas || !!d.acople?.dientesAjustables || DE_UNA_MEDIDA.has(d.id);
}
