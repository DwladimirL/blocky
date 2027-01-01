// Arranque · F22, D-197 (nodo `medir-revisar`): lo que queda al arrancar de Medir (Mayús + N) y Revisar choques (Mayús + C): sus dos entradas de «Vistas», sus teclas y la fila del centro de
// masa diciendo que carga. El resto es `src/perezoso/medir.ts` (F20, BL-T20-PESO): se pide al tocar una de las dos o al elegir la primera pieza.
import type { ModoTaller } from '../contratos/inspector';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import { guardarLugar, guardarTurnos } from '../perezoso/lugar';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { htmlFila } from '../ui/inspector/filas';
import type { Contexto } from './contexto';
import '../ui/medir.css';
import '../ui/choques.css';

const DATOS = { medir: { orden: 30, titulo: 'Medir', icono: '↔' }, choques: { orden: 40, titulo: 'Revisar choques', icono: '✕' } } as const;
type Cual = keyof typeof DATOS;

/** Su botón en la hoja «Vistas». */
export function ponerEntradaMedir(ctx: Contexto, id: Cual, encendida: () => boolean, tocar: () => void): void {
  ctx.entradasVista.registrar({ id, grupo: 'mirar-por-dentro', ...DATOS[id], encendida, impedida: () => impedidaMedir(ctx), tocar });
}

const enTaller = (ctx: Contexto) => !ctx.prueba && !ctx.modoViaAbierto();

export function impedidaMedir(ctx: Contexto): string | null {
  if (!enTaller(ctx)) return 'Vuelve al taller';
  if (ctx.instrucciones?.abiertas) return 'Sal de las instrucciones';
  return ctx.modelo.vista.piezas.length ? null : 'Todavía no hay piezas';
}

export function registrarMedir(ctx: Contexto): void {
  const { raiz, entrada, taller, secciones, lienzo } = ctx;
  const enSuLugar = guardarLugar(raiz);
  const enSusTurnos = guardarTurnos(ctx);
  const pieza = secciones.lista.find((s) => s.id === 'pieza');
  let listo = false;
  const trozo = crearTrozo('Medir', () =>
    import('../perezoso/medir').then((m) => {
      if (listo) return;
      listo = true;
      // La sección «Pieza» vuelve a ser la suya: el trozo le suma el centro de masa de verdad.
      if (pieza) secciones.registrar(pieza);
      enSuLugar(() => enSusTurnos(m.registrarMedir));
    }),
    true,
  );
  /** Al llegar, el botón de verdad ya reemplazó al de aquí. */
  const abrir = (id: Cual) => {
    const no = impedidaMedir(ctx);
    if (no) return ctx.ui.aviso(no);
    abrirTrozo(trozo, () => ctx.entradasVista.lista.find((x) => x.id === id)?.tocar());
  };

  entrada.fijarConsultaF20('medir', (b) => enTaller(ctx) && (b === 'medir' || !entrada.modelandoMalla));
  for (const id of ['medir', 'choques'] as const) {
    ponerEntradaMedir(ctx, id, () => false, () => abrir(id));
    entrada.oirBoton(id, () => listo || abrir(id));
  }
  mostrarEnAyuda('medir');
  ctx.medir = { abierto: false, abrir: () => abrir('medir'), cerrar: () => {} } satisfies ModoTaller;

  let motivo = 'cargando…';
  if (pieza)
    secciones.registrar({
      ...pieza,
      pintar(cuerpo, q) {
        const soltar = pieza.pintar(cuerpo, q);
        cuerpo.insertAdjacentHTML('beforeend', htmlFila({ nombre: 'Centro de masa', valor: null, unidad: '', estimada: false, decimales: 0, motivo, queLaMueve: 'Es el punto donde se equilibra.' }));
        return soltar;
      },
    });
  taller.sel.escuchar(() => {
    if (listo || taller.sel.seleccion.tipo === 'nada') return;
    trozo.cargar().catch(() => {
      motivo = 'no se pudo cargar: revisa la conexión';
      secciones.avisar();
    });
  });
}
