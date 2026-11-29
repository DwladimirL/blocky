// Nodo `editor-construccion`: el taller. Coloca, quita, cablea y deshace sobre el grafo de `modelo-vehiculo`,
// con la pieza candidata bajo el cursor o el dedo. En táctil, un toque corto no se confunde con girar la cámara.
import type { Vector3 } from 'three';
import type { CambioForma } from '../catalogo/parametricas/forma';
import { esParametrica, parametrosEfectivos, parametrosPorDefecto, rangosDe } from '../catalogo/parametricas/forma';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { AccionesEntrada, BotonEntrada } from '../contratos/entrada';
import type { DiferenciaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { consumidoresConFuente, esConsumidor, esFuente } from '../energia/red';
import type { Escena } from '../render/escena';
import { diferenciaGrafos } from '../stats/calculo';
import type { BuscarDef, PuntoEnVehiculo } from '../vehiculo/geometria';
import { colliderEscalado, medidasLocales, masaKg, volumenM3 } from '../vehiculo/geometria';
import type { ModeloVehiculo } from '../vehiculo/modelo';
import { desoldar, estaSoldada, evaluarSoldadura, miembrosDe, resumenDe, soldar } from '../vehiculo/soldadura';
import { PanelForma } from '../ui/panel-forma';
import type { EstadoPanel } from '../ui/panel-forma';
import type { Candidata } from './candidata';
import { candidataEnPunto, candidataEnSuelo, grafoCon, grafoConCable, grafoSin, puntoBajo, puntosLibres } from './candidata';
import { cambiarForma } from './forma';
import type { EjeGiro } from './giro';
import { EJES_GIRO, girarPieza, sumarGiro } from './giro';
import { candidataLibre } from './libre';

export type Herramienta = { tipo: 'pieza'; id: string } | { tipo: 'cable' } | { tipo: 'quitar' } | { tipo: 'forma' } | { tipo: 'soldar' } | null;

export interface VistaPrevia {
  titulo: string;
  diferencia: DiferenciaStats;
  valida: boolean;
  motivo?: string;
  /** En táctil la candidata espera a que se confirme con el botón «Colocar». */
  pideConfirmar: boolean;
  /** Texto del botón de confirmar, si no es el de siempre («Colocar», «Quitar», «Cablear»). */
  etiquetaConfirmar?: string;
  /** Línea de ayuda que reemplaza a «Clic para aplicar». */
  ayuda?: string;
  /** Una nota que no impide aplicar (valor recortado, piezas que se corrieron…). */
  nota?: string;
}

export interface OyentesTaller {
  alCambiarGrafo(g: GrafoVehiculo): void;
  alVistaPrevia(v: VistaPrevia | null): void;
  alAviso(texto: string): void;
  alCambiarHerramienta(h: Herramienta): void;
  /** Un botón de la interfaz que pasa por las acciones abstractas (`entrada-controles`): el giro con toque. */
  alPulsarAccion?(accion: BotonEntrada): void;
}

const ACCION_DE_EJE: Record<EjeGiro, BotonEntrada> = { x: 'rotarX', y: 'rotarY', z: 'rotarZ' };

const MOVIMIENTO_TOQUE_PX = 8;
const DURACION_TOQUE_MS = 350;

export class Taller {
  herramienta: Herramienta = null;
  private candidata: Candidata | null = null;
  private origenCable: Uid | null = null;
  private destinoCable: Uid | null = null;
  private aQuitar: Uid | null = null;
  private indicePunto = -1;
  /** Giro extra de la candidata: X, Y, Z en grados (pasos de 15°). En libre es el giro absoluto de la pieza. */
  private giroCandidata: Vec3 = [0, 0, 0];
  private eje: EjeGiro = 'y';
  private libre = false;
  /** Piezas elegidas con la herramienta de forma (una) o de soldar (varias). */
  private seleccion: Uid[] = [];
  private ultimoApunte: { impacto: { pieza: Uid; punto: Vector3; normal: Vector3 } | null; suelo: Vector3 | null } | null = null;
  private readonly panel: PanelForma;
  private activo = true;
  private ultimoTipoPuntero: string = 'mouse';
  private abajo: { x: number; y: number; t: number; id: number } | null = null;
  private punteros = new Set<number>();
  private versionGrafo = 0;
  private firmaEscena = '';
  private firmaPuntos = '';

  constructor(
    private readonly modelo: ModeloVehiculo,
    private readonly def: BuscarDef,
    private readonly escena: Escena,
    private readonly oyentes: OyentesTaller,
  ) {
    const lienzo = escena.lienzo;
    lienzo.addEventListener('pointerdown', (e) => this.alBajar(e));
    lienzo.addEventListener('pointermove', (e) => this.alMover(e));
    lienzo.addEventListener('pointerup', (e) => this.alSubir(e));
    lienzo.addEventListener('pointercancel', (e) => {
      this.punteros.delete(e.pointerId);
      this.abajo = null;
    });
    lienzo.addEventListener('pointerleave', () => {
      if (this.ultimoTipoPuntero === 'mouse') this.limpiarCandidata();
    });
    this.panel = new PanelForma(escena.lienzo.parentElement ?? document.body, {
      elegirEje: (e) => this.elegirEje(e),
      girar: (sentido) => (sentido === 1 && this.oyentes.alPulsarAccion ? this.oyentes.alPulsarAccion(ACCION_DE_EJE[this.eje]) : this.girarPor(sentido)),
      fijarLibre: (si) => this.fijarLibre(si),
      previsualizarForma: (c) => this.previsualizarForma(c),
      aplicarForma: (c) => this.aplicarForma(c),
      cancelarPrevia: () => this.cancelarPrevia(),
      soldar: () => this.soldarSeleccion(),
      separar: () => this.separarSeleccion(),
      restablecerForma: () => this.restablecerForma(),
    });
    modelo.alCambiar(() => {
      this.versionGrafo++;
      // Una pieza elegida que ya no existe (deshacer, quitar, cargar un plano) deja de estar elegida.
      this.seleccion = this.seleccion.filter((u) => this.modelo.vista.piezas.some((p) => p.uid === u));
      this.refrescar();
      this.oyentes.alCambiarGrafo(this.modelo.grafo);
      this.sincronizarPanel();
    });
  }

  activar(si: boolean): void {
    this.activo = si;
    if (!si) this.limpiarCandidata();
  }

  elegir(h: Herramienta): void {
    this.herramienta = h;
    this.origenCable = null;
    this.indicePunto = -1;
    this.giroCandidata = [0, 0, 0];
    this.seleccion = [];
    this.ultimoApunte = null;
    this.limpiarCandidata();
    this.oyentes.alCambiarHerramienta(h);
    this.refrescar();
    this.sincronizarPanel();
  }

  refrescar(): void {
    const g = this.modelo.vista;
    // Solo se reconstruye lo que cambió: mover el cursor no debe rehacer todas las mallas.
    const firma = [this.versionGrafo, this.aQuitar, this.origenCable, this.destinoCable, this.seleccion.join(',')].join('|');
    if (firma !== this.firmaEscena) {
      this.firmaEscena = firma;
      const conFuente = consumidoresConFuente(g, this.def);
      const sinEnergia = g.piezas.filter((p) => esConsumidor(p.tipo, this.def) && !conFuente.has(p.uid)).map((p) => p.uid);
      this.escena.construirTaller(this.modelo.grafo, this.def, {
        sueltas: this.modelo.sueltas(),
        sinEnergia,
        faltantes: g.piezas.filter((p) => !this.def(p.tipo)).map((p) => p.uid),
        aQuitar: this.aQuitar,
        origenCable: this.origenCable,
        resaltada: this.destinoCable,
        seleccion: this.seleccion,
      });
    }
    const obj = this.candidata?.objetivo ?? null;
    const firmaP = [this.versionGrafo, this.herramienta?.tipo ?? '', obj ? `${obj.pieza}/${obj.punto}` : ''].join('|');
    if (firmaP !== this.firmaPuntos) {
      this.firmaPuntos = firmaP;
      const libres = this.herramienta?.tipo === 'pieza' ? puntosLibres(g as GrafoVehiculo, this.def) : [];
      this.escena.mostrarPuntos(libres, obj ? (libres.find((p) => p.pieza === obj.pieza && p.id === obj.punto)?.posicion ?? null) : null);
    }
  }

  private limpiarCandidata(): void {
    const habia = this.candidata || this.aQuitar || this.destinoCable;
    this.candidata = null;
    this.aQuitar = null;
    this.destinoCable = null;
    this.escena.mostrarFantasma(null, undefined, false);
    this.oyentes.alVistaPrevia(null);
    if (habia) this.refrescar();
  }

  // ——— Puntero ———

  private alBajar(e: PointerEvent): void {
    this.punteros.add(e.pointerId);
    this.ultimoTipoPuntero = e.pointerType;
    this.abajo = this.punteros.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  }

  private alMover(e: PointerEvent): void {
    this.ultimoTipoPuntero = e.pointerType;
    if (!this.activo || e.pointerType !== 'mouse' || this.punteros.size > 0) return;
    this.apuntar(e.clientX, e.clientY);
  }

  private alSubir(e: PointerEvent): void {
    this.punteros.delete(e.pointerId);
    const a = this.abajo;
    this.abajo = null;
    if (!this.activo || !a || a.id !== e.pointerId) return;
    const movido = Math.hypot(e.clientX - a.x, e.clientY - a.y);
    const duro = performance.now() - a.t;
    // Si fue arrastre (girar la cámara) o fue largo, es ambiguo: no se coloca nada.
    if (movido > MOVIMIENTO_TOQUE_PX || duro > DURACION_TOQUE_MS) return;
    if (this.herramienta?.tipo === 'forma' || this.herramienta?.tipo === 'soldar') {
      // Elegir piezas no cambia el vehículo: se aplica con el primer toque o clic, también en táctil.
      this.tocarSeleccion(e.clientX, e.clientY);
      return;
    }
    if (e.pointerType === 'mouse') {
      this.apuntar(e.clientX, e.clientY);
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

  private claveCandidata(): string | null {
    if (this.candidata) return `${this.candidata.pieza.tipo}@${this.candidata.pieza.posicion.join(',')}`;
    if (this.aQuitar) return `quitar@${this.aQuitar}`;
    if (this.destinoCable) return `cable@${this.destinoCable}`;
    return null;
  }

  /** Calcula la candidata en ese punto de la pantalla y su vista previa. */
  apuntar(x: number, y: number): void {
    const h = this.herramienta;
    if (!h) return;
    const g = this.modelo.grafo;
    const imp = this.escena.raycastPiezas(x, y);
    if (h.tipo === 'quitar') {
      this.fijarQuitar(imp?.pieza ?? null);
      return;
    }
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
      const p = puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
      if (p) {
        const libres = puntosLibres(g, this.def);
        this.indicePunto = libres.findIndex((q) => q.pieza === p.pieza && q.id === p.id);
        c = candidataEnPunto(g, this.def, h.id, p, this.giroCandidata);
      }
    } else if (g.piezas.length === 0) {
      const s = this.escena.raycastSuelo(x, y);
      this.ultimoApunte = { impacto: null, suelo: s };
      if (s) c = candidataEnSuelo(g, this.def, h.id, s, this.giroCandidata);
    }
    this.fijarCandidata(c);
  }

  private candidataLibreAhora(tipo: string): Candidata | null {
    const a = this.ultimoApunte;
    if (!a) return null;
    return candidataLibre(this.modelo.grafo, this.def, tipo, this.giroCandidata, a.impacto, a.suelo);
  }

  private fijarCandidata(c: Candidata | null): void {
    this.candidata = c;
    this.aQuitar = null;
    this.destinoCable = null;
    if (!c) {
      this.escena.mostrarFantasma(null, undefined, false);
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    this.escena.mostrarFantasma(c.pieza, this.def(c.pieza.tipo), c.valida);
    const g = this.modelo.grafo;
    const v: VistaPrevia = {
      titulo: `Colocar ${this.def(c.pieza.tipo)?.nombre ?? c.pieza.tipo}`,
      diferencia: diferenciaGrafos(g, grafoCon(g, c), this.def),
      valida: c.valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (c.motivo) v.motivo = c.motivo;
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  private fijarQuitar(uid: Uid | null): void {
    this.candidata = null;
    this.aQuitar = uid;
    if (!uid) {
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    const g = this.modelo.grafo;
    const p = g.piezas.find((x) => x.uid === uid);
    this.oyentes.alVistaPrevia({
      titulo: `Quitar ${this.def(p?.tipo ?? '')?.nombre ?? 'pieza'}`,
      diferencia: diferenciaGrafos(g, grafoSin(g, uid), this.def),
      valida: true,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    });
    this.refrescar();
  }

  private fijarDestinoCable(uid: Uid | null): void {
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
  aplicar(_fuente: 'raton' | 'toque' | 'teclado' = 'raton'): void {
    const h = this.herramienta;
    if (!h) return;
    if (h.tipo === 'pieza') {
      const c = this.candidata;
      if (!c) return;
      if (!c.valida) {
        this.oyentes.alAviso(`No se puede colocar: ${c.motivo ?? 'posición inválida'}.`);
        return;
      }
      this.candidata = null;
      this.escena.mostrarFantasma(null, undefined, false);
      this.oyentes.alVistaPrevia(null);
      this.modelo.colocar(c.pieza, c.uniones, c.controles);
      return;
    }
    if (h.tipo === 'soldar') return this.soldarSeleccion();
    if (h.tipo === 'forma') return;
    if (h.tipo === 'quitar') {
      const uid = this.aQuitar;
      if (!uid) return;
      this.aQuitar = null;
      this.oyentes.alVistaPrevia(null);
      this.modelo.quitar(uid);
      return;
    }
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

  // ——— Teclado (acciones abstractas de `entrada-controles`) ———

  procesar(a: AccionesEntrada, dt: number): void {
    if (!this.activo) return;
    this.escena.girarOrbita(a.ejes.camaraX, a.ejes.camaraY, dt);
    if (a.pulsados.deshacer) this.modelo.deshacer();
    if (a.pulsados.rehacer) this.modelo.rehacer();
    const tipo = this.herramienta?.tipo;
    if (tipo === 'pieza' || tipo === 'forma' || tipo === 'soldar') {
      // [ y ] cambian de punto de unión al colocar en la grilla.
      if ((a.pulsados.siguientePunto || a.pulsados.anteriorPunto) && tipo === 'pieza' && !this.libre) this.ciclarPunto(a.pulsados.siguientePunto ? 1 : -1);
      // X, Y y Z giran +15° sobre ese eje; R gira sobre el eje que está elegido en el panel.
      const eje = EJES_GIRO.find((e) => a.pulsados[ACCION_DE_EJE[e]]);
      if (eje) this.elegirEje(eje);
      if (eje || a.pulsados.rotar) this.girarPor(1);
    }
    if (a.pulsados.colocar) this.aplicar('teclado');
    if (a.pulsados.quitar && this.herramienta?.tipo === 'quitar') this.aplicar('teclado');
  }

  private libresOrdenados(): PuntoEnVehiculo[] {
    return puntosLibres(this.modelo.grafo, this.def);
  }

  private ciclarPunto(paso: number): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    if (libres.length === 0) {
      if (this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, { x: 0, y: 0, z: 0 } as Vector3));
      }
      return;
    }
    this.indicePunto = (((this.indicePunto + paso) % libres.length) + libres.length) % libres.length;
    this.recalcularEnPunto();
  }

  private recalcularEnPunto(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    const p = libres[this.indicePunto];
    if (!p) return;
    this.fijarCandidata(candidataEnPunto(this.modelo.grafo, this.def, h.id, p, this.giroCandidata));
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
    if (h?.tipo === 'pieza') {
      this.giroCandidata = sumarGiro(this.giroCandidata, this.eje, paso);
      if (this.libre) this.fijarCandidata(this.candidataLibreAhora(h.id));
      else if (this.candidata?.objetivo) this.recalcularEnPunto();
      else if (this.ultimoApunte?.suelo && this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, this.ultimoApunte.suelo, this.giroCandidata));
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

  private tocarSeleccion(x: number, y: number): void {
    const imp = this.escena.raycastPiezas(x, y);
    if (this.herramienta?.tipo === 'forma') this.seleccion = imp ? [imp.pieza] : [];
    else if (imp) this.seleccion = this.seleccion.includes(imp.pieza) ? this.seleccion.filter((u) => u !== imp.pieza) : [...this.seleccion, imp.pieza];
    this.cancelarPrevia();
    this.refrescar();
    this.sincronizarPanel();
    this.vistaPreviaSoldar();
  }

  private piezaElegida() {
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
    if (!igual) this.modelo.aplicarCambio(r.grafo);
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

  private vistaPreviaSoldar(): void {
    if (this.herramienta?.tipo !== 'soldar' || this.seleccion.length < 2) return;
    const g = this.modelo.grafo;
    const ev = evaluarSoldadura(g, this.def, this.seleccion);
    const resumen = ev.ok ? resumenDe(g, this.def, ev.piezas) : null;
    const r = ev.ok ? soldar(g, this.def, this.seleccion) : null;
    const v: VistaPrevia = {
      titulo: ev.ok ? `Soldar ${ev.piezas.length} piezas` : 'Soldar',
      diferencia: diferenciaGrafos(g, r && r.ok ? r.grafo : g, this.def),
      valida: ev.ok,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
      etiquetaConfirmar: 'Soldar',
      ayuda: ev.ok ? 'Pulsa Soldar o Enter. La masa no cambia: es la suma de las piezas.' : 'No se pueden soldar estas piezas.',
    };
    if (!ev.ok) v.motivo = ev.motivo;
    else if (resumen) v.nota = `Se funden ${resumen.piezas} piezas en una: ${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg, ${resumen.volumenM3.toLocaleString('es-ES', { maximumFractionDigits: 3 })} m³.`;
    this.oyentes.alVistaPrevia(v);
  }

  soldarSeleccion(): void {
    const r = soldar(this.modelo.grafo, this.def, this.seleccion);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede soldar: ${r.motivo}.`);
      return;
    }
    const resumen = resumenDe(r.grafo, this.def, r.piezas);
    this.seleccion = r.piezas;
    this.cancelarPrevia();
    this.modelo.aplicarCambio(r.grafo);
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
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso(`${r.piezas.length} piezas separadas: siguen unidas, sin la soldadura.`);
  }

  /** Lleva al panel lo que hay que mostrar con la herramienta y la elección de ahora. */
  private sincronizarPanel(): void {
    const h = this.herramienta?.tipo;
    const estado: EstadoPanel = { herramienta: h === 'pieza' || h === 'forma' || h === 'soldar' ? h : null, libre: this.libre, eje: this.eje, giro: null, forma: null, soldar: null };
    const g = this.modelo.vista as GrafoVehiculo;
    if (h === 'pieza') estado.giro = [...this.giroCandidata];
    if (h === 'forma') {
      const e = this.piezaElegida();
      if (e) {
        estado.giro = [...e.p.rotacion];
        const d = e.d;
        const soldada = estaSoldada(g, e.p.uid);
        const rangos = rangosDe(d);
        if (d && rangos && !soldada) {
          const par = parametrosEfectivos(d, e.p.parametros);
          estado.forma = {
            nombre: d.nombre,
            ajustable: true,
            parametros: par,
            rangos,
            medidas: medidasLocales(colliderEscalado(d, e.p)),
            masaKg: masaKg(d, e.p),
            volumenM3: volumenM3(d, e.p),
          };
        } else if (d) {
          estado.forma = {
            nombre: d.nombre,
            ajustable: false,
            motivo: soldada ? 'Está soldada: ajusta su forma antes de soldar, o sepárala.' : `${d.nombre} no tiene forma ajustable: solo las piezas de estructura.`,
            parametros: parametrosPorDefecto(d),
            rangos: rangos ?? { escala: [1, 1], densidadKgM3: [1, 1], ahusado: [0, 0] },
            medidas: [0, 0, 0],
            masaKg: masaKg(d, e.p),
            volumenM3: volumenM3(d, e.p),
          };
        }
      }
    }
    if (h === 'soldar') {
      const ev = evaluarSoldadura(g, this.def, this.seleccion);
      const todas = new Set(this.seleccion.flatMap((u) => miembrosDe(g, u)));
      const resumen = resumenDe(g, this.def, [...todas]);
      estado.soldar = {
        elegidas: this.seleccion.length,
        piezas: todas.size,
        puede: ev.ok,
        yaSoldada: this.seleccion.some((u) => estaSoldada(g, u)),
        masaKg: resumen.masaKg,
        ...(!ev.ok && this.seleccion.length >= 2 ? { motivo: ev.motivo } : {}),
      };
    }
    this.panel.actualizar(estado);
    this.reservarPantalla();
  }

  /** En teléfono, con el panel abierto, el vehículo se centra en lo que queda libre entre la vista previa y el panel. */
  private reservarPantalla(): void {
    const chico = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
    const abajo = this.panel.espacioAbajoPx();
    if (!chico || abajo === 0) this.escena.reservarEspacio(0, 0);
    else this.escena.reservarEspacio(150, abajo);
  }

  /** Para las pruebas automáticas. */
  get estadoCandidata(): Candidata | null {
    return this.candidata;
  }
}
