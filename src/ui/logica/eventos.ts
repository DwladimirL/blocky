// Nodo `interfaz-informacion` (F14, D-127): lo que el arranque y la barra necesitan del editor de lógica sin cargarlo. El editor y su monitor van en su
// propio trozo (`cargar-logica.ts`); este archivo es liviano y no importa nada.

/** El evento del documento con que la barra pide abrir o cerrar el editor (el botón «Lógica» vive en `Interfaz`). */
export const EVENTO_LOGICA_ALTERNAR = 'bl:logica-alternar';
/** El evento con que el editor avisa que se abrió o cerró y si alguna regla no corre (`detail`: `{ abierto, conProblemas }`): lo oye `Interfaz` para marcar su botón. */
export const EVENTO_LOGICA_ESTADO = 'bl:logica-estado';
export interface DetalleLogicaEstado {
  abierto: boolean;
  conProblemas: boolean;
}
