// Arranque · vistas-analisis (F7, BL-T7-CAPAS): botón «Capas», leyendas, túnel y dibujo. Solo leen (D-11): el grafo no cambia.
// F20 (BL-T20-PESO): al arrancar solo está el botón; el resto (`src/perezoso/capas.ts`) llega al abrir el menú o al encender una capa con su tecla.
// El cálculo sale de `src/vistas/` (BL-T7-T2-CIERRE); `?ejemplo=capas-*` lo cambia por el de ejemplo (`ejemplos.ts`).
import type { AccionesEntrada } from '../contratos/entrada';
import { BOTON_CAPA, CAPAS_VISTA, estadoVistasInicial } from '../contratos/vistas';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import { colocarBotonCapas, crearBotonCapas } from '../perezoso/capas-boton';
import { guardarLugar } from '../perezoso/lugar';
import type { CapasUI } from '../ui/capas';
import type { ProveedorCapas } from '../ui/capas-ejemplos';
import { EVENTO_CLASE_TAMANO } from '../ui/clase-tamano';
import type { Contexto } from './contexto';

/** Lo que el juego usa de las capas, estén cargadas o no. */
export type CapasEnJuego = Pick<CapasUI, 'invalidar' | 'procesar' | 'actualizar' | 'fijarModo' | 'resumen' | 'ponerProveedor'>;

const trozoCapas = crearTrozo('las capas de análisis', () => import('../perezoso/capas'), true);

export function registrarCapas(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, medidor, ui, taller, esTactil } = ctx;
  const { boton, fila } = crearBotonCapas();
  const enSuLugar = guardarLugar(raiz);
  let real: CapasUI | null = null;
  let modo: 'taller' | 'manejo' = 'taller';
  /** El cálculo de ejemplo, si se pidió antes de cargar. */
  let proveedor: ProveedorCapas | null = null;

  const con = (hacer: (c: CapasUI) => void): void => {
    if (real) return hacer(real);
    abrirTrozo(trozoCapas, (m) => {
      real ??= enSuLugar(() => {
        const c = new m.CapasUI(raiz, escena, {
          boton,
          fila,
          pulsar: (b, fuente) => entrada.pulsarUnaVez(b, fuente),
          contexto: () => {
            const prueba = ctx.prueba;
            return {
              grafo: prueba && ctx.pruebaGrafo ? ctx.pruebaGrafo : modelo.grafo,
              def,
              telemetria: prueba?.telemetria ?? null,
              estado: prueba?.estadoFisico ?? null,
              datosFlujo: { reparto: prueba?.reparto ?? null, ordenes: prueba?.ordenes ?? null, balance: prueba?.balance ?? null, combustible: prueba?.balanceCombustible ?? null },
              causantes: (ctx.diagnostico?.causantes ?? []).flatMap((x) => (x.uid ? [x.uid] : [])),
              fps: medidor.fps,
              fluidezBaja: medidor.fluidezBaja(),
            };
          },
          soltar: () => entrada.soltarTodo(),
          puedeTocarPieza: () => !!ctx.prueba || !taller.hayHojaAbierta,
          esTactil,
          avisar: (t) => ui.aviso(t, 'mal'),
        });
        c.ponerProveedor(proveedor ?? m.PROVEEDOR_REAL);
        if (modo === 'manejo') c.fijarModo(modo);
        return c;
      });
      hacer(real);
    });
  };

  const colocar = (): void => {
    if (!real) colocarBotonCapas(raiz, boton, fila, modo === 'manejo');
  };
  boton.addEventListener('click', () => con((c) => c.alternarMenu()));
  document.addEventListener(EVENTO_CLASE_TAMANO, colocar);
  colocar();

  ctx.capas = {
    invalidar: () => real?.invalidar(),
    procesar(a: AccionesEntrada) {
      if (real || CAPAS_VISTA.some((c) => a.pulsados[BOTON_CAPA[c]])) con((c) => c.procesar(a));
    },
    actualizar: (ahora) => real?.actualizar(ahora),
    fijarModo(m) {
      modo = m;
      if (real) real.fijarModo(m);
      else colocar();
    },
    resumen: () => real?.resumen() ?? { encendidas: [], vientoKmh: estadoVistasInicial(modo === 'taller' ? 'taller' : 'prueba').vientoKmh ?? null, objetos: 0, pintadas: 0, etiquetas: 0, datos: { esfuerzo: null, aire: null, flujo: null } },
    ponerProveedor(p) {
      proveedor = p;
      real?.ponerProveedor(p);
    },
  } satisfies CapasEnJuego;
}
