// Nodo `pasos-pieza` (F23 · BL-T23-PASOS): cada operación de Modelar deja su paso. Traduce lo que se aplicó a pasos y comprueba que dan la misma forma que se veía; si no la dan, o si la operación no
// tiene paso (barrer, subdividir, la cuchilla libre), quien llama junta los pasos con la forma, avisando antes. Sin DOM.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { MallaPieza } from '../../contratos/malla';
import { pasosDePieza, type PasoPieza } from '../../contratos/pasos';
import type { PiezaColocada } from '../../contratos/vehiculo';
import type { SeleccionSubelemento } from '../../contratos/seleccion';
import { aMalla } from '../../catalogo/malla/nucleo/convertir';
import { reflejarPlanoX, type PedidoCortePlano } from '../../catalogo/malla/operaciones/plano';
import { quitarPaso } from '../../catalogo/malla/pasos';
import { listaDe, mismaForma, piezaConLista, piezaConPasoNuevo, type OperacionTocada } from '../../editor/pasos';
import { pasoDeGirar, type EstadoGirar } from '../../editor/malla/girar';
import { reflejoArista } from '../../editor/malla/poligonal';
import { pasoDeRepetir, type EstadoRepetir } from '../../editor/malla/repetir';
import type { EstadoVaciar } from '../../editor/malla/vaciar';
import { VALORES_OPERACION, aristasDeObjetivo, carasDeObjetivo, enModoPlano, type OpEnCurso } from './operaciones';

type Def = DefinicionPieza | undefined;

/** ¿La operación de la pestaña Malla se puede guardar como paso? Pura. */
export const tienePaso = (o: Pick<OpEnCurso, 'op' | 'plano'>): boolean => o.op === 'extruir' || o.op === 'hueco' || o.op === 'bisel' || o.op === 'bucle' || enModoPlano(o);

const mallaDe = (p: PiezaColocada, d: Def): MallaPieza | null => {
  if (p.malla) return p.malla;
  const r = aMalla(p, d);
  return r.ok ? r.malla : null;
};

/** La operación abierta, sobre esa malla; null si no tiene paso o no hay nada elegido. `enSi`: con su reflejo en la misma pieza, si cabe en el mismo paso. Pura. */
export function tocadaDeOp(o: OpEnCurso, m: MallaPieza, sub: SeleccionSubelemento | null, plano: PedidoCortePlano | null, enSi: boolean): OperacionTocada | null {
  const v = (k: string) => o.valores[k] ?? VALORES_OPERACION[o.op][k] ?? 0;
  const margen = v('margen') > 0 ? { margenMm: v('margen') } : {};
  if (enModoPlano(o)) return plano && { tipo: 'corte', puntoMm: plano.puntoMm, normal: plano.normal };
  if (o.op === 'extruir' || o.op === 'hueco') {
    const caras = carasDeObjetivo(o, sub);
    if (!caras.length) return null;
    return o.op === 'extruir' ? { tipo: 'extruir', caras, distanciaMm: v('largo'), ...margen } : { tipo: 'extruir', caras, distanciaMm: -v('hondo'), ...margen, ...(o.atravesar ? { atravesar: true as const } : {}) };
  }
  if (o.op !== 'bisel' && o.op !== 'bucle') return null;
  const aristas = aristasDeObjetivo(o, m, sub);
  if (!aristas[0]) return null;
  if (o.op === 'bucle') return { tipo: 'bucle', arista: aristas[0], cortes: v('cortes'), ...(v('cortes') === 1 ? { dondePct: v('donde') } : {}) };
  const reflejo = enSi ? aristas.map((a) => reflejoArista(m, a)) : [];
  return { tipo: 'bisel', aristas: reflejo.includes(null) ? aristas : [...new Set([...aristas, ...(reflejo as typeof aristas)])], anchoMm: v('ancho'), segmentos: v('tramos') };
}

/** El otro lado de un corte o un bucle con el espejo encendido, que va en otro paso. */
function reflejoDe(t: OperacionTocada, antes: MallaPieza): OperacionTocada | null {
  if (t.tipo === 'corte') {
    const r = reflejarPlanoX(t);
    return { tipo: 'corte', puntoMm: r.puntoMm, normal: r.normal };
  }
  if (t.tipo !== 'bucle') return null;
  const a = reflejoArista(antes, t.arista);
  if (a === null) return null;
  // El corte se mide desde la punta de número más bajo, que en la arista reflejada puede ser la otra.
  const punta = (id: string) => id.split('-').map(Number)[0]!;
  const p = new Map(antes.vertices.map((x) => [x.id, x.p]));
  const [u, w] = [p.get(punta(t.arista))!, p.get(punta(a))!];
  const misma = Math.abs(u[0] + w[0]) < 1 && Math.abs(u[1] - w[1]) < 1 && Math.abs(u[2] - w[2]) < 1;
  return { ...t, arista: a, ...(t.dondePct !== undefined && !misma ? { dondePct: 100 - t.dondePct } : {}) };
}

/** La pieza con el paso de la operación aplicada, o null si no da la forma que se veía (`vista`). */
export function conPasoDeOp(p: PiezaColocada, d: Def, vista: PiezaColocada, o: OpEnCurso, sub: SeleccionSubelemento | null, plano: PedidoCortePlano | null, enSi: boolean): PiezaColocada | null {
  const m = mallaDe(p, d);
  const t = m && tocadaDeOp(o, m, sub, plano, enSi);
  if (!m || !t) return null;
  const r = piezaConPasoNuevo(p, d, t);
  if (!r.ok) return null;
  // Un bucle no cambia el volumen: se cuentan también las caras.
  const igual = (q: PiezaColocada) => mismaForma(q.malla, vista.malla) && (t.tipo !== 'bucle' || q.malla!.caras.length === vista.malla!.caras.length);
  if (igual(r.pieza)) return r.pieza;
  const otro = enSi && reflejoDe(t, m);
  const r2 = otro ? piezaConPasoNuevo(r.pieza, d, otro) : null;
  return r2?.ok && igual(r2.pieza) ? r2.pieza : null;
}

const siDaIgual = (r: ReturnType<typeof piezaConLista>, vista: PiezaColocada): PiezaColocada | null => (r.ok && mismaForma(r.pieza.malla, vista.malla) ? r.pieza : null);

/** Girar: solo lo girado empieza la lista de nuevo; sumarlo o quitarlo va al final, sin el hondo que tuviera el dibujo. */
export function conPasoDeGirar(p: PiezaColocada, d: Def, vista: PiezaColocada, e: EstadoGirar): PiezaColocada | null {
  let desde: readonly PasoPieza[] = e.queda === 'sola' ? [] : listaDe(p);
  if (desde.some((x) => x.id === e.dibujo)) {
    const q = quitarPaso(desde, e.dibujo);
    if (!q.ok) return null;
    desde = q.lista;
  }
  return siDaIgual(piezaConPasoNuevo(p, d, pasoDeGirar(e), desde), vista);
}

/** Lo girado como pieza aparte: su único paso, ya en su marco. */
export function conPasoDeGiradaNueva(p: PiezaColocada, d: Def, paso: ReturnType<typeof pasoDeGirar>): PiezaColocada {
  const { malla: _m, rasgos: _r, pasos: _p, ...sola } = p;
  return siDaIgual(piezaConPasoNuevo(sola, d, paso, []), p) ?? p;
}

/** Repetir un dibujo: un paso que lo nombra, así cambiar el primero cambia todos. */
export const conPasoDeRepetir = (p: PiezaColocada, d: Def, vista: PiezaColocada, id: string, e: EstadoRepetir): PiezaColocada | null => siDaIgual(piezaConPasoNuevo(p, d, pasoDeRepetir(e, id)), vista);

/** Vaciar, desde la maciza: volver a abrir «Vaciar» cambia el paso en vez de vaciar lo hueco. */
export function conPasoDeVaciar(p: PiezaColocada, d: Def, vista: PiezaColocada, maciza: PiezaColocada, e: EstadoVaciar): PiezaColocada | null {
  const { malla: _m, rasgos: _r, pasos: _p, ...resto } = p;
  const { malla, rasgos, pasos } = maciza;
  const desde: PiezaColocada = { ...resto, ...(malla ? { malla } : {}), ...(rasgos ? { rasgos } : {}), ...(pasos ? { pasos } : {}) };
  return siDaIgual(piezaConPasoNuevo(desde, d, { tipo: 'vaciar', abiertas: e.abiertas.map((i) => e.caras[i]!.caras[0]!), espesorMm: e.espesorMm }), vista);
}

/** ¿Aplicar esto juntaría pasos que la pieza ya tiene? Pura. */
export const juntaria = (p: PiezaColocada, nueva: PiezaColocada): boolean => !!pasosDePieza(p)?.lista.length && !pasosDePieza(nueva);
