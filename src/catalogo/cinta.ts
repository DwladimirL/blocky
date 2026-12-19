// Nodo `catalogo-piezas` (F12, D-106): la pieza «Cinta», una cinta transportadora del taller. Su superficie de arriba corre a lo largo del +Z local de la pieza
// a la velocidad elegida (`PiezaColocada.cinta.velocidadMs`); la física es de `src/fisica/cinta.ts`. Con `?f12` apagado la cinta carga, pesa y choca, pero queda
// quieta (D-108): esconderla de la paleta sin la bandera lo hace el cierre de F12, no esta definición.
// Solo tipos: `leerGrafo` lo importa para comprobar la cinta de un plano sin cargar el catálogo entero.
import type { CintaPieza, DefinicionPieza } from '../contratos/catalogo';

/** Id de la pieza en el catálogo. */
export const ID_PIEZA_CINTA = 'cinta';

/** Medidas de la cinta, en m: 0,5 de ancho (X), 0,25 de alto (Y), 2 de largo (Z, hacia donde corre). Cuatro celdas de largo. */
export const MEDIDAS_CINTA_M: [number, number, number] = [0.5, 0.25, 2];

/**
 * Rango y valor por defecto de la velocidad de la lona, en m/s. De −3 a 3 m/s: lo que alcanza un rodillo de cinta de taller sin que una caja de madera
 * (μ ≈ 0,4) patine más de medio segundo (3 m/s ÷ (0,4 · 9,81 m/s²) ≈ 0,8 s). El signo es el sentido: negativa corre hacia −Z («Atrás»).
 */
export const VELOCIDAD_CINTA: CintaPieza = { velocidadMs: [-3, 3], porDefectoMs: 1 };

/** Masa de la cinta, en kg: bastidor de acero liviano, rodillos y lona (≈ 18 kg por metro de largo de una cinta de 0,5 m de ancho). */
export const MASA_CINTA_KG = 36;

/** La pieza «Cinta». Se une por abajo (base) y por las cabeceras; arriba no lleva punto de unión: es la superficie que corre. */
export const PIEZA_CINTA: DefinicionPieza = {
  id: ID_PIEZA_CINTA,
  nombre: 'Cinta',
  descripcion:
    'Cinta transportadora de 2 m. Lo que se apoya encima va hacia la velocidad de la lona; llega si la fricción alcanza. Ajusta la velocidad y el sentido con Ajustar.',
  categoria: 'estructura',
  masa: { modo: 'fija', kg: MASA_CINTA_KG },
  collider: { tipo: 'caja', medidas: MEDIDAS_CINTA_M },
  puntosUnion: [
    { id: 'y-', posicion: [0, -MEDIDAS_CINTA_M[1] / 2, 0], normal: [0, -1, 0], tipos: ['fija'] },
    { id: 'x+', posicion: [MEDIDAS_CINTA_M[0] / 2, 0, 0], normal: [1, 0, 0], tipos: ['fija'] },
    { id: 'x-', posicion: [-MEDIDAS_CINTA_M[0] / 2, 0, 0], normal: [-1, 0, 0], tipos: ['fija'] },
    { id: 'z+', posicion: [0, 0, MEDIDAS_CINTA_M[2] / 2], normal: [0, 0, 1], tipos: ['fija'] },
    { id: 'z-', posicion: [0, 0, -MEDIDAS_CINTA_M[2] / 2], normal: [0, 0, -1], tipos: ['fija'] },
  ],
  stats: [
    { clave: 'velocidadLona', nombre: 'Velocidad de la lona', valor: VELOCIDAD_CINTA.porDefectoMs, unidad: 'm/s' },
    { clave: 'friccionLona', nombre: 'Fricción de la lona', valor: 0.6, unidad: 'μ' },
  ],
  energia: { produccionW: 0, consumoW: 0, capacidadWh: 0 },
  accion: 'ninguna',
  cinta: VELOCIDAD_CINTA,
};

/** Las piezas de F12. Hoy, solo la cinta. */
export const PIEZAS_F12: DefinicionPieza[] = [PIEZA_CINTA];

/** El `CintaPieza` de un tipo de pieza en las piezas de F12, o undefined si no es una cinta. Pura; es la que usan `leerGrafo` y los planos por defecto. */
export function cintaDeTipo(tipo: string): CintaPieza | undefined {
  return PIEZAS_F12.find((p) => p.id === tipo)?.cinta;
}

/** La fricción de la lona (stat `friccionLona`) de una definición de cinta; sin stat, 0,6 (el agarre por defecto de `contacto.ts`). */
export function friccionLona(def: Pick<DefinicionPieza, 'stats'>): number {
  const v = def.stats.find((s) => s.clave === 'friccionLona')?.valor;
  return typeof v === 'number' && Number.isFinite(v) ? v : 0.6;
}
