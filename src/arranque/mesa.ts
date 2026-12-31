// Arranque · F17 (nodo `mesa-detalle`, D-148): engancha la mesa donde se arma un conjunto por dentro. El taller abre, cierra y monta (`src/editor/taller/mesa.ts`); aquí se une
// con la entrada (K), la pantalla (`src/ui/mesa.ts`) y el tablero (`src/render/aislar.ts`).
import type { AbrirMesaCon } from '../contratos/seleccion';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { esChica } from '../catalogo/chicas/comunes';
import { conArticulo, nombreCortoDe } from '../editor/conectores/nombres';
import { comoEsLaCaja } from '../editor/conectores/textos-transmision';
import { arreglarCaja, correrCollarin, fijarAlEje, marchaQueSigue, ponerMarcha } from '../editor/mesa/caja';
import { unidoA } from '../editor/mesa/conjuntos';
import { llevarCajaAlCarro, textoAlLlevar } from '../editor/mesa/llevar-caja';
import { alCambiarMarcha, enSuEje, letraDeMarcha, marchasEnTexto, vistaDeCaja, type BotonCaja } from '../editor/mesa/vista-caja';
import { MOVIMIENTO_TOQUE_PX } from '../editor/taller/tipos';
import type { SalidaMesa, VistaMesa } from '../editor/taller/mesa';
import { masaDePiezasKg } from '../ensambles/guardar';
import { TableroMesa } from '../render/aislar';
import { leerCajaDe, tramoDelCollarin, type DatosDeCaja, type TramoDeCollarin } from '../transmision/caja-armada';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { EVENTO_COLLARIN, EVENTO_FIJO_AL_EJE, PantallaCaja, type DetalleCollarin, type DetalleFijoAlEje } from '../ui/caja-armada';
import { Lugares } from '../ui/guia-motor';
import { type AvisoMesa, detalleDeConjunto, EVENTO_ABRIR_MESA, PantallaDeMesa } from '../ui/mesa';
import type { PaletaConBuscador } from '../ui/paleta';
import { cajaPieza } from '../vehiculo/geometria';
import { Box3 } from 'three';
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
  registrarCaja(ctx);
}

/** Cuánto queda a la vista «Es una caja de cambios», en ms. */
const AVISO_CAJA_MS = 6000;

/**
 * F19 (nodo `caja-armada`, D-177, `CajaArmada.md`): la caja de cambios que se arma en la mesa. El panel y la barra dicen qué es y qué le falta, y aquí cada botón, tecla, toque y arrastre hace
 * lo suyo en un solo paso de Deshacer: fijar o soltar del eje, correr el collarín, arreglar lo que falta y llevarla a su sitio en el carro.
 */
function registrarCaja(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;
  /** Mientras un kit se arma, Q y «.» son suyas y el panel es de él; terminado, la caja ya se puede usar. */
  const armandoKit = () => ctx.kit?.abierto === true && ctx.kit.armando !== null;
  const abierta = (): string | null => (ctx.prueba || ctx.modoViaAbierto() || armandoKit() ? null : taller.mesaAbierta);
  const datosDe = (conjunto: string | null): DatosDeCaja | null => (conjunto === null ? null : (leerCajaDe(grafo(), def, conjunto)?.datos ?? null));
  const deshacer = () => entrada.pulsarUnaVez('deshacer', 'toque');

  const cambiarA = (marcha: number): void => {
    const d = datosDe(abierta());
    if (!d) return;
    const g = ponerMarcha(grafo(), def, d, marcha);
    if (g !== grafo() && modelo.aplicarConNombre(g, `Collarín en ${letraDeMarcha(marcha)}`)) ui.aviso(alCambiarMarcha(d, marcha));
  };
  const arreglar = (): void => {
    const conjunto = abierta();
    const casi = conjunto === null ? null : leerCajaDe(grafo(), def, conjunto)?.casi;
    if (!casi?.arreglo) return;
    const texto = vistaDeCaja(grafo(), def, conjunto!)!.principal!.texto;
    const g = arreglarCaja(grafo(), def, casi.arreglo);
    if (!g) return ui.aviso('No cabe en ese eje: corre lo que hay o usa un eje más largo.', 'mal');
    if (taller.piezaDeMano) taller.tomarPieza(null);
    modelo.aplicarConNombre(g, texto);
  };
  const llevar = (): void => {
    const conjunto = abierta();
    const d = datosDe(conjunto);
    if (conjunto === null || !d) return;
    const plan = llevarCajaAlCarro(grafo(), def, conjunto);
    if (!plan.ok) return ui.aviso(plan.motivo, 'mal');
    ctx.kit?.cerrar();
    taller.cerrarMesa({ callado: true });
    if (!modelo.aplicarConNombre(plan.grafo, 'Llevar la caja al carro')) return;
    taller.sel.elegir({ tipo: 'nada' });
    const caja = new Box3();
    for (const p of grafo().piezas) if (d.piezas.includes(p.uid)) caja.union(cajaPieza(def(p.tipo)!, p));
    escena.enfocar(caja.expandByScalar(0.3), true);
    ctx.mesa!.avisar({ tipo: 'sitio', titulo: 'Tu caja quedó en su sitio', texto: textoAlLlevar(plan, comoEsLaCaja(d)), boton: 'Deshacer', alTocar: deshacer, duraMs: AVISO_CAJA_MS });
  };
  const hacer = (b: BotonCaja): void => {
    if (b === 'arreglar') return arreglar();
    if (b === 'llevar') return llevar();
    const d = datosDe(abierta());
    if (d) cambiarA(marchaQueSigue(d));
  };
  const pantalla = new PantallaCaja(raiz, hacer);
  const lugares = new Lugares(raiz);

  // — La barra: fijo o suelto, y las marchas del collarín —
  const mostrarSeleccion = ui.mostrarSeleccion.bind(ui);
  ui.mostrarSeleccion = (datos) => {
    const s = datos?.seleccion;
    const e = s?.tipo === 'pieza' && taller.mesaAbierta !== null && !taller.sel.subelemento ? enSuEje(grafo(), def, s.pieza) : null;
    if (!datos || !e) return mostrarSeleccion(datos);
    // «Rígida al manejar» trabaría su giro sobre el eje: aquí eso lo dice este mando.
    const acciones = datos.acciones.filter((a) => (a.id as string) !== 'rigidaAlManejar');
    mostrarSeleccion({ ...datos, acciones, enSuEje: e, detalle: [...datos.detalle.split(' · ').filter((x) => !/^(con bisagra|rígid)/.test(x)), e.dice].join(' · ') });
  };
  document.addEventListener(EVENTO_FIJO_AL_EJE, (ev) => {
    const { union, fijo } = (ev as CustomEvent<DetalleFijoAlEje>).detail;
    const g = fijarAlEje(grafo(), def, union, fijo);
    if (g !== grafo()) modelo.aplicarConNombre(g, fijo ? 'Fijar al eje' : 'Soltar del eje');
  });
  document.addEventListener(EVENTO_COLLARIN, (ev) => cambiarA((ev as CustomEvent<DetalleCollarin>).detail.marcha));

  // — Arrastrar el collarín por su eje: al soltarlo queda en la marcha más cercana —
  let lleva: { id: number; x: number; y: number; d: DatosDeCaja; tramo: TramoDeCollarin; va: boolean; dz: number } | null = null;
  const contenedor = escena.lienzo.parentElement ?? escena.lienzo;
  contenedor.addEventListener(
    'pointerdown',
    (e) => {
      lleva = null;
      if (e.target !== escena.lienzo || !e.isPrimary || e.button !== 0 || e.shiftKey || taller.piezaDeMano || taller.hayHojaAbierta || taller.sel.eligiendoMas) return;
      const d = datosDe(abierta());
      if (d && escena.raycastPiezas(e.clientX, e.clientY)?.pieza === d.caja.collarin) lleva = { id: e.pointerId, x: e.clientX, y: e.clientY, d, tramo: tramoDelCollarin(grafo(), def, d), va: false, dz: 0 };
      // Desde el primer píxel el gesto no es de la cámara.
      if (lleva) escena.orbita.enabled = false;
    },
    true,
  );
  const suPieza = (uid: Uid, g = grafo()) => g.piezas.find((p) => p.uid === uid)!;
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!lleva || e.pointerId !== lleva.id) return;
      const [dx, dy] = [e.clientX - lleva.x, e.clientY - lleva.y];
      if (!lleva.va) {
        if (Math.hypot(dx, dy) < MOVIMIENTO_TOQUE_PX) return;
        lleva.va = true;
        // El gesto es del collarín: para el taller y la cámara queda en nada.
        escena.lienzo.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, bubbles: true, clientX: e.clientX, clientY: e.clientY }));
      }
      e.stopPropagation();
      const { tramo, d } = lleva;
      const p = suPieza(d.caja.collarin);
      const a = escena.aPantalla(p.posicion);
      const b = escena.aPantalla(p.posicion.map((v, i) => v + tramo.hacia[i]! * 0.1) as typeof p.posicion);
      const [ex, ey] = [b.x - a.x, b.y - a.y];
      const van = tramo.sitios.map((s) => s.dz);
      const largo2 = ex * ex + ey * ey;
      lleva.dz = largo2 < 1 ? 0 : Math.min(Math.max(...van), Math.max(Math.min(...van), ((dx * ex + dy * ey) / largo2) * 0.1));
      escena.mostrarFantasma(suPieza(p.uid, correrCollarin(grafo(), p.uid, tramo.hacia, lleva.dz)), def(p.tipo), true);
    },
    true,
  );
  const soltar = (e: PointerEvent, corte: boolean): void => {
    const era = lleva;
    // El `pointercancel` que se manda al empezar a llevarlo no es un corte.
    if (!era || e.pointerId !== era.id || (corte && !e.isTrusted)) return;
    lleva = null;
    escena.orbita.enabled = true;
    if (!era.va) return;
    escena.mostrarFantasma(null, undefined, true);
    if (corte) return;
    e.stopPropagation();
    cambiarA([...era.tramo.sitios].sort((p, q) => Math.abs(p.dz - era.dz) - Math.abs(q.dz - era.dz))[0]!.marcha);
  };
  window.addEventListener('pointerup', (e) => soltar(e, false), true);
  window.addEventListener('pointercancel', (e) => soltar(e, true), true);

  // — Las teclas: Q arregla o la lleva al carro, y «.» cambia de marcha —
  entrada.fijarConsultaF19('caja', (b) => {
    if (taller.piezaDeMano) return false;
    const conjunto = abierta();
    const l = conjunto === null ? null : leerCajaDe(grafo(), def, conjunto);
    return b === 'cajaSeguir' ? !!l?.datos || !!l?.casi?.arreglo : !!l?.datos;
  });
  entrada.oirBoton('cajaSeguir', () => hacer(datosDe(abierta()) ? 'llevar' : 'arreglar'));
  entrada.oirBoton('cajaMarcha', () => hacer('marcha'));
  mostrarEnAyuda('caja');

  // — Lo que se ve —
  let marcada = false;
  let silueta = false;
  /** Qué era lo de la mesa antes de este cambio: al volverse una caja, se dice. */
  let antesEra: { conjunto: string; lista: boolean } | null = null;
  const pintar = (cambio: boolean): void => {
    const conjunto = abierta();
    const g = grafo();
    const v = conjunto === null ? null : vistaDeCaja(g, def, conjunto);
    pantalla.mostrar(v, ctx.kit?.abierto === true);
    const casi = v?.estado === 'casi' && !taller.piezaDeMano ? leerCajaDe(g, def, conjunto!)!.casi! : null;
    const sobre = casi && suPieza(casi.pieza);
    lugares.poner(sobre && casi.arreglo?.que !== 'poner' ? [{ punto: sobre.posicion, texto: v!.titulo, estorba: true }] : []);
    // El rojo es de la que está mal; un eje al que le falta algo no lo está: ahí va la silueta de lo que falta.
    if (sobre && casi.arreglo && casi.arreglo.que !== 'poner') escena.marcarPiezas({ marcadas: [{ uid: sobre.uid, nivel: 'rojo', uso: 1, motivo: v!.titulo }], causantes: [] });
    else if (marcada && taller.mesaAbierta !== null && !ctx.kit?.abierto && !ctx.guiaMotor?.vista?.enRojo) escena.marcarPiezas({ marcadas: [], causantes: [] });
    marcada = !!sobre && casi?.arreglo?.que !== 'poner';
    const con = casi?.arreglo?.que === 'poner' ? arreglarCaja(g, def, casi.arreglo) : null;
    const hay = new Set(g.piezas.map((p) => p.uid));
    const falta = con?.piezas.filter((p) => !hay.has(p.uid)) ?? [];
    if (falta.length || silueta) escena.transmision.faltan(falta.map((p) => ({ uid: p.uid, pieza: p, def: def(p.tipo)! })), []);
    silueta = falta.length > 0;
    const lista = v?.estado === 'lista';
    if (conjunto !== null && lista && cambio && antesEra?.conjunto === conjunto && !antesEra.lista && !ctx.kit?.abierto) {
      ctx.mesa!.avisar({ tipo: 'completado', titulo: 'Es una caja de cambios', texto: marchasEnTexto(datosDe(conjunto)!), boton: 'Deshacer', alTocar: deshacer, duraMs: AVISO_CAJA_MS });
    }
    antesEra = conjunto === null ? null : { conjunto, lista };
  };
  // Después de la guía del motor y del kit, que se enganchan luego: la marca roja de la caja no se la quitan ellos.
  queueMicrotask(() => {
    modelo.alCambiar(() => pintar(true));
    let antes: unknown[] = [];
    const cuadro = () => {
      requestAnimationFrame(cuadro);
      const ahora = [modelo.vista, taller.mesaAbierta, taller.piezaDeMano?.tipo, ctx.prueba, ctx.modoViaAbierto(), ctx.kit?.abierto, ctx.kit?.armando, taller.sel.seleccion];
      if (ahora.some((x, i) => x !== antes[i])) pintar(false);
      antes = ahora;
      escena.transmision.girarEnMesa = abierta() !== null && !taller.piezaDeMano && !lleva?.va;
      if (marcada) lugares.seguir((p) => escena.aPantalla(p));
    };
    requestAnimationFrame(cuadro);
  });
}
