// Taller (editor-construccion), capa `mesa` (F17, D-148): la mesa de detalle. Es el mismo taller mirando un solo conjunto: el mismo grafo y el mismo Deshacer, con lo de afuera
// escondido, pasos de 25 mm y el piso de Deshacer en el paso con que se entró. Aquí también va el conjunto entero en la mano, para montarlo. La pantalla la pone `ponerPantallaMesa`.
import { Box3, Vector3 } from 'three';
import { cajaPieza, cajaVehiculo, type BuscarDef } from '../../vehiculo/geometria';
import type { DefinicionPieza } from '../../contratos/catalogo';
import { radioAcopleM } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { DiferenciaStats } from '../../contratos/stats';
import { PASO_MOVER_MESA_M, type MesaDeTaller } from '../../contratos/seleccion';
import { papelDeTipo } from '../../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { Escena } from '../../render/escena';
import type { IdVista } from '../../render/vistas-taller';
import { diferenciaGrafos } from '../../stats/calculo';
import { nuevoUid, type MesaDelModelo, type ModeloVehiculo } from '../../vehiculo/modelo';
import { candidataEnSuelo, conQueChoca, controlesDe, puntosLibres, type Candidata } from '../candidata';
import { conEngranes } from '../conectores/candidatas';
import { ManoEncaje, sueloBajoRayo, type PunteroMano } from '../conectores/mano';
import { esFemenino, nombreCortoDe } from '../conectores/nombres';
import type { PantallaMano } from '../conectores/taller-mano';
import { candidataEnSuperficie, deslizarSobreCara } from '../encaje-superficie';
import { nombreNuevoConjunto, nuevoIdConjunto, unidoA } from '../mesa/conjuntos';
import { basesDeConjunto, defEnLaMano, lugarDeMesa, deConjunto, montarConjunto, montarPieza, primeraEnMesa, textoNoVaAhi, TIPO_CONJUNTO, vaEnLaMesa, type MontajeConjunto } from '../mesa/montar';
import type { PiezaCopiada } from '../copiar';
import { seleccionDePiezas, type ResultadoAccion } from '../seleccion';
import type { PuntoEnVehiculo } from '../../vehiculo/geometria';
import { TallerCamaraGrupo } from './camara-grupo';
import type { HojaDeAntes, OyentesTaller } from './tipos';
import { DURACION_TOQUE_MS, extrasDeHoja, MOVIMIENTO_TOQUE_PX } from './tipos';
import { conVivasNuevas } from './vivos';

/** Cómo se salió de la mesa, para lo que dice la pantalla. */
export type SalidaMesa =
  /** No quedó ninguna pieza: no hay nada que volver a poner. */
  | { tipo: 'vacia' }
  /** Ya estaba unido (o es todo el vehículo): sigue en su sitio. `cambios`: los pasos hechos adentro. */
  | { tipo: 'sitio'; conjunto: string; nombre: string; cambios: number }
  /** Es nuevo: va entero en la mano, listo para montarse. */
  | { tipo: 'mano'; conjunto: string; nombre: string }
  /** Quedó al lado del vehículo, sin unir. */
  | { tipo: 'suelto'; conjunto: string; nombre: string }
  /** Se montó. */
  | { tipo: 'montado'; conjunto: string; nombre: string }
  /** Deshacer se llevó el conjunto entero. */
  | { tipo: 'deshizo'; conjunto: string; nombre: string };

/** La mesa abierta, como la muestra la pantalla. */
export interface VistaMesa {
  conjunto: string;
  nombre: string;
  piezas: PiezaColocada[];
  /** Dónde está el centro de la mesa y su altura, en m. */
  lugar: Vec3;
  /** Lo que ocupa el conjunto; vacía sin piezas. */
  caja: Box3;
}

export interface PantallaMesa {
  /** La mesa se abrió, cambió o se cerró (null). */
  alCambiar(v: VistaMesa | null): void;
  alSalir(s: SalidaMesa): void;
}

/** Con el dedo, la pieza va por encima de la yema para que se vea, en px (`MesaDetalle.md` F2). */
export const ALTO_SOBRE_DEDO_PX = 64;
/** Dos toques seguidos en el mismo conjunto lo abren en la mesa, en ms. */
const DOBLE_TOQUE_MS = 400;
/** Y a qué distancia uno del otro, en px. */
const LEJOS_PX = 24;
/** Lo que se ve de una mesa vacía, en m: caben un motor de un cilindro y sus manos. */
const MESA_VACIA_M = 0.45;
/** A qué distancia de lo que ya está cae el bloque que se pone después, en m. */
const AL_LADO_M = 0.05;
/** Hasta qué medida un conjunto se encuadra más de cerca, en m, y cuánto de él entra en el encuadre. */
const CHICO_M = 0.2;
const ACERCAR_LO_CHICO = 0.68;

/** Piezas ya puestas que van en la mano: un conjunto que se monta (F17) o lo que se separa (F18, capa `separar`). */
export interface EnMano {
  /** El conjunto que se monta; null si se separa. */
  id: string | null;
  nombre: string;
  uids: ReadonlySet<Uid>;
  base: Uid;
  /** F18: es una sola pieza y va con su tipo, no como un grupo. */
  sola: boolean;
  /** Lo que lleva la hoja de la mano: así se sabe si sigue siendo la misma. */
  copia: PiezaCopiada;
  montaje: (MontajeConjunto & { /** Está justo donde estaba. */ enSitio?: boolean; /** Apoyado en el suelo, sin unirse. */ enSuelo?: boolean }) | null;
}

/** Gira la mano hasta dejarla como estaba la pieza: `girar` suma por delante, así que Z, Y y X dan su giro. */
export function girarComo(mano: ManoEncaje | null, rotacion: Vec3): void {
  for (const [eje, i] of [['z', 2], ['y', 1], ['x', 0]] as const) if (rotacion[i]) mano?.girar(rotacion[i]!, eje);
}

/** ¿Cae sola en la mesa? La primera pieza, que no tiene a qué unirse; y el bloque de un motor que se empezó por otra pieza, que tampoco. Pura. */
export function caeSola(tipo: string, suyas: readonly PiezaColocada[]): boolean {
  const papeles = suyas.map((p) => papelDeTipo(p.tipo));
  return suyas.length === 0 || (papelDeTipo(tipo) === 'bloque' && papeles.some((x) => x !== null) && !papeles.includes('bloque'));
}

/** Las piezas que se encuadran. De un motor con su tanque, el motor: el tanque es varias veces más grande y lo dejaría chico. Pura. */
export function aEncuadrar(piezas: readonly PiezaColocada[], def: BuscarDef): PiezaColocada[] {
  const hayMotor = piezas.some((p) => papelDeTipo(p.tipo) !== null);
  return piezas.filter((p) => !hayMotor || !def(p.tipo)?.combustible);
}

export abstract class TallerMesa extends TallerCamaraGrupo {
  private pantallaMesa: PantallaMesa | null = null;
  /** La definición del conjunto que va en la mano; la lee el buscador que recibe toda la cadena. */
  protected readonly alias: { def: DefinicionPieza | null };
  protected enMano: EnMano | null = null;
  protected lugar: Vec3 = [0, 0, 0];
  /** La mesa que se cerró sin avisar, por si se vuelve a ella. */
  private enPausa: { mesa: MesaDeTaller; delModelo: MesaDelModelo; grafo: GrafoVehiculo } | null = null;
  /** El conjunto no existía al abrir la mesa. */
  private nuevo = false;
  /** El conjunto llegó a tener una pieza desde que se abrió. */
  private tuvoPiezas = false;
  /** El modo espejo, como está afuera: adentro no actúa. */
  private espejoAfuera = false;
  private ultimoToque: { conjunto: string; t: number; x: number; y: number } | null = null;
  private vistaDeMano: { de: GrafoVehiculo; clave: string; grafo: GrafoVehiculo } | null = null;
  /** Dónde está el dedo que lleva la pieza, en px de la ventana. */
  private dedo: { x: number; y: number } | null = null;

  constructor(modelo: ModeloVehiculo, def: BuscarDef, escena: Escena, oyentes: OyentesTaller) {
    const alias: { def: DefinicionPieza | null } = { def: null };
    super(modelo, (tipo) => (tipo === TIPO_CONJUNTO ? (alias.def ?? undefined) : def(tipo)), escena, oyentes);
    this.alias = alias;
    modelo.alCambiar(() => this.alCambiarModeloEnMesa());
    this.sel.ponerOyentes({ abrirMesa: (id) => this.abrirMesa(id) });
    // En captura: con el primer toque sale el gizmo justo ahí, y se quedaría con el segundo.
    if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => this.alSegundoToque(e), true);
  }

  ponerPantallaMesa(p: PantallaMesa): void {
    this.pantallaMesa = p;
  }

  /** El conjunto abierto, o null. */
  get mesaAbierta(): string | null {
    return this.mesa?.conjunto ?? null;
  }

  /** El conjunto que va entero en la mano, o null. */
  get conjuntoEnMano(): string | null {
    return this.enMano?.id ?? null;
  }

  /** Por qué no se puede montar ahí, en palabras del jugador; null si se puede o no hay nada en la mano. */
  get motivoDeMontaje(): { motivo: 'base' | 'choca'; texto: string } | null {
    const m = this.enMano?.montaje;
    if (!m?.motivo) return null;
    const g = this.modelo.vista as GrafoVehiculo;
    return m.motivo === 'base' ? { motivo: 'base', texto: this.enMano!.id === null ? 'Aquí no: no toca ningún botón ni agujero. Gíralo, o déjalo en el suelo' : textoNoVaAhi(g, this.enMano!.id) } : { motivo: 'choca', texto: `No cabe aquí: chocaría con ${m.con ? nombreCortoDe(g, this.def, m.con) : 'otra pieza'}. Muévelo o gíralo` };
  }

  /** Dónde está el dedo que lleva la pieza en la mesa, para dibujar la guía hasta ella; null con ratón o sin pieza. */
  get dedoEnMesa(): { x: number; y: number } | null {
    return this.mesa && this.conMano && this.candidata ? this.dedo : null;
  }

  // ——— Abrir y cerrar ———

  /** K: qué hace ahora (abrir, salir o nada). */
  get teclaMesa(): 'abrir' | 'salir' | null {
    if (!this.activo) return null;
    if (this.mesa) return 'salir';
    if (this.enMano && this.enMano.id === null) return null;
    return this.enMano || this.sel.conjunto || this.sel.seleccion.tipo === 'nada' ? 'abrir' : null;
  }

  /** Abre en la mesa ese conjunto o, con null, una mesa vacía para uno nuevo. No cambia el vehículo. */
  abrirMesa(id: string | null): ResultadoAccion {
    if (!this.activo) return { ok: false, motivo: 'Vuelve al taller para abrir la mesa.' };
    const g = this.modelo.vista as GrafoVehiculo;
    const c = id === null ? null : g.conjuntos?.find((x) => x.id === id);
    if (id !== null && !c) return { ok: false, motivo: 'Ese conjunto ya no está.' };
    if (this.mesa) this.cerrarMesa({ callado: true });
    this.soltarTodo();
    const conjunto = c?.id ?? nuevoIdConjunto(g);
    const caja = this.cajaDe(g.piezas.filter((p) => p.conjunto === conjunto).map((p) => p.uid));
    this.nuevo = !c;
    this.tuvoPiezas = !!c;
    const m = caja.getCenter(new Vector3());
    this.lugar = caja.isEmpty() ? lugarDeMesa(g, this.def) : [m.x, caja.min.y, m.z];
    this.espejoAfuera = this.espejo;
    this.espejo = false;
    this.modelo.abrirMesa({ id: conjunto, nombre: c?.nombre ?? nombreNuevoConjunto(g) });
    this.ponerMesa({ conjunto, pasoM: PASO_MOVER_MESA_M, pasoDeEntrada: this.modelo.historial.indice });
    this.escena.enfocar(this.cajaDeTrabajo(), true);
    return { ok: true };
  }

  /**
   * Vuelve al vehículo. Un conjunto que ya estaba unido sigue en su sitio; uno nuevo pasa entero a la mano; uno que quedó sin unir se queda al lado. `callado`: sin mano y sin
   * avisar (al probar, al abrir un plano o al pasar a otro conjunto).
   */
  cerrarMesa(op: { callado?: boolean; deshizo?: boolean } = {}): SalidaMesa | null {
    const mesa = this.mesa;
    if (!mesa) return null;
    const v = this.vistaMesa()!;
    const cambios = Math.max(0, this.modelo.historial.indice - mesa.pasoDeEntrada);
    this.elegir(null);
    this.fijarMesa(null);
    const delModelo = this.modelo.cerrarMesa();
    this.enPausa = op.callado && delModelo ? { mesa, delModelo, grafo: this.modelo.vista as GrafoVehiculo } : null;
    this.sel.fijarMesa(null);
    this.espejo = this.espejoAfuera;
    this.dedo = null;
    this.escena.aislarPiezas(null);
    this.refrescar();
    this.pantallaMesa?.alCambiar(null);
    const g = this.modelo.vista as GrafoVehiculo;
    const de = { conjunto: v.conjunto, nombre: v.nombre };
    let s: SalidaMesa;
    if (op.deshizo) s = { tipo: 'deshizo', ...de };
    else if (!v.piezas.length) s = { tipo: 'vacia' };
    else if (v.piezas.length === g.piezas.length || unidoA(g, v.conjunto).length) s = { tipo: 'sitio', ...de, cambios };
    else s = { tipo: this.nuevo && !op.callado ? 'mano' : 'suelto', ...de };
    // El conjunto va en la mano y el vehículo es donde se busca su sitio; lo demás se encuadra junto.
    const afuera = s.tipo === 'mano' ? cajaVehiculo({ ...g, piezas: g.piezas.filter((p) => p.conjunto !== v.conjunto) }, this.def) : cajaVehiculo(g, this.def);
    if (!op.callado) this.escena.enfocar(afuera, true);
    if (s.tipo === 'mano') {
      if (!this.tomarConjunto(v.conjunto)) s = { tipo: 'suelto', ...de };
    } else if (v.piezas.length && !op.callado && !op.deshizo) this.sel.elegir(seleccionDePiezas(v.piezas.map((p) => p.uid)));
    if (!op.callado) this.pantallaMesa?.alSalir(s);
    return s;
  }

  /**
   * Vuelve a la mesa que cerró la prueba, como estaba: con su piso de Deshacer, y nueva si lo era. Es la vuelta de ver girar el conjunto en el banco («Verlo girar»); no hace
   * nada si mientras tanto cambió el vehículo.
   */
  reanudarMesa(conjunto: string): boolean {
    const p = this.enPausa;
    this.enPausa = null;
    if (!p || this.mesa || !this.activo || p.mesa.conjunto !== conjunto || p.grafo !== this.modelo.vista) return false;
    this.espejoAfuera = this.espejo;
    this.espejo = false;
    this.modelo.reanudarMesa(p.delModelo);
    this.ponerMesa(p.mesa);
    return true;
  }

  private ponerMesa(mesa: MesaDeTaller): void {
    this.fijarMesa(mesa);
    this.sel.fijarMesa(mesa.conjunto);
    this.escena.aislarPiezas((p) => p.conjunto === mesa.conjunto);
    this.refrescar();
    this.contarMesa();
  }

  /** Rehacer después de que Deshacer cerró la mesa: vuelve la pieza y se abre otra vez. */
  rehacerMesa(conjunto: string): void {
    this.modelo.rehacer();
    if (this.modelo.vista.conjuntos?.some((c) => c.id === conjunto)) this.abrirMesa(conjunto);
  }

  nombrarConjuntoAbierto(nombre: string): boolean {
    const ok = !!this.mesa && this.modelo.nombrarConjunto(this.mesa.conjunto, nombre);
    if (ok) this.contarMesa(nombre);
    return ok;
  }

  private nombrePendiente: string | null = null;

  /** La mesa como está ahora; null cerrada. */
  vistaMesa(): VistaMesa | null {
    if (!this.mesa) return null;
    const g = this.modelo.vista as GrafoVehiculo;
    const conjunto = this.mesa.conjunto;
    const piezas = g.piezas.filter((p) => p.conjunto === conjunto);
    return { conjunto, nombre: g.conjuntos?.find((c) => c.id === conjunto)?.nombre ?? this.nombrePendiente ?? nombreNuevoConjunto(g), piezas, lugar: this.lugar, caja: this.cajaDe(piezas.map((p) => p.uid)) };
  }

  private contarMesa(pendiente: string | null = null): void {
    this.nombrePendiente = pendiente?.replace(/\s+/g, ' ').trim() ?? null;
    this.pantallaMesa?.alCambiar(this.vistaMesa());
  }

  private alCambiarModeloEnMesa(): void {
    const g = this.modelo.vista;
    // Con lo que se separa en la mano, cualquier cambio (Deshacer) lo deja sin piso: vuelve a su sitio.
    if (this.enMano && (this.enMano.id === null || !g.piezas.some((p) => p.conjunto === this.enMano!.id))) return this.elegir(null);
    if (!this.mesa) return;
    const v = this.vistaMesa()!;
    if (v.piezas.length) this.tuvoPiezas = true;
    // Deshacer se llevó la última pieza: la mesa se cierra y ofrece rehacer. Quitarla a mano la deja abierta y vacía.
    else if (this.tuvoPiezas && this.modelo.puedeRehacer()) return void this.cerrarMesa({ deshizo: true });
    this.pantallaMesa?.alCambiar(v);
  }

  /** Hace algo (la foto del plano) con el vehículo entero a la vista, aunque la mesa esté abierta o lleve un conjunto en la mano, y lo deja como estaba. */
  conTodoALaVista<T>(hacer: () => T): T {
    if (!this.quienSeVe()) return hacer();
    this.escena.aislarPiezas(null);
    try {
      return hacer();
    } finally {
      this.escena.aislarPiezas(this.quienSeVe());
    }
  }

  // ——— Lo de afuera no se ve ni se toca ———

  /** Qué piezas se ven y se tocan: las de la mesa, y nunca las que van en la mano. Null si son todas. */
  protected quienSeVe(): ((p: PiezaColocada) => boolean) | null {
    const mesa = this.mesa?.conjunto;
    const llevo = this.enMano?.uids;
    if (mesa === undefined && !llevo) return null;
    return (p) => (mesa === undefined || p.conjunto === mesa) && !llevo?.has(p.uid);
  }

  protected override grafoALaVista(): GrafoVehiculo {
    const g = this.modelo.vista as GrafoVehiculo;
    const clave = `${this.mesa ? `mesa:${this.mesa.conjunto}` : ''}${this.enMano ? `mano:${[...this.enMano.uids].join()}` : ''}`;
    if (!clave) return g;
    // El mismo objeto mientras no cambie el vehículo: el encaje recuerda lo que midió de cada uno.
    if (this.vistaDeMano?.de !== g || this.vistaDeMano.clave !== clave) {
      const piezas = g.piezas.filter(this.quienSeVe()!);
      // Lo que va en la mano ya no ocupa sus puntos.
      const uniones = this.enMano ? g.uniones.filter((u) => !this.enMano!.uids.has(u.a.pieza) && !this.enMano!.uids.has(u.b.pieza)) : g.uniones;
      this.vistaDeMano = { de: g, clave, grafo: { ...g, piezas, uniones } };
    }
    return this.vistaDeMano.grafo;
  }

  /** Lo que se encuadra: el conjunto (`aEncuadrar`) o, vacía, el centro de la mesa. */
  private cajaDeTrabajo(): Box3 {
    const caja = this.cajaDe(aEncuadrar(this.vistaMesa()?.piezas ?? [], this.def).map((p) => p.uid));
    if (!caja.isEmpty()) {
      // Algo de un palmo se acerca más: con el dedo hacen falta unos 44 px por cada 25 mm.
      const t = caja.getSize(new Vector3());
      return Math.max(t.x, t.y, t.z) > CHICO_M ? caja : new Box3().setFromCenterAndSize(caja.getCenter(new Vector3()), t.multiplyScalar(ACERCAR_LO_CHICO));
    }
    const [x, y, z] = this.lugar;
    return new Box3(new Vector3(x - MESA_VACIA_M / 2, y, z - MESA_VACIA_M / 2), new Vector3(x + MESA_VACIA_M / 2, y + MESA_VACIA_M / 2, z + MESA_VACIA_M / 2));
  }

  override verTodo(): void {
    if (!this.mesa) return super.verTodo();
    this.escena.enfocar(this.cajaDeTrabajo(), true);
  }

  override enfocar(): void {
    if (this.mesa && !this.seleccion.length) return this.verTodo();
    super.enfocar();
  }

  override ponerVista(id: IdVista): void {
    if (!this.mesa) return super.ponerVista(id);
    const elegidas = this.herramienta?.tipo === 'pieza' ? new Box3() : this.cajaDe(this.seleccion);
    this.escena.ponerVista(id, elegidas.isEmpty() ? this.cajaDeTrabajo() : elegidas);
  }

  override ponerEspejo(si: boolean): void {
    if (this.mesa) this.espejoAfuera = si;
    else super.ponerEspejo(si);
  }

  override activar(si: boolean): void {
    if (!si) {
      this.cerrarMesa({ callado: true });
      if (this.enMano) this.elegir(null);
    }
    super.activar(si);
  }

  override soltarTodo(): void {
    // La de antes ya no cuenta: solo se vuelve a la mesa que estaba abierta al empezar la prueba.
    this.enPausa = null;
    this.cerrarMesa({ callado: true });
    super.soltarTodo();
  }

  override subirNivel(): boolean {
    if (super.subirNivel()) return true;
    return this.mesa ? (this.cerrarMesa(), true) : false;
  }

  /** Adentro, la vista previa del gizmo es la pieza y su lectura en mm: las cifras del vehículo entero no se recalculan en cada movimiento. */
  protected override previaGizmo(p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean } | null): void {
    if (!this.mesa || !p) return super.previaGizmo(p);
    const cuales = new Set(p.piezas);
    this.escena.mostrarFantasmaGrupo(p.grafo.piezas.filter((x) => cuales.has(x.uid)), this.def, p.valida);
  }

  // ——— Dos toques en un conjunto lo abren ———

  protected override alSubir(e: PointerEvent): void {
    const a = this.abajo;
    const corto = !!a && a.id === e.pointerId && Math.hypot(e.clientX - a.x, e.clientY - a.y) <= MOVIMIENTO_TOQUE_PX && performance.now() - a.t <= DURACION_TOQUE_MS;
    const libre = corto && this.activo && !this.mesa && !this.herramienta && !e.shiftKey && !this.sel.eligiendoMas;
    super.alSubir(e);
    const id = libre && !this.herramienta ? this.sel.conjunto : null;
    this.ultimoToque = id ? { conjunto: id, t: performance.now(), x: e.clientX, y: e.clientY } : null;
  }

  private alSegundoToque(e: PointerEvent): void {
    const a = this.ultimoToque;
    this.ultimoToque = null;
    if (!a || this.mesa || this.sel.conjunto !== a.conjunto || performance.now() - a.t > DOBLE_TOQUE_MS || Math.hypot(e.clientX - a.x, e.clientY - a.y) > LEJOS_PX) return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    this.abrirMesa(a.conjunto);
  }

  // ——— La pieza en la mano ———

  override ponerPantallaMano(p: PantallaMano): void {
    super.ponerPantallaMano(p);
    this.mano = this.nuevaMano();
  }

  protected nuevaMano(): ManoEncaje {
    return new ManoEncaje(() => this.grafoALaVista(), this.def, () => this.alturaDelSuelo, () => !!this.mesa);
  }

  protected override get llevaPuestas(): boolean {
    return this.enMano !== null;
  }

  /** La altura donde se apoya lo que queda suelto: el suelo del taller o el piso de la mesa, en m. */
  protected override get alturaDelSuelo(): number {
    return this.mesa ? this.lugar[1] : 0;
  }

  /**
   * F18 (D-165, `KitEtapas.md`): dónde queda una pieza que se suelta en ese punto de la pantalla sin unirse a nada: en el suelo o en el piso de la mesa, con su giro y
   * sus medidas. Null si ahí no hay suelo o si todavía no hay ninguna puesta (la primera va a su lugar).
   */
  sueltaEn(pieza: PiezaColocada, x: number, y: number): Candidata | null {
    const { origen, dir } = this.escena.rayoPantalla(x, y);
    const donde = sueloBajoRayo({ origen, dir }, this.alturaDelSuelo);
    const d = this.def(pieza.tipo);
    if (!donde || !d || !this.piezasALaVista || (this.mesa && !vaEnLaMesa(d))) return null;
    const { uid: _u, tipo, posicion: _p, rotacion, enGrilla: _g, conjunto: _c, gemela: _m, ...extras } = pieza;
    const fino = this.mesa !== null || vaEnLaMesa(d);
    return candidataEnSuelo(this.grafoALaVista(), this.def, tipo, new Vector3(donde.x, 0, donde.z), rotacion, extras, { alturaM: this.alturaDelSuelo, ...(fino ? { pasoM: PASO_MOVER_MESA_M } : {}) });
  }

  /** Deja esa candidata suelta, en un paso de Deshacer. */
  dejarSuelta(c: Candidata): void {
    const uid = nuevoUid(this.modelo.vista as GrafoVehiculo, c.pieza.uid.replace(/\d+$/, ''));
    this.modelo.colocar({ ...c.pieza, uid }, [], c.controles.map((k) => ({ ...k, pieza: uid })));
  }

  protected override get conEncaje(): boolean {
    return this.conMano && this.grafoALaVista().piezas.length > 0;
  }

  protected override get piezasALaVista(): number {
    return this.grafoALaVista().piezas.length;
  }

  protected override libresOrdenados(): PuntoEnVehiculo[] {
    return puntosLibres(this.grafoALaVista(), this.def);
  }

  protected override punteroEn(x: number, y: number): PunteroMano {
    // F18: lo que se jala con el dedo también va por encima de la yema.
    if ((!this.mesa && this.enMano?.id !== null) || this.ultimoTipoPuntero !== 'touch') {
      this.dedo = null;
      return super.punteroEn(x, y);
    }
    // Llevada con el dedo va por encima; un toque suelto señala justo donde toca.
    const llevando = this.punteros.size > 0;
    this.dedo = llevando ? { x, y } : null;
    return super.punteroEn(x, llevando ? y - ALTO_SOBRE_DEDO_PX : y);
  }

  protected override elegir(h: HojaDeAntes): void {
    const esLaMisma = !!this.enMano && h?.tipo === 'pieza' && h.copia === this.enMano.copia;
    if (this.mesa && h?.tipo === 'pieza' && !esLaMisma) {
      const d = this.def(h.id);
      if (!vaEnLaMesa(d)) {
        this.oyentes.alAviso('Esa pieza va en el vehículo: sal de la mesa para ponerla.');
        return this.elegir(null);
      }
      if (caeSola(h.id, this.grafoALaVista().piezas)) return this.ponerPrimera(h.id, extrasDeHoja(h));
    }
    const tenia = this.enMano;
    if (tenia && !esLaMisma) {
      this.enMano = null;
      super.elegir(h);
      this.alias.def = null;
      this.escena.mostrarFantasmaGrupo(null, this.def, true);
      this.escena.aislarPiezas(this.quienSeVe());
      if (tenia.id === null) return this.alDevolver();
      if (this.activo && h === null && this.modelo.vista.piezas.some((p) => p.conjunto === tenia.id) && !unidoA(this.modelo.vista as GrafoVehiculo, tenia.id!).length) {
        // Queda al lado: que se vea dónde.
        this.escena.enfocar(cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def), true);
        this.pantallaMesa?.alSalir({ tipo: 'suelto', conjunto: tenia.id, nombre: tenia.nombre });
      }
      return;
    }
    super.elegir(h);
  }

  /** Lo que se separaba volvió a su sitio (lo cierra la capa `separar`). */
  protected alDevolver(): void {}

  /** La primera pieza cae sola en el centro: no tiene a qué unirse. Con otras en la mesa, al lado de ellas. */
  private ponerPrimera(tipo: string, extras: Parameters<typeof primeraEnMesa>[4]): void {
    const p = primeraEnMesa(this.modelo.vista as GrafoVehiculo, this.def, tipo, this.lugar, extras);
    super.elegir(null);
    if (!p) return;
    const hay = this.vistaMesa()!.caja;
    if (!hay.isEmpty()) {
      const suya = cajaPieza(this.def(tipo)!, p);
      p.posicion = [Math.round((p.posicion[0] + hay.max.x + AL_LADO_M - suya.min.x) * 1e4) / 1e4, p.posicion[1], p.posicion[2]];
    }
    this.modelo.colocar(p, [], controlesDe(p, this.def(tipo)!.categoria));
    this.sel.elegir({ tipo: 'pieza', pieza: p.uid });
    this.escena.enfocar(this.cajaDeTrabajo(), true);
    const nombre = nombreCortoDe(this.modelo.vista as GrafoVehiculo, this.def, p.uid);
    this.oyentes.alAviso(`${esFemenino(nombre) ? 'La' : 'El'} ${nombre} cayó ${hay.isEmpty() ? 'en el centro de la mesa' : 'al lado de lo que ya está'}.`);
  }

  protected override fijarCandidata(c: Candidata | null): void {
    if (this.enMano && c) return this.fijarMontaje(c);
    if (this.enMano) {
      this.enMano.montaje = null;
      this.escena.mostrarFantasmaGrupo(null, this.def, true);
    }
    super.fijarCandidata(this.mesa && c ? this.conLoDeAfuera(c) : c);
  }

  /** La mano solo ve el conjunto: aquí se cuida que la pieza no repita un uid de afuera ni choque con lo que está escondido. */
  private conLoDeAfuera(c: Candidata): Candidata {
    const g = this.modelo.vista as GrafoVehiculo;
    let r = c;
    if (g.piezas.some((p) => p.uid === c.pieza.uid)) {
      const [de, uid] = [c.pieza.uid, nuevoUid(g, c.pieza.uid.replace(/\d+$/, ''))];
      const punta = <E extends { pieza: Uid }>(e: E): E => (e.pieza === de ? { ...e, pieza: uid } : e);
      r = { ...c, pieza: { ...c.pieza, uid }, uniones: c.uniones.map((u) => ({ ...u, a: punta(u.a), b: punta(u.b) })), controles: c.controles.map(punta) };
    }
    if (!r.valida) return r;
    const con = conQueChoca({ piezas: g.piezas.filter((p) => p.conjunto !== this.mesa!.conjunto) }, this.def, r.pieza);
    return con ? { ...r, valida: false, motivo: `no cabe aquí: en el vehículo hay ${nombreCortoDe(g, this.def, con)}` } : r;
  }

  // ——— El conjunto entero en la mano ———

  /** Toma el conjunto entero para montarlo («Montarlo», o al salir de la mesa si es nuevo). false si no tiene por dónde unirse. */
  tomarConjunto(id: string): boolean {
    const g = this.modelo.vista as GrafoVehiculo;
    const nombre = g.conjuntos?.find((c) => c.id === id)?.nombre;
    const base = basesDeConjunto(g, this.def, id)[0];
    const d = nombre && base ? defEnLaMano(g, this.def, id, base, nombre) : null;
    if (!d || !base || !nombre || g.piezas.every((p) => p.conjunto === id)) return false;
    this.elegir(null);
    this.sel.elegir({ tipo: 'nada' });
    this.alias.def = d.def;
    const p = g.piezas.find((x) => x.uid === base)!;
    this.ponerEnMano({ id, nombre, uids: deConjunto(g, id), base, sola: false, copia: { tipo: TIPO_CONJUNTO, nombre, extras: d.extras, rotacion: [...p.rotacion] }, montaje: null });
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') this.apuntar(this.ultimoCursor.x, this.ultimoCursor.y);
    return true;
  }

  /** Pasa a la mano piezas ya puestas: se esconden de donde están y van con su giro. */
  protected ponerEnMano(e: EnMano): void {
    this.enMano = e;
    this.escena.aislarPiezas(this.quienSeVe());
    this.elegir({ tipo: 'pieza', id: e.copia.tipo, copia: e.copia });
    girarComo(this.mano, e.copia.rotacion);
  }

  /** Cómo quedaría el vehículo con lo que va en la mano en esa candidata. */
  protected montajeCon(e: EnMano, c: Candidata, enSuelo: boolean): NonNullable<EnMano['montaje']> {
    const g = this.modelo.vista as GrafoVehiculo;
    const m = e.sola
      ? montarPieza(g, this.def, e.base, c, this.mesa ? g.piezas.filter((p) => p.conjunto !== this.mesa!.conjunto) : [])
      : montarConjunto(g, this.def, e.uids, e.base, c, { suelto: e.id === null || !!this.mano?.suelto, sueloM: enSuelo ? this.alturaDelSuelo : null });
    return { ...m, enSuelo };
  }

  protected fijarMontaje(c: Candidata): void {
    const e = this.enMano!;
    const m = this.montajeCon(e, c, !!this.mano?.resultado?.enSuelo);
    e.montaje = m;
    const motivo = m.ok ? undefined : !e.sola ? this.motivoDeMontaje!.texto : c.valida ? `no cabe aquí: en el vehículo hay ${m.con ? nombreCortoDe(this.modelo.vista as GrafoVehiculo, this.def, m.con) : 'otra pieza'}` : c.motivo;
    this.candidata = { ...c, valida: m.ok, motivo } as Candidata;
    this.destinoCable = null;
    this.pintarMontaje(m);
    this.oyentes.alVistaPrevia(null);
    this.publicarMano();
    this.refrescar();
  }

  protected pintarMontaje(m: NonNullable<EnMano['montaje']>): void {
    this.escena.mostrarFantasmaGrupo(m.piezas, this.def, m.ok);
  }

  override aplicar(fuente: 'raton' | 'toque' | 'teclado' | 'arrastre' = 'raton'): void {
    const e = this.enMano;
    if (!e || e.id === null || this.herramienta?.tipo !== 'pieza') return super.aplicar(fuente);
    const c = this.candidata;
    if (!c?.valida || !e.montaje?.ok) return;
    const guia = this.guiaMano;
    const g = conVivasNuevas(this.modelo.vista, e.montaje.grafo, this.def);
    this.escena.mostrarFantasmaGrupo(null, this.def, true);
    const { enSuelo } = e.montaje;
    if (!this.modelo.aplicarConNombre(g, enSuelo ? `Dejar ${e.nombre} en el suelo` : `Montar ${e.nombre}`)) return;
    this.elegir(null);
    this.sel.elegir(seleccionDePiezas([...e.uids]));
    if (guia && guia !== 'superficie' && c.objetivo) this.avisarEncaje(c, guia);
    // En el suelo ya avisó `elegir`: quedó al lado, sin unir.
    if (!enSuelo) this.pantallaMesa?.alSalir({ tipo: 'montado', conjunto: e.id!, nombre: e.nombre });
  }

  override get diferenciaDeMano(): DiferenciaStats | null {
    const m = this.enMano?.montaje;
    if (!this.enMano) return super.diferenciaDeMano;
    // Se compara con el vehículo sin él: lo que suma al montarse.
    return m?.ok ? diferenciaGrafos(this.grafoALaVista(), m.grafo, this.def) : null;
  }

  /** «Siguiente» con un engranaje al que le faltan unos mm: lo junta hasta que engrana (D-153). Si no puede, pasa de conector como siempre. */
  override siguienteEncaje(paso: 1 | -1): void {
    if (!this.enMano && paso === 1 && this.juntarEngranaje()) return;
    super.siguienteEncaje(paso);
  }

  /** Lo corre por la cara donde se apoya lo justo para que los dientes se toquen: esos mm no caen en la cuadrícula de 25. */
  private juntarEngranaje(): boolean {
    const r = this.conEncaje ? this.mano!.resultado : null;
    const [c, s] = [r?.candidata, r?.superficie];
    if (!r || !c || !s || r.engrane?.caso !== 'faltan') return false;
    const g = this.grafoALaVista();
    const con = g.piezas.find((p) => p.uid === r.engrane!.con)!;
    const n = new Vector3(...s.normal).normalize();
    const centro = new Vector3(...c.pieza.posicion);
    const hacia = new Vector3(...con.posicion).sub(centro);
    hacia.addScaledVector(n, -hacia.dot(n));
    const suma = (radioAcopleM(this.def(con.tipo)?.acople, con) ?? 0) + (radioAcopleM(this.def(c.pieza.tipo)?.acople, c.pieza) ?? 0);
    // El punto de la cara justo debajo de la pieza, que puede no ser el del dedo.
    const bajo = centro.addScaledVector(n, new Vector3(...s.punto).sub(centro).dot(n));
    const donde = deslizarSobreCara(g, this.def, { ...s, punto: bajo.toArray() }, hacia.toArray(), hacia.length() - suma);
    const libre = donde && candidataEnSuperficie(g, this.def, c.pieza.tipo, donde, this.giroNormal, this.extrasCopia());
    if (!libre?.valida) return false;
    const junta = conEngranes(g, this.def, libre);
    if (junta.engrane?.caso !== 'engranan') return false;
    // Queda ahí hasta que el puntero se mueva de verdad.
    this.cursorQuieto = this.ultimoCursor;
    Object.assign(r, { candidata: junta, superficie: donde, engrane: junta.engrane });
    this.mostrarMano(r);
    return true;
  }
}
