// Arranque de Blocky y registro de sistemas: un punto por nodo del mapa.
// El enganche de cada nodo vive en `src/arranque/<nodo>.ts` (BL-INF-PARTIR); aquí solo se llaman, en el orden de siempre (el orden importa: cada uno
// lee lo que dejaron los anteriores en el contexto). Si un nodo nuevo necesita engancharse, se suma su archivo y su línea, y se pide en la entrega.
import { registrarPrimerosPasos } from './primeros-pasos';
import { crearContexto, precargarFisicaAlQuedarLibre } from './arranque/contexto';
import { registrarInterfaz } from './arranque/interfaz';
import { registrarTaller } from './arranque/taller';
import { registrarEnsambles } from './arranque/ensambles';
import { registrarBanco } from './arranque/banco';
import { registrarCamara } from './arranque/camara';
import { registrarCapas } from './arranque/capas';
import { registrarBarra } from './arranque/barra';
import { registrarEspejoTecnico } from './arranque/espejo-tecnico';
import { registrarSeleccionAmplia } from './arranque/seleccion-amplia';
import { registrarEncaje } from './arranque/encaje';
import { registrarGizmo } from './arranque/gizmo';
import { precargarProntos, precargarTrozos, usarPlaca } from './perezoso/cargador';
import { registrarModelar } from './perezoso/modelar-enganche';
import { crearPlacaCarga } from './perezoso/placa';
import { registrarMesa } from './arranque/mesa';
import { registrarMedidas } from './arranque/medidas';
import { registrarGuiaMotor } from './arranque/guia-motor';
import { registrarKit } from './arranque/kit';
import { registrarSeparar } from './arranque/separar';
import { registrarPaleta } from './arranque/paleta';
import { registrarInstrucciones } from './arranque/instrucciones';
import { registrarTransmision } from './arranque/transmision';
import { registrarMotorPropio } from './arranque/motor-propio';
import { registrarVer } from './arranque/ver';
import { registrarAspecto } from './arranque/aspecto';
import { registrarArbol } from './arranque/arbol';
import { registrarRelacionar } from './arranque/relacionar';
import { registrarMoverMecanismo } from './arranque/mover-mecanismo';
import { registrarExplotar } from './arranque/explotar';
import { registrarMedir } from './arranque/medir';
import { pideMundo, registrarVia, traerMundo } from './arranque/via';
import { registrarConvoy } from './arranque/convoy';
import { registrarEscenario } from './arranque/escenario';
import { ejemploPedido, registrarEjemplos, trozoEjemplos } from './perezoso/ejemplos-enganche';
import { registrarPrueba } from './arranque/prueba';
import { registrarRepeticion } from './arranque/repeticion';
import { registrarPlanos } from './arranque/planos';
import { registrarBucle } from './arranque/bucle-juego';
import { registrarDepuracion } from './arranque/depuracion';
import { registrarDesafios } from './arranque/desafios';
import { instalarEnConsola } from './estabilidad/registro';

/**
 * Pedido de BL-MJ-7: la captura de fallos escucha desde la primera línea, antes de `registrarDepuracion`. Lo que falla mientras arranca (un error o
 * una promesa rechazada sin atrapar) se guarda y, cuando `registrarDepuracion` ya instaló la captura de siempre y su placa, se le vuelve a entregar:
 * así sale la placa «Algo falló» con el vehículo guardado antes. Si el arranque entero falla, el cartel «Blocky no pudo arrancar» lo cuenta.
 */
function capturaTemprana() {
  instalarEnConsola();
  const pendientes: Event[] = [];
  const guardar = (e: Event): void => void pendientes.push(e);
  window.addEventListener('error', guardar);
  window.addEventListener('unhandledrejection', guardar);
  const soltar = (): void => {
    window.removeEventListener('error', guardar);
    window.removeEventListener('unhandledrejection', guardar);
  };
  return {
    pendientes,
    /** Deja de guardar y entrega cada fallo pendiente a la captura de `registrarDepuracion` (una copia del evento: el navegador no deja despachar el mismo). */
    entregar(): void {
      soltar();
      for (const e of pendientes.splice(0)) {
        if (e instanceof ErrorEvent) window.dispatchEvent(new ErrorEvent('error', { message: e.message, error: e.error, filename: e.filename, lineno: e.lineno, colno: e.colno }));
        else if (typeof PromiseRejectionEvent !== 'undefined' && e instanceof PromiseRejectionEvent) window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise: e.promise, reason: e.reason }));
      }
    },
    soltar,
  };
}
const temprana = capturaTemprana();

async function arrancar(): Promise<void> {
  // — catalogo-piezas, modelo-vehiculo, simulacion-fisica, mundo-pruebas, render-escena, entrada-controles, presupuesto-rendimiento, guardado-planos —
  const ctx = await crearContexto();
  // F20 (BL-T20-PESO): lo que no hace falta para ver el taller llega al usarlo (`src/perezoso/cargador.ts`). Si la dirección ya lo pide, se trae antes de armarlo.
  await Promise.allSettled([pideMundo(location.search) && traerMundo(), ejemploPedido(location.search) !== null && trozoEjemplos.cargar()]);

  // — interfaz-informacion —
  registrarInterfaz(ctx);
  // — editor-construccion —
  registrarTaller(ctx);
  // — ensambles — (F6, D-48) y «Mis piezas» (F10, D-94)
  registrarEnsambles(ctx);
  // — banco (F6) y cámara del taller (BL-VR-4) —
  registrarBanco(ctx);
  registrarCamara(ctx);
  // — vistas-analisis — (F7)
  registrarCapas(ctx);
  // — F9: barra contextual y gizmo; F10: espejo, modo técnico y selección amplia —
  registrarBarra(ctx);
  registrarEspejoTecnico(ctx);
  registrarSeleccionAmplia(ctx);
  // — encaje-conectores — (F16): tras la selección amplia, para leer las acciones de cada cuadro antes o después de ella
  registrarEncaje(ctx);
  registrarGizmo(ctx);
  // — dibujo-caras — (F16): tras el gizmo, cuyos gestos usa el asa de hondo
  const registrarPasos = registrarModelar(ctx);
  // — mesa-detalle, piezas-chicas y guia-motor — (F17): la mesa primero, porque las otras dos leen si está abierta; la guía al final, porque usa las dos
  registrarMesa(ctx);
  registrarMedidas(ctx);
  registrarGuiaMotor(ctx);
  // — kit-etapas, separar-piezas y paleta-piezas — (F18): el kit tras la guía del motor, que calla con uno abierto; las instrucciones al final, porque abren el kit para probarlo
  registrarKit(ctx);
  registrarSeparar(ctx);
  registrarPaleta(ctx);
  registrarInstrucciones(ctx);
  // — transmision-armada — (F19): tras el encaje, la mesa y el kit, que ya leen lo elegido
  registrarTransmision(ctx);
  // — motor-propio — (F24): tras la transmisión, que dice lo que le falta a su camino
  registrarMotorPropio(ctx);
  // — vista-piezas, materiales-estudio y arbol-piezas — (F20): ver primero, porque el ojo del árbol lo usa
  registrarVer(ctx);
  registrarAspecto(ctx);
  registrarArbol(ctx);
  // — relaciones-posicion, mover-mecanismo, vista-explotada y medir-revisar — (F22)
  registrarRelacionar(ctx);
  registrarMoverMecanismo(ctx);
  registrarExplotar(ctx);
  registrarMedir(ctx);
  // — pasos-pieza — (F23)
  registrarPasos();
  // — rieles — (F8): modo «Vía» y convoy
  const via = registrarVia(ctx);
  registrarConvoy(ctx);
  // — escenario-armado — (F12, solo con `?f12`): la pestaña Objetos de «Mundo» y la banda de avisos de la prueba
  registrarEscenario(ctx);
  // `?ejemplo=…` en la dirección
  registrarEjemplos(ctx);

  // — primeros-pasos — (BL-MJ-4) y — desafios — (BL-MJ-8): desafíos suma su entrada al menú «Más» de primeros pasos, por eso va después.
  registrarPrimerosPasos(ctx);
  const desafios = registrarDesafios(ctx);

  // — estilo-visual —: los tokens están en src/estilo/tokens.css (provisionales, TODO(spec)).

  // — manejo-vehiculo — y — guardado-planos —
  registrarPrueba(ctx);
  registrarPlanos(ctx);
  // — repeticion-prueba — (F15): los últimos 10 s de la prueba
  registrarRepeticion(ctx);

  // F20: «Cargando…» y «Reintentar» de lo que llega al usarlo; recargar guarda antes lo pendiente.
  usarPlaca(crearPlacaCarga(ctx.raiz, () => void ctx.autoguardado.ya().finally(() => location.reload())));

  // — bucle —
  registrarBucle(ctx);

  // Gancho para las pruebas automáticas y la depuración (sin efecto en el juego).
  registrarDepuracion(ctx, via);
  // BL-MJ-8: los desafíos, para las pruebas de punta a punta.
  Object.assign((window as unknown as { __blocky: object }).__blocky, { desafios });
  // Pedido de BL-MJ-7: lo que falló antes de aquí, a la placa «Algo falló».
  temprana.entregar();
  // — simulacion-fisica — (D-124, BL-T14-CARGA): con el taller ya a la vista, la física se precarga en el primer momento libre.
  // F20: a la vez, capas, medir y los kits (unos 40 kB: se abren con una tecla); después, uno a uno, lo demás que llega al usarlo, para que al tocarlo ya esté.
  precargarProntos();
  void precargarFisicaAlQuedarLibre().then(precargarTrozos);
}

arrancar().catch((e) => {
  console.error(e);
  temprana.soltar();
  const antes = temprana.pendientes.length;
  const div = document.createElement('div');
  div.className = 'bl-error';
  div.textContent = `Blocky no pudo arrancar: ${e instanceof Error ? e.message : String(e)}${antes > 0 ? ` (y ${antes} ${antes === 1 ? 'fallo' : 'fallos'} antes, en la consola)` : ''}`;
  document.body.appendChild(div);
});
