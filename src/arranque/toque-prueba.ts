// Arranque · escenario-armado en la prueba (F12, BL-T12-ARREGLOS, BL-F12-VIVO 9 y 10, `ObjetosMundo.md` O1–O3, `Cinta.md` C5, `AvisosInteraccion.md`):
// - la placa de la leyenda («Café con flejes: se empuja · Morado con rayas: empujador») la primera vez que se prueba con objetos en la sesión;
// - tocar un objeto en la prueba: contorno `accent`, flecha de velocidad `force-thrust` y la placa «Caja suelta · 20 kg · 1,2 m/s ▸ · fricción 0,60»;
//   tocar la Cinta del vehículo: «Cinta · 1,0 m/s ▸ · lo que lleva va a 0,9 m/s»; otro toque fuera la cierra;
// - la insignia «!» sobre el objeto que causa el aviso de la banda (A1, A2…).
// La placa va bajo el HUD (y bajo la banda si está). Solo con `?f12`; nada cambia el escenario ni el grafo (D-11).
import { ArrowHelper, Color, Vector3 } from 'three';
import type { ElementoMundo } from '../contratos/mundo';
import { objetoEnPantalla } from '../editor/modo-escenario';
import { textoVelocidadCinta } from '../fisica/puras';
import type { PoseObjeto } from '../fisica/objetos';
import { LEYENDA_OBJETOS, textoPlacaObjeto } from '../render/objetos-mundo';
import type { SesionPrueba } from '../manejo/prueba';
import type { Contexto } from './contexto';

/** Cuánto se ve la leyenda de la primera prueba con objetos, en ms. */
export const LEYENDA_MS = 8000;
/** Un toque es un toque (no un arrastre de cámara) si se mueve menos de esto, en px, y dura menos de `TOQUE_MS`. */
const TOQUE_PX = 10;
const TOQUE_MS = 500;

/** Lo que se tocó en la prueba. */
type Tocado = { clase: 'objeto'; id: string } | { clase: 'cinta'; uid: string } | null;

/** Los elementos del escenario con la pose de ahora (para tocarlos donde están, no donde salieron). Pura. */
export function elementosEnPose(elementos: readonly ElementoMundo[], poses: readonly PoseObjeto[]): ElementoMundo[] {
  const porId = new Map(poses.map((p) => [p.id, p]));
  return elementos.map((e) => {
    const p = porId.get(e.id);
    return p ? { ...e, posicion: [...p.posicion] } : e;
  });
}

const coma = (x: number, d = 1) => x.toFixed(d).replace('.', ',');

/** La placa de la Cinta del vehículo tocada en la prueba (`Cinta.md` C5): su velocidad y la de lo que lleva, si lleva algo. Pura. */
export function textoPlacaCinta(velocidadMs: number, llevadosMs: readonly number[]): string {
  const base = `Cinta · ${textoVelocidadCinta({ ok: true, velocidadMs })}`;
  if (!llevadosMs.length) return `${base} · no lleva nada`;
  const v = llevadosMs.reduce((s, x) => s + Math.abs(x), 0) / llevadosMs.length;
  return `${base} · lo que lleva va a ${coma(v)} m/s`;
}

export class ToquePrueba {
  readonly placa: HTMLElement;
  readonly insignia: HTMLElement;
  private tocado: Tocado = null;
  private flecha: ArrowHelper | null = null;
  private prueba: SesionPrueba | null = null;
  private leyendaVista = false;
  private leyendaHasta = 0;
  private abajo: { x: number; y: number; t: number } | null = null;

  constructor(private readonly ctx: Contexto) {
    const raiz = ctx.raiz;
    raiz.insertAdjacentHTML(
      'beforeend',
      `<p class="bl-lectura bl-lectura--objeto" data-prueba="lectura-objeto" role="status" hidden></p>
       <span class="bl-insignia-aviso" data-prueba="insignia-aviso" aria-hidden="true" hidden>!</span>`,
    );
    this.insignia = raiz.lastElementChild as HTMLElement;
    this.placa = this.insignia.previousElementSibling as HTMLElement;
    const lienzo = ctx.lienzo;
    lienzo.addEventListener('pointerdown', (e) => {
      // F15: con la repetición abierta, la escena es de su cámara.
      this.abajo = ctx.prueba && !ctx.repeticion?.abierta ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    });
    lienzo.addEventListener('pointerup', (e) => {
      const a = this.abajo;
      this.abajo = null;
      if (!a || !ctx.prueba) return;
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > TOQUE_PX || performance.now() - a.t > TOQUE_MS) return;
      this.tocar(e.clientX, e.clientY);
    });
  }

  /** Toca en `(x, y)` de la pantalla durante la prueba: un objeto, la Cinta del vehículo o nada (cierra la placa). */
  tocar(x: number, y: number): Tocado {
    const ctx = this.ctx;
    const prueba = ctx.prueba;
    const modo = ctx.modoEscenario;
    if (!prueba) return null;
    const poses = prueba.sim.objetos?.poses() ?? [];
    const elementos = elementosEnPose(modo?.editor.elementos ?? [], poses);
    const enPantalla = (p: readonly [number, number, number]) => ctx.escena.mundoAPantalla(new Vector3(...p)) ?? { x: -1e6, y: -1e6 };
    const id = objetoEnPantalla(elementos, x, y, enPantalla);
    let t: Tocado = null;
    if (id) t = { clase: 'objeto', id };
    else {
      const uid = ctx.escena.piezaBajo(x, y);
      const p = uid ? (ctx.pruebaGrafo?.piezas ?? []).find((q) => q.uid === uid) : undefined;
      if (p && ctx.def(p.tipo)?.cinta) t = { clase: 'cinta', uid: p.uid };
    }
    this.tocado = t;
    this.leyendaHasta = 0;
    modo?.dibujo.marcar(t?.clase === 'objeto' ? t.id : null);
    if (!t) this.quitarFlecha();
    this.pintar();
    return t;
  }

  /** Cada cuadro de la prueba: la leyenda la primera vez, la flecha y la placa del tocado, la insignia del aviso. */
  cuadro(prueba: SesionPrueba): void {
    if (prueba !== this.prueba) this.empezar(prueba);
    const poses = prueba.sim.objetos?.poses() ?? [];
    const t = this.tocado;
    if (t?.clase === 'objeto') {
      const pose = poses.find((p) => p.id === t.id);
      this.ponerFlecha(pose ?? null);
    }
    this.ponerInsignia(poses);
  }

  /** Cada 100 ms (con el HUD): el texto de la placa y su lugar bajo el HUD y la banda. */
  refrescar(): void {
    this.pintar();
  }

  /** Al volver al taller: todo se esconde y se suelta. */
  salir(): void {
    this.prueba = null;
    this.tocado = null;
    this.leyendaHasta = 0;
    this.quitarFlecha();
    this.ctx.modoEscenario?.dibujo.marcar(null);
    this.placa.hidden = true;
    this.insignia.hidden = true;
  }

  private empezar(prueba: SesionPrueba): void {
    this.prueba = prueba;
    this.tocado = null;
    this.quitarFlecha();
    const hayObjetos = (prueba.sim.objetos?.poses().length ?? 0) > 0;
    if (hayObjetos && !this.leyendaVista) {
      this.leyendaVista = true;
      this.leyendaHasta = performance.now() + LEYENDA_MS;
    }
    this.pintar();
  }

  private textoTocado(): { texto: string; tipo: string } | null {
    const t = this.tocado;
    const prueba = this.ctx.prueba;
    if (!t || !prueba) return null;
    if (t.clase === 'objeto') {
      const e = this.ctx.modoEscenario?.editor.elementos.find((x) => x.id === t.id);
      if (!e) return null;
      const pose = prueba.sim.objetos?.poses().find((p) => p.id === t.id);
      return { texto: textoPlacaObjeto(e, e.tipo === 'suelto' ? (pose?.rapidezMs ?? null) : null), tipo: e.tipo };
    }
    const p = (this.ctx.pruebaGrafo?.piezas ?? []).find((q) => q.uid === t.uid);
    const d = p && this.ctx.def(p.tipo);
    if (!p || !d?.cinta) return null;
    const [min, max] = d.cinta.velocidadMs;
    const v = Math.min(max, Math.max(min, p.cinta?.velocidadMs ?? d.cinta.porDefectoMs));
    const lectura = prueba.sim.cintas?.lecturas().find((l) => l.id === t.uid);
    return { texto: textoPlacaCinta(v, lectura?.llevados.map((l) => l.velocidadMs) ?? []), tipo: 'cinta' };
  }

  private pintar(): void {
    const placa = this.placa;
    const tocado = this.textoTocado();
    const leyenda = !tocado && performance.now() < this.leyendaHasta;
    const texto = tocado?.texto ?? (leyenda ? LEYENDA_OBJETOS : '');
    placa.hidden = !texto || !this.ctx.prueba;
    if (placa.hidden) return;
    if (placa.textContent !== texto) placa.textContent = texto;
    if (tocado) placa.dataset.objeto = tocado.tipo;
    else delete placa.dataset.objeto;
    placa.classList.toggle('bl-lectura--leyenda', leyenda);
    this.colocarBajoHud();
  }

  /** Bajo el HUD de la prueba y bajo la banda de avisos si se ve. */
  private colocarBajoHud(): void {
    const padre = this.placa.offsetParent as HTMLElement | null;
    if (!padre) return;
    const arribaPadre = padre.getBoundingClientRect().top;
    let abajo = 0;
    for (const sel of ['[data-prueba="hud"]', '[data-prueba="aviso12"]']) {
      const el = this.ctx.raiz.querySelector<HTMLElement>(sel);
      if (!el || el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0) abajo = Math.max(abajo, r.bottom - arribaPadre);
    }
    if (abajo > 0) this.placa.style.top = `${Math.round(abajo + 8)}px`;
    else this.placa.style.removeProperty('top');
  }

  private ponerFlecha(pose: PoseObjeto | null): void {
    if (!pose || pose.rapidezMs < 0.05) return this.quitarFlecha();
    const dir = new Vector3(...pose.velocidadMs).normalize();
    const largo = Math.min(3, 0.4 + pose.rapidezMs * 0.5);
    const origen = new Vector3(...pose.posicion);
    if (!this.flecha) {
      const color = getComputedStyle(document.documentElement).getPropertyValue('--force-thrust').trim() || '#e06f2a';
      this.flecha = new ArrowHelper(dir, origen, largo, new Color(color), 0.25, 0.15);
      this.flecha.name = 'bl-flecha-velocidad';
      this.ctx.escena.scene.add(this.flecha);
    }
    this.flecha.position.copy(origen);
    this.flecha.setDirection(dir);
    this.flecha.setLength(largo, 0.25, 0.15);
  }

  private quitarFlecha(): void {
    if (!this.flecha) return;
    this.flecha.removeFromParent();
    this.flecha.dispose();
    this.flecha = null;
  }

  /** La «!» sobre el objeto que causa el aviso que se ve en la banda (si lo hay y está en pantalla). */
  private ponerInsignia(poses: readonly PoseObjeto[]): void {
    const id = this.ctx.bandaAvisos?.pendientes[0]?.id;
    const pose = id ? poses.find((p) => p.id === id) : undefined;
    const pos = pose ? this.ctx.escena.mundoAPantalla(new Vector3(pose.posicion[0], pose.posicion[1] + 0.6, pose.posicion[2])) : null;
    // Escondida no tiene `offsetParent`: se mide contra su padre (la raíz de la interfaz, posicionada).
    const padre = this.insignia.parentElement;
    if (!pos || !padre) {
      this.insignia.hidden = true;
      return;
    }
    const r = padre.getBoundingClientRect();
    this.insignia.hidden = false;
    this.insignia.style.left = `${Math.round(pos.x - r.left)}px`;
    this.insignia.style.top = `${Math.round(pos.y - r.top)}px`;
  }
}

/** Monta el toque de la prueba (solo con `?f12`): `ctx.toquePrueba`. Va después de `registrarEscenario`. */
export function registrarToquePrueba(ctx: Contexto): void {
  ctx.toquePrueba = ctx.f12 ? new ToquePrueba(ctx) : null;
}
