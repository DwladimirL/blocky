// Nodo `interfaz-informacion` (F7, BL-T7-CAPAS, `CapasAnalisis.md`): los textos de las capas (etiquetas sobre la escena, leyenda, forma corta y detalle).
// Puro (sin DOM): lo prueban las pruebas en Node. Toda cifra lleva unidad y dice qué la sube o la baja (RD-10); lo que no se puede calcular sale «—» con su motivo, nunca 0.
import type { Vec3 } from '../contratos/comunes';
import type { CapaAire, CapaFlujo, CapaVista, EsfuerzoPieza, TramoFlujo } from '../contratos/vistas';
import { esfuerzoConEtiqueta } from '../render/capas-tramos';

/** Espacio fino que no parte línea, entre miles y antes de la unidad. */
export const ESPACIO = ' ';

/** Un número para las capas: miles con espacio («10 000»), coma decimal, sin «−0». null o no finito: «—». */
export function numeroCapa(v: number | null | undefined, decimales = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const r = Number(v.toFixed(decimales));
  const signo = r < 0 ? '−' : '';
  const [ent, dec] = Math.abs(r).toFixed(decimales).split('.');
  const miles = ent!.length > 3 ? ent!.replace(/\B(?=(\d{3})+(?!\d))/g, ESPACIO) : ent!;
  return `${signo}${miles}${dec ? `,${dec}` : ''}`;
}

/** Decimales de un caudal: W sin decimales; L/h con uno solo si hace falta (12 → «12», 2,5 → «2,5»). */
export function decimalesCaudal(v: number, unidad: 'W' | 'L/h'): number {
  if (unidad === 'W') return 0;
  return Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1;
}

/** «95 %» de una fracción de uso (0,95). */
export function porcentajeUso(uso: number): string {
  return `${numeroCapa(uso * 100)}${ESPACIO}%`;
}

/** Nombre, subtítulo y tecla de cada capa (menú y leyenda). */
export const NOMBRE_CAPA: Record<CapaVista, { nombre: string; subtitulo: string; tecla: string }> = {
  esfuerzo: { nombre: 'Esfuerzo', subtitulo: 'Cuánto de lo que aguanta usa cada pieza', tecla: 'G' },
  aire: { nombre: 'Aire', subtitulo: 'Por dónde pasa el aire y dónde empuja', tecla: 'H' },
  flujo: { nombre: 'Flujo', subtitulo: 'Energía y combustible por cada cable', tecla: 'J' },
};

/** El aviso corto de aproximación (título en el teléfono vertical); el entero es `AVISO_APROXIMACION` del contrato. */
export const AVISO_CORTO = '≈ aproximación, no simulación';

/** «Cómo se calcula» de cada capa (D-46). `TODO(spec)`: el texto exacto de la fórmula de aire lo da `capa-calculo`. */
export const COMO_SE_CALCULA: Record<CapaVista, string> = {
  esfuerzo: 'Uso = lo que se le pide ÷ lo que aguanta, por pieza entera.',
  aire: 'Fuerza de cada aleta ≈ ½ · ρ · v² · S · C. El centro de presión es el promedio de los puntos donde empuja el aire, pesado por cuánto empuja en cada uno.',
  flujo: 'Caudal de cada cable = lo que pide su consumidor × la parte que le da la fuente.',
};

/** Qué sube o baja cada cifra de las capas. */
export const QUE_LA_MUEVE = {
  uso: 'Sube con más carga, más par pedido o más peso encima; baja con una pieza más grande o de un material más fuerte.',
  sustentacion: 'Sube con más velocidad (al cuadrado), más área de ala y más inclinación; baja al aplanar las alas.',
  arrastre: 'Sube con más velocidad (al cuadrado) y más área de frente; baja con formas más finas.',
  tunel: 'Más viento: más sustentación y más arrastre (crecen con el cuadrado de la velocidad).',
  centro: 'Se mueve hacia donde haya más ala o aleta; detrás del centro de masa, el vehículo tiende a ir recto.',
  W: 'Sube cuando el consumidor pide más; baja si la fuente no da para todos (se reparte).',
  'L/h': 'Sube con más acelerador y más cilindrada; baja al soltar el acelerador.',
} as const;

/** Etiqueta de una pieza sobre la escena: «95 %», «112 % !» (el causante), «— motivo» sin dato; vacía bajo 80 % (el % sale al tocar). */
export function etiquetaEsfuerzo(e: EsfuerzoPieza, causante: boolean): string {
  if (e.uso === null || !Number.isFinite(e.uso) || e.uso < 0) return `— ${e.motivo ?? 'sin dato'}`;
  if (!esfuerzoConEtiqueta(e.uso)) return '';
  return `${porcentajeUso(e.uso)}${causante ? ' !' : ''}`;
}

/**
 * Quién lleva la insignia «!»: los causantes del diagnóstico que la capa marca (desde 80 %); si el diagnóstico no nombra ninguno, la pieza más pasada (≥ 100 %).
 * Así la capa y el aviso del diagnóstico dicen lo mismo.
 */
export function causantesDeCapa(lista: readonly EsfuerzoPieza[], delDiagnostico: readonly string[]): Set<string> {
  const marcadas = new Set(lista.filter((e) => e.uso !== null && esfuerzoConEtiqueta(e.uso)).map((e) => e.uid));
  const r = new Set(delDiagnostico.filter((u) => marcadas.has(u)));
  if (r.size) return r;
  let peor: EsfuerzoPieza | null = null;
  for (const e of lista) if (e.uso !== null && e.uso >= 1 && (!peor || e.uso > (peor.uso ?? 0))) peor = e;
  return peor ? new Set([peor.uid]) : new Set();
}

/** Nombres para la pantalla: el de su tipo y, si hay varias del mismo, «Motor eléctrico 1», «Motor eléctrico 2» en el orden del grafo. */
export function nombresDePiezas(piezas: readonly { uid: string; tipo: string }[], nombreDeTipo: (tipo: string) => string | undefined): Map<string, string> {
  const cuenta = new Map<string, number>();
  for (const p of piezas) {
    const n = nombreDeTipo(p.tipo) ?? 'Pieza sin catálogo';
    cuenta.set(n, (cuenta.get(n) ?? 0) + 1);
  }
  const vistos = new Map<string, number>();
  const r = new Map<string, string>();
  for (const p of piezas) {
    const n = nombreDeTipo(p.tipo) ?? 'Pieza sin catálogo';
    const i = (vistos.get(n) ?? 0) + 1;
    vistos.set(n, i);
    r.set(p.uid, (cuenta.get(n) ?? 0) > 1 ? `${n} ${i}` : n);
  }
  return r;
}

/** Resumen de esfuerzo de la leyenda: las piezas al límite (desde 80 %, de más a menos) y cuántas no tienen dato; o, si ninguna tiene, el «—» con su motivo. */
export function resumenEsfuerzo(
  lista: readonly EsfuerzoPieza[],
  nombres: ReadonlyMap<string, string>,
  causantes: ReadonlySet<string>,
): { partes: string[]; sinDato: number; sinCarga: number; ningunaCalculable: string | null } {
  const conDato = lista.filter((e) => e.uso !== null && Number.isFinite(e.uso) && e.uso >= 0);
  const sinDato = lista.length - conDato.length;
  // Decisión 1c de F7 (BL-F7-VIVO): una pieza con capacidad y sin carga va azul 0 % y la leyenda la cuenta aparte; el gris es solo «sin dato».
  const sinCarga = conDato.filter((e) => esSinCarga(e.uso)).length;
  if (lista.length > 0 && conDato.length === 0) {
    const motivo = lista.find((e) => e.motivo)?.motivo ?? 'ninguna pieza tiene capacidad que medir';
    return { partes: [], sinDato, sinCarga, ningunaCalculable: `— Ninguna pieza con uso calculable: ${motivo}` };
  }
  const partes = conDato
    .filter((e) => esfuerzoConEtiqueta(e.uso))
    .sort((a, b) => (b.uso ?? 0) - (a.uso ?? 0))
    .map((e) => `${nombres.get(e.uid) ?? e.uid} ${etiquetaEsfuerzo(e, causantes.has(e.uid))}`);
  if (lista.length === 0) return { partes, sinDato, sinCarga, ningunaCalculable: '— Ninguna pieza con uso calculable: no hay piezas' };
  return { partes, sinDato, sinCarga, ningunaCalculable: null };
}

/** Una pieza con capacidad que no carga: su uso redondea a 0 %. */
export function esSinCarga(uso: number | null): boolean {
  return uso !== null && Number.isFinite(uso) && uso >= 0 && uso < 0.005;
}

/** «1 pieza sin carga», «4 piezas sin carga». */
export function textoSinCarga(n: number): string {
  return `${n}${ESPACIO}${n === 1 ? 'pieza' : 'piezas'} sin carga`;
}

/** La línea de la leyenda de esfuerzo: lo que pasa del 80 %, o «Todas bajo 80 %» si alguna carga; después las piezas sin carga y las sin dato. */
export function lineaResumenEsfuerzo(r: { partes: string[]; sinDato: number; sinCarga: number }, conDato: number): string {
  const cargan = conDato - r.sinCarga;
  const cabeza = r.partes.length ? r.partes : cargan > 0 ? ['Todas bajo 80 %'] : [];
  return [...cabeza, ...(r.sinCarga ? [textoSinCarga(r.sinCarga)] : []), ...(r.sinDato ? [`${r.sinDato} sin dato`] : [])].join(' · ') || 'Todas bajo 80 %';
}

/** El motivo de «sin centro de presión», según dónde se mira (taller con túnel o prueba). */
export function motivoSinAire(capa: CapaAire, origen: 'taller' | 'prueba', kmh: number): string {
  if (origen === 'taller' && !(kmh > 0)) return 'Sin viento: sube la velocidad del túnel.';
  if (origen === 'prueba' && !(kmh >= 0.5)) return 'Quieto: el aire se ve al moverte.';
  return capa.motivo ?? 'Sin piezas que den fuerza de aire.';
}

/** «0,30 m detrás del centro de masa» (Z adelante: un centro de presión con Z menor queda detrás). */
export function centroRespectoDeMasa(cp: Vec3, cm: Vec3): string {
  const dz = cp[2] - cm[2];
  if (Math.abs(dz) < 0.005) return 'sobre el centro de masa';
  return `${numeroCapa(Math.abs(dz), 2)}${ESPACIO}m ${dz < 0 ? 'detrás del' : 'delante del'} centro de masa`;
}

/** Lo que da cada fuente (la suma de sus tramos): «Batería da 10 000 W». Fuentes en el orden en que aparecen. */
export function salidasDeFuentes(capa: CapaFlujo, nombres: ReadonlyMap<string, string>): { uid: string; texto: string; caudal: number; unidad: TramoFlujo['unidad'] }[] {
  const orden: string[] = [];
  const suma = new Map<string, { caudal: number; unidad: TramoFlujo['unidad'] }>();
  for (const t of capa.tramos) {
    if (!suma.has(t.desde)) {
      orden.push(t.desde);
      suma.set(t.desde, { caudal: 0, unidad: t.unidad });
    }
    suma.get(t.desde)!.caudal += Number.isFinite(t.caudal) ? t.caudal : 0;
  }
  return orden.map((uid) => {
    const s = suma.get(uid)!;
    return { uid, texto: `${nombres.get(uid) ?? uid} da ${numeroCapa(s.caudal, decimalesCaudal(s.caudal, s.unidad))}${ESPACIO}${s.unidad}`, caudal: s.caudal, unidad: s.unidad };
  });
}

/** Cifra de un tramo: «5 000 W», «12 L/h» o «Quieto · motivo». */
export function etiquetaTramo(t: TramoFlujo): string {
  // Sobre la escena va la primera frase del motivo («Quieto · la batería está vacía (0 Wh)»); el entero, en la leyenda y en el detalle.
  if (!(t.caudal > 0)) return `Quieto · ${minuscula((t.motivo ?? 'sin dato').split(/[:.](?:\s|$)/)[0]!.trim())}`;
  return `${numeroCapa(t.caudal, decimalesCaudal(t.caudal, t.unidad))}${ESPACIO}${t.unidad}`;
}

/** Los consumidores quietos, juntos por motivo: «— Motor 1 y Motor 2 quietos: la batería está vacía (0 Wh).» */
export function quietosDeFlujo(capa: CapaFlujo, nombres: ReadonlyMap<string, string>): string[] {
  const porMotivo = new Map<string, string[]>();
  for (const t of capa.tramos) {
    if (t.caudal > 0) continue;
    const m = t.motivo ?? 'sin dato';
    const l = porMotivo.get(m) ?? [];
    l.push(nombres.get(t.hasta) ?? t.hasta);
    porMotivo.set(m, l);
  }
  return [...porMotivo].map(([m, l]) => `— ${lista(l)} ${l.length > 1 ? 'quietos' : 'quieto'}: ${minuscula(m)}`);
}

/** La forma corta de cada capa (una línea): «95 % · 112 % !», «Sust. 118 N · Arr. 69 N», «10 000 W · 12 L/h». */
export function formaCorta(
  capa: CapaVista,
  datos: { esfuerzo?: readonly EsfuerzoPieza[] | null; aire?: CapaAire | null; flujo?: CapaFlujo | null },
  causantes: ReadonlySet<string> = new Set(),
): string {
  if (capa === 'esfuerzo') {
    const l = datos.esfuerzo;
    if (!l) return '—';
    const al = l.filter((e) => e.uso !== null && esfuerzoConEtiqueta(e.uso)).sort((a, b) => (b.uso ?? 0) - (a.uso ?? 0));
    const sinCarga = l.filter((e) => esSinCarga(e.uso)).length;
    const cola = sinCarga ? ` · ${sinCarga}${ESPACIO}sin carga` : '';
    if (!al.length) {
      if (!l.some((e) => e.uso !== null)) return '— sin dato';
      return l.some((e) => e.uso !== null && !esSinCarga(e.uso)) ? `todo bajo 80 %${cola}` : textoSinCarga(sinCarga);
    }
    return al.map((e) => etiquetaEsfuerzo(e, causantes.has(e.uid))).join(' · ') + cola;
  }
  if (capa === 'aire') {
    const a = datos.aire;
    if (!a || (a.centroPresion === null && !(a.arrastreN > 0))) return `Sust. —${ESPACIO}N · Arr. —${ESPACIO}N`;
    return `Sust. ${numeroCapa(a.sustentacionN)}${ESPACIO}N · Arr. ${numeroCapa(a.arrastreN)}${ESPACIO}N`;
  }
  const f = datos.flujo;
  if (!f || f.tramos.length === 0) return '—';
  const total = { W: 0, 'L/h': 0 };
  const hay = { W: false, 'L/h': false };
  for (const t of f.tramos) {
    hay[t.unidad] = true;
    total[t.unidad] += t.caudal > 0 ? t.caudal : 0;
  }
  const partes: string[] = [];
  if (hay.W) partes.push(`${numeroCapa(total.W)}${ESPACIO}W`);
  if (hay['L/h']) partes.push(`${numeroCapa(total['L/h'], decimalesCaudal(total['L/h'], 'L/h'))}${ESPACIO}L/h`);
  return partes.join(' · ');
}

function minuscula(t: string): string {
  return t.length ? t[0]!.toLowerCase() + t.slice(1) : t;
}

function lista(l: string[]): string {
  if (l.length <= 1) return l.join('');
  return `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`;
}
