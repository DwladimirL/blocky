// Primeros pasos · la galería «Ejemplos» (BL-MJ-4): qué ejemplos se ofrecen, con su miniatura de texto y una línea de qué enseña cada uno, y el cohete
// de la galería (el único ejemplo que no tenía grafo propio en `src/contratos/ejemplos/`). Puro: sin DOM. Abrir uno lo hace `abrirEjemplo` de
// `src/arranque/ejemplos.ts` con el mismo id que `?ejemplo=…` en la dirección.
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';

export interface EjemploGaleria {
  /** El id de `?ejemplo=…` (el mismo que abre `src/arranque/ejemplos.ts`). */
  id: string;
  nombre: string;
  /** Miniatura de texto: dos o tres líneas cortas que dibujan la forma con caracteres (sin imágenes que cargar). */
  miniatura: string;
  /** Una línea: qué enseña. */
  ensena: string;
  /** Lo que necesita para abrirse en el juego de hoy (`f12`: el modo Escenario; encendido por defecto desde BL-T12-BANDERA, falta solo con `?f12=0`). */
  requiere?: 'f12';
}

/** Id del ejemplo «escenario con cinta»: el carro y un escenario armado con caja, empujador y cinta en el terreno (necesita F12: se abre directo salvo con `?f12=0`). */
export const ID_EJEMPLO_ESCENARIO_CINTA = 'escenario-cinta';

/** Los ejemplos de la galería, en el orden en que se muestran (del más simple al más avanzado). */
export const EJEMPLOS_GALERIA: readonly EjemploGaleria[] = [
  { id: 'carro', nombre: 'Carro', miniatura: ' ▄▄▄▄\n●▀▀▀▀●', ensena: 'Bloques, cuatro ruedas, un motor y una batería con su cable: lo mínimo que anda.' },
  { id: 'cohete', nombre: 'Cohete', miniatura: '  ▲\n ▐█▌\n◢▐█▌◣', ensena: 'Empuje contra peso: un propulsor, dos baterías y aletas para que no gire.' },
  { id: 'locomotora', nombre: 'Tren', miniatura: '▐▀▀█▙\n○○○○○', ensena: 'Ruedas de tren sobre la vía: la guía, la cuesta y la fuerza que hace falta.' },
  { id: 'primer-motor', nombre: 'Motor armado', miniatura: ' ┃▓┃\n ┗◎┛', ensena: 'Un cilindro armado a mano con Unir: pistón, biela y manivela.' },
  { id: 'primer-reloj', nombre: 'Reloj', miniatura: ' ◴ ⚙\n ⚙ ◷', ensena: 'Escape y engranajes: cómo un tren de engranajes reparte el giro.' },
  { id: 'brazo', nombre: 'Brazo', miniatura: '  ╱▀\n ╱\n▀▀▀▀', ensena: 'Un brazo con bisagras y una regla de Lógica: una tecla que lo sube y lo baja.' },
  { id: ID_EJEMPLO_ESCENARIO_CINTA, nombre: 'Escenario con cinta', miniatura: '▭ ⇢⇢⇢\n▀▀▀▀▀▀', ensena: 'Objetos del mundo: una cinta que lleva una caja y un empujador que la mueve.', requiere: 'f12' },
  { id: 'chasis-escalera', nombre: 'Chasis de escalera', miniatura: '▟▙▬▬▬\n●▀▀▀●', ensena: 'Un motor adelante y ruedas atrás, sin nada en medio: el sitio para ponerle la transmisión.' },
];

/** Busca un ejemplo de la galería por id. */
export function ejemploGaleria(id: string): EjemploGaleria | undefined {
  return EJEMPLOS_GALERIA.find((e) => e.id === id);
}

/**
 * La dirección que abre un ejemplo que necesita algo que el juego de hoy no tiene (`requiere`), conservando lo demás de la dirección (menos `guia`). Con lo que
 * necesita ya puesto, null (se abre sin recargar): con F12 encendida por defecto (BL-T12-BANDERA), «Escenario con cinta» solo recarga si la dirección traía
 * `?f12=0`, y entonces la cambia a `?f12`.
 */
export function direccionParaEjemplo(e: EjemploGaleria, buscar: string, conF12: boolean): string | null {
  if (!e.requiere || (e.requiere === 'f12' && conF12)) return null;
  const p = new URLSearchParams(buscar);
  p.delete('f12');
  // La guía no se fuerza al recargar (`?guia=…`): el que abre un ejemplo ya eligió adónde ir.
  p.delete('guia');
  p.set('ejemplo', e.id);
  return `?f12&${p.toString()}`;
}

/**
 * El cohete de la galería: el cohete de referencia de las pruebas de vuelo (`tests/unit/cohete/ayudas.ts`, con sus valores por defecto), de pie
 * (empuje en +Y): propulsor abajo, tres bloques y un cono; un bloque a cada lado con una batería encima, cableadas al propulsor; cuatro aletas en la
 * cola. Todo con uniones fijas. Pesa unos 250 kg y empuja 4000 N (empuje/peso ≈ 1,6).
 */
export function coheteGaleria(): GrafoVehiculo {
  const piezas: PiezaColocada[] = [];
  const uniones: Union[] = [];
  const pieza = (uid: string, tipo: string, posicion: [number, number, number], rotacion: [number, number, number] = [0, 0, 0], parametros?: PiezaColocada['parametros']) =>
    piezas.push({ uid, tipo, posicion, rotacion, enGrilla: true, ...(parametros ? { parametros } : {}) });
  const fija = (uid: string, a: string, pa: string, b: string, pb: string) => uniones.push({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

  pieza('p1', 'propulsor', [0, 0.25, 0]);
  let anterior = 'p1';
  let alto = 0.5;
  for (let i = 1; i <= 3; i++) {
    const uid = `b${i}`;
    pieza(uid, 'bloque', [0, alto + 0.25, 0]);
    fija(`u-${uid}`, anterior, 'y+', uid, 'y-');
    anterior = uid;
    alto += 0.5;
  }
  pieza('c1', 'cono', [0, alto + 0.25, 0], [0, 0, 0], { escala: [1, 1, 1], ahusado: 0.9, densidadKgM3: 150 });
  fija('u-c1', anterior, 'y+', 'c1', 'y-');
  const lados: [string, number][] = [
    ['l1', 0.5],
    ['r1', -0.5],
  ];
  lados.forEach(([uid, x], i) => {
    pieza(uid, 'bloque', [x, 0.75, 0]);
    fija(`u-${uid}`, 'b1', x > 0 ? 'x+' : 'x-', uid, x > 0 ? 'x-' : 'x+');
    const e = `e${i + 1}`;
    pieza(e, 'bateria', [x, 1.125, 0]);
    fija(`u-${e}`, uid, 'y+', e, 'base');
  });
  pieza('a1', 'aleta', [0.45, 0.25, 0]);
  fija('u-a1', 'p1', 'x+', 'a1', 'x-');
  pieza('a2', 'aleta', [-0.45, 0.25, 0], [0, 180, 0]);
  fija('u-a2', 'p1', 'x-', 'a2', 'x-');
  pieza('a3', 'aleta', [0, 0.25, 0.45], [0, -90, 0]);
  fija('u-a3', 'p1', 'z+', 'a3', 'x-');
  pieza('a4', 'aleta', [0, 0.25, -0.45], [0, 90, 0]);
  fija('u-a4', 'p1', 'z-', 'a4', 'x-');
  return {
    nombre: 'Cohete de ejemplo',
    piezas,
    uniones,
    cables: [
      { uid: 'cab1', desde: 'e1', hasta: 'p1' },
      { uid: 'cab2', desde: 'e2', hasta: 'p1' },
    ],
    controles: (['empujar', 'cabeceo', 'guinada'] as const).map((accion) => ({ pieza: 'p1', accion, invertir: false })),
  };
}
