// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): dónde van en pantalla las asas de un dibujo y su placa de medida (`DibujarEnCara.md`, «El dedo no tapa»).
// `mover` va en el centro, `ancho` y `alto` en su borde, `giro` en la esquina, y `hondo` sobre la normal: el borde del hondo más un tramo fijo hacia afuera.
// Todo en px y puro: recibe cómo se proyecta un punto de la cara.
import type { FormaRasgo, PuntoCara } from '../../contratos/rasgos';
import type { IdAsaRasgo } from '../../contratos/seleccion';
import { medidasDeForma } from '../../catalogo/malla/rasgos';
import { ejesDelDibujo } from './gestos';

export interface Px {
  x: number;
  y: number;
}
/** Lo que se separan el asa del hondo y el centro. */
export const LARGO_HONDO_PX = 64;
/** Lo mínimo entre dos asas: su zona de toque es de 44. */
export const ENTRE_ASAS_PX = 48;
/** Lo que se aparta la medida del contorno (`DibujarEnCara.md`: 40 px o más). */
export const MEDIDA_PX = 48;

const resta = (a: Px, b: Px): Px => ({ x: a.x - b.x, y: a.y - b.y });
const largo = (a: Px) => Math.hypot(a.x, a.y);
const unitario = (a: Px, si: Px): Px => {
  const n = largo(a);
  return n < 1e-6 ? si : { x: a.x / n, y: a.y / n };
};

/** Las asas en pantalla. `proyectar(uv, alturaMm)`: un punto sobre la cara, a esa altura por su normal. */
export function lugarDeAsas(d: { centroMm: PuntoCara; giroGrados: number; forma: FormaRasgo; hondoMm: number }, asas: readonly IdAsaRasgo[], proyectar: (uv: PuntoCara, alturaMm: number) => Px): Partial<Record<IdAsaRasgo, Px>> {
  const m = medidasDeForma(d.forma);
  const { u, v } = ejesDelDibujo(d.giroGrados);
  const en = (a: number, b: number): PuntoCara => [d.centroMm[0] + (u[0] * a * m.anchoMm + v[0] * b * m.altoMm) / 2, d.centroMm[1] + (u[1] * a * m.anchoMm + v[1] * b * m.altoMm) / 2];
  const c = proyectar(d.centroMm, 0);
  const n100 = resta(proyectar(d.centroMm, 100), c);
  const cara100 = Math.max(1e-6, largo(resta(proyectar([d.centroMm[0] + 100, d.centroMm[1]], 0), c)), largo(resta(proyectar([d.centroMm[0], d.centroMm[1] + 100], 0), c)));
  // Con la cara de frente, la normal es un punto: el asa va hacia arriba, y subir el dedo la saca.
  const deFrente = largo(n100) < cara100 * 0.15;
  const dir = deFrente ? { x: 0, y: -1 } : unitario(n100, { x: 0, y: -1 });
  const fondo = deFrente ? { x: c.x, y: c.y + (d.hondoMm * cara100) / 100 } : proyectar(d.centroMm, -d.hondoMm);
  const r: Partial<Record<IdAsaRasgo, Px>> = { mover: c };
  const puestas: Px[] = [c];
  // Cada una se corre por su línea hasta quedar a 48 px de las que ya están.
  const poner = (id: IdAsaRasgo, p: Px, haciaAfuera: Px) => {
    let q = p;
    for (let i = 0; i < 60 && puestas.some((o) => largo(resta(o, q)) < ENTRE_ASAS_PX); i++) q = { x: q.x + haciaAfuera.x * 4, y: q.y + haciaAfuera.y * 4 };
    puestas.push(q);
    r[id] = q;
  };
  if (asas.includes('hondo')) poner('hondo', { x: fondo.x + dir.x * LARGO_HONDO_PX, y: fondo.y + dir.y * LARGO_HONDO_PX }, dir);
  const enBorde = (id: 'ancho' | 'alto' | 'giro', lados: readonly (readonly [number, number])[]) => {
    if (!asas.includes(id)) return;
    // Del lado que quede más lejos del asa del hondo: las dos no se cruzan.
    const h = r.hondo ?? c;
    const cual = lados.map(([a, b]) => proyectar(en(a, b), 0)).reduce((x, y) => (largo(resta(y, h)) > largo(resta(x, h)) + 1 ? y : x));
    poner(id, cual, unitario(resta(cual, c), { x: 1, y: 0 }));
  };
  enBorde('ancho', [[1, 0], [-1, 0]]);
  enBorde('alto', [[0, 1], [0, -1]]);
  enBorde('giro', [[-1.25, 1.25], [1.25, 1.25], [-1.25, -1.25], [1.25, -1.25]]);
  return r;
}

/** Dónde va la medida: del lado contrario al dedo (arriba si no hay), a 40 px o más del contorno y dentro de la pantalla. */
export function lugarDeMedida(caja: { x0: number; y0: number; x1: number; y1: number }, dedo: Px | null, pantalla: { ancho: number; alto: number }): Px {
  const cx = (caja.x0 + caja.x1) / 2;
  const cy = (caja.y0 + caja.y1) / 2;
  const abajo = dedo !== null && dedo.y < cy;
  const y = abajo ? caja.y1 + MEDIDA_PX : caja.y0 - MEDIDA_PX;
  // Si arriba no cabe, va abajo (y al revés): nunca encima del contorno.
  const cabe = y > 76 && y < pantalla.alto - 24;
  const otra = abajo ? caja.y0 - MEDIDA_PX : caja.y1 + MEDIDA_PX;
  return { x: Math.min(pantalla.ancho - 90, Math.max(90, cx)), y: Math.min(pantalla.alto - 24, Math.max(76, cabe ? y : otra)) };
}
