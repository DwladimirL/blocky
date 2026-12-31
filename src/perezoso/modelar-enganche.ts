// Lo que queda al arrancar de «Dibujar» (F16) y de los pasos de la pieza (F23), que llegan con el trozo de Modelar (F20, BL-T20-PESO): su sitio, sus turnos, su tecla
// y la sección «Pasos» diciendo que carga. El trozo se pide al elegir la primera pieza, o al tocar algo de Modelar.
import type { Contexto } from '../arranque/contexto';
import type { SeccionInspector } from '../contratos/inspector';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { EVENTO_OPERAR } from '../ui/modelar/puente-operar';
import { abrirTrozo } from './cargador';
import { guardarLugar, guardarTurnos } from './lugar';
import { alLlegarModelar, modelarSiEsta, trozoModelar } from './modelar-trozo';
import '../ui/modelar/modelar.css';
import '../ui/modelar/operar.css';
import '../ui/modelar/dibujar.css';
import '../ui/modelar/pasos.css';
import '../ui/modelar/medidas.css';

/** «Dibujar», en su turno del arranque. Devuelve cómo poner los pasos en el suyo, que va después de los modos de F22. */
export function registrarModelar(ctx: Contexto): () => void {
  const { raiz, entrada, taller, secciones } = ctx;
  const sitioDibujo = guardarLugar(raiz);
  const sitioHojas = guardarLugar(raiz.querySelector<HTMLElement>('.bl-hojas') ?? raiz);
  const turnosDibujo = guardarTurnos(ctx);
  entrada.fijarConsultaDibujar(() => taller.dibujar.hayPieza);
  entrada.fijarConsultaDibujoAbierto(() => taller.dibujar.abierta);
  mostrarEnAyuda('dibujar');

  return () => {
    const sitioPasos = guardarLugar(raiz);
    const turnosPasos = guardarTurnos(ctx);
    let fallo = false;
    const traer = (): void => {
      if (modelarSiEsta()) return;
      fallo = false;
      trozoModelar.cargar().catch(() => {
        fallo = true;
        secciones.avisar();
      });
    };
    const hayPieza = () => !ctx.prueba && !ctx.modoViaAbierto() && 'pieza' in taller.sel.seleccion;
    // La sección de verdad la reemplaza al llegar (mismo id).
    secciones.registrar({
      id: 'pasos',
      titulo: 'Pasos',
      get abierta() {
        return fallo;
      },
      estado: () => (hayPieza() ? { tipo: 'lista', resumen: fallo ? 'Sin cargar' : 'Cargando…' } : { tipo: 'no-va' }),
      pintar(cuerpo) {
        if (!fallo) return void (cuerpo.textContent = 'Cargando los pasos de la pieza…');
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'bl-boton';
        boton.dataset.prueba = 'pasos-reintentar';
        boton.textContent = 'Reintentar';
        boton.addEventListener('click', () => abrirTrozo(trozoModelar, () => {}));
        cuerpo.append('No se pudieron cargar los pasos: revisa la conexión. ', boton);
      },
    } satisfies SeccionInspector);
    taller.sel.escuchar(() => {
      if (taller.sel.seleccion.tipo !== 'nada') traer();
    });
    // «Vaciar» de la hoja de Forma avisa por el documento, y el que lo atiende nace con el trozo.
    document.addEventListener(EVENTO_OPERAR, (e) => {
      if (!modelarSiEsta()) abrirTrozo(trozoModelar, () => document.dispatchEvent(new CustomEvent(EVENTO_OPERAR, { detail: (e as CustomEvent).detail })));
    });
    alLlegarModelar((m) => {
      sitioDibujo(() => sitioHojas(() => turnosDibujo((ctx) => m.registrarDibujo(ctx))));
      sitioPasos(() => turnosPasos((ctx) => m.registrarPasos(ctx)));
      taller.refrescar();
      ctx.pintarSeleccion();
    });
  };
}
