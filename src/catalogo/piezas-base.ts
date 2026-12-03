// Catálogo del juego (nodo `catalogo-piezas`). Una pieza nueva es una fila de datos (D-10).
import type { CatalogoPiezas, DefinicionPieza, PuntoUnion, TipoUnion } from '../contratos/catalogo';
import { VERSION_CATALOGO } from '../contratos/catalogo';
import { PIEZA_MOTOR_CILINDROS } from './motor/pieza';
import { PIEZAS_TRANSMISION } from './transmision/piezas';

const AMBAS: TipoUnion[] = ['fija', 'bisagra'];

/** Los 6 puntos de unión del centro de cada cara de una caja de medidas m. */
export function puntosDeCaja(m: [number, number, number], tipos: TipoUnion[] = AMBAS): PuntoUnion[] {
  const [hx, hy, hz] = [m[0] / 2, m[1] / 2, m[2] / 2];
  return [
    { id: 'x+', posicion: [hx, 0, 0], normal: [1, 0, 0], tipos },
    { id: 'x-', posicion: [-hx, 0, 0], normal: [-1, 0, 0], tipos },
    { id: 'y+', posicion: [0, hy, 0], normal: [0, 1, 0], tipos },
    { id: 'y-', posicion: [0, -hy, 0], normal: [0, -1, 0], tipos },
    { id: 'z+', posicion: [0, 0, hz], normal: [0, 0, 1], tipos },
    { id: 'z-', posicion: [0, 0, -hz], normal: [0, 0, -1], tipos },
  ];
}

const bloque: DefinicionPieza = {
  id: 'bloque',
  nombre: 'Bloque',
  descripcion: 'Cubo de estructura de 0,5 m. Su masa es volumen × densidad.',
  categoria: 'estructura',
  masa: { modo: 'parametrica', densidadKgM3: 200, rangos: { escala: [0.25, 4], densidadKgM3: [50, 8000], ahusado: [0, 0.9] } },
  collider: { tipo: 'caja', medidas: [0.5, 0.5, 0.5] },
  puntosUnion: puntosDeCaja([0.5, 0.5, 0.5]),
  stats: [{ clave: 'densidad', nombre: 'Densidad', valor: 200, unidad: 'kg/m³' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'madera',
  materialesPermitidos: ['madera', 'aluminio', 'acero', 'fibra'],
};

const rueda: DefinicionPieza = {
  id: 'rueda',
  nombre: 'Rueda',
  descripcion: 'Rueda de 0,35 m de radio con suspensión. Se une con bisagra; las delanteras giran con la dirección y todas frenan.',
  categoria: 'rueda',
  masa: { modo: 'fija', kg: 15 },
  collider: { tipo: 'cilindro', radio: 0.35, alto: 0.25, eje: 'x' },
  puntosUnion: [{ id: 'eje', posicion: [0.125, 0, 0], normal: [1, 0, 0], tipos: ['bisagra'] }],
  stats: [
    { clave: 'rigidez', nombre: 'Rigidez de suspensión', valor: 30000, unidad: 'N/m' },
    { clave: 'recorrido', nombre: 'Recorrido de suspensión', valor: 0.2, unidad: 'm' },
    { clave: 'agarre', nombre: 'Agarre', valor: 1.1, unidad: 'μ' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'girar',
  material: 'acero',
};

const motor: DefinicionPieza = {
  id: 'motor-electrico',
  nombre: 'Motor eléctrico',
  descripcion: 'Da par a las ruedas mientras recibe energía por un cable.',
  categoria: 'motor',
  masa: { modo: 'fija', kg: 40 },
  collider: { tipo: 'caja', medidas: [0.4, 0.3, 0.5] },
  puntosUnion: [{ id: 'base', posicion: [0, -0.15, 0], normal: [0, -1, 0], tipos: ['fija'] }],
  stats: [
    { clave: 'potencia', nombre: 'Potencia', valor: 8000, unidad: 'W' },
    { clave: 'par', nombre: 'Par en rueda', valor: 400, unidad: 'N·m' },
    { clave: 'rpmMax', nombre: 'Giro máximo de rueda', valor: 1200, unidad: 'rpm' },
  ],
  energia: { produccionW: 0, consumoW: 8000, capacidadWh: 0 },
  accion: 'girar',
  material: 'acero',
};

const bateria: DefinicionPieza = {
  id: 'bateria',
  nombre: 'Batería',
  descripcion: 'Guarda energía y la entrega por cable a los consumidores.',
  categoria: 'bateria',
  masa: { modo: 'fija', kg: 30 },
  collider: { tipo: 'caja', medidas: [0.4, 0.25, 0.3] },
  puntosUnion: [{ id: 'base', posicion: [0, -0.125, 0], normal: [0, -1, 0], tipos: ['fija'] }],
  stats: [
    { clave: 'capacidad', nombre: 'Capacidad', valor: 500, unidad: 'Wh' },
    { clave: 'salidaMax', nombre: 'Salida máxima', valor: 10000, unidad: 'W' },
  ],
  energia: { produccionW: 10000, consumoW: 0, capacidadWh: 500 },
  accion: 'ninguna',
  material: 'aluminio',
};

// — Cohete (BL-T2-COHETE): propulsor, cono y aleta. El eje de empuje del propulsor es su +Y local: sin girar, empuja hacia arriba. —

const propulsor: DefinicionPieza = {
  id: 'propulsor',
  nombre: 'Propulsor',
  descripcion: 'Empuja a lo largo de su eje (hacia arriba si no lo giras) mientras recibe energía por un cable. Sin energía no empuja. Orienta el empuje para cabeceo y guiñada.',
  categoria: 'propulsor',
  masa: { modo: 'fija', kg: 40 },
  collider: { tipo: 'cilindro', radio: 0.2, alto: 0.5, eje: 'y' },
  puntosUnion: [
    { id: 'y+', posicion: [0, 0.25, 0], normal: [0, 1, 0], tipos: ['fija'] },
    { id: 'x+', posicion: [0.2, 0, 0], normal: [1, 0, 0], tipos: ['fija'] },
    { id: 'x-', posicion: [-0.2, 0, 0], normal: [-1, 0, 0], tipos: ['fija'] },
    { id: 'z+', posicion: [0, 0, 0.2], normal: [0, 0, 1], tipos: ['fija'] },
    { id: 'z-', posicion: [0, 0, -0.2], normal: [0, 0, -1], tipos: ['fija'] },
  ],
  stats: [
    { clave: 'empuje', nombre: 'Empuje', valor: 4000, unidad: 'N' },
    { clave: 'cardan', nombre: 'Giro del empuje (cabeceo y guiñada)', valor: 6, unidad: '°' },
  ],
  energia: { produccionW: 0, consumoW: 20000, capacidadWh: 0 },
  accion: 'empujar',
  material: 'acero',
};

const cono: DefinicionPieza = {
  id: 'cono',
  nombre: 'Cono de nariz',
  descripcion: 'Bloque ahusable para la punta del cohete. Con la punta hacia donde va, baja el arrastre del aire: cuanto más ahusado, menos arrastre.',
  categoria: 'estructura',
  masa: { modo: 'parametrica', densidadKgM3: 150, rangos: { escala: [0.25, 4], densidadKgM3: [50, 8000], ahusado: [0, 0.9] } },
  collider: { tipo: 'caja', medidas: [0.5, 0.5, 0.5] },
  puntosUnion: puntosDeCaja([0.5, 0.5, 0.5]),
  stats: [
    { clave: 'densidad', nombre: 'Densidad', valor: 150, unidad: 'kg/m³' },
    { clave: 'reduccionArrastre', nombre: 'Menos arrastre con la punta a tope', valor: 75, unidad: '%' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'fibra',
  materialesPermitidos: ['madera', 'aluminio', 'acero', 'fibra'],
};

const aleta: DefinicionPieza = {
  id: 'aleta',
  nombre: 'Aleta',
  descripcion: 'Placa fina que estabiliza: el aire empuja contra su cara y alinea el cohete con su velocidad. Ponla abajo, con su cara a lo largo del cohete.',
  categoria: 'control',
  masa: { modo: 'fija', kg: 4 },
  collider: { tipo: 'caja', medidas: [0.5, 0.5, 0.05] },
  puntosUnion: [{ id: 'x-', posicion: [-0.25, 0, 0], normal: [-1, 0, 0], tipos: ['fija'] }],
  stats: [
    { clave: 'cn', nombre: 'Fuerza lateral del aire', valor: 2, unidad: '×' },
    { clave: 'cdCanto', nombre: 'Arrastre de canto', valor: 0.05, unidad: '×' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'aluminio',
};

// — Combustible (BL-T3-MOTOR, D-32): el tanque alimenta a los motores de cilindros por cable. —

const tanque: DefinicionPieza = {
  id: 'tanque-combustible',
  nombre: 'Tanque de combustible',
  descripcion: 'Guarda combustible en litros y lo entrega por cable a los motores de cilindros. Sin combustible, el motor se detiene.',
  categoria: 'tanque',
  masa: { modo: 'fija', kg: 12 },
  collider: { tipo: 'caja', medidas: [0.4, 0.3, 0.5] },
  puntosUnion: [
    { id: 'base', posicion: [0, -0.15, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'z+', posicion: [0, 0, 0.25], normal: [0, 0, 1], tipos: ['fija'] },
    { id: 'z-', posicion: [0, 0, -0.25], normal: [0, 0, -1], tipos: ['fija'] },
  ],
  stats: [{ clave: 'capacidadCombustible', nombre: 'Capacidad de combustible', valor: 60, unidad: 'L' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'aluminio',
  combustible: { capacidadL: 60 },
};

export const CATALOGO_BASE: CatalogoPiezas = {
  version: VERSION_CATALOGO,
  piezas: [bloque, rueda, motor, bateria, propulsor, cono, aleta, tanque, PIEZA_MOTOR_CILINDROS, ...PIEZAS_TRANSMISION],
};
