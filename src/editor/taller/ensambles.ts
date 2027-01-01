// Taller (editor-construccion), capa `ensambles`: Ensambles y «Mis piezas»: guardar, montar, huecos y la pieza candidata para las pruebas.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { diferenciaGrafos } from '../../stats/calculo';
import type { Candidata } from '../candidata';
import { grafoSin, puntoBajo, puntosLibres } from '../candidata';
import { superficieBajoRayo } from '../encaje-superficie';
import { nombrePieza } from '../../contratos/nombres';
import { grupoDe } from '../grupo';
import { puntosEnVehiculo } from '../../vehiculo/geometria';
import type { AlmacenEnsambles } from '../../ensambles';
import { calcularMontaje, calcularMontajeEnSuperficie, conPuntosMontaje, esSalidaDeGiro, guardarEnsamble, indicePunto, montarEnVacio } from '../../ensambles';
import type { EnsambleGuardado, PuntoMontaje } from '../../contratos/ensambles';
import { HojaGuardarEnsamble, HojaMontarEnsamble, PaletaEnsambles, type EstadoHojaGuardar, type PuntoHoja } from '../../ui/biblioteca-ensambles';
import { lugarDeNormal } from './tipos';
import { TallerEsculpir } from './esculpir';
import { conVivasNuevas } from './vivos';
import { sinSitioParaMotores } from '../motor-propio';

export abstract class TallerEnsambles extends TallerEsculpir {
  /** Para las pruebas automáticas. */
  // ——— Ensambles (F6, D-48) ———

  /**
   * Engancha la biblioteca de ensambles: la pestaña «Ensambles» de la paleta (`paleta`, el elemento `.bl-paleta`) y las hojas de guardar y montar.
   * `abrirBiblioteca` abre Planos en la pestaña «Ensambles».
   */
  usarEnsambles(almacen: AlmacenEnsambles, paleta: HTMLElement, abrirBiblioteca: () => void): void {
    this.ensambles = almacen;
    const raiz = this.escena.lienzo.parentElement ?? document.body;
    this.paletaEns = new PaletaEnsambles(paleta, {
      cambiarPestana: (p) => p === 'piezas' && this.cancelarMontaje(false),
      elegir: (id) => void this.elegirEnsamble(id),
      abrirBiblioteca,
    });
    this.hojaGuardar = new HojaGuardarEnsamble(raiz, {
      cambiarNombre: (n) => void this.cambiarNombreEnsamble(n),
      guardar: (n) => void this.guardarEnsambleAhora(n, false),
      reemplazar: (n) => void this.guardarEnsambleAhora(n, true),
      cancelar: () => this.cerrarGuardar(),
      quitarPunto: (i) => this.quitarPuntoEnsamble(i),
      sumarPunto: () => this.guardando && ((this.guardando.eligiendoPunto = true), this.mostrarGuardar()),
      terminarPunto: () => this.guardando && ((this.guardando.eligiendoPunto = false), this.mostrarGuardar()),
    });
    this.hojaMontar = new HojaMontarEnsamble(raiz, {
      girar: (g) => this.girarMontaje(g),
      montar: () => this.montarEnsambleAhora(),
      cancelar: () => this.cancelarMontaje(true),
      quitarHueco: () => this.quitarHuecos(),
    });
    void this.refrescarPaletaEnsambles();
  }

  /** Vuelve a leer la lista de la pestaña «Ensambles» (tras guardar, importar o borrar en la biblioteca). */
  async refrescarPaletaEnsambles(): Promise<void> {
    if (!this.ensambles || !this.paletaEns) return;
    try {
      this.paletaEns.mostrar(await this.ensambles.listar(), this.montando?.ensamble.id ?? null);
    } catch {
      this.paletaEns.mostrar([]);
    }
  }

  /** «Guardar como ensamble» de Mover: arma el borrador con lo elegido (con 1 pieza o ninguna, la hoja pide 2 o más: EG3). */
  protected async abrirGuardarEnsamble(): Promise<void> {
    if (!this.ensambles || !this.hojaGuardar) return this.oyentes.alAviso('Este navegador no deja guardar ensambles (IndexedDB).');
    const g = this.modelo.grafo;
    const piezas = grupoDe(g, this.seleccion);
    const nombre = this.guardando?.nombre ?? this.nombrePropuesto();
    if (piezas.length < 2) {
      this.guardando = null;
      this.hojaGuardar.mostrar({ piezas: piezas.length, miniatura: null, masaKg: 0, cifras: [], puntos: [], nombre, nombreUsado: false, eligiendoPunto: false, conLogica: false });
      return;
    }
    const r = guardarEnsamble(g, this.def, this.seleccion, nombre);
    if (!r.ok) return this.oyentes.alAviso(`No se puede guardar como ensamble: ${r.motivo}.`);
    this.guardando = { borrador: { ...r.ensamble, miniatura: this.escena.miniatura() }, eligiendoPunto: false, nombre, usado: false, reemplaza: null };
    await this.cambiarNombreEnsamble(nombre);
  }

  protected nombrePropuesto(): string {
    const g = this.modelo.grafo;
    const motor = this.seleccion.map((u) => g.piezas.find((p) => p.uid === u)).find((p) => p && this.def(p.tipo)?.categoria === 'motor');
    return motor ? `${nombrePieza(g, motor.uid, this.def)} y lo suyo` : 'Mi ensamble';
  }

  protected async cambiarNombreEnsamble(nombre: string): Promise<void> {
    const e = this.guardando;
    if (!e || !this.ensambles) return;
    e.nombre = nombre;
    const previo = nombre.trim() ? await this.ensambles.porNombre(nombre.trim()) : undefined;
    if (this.guardando !== e) return;
    e.usado = !!previo;
    e.reemplaza = previo ? { id: previo.id, creado: previo.creado } : null;
    this.mostrarGuardar();
  }

  protected mostrarGuardar(): void {
    const e = this.guardando;
    if (!this.hojaGuardar) return;
    this.sincronizarPanel();
    if (!e) return this.hojaGuardar.mostrar(null);
    const b = e.borrador;
    const estado: EstadoHojaGuardar = {
      piezas: b.contenido.grafo.piezas.length,
      miniatura: b.miniatura,
      masaKg: b.masaKg,
      cifras: b.cifras,
      puntos: b.montaje.map((m) => this.puntoHoja(b, m)),
      nombre: e.nombre,
      nombreUsado: e.usado,
      eligiendoPunto: e.eligiendoPunto,
      conLogica: !!b.contenido.grafo.logica,
    };
    this.hojaGuardar.mostrar(estado);
  }

  /** Un punto de montaje como lo lee el jugador: tipo, nombre de su pieza y lugar («abajo», «atrás», «entrada»). */
  protected puntoHoja(b: EnsambleGuardado, m: PuntoMontaje): PuntoHoja {
    const sub = b.contenido.grafo;
    const p = sub.piezas.find((x) => x.uid === m.pieza);
    const d = p && this.def(p.tipo);
    const pieza = p ? nombrePieza(sub, p.uid, this.def) : m.pieza;
    if (m.tipo === 'energia' || m.tipo === 'combustible') return { tipo: m.tipo, pieza, lugar: 'entrada' };
    const id = d?.puntosUnion[m.punto]?.id;
    const pt = d && p && id ? puntosEnVehiculo(d, p).find((x) => x.id === id) : undefined;
    return { tipo: m.tipo, pieza, lugar: pt ? lugarDeNormal(pt.normal) : '—' };
  }

  protected async guardarEnsambleAhora(nombre: string, reemplazar: boolean): Promise<void> {
    const e = this.guardando;
    if (!e || !this.ensambles) return;
    const limpio = nombre.trim();
    if (!limpio) return this.oyentes.alAviso('Ponle un nombre al ensamble.');
    const ahora = new Date().toISOString();
    const base = reemplazar && e.reemplaza ? { id: e.reemplaza.id, creado: e.reemplaza.creado } : {};
    try {
      await this.ensambles.guardar({ ...e.borrador, ...base, nombre: limpio, actualizado: ahora });
    } catch (err) {
      return this.oyentes.alAviso(`No se pudo guardar el ensamble: ${err instanceof Error ? err.message : String(err)}.`);
    }
    this.cerrarGuardar();
    this.oyentes.alAviso(`Ensamble «${limpio}» guardado: está en la pestaña «Ensambles» de la paleta y en Planos.`);
    await this.refrescarPaletaEnsambles();
  }

  protected cerrarGuardar(): void {
    const habia = !!this.guardando;
    this.guardando = null;
    this.hojaGuardar?.mostrar(null);
    if (habia) this.sincronizarPanel();
  }

  protected quitarPuntoEnsamble(i: number): void {
    const e = this.guardando;
    if (!e) return;
    const r = conPuntosMontaje(e.borrador, this.def, e.borrador.montaje.filter((_, j) => j !== i));
    if (!r.ok) return this.oyentes.alAviso(`No se quitó: ${r.motivo}.`);
    e.borrador = r.ensamble;
    this.mostrarGuardar();
  }

  /** «+ Punto»: el toque elige un punto libre de una pieza elegida; se suma al ensamble (en el marco del ensamble, por su uid). */
  protected tocarPuntoEnsamble(x: number, y: number): void {
    const e = this.guardando;
    if (!e) return;
    const imp = this.escena.raycastPiezas(x, y);
    const g = this.modelo.grafo;
    const grupo = new Set(grupoDe(g, this.seleccion));
    if (!imp || !grupo.has(imp.pieza)) return this.oyentes.alAviso('Toca un punto de unión de una de las piezas elegidas.');
    const pt = puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
    const pieza = g.piezas.find((p) => p.uid === imp.pieza);
    const d = pieza && this.def(pieza.tipo);
    const indice = pt && d ? indicePunto(d, pt.id) : -1;
    if (!pt || !d || indice < 0) return this.oyentes.alAviso('Ahí no hay un punto de unión de fábrica libre.');
    const r = conPuntosMontaje(e.borrador, this.def, [...e.borrador.montaje, { pieza: imp.pieza, punto: indice, tipo: esSalidaDeGiro(d, pt.id) ? 'eje-salida' : 'montaje' }]);
    if (!r.ok) return this.oyentes.alAviso(`No se sumó: ${r.motivo}.`);
    e.borrador = r.ensamble;
    e.eligiendoPunto = false;
    this.mostrarGuardar();
  }

  /** Elegir un ensamble de la paleta o «Montar» de la biblioteca: entra en modo montar (con la creación vacía, lo monta en el centro). */
  async elegirEnsamble(id: string): Promise<void> {
    if (!this.ensambles) return;
    const c = await this.ensambles.cargar(id);
    if (!c) return this.oyentes.alAviso('No encontré ese ensamble.');
    const lleno = sinSitioParaMotores(this.modelo.vista, c.ensamble.contenido.grafo.piezas);
    if (lleno) return this.oyentes.alAviso(lleno);
    if (this.herramienta !== null) this.elegir(null);
    this.cerrarGuardar();
    this.cancelarMontaje(false);
    this.paletaEns?.elegirPestana('ensambles');
    const i = c.ensamble.montaje.findIndex((m) => m.tipo === 'montaje');
    this.montando = { ensamble: c.ensamble, montaje: Math.max(0, i), giro: 0, previa: null, donde: null };
    void this.refrescarPaletaEnsambles();
    this.refrescar();
    if (this.modelo.grafo.piezas.length === 0) {
      // Creación vacía (el banco o un vehículo nuevo): va centrado y apoyado en el suelo.
      const r = montarEnVacio(this.modelo.grafo, this.def, c.ensamble);
      if (!r.ok) return this.oyentes.alAviso(`No se pudo montar: ${r.motivo}.`);
      const nuevas = new Set(r.piezas);
      this.montando.previa = { ok: true, fantasma: r.grafo, piezas: r.piezas, encajan: [], faltantes: r.grafo.piezas.filter((p) => nuevas.has(p.uid) && !this.def(p.tipo)).map((p) => p.uid), avisos: [] };
      this.mostrarMontaje();
      return;
    }
    this.oyentes.alAviso(
      c.ensamble.clase === 'pieza' && this.encajeActivo()
        ? `Poner «${c.ensamble.nombre}»: lleva el cursor o toca la cara donde va. R gira 15°.`
        : `Montar «${c.ensamble.nombre}»: lleva el cursor o toca un punto amarillo (libre). R gira 15°.`,
    );
    this.mostrarMontaje();
  }

  /** El ensamble que se monta en ese punto de la pantalla: fantasma verde si encaja, rojo con el motivo si no. */
  protected apuntarMontaje(x: number, y: number): void {
    const m = this.montando;
    if (!m || this.modelo.grafo.piezas.length === 0) return;
    const g = this.modelo.grafo;
    const imp = this.escena.raycastPiezas(x, y);
    const pt = imp ? puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal) : null;
    const pd = pt && g.piezas.find((p) => p.uid === pt.pieza);
    const dd = pd && this.def(pd.tipo);
    const indice = pt && dd ? indicePunto(dd, pt.id) : -1;
    m.donde = pt && indice >= 0 ? { pieza: pt.pieza, punto: indice } : null;
    // F10 (cierre de la tanda 6): una pieza de «Mis piezas» se apoya en la cara tocada (malla esculpida o cortada), como el encaje de una pieza base;
    // un ensamble sigue yendo por los puntos amarillos. Con «Grilla» (o Alt), también por los puntos.
    m.sup = imp && this.esMiPiezaMontando() && this.encajeActivo() ? superficieBajoRayo(g, this.def, this.escena.rayoPantalla(x, y)) : null;
    this.recalcularMontaje();
    this.escena.mostrarPuntos(puntosLibres(g, this.def), pt?.posicion ?? null);
  }

  protected recalcularMontaje(): void {
    const m = this.montando;
    if (!m) return;
    const enPunto = () => (m.donde ? calcularMontaje(this.modelo.grafo, this.def, m.ensamble, { ...m.donde, montaje: m.montaje }, m.giro) : null);
    if (m.sup) {
      // En la superficie; si ahí no encaja (por ejemplo, el montaje es de una rueda) y hay un punto amarillo bajo el puntero, por el punto.
      const r = calcularMontajeEnSuperficie(this.modelo.grafo, this.def, m.ensamble, m.sup, m.montaje, m.giro);
      m.previa = r.ok ? r : (enPunto() ?? r);
    } else m.previa = enPunto();
    // Las otras ruedas de lo montado que caen en un punto amarillo ya vienen unidas con su bisagra (`unirRuedasEnSusPuntos`, en montar.ts desde BL-T10-CIERRE).
    this.mostrarMontaje();
  }

  /** ¿Lo que se monta es una pieza de «Mis piezas» (D-94, `clase: 'pieza'`) y no un ensamble? */
  protected esMiPiezaMontando(): boolean {
    return this.montando?.ensamble.clase === 'pieza';
  }

  protected mostrarMontaje(): void {
    const m = this.montando;
    if (!this.hojaMontar) return;
    if (!m) {
      this.escena.mostrarFantasmaGrupo(null, this.def, false);
      this.hojaMontar.mostrar(null);
      return;
    }
    const p = m.previa;
    const nuevas = new Set(p?.piezas ?? []);
    this.escena.mostrarFantasmaGrupo(p?.fantasma ? p.fantasma.piezas.filter((x) => nuevas.has(x.uid)) : null, this.def, !!p?.ok);
    const sub = m.ensamble.contenido.grafo;
    const faltantes = [...new Set(sub.piezas.filter((x) => !this.def(x.tipo)).map((x) => x.tipo))];
    this.hojaMontar.mostrar({
      nombre: m.ensamble.nombre,
      ok: !!p?.ok,
      motivo: p ? p.motivo : this.esMiPiezaMontando() && this.encajeActivo() ? 'lleva tu pieza a una cara de tu creación' : 'lleva el ensamble a un punto amarillo (libre) de tu creación',
      por: m.ensamble.montaje[m.montaje]?.tipo ?? 'montaje',
      encajan: (p?.encajan ?? []).map((i) => m.ensamble.montaje[i]!.tipo),
      total: m.ensamble.montaje.length,
      cambios: p?.ok && p.fantasma ? diferenciaGrafos(this.modelo.grafo, p.fantasma, this.def).cambios : [],
      faltantes,
    });
  }

  protected girarMontaje(grados: number): void {
    const m = this.montando;
    if (!m) return;
    m.giro = (((m.giro + grados) % 360) + 360) % 360;
    if (this.modelo.grafo.piezas.length === 0) return this.oyentes.alAviso('En una creación vacía se monta sin girar: gíralo después con Mover.');
    this.recalcularMontaje();
  }

  /** «Montar» (o clic, o Enter): aplica lo calculado como un solo paso de deshacer y deja elegidas las piezas montadas. */
  protected montarEnsambleAhora(): void {
    const m = this.montando;
    const p = m?.previa;
    if (!m || !p) return;
    if (!p.ok || !p.fantasma) return this.oyentes.alAviso(`No encaja: ${p.motivo ?? 'elige otro punto'}.`);
    const conHuecos = p.faltantes.length > 0;
    this.montando = null;
    this.mostrarMontaje();
    // BL-T6-CIERRE (BL-F6-VIVO hallazgo 12): montado el ensamble, la paleta vuelve a «Piezas» (seguir armando); «Ensambles» está a un toque para montar otro.
    this.paletaEns?.elegirPestana('piezas');
    this.modelo.aplicarCambio(conVivasNuevas(this.modelo.vista, p.fantasma, this.def));
    this.seleccion = p.piezas.filter((u) => this.modelo.vista.piezas.some((x) => x.uid === u));
    void this.refrescarPaletaEnsambles();
    this.refrescar();
    this.oyentes.alAviso(`Montado «${m.ensamble.nombre}» (${p.piezas.length} piezas). Deshacer lo quita.${p.avisos.length ? ` ${p.avisos.join(' ')}` : ''}`);
    if (conHuecos) {
      // EM4: la hoja se queda abierta para «Quitar el hueco».
      this.huecos = p.faltantes.filter((u) => this.modelo.vista.piezas.some((x) => x.uid === u));
      this.hojaMontar?.mostrar({ nombre: m.ensamble.nombre, ok: true, por: m.ensamble.montaje[m.montaje]?.tipo ?? 'montaje', encajan: p.encajan.map((i) => m.ensamble.montaje[i]!.tipo), total: m.ensamble.montaje.length, cambios: [], faltantes: [...new Set(this.huecos.map((u) => this.modelo.vista.piezas.find((x) => x.uid === u)!.tipo))] });
    }
  }


  protected quitarHuecos(): void {
    let g = this.modelo.grafo;
    const quedan = this.huecos.filter((u) => g.piezas.some((p) => p.uid === u));
    if (!quedan.length) {
      this.hojaMontar?.mostrar(null);
      return;
    }
    for (const u of quedan) g = grafoSin(g, u);
    this.huecos = [];
    this.montando = null;
    this.hojaMontar?.mostrar(null);
    this.modelo.aplicarCambio(g);
    this.oyentes.alAviso(`${quedan.length === 1 ? 'Hueco quitado' : `${quedan.length} huecos quitados`}. Deshacer lo vuelve a poner.`);
  }

  /** Sale de montar sin cambiar nada. `aviso`: dice que se canceló. */
  cancelarMontaje(aviso: boolean): void {
    const habia = !!this.montando || this.huecos.length > 0;
    this.montando = null;
    this.huecos = [];
    this.escena.mostrarFantasmaGrupo(null, this.def, false);
    this.hojaMontar?.mostrar(null);
    if (habia) {
      this.refrescar();
      void this.refrescarPaletaEnsambles();
      if (aviso) this.oyentes.alAviso('Montaje cancelado: nada cambió.');
    }
  }

  get estadoCandidata(): Candidata | null {
    return this.candidata;
  }
}
