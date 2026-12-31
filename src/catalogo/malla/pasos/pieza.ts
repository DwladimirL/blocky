// Nodo `pasos-pieza` (F23, D-199): los pasos de una pieza colocada. Leer los suyos (o sus dibujos de F16), ponerle otra lista, nombrar lo que se tocó, el choque de una pieza hueca y fundirlos en la
// forma. Nada de aquí cambia la pieza: `ModeloVehiculo.fijarPasos` guarda el resultado. Puro.
import type { DefinicionPieza } from '../../../contratos/catalogo';
import type { IdArista, IdCara, MallaPieza, VerticeMm } from '../../../contratos/malla';
import { triangulosDeMalla, volumenMallaMm3 } from '../../../contratos/malla';
import type { PasoPieza, PasosPieza, ReferenciaPaso } from '../../../contratos/pasos';
import { pasosDePieza, rasgosDePasos } from '../../../contratos/pasos';
import type { PlanoCara, Rasgo, RasgosPieza } from '../../../contratos/rasgos';
import { huellaDeMalla } from '../../../contratos/rasgos';
import type { PiezaColocada } from '../../../contratos/vehiculo';
import { AVISO_PASO_A_MALLA } from '../nucleo/convertir';
import { TOPE_CONVEXOS_MALLA } from '../nucleo/topes';
import { convexosConCambios, type CambioDeChoque, type GrupoDeChoque } from '../operaciones/choque-hueco';
import { convexosDeGiro } from '../operaciones/girar';
import { copiasDe, repetirRasgo } from '../operaciones/repetir';
import { convexosDeVaciado, convexosSinAgujeros, type PedidoVaciar } from '../operaciones/vaciar';
import { cambiaElChoque, contornosEnPieza, formaDePartida, type FallaRasgos } from '../rasgos/rehacer';
import { nombrarAristas, nombrarCaras } from './lugares';
import { correr, rehacerPasos, type Estado, type EstadoPasoRehecho, type FallaPasos, type OpcionesRehacer } from './rehacer';

/** La forma de la que parten los pasos de una pieza. `guardar`: no es la de fábrica, y va en `PasosPieza.base`. Sin pasos vigentes, la malla que tenga. Pura. */
export function partidaDePasos(pieza: PiezaColocada, def: DefinicionPieza | undefined): { ok: true; base: MallaPieza; guardar: boolean } | FallaRasgos {
  const suyos = pasosDePieza(pieza);
  const { pasos: _p, rasgos: _r, ...sola } = pieza;
  return formaDePartida(suyos ? { ...sola, rasgos: { ...(suyos.base ? { base: suyos.base } : {}), lista: [], huella: suyos.huella } } : sola, def);
}

export type ResultadoAplicarPasos =
  | {
      ok: true;
      /** Lo que lleva la pieza; ausente = el campo se quita (vuelve a ser la de fábrica). */
      malla?: MallaPieza;
      /** Ausente: ya no tiene pasos. */
      pasos?: PasosPieza;
      estados: EstadoPasoRehecho[];
      volumenMm3: number;
      triangulos: number;
      avisos: string[];
      pasoAMalla?: true;
      /** Faltan los convexos: el choque se calcula aparte, primero con `convexosDePasos`. */
      faltaChoque: boolean;
    }
  | FallaPasos
  | (FallaRasgos & { paso?: undefined });

/** Le pone a una pieza otra lista de pasos y devuelve su `malla` y su `pasos` nuevos. Si uno no se puede calcular, lo nombra y no cambia nada. Pura. */
export function aplicarPasos(pieza: PiezaColocada, def: DefinicionPieza | undefined, lista: readonly PasoPieza[], opciones: Omit<OpcionesRehacer, 'hasta'> = {}): ResultadoAplicarPasos {
  const p = partidaDePasos(pieza, def);
  if (!p.ok) return p;
  if (lista.length === 0) {
    const comun = { ok: true as const, estados: [], volumenMm3: volumenMallaMm3(p.base), triangulos: triangulosDeMalla(p.base), avisos: [] };
    return p.guardar ? { ...comun, malla: structuredClone(p.base), faltaChoque: !p.base.convexos } : { ...comun, faltaChoque: false };
  }
  const r = rehacerPasos(p.base, lista, opciones);
  if (!r.ok) return r;
  const pasa = !pieza.malla;
  return {
    ok: true,
    malla: r.malla,
    pasos: { ...(p.guardar ? { base: structuredClone(p.base) } : {}), lista: structuredClone(r.lista), huella: huellaDeMalla(r.malla) },
    estados: r.estados,
    volumenMm3: r.volumenMm3,
    triangulos: r.triangulos,
    avisos: pasa ? [AVISO_PASO_A_MALLA] : [],
    ...(pasa ? { pasoAMalla: true as const } : {}),
    faltaChoque: !r.malla.convexos,
  };
}

/** Los pasos como `rasgos` de F16, mientras solo haya dibujos encendidos; si no, null: esa forma no los sabe guardar. Pura. */
export function pasosARasgos(pasos: PasosPieza): RasgosPieza | null {
  if (!pasos.lista.every((p) => p.tipo === 'dibujo' && !p.apagado)) return null;
  return { ...(pasos.base ? { base: pasos.base } : {}), lista: rasgosDePasos(pasos.lista), huella: pasos.huella };
}

/** La pieza con sus pasos fundidos: su forma de ahora pasa a ser la de partida y la lista se borra. Es lo que hacen el pincel, la caja y los puntos a mano. La misma pieza si no tenía. Pura. */
export function fundirPasos(pieza: PiezaColocada): PiezaColocada {
  if (!pieza.pasos && !pieza.rasgos) return pieza;
  const { pasos: _p, rasgos: _r, ...sola } = pieza;
  return sola;
}

// — Nombrar lo que se tocó —

/** Las referencias a unas caras de la malla que dejan estos pasos, para el paso que va después de ellos (o tras `hasta`). null si alguna no está. Pura. */
export function referenciasACaras(base: MallaPieza, lista: readonly PasoPieza[], caras: readonly IdCara[], opciones: OpcionesRehacer = {}): ReferenciaPaso[] | null {
  const r = correr(base, lista, opciones);
  return r.ok ? nombrarCaras(r.estado.malla, caras, r.estado.origen, new Map(lista.map((p, i) => [p.id, i]))) : null;
}

/** Lo mismo, para unos bordes. Pura. */
export function referenciasAAristas(base: MallaPieza, lista: readonly PasoPieza[], aristas: readonly IdArista[], opciones: OpcionesRehacer = {}): ReferenciaPaso[] | null {
  const r = correr(base, lista, opciones);
  return r.ok ? nombrarAristas(r.estado.malla, aristas, r.estado.origen, new Map(lista.map((p, i) => [p.id, i]))) : null;
}

// — Choque —

/** El choque de una pieza hueca, y los dibujos que no entraron en él (los ids de sus pasos). */
export interface ChoqueDePasos {
  convexos: VerticeMm[][];
  sinContar: string[];
}

/** El choque de una pieza hueca como va en su malla. Con algo sin contar lleva `choqueAproximado` y varios convexos; con uno solo, choca con su casco entero. Pura. */
export function conChoqueDePasos(m: MallaPieza, c: ChoqueDePasos): MallaPieza {
  const { choqueAproximado: _a, ...sola } = m;
  return { ...sola, convexos: c.convexos, ...(c.sinContar.length ? { choqueAproximado: true as const } : {}) };
}

/** ¿Conserva su hueco una pieza de choque aproximado? Entonces lo que no cuenta es algún dibujo, no la pieza entera. Pura. */
export const huecoSinDetalle = (m: Pick<MallaPieza, 'convexos' | 'choqueAproximado'>): boolean => m.choqueAproximado === true && (m.convexos?.length ?? 0) > 1;

/**
 * El choque de una pieza que quedó hueca, para que no la tome por maciza: el del último vaciado, o del giro que la hizo, con los dibujos de después si caben en el tope. null en los demás casos
 * (no hay hueco, o después vino otra operación): entonces, el de siempre (`calcularConvexos`). Pura.
 */
export function choqueDePasos(base: MallaPieza, lista: readonly PasoPieza[], opciones: Omit<OpcionesRehacer, 'hasta'> = {}): ChoqueDePasos | null {
  const r = correr(base, lista, opciones);
  if (!r.ok) return null;
  // El panel lo pregunta otra vez para decir qué no cuenta.
  return structuredClone(unaVez(choques, r.estado.malla, () => choqueDe(base, lista, r.estado, opciones)));
}

/** Lo ya calculado de cada malla intermedia. Con `CachePasos`, los mismos pasos dan el mismo objeto; sin ella, cada corrida da otro y se calcula de nuevo. */
const choques = new WeakMap<MallaPieza, ChoqueDePasos | null>();
const huecos = new WeakMap<MallaPieza, VerticeMm[][] | null>();
function unaVez<T>(donde: WeakMap<MallaPieza, T>, m: MallaPieza, f: () => T): T {
  if (!donde.has(m)) donde.set(m, f());
  return donde.get(m)!;
}

function choqueDe(base: MallaPieza, lista: readonly PasoPieza[], estado: Estado, opciones: Omit<OpcionesRehacer, 'hasta'>): ChoqueDePasos | null {
  const { hechos } = estado;
  const queDe = (p: PasoPieza) => (p.tipo === 'repetir' ? lista.find((x) => x.id === p.que) : p);
  // Lo que no cambia el choque: lo que no se hizo, los cortes de una cara y los grabados.
  const cuenta = (p: PasoPieza): boolean => {
    const que = queDe(p);
    return hechos.get(p.id)!.estado.estado === 'bien' && p.tipo !== 'bucle' && !(que?.tipo === 'dibujo' && !cambiaElChoque(que.rasgo));
  };
  const i = lista.findLastIndex((p) => cuenta(p) && (p.tipo === 'vaciar' || (p.tipo === 'girar' && !p.como)));
  const despuesDe = lista.slice(i + 1).filter(cuenta);
  if (i < 0 || despuesDe.some((p) => queDe(p)?.tipo !== 'dibujo')) return null;
  let partes = convexosDelHueco(base, lista, i, opciones);
  if (!partes) {
    // Los agujeros de antes de vaciar no caben en el tope: las paredes sin ellos, y se abren los que quepan, como los de después.
    const v = vaciadoEn(base, lista, i, opciones);
    partes = v && convexosSinAgujeros(v.antes, v.pedido);
    if (!partes) return null;
    despuesDe.unshift(...lista.slice(0, i).filter((p) => cuenta(p) && queDe(p)?.tipo === 'dibujo'));
  }
  if (!despuesDe.length) return { convexos: partes, sinContar: [] };

  // Un dibujo y sus copias cuentan juntos, o ninguno.
  const grupos = new Map<string, GrupoDeChoque & { cambios: CambioDeChoque[] }>();
  const perdidos = new Set<string>();
  for (const p of despuesDe) {
    const que = queDe(p) as Extract<PasoPieza, { tipo: 'dibujo' }>;
    const plano = (hechos.get(que.id)?.puesto as { plano?: PlanoCara } | undefined)?.plano;
    const original: Rasgo = plano ? { ...que.rasgo, plano } : que.rasgo;
    let suyos: Rasgo[] = [original];
    if (p.tipo === 'repetir') {
      const c = copiasDe(p.patron);
      const copias = c.ok ? repetirRasgo([original], que.id, c.copias.filter((_, k) => k === 0 || !p.saltadas?.includes(k))) : c;
      if (copias.ok) suyos = copias.lista.slice(1);
      else perdidos.add(que.id);
    }
    const g = grupos.get(que.id) ?? { id: que.id, cambios: [] };
    grupos.set(que.id, g);
    for (const x of suyos) {
      const vueltas = contornosEnPieza(x);
      // Uno de varias líneas (una letra, una rejilla) no es un solo agujero.
      if (vueltas.length !== 1) perdidos.add(que.id);
      else g.cambios.push({ contornoMm: vueltas[0]!, normal: x.plano.normal, hondoMm: x.atravesar ? Infinity : x.hondoMm });
    }
  }
  const caben = convexosConCambios(partes, [...grupos.values()].filter((g) => !perdidos.has(g.id)), estado.malla, TOPE_CONVEXOS_MALLA);
  return { convexos: caben.convexos, sinContar: lista.flatMap((p) => (perdidos.has(p.id) || caben.sinContar.includes(p.id) ? [p.id] : [])) };
}

/** Los convexos de `choqueDePasos`, sin decir qué no entró. Pura. */
export const convexosDePasos = (base: MallaPieza, lista: readonly PasoPieza[], opciones: Omit<OpcionesRehacer, 'hasta'> = {}): VerticeMm[][] | null => choqueDePasos(base, lista, opciones)?.convexos ?? null;

/** El vaciado del paso `i`: de qué malla partió, qué se le pidió y qué salió. */
function vaciadoEn(base: MallaPieza, lista: readonly PasoPieza[], i: number, opciones: Omit<OpcionesRehacer, 'hasta'>): { antes: MallaPieza; pedido: PedidoVaciar; despues: MallaPieza } | null {
  const p = lista[i]!;
  if (p.tipo !== 'vaciar') return null;
  const despues = correr(base, lista, { ...opciones, hasta: p.id });
  const antes = i === 0 ? null : correr(base, lista, { ...opciones, hasta: lista[i - 1]!.id });
  if (!despues.ok || (antes && !antes.ok)) return null;
  const puesto = despues.estado.hechos.get(p.id)!.puesto as { abiertas: ReferenciaPaso[] };
  return { antes: antes ? antes.estado.malla : base, pedido: { abiertas: puesto.abiertas.map((x) => x.caraMalla!), espesorMm: p.espesorMm }, despues: despues.estado.malla };
}

/** Los convexos de la pieza recién vaciada o girada por el paso `i`. */
function convexosDelHueco(base: MallaPieza, lista: readonly PasoPieza[], i: number, opciones: Omit<OpcionesRehacer, 'hasta'>): VerticeMm[][] | null {
  const p = lista[i]!;
  if (p.tipo === 'girar') {
    const r = correr(base, lista, { ...opciones, hasta: p.id });
    return r.ok ? unaVez(huecos, r.estado.malla, () => convexosDeGiro(p, r.estado.malla)) : null;
  }
  const v = vaciadoEn(base, lista, i, opciones);
  return v && unaVez(huecos, v.despues, () => convexosDeVaciado(v.antes, v.pedido, v.despues));
}
