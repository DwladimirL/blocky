// Nodo `editor-construccion`: el taller. Coloca, quita, cablea y deshace sobre el grafo de `modelo-vehiculo`,
// con la pieza candidata bajo el cursor o el dedo. En táctil, un toque corto no se confunde con girar la cámara.
import type { Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { AccionesEntrada } from '../contratos/entrada';
import type { DiferenciaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { consumidoresConFuente, esConsumidor, esFuente } from '../energia/red';
import type { Escena } from '../render/escena';
import { diferenciaGrafos } from '../stats/calculo';
import type { BuscarDef, PuntoEnVehiculo } from '../vehiculo/geometria';
import type { ModeloVehiculo } from '../vehiculo/modelo';
import type { Candidata } from './candidata';
import { candidataEnPunto, candidataEnSuelo, grafoCon, grafoConCable, grafoSin, puntoBajo, puntosLibres } from './candidata';

export type Herramienta = { tipo: 'pieza'; id: string } | { tipo: 'cable' } | { tipo: 'quitar' } | null;

export interface VistaPrevia {
  titulo: string;
  diferencia: DiferenciaStats;
  valida: boolean;
  motivo?: string;
  /** En táctil la candidata espera a que se confirme con el botón «Colocar». */
  pideConfirmar: boolean;
}

export interface OyentesTaller {
  alCambiarGrafo(g: GrafoVehiculo): void;
  alVistaPrevia(v: VistaPrevia | null): void;
  alAviso(texto: string): void;
  alCambiarHerramienta(h: Herramienta): void;
}

const MOVIMIENTO_TOQUE_PX = 8;
const DURACION_TOQUE_MS = 350;

export class Taller {
  herramienta: Herramienta = null;
  private candidata: Candidata | null = null;
  private origenCable: Uid | null = null;
  private destinoCable: Uid | null = null;
  private aQuitar: Uid | null = null;
  private indicePunto = -1;
  private giroExtra = 0;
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
    modelo.alCambiar(() => {
      this.versionGrafo++;
      this.refrescar();
      this.oyentes.alCambiarGrafo(this.modelo.grafo);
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
    this.giroExtra = 0;
    this.limpiarCandidata();
    this.oyentes.alCambiarHerramienta(h);
    this.refrescar();
  }

  refrescar(): void {
    const g = this.modelo.vista;
    // Solo se reconstruye lo que cambió: mover el cursor no debe rehacer todas las mallas.
    const firma = [this.versionGrafo, this.aQuitar, this.origenCable, this.destinoCable].join('|');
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
    let c: Candidata | null = null;
    if (imp) {
      const p = puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
      if (p) {
        const libres = puntosLibres(g, this.def);
        this.indicePunto = libres.findIndex((q) => q.pieza === p.pieza && q.id === p.id);
        c = candidataEnPunto(g, this.def, h.id, p, this.giroExtra);
      }
    } else if (g.piezas.length === 0) {
      const s = this.escena.raycastSuelo(x, y);
      if (s) c = candidataEnSuelo(g, this.def, h.id, s);
    }
    this.fijarCandidata(c);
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
    if (this.herramienta?.tipo === 'pieza') {
      if (a.pulsados.siguientePunto || a.pulsados.anteriorPunto) this.ciclarPunto(a.pulsados.siguientePunto ? 1 : -1);
      if (a.pulsados.rotar && this.candidata?.objetivo) {
        this.giroExtra = (this.giroExtra + 15) % 360;
        this.recalcularEnPunto();
      }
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
    this.fijarCandidata(candidataEnPunto(this.modelo.grafo, this.def, h.id, p, this.giroExtra));
  }

  /** Para las pruebas automáticas. */
  get estadoCandidata(): Candidata | null {
    return this.candidata;
  }
}
