// Arranque de Blocky y registro de sistemas: un punto por nodo del mapa.
// El enganche de cada nodo vive en `src/arranque/<nodo>.ts` (BL-INF-PARTIR); aquí solo se llaman, en el orden de siempre (el orden importa: cada uno
// lee lo que dejaron los anteriores en el contexto). Si un nodo nuevo necesita engancharse, se suma su archivo y su línea, y se pide en la entrega.
import { registrarDesafios } from './desafios';
import { registrarPrimerosPasos } from './primeros-pasos';
import { crearContexto } from './arranque/contexto';
import { registrarInterfaz } from './arranque/interfaz';
import { registrarTaller } from './arranque/taller';
import { registrarEnsambles } from './arranque/ensambles';
import { registrarBanco } from './arranque/banco';
import { registrarCamara } from './arranque/camara';
import { registrarCapas } from './arranque/capas';
import { registrarBarra } from './arranque/barra';
import { registrarEspejoTecnico } from './arranque/espejo-tecnico';
import { registrarSeleccionAmplia } from './arranque/seleccion-amplia';
import { registrarGizmo } from './arranque/gizmo';
import { registrarVia } from './arranque/via';
import { registrarConvoy } from './arranque/convoy';
import { registrarEscenario } from './arranque/escenario';
import { registrarToquePrueba } from './arranque/toque-prueba';
import { registrarEjemplos } from './arranque/ejemplos';
import { registrarPrueba } from './arranque/prueba';
import { registrarPlanos } from './arranque/planos';
import { registrarBucle } from './arranque/bucle-juego';
import { registrarDepuracion } from './arranque/depuracion';

async function arrancar(): Promise<void> {
  // — catalogo-piezas, modelo-vehiculo, simulacion-fisica, mundo-pruebas, render-escena, entrada-controles, presupuesto-rendimiento, guardado-planos —
  const ctx = await crearContexto();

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
  registrarGizmo(ctx);
  // — rieles — (F8): modo «Vía» y convoy
  const via = registrarVia(ctx);
  registrarConvoy(ctx);
  // — escenario-armado — (F12, solo con `?f12`): la pestaña Objetos de «Mundo» y la banda de avisos de la prueba
  registrarEscenario(ctx);
  registrarToquePrueba(ctx);
  // `?ejemplo=…` en la dirección
  registrarEjemplos(ctx);

  // — desafios — y — primeros-pasos —: huecos reservados para sus bloques.
  registrarDesafios();
  registrarPrimerosPasos(ctx);

  // — estilo-visual —: los tokens están en src/estilo/tokens.css (provisionales, TODO(spec)).

  // — manejo-vehiculo — y — guardado-planos —
  registrarPrueba(ctx);
  registrarPlanos(ctx);

  // — bucle —
  registrarBucle(ctx);

  // Gancho para las pruebas automáticas y la depuración (sin efecto en el juego).
  registrarDepuracion(ctx, via);
}

arrancar().catch((e) => {
  console.error(e);
  const div = document.createElement('div');
  div.className = 'bl-error';
  div.textContent = `Blocky no pudo arrancar: ${e instanceof Error ? e.message : String(e)}`;
  document.body.appendChild(div);
});
