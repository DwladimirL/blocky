// Nodo `piezas-chicas` (F17, D-153): el engranaje chico, uno solo con los dientes que se elijan. Va en su propio archivo: quitarlo de F17 es sacarlo de la lista de
// `./index.ts`. Puro.
import type { DefinicionPieza, FormaSegunMedidas } from '../../contratos/catalogo';
import { DIENTES_ENGRANAJE_CHICO, ID_MEDIDA_DIENTES, MODULO_ENGRANAJE_CHICO_M } from '../../contratos/catalogo';
import { ACERO_KG_M3, alGramo, AMBAS, DE_ARMAR, enMm, GRUESO_CHICO_M, RADIO_EJE_CHICO_M } from './comunes';

const DIENTES_DE_FABRICA = 16;
/**
 * El par que aguantan sus dientes, en N·m, con cualquier número de ellos (`AcoplePieza.parMaxNm` no depende de las medidas). El de hoy de 16 dientes aguanta 80; este
 * tiene el módulo y el grueso a la cuarta parte, y la fuerza de un diente va con los dos.
 */
const PAR_MAX_NM = 5;

/** De acero, con la mitad del disco hueco, como los engranajes de siempre. */
function forma(dientes: number): Required<Pick<FormaSegunMedidas, 'masa' | 'collider' | 'puntosUnion' | 'agujeros' | 'stats'>> {
  const radio = (dientes * MODULO_ENGRANAJE_CHICO_M) / 2;
  const h = GRUESO_CHICO_M / 2;
  return {
    masa: { modo: 'fija', kg: alGramo(ACERO_KG_M3 * Math.PI * radio * radio * GRUESO_CHICO_M * 0.5) },
    collider: { tipo: 'cilindro', radio, alto: GRUESO_CHICO_M, eje: 'z' },
    puntosUnion: [
      { id: 'z+', posicion: [0, 0, h], normal: [0, 0, 1], tipos: AMBAS },
      { id: 'z-', posicion: [0, 0, -h], normal: [0, 0, -1], tipos: AMBAS },
    ],
    agujeros: { pasoM: 2 * radio, aLoLargo: 'x', eje: 'z', radioM: RADIO_EJE_CHICO_M },
    stats: [
      { clave: 'dientes', nombre: 'Dientes', valor: dientes, unidad: 'dientes' },
      { clave: 'diametro', nombre: 'Diámetro', valor: enMm(2 * radio), unidad: 'mm' },
      { clave: 'parMax', nombre: 'Par máximo', valor: PAR_MAX_NM, unidad: 'N·m' },
    ],
  };
}

export const engranajeChico: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'engranaje-chico',
  nombre: 'Engranaje',
  descripcion:
    'Engranaje de acero de 8 a 40 dientes, de 50 a 250 mm de diámetro. Ponlo en un Eje chico para que gire; si toca a otro engranaje chico, engranan solos. Con más dientes es más grande y pesa más, y movido por uno más chico gira más lento y con más par.',
  material: 'acero',
  acople: { clase: 'engranaje', dientes: DIENTES_DE_FABRICA, moduloM: MODULO_ENGRANAJE_CHICO_M, dientesAjustables: DIENTES_ENGRANAJE_CHICO, parMaxNm: PAR_MAX_NM },
  ...forma(DIENTES_DE_FABRICA),
  segunMedidas: (m) => forma(m[ID_MEDIDA_DIENTES]!),
};
