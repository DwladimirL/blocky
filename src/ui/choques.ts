// Nodo `medir-revisar` (F22, D-197, `MedirYChoques.md` CH1–CH4): la barra «Revisar choques» y la revisión por trozos que hay detrás. Qué es un choque y cuánto se mete lo dice
// `src/medir/choques.ts`; aquí se recorre también la vuelta completa de cada mecanismo sin trabar la pantalla, se busca un arreglo de una sola medida y se dice con palabras.
import { medidaDe, medidasAjustablesDe, type MedidaAjustable } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { conArticulo, nombreCortoDe } from '../editor/conectores/nombres';
import { cambiarMedida } from '../editor/motor-chico/medidas';
import { gruposFijos } from '../fisica/puras';
import { masJusto, revisarChoques, type Choque, type Hueco } from '../medir/choques';
import { Mecanismo } from '../relaciones/arrastre';
import { piezasEnPoses } from '../relaciones/resolver';
import { cajaPieza, type BuscarDef } from '../vehiculo/geometria';
import { Vector3 } from 'three';
import { formatear } from './cifras';
import { boton, nuevo } from './medir';
import './medir.css';
import './choques.css';

/** Cada cuántos grados se mira un mecanismo mientras da la vuelta. */
export const PASO_VUELTA_GRADOS = 15;
/** Con cuántas piezas a la vez se busca lo más justo de otra: así un paso no traba la pantalla. */
const LOTE_JUSTO = 6;
/** Hasta dónde se achica una medida buscando el arreglo, en pasos de esa medida. */
const PASOS_ARREGLO = 12;

// — La revisión —

export interface ChoqueVisto extends Choque {
  /** Cuánto había girado el mecanismo, desde como está armado. 0: choca así como está. */
  grados: number;
  /** La pieza que se señala (la que entra, o la más chica) y dónde estaba en ese momento. */
  cual: PiezaColocada;
}
export interface Revision {
  /** Uno por pareja, donde más se meten; el que más, primero. */
  choques: ChoqueVisto[];
  justo: (Hueco & { grados: number }) | null;
  /** `armado`: nada da vueltas, se miró como está. `vuelta`: todo lo que gira dio la vuelta entera. `parte`: algo se quedó a medias. */
  recorrido: 'armado' | 'vuelta' | 'parte';
}
export interface AvanceRevision {
  /** De 0 a 1. */
  parte: number;
  /** Los que van. */
  choques: number;
}

const parDe = (a: Uid, b: Uid): string => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

/** Lo más justo, por trozos: lo mismo que `masJusto`, de una pieza contra unas pocas a la vez. Con `solo`, únicamente los huecos de esas piezas. */
function* masJustoPorTrozos(grafo: GrafoVehiculo, def: BuscarDef, cuerpoDe: ReadonlyMap<Uid, number>, unidas: ReadonlySet<string>, solo: ReadonlySet<Uid> | null, tope: number): Generator<void, Hueco | null, void> {
  let mejor: Hueco | null = null;
  const cajas = new Map(grafo.piezas.flatMap((p) => (def(p.tipo) ? [[p.uid, cajaPieza(def(p.tipo)!, p)] as const] : [])));
  yield;
  for (const [i, a] of grafo.piezas.entries()) {
    const ca = cajas.get(a.uid);
    if (!ca) continue;
    const suya = !solo || solo.has(a.uid);
    const topeM: number = mejor?.distanciaM ?? tope;
    const cerca = ca.clone().expandByScalar(topeM);
    // Cada pareja, una vez. Las de un mismo cuerpo no se separan nunca y las unidas se tocan a propósito.
    const otras = grafo.piezas.filter((b, k) => k > i && (suya || solo.has(b.uid)) && cajas.has(b.uid) && cuerpoDe.get(b.uid) !== cuerpoDe.get(a.uid) && !unidas.has(parDe(a.uid, b.uid)) && cerca.intersectsBox(cajas.get(b.uid)!));
    for (let k = 0; k < otras.length; k += LOTE_JUSTO) {
      const lote = otras.slice(k, k + LOTE_JUSTO);
      // Las otras, como un solo cuerpo: entre ellas no se mira.
      const uniones: GrafoVehiculo['uniones'] = lote.slice(1).map((b, j) => ({ uid: `lote-${j}`, tipo: 'fija', a: { pieza: lote[0]!.uid, punto: 'x+' }, b: { pieza: b.uid, punto: 'x-' } }));
      const h = masJusto({ ...grafo, piezas: [a, ...lote], uniones }, def, mejor?.distanciaM ?? tope);
      if (h) mejor = h;
      yield;
    }
  }
  return mejor;
}

/**
 * Revisa el vehículo como está armado y, después, con cada mecanismo dando la vuelta completa. Un paso del generador es corto: el taller lo sigue mientras le quede tiempo en el
 * cuadro y lo suelta si la persona cancela. No cambia el grafo.
 */
export function* revisarTodo(grafo: GrafoVehiculo, def: BuscarDef): Generator<AvanceRevision, Revision, void> {
  const peores = new Map<string, ChoqueVisto>();
  let justo: Revision['justo'] = null;
  const tamano = (p: PiezaColocada) => (def(p.tipo) ? cajaPieza(def(p.tipo)!, p).getSize(new Vector3()).length() : 0);
  const anotar = (c: Choque, grados: number, piezas: readonly PiezaColocada[]) => {
    const k = parDe(c.a, c.b);
    if (peores.has(k) && peores.get(k)!.seMeteM >= c.seMeteM - 1e-6) return;
    const [a, b] = [c.a, c.b].map((u) => piezas.find((p) => p.uid === u)!) as [PiezaColocada, PiezaColocada];
    const cual = c.noCabe ? (c.noCabe.entra === a.uid ? a : b) : tamano(b) < tamano(a) - 1e-6 ? b : a;
    peores.set(k, { ...c, grados, cual });
  };
  // La mitad del avance es la armada; la otra, las vueltas.
  let parte = 0;
  const avance = (): AvanceRevision => ({ parte, choques: peores.size });
  yield avance();
  for (const x of revisarChoques(grafo, def)) {
    if (x.nuevo) anotar(x.nuevo, 0, grafo.piezas);
    parte = (0.4 * x.hechas) / x.total;
    yield avance();
  }
  const cuerpoDe = new Map(gruposFijos(grafo, def).flatMap((g, i) => g.map((u) => [u, i] as const)));
  const unidas = new Set(grafo.uniones.map((u) => parDe(u.a.pieza, u.b.pieza)));
  function* medirJusto(g: GrafoVehiculo, grados: number, solo: ReadonlySet<Uid> | null): Generator<AvanceRevision, void, void> {
    const trozos = masJustoPorTrozos(g, def, cuerpoDe, unidas, solo, justo?.distanciaM ?? 0.1);
    for (;;) {
      const t = trozos.next();
      if (t.done) {
        if (t.value) justo = { ...t.value, grados };
        return;
      }
      yield avance();
    }
  }
  yield* medirJusto(grafo, 0, null);

  parte = 0.5;
  yield avance();
  const m = new Mecanismo(grafo, def);
  yield avance();
  // De cada mecanismo, una pieza que lo haga girar: las que se mueven con ella ya no cuentan.
  const vistas = new Set<Uid>();
  const vueltas: Uid[] = [];
  for (const p of grafo.piezas) {
    if (vistas.has(p.uid) || !def(p.tipo) || !m.girar(p.uid, 0)) continue;
    for (const u of m.girar(p.uid, PASO_VUELTA_GRADOS)!.poses.keys()) vistas.add(u);
    vistas.add(p.uid);
    m.volver();
    vueltas.push(p.uid);
    yield avance();
  }
  const pasos = Math.ceil(360 / PASO_VUELTA_GRADOS);
  let completas = 0;
  for (const [i, uid] of vueltas.entries()) {
    let quedan = pasos - 1;
    // Lo que tiene tope no da la vuelta: se lleva hasta él hacia un lado y luego hacia el otro.
    for (const lado of [1, -1]) {
      m.volver();
      let grados = 0;
      for (; quedan > 0; quedan--) {
        const r = m.girar(uid, lado * PASO_VUELTA_GRADOS)!;
        grados += r.grados;
        yield avance();
        if (Math.abs(r.grados) > 1e-3) {
          const g = { ...grafo, piezas: piezasEnPoses(grafo, r.poses) };
          const solo = new Set(r.poses.keys());
          for (const x of revisarChoques(g, def, { solo })) {
            if (x.nuevo) anotar(x.nuevo, Math.round(grados), g.piezas);
            yield avance();
          }
          yield* medirJusto(g, Math.round(grados), solo);
        }
        parte = 0.5 + (0.5 * (i + 1 - quedan / pasos)) / vueltas.length;
        if (Math.abs(Math.abs(r.grados) - PASO_VUELTA_GRADOS) > 1e-3) break;
      }
      if (quedan <= 0) break;
    }
    if (quedan <= 0) completas++;
  }
  return {
    choques: [...peores.values()].sort((x, y) => y.seMeteM - x.seMeteM),
    justo,
    recorrido: !vueltas.length ? 'armado' : completas === vueltas.length ? 'vuelta' : 'parte',
  };
}

// — El arreglo —

export interface Arreglo {
  pieza: Uid;
  medida: MedidaAjustable;
  valor: number;
  /** El vehículo ya arreglado, para un solo paso de Deshacer. */
  grafo: GrafoVehiculo;
  /** El nombre de ese paso. */
  nombre: string;
}

const igual = (a: readonly number[], b: readonly number[]): boolean => a.every((x, i) => Math.abs(x - b[i]!) < 1e-6);

/**
 * Busca una sola medida, de una de las dos piezas, que quite el choque: el valor más parecido al de ahora. Solo vale si no mueve ni cambia otra pieza, no suelta nada y no mete a esa
 * pieza en ninguna otra. Si no lo hay, null: no se inventa. Un paso es un intento.
 */
export function* buscarArreglo(grafo: GrafoVehiculo, def: BuscarDef, c: ChoqueVisto): Generator<void, Arreglo | null, void> {
  // Lo que choca a mitad de la vuelta no se ve en la postura armada: ahí no se promete nada.
  if (c.grados !== 0) return null;
  const antes = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const otra = c.cual.uid === c.a ? c.b : c.a;
  const intentos = [c.cual.uid, otra].flatMap((uid) => {
    const p = antes.get(uid);
    if (!p) return [];
    return medidasAjustablesDe(def(p.tipo))
      .filter((m) => m.unidad === 'mm')
      .flatMap((m) => Array.from({ length: PASOS_ARREGLO }, (_, i) => ({ uid, m, i, valor: medidaDe(m, p) - (i + 1) * m.paso })).filter((x) => x.valor >= m.min));
  });
  // Primero los que menos cambian.
  intentos.sort((x, y) => x.i - y.i);
  const yaChocaban = new Map<string, number>();
  const cerca = new Set([c.a, c.b]);
  for (const x of revisarChoques(grafo, def, { solo: cerca })) {
    if (x.nuevo) yaChocaban.set(parDe(x.nuevo.a, x.nuevo.b), x.nuevo.seMeteM);
    yield;
  }
  for (const { uid, m, valor } of intentos) {
    yield;
    const r = cambiarMedida(grafo, def, uid, m.id, valor);
    if (!r.ok || r.recortada || r.arrastra.length || Math.abs(r.valor - valor) > 1e-6) continue;
    const quietas = r.grafo.piezas.length === grafo.piezas.length && r.grafo.piezas.every((p) => antes.has(p.uid) && igual(p.posicion, antes.get(p.uid)!.posicion) && igual(p.rotacion, antes.get(p.uid)!.rotacion));
    if (!quietas || r.grafo.uniones.length !== grafo.uniones.length) continue;
    let sirve = true;
    for (const x of revisarChoques(r.grafo, def, { solo: new Set([uid]) })) {
      yield;
      if (!x.nuevo) continue;
      const k = parDe(x.nuevo.a, x.nuevo.b);
      if (k === parDe(c.a, c.b) || x.nuevo.seMeteM > (yaChocaban.get(k) ?? 0) + 1e-6) {
        sirve = false;
        break;
      }
    }
    if (sirve) return { pieza: uid, medida: m, valor, grafo: r.grafo, nombre: r.nombre };
  }
  return null;
}

/** Lo que cambia el resultado de una revisión: dónde están las piezas, su forma y sus uniones. El nombre y la pintura, no. */
export function firmaDeRevision(grafo: Readonly<GrafoVehiculo>): string {
  return JSON.stringify([grafo.piezas.map(({ nombre: _n, color: _c, material: _m, ...p }) => p), grafo.uniones, grafo.anclaBanco ?? null]);
}

// — Los textos (puros) —

/** «1 mm», «0,7 mm», «100 mm»: los decimales, solo cuando dicen algo. */
export function textoMm(m: number): string {
  const mm = m * 1000;
  const r = Math.round(mm * 10) / 10;
  return `${formatear(r, r >= 100 || Number.isInteger(r) ? 0 : 1)} mm`;
}

export const textoGrados = (g: number): string => `${formatear(g, 0)}°`;

/** «Perno 3 se mete 1 mm en Biela 3: el perno mide 22 mm y el agujero 20 mm.» */
export function textoChoque(grafo: GrafoVehiculo, def: BuscarDef, c: ChoqueVisto): string {
  const n = (u: Uid) => nombreCortoDe(grafo, def, u);
  const otra = c.cual.uid === c.a ? c.b : c.a;
  const cuando = c.grados ? ` al girar ${textoGrados(c.grados)}` : '';
  // Cuando la medida es de un eje en su agujero, lo que sobra se reparte a los dos lados: se dice con los dos diámetros.
  const medidas = c.noCabe ? `: ${conArticulo(n(c.noCabe.entra))} mide ${textoMm(c.noCabe.diametroEntraM)} y el agujero ${textoMm(c.noCabe.diametroAgujeroM)}` : '';
  return `${n(c.cual.uid)} se mete ${c.aproximado ? 'más o menos ' : ''}${textoMm(c.seMeteM)} en ${n(otra)}${cuando}${medidas}.`;
}

/** «Dejar el largo del Eje chico en 75 mm»: con qué medida se arregla. */
export function textoArreglo(grafo: GrafoVehiculo, def: BuscarDef, a: Arreglo): string {
  const n = nombreCortoDe(grafo, def, a.pieza);
  const que = a.medida.id === 'diametro' ? conArticulo(n) : `el ${a.medida.nombre.toLowerCase()} ${conArticulo(n, true)}`;
  return `Dejar ${que} en ${formatear(a.valor, 0)} mm`;
}

/** «16 mm entre Pistón y Contrapeso, a 45°», o vacío si no hay nada a menos de 10 cm. */
export function textoJusto(grafo: GrafoVehiculo, def: BuscarDef, j: Revision['justo']): string {
  if (!j) return '';
  return `Lo más justo: ${textoMm(j.distanciaM)} entre ${nombreCortoDe(grafo, def, j.a)} y ${nombreCortoDe(grafo, def, j.b)}${j.grados ? `, a ${textoGrados(j.grados)}` : ''}.`;
}

export const RECORRIDO: Record<Revision['recorrido'], string> = {
  vuelta: `Revisado armado y dando la vuelta completa, cada ${PASO_VUELTA_GRADOS}°.`,
  parte: 'Revisado armado y girando: algo no da la vuelta completa y se miró hasta donde llega.',
  armado: 'Revisado solo como está armado: aquí nada da vueltas.',
};

export const tituloChoques = (n: number): string => (n === 0 ? 'Nada choca' : n === 1 ? '1 choque' : `${n} choques`);

// — La barra —

export type VistaChoques =
  | { estado: 'revisando'; avance: AvanceRevision }
  | {
      estado: 'lista' | 'vieja';
      choques: readonly string[];
      elegido: number;
      /** null: no hay, o todavía se busca. */
      arreglo: string | null;
      justo: string;
      recorrido: string;
    };

export interface AccionesChoques {
  cancelar(): void;
  listo(): void;
  otraVez(): void;
  elegir(i: number): void;
  arreglar(): void;
  verDeCerca(): void;
}

export class BarraChoques {
  readonly caja = nuevo('section', 'bl-choques');
  private readonly titulo = nuevo('h2', 'bl-choques__titulo');
  private readonly cuerpo = nuevo('div', 'bl-choques__cuerpo');
  private readonly progreso = nuevo('progress', 'bl-choques__avance');
  private readonly nota = nuevo('p', 'bl-choques__nota');
  private readonly botones: Record<'arreglar' | 'ver' | 'otra' | 'cancelar' | 'listo', HTMLButtonElement>;
  private firma = '';

  constructor(
    raiz: HTMLElement,
    private readonly acciones: AccionesChoques,
  ) {
    this.caja.setAttribute('aria-label', 'Revisar choques');
    this.caja.dataset.prueba = 'choques';
    this.titulo.setAttribute('role', 'status');
    this.progreso.max = 1;
    this.progreso.setAttribute('aria-label', 'Avance de la revisión');
    this.botones = {
      arreglar: boton('', 'choques-arreglar', acciones.arreglar, true),
      ver: boton('Verlo de cerca', 'choques-ver', acciones.verDeCerca),
      otra: boton('Revisar otra vez', 'choques-otra', acciones.otraVez, true),
      cancelar: boton('Cancelar', 'choques-cancelar', acciones.cancelar),
      listo: boton('Listo', 'choques-listo', acciones.listo),
    };
    const fila = nuevo('div', 'bl-choques__botones');
    fila.append(...Object.values(this.botones));
    this.caja.append(this.titulo, this.progreso, this.cuerpo, this.nota, fila);
    this.caja.hidden = true;
    raiz.append(this.caja);
  }

  mostrar(v: VistaChoques | null): void {
    this.caja.hidden = !v;
    if (!v) return;
    const d = this.caja.dataset;
    d.estado = v.estado;
    const revisando = v.estado === 'revisando';
    const vieja = v.estado === 'vieja';
    const n = revisando ? 0 : v.choques.length;
    this.progreso.hidden = !revisando;
    this.cuerpo.hidden = revisando || n === 0;
    const b = this.botones;
    b.cancelar.hidden = !revisando;
    b.listo.hidden = revisando;
    b.otra.hidden = !vieja;
    b.ver.hidden = revisando || vieja || n === 0;
    b.arreglar.hidden = revisando || vieja || !v.arreglo;
    if (revisando) {
      delete d.n;
      this.progreso.value = v.avance.parte;
      const van = v.avance.choques;
      this.titulo.textContent = 'Revisando…';
      this.nota.textContent = van ? `${van} ${van === 1 ? 'choque' : 'choques'} hasta ahora.` : '';
      this.nota.hidden = !van;
      this.firma = '';
      return;
    }
    d.n = String(n);
    this.titulo.textContent = tituloChoques(n);
    if (v.arreglo) b.arreglar.textContent = v.arreglo;
    this.nota.hidden = false;
    this.nota.textContent = vieja ? 'El vehículo cambió: esto es de antes.' : [n ? '' : v.justo, v.recorrido].filter(Boolean).join(' ');
    this.pintarFilas(v.choques, v.elegido, vieja);
  }

  /** Se rehace solo si cambió la lista: así no se pierde el foco ni lo que se bajó en ella. */
  private pintarFilas(choques: readonly string[], elegido: number, vieja: boolean): void {
    const firma = choques.join('\n');
    if (firma !== this.firma) {
      this.firma = firma;
      this.cuerpo.replaceChildren(
        ...choques.map((texto, i) => {
          const fila = nuevo('button', 'bl-choque', texto);
          fila.type = 'button';
          fila.dataset.i = String(i);
          fila.addEventListener('click', () => this.acciones.elegir(i));
          return fila;
        }),
      );
    }
    [...this.cuerpo.children].forEach((f, i) => {
      (f as HTMLButtonElement).disabled = vieja;
      f.setAttribute('aria-pressed', String(i === elegido));
    });
  }
}
