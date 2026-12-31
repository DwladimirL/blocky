// Nodo `piezas-chicas` (F17, D-149, D-153, BL-T17-KIT): el juego chico. Piezas nuevas con su agujero, su eje y su peso a la medida, en pasos de 25 o 50 mm; no son las
// de siempre encogidas. `src/catalogo/index.ts` las suma solo al final del catálogo. Puro.
import type { DefinicionPieza, FormaSegunMedidas } from '../../contratos/catalogo';
import type { Conector } from '../../contratos/conectores';
import type { Vec3 } from '../../contratos/comunes';
import { ACERO_KG_M3, alGramo, ALUMINIO_KG_M3, AMBAS, DE_ARMAR, GRUESO_CHICO_M, RADIO_EJE_CHICO_M } from './comunes';
import { bridaChica, collarin } from './caja';
import { engranajeChico } from './engranaje';

export { esChica } from './comunes';

const LARGO_MAX_MM = 400;
/** Con el largo en m. */
type Forma = (largoM: number) => FormaSegunMedidas & Pick<DefinicionPieza, 'masa' | 'collider' | 'puntosUnion' | 'stats'>;

const largoEnMm = (largoM: number) => ({ clave: 'largo', nombre: 'Largo', valor: Math.round(largoM * 1000), unidad: 'mm' });

// — Viga: 50 mm de alto y 25 de grueso, con un agujero de 20 mm cada 50 mm —

const ALTO_VIGA_M = 0.05;
const PASO_AGUJEROS_M = 0.05;

const formaViga: Forma = (l) => {
  const m: Vec3 = [l, ALTO_VIGA_M, GRUESO_CHICO_M];
  const cara = (id: string, i: 0 | 1 | 2, s: 1 | -1) => {
    const n: Vec3 = [0, 0, 0];
    n[i] = s;
    return { id, posicion: n.map((x) => (x * m[i]) / 2) as Vec3, normal: n, tipos: AMBAS };
  };
  return {
    // Sin restar los agujeros, como la viga de siempre: si se restaran, pesaría 12,6 % menos.
    masa: { modo: 'fija', kg: alGramo(ALUMINIO_KG_M3 * m[0] * m[1] * m[2]) },
    collider: { tipo: 'caja', medidas: m },
    puntosUnion: [cara('x+', 0, 1), cara('x-', 0, -1), cara('y+', 1, 1), cara('y-', 1, -1), cara('z+', 2, 1), cara('z-', 2, -1)],
    agujeros: { pasoM: PASO_AGUJEROS_M, aLoLargo: 'x', eje: 'z', radioM: RADIO_EJE_CHICO_M },
    stats: [largoEnMm(l), { clave: 'agujeros', nombre: 'Agujeros', valor: Math.round(l / PASO_AGUJEROS_M), unidad: 'agujeros' }],
  };
};

const viga: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'viga-chica',
  nombre: 'Viga chica',
  descripcion: 'Viga de aluminio de 50 × 25 mm y de 50 a 400 mm de largo, con un agujero de 20 mm cada 50 mm. Más larga llega más lejos, tiene más agujeros y pesa más: 0,17 kg cada 50 mm.',
  material: 'aluminio',
  ...formaViga(0.2),
  medidas: [{ id: 'largo', nombre: 'Largo', unidad: 'mm', porDefecto: 200, min: 50, max: LARGO_MAX_MM, paso: 50, principal: true, queCambia: 'Más larga llega más lejos, tiene más agujeros y pesa más; más corta, al revés.' }],
  segunMedidas: (m) => formaViga(m.largo! / 1000),
};

// — Eje y pasador: 20 mm de diámetro, a lo largo de X —

/** Un cilindro macizo de acero que entra en los agujeros con todo su largo. */
function barra(clase: 'eje' | 'pasador', largoM: number): Pick<DefinicionPieza, 'masa' | 'collider' | 'puntosUnion' | 'conectores'> {
  const conector: Conector = { id: clase, clase, sexo: 'macho', posicion: [0, 0, 0], eje: [1, 0, 0], radioM: RADIO_EJE_CHICO_M, largoM, punto: 'x+' };
  return {
    masa: { modo: 'fija', kg: alGramo(ACERO_KG_M3 * Math.PI * RADIO_EJE_CHICO_M ** 2 * largoM) },
    collider: { tipo: 'cilindro', radio: RADIO_EJE_CHICO_M, alto: largoM, eje: 'x' },
    puntosUnion: [
      { id: 'x+', posicion: [largoM / 2, 0, 0], normal: [1, 0, 0], tipos: AMBAS },
      { id: 'x-', posicion: [-largoM / 2, 0, 0], normal: [-1, 0, 0], tipos: AMBAS },
    ],
    conectores: [conector],
  };
}

const formaEje: Forma = (l) => ({ ...barra('eje', l), stats: [largoEnMm(l)] });

const eje: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'eje-chico',
  nombre: 'Eje chico',
  descripcion: 'Eje de acero de 20 mm de diámetro y de 50 a 400 mm de largo. Lo que pasa por él gira. Más largo atraviesa más piezas y pesa más: 0,06 kg cada 25 mm.',
  material: 'acero',
  ...formaEje(0.1),
  medidas: [{ id: 'largo', nombre: 'Largo', unidad: 'mm', porDefecto: 100, min: 50, max: LARGO_MAX_MM, paso: 25, principal: true, queCambia: 'Más largo atraviesa más piezas y pesa más; más corto, al revés.' }],
  segunMedidas: (m) => formaEje(m.largo! / 1000),
};

const LARGO_PASADOR_M = 0.05;
const pasador: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'pasador',
  nombre: 'Pasador',
  descripcion: 'Pasador de acero de 20 × 50 mm. Une dos piezas de 25 mm por sus agujeros y las deja fijas: no giran. Pesa 0,12 kg.',
  material: 'acero',
  ...barra('pasador', LARGO_PASADOR_M),
  stats: [largoEnMm(LARGO_PASADOR_M)],
};

// — Casquillo: un tubo que va sobre el eje —

const RADIO_CASQUILLO_M = 0.02;
const casquillo: DefinicionPieza = {
  ...DE_ARMAR,
  id: 'casquillo',
  nombre: 'Casquillo',
  descripcion: 'Tubo de acero de 40 mm por fuera, 20 mm por dentro y 25 mm de largo. Va sobre un Eje chico y separa lo que está en él. Pesa 0,19 kg.',
  material: 'acero',
  masa: { modo: 'fija', kg: alGramo(ACERO_KG_M3 * Math.PI * (RADIO_CASQUILLO_M ** 2 - RADIO_EJE_CHICO_M ** 2) * GRUESO_CHICO_M) },
  collider: { tipo: 'cilindro', radio: RADIO_CASQUILLO_M, alto: GRUESO_CHICO_M, eje: 'z' },
  puntosUnion: [
    { id: 'z+', posicion: [0, 0, GRUESO_CHICO_M / 2], normal: [0, 0, 1], tipos: AMBAS },
    { id: 'z-', posicion: [0, 0, -GRUESO_CHICO_M / 2], normal: [0, 0, -1], tipos: AMBAS },
  ],
  agujeros: { pasoM: 2 * RADIO_CASQUILLO_M, aLoLargo: 'x', eje: 'z', radioM: RADIO_EJE_CHICO_M },
  stats: [
    { clave: 'diametro', nombre: 'Diámetro por fuera', valor: 40, unidad: 'mm' },
    { clave: 'agujero', nombre: 'Agujero', valor: 20, unidad: 'mm' },
    { clave: 'largo', nombre: 'Largo', valor: 25, unidad: 'mm' },
  ],
};

export const PIEZAS_F17: DefinicionPieza[] = [viga, eje, pasador, casquillo, engranajeChico, collarin, bridaChica];
