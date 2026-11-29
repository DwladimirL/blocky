// Datos de ejemplo de `CatalogoPiezas`: los 4 tipos del carro de la rebanada, sin depender del nodo `catalogo-piezas`.
import type { CatalogoPiezas, PuntoUnion } from '../catalogo';

const caras = (h: number): PuntoUnion[] =>
  (
    [
      ['x+', [h, 0, 0], [1, 0, 0]],
      ['x-', [-h, 0, 0], [-1, 0, 0]],
      ['y+', [0, h, 0], [0, 1, 0]],
      ['y-', [0, -h, 0], [0, -1, 0]],
      ['z+', [0, 0, h], [0, 0, 1]],
      ['z-', [0, 0, -h], [0, 0, -1]],
    ] as const
  ).map(([id, posicion, normal]) => ({ id, posicion: [...posicion], normal: [...normal], tipos: ['fija', 'bisagra'] }));

export const CATALOGO_EJEMPLO: CatalogoPiezas = {
  version: 1,
  piezas: [
    {
      id: 'bloque',
      nombre: 'Bloque',
      descripcion: 'Cubo de 0,5 m.',
      categoria: 'estructura',
      masa: { modo: 'parametrica', densidadKgM3: 200, rangos: { escala: [0.25, 4], densidadKgM3: [50, 8000], ahusado: [0, 0.9] } },
      collider: { tipo: 'caja', medidas: [0.5, 0.5, 0.5] },
      puntosUnion: caras(0.25),
      stats: [{ clave: 'densidad', nombre: 'Densidad', valor: 200, unidad: 'kg/m³' }],
      energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
      accion: 'ninguna',
    },
    {
      id: 'rueda',
      nombre: 'Rueda',
      descripcion: 'Rueda de 0,35 m.',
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
    },
    {
      id: 'motor-electrico',
      nombre: 'Motor eléctrico',
      descripcion: 'Motor de 8 kW.',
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
    },
    {
      id: 'bateria',
      nombre: 'Batería',
      descripcion: 'Batería de 500 Wh.',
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
    },
  ],
};
