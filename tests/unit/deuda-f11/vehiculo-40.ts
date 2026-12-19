// BL-T11-DEUDA (criterio 5 de F11): un vehículo de 40 Bloques esculpidos (esquina cortada, hueco redondo y rebaje), en una grilla de 8 × 5,
// para medir el costo del raycast del encaje (`superficieBajoRayo`). Lo usan la prueba unitaria y el e2e `deuda-f10.cjs` (en Chromium, por Vite).
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';

const ESQUINAS: [number, number, number][] = [
  [-0.25, -0.25, -0.25], [-0.25, -0.25, 0.25], [0.25, -0.25, -0.25], [0.25, -0.25, 0.25],
  [-0.25, 0.25, -0.25], [-0.25, 0.25, 0.25], [0.25, 0.25, -0.25], [0.25, 0.25, 0.25],
];

/** Un Bloque esculpido en (x, z): la esquina de arriba adelante cortada a 45°, un hueco redondo de lado a lado y
 * un rebaje de caja abajo (el peor caso razonable: varios cientos de triángulos por pieza). */
export function bloqueEsculpido(i: number, x: number, z: number): PiezaColocada {
  const n = [0, Math.SQRT1_2, Math.SQRT1_2] as [number, number, number];
  return {
    uid: `e${i}`,
    tipo: 'bloque',
    posicion: [x, 0.25, z],
    rotacion: [0, 0, 0],
    enGrilla: true,
    esculpido: {
      puntos: ESQUINAS.map((p, k) => ({ id: `v${k}`, posicion: [...p] as [number, number, number] })),
      huecos: [
        { id: 'h1', tipo: 'corte', posicion: [0, 0.1, 0.1], normal: n },
        { id: 'h2', tipo: 'cilindro', posicion: [0, -0.05, -0.05], radio: 0.08, largo: 0.6, eje: 'x' },
        { id: 'h3', tipo: 'caja', posicion: [0, -0.2, 0], medidas: [0.2, 0.1, 0.2] },
      ],
    },
  };
}

/** 40 Bloques esculpidos sueltos (sin uniones: el raycast no las mira), de x −1,75…1,75 y z −1…1, a 0,5 m. */
export function vehiculoDe40Esculpidas(): GrafoVehiculo {
  const piezas: PiezaColocada[] = [];
  for (let i = 0; i < 40; i++) piezas.push(bloqueEsculpido(i, -1.75 + (i % 8) * 0.5, -1 + Math.floor(i / 8) * 0.5));
  return { nombre: 'Cuarenta esculpidas', piezas, uniones: [], cables: [], controles: [] };
}

/** Rayos de prueba: desde arriba y en diagonal, que tocan piezas y que caen al suelo (el caso más caro: recorre todo sin tocar nada). */
export function rayosDePrueba(n = 200): { origen: [number, number, number]; dir: [number, number, number] }[] {
  const r: { origen: [number, number, number]; dir: [number, number, number] }[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const x = -2.5 + 5 * t;
    const z = -1.6 + 3.2 * ((i * 7) % n) / n;
    const d = Math.hypot(0.3, -1, 0.4);
    r.push(i % 2 ? { origen: [x, 3, z], dir: [0, -1, 0] } : { origen: [x - 1.2, 4, z - 1.6], dir: [0.3 / d, -1 / d, 0.4 / d] });
  }
  return r;
}
