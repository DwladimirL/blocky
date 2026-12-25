// Arranque · F17 (nodo `mesa-detalle`, D-148): engancha la mesa donde se arma un conjunto por dentro. El taller abre, cierra y monta (`src/editor/taller/mesa.ts`); aquí se une
// con la entrada (K), la pantalla (`src/ui/mesa.ts`) y el tablero (`src/render/aislar.ts`).
import type { AbrirMesaCon } from '../contratos/seleccion';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { esChica } from '../catalogo/chicas/comunes';
import { conArticulo, nombreCortoDe } from '../editor/conectores/nombres';
import { unidoA } from '../editor/mesa/conjuntos';
import type { SalidaMesa, VistaMesa } from '../editor/taller/mesa';
import { masaDePiezasKg } from '../ensambles/guardar';
import { TableroMesa } from '../render/aislar';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { type AvisoMesa, detalleDeConjunto, EVENTO_ABRIR_MESA, PantallaDeMesa } from '../ui/mesa';
import type { PaletaConBuscador } from '../ui/paleta';
import type { Contexto } from './contexto';
import { conjuntoEnBanco } from './prueba';
import { diagnosticarEnTaller, masaDelVehiculoKg } from './taller';

/** Lo que la mesa comparte con los demás archivos de enganche (`ctx.mesa`). */
export interface MesaEnJuego {
  /** El id del conjunto abierto; null con la mesa cerrada. */
  readonly conjunto: string | null;
  /** Dice algo abajo de la escena, con un botón; null lo quita. */
  avisar(a: AvisoMesa | null): void;
  /** F18 (D-166): abre la mesa con una pieza chica en la mano; ya abierta, la toma ahí. */
  abrirCon: AbrirMesaCon;
  /** Con un kit abierto (F18), el nombre de la mesa se lee y no se cambia. */
  fijarNombre(si: boolean): void;
  /** El buscador de su paleta. */
  readonly buscador: PaletaConBuscador;
}

/** Cuánto queda a la vista lo que dice la mesa al cerrarse, en ms. */
const AVISO_SITIO_MS = 6000;
const AVISO_DESHIZO_MS = 8000;

export function registrarMesa(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;
  const tablero = new TableroMesa(escena);
  const pantalla: PantallaDeMesa = new PantallaDeMesa(
    raiz,
    ctx.catalogo.datos.piezas,
    { salir: () => taller.cerrarMesa(), nombrar: (n) => taller.nombrarConjuntoAbierto(n) },
    { entradas: ui.entradasPaleta, icono: ui.iconoDePieza, gustos: ui.gustos, tomar: (id) => ui.tomarDePaleta(id), volverYTomar: (id) => volverYTomar(id), aviso: (t) => ui.aviso(t) },
  );
  /** El conjunto del aviso «quedó suelto»: se va solo cuando deja de estarlo. */
  let suelto: string | null = null;
  /** El último que se montó: si Deshacer lo baja, se dice igual que al dejarlo suelto. */
  let montado: { conjunto: string; nombre: string } | null = null;

  const avisarSuelto = (s: { conjunto: string; nombre: string }) => {
    suelto = s.conjunto;
    montado = null;
    pantalla.mostrarAviso({ tipo: 'suelto', titulo: `${s.nombre} quedó suelto, al lado`, texto: 'No se pierde, pero al probar se queda en el suelo.', boton: 'Montarlo', alTocar: () => taller.tomarConjunto(s.conjunto) });
  };
  const alSalir = (s: SalidaMesa) => {
    pantalla.marcarEnMano(s.tipo === 'mano');
    if (s.tipo === 'suelto') return avisarSuelto(s);
    suelto = null;
    montado = s.tipo === 'montado' ? s : null;
    if (s.tipo === 'sitio') {
      const que = s.cambios === 0 ? 'Sin cambios.' : s.cambios === 1 ? 'Cambiaste 1 cosa.' : `Cambiaste ${s.cambios} cosas.`;
      pantalla.mostrarAviso({ tipo: 'sitio', titulo: `${s.nombre}, en su sitio`, texto: que, boton: 'Volver a la mesa', alTocar: () => void taller.abrirMesa(s.conjunto), duraMs: AVISO_SITIO_MS });
    } else if (s.tipo === 'deshizo') {
      pantalla.mostrarAviso({ tipo: 'deshizo', titulo: 'La mesa se cerró', texto: `Deshacer quitó ${s.nombre} entero.`, boton: 'Rehacer', alTocar: () => taller.rehacerMesa(s.conjunto), duraMs: AVISO_DESHIZO_MS });
    } else pantalla.quitarAviso();
  };

  /** De la mesa al vehículo con una pieza grande en la mano. Un conjunto nuevo, que saldría en la mano, se queda al lado. */
  const volverYTomar = (id: string) => {
    const s = taller.cerrarMesa();
    ui.tomarDePaleta(id);
    if (s?.tipo === 'mano') alSalir({ ...s, tipo: 'suelto' });
  };
  const abrirCon: AbrirMesaCon = (tipo) => {
    const d = def(tipo);
    if (!d || !esChica(d)) return { ok: false, motivo: 'Esa pieza no va en la mesa.' };
    if (!taller.mesaAbierta) {
      const r = taller.abrirMesa(null);
      if (!r.ok) return r;
    }
    taller.tomarPieza(tipo);
    return { ok: true };
  };

  const alCambiar = (v: VistaMesa | null) => {
    // Al abrir se quitan las marcas de falla y al cerrar vuelven, aunque el vehículo no haya cambiado.
    if (!v || !tablero.abierta) diagnosticarEnTaller(ctx, modelo.grafo);
    if (!v) {
      tablero.quitar();
      return pantalla.mostrar(null);
    }
    tablero.poner(v.lugar, v.caja);
    // Al abrir cambia hasta dónde se deshace, aunque el vehículo sea el mismo.
    ui.habilitarDeshacer(modelo.puedeDeshacer(), modelo.puedeRehacer());
    pantalla.marcarEnMano(false);
    pantalla.mostrar({ nombre: v.nombre, piezas: v.piezas.length, masaKg: masaDePiezasKg(v.piezas, def), vehiculoKg: modelo.vista.piezas.length ? masaDelVehiculoKg() : null });
  };
  taller.ponerPantallaMesa({ alCambiar, alSalir });

  const abrir = (id: string | null) => {
    const r = taller.abrirMesa(id);
    // Vacía no hace falta otro aviso: la guía y la línea de abajo ya dicen por dónde se empieza.
    if (!r.ok) ui.aviso(r.motivo, 'mal');
  };
  document.addEventListener(EVENTO_ABRIR_MESA, () => abrir(null));
  entrada.fijarConsultaMesa(() => (ctx.prueba || ctx.modoViaAbierto() ? null : taller.teclaMesa));
  entrada.oirBoton('mesaAbrir', () => abrir(taller.conjuntoEnMano ?? taller.sel.conjunto));
  entrada.oirBoton('mesaSalir', () => void taller.cerrarMesa());
  mostrarEnAyuda('mesa');

  ui.fijarDetalleConjunto(() => {
    const id = taller.sel.conjunto;
    if (!id) return null;
    const g = grafo();
    const piezas = g.piezas.filter((p) => p.conjunto === id);
    return detalleDeConjunto({ piezas: piezas.length, masaKg: masaDePiezasKg(piezas, def), unidoA: unidoA(g, id).map((uid) => (g.piezas.find((p) => p.uid === uid)?.nombre ? nombreCortoDe(g, def, uid) : conArticulo(nombreCortoDe(g, def, uid)))) });
  });

  modelo.alCambiar(() => {
    const quedoSuelto = (id: string) => grafo().piezas.some((p) => p.conjunto === id) && !unidoA(grafo(), id).length;
    if (montado && !taller.mesaAbierta && !taller.conjuntoEnMano && quedoSuelto(montado.conjunto)) return avisarSuelto(montado);
    if (suelto === null || quedoSuelto(suelto)) return;
    suelto = null;
    pantalla.quitarAviso();
  });

  // El tablero sigue solo en la escena aunque otra vista muestre el mundo, el aviso se centra en la escena libre y la guía va de la yema a la pieza.
  let firma = '';
  /** Mientras se prueba: el conjunto que gira en el banco, o null si es la prueba de siempre. */
  let enBanco: string | null = null;
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    if (ctx.prueba) return void (enBanco = conjuntoEnBanco());
    if (enBanco !== null) {
      // De «Verlo girar» se vuelve a la mesa, si estaba abierta. Este cuadro va antes que el del dibujo: no se alcanza a ver el vehículo entero.
      if (taller.reanudarMesa(enBanco)) diagnosticarEnTaller(ctx, modelo.grafo);
      enBanco = null;
    }
    const z = escena.zonaReservada;
    const ancho = escena.lienzo.clientWidth - z.izquierda - z.derecha;
    const f = `${z.izquierda}|${ancho}`;
    if (f !== firma) {
      firma = f;
      raiz.style.setProperty('--mesa-centro', `${Math.round(z.izquierda + ancho / 2)}px`);
      raiz.style.setProperty('--mesa-ancho', `${Math.round(ancho - 16)}px`);
    }
    if (tablero.abierta) tablero.mantener();
    const yema = taller.dedoEnMesa;
    const donde = yema && taller.posicionDeMano;
    pantalla.mostrarDedo(yema && donde ? { yema, pieza: escena.aPantalla(donde) } : null);
  };
  requestAnimationFrame(cuadro);
  // Al cambiar de tema (el del sistema o el de «Vista»), los colores del tablero salen otra vez de los tokens.
  const repintar = () => {
    const v = taller.vistaMesa();
    if (v) tablero.repintar(v.lugar, v.caja);
  };
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repintar);
  new MutationObserver(repintar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-contraste'] });

  ctx.mesa = {
    get conjunto() {
      return taller.mesaAbierta;
    },
    avisar: (a) => (a ? pantalla.mostrarAviso(a) : pantalla.quitarAviso()),
    abrirCon,
    fijarNombre: (si) => pantalla.fijarNombre(si),
    buscador: pantalla.buscador,
  };
}
