// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-PASOS, `DibujoConMedidas.md`): las medidas de un dibujo, tocando. Tocar una cosa ofrece su medida; tocar dos, lo que las relaciona. Una medida nace con lo
// que ya mide, así que ponerla no mueve nada. Sin DOM: el controlador de «Dibujar» le da el dibujo de la cara y guarda lo que resulta; el cálculo es de `src/catalogo/malla/cotas/`.
import { acomodar, cambiarMedida, cotasDe, estadoDeDibujo, jalar, llevaValor, medidaDe, ponerCota, problemaDeCota, proponer, quitarCota, type CaraConContorno, type FallaCota } from '../../catalogo/malla/cotas';
import { contornosDeRasgo, puntoDeCara, puntoEnCara } from '../../catalogo/malla/rasgos';
import { cotasAlDia, nombreDeRasgo, type Cota, type ParteDibujo, type PlanoCara, type PuntoCara, type Rasgo, type TipoCota } from '../../contratos/rasgos';
import type { Px } from './asas';
import { contornoEnPlano, seSaleDeCara } from './cara';
import type { DibujoVivo } from './controlador';

/** Lo que cuelga de una cara: sus dibujos, con hondo o sin él, y la cara como estaba antes de ellos. Las coordenadas de aquí van en `plano`. */
export interface DibujoDeCara {
  plano: PlanoCara;
  cara?: CaraConContorno;
  rasgos: DibujoVivo[];
  /** Todos los de la pieza, para nombrarlos como en el resto de la pantalla. */
  todos: readonly Rasgo[];
}

type SinId = Omit<Cota, 'id'>;

/** Un botón de los que salen al tocar. */
export interface Oferta {
  id: 'medida' | 'diametro' | 'centrado' | 'distancia' | 'igual' | 'alineado' | 'espejo';
  texto: string;
  cotas: SinId[];
}

export interface FilaMedida {
  id: string;
  tipo: TipoCota;
  /** «Círculo 1 al borde izquierdo». */
  nombre: string;
  /** Lo que mide como se lee (un círculo, su diámetro), o null si es una relación. */
  valor: number | null;
  unidad: 'mm' | '°' | '';
  signo: string;
  soloLee: boolean;
}

export interface AvisoMedida {
  motivo: 'no-cumple' | 'solo-lee' | 'fijo' | 'encima';
  texto: string;
}

export interface EstadoMedidas {
  elegidos: { parte: ParteDibujo; nombre: string }[];
  ofertas: Oferta[];
  /** Qué decir si no hay ninguna que ofrecer. */
  sinOferta: string | null;
  /** Por qué falta uno de los que se esperan («Iguales»), o null. */
  nota: string | null;
  filas: FilaMedida[];
  /** La medida que se está cambiando. */
  cota: string | null;
  libres: number;
  sueltas: ParteDibujo[];
  aviso: AvisoMedida | null;
}

/** Cuánto suman − y ＋ (mm). */
export const PASO_MEDIDA_MM = 5;
export const TEXTO_SOLO_LEE = 'Ya sale de las otras medidas: queda solo para leer.';
export const TEXTO_SIN_RELACION = 'Con esas dos no hay relación. Toca un círculo.';
const QUEDO = 'Quedó como estaba.';

const SIGNO: Record<TipoCota, string> = { largo: '↔', radio: 'Ø', distancia: '↔', angulo: '∠', centrado: '⌖', igual: '=', alineado: '—', tangente: '○', espejo: '⋈' };

// — Dónde está cada cosa —

const enOtro = (de: PlanoCara, a: PlanoCara, q: PuntoCara): PuntoCara => (de === a ? q : puntoEnCara(a, puntoDeCara(de, q)).uv);
export const mismaParte = (a: ParteDibujo, b: ParteDibujo): boolean =>
  a.rasgo === b.rasgo && a.parte === b.parte && (a.rasgo === undefined ? Math.hypot(...[0, 1].map((k) => (a.enMm?.[k] ?? 0) - (b.enMm?.[k] ?? 0))) < 0.5 : (a.indice ?? 0) === (b.indice ?? 0));

const cajaDe = (d: Pick<DibujoVivo, 'forma'>): [number, number] | null => {
  const f = d.forma;
  if (f.tipo === 'ranura') return [f.largoMm / 2, f.anchoMm / 2];
  return f.tipo === 'rectangulo' || f.tipo === 'esquinaRedonda' ? [f.anchoMm / 2, f.altoMm / 2] : null;
};
const medio = (a: PuntoCara, b: PuntoCara): PuntoCara => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** El borde de la cara, en los ejes del dibujo. */
const bordeDe = (d: DibujoDeCara): PuntoCara[] => (d.cara?.contornoMm[0] ?? []).map((q) => enOtro(d.cara!.plano, d.plano, q));

/** Un lado de una forma con caja, o de la cara: sus dos puntas en los ejes del dibujo. */
function ladoDe(d: DibujoDeCara, p: ParteDibujo, guarda?: DibujoVivo): [PuntoCara, PuntoCara] | null {
  if (p.rasgo === undefined) {
    const borde = bordeDe(d);
    const en = p.enMm && enOtro(guarda?.plano ?? d.plano, d.plano, p.enMm);
    if (!en || borde.length < 3) return null;
    const lados = borde.map((a, i): [PuntoCara, PuntoCara] => [a, borde[(i + 1) % borde.length]!]);
    const lejos = (l: [PuntoCara, PuntoCara]) => Math.hypot(...([0, 1].map((k) => medio(...l)[k]! - en[k]!) as PuntoCara));
    return lados.reduce((m, l) => (lejos(l) < lejos(m) ? l : m));
  }
  const r = d.rasgos.find((x) => x.id === p.rasgo);
  const caja = r && cajaDe(r);
  if (!r || !caja) return null;
  const g = (r.giroGrados * Math.PI) / 180;
  const e = (k: number): PuntoCara => {
    const [a, b] = [k === 1 || k === 2 ? caja[0] : -caja[0], k >= 2 ? caja[1] : -caja[1]];
    return enOtro(r.plano, d.plano, [r.centroMm[0] + a * Math.cos(g) - b * Math.sin(g), r.centroMm[1] + a * Math.sin(g) + b * Math.cos(g)]);
  };
  const i = p.indice ?? 0;
  return [e(i), e((i + 1) % 4)];
}

function puntoDe(d: DibujoDeCara, p: ParteDibujo): PuntoCara {
  const r = d.rasgos.find((x) => x.id === p.rasgo);
  if (r) return enOtro(r.plano, d.plano, r.centroMm);
  const b = bordeDe(d);
  const c = (i: 0 | 1) => (Math.min(...b.map((q) => q[i])) + Math.max(...b.map((q) => q[i]))) / 2;
  return b.length ? [c(0), c(1)] : [0, 0];
}

// — Cómo se llama cada cosa —

/** «izquierdo», «de arriba»: hacia dónde queda un lado desde el centro de lo suyo. */
function rumboDe([a, b]: [PuntoCara, PuntoCara], centro: PuntoCara): 'izquierdo' | 'derecho' | 'de arriba' | 'de abajo' {
  const m = medio(a, b);
  const [x, y] = [m[0] - centro[0], m[1] - centro[1]];
  return Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'izquierdo' : 'derecho') : y < 0 ? 'de abajo' : 'de arriba';
}
export function nombreDeParte(d: DibujoDeCara, p: ParteDibujo, guarda?: DibujoVivo): string {
  const suyo = p.rasgo === undefined ? null : nombreDeRasgo(d.todos, p.rasgo);
  if (p.parte !== 'lado') return suyo ?? 'centro de la cara';
  const l = ladoDe(d, p, guarda);
  const rumbo = l ? ` ${rumboDe(l, puntoDe(d, suyo === null ? { parte: 'centro' } : { rasgo: p.rasgo, parte: 'centro' }))}` : '';
  return suyo === null ? `borde${rumbo}` : `lado${rumbo} de ${suyo}`;
}

const esCirculo = (d: DibujoDeCara, p: ParteDibujo) => d.rasgos.find((r) => r.id === p.rasgo)?.forma.tipo === 'circulo';

function nombreDeCota(d: DibujoDeCara, c: Cota, guarda: DibujoVivo): string {
  const n = (p: ParteDibujo) => nombreDeParte(d, p, guarda);
  const suyo = nombreDeRasgo(d.todos, guarda.id);
  switch (c.tipo) {
    case 'radio':
      return esCirculo(d, c.a) ? `Diámetro de ${suyo}` : `Redondeado de ${suyo}`;
    case 'largo':
      return cajaDe(guarda) ? `${(c.a.indice ?? 0) % 2 ? 'Alto' : 'Ancho'} de ${suyo}` : `Largo de ${suyo}`;
    case 'distancia':
      return c.b?.rasgo === undefined && c.b?.parte === 'lado' ? `${n(c.a)} al ${n(c.b)}` : `${n(c.a)} a ${n(c.b!)}`;
    case 'centrado':
      return c.b?.rasgo === undefined && c.b?.parte === 'centro' ? `${n(c.a)} centrado` : `${n(c.a)} centrado en ${n(c.b!)}`;
    case 'igual':
      return `Iguales: ${n(c.a)} y ${n(c.b!)}`;
    case 'alineado':
      return `Alineados: ${n(c.a)} y ${n(c.b!)}`;
    case 'espejo':
      return `En espejo: ${n(c.a)} y ${n(c.b!)}`;
    case 'angulo':
      return `Ángulo entre ${n(c.a)} y ${n(c.b!)}`;
    case 'tangente':
      return `Se tocan: ${n(c.a)} y ${n(c.b!)}`;
  }
}

/** Lo guardado es el radio; un círculo se lee por su diámetro. */
const comoSeLee = (d: DibujoDeCara, c: Cota): number => redondo((c.valor ?? 0) * (c.tipo === 'radio' && esCirculo(d, c.a) ? 2 : 1));
const comoSeGuarda = (d: DibujoDeCara, c: Cota, v: number): number => v / (c.tipo === 'radio' && esCirculo(d, c.a) ? 2 : 1);
const redondo = (x: number) => Math.round(x * 10) / 10;

/** Las medidas de un dibujo, en su orden, para la lista del panel. Pura. */
export function filasDeMedidas(d: DibujoDeCara): FilaMedida[] {
  return d.rasgos.flatMap((r) =>
    (r.cotas ?? []).map((c) => {
      const valor = llevaValor(c.tipo) ? comoSeLee(d, c) : null;
      return { id: c.id, tipo: c.tipo, nombre: nombreDeCota(d, c, r), valor, unidad: valor === null ? '' : c.tipo === 'angulo' ? '°' : 'mm', signo: SIGNO[c.tipo], soloLee: c.soloLee === true } as FilaMedida;
    }),
  );
}

// — Lo que se ofrece —

/** Una parte como la nombra una cota que guarda `guarda`: los bordes de la cara van en el plano de ese dibujo. */
function paraGuardar(d: DibujoDeCara, p: ParteDibujo, guarda: string | undefined): ParteDibujo {
  const r = d.rasgos.find((x) => x.id === guarda);
  return p.rasgo !== undefined || !p.enMm || !r ? p : { ...p, enMm: enOtro(d.plano, r.plano, p.enMm) };
}

/** Una medida que se puede leer entre esas partes, aunque ya salga de las otras; null si no hay o si ya está puesta. */
function conNumero(d: DibujoDeCara, c: SinId): SinId | null {
  const valor = medidaDe(d, c);
  if (valor === null || valor <= 0 || problemaDeCota({ ...c, valor, id: '?' }, d)) return null;
  const iguales = (x: Cota) => x.tipo === c.tipo && ((mismaParte(x.a, c.a) && (!c.b || mismaParte(x.b!, c.b))) || (!!c.b && !!x.b && mismaParte(x.a, c.b) && mismaParte(x.b, c.a)));
  return cotasDe(d.rasgos).some(iguales) ? null : { ...c, valor };
}

/** Lo que se puede poner en lo tocado, en el orden del diseño. Pura. */
export function ofertasDe(d: DibujoDeCara, tocadas: readonly ParteDibujo[]): Oferta[] {
  const guarda = tocadas.find((p) => p.rasgo !== undefined)?.rasgo;
  if (guarda === undefined) return [];
  const [a, b] = tocadas.map((p) => paraGuardar(d, p, guarda)) as [ParteDibujo, ParteDibujo?];
  const medida = (id: Oferta['id'], texto: string, c: SinId): Oferta[] => {
    const x = conNumero(d, c);
    return x ? [{ id, texto, cotas: [x] }] : [];
  };
  const todas = proponer(d, a, b);
  /** La que menos mueve de su clase. Una ya puesta en un eje no se ofrece en el otro: quedaría una forma encima de la otra. */
  const relacion = (tipo: TipoCota, id: Oferta['id'], texto: string): Oferta[] => {
    const ya = !!b && cotasDe(d.rasgos).some((c) => c.tipo === tipo && c.b && [c.a, c.b].every((x) => mismaParte(x, a) || mismaParte(x, b)));
    const mejor = ya ? undefined : todas.filter((p) => p.tipo === tipo).sort((x, y) => x.faltaMm - y.faltaMm)[0];
    return mejor ? [{ id, texto, cotas: mejor.cotas }] : [];
  };
  if (!b) {
    if (a.parte === 'lado') return medida('medida', 'Poner medida', { tipo: 'largo', a });
    return [...(esCirculo(d, a) ? medida('diametro', 'Medida Ø', { tipo: 'radio', a: { rasgo: a.rasgo, parte: 'borde' } }) : []), ...relacion('centrado', 'centrado', 'Centrado')];
  }
  const lados = [a, b].filter((p) => p.parte === 'lado').length;
  const [x, y] = a.rasgo === undefined ? [b, a] : [a, b];
  // Entre dos lados, solo si van a la par: si no, la distancia los giraría.
  const distancia = lados < 2 || todas.some((p) => p.tipo === 'distancia') ? medida('distancia', 'Distancia', { tipo: 'distancia', a: x, b: y }) : [];
  if (lados === 1) return distancia;
  return [...distancia, ...relacion('igual', 'igual', 'Iguales'), ...(lados ? [] : [...relacion('alineado', 'alineado', 'Alineados'), ...relacion('espejo', 'espejo', 'En espejo')])];
}

/** Entre dos círculos que ya tienen cada uno su Ø, «Iguales» no sale: se dice por qué. Pura. */
export function notaDeOfertas(d: DibujoDeCara, tocadas: readonly ParteDibujo[], ofertas: readonly Oferta[]): string | null {
  if (tocadas.length < 2 || ofertas.some((o) => o.id === 'igual') || !tocadas.every((p) => p.rasgo !== undefined && esCirculo(d, p))) return null;
  const conSuyo = tocadas.every((p) => cotasDe(d.rasgos).some((c) => c.tipo === 'radio' && c.a.rasgo === p.rasgo));
  return conSuyo ? '«Iguales» no sale: los dos ya tienen su Ø. Quita uno para igualarlos.' : null;
}

/** El primer dibujo que tiene su centro donde el de `id`, si hay. Pura. */
function encimaDe(rasgos: readonly DibujoVivo[], id: string): DibujoVivo | undefined {
  const r = rasgos.find((x) => x.id === id);
  return r && rasgos.find((x) => x.id !== id && Math.hypot(x.centroMm[0] - r.centroMm[0], x.centroMm[1] - r.centroMm[1]) < 1);
}

// — Cambiar —

export type ConCotas = { ok: true; rasgos: DibujoVivo[]; aviso?: AvisoMedida } | { ok: false; aviso: AvisoMedida };

const noCumple = (texto: string): ConCotas => ({ ok: false, aviso: { motivo: 'no-cumple', texto: `${texto} ${QUEDO}` } });
const mm = (v: number) => String(redondo(v)).replace('.', ',');

function porque(d: DibujoDeCara, f: FallaCota): string {
  const con = f.con.map((id) => filasDeMedidas(d).find((x) => x.id === id)?.nombre).find((x) => x);
  if (f.clase === 'choca') return con ? `choca con «${con}».` : 'no cumple con las medidas que ya hay.';
  return f.clase === 'sin-medida' ? 'una forma se quedaría sin tamaño.' : `${f.motivo}.`;
}

/** El dibujo cumpliendo sus medidas, si la cara cambió por otro camino. */
function alDia(d: DibujoDeCara): DibujoDeCara {
  const r = acomodar(d);
  return r.ok ? { ...d, rasgos: r.rasgos } : d;
}

function idDeCota(d: DibujoDeCara): string {
  const usados = new Set([...cotasDe(d.todos), ...cotasDe(d.rasgos)].map((c) => c.id));
  let n = 1;
  while (usados.has(`m${n}`)) n++;
  return `m${n}`;
}

/** Pone lo ofrecido. `cota`: la medida que quedó puesta, para cambiarla enseguida. Pura. */
export function ponerOferta(de: DibujoDeCara, o: Oferta): ConCotas & { cota?: string } {
  let d = alDia(de);
  let aviso: AvisoMedida | undefined;
  let cota: string | undefined;
  for (const c of o.cotas) {
    const id = idDeCota(d);
    const r = ponerCota(d, { ...c, id });
    if (!r.ok) return noCumple(`«${o.texto}» no se puede: ${porque(d, r)}`);
    d = { ...d, rasgos: r.rasgos };
    if (llevaValor(c.tipo)) {
      cota = id;
      if (r.repite) aviso = { motivo: 'solo-lee', texto: TEXTO_SOLO_LEE };
    }
  }
  return { ok: true, rasgos: d.rasgos, ...(aviso ? { aviso } : {}), ...(cota ? { cota } : {}) };
}

/** Cambia una medida puesta, en lo que se lee. Pura. */
export function cambiarValor(de: DibujoDeCara, id: string, leido: number): ConCotas {
  const d = alDia(de);
  const c = cotasDe(d.rasgos).find((x) => x.id === id);
  if (!c) return noCumple('Esa medida ya no está.');
  if (c.soloLee) return { ok: false, aviso: { motivo: 'solo-lee', texto: 'Sale de las otras medidas. Quita una para poder cambiarla.' } };
  const u = c.tipo === 'angulo' ? '°' : ' mm';
  if (!Number.isFinite(leido) || leido <= 0) return noCumple('La medida va en números, mayor que 0.');
  const r = cambiarMedida(d, id, comoSeGuarda(d, c, leido));
  return r.ok ? { ok: true, rasgos: r.rasgos } : noCumple(`Con ${mm(leido)}${u} no se puede: ${porque(d, r)}`);
}

/** Sin esa medida. Una que solo se leía puede haber quedado libre: entonces ya es una medida como las demás. Pura. */
export function sinMedida(d: DibujoDeCara, id: string): DibujoVivo[] {
  let rasgos = quitarCota(d.rasgos, id);
  for (const c of cotasDe(rasgos).filter((x) => x.soloLee)) {
    const { soloLee: _s, ...suelta } = c;
    const r = ponerCota({ ...d, rasgos: quitarCota(rasgos, c.id) }, suelta);
    if (r.ok && !r.repite) rasgos = r.rasgos;
  }
  return rasgos;
}

/** El primer dibujo que con esas formas se saldría de la cara, y antes no. Pura. */
export function seSale(d: DibujoDeCara, rasgos: readonly DibujoVivo[]): string | null {
  const { cara } = d;
  if (!cara) return null;
  const fuera = (r: DibujoVivo) => seSaleDeCara(contornoEnPlano(cara as Parameters<typeof contornoEnPlano>[0], r.plano), contornosDeRasgo(r));
  const malo = rasgos.find((r) => {
    const antes = d.rasgos.find((x) => x.id === r.id);
    return antes && !igualForma(antes, r) && fuera(r) && !fuera(antes);
  });
  return malo ? nombreDeRasgo(d.todos, malo.id) : null;
}

const FIJO: ConCotas = { ok: false, aviso: { motivo: 'fijo', texto: `Sus medidas ya lo fijan. Cambia o quita una para moverlo. ${QUEDO}` } };
const igualForma = (a: DibujoVivo, b: DibujoVivo) =>
  Math.hypot(a.centroMm[0] - b.centroMm[0], a.centroMm[1] - b.centroMm[1]) < 0.01 && Math.abs(a.giroGrados - b.giroGrados) < 0.01 && JSON.stringify(redondeada(a)) === JSON.stringify(redondeada(b));
const redondeada = (d: DibujoVivo) => JSON.parse(JSON.stringify(d.forma), (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)) as unknown;

/** Un dibujo cambiado por su asa, sus campos o las flechas, y los demás como quedan para seguir cumpliendo. Sin medidas en la cara, solo cambia él. Pura. */
export function cambiarConCotas(de: DibujoDeCara, despues: DibujoVivo, mover: boolean): ConCotas {
  const pon = (d: DibujoDeCara) => d.rasgos.map((r) => (r.id === despues.id ? { ...despues, ...(r.cotas ? { cotas: r.cotas } : {}) } : r));
  if (!cotasDe(de.rasgos).length) return { ok: true, rasgos: pon(de) };
  const d = alDia(de);
  const antes = d.rasgos.find((r) => r.id === despues.id);
  if (!antes) return FIJO;
  let rasgos: DibujoVivo[];
  if (mover) rasgos = jalar(d, { parte: { rasgo: despues.id, parte: 'centro' }, hastaMm: despues.centroMm }).rasgos;
  else {
    const r = acomodar({ ...d, rasgos: pon(d) }, [despues.id]);
    if (!r.ok) return FIJO;
    rasgos = r.rasgos;
  }
  const ahora = rasgos.find((r) => r.id === despues.id)!;
  return igualForma(ahora, antes) && !igualForma(despues, antes) ? FIJO : { ok: true, rasgos };
}

/** Un cuadro de un arrastre: `asa` lleva la parte que tiene el dedo hasta `hasta` (en el plano de su dibujo). Pura. */
export function jalarConCotas(d: DibujoDeCara, id: string, asa: 'mover' | 'ancho' | 'alto', hasta: PuntoCara): DibujoVivo[] {
  const r = d.rasgos.find((x) => x.id === id)!;
  const parte: Omit<ParteDibujo, 'rasgo'> = asa === 'mover' ? { parte: 'centro' } : cajaDe(r) ? { parte: 'lado', indice: asa === 'ancho' ? 1 : 2 } : { parte: 'borde' };
  return jalar(d, { parte: { ...parte, rasgo: id }, hastaMm: hasta }).rasgos;
}
/** ¿Se jala ese tamaño con las medidas puestas? Un trazo, un contorno o un sello cambia de tamaño como siempre. */
export const seJala = (d: DibujoVivo) => d.forma.tipo === 'circulo' || cajaDe(d) !== null;

/** La medida que ya fija el ancho o el alto de un dibujo: escribirlo en la hoja la cambia. Pura. */
export function cotaDeTamano(r: DibujoVivo, eje: 'ancho' | 'alto'): Cota | null {
  return (
    r.cotas?.find((c) => !c.soloLee && (c.tipo === 'radio' ? eje === 'ancho' && r.forma.tipo === 'circulo' : c.tipo === 'largo' && cajaDe(r) !== null && (c.a.indice ?? 0) % 2 === (eje === 'ancho' ? 0 : 1))) ?? null
  );
}

/**
 * Cada medida, guardada donde pueda: una que nombra un contorno que todavía no tiene hondo la lleva él, porque un dibujo hecho no puede nombrar algo que no está en la pieza. Pura.
 */
export function repartirCotas(rasgos: readonly DibujoVivo[]): DibujoVivo[] {
  const pendiente = new Set(rasgos.filter((r) => r.hondoMm === 0).map((r) => r.id));
  const mudadas: Cota[] = [];
  const out = rasgos.map((r): DibujoVivo => {
    if (pendiente.has(r.id) || !r.cotas?.some((c) => c.b?.rasgo !== undefined && pendiente.has(c.b.rasgo))) return r;
    const quedan = r.cotas.filter((c) => {
      const muda = c.b?.rasgo !== undefined && pendiente.has(c.b.rasgo);
      if (muda) mudadas.push({ ...c, a: c.b!, b: c.a });
      return !muda;
    });
    const { cotas: _c, ...resto } = r;
    return quedan.length ? { ...resto, cotas: quedan } : resto;
  });
  return mudadas.length ? out.map((r) => (mudadas.some((c) => c.a.rasgo === r.id) ? { ...r, cotas: [...(r.cotas ?? []), ...mudadas.filter((c) => c.a.rasgo === r.id)] } : r)) : out;
}

/** Los dibujos juntos sin las medidas que nombran algo que ya no está. Pura. */
export const juntarDibujos = (rasgos: readonly DibujoVivo[]): DibujoVivo[] => [...cotasAlDia(rasgos)] as DibujoVivo[];

// — Lo que se pinta encima de la escena —

export interface TrazoMedible {
  clave: string;
  parte: ParteDibujo;
  nombre: string;
  puntos: PuntoCara[];
  cerrado: boolean;
  suelta: boolean;
  /** 1 o 2 si está tocada. */
  tocada: number;
  deCara: boolean;
}
export interface MarcaMedida {
  id: string;
  texto: string;
  soloLee: boolean;
  lineas: [PuntoCara, PuntoCara][];
  en: PuntoCara;
  /** Hacia dónde se aparta su placa, en px, para no tapar lo que mide. */
  aparta: number;
  hacia: PuntoCara;
}
export interface SenalMedida {
  id: string;
  signo: string;
  en: PuntoCara;
}

/** Los trazos, las placas y las señales, en los ejes del dibujo. Pura. */
export function pintadas(d: DibujoDeCara, e: Pick<EstadoMedidas, 'elegidos' | 'sueltas'>): { trazos: TrazoMedible[]; marcas: MarcaMedida[]; senales: SenalMedida[] } {
  const tocada = (p: ParteDibujo) => e.elegidos.findIndex((x) => mismaParte(x.parte, p)) + 1;
  const trazos: TrazoMedible[] = [];
  const poner = (parte: ParteDibujo, puntos: PuntoCara[], cerrado: boolean, suelta: boolean) =>
    trazos.push({ clave: JSON.stringify(parte), parte, nombre: nombreDeParte(d, parte), puntos, cerrado, suelta, tocada: tocada(parte), deCara: parte.rasgo === undefined });
  for (const l of ladosDeCara(d)) poner(l.parte, l.puntas, false, false);
  for (const r of d.rasgos) {
    const suya = (parte: string, i?: number) => e.sueltas.some((s) => s.rasgo === r.id && s.parte === parte && (i === undefined || (s.indice ?? 0) === i));
    const centro: ParteDibujo = { rasgo: r.id, parte: 'centro' };
    if (r.forma.tipo === 'rectangulo') {
      for (let indice = 0; indice < 4; indice++) {
        const parte: ParteDibujo = { rasgo: r.id, parte: 'lado', indice };
        poner(parte, ladoDe(d, parte)!, false, suya('lado', indice));
      }
      if (tocada(centro)) poner(centro, contornosDeRasgo(r)[0]!.map((q) => enOtro(r.plano, d.plano, q)), true, suya('centro'));
    } else {
      for (const v of contornosDeRasgo(r)) poner(centro, v.map((q) => enOtro(r.plano, d.plano, q)), true, e.sueltas.some((s) => s.rasgo === r.id));
      if (cajaDe(r)) for (let indice = 0; indice < 4; indice++) if (tocada({ rasgo: r.id, parte: 'lado', indice })) poner({ rasgo: r.id, parte: 'lado', indice }, ladoDe(d, { rasgo: r.id, parte: 'lado', indice })!, false, suya('lado', indice));
    }
  }
  const marcas: MarcaMedida[] = [];
  const senales: SenalMedida[] = [];
  for (const r of d.rasgos)
    for (const c of r.cotas ?? []) {
      if (!llevaValor(c.tipo)) {
        const donde = [c.a, ...(c.b && c.b.rasgo !== undefined ? [c.b] : [])];
        for (const p of donde) {
          const l = p.parte === 'lado' ? ladoDe(d, p, r) : null;
          senales.push({ id: c.id, signo: SIGNO[c.tipo], en: l ? medio(...l) : arribaDe(d, p.rasgo!) });
        }
        continue;
      }
      const v = mm(comoSeLee(d, c));
      const cifra = c.tipo === 'radio' ? `Ø ${v}` : c.tipo === 'angulo' ? `${v}°` : v;
      const base = { id: c.id, texto: c.soloLee ? `(${cifra})` : cifra, soloLee: c.soloLee === true };
      if (c.tipo === 'radio') {
        const centro = puntoDe(d, { rasgo: r.id, parte: 'centro' });
        const radio = c.valor!;
        const q: PuntoCara = [centro[0] - radio * Math.SQRT1_2, centro[1] + radio * Math.SQRT1_2];
        marcas.push({ ...base, lineas: [[q, [2 * centro[0] - q[0], 2 * centro[1] - q[1]]]], en: q, aparta: 34, hacia: [-Math.SQRT1_2, Math.SQRT1_2] });
        continue;
      }
      const [la, lb] = [c.a, c.b].map((p) => (p?.parte === 'lado' ? ladoDe(d, p, r) : null)) as [ReturnType<typeof ladoDe>, ReturnType<typeof ladoDe>];
      if (c.tipo === 'largo' && la) {
        const m = medio(...la);
        const centro = puntoDe(d, { rasgo: r.id, parte: 'centro' });
        const l = Math.hypot(m[0] - centro[0], m[1] - centro[1]) || 1;
        marcas.push({ ...base, lineas: [la], en: m, aparta: 30, hacia: [(m[0] - centro[0]) / l, (m[1] - centro[1]) / l] });
        continue;
      }
      // De un punto, o la mitad de un lado, al otro punto o derecho a la otra recta.
      const pa = la ? medio(...la) : puntoDe(d, c.a);
      const pb = lb ? medio(...lb) : puntoDe(d, c.b!);
      const [desde, hasta] = lb ? [pa, alPie(pa, lb)] : la ? [alPie(pb, la), pb] : [pa, pb];
      const l = Math.hypot(hasta[0] - desde[0], hasta[1] - desde[1]) || 1;
      marcas.push({ ...base, lineas: [[desde, hasta]], en: medio(desde, hasta), aparta: 22, hacia: [-(hasta[1] - desde[1]) / l, (hasta[0] - desde[0]) / l] });
    }
  return { trazos, marcas, senales };
}

const alPie = (q: PuntoCara, [a, b]: [PuntoCara, PuntoCara]): PuntoCara => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
  return [a[0] + dx * t, a[1] + dy * t];
};
const arribaDe = (d: DibujoDeCara, id: string): PuntoCara => {
  const r = d.rasgos.find((x) => x.id === id)!;
  const ps = contornosDeRasgo(r)[0]!.map((q) => enOtro(r.plano, d.plano, q));
  return ps.reduce((m, q) => (q[0] + q[1] > m[0] + m[1] ? q : m));
};

/** Los lados de la cara que se pueden tocar: rectos y no muy cortos (un borde redondo son muchos). */
function ladosDeCara(d: DibujoDeCara): { parte: ParteDibujo; puntas: [PuntoCara, PuntoCara] }[] {
  const b = bordeDe(d);
  const largo = (l: [PuntoCara, PuntoCara]) => Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]);
  const lados = b.map((a, i): [PuntoCara, PuntoCara] => [a, b[(i + 1) % b.length]!]);
  const minimo = Math.max(10, lados.reduce((s, l) => s + largo(l), 0) * 0.05);
  return lados.filter((l) => largo(l) >= minimo).map((puntas) => ({ parte: { parte: 'lado', enMm: medio(...puntas) }, puntas }));
}

// — La sesión —

export interface AnfitrionMedidas {
  /** El dibujo de la cara donde se está, con lo que se esté jalando; null si no hay ninguno. */
  dibujo(): DibujoDeCara | null;
  /** Guarda los dibujos como un cambio. null si se aplicó; si no, por qué. */
  guardar(rasgos: DibujoVivo[], nombre: string): string | null;
  /** De los ejes del dibujo a la pantalla. */
  enPantalla(uv: PuntoCara): Px | null;
  jalando(): boolean;
  avisar(): void;
}

export class MedidasDibujo {
  private tocadas: ParteDibujo[] = [];
  private cotaId: string | null = null;
  private aviso: AvisoMedida | null = null;
  private memo: { clave: string; e: EstadoMedidas } | null = null;

  constructor(private readonly h: AnfitrionMedidas) {}

  /** Hay algo tocado o una medida abierta que Esc puede soltar. Una sola cosa tocada no cuenta: es el dibujo elegido. */
  get ocupada(): boolean {
    return this.tocadas.length > 1 || this.cotaId !== null || this.aviso !== null;
  }
  get cota(): string | null {
    return this.cotaId;
  }
  get hayTocada(): boolean {
    return this.tocadas.length > 0;
  }

  soltar(): void {
    this.tocadas = [];
    this.cotaId = null;
    this.aviso = null;
  }
  /** Esc: suelta lo tocado. true si había. */
  subirNivel(): boolean {
    if (!this.ocupada) return false;
    this.soltar();
    this.h.avisar();
    return true;
  }
  avisarDe(a: AvisoMedida | null): void {
    this.aviso = a;
    this.h.avisar();
  }

  /** El lado que hay a menos de `cercaPx` de ese punto de la pantalla: de la cara o de una forma con caja. */
  ladoCerca(x: number, y: number, cercaPx: number): ParteDibujo | null {
    const d = this.h.dibujo();
    if (!d?.rasgos.length) return null;
    const lados = [...ladosDeCara(d), ...d.rasgos.flatMap((r) => (cajaDe(r) ? [0, 1, 2, 3].map((indice) => ({ parte: { rasgo: r.id, parte: 'lado', indice } as ParteDibujo, puntas: ladoDe(d, { rasgo: r.id, parte: 'lado', indice })! })) : []))];
    let mejor: { parte: ParteDibujo; lejos: number } | null = null;
    for (const { parte, puntas } of lados) {
      const [a, b] = puntas.map((q) => this.h.enPantalla(q));
      if (!a || !b) continue;
      const largo = Math.hypot(b.x - a.x, b.y - a.y);
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (largo * largo || 1)));
      const lejos = Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y));
      // En una forma chica, su medio sigue siendo suyo.
      const r = parte.rasgo === undefined ? null : d.rasgos.find((q) => q.id === parte.rasgo)!;
      const caja = r && cajaDe(r)!;
      const de = caja ? (largo * Math.min(...caja)) / Math.max(1e-6, (parte.indice ?? 0) % 2 ? caja[1] : caja[0]) / 2 : Infinity;
      if (lejos <= Math.min(cercaPx, de * 0.6) && (!mejor || lejos < mejor.lejos)) mejor = { parte, lejos };
    }
    return mejor?.parte ?? null;
  }

  /** Toca una cosa: la primera, la segunda, y la tercera empieza de nuevo. Tocar otra vez una de las dos la deja sola. */
  tocar(parte: ParteDibujo): void {
    this.cotaId = null;
    this.aviso = null;
    const ya = this.tocadas.some((p) => mismaParte(p, parte));
    this.tocadas = this.tocadas.length === 1 && !ya ? [this.tocadas[0]!, parte] : [parte];
    this.h.avisar();
  }
  elegirCota(id: string | null): void {
    this.soltar();
    this.cotaId = id;
    const f = id === null ? undefined : this.estado()?.filas.find((x) => x.id === id);
    if (f?.soloLee) this.aviso = { motivo: 'solo-lee', texto: TEXTO_SOLO_LEE };
    this.h.avisar();
  }

  poner(id: Oferta['id']): boolean {
    const d = this.h.dibujo();
    const o = this.estado()?.ofertas.find((x) => x.id === id);
    if (!d || !o) return false;
    const r = ponerOferta(d, o);
    const nombre = o.cotas.some((c) => llevaValor(c.tipo)) ? 'Poner medida' : `Poner «${o.texto}»`;
    if (!this.dejar(r, nombre)) return false;
    // Dos centrados en la cara quedan uno sobre otro: vale (un hueco dentro de otro), pero se dice.
    const suyo = o.id === 'centrado' ? this.tocadas[0]?.rasgo : undefined;
    const debajo = suyo !== undefined && r.ok ? encimaDe(r.rasgos, suyo) : undefined;
    if (debajo && !this.aviso) this.aviso = { motivo: 'encima', texto: `Quedó con el mismo centro que ${nombreDeParte(d, { rasgo: debajo.id, parte: 'centro' })}. Deshacer lo revierte.` };
    this.tocadas = [];
    this.cotaId = r.cota ?? null;
    this.h.avisar();
    return true;
  }

  /** Cambia la medida abierta, u otra. Si no se puede, dice por qué y todo queda como estaba. */
  escribir(valor: number, id = this.cotaId): boolean {
    const d = this.h.dibujo();
    if (!d || id === null) return false;
    const f = filasDeMedidas(d).find((x) => x.id === id);
    if (f?.valor === valor) return (this.avisarDe(null), true);
    return this.dejar(cambiarValor(d, id, valor), `Cambiar ${f?.nombre ?? 'medida'} a ${mm(valor)} ${f?.unidad ?? 'mm'}`);
  }
  /** − y ＋: al múltiplo de 5 que sigue. */
  sumar(signo: number): boolean {
    const f = this.estado()?.filas.find((x) => x.id === this.cotaId);
    if (!f || f.valor === null) return false;
    const n = signo > 0 ? Math.floor(f.valor / PASO_MEDIDA_MM + 1e-6) + 1 : Math.ceil(f.valor / PASO_MEDIDA_MM - 1e-6) - 1;
    return this.escribir(n * PASO_MEDIDA_MM);
  }
  quitar(id = this.cotaId): boolean {
    const d = this.h.dibujo();
    const f = d && id !== null ? filasDeMedidas(d).find((x) => x.id === id) : undefined;
    if (!d || !f) return false;
    if (!this.dejar({ ok: true, rasgos: sinMedida(d, f.id) }, `Quitar ${f.nombre}`)) return false;
    if (this.cotaId === f.id) this.cotaId = null;
    this.h.avisar();
    return true;
  }

  private dejar(r: ConCotas, nombre: string): boolean {
    if (!r.ok) return (this.avisarDe(r.aviso), false);
    const d = this.h.dibujo();
    const fuera = d && seSale(d, r.rasgos);
    if (fuera) return (this.avisarDe({ motivo: 'no-cumple', texto: `Así ${fuera} se sale de la cara. ${QUEDO}` }), false);
    // Guardar avisa a la pantalla y puede soltar lo tocado: se vuelve a poner.
    const { tocadas, cotaId } = this;
    const falla = this.h.guardar(r.rasgos, nombre);
    Object.assign(this, { tocadas, cotaId });
    this.avisarDe(falla !== null ? { motivo: 'no-cumple', texto: /qued[óo]/i.test(falla) ? falla : `${falla} ${QUEDO}` } : (r.aviso ?? null));
    return falla === null;
  }

  /** Lo que se ve, o null si no hay ningún dibujo en la cara. */
  estado(): EstadoMedidas | null {
    const d = this.h.dibujo();
    if (!d?.rasgos.length) return null;
    const clave = JSON.stringify([d.rasgos, d.cara?.contornoMm, this.tocadas, this.cotaId, this.aviso]);
    if (this.memo?.clave === clave) return this.memo.e;
    const hay = (p: ParteDibujo) => (p.rasgo === undefined ? ladosDeCara(d).some((l) => mismaParte(l.parte, p)) : d.rasgos.some((r) => r.id === p.rasgo));
    this.tocadas = this.tocadas.filter(hay);
    const filas = filasDeMedidas(d);
    if (this.cotaId !== null && !filas.some((f) => f.id === this.cotaId)) this.cotaId = null;
    // Mientras se jala, lo que está suelto no cambia: no hace falta volver a sacarlo en cada cuadro.
    const antes = this.memo?.e;
    const { libertad, sueltas } = this.h.jalando() && antes ? { libertad: antes.libres, sueltas: antes.sueltas } : estadoDeDibujo(d);
    const ofertas = this.h.jalando() ? [] : ofertasDe(d, this.tocadas);
    const soloCara = this.tocadas.length === 1 && this.tocadas[0]!.rasgo === undefined;
    const e: EstadoMedidas = {
      elegidos: this.tocadas.map((parte) => ({ parte, nombre: nombreDeParte(d, parte) })),
      ofertas,
      sinOferta: !this.tocadas.length || ofertas.length ? null : soloCara ? 'Toca también un círculo para medir hasta este borde.' : this.tocadas.length === 1 ? 'Ya tiene su medida. Toca otra cosa para relacionarlas.' : TEXTO_SIN_RELACION,
      nota: this.h.jalando() ? null : notaDeOfertas(d, this.tocadas, ofertas),
      filas,
      cota: this.cotaId,
      libres: libertad,
      sueltas,
      aviso: this.aviso,
    };
    this.memo = { clave, e };
    return e;
  }

  /** Lo que va encima de la escena, ya en px; null si no hay nada o la cara no se ve. */
  enPantalla(): { trazos: (Omit<TrazoMedible, 'puntos'> & { px: Px[] })[]; marcas: { id: string; texto: string; soloLee: boolean; lineas: [Px, Px][]; en: Px }[]; senales: { id: string; signo: string; en: Px }[] } | null {
    const d = this.h.dibujo();
    const e = this.estado();
    if (!d || !e) return null;
    const p = pintadas(d, e);
    const px = (q: PuntoCara) => this.h.enPantalla(q);
    if (p.trazos.some((t) => t.puntos.some((q) => !px(q)))) return null;
    return {
      trazos: p.trazos.map(({ puntos, ...t }) => ({ ...t, px: puntos.map((q) => px(q)!) })),
      marcas: p.marcas.map((m) => {
        const [a, b] = [px(m.en)!, px([m.en[0] + m.hacia[0], m.en[1] + m.hacia[1]])!];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { id: m.id, texto: m.texto, soloLee: m.soloLee, lineas: m.lineas.map(([q, r]) => [px(q)!, px(r)!] as [Px, Px]), en: { x: a.x + ((b.x - a.x) / l) * m.aparta, y: a.y + ((b.y - a.y) / l) * m.aparta } };
      }),
      senales: p.senales.map((s) => ({ id: s.id, signo: s.signo, en: px(s.en)! })),
    };
  }
}
