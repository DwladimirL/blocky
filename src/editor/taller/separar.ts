// Taller (editor-construccion), capa `separar` (F18, D-164, D-165): jalar lo ya elegido lo separa. El gesto, «Separar» de la barra, «Solo esta», y volver a unir lo que quedó suelto.
// Lo que se va pasa a la mano como un conjunto que se monta (capa `mesa`), con el mismo encaje (D-140). La pantalla la pone `ponerPantallaSeparar`; sin ella solo hay acciones.
import { Box3, Matrix4, Vector3 } from 'three';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { PASO_CUADRICULA_FINO_M } from '../../contratos/conectores';
import { papelDeTipo } from '../../contratos/motor-chico';
import { conLoSoldado, puedeJalar, type EstadoGizmo, type Seleccion } from '../../contratos/seleccion';
import type { DiferenciaStats } from '../../contratos/stats';
import { CELDA_M, type GrafoVehiculo, type PiezaColocada } from '../../contratos/vehiculo';
import type { Escena } from '../../render/escena';
import { diferenciaGrafos } from '../../stats/calculo';
import { cajaPieza, cajaVehiculo, cuaternionDe, type BuscarDef } from '../../vehiculo/geometria';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import type { Candidata } from '../candidata';
import type { PunteroMano } from '../conectores/mano';
import { nucleoUnido } from '../../vehiculo/unido';
import { esFemenino, nombreCortoDe } from '../conectores/nombres';
import { copiarPieza } from '../copiar';
import { basesDe, defEnLaMano, TIPO_CONJUNTO, type MontajeConjunto } from '../mesa/montar';
import { seleccionDePiezas, type ResultadoAccion } from '../seleccion';
import { pasoElUmbral, queSeVa, SOLO_ESTA, soltarGemelas, textoAlJalar, textoKg, textoPiezas, textoSeVa, type LoQueSeVa } from '../separar';
import type { GrupoSuelto } from '../sueltas';
import { girarComo, TallerMesa, type EnMano } from './mesa';
import type { OyentesTaller } from './tipos';
import { conVivasNuevas } from './vivos';

/** En qué va lo que se separa, como lo muestra la pantalla. */
export interface VistaSeparar {
  /** `antes`: todavía no pasa el umbral. `despues`: ya va con el puntero, sin un sitio donde quedar. `conector` y `suelo`: soltarlo ahí lo deja. */
  estado: 'antes' | 'despues' | 'conector' | 'suelo';
  seVa: LoQueSeVa;
  /** Lo que se va y lo que no. */
  texto: string;
  /** Qué pasa al soltar aquí. */
  alSoltar: string | null;
  /** Dónde empezó, en px de la ventana, y si es con el dedo. */
  inicio: { x: number; y: number };
  dedo: boolean;
}

export interface PantallaSeparar {
  /** Se está jalando (o ya no: null). */
  alSeparar(v: VistaSeparar | null): void;
  /** Volvió a su sitio sin cambiar nada. */
  alCancelar(): void;
  /** Quedó suelto o unido, en un solo paso de Deshacer. */
  alSoltar(d: { unida: boolean; texto: string; /** Las relaciones que se apagaron al sacarla. */ apagadas?: number }): void;
}

/** F22 (D-201): quien mueve el mecanismo sin tocar el vehículo. Lo pone `src/arranque/mover-mecanismo.ts`; sin él, jalar separa siempre. */
export interface MoverAlJalar {
  /** Jalan `pieza`, una de lo elegido. true: se queda con el gesto (la mueve, o dice por qué no se mueve); false: se separa. */
  alJalar(pieza: Uid, e: PointerEvent): boolean;
  /** Qué dice la placa de lo elegido, si jalarla no la separa. */
  nota(): string | null;
  /** Esc: true si había algo que cancelar o devolver a su sitio. */
  subirNivel(): boolean;
  /** Todo vuelve a su sitio. */
  cerrar(): void;
}

/** Lo que se está separando. */
interface Separacion {
  seVa: LoQueSeVa;
  tocada: Uid;
  /** Lo elegido al empezar, para dejarlo igual. */
  eleccion: Seleccion;
  solo: boolean;
  /** Pesa más que lo que se queda: en el suelo, el carro pasa a ser ella (D-165). */
  pesaMas: boolean;
}

interface Jalon extends Separacion {
  id: number;
  x: number;
  y: number;
  dedo: boolean;
  /** Pasó el umbral: ya va en la mano. */
  va: boolean;
  /** El movimiento que la despegó, si todavía no se le buscó sitio. */
  falta: PointerEvent | null;
}

/** Cuánto puede tardar «Unir» buscando sitio, en ms. */
const BUSCAR_SITIO_MS = 250;
const MAX_SITIOS = 60;
/** Hasta cuántos pasos se busca suelo libre alrededor. */
const MAX_VUELTAS = 60;
/** De los más cercanos, cuántos se miran para elegir uno que se vea. */
const SITIOS_CERCA = 80;
/** Lo que se aparta del vehículo al dejarlo al lado, en m. */
const AIRE_M = 0.1;

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export abstract class TallerSeparar extends TallerMesa {
  private pantallaSeparar: PantallaSeparar | null = null;
  private mover: MoverAlJalar | null = null;
  private separando: Separacion | null = null;
  private jalon: Jalon | null = null;
  private soloEsta = false;
  /** Lo elegido para lo que vale `soloEsta`. */
  private soloDe = '';
  private viendoSueltas = false;
  /** El montaje ya medido con la diferencia de las cifras. */
  private diferencia: { de: MontajeConjunto | null; valor: DiferenciaStats | null } | null = null;
  private porElegida: { grafo: GrafoVehiculo; clave: string; seVa: LoQueSeVa | null } | null = null;

  private flecha: { de: LoQueSeVa; donde: Vec3 } | null = null;

  constructor(modelo: ModeloVehiculo, def: BuscarDef, escena: Escena, oyentes: OyentesTaller) {
    super(modelo, def, escena, oyentes);
    this.sel.ponerOyentes({
      contextoF18: () => ({ sueltas: this.sueltasALaVista().uids, viendoSueltas: this.viendoSueltas, solo: this.soloDeLoElegido() }),
      accionF18: (id) => {
        if (id === SOLO_ESTA) return this.alternarSoloEsta();
        if (id === 'separar') return this.separar();
        if (id === 'unirSuelta') return this.unirSuelta();
        return id === 'otraSuelta' ? this.otraSuelta() : { ok: false, motivo: 'Todavía no se puede.' };
      },
    });
    this.sel.escuchar(() => {
      if (this.soloEsta && this.claveElegida() !== this.soloDe && !this.separando) this.soloEsta = false;
      if (this.viendoSueltas && !this.separando && !this.grupoElegido()) this.viendoSueltas = false;
    });
    this.escucharJalon();
  }

  ponerPantallaSeparar(p: PantallaSeparar): void {
    this.pantallaSeparar = p;
  }

  ponerMover(m: MoverAlJalar): void {
    this.mover = m;
  }

  /**
   * Lo elegido, si jalarlo puede llevarlo por su movimiento: una pieza, lo soldado o un conjunto entero. Varias elegidas a mano o «lo unido» se separan, como siempre.
   */
  get elegidoParaMover(): readonly Uid[] {
    if (!this.activo || this.herramienta || this.enMano || this.sel.herramienta || this.sel.eligiendoMas || this.sel.dibujando || this.sel.subelemento || this.jalon) return [];
    const uids = this.seleccion;
    if (this.sel.seleccion.tipo === 'pieza') return uids;
    if (this.sel.seleccion.tipo !== 'grupo') return [];
    const primera = this.modelo.vista.piezas.find((p) => p.uid === uids[0]);
    const junto = this.loQueSeIria()?.conjunto != null || (primera?.soldadura && uids.every((u) => this.modelo.vista.piezas.find((p) => p.uid === u)?.soldadura === primera.soldadura));
    return junto ? uids : [];
  }

  /** ¿Hay una pieza en la mano o una herramienta abierta? */
  get conHerramienta(): boolean {
    return !!this.herramienta || !!this.sel.herramienta || !!this.sel.dibujando;
  }

  /** ¿Se está jalando algo ahora? */
  get jalando(): boolean {
    return this.jalon !== null;
  }

  // ——— Qué se va ———

  private claveElegida(): string {
    return this.seleccion.join();
  }

  /** Qué se iría al separar lo elegido, tal como está «Solo esta»; null sin nada elegido. */
  loQueSeIria(): LoQueSeVa | null {
    const grafo = this.modelo.vista as GrafoVehiculo;
    const clave = `${this.claveElegida()}|${this.soloEsta}|${this.mesa?.conjunto ?? ''}`;
    if (this.porElegida?.grafo !== grafo || this.porElegida.clave !== clave) {
      this.porElegida = { grafo, clave, seVa: this.sel.seleccion.tipo === 'punto' ? null : queSeVa(grafo, this.def, this.seleccion, { mesa: this.mesa?.conjunto ?? null, solo: this.soloEsta }) };
    }
    return this.porElegida.seVa;
  }

  /** «Solo esta» encendido o apagado; null si con lo elegido no se iría nada más: ahí no hace falta. */
  private soloDeLoElegido(): boolean | null {
    return this.loQueSeIria()?.cuelgan.length ? this.soloEsta : null;
  }

  /** «25 kg · al jalar se van 3 piezas», para la placa de lo elegido; vacío si no está unido a nada. */
  get notaDeElegida(): string {
    const otra = this.mover?.nota();
    if (otra) return otra;
    const v = this.loQueSeIria();
    return v ? textoAlJalar(v, new Set(v.conjunto !== null ? v.juntas : this.seleccion).size) : '';
  }

  /** Dónde va la flecha que dice que lo elegido se puede jalar (encima de él), o null si ahora no se puede. */
  get dondeJalar(): Vec3 | null {
    if (!this.activo || this.herramienta || this.sel.herramienta || this.sel.subelemento || this.jalon || this.escena.duenoDePoses) return null;
    const v = this.loQueSeIria();
    if (!v?.unida) return null;
    if (this.flecha?.de !== v) {
      const caja = this.cajaDe(v.conjunto !== null ? v.juntas : this.seleccion);
      const c = caja.getCenter(new Vector3());
      this.flecha = { de: v, donde: [c.x, caja.max.y, c.z] };
    }
    return this.flecha.donde;
  }

  private alternarSoloEsta(): ResultadoAccion {
    this.soloEsta = !this.soloEsta;
    this.soloDe = this.claveElegida();
    // La barra y la placa se vuelven a pintar con lo que ahora se iría.
    this.sel.repintar();
    return { ok: true };
  }

  private nombreDe(uid: Uid): string {
    return nombreCortoDe(this.modelo.vista as GrafoVehiculo, this.def, uid);
  }

  private nombreDeLoQueVa(v: LoQueSeVa, tocada: Uid): string {
    if (v.conjunto !== null) return this.modelo.vista.conjuntos?.find((c) => c.id === v.conjunto)?.nombre ?? 'el conjunto';
    return v.van.length === 1 ? this.nombreDe(tocada) : textoPiezas(v.van.length);
  }

  private textoDe(s: Separacion): string {
    const { seVa: v, tocada } = s;
    if (!v.unida) return `${mayuscula(this.nombreDeLoQueVa(v, tocada))} · ${textoKg(v.kg)} · ${v.van.length === 1 ? 'está suelta' : 'están sueltas'}`;
    const piezas = this.modelo.vista.piezas;
    return textoSeVa(v, {
      nombreDe: (u) => this.nombreDe(u),
      tocada,
      esMotor: v.conjunto !== null && piezas.some((p) => p.conjunto === v.conjunto && papelDeTipo(p.tipo) === 'bloque'),
      nombreConjunto: this.nombreDeLoQueVa(v, tocada),
    });
  }

  // ——— Pasarlo a la mano ———

  /** Con qué va en la mano: una sola pieza, con su tipo; varias, como un grupo que se une por `base`. */
  private preparar(v: LoQueSeVa, tocada: Uid): { enMano: EnMano; alias: DefinicionPieza | null } | null {
    const g = this.modelo.vista as GrafoVehiculo;
    const uids = new Set(v.van);
    if (g.piezas.every((p) => uids.has(p.uid) || (this.mesa !== null && p.conjunto !== this.mesa.conjunto))) return null;
    const nombre = this.nombreDeLoQueVa(v, tocada);
    if (v.van.length === 1) {
      const c = copiarPieza(g, this.def, v.van[0]!);
      return c.ok ? { alias: null, enMano: { id: null, nombre, uids, base: v.van[0]!, sola: true, copia: { ...c.copia, nombre }, montaje: null } } : null;
    }
    const bases = basesDe(g, this.def, uids);
    const base = v.conjunto === null && bases.includes(tocada) ? tocada : (bases[0] ?? tocada);
    const d = defEnLaMano(g, this.def, uids, base, nombre);
    if (!d) return null;
    return { alias: d.def, enMano: { id: null, nombre, uids, base, sola: false, copia: { tipo: TIPO_CONJUNTO, nombre, extras: d.extras, rotacion: [...g.piezas.find((p) => p.uid === base)!.rotacion] }, montaje: null } };
  }

  private tomar(s: Separacion): boolean {
    // Lo movido a mano vuelve a su sitio: se separa del vehículo armado.
    this.mover?.cerrar();
    const p = this.preparar(s.seVa, s.tocada);
    if (!p) return false;
    this.separando = s;
    this.diferencia = null;
    this.escena.deUnaVez(() => {
      this.escena.llevarPiezas((this.modelo.vista as GrafoVehiculo).piezas.filter((x) => p.enMano.uids.has(x.uid)), this.def);
      this.alias.def = p.alias;
      this.ponerEnMano(p.enMano);
    });
    return true;
  }

  private ahora(tocada: Uid): Separacion | null {
    const seVa = this.loQueSeIria();
    if (!seVa) return null;
    const g = this.modelo.vista as GrafoVehiculo;
    const quitadas = new Set(seVa.uniones);
    const nucleo = nucleoUnido({ piezas: g.piezas, uniones: g.uniones.filter((u) => !quitadas.has(u.uid)) }, this.def);
    return { seVa, tocada, eleccion: this.sel.seleccion, solo: this.soloEsta, pesaMas: nucleo !== null && seVa.van.includes(nucleo) };
  }

  /** El montaje con lo que cambia al separar: las gemelas que se parten dejan de serlo. En su lugar de antes, el vehículo tal cual. */
  protected override montajeCon(e: EnMano, c: Candidata, enSuelo: boolean): NonNullable<EnMano['montaje']> {
    const m = super.montajeCon(e, c, enSuelo);
    if (e.id !== null) return m;
    const g = this.modelo.vista as GrafoVehiculo;
    const [antes, ahora] = [g.piezas.find((p) => p.uid === e.base)!, m.grafo.piezas.find((p) => p.uid === e.base)!];
    if (new Vector3(...antes.posicion).distanceTo(new Vector3(...ahora.posicion)) < 1e-3 && cuaternionDe(antes.rotacion).angleTo(cuaternionDe(ahora.rotacion)) < 1e-2) return { ...m, ok: true, grafo: g, motivo: null, con: null, enSitio: true };
    if (!m.grafo.piezas.some((p) => p.gemela !== undefined && e.uids.has(p.uid) !== e.uids.has(p.gemela))) return m;
    const grafo = { ...m.grafo, piezas: m.grafo.piezas.map((p) => ({ ...p })) };
    soltarGemelas(grafo, e.uids);
    return { ...m, grafo };
  }

  protected override pintarMontaje(m: NonNullable<EnMano['montaje']>): void {
    const e = this.enMano!;
    if (e.id !== null) return super.pintarMontaje(m);
    const antes = this.modelo.vista.piezas.find((p) => p.uid === e.base)!;
    const ahora = m.piezas.find((p) => p.uid === e.base)!;
    this.escena.moverLlevadas(poseDe(ahora).multiply(poseDe(antes).invert()), { valida: m.ok, enSuelo: !!m.enSuelo });
    this.contar();
  }

  /** Mientras se jala mandan el puntero y la placa: los aros de girar taparían la pieza. Con piezas fuera de su sitio (F22) el gizmo no va: cambiaría el vehículo armado. */
  override estadoGizmo(): EstadoGizmo | null {
    return this.jalon?.va || this.escena.duenoDePoses ? null : super.estadoGizmo();
  }

  protected override limpiarCandidata(): void {
    super.limpiarCandidata();
    if (this.enMano && this.enMano.id === null) this.enMano.montaje = null;
  }

  override get diferenciaDeMano(): DiferenciaStats | null {
    const e = this.enMano;
    if (!e || e.id !== null) return super.diferenciaDeMano;
    if (this.diferencia?.de !== e.montaje) {
      const g = this.modelo.vista as GrafoVehiculo;
      // Mientras no tenga dónde quedar, las cifras son las de lo que se queda.
      const queda = e.montaje?.ok ? e.montaje.grafo : { ...g, uniones: g.uniones.filter((u) => e.uids.has(u.a.pieza) === e.uids.has(u.b.pieza)) };
      this.diferencia = { de: e.montaje, valor: diferenciaGrafos(g, queda, this.def) };
    }
    return this.diferencia.valor;
  }

  // ——— Soltarlo ———

  override aplicar(fuente: 'raton' | 'toque' | 'teclado' | 'arrastre' = 'raton'): void {
    const e = this.enMano;
    const s = this.separando;
    if (!e || e.id !== null || !s) return super.aplicar(fuente);
    const [m, c] = [e.montaje, this.candidata];
    if (!m?.ok || !c) return;
    if (m.enSitio) return this.elegir(null);
    const guia = this.guiaMano;
    const une = m.grafo.uniones.some((u) => e.uids.has(u.a.pieza) !== e.uids.has(u.b.pieza));
    const paso = une && !s.seVa.unida ? 'Unir' : s.seVa.unida ? 'Separar' : 'Mover';
    // D-201: lo que la relacionaba con lo que se queda se apaga, no se borra: Deshacer o encenderla la vuelve a valer.
    const parte = (r: { a: { pieza: Uid }; b: { pieza: Uid }; apagada?: true }) => s.seVa.unida && !r.apagada && e.uids.has(r.a.pieza) !== e.uids.has(r.b.pieza);
    const apagadas = m.grafo.relaciones?.filter(parte).length ?? 0;
    const grafo = apagadas ? { ...m.grafo, relaciones: m.grafo.relaciones!.map((r) => (parte(r) ? { ...r, apagada: true as const } : r)) } : m.grafo;
    this.escena.deUnaVez(() => {
      this.dejar();
      this.enMano = null;
      this.modelo.aplicarConNombre(conVivasNuevas(this.modelo.vista, grafo, this.def), `${paso} ${e.nombre}`);
      this.vaciarMano();
      this.sel.elegir(s.seVa.van.length === s.seVa.juntas.length ? s.eleccion : seleccionDePiezas(s.seVa.van));
    });
    if (une && guia && guia !== 'superficie' && c.objetivo) this.avisarEncaje({ ...c, pieza: m.grafo.piezas.find((p) => p.uid === e.base)! }, guia);
    this.pantallaSeparar?.alSoltar({ unida: une, texto: une ? `Quedó en ${c.objetivo ? this.nombreDe(c.objetivo.pieza) : 'su sitio nuevo'}` : this.textoEnElSuelo(s.seVa, e), apagadas });
  }

  /** El carro es la parte que pesa más (D-165): si lo separado pesa más que lo que se quedó, lo suelto es lo otro, y se dice. */
  private textoEnElSuelo(v: LoQueSeVa, e: EnMano): string {
    if (this.sueltasALaVista().uids.includes(e.base)) return `${mayuscula(e.nombre)} ${this.quedaSuelto(v, e.nombre)} en el suelo`;
    return `${mayuscula(e.nombre)}, en el suelo · pesa más que lo demás: ahora es lo que cuenta como carro`;
  }

  private quedaSuelto(v: LoQueSeVa, nombre: string): string {
    if (v.van.length > 1 && v.conjunto === null) return 'quedan sueltas';
    return `queda ${esFemenino(nombre) ? 'suelta' : 'suelto'}`;
  }

  /** Suelta el puntero y lo que se dibuja del arrastre; no toca la mano. */
  private dejar(): void {
    if (this.jalon) this.escena.dejarGirar(true);
    this.jalon = null;
    this.separando = null;
    this.escena.llevarPiezas(null, this.def);
    this.pantallaSeparar?.alSeparar(null);
  }

  /** Vacía la mano cuando ya no lleva piezas puestas. */
  private vaciarMano(): void {
    this.elegir(null);
    this.alias.def = null;
    this.escena.aislarPiezas(this.quienSeVe());
  }

  /** La mano se vació sin soltarlo (Esc, otra pieza, un cambio del vehículo): todo queda como estaba. */
  protected override alDevolver(): void {
    const s = this.separando;
    this.dejar();
    if (!s) return;
    if (this.herramienta === null && this.activo) {
      this.sel.elegir(s.eleccion);
      this.soloEsta = s.solo;
      this.soloDe = this.claveElegida();
      if (s.solo) this.sel.repintar();
    }
    this.pantallaSeparar?.alCancelar();
  }

  /** Cancela lo que se jala, esté o no pasado el umbral. false si no se jalaba nada. */
  cancelarSeparar(): boolean {
    if (this.enMano && this.enMano.id === null) return (this.elegir(null), true);
    if (!this.jalon) return false;
    this.dejar();
    this.pantallaSeparar?.alCancelar();
    return true;
  }

  override subirNivel(): boolean {
    return this.cancelarSeparar() || !!this.mover?.subirNivel() || super.subirNivel();
  }

  override activar(si: boolean): void {
    if (!si) {
      this.cancelarSeparar();
      this.mover?.cerrar();
    }
    super.activar(si);
  }

  // ——— Jalar ———

  private escucharJalon(): void {
    const lienzo = this.escena.lienzo;
    // En captura y antes que la cámara, como la pieza en la mano: en ese arrastre la cámara no gira.
    (lienzo.parentElement ?? lienzo).addEventListener('pointerdown', (e) => this.empezarAJalar(e as PointerEvent), true);
    if (typeof window === 'undefined') return;
    window.addEventListener('pointermove', (e) => this.jalar(e), true);
    window.addEventListener('pointerup', (e) => this.soltarJalon(e), true);
    window.addEventListener('pointercancel', () => this.jalon && this.cancelarSeparar(), true);
    window.addEventListener('blur', () => this.jalon && this.cancelarSeparar());
  }

  private empezarAJalar(e: PointerEvent): void {
    // Un segundo dedo: era un gesto de la cámara.
    if (this.jalon) return void this.cancelarSeparar();
    const libre = this.activo && !this.herramienta && !this.enMano && !this.sel.herramienta && !this.sel.eligiendoMas && !this.sel.dibujando && !this.sel.subelemento;
    if (!libre || !this.pantallaSeparar || e.target !== this.escena.lienzo || e.button !== 0 || this.punteros.size > 0 || !this.seleccion.length || this.pedidoPieza || this.montando || this.guardando) return;
    const pieza = this.escena.raycastPiezas(e.clientX, e.clientY)?.pieza ?? null;
    if (pieza === null) return;
    const elegidas = conLoSoldado(this.seleccion, this.modelo.vista as GrafoVehiculo, this.mesa?.conjunto ?? null);
    if (!puedeJalar({ pieza, asa: this.escena.asaBajo(e.clientX, e.clientY), elegidas, mayus: e.shiftKey })) return;
    // Con la vista explotada, arrastrar sigue girando la cámara.
    if (this.escena.duenoDePoses === 'explotar') return;
    if (this.elegidoParaMover.length && this.mover?.alJalar(pieza, e)) return;
    const s = this.ahora(pieza);
    if (!s || !this.preparar(s.seVa, pieza)) return;
    this.jalon = { ...s, id: e.pointerId, x: e.clientX, y: e.clientY, dedo: e.pointerType !== 'mouse', va: false, falta: null };
    this.escena.dejarGirar(false);
  }

  private jalar(e: PointerEvent): void {
    const j = this.jalon;
    if (!j || j.id !== e.pointerId) return;
    const [dx, dy] = [e.clientX - j.x, e.clientY - j.y];
    this.ultimoTipoPuntero = e.pointerType;
    if (!j.va) {
      if (!pasoElUmbral(dx, dy, j.dedo)) {
        if (Math.hypot(dx, dy) > 2) this.contar();
        return;
      }
      j.va = true;
      if (!this.tomar(j)) return void this.cancelarSeparar();
      // Despegarla rehace el taller: buscarle sitio queda para el cuadro siguiente, así ninguno de los dos se alarga.
      j.falta = e;
      requestAnimationFrame(() => j.falta === e && this.jalon === j && this.llevarA(e));
      return;
    }
    this.llevarA(e);
  }

  /** Lleva lo que va en la mano a donde está el puntero. */
  private llevarA(e: PointerEvent): void {
    this.jalon!.falta = null;
    this.cursorQuieto = null;
    if (!this.enEscena(e)) {
      this.limpiarCandidata();
      this.escena.moverLlevadas(new Matrix4(), { valida: true, enSuelo: false });
      return this.contar();
    }
    this.apuntar(e.clientX, e.clientY);
    if (!this.candidata) {
      this.escena.moverLlevadas(new Matrix4(), { valida: true, enSuelo: false });
      this.contar();
    }
  }

  private enEscena(e: PointerEvent): boolean {
    const t = document.elementFromPoint(e.clientX, e.clientY);
    return t === this.escena.lienzo || !!t?.closest('.bl-mano-capa, .bl-separar, .bl-jala');
  }

  private soltarJalon(e: PointerEvent): void {
    const j = this.jalon;
    if (!j || j.id !== e.pointerId) return;
    if (!j.va) {
      const nada = Math.hypot(e.clientX - j.x, e.clientY - j.y) <= 2;
      this.dejar();
      if (!nada) this.pantallaSeparar?.alCancelar();
      return;
    }
    if (j.falta) this.llevarA(e);
    const enSuSitio = !pasoElUmbral(e.clientX - j.x, e.clientY - j.y, j.dedo);
    if (!enSuSitio && this.enEscena(e) && this.enMano?.montaje?.ok) this.aplicar('arrastre');
    else this.cancelarSeparar();
  }

  /** Le cuenta a la pantalla en qué va el arrastre. */
  private contar(): void {
    const j = this.jalon;
    if (!j) return;
    const base = { seVa: j.seVa, inicio: { x: j.x, y: j.y }, dedo: j.dedo };
    if (!j.va) return this.pantallaSeparar?.alSeparar({ ...base, estado: 'antes', texto: 'Jala un poco más para separarla · suelta aquí y no cambia nada', alSoltar: null });
    const m = this.enMano?.montaje;
    const con = this.candidata?.objetivo?.pieza;
    const n = j.seVa.van.length;
    const varias = n > 1 && j.seVa.conjunto === null;
    let estado: VistaSeparar['estado'] = 'despues';
    let alSoltar: string | null = 'Suelta y vuelve a su sitio';
    if (m && !m.ok) alSoltar = mayuscula(this.enMano!.sola ? (this.candidata?.motivo ?? 'Aquí no cabe') : (this.motivoDeMontaje?.texto ?? 'Aquí no cabe'));
    else if (m && !m.enSitio && m.enSuelo) {
      estado = 'suelo';
      if (j.pesaMas) alSoltar = 'Suelta y queda aquí · pesa más que lo demás: el carro pasa a ser esto, y lo otro queda suelto';
      else alSoltar = `Suelta y ${this.quedaSuelto(j.seVa, this.enMano!.nombre)} aquí · no ${varias ? 'cuentan' : 'cuenta'} para el carro hasta que ${varias ? 'las' : esFemenino(this.enMano!.nombre) ? 'la' : 'lo'} unas`;
    } else if (m && !m.enSitio) {
      estado = 'conector';
      const donde = con ? this.nombreDe(con) : 'ese sitio';
      alSoltar = j.seVa.unida ? `Suelta y ${varias ? 'quedan' : 'queda'} en ${donde}` : `Suelta y ${varias ? 'quedan unidas' : `queda ${esFemenino(this.enMano!.nombre) ? 'unida' : 'unido'}`} a ${donde}`;
    }
    this.pantallaSeparar?.alSeparar({ ...base, estado, texto: this.textoDe(j), alSoltar });
  }

  // ——— «Separar» de la barra y Mayús + U ———

  /** Saca lo elegido al suelo libre más cercano y lo deja en la mano: las flechas lo mueven, Intro lo deja y Esc lo devuelve. */
  separar(): ResultadoAccion {
    const s = this.activo && !this.enMano && this.seleccion.length ? this.ahora(this.seleccion[0]!) : null;
    if (!s) return { ok: false, motivo: 'Elige antes lo que quieres separar.' };
    if (!s.seVa.unida) return { ok: false, motivo: 'No está unida a nada más.' };
    if (this.sel.herramienta) this.sel.cerrarHerramienta();
    if (!this.tomar(s)) return { ok: false, motivo: 'No queda nada de qué separarla.' };
    const e = this.enMano!;
    const puntero = this.punteroCentrado(e);
    this.cursorQuieto = this.ultimoCursor;
    for (const { x, z, aLaVista } of this.sueloLibre(e)) {
      const r = this.mano!.ponerEn({ tipo: 'suelo', x, z }, puntero);
      if (!r.candidata) break;
      this.mostrarMano(r);
      if (this.enMano?.montaje?.ok) {
        const g = this.modelo.vista as GrafoVehiculo;
        if (!aLaVista) this.escena.enfocar(cajaVehiculo({ ...g, piezas: [...this.grafoALaVista().piezas, ...this.enMano.montaje.piezas] }, this.def), true);
        return { ok: true };
      }
    }
    this.elegir(null);
    return { ok: false, motivo: 'No hay suelo libre cerca para dejarla.' };
  }

  /** La pieza de abajo del rayo da igual al ponerla en el suelo; hace falta uno para que las flechas y «Siguiente» sigan desde ahí. */
  private punteroCentrado(e: EnMano): PunteroMano {
    const p = this.modelo.vista.piezas.find((x) => x.uid === e.base)!.posicion;
    return { rayo: { origen: [p[0], p[1] + 5, p[2]], dir: [0, -1, 0] }, metrosPorPx: () => 0 };
  }

  /** Dónde cabe en el suelo sin tocar nada, el punto de su base: de lo más cercano a lo más lejano, y antes lo que no queda bajo un panel ni fuera de la pantalla. */
  private sueloLibre(e: EnMano): { x: number; z: number; aLaVista: boolean }[] {
    const g = this.modelo.vista as GrafoVehiculo;
    const cajaDe = (p: PiezaColocada) => {
      const d = this.def(p.tipo);
      return d ? [cajaPieza(d, p)] : [];
    };
    const suya = g.piezas.filter((p) => e.uids.has(p.uid)).flatMap(cajaDe).reduce((a, b) => a.union(b), new Box3());
    const otras = g.piezas.filter((p) => !e.uids.has(p.uid)).flatMap(cajaDe);
    const [paso, aire] = this.mesa ? [PASO_CUADRICULA_FINO_M, PASO_CUADRICULA_FINO_M / 2] : [CELDA_M, AIRE_M];
    const base = g.piezas.find((p) => p.uid === e.base)!.posicion;
    const sitios: { x: number; z: number; lejos: number }[] = [];
    for (let i = -MAX_VUELTAS; i <= MAX_VUELTAS; i++) {
      for (let k = -MAX_VUELTAS; k <= MAX_VUELTAS; k++) {
        const [dx, dz] = [i * paso, k * paso];
        const toca = otras.some((c) => suya.min.x + dx < c.max.x + aire && suya.max.x + dx > c.min.x - aire && suya.min.z + dz < c.max.z + aire && suya.max.z + dz > c.min.z - aire);
        if (!toca) sitios.push({ x: base[0] + dx, z: base[2] + dz, lejos: Math.hypot(dx, dz) });
      }
    }
    const cerca = sitios.sort((a, b) => a.lejos - b.lejos).slice(0, SITIOS_CERCA).map(({ x, z }) => {
      const p = this.escena.aPantalla([x, this.alturaDelSuelo, z]);
      return { x, z, aLaVista: document.elementFromPoint(p.x, p.y) === this.escena.lienzo };
    });
    return [...cerca.filter((s) => s.aLaVista), ...cerca.filter((s) => !s.aLaVista)].slice(0, 12);
  }

  // ——— Las sueltas: verlas, pasar a la otra y volver a unirlas ———

  /** El grupo suelto que es justo lo elegido, y su número; null si lo elegido no es uno. */
  grupoElegido(): { grupo: GrupoSuelto; indice: number; de: number } | null {
    if (!this.seleccion.length) return null;
    const { grupos } = this.sueltasALaVista();
    const indice = grupos.findIndex((s) => s.uids.includes(this.seleccion[0]!));
    return indice < 0 ? null : { grupo: grupos[indice]!, indice, de: grupos.length };
  }

  /** ¿Se está recorriendo lo suelto con «Verlas»? */
  get recorriendoSueltas(): boolean {
    return this.viendoSueltas;
  }

  /** «Verlas»: encuadra todo lo suelto y elige lo primero. */
  verSueltas(): boolean {
    const s = this.sueltasALaVista();
    if (!s.grupos.length || !this.activo) return false;
    this.soltarMano();
    this.elegirSuelta(0);
    this.escena.enfocar(this.cajaDe(s.uids), true);
    return true;
  }

  /** Deja la mano vacía y cierra la herramienta. */
  soltarMano(): void {
    if (this.herramienta) this.elegir(null);
    if (this.sel.herramienta) this.sel.cerrarHerramienta();
  }

  private elegirSuelta(i: number): void {
    this.sel.elegir(seleccionDePiezas(this.sueltasALaVista().grupos[i]!.uids));
    this.viendoSueltas = true;
    this.sel.repintar();
  }

  otraSuelta(): ResultadoAccion {
    const e = this.grupoElegido();
    const n = this.sueltasALaVista().grupos.length;
    if (!e || n < 2) return { ok: false, motivo: 'No hay otra pieza suelta.' };
    this.elegirSuelta((e.indice + 1) % n);
    return { ok: true };
  }

  /** «Unir»: la lleva al sitio libre más cercano donde encaja. Si no hay, lo dice y no la mueve. */
  unirSuelta(): ResultadoAccion {
    const e = this.grupoElegido();
    if (!e || !this.activo) return { ok: false, motivo: 'Elige antes la pieza suelta.' };
    const mesa = this.mesa?.conjunto ?? null;
    const g = this.modelo.vista as GrafoVehiculo;
    const seVa = queSeVa(g, this.def, e.grupo.uids, { mesa });
    const p = seVa && this.preparar(seVa, e.grupo.uids[0]!);
    if (!p) return { ok: false, motivo: 'No queda nada a qué unirla.' };
    this.soltarMano();
    const nombre = p.enMano.nombre;
    const mejor = this.sitioMasCercano(p);
    if (!mejor) return { ok: false, motivo: `${mayuscula(nombre)} no encuentra dónde encajar: no hay un botón ni un agujero libre donde quepa. Sigue en su sitio` };
    const con = mejor.grafo.uniones.find((u) => p.enMano.uids.has(u.a.pieza) !== p.enMano.uids.has(u.b.pieza))!;
    const otra = p.enMano.uids.has(con.a.pieza) ? con.b.pieza : con.a.pieza;
    this.modelo.aplicarConNombre(conVivasNuevas(this.modelo.vista, mejor.grafo, this.def), `Unir ${nombre}`);
    this.sel.elegir(seleccionDePiezas(e.grupo.uids));
    this.escena.enfocar(this.cajaDe(e.grupo.uids), false);
    this.pantallaSeparar?.alSoltar({ unida: true, texto: `Quedó en ${this.nombreDe(otra)}` });
    return { ok: true };
  }

  /** Prueba, sin que se vea, los sitios donde encaja y se queda con el que menos la mueve. */
  private sitioMasCercano(p: { enMano: EnMano; alias: DefinicionPieza | null }): MontajeConjunto | null {
    const g = this.modelo.vista as GrafoVehiculo;
    const base = g.piezas.find((x) => x.uid === p.enMano.base)!;
    const aqui = new Vector3(...base.posicion);
    this.enMano = p.enMano;
    this.alias.def = p.alias;
    try {
      const mano = this.nuevaMano();
      mano.tomar(p.enMano.copia.tipo, p.enMano.copia.extras);
      girarComo(mano, p.enMano.copia.rotacion);
      // Desde la pieza hacia el vehículo: «Siguiente» recorre los sitios empezando por los que quedan cerca de esa línea.
      const hacia = cajaVehiculo(this.grafoALaVista(), this.def).getCenter(new Vector3()).sub(aqui);
      if (hacia.lengthSq() < 1e-6) hacia.set(0, -1, 0);
      const puntero: PunteroMano = { rayo: { origen: base.posicion, dir: hacia.normalize().toArray() }, metrosPorPx: () => 0 };
      const tope = performance.now() + BUSCAR_SITIO_MS;
      const vistos = new Set<string>();
      let mejor: { m: MontajeConjunto; lejos: number } | null = null;
      for (let i = 0; i < MAX_SITIOS && (performance.now() < tope || !mejor); i++) {
        if (!mano.siguiente(1, puntero)) break;
        const c = mano.resultado?.candidata;
        if (!c) continue;
        const clave = [...c.pieza.posicion, ...c.pieza.rotacion].join();
        if (vistos.has(clave)) break;
        vistos.add(clave);
        const lejos = aqui.distanceTo(new Vector3(...c.pieza.posicion));
        if (!c.valida || (mejor && lejos >= mejor.lejos)) continue;
        const m = this.montajeCon(p.enMano, c, false);
        if (m.ok && !m.enSitio && m.grafo.uniones.some((u) => p.enMano.uids.has(u.a.pieza) !== p.enMano.uids.has(u.b.pieza))) mejor = { m, lejos };
      }
      return mejor?.m ?? null;
    } finally {
      this.enMano = null;
      this.alias.def = null;
    }
  }
}

const poseDe = (p: PiezaColocada): Matrix4 => new Matrix4().compose(new Vector3(...p.posicion), cuaternionDe(p.rotacion), new Vector3(1, 1, 1));
