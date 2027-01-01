// Nodo `pasos-pieza` (F23 · BL-T23-PASOS, `PasosPieza.md`): los pasos de la pieza elegida. Cuál está elegido, hasta cuál se ve y qué pasó con el último cambio; cambia, apaga, enciende y quita, cada cosa
// en un paso de Deshacer. Lo que se ve es de `pasos-pantalla.ts` y quien los une, `src/arranque/pasos.ts`. Sin DOM ni escena.
import type { Uid } from '../../contratos/comunes';
import type { IdCara, MallaPieza } from '../../contratos/malla';
import type { PasoPieza } from '../../contratos/pasos';
import type { PuntoCara } from '../../contratos/rasgos';
import { esMoldeable } from '../../contratos/seleccion';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { EstadoPasoRehecho } from '../../catalogo/malla/pasos';
import { copiasDe } from '../../catalogo/malla/operaciones/repetir';
import { apagarPaso, huecoSinDetalle, quitarPaso, type ResultadoLista } from '../../catalogo/malla/pasos';
import { contornosDeRasgo } from '../../catalogo/malla/rasgos';
import { dentroDeVueltas } from '../../editor/dibujo/cara';
import { caraBajoRayo, uvDeRayo, type Rayo } from '../../editor/dibujo/marco';
import { contornosRepetidos } from '../../editor/malla/repetir';
import { carasDePasos, detalleDePaso, dibujosSinChoque, estadosDePasos, listaDe, medidasDePaso, nombreDePaso, piezaConLista, ponerMedidaDePaso, sumarMedida, textoNoCabe, textoSinChoque, type FallaPasosPieza, type MedidaDePaso, type PiezaConPasos } from '../../editor/pasos';
import { conMedida } from '../../historial/nombres';
import { masaKg, type BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';

/** Con más que esto, primero se dice «Rehaciendo…» y después se calcula (ms). */
export const TOPE_SIN_AVISO_MS = 100;
/** Cuántas veces se rehace, como mucho, al buscar cuánto cabe. */
const VECES_AL_TANTEAR = 14;

export interface AnfitrionPasos {
  readonly modelo: ModeloVehiculo;
  readonly def: BuscarDef;
  /** Pone el grafo en un paso de Deshacer; el choque de esas piezas puede calcularse después. */
  aplicar(g: GrafoVehiculo, piezas: Uid[], nombre: string): void;
  /** La malla con el choque de siempre, calculado ya; null si todavía no se puede (la física no cargó): entonces se calcula después. */
  conChoque?(m: MallaPieza): MallaPieza | null;
  /** Llama después de que se dibuje lo que hay. */
  despues(f: () => void): void;
}

export interface FilaPaso {
  id: string;
  n: number;
  nombre: string;
  detalle: string;
  estado: EstadoPasoRehecho['estado'];
  /** Va después de «Ver hasta». */
  tenue: boolean;
}

export interface AvisoPasos {
  motivo: 'no-cabe' | 'en-uso' | 'perdido';
  texto: string;
  /** El paso que se ofrece encender. */
  encender?: { id: string; nombre: string };
}

export interface EstadoPasos {
  uid: Uid;
  filas: FilaPaso[];
  pesoKg: number | null;
  /** Lo que cambió el peso con el último cambio, en kg. */
  cambioKg: number | null;
  elegido: FilaPaso | null;
  medidas: MedidaDePaso[];
  puedeApagar: boolean;
  esDibujo: boolean;
  aviso: AvisoPasos | null;
  /** Qué no cuenta al chocar, si algo no cuenta. */
  choque: string | null;
  /** Hasta qué paso se ve, contado desde 1; null, entera. */
  hasta: number | null;
  rehaciendo: boolean;
}

/** Con más caras que esto, el choque de una pieza que no se ha medido puede tardar: se dice antes de empezar. */
const CARAS_CHOQUE_LENTO = 150;

const ahora = () => (typeof performance === 'undefined' ? 0 : performance.now());
const frase = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;

export class ControlPasos {
  private uid: Uid | null = null;
  private id: string | null = null;
  private hastaId: string | null = null;
  private aviso: AvisoPasos | null = null;
  private cambioKg: number | null = null;
  private rehaciendo = false;
  private costoMs = 0;
  /** Lo que tardó el último choque de siempre (VHACD) de la pieza; null, no se sabe. */
  private choqueMs: number | null = null;
  private vistos = new WeakMap<PiezaColocada, EstadoPasoRehecho[]>();
  private caras = new WeakMap<PiezaColocada, ReadonlyMap<IdCara, string>>();
  private cortada: { de: PiezaColocada; id: string; pieza: PiezaColocada } | null = null;
  /** Cambió algo que no es del vehículo. */
  alCambiar: () => void = () => {};

  constructor(private readonly h: AnfitrionPasos) {}

  private get grafo(): GrafoVehiculo {
    return this.h.modelo.vista as GrafoVehiculo;
  }
  /** La pieza que se mira, si sus pasos se pueden ver. */
  get pieza(): PiezaColocada | null {
    const p = this.uid === null ? undefined : this.grafo.piezas.find((x) => x.uid === this.uid);
    return p && esMoldeable(p, this.h.def(p.tipo)) ? p : null;
  }
  get elegido(): string | null {
    return this.id;
  }
  get viendoHasta(): boolean {
    return this.hastaId !== null && this.pieza !== null;
  }

  /** La pieza elegida en el taller, o ninguna. Otra pieza empieza de nuevo. */
  mirar(uid: Uid | null): void {
    if (uid === this.uid) return;
    this.uid = uid;
    this.soltarTodo();
    this.firma = JSON.stringify(listaDe(this.pieza));
  }
  private soltarTodo(): void {
    this.id = this.hastaId = this.aviso = this.cambioKg = null;
    this.choqueMs = null;
    this.cortada = null;
  }

  /** El vehículo cambió por otro lado (Deshacer, otra operación): lo que ya no está se suelta. */
  alCambiarModelo(): void {
    const lista = listaDe(this.pieza);
    if (this.id !== null && !lista.some((x) => x.id === this.id)) this.id = null;
    if (this.hastaId !== null && !lista.some((x) => x.id === this.hastaId)) this.hastaId = null;
    // El choque que llega después no cambia los pasos: lo dicho sigue valiendo.
    const firma = JSON.stringify(lista);
    if (firma === this.firma) return;
    this.firma = firma;
    this.aviso = this.cambioKg = null;
  }
  private firma = '';

  private estadosDe(p: PiezaColocada): EstadoPasoRehecho[] {
    let e = this.vistos.get(p);
    if (!e) {
      const t0 = ahora();
      e = estadosDePasos(p, this.h.def(p.tipo));
      this.costoMs = Math.max(this.costoMs, ahora() - t0);
      this.vistos.set(p, e);
    }
    return e;
  }

  estado(): EstadoPasos | null {
    const p = this.pieza;
    if (!p) return null;
    const lista = listaDe(p);
    const estados = this.estadosDe(p);
    const hasta = this.hastaId === null ? null : lista.findIndex((x) => x.id === this.hastaId) + 1;
    const filas = lista.map((x, i): FilaPaso => ({ id: x.id, n: i + 1, nombre: nombreDePaso(lista, x.id), detalle: detalleDePaso(x), estado: estados[i]?.estado ?? 'bien', tenue: hasta !== null && i >= hasta }));
    const paso = lista.find((x) => x.id === this.id);
    const d = this.h.def(p.tipo);
    return {
      uid: p.uid,
      filas,
      pesoKg: d ? masaKg(d, p) : null,
      cambioKg: this.cambioKg,
      elegido: filas.find((f) => f.id === this.id) ?? null,
      medidas: paso ? medidasDePaso(paso) : [],
      puedeApagar: !!paso && !(paso.tipo === 'girar' && paso.como === undefined),
      esDibujo: paso?.tipo === 'dibujo',
      aviso: this.aviso ?? this.avisoDePerdido(lista, estados),
      choque: p.malla?.choqueAproximado ? textoSinChoque('Esta pieza', dibujosSinChoque(p, d), huecoSinDetalle(p.malla)) : null,
      hasta,
      rehaciendo: this.rehaciendo,
    };
  }

  /** Un paso perdido se dice siempre, con lo que lo trae de vuelta si se sabe. */
  private avisoDePerdido(lista: readonly PasoPieza[], estados: readonly EstadoPasoRehecho[]): AvisoPasos | null {
    const e = estados.find((x) => x.estado === 'perdido' && x.id === this.id) ?? estados.find((x) => x.estado === 'perdido');
    if (e?.estado !== 'perdido') return null;
    const n = lista.findIndex((x) => x.id === e.id) + 1;
    const por = e.por === undefined ? undefined : lista.find((x) => x.id === e.por);
    const cual = `El paso ${n}, ${nombreDePaso(lista, e.id)}, quedó perdido, no borrado`;
    return por?.apagado
      ? { motivo: 'perdido', texto: `${cual}: sale de uno apagado y vuelve solo al encenderlo.`, encender: { id: por.id, nombre: nombreDePaso(lista, por.id) } }
      : { motivo: 'perdido', texto: `${cual}: ${e.motivo ?? 'lo que usaba ya no está'}. Vuelve solo si eso vuelve.` };
  }

  // — Elegir y ver —

  elegir(id: string | null): void {
    if (id !== null && !listaDe(this.pieza).some((x) => x.id === id)) return;
    this.id = id;
    if (this.aviso) this.aviso = null;
    // Uno de los de después: la vista llega hasta él.
    if (id !== null && this.hastaId !== null) {
      const l = listaDe(this.pieza);
      if (l.findIndex((x) => x.id === id) > l.findIndex((x) => x.id === this.hastaId)) this.hastaId = id;
    }
    this.alCambiar();
  }

  /** Ver la pieza hasta el paso `n` (desde 1); null, entera. No cambia el vehículo. */
  verHasta(n: number | null): void {
    this.aviso = null;
    const lista = listaDe(this.pieza);
    this.hastaId = n === null || !lista.length ? null : lista[Math.min(lista.length, Math.max(1, Math.round(n))) - 1]!.id;
    this.alCambiar();
  }

  /** La pieza como se ve ahora: entera, o hasta el paso de «Ver hasta». */
  aLaVista(): PiezaColocada | null {
    const p = this.pieza;
    if (!p || this.hastaId === null) return p;
    if (this.cortada?.de === p && this.cortada.id === this.hastaId) return this.cortada.pieza;
    const lista = listaDe(p);
    const r = piezaConLista(p, this.h.def(p.tipo), lista.slice(0, lista.findIndex((x) => x.id === this.hastaId) + 1));
    const pieza = r.ok ? r.pieza : p;
    this.cortada = { de: p, id: this.hastaId, pieza };
    return pieza;
  }

  private carasDe(p: PiezaColocada): ReadonlyMap<IdCara, string> {
    let c = this.caras.get(p);
    if (!c) this.caras.set(p, (c = carasDePasos(p, this.h.def(p.tipo))));
    return c;
  }

  /** Las caras que hizo el paso elegido, en la pieza que se ve. */
  carasElegidas(): ReadonlySet<IdCara> {
    const p = this.id === null ? null : this.aLaVista();
    if (!p) return new Set();
    return new Set([...this.carasDe(p)].flatMap(([cara, paso]) => (paso === this.id ? [cara] : [])));
  }

  /** El paso que hizo lo que hay bajo ese rayo (en el marco de la pieza), también si pasa por en medio de un agujero. */
  pasoBajo(suya: PiezaColocada, r: Rayo): string | null {
    const p = this.uid === suya.uid ? this.aLaVista() : suya;
    if (!p?.malla) return null;
    const lista = listaDe(p);
    const cara = caraBajoRayo(p.malla, r);
    const de = cara && this.carasDe(p).get(cara.id);
    if (de !== undefined && de !== null) return de;
    // Por un agujero de lado a lado el rayo no toca nada: vale el contorno que cruza, el de más cerca.
    let mejor: { id: string; lejos: number } | null = null;
    const probar = (id: string, x: Extract<PasoPieza, { tipo: 'dibujo' }>['rasgo'], vueltas: readonly (readonly PuntoCara[])[]) => {
      const uv = uvDeRayo(x.plano, r);
      if (!uv || !vueltas.some((v) => dentroDeVueltas([v], uv))) return;
      const lejos = Math.abs(x.plano.origenMm.reduce((s, q, k) => s + (q - r.origen[k]!) * x.plano.normal[k]!, 0));
      if (cara && cara.distanciaMm < lejos) return;
      if (!mejor || lejos < mejor.lejos) mejor = { id, lejos };
    };
    for (const x of lista) {
      if (x.apagado) continue;
      if (x.tipo === 'dibujo') probar(x.id, x.rasgo, [contornosDeRasgo(x.rasgo)[0]!]);
      const d = x.tipo === 'repetir' ? lista.find((y) => y.id === x.que) : undefined;
      if (x.tipo !== 'repetir' || d?.tipo !== 'dibujo') continue;
      const c = copiasDe(x.patron);
      if (c.ok) probar(x.id, d.rasgo, contornosRepetidos({ rasgo: d.rasgo, contorno: contornosDeRasgo(d.rasgo)[0]!, cara: [] }, c.copias.filter((_, i) => i > 0 && !x.saltadas?.includes(i))));
    }
    return (mejor as { id: string } | null)?.id ?? null;
  }

  // — Cambiar —

  /** Hace `f` ya mismo, o después de decir «Rehaciendo…» si se espera que tarde: mientras, se ve la forma de antes. */
  private hacer(f: () => void, veces = 1): void {
    if (this.rehaciendo) return;
    if (this.costoMs * veces <= TOPE_SIN_AVISO_MS) return f();
    this.trasDecirlo(f);
  }
  private trasDecirlo(f: () => void): void {
    this.rehaciendo = true;
    this.alCambiar();
    this.h.despues(() => {
      try {
        f();
      } finally {
        this.rehaciendo = false;
        this.alCambiar();
      }
    });
  }

  private poner(p: PiezaColocada, nueva: PiezaConPasos, nombre: string): void {
    let r = nueva;
    const { malla: suya } = nueva.pieza;
    if (suya && nueva.faltaChoque && this.h.conChoque) {
      // El choque que falta se calcula aquí y no después: la pantalla no se congela sin haberlo dicho.
      if (!this.rehaciendo && (this.choqueMs ?? (suya.caras.length > CARAS_CHOQUE_LENTO ? Infinity : 0)) > TOPE_SIN_AVISO_MS) return this.trasDecirlo(() => this.poner(p, nueva, nombre));
      const t0 = ahora();
      const m = this.h.conChoque(suya);
      this.choqueMs = ahora() - t0;
      if (m) r = { ...nueva, pieza: { ...nueva.pieza, malla: m }, faltaChoque: false };
    }
    const d = this.h.def(p.tipo);
    const antes = d ? masaKg(d, p) : null;
    const g: GrafoVehiculo = structuredClone(this.grafo);
    const { malla, rasgos, pasos } = r.pieza;
    const forma = { ...(malla ? { malla } : {}), ...(rasgos ? { rasgos } : {}), ...(pasos ? { pasos } : {}) };
    g.piezas = g.piezas.map((q) => {
      if (q.uid !== p.uid && !(q.uid === p.gemela && q.gemela === p.uid)) return q;
      const { malla: _m, rasgos: _r, pasos: _p, ...resto } = q;
      return { ...resto, ...structuredClone(forma) };
    });
    this.h.aplicar(g, [p.uid, ...(p.gemela ? [p.gemela] : [])], nombre);
    const q = this.pieza;
    this.aviso = null;
    this.cambioKg = d && q && antes !== null ? masaKg(d, q) - antes : null;
    this.alCambiar();
  }

  private noSePuede(aviso: AvisoPasos): void {
    this.aviso = aviso;
    this.cambioKg = null;
    this.alCambiar();
  }

  medida(id: string): MedidaDePaso | undefined {
    const paso = listaDe(this.pieza).find((x) => x.id === this.id);
    return paso && medidasDePaso(paso).find((m) => m.id === id);
  }

  sumar(id: string, signo: number): void {
    const m = this.medida(id);
    if (m) this.escribir(id, sumarMedida(m, signo));
  }

  /** Pone una medida del paso elegido. Si no cabe, no cambia nada y dice cuánto sí. */
  escribir(id: string, valor: number): void {
    const p = this.pieza;
    const m = this.medida(id);
    const paso = this.id;
    if (!p || !m || paso === null || !Number.isFinite(valor) || Math.abs(valor - m.valor) < 1e-6) return this.alCambiar();
    const def = this.h.def(p.tipo);
    this.hacer(() => {
      const t0 = ahora();
      const r = ponerMedidaDePaso(p, def, paso, id, valor, false);
      this.costoMs = ahora() - t0;
      const lista = listaDe(p);
      if (r.ok) return this.poner(p, r, conMedida(`${nombreDePaso(lista, paso)}: ${m.nombre.toLowerCase()}`, valor, m.unidad).trim());
      const decir = () => {
        const f = ponerMedidaDePaso(p, def, paso, id, valor);
        if (!f.ok) this.noSePuede({ motivo: 'no-cabe', texto: textoNoCabe(lista, paso, m, valor, f) });
      };
      if (this.rehaciendo) decir();
      else this.hacer(decir, VECES_AL_TANTEAR);
    });
  }

  private conLista(p: PiezaColocada, l: ResultadoLista, nombre: string): void {
    const lista = listaDe(p);
    if (!l.ok) {
      const otro = l.otro === undefined ? -1 : lista.findIndex((x) => x.id === l.otro);
      return this.noSePuede({ motivo: 'en-uso', texto: otro >= 0 ? `No se puede: el paso ${otro + 1}, ${nombreDePaso(lista, l.otro!)}, sale de él. Quita ese primero, o apaga este.` : `No se puede: ${l.motivo}.` });
    }
    this.hacer(() => {
      const t0 = ahora();
      const r: PiezaConPasos | FallaPasosPieza = piezaConLista(p, this.h.def(p.tipo), l.lista, { conChoque: true });
      this.costoMs = ahora() - t0;
      if (r.ok) return this.poner(p, r, nombre);
      const cual = r.paso === undefined ? -1 : lista.findIndex((x) => x.id === r.paso);
      this.noSePuede({ motivo: 'no-cabe', texto: `${cual >= 0 ? `Así no sale el paso ${cual + 1}, ${nombreDePaso(lista, r.paso!)}: ${r.motivo}` : frase(r.motivo)}. Quedó como estaba.` });
    });
  }

  /** Apaga el paso (la pieza se hace sin él) o lo enciende. */
  apagar(id: string, apagar: boolean): void {
    const p = this.pieza;
    if (p) this.conLista(p, apagarPaso(listaDe(p), id, apagar), `${apagar ? 'Apagar' : 'Encender'} ${nombreDePaso(listaDe(p), id)}`);
  }

  quitar(id: string): void {
    const p = this.pieza;
    if (p) this.conLista(p, quitarPaso(listaDe(p), id), `Quitar ${nombreDePaso(listaDe(p), id)}`);
  }
}
