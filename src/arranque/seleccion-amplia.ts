// Arranque · F10 (BL-T10-SELECCION, D-93): elegir todo, por caja, menú del vacío y pegar varias piezas sobre la superficie.
import { piezasDe, seleccionDeLista, seleccionPorCaja, type CajaSeleccion } from '../contratos/seleccion';
import { vehiculoParcial, type GrafoVehiculo, type PiezaColocada } from '../contratos/vehiculo';
import { pegarGrupo, type DestinoPegar, type GrupoCopiado, type ResultadoPegar } from '../editor/copiar';
import { consultaSuperficie } from '../editor/encaje-superficie';
import { SeleccionEnPantalla, siluetaTocaRect, type RectPantalla } from '../ui/caja-seleccion';
import { modoDePieza } from '../contratos/vista-piezas';
import { cajaOrientada, cajaVehiculo } from '../vehiculo/geometria';
import type { AccionesLeidas, Contexto } from './contexto';

export function registrarSeleccionAmplia(ctx: Contexto): void {
  const { raiz, lienzo, escena, entrada, modelo, def, ui, taller, esTactil } = ctx;
  /** La silueta en pantalla de una pieza: las 8 esquinas de su caja orientada, proyectadas. */
  const esquinasEnPantalla = (p: PiezaColocada): [number, number][] | null => {
    const d = def(p.tipo);
    if (!d) return null;
    const c = cajaOrientada(d, p);
    const r: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const v = c.centro.clone();
      for (let k = 0; k < 3; k++) v.addScaledVector(c.ejes[k]!, (i >> k) & 1 ? c.mitad[k]! : -c.mitad[k]!);
      const q = escena.aPantalla(v);
      r.push([q.x, q.y]);
    }
    return r;
  };
  ctx.esquinasEnPantalla = esquinasEnPantalla;
  /**
   * «Lo que toca» la caja (`Seleccion.md` S12): la pieza entra si su silueta (la envolvente de su caja proyectada, no el rectángulo que la encierra) se cruza
   * con el rectángulo. Al contrato se le pasa el rectángulo de la pieza solo si se cruzan (si no, null).
   */
  const cajaEnPantalla = (r: RectPantalla): CajaSeleccion => ({
    marco: 'pantalla',
    desde: r.desde,
    hasta: r.hasta,
    proyectar: (v) => {
      const q = escena.aPantalla(v);
      return [q.x, q.y];
    },
    rectangulo: (p) => {
      // F20: lo oculto no se elige, así que tampoco se cuenta ni se marca mientras se arrastra la caja.
      if (ctx.ver && modoDePieza(ctx.ver.vista, p.uid) === 'oculta') return null;
      const e = esquinasEnPantalla(p);
      if (!e || !siluetaTocaRect(e, r)) return null;
      const xs = e.map((q) => q[0]);
      const ys = e.map((q) => q[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    },
  });
  const superficieBajo = consultaSuperficie((x, y) => escena.rayoPantalla(x, y), () => modelo.grafo, def);
  let pegandoGrupo: GrupoCopiado | null = null;
  let previaPegada: ResultadoPegar | null = null;
  /** Dónde se pega: la cara bajo el puntero o, al aire, el suelo del taller. */
  const destinoEn = (x: number, y: number): DestinoPegar | null => {
    const sup = superficieBajo(x, y);
    if (sup) return { pieza: sup.pieza, punto: sup.punto, normal: sup.normal };
    const suelo = escena.raycastSuelo(x, y);
    return suelo ? { pieza: null, punto: [suelo.x, 0, suelo.z], normal: [0, 1, 0] } : null;
  };
  const terminarPegar = () => {
    pegandoGrupo = null;
    previaPegada = null;
    taller.previaExterna(null);
    pintarPlacaPegar();
  };
  // BL-T10-CIERRE (BL-F10-VIVO 7, `Seleccion.md` S16): mientras se pegan varias piezas, una placa fija dice qué hacer («Pegar · 2 piezas · Toca dónde van»)
  // y su ✕ cancela; con el dedo no había nada a la vista hasta mover el fantasma (el aviso se va solo).
  const placaPegar = document.createElement('div');
  placaPegar.className = 'bl-placa-modo bl-placa-modo--pegar';
  placaPegar.dataset.prueba = 'placa-pegar';
  placaPegar.setAttribute('role', 'status');
  placaPegar.hidden = true;
  placaPegar.innerHTML = `<span data-campo="texto"></span><button type="button" class="bl-boton" data-prueba="pegar-cancelar" aria-label="Cancelar pegar" title="Cancelar (Esc)">✕</button>`;
  raiz.appendChild(placaPegar);
  function pintarPlacaPegar(): void {
    placaPegar.hidden = !pegandoGrupo;
    if (pegandoGrupo) placaPegar.querySelector('[data-campo="texto"]')!.textContent = `Pegar · ${pegandoGrupo.piezas.length} piezas · Toca dónde van`;
  }
  const selPantalla = new SeleccionEnPantalla(raiz, lienzo, {
    activo: () => !ctx.prueba && !ctx.modoViaAbierto() && !taller.hayHojaAbierta,
    bajo: (x, y) => ({ pieza: escena.raycastPiezas(x, y) !== null, asa: escena.asaBajo(x, y) !== null }),
    contar: (r) => piezasDe(seleccionPorCaja(cajaEnPantalla(r), modelo.grafo)).length,
    // BL-T11-DEUDA (S12): lo que la caja toca se marca con contorno mientras se arrastra (la silueta de cada pieza, la misma que decide si entra).
    siluetas: (r) => {
      const uids = new Set(piezasDe(seleccionPorCaja(cajaEnPantalla(r), modelo.grafo)));
      return modelo.grafo.piezas.filter((p) => uids.has(p.uid)).map((p) => esquinasEnPantalla(p)).filter((e): e is [number, number][] => !!e);
    },
    elegirCaja: (r, sumar) => {
      const res = taller.sel.elegirPorCaja(cajaEnPantalla(r), sumar);
      if (res.ok && res.aviso) ui.aviso(res.aviso);
    },
    menu: (fila) => {
      if (fila === 'elegirTodo') void taller.aplicarAccion('elegirTodo');
      else if (fila === 'elegirCaja') selPantalla.armarCaja(true), ui.aviso(esTactil() ? 'Arrastra el dedo para dibujar la caja: entra lo que toca.' : 'Arrastra para dibujar la caja: entra lo que toca.');
      else pegarAhora();
    },
    estadoMenu: () => {
      const g = taller.sel.portapapelesGrupo;
      const una = taller.sel.portapapeles;
      return { copia: g ? `${g.piezas.length} piezas` : (una?.nombre ?? null), hayPiezas: modelo.grafo.piezas.length > 0 };
    },
    bloquearCamara: (si) => void (escena.orbita.enabled = !si),
    previaPegar: (x, y) => {
      if (!pegandoGrupo) return;
      const d = destinoEn(x, y);
      if (!d) return;
      previaPegada = pegarGrupo(modelo.grafo, def, pegandoGrupo, d);
      const r = previaPegada;
      taller.previaExterna({ grafo: r.grafo, piezas: r.piezas, valida: r.ok, titulo: `Pegar · ${pegandoGrupo.piezas.length} piezas · toca dónde van`, ...(r.motivo ? { motivo: r.motivo } : {}) });
    },
    colocarPegar: (x, y) => colocarPegada(x, y),
    cancelarPegar: () => terminarPegar(),
  });
  /** Pone lo que se está pegando: en (x, y) o, sin punto (Intro), donde está el fantasma. Un solo paso de deshacer. */
  function colocarPegada(x: number | null, y: number | null): void {
      if (!pegandoGrupo) return;
      if (x !== null && y !== null) {
        const d = destinoEn(x, y);
        previaPegada = d ? pegarGrupo(modelo.grafo, def, pegandoGrupo, d) : null;
      }
      const r = previaPegada;
      if (!r) return ui.aviso('Toca una pieza o el suelo del taller para pegar ahí.', 'mal');
      if (!r.ok) return ui.aviso(r.motivo ?? 'No cabe aquí.', 'mal');
      selPantalla.ponerPegando(false);
      terminarPegar();
      modelo.aplicarCambio(r.grafo);
      if (modelo.ultimoRechazo) return ui.aviso(modelo.ultimoRechazo, 'mal');
      taller.sel.elegir(seleccionDeLista(modelo.grafo, r.piezas));
      ui.aviso(r.avisos[0] ?? `Pegadas ${r.piezas.length} piezas. Deshacer las quita.`);
  }
  ctx.selPantalla = selPantalla;
  selPantalla.conectar(window);
  placaPegar.querySelector('button')!.addEventListener('click', () => {
    selPantalla.cancelarTodo();
    ui.aviso('Pegar cancelado: nada cambió.');
  });
  taller.sel.ponerOyentes({
    pegarGrupo: (copia) => {
      pegandoGrupo = copia;
      selPantalla.ponerPegando(true);
      pintarPlacaPegar();
    },
  });
  /** Ctrl + V, «Pegar» de la barra o del menú del vacío: una pieza como siempre (candidata), varias con el fantasma del grupo. */
  function pegarAhora(): void {
    if (taller.sel.portapapelesGrupo) {
      const r = taller.sel.pegarCopia();
      ui.aviso(r.ok ? (r.aviso ?? '') : r.motivo, r.ok ? 'info' : 'mal');
    } else taller.pegar();
  }
  /** Con parte de un conjunto elegida (BL-T20-ARREGLOS, H1), estas teclas irían a la pieza que está bajo el cursor: aquí F encuadra lo elegido y las demás dicen por qué no. */
  function soloMirar(p: AccionesLeidas['pulsados']): void {
    for (const id of ['quitar', 'copiar', 'duplicar', 'duplicarVolteado'] as const) {
      if (!p[id]) continue;
      p[id] = false;
      void taller.aplicarAccion(id);
    }
    if (!p.enfocar) return;
    p.enfocar = false;
    escena.enfocar(cajaVehiculo(vehiculoParcial(modelo.vista as GrafoVehiculo, (x) => taller.sel.miradas.includes(x.uid)), def), true);
  }
  // K abre el conjunto de lo elegido, también con solo una parte elegida: se elige entero antes de que la mesa lo pregunte (`src/arranque/mesa.ts`).
  entrada.oirBoton('mesaAbrir', () => {
    const de = taller.sel.parteDe?.conjunto;
    if (de) taller.sel.elegir(seleccionDeLista(modelo.vista as GrafoVehiculo, modelo.vista.piezas.filter((x) => x.conjunto === de).map((x) => x.uid)));
  });
  /**
   * Lo de la selección amplia que llega por la entrada (acciones abstractas): Ctrl + A, B, la tecla Menú; Ctrl + C con varias piezas y Ctrl + V con varias
   * copiadas; Intro y Esc mientras se pega o con la caja armada. Devuelve las acciones sin lo que ya se usó, para el taller.
   */
  ctx.procesarSeleccionAmplia = (a: AccionesLeidas): AccionesLeidas => {
    const p = { ...a.pulsados };
    if (taller.sel.parteDe && !selPantalla.pegandoAhora) soloMirar(p);
    if (selPantalla.pegandoAhora) {
      if (p.colocar) (colocarPegada(null, null), (p.colocar = false));
      if (p.subirNivel) (selPantalla.cancelarTodo(), (p.subirNivel = false), ui.aviso('Pegar cancelado: nada cambió.'));
    } else if (p.subirNivel && selPantalla.cajaArmada) {
      selPantalla.armarCaja(false);
      p.subirNivel = false;
    }
    if (p.elegirTodo) (void taller.aplicarAccion('elegirTodo'), (p.elegirTodo = false));
    if (p.elegirCaja) (void taller.aplicarAccion('elegirCaja'), (p.elegirCaja = false));
    if (p.menuVacio) (selPantalla.abrirMenu(null, null, 'teclado'), (p.menuVacio = false));
    if (p.copiar && taller.sel.piezas.length > 1) {
      const r = taller.sel.aplicarAccion('copiar');
      ui.aviso(r.ok ? (r.aviso ?? '') : r.motivo, r.ok ? 'info' : 'mal');
      p.copiar = false;
    }
    if (p.pegar && taller.sel.portapapelesGrupo) (pegarAhora(), (p.pegar = false));
    return { ...a, pulsados: p };
  };
}
