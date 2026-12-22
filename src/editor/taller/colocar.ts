// Taller (editor-construccion), capa `colocar`: puntero, candidata, encaje a la superficie, aplicar y el teclado del taller (`procesar`), giros de la candidata.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { EncajeEnMano, GuiaEncaje } from '../../contratos/conectores';
import { GIRO_MANO_GRADOS } from '../../contratos/conectores';
import type { SuperficieBajoPuntero } from '../../contratos/seleccion';
import type { DiferenciaStats } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { PUNTO_LIBRE } from '../../contratos/vehiculo';
import { esConsumidor, esFuente } from '../../energia/red';
import { diferenciaGrafos } from '../../stats/calculo';
import type { PuntoEnVehiculo } from '../../vehiculo/geometria';
import type { Candidata } from '../candidata';
import { candidataEnPunto, candidataEnSuelo, grafoCon, grafoConCable, puntoBajo, puntosLibres } from '../candidata';
import type { LuzConector, PunteroMano, ResultadoMano } from '../conectores/mano';
import { ManoEncaje } from '../conectores/mano';
import { nombreCortoDe, nombreCortoDeTipo } from '../conectores/nombres';
import { conectoresPuestos, type CaraPuesta } from '../conectores/puestos';
import type { CandidataEncaje, ModoEncaje } from '../encaje-superficie';
import { deslizarSobreCara, encajar, superficieBajoRayo, superficieDePunto } from '../encaje-superficie';
import { fantasmaGemelo } from '../simetria';
import type { EjeGiro } from '../giro';
import { EJES_GIRO, girarPieza, sumarGiro } from '../giro';
import { candidataLibre } from '../libre';
import { configuracionInicial } from '../actuador';
import { nombrePieza } from '../../contratos/nombres';
import { BOTONES_VISTA } from '../../contratos/entrada';
import { normalizarGrados } from '../../vehiculo/geometria';
import { ACCION_DE_EJE, VISTA_DE_BOTON, MOVIMIENTO_TOQUE_PX, DURACION_TOQUE_MS, eleccionTrasColocar } from './tipos';
import type { HojaDeAntes, VistaPrevia } from './tipos';
import { TallerSeleccion } from './seleccion';

/** A esta distancia de la pieza que se lleva, el dedo la toma aunque no toque ninguna otra, en px. */
const RADIO_TOMAR_PX = 48;

/** F16 (`Encajar.md`): lo que la barra de la mano muestra de la pieza que se está colocando. */
export interface VistaMano {
  /** El id de catálogo de la pieza en la mano y su nombre. */
  tipo: string;
  nombre: string;
  /** Viene del portapapeles: la barra dice «Pegar». */
  pegando: boolean;
  encaje: EncajeEnMano;
  /** ¿Se puede soltar ahí? */
  valida: boolean;
  /** Por qué no, cuando no lo dice `encaje.noEncaja` (superficie). */
  motivo: string | null;
  /** «Sobre Bloque · …» y otras notas de la superficie. */
  nota: string | null;
  luces: LuzConector[];
  suelto: boolean;
  eje: EjeGiro | null;
  espejo: boolean;
  /** Con el espejo, ¿sale su gemela del otro lado? (no si la pieza cruza el plano). */
  gemela: boolean;
}

/** F16: la pantalla de la mano. Con una enganchada (`ponerPantallaMano`), la pieza encaja por conectores y cuadrícula; sin ella, coloca como en F10. */
export interface PantallaMano {
  /** La pieza en la mano cambió de sitio o de estado; null con la mano vacía. */
  alMano(v: VistaMano | null): void;
  /** La pieza se soltó y quedó unida: con quién, dónde y si fue en un conector o en la cuadrícula. */
  alEncajar(d: { pieza: Uid; con: Uid; nombreCon: string; donde: Vec3; guia: GuiaEncaje }): void;
}

export abstract class TallerColocar extends TallerSeleccion {
  // ——— F16: la pieza en la mano (D-138 a D-140) ———

  private pantallaMano: PantallaMano | null = null;
  private mano: ManoEncaje | null = null;
  private sueltoFijo = false;
  private sueltoAlt = false;
  /** El dedo que lleva la pieza por la escena. */
  private llevando: { id: number; x: number; y: number; movido: boolean } | null = null;
  /** Dónde estaba el ratón cuando el teclado movió la pieza: hasta que se aparte de ahí, el temblor de la mano no se la quita. */
  private cursorQuieto: { x: number; y: number } | null = null;

  ponerPantallaMano(p: PantallaMano): void {
    this.pantallaMano = p;
    this.mano = new ManoEncaje(() => this.modelo.vista as GrafoVehiculo, this.def);
    const lienzo = this.escena.lienzo;
    const contenedor = lienzo.parentElement ?? lienzo;
    // En la fase de captura: antes que la cámara, como los puntos de control.
    contenedor.addEventListener('pointerdown', (e) => this.empezarALlevar(e as PointerEvent), true);
    contenedor.addEventListener('pointermove', (e) => this.llevar(e as PointerEvent), true);
    contenedor.addEventListener('pointerup', (e) => this.soltarLlevando(e as PointerEvent), true);
    contenedor.addEventListener('pointercancel', () => this.dejarDeLlevar(), true);
    // Pasar a la barra de la mano no es salir de la escena: la pieza se queda donde estaba mientras se usan sus botones.
    contenedor.addEventListener(
      'pointerleave',
      (e) => {
        const a = (e as PointerEvent).relatedTarget;
        if (e.target === lienzo && a instanceof Element && a.closest('.bl-mano')) e.stopPropagation();
      },
      true,
    );
  }

  /** ¿Lleva la mano una pieza que se coloca con la barra de F16? */
  private get conMano(): boolean {
    return !!this.pantallaMano && this.herramienta?.tipo === 'pieza' && !this.libre;
  }

  /** ¿La guía el encaje? El primer bloque del vehículo no tiene a qué unirse: va al suelo, como siempre. */
  private get conEncaje(): boolean {
    return this.conMano && this.modelo.vista.piezas.length > 0;
  }

  /** Qué guía a la pieza en la mano, para las teclas (`EstadoEntrada.fijarConsultaMano`); null sin pieza. */
  get guiaMano(): GuiaEncaje | null {
    if (!this.activo || !this.conMano) return null;
    const e = this.conEncaje ? this.mano!.resultado?.encaje.estado : null;
    return e === 'conector' || e === 'cuadricula' ? e : 'superficie';
  }

  protected override elegir(h: HojaDeAntes): void {
    super.elegir(h);
    if (!this.mano) return;
    this.dejarDeLlevar();
    this.sueltoFijo = false;
    const p = this.herramienta?.tipo === 'pieza' ? this.herramienta : null;
    this.mano.tomar(p?.id ?? null, p?.copia?.extras);
    this.mano.ponerSuelto(this.sueltoAlt);
    this.escena.ocultarPuntos(!!p && this.mano.tieneConectores);
    this.publicarMano();
  }

  protected override limpiarCandidata(): void {
    super.limpiarCandidata();
    if (!this.mano) return;
    this.mano.alejar();
    this.escena.mostrarGemela(null, undefined, false);
    this.escena.mostrarApoyo(null);
    this.publicarMano();
  }

  private punteroEn(x: number, y: number): PunteroMano {
    return { rayo: this.escena.rayoPantalla(x, y), metrosPorPx: (f) => this.escena.metrosPorPx(f) };
  }

  /** El puntero de ahora; sin ratón (teclado o dedo que aún no tocó), el centro de lo que se ve. */
  private punteroAhora(): PunteroMano {
    if (this.ultimoCursor) return this.punteroEn(this.ultimoCursor.x, this.ultimoCursor.y);
    const r = this.escena.lienzo.getBoundingClientRect();
    const z = this.escena.zonaReservada;
    return this.punteroEn((r.left + z.izquierda + r.right - z.derecha) / 2, (r.top + z.arriba + r.bottom - z.abajo) / 2);
  }

  private mostrarMano(r: ResultadoMano | null): void {
    if (!r) return;
    this.superficie = r.superficie;
    this.giroNormal = this.mano!.giroGrados;
    this.fijarCandidata(r.candidata);
  }

  private publicarMano(): void {
    const h = this.herramienta;
    if (!this.pantallaMano) return;
    const c = this.candidata;
    const r = this.conEncaje ? this.mano!.resultado : null;
    const cara = r?.agarrados.length && c?.objetivo ? this.caraDe(c.objetivo.pieza, c.objetivo.punto) : null;
    this.escena.mostrarAgarrados(r?.agarrados ?? [], cara);
    if (h?.tipo !== 'pieza' || !this.activo) return this.pantallaMano.alMano(null);
    const enSuelo: EncajeEnMano = { estado: c ? 'superficie' : 'lejos', candidatos: [], elegido: null, union: null, noEncaja: null };
    const d = this.def(h.id);
    this.pantallaMano.alMano({
      tipo: h.id,
      nombre: h.copia?.nombre ?? nombreCortoDeTipo(d?.nombre ?? h.id),
      pegando: !!h.copia,
      encaje: r?.encaje ?? enSuelo,
      valida: !!c?.valida,
      motivo: c && !c.valida ? (c.motivo ?? 'ahí no cabe') : null,
      nota: c ? this.notaDe(c) : null,
      luces: r?.luces ?? [],
      suelto: this.mano!.suelto,
      eje: this.mano!.eje,
      espejo: this.espejo,
      gemela: this.espejo && !!c && !!fantasmaGemelo(this.modelo.vista as GrafoVehiculo, this.def, c.pieza),
    });
  }

  private caraDe(uid: Uid, punto: string): { u: Vector3; normal: Vector3 } | null {
    const p = this.modelo.vista.piezas.find((x) => x.uid === uid);
    const d = p && this.def(p.tipo);
    return p && d ? (conectoresPuestos(d, p).caras.find((x) => x.cara.punto === punto) ?? null) : null;
  }

  // El dedo (o el botón del ratón) que empieza sobre una pieza o sobre la que se lleva en la mano la lleva; en el vacío, gira la cámara.

  private empezarALlevar(e: PointerEvent): void {
    if (this.llevando) return this.dejarDeLlevar();
    if (e.target !== this.escena.lienzo || e.button !== 0 || !this.activo || !this.conEncaje || this.montando || this.punteros.size > 0) return;
    const sobre = this.escena.raycastPiezas(e.clientX, e.clientY);
    const c = this.candidata && this.escena.aPantalla(this.candidata.pieza.posicion);
    if (!sobre && (!c || Math.hypot(c.x - e.clientX, c.y - e.clientY) > RADIO_TOMAR_PX)) return;
    this.llevando = { id: e.pointerId, x: e.clientX, y: e.clientY, movido: false };
    this.escena.dejarGirar(false);
  }

  private llevar(e: PointerEvent): void {
    const l = this.llevando;
    if (!l || l.id !== e.pointerId) return;
    if (!l.movido && Math.hypot(e.clientX - l.x, e.clientY - l.y) <= MOVIMIENTO_TOQUE_PX) return;
    l.movido = true;
    this.ultimoTipoPuntero = e.pointerType;
    if (e.pointerType === 'mouse') this.ultimoCursor = { x: e.clientX, y: e.clientY };
    this.cursorQuieto = null;
    this.apuntar(e.clientX, e.clientY);
  }

  private soltarLlevando(e: PointerEvent): void {
    const l = this.llevando;
    if (!l || l.id !== e.pointerId) return;
    this.dejarDeLlevar();
    if (!l.movido) return;
    // Con el imán puesto, soltar encaja; por la superficie se queda ahí hasta «Colocar».
    const guia = this.guiaMano;
    if ((guia === 'conector' || guia === 'cuadricula') && this.candidata?.valida) this.aplicar('arrastre');
  }

  private dejarDeLlevar(): void {
    if (!this.llevando) return;
    this.llevando = null;
    this.escena.dejarGirar(true);
  }

  // ——— Los mandos de la barra (los mismos que las teclas) ———

  /** «Siguiente»: el otro conector que sirve; una pieza sin conectores sigue los puntos de siempre. */
  siguienteEncaje(paso: 1 | -1): void {
    if (!this.conMano) return;
    this.cursorQuieto = this.ultimoCursor;
    if (this.conEncaje && this.mano!.siguiente(paso, this.punteroAhora())) return this.mostrarMano(this.mano!.resultado);
    this.ciclarPunto(paso);
    if (this.conEncaje && this.superficie) this.seguirSuperficie(this.superficie);
  }

  /** Toca el número de un conector a la vista. */
  elegirEncaje(indice: number): void {
    if (this.conEncaje && this.mano!.elegir(indice)) this.mostrarMano(this.mano!.resultado);
  }

  /** «Girar»: 90° en un conector o en la cuadrícula, 15° por la superficie. */
  girarEnMano(sentido: 1 | -1): void {
    if (!this.conEncaje) return this.girarPor(sentido);
    const estado = this.mano!.resultado?.encaje.estado;
    this.girarMano(sentido * GIRO_MANO_GRADOS[estado === 'superficie' ? 'superficie' : 'conector']);
  }

  private girarMano(grados: number): void {
    this.cursorQuieto = this.ultimoCursor;
    this.mano!.girar(grados);
    this.mostrarMano(this.mano!.resultado);
  }

  elegirEjeMano(e: EjeGiro): void {
    if (!this.conEncaje) return this.elegirEje(e);
    this.mano!.elegirEje(e);
    this.publicarMano();
  }

  /** «Suelto» del botón: queda puesto hasta tocarlo otra vez o soltar la pieza. */
  alternarSuelto(): void {
    this.sueltoFijo = !this.sueltoFijo;
    this.ponerSuelto();
  }

  private ponerSuelto(): void {
    if (!this.mano) return;
    const si = this.sueltoFijo || this.sueltoAlt;
    if (si === this.mano.suelto) return;
    this.mano.ponerSuelto(si);
    if (this.conEncaje) this.mostrarMano(this.mano.resultado);
  }

  /** «Unir a mano» de Más: suelta la pieza y abre Conectar · Unir. */
  unirAMano(): void {
    this.elegir(null);
    this.sel.abrirHerramienta('conectar', 'unir');
  }

  /** El vehículo con la pieza en la mano puesta, para las cifras de antes y después; null si no hay pieza que quepa. */
  get diferenciaDeMano(): DiferenciaStats | null {
    const g = this.modelo.vista as GrafoVehiculo;
    return this.conMano && this.candidata?.valida ? diferenciaGrafos(g, grafoCon(g, this.candidata), this.def) : null;
  }

  /** La mano sigue a un punto de una cara elegido con el teclado, como si el dedo lo tocara de frente. */
  private seguirSuperficie(s: SuperficieBajoPuntero): void {
    const n = new Vector3(...s.normal).normalize();
    const origen = new Vector3(...s.punto).addScaledVector(n, 0.5);
    this.mostrarMano(this.mano!.apuntar({ rayo: { origen: [origen.x, origen.y, origen.z], dir: [-n.x, -n.y, -n.z] }, metrosPorPx: () => 0 }));
  }

  // ——— Puntero ———

  protected alBajar(e: PointerEvent): void {
    this.punteros.add(e.pointerId);
    // Un dedo que arrastra un asa del gizmo no es un toque (la escena empieza el arrastre antes).
    if (this.gizmo.arrastrando) return void (this.abajo = null);
    this.ultimoTipoPuntero = e.pointerType;
    this.abajo = this.punteros.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  }

  protected alMover(e: PointerEvent): void {
    this.ultimoTipoPuntero = e.pointerType;
    if (e.pointerType === 'mouse') this.ultimoCursor = { x: e.clientX, y: e.clientY };
    if (!this.activo || e.pointerType !== 'mouse' || this.punteros.size > 0) return;
    if (this.cursorQuieto && Math.hypot(e.clientX - this.cursorQuieto.x, e.clientY - this.cursorQuieto.y) <= MOVIMIENTO_TOQUE_PX) return;
    this.cursorQuieto = null;
    if (this.montando) return this.apuntarMontaje(e.clientX, e.clientY);
    this.apuntar(e.clientX, e.clientY);
  }

  protected alSubir(e: PointerEvent): void {
    this.punteros.delete(e.pointerId);
    const a = this.abajo;
    this.abajo = null;
    if (!this.activo || !a || a.id !== e.pointerId) return;
    const movido = Math.hypot(e.clientX - a.x, e.clientY - a.y);
    const duro = performance.now() - a.t;
    // Si fue arrastre (girar la cámara) o fue largo, es ambiguo: no se coloca nada.
    if (movido > MOVIMIENTO_TOQUE_PX || duro > DURACION_TOQUE_MS) return;
    // El editor de lógica pidió una pieza (la salida de una regla): este toque es suyo y no cambia el vehículo.
    if (this.pedidoPieza) {
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      this.pedidoPieza(imp?.pieza ?? null);
      return;
    }
    // F6: montar un ensamble (un clic monta si encaja; un toque muestra dónde y se monta con «Montar») y «+ Punto» al guardarlo.
    if (this.montando) {
      this.apuntarMontaje(e.clientX, e.clientY);
      if (e.pointerType === 'mouse') this.montarEnsambleAhora();
      return;
    }
    if (this.guardando?.eligiendoPunto) return this.tocarPuntoEnsamble(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'boceto') return this.tocarBoceto(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'unir') {
      // BL-MEC: elegir las piezas y el giro no cambia el vehículo; se aplica con «Unir» o Enter.
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      // F9: Conectar abierto desde una pieza elegida (sin base todavía): tocar otra pieza las une como en «Unir» de la barra, con la elegida de base.
      const s = this.sel.seleccion;
      if (imp && !this.unirH.tieneBase && s.tipo === 'pieza' && imp.pieza !== s.pieza) {
        // BL-T9-CIERRE (BL-F9-VIVO 5): con una B que ya está unida a la A no se suelta nada: se dice por qué y la A sigue elegida con Conectar abierto.
        const g = this.modelo.grafo;
        const ya = g.uniones.find((u) => (u.a.pieza === s.pieza && u.b.pieza === imp.pieza) || (u.a.pieza === imp.pieza && u.b.pieza === s.pieza));
        if (ya) {
          this.oyentes.alAviso(`${nombrePieza(g, s.pieza, this.def)} y ${nombrePieza(g, imp.pieza, this.def)} ya están unidas: toca otra pieza para unirla a ${nombrePieza(g, s.pieza, this.def)}.`);
          this.sincronizarUnir();
          return;
        }
        this.sel.elegir({ tipo: 'varias', piezas: [s.pieza, imp.pieza] });
        const r = this.aplicarAccion('unir');
        if (!r.ok) {
          // No se pudo preparar la unión (el motivo ya se avisó): vuelve la A sola con Conectar abierto.
          this.sel.elegir({ tipo: 'pieza', pieza: s.pieza });
          this.sel.abrirHerramienta('conectar', 'unir');
        }
        this.sincronizarUnir();
        return;
      }
      this.unirH.tocar(this.modelo.grafo, this.def, imp);
      this.sincronizarUnir();
      return;
    }
    if (this.herramienta?.tipo === 'forma' || this.herramienta?.tipo === 'soldar' || this.herramienta?.tipo === 'esculpir' || this.herramienta?.tipo === 'ajustar') {
      // Elegir piezas no cambia el vehículo: se aplica con el primer toque o clic, también en táctil.
      this.tocarSeleccion(e.clientX, e.clientY);
      return;
    }
    if (!this.herramienta) {
      // F9: sin herramienta, un toque corto elige la pieza (Mayús + clic o «Elegir más» la suman); en el suelo vacío suelta la selección.
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      this.sel.tocarPieza(imp?.pieza ?? null, { sumar: e.shiftKey });
      if (imp) this.escena.enfocar(this.cajaDe(this.seleccion), false);
      return;
    }
    if (e.pointerType === 'mouse') {
      // Un clic sin mover el ratón después de elegir con el teclado pone la pieza donde se ve.
      if (!this.cursorQuieto || !this.candidata) this.apuntar(e.clientX, e.clientY);
      this.aplicar('raton');
      return;
    }
    // Táctil: un toque muestra la candidata y su vista previa; se confirma con «Colocar» o tocando lo mismo otra vez.
    // Elegir la fuente de un cable no cambia el vehículo: se aplica con el primer toque.
    const antes = this.claveCandidata();
    this.apuntar(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'cable' && !this.origenCable && this.destinoCable) return this.aplicar('toque');
    if (antes !== null && antes === this.claveCandidata()) this.aplicar('toque');
  }

  protected claveCandidata(): string | null {
    if (this.candidata) return `${this.candidata.pieza.tipo}@${this.candidata.pieza.posicion.join(',')}`;
    if (this.destinoCable) return `cable@${this.destinoCable}`;
    return null;
  }

  /** Calcula la candidata en ese punto de la pantalla y su vista previa. */
  apuntar(x: number, y: number): void {
    const h = this.herramienta;
    if (!h) return;
    if (this.conEncaje) return this.mostrarMano(this.mano!.apuntar(this.punteroEn(x, y)));
    const g = this.modelo.grafo;
    const imp = this.escena.raycastPiezas(x, y);
    if (h.tipo === 'cable') {
      this.fijarDestinoCable(imp?.pieza ?? null);
      return;
    }
    if (h.tipo !== 'pieza') return;
    let c: Candidata | null = null;
    if (this.libre) {
      const suelo = g.piezas.length === 0 ? this.escena.raycastSuelo(x, y) : null;
      this.ultimoApunte = { impacto: imp ? { pieza: imp.pieza, punto: imp.punto, normal: imp.normal } : null, suelo };
      c = this.candidataLibreAhora(h.id);
    } else if (imp) {
      if (this.encajeActivo()) {
        // F10 (D-90): la cara real bajo el puntero (malla esculpida o cortada, no la caja).
        const sup = superficieBajoRayo(g, this.def, this.escena.rayoPantalla(x, y));
        this.superficie = sup;
        c = sup ? encajar(g, this.def, h.id, sup, this.giroNormal, h.copia?.extras) : null;
      }
      const p = c ? null : puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
      if (p) {
        const libres = puntosLibres(g, this.def);
        this.indicePunto = libres.findIndex((q) => q.pieza === p.pieza && q.id === p.id);
        c = candidataEnPunto(g, this.def, h.id, p, this.giroCandidata, h.copia?.extras);
      }
    } else if (g.piezas.length === 0) {
      const s = this.escena.raycastSuelo(x, y);
      this.ultimoApunte = { impacto: null, suelo: s };
      if (s) c = candidataEnSuelo(g, this.def, h.id, s, this.giroCandidata, h.copia?.extras);
    }
    this.fijarCandidata(c);
  }

  protected candidataLibreAhora(tipo: string): Candidata | null {
    const a = this.ultimoApunte;
    if (!a) return null;
    return candidataLibre(this.modelo.grafo, this.def, tipo, this.giroCandidata, a.impacto, a.suelo, this.extrasCopia(), { pasoM: this.pasoLibreM });
  }

  protected fijarCandidata(c: Candidata | null): void {
    this.candidata = c;
    this.destinoCable = null;
    if (!c) {
      this.escena.mostrarFantasma(null, undefined, false);
      this.escena.mostrarGemela(null, undefined, false);
      this.escena.mostrarApoyo(null);
      this.oyentes.alVistaPrevia(null);
      this.publicarMano();
      this.refrescar();
      return;
    }
    this.escena.mostrarFantasma(c.pieza, this.def(c.pieza.tipo), c.valida);
    // La lectura sin copia: aquí no se cambia el grafo, y copiarlo en cada movimiento del dedo costaría más que el encaje.
    const g = this.modelo.vista as GrafoVehiculo;
    // F10 (D-92, `Simetria.md` SM3): con el espejo, el fantasma gemelo del otro lado (nada si la pieza cruza X = 0).
    this.escena.mostrarGemela(this.espejo ? fantasmaGemelo(g, this.def, c.pieza) : null, this.def(c.pieza.tipo), c.valida);
    // F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo y la normal de la cara donde se apoya.
    const apoyo = (c as CandidataEncaje).encaje?.superficie;
    this.escena.mostrarApoyo(apoyo ? { punto: apoyo.punto, normal: apoyo.normal } : null);
    if (this.conMano) {
      // F16: la barra de la mano dice qué va a pasar; la tarjeta de antes no sale.
      this.oyentes.alVistaPrevia(null);
      this.publicarMano();
      this.refrescar();
      return;
    }
    const v: VistaPrevia = {
      titulo: `${this.herramienta?.tipo === 'pieza' && this.herramienta.copia ? 'Pegar' : 'Colocar'} ${this.def(c.pieza.tipo)?.nombre ?? c.pieza.tipo}`,
      diferencia: diferenciaGrafos(g, grafoCon(g, c), this.def),
      valida: c.valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (c.motivo) v.motivo = c.motivo;
    const nota = this.notaDe(c);
    if (nota) v.nota = nota;
    if ((c as CandidataEncaje).encaje) v.ayuda = 'Sigue la cara · Flechas: desliza 0,125 m · R gira 15° sobre la normal · Alt: grilla · Intro coloca · Esc cancela';
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  /** Sobre qué se apoya la pieza y, en una Cinta, a qué velocidad va su lona. */
  private notaDe(c: Candidata): string | null {
    const g = this.modelo.vista;
    const notas: string[] = [];
    const enc = (c as CandidataEncaje).encaje;
    if (enc) {
      const sobre = g.piezas.find((x) => x.uid === enc.superficie.pieza);
      const nombre = sobre?.nombre ?? (sobre ? (this.def(sobre.tipo)?.nombre ?? sobre.tipo) : '');
      // BL-T10-CIERRE (BL-F10-VIVO 6): el ángulo es el de la cara con el suelo (el de su normal con la vertical), dicho así para que no se lea al revés.
      const inclinada = enc.inclinacionGrados > 0.5 && enc.inclinacionGrados < 179.5 ? ` · inclinada como la cara: ${String(enc.inclinacionGrados).replace('.', ',')}° sobre el suelo` : '';
      notas.push(`Sobre ${nombre}${enc.esculpida ? ' (esculpida)' : ''} · ${enc.libre ? 'unida en un punto libre' : 'en su punto fijo'}${inclinada}`);
    }
    // F12 (BL-T12-ARREGLOS, `Cinta.md` C2): se dice la velocidad de la lona de la Cinta.
    const dc = this.def(c.pieza.tipo)?.cinta;
    if (dc) {
      const vl = c.pieza.cinta?.velocidadMs ?? dc.porDefectoMs;
      notas.push(`Velocidad de la lona ${Number.isFinite(vl) ? `${vl.toFixed(1).replace('.', ',')} m/s` : '— (la velocidad no es un número)'}`);
    }
    return notas.length ? notas.join(' · ') : null;
  }

  // ——— Encaje a la superficie (F10, D-90) ———

  protected encajeActivo(): boolean {
    return this.encaje === 'superficie' && !this.altGrilla && !this.libre;
  }

  /** Cómo se apoya la pieza que se coloca: en la superficie real o en la grilla (el selector «Superficie | Grilla» de la hoja de colocar). */
  get modoEncaje(): ModoEncaje {
    return this.encajeActivo() ? 'superficie' : 'grilla';
  }

  /** Hay una pieza por colocar apoyada en una superficie: las flechas la deslizan por la cara (el cierre lo pasa a `entrada.fijarHaySeleccion`). */
  get hayCandidataEnSuperficie(): boolean {
    if (this.conEncaje) return !!this.candidata;
    return this.herramienta?.tipo === 'pieza' && this.encajeActivo() && !!this.superficie && !!(this.candidata as CandidataEncaje | null)?.encaje;
  }

  /** Elige «Superficie» o «Grilla» (en la sesión) y recalcula el fantasma donde está el puntero. */
  ponerEncaje(modo: ModoEncaje): void {
    if (this.encaje === modo) return;
    this.encaje = modo;
    this.reapuntar();
    this.sincronizarPanel();
  }

  /** F10 (D-92): el espejo se encendió o se apagó; el fantasma gemelo sigue al de la pieza que se coloca. */
  ponerEspejo(si: boolean): void {
    if (this.espejo === si) return;
    this.espejo = si;
    this.fijarCandidata(this.candidata);
    if (this.herramienta?.tipo === 'pieza') this.sincronizarPanel();
  }

  /** `sinGrilla` (Alt) mantenido: la grilla mientras se mantiene (BL-P8). */
  protected mantenerGrilla(si: boolean): void {
    if (this.altGrilla === si) return;
    this.altGrilla = si;
    this.reapuntar();
    if (this.herramienta?.tipo === 'pieza') this.sincronizarPanel();
  }

  /** Vuelve a calcular la candidata con lo último que se apuntó (ratón) o con la superficie de teclado. */
  protected reapuntar(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    if (this.conEncaje) return this.mostrarMano(this.mano!.recalcular());
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') return this.apuntar(this.ultimoCursor.x, this.ultimoCursor.y);
    if (this.superficie && this.encajeActivo()) this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, h.copia?.extras));
    else if (this.candidata?.objetivo && this.candidata.objetivo.punto !== PUNTO_LIBRE) this.recalcularEnPunto();
  }

  /** Flechas con una candidata en la superficie: desliza el punto por la cara `PASO_DESLIZAR_M`, hacia donde se ve la flecha en la pantalla. */
  protected deslizarCandidata(a: AccionesEntrada): boolean {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza' || !this.candidata || (!this.conEncaje && (!this.superficie || !this.encajeActivo()))) return false;
    const ejes = this.ejesPantalla?.();
    // La dirección del mundo que se ve hacia la derecha y hacia arriba en la pantalla (sin la proyección de la escena: −X y +Z, vista de arriba).
    const derecha: Vec3 = ejes ? [ejes.x.pantalla[0], ejes.y.pantalla[0], ejes.z.pantalla[0]] : [-1, 0, 0];
    const arriba: Vec3 = ejes ? [-ejes.x.pantalla[1], -ejes.y.pantalla[1], -ejes.z.pantalla[1]] : [0, 0, 1];
    const mov: [boolean, Vec3][] = [
      [a.pulsados.gizmoDerecha, derecha],
      [a.pulsados.gizmoIzquierda, derecha.map((x) => -x) as Vec3],
      [a.pulsados.gizmoArriba, arriba],
      [a.pulsados.gizmoAbajo, arriba.map((x) => -x) as Vec3],
    ];
    let uso = false;
    for (const [pulsado, dir] of mov) {
      if (!pulsado) continue;
      uso = true;
      const movio = this.conEncaje ? this.mano!.mover(dir) : null;
      if (movio !== null) {
        this.cursorQuieto = this.ultimoCursor;
        if (movio) this.mostrarMano(this.mano!.resultado);
        else this.oyentes.alAviso('Por ahí no hay más: gira la vista o usa ] para pasar a otro sitio.');
        continue;
      }
      if (!this.superficie) continue;
      const nueva = deslizarSobreCara(this.modelo.vista as GrafoVehiculo, this.def, this.superficie!, dir);
      if (!nueva) {
        this.oyentes.alAviso('Ahí se acaba la cara: gira la vista o usa [ y ] para pasar a otro punto.');
        continue;
      }
      this.superficie = nueva;
      if (this.conEncaje) {
        this.cursorQuieto = this.ultimoCursor;
        this.seguirSuperficie(nueva);
      }
    }
    if (uso && !this.conEncaje) {
      // El teclado manda: el ratón quieto no la devuelve a donde apunta.
      this.ultimoCursor = null;
      this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie!, this.giroNormal, h.copia?.extras));
    }
    return uso;
  }

  protected fijarDestinoCable(uid: Uid | null): void {
    this.candidata = null;
    const g = this.modelo.grafo;
    const p = uid ? g.piezas.find((x) => x.uid === uid) : undefined;
    if (!this.origenCable) {
      // Primer toque: hay que elegir una fuente.
      this.destinoCable = p && esFuente(p.tipo, this.def) ? p.uid : null;
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    this.destinoCable = p && p.uid !== this.origenCable ? p.uid : null;
    if (!this.destinoCable || !p) {
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    const valida = esConsumidor(p.tipo, this.def);
    const v: VistaPrevia = {
      titulo: `Cable a ${this.def(p.tipo)?.nombre ?? 'pieza'}`,
      diferencia: diferenciaGrafos(g, grafoConCable(g, this.origenCable, p.uid), this.def),
      valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (!valida) v.motivo = 'esa pieza no consume energía';
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  /** Aplica lo que muestra la vista previa. */
  aplicar(fuente: 'raton' | 'toque' | 'teclado' | 'arrastre' = 'raton'): void {
    const h = this.herramienta;
    if (!h) return;
    if (h.tipo === 'pieza') {
      const c = this.candidata;
      if (!c) return;
      if (!c.valida) {
        // Con la barra de la mano, su placa ya dice por qué.
        if (!this.conMano) this.oyentes.alAviso(`No se puede colocar: ${c.motivo ?? 'posición inválida'}.`);
        return;
      }
      const guia = this.conEncaje ? this.guiaMano : null;
      this.candidata = null;
      this.escena.mostrarFantasma(null, undefined, false);
      this.oyentes.alVistaPrevia(null);
      // Un mecanismo nuevo llega con su configuración escrita (sin grupo, alternar, reposo en 0 y activo en el máximo): lo que se ve en el taller es lo que la física lee.
      const d = this.def(c.pieza.tipo);
      const inicial = d && !c.pieza.actuador ? configuracionInicial(d) : null;
      this.modelo.colocar(inicial ? { ...c.pieza, actuador: inicial } : c.pieza, c.uniones, c.controles);
      // BL-T11-DEUDA (`EncajeSuperficie.md` ES3): la pieza recién puesta queda elegida y la barra muestra sus acciones (en la grilla, con encaje y con
      // espejo: se elige la que se puso, no su gemela). La pieza sigue en la mano para poner otra; Esc la suelta y deja lo elegido. Elegir no es un paso
      // de deshacer: el único es el de colocar.
      const elegida = eleccionTrasColocar(this.modelo.grafo, c.pieza.uid);
      // F16 (`Encajar.md`): encajada en un conector, o soltada tras arrastrarla, la mano queda vacía. Puesta con «Colocar», Intro o un clic en la cuadrícula o
      // en la superficie sigue en la mano para poner otra, como desde F11.
      if (elegida && (guia === 'conector' || fuente === 'arrastre')) this.elegir(null);
      else if (this.conMano) this.volverALaMano();
      if (elegida) this.sel.elegir(elegida);
      if (elegida && guia && guia !== 'superficie' && c.objetivo) this.avisarEncaje(c, guia);
      return;
    }
    if (h.tipo === 'soldar') return this.soldarSeleccion();
    if (h.tipo === 'unir') return this.confirmarUnir();
    if (h.tipo === 'boceto') return this.extruir();
    if (h.tipo === 'forma' || h.tipo === 'esculpir' || h.tipo === 'ajustar') return;
    // Cable
    const g = this.modelo.vista;
    const dest = this.destinoCable;
    if (!this.origenCable) {
      if (!dest) return;
      this.origenCable = dest;
      this.destinoCable = null;
      this.oyentes.alAviso('Ahora toca el consumidor (por ejemplo, el motor).');
      this.refrescar();
      return;
    }
    if (!dest) return;
    const p = g.piezas.find((x) => x.uid === dest);
    if (!p || !esConsumidor(p.tipo, this.def)) {
      this.oyentes.alAviso('Esa pieza no consume energía.');
      return;
    }
    const origen = this.origenCable;
    this.origenCable = null;
    this.destinoCable = null;
    this.oyentes.alVistaPrevia(null);
    if (!this.modelo.cablear(origen, dest)) this.oyentes.alAviso('Ese cable ya existe.');
  }

  /** Tras poner una pieza que sigue en la mano: la próxima empieza sin sitio, con el mismo giro. */
  private volverALaMano(): void {
    this.mano?.alejar();
    this.cursorQuieto = null;
    this.escena.mostrarGemela(null, undefined, false);
    this.escena.mostrarApoyo(null);
    this.publicarMano();
  }

  private avisarEncaje(c: Candidata, guia: GuiaEncaje): void {
    const u = c.uniones[0];
    const agarre = this.caraDe(c.objetivo!.pieza, c.objetivo!.punto);
    const cara = agarre as CaraPuesta | null;
    const donde: Vec3 = u?.ancla ?? (cara ? [cara.centro.x, cara.centro.y, cara.centro.z] : c.pieza.posicion);
    this.pantallaMano?.alEncajar({ pieza: c.pieza.uid, con: c.objetivo!.pieza, nombreCon: nombreCortoDe(this.modelo.vista as GrafoVehiculo, this.def, c.objetivo!.pieza), donde, guia });
  }

  // ——— Teclado (acciones abstractas de `entrada-controles`) ———

  procesar(a: AccionesEntrada, dt: number): void {
    if (!this.activo) return;
    this.escena.girarOrbita(a.ejes.camaraX, a.ejes.camaraY, dt);
    // BL-VR-4: cámara, vistas exactas, copiar y pegar, y el frente del vehículo.
    if (a.pulsados.enfocar) this.enfocar();
    if (a.pulsados.verTodo) this.verTodo();
    const vista = BOTONES_VISTA.findIndex((b) => a.pulsados[b]);
    if (vista >= 0) this.ponerVista(VISTA_DE_BOTON[vista]!);
    if (a.pulsados.vistaLibre) this.escena.verVistaLibre();
    if ((vista >= 0 || a.pulsados.vistaLibre) && this.herramienta?.tipo === 'boceto') this.sincronizarPanel();
    if (a.pulsados.copiar) this.copiar();
    if (a.pulsados.pegar) this.pegar();
    if (a.pulsados.duplicar) this.duplicar();
    if (a.pulsados.frenteIzquierda) this.girarFrente(-90);
    if (a.pulsados.frenteDerecha) this.girarFrente(90);
    if (a.pulsados.deshacer) this.modelo.deshacer();
    if (a.pulsados.rehacer) this.modelo.rehacer();
    // F10 (`TECLAS_F10`): M enciende o apaga el espejo (también sin nada elegido); Ctrl + Mayús + D duplica volteado lo elegido.
    if (a.pulsados.espejo) this.aplicarAccion('espejo');
    if (a.pulsados.duplicarVolteado) this.aplicarAccion('duplicarVolteado');
    // F9: Esc suelta un nivel; las flechas, Tab, R y Supr van a lo elegido (sin nada elegido, las flechas siguen siendo la cámara).
    if (a.pulsados.subirNivel) this.subirNivel();
    if (this.pulsarSeleccion(a)) return;
    if (this.montando) {
      // Montar un ensamble: R gira +15° sobre la normal del punto; Enter (colocar) lo monta.
      if (a.pulsados.rotar) this.girarMontaje(15);
      if (a.pulsados.colocar) this.montarEnsambleAhora();
      return;
    }
    const tipo = this.herramienta?.tipo;
    // F10 (D-90): Alt mantenido lleva el encaje a la grilla; las flechas deslizan la candidata por la cara.
    this.mantenerGrilla(!!a.botones.sinGrilla && !this.conMano);
    this.sueltoAlt = !!a.botones.encajeSuelto && tipo === 'pieza';
    this.ponerSuelto();
    if (tipo === 'pieza') this.deslizarCandidata(a);
    if (tipo === 'pieza' && this.conMano) {
      // F16 (`TECLAS_F16`): ] y [ pasan de conector; R y Mayús + R giran 90° en un conector o en la cuadrícula.
      if (a.pulsados.encajeSiguiente || a.pulsados.encajeAnterior) this.siguienteEncaje(a.pulsados.encajeSiguiente ? 1 : -1);
      if (a.pulsados.encajeGirar || a.pulsados.encajeGirarInverso) this.girarEnMano(a.pulsados.encajeGirar ? 1 : -1);
    }
    if (tipo === 'pieza' || tipo === 'forma' || tipo === 'soldar') {
      // [ y ] cambian de punto de unión al colocar en la grilla.
      if ((a.pulsados.siguientePunto || a.pulsados.anteriorPunto) && tipo === 'pieza' && !this.libre) this.ciclarPunto(a.pulsados.siguientePunto ? 1 : -1);
      // X, Y y Z giran +15° sobre ese eje; R gira sobre el eje que está elegido en el panel.
      const eje = EJES_GIRO.find((e) => a.pulsados[ACCION_DE_EJE[e]]);
      if (eje && tipo === 'pieza' && this.conEncaje) {
        const enSuperficie = this.mano!.resultado?.encaje.estado === 'superficie';
        this.cursorQuieto = this.ultimoCursor;
        this.mano!.girar(GIRO_MANO_GRADOS[enSuperficie ? 'superficie' : 'conector'], eje);
        this.mostrarMano(this.mano!.resultado);
        if (a.pulsados.colocar) this.aplicar('teclado');
        return;
      }
      if (eje) this.elegirEje(eje);
      if (eje || a.pulsados.rotar) this.girarPor(1);
      // BL-T11-DEUDA (ES5): Mayús + R gira −15° (sobre la normal con el encaje; sobre el eje elegido en la grilla).
      else if (a.pulsados.rotarInverso && tipo === 'pieza') this.girarPor(-1);
    }
    if (a.pulsados.colocar) this.aplicar('teclado');
  }

  protected libresOrdenados(): PuntoEnVehiculo[] {
    return puntosLibres(this.modelo.grafo, this.def);
  }

  protected ciclarPunto(paso: number): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    if (libres.length === 0) {
      if (this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, { x: 0, y: 0, z: 0 } as Vector3, [0, 0, 0], h.copia?.extras));
      }
      return;
    }
    this.indicePunto = (((this.indicePunto + paso) % libres.length) + libres.length) % libres.length;
    // BL-T11-DEUDA (ES5): con el encaje, [ y ] ponen el fantasma sobre la cara de ese punto (así se coloca solo con el teclado: [ , flechas, R, Intro).
    if (this.encajeActivo()) {
      const p = libres[this.indicePunto]!;
      this.superficie = superficieDePunto(p);
      this.ultimoCursor = null;
      const c = encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, h.copia?.extras);
      if (c) return this.fijarCandidata(c);
      this.superficie = null;
    }
    this.recalcularEnPunto();
  }

  protected recalcularEnPunto(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    const p = libres[this.indicePunto];
    if (!p) return;
    this.fijarCandidata(candidataEnPunto(this.modelo.grafo, this.def, h.id, p, this.giroCandidata, h.copia?.extras));
  }

  // ——— Giro, colocar libre, forma y soldar ———

  elegirEje(e: EjeGiro): void {
    this.eje = e;
    this.sincronizarPanel();
  }

  fijarLibre(si: boolean): void {
    if (this.libre === si) return;
    this.libre = si;
    this.giroCandidata = [0, 0, 0];
    this.ultimoApunte = null;
    this.indicePunto = -1;
    this.limpiarCandidata();
    this.oyentes.alAviso(si ? 'Colocar libre: sin grilla, la pieza se apoya donde apuntas.' : 'Colocar en la grilla: la pieza se engancha a un punto de unión.');
    this.sincronizarPanel();
  }

  /** Gira 15° (sentido +1 o −1) sobre el eje elegido: la candidata, o la pieza elegida con la herramienta de forma. */
  girarPor(sentido: 1 | -1): void {
    const h = this.herramienta;
    const paso = sentido * 15;
    if (this.conEncaje) return this.girarMano(paso);
    if (h?.tipo === 'pieza' && this.encajeActivo() && this.superficie && (this.candidata as CandidataEncaje | null)?.encaje) {
      // F10: un solo anillo «⟲N»: la pieza gira sobre la normal de la cara.
      this.giroNormal = normalizarGrados(this.giroNormal + paso);
      this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, h.copia?.extras));
      this.sincronizarPanel();
      return;
    }
    if (h?.tipo === 'pieza') {
      this.giroCandidata = sumarGiro(this.giroCandidata, this.eje, paso);
      if (this.libre) this.fijarCandidata(this.candidataLibreAhora(h.id));
      else if (this.candidata?.objetivo) this.recalcularEnPunto();
      else if (this.ultimoApunte?.suelo && this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, this.ultimoApunte.suelo, this.giroCandidata, h.copia?.extras));
      }
      this.sincronizarPanel();
      return;
    }
    const uid = this.seleccion[0];
    if (h?.tipo !== 'forma' || !uid) return;
    const r = girarPieza(this.modelo.grafo, this.def, uid, this.eje, paso);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede girar: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso(`Girada ${paso > 0 ? '+' : '−'}15° en ${this.eje.toUpperCase()}: ahora ${r.rotacion.map((g) => `${g}°`).join(' · ')}.`);
  }
}
