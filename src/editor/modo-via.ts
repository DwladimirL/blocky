// Nodo `editor-construccion` (F8, BL-T8-EDITOR-VIA): el modo «Vía» como herramienta del mundo. Ata el editor puro (`src/rieles/editor-via.ts`)
// al puntero (ratón y toque), a las acciones abstractas de la entrada (teclado y botones) y al dibujo. No toca el grafo del vehículo (D-11).
// Decisión: no es un `ModoJuego` (el contrato `entrada.ts` tiene solo taller y manejo): corre sobre el perfil del taller con su tabla de teclas
// (`EstadoEntrada.fijarModoVia`), con el taller quieto debajo, y vuelve a él con ◀ o V. Así no hay un modo más que cuidar en la prueba ni en el HUD.
import { Box3, Vector3 } from 'three';
import type { AccionesEntrada, BotonEntrada } from '../contratos/entrada';
import { BOTONES_VISTA } from '../contratos/entrada';
import type { Vec3 } from '../contratos/comunes';
import { medidasDeTramo, muestrearTramo, type TramoVia } from '../contratos/rieles';
import type { IdVista } from '../render/vistas-taller';
import type { DibujoVia } from '../render/via';
import { puntoChip } from '../render/via';
import {
  analizarTrazo,
  ANGULOS_CURVA_HOJA,
  EditorVia,
  fmtNum,
  puntoTrazo,
  RADIO_TOQUE_PUNTO_PX,
  textoChipFallo,
  textoChipMarca,
  type MarcaTrazo,
  type PuntoTrazo,
  type TipoTramoFijo,
} from '../rieles/editor-via';
import { vistaDe, type ChipVia, type ModoViaUI } from '../ui/modo-via';

const VISTA_DE_BOTON: readonly IdVista[] = ['frente', 'atras', 'izquierda', 'derecha', 'arriba', 'abajo'];
/** Un toque o clic, no un arrastre de cámara: se mueve menos que esto (px) y dura menos que esto (ms). */
const TOQUE_MAX_PX = 8;
const TOQUE_MAX_MS = 450;
/** Como mucho tantos chips a la vez en la escena (los primeros fallos, luego las pendientes). */
const MAX_CHIPS = 16;

/** Lo que el modo «Vía» necesita de la escena (así se prueba sin WebGL). */
export interface EscenaParaVia {
  raycastSuelo(x: number, y: number): { x: number; y: number; z: number } | null;
  aPantalla(p: Vec3): { x: number; y: number };
  girarOrbita(dx: number, dy: number, dt: number): void;
  enfocar(caja: Box3, acercar: boolean, duracionMs?: number): void;
  ponerVista(id: IdVista, caja: Box3): void;
  verVistaLibre(): void;
  readonly camaraTaller: { position: Vector3 };
  readonly orbita: { target: Vector3; update(): void };
}

export class ModoVia {
  private _abierto = false;
  private abajo: { x: number; y: number; t: number; id: number; tactil: boolean } | null = null;
  private dedos = new Set<number>();
  /** Un dedo o el ratón que bajó sobre un punto del trazo: si se mueve, lo arrastra; si no, lo elige. */
  private presion: { id: number; x: number; y: number; punto: PuntoTrazo; movido: boolean } | null = null;

  constructor(
    readonly editor: EditorVia,
    private readonly escena: EscenaParaVia,
    private readonly lienzo: HTMLElement,
    private readonly ui: ModoViaUI,
    private readonly dibujo: DibujoVia,
  ) {
    lienzo.addEventListener('pointerdown', (e) => this.alBajar(e));
    lienzo.addEventListener('pointermove', (e) => this.alMover(e));
    lienzo.addEventListener('pointerup', (e) => this.alSubir(e));
    const cancelar = (e: PointerEvent) => {
      this.dedos.delete(e.pointerId);
      this.abajo = null;
    };
    lienzo.addEventListener('pointercancel', cancelar);
    // El ratón que sale del lienzo hacia la hoja o la paleta deja el fantasma donde estaba: así se llega a «Encajar» o «Colocar» sin que cambie.
    // F8 tanda 4: bajar sobre un punto del trazo lo toma antes que la cámara (fase de captura en el padre del lienzo: la órbita no se entera).
    (lienzo.parentElement ?? lienzo).addEventListener('pointerdown', (e) => this.alBajarEnPunto(e), { capture: true });
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', (e) => this.alMoverPunto(e));
      window.addEventListener('pointerup', (e) => this.alSoltarPunto(e, true));
      window.addEventListener('pointercancel', (e) => this.alSoltarPunto(e, false));
      // La pestaña que pierde el foco suelta el punto donde quedó (como los ejes, que vuelven a 0).
      window.addEventListener('blur', () => this.soltarPunto());
    }
    // BL-VR-18: volver a un paso desde la lista del historial (o deshacer y rehacer con los botones) repinta la pista y la hoja enseguida. El historial avisa
    // antes de que el editor ponga su estado: el repintado va en una microtarea, una sola por tanda de avisos.
    this.editor.historial.alCambiar(() => this.refrescarLuego());
  }

  // — Puntos del trazo: tocar, elegir y arrastrar —

  /** El punto del trazo bajo `(x, y)` de la pantalla, a `RADIO_TOQUE_PUNTO_PX` o menos (el más cercano). Solo con «Trazo» elegido. */
  puntoEn(x: number, y: number): PuntoTrazo | null {
    if (this.editor.herramienta !== 'trazo') return null;
    let mejor: { p: PuntoTrazo; d: number } | null = null;
    for (const p of this.editor.puntosVisibles()) {
      const s = this.escena.aPantalla(p.posicion);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= RADIO_TOQUE_PUNTO_PX && (!mejor || d < mejor.d || (d === mejor.d && p.activo))) mejor = { p, d };
    }
    return mejor?.p ?? null;
  }

  private alBajarEnPunto(e: PointerEvent): void {
    if (!this._abierto || e.target !== this.lienzo) return;
    // Un segundo dedo (pellizco) suelta el punto: la cámara manda.
    if (this.presion) {
      this.soltarPunto();
      return;
    }
    const p = this.puntoEn(e.clientX, e.clientY);
    if (!p) return;
    e.stopPropagation();
    e.preventDefault();
    this.presion = { id: e.pointerId, x: e.clientX, y: e.clientY, punto: p, movido: false };
    if (p.tramo) this.editor.elegirPunto(p.tramo, p.indice);
    this.refrescar();
  }

  private alMoverPunto(e: PointerEvent): void {
    const pr = this.presion;
    if (!pr || pr.id !== e.pointerId) return;
    if (!pr.movido && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) <= TOQUE_MAX_PX) return;
    const suelo = this.enSuelo(e);
    if (!suelo) return;
    if (!pr.movido) {
      pr.movido = true;
      if (pr.punto.tramo) this.editor.empezarArrastre(pr.punto.tramo, pr.punto.indice);
    }
    if (pr.punto.tramo) this.editor.arrastrar(suelo);
    else if (this.editor.pendiente) {
      const q = puntoTrazo(suelo);
      this.editor.pendiente = [q[0], this.editor.pendiente[1], q[2]];
    }
    this.refrescar();
  }

  private alSoltarPunto(e: PointerEvent, _arriba: boolean): void {
    if (!this.presion || this.presion.id !== e.pointerId) return;
    this.soltarPunto();
  }

  /** Suelta el punto que se arrastraba (dedo que sube o sale, pestaña sin foco, segundo dedo): queda donde está, un paso de deshacer. */
  soltarPunto(): void {
    if (!this.presion) return;
    this.presion = null;
    this.editor.terminarArrastre();
    this.dedos.clear();
    this.abajo = null;
    this.refrescar();
  }

  get abierto(): boolean {
    return this._abierto;
  }

  /** Abre el modo: la cámara va arriba en ¾ sobre la vía entera (o el origen si está vacía). */
  abrir(): void {
    this._abierto = true;
    this.ui.mostrar(true);
    this.dibujo.mostrarEditor(true);
    this.encuadrar(true);
    this.refrescar();
  }

  cerrar(): void {
    this.soltarPunto();
    this._abierto = false;
    this.editor.elegir(null);
    this.editor.apuntar(null);
    this.ui.mostrar(false);
    this.dibujo.mostrarEditor(false);
    this.dibujo.mostrarFantasma(null);
    this.dibujo.marcarQuitar(null);
    this.dibujo.marcarSegmentos([]);
  }

  /** La caja de la vía, o 12 m alrededor del origen sin vía. */
  private cajaVia(): Box3 {
    const c = this.dibujo.cajaVia;
    return c.isEmpty() ? new Box3(new Vector3(-6, 0, -6), new Vector3(6, 1, 6)) : c;
  }

  /** Lleva la cámara a mirar la vía entera desde arriba en ¾ (`ModoVia.md`: «la cámara pasa a la vista de arriba en ¾ de la vía entera»). */
  encuadrar(desdeArriba: boolean): void {
    const caja = this.cajaVia();
    if (desdeArriba) {
      this.escena.verVistaLibre();
      const centro = caja.getCenter(new Vector3());
      const dir = new Vector3(-0.45, 1.1, -0.75).normalize();
      this.escena.orbita.target.copy(centro);
      this.escena.camaraTaller.position.copy(centro.clone().addScaledVector(dir, 20));
      this.escena.orbita.update();
    }
    this.escena.enfocar(caja, true, desdeArriba ? 0 : 280);
  }

  // — Puntero —

  private enSuelo(e: PointerEvent): Vec3 | null {
    const p = this.escena.raycastSuelo(e.clientX, e.clientY);
    return p ? [p.x, p.y, p.z] : null;
  }

  private alBajar(e: PointerEvent): void {
    if (!this._abierto) return;
    this.dedos.add(e.pointerId);
    this.abajo = this.dedos.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, tactil: e.pointerType !== 'mouse' } : null;
  }

  private alMover(e: PointerEvent): void {
    if (!this._abierto) return;
    // Con el ratón, el fantasma sigue al cursor sin apretar; con el dedo, solo al tocar (un arrastre mueve la cámara).
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      // Con «Trazo», sobre un punto no hay fantasma del siguiente: un clic ahí lo elige (o lo arrastra), no suma otro.
      this.editor.apuntar(this.puntoEn(e.clientX, e.clientY) ? null : this.enSuelo(e));
      this.refrescar();
    }
  }

  private alSubir(e: PointerEvent): void {
    const a = this.abajo;
    this.dedos.delete(e.pointerId);
    this.abajo = null;
    if (!this._abierto || !a || a.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > TOQUE_MAX_PX || performance.now() - a.t > TOQUE_MAX_MS) return;
    this.tocar(this.enSuelo(e), a.tactil);
  }

  /**
   * Un toque o clic en el suelo. Con el ratón: apunta y coloca (o quita) de una vez. Con el dedo: el primer toque pone el fantasma ahí (o marca el tramo)
   * y la hoja espera «Colocar»; otro toque sobre el tramo marcado lo quita (`ModoVia.md`: «un toque más lo quita»).
   */
  tocar(p: Vec3 | null, tactil: boolean): void {
    const ed = this.editor;
    if (!p) return;
    if (ed.herramienta === 'trazo') {
      // Con «Trazo», tocar o hacer clic en el suelo suma un punto al final (`ModoVia.md`), con el ratón y con el dedo.
      ed.anadirPunto(p);
    } else if (ed.herramienta === 'quitar') {
      const antes = ed.marcadoQuitar;
      ed.apuntar(p);
      if (!tactil || (antes && antes === ed.marcadoQuitar)) ed.quitar();
    } else if (ed.herramienta) {
      ed.apuntar(p);
      if (!tactil) ed.colocar();
    }
    this.refrescar();
  }

  // — Botones de la hoja y de la paleta —

  boton(nombre: string): void {
    const ed = this.editor;
    if (nombre.startsWith('punto-') && nombre !== 'punto-mas' && nombre !== 'punto-quitar') {
      // Pasos del punto elegido: punto-altura-mas, punto-lado-menos, punto-avance-mas…
      const [, campo, signo] = nombre.split('-');
      const k = signo === 'mas' ? 1 : -1;
      ed.desplazarPunto(campo === 'lado' ? k : 0, campo === 'avance' ? k : 0, campo === 'altura' ? k : 0);
    } else if (nombre.startsWith('elegir-')) {
      const h = nombre.slice(7) as TipoTramoFijo | 'trazo' | 'quitar';
      ed.elegir(ed.herramienta === h ? null : h);
    } else if (nombre.startsWith('angulo-')) ed.fijarAngulo(Number(nombre.slice(7)) as (typeof ANGULOS_CURVA_HOJA)[number]);
    else
      switch (nombre) {
        case 'colocar':
          ed.colocar();
          break;
        case 'encajar':
          ed.encajar();
          break;
        case 'quitar':
          ed.quitar();
          break;
        case 'girar-mas':
          ed.girar(1);
          break;
        case 'girar-menos':
          ed.girar(-1);
          break;
        case 'lado':
          ed.alternarLado();
          break;
        case 'largo-mas':
        case 'largo-menos':
          ed.cambiarLargo(nombre.endsWith('mas') ? 1 : -1);
          break;
        case 'radio-mas':
        case 'radio-menos':
          ed.cambiarRadio(nombre.endsWith('mas') ? 1 : -1);
          break;
        case 'desnivel-mas':
        case 'desnivel-menos':
          ed.cambiarDesnivel(nombre.endsWith('mas') ? 1 : -1);
          break;
        case 'punto-mas':
          // «+ Punto»: con el dedo no hay puntero, así que va más allá del último (o al extremo libre elegido); con el ratón, igual.
          ed.apuntar(null);
          ed.anadirPunto();
          break;
        case 'punto-quitar':
          ed.quitarPunto();
          break;
        case 'trazo-listo':
          ed.listo();
          break;
        case 'deshacer':
          ed.deshacer();
          break;
        case 'rehacer':
          ed.rehacer();
          break;
      }
    this.refrescar();
  }

  // — Teclado y botones abstractos (una vez por cuadro) —

  procesar(a: AccionesEntrada, dt: number): void {
    if (!this._abierto) return;
    this.escena.girarOrbita(a.ejes.camaraX, a.ejes.camaraY, dt);
    const p = a.pulsados;
    const ed = this.editor;
    let cambio = false;
    const si = (b: BotonEntrada, f: () => unknown) => {
      if (p[b]) {
        f();
        cambio = true;
      }
    };
    const trazo = ed.herramienta === 'trazo';
    si('viaCambiarForma', () => ed.cambiarForma());
    si('viaGirar', () => ed.girar(1));
    si('viaAnadirPunto', () => {
      // N suma un punto: donde apunta el ratón, o más allá del último. Sin «Trazo» elegido, lo elige.
      if (ed.herramienta !== 'trazo') ed.elegir('trazo');
      ed.anadirPunto();
    });
    si('siguientePunto', () => (trazo ? ed.siguientePuntoTrazo(1) : ed.siguienteExtremo(1)));
    si('anteriorPunto', () => (trazo ? ed.siguientePuntoTrazo(-1) : ed.siguienteExtremo(-1)));
    si('viaColocarTramo', () => (trazo ? ed.listo() : ed.herramienta === 'quitar' ? ed.quitar() : ed.colocar()));
    si('viaQuitar', () => {
      if (trazo) {
        ed.quitarPunto();
        return;
      }
      // Supr con un tramo marcado lo quita; si no, quita el último colocado (como deshacer el último, pero queda en el historial).
      if (ed.marcadoQuitar) ed.quitar();
      else ed.quitar(ed.via.tramos[ed.via.tramos.length - 1]?.id ?? null);
    });
    si('deshacer', () => ed.deshacer());
    si('rehacer', () => ed.rehacer());
    if (p.verTodo || p.enfocar) this.encuadrar(false);
    const vista = BOTONES_VISTA.findIndex((b) => p[b]);
    if (vista >= 0) this.escena.ponerVista(VISTA_DE_BOTON[vista]!, this.cajaVia());
    if (p.vistaLibre) this.escena.verVistaLibre();
    if (cambio) this.refrescar();
  }

  /** Redibuja el fantasma, los extremos, la marca de quitar, los chips y la hoja (no la vía: esa cambia con `alCambiar` del editor). */
  private refrescoPendiente = false;

  /** Repinta en la próxima microtarea (una vez aunque lleguen varios avisos seguidos). */
  private refrescarLuego(): void {
    if (this.refrescoPendiente) return;
    this.refrescoPendiente = true;
    queueMicrotask(() => {
      this.refrescoPendiente = false;
      this.refrescar();
    });
  }

  refrescar(): void {
    if (!this._abierto) return;
    const ed = this.editor;
    const v = vistaDe(ed);
    const f = v.fantasma;
    const trazo = ed.herramienta === 'trazo';
    const fantasmaTrazo = trazo ? ed.fantasmaTrazo() : null;
    this.dibujo.mostrarFantasma(f?.tramo ?? fantasmaTrazo);
    this.dibujo.mostrarExtremos(ed.libres);
    this.dibujo.marcarQuitar(ed.marcadoQuitar ? (ed.via.tramos.find((t) => t.id === ed.marcadoQuitar) ?? null) : null);
    const marcas = marcasDeTrazos(ed);
    this.dibujo.marcarSegmentos(marcas.map((m) => ({ tramo: m.tramo, desdeM: m.marca.desdeM, hastaM: m.marca.hastaM })));
    this.ui.pintar(v);
    const fantasmaPunto = fantasmaTrazo && fantasmaTrazo.forma.tipo === 'libre' && ed.apuntado ? puntoTrazo(ed.apuntado) : null;
    this.ui.fijarPuntos(trazo ? ed.puntosVisibles() : [], fantasmaPunto ? [fantasmaPunto[0], ed.puntosActivos().at(-1)?.[1] ?? 0, fantasmaPunto[2]] : null);
    this.ui.fijarChips(chipsDe(ed, f, marcas));
    this.cuadro();
  }

  /** Cada cuadro: los chips siguen a la cámara. */
  cuadro(): void {
    if (this._abierto) this.ui.moverChips((p) => this.escena.aPantalla(p));
  }
}

/** Las marcas de todos los trazos libres que no guían, con su tramo (para la franja y los chips). */
export function marcasDeTrazos(ed: EditorVia): { tramo: TramoVia; marca: MarcaTrazo }[] {
  const conFallo = new Set(ed.fallos.map((f) => f.tramo));
  const r: { tramo: TramoVia; marca: MarcaTrazo }[] = [];
  for (const t of ed.via.tramos) {
    if (t.forma.tipo !== 'libre' || !conFallo.has(t.id)) continue;
    for (const marca of analizarTrazo(ed.via, t.id)?.marcas ?? []) r.push({ tramo: t, marca });
  }
  return r;
}

/** Los chips de la escena: el fantasma («Encaja ✓» o su motivo), cada tramo que no guía con su cifra (en un trazo, cada tramo de puntos que no guía), y las pendientes que guían. */
export function chipsDe(ed: EditorVia, f: ReturnType<EditorVia['fantasma']>, marcas: { tramo: TramoVia; marca: MarcaTrazo }[] = marcasDeTrazos(ed)): ChipVia[] {
  const chips: ChipVia[] = [];
  if (f) {
    const primero = f.fallos[0];
    chips.push(primero ? { texto: textoChipFallo(primero), punto: puntoChip(f.tramo), clase: 'no-guia' } : { texto: 'Encaja ✓', punto: puntoChip(f.tramo), clase: f.encaja ? 'encaja' : 'pendiente' });
    if (!primero && !f.encaja) chips[0]!.texto = 'Suelto';
  }
  const vistos = new Set<string>();
  // Un trazo: un chip por tramo de puntos que no guía, en su mitad; sus otros fallos (no conecta, forma) van abajo con el chip de siempre.
  const marcados = new Set<string>();
  for (const { tramo, marca } of marcas) {
    if (chips.length >= MAX_CHIPS) break;
    const p = muestrearTramo(tramo, (marca.desdeM + marca.hastaM) / 2).posicion;
    chips.push({ texto: textoChipMarca(marca), punto: [p[0], p[1] + 0.4, p[2]], clase: 'no-guia' });
    marcados.add(`${tramo.id}\u0000${marca.tipo}`);
  }
  for (const falla of ed.fallos) {
    if (marcados.has(`${falla.tramo}\u0000${falla.tipo}`) && falla.cifra?.unidad !== '°') continue;
    if (vistos.has(falla.tramo) || chips.length >= MAX_CHIPS) continue;
    vistos.add(falla.tramo);
    const t = ed.via.tramos.find((x) => x.id === falla.tramo);
    if (t) chips.push({ texto: textoChipFallo(falla), punto: puntoChip(t), clase: 'no-guia' });
  }
  for (const t of ed.via.tramos) {
    if (chips.length >= MAX_CHIPS) break;
    if (t.forma.tipo !== 'pendiente' || vistos.has(t.id)) continue;
    const pct = medidasDeTramo(t).pendienteMaxPct;
    chips.push({ texto: `Pendiente ${fmtNum(pct)} % ${t.forma.desnivelM > 0 ? '⌃' : '⌄'}`, punto: puntoChip(t), clase: 'pendiente' });
  }
  return chips;
}
