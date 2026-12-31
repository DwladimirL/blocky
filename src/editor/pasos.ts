// Nodo `pasos-pieza` (D-199, F23 · BL-T23-PASOS, `PasosPieza.md`): los pasos de una pieza del lado del editor. Dice cómo se llama cada uno, qué medidas tiene y cuánto cabe, y pone la lista nueva en
// la pieza y en el grafo. Rehacer la forma es de `src/catalogo/malla/pasos/`; lo que se ve, de `src/ui/modelar/pasos.ts`. No toca el modelo: devuelve piezas y grafos nuevos. Puro, salvo la caché.
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { IdArista, IdCara, MallaPieza } from '../contratos/malla';
import { volumenMallaMm3 } from '../contratos/malla';
import { pasosDePieza, rasgosDePasos, type OperacionPaso, type PasoPieza, type ReferenciaPaso } from '../contratos/pasos';
import type { FormaRasgo, Rasgo, RechazoDibujo } from '../contratos/rasgos';
import { nombreDeRasgo } from '../contratos/rasgos';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { CachePasos, aplicarPasos, cambiarPaso, choqueDePasos, conChoqueDePasos, huecoSinDetalle, insertarPaso, partidaDePasos, pasoNuevo, pasosARasgos, referenciasAAristas, referenciasACaras, rehacerPasos, type CambioPaso, type EstadoPasoRehecho } from '../catalogo/malla/pasos';
import { TOPE_CONVEXOS_MALLA } from '../catalogo/malla/nucleo/topes';
import { correr } from '../catalogo/malla/pasos/rehacer';
import { medidasDeForma } from '../catalogo/malla/rasgos';
import { textoHondo, textoMedida } from './dibujo/medida';
import { conTamano } from './dibujo/gestos';

/** Una sola por sesión: cambiar el paso n no rehace los de antes. */
export const cacheDePasos = new CachePasos();

export interface PiezaConPasos {
  ok: true;
  pieza: PiezaColocada;
  pasoAMalla: boolean;
  /** El choque se calcula después, fuera del cuadro. */
  faltaChoque: boolean;
  estados: EstadoPasoRehecho[];
  volumenMm3: number;
  triangulos: number;
}
export interface FallaPasosPieza {
  ok: false;
  motivo: string;
  /** El paso que lo impide. */
  paso?: string;
  rechazo?: RechazoDibujo;
}

/**
 * La pieza con esa lista, o por qué no. Mientras solo haya dibujos encendidos se guarda como `rasgos`, igual que siempre: así un plano de antes no cambia hasta que lleva algo que esa forma no sabe
 * guardar. `conChoque`: con los convexos de una pieza hueca, que el cálculo de siempre tomaría por maciza. `sinCulpable`: solo importa si sale. No cambia la pieza de entrada.
 */
export function piezaConLista(p: PiezaColocada, def: DefinicionPieza | undefined, lista: readonly PasoPieza[], o: { conChoque?: boolean; sinCulpable?: boolean } = {}): PiezaConPasos | FallaPasosPieza {
  const r = aplicarPasos(p, def, lista, { cache: cacheDePasos, ...(o.sinCulpable ? { sinCulpable: true } : {}) });
  if (!r.ok) return { ok: false, motivo: r.motivo, ...('paso' in r && r.paso !== undefined ? { paso: r.paso } : {}), ...('rechazo' in r && r.rechazo ? { rechazo: r.rechazo } : {}) };
  const { malla: _m, rasgos: _r, pasos: _p, ...resto } = p;
  const pieza: PiezaColocada = { ...structuredClone(resto) };
  let falta = r.faltaChoque;
  if (r.malla) {
    pieza.malla = r.malla;
    if (falta && o.conChoque && r.pasos) {
      const base = partidaDePasos(p, def);
      const c = base.ok ? choqueDePasos(base.base, r.pasos.lista, { cache: cacheDePasos }) : null;
      if (c?.convexos.length) (pieza.malla = conChoqueDePasos(r.malla, c)), (falta = false);
    }
  }
  if (r.pasos) {
    const rasgos = pasosARasgos(r.pasos);
    if (rasgos) pieza.rasgos = rasgos;
    else pieza.pasos = r.pasos;
  }
  return { ok: true, pieza, pasoAMalla: r.pasoAMalla === true, faltaChoque: falta, estados: r.estados, volumenMm3: r.volumenMm3, triangulos: r.triangulos };
}

const sinChoque = new WeakMap<MallaPieza, string[]>();
/** Los dibujos de una pieza hueca (o girada) que no entran en su choque: «Círculo 1 y sus copias». Vacío si todo cuenta, o si no se sabe cuál. */
export function dibujosSinChoque(p: PiezaColocada, def: DefinicionPieza | undefined): string[] {
  const m = p.malla;
  if (!m?.choqueAproximado) return [];
  let r = sinChoque.get(m);
  if (!r) {
    const lista = listaDe(p);
    const base = lista.length ? partidaDePasos(p, def) : null;
    const c = base?.ok ? choqueDePasos(base.base, lista, { cache: cacheDePasos }) : null;
    r = (c?.sinContar ?? []).map((id) => `${nombreDePaso(lista, id)}${lista.some((x) => x.tipo === 'repetir' && x.que === id && !x.apagado) ? ' y sus copias' : ''}`);
    sinChoque.set(m, r);
  }
  return r;
}

const enLista = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)!}`);
/** Lo que se dice de una pieza a la que algún dibujo no le entra en el choque: guarda su hueco (`hueca`) o choca con su envoltura. Pura. */
export function textoSinChoque(pieza: string, dibujos: readonly string[], hueca = true): string {
  const varios = dibujos.length ? dibujos.length > 1 || dibujos[0]!.includes('copias') : !hueca;
  const cual = dibujos.length ? enLista(dibujos) : hueca ? 'algún agujero' : 'sus huecos';
  return `${pieza} choca ${hueca ? 'hueca, pero' : 'con su envoltura:'} ${cual} no ${varios ? 'cuentan' : 'cuenta'}, porque ${varios ? 'pasan' : 'pasa'} de ${TOPE_CONVEXOS_MALLA} piezas de choque.`;
}

/** Los pasos vigentes de una pieza, o ninguno. Pura. */
export const listaDe = (p: PiezaColocada | null | undefined): readonly PasoPieza[] => (p && pasosDePieza(p)?.lista) ?? [];

/** Cómo quedó cada paso de la pieza (`bien`, `apagado` o `perdido`), en su orden. */
export function estadosDePasos(p: PiezaColocada, def: DefinicionPieza | undefined): EstadoPasoRehecho[] {
  const lista = listaDe(p);
  const base = lista.length ? partidaDePasos(p, def) : null;
  if (!base?.ok) return [];
  const r = rehacerPasos(base.base, lista, { cache: cacheDePasos });
  return r.ok ? r.estados : lista.map((x) => ({ id: x.id, estado: x.apagado ? 'apagado' : 'bien' }));
}

/** El grafo con esa lista en la pieza. */
export function grafoConPasos(g: GrafoVehiculo, def: (tipo: string) => DefinicionPieza | undefined, uid: Uid, lista: readonly PasoPieza[]): (PiezaConPasos & { grafo: GrafoVehiculo }) | FallaPasosPieza {
  const p = g.piezas.find((x) => x.uid === uid);
  if (!p) return { ok: false, motivo: 'esa pieza ya no está' };
  const r = piezaConLista(p, def(p.tipo), lista, { conChoque: true });
  return r.ok ? { ...r, grafo: { ...g, piezas: g.piezas.map((x) => (x.uid === uid ? r.pieza : x)) } } : r;
}

// — Un paso nuevo —

/** Lo que se tocó, por los ids de la malla de ahora; las referencias se arman al ponerlo. */
export type OperacionTocada =
  | { tipo: 'extruir'; caras: readonly IdCara[]; distanciaMm: number; atravesar?: true; margenMm?: number }
  | { tipo: 'bisel'; aristas: readonly IdArista[]; anchoMm: number; segmentos: number }
  | { tipo: 'bucle'; arista: IdArista; cortes: number; dondePct?: number }
  | { tipo: 'vaciar'; abiertas: readonly IdCara[]; espesorMm: number }
  | Extract<OperacionPaso, { tipo: 'corte' | 'girar' | 'repetir' }>;

/** La operación con las caras y los bordes nombrados para que se encuentren al rehacer; null si alguno ya no está. */
function conReferencias(o: OperacionTocada, caras: (ids: readonly IdCara[]) => ReferenciaPaso[] | null, aristas: (ids: readonly IdArista[]) => ReferenciaPaso[] | null): OperacionPaso | null {
  switch (o.tipo) {
    case 'extruir': {
      const refs = caras(o.caras);
      return refs?.length ? { ...o, caras: refs } : null;
    }
    case 'vaciar': {
      const refs = caras(o.abiertas);
      return refs?.length ? { ...o, abiertas: refs } : null;
    }
    case 'bisel': {
      const refs = aristas(o.aristas);
      return refs?.length ? { ...o, aristas: refs } : null;
    }
    case 'bucle': {
      const refs = aristas([o.arista]);
      return refs?.length ? { ...o, arista: refs[0]! } : null;
    }
    default:
      return o;
  }
}

/** La pieza con otro paso al final, o por qué no. `desde`: los pasos sobre los que va, si no son los que tiene. */
export function piezaConPasoNuevo(p: PiezaColocada, def: DefinicionPieza | undefined, o: OperacionTocada, desde: readonly PasoPieza[] = listaDe(p)): PiezaConPasos | FallaPasosPieza {
  const base = partidaDePasos(p, def);
  if (!base.ok) return base;
  const op = conReferencias(o, (ids) => referenciasACaras(base.base, desde, ids, { cache: cacheDePasos }), (ids) => referenciasAAristas(base.base, desde, ids, { cache: cacheDePasos }));
  if (!op) return { ok: false, motivo: 'lo elegido ya no está en la pieza' };
  const l = insertarPaso(desde, pasoNuevo(desde, op), desde.at(-1)?.id ?? null);
  return l.ok ? piezaConLista(p, def, l.lista, { conChoque: true }) : { ok: false, motivo: l.motivo };
}

/** ¿Es la misma forma? Mismo volumen, al medio por ciento: un bisel puede partir las caras de otro modo. Pura. */
export function mismaForma(a: MallaPieza | undefined, b: MallaPieza | undefined): boolean {
  if (!a || !b) return a === b;
  const [x, y] = [volumenMallaMm3(a), volumenMallaMm3(b)];
  return Math.abs(x - y) <= Math.max(1, 0.005 * Math.max(x, y));
}

// — Cómo se dice —

/** El nombre de un paso, sin su número: «Círculo 1», «Bisel», «Repetir Círculo 1». Un dibujo se llama igual que en «Dibujar». Pura. */
export function nombreDePaso(lista: readonly PasoPieza[], id: string): string {
  const p = lista.find((x) => x.id === id);
  switch (p?.tipo) {
    case 'dibujo':
      return nombreDeRasgo(rasgosDePasos(lista), id);
    case 'extruir':
      return p.distanciaMm < 0 ? 'Hueco' : 'Extruir';
    case 'bisel':
      return p.segmentos > 1 ? 'Redondeo' : 'Bisel';
    case 'corte':
      return 'Corte';
    case 'bucle':
      return 'Bucle';
    case 'girar':
      return p.como === 'restar' ? 'Quitar lo girado' : p.como ? 'Sumar lo girado' : 'Girar perfil';
    case 'repetir':
      return p.que === undefined ? 'Repetir la pieza' : `Repetir ${nombreDePaso(lista, p.que)}`;
    case 'vaciar':
      return 'Vaciar';
    default:
      return 'Paso';
  }
}

/** Sus medidas en una línea: «Ø 40 mm · Hondo 20 mm». Pura. */
export function detalleDePaso(p: PasoPieza): string {
  switch (p.tipo) {
    case 'dibujo':
      return `${textoMedida(p.rasgo.forma, medidasDeForma(p.rasgo.forma))} · ${textoHondo(p.rasgo)}`;
    case 'extruir':
      return p.atravesar ? 'De lado a lado' : `${Math.abs(p.distanciaMm)} mm`;
    case 'bisel':
      return `${p.anchoMm} mm`;
    case 'corte':
      return 'Con un plano';
    case 'bucle':
      return p.cortes === 1 ? '1 corte' : `${p.cortes} cortes`;
    case 'girar':
      return `${p.grados ?? 360}°`;
    case 'repetir': {
      const n = p.patron.cantidad * (p.patron.clase === 'fila' ? (p.patron.segunda?.cantidad ?? 1) : 1) - (p.saltadas?.length ?? 0);
      return `${n} en ${p.patron.clase === 'circulo' ? 'círculo' : 'fila'}`;
    }
    case 'vaciar':
      return `Pared ${p.espesorMm} mm`;
  }
}

/** Una medida de un paso: lo que se cambia con − y ＋, con las flechas o escribiendo. */
export interface MedidaDePaso {
  id: string;
  nombre: string;
  valor: number;
  unidad: 'mm' | '°' | '%' | '';
  /** Cuánto suman ＋ y −. */
  paso: number;
  min: number;
  max: number;
  /** Qué la sube o la baja. */
  mueve: string;
  poner(v: number): CambioPaso;
}

const MAX_MM = 10_000;
const mm = (id: string, nombre: string, valor: number, mueve: string, poner: (v: number) => CambioPaso, paso = 5, min = 1): MedidaDePaso => ({ id, nombre, valor: Math.round(valor * 10) / 10, unidad: 'mm', paso, min, max: MAX_MM, mueve, poner });

function medidasDelDibujo(r: Rasgo): MedidaDePaso[] {
  const f = r.forma;
  const m = medidasDeForma(f);
  const quita = r.hondoMm > 0;
  const efecto = quita ? 'Más grande quita más material y baja el peso.' : 'Más grande suma material y sube el peso.';
  const forma = (forma: FormaRasgo): CambioPaso => ({ forma });
  const out: MedidaDePaso[] = [];
  const redondo = f.tipo === 'circulo' || (f.tipo === 'sello' && f.sello === 'tornillo');
  if (f.tipo === 'sello' && f.sello !== 'rejilla') out.push(mm('alto', redondo ? 'Diámetro' : 'Alto', f.altoMm, efecto, (v) => forma(conTamano(f, 'alto', v)), 5, 2));
  else {
    out.push(mm('ancho', redondo ? 'Diámetro' : 'Ancho', m.anchoMm, efecto, (v) => forma(conTamano(f, 'ancho', v)), 5, 2));
    if (!redondo) out.push(mm('alto', 'Alto', m.altoMm, efecto, (v) => forma(conTamano(f, 'alto', v)), 5, 2));
  }
  if (!r.atravesar) out.push(mm('hondo', quita ? 'Hondo' : 'Levanta', Math.abs(r.hondoMm), quita ? 'Más hondo quita más material y baja el peso.' : 'Más alto suma material y sube el peso.', (v) => ({ hondoMm: (quita ? 1 : -1) * Math.round(v) })));
  return out;
}

const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Las medidas de un paso, para el panel. Pura. */
export function medidasDePaso(p: PasoPieza): MedidaDePaso[] {
  switch (p.tipo) {
    case 'dibujo':
      return medidasDelDibujo(p.rasgo);
    case 'extruir': {
      const s = Math.sign(p.distanciaMm);
      return p.atravesar ? [] : [mm('largo', s < 0 ? 'Hondo' : 'Largo', Math.abs(p.distanciaMm), s < 0 ? 'Más hondo baja el peso.' : 'Más largo sube el peso.', (v) => ({ distanciaMm: s * Math.round(v) }))];
    }
    case 'bisel':
      return [
        mm('ancho', 'Ancho', p.anchoMm, 'Más ancho quita más del borde y baja el peso.', (v) => ({ anchoMm: v })),
        { id: 'tramos', nombre: 'Tramos', valor: p.segmentos, unidad: '', paso: 1, min: 1, max: 12, mueve: 'Uno bisela; más, redondea. Más tramos dejan más material y suben un poco el peso.', poner: (v) => ({ segmentos: Math.round(v) }) },
      ];
    case 'corte': {
      const l = Math.hypot(...p.normal);
      const n = p.normal.map((x) => x / l) as Vec3;
      const d = punto(p.puntoMm, n);
      return [{ ...mm('distancia', 'Corta a', d, 'Desde el centro de la pieza. Más lejos quita menos y sube el peso.', (v) => ({ puntoMm: p.puntoMm.map((x, k) => x + n[k]! * (v - d)) as Vec3 })), min: -MAX_MM }];
    }
    case 'bucle':
      return [
        { id: 'cortes', nombre: 'Cortes', valor: p.cortes, unidad: '', paso: 1, min: 1, max: 9, mueve: 'Parte las caras en más trozos. No cambia el peso.', poner: (v) => ({ cortes: Math.round(v), ...(v > 1 ? { dondePct: undefined } : {}) }) },
        ...(p.cortes === 1 ? [{ id: 'donde', nombre: 'Dónde', valor: p.dondePct ?? 50, unidad: '%' as const, paso: 5, min: 1, max: 99, mueve: 'En qué parte del borde va el corte. No cambia el peso.', poner: (v: number) => ({ dondePct: v }) }] : []),
      ];
    case 'girar':
      return [{ id: 'vuelta', nombre: 'Vuelta', valor: p.grados ?? 360, unidad: '°', paso: 5, min: 1, max: 360, mueve: p.como === 'restar' ? 'Más vuelta quita más y baja el peso.' : 'Más vuelta suma más y sube el peso.', poner: (v) => ({ grados: v >= 360 ? undefined : v }) }];
    case 'repetir': {
      const { patron } = p;
      const efecto = 'Cada copia hace lo mismo que la primera: si aquella quita, baja el peso.';
      const conPatron = (c: object, n = patron.cantidad): CambioPaso => {
        const saltadas = p.saltadas?.filter((i) => i < n);
        return { patron: { ...patron, ...c }, saltadas: saltadas?.length ? saltadas : undefined };
      };
      return [
        { id: 'cantidad', nombre: 'Cuántos', valor: patron.cantidad, unidad: '', paso: 1, min: 2, max: 64, mueve: `Cuántos quedan contando el primero. ${efecto}`, poner: (v) => conPatron({ cantidad: Math.round(v) }, Math.round(v)) },
        patron.clase === 'fila'
          ? mm('cada', 'Cada', patron.pasoMm, 'De una copia a la siguiente. No cambia el peso.', (v) => conPatron({ pasoMm: v }))
          : { id: 'grados', nombre: 'Repartidos en', valor: patron.grados ?? 360, unidad: '°', paso: 15, min: 15, max: 360, mueve: 'En qué parte de la vuelta se reparten. No cambia el peso.', poner: (v) => conPatron({ grados: v >= 360 ? undefined : v }) },
      ];
    }
    case 'vaciar':
      return [mm('pared', 'Pared', p.espesorMm, 'Más gruesa sube el peso.', (v) => ({ espesorMm: Math.round(v) }), 1, 2)];
  }
}

/** Lo que suman ＋ y −: de un número escrito a mano, al múltiplo que sigue. Pura. */
export function sumarMedida(m: MedidaDePaso, signo: number): number {
  const v = signo > 0 ? Math.floor(m.valor / m.paso + 1e-6) * m.paso + m.paso : Math.ceil(m.valor / m.paso - 1e-6) * m.paso - m.paso;
  return Math.min(m.max, Math.max(m.min, v));
}

/** Lo que pasa al poner una medida: la pieza nueva, o por qué no y cuánto cabe. */
export type ResultadoMedida = (PiezaConPasos & { lista: readonly PasoPieza[] }) | (FallaPasosPieza & { /** El valor más cercano al pedido que sí cabe. */ cabe: number | null });

/** Cuántas veces se prueba, como mucho, para decir cuánto cabe. */
const TANTEOS = 14;

/** Pone una medida de un paso. Si no cabe, busca hasta cuánto sí (salvo sin `tantear`): entre la que tiene, que vale, y la pedida. */
export function ponerMedidaDePaso(p: PiezaColocada, def: DefinicionPieza | undefined, id: string, medida: string, valor: number, tantear = true): ResultadoMedida {
  const lista = listaDe(p);
  const paso = lista.find((x) => x.id === id);
  const m = paso && medidasDePaso(paso).find((x) => x.id === medida);
  if (!m) return { ok: false, motivo: 'ese paso ya no está', cabe: null };
  const antes = new Set(p.pasos || p.rasgos ? estadosDePasos(p, def).filter((e) => e.estado === 'perdido').map((e) => e.id) : []);
  const probar = (v: number): (PiezaConPasos & { lista: readonly PasoPieza[] }) | FallaPasosPieza => {
    if (!(v >= m.min && v <= m.max)) return { ok: false, motivo: `va de ${m.min} a ${m.max}${m.unidad && ` ${m.unidad}`}` };
    const l = cambiarPaso(lista, id, m.poner(v));
    if (!l.ok) return { ok: false, motivo: l.motivo, ...(l.otro ? { paso: l.otro } : {}) };
    const r = piezaConLista(p, def, l.lista, { conChoque: true });
    if (!r.ok) return r;
    // El que se cambia no puede perderse por su propia medida.
    const suyo = r.estados.find((e) => e.id === id);
    return suyo?.estado === 'perdido' && !antes.has(id) ? { ok: false, motivo: suyo.motivo, paso: id } : { ...r, lista: listaDe(r.pieza) };
  };
  const r = probar(valor);
  if (r.ok) return r;
  if (!tantear) return { ...r, cabe: null };
  const grano = m.unidad === 'mm' && m.paso > 1 && Math.abs(m.valor - valor) > 2 ** TANTEOS ? m.paso : 1;
  let [si, no] = [m.valor, Math.min(m.max + grano, Math.max(m.min - grano, valor))];
  let cabe: number | null = null;
  for (let i = 0; i < TANTEOS && Math.abs(no - si) > grano; i++) {
    const v = Math.round((si + no) / 2);
    if (v === si || v === no) break;
    if (probar(v).ok) (si = v), (cabe = v);
    else no = v;
  }
  return { ...r, cabe: cabe ?? m.valor };
}

/** «El paso 3, Círculo 1, no cabe así: … Cabe hasta 34 mm. Quedó como estaba.» Pura. */
export function textoNoCabe(lista: readonly PasoPieza[], id: string, m: Pick<MedidaDePaso, 'nombre' | 'unidad' | 'valor'>, pedido: number, f: Pick<FallaPasosPieza, 'motivo' | 'paso'> & { cabe: number | null }): string {
  const u = m.unidad === '°' || m.unidad === '%' ? m.unidad : m.unidad && ` ${m.unidad}`;
  const otro = f.paso !== undefined && f.paso !== id ? lista.findIndex((x) => x.id === f.paso) : -1;
  const quien = otro >= 0 ? `Con ${pedido}${u} no sale el paso ${otro + 1}, ${nombreDePaso(lista, f.paso!)}` : `${nombreDePaso(lista, id)}: ${m.nombre.toLowerCase()} de ${pedido}${u} no cabe`;
  const hasta = f.cabe === null ? '' : f.cabe === m.valor ? ` Lo de ahora, ${f.cabe}${u}, es lo que cabe.` : ` Cabe ${pedido > m.valor ? 'hasta' : 'desde'} ${f.cabe}${u}.`;
  // «no cabe» ya se dijo.
  return `${quien}: ${f.motivo.replace(/^no cabe: /, '')}.${hasta} Quedó como estaba.`;
}

// — Lo que hizo cada paso —

/** Qué paso hizo cada cara de la pieza de ahora. Las que ya estaban en la forma de partida no salen. */
export function carasDePasos(p: PiezaColocada, def: DefinicionPieza | undefined): ReadonlyMap<IdCara, string> {
  const lista = listaDe(p);
  const base = lista.length ? partidaDePasos(p, def) : null;
  const r = base?.ok ? correr(base.base, lista, { cache: cacheDePasos }) : null;
  if (!r?.ok || !p.malla) return new Map();
  const { plano } = r.estado.origen;
  return new Map(p.malla.caras.flatMap((c) => (plano.has(c.id) ? [[c.id, plano.get(c.id)!] as const] : [])));
}

/** La malla de la pieza hasta ese paso, con él; con `antes`, sin él. null si no sale. */
export function mallaHasta(p: PiezaColocada, def: DefinicionPieza | undefined, id: string, antes = false): MallaPieza | null {
  const lista = listaDe(p);
  const i = lista.findIndex((x) => x.id === id);
  const base = i >= 0 ? partidaDePasos(p, def) : null;
  if (!base?.ok) return null;
  const trozo = lista.slice(0, antes ? i : i + 1);
  if (!trozo.length) return base.base;
  const r = rehacerPasos(base.base, trozo, { cache: cacheDePasos });
  return r.ok ? r.malla : null;
}
