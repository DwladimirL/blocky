// Nodo `piezas-chicas` (F19, D-177): lo que hace de cuatro engranajes una caja de cambios: el collarín, que gira con su eje y agarra un engranaje o el otro, y la brida chica, por
// donde entra y sale el giro. Puro.
import type { DefinicionPieza } from '../../contratos/catalogo';
import { ACERO_KG_M3, alGramo, AMBAS, DE_ARMAR, enMm, GRUESO_CHICO_M, RADIO_EJE_CHICO_M } from './comunes';

const RADIO_COLLARIN_M = 0.025;
const RADIO_BRIDA_CHICA_M = 0.03;
/** Suelto en el banco aguanta lo que un engranaje chico; en una caja reconocida mandan sus dientes (`parCajaNm`). */
const PAR_COLLARIN_NM = 5;

/** Un disco de acero de 25 mm con el agujero del eje en el centro. */
function disco(radioM: number): Pick<DefinicionPieza, 'material' | 'masa' | 'collider' | 'puntosUnion' | 'agujeros'> {
  const h = GRUESO_CHICO_M / 2;
  return {
    material: 'acero',
    masa: { modo: 'fija', kg: alGramo(ACERO_KG_M3 * Math.PI * (radioM ** 2 - RADIO_EJE_CHICO_M ** 2) * GRUESO_CHICO_M) },
    collider: { tipo: 'cilindro', radio: radioM, alto: GRUESO_CHICO_M, eje: 'z' },
    puntosUnion: [
      { id: 'z+', posicion: [0, 0, h], normal: [0, 0, 1], tipos: AMBAS },
      { id: 'z-', posicion: [0, 0, -h], normal: [0, 0, -1], tipos: AMBAS },
    ],
    agujeros: { pasoM: 2 * radioM, aLoLargo: 'x', eje: 'z', radioM: RADIO_EJE_CHICO_M },
  };
}

export const collarin: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'collarin',
  nombre: 'Collarín',
  descripcion: 'Anillo de acero de 50 × 25 mm con garras a los dos lados. Gira con su Eje chico y se corre 25 mm: agarra el engranaje suelto de un lado o el del otro, y así cambia la marcha. En el centro no agarra ninguno.',
  ...disco(RADIO_COLLARIN_M),
  collarin: { carreraM: GRUESO_CHICO_M, parMaxNm: PAR_COLLARIN_NM },
  stats: [
    { clave: 'diametro', nombre: 'Diámetro', valor: enMm(2 * RADIO_COLLARIN_M), unidad: 'mm' },
    { clave: 'carrera', nombre: 'Se corre a cada lado', valor: enMm(GRUESO_CHICO_M), unidad: 'mm' },
  ],
};

export const bridaChica: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'brida-chica',
  nombre: 'Brida chica',
  descripcion: 'Disco de acero de 60 × 25 mm con cuatro tornillos, para la punta de un Eje chico. Gira con él y se une a la brida del acople o del cardán: por ahí entra y sale el giro.',
  ...disco(RADIO_BRIDA_CHICA_M),
  // Se suma al agujero, que sale de `agujeros`.
  conectores: [{ id: 'brida', clase: 'brida', sexo: 'macho', posicion: [0, 0, GRUESO_CHICO_M / 2], eje: [0, 0, 1], radioM: RADIO_BRIDA_CHICA_M, largoM: 0.02, punto: 'z+' }],
  stats: [{ clave: 'diametro', nombre: 'Diámetro', valor: enMm(2 * RADIO_BRIDA_CHICA_M), unidad: 'mm' }],
};
