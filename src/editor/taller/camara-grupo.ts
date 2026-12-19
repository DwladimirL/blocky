// Taller (editor-construccion), capa `camara-grupo`: elegir con toque, enfocar y vistas, copiar, pegar y duplicar, y mover, girar o escalar lo elegido.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { Box3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { EjeGiro } from '../giro';
import { escalarGrupo, girarGrupo, moverGrupo, type ResultadoGrupo } from '../grupo';
import { copiarPieza, textoCopia } from '../copiar';
import type { IdVista } from '../../render/vistas-taller';
import { cajaPieza, cajaVehiculo } from '../../vehiculo/geometria';
import { TallerColocar } from './colocar';

export abstract class TallerCamaraGrupo extends TallerColocar {
  protected tocarSeleccion(x: number, y: number): void {
    const imp = this.escena.raycastPiezas(x, y);
    if (this.herramienta?.tipo === 'forma' || this.herramienta?.tipo === 'esculpir' || this.herramienta?.tipo === 'ajustar') this.seleccion = imp ? [imp.pieza] : [];
    else if (imp) this.seleccion = this.seleccion.includes(imp.pieza) ? this.seleccion.filter((u) => u !== imp.pieza) : [...this.seleccion, imp.pieza];
    this.cancelarPrevia();
    if (this.herramienta?.tipo === 'esculpir') this.reiniciarEsculpir();
    if (this.herramienta?.tipo === 'ajustar') this.reiniciarAjustar();
    this.refrescar();
    this.sincronizarPanel();
    this.vistaPreviaSoldar();
    // BL-VR-4: el centro de la vista se corre a lo elegido (sin acercar): la cámara gira alrededor de la pieza con que se trabaja.
    if (imp) this.escena.enfocar(this.cajaDe(this.seleccion), false);
  }

  // ——— Cámara, vistas, copiar y frente (BL-VR-4) ———

  /** La caja de esas piezas en el marco del vehículo (vacía si no hay ninguna). */
  protected cajaDe(uids: readonly Uid[]): Box3 {
    const caja = new Box3();
    for (const uid of uids) {
      const p = this.modelo.vista.piezas.find((x) => x.uid === uid);
      const d = p && this.def(p.tipo);
      if (p && d) caja.union(cajaPieza(d, p as PiezaColocada));
    }
    return caja;
  }

  /** La pieza con que se trabaja: la elegida, o la que está bajo el cursor del ratón. */
  protected piezaEnFoco(): Uid | null {
    if (this.seleccion.length) return this.seleccion[0]!;
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') return this.escena.raycastPiezas(this.ultimoCursor.x, this.ultimoCursor.y)?.pieza ?? null;
    return null;
  }

  /** Lo que se enfoca: la selección, la pieza bajo el cursor o, sin nada, el vehículo entero. */
  protected cajaEnFoco(): Box3 {
    const uids = this.seleccion.length ? this.seleccion : [this.piezaEnFoco()].filter((u): u is Uid => !!u);
    const caja = this.cajaDe(uids);
    return caja.isEmpty() ? cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def) : caja;
  }

  /** F: acerca la cámara y la centra en lo que se trabaja (frame selected). */
  enfocar(): void {
    const caja = this.cajaEnFoco();
    if (caja.isEmpty()) return this.oyentes.alAviso('No hay nada que enfocar todavía.');
    this.escena.enfocar(caja, true);
  }

  /** Inicio: encuadra el vehículo entero. */
  verTodo(): void {
    const caja = cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def);
    if (caja.isEmpty()) return;
    this.escena.enfocar(caja, true);
  }

  /** Una vista exacta, centrada en las piezas elegidas o, sin elegir nada, en todo el vehículo (la pieza bajo el cursor no cuenta: la vista es para ver el conjunto). */
  ponerVista(id: IdVista): void {
    // BL-T11-DEUDA (ES3): con una pieza en la mano, lo elegido es la que se acaba de poner; la vista encuadra el vehículo entero para buscar dónde va la
    // siguiente (como antes de que quedara elegida).
    const elegidas = this.herramienta?.tipo === 'pieza' ? new Box3() : this.cajaDe(this.seleccion);
    this.escena.ponerVista(id, elegidas.isEmpty() ? cajaVehiculo(this.modelo.vista as GrafoVehiculo, this.def) : elegidas);
    if (this.herramienta?.tipo === 'boceto') this.sincronizarPanel();
  }

  /** Ctrl+C: copia la pieza elegida o la que está bajo el cursor. */
  copiar(): boolean {
    const r = copiarPieza(this.modelo.vista as GrafoVehiculo, this.def, this.piezaEnFoco());
    if (!r.ok) {
      this.oyentes.alAviso(`No se copió: ${r.motivo}.`);
      return false;
    }
    this.portapapeles = r.copia;
    this.oyentes.alAviso(`${textoCopia(r.copia)}. Ctrl+V la pega: engánchala a un punto de unión.`);
    return true;
  }

  /** Ctrl+V: la copia queda como candidata, con su forma y ajustes; se coloca como cualquier pieza (clic, o «Colocar» en táctil). */
  pegar(): void {
    const c = this.portapapeles;
    if (!c) return this.oyentes.alAviso('No hay nada copiado: elige una pieza y usa Ctrl+C (o «Copiar»).');
    if (!this.def(c.tipo)) return this.oyentes.alAviso('La pieza copiada ya no está en el catálogo.');
    this.elegir({ tipo: 'pieza', id: c.tipo, copia: c });
    if (this.libre) this.giroCandidata = [...c.rotacion];
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') this.apuntar(this.ultimoCursor.x, this.ultimoCursor.y);
  }

  /** Ctrl+D: copiar y pegar de una vez. */
  duplicar(): void {
    // F9: con algo elegido y sin herramienta de antes, Duplicar es la acción de la barra (la copia queda al lado, elegida).
    if (!this.herramienta && this.sel.seleccion.tipo !== 'nada' && this.sel.seleccion.tipo !== 'punto') return void this.aplicarAccion('duplicar');
    if (this.copiar()) this.pegar();
  }

  // ——— Mover: varias piezas como una (BL-MOD parte 5) ———

  protected elegirGrupo(uids: Uid[]): void {
    this.seleccion = uids;
    this.refrescar();
    this.sincronizarPanel();
  }

  protected aplicarGrupo(r: ResultadoGrupo, hecho: string): void {
    if (!r.ok) return this.oyentes.alAviso(`No se puede: ${r.motivo}.`);
    this.modelo.aplicarCambio(r.grafo);
    this.seleccion = r.piezas;
    this.refrescar();
    this.sincronizarPanel();
    this.oyentes.alAviso(`${hecho} ${r.piezas.length} ${r.piezas.length === 1 ? 'pieza' : 'piezas'}.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''}`);
  }

  moverSeleccion(eje: EjeGiro, sentido: 1 | -1): void {
    if (!this.seleccion.length) return;
    const m = this.pasoGrupoM * sentido;
    const delta: Vec3 = [eje === 'x' ? m : 0, eje === 'y' ? m : 0, eje === 'z' ? m : 0];
    this.aplicarGrupo(moverGrupo(this.modelo.grafo, this.def, this.seleccion, delta), `Movidas ${sentido > 0 ? '+' : '−'}${this.pasoGrupoM.toLocaleString('es-ES')} m en ${eje.toUpperCase()}:`);
  }

  girarSeleccion(eje: EjeGiro, sentido: 1 | -1): void {
    if (!this.seleccion.length) return;
    const g = this.pasoGiroGrupo;
    this.aplicarGrupo(girarGrupo(this.modelo.grafo, this.def, this.seleccion, eje, g * sentido), `Giradas ${sentido > 0 ? '+' : '−'}${g}° en ${eje.toUpperCase()}:`);
  }

  escalarSeleccion(factor: number): void {
    if (!this.seleccion.length) return;
    this.aplicarGrupo(escalarGrupo(this.modelo.grafo, this.def, this.seleccion, factor), `Escaladas ×${factor.toLocaleString('es-ES')}:`);
  }
}
