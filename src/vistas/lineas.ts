// Líneas de aire de la capa de aire (F7, criterio 4): una aproximación declarada (D-41), no una simulación del flujo.
// Cada línea nace en una rejilla delante de la creación (de frente al viento) y avanza con el viento; cerca de cada pieza que da fuerza de aire se tuerce
// en proporción a esa fuerza: hacia el lado contrario de la parte de la fuerza que cruza el viento (el aire que una pieza empuja hacia arriba baja) y,
// con la parte que frena, se abre alrededor de la pieza. Todo en el marco del vehículo (X a la izquierda, Y arriba, Z adelante). Puro y sin `three`
// en el bucle (lo recorre cada línea, en cada punto, por cada fuente: se cuida el costo, criterio 13).
import type { Vec3 } from '../contratos/comunes';
import type { LineaAire } from '../contratos/vistas';
import { DESVIO_MAX_GRADOS, PUNTOS_MAX_LINEA_AIRE } from '../contratos/vistas';

/** Una pieza que desvía el aire: dónde está, la fuerza que el aire le hace (N) y hasta dónde llega su desvío (m, radio de una campana gaussiana). */
export interface FuenteDesvio {
  punto: Vec3;
  fuerza: Vec3;
  radioM: number;
}

/** Puntos de cada línea. Por debajo del tope del contrato (`PUNTOS_MAX_LINEA_AIRE`) para acotar el costo; sin medir en el aparato. */
export const PUNTOS_POR_LINEA = Math.min(32, PUNTOS_MAX_LINEA_AIRE);

/**
 * Fuerza con la que una pieza tuerce el aire a la mitad de `DESVIO_MAX_GRADOS`, en N. Más fuerza, más desvío, sin pasar del máximo:
 * ángulo = máximo · |F| ÷ (|F| + esta). Con 100 N, un ala de 0,25 m² a 100 km/h (≈ 63 N) tuerce unos 17°, a 300 km/h unos 38°. Sin medir: es el gusto del dibujo.
 */
export const FUERZA_DESVIO_MEDIO_N = 100;

/** Margen alrededor de la creación donde nacen las líneas, en m (a los lados) y delante de ella (en el sentido del viento). */
export const MARGEN_REJILLA_M = 0.35;
export const DISTANCIA_DELANTE_M = 1.5;

const RAD = Math.PI / 180;
const MAX_RAD = DESVIO_MAX_GRADOS * RAD;

const punto3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norma = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

/** Dos ejes perpendiculares al viento `w` (unitario): `b` es «arriba» (Y sin su parte a lo largo de `w`; Z si el viento va a lo largo de Y) y `a` = b × w. */
export function ejesRejilla(w: Vec3): { a: Vec3; b: Vec3 } {
  const sinW = (e: Vec3): Vec3 => {
    const k = punto3(e, w);
    return [e[0] - k * w[0], e[1] - k * w[1], e[2] - k * w[2]];
  };
  let b = sinW([0, 1, 0]);
  if (norma(b) < 1e-6) b = sinW([0, 0, 1]);
  const nb = norma(b);
  b = [b[0] / nb, b[1] / nb, b[2] / nb];
  const a: Vec3 = [b[1] * w[2] - b[2] * w[1], b[2] * w[0] - b[0] * w[2], b[0] * w[1] - b[1] * w[0]];
  return { a, b };
}

/**
 * Los puntos donde nacen `n` líneas, en filas parejas sobre el rectángulo de media anchura `anchoA` × `anchoB` (en los ejes `a` y `b`) centrado en `centro`.
 * Las filas salen con la proporción del rectángulo; las que sobran se dan a las filas del medio. Determinista.
 */
export function semillasRejilla(n: number, centro: Vec3, ejes: { a: Vec3; b: Vec3 }, anchoA: number, anchoB: number): Vec3[] {
  if (n <= 0) return [];
  const filas = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * anchoB) / Math.max(anchoA, 1e-6)))));
  const base = Math.floor(n / filas);
  const sobran = n - base * filas;
  const primeraConExtra = Math.floor((filas - sobran) / 2);
  const out: Vec3[] = [];
  for (let j = 0; j < filas; j++) {
    const enFila = base + (j >= primeraConExtra && j < primeraConExtra + sobran ? 1 : 0);
    const y = -anchoB + (2 * anchoB * (j + 0.5)) / filas;
    for (let k = 0; k < enFila; k++) {
      const x = -anchoA + (2 * anchoA * (k + 0.5)) / enFila;
      out.push([centro[0] + ejes.a[0] * x + ejes.b[0] * y, centro[1] + ejes.a[1] * x + ejes.b[1] * y, centro[2] + ejes.a[2] * x + ejes.b[2] * y]);
    }
  }
  return out;
}

/**
 * Traza `n` líneas de aire alrededor de la caja de la creación (`min`, `max`, marco del vehículo) con el viento `w` (unitario: hacia donde va el aire
 * respecto del vehículo, el contrario de su velocidad). Cada una con `PUNTOS_POR_LINEA` puntos y su `desvio` de 0 a 1 (`DESVIO_MAX_GRADOS` = 1).
 */
export function trazarLineas(fuentes: readonly FuenteDesvio[], min: Vec3, max: Vec3, w: Vec3, n: number): LineaAire[] {
  if (n <= 0) return [];
  const ejes = ejesRejilla(w);
  const centro: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const medio: Vec3 = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
  const proyectar = (e: Vec3) => Math.abs(e[0]) * medio[0] + Math.abs(e[1]) * medio[1] + Math.abs(e[2]) * medio[2];
  const anchoA = proyectar(ejes.a) + MARGEN_REJILLA_M;
  const anchoB = proyectar(ejes.b) + MARGEN_REJILLA_M;
  const largo = proyectar(w) + DISTANCIA_DELANTE_M;
  const inicio: Vec3 = [centro[0] - w[0] * largo, centro[1] - w[1] * largo, centro[2] - w[2] * largo];
  const paso = (2 * largo) / (PUNTOS_POR_LINEA - 1);

  // Lo de cada fuente que no cambia por punto: su punto, su radio, la parte de la fuerza que cruza el viento (÷ |F|) y la que frena, y su ángulo máximo.
  const fs = fuentes
    .map((f) => {
      const m = norma(f.fuerza);
      if (!(m > 1e-9) || !(f.radioM > 0)) return null;
      const k = punto3(f.fuerza, w);
      const cruza: Vec3 = [(f.fuerza[0] - k * w[0]) / m, (f.fuerza[1] - k * w[1]) / m, (f.fuerza[2] - k * w[2]) / m];
      return { p: f.punto, r2: f.radioM * f.radioM, cruza, frena: Math.abs(k) / m, angulo: (MAX_RAD * m) / (m + FUERZA_DESVIO_MEDIO_N) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return semillasRejilla(n, inicio, ejes, anchoA, anchoB).map((semilla) => {
    const puntos: Vec3[] = [semilla];
    let [x, y, z] = semilla;
    let mayor = 0;
    for (let i = 1; i < PUNTOS_POR_LINEA; i++) {
      let dx = w[0];
      let dy = w[1];
      let dz = w[2];
      for (const f of fs) {
        const rx = x - f.p[0];
        const ry = y - f.p[1];
        const rz = z - f.p[2];
        const g = Math.exp(-(rx * rx + ry * ry + rz * rz) / f.r2);
        if (g < 1e-4) continue;
        const t = Math.tan(f.angulo * g);
        // Hacia el lado contrario de la fuerza que cruza el viento.
        dx -= t * f.cruza[0];
        dy -= t * f.cruza[1];
        dz -= t * f.cruza[2];
        // Con la parte que frena, se abre alrededor de la pieza (hacia afuera, de través al viento).
        if (f.frena > 0) {
          const k = rx * w[0] + ry * w[1] + rz * w[2];
          const ox = rx - k * w[0];
          const oy = ry - k * w[1];
          const oz = rz - k * w[2];
          const o = Math.hypot(ox, oy, oz);
          if (o > 1e-6) {
            const s = (t * f.frena) / o;
            dx += s * ox;
            dy += s * oy;
            dz += s * oz;
          }
        }
      }
      const d = Math.hypot(dx, dy, dz);
      dx /= d;
      dy /= d;
      dz /= d;
      mayor = Math.max(mayor, Math.acos(Math.max(-1, Math.min(1, dx * w[0] + dy * w[1] + dz * w[2]))));
      x += dx * paso;
      y += dy * paso;
      z += dz * paso;
      puntos.push([x, y, z]);
    }
    return { puntos, desvio: Math.min(1, mayor / MAX_RAD) };
  });
}
