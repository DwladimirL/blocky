// Catálogo del juego (nodo `catalogo-piezas`). Una pieza nueva es una fila de datos (D-10).
import type { CatalogoPiezas, DefinicionPieza, PuntoUnion, TipoUnion } from '../contratos/catalogo';
import { MODULO_ENGRANAJE_M, periodoPenduloS, VERSION_CATALOGO } from '../contratos/catalogo';
import { PIEZA_MOTOR_CILINDROS } from './motor/pieza';
import { RANGOS_MOTOR } from './motor/rangos';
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
  // BL-MOD parte 4: hasta 0,1× (5 cm) para piezas finas, que se ponen con «Colocar libre» y su paso de 0,05 o 0,1 m.
  masa: { modo: 'parametrica', densidadKgM3: 200, rangos: { escala: [0.1, 4], densidadKgM3: [50, 8000], ahusado: [0, 0.9] } },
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
  // D-43: radio y ancho ajustables. La física usa aún la medida del collider; la tanda 3 de F4 lee `PiezaColocada.rueda`.
  rangosRueda: { radioM: [0.05, 0.8], anchoM: [0.03, 0.6] },
};

/**
 * F8 (BL-T8-VIA, D-14): la rueda de tren. Acero con pestaña: sobre una vía la guía el riel (`src/rieles/guia.ts`); fuera de la vía rueda como una rueda común,
 * con el agarre del acero. Mide como la rueda de siempre de ancho (0,25 m): un chasis de 2 celdas con una a cada costado calza en `ANCHO_VIA_M`.
 */
const ruedaTren: DefinicionPieza = {
  id: 'rueda-tren',
  nombre: 'Rueda de tren',
  descripcion: 'Rueda de acero con pestaña: la vía la guía. Se une con bisagra a un costado, como la rueda de siempre.',
  categoria: 'rueda-tren',
  masa: { modo: 'fija', kg: 40 },
  collider: { tipo: 'cilindro', radio: 0.3, alto: 0.25, eje: 'x' },
  puntosUnion: [{ id: 'eje', posicion: [0.125, 0, 0], normal: [1, 0, 0], tipos: ['bisagra'] }],
  stats: [
    { clave: 'rigidez', nombre: 'Rigidez de suspensión', valor: 60000, unidad: 'N/m' },
    { clave: 'recorrido', nombre: 'Recorrido de suspensión', valor: 0.05, unidad: 'm' },
    { clave: 'agarre', nombre: 'Agarre', valor: 0.35, unidad: 'μ' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'girar',
  material: 'acero',
  ruedaTren: { alturaPestanaM: 0.03 },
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

// — Mecanismos y cámaras (F4, D-39, D-42). Hasta la tanda 2 de F4 la física los trata como piezas rígidas: el actuador no se mueve todavía. —

const bisagraMotor: DefinicionPieza = {
  id: 'bisagra-motor',
  nombre: 'Bisagra con motor',
  descripcion: 'Gira lo que tiene encima entre reposo y activo, de −90° a 90°, al pulsar su grupo (1 a 9). Gasta energía por cable mientras se mueve.',
  categoria: 'mecanismo',
  masa: { modo: 'fija', kg: 6 },
  collider: { tipo: 'caja', medidas: [0.5, 0.25, 0.5] },
  puntosUnion: [
    { id: 'base', posicion: [0, -0.125, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'salida', posicion: [0, 0.125, 0], normal: [0, 1, 0], tipos: ['fija'] },
  ],
  stats: [
    { clave: 'esfuerzoMax', nombre: 'Par máximo', valor: 200, unidad: 'N·m' },
    { clave: 'velocidadMax', nombre: 'Velocidad de giro', valor: 90, unidad: '°/s' },
    { clave: 'consumo', nombre: 'Consumo al moverse', valor: 40, unidad: 'W' },
  ],
  energia: { produccionW: 0, consumoW: 40, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'acero',
  actuador: { tipo: 'bisagra-motor', recorrido: [-90, 90], esfuerzoMax: 200, velocidadMax: 90, consumoW: 40 },
};

const piston: DefinicionPieza = {
  id: 'piston',
  nombre: 'Pistón',
  descripcion: 'Empuja lo que tiene en la punta a lo largo de su eje, de 0 a 0,5 m, al pulsar su grupo (1 a 9). Gasta energía por cable mientras se mueve.',
  categoria: 'mecanismo',
  masa: { modo: 'fija', kg: 8 },
  collider: { tipo: 'cilindro', radio: 0.1, alto: 0.5, eje: 'y' },
  puntosUnion: [
    { id: 'base', posicion: [0, -0.25, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'punta', posicion: [0, 0.25, 0], normal: [0, 1, 0], tipos: ['fija'] },
  ],
  stats: [
    { clave: 'esfuerzoMax', nombre: 'Fuerza máxima', valor: 2000, unidad: 'N' },
    { clave: 'velocidadMax', nombre: 'Velocidad', valor: 0.25, unidad: 'm/s' },
    { clave: 'consumo', nombre: 'Consumo al moverse', valor: 60, unidad: 'W' },
  ],
  energia: { produccionW: 0, consumoW: 60, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'acero',
  actuador: { tipo: 'piston', recorrido: [0, 0.5], esfuerzoMax: 2000, velocidadMax: 0.25, consumoW: 60 },
};

const camara: DefinicionPieza = {
  id: 'camara',
  nombre: 'Cámara',
  descripcion: 'Una vista desde el vehículo: mira hacia donde apunta su frente (+Z). En marcha, la tecla C pasa de una cámara a otra.',
  categoria: 'camara',
  masa: { modo: 'fija', kg: 0.2 },
  collider: { tipo: 'caja', medidas: [0.2, 0.2, 0.3] },
  puntosUnion: [
    { id: 'base', posicion: [0, -0.1, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'z-', posicion: [0, 0, -0.15], normal: [0, 0, -1], tipos: ['fija'] },
  ],
  stats: [{ clave: 'campoVision', nombre: 'Campo de visión', valor: 70, unidad: '°' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'aluminio',
  camara: { campoVisionGrados: 70 },
};

/** Las tres piezas de F4 (D-39, D-42), en el orden en que entran a `CATALOGO_BASE`. */
export const PIEZAS_F4: DefinicionPieza[] = [bisagraMotor, piston, camara];

// — Piezas de armar con agujeros (BL-MEC): estructura ajustable con agujeros para armar mecanismos con «Unir». —

const viga: DefinicionPieza = {
  id: 'viga',
  nombre: 'Viga con agujeros',
  descripcion: 'Viga de 1 m con un agujero cada 0,2 m. Alárgala con Forma: los agujeros crecen con ella. Con Unir, un agujero es el eje de una bisagra.',
  categoria: 'estructura',
  masa: { modo: 'parametrica', densidadKgM3: 600, rangos: { escala: [0.4, 4], densidadKgM3: [50, 8000], ahusado: [0, 0] } },
  collider: { tipo: 'caja', medidas: [1, 0.2, 0.1] },
  puntosUnion: puntosDeCaja([1, 0.2, 0.1]),
  stats: [{ clave: 'densidad', nombre: 'Densidad', valor: 600, unidad: 'kg/m³' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'madera',
  materialesPermitidos: ['madera', 'aluminio', 'acero', 'fibra'],
  agujeros: { pasoM: 0.2, aLoLargo: 'x', eje: 'z', radioM: 0.04 },
};

const varilla: DefinicionPieza = {
  id: 'varilla',
  nombre: 'Varilla',
  descripcion: 'Barra de acero de 1 m para pasar por los agujeros: une con bisagra lo que gira sobre ella. Alárgala con Forma.',
  categoria: 'estructura',
  masa: { modo: 'parametrica', densidadKgM3: 7850, rangos: { escala: [0.2, 4], densidadKgM3: [50, 8000], ahusado: [0, 0] } },
  collider: { tipo: 'caja', medidas: [1, 0.06, 0.06] },
  puntosUnion: puntosDeCaja([1, 0.06, 0.06]),
  stats: [{ clave: 'densidad', nombre: 'Densidad', valor: 7850, unidad: 'kg/m³' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'acero',
  materialesPermitidos: ['aluminio', 'acero', 'fibra'],
  // F16 (D-137): su collider es una caja de 60 mm de lado; por el agujero pasa como un eje de 30 mm de radio. Todo lo que mide sale de esta línea.
  conectores: [{ id: 'eje', clase: 'eje', sexo: 'macho', posicion: [0, 0, 0], eje: [1, 0, 0], radioM: 0.03, largoM: 1, punto: 'x+' }],
};

// — Engranajes, polea y cremallera (BL-MEC parte 2, D-40): se acoplan con «Unir» (engranaje o correa); la física acopla sus giros por relación, sin dientes que choquen. —

/** Espesor de engranajes y poleas, en m: el de la viga, para que queden a ras de ella. */
const ESPESOR_ENGRANAJE_M = 0.1;

function engranaje(dientes: number, parMaxNm: number): DefinicionPieza {
  const r = (dientes * MODULO_ENGRANAJE_M) / 2;
  const h = ESPESOR_ENGRANAJE_M / 2;
  // Acero de 7850 kg/m³, con la mitad del disco hueco (rayos y agujero).
  const kg = Math.round(7850 * Math.PI * r * r * ESPESOR_ENGRANAJE_M * 0.5 * 100) / 100;
  return {
    id: `engranaje-${dientes}`,
    nombre: `Engranaje de ${dientes}`,
    descripcion: `Engranaje de ${dientes} dientes (radio ${String(r).replace('.', ',')} m). Ponlo en un agujero para que gire; con Unir → Engranaje, mueve a otro que lo toque o a una cremallera.`,
    categoria: 'estructura',
    masa: { modo: 'fija', kg },
    collider: { tipo: 'cilindro', radio: r, alto: ESPESOR_ENGRANAJE_M, eje: 'z' },
    puntosUnion: [
      { id: 'z+', posicion: [0, 0, h], normal: [0, 0, 1], tipos: AMBAS },
      { id: 'z-', posicion: [0, 0, -h], normal: [0, 0, -1], tipos: AMBAS },
    ],
    stats: [
      { clave: 'dientes', nombre: 'Dientes', valor: dientes, unidad: 'dientes' },
      { clave: 'radio', nombre: 'Radio', valor: r, unidad: 'm' },
      { clave: 'parMax', nombre: 'Par máximo', valor: parMaxNm, unidad: 'N·m' },
    ],
    energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
    accion: 'ninguna',
    material: 'acero',
    acople: { clase: 'engranaje', dientes, parMaxNm },
    agujeros: { pasoM: 2 * r, aLoLargo: 'x', eje: 'z', radioM: Math.min(0.04, r / 3) },
  };
}

const polea: DefinicionPieza = {
  id: 'polea',
  nombre: 'Polea',
  descripcion: 'Polea de 0,15 m de radio. Ponla en un agujero para que gire; con Unir → Correa, mueve a otra polea o engranaje a cualquier distancia, en el mismo sentido.',
  categoria: 'estructura',
  masa: { modo: 'fija', kg: 14 },
  collider: { tipo: 'cilindro', radio: 0.15, alto: ESPESOR_ENGRANAJE_M, eje: 'z' },
  puntosUnion: [
    { id: 'z+', posicion: [0, 0, ESPESOR_ENGRANAJE_M / 2], normal: [0, 0, 1], tipos: AMBAS },
    { id: 'z-', posicion: [0, 0, -ESPESOR_ENGRANAJE_M / 2], normal: [0, 0, -1], tipos: AMBAS },
  ],
  stats: [
    { clave: 'radio', nombre: 'Radio', valor: 0.15, unidad: 'm' },
    { clave: 'parMax', nombre: 'Par máximo', valor: 60, unidad: 'N·m' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'aluminio',
  acople: { clase: 'polea', radioM: 0.15, parMaxNm: 60 },
  agujeros: { pasoM: 0.3, aLoLargo: 'x', eje: 'z', radioM: 0.04 },
};

const cremallera: DefinicionPieza = {
  id: 'cremallera',
  nombre: 'Cremallera',
  descripcion: 'Barra dentada de 1 m: con Unir → Corredera sobre su guía y Unir → Engranaje con un engranaje que la toque, el giro se vuelve avance. Alárgala con Forma.',
  categoria: 'estructura',
  masa: { modo: 'parametrica', densidadKgM3: 7850, rangos: { escala: [0.4, 4], densidadKgM3: [50, 8000], ahusado: [0, 0] } },
  collider: { tipo: 'caja', medidas: [1, 0.1, 0.1] },
  puntosUnion: puntosDeCaja([1, 0.1, 0.1]),
  stats: [{ clave: 'densidad', nombre: 'Densidad', valor: 7850, unidad: 'kg/m³' }],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'acero',
  materialesPermitidos: ['aluminio', 'acero', 'fibra'],
  acople: { clase: 'cremallera', parMaxNm: 400 },
};

const leva: DefinicionPieza = {
  id: 'leva',
  nombre: 'Leva',
  descripcion: 'Disco de 0,15 m de radio corrido 0,08 m de su eje: al girar empuja a un seguidor que desliza en su guía, 0,16 m arriba y abajo por vuelta. Ponla en un agujero; con Unir → Leva, toca la leva y después el seguidor.',
  categoria: 'estructura',
  masa: { modo: 'fija', kg: 18 },
  // El collider es el cubo del eje; el disco corrido lo dibuja la escena (las piezas del vehículo no chocan entre sí).
  collider: { tipo: 'cilindro', radio: 0.06, alto: ESPESOR_ENGRANAJE_M, eje: 'z' },
  puntosUnion: [
    { id: 'z+', posicion: [0, 0, ESPESOR_ENGRANAJE_M / 2], normal: [0, 0, 1], tipos: AMBAS },
    { id: 'z-', posicion: [0, 0, -ESPESOR_ENGRANAJE_M / 2], normal: [0, 0, -1], tipos: AMBAS },
  ],
  stats: [
    { clave: 'excentricidad', nombre: 'Excentricidad', valor: 0.08, unidad: 'm' },
    { clave: 'carrera', nombre: 'Carrera del seguidor', valor: 0.16, unidad: 'm' },
    { clave: 'parMax', nombre: 'Par máximo', valor: 120, unidad: 'N·m' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'acero',
  acople: { clase: 'leva', excentricidadM: 0.08, radioM: 0.15, parMaxNm: 120 },
  agujeros: { pasoM: 0.12, aLoLargo: 'x', eje: 'z', radioM: 0.03 },
};

/** Las piezas de armar (BL-MEC), en el orden en que entran a `CATALOGO_BASE`. */
// — Escape (F6, D-50, D-64): un engranaje de 8 que además regula su eje con una rueda de escape y su péndulo. —

/** El escape de fábrica: péndulo de 0,994 m (período 2,000 s con g = 9,81 m/s²) y rueda de 30 dientes: su eje da una vuelta por minuto, como un segundero. */
const ESCAPE_DE_FABRICA = { largoPenduloM: 0.994, dientes: 30 };
/** El par que sostiene el escape, en N·m: con más carga en el tren, el reloj se para (no se rompe). */
const PAR_ESCAPE_NM = 20;

/**
 * Escape: un engranaje de 8 dientes (engrana con los de BL-MEC con Unir → Engranaje) con su rueda de escape y su péndulo. Su eje avanza un diente de la rueda de
 * escape por cada período del péndulo y arrastra al tren. El largo del péndulo y los dientes se ajustan por pieza (`PiezaColocada.escape`).
 */
const escape: DefinicionPieza = (() => {
  const base = engranaje(8, PAR_ESCAPE_NM);
  const periodoS = Math.round(periodoPenduloS(ESCAPE_DE_FABRICA.largoPenduloM) * 1000) / 1000;
  return {
    ...base,
    id: 'escape',
    nombre: 'Escape',
    descripcion:
      'Rueda de escape con péndulo y un engranaje de 8: su eje avanza un diente por cada ida y vuelta del péndulo y mueve a los engranajes que toque (Unir → Engranaje). ' +
      'Ponlo en un agujero para que gire. Péndulo más largo: va más lento; más dientes en la rueda: su eje tarda más en dar la vuelta. Con más carga de la que sostiene, se para.',
    // El engranaje de acero más la lenteja del péndulo, de 1 kg.
    masa: { modo: 'fija', kg: Math.round(((base.masa as { kg: number }).kg + 1) * 100) / 100 },
    stats: [
      { clave: 'periodo', nombre: 'Período del péndulo', valor: periodoS, unidad: 's' },
      { clave: 'dientesEscape', nombre: 'Dientes de la rueda de escape', valor: ESCAPE_DE_FABRICA.dientes, unidad: 'dientes' },
      { clave: 'parMax', nombre: 'Par que sostiene', valor: PAR_ESCAPE_NM, unidad: 'N·m' },
    ],
    acople: { clase: 'engranaje', dientes: 8, parMaxNm: PAR_ESCAPE_NM, escape: { ...ESCAPE_DE_FABRICA } },
  };
})();

// — Motor armado a mano (F6 tanda 3, D-63): el cilindro de combustión. Pistón, biela y manivela se arman con piezas comunes y «Unir» (D-52). —

/** Alto y radio exterior del cilindro, en m: una camisa de 0,16 m con pared alrededor del diámetro más grande (120 mm). */
const ALTO_CILINDRO_M = 0.16;
const RADIO_CILINDRO_M = 0.07;

const cilindroCombustion: DefinicionPieza = {
  id: 'cilindro-combustion',
  nombre: 'Cilindro de combustión',
  descripcion:
    'Cilindro donde se quema la mezcla y empuja al pistón. Pon un pistón encima con Unir → Corredera a lo largo del cilindro, únelo con una biela a una manivela que gire en la bancada, ' +
    'y el juego lo reconoce como motor: la carrera la da la manivela y la biela la que armaste. Más diámetro da más cilindrada, más par y más consumo. Gasta combustible de un tanque cableado.',
  categoria: 'cilindro',
  masa: { modo: 'fija', kg: 3 },
  collider: { tipo: 'cilindro', radio: RADIO_CILINDRO_M, alto: ALTO_CILINDRO_M, eje: 'y' },
  puntosUnion: [
    // Arriba, la boca: ahí va la corredera del pistón (a lo largo de +Y de la pieza).
    { id: 'piston', posicion: [0, ALTO_CILINDRO_M / 2, 0], normal: [0, 1, 0], tipos: ['corredera'] },
    { id: 'base', posicion: [0, -ALTO_CILINDRO_M / 2, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'x+', posicion: [RADIO_CILINDRO_M, 0, 0], normal: [1, 0, 0], tipos: ['fija'] },
    { id: 'x-', posicion: [-RADIO_CILINDRO_M, 0, 0], normal: [-1, 0, 0], tipos: ['fija'] },
    { id: 'z+', posicion: [0, 0, RADIO_CILINDRO_M], normal: [0, 0, 1], tipos: ['fija'] },
    { id: 'z-', posicion: [0, 0, -RADIO_CILINDRO_M], normal: [0, 0, -1], tipos: ['fija'] },
  ],
  stats: [
    { clave: 'diametro', nombre: 'Diámetro', valor: 80, unidad: 'mm' },
    { clave: 'compresion', nombre: 'Compresión', valor: 10, unidad: ':1' },
    { clave: 'avance', nombre: 'Avance de encendido', valor: 15, unidad: '°' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  material: 'aluminio',
  materialesPermitidos: ['aluminio', 'acero'],
  cilindro: { diametroMm: 80, rangoDiametroMm: [...RANGOS_MOTOR.diametroMm], puntoPiston: 'piston', ejeLocal: 'y' },
};

export const PIEZAS_MEC: DefinicionPieza[] = [viga, varilla, engranaje(8, 40), engranaje(16, 80), engranaje(24, 120), engranaje(40, 200), polea, cremallera, leva, escape, cilindroCombustion];

export const CATALOGO_BASE: CatalogoPiezas = {
  version: VERSION_CATALOGO,
  piezas: [bloque, rueda, motor, bateria, propulsor, cono, aleta, tanque, PIEZA_MOTOR_CILINDROS, ...PIEZAS_TRANSMISION, ...PIEZAS_F4, ...PIEZAS_MEC, ruedaTren],
};
