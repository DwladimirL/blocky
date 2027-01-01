// Taller (editor-construccion), capa `modelar-conectar`: Boceto y extruir, Forma, Soldar y Unir.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import type { CambioForma } from '../../catalogo/parametricas/forma';
import { esParametrica, medidasForma, parametrosEfectivos, parametrosPorDefecto } from '../../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { conMedida } from '../../historial/nombres';
import type { Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { diferenciaGrafos } from '../../stats/calculo';
import { desoldar, estaSoldada, evaluarSoldadura, resumenDe, soldar } from '../../vehiculo/soldadura';
import { cambiarForma } from '../forma';
import { nombrePieza } from '../../contratos/nombres';
import { HerramientaUnir } from '../herramienta-unir';
import { NOMBRE_UNION } from '../unir';
import { reconocerMecanismos } from '../../vehiculo/reconocer-mecanismos';
import { type EstadoPanelBoceto } from '../../ui/panel-boceto';
import { ejeDeVista, extruirBoceto, problemaDeBoceto } from '../boceto';
import { vistaPorId } from '../../render/vistas-taller';
import { conUnionesDeContacto } from '../grupo';
import { girarFrente, textoFrente, type SentidoFrente } from '../frente';
import type { VistaPrevia } from './tipos';
import { TallerSeparar } from './separar';
import { dondeSeMueve } from './vivos';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { ClaseSubelemento, PestanaModelar, PestanaModelarF11 } from '../../contratos/seleccion';
import type { ResultadoAccion } from '../seleccion';
import type { ModelarF11 } from '../../ui/modelar/controlador';
import type { Dibujar } from '../dibujo/controlador';
import { abrirTrozo } from '../../perezoso/cargador';
import { dibujarQuieto, modelarQuieto } from '../../perezoso/modelar-quieto';
import { modelarSiEsta, trozoModelar } from '../../perezoso/modelar-trozo';
import { extrasDeHoja, ID_PIEZA_BOCETO } from './tipos';
import { esMoldeable, type PestanaModelarF16 } from '../../contratos/seleccion';
import type { Uid } from '../../contratos/comunes';

export abstract class TallerModelarConectar extends TallerSeparar {
  // ——— Boceto y extruir (BL-MOD parte 8) ———

  /** La normal de la vista exacta puesta (hacia la cámara), o null en la vista libre. */
  protected normalBoceto(): Vec3 | null {
    const v = this.escena.vistaActual;
    if (!v) return null;
    const d = vistaPorId(v).direccion;
    return ejeDeVista([d.x, d.y, d.z]);
  }

  /** Un toque en la escena con «Boceto»: suma un punto sobre el plano de la vista, con el imán. */
  protected tocarBoceto(x: number, y: number): void {
    const n = this.normalBoceto();
    const v = this.escena.vistaActual;
    if (!n || !v) return this.oyentes.alAviso('Para dibujar, pon una vista exacta: Frente, Izquierda o Arriba en el panel (o teclas 1–6).');
    if (this.vistaBoceto !== v) {
      if (this.puntosBoceto.length) this.oyentes.alAviso('Cambiaste de vista: el boceto empieza de nuevo en este plano.');
      this.puntosBoceto = [];
      this.vistaBoceto = v;
    }
    const c = this.escena.centroOrbita;
    const por: Vec3 = this.puntosBoceto[0] ?? [c.x, c.y, c.z];
    const p = this.escena.puntoEnPlanoCamara(x, y, por);
    if (!p) return;
    const eje = n.findIndex((k) => k !== 0);
    const paso = this.pasoBocetoM;
    const q = p.map((v2, i) => (i === eje ? por[i]! : Math.round(Math.round(v2 / paso) * paso * 10000) / 10000)) as Vec3;
    const ultimo = this.puntosBoceto[this.puntosBoceto.length - 1];
    if (ultimo && ultimo.every((v2, i) => Math.abs(v2 - q[i]!) < 1e-6)) return;
    this.puntosBoceto.push(q);
    this.sincronizarPanel();
  }

  protected puntos2dBoceto(): [number, number][] {
    const n = this.normalBoceto();
    if (!n) return [];
    const eje = n.findIndex((k) => k !== 0);
    const [a, b] = [0, 1, 2].filter((i) => i !== eje) as [number, number];
    return this.puntosBoceto.map((p) => [p[a]!, p[b]!]);
  }

  protected estadoBoceto(): EstadoPanelBoceto {
    const v = this.escena.vistaActual;
    if (v && this.vistaBoceto && v !== this.vistaBoceto) {
      this.puntosBoceto = [];
      this.vistaBoceto = v;
    }
    const pts = this.puntos2dBoceto();
    let area = 0;
    for (let i = 0; i < pts.length; i++) area += pts[i]![0] * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * pts[i]![1];
    return {
      vista: v ? vistaPorId(v).nombre : null,
      puntos: this.puntosBoceto.length,
      pasoM: this.pasoBocetoM,
      altoM: this.altoBocetoM,
      areaM2: pts.length >= 3 ? Math.abs(area) / 2 : null,
      motivo: !v ? 'pon una vista exacta' : problemaDeBoceto(pts),
    };
  }

  /** Los puntos del boceto y sus líneas (cerrando en el primero), por encima de todo. */
  protected dibujarBoceto(): void {
    const pts = this.puntosBoceto;
    if (!pts.length || !this.escena.vistaActual) return this.escena.mostrarControles(null);
    const seg: number[] = [];
    for (let i = 0; i < pts.length - 1 || (pts.length >= 3 && i === pts.length - 1); i++) seg.push(...pts[i]!, ...pts[(i + 1) % pts.length]!);
    this.escena.mostrarControles({ puntos: pts.map((posicion, i) => ({ posicion, elegido: i === pts.length - 1 })), marcas: [], hueco: seg });
  }

  extruir(): void {
    const n = this.normalBoceto();
    if (!n) return this.oyentes.alAviso('Para extruir, pon una vista exacta y dibuja el contorno.');
    const r = extruirBoceto(this.modelo.grafo, this.def, this.puntosBoceto, n, this.altoBocetoM);
    if (!r.ok) return this.oyentes.alAviso(`No se puede extruir: ${r.motivo}.`);
    this.modelo.aplicarConNombre(r.grafo, conMedida('Extruir boceto', this.altoBocetoM * 1000, 'mm'));
    this.puntosBoceto = [];
    this.sincronizarPanel();
    this.oyentes.alAviso(`Pieza nueva de ${r.piezas.length} ${r.piezas.length === 1 ? 'bloque' : 'bloques soldados'}, ${this.altoBocetoM.toLocaleString('es-ES')} m de alto.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''} Puedes esculpirla, moverla o unirla.`);
  }

  protected extrasCopia() {
    return extrasDeHoja(this.herramienta);
  }

  /** Gira el vehículo 90° para que su lado izquierdo (−90) o derecho (+90) quede de frente (+Z). Se deshace con Ctrl+Z. */
  girarFrente(sentido: SentidoFrente): void {
    if (this.mesaAbierta) return this.oyentes.alAviso('El frente es del vehículo: sal de la mesa para girarlo.');
    const r = girarFrente(this.modelo.grafo, this.def, sentido);
    if (!r.ok) return this.oyentes.alAviso(`No se giró: ${r.motivo}.`);
    this.limpiarCandidata();
    this.modelo.aplicarConNombre(r.grafo, `Girar el frente ${sentido > 0 ? '+' : '−'}90°`);
    this.escena.centrarOrbita(r.grafo, this.def);
    this.oyentes.alAviso(textoFrente(sentido));
  }

  protected piezaElegida() {
    const uid = this.seleccion[0];
    const p = uid ? this.modelo.vista.piezas.find((x) => x.uid === uid) : undefined;
    return p ? { p, d: this.def(p.tipo) } : null;
  }

  /** La vista previa de una forma (mientras se arrastra el deslizador): masa, stats y fantasma, antes de soltar. */
  previsualizarForma(cambio: CambioForma): void {
    const e = this.piezaElegida();
    if (!e?.d) return;
    const g = this.modelo.grafo;
    const r = cambiarForma(g, this.def, e.p.uid, cambio);
    const nueva = r.grafo.piezas.find((p) => p.uid === e.p.uid)!;
    this.escena.mostrarFantasma(nueva, e.d, r.ok);
    const notas = [...r.recortes.map((x) => x.texto)];
    if (r.desplazadas.length) notas.push(`${r.desplazadas.length} pieza(s) se corren para seguir pegadas.`);
    if (r.estiradas) notas.push(`${r.estiradas} unión(es) quedan estiradas: hay un anillo de uniones que no se puede acomodar entero.`);
    const v: VistaPrevia = {
      titulo: `Forma de ${e.d.nombre}`,
      diferencia: diferenciaGrafos(g, r.grafo, this.def),
      valida: r.ok,
      pideConfirmar: false,
      ayuda: r.ok ? 'Suelta para aplicar. Deshacer lo revierte.' : 'No se puede aplicar esta forma.',
    };
    if (r.motivo) v.motivo = r.motivo;
    if (notas.length) v.nota = notas.join(' ');
    this.oyentes.alVistaPrevia(v);
  }

  /** Aplica una forma. Un valor fuera de rango se recorta al límite y se avisa. */
  aplicarForma(cambio: CambioForma): void {
    const e = this.piezaElegida();
    this.cancelarPrevia();
    if (!e?.d) return;
    const r = cambiarForma(this.modelo.grafo, this.def, e.p.uid, cambio);
    for (const rec of r.recortes) this.oyentes.alAviso(rec.texto);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      this.sincronizarPanel();
      return;
    }
    const igual = JSON.stringify(r.grafo.piezas) === JSON.stringify(this.modelo.vista.piezas);
    if (!igual) {
      const despues = r.grafo.piezas.find((p) => p.uid === e.p.uid);
      this.modelo.aplicarConNombre(r.grafo, despues ? nombrePasoForma(e.d, e.p, despues) : `Forma de ${e.d.nombre}`);
    }
    if (r.estiradas) this.oyentes.alAviso(`${r.estiradas} unión(es) quedaron estiradas.`);
    this.sincronizarPanel();
  }

  restablecerForma(): void {
    const e = this.piezaElegida();
    if (!e?.d || !esParametrica(e.d)) return;
    const f = parametrosPorDefecto(e.d);
    this.aplicarForma({ escala: f.escala, ahusado: f.ahusado, densidadKgM3: f.densidadKgM3 });
  }

  /** Quita el fantasma y la vista previa de la forma o de la soldadura. */
  cancelarPrevia(): void {
    this.escena.mostrarFantasma(null, undefined, false);
    this.oyentes.alVistaPrevia(null);
  }

  protected vistaPreviaSoldar(): void {
    if (this.herramienta?.tipo !== 'soldar' || this.seleccion.length < 2) return;
    // BL-VR-6: las que se tocan y nunca quedaron unidas cuentan como unidas (Soldar las une antes).
    const g = conUnionesDeContacto(this.modelo.grafo, this.def, this.seleccion);
    const ev = evaluarSoldadura(g, this.def, this.seleccion);
    const resumen = ev.ok ? resumenDe(g, this.def, ev.piezas) : null;
    const r = ev.ok ? soldar(g, this.def, this.seleccion) : null;
    const v: VistaPrevia = {
      titulo: ev.ok ? `Soldar ${ev.piezas.length} piezas` : 'Soldar',
      diferencia: diferenciaGrafos(this.modelo.grafo, r && r.ok ? r.grafo : g, this.def),
      valida: ev.ok,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
      etiquetaConfirmar: 'Soldar',
      ayuda: ev.ok ? 'Pulsa Soldar o Enter. La masa no cambia: es la suma de las piezas.' : 'No se pueden soldar estas piezas.',
    };
    if (!ev.ok) v.motivo = ev.motivo;
    else if (resumen) v.nota = `Se funden ${resumen.piezas} piezas en una: ${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg, ${resumen.volumenM3.toLocaleString('es-ES', { maximumFractionDigits: 3 })} m³.`;
    this.oyentes.alVistaPrevia(v);
  }

  // ——— Unir (BL-MEC) ———

  /** Tiñe las piezas elegidas y pone el panel al día. */
  protected sincronizarUnir(): void {
    this.seleccion = this.unirH.elegidas;
    this.refrescar();
    this.panelUnir.actualizar(this.herramienta?.tipo === 'unir' ? this.estadoUnir() : null, this.herramienta?.tipo === 'unir' ? reconocerMecanismos(this.modelo.grafo, this.def) : []);
  }

  /** El estado de la hoja Unir. BL-T9-CIERRE (BL-F9-VIVO 5): con Conectar abierto desde una pieza elegida, esa pieza ya es la base: la ayuda pide la segunda. */
  protected estadoUnir(): ReturnType<HerramientaUnir['estado']> {
    const e = this.unirH.estado(this.modelo.grafo, this.def);
    const s = this.sel.seleccion;
    if (e.paso === 'elegir-a' && s.tipo === 'pieza') return { ...e, ayuda: `Base: ${nombrePieza(this.modelo.grafo, s.pieza, this.def)}. Toca la segunda pieza, la que va a girar o moverse.` };
    return e;
  }

  confirmarUnir(): void {
    const tipo = this.unirH.tipo;
    const r = this.unirH.confirmar(this.modelo.grafo, this.def);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede unir: ${r.motivo}.`);
      return;
    }
    const nombre = NOMBRE_UNION[tipo];
    this.modelo.aplicarConNombre(r.grafo, `${r.cambiada ? 'Cambiar unión a' : 'Unir con'} ${nombre.toLowerCase()}`);
    this.oyentes.alAviso(`${r.cambiada ? 'Unión cambiada a' : 'Unidas con'} ${nombre}. ${dondeSeMueve(this.modelo.vista, this.def, r.union.uid)}${r.notas.length ? ` ${r.notas.join(' ')}` : ''}`);
    this.sincronizarUnir();
  }

  quitarUnion(): void {
    const r = this.unirH.quitar(this.modelo.grafo);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede quitar: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarConNombre(r.grafo, 'Quitar unión');
    this.oyentes.alAviso('Unión quitada. Si una pieza quedó suelta, se ve transparente.');
    this.sincronizarUnir();
  }

  soldarSeleccion(): void {
    const r = soldar(conUnionesDeContacto(this.modelo.grafo, this.def, this.seleccion), this.def, this.seleccion);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede soldar: ${r.motivo}.`);
      return;
    }
    const resumen = resumenDe(r.grafo, this.def, r.piezas);
    this.seleccion = r.piezas;
    this.cancelarPrevia();
    this.modelo.aplicarConNombre(r.grafo, `Soldar ${r.piezas.length} piezas`);
    this.oyentes.alAviso(`${r.piezas.length} piezas soldadas en una (${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg).`);
  }

  separarSeleccion(): void {
    const uid = this.seleccion.find((u) => estaSoldada(this.modelo.vista as GrafoVehiculo, u));
    if (!uid) return;
    const r = desoldar(this.modelo.grafo, uid);
    if (!r.ok) {
      this.oyentes.alAviso(r.motivo);
      return;
    }
    this.cancelarPrevia();
    this.modelo.aplicarConNombre(r.grafo, `Separar ${r.piezas.length} piezas`);
    this.oyentes.alAviso(`${r.piezas.length} piezas separadas: siguen unidas, sin la soldadura.`);
  }

  // ——— F11 (BL-T11-HOJAS): pestañas de Modelar (Malla · Pincel · Caja) y Combinar; la lógica vive en `src/ui/modelar/controlador.ts` ———
  // Sin campos con inicializador (regla de `src/editor/taller/`): el controlador se crea la primera vez que se lee.

  declare private f11?: ModelarF11;
  declare private f11Quieto?: ModelarF11;
  declare private f16Quieto?: Dibujar;

  /** El controlador de las pestañas de Modelar de F11 (lo usan `src/arranque/gizmo.ts`, la selección de subelementos y las pruebas). F20: hasta que llega su trozo, uno quieto que lo pide. */
  get modelarF11(): ModelarF11 {
    if (!this.f11) {
      const t = this;
      const modulo = modelarSiEsta();
      if (!modulo) return (this.f11Quieto ??= modelarQuieto(this.anfitrionQuieto(), (hacer) => this.conModelar(() => hacer(this.modelarF11))));
      this.f11 = new modulo.ModelarF11({
        get sel() {
          return t.sel;
        },
        get def() {
          return t.def;
        },
        get modelo() {
          return t.modelo;
        },
        get escena() {
          return t.escena;
        },
        get espejo() {
          return t.espejo;
        },
        sincronizarPanel: () => this.sincronizarPanel(),
        avisarNo: (m) => this.avisarNo(m),
        aviso: (m) => this.oyentes.alAviso(m),
        elegirPestana: (p) => this.elegirPestana(p),
        abrirHerramienta: (h) => this.abrirHerramienta(h),
      });
    }
    return this.f11;
  }

  private anfitrionQuieto(): Parameters<typeof modelarQuieto>[0] {
    return { sel: this.sel, def: this.def, modelo: this.modelo, sincronizarPanel: () => this.sincronizarPanel(), elegirPestana: (p) => this.elegirPestana(p) };
  }

  /** Hace algo cuando esté el trozo de Modelar, con su «Cargando…» y su «Reintentar», y pone la hoja al día. */
  private conModelar(hacer: () => void): void {
    abrirTrozo(trozoModelar, () => {
      hacer();
      this.sincronizarPanel();
    });
  }

  /** Abre una pestaña de Modelar (Dibujar · Forma · Malla · Pincel · Caja). */
  elegirPestanaF11(p: PestanaModelarF16): ResultadoAccion {
    if (p === 'dibujar') return this.abrirDibujar();
    this.dibujar.cerrar();
    return this.modelarF11.elegirPestanaF11(p);
  }

  /** La clase de subelemento elegida en la pestaña Malla (V · A · C) y el paso de moverlo, en m: los lee la selección de subelementos. */
  get claseSubelementoF11(): ClaseSubelemento {
    return this.modelarF11.claseSubelementoF11;
  }

  get pasoSubelementoF11M(): number {
    return this.modelarF11.pasoSubelementoF11M;
  }

  protected pestanasHojaModelar(): (PestanaModelar | PestanaModelarF11)[] {
    // F16: con «Dibujar» delante. Las hojas de F9 nombran las suyas por su tipo; la cabecera (`htmlCabezaHoja`) las pinta todas.
    return this.modelarF11.pestanasHoja() as (PestanaModelar | PestanaModelarF11)[];
  }

  protected sincronizarModelarF11(): boolean {
    const dibujar = this.dibujar.sincronizar();
    // La pieza deja (o recupera) el tinte de lo elegido.
    this.refrescar();
    return this.modelarF11.sincronizar() || dibujar;
  }

  protected override teclasModelarF11(a: AccionesEntrada): boolean {
    return this.dibujar.teclas(a) || this.modelarF11.teclas(a);
  }

  protected override subirNivelModelarF11(): boolean {
    return this.dibujar.subirNivel() || this.modelarF11.subirNivel();
  }

  protected override accionModelarF11(id: string): ResultadoAccion | null {
    if (id === 'dibujar') return this.abrirDibujar();
    const r = this.modelarF11.accion(id);
    if (r?.ok) this.dibujar.cerrar();
    return r;
  }

  protected override gizmoTapadoF11(): boolean {
    return this.dibujar.abierta || this.modelarF11.gizmoTapado();
  }

  // ——— F16 (BL-T16-DIBUJAR, D-144): «Dibujar» en las caras; la lógica vive en `src/editor/dibujo/controlador.ts` ———

  declare private f16?: Dibujar;

  /** Aplica un cambio de malla como un paso y deja su choque para después del cuadro; lo hace la capa `esculpir`. */
  protected abstract aplicarMallaAlSoltar(g: GrafoVehiculo, piezas: Uid[], nombre?: string): boolean;
  abstract get esperandoConvexos(): boolean;

  /** El controlador de «Dibujar» (lo usan `src/arranque/dibujo.ts`, `src/arranque/gizmo.ts` y las pruebas). */
  get dibujar(): Dibujar {
    if (!this.f16) {
      const t = this;
      const modulo = modelarSiEsta();
      if (!modulo) return (this.f16Quieto ??= dibujarQuieto(this.anfitrionQuieto(), (hacer) => this.conModelar(() => hacer(this.dibujar))));
      this.f16 = new modulo.Dibujar({
        sel: this.sel,
        def: this.def,
        modelo: this.modelo,
        escena: this.escena,
        get manosLibres() {
          return t.activo && t.herramienta === null && t.sel.herramienta === null && !t.montando && !t.guardando;
        },
        get esperandoChoque() {
          return t.esperandoConvexos;
        },
        sincronizarPanel: () => this.sincronizarPanel(),
        aviso: (m) => this.oyentes.alAviso(m),
        abrirModelar: () => this.abrirHerramienta('modelar'),
        aplicar: (g, piezas, nombre) => this.aplicarMallaAlSoltar(g, piezas, nombre),
      });
    }
    return this.f16;
  }

  /** Abre «Dibujar» sobre la pieza elegida (la barra, la tecla E, la pestaña de Modelar). */
  abrirDibujar(destino: 'esta' | 'nueva' = 'esta'): ResultadoAccion {
    if (!modelarSiEsta() && this.dibujar.hayPieza) return this.conModelar(() => void this.abrirDibujar(destino)), { ok: true };
    this.modelarF11.dejarPestana();
    const r = this.dibujar.abrir({ destino });
    return r.ok ? r : this.avisarNo(r.motivo);
  }

  /** Boceto (Piezas): con una pieza donde dibujar, el dibujo va en una de sus caras y sale como pieza nueva; sin ninguna, la hoja de las vistas exactas. */
  protected override bocetoEnCara(): boolean {
    const seMoldea = (uid: Uid | undefined) => {
      const p = this.modelo.vista.piezas.find((x) => x.uid === uid) as PiezaColocada | undefined;
      return p && esMoldeable(p, this.def(p.tipo)) ? p.uid : null;
    };
    const s = this.sel.seleccion;
    const r = this.escena.lienzo.getBoundingClientRect();
    const uid =
      seMoldea(s.tipo === 'pieza' ? s.pieza : undefined) ??
      seMoldea(this.escena.raycastPiezas(r.left + r.width / 2, r.top + r.height / 2)?.pieza) ??
      this.modelo.vista.piezas.map((p) => seMoldea(p.uid)).find((u) => u !== null);
    if (!uid) return false;
    this.elegir(null);
    this.sel.elegir({ tipo: 'pieza', pieza: uid });
    return this.abrirDibujar('nueva').ok;
  }

  /** El Boceto de siempre, sobre el plano de una vista exacta (lo ofrece «Dibujar» con destino «Pieza nueva»). */
  bocetoEnVista(): void {
    this.dibujar.terminar();
    this.elegir({ tipo: 'boceto' });
    this.oyentes.alCambiarPiezaEnMano({ tipo: 'pieza', id: ID_PIEZA_BOCETO });
  }

  override alCargarPlano(recortes?: ReadonlyMap<Uid, string>): void {
    super.alCargarPlano(recortes);
    this.dibujar.alCargarPlano();
  }

  override procesar(a: AccionesEntrada, dt: number): void {
    // Deshacer quita primero el contorno que se dibujó después del último paso (no está en el historial).
    if (a.pulsados.deshacer && this.dibujar.deshacerContorno()) a = { ...a, pulsados: { ...a.pulsados, deshacer: false } };
    super.procesar(a, dt);
  }
}

/**
 * BL-VR-18: el nombre del paso al cambiar la forma de una pieza, con su medida: «Tamaño X 750 mm», «Ahusado 30 %», «Densidad 2 700 kg/m³» (varias, unidas
 * con « · »). Si no cambió nada que se mida, «Forma de <pieza>». Pura.
 */
export function nombrePasoForma(def: DefinicionPieza, antes: PiezaColocada, despues: PiezaColocada): string {
  const a = parametrosEfectivos(def, antes.parametros);
  const b = parametrosEfectivos(def, despues.parametros);
  const partes: string[] = [];
  const mb = medidasForma(def, b);
  for (const i of [0, 1, 2] as const) if (a.escala[i] !== b.escala[i]) partes.push(conMedida(`Tamaño ${'XYZ'[i]}`, Math.round(mb[i]! * 1000), 'mm'));
  if (a.ahusado !== b.ahusado) partes.push(conMedida('Ahusado', Math.round(b.ahusado * 100), '%'));
  if (a.densidadKgM3 !== b.densidadKgM3) partes.push(conMedida('Densidad', b.densidadKgM3, 'kg/m³'));
  return partes.length ? partes.join(' · ') : `Forma de ${def.nombre}`;
}
