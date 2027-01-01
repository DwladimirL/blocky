// Taller (editor-construccion), capa `seleccion`: F9: selección única, barra contextual, gizmo, hojas de antes, activar y refrescar.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import type { Uid } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { consumidoresConFuente, esConsumidor } from '../../energia/red';
import { diferenciaGrafos } from '../../stats/calculo';
import { puntosLibres } from '../candidata';
import { reconocerMecanismos } from '../../vehiculo/reconocer-mecanismos';
import type { EjeEnPantalla, EjeGizmo, EstadoGizmo, HerramientaTaller, IdAccionSeleccion, IdAsa, PestanaHerramienta } from '../../contratos/seleccion';
import { BOTONES_TALLER_F9, GIRO_GRUPO_MAX_GRADOS, GIRO_GRUPO_MIN_GRADOS, acotarPasoMoverM, asaPorId } from '../../contratos/seleccion';
import { type ResultadoAccion } from '../seleccion';
import { cantidadDePuntero } from '../gizmo';
import { ID_PIEZA_BOCETO, herramientaViejaDe, VIEJAS_DEL_TALLER_F9 } from './tipos';
import type { HojaDeAntes, VistaPrevia } from './tipos';
import { sueltasDe, type Sueltas } from '../sueltas';
import { TallerBase } from './base';
import { porSoltar, rigidezDe, textoRigida } from './vivos';

export abstract class TallerSeleccion extends TallerBase {
  // ——— F9: selección única, barra contextual y gizmo ———


  /** Cambió lo elegido o la herramienta de la selección: abre o cierra la herramienta de antes que le corresponde, y repinta. */
  protected alCambiarSeleccion(): void {
    if (this.sincronizandoSeleccion) return;
    this.sincronizandoSeleccion = true;
    try {
      const clave = `${this.sel.herramienta ?? ''}/${this.sel.pestana ?? ''}`;
      if (clave !== this.herrSel) {
        this.herrSel = clave;
        const vieja = herramientaViejaDe(this.sel.herramienta, this.sel.pestana);
        const actual = this.herramienta?.tipo ?? null;
        if (vieja !== actual && (vieja !== null || (actual !== null && VIEJAS_DEL_TALLER_F9.has(actual)))) {
          this.desdeSeleccion = true;
          try {
            this.elegir(vieja ? ({ tipo: vieja } as HojaDeAntes) : null);
          } finally {
            this.desdeSeleccion = false;
          }
          if (vieja === 'unir') this.panelUnir.actualizar(this.unirH.estado(this.modelo.grafo, this.def), reconocerMecanismos(this.modelo.grafo, this.def));
        }
      }
      this.refrescar();
      this.sincronizarPanel();
    } finally {
      this.sincronizandoSeleccion = false;
    }
  }

  /** Aplica una acción de la barra contextual o de su menú «Más» por su `id` (`data-accion`); avisa lo hecho o el motivo. */
  aplicarAccion(id: IdAccionSeleccion): ResultadoAccion {
    // F11 (BL-T11-HOJAS): Combinar y las operaciones de la barra por clase abren la hoja de Modelar.
    const f11 = this.accionModelarF11(id as string);
    if (f11) return f11;
    if ((id as string) === 'rigidaAlManejar') return this.alternarRigida();
    const r = this.sel.aplicarAccion(id);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    else if (r.aviso) this.oyentes.alAviso(r.aviso);
    return r;
  }

  /** F19 (D-178): «Rígida al manejar» de lo elegido; un paso de deshacer. Si no se puede cambiar, dice por qué. */
  alternarRigida(): ResultadoAccion {
    const e = rigidezDe(this.modelo.vista, this.def, this.sel.piezas);
    if (!e) return this.avisarNo('Elige una pieza unida con una bisagra, una corredera o una rótula.');
    if (!e.cambiables.length) return this.avisarNo(textoRigida(e.razon) ?? 'No se puede ahora.');
    this.modelo.fijarVivas(e.cambiables, e.rigida);
    return { ok: true };
  }

  /** F19: «Soltar los mecanismos» de un plano de antes: las que se pueden mover, en un paso de deshacer. Devuelve cuáles. */
  soltarMecanismos(): Uid[] {
    const uids = porSoltar(this.modelo.vista, this.def);
    this.modelo.fijarVivas(uids, true);
    return uids;
  }

  /** F19: «Dejar igual»: el plano recuerda que ya se decidió. */
  dejarMecanismos(): void {
    this.modelo.dejarVivasIgual();
  }

  /** BL-T9-CIERRE (`Gizmo.md` G2): «Tamaño ×f» de lo unido o de varias, alrededor de su centro; un paso de deshacer. */
  tamanoSeleccion(factor: number): ResultadoAccion {
    const r = this.sel.escalar(factor);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    else this.oyentes.alAviso(r.aviso ?? `Tamaño ×${factor.toLocaleString('es-ES')}.`);
    return r;
  }

  /** El paso con que los anillos y R giran lo unido o varias (1–90°, D-49). */
  get pasoGiroGrupoGrados(): number {
    return this.pasoGiroGrupo;
  }

  ponerPasoGiroGrupo(grados: number): void {
    this.pasoGiroGrupo = Math.min(GIRO_GRUPO_MAX_GRADOS, Math.max(GIRO_GRUPO_MIN_GRADOS, Math.round(grados)));
    this.oyentes.alAviso(`Lo elegido gira de a ${this.pasoGiroGrupo}°.`);
  }

  /** Cuánto se mueve lo unido o varias con las flechas y el asa del gizmo, en m (0,01–10, por defecto 0,5). */
  get pasoMoverGrupoM(): number {
    return this.pasoGrupoM;
  }

  /**
   * «Más» · Mover de a: cambia el paso de mover lo unido o varias. Acepta un número o el texto del campo («1,3»); lo acota y redondea con `acotarPasoMoverM`
   * y lo avisa con su unidad. Devuelve el paso que quedó, o null si el texto no es un número (el paso no cambia y dice por qué).
   */
  ponerPasoMoverGrupo(pedido: number | string): number | null {
    const m = acotarPasoMoverM(pedido);
    if (m === null) {
      this.oyentes.alAviso('El paso de mover es un número en metros, de 0,01 a 10.');
      return null;
    }
    this.pasoGrupoM = m;
    this.oyentes.alAviso(`Lo elegido se mueve de a ${m.toLocaleString('es-ES')} m.`);
    return m;
  }

  /** Abre una herramienta del taller unificado (Modelar, Conectar, Ajustar) con su pestaña. */
  abrirHerramienta(h: HerramientaTaller, pestana?: PestanaHerramienta): ResultadoAccion {
    const r = this.sel.abrirHerramienta(h, pestana);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r;
  }

  elegirPestana(p: PestanaHerramienta): ResultadoAccion {
    const r = this.sel.elegirPestana(p);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r;
  }

  /**
   * Esc o «◀ Taller» (`subirNivel`): suelta un nivel — arrastre del gizmo → foco del gizmo → «Elegir más» → herramienta (o la herramienta de antes, la pieza en la
   * mano, montar o guardar un ensamble) → lo elegido. Devuelve false si no había nada que soltar (para que la prueba y el modo Vía lo usen).
   */
  subirNivel(): boolean {
    if (this.gizmo.pulsar('subirNivel')) return true;
    if (this.subirNivelModelarF11()) return true;
    // F9 (cierre de la tanda 3): Lógica es una hoja más: Esc o «◀ Taller» la cierran antes que soltar lo elegido.
    if (this.editorLogica.estaAbierto) return (this.editorLogica.cerrar(), true);
    if (this.montando) return (this.cancelarMontaje(false), true);
    if (this.guardando) return (this.cerrarGuardar(), true);
    if (this.sel.eligiendoMas || this.sel.herramienta || this.sel.seleccion.tipo === 'punto') return this.sel.subirNivel() !== null;
    if (this.herramienta) return (this.elegir(null), true);
    return this.sel.subirNivel() !== null;
  }

  /**
   * «＋ Regla con esta pieza» (`PanelAjustar.md` v2, E9): cierra Ajustar (la pieza sigue elegida) y abre Lógica con una regla nueva cuyo objetivo ya es
   * la pieza elegida. Ahorra «⌖» y tocarla en la escena (tarea F del criterio 14 de F9).
   */
  reglaConPieza(): ResultadoAccion {
    const uid = this.sel.seleccion.tipo === 'pieza' ? this.sel.seleccion.pieza : null;
    if (!uid) return this.avisarNo('Elige una sola pieza para hacerle una regla.');
    this.sel.cerrarHerramienta();
    if (!this.editorLogica.reglaConPieza(uid)) return this.avisarNo('Esa pieza no recibe órdenes: elige una bisagra, un pistón, un motor, una rueda o un propulsor.');
    return { ok: true };
  }

  // ——— F11 (BL-T11-HOJAS): ganchos de las pestañas de Modelar; los pone la capa `modelar-conectar` ———

  /** Teclas con una pestaña de Modelar de F11 abierta (Caja, Pincel, aplicar). true si las usó. */
  protected teclasModelarF11(_a: AccionesEntrada): boolean {
    return false;
  }

  /** Esc con algo de F11 abierto (trazo, operación, Combinar, caja movida): lo suelta. true si soltó algo. */
  protected subirNivelModelarF11(): boolean {
    return false;
  }

  /** Una acción de la barra que abre la hoja de Modelar de F11 (Combinar, Hueco, Bisel…), o null si no es de F11. */
  protected accionModelarF11(_id: string): ResultadoAccion | null {
    return null;
  }

  /** El gizmo no se dibuja ni se agarra (Pincel, Caja o Combinar abiertos). */
  protected gizmoTapadoF11(): boolean {
    return false;
  }

  /** F16 (D-144): Boceto con piezas en el taller abre «Dibujar» con destino «Pieza nueva». true si lo abrió. */
  protected bocetoEnCara(): boolean {
    return false;
  }

  protected avisarNo(motivo: string): ResultadoAccion {
    this.oyentes.alAviso(motivo);
    return { ok: false, motivo };
  }

  /** Renombrar desde la placa de lo elegido (vacío vuelve al nombre del catálogo). */
  renombrarElegida(texto: string): ResultadoAccion {
    const r = this.sel.renombrar(texto);
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    return r;
  }

  /** El estado del gizmo para la escena (null sin nada elegido ni pieza en la mano). */
  estadoGizmo(): EstadoGizmo | null {
    // Con Conectar (Unir, Soldar, Cable) o Boceto abiertos el toque es de la hoja (las piezas y el giro, el origen y el destino del cable, los puntos
    // del contorno): el gizmo no se dibuja ni se agarra, así tocar el centro de una pieza no la mueve.
    const t = this.herramienta?.tipo;
    if (t === 'unir' || t === 'soldar' || t === 'cable' || t === 'boceto') return null;
    // F11 (BL-T11-HOJAS): con el Pincel, la Caja o Combinar abiertos el toque es de la hoja.
    if (this.gizmoTapadoF11()) return null;
    // BL-T11-DEUDA (ES3): con una pieza en la mano el gizmo es el de su fantasma; sin fantasma no se dibuja el de lo elegido (la pieza recién puesta),
    // así un toque para poner otra no agarra un asa de la de antes.
    if (t === 'pieza' && !this.candidata) return null;
    return this.activo ? this.gizmo.estado() : null;
  }

  /** La escena da cómo se ven los tres ejes del mundo (px por m y profundidad): las flechas mueven por el eje que se ve. */
  ponerProyeccionEjes(f: (() => Record<EjeGizmo, EjeEnPantalla>) | null): void {
    this.ejesPantalla = f;
  }

  /** El arrastre de un asa del gizmo (la escena dice qué asa hay bajo el puntero). false si no empieza: entonces el puntero es de la cámara. */
  empezarArrastreGizmo(asa: IdAsa): boolean {
    if (!this.activo) return false;
    return this.gizmo.empezarArrastre(asa);
  }

  /**
   * El puntero se movió durante el arrastre: `dx`, `dy` en px desde que empezó; para un anillo, dónde empezó y el centro del gizmo en pantalla. Sin la
   * proyección de la escena no se puede llevar a metros y no hace nada.
   */
  arrastrarGizmo(dx: number, dy: number, anillo?: { desde: [number, number]; pivote: [number, number] }): void {
    const e = this.gizmo.estado();
    const ejes = this.ejesPantalla?.();
    if (!e || !e.activa || !ejes) return;
    this.gizmo.arrastrar(cantidadDePuntero(asaPorId(e.activa), ejes, dx, dy, anillo));
  }

  soltarGizmo(): ResultadoAccion {
    const r = this.gizmo.soltar();
    if (!r.ok) this.oyentes.alAviso(r.motivo);
    else if (r.aviso) this.oyentes.alAviso(r.aviso);
    return r;
  }

  /** El dedo salió del marco o la pestaña perdió el foco: el arrastre se cancela (regla de los ejes a 0 de `CLAUDE.md`). */
  cancelarGizmo(): void {
    this.gizmo.cancelar();
  }

  /**
   * F10 (cierre de la tanda 5): la vista previa de otro editor (el modo técnico mientras se escribe): el fantasma de las piezas que cambian y la vista
   * previa ▲▼ con su título (la placa «Z: 1 000 → 1 250 mm»). null la quita.
   */
  previaExterna(p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean; titulo: string; motivo?: string } | null): void {
    if (!p) return this.previaGizmo(null);
    const piezas = p.grafo.piezas.filter((x) => p.piezas.includes(x.uid));
    this.escena.mostrarFantasmaGrupo(piezas, this.def, p.valida);
    const v: VistaPrevia = { titulo: p.titulo, diferencia: diferenciaGrafos(this.modelo.grafo, p.grafo, this.def), valida: p.valida, pideConfirmar: false, ayuda: 'Intro aplica · Esc deja el valor que estaba.' };
    if (p.motivo) v.motivo = p.motivo;
    this.oyentes.alVistaPrevia(v);
  }

  /** El grafo como quedaría con el arrastre del gizmo: fantasma de las piezas que se mueven y vista previa ▲▼. */
  protected previaGizmo(p: { grafo: GrafoVehiculo; piezas: Uid[]; valida: boolean } | null): void {
    if (!p) {
      this.escena.mostrarFantasmaGrupo(null, this.def, true);
      this.oyentes.alVistaPrevia(null);
      return;
    }
    const piezas = p.grafo.piezas.filter((x) => p.piezas.includes(x.uid));
    this.escena.mostrarFantasmaGrupo(piezas, this.def, p.valida);
    const e = this.gizmo.estado();
    const v: VistaPrevia = { titulo: e?.lectura ?? 'Gizmo', diferencia: diferenciaGrafos(this.modelo.grafo, p.grafo, this.def), valida: p.valida, pideConfirmar: false, ayuda: p.valida ? 'Suelta para aplicar. Deshacer lo revierte.' : 'Al soltar vuelve a donde estaba.' };
    if (!p.valida && e?.arrastre?.motivo) v.motivo = e.arrastre.motivo;
    this.oyentes.alVistaPrevia(v);
  }

  /** Un botón de entrada del gizmo, de girar o de quitar con lo elegido y sin herramienta de antes abierta. true si lo usó. */
  protected pulsarSeleccion(a: AccionesEntrada): boolean {
    if (this.sel.seleccion.tipo === 'nada' || this.montando || this.guardando) return false;
    if (this.teclasModelarF11(a)) return true;
    const vieja = this.herramienta?.tipo ?? null;
    if (vieja === 'pieza' || vieja === 'boceto' || vieja === 'cable') return false;
    const ejes = this.ejesPantalla?.() ?? undefined;
    let uso = false;
    for (const b of BOTONES_TALLER_F9) {
      if (b === 'subirNivel' || !a.pulsados[b]) continue;
      const r = this.gizmo.pulsar(b, ejes);
      if (r) ((uso = true), r.ok ? r.aviso && this.oyentes.alAviso(r.aviso) : this.oyentes.alAviso(r.motivo));
    }
    // R, X, Y y Z giran lo elegido con el gizmo solo sin herramienta abierta (con Forma abierta siguen como antes).
    if (vieja === null) {
      for (const b of ['rotarX', 'rotarY', 'rotarZ', 'rotar'] as const) {
        if (!a.pulsados[b]) continue;
        const r = this.gizmo.pulsar(b, ejes);
        if (r) ((uso = true), r.ok ? r.aviso && this.oyentes.alAviso(r.aviso) : this.oyentes.alAviso(r.motivo));
        break;
      }
      if (a.pulsados.quitar) ((uso = true), this.aplicarAccion(this.sel.seleccion.tipo === 'punto' ? 'quitarPunto' : 'quitar'));
    }
    return uso;
  }

  /** Se cargó otro plano: el editor de lógica tira el borrador del vehículo anterior y vuelve a Botones. */
  /** `recortes`: por pieza, lo que se recortó de su mecánica al abrir el plano (criterio 4 de F6); «Por dentro» lo avisa al abrir esa pieza. */
  alCargarPlano(recortes: ReadonlyMap<Uid, string> = new Map()): void {
    this.editorLogica.alCargarPlano();
    this.recortesAlCargar = new Map(recortes);
  }

  activar(si: boolean): void {
    this.activo = si;
    if (!si) {
      this.editorLogica.cerrar();
      this.limpiarCandidata();
      // Al probar el vehículo los paneles de ajustes se cierran (no quedan encima de los controles); `refrescar` los reabre al volver.
      this.panelEsc.actualizar(null);
      this.panelUnir.actualizar(null);
      this.panelBoceto.actualizar(null);
      this.panelMotor.actualizar({ ...this.estadoAjustar(), abierto: false });
    }
  }

  /** La paleta toma una pieza para colocar (Boceto abre su hoja) o la suelta (null). */
  tomarPieza(id: string | null): void {
    this.elegir(id ? { tipo: 'pieza', id } : null);
  }

  /** «Cancelar» de la vista previa: la candidata se va y la hoja abierta sigue. */
  cancelarVistaPrevia(): void {
    this.elegir(this.herramienta);
  }

  /** Cierra la hoja de antes que esté abierta y suelta lo elegido (al entrar al modo Vía). */
  soltarTodo(): void {
    this.elegir(null);
    this.sel.elegir({ tipo: 'nada' });
  }

  /** ¿Hay una hoja abierta (colocar, Boceto, Forma, Puntos, Unir…)? Sin ella, tocar una pieza con una capa encendida abre su detalle. */
  get hayHojaAbierta(): boolean {
    return this.herramienta !== null;
  }

  protected elegir(hPedida: HojaDeAntes): void {
    // F9: Boceto es la primera pieza del catálogo; elegirla abre su hoja (la herramienta de antes).
    const h: HojaDeAntes = hPedida?.tipo === 'pieza' && hPedida.id === ID_PIEZA_BOCETO && !hPedida.copia ? { tipo: 'boceto' } : hPedida;
    if (h !== hPedida && this.bocetoEnCara()) return;
    if (this.guardando) this.cerrarGuardar();
    if (this.montando) this.cancelarMontaje(false);
    this.herramienta = h;
    this.origenCable = null;
    this.indicePunto = -1;
    this.giroCandidata = [0, 0, 0];
    this.giroNormal = 0;
    this.superficie = null;
    if (!this.desdeSeleccion) {
      this.seleccion = [];
      if (this.sel.parteDe) this.sel.elegir({ tipo: 'nada' });
      this.unirH.reiniciar();
    }
    this.reiniciarEsculpir();
    this.reiniciarAjustar();
    this.ultimoApunte = null;
    this.limpiarCandidata();
    this.oyentes.alCambiarPiezaEnMano(h?.tipo === 'pieza' ? { tipo: 'pieza', id: h.id } : h?.tipo === 'boceto' ? { tipo: 'pieza', id: ID_PIEZA_BOCETO } : null);
    this.refrescar();
    this.sincronizarPanel();
  }

  /** El vehículo que se ve y se toca. F17 (D-148): con la mesa abierta, solo su conjunto; con un conjunto en la mano, todo menos él (capa `mesa`). */
  protected grafoALaVista(): GrafoVehiculo {
    return this.modelo.vista as GrafoVehiculo;
  }

  /** F18: lo que va en la mano ya estaba puesto (se separa o se monta): no es una copia y el espejo no le hace gemela. Siempre va con el encaje, sin los puntos amarillos. */
  protected get llevaPuestas(): boolean {
    return false;
  }

  private sueltasVistas: { de: GrafoVehiculo; sueltas: Sueltas } | null = null;

  /** F18 (D-165): lo suelto de lo que se ve: del vehículo o, con la mesa abierta, de su conjunto. */
  sueltasALaVista(): Sueltas {
    const g = this.grafoALaVista();
    if (this.sueltasVistas?.de !== g) this.sueltasVistas = { de: g, sueltas: sueltasDe(g, this.def) };
    return this.sueltasVistas.sueltas;
  }

  /** La altura donde se apoya lo que queda suelto, en m (capa `mesa`). */
  protected get alturaDelSuelo(): number {
    return 0;
  }

  refrescar(): void {
    const g = this.modelo.vista;
    // Solo se reconstruye lo que cambió: mover el cursor no debe rehacer todas las mallas.
    // El lado móvil de un actuador se ve en su posición de reposo salvo al colocar, cablear, quitar, soldar o esculpir: ahí todo se mide sobre la pieza como se armó.
    const tipoHerramienta = this.herramienta?.tipo;
    const verReposo = !tipoHerramienta || tipoHerramienta === 'ajustar' || tipoHerramienta === 'forma';
    // F16: al dibujar en sus caras, la pieza se ve de su color, sin el tinte de lo elegido: así se distinguen el contorno y el fondo del hoyo.
    const seleccion = this.sel.dibujando ? [] : this.sel.miradas;
    const firma = [this.versionGrafo, this.origenCable, this.destinoCable, seleccion.join(','), verReposo, g.anclaBanco ?? ''].join('|');
    if (firma !== this.firmaEscena) {
      this.firmaEscena = firma;
      const conFuente = consumidoresConFuente(g, this.def);
      const sinEnergia = g.piezas.filter((p) => esConsumidor(p.tipo, this.def) && !conFuente.has(p.uid)).map((p) => p.uid);
      this.escena.construirTaller(this.modelo.grafo, this.def, {
        // Lo que se soltó por una unión rota lleva solo la marca del daño (D-121).
        sueltas: this.sueltasALaVista().grupos.filter((s) => !s.porDano).map((s) => s.uids),
        sueloM: this.alturaDelSuelo,
        sinEnergia,
        faltantes: g.piezas.filter((p) => !this.def(p.tipo)).map((p) => p.uid),
        aQuitar: null,
        origenCable: this.origenCable,
        resaltada: this.destinoCable,
        seleccion,
        reposo: verReposo,
        ancla: g.anclaBanco ?? null,
      });
    }
    const obj = this.candidata?.objetivo ?? null;
    const firmaP = [this.versionGrafo, this.herramienta?.tipo ?? '', obj ? `${obj.pieza}/${obj.punto}` : '', this.montando ? 'montando' : ''].join('|');
    if (firmaP !== this.firmaPuntos) {
      this.firmaPuntos = firmaP;
      const libres = (this.herramienta?.tipo === 'pieza' && !this.llevaPuestas) || this.montando ? puntosLibres(this.grafoALaVista(), this.def) : [];
      this.escena.mostrarPuntos(libres, obj ? (libres.find((p) => p.pieza === obj.pieza && p.id === obj.punto)?.posicion ?? null) : null);
    }
  }

  protected limpiarCandidata(): void {
    const habia = this.candidata || this.destinoCable;
    this.candidata = null;
    this.destinoCable = null;
    this.escena.mostrarFantasma(null, undefined, false);
    this.oyentes.alVistaPrevia(null);
    if (habia) this.refrescar();
  }
}
