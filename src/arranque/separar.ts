// Arranque · F18 (nodo `separar-piezas`, D-164, D-165): engancha separar lo elegido jalándolo o con «Separar» (Mayús + U), y las piezas sueltas: su línea en el panel, «Verlas» y
// el aviso antes de probar. El taller separa y une (`src/editor/taller/separar.ts`); la pantalla es `src/ui/sueltas.ts`.
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { sueltasDe } from '../editor/sueltas';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { PantallaSueltas } from '../ui/sueltas';
import type { Contexto } from './contexto';

/** Lo que separar comparte con los demás archivos de enganche (`ctx.separar`). */
export interface SepararEnJuego {
  /** ¿Se está jalando algo ahora? La cámara no gira mientras tanto. */
  readonly jalando: boolean;
}

export function registrarSeparar(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto();
  const pantalla = new PantallaSueltas(raiz, {
    verlas: () => {
      pantalla.avisarAlProbar(null);
      if (avisadasDesdeLaMesa) taller.cerrarMesa({ callado: true });
      avisadasDesdeLaMesa = false;
      taller.verSueltas();
      ctx.lienzo.focus({ preventScroll: true });
    },
    probarIgual: () => ctx.entrarPrueba(),
  });
  taller.ponerPantallaSeparar({
    alSeparar: (v) => pantalla.mostrar(v),
    alCancelar: () => pantalla.avisar('cancelada', 'Volvió a su sitio'),
    alSoltar: ({ unida, texto, apagadas }) => {
      pantalla.avisar(unida ? 'unida' : 'suelta', texto);
      // F22 (`MoverYExplotar.md`, MV5).
      if (apagadas) ui.aviso(apagadas === 1 ? 'Su relación quedó apagada, no borrada. Deshacer la devuelve a su sitio.' : `Sus ${apagadas} relaciones quedaron apagadas, no borradas. Deshacer la devuelve a su sitio.`);
    },
  });

  entrada.fijarConsultaF18('separar', () => enTaller() && !taller.jalando && taller.sel.seleccion.tipo !== 'nada');
  entrada.oirBoton('separar', () => {
    const r = taller.separar();
    if (!r.ok) ui.aviso(r.motivo);
  });
  mostrarEnAyuda('separar');

  // La placa de lo elegido dice también qué pasa al jalarlo, o cuál de las sueltas es.
  const mostrarSeleccion = ui.mostrarSeleccion.bind(ui);
  ui.mostrarSeleccion = (datos) => {
    const e = datos && taller.grupoElegido();
    pantalla.ponerRecorrido(e && taller.recorriendoSueltas ? e.de : null);
    const nota = !e ? taller.notaDeElegida : taller.recorriendoSueltas ? `Suelta ${e.indice + 1} de ${e.de}` : 'suelta: no cuenta para el carro';
    mostrarSeleccion(datos && nota ? { ...datos, detalle: `${datos.detalle} · ${nota}` } : datos);
  };
  ctx.pintarSeleccion();

  // — El aviso antes de probar: solo si lo pide quien arma (el botón o la P), y una vez mientras lo suelto sea lo mismo. El banco, los desafíos y la vía entran sin él. —
  let pidioProbar = false;
  let avisadas = '';
  let avisadasDesdeLaMesa = false;
  const pedir = () => {
    pidioProbar = true;
    // Los que oyen el mismo toque o la misma tecla ya pasaron cuando corre la microtarea siguiente.
    setTimeout(() => (pidioProbar = false));
  };
  entrada.oirBoton('probar', pedir);
  raiz.addEventListener('click', (e) => e.target instanceof Element && e.target.closest('[data-accion="probar"]') && pedir(), true);
  // Tras `registrarPrueba`, que pone `ctx.entrarPrueba` después de esto.
  queueMicrotask(() => {
    const entrar = ctx.entrarPrueba;
    ctx.entrarPrueba = () => {
      const s = pidioProbar && !ctx.prueba ? sueltasDe(modelo.vista as GrafoVehiculo, def) : null;
      pidioProbar = false;
      const cuales = s?.uids.join() ?? '';
      if (s && cuales && cuales !== avisadas) {
        avisadas = cuales;
        avisadasDesdeLaMesa = taller.mesaAbierta !== null;
        return pantalla.avisarAlProbar(s);
      }
      pantalla.avisarAlProbar(null);
      entrar();
    };
  });
  modelo.alCambiar(() => {
    if (!avisadas || sueltasDe(modelo.vista as GrafoVehiculo, def).uids.join() === avisadas) return;
    avisadas = '';
    if (pantalla.avisando) pantalla.avisarAlProbar(null);
  });

  // La línea del panel y la flecha, en cada cuadro: los paneles se redibujan enteros y la cámara se mueve.
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    if (ctx.prueba) return;
    pantalla.ponerLinea(taller.sueltasALaVista(), taller.mesaAbierta !== null);
    const donde = enTaller() ? taller.dondeJalar : null;
    if (!donde) return pantalla.ponerFlecha(null);
    const p = escena.aPantalla(donde);
    const g = escena.gizmoDibujado;
    pantalla.ponerFlecha(g ? { x: p.x, y: Math.min(p.y, g.centro.y - g.radioPx) } : p);
  };
  requestAnimationFrame(cuadro);

  ctx.separar = {
    get jalando() {
      return taller.jalando;
    },
  };
}
