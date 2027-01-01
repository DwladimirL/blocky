// Arranque · interfaz-informacion: la interfaz HTML sobre el lienzo (paleta, hoja de stats, barra contextual, planos) y el diagnóstico en pantalla.
import type { IdAccionSeleccion } from '../contratos/seleccion';
import { Interfaz } from '../ui/interfaz';
import { HojaAyudaTeclas } from '../ui/ayuda-teclas';
import { EVENTO_LOGICA_ALTERNAR } from '../ui/logica/eventos';
import { EVENTO_ALTERNAR_SILENCIO } from '../entrada/entrada';
import type { Contexto } from './contexto';
import { seccionPieza } from '../ui/inspector/pieza';
import type { FuenteEntrada } from '../contratos/entrada';
import type { EstadoEntrada } from '../entrada/entrada';

/**
 * BL-VR-15: el ✕ de la placa de la selección suelta como Esc, un nivel por pulsación (subelemento → pieza → grupo → nada), porque pulsa el mismo
 * botón abstracto `subirNivel` que la tecla: lo lee el taller en el cuadro siguiente con `a.pulsados.subirNivel`, sin otro camino.
 */
export function soltarUnNivel(entrada: Pick<EstadoEntrada, 'pulsarUnaVez'>, fuente: FuenteEntrada): void {
  entrada.pulsarUnaVez('subirNivel', fuente);
}

export function registrarInterfaz(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, catalogo, esTactil } = ctx;
  ctx.mostrarDiag = (d) => {
    ctx.diagnostico = d;
    ctx.ui.mostrarDiagnostico(d);
    escena.marcarPiezas(d);
  };
  // F12 (D-108): sin `?f12`, la Cinta no va en la paleta (el catálogo la trae para abrir planos que ya la tienen).
  const piezasDePaleta = ctx.f12 ? catalogo.datos.piezas : catalogo.datos.piezas.filter((p) => !p.cinta);
  ctx.ui = new Interfaz(raiz, piezasDePaleta, {
    tomarPieza: (id) => ctx.taller.tomarPieza(id),
    tomarMia: (id) => void ctx.taller.elegirEnsamble(id),
    abrirMesaCon: (id) => ctx.mesa!.abrirCon(id),
    probar: () => ctx.entrarPrueba(),
    volver: () => ctx.volverAlTaller(),
    reiniciar: () => entrada.pulsarUnaVez('reiniciar'),
    deshacer: () => modelo.deshacer(),
    rehacer: () => modelo.rehacer(),
    confirmarVistaPrevia: () => ctx.taller.aplicar('toque'),
    cancelarVistaPrevia: () => ctx.taller.cancelarVistaPrevia(),
    // Planos abre en su pestaña «Planos»; «Biblioteca ›» de la paleta la abre en «Ensambles».
    abrirPlanos: () => void ctx.abrirPlanos().then(() => ctx.elegirPestanaPlanos('planos')),
    guardarPlano: (nombre) => void ctx.guardarPlano(nombre),
    cargarPlano: (id) => {
      ctx.ui.cargandoHoja(true);
      void ctx.cargarPlano(id).finally(() => ctx.ui.cargandoHoja(false));
    },
    exportarPlano: (id) => void ctx.exportarPlano(id),
    importarArchivo: (f) => void ctx.importar(f),
    borrarPlano: (id) => void ctx.borrarPlano(id),
    // F9 (cierre de la tanda 3): «◀ Taller» pasa por la acción abstracta `subirNivel` (como Esc); la barra contextual, la placa y su ✕ llegan al editor.
    pulsar: (b) => entrada.pulsarUnaVez(b, esTactil() ? 'toque' : 'raton'),
    accionSeleccion: (id: IdAccionSeleccion) => void ctx.taller.aplicarAccion(id),
    tamanoSeleccion: (f: number) => void ctx.taller.tamanoSeleccion(f),
    pasoGiroSeleccion: (g: number) => ctx.taller.ponerPasoGiroGrupo(g),
    renombrar: (_pieza, nombre) => ctx.taller.renombrarElegida(nombre).ok,
    // BL-VR-15: el ✕ de la placa (`ctx-soltar`) es Esc: suelta un nivel por pulsación por la acción abstracta `subirNivel`, el mismo camino que la tecla.
    soltarSeleccion: () => soltarUnNivel(entrada, esTactil() ? 'toque' : 'raton'),
  });

  // F20 (D-192): el panel derecho. El taller llega después: se le pregunta al usarlo.
  ctx.ui.usarInspector({
    grafo: () => modelo.vista,
    def: ctx.def,
    secciones: ctx.secciones,
    comprobarNombre: (texto) => ctx.taller.sel.comprobarNombre(texto),
    renombrar: (texto) => void ctx.taller.renombrarElegida(texto),
    soltar: () => soltarUnNivel(entrada, esTactil() ? 'toque' : 'raton'),
  });
  ctx.secciones.registrar(seccionPieza(ctx.def, () => ctx.ui.inspector.delVehiculo));

  registrarAtajos(ctx);
}

/**
 * BL-MJ-5 (H5, H12 del inventario de F9): los atajos de Lógica, Planos y las herramientas, y la hoja «?» (tecla «?» y botón «?» de la barra de arriba).
 * Llegan como acciones abstractas por `entrada.oirBoton`, después del cuadro. Probar (P) lo engancha `registrarPrueba`.
 */
function registrarAtajos(ctx: Contexto): void {
  const { raiz, entrada, esTactil } = ctx;
  const hoja = new HojaAyudaTeclas(raiz);
  entrada.oirBoton('ayudaTeclas', () => hoja.alternar(entrada.modoAyuda));
  // El botón «?» va en la barra de arriba, que se ve en el taller y en la prueba; con el dedo es la forma de abrir la hoja.
  const barra = raiz.querySelector('.bl-barra');
  if (barra) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'bl-boton bl-boton--ayuda';
    boton.dataset.prueba = 'ayuda';
    boton.title = 'Atajos de teclado de este modo (?)';
    boton.setAttribute('aria-label', 'Atajos de teclado');
    boton.textContent = '?';
    boton.addEventListener('click', () => entrada.pulsarUnaVez('ayudaTeclas', esTactil() ? 'toque' : 'raton'));
    barra.querySelector('.bl-separador')?.after(boton);
  }
  // Las teclas de abrir solo están en la tabla del taller (no en la prueba ni en la Vía): aquí no hace falta mirar el modo otra vez.
  entrada.oirBoton('abrirLogica', () => document.dispatchEvent(new CustomEvent(EVENTO_LOGICA_ALTERNAR)));
  entrada.oirBoton('abrirPlanos', () => void ctx.abrirPlanos().then(() => ctx.elegirPestanaPlanos('planos')));
  entrada.oirBoton('herramientaModelar', () => void ctx.taller.aplicarAccion('modelar'));
  entrada.oirBoton('herramientaConectar', () => void ctx.taller.aplicarAccion('conectar'));
  entrada.oirBoton('herramientaAjustar', () => void ctx.taller.aplicarAccion('ajustar'));
  // Pedido de BL-MJ-3: Mayús + M alterna el sonido. El audio oye el evento y lo marca como atendido; si nadie lo atendió, se dice en vez de no hacer nada.
  entrada.oirBoton('silencio', () => {
    const nadie = document.dispatchEvent(new CustomEvent(EVENTO_ALTERNAR_SILENCIO, { cancelable: true }));
    if (nadie) ctx.ui.aviso('El sonido todavía no responde a Mayús + M: usa su botón en pantalla.');
  });
}
