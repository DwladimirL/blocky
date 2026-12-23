// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): la cara en la que se dibuja: elegirla por el toque, por la que mira a la cámara o por su plano, y saber si un
// dibujo se sale de ella. Puro.
import type { Vec3 } from '../../contratos/comunes';
import type { MallaPieza } from '../../contratos/malla';
import type { PlanoCara, PuntoCara } from '../../contratos/rasgos';
import { carasPlanas, puntoDeCara, puntoEnCara, type CaraDePieza } from '../../catalogo/malla/rasgos';
import { medidasDeCara, mismoPlano } from './gestos';
import type { Rayo } from './marco';

/** ¿Está el punto dentro de esas vueltas (con sus agujeros), o a menos de `holguraMm` de su borde? Pura. */
export function dentroDeVueltas(vueltas: readonly (readonly PuntoCara[])[], p: PuntoCara, holguraMm = 0): boolean {
  let dentro = false;
  for (const v of vueltas) {
    for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
      const [a, b] = [v[i]!, v[j]!];
      if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro;
      if (holguraMm > 0) {
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) <= holguraMm) return true;
      }
    }
  }
  return dentro;
}

/** El contorno de una cara en los ejes de otro plano que es el mismo (la receta guarda el suyo). Pura. */
export function contornoEnPlano(cara: Pick<CaraDePieza, 'plano' | 'contornoMm'>, plano: PlanoCara): PuntoCara[][] {
  return cara.contornoMm.map((v) => v.map((p) => puntoEnCara(plano, puntoDeCara(cara.plano, p, 0)).uv));
}

/** La cara plana de la malla que está en ese plano y contiene ese punto; si ninguna lo contiene, la más grande del plano. null si no hay. Pura. */
export function caraDePlano(malla: MallaPieza, plano: PlanoCara, centro: PuntoCara): CaraDePieza | null {
  const suyas = carasPlanas(malla).filter((c) => mismoPlano(c.plano, plano));
  return suyas.find((c) => dentroDeVueltas(contornoEnPlano(c, plano), centro, 1)) ?? suyas[0] ?? null;
}

/** ¿Algún punto del dibujo cae fuera de la cara? (los dos, en los ejes del mismo plano). Pura. */
export function seSaleDeCara(contorno: readonly (readonly PuntoCara[])[], dibujo: readonly (readonly PuntoCara[])[]): boolean {
  return dibujo.some((v) => v.some((p) => !dentroDeVueltas(contorno, p, 1)));
}

/** El centro de la cara (el de su caja) en esos ejes. Pura. */
export function centroDeContorno(contorno: readonly (readonly PuntoCara[])[]): PuntoCara {
  const xs = (contorno[0] ?? []).map((p) => p[0]);
  const ys = (contorno[0] ?? []).map((p) => p[1]);
  return xs.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [0, 0];
}

/** El lado chico de la cara: lo que limita a un sello o a la forma que pone el teclado. Pura. */
export function ladoDeCara(cara: Pick<CaraDePieza, 'contornoMm'>): number {
  const m = medidasDeCara(cara.contornoMm[0] ?? []);
  return Math.min(m.anchoMm, m.altoMm);
}

/** Las caras planas que recorre C, de la más grande a la más chica: un canto o una astilla mínimos no cuentan (se tocan). Pura. */
export function carasParaRecorrer(malla: MallaPieza): CaraDePieza[] {
  const caras = carasPlanas(malla);
  const mayor = caras[0]?.areaMm2 ?? 0;
  return caras.filter((c) => c.areaMm2 >= mayor / 400);
}

/** Las mismas, empezando por la que se ve más grande de frente. `rayo` mira al centro de la pieza, en su marco (mm). Pura. */
export function carasDeFrente(malla: MallaPieza, rayo: Rayo): CaraDePieza[] {
  const mira = (n: Vec3) => -(n[0] * rayo.dir[0] + n[1] * rayo.dir[1] + n[2] * rayo.dir[2]);
  return carasParaRecorrer(malla).sort((a, b) => mira(b.plano.normal) * Math.sqrt(b.areaMm2) - mira(a.plano.normal) * Math.sqrt(a.areaMm2));
}
