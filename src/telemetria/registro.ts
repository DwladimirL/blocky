// Telemetría · registro en el arranque (BL-MJ-9). Vive aquí y no en `src/arranque/telemetria.ts` porque `tests/unit/partir` pide que `main.ts` llame a cada
// `registrar…` de esa carpeta, y `main.ts` queda fuera de este bloque (mismo desvío que BL-MJ-3 con el sonido). `bucle-juego.ts` lo llama al registrar el bucle.
// Crea el registro y el panel, lo coloca en la zona libre y devuelve lo que el bucle llama en cada cuadro de dibujo.
import { RegistroTelemetria, type FuenteTelemetria } from './muestras';
import { crearTrozo } from '../perezoso/cargador';
import type { PanelTelemetria, Rect } from '../ui/telemetria';
import { EVENTO_ZONA_LIBRE, type Reserva } from '../ui/zona-libre';
import type { Contexto } from '../arranque/contexto';

/** Cada cuánto se redibuja el panel abierto y se recoloca, en ms (el registro muestrea en cada cuadro). */
const REFRESCO_PANEL_MS = 250;

/** El panel y el CSV bajan junto con la física (sin ella no hay corrida que mostrar), no en la carga inicial. Mientras, el registro ya muestrea. */
const trozoPanel = crearTrozo('las gráficas', () => import('../perezoso/telemetria'), true);

/** Lo que el bucle llama en cada cuadro de dibujo, con `performance.now()`. */
export type CuadroTelemetria = (ahoraMs: number) => void;

/** El borde de abajo, en px, de lo que la prueba pone arriba (barra, HUD, banda de avisos de F12). */
function bajoDelHud(): number {
  let abajo = 0;
  for (const e of document.querySelectorAll<HTMLElement>('.bl-barra, .bl-hud, .bl-aviso12')) {
    if (e.hidden || e.closest('[hidden]')) continue;
    const r = e.getBoundingClientRect();
    if (r.height > 0) abajo = Math.max(abajo, r.bottom);
  }
  return abajo;
}

/** Lo que el panel abierto no debe tapar en la prueba: joystick, freno y botón de sonido. */
function obstaculos(): Rect[] {
  const r: Rect[] = [];
  for (const e of document.querySelectorAll<HTMLElement>('.bl-joystick, .bl-boton--freno, [data-prueba="freno"], .bl-sonido')) {
    if (e.hidden || e.closest('[hidden]')) continue;
    const b = e.getBoundingClientRect();
    if (b.width > 0 && b.height > 0) r.push({ izquierda: b.left, arriba: b.top, derecha: b.right, abajo: b.bottom });
  }
  return r;
}

/** Descarga un texto como archivo (sin red: un `Blob` y un enlace con `download`). */
function descargar(texto: string, nombre: string): void {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Registra la telemetría: sin DOM (Node) solo muestrea. `registro` permite pasar uno propio (pruebas). */
export function registrarTelemetria(ctx: Contexto, registro = new RegistroTelemetria()): CuadroTelemetria {
  if (typeof document === 'undefined') return () => registro.cuadro((ctx.prueba as FuenteTelemetria | null) ?? null);
  let panel: PanelTelemetria | null = null;
  let pidiendo = false;
  // Su lugar en la página, para que quede en el mismo orden aunque llegue después.
  const sitio = document.createComment('telemetria');
  document.body.append(sitio);
  let reserva: Reserva | null = null;
  const ya = document.querySelector<HTMLElement>('[data-zona-libre]')?.dataset.zonaLibre?.split(',').map(Number);
  if (ya && ya.length === 4 && ya.every(Number.isFinite)) reserva = { arriba: ya[0]!, abajo: ya[1]!, izquierda: ya[2]!, derecha: ya[3]! };
  document.addEventListener(EVENTO_ZONA_LIBRE, (e) => {
    reserva = (e as CustomEvent<Reserva>).detail;
  });
  let corridas = registro.corridas;
  let ultimoRefresco = -Infinity;
  return (ahoraMs) => {
    const prueba = (ctx.prueba as FuenteTelemetria | null) ?? null;
    registro.cuadro(prueba);
    if (registro.corridas !== corridas) {
      corridas = registro.corridas;
      panel?.corridaNueva();
    }
    if (ahoraMs - ultimoRefresco < REFRESCO_PANEL_MS) return;
    ultimoRefresco = ahoraMs;
    // En la prueba, siempre; en el taller, si quedó una corrida para verla o exportarla; nunca en los modos Vía y Escenario (tienen sus propios paneles).
    const enPrueba = !!prueba;
    const visible = !ctx.modoViaAbierto() && !ctx.modoEscenario?.abierto && (enPrueba || registro.bufer.largo > 0);
    const m = trozoPanel.siEsta();
    if (!m) {
      if (visible && !pidiendo) {
        pidiendo = true;
        trozoPanel.cargar().catch(() => undefined).finally(() => (pidiendo = false));
      }
      return;
    }
    if (!panel) {
      if (!visible) return;
      panel = new m.PanelTelemetria({ bufer: registro.bufer, exportar: () => descargar(m.csvDeCorrida(registro.bufer, { bom: true }), m.nombreCsv(new Date())) });
      sitio.replaceWith(panel.caja);
    }
    panel.mostrar(visible, enPrueba);
    if (!visible) return;
    const lugar = m.lugarTelemetria(reserva ?? { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 }, enPrueba, enPrueba ? bajoDelHud() : 0);
    // En la prueba el panel se abre hacia abajo: que no tape los controles ni el sonido. En el taller se abre hacia arriba, sobre la zona libre.
    const limites =
      enPrueba && panel.estaAbierto
        ? m.limitesPanel({ izquierda: lugar.izquierda ?? 0, arriba: (lugar.arriba ?? 0) + 48 }, obstaculos(), { ancho: innerWidth, alto: innerHeight })
        : undefined;
    panel.colocar(lugar, limites);
    panel.refrescar(false, registro.version);
  };
}
