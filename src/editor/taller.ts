// Nodo `editor-construccion`: el taller. Coloca, quita, cablea y deshace sobre el grafo de `modelo-vehiculo`,
// con la pieza candidata bajo el cursor o el dedo. En táctil, un toque corto no se confunde con girar la cámara.
//
// Fachada (BL-INF-PARTIR): el código vive en `src/editor/taller/`, un archivo por responsabilidad, encadenados como clases
// (base → seleccion → colocar → camara-grupo → modelar-conectar → ajustar → esculpir → ensambles). Aquí se cierra la cadena con
// `Taller` y se exporta lo mismo que antes: quien importa `src/editor/taller` no cambia.
import { TallerEnsambles } from './taller/ensambles';

export { ID_PIEZA_BOCETO, eleccionTrasColocar, herramientaViejaDe, lugarDeNormal } from './taller/tipos';
export type { OyentesTaller, PiezaEnMano, VistaPrevia } from './taller/tipos';

export class Taller extends TallerEnsambles {}
