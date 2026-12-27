// Piezas de transmisión (D-30, nodo `tren-motriz`): un eje y una caja de cambios de relación fija.
// Cada pieza declara masa, puntos de unión y como mucho 3 stats (criterio de VISION-TECNICA). Lo que aguantan sale de su material y su sección (D-31).
import type { DefinicionPieza, IdMaterial, PuntoUnion, TipoUnion } from '../../contratos/catalogo';
import { capacidadDeSeccion } from '../materiales';

const AMBAS: TipoUnion[] = ['fija', 'bisagra'];

/** Diámetro del eje, en m: lo que fija cuánto par aguanta (a 8 cm: ≈ 580 N·m en madera y ≈ 5,8 kN·m en acero). */
export const DIAMETRO_EJE_M = 0.08;
export const LARGO_EJE_M = 1;
export const MATERIAL_EJE: IdMaterial = 'aluminio';

/** Par que aguanta el eje con un material, en N·m (el mismo cálculo que usa la física con la pieza colocada). */
export function parMaxEjeNm(material: IdMaterial = MATERIAL_EJE): number {
  return capacidadDeSeccion(material, { forma: 'redonda', diametroM: DIAMETRO_EJE_M }).parMaxNm;
}

const puntosEje: PuntoUnion[] = [
  { id: 'x+', posicion: [LARGO_EJE_M / 2, 0, 0], normal: [1, 0, 0], tipos: AMBAS },
  { id: 'x-', posicion: [-LARGO_EJE_M / 2, 0, 0], normal: [-1, 0, 0], tipos: AMBAS },
  { id: 'y+', posicion: [0, DIAMETRO_EJE_M / 2, 0], normal: [0, 1, 0], tipos: AMBAS },
  { id: 'y-', posicion: [0, -DIAMETRO_EJE_M / 2, 0], normal: [0, -1, 0], tipos: AMBAS },
];

/** Eje simple (D-175; «Eje» hasta F19): lleva el par de un extremo al otro sin cambiarlo (relación 1). Una rueda se une a cada punta con bisagra. */
export const PIEZA_EJE: DefinicionPieza = {
  id: 'eje-transmision',
  nombre: 'Eje simple',
  descripcion: 'Lleva el par del motor a las ruedas unidas a sus puntas. Aguanta un par máximo según su material: si le piden más, el motor se ahoga.',
  categoria: 'transmision',
  masa: { modo: 'fija', kg: 12 },
  collider: { tipo: 'cilindro', radio: DIAMETRO_EJE_M / 2, alto: LARGO_EJE_M, eje: 'x' },
  puntosUnion: puntosEje,
  stats: [{ clave: 'parMaxEje', nombre: 'Par que aguanta', valor: Math.round(parMaxEjeNm()), unidad: 'N·m' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: MATERIAL_EJE,
  materialesPermitidos: ['madera', 'aluminio', 'acero', 'fibra'],
  transmision: { relacion: 1 },
};

const puntosCaja: PuntoUnion[] = [
  { id: 'entrada', posicion: [0, 0, 0.25], normal: [0, 0, 1], tipos: AMBAS },
  { id: 'salida', posicion: [0, -0.125, 0], normal: [0, -1, 0], tipos: AMBAS },
  { id: 'z-', posicion: [0, 0, -0.25], normal: [0, 0, -1], tipos: AMBAS },
  { id: 'y+', posicion: [0, 0.125, 0], normal: [0, 1, 0], tipos: AMBAS },
  { id: 'x+', posicion: [0.25, 0, 0], normal: [1, 0, 0], tipos: AMBAS },
  { id: 'x-', posicion: [-0.25, 0, 0], normal: [-1, 0, 0], tipos: AMBAS },
];

/**
 * Caja de cambios de relación fija: el par entra por `entrada`, sale por `salida` multiplicado por la relación y el giro baja a ese mismo
 * factor. Si el par entra por `salida`, la relación se invierte. La que tiene marchas y embrague es la de F19 (`../transmision-armada/`).
 */
export function crearCajaFija(id: string, nombre: string, relacion: number): DefinicionPieza {
  return {
    id,
    nombre,
    descripcion: `Multiplica el par ×${relacion} y baja el giro a 1/${relacion}: el motor empuja más fuerte a las ruedas, y a menos velocidad. El par entra por «entrada» y sale por «salida».`,
    categoria: 'transmision',
    masa: { modo: 'fija', kg: 35 },
    collider: { tipo: 'caja', medidas: [0.5, 0.25, 0.5] },
    puntosUnion: puntosCaja.map((p) => ({ ...p, posicion: [...p.posicion], normal: [...p.normal] })),
    stats: [{ clave: 'relacion', nombre: 'Relación de par', valor: relacion, unidad: '×' }],
    energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
    accion: 'ninguna',
    material: 'acero',
    materialesPermitidos: ['madera', 'aluminio', 'acero', 'fibra'],
    transmision: { relacion, entrada: 'entrada', salida: 'salida' },
  };
}

export const PIEZA_CAJA_CAMBIOS: DefinicionPieza = crearCajaFija('caja-cambios', 'Reductora 3 : 1', 3);

/** Las piezas de transmisión que entran al catálogo del juego. */
export const PIEZAS_TRANSMISION: DefinicionPieza[] = [PIEZA_EJE, PIEZA_CAJA_CAMBIOS];
