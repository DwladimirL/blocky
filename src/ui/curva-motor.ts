// Nodo `interfaz-informacion` (F6; contratos visuales `PanelMotor.md` y `BancoMotor.md`): la curva de par y potencia contra rpm, en SVG.
// Par en `--curva-par` (línea llena de 2,5 px, etiqueta «par»), potencia en `--curva-potencia` (rayas 7-4, etiqueta «potencia»), la de antes en `--curva-antes`
// punteada 2-3 y sin etiqueta, los puntos medidos del dinamómetro en `--ink` (círculo para par, cuadrado para potencia) y la rpm de ahora en `--accent-edge`.
// Puro: devuelve texto, se prueba en Node.
import type { PuntoCurvaMotor } from '../contratos/catalogo';
import { escapar } from './cifras';

export interface DatosCurva {
  curva: readonly PuntoCurvaMotor[];
  /** La curva de antes del cambio (vista previa), o null. */
  antes?: readonly PuntoCurvaMotor[] | null;
  /** Los puntos medidos por el dinamómetro, o null. */
  medida?: readonly PuntoCurvaMotor[] | null;
  /** Línea vertical en la rpm de ahora (mientras barre), o null. */
  rpmAhora?: number | null;
  /** Si la curva está vacía, el texto del centro («Sin combustible: curva vacía»). */
  motivoVacia?: string;
  /** Hasta dónde va el eje de rpm (las rpm máximas del motor). */
  rpmMax: number;
  etiqueta: string;
}

const ANCHO = 300;
const ALTO = 120;
const M = { izq: 30, der: 30, arr: 10, aba: 18 };

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** La escala «bonita» del eje: el primer múltiplo de 10, 20, 50 o 100 que cubre el máximo. */
function tope(max: number): number {
  for (const paso of [10, 20, 50, 100, 200, 500]) if (max <= paso * 5) return Math.max(paso, Math.ceil(max / paso) * paso);
  return Math.ceil(max / 1000) * 1000;
}

export function htmlCurvaMotor(d: DatosCurva): string {
  const todos = [...d.curva, ...(d.antes ?? []), ...(d.medida ?? [])];
  const vacia = d.curva.length === 0;
  const parMax = tope(Math.max(10, ...todos.map((p) => p.parNm)));
  const kwMax = tope(Math.max(10, ...todos.map((p) => p.potenciaKW)));
  const rpmMax = Math.max(1000, d.rpmMax);
  const x = (rpm: number) => M.izq + ((ANCHO - M.izq - M.der) * Math.min(rpm, rpmMax)) / rpmMax;
  const yPar = (n: number) => ALTO - M.aba - ((ALTO - M.arr - M.aba) * n) / parMax;
  const yKw = (n: number) => ALTO - M.aba - ((ALTO - M.arr - M.aba) * n) / kwMax;
  const linea = (pts: readonly PuntoCurvaMotor[], y: (p: PuntoCurvaMotor) => number) => pts.map((p) => `${fmt(x(p.rpm))},${fmt(y(p))}`).join(' ');
  const partes: string[] = [];
  // Ejes: N·m a la izquierda, kW a la derecha, rpm abajo.
  partes.push(`<line class="bl-curva__eje" x1="${M.izq}" y1="${ALTO - M.aba}" x2="${ANCHO - M.der}" y2="${ALTO - M.aba}" />`);
  partes.push(`<text class="bl-curva__num" x="${M.izq - 3}" y="${M.arr + 8}" text-anchor="end">${parMax}</text><text class="bl-curva__num" x="${M.izq - 3}" y="${ALTO - M.aba}" text-anchor="end">N·m</text>`);
  partes.push(`<text class="bl-curva__num" x="${ANCHO - M.der + 3}" y="${M.arr + 8}">${kwMax}</text><text class="bl-curva__num" x="${ANCHO - M.der + 3}" y="${ALTO - M.aba}">kW</text>`);
  partes.push(`<text class="bl-curva__num" x="${M.izq}" y="${ALTO - 4}">0</text><text class="bl-curva__num" x="${ANCHO - M.der}" y="${ALTO - 4}" text-anchor="end">${rpmMax.toLocaleString('es')} rpm</text>`);
  if (d.antes && d.antes.length) {
    partes.push(`<polyline class="bl-curva__antes" data-prueba="curva-antes" points="${linea(d.antes, (p) => yPar(p.parNm))}" />`);
    partes.push(`<polyline class="bl-curva__antes" points="${linea(d.antes, (p) => yKw(p.potenciaKW))}" />`);
  }
  if (!vacia) {
    partes.push(`<polyline class="bl-curva__par" data-prueba="curva-par" points="${linea(d.curva, (p) => yPar(p.parNm))}" />`);
    partes.push(`<polyline class="bl-curva__pot" data-prueba="curva-potencia" points="${linea(d.curva, (p) => yKw(p.potenciaKW))}" />`);
    const pPar = d.curva.reduce((a, b) => (b.parNm > a.parNm ? b : a));
    const pPot = d.curva.reduce((a, b) => (b.potenciaKW > a.potenciaKW ? b : a));
    partes.push(`<text class="bl-curva__etq bl-curva__etq--par" x="${fmt(x(pPar.rpm) - 30)}" y="${fmt(yPar(pPar.parNm) - 4)}">par</text>`);
    partes.push(`<text class="bl-curva__etq bl-curva__etq--pot" x="${fmt(x(pPot.rpm) - 10)}" y="${fmt(yKw(pPot.potenciaKW) + 12)}">potencia</text>`);
  } else {
    partes.push(`<text class="bl-curva__vacia" x="${ANCHO / 2}" y="${ALTO / 2}" text-anchor="middle">${escapar(d.motivoVacia ?? 'Curva vacía')}</text>`);
  }
  for (const p of d.medida ?? []) {
    partes.push(`<circle class="bl-curva__medido" data-prueba="punto-medido" cx="${fmt(x(p.rpm))}" cy="${fmt(yPar(p.parNm))}" r="3.5" />`);
    partes.push(`<rect class="bl-curva__medido" x="${fmt(x(p.rpm) - 3)}" y="${fmt(yKw(p.potenciaKW) - 3)}" width="6" height="6" />`);
  }
  if (d.rpmAhora != null && d.rpmAhora > 0) partes.push(`<line class="bl-curva__ahora" data-prueba="rpm-ahora" x1="${fmt(x(d.rpmAhora))}" y1="${M.arr}" x2="${fmt(x(d.rpmAhora))}" y2="${ALTO - M.aba}" />`);
  const ley = [`<span class="bl-curva__ley-par">━ par</span>`, `<span class="bl-curva__ley-pot">╍ potencia</span>`];
  if (d.antes && d.antes.length) ley.push(`<span class="bl-curva__ley-antes">┈ Antes</span>`);
  if (d.medida && d.medida.length) ley.push(`<span class="bl-curva__ley-medido">● ■ medida</span>`);
  return `<figure class="bl-curva" data-curva="${vacia ? 'vacia' : 'llena'}"${d.medida ? ` data-medida="${d.medida.length}" data-puntos="${d.medida.length}"` : ''}>
    <figcaption class="bl-curva__titulo">${escapar(d.etiqueta)}</figcaption>
    <svg viewBox="0 0 ${ANCHO} ${ALTO}" preserveAspectRatio="none" role="img" aria-label="${escapar(d.etiqueta)}: par en N·m y potencia en kW contra rpm">${partes.join('')}</svg>
    <p class="bl-curva__ley">${ley.join(' ')}</p></figure>`;
}
