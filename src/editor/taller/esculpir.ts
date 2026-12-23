// Taller (editor-construccion), capa `esculpir`: Esculpir: puntos, marcas, huecos, corte con línea y sus gestos.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { Vector3 } from 'three';
import { esTelefono } from '../../ui/clase-tamano';
import { construirEsculpido, PASO_LIBRE_M, PASO_PUNTO_M, textoChoque } from '../../catalogo/parametricas/esculpido';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { Esculpido, GrafoVehiculo, Hueco, PiezaColocada } from '../../contratos/vehiculo';
import { MAX_CORTES, MAX_HUECOS, MAX_PUNTOS_CONTROL } from '../../contratos/vehiculo';
import { diferenciaGrafos } from '../../stats/calculo';
import { cuaternionDe, esculpidaDe, masaKg, volumenM3 } from '../../vehiculo/geometria';
import { miembrosDe } from '../../vehiculo/soldadura';
import type { CampoHueco, EstadoEsculpir } from '../../ui/panel-esculpir';
import { angulosCorte, normalCorte } from '../../ui/panel-esculpir';
import { aristasConCentro, cambiarHueco, cortarConLinea, esculpidoActual, lugarEnPieza, moverPuntoEnConjunto, motivoNoEsculpible, ponerHueco, quitarHueco, quitarPunto, restablecerEsculpido, segmentosHueco, sumarPunto, sumarPuntoEn } from '../esculpir';
import type { LugarEnPieza, ModoVecinas, ResultadoEsculpir } from '../esculpir';
import type { VistaPrevia } from './tipos';
import { DURACION_TOQUE_MS, MOVIMIENTO_TOQUE_PX, conConvexosDeMalla, programarConFisica } from './tipos';
import { TallerAjustar } from './ajustar';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { IdArista } from '../../contratos/malla';
import type { EstadoGizmo, IdAccionSeleccion, IdAsa, IdSubelemento } from '../../contratos/seleccion';
import { esAsaOperacion } from '../../contratos/seleccion';
import { bucleDeAristas } from '../../catalogo/malla/operaciones/poligonal';
import { mallaEnVehiculo, subelementoBajo } from '../../render/subelementos';
import type { ResultadoAccion } from '../seleccion';
import { sinDibujosFundidos } from '../dibujo/cambio';
import { conMedida } from '../../historial/nombres';

export abstract class TallerEsculpir extends TallerAjustar {
  constructor(...args: ConstructorParameters<typeof TallerAjustar>) {
    super(...args);
    // F11 (BL-T11-SUBSEL): al soltar el gizmo de un subelemento, los convexos se calculan fuera del cuadro y el cambio queda como un solo paso de deshacer.
    this.gizmo.ponerOpciones({ aplicarMalla: (g, piezas) => this.aplicarMallaAlSoltar(g, piezas) });
  }

  // ——— F11 (BL-T11-SUBSEL, D-101): elegir vértices, aristas y caras; convexos al soltar ———

  /** Un toque que empezó sobre la pieza con malla (con Modelar abierto): si es corto, elige el subelemento que hay debajo. */
  protected toqueSub: { pointerId: number; x: number; y: number; t: number; sumar: boolean; vuelta: boolean; raton: boolean } | null = null;
  /** El cambio soltado cuyos convexos se calculan fuera del cuadro: el grafo aplicado (sin convexos) y cómo cancelar la espera. */
  protected pendienteMalla: { aplicado: Readonly<GrafoVehiculo>; piezas: Uid[]; cancelar: () => void } | null = null;
  /** Cuánto tardó el último cálculo de convexos al soltar, en ms (para las pruebas y el presupuesto de `PA-21`). */
  ultimosConvexosMs: number | null = null;

  /** ¿Hay un cambio de malla soltado que aún espera sus convexos? */
  override get esperandoConvexos(): boolean {
    return this.pendienteMalla !== null;
  }

  /**
   * Soltar un cambio de malla (D-101, pedido de BL-T11-MALLA): se aplica enseguida (un paso de deshacer, sin convexos) y, tras el próximo dibujo o cuando el
   * navegador queda libre, `mallaConConvexos` los calcula (0,05–0,46 s con VHACD, `PA-21`) sin frenar el cuadro del arrastre. Si nada cambió entretanto,
   * ese paso se reemplaza por el mismo con convexos (deshacer + aplicar): sigue siendo un solo paso de deshacer. Si algo cambió (deshacer, otra operación),
   * no se toca: la física los pide al armar.
   * D-126 (BL-T14-CARGA): sin la física cargada, espera a que cargue (`programarConFisica`).
   */
  protected override aplicarMallaAlSoltar(g: GrafoVehiculo, piezas: Uid[], nombre?: string): boolean {
    // F16: un dibujo tras otro no espera el choque del anterior: se calcula una vez, para las piezas de los dos.
    if (nombre && this.pendienteMalla) (this.pendienteMalla.cancelar(), (piezas = [...new Set([...this.pendienteMalla.piezas, ...piezas])]), (this.pendienteMalla = null));
    this.completarMallaAhora();
    const s = sinDibujosFundidos(g);
    if ((nombre ? this.modelo.aplicarConNombre(s, nombre) : this.modelo.aplicarCambio(s)) === false) return false;
    const aplicado = this.modelo.vista;
    const cancelar = programarConFisica(() => this.completarMallaAhora());
    this.pendienteMalla = { aplicado, piezas, cancelar };
    return true;
  }

  /** Calcula ya los convexos pendientes (antes de otro gesto). true si había algo pendiente. */
  completarMallaAhora(): boolean {
    const p = this.pendienteMalla;
    if (!p) return false;
    this.pendienteMalla = null;
    p.cancelar();
    // Otro cambio llegó antes (deshacer con el botón, otra operación): ya no es el mismo paso.
    if (this.modelo.vista !== p.aplicado) return true;
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const g0 = this.modelo.grafo;
    const r = conConvexosDeMalla(g0, p.piezas);
    this.ultimosConvexosMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    for (const a of r.avisos) this.oyentes.alAviso(a);
    if (r.grafo.piezas.every((x, i) => x === g0.piezas[i])) return true;
    // BL-VR-18: el paso con convexos conserva el nombre del que reemplaza.
    const nombre = this.modelo.historial.siguienteDeshacer;
    this.modelo.deshacer();
    if (nombre) this.modelo.aplicarConNombre(r.grafo, nombre);
    else this.modelo.aplicarCambio(r.grafo);
    return true;
  }

  /** ¿Elige el toque un subelemento? Con Modelar abierto sobre una pieza con malla, sin gizmo en uso ni asa bajo el puntero. */
  protected tocaSubelemento(e: PointerEvent): boolean {
    return this.activo && e.target === this.escena.lienzo && this.sel.eligeSubelementos && !this.gizmo.arrastrando && !this.arrastre && !this.escena.asaBajo(e.clientX, e.clientY);
  }

  /**
   * Elige el vértice, la arista o la cara bajo (x, y) de la pieza elegida (la clase del segmento, o la más cercana). `sumar`: Mayús + clic o «Elegir más».
   * `vuelta`: Alt + clic en una arista elige toda la vuelta (`bucleDeAristas`). true si había un subelemento ahí.
   */
  elegirSubelementoEn(x: number, y: number, op: { sumar?: boolean; vuelta?: boolean; radioPx?: number } = {}): boolean {
    const s = this.sel.seleccion;
    if (!this.sel.eligeSubelementos || (s.tipo !== 'pieza' && s.tipo !== 'punto')) return false;
    const uid = s.pieza;
    const p = (this.modelo.vista as GrafoVehiculo).piezas.find((x) => x.uid === uid);
    const m = p && mallaEnVehiculo(p);
    if (!p?.malla || !m) return false;
    const b = subelementoBajo(m, (v) => this.escena.aPantalla(v), this.escena.rayoPantalla(x, y), x, y, this.sel.claseSubelemento, op.radioPx ?? 16, !!p.espejada);
    if (!b) return false;
    let ids: IdSubelemento[] = [b.id];
    if (op.vuelta && b.clase === 'arista') ids = bucleDeAristas(p.malla, b.id as IdArista);
    const r = this.sel.elegirSubelemento(uid, b.clase, ids, { sumar: !!op.sumar });
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r.ok;
  }

  /** V, A y C (`TECLAS_F11`, de contexto: las pone `src/entrada/entrada.ts`) eligen la clase; lo pendiente se aplica antes de cualquier otra tecla. */
  override procesar(a: AccionesEntrada, dt: number): void {
    if (this.pendienteMalla && !this.dibujar.abierta && Object.values(a.pulsados).some(Boolean)) this.completarMallaAhora();
    if (this.sel.eligeSubelementos || this.sel.subelemento) {
      if (a.pulsados.subelementoVertice) this.sel.elegirClaseSubelemento('vertice');
      if (a.pulsados.subelementoArista) this.sel.elegirClaseSubelemento('arista');
      if (a.pulsados.subelementoCara) this.sel.elegirClaseSubelemento('cara');
    }
    super.procesar(a, dt);
  }

  /**
   * Con Modelar abierto sobre una pieza con malla y sin subelemento elegido, el toque es de la malla (como con Conectar o Boceto): el gizmo de la pieza no se
   * dibuja ni se agarra, así sus asas no tapan los vértices y las aristas. Con un subelemento, el gizmo es el suyo.
   */
  override estadoGizmo(): EstadoGizmo | null {
    // BL-T11-ASAS (`Gizmo.md` v4): con Extruir, Hueco o Bisel abiertos, el gizmo es el asa N o B de la operación (en lugar del de lo elegido).
    const asa = this.activo ? this.modelarF11.estadoGizmoAsaF11() : null;
    if (asa) return asa;
    if (this.sel.eligeSubelementos && !this.sel.subelemento) return null;
    return super.estadoGizmo();
  }

  override empezarArrastreGizmo(asa: IdAsa): boolean {
    this.completarMallaAhora();
    if (esAsaOperacion(asa)) return this.activo && this.modelarF11.empezarAsaF11(asa);
    return super.empezarArrastreGizmo(asa);
  }

  /** BL-T11-ASAS: el arrastre del asa N o B va a Modelar, con cómo se ven los ejes en su pivote (de a 1 mm por su dirección). */
  override arrastrarGizmo(dx: number, dy: number, anillo?: { desde: [number, number]; pivote: [number, number] }): void {
    if (!this.modelarF11.arrastrandoAsa) return super.arrastrarGizmo(dx, dy, anillo);
    const ejes = this.ejesPantalla?.();
    if (ejes) this.modelarF11.arrastrarAsaF11(dx, dy, ejes);
  }

  override soltarGizmo(): ResultadoAccion {
    if (!this.modelarF11.arrastrandoAsa) return super.soltarGizmo();
    const r = this.modelarF11.soltarAsaF11();
    if (r.ok && r.aviso) this.oyentes.alAviso(r.aviso);
    return r;
  }

  override cancelarGizmo(): void {
    if (this.modelarF11.cancelarAsaF11()) return;
    super.cancelarGizmo();
  }

  override aplicarAccion(id: IdAccionSeleccion): ResultadoAccion {
    this.completarMallaAhora();
    return super.aplicarAccion(id);
  }

  // ——— Esculpir (`esculpido-piezas`, D-29) ———

  protected esTelefono(): boolean {
    return esTelefono();
  }

  protected opEsc(): { vecinas: ModoVecinas } {
    return { vecinas: this.vecinas };
  }

  protected reiniciarEsculpir(): void {
    this.puntoSel = null;
    this.huecoSel = null;
    this.modoSumar = false;
    this.modoLinea = false;
    this.referencia = null;
    this.previaEsc = null;
    this.arrastre = null;
  }

  protected piezaParaEsculpir(): { p: PiezaColocada; nombre: string } | null {
    const e = this.piezaElegida();
    return e?.d ? { p: e.p, nombre: e.d.nombre } : null;
  }

  protected estaEsculpiendo(): boolean {
    const e = this.piezaParaEsculpir();
    return this.herramienta?.tipo === 'esculpir' && !!e && motivoNoEsculpible(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid) === null;
  }

  /** La forma que se muestra ahora: la que se está arrastrando, o la de la pieza. */
  protected esculpidoMostrado(): Esculpido | null {
    if (this.previaEsc?.esculpido) return this.previaEsc.esculpido;
    const e = this.piezaParaEsculpir();
    return e ? esculpidoActual(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid) : null;
  }

  protected aMundo(p: PiezaColocada, local: Vec3): Vec3 {
    const v = new Vector3(...local).applyQuaternion(cuaternionDe(p.rotacion)).add(new Vector3(...p.posicion));
    return [v.x, v.y, v.z];
  }

  protected aLocal(p: PiezaColocada, mundo: Vec3): Vec3 {
    const v = new Vector3(...mundo).sub(new Vector3(...p.posicion)).applyQuaternion(cuaternionDe(p.rotacion).invert());
    return [v.x, v.y, v.z];
  }

  protected snap(v: number, libre = this.paso === 'libre'): number {
    const paso = libre ? PASO_LIBRE_M : PASO_PUNTO_M;
    return Math.round(Math.round(v / paso) * paso * 1e4) / 1e4;
  }

  /** Los puntos de control, las marcas de arista y el hueco elegido, en la escena. */
  protected refrescarControles(): void {
    if (this.herramienta?.tipo === 'boceto') return this.dibujarBoceto();
    const e = this.piezaParaEsculpir();
    const esc = this.herramienta?.tipo === 'esculpir' && e && this.estaEsculpiendo() ? this.esculpidoMostrado() : null;
    if (!e || !esc) {
      this.escena.mostrarControles(null);
      return;
    }
    const h = esc.huecos.find((x) => x.id === this.huecoSel);
    const seg: number[] = [];
    if (h) {
      const l = segmentosHueco(h);
      for (let i = 0; i < l.length; i += 3) seg.push(...this.aMundo(e.p, [l[i]!, l[i + 1]!, l[i + 2]!]));
    }
    const a = this.arrastre;
    if (a?.tipo === 'linea' && a.movido) seg.push(...a.desde, ...a.hasta);
    this.escena.mostrarControles({
      puntos: esc.puntos.map((pt) => ({ posicion: this.aMundo(e.p, pt.posicion), elegido: pt.id === this.puntoSel })),
      marcas: this.modoSumar ? aristasConCentro(esc).map((a) => this.aMundo(e.p, a.centro)) : [],
      hueco: seg.length ? seg : null,
    });
  }

  protected estadoEsculpir(): EstadoEsculpir {
    const e = this.piezaParaEsculpir();
    const g = this.modelo.vista as GrafoVehiculo;
    const base: EstadoEsculpir = {
      nombre: e?.nombre ?? '',
      esculpible: false,
      masaKg: 0,
      volumenM3: 0,
      antes: null,
      paso: this.paso,
      pasoM: this.paso === 'libre' ? PASO_LIBRE_M : PASO_PUNTO_M,
      puntos: [],
      puntoElegido: null,
      modoSumar: false,
      vecinas: this.vecinas,
      conVecinas: false,
      soldadaCon: 0,
      huecos: [],
      huecoElegido: null,
      esculpida: false,
      choque: null,
      puedeSumarPunto: false,
      puedeSumarHueco: false,
      puedeSumarCorte: false,
      modoLinea: false,
    };
    if (!e) return { ...base, nombre: '', motivo: 'Toca un bloque para esculparlo.' };
    const no = motivoNoEsculpible(g, this.def, e.p.uid);
    if (no) return { ...base, motivo: `${e.nombre}: ${no}.` };
    const d = this.def(e.p.tipo)!;
    const esc = this.esculpidoMostrado()!;
    const mostrada = this.previaEsc?.ok ? (this.previaEsc.grafo.piezas.find((x) => x.uid === e.p.uid) ?? e.p) : e.p;
    const hecha = esculpidaDe(d, mostrada);
    return {
      ...base,
      esculpible: true,
      masaKg: masaKg(d, mostrada),
      volumenM3: volumenM3(d, mostrada),
      antes: this.referencia ? { masaKg: this.referencia.masaKg, volumenM3: this.referencia.volumenM3 } : null,
      puntos: esc.puntos.map((p) => ({ id: p.id, posicion: p.posicion, sumado: !!p.arista })),
      puntoElegido: this.puntoSel && esc.puntos.some((p) => p.id === this.puntoSel) ? this.puntoSel : null,
      modoSumar: this.modoSumar,
      conVecinas: g.uniones.some((u) => u.a.pieza === e.p.uid || u.b.pieza === e.p.uid),
      soldadaCon: miembrosDe(g, e.p.uid).length - 1,
      huecos: esc.huecos,
      huecoElegido: this.huecoSel && esc.huecos.some((h) => h.id === this.huecoSel) ? this.huecoSel : null,
      esculpida: !!mostrada.esculpido,
      choque: hecha ? textoChoque(hecha.colliders()) : null,
      puedeSumarPunto: esc.puntos.length < MAX_PUNTOS_CONTROL,
      puedeSumarHueco: esc.huecos.filter((h) => h.tipo !== 'corte').length < MAX_HUECOS,
      puedeSumarCorte: esc.huecos.filter((h) => h.tipo === 'corte').length < MAX_CORTES,
      modoLinea: this.modoLinea,
    };
  }

  /** Qué hay bajo el dedo o el cursor: un punto de control (o, sumando, el medio de una arista). */
  protected controlCerca(x: number, y: number, radio: number): { tipo: 'punto'; id: string } | { tipo: 'marca'; arista: [string, string] } | null {
    const e = this.piezaParaEsculpir();
    const esc = this.esculpidoMostrado();
    if (!e || !esc) return null;
    const cerca = (mundo: Vec3) => {
      const s = this.escena.aPantalla(mundo);
      return Math.hypot(s.x - x, s.y - y);
    };
    let mejor: { d: number; r: { tipo: 'punto'; id: string } | { tipo: 'marca'; arista: [string, string] } } | null = null;
    if (this.modoSumar) {
      // BL-MOD: un rombo tapado por la propia pieza (del otro lado) no se toca.
      const r = this.escena.rayoPantalla(x, y);
      const hasta = this.tocarSuperficie(x, y)?.distancia ?? Infinity;
      const visible = (m: Vec3) => Math.hypot(m[0] - r.origen[0], m[1] - r.origen[1], m[2] - r.origen[2]) <= hasta + 0.03;
      // BL-MOD: el rombo del medio de una arista gana solo si se toca casi encima; si no, el toque suma el punto donde cae (sumarDondeToca).
      for (const a of aristasConCentro(esc)) {
        const m = this.aMundo(e.p, a.centro);
        const d = cerca(m);
        if (d <= radio * 0.6 && visible(m) && (!mejor || d < mejor.d)) mejor = { d, r: { tipo: 'marca', arista: a.arista } };
      }
      // Sumando, un toque sobre la pieza suma ahí (o elige el punto que esté a menos de 4 cm): no se toman los puntos por cercanía en pantalla.
      return mejor?.r ?? null;
    }
    for (const pt of esc.puntos) {
      const d = cerca(this.aMundo(e.p, pt.posicion));
      if (d <= radio && (!mejor || d < mejor.d)) mejor = { d, r: { tipo: 'punto', id: pt.id } };
    }
    return mejor?.r ?? null;
  }

  protected alBajarControl(e: PointerEvent): void {
    // F11: un toque nuevo aplica antes lo que esperaba sus convexos; con la malla en Modelar, el toque es para elegir (o, si se arrastra, para la cámara).
    if (!this.dibujar.abierta) this.completarMallaAhora();
    this.toqueSub = null;
    if (this.tocaSubelemento(e)) {
      this.toqueSub = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), sumar: e.shiftKey, vuelta: e.altKey, raton: e.pointerType === 'mouse' };
      return;
    }
    // BL-T10-CIERRE (tarea H, Wlady 1a): con Modelar abierto en «Forma», agarrar una esquina de la pieza elegida pasa a «Puntos» y la arrastra en el mismo
    // gesto (antes el toque soltaba la pieza y hacía falta tocar la pestaña «Puntos»: un paso más).
    if (this.activo && e.target === this.escena.lienzo && !this.arrastre && this.herramienta?.tipo === 'forma' && !this.dibujar.abierta) {
      const pe = this.piezaParaEsculpir();
      const radio = e.pointerType === 'mouse' ? 16 : 30;
      if (pe && motivoNoEsculpible(this.modelo.vista as GrafoVehiculo, this.def, pe.p.uid) === null && this.controlCerca(e.clientX, e.clientY, radio)?.tipo === 'punto')
        this.elegirPestana('puntos');
    }
    if (!this.activo || e.target !== this.escena.lienzo || !this.estaEsculpiendo() || this.arrastre) return;
    this.ultimoTipoPuntero = e.pointerType;
    if (this.modoLinea) {
      // BL-MOD parte 3: la línea del corte se traza sobre el plano de la cámara que pasa por el centro de la pieza.
      const p = this.piezaParaEsculpir()!.p;
      const desde = this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, p.posicion);
      if (!desde) return;
      e.stopPropagation();
      e.preventDefault();
      this.escena.congelarReserva(true);
      try {
        this.escena.lienzo.setPointerCapture(e.pointerId);
      } catch {
        /* sin captura */
      }
      this.arrastre = { tipo: 'linea', pointerId: e.pointerId, x: e.clientX, y: e.clientY, movido: false, desde, hasta: desde, vista: this.escena.rayoPantalla(e.clientX, e.clientY).dir, base: this.modelo.grafo };
      this.referencia = this.valoresDe(this.modelo.grafo, p.uid);
      return;
    }
    const c = this.controlCerca(e.clientX, e.clientY, e.pointerType === 'mouse' ? 16 : 30);
    if (!c) {
      if (this.modoSumar && this.sumarDondeToca(e.clientX, e.clientY)) (e.stopPropagation(), e.preventDefault());
      return;
    }
    e.stopPropagation();
    e.preventDefault();
    this.escena.congelarReserva(true);
    try {
      this.escena.lienzo.setPointerCapture(e.pointerId);
    } catch {
      /* sin captura, el arrastre sigue por los eventos del contenedor */
    }
    if (c.tipo === 'marca') {
      this.arrastre = { tipo: 'marca', arista: c.arista, pointerId: e.pointerId, x: e.clientX, y: e.clientY, movido: false };
      return;
    }
    const p = this.piezaParaEsculpir()!.p;
    const pt = this.esculpidoMostrado()!.puntos.find((x) => x.id === c.id)!;
    const mundo = this.aMundo(p, pt.posicion);
    this.puntoSel = c.id;
    this.modoSumar = false;
    // Los ▲▼ del panel comparan con lo que había antes de este gesto.
    this.referencia = this.valoresDe(this.modelo.vista as GrafoVehiculo, p.uid);
    const bajo = this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, mundo) ?? mundo;
    this.arrastre = {
      tipo: 'punto',
      id: c.id,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      movido: false,
      base: this.modelo.grafo,
      origenMundo: mundo,
      desfase: [mundo[0] - bajo[0], mundo[1] - bajo[1], mundo[2] - bajo[2]],
    };
    this.sincronizarPanel();
  }

  protected alMoverControl(e: PointerEvent): void {
    const a = this.arrastre;
    if (!a || e.pointerId !== a.pointerId) return;
    e.stopPropagation();
    if (!a.movido && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 5) return;
    a.movido = true;
    if (a.tipo === 'linea') {
      const pieza = this.piezaParaEsculpir();
      const hasta = pieza && this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, pieza.p.posicion);
      if (!pieza || !hasta) return;
      a.hasta = hasta;
      this.previsualizarEscultura(cortarConLinea(a.base, this.def, pieza.p.uid, a.desde, a.hasta, a.vista, false, this.opEsc()), 'Cortar con línea');
      return;
    }
    if (a.tipo !== 'punto') return;
    const pieza = this.piezaParaEsculpir();
    if (!pieza) return;
    const bajo = this.escena.puntoEnPlanoCamara(e.clientX, e.clientY, a.origenMundo);
    if (!bajo) return;
    const mundo: Vec3 = [bajo[0] + a.desfase[0], bajo[1] + a.desfase[1], bajo[2] + a.desfase[2]];
    const local = this.aLocal(pieza.p, mundo).map((v) => this.snap(v)) as Vec3;
    this.previsualizarEscultura(moverPuntoEnConjunto(a.base, this.def, pieza.p.uid, a.id, local, this.opEsc()), `Mover el punto ${a.id}`);
  }

  protected alSubirControl(e: PointerEvent): void {
    const t = this.toqueSub;
    if (t && e.pointerId === t.pointerId) {
      this.toqueSub = null;
      const corto = Math.hypot(e.clientX - t.x, e.clientY - t.y) <= MOVIMIENTO_TOQUE_PX && performance.now() - t.t <= DURACION_TOQUE_MS;
      if (corto && !this.gizmo.arrastrando && this.elegirSubelementoEn(e.clientX, e.clientY, { sumar: t.sumar, vuelta: t.vuelta, radioPx: t.raton ? 16 : 30 })) {
        // El toque fue del subelemento: no llega al taller (no elige ni suelta la pieza).
        e.stopPropagation();
        e.preventDefault();
        // BL-T11-ARREGLOS (BL-F11-VIVO 10): la cámara orbital vio la bajada y no ve esta subida; quedaba arrastrando y giraba con cada movimiento del ratón
        // (al ir a la hoja, al tomar el gizmo). Un `pointercancel` la suelta sin que el taller tome el toque.
        this.escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, bubbles: true }));
        this.punteros.delete(e.pointerId);
        this.abajo = null;
      }
      return;
    }
    const a = this.arrastre;
    if (!a || e.pointerId !== a.pointerId) return;
    e.stopPropagation();
    this.arrastre = null;
    this.escena.congelarReserva(false);
    try {
      this.escena.lienzo.releasePointerCapture(e.pointerId);
    } catch {
      /* ya soltado */
    }
    const pieza = this.piezaParaEsculpir();
    if (!pieza) return;
    if (a.tipo === 'marca') {
      if (!a.movido) this.sumarEnArista(a.arista);
      return;
    }
    if (a.tipo === 'linea') {
      const previa = this.previaEsc;
      this.previaEsc = null;
      if (!a.movido || !previa) return this.refrescarControles();
      this.modoLinea = false;
      this.aplicarEscultura(previa, 'Cortar con línea', a.base);
      return;
    }
    const previa = this.previaEsc;
    this.previaEsc = null;
    if (!a.movido || !previa) {
      this.refrescarControles();
      return;
    }
    const antes = pieza ? esculpidoActual(a.base, this.def, pieza.p.uid)?.puntos.find((x) => x.id === a.id)?.posicion : undefined;
    const despues = previa.esculpido?.puntos.find((x) => x.id === a.id)?.posicion;
    const dist = antes && despues ? Math.hypot(despues[0] - antes[0], despues[1] - antes[1], despues[2] - antes[2]) : null;
    this.aplicarEscultura(previa, `Mover el punto ${a.id}`, a.base, dist !== null ? nombreMoverPunto(a.id, dist) : undefined);
  }

  protected alCancelarControl(e: PointerEvent): void {
    const a = this.arrastre;
    if (!a || e.pointerId !== a.pointerId) return;
    this.arrastre = null;
    this.escena.congelarReserva(false);
    this.previaEsc = null;
    this.cancelarPrevia();
    this.sincronizarPanel();
  }

  protected valoresDe(g: GrafoVehiculo, uid: Uid): { masaKg: number; volumenM3: number } | null {
    const p = g.piezas.find((x) => x.uid === uid);
    const d = p && this.def(p.tipo);
    return p && d ? { masaKg: masaKg(d, p), volumenM3: volumenM3(d, p) } : null;
  }

  /** Mientras se arrastra: el fantasma de la forma que quedaría, la vista previa con ▲▼ y el panel con la masa y el volumen de antes y después. */
  protected previsualizarEscultura(r: ResultadoEsculpir, titulo: string): void {
    this.previaEsc = r;
    const pieza = this.piezaParaEsculpir();
    if (!pieza) return;
    const d = this.def(pieza.p.tipo)!;
    const nueva = r.grafo.piezas.find((x) => x.uid === pieza.p.uid) ?? pieza.p;
    this.escena.mostrarFantasma(nueva, d, r.ok);
    const g = this.arrastre?.tipo === 'punto' ? this.arrastre.base : this.modelo.grafo;
    const v: VistaPrevia = {
      titulo: `${titulo} · ${pieza.nombre}`,
      diferencia: diferenciaGrafos(g, r.grafo, this.def),
      valida: r.ok,
      pideConfirmar: false,
      ayuda: r.ok ? 'Suelta para aplicar. Deshacer lo revierte.' : 'Así no se puede aplicar.',
    };
    if (r.motivo) v.motivo = r.motivo;
    if (r.avisos.length) v.nota = r.avisos.join(' ');
    // En el teléfono la tarjeta taparía el vehículo: el panel de esculpir ya muestra la masa y el volumen con ▲▼.
    if (!this.esTelefono()) this.oyentes.alVistaPrevia(v);
    this.panelEsc.actualizar(this.estadoEsculpir());
    this.refrescarControles();
  }

  /** Aplica un cambio de la forma esculpida como un solo paso de deshacer, y muestra lo que cambió (▲▼). */
  protected aplicarEscultura(r: ResultadoEsculpir, titulo: string, antes: GrafoVehiculo = this.modelo.grafo, nombre?: string): void {
    const pieza = this.piezaParaEsculpir();
    this.cancelarPrevia();
    this.previaEsc = null;
    for (const a of r.avisos) this.oyentes.alAviso(a);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo ?? 'esa forma no es válida'}.`);
      this.sincronizarPanel();
      return;
    }
    if (pieza && !this.referencia) this.referencia = this.valoresDe(antes, pieza.p.uid);
    if (r.id && r.esculpido?.huecos.some((h) => h.id === r.id)) this.huecoSel = r.id;
    // BL-VR-18: el paso se llama como el gesto, con su medida cuando la tiene («Mover el punto P3 0,5 m», «Cortar con línea»).
    this.modelo.aplicarConNombre(r.grafo, nombre ?? titulo);
    // BL-T9-CIERRE (BL-F9-VIVO 6): el punto nuevo se elige después de aplicar el cambio: antes, la selección lo validaba contra el grafo viejo (donde no
    // existe) y se quedaba en el punto de antes.
    if (r.id && r.esculpido?.puntos.some((p) => p.id === r.id)) this.puntoSel = r.id;
    if (pieza && !this.esTelefono()) {
      this.oyentes.alVistaPrevia({
        titulo: `${titulo} · ${pieza.nombre}`,
        diferencia: diferenciaGrafos(antes, r.grafo, this.def),
        valida: true,
        pideConfirmar: false,
        ayuda: 'Hecho. Deshacer lo revierte.',
        ...(r.avisos.length ? { nota: r.avisos.join(' ') } : {}),
      });
    }
  }

  /** Un botón del panel: calcula, y si es válido aplica (cada pulsación es un paso de deshacer). */
  protected gestoEscultura(titulo: string, hacer: (g: GrafoVehiculo, uid: Uid) => ResultadoEsculpir, nombre?: string): void {
    const pieza = this.piezaParaEsculpir();
    if (!pieza || !this.estaEsculpiendo()) return;
    const g = this.modelo.grafo;
    this.referencia = this.valoresDe(g, pieza.p.uid);
    this.aplicarEscultura(hacer(g, pieza.p.uid), titulo, g, nombre);
  }

  protected empujarPunto(eje: 0 | 1 | 2, sentido: 1 | -1): void {
    const id = this.puntoSel;
    const esc = this.esculpidoMostrado();
    const pt = esc?.puntos.find((x) => x.id === id);
    if (!id || !pt) return this.oyentes.alAviso('Elige un punto de control.');
    const paso = this.paso === 'libre' ? PASO_LIBRE_M : PASO_PUNTO_M;
    const v = pt.posicion[eje]!;
    // Siempre se mueve al menos un paso: de un valor fuera de la grilla, al siguiente punto de la grilla en ese sentido.
    const k = v / paso;
    const nuevo = (sentido > 0 ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1) * paso;
    const pos = [...pt.posicion] as Vec3;
    pos[eje] = Math.round(nuevo * 1e4) / 1e4;
    this.gestoEscultura(`Mover el punto ${id}`, (g, uid) => moverPuntoEnConjunto(g, this.def, uid, id, pos, this.opEsc()), nombreMoverPunto(id, pos[eje]! - v));
  }

  /** BL-MOD: dónde toca la pieza elegida el rayo de la pantalla (marco local) y a qué distancia de la cámara (m). */
  protected tocarSuperficie(x: number, y: number): { lugar: LugarEnPieza; distancia: number } | null {
    const e = this.piezaParaEsculpir();
    const esc = this.esculpidoMostrado();
    const d = e && this.def(e.p.tipo);
    if (!e || !esc || !d) return null;
    const forma = construirEsculpido(d, esc);
    if (!forma.valido) return null;
    const r = this.escena.rayoPantalla(x, y);
    const origen = this.aLocal(e.p, r.origen);
    const dir = new Vector3(...r.dir).applyQuaternion(cuaternionDe(e.p.rotacion).invert());
    const lugar = lugarEnPieza(forma, esc, origen, [dir.x, dir.y, dir.z]);
    if (!lugar) return null;
    const golpe = lugar.posicion;
    // La distancia del golpe real (no la del punto o la arista a la que se imanta) es la del rayo hasta la cara; basta la del lugar.
    return { lugar, distancia: Math.hypot(golpe[0] - origen[0], golpe[1] - origen[1], golpe[2] - origen[2]) };
  }

  /** BL-MOD: con «Sumar punto», tocar la pieza suma un punto ahí (sobre la arista o libre en la cara). true si tocó la pieza. */
  protected sumarDondeToca(x: number, y: number): boolean {
    const lugar = this.tocarSuperficie(x, y)?.lugar;
    if (!lugar) return false;
    if (lugar.tipo === 'punto') {
      this.puntoSel = lugar.id;
      this.modoSumar = false;
      this.sincronizarPanel();
      return true;
    }
    this.modoSumar = false;
    this.gestoEscultura(lugar.tipo === 'arista' ? 'Sumar un punto en la arista' : 'Sumar un punto libre', (g, uid) => sumarPuntoEn(g, this.def, uid, lugar, this.opEsc()));
    return true;
  }

  protected sumarEnArista(arista: [string, string]): void {
    this.modoSumar = false;
    this.gestoEscultura('Sumar un punto', (g, uid) => sumarPunto(g, this.def, uid, arista, this.opEsc()));
  }

  protected quitarPuntoElegido(): void {
    const id = this.puntoSel;
    if (!id) return;
    this.puntoSel = null;
    this.gestoEscultura('Quitar un punto', (g, uid) => quitarPunto(g, this.def, uid, id, this.opEsc()));
  }

  protected invertirCorte(): void {
    const h = this.huecoActual();
    if (h?.tipo !== 'corte') return;
    // El mismo plano, mirando al otro lado: se quita la otra parte.
    this.cambiarHuecoElegido({ normal: h.normal.map((x) => -x) as Vec3 });
  }

  protected sumarHueco(tipo: 'caja' | 'cilindro' | 'corte'): void {
    this.gestoEscultura(tipo === 'caja' ? 'Hueco de caja' : tipo === 'cilindro' ? 'Hueco de cilindro' : 'Corte plano', (g, uid) => ponerHueco(g, this.def, uid, tipo, 'z', this.opEsc()));
  }

  protected huecoActual(): Hueco | null {
    return this.esculpidoMostrado()?.huecos.find((h) => h.id === this.huecoSel) ?? null;
  }

  protected empujarHueco(campo: CampoHueco, sentido: 1 | -1): void {
    const h = this.huecoActual();
    if (!h) return this.oyentes.alAviso('Elige un hueco.');
    const paso = 0.05 * sentido;
    if (h.tipo === 'corte') {
      // BL-MOD parte 3: el corte se corre por su normal (0,025 m) y se inclina o se gira de 15° en 15°.
      if (campo === 'dist') return this.cambiarHuecoElegido({ posicion: h.posicion.map((x, i) => Math.round((x + 0.025 * sentido * h.normal[i]!) * 1e4) / 1e4) as Vec3 }, conMedida('Correr el corte', 0.025 * sentido, 'm'));
      const { inclinacion, rumbo } = angulosCorte(h.normal);
      const pasoAng = (v: number) => (sentido > 0 ? Math.floor(v / 15 + 1e-6) + 1 : Math.ceil(v / 15 - 1e-6) - 1) * 15;
      if (campo === 'incl') {
        const incl = Math.min(180, Math.max(0, pasoAng(inclinacion)));
        return this.cambiarHuecoElegido({ normal: normalCorte(incl, rumbo) }, conMedida('Inclinar el corte a', incl, '°').replace(/ °$/, '°'));
      }
      if (campo === 'rumbo') return this.cambiarHuecoElegido({ normal: normalCorte(inclinacion, pasoAng(rumbo)) }, conMedida('Girar el corte a', pasoAng(rumbo), '°').replace(/ °$/, '°'));
      return;
    }
    if (campo.startsWith('pos')) {
      const pos = [...h.posicion] as Vec3;
      pos[Number(campo[3])] = Math.round((pos[Number(campo[3])]! + paso) * 1e3) / 1e3;
      return this.cambiarHuecoElegido({ posicion: pos }, conMedida(`Mover el hueco ${'XYZ'[Number(campo[3])]}`, paso, 'm'));
    }
    if (campo.startsWith('med') && h.tipo === 'caja') {
      const m = [...h.medidas] as Vec3;
      m[Number(campo[3])] = Math.round((m[Number(campo[3])]! + paso) * 1e3) / 1e3;
      return this.cambiarHuecoElegido({ medidas: m }, conMedida(`Hueco ${'XYZ'[Number(campo[3])]}`, m[Number(campo[3])]!, 'm'));
    }
    if (h.tipo === 'cilindro') {
      if (campo === 'radio') {
        const radio = Math.round((h.radio + 0.01 * sentido) * 1e3) / 1e3;
        return this.cambiarHuecoElegido({ radio }, conMedida('Radio del hueco', radio, 'm'));
      }
      if (campo === 'largo') {
        const largo = Math.round((h.largo + paso) * 1e3) / 1e3;
        return this.cambiarHuecoElegido({ largo }, conMedida('Largo del hueco', largo, 'm'));
      }
    }
  }

  protected cambiarHuecoElegido(c: Parameters<typeof cambiarHueco>[4], nombre?: string): void {
    const id = this.huecoSel;
    if (!id) return;
    this.gestoEscultura('Mover o medir el hueco', (g, uid) => cambiarHueco(g, this.def, uid, id, c, this.opEsc()), nombre);
  }

  protected quitarHuecoElegido(): void {
    const id = this.huecoSel;
    if (!id) return;
    this.huecoSel = null;
    this.gestoEscultura('Quitar el hueco', (g, uid) => quitarHueco(g, this.def, uid, id, this.opEsc()));
  }

  protected restablecerEscultura(): void {
    this.puntoSel = null;
    this.huecoSel = null;
    this.gestoEscultura('Forma de fábrica', (g, uid) => restablecerEsculpido(g, this.def, uid));
  }
}

/** BL-VR-18: el nombre del paso al mover un punto de control con las flechas: «Mover el punto P3 0,5 m» (lo que se movió, con signo). Pura. */
export function nombreMoverPunto(id: string, deltaM: number): string {
  return conMedida(`Mover el punto ${id}`, Math.round(deltaM * 1000) / 1000, 'm');
}
