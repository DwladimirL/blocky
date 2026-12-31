// Arranque · F20, D-188 (nodo `arbol-piezas`): el árbol de piezas, la lista que comparte la columna izquierda con «Piezas». Elegir en él es elegir en la escena: los dos pasan por
// `taller.sel`. El ojo es de `ctx.ver` (`vista-piezas`): mientras sea null no sale. También la tecla F2, que renombra desde la cabecera del panel derecho.
import { ArbolEnPantalla } from '../ui/arbol';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { claseTamano, esTelefonoClase, EVENTO_CLASE_TAMANO } from '../ui/clase-tamano';
import type { Contexto } from './contexto';

export function registrarArbol(ctx: Contexto): void {
  const { raiz, entrada, ui, modelo, def, taller } = ctx;
  const nav = raiz.querySelector<HTMLElement>('.bl-paleta')!;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto() && !nav.hidden;

  const arbol = new ArbolEnPantalla(nav, def, {
    elegir: (uids) => {
      // Con una pieza en la mano, elegir en la lista la suelta: como al tocar otra de la escena, manda lo último que se pidió.
      if (taller.piezaDeMano) taller.tomarPieza(null);
      // Elegir algo cierra «Medir», como al tocarlo en la escena.
      if (ctx.medir?.abierto) ctx.medir.cerrar();
      taller.sel.elegirDelArbol(uids);
    },
    eligiendoMas: () => taller.sel.eligiendoMas,
    ver: () => ctx.ver,
    irAPiezas: () => {
      cerrar();
      ui.buscador.enfocar();
    },
    icono: (tipo) => ui.iconoDePieza(tipo),
  });

  // — Uno a la vez: Piezas o Árbol —
  /** Ya eligió con cuál quedarse: en esta sesión no se cambia solo. */
  let eligio = false;
  /** En el iPad vertical no caben los dos: al abrir el árbol se pliega el panel, y vuelve como estaba al cerrarlo. */
  let plegado = false;
  const hacerSitio = () => {
    if (claseTamano() === 'M' && arbol.visible) {
      if (!ui.panelPlegado) (ui.plegarPanel(true), (plegado = true));
    } else if (plegado) (ui.plegarPanel(false), (plegado = false));
  };
  const ver = (si: boolean): void => {
    if (si === arbol.visible) return;
    if (si) ui.buscador.cerrar();
    nav.dataset.ve = si ? 'arbol' : 'piezas';
    nav.setAttribute('aria-label', si ? 'Árbol del vehículo' : 'Piezas');
    nav.scrollTo(0, 0);
    arbol.mostrar(si);
    hacerSitio();
    ui.apartarBarra();
  };
  const abrir = () => ((eligio = true), ver(true));
  const cerrar = () => ((eligio = true), ver(false));
  document.addEventListener(EVENTO_CLASE_TAMANO, hacerSitio);
  ui.oirPanel((plegar) => {
    if (plegar || claseTamano() !== 'M' || !arbol.visible) return;
    plegado = false;
    cerrar();
  });
  nav.querySelector('[data-izq="arbol"]')!.addEventListener('click', (e) => {
    abrir();
    // Quien venía con el teclado sigue en la lista.
    if ((e as MouseEvent).detail === 0) arbol.enfocar();
  });

  // Un kit trae su propia lista de lo que falta y va de «Piezas» a la escena: sin árbol, y con el que había cerrado.
  const app = document.querySelector<HTMLElement>('#bl-app')!;
  const conKit = () => app.dataset.kit !== undefined;
  new MutationObserver(() => conKit() && ver(false)).observe(app, { attributeFilter: ['data-kit'] });

  // — Al día con el vehículo y con lo elegido —
  let habia = 0;
  const poner = (): void => {
    const g = modelo.vista;
    // Abre con el árbol si llega un vehículo ya armado; quien empieza de cero, o desde el teléfono, sigue en «Piezas».
    if (!eligio && !conKit() && !habia && g.piezas.length > 1 && !taller.piezaDeMano && !esTelefonoClase(claseTamano())) ver(true);
    habia = g.piezas.length;
    arbol.poner(g, taller.sel.miradas);
  };
  taller.sel.escuchar(poner);
  modelo.alCambiar(poner);
  // `registrarVer` va antes: si `ctx.ver` está, ya está.
  ctx.ver?.alCambiar(() => arbol.repintar());

  entrada.fijarConsultaF20('arbol', (boton) => enTaller() && (boton === 'renombrar' || !conKit()) && (boton !== 'renombrar' || ui.puedeRenombrar));
  entrada.oirBoton('arbolAlternar', () => {
    if (arbol.visible) return cerrar();
    abrir();
    arbol.enfocar();
  });
  entrada.oirBoton('renombrar', () => ui.renombrarElegida());
  mostrarEnAyuda('arbol');

  ctx.arbol = {
    get abierto() {
      return arbol.visible;
    },
    abrir,
    cerrar,
  };
  poner();
}
