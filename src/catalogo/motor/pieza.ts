// La pieza «Motor de cilindros» (D-32) y su configuración base: 4 cilindros en línea de 80 × 80 mm.
import type { ConfiguracionMotorCilindros, DefinicionPieza } from '../../contratos/catalogo';
import { calcularMotorCilindros } from './calculo';

/** Motor base: cuatro cilindros en línea (≈1,6 L). El jugador cambia cada cilindro desde aquí. */
export const CONFIGURACION_MOTOR_BASE: ConfiguracionMotorCilindros = {
  material: 'aluminio',
  cilindros: [0, 1, 2, 3].map((i) => ({ posicionMm: 100 + i * 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 })),
};

const base = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);

/** Pieza del motor base. Su masa fija es la del motor base; la de uno armado a mano sale de `calcularMotorCilindros`. */
export const PIEZA_MOTOR_CILINDROS: DefinicionPieza = {
  id: 'motor-cilindros',
  nombre: 'Motor de cilindros',
  descripcion: 'Motor base de 4 cilindros en línea. Cambia la posición, el ángulo, el diámetro y la carrera de cada cilindro: más cilindrada da más par y más consumo. Gasta combustible de un tanque cableado; sin combustible se detiene.',
  categoria: 'motor-cilindros',
  masa: { modo: 'fija', kg: Math.round(base.masaKg * 10) / 10 },
  collider: { tipo: 'caja', medidas: [0.5, 0.5, 0.5] },
  // `z+` y `z-` son la salida del cigüeñal: ahí se une un eje o una caja de cambios, o una rueda con bisagra (motor directo a su rueda, D-30).
  puntosUnion: [
    { id: 'base', posicion: [0, -0.25, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'z+', posicion: [0, 0, 0.25], normal: [0, 0, 1], tipos: ['fija', 'bisagra'] },
    { id: 'z-', posicion: [0, 0, -0.25], normal: [0, 0, -1], tipos: ['fija', 'bisagra'] },
    { id: 'y+', posicion: [0, 0.25, 0], normal: [0, 1, 0], tipos: ['fija'] },
    { id: 'x+', posicion: [0.25, 0, 0], normal: [1, 0, 0], tipos: ['fija', 'bisagra'] },
    { id: 'x-', posicion: [-0.25, 0, 0], normal: [-1, 0, 0], tipos: ['fija', 'bisagra'] },
  ],
  stats: [
    { clave: 'cilindrada', nombre: 'Cilindrada', valor: Math.round(base.cilindradaCm3), unidad: 'cm³' },
    { clave: 'par', nombre: 'Par máximo', valor: Math.round(base.parMaxNm), unidad: 'N·m' },
    { clave: 'potencia', nombre: 'Potencia', valor: Math.round(base.potenciaKW), unidad: 'kW' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'girar',
  material: 'aluminio',
  materialesPermitidos: ['aluminio', 'acero', 'fibra'],
  motorCilindros: CONFIGURACION_MOTOR_BASE,
};
