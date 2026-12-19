// Nodo `guardado-planos` · plano de ingeniería (BL-MJ-15): la hoja A4 apaisada en SVG con las cuatro vistas a la misma escala normalizada, las cotas en mm
// (una fila por nivel, sin encimarse) y el rótulo (nombre, escala, masa, fecha). Los colores van por variables CSS con negro sobre blanco de respaldo:
// dentro de la app los pone `ui/dibujo-tecnico.css` desde los tokens; el archivo descargado y la impresión salen en negro sobre blanco. Puro.
import type { Cifra } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { formasDelVehiculo } from './geometria';
import { medirVehiculo, textoCifra, type MedidasDibujo } from './medidas';
import { aristasDelVehiculo, proyectarVista, VISTAS_DIBUJO, type IdVistaDibujo, type VistaProyectada } from './proyeccion';

/** A4 apaisado, mm. */
export const ANCHO_HOJA_MM = 297;
export const ALTO_HOJA_MM = 210;
/** Margen hasta el marco, mm. */
export const MARGEN_HOJA_MM = 10;
/** Escalas normalizadas (ISO 5455), de la más grande a la más chica: 1:5, 1:10, 1:20, 1:50 y, para lo que no cabe ni así (un tren), 1:100 … 1:1000. */
export const ESCALAS = [5, 10, 20, 50, 100, 200, 500, 1000] as const;

const ALTO_ROTULO_MM = 22;
/** La zona de las vistas dentro del marco. */
const ZONA = { x: MARGEN_HOJA_MM + 5, y: MARGEN_HOJA_MM + 5, ancho: ANCHO_HOJA_MM - 2 * MARGEN_HOJA_MM - 10, alto: ALTO_HOJA_MM - 2 * MARGEN_HOJA_MM - ALTO_ROTULO_MM - 7 };
/** De la vista a la primera fila de cotas, y de una fila a la siguiente, mm de papel. */
const PRIMERA_COTA_MM = 5;
const ENTRE_COTAS_MM = 7;
const SEPARACION_MM = 6;
const TITULO_MM = 5;
/** Lo que se reserva al lado de una vista para `n` filas de cotas. */
const reserva = (n: number) => PRIMERA_COTA_MM + ENTRE_COTAS_MM * n;

export interface OpcionesHoja {
  ocultas?: boolean;
  masa?: Cifra;
  fecha?: Date;
}

export interface HojaDibujo {
  svg: string;
  /** El denominador de la escala (10 = 1:10). */
  escala: number;
  /** false si ni a 1:1000 cabe (se dibuja igual a 1:1000). */
  cabe: boolean;
  disposicion: Disposicion;
  medidas: MedidasDibujo;
  vistas: Record<IdVistaDibujo, VistaProyectada>;
  /** Lo que tardó la proyección (aristas y las cuatro vistas), ms. */
  proyeccionMs: number;
}

/**
 * Cómo se reparten las vistas en la hoja: `cuadro` (2 × 2: arriba sobre frente, tres cuartos sobre lado) o `fila` (arriba sobre frente, lado a su derecha
 * y tres cuartos en una tercera columna, a todo lo alto). Se usa la que deja la escala más grande; con empate, el cuadro.
 */
export type Disposicion = 'cuadro' | 'fila';

/** El lugar que ocupan las vistas para una escala y una disposición, mm de papel. */
function tamanos(m: MedidasDibujo, tres: VistaProyectada, s: number, disp: Disposicion) {
  const X = (m.max[0] - m.min[0]) / s;
  const Y = (m.max[1] - m.min[1]) / s;
  const Z = (m.max[2] - m.min[2]) / s;
  const isoW = (tres.max[0] - tres.min[0]) / s;
  const isoH = (tres.max[1] - tres.min[1]) / s;
  const colA = X;
  const colB = disp === 'cuadro' ? Math.max(Z, isoW) : Z;
  const filaArriba = disp === 'cuadro' ? Math.max(Z, isoH) : Z;
  const filaAbajo = Y;
  const ancho = colA + reserva(1) + SEPARACION_MM + colB + reserva(2) + (disp === 'fila' ? SEPARACION_MM + isoW : 0);
  const altoVistas = TITULO_MM + filaArriba + reserva(1) + SEPARACION_MM + TITULO_MM + filaAbajo + reserva(2);
  const alto = disp === 'fila' ? Math.max(altoVistas, TITULO_MM + isoH) : altoVistas;
  return { X, Y, Z, isoW, isoH, colA, colB, filaArriba, filaAbajo, ancho, alto, altoVistas };
}

/** La escala normalizada más grande con la que las cuatro vistas y sus cotas caben en la zona de la hoja, y la disposición que la deja. Pura. */
export function elegirEscala(m: MedidasDibujo, tres: VistaProyectada): { escala: number; cabe: boolean; disposicion: Disposicion } {
  for (const s of ESCALAS)
    for (const disposicion of ['cuadro', 'fila'] as const) {
      const t = tamanos(m, tres, s, disposicion);
      if (t.ancho <= ZONA.ancho && t.alto <= ZONA.alto) return { escala: s, cabe: true, disposicion };
    }
  return { escala: ESCALAS[ESCALAS.length - 1]!, cabe: false, disposicion: 'cuadro' };
}

const r2 = (x: number) => (Math.round(x * 100) / 100).toString();
const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Pasa de mm del vehículo en la vista (u, v) a mm de papel. */
interface Marco {
  fx: (u: number) => number;
  fy: (v: number) => number;
}
function marco(x0: number, y0: number, umin: number, vmax: number, s: number): Marco {
  return { fx: (u) => x0 + (u - umin) / s, fy: (v) => y0 + (vmax - v) / s };
}

function trazosSvg(p: VistaProyectada, mk: Marco): string {
  const linea = (t: VistaProyectada['trazos'][number]) => `M${r2(mk.fx(t.a[0]))} ${r2(mk.fy(t.a[1]))}L${r2(mk.fx(t.b[0]))} ${r2(mk.fy(t.b[1]))}`;
  const ocultas = p.trazos.filter((t) => t.oculta).map(linea).join('');
  const visibles = p.trazos.filter((t) => !t.oculta).map(linea).join('');
  return (ocultas ? `<path class="dt-oculta" d="${ocultas}"/>` : '') + (visibles ? `<path class="dt-visible" d="${visibles}"/>` : '');
}

function flecha(x: number, y: number, dx: number, dy: number): string {
  // Punta en (x, y) mirando hacia (dx, dy) unitario: 2,5 mm de largo, 0,9 mm de medio ancho.
  const [bx, by] = [x - dx * 2.5, y - dy * 2.5];
  return `M${r2(x)} ${r2(y)}L${r2(bx - dy * 0.9)} ${r2(by + dx * 0.9)}L${r2(bx + dy * 0.9)} ${r2(by - dx * 0.9)}Z`;
}

/** Por debajo de este largo (mm de papel) la cota pone las flechas por fuera y el texto al lado, para que no se encimen. */
const COTA_CORTA_MM = 8;

/** Cota horizontal de x1 a x2 (papel) a la altura `y`, con líneas de referencia desde `yRef` (el borde de la vista). */
function cotaH(x1: number, x2: number, y: number, yRef: number, texto: string, clave: string): string {
  const [a, b] = x1 < x2 ? [x1, x2] : [x2, x1];
  const corta = b - a < COTA_CORTA_MM;
  const ref = `M${r2(a)} ${r2(yRef + 1)}L${r2(a)} ${r2(y + 1.5)}M${r2(b)} ${r2(yRef + 1)}L${r2(b)} ${r2(y + 1.5)}`;
  const linea = corta ? `M${r2(a - 4)} ${r2(y)}L${r2(b + 4)} ${r2(y)}` : `M${r2(a)} ${r2(y)}L${r2(b)} ${r2(y)}`;
  const puntas = corta ? flecha(a, y, 1, 0) + flecha(b, y, -1, 0) : flecha(a, y, -1, 0) + flecha(b, y, 1, 0);
  const txt = corta
    ? `<text class="dt-texto" x="${r2(b + 5)}" y="${r2(y + 0.9)}" text-anchor="start">${escapar(texto)}</text>`
    : `<text class="dt-texto" x="${r2((a + b) / 2)}" y="${r2(y - 1.2)}" text-anchor="middle">${escapar(texto)}</text>`;
  return `<g class="dt-cota" data-cota="${clave}"><path class="dt-ref" d="${ref}"/><path class="dt-cotalinea" d="${linea}"/><path class="dt-punta" d="${puntas}"/>${txt}</g>`;
}

/** Cota vertical de y1 a y2 (papel) en `x`, con líneas de referencia desde `xRef`. El texto va girado, a su izquierda (o debajo, si la cota es corta). */
function cotaV(y1: number, y2: number, x: number, xRef: number, texto: string, clave: string): string {
  const [a, b] = y1 < y2 ? [y1, y2] : [y2, y1];
  const corta = b - a < COTA_CORTA_MM;
  const ref = `M${r2(xRef + 1)} ${r2(a)}L${r2(x + 1.5)} ${r2(a)}M${r2(xRef + 1)} ${r2(b)}L${r2(x + 1.5)} ${r2(b)}`;
  const linea = corta ? `M${r2(x)} ${r2(a - 4)}L${r2(x)} ${r2(b + 4)}` : `M${r2(x)} ${r2(a)}L${r2(x)} ${r2(b)}`;
  const puntas = corta ? flecha(x, a, 0, 1) + flecha(x, b, 0, -1) : flecha(x, a, 0, -1) + flecha(x, b, 0, 1);
  const [tx, ty, ancla] = corta ? [x - 1.2, b + 5, 'end'] : [x - 1.2, (a + b) / 2, 'middle'];
  const txt = `<text class="dt-texto" x="${r2(tx)}" y="${r2(ty)}" text-anchor="${ancla}" transform="rotate(-90 ${r2(tx)} ${r2(ty)})">${escapar(texto)}</text>`;
  return `<g class="dt-cota" data-cota="${clave}"><path class="dt-ref" d="${ref}"/><path class="dt-cotalinea" d="${linea}"/><path class="dt-punta" d="${puntas}"/>${txt}</g>`;
}

const ESTILO = `
.dt-papel{fill:var(--dt-papel,#fff)}
.dt-marco,.dt-rotulo{fill:none;stroke:var(--dt-trazo,#000);stroke-width:.5}
.dt-visible{fill:none;stroke:var(--dt-trazo,#000);stroke-width:.35;stroke-linecap:round;stroke-linejoin:round}
.dt-oculta{fill:none;stroke:var(--dt-oculta,#000);stroke-width:.2;stroke-dasharray:1.5 1}
.dt-ref,.dt-cotalinea{fill:none;stroke:var(--dt-cota,#000);stroke-width:.15}
.dt-punta{fill:var(--dt-cota,#000)}
.dt-texto{fill:var(--dt-cota,#000);font:2.6px sans-serif}
.dt-titulo{fill:var(--dt-trazo,#000);font:bold 3px sans-serif}
.dt-rot{fill:var(--dt-trazo,#000);font:3px sans-serif}
.dt-rot-nombre{fill:var(--dt-trazo,#000);font:bold 4.5px sans-serif}
.dt-nota{fill:var(--dt-trazo,#000);font:2.6px sans-serif}`;

/**
 * Dibuja la hoja del vehículo. `def` busca la definición de cada tipo; `opciones.masa` es la cifra de masa de la hoja de stats («—» con motivo si falta).
 * Pura (salvo el reloj para medir la proyección).
 */
export function dibujarHoja(grafo: GrafoVehiculo, def: BuscarDef, opciones: OpcionesHoja = {}): HojaDibujo {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const formas = formasDelVehiculo(grafo, def);
  const datos = aristasDelVehiculo(formas);
  const ocultas = { ocultas: !!opciones.ocultas };
  const vistas = {
    frente: proyectarVista(datos, VISTAS_DIBUJO.frente, ocultas),
    lado: proyectarVista(datos, VISTAS_DIBUJO.lado, ocultas),
    arriba: proyectarVista(datos, VISTAS_DIBUJO.arriba, ocultas),
    tresCuartos: proyectarVista(datos, VISTAS_DIBUJO.tresCuartos, ocultas),
  };
  const proyeccionMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  const m = medirVehiculo(formas);
  const { escala: s, cabe, disposicion } = elegirEscala(m, vistas.tresCuartos);
  const t = tamanos(m, vistas.tresCuartos, s, disposicion);
  const [minX, minY, minZ] = m.min;
  const [maxX, maxY, maxZ] = m.max;

  // Centrada en la zona.
  const x0 = ZONA.x + Math.max(0, (ZONA.ancho - t.ancho) / 2);
  const y0 = ZONA.y + Math.max(0, (ZONA.alto - t.alto) / 2);
  const xA = x0;
  const xB = x0 + t.colA + reserva(1) + SEPARACION_MM;
  // En fila, las vistas de la izquierda se centran a lo alto si los tres cuartos son más altos.
  const yArriba = y0 + TITULO_MM + (disposicion === 'fila' ? (t.alto - t.altoVistas) / 2 : 0);
  const yAbajo = yArriba + t.filaArriba + reserva(1) + SEPARACION_MM + TITULO_MM;
  const xC = xB + t.colB + reserva(2) + SEPARACION_MM;

  // Arriba y frente comparten X; frente y lado comparten Y (alineadas por abajo); la vista de arriba se pega por abajo a su fila.
  const mkFrente = marco(xA, yAbajo, minX, maxY, s);
  const mkLado = marco(xB, yAbajo, -maxZ, maxY, s);
  const mkArriba = marco(xA, yArriba + (t.filaArriba - t.Z), minX, -minZ, s);
  const tc = vistas.tresCuartos;
  const mkTres =
    disposicion === 'cuadro'
      ? marco(xB + (t.colB - t.isoW) / 2, yArriba + (t.filaArriba - t.isoH) / 2, tc.min[0], tc.max[1], s)
      : marco(xC, y0 + TITULO_MM + (t.alto - TITULO_MM - t.isoH) / 2, tc.min[0], tc.max[1], s);
  const xTres = disposicion === 'cuadro' ? xB : xC;
  const yTres = disposicion === 'cuadro' ? yArriba : y0 + TITULO_MM + (t.alto - TITULO_MM - t.isoH) / 2;

  const c = m.cifras;
  const partes: string[] = [];
  const titulo = (x: number, y: number, texto: string) => `<text class="dt-titulo" x="${r2(x)}" y="${r2(y - 2)}">${escapar(texto.toUpperCase())}</text>`;
  const hay = !formasVacias(m);

  // Frente
  partes.push(titulo(xA, yAbajo, VISTAS_DIBUJO.frente.nombre), `<g data-vista="frente">${trazosSvg(vistas.frente, mkFrente)}`);
  if (hay) {
    const bajo = mkFrente.fy(minY);
    const der = mkFrente.fx(maxX);
    partes.push(cotaH(mkFrente.fx(minX), der, bajo + PRIMERA_COTA_MM, bajo, textoCifra(c.ancho), 'ancho'));
    partes.push(cotaV(mkFrente.fy(minY), mkFrente.fy(maxY), der + PRIMERA_COTA_MM, der, textoCifra(c.alto), 'alto'));
  }
  partes.push('</g>');

  // Lado
  partes.push(titulo(xB, yAbajo, VISTAS_DIBUJO.lado.nombre), `<g data-vista="lado">${trazosSvg(vistas.lado, mkLado)}`);
  if (hay) {
    const bajo = mkLado.fy(minY);
    const der = mkLado.fx(-minZ);
    let nivel = 0;
    if (c.entreEjes.valor !== null && m.ejesZMm.length >= 2) {
      const z1 = m.ejesZMm[0]!;
      const z2 = m.ejesZMm[m.ejesZMm.length - 1]!;
      partes.push(cotaH(mkLado.fx(-z2), mkLado.fx(-z1), bajo + PRIMERA_COTA_MM, bajo, textoCifra(c.entreEjes), 'entreEjes'));
      nivel++;
    }
    partes.push(cotaH(mkLado.fx(-maxZ), der, bajo + PRIMERA_COTA_MM + ENTRE_COTAS_MM * nivel, bajo, textoCifra(c.largo), 'largo'));
    let nv = 0;
    if (c.alturaSuelo.valor !== null && m.sueloYMm !== null && m.bajoCuerpoYMm !== null) {
      partes.push(cotaV(mkLado.fy(m.sueloYMm), mkLado.fy(m.bajoCuerpoYMm), der + PRIMERA_COTA_MM, der, textoCifra(c.alturaSuelo), 'alturaSuelo'));
      nv++;
    }
    partes.push(cotaV(mkLado.fy(minY), mkLado.fy(maxY), der + PRIMERA_COTA_MM + ENTRE_COTAS_MM * nv, der, textoCifra(c.alto), 'alto'));
  }
  partes.push('</g>');

  // Arriba
  const yTitArriba = mkArriba.fy(-minZ);
  partes.push(titulo(xA, Math.min(yArriba, yTitArriba), VISTAS_DIBUJO.arriba.nombre), `<g data-vista="arriba">${trazosSvg(vistas.arriba, mkArriba)}`);
  if (hay) {
    const bajo = mkArriba.fy(-maxZ);
    const der = mkArriba.fx(maxX);
    partes.push(cotaH(mkArriba.fx(minX), der, bajo + PRIMERA_COTA_MM, bajo, textoCifra(c.ancho), 'ancho'));
    partes.push(cotaV(mkArriba.fy(-minZ), mkArriba.fy(-maxZ), der + PRIMERA_COTA_MM, der, textoCifra(c.largo), 'largo'));
  }
  partes.push('</g>');

  // Tres cuartos (sin cotas: no es una vista a escala de sus medidas).
  partes.push(titulo(xTres, yTres, VISTAS_DIBUJO.tresCuartos.nombre), `<g data-vista="tresCuartos">${trazosSvg(tc, mkTres)}</g>`);

  // Rótulo
  const rx = ANCHO_HOJA_MM - MARGEN_HOJA_MM - 130;
  const ry = ALTO_HOJA_MM - MARGEN_HOJA_MM - ALTO_ROTULO_MM;
  const fecha = (opciones.fecha ?? new Date()).toISOString().slice(0, 10);
  const masa = opciones.masa ? textoCifra(opciones.masa) : '— (sin dato de masa)';
  partes.push(
    `<g data-prueba="rotulo"><rect class="dt-rotulo" x="${rx}" y="${ry}" width="130" height="${ALTO_ROTULO_MM}"/>` +
      `<path class="dt-rotulo" d="M${rx} ${ry + 8}H${rx + 130}M${rx} ${ry + 15}H${rx + 130}M${rx + 65} ${ry + 8}V${ry + ALTO_ROTULO_MM}"/>` +
      `<text class="dt-rot-nombre" x="${rx + 3}" y="${ry + 5.9}">${escapar(grafo.nombre || 'Vehículo sin nombre')}</text>` +
      `<text class="dt-rot" x="${rx + 3}" y="${ry + 12.8}" data-dato="escala">Escala 1:${s}</text>` +
      `<text class="dt-rot" x="${rx + 68}" y="${ry + 12.8}" data-dato="masa">Masa: ${escapar(masa)}</text>` +
      `<text class="dt-rot" x="${rx + 3}" y="${ry + 19.8}" data-dato="fecha">Fecha: ${fecha}</text>` +
      `<text class="dt-rot" x="${rx + 68}" y="${ry + 19.8}">Cotas en mm · 3.er diedro</text></g>`,
  );
  // Notas: las cotas que no salen, con su motivo; y si no cabe ni a 1:1000.
  const notas: string[] = [];
  for (const k of ['entreEjes', 'alturaSuelo'] as const) if (c[k].valor === null) notas.push(`${c[k].nombre}: ${textoCifra(c[k])}.`);
  if (!hay) notas.push('Sin piezas: no hay nada que acotar.');
  if (!cabe) notas.push(`No cabe en A4 ni a 1:${s}: se sale de la hoja.`);
  notas.forEach((n, i) =>
    partes.push(`<text class="dt-nota" data-nota="${i}" x="${MARGEN_HOJA_MM + 4}" y="${ry + 5 + i * 4}">${escapar(n)}</text>`),
  );

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" class="dt-hoja" width="${ANCHO_HOJA_MM}mm" height="${ALTO_HOJA_MM}mm" viewBox="0 0 ${ANCHO_HOJA_MM} ${ALTO_HOJA_MM}" role="img" aria-label="Plano de ${escapar(grafo.nombre || 'vehículo')}, escala 1:${s}">` +
    `<style>${ESTILO}</style>` +
    `<rect class="dt-papel" x="0" y="0" width="${ANCHO_HOJA_MM}" height="${ALTO_HOJA_MM}"/>` +
    `<rect class="dt-marco" x="${MARGEN_HOJA_MM}" y="${MARGEN_HOJA_MM}" width="${ANCHO_HOJA_MM - 2 * MARGEN_HOJA_MM}" height="${ALTO_HOJA_MM - 2 * MARGEN_HOJA_MM}"/>` +
    partes.join('') +
    `</svg>`;
  return { svg, escala: s, cabe, disposicion, medidas: m, vistas, proyeccionMs };
}

function formasVacias(m: MedidasDibujo): boolean {
  return m.cifras.largo.valor === null;
}

/** El nombre del archivo SVG: el del vehículo sin signos raros. */
export function nombreArchivoSvg(nombre: string): string {
  return `${nombre.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'vehiculo'} - plano.svg`;
}
