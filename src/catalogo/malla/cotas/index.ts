// Nodo `cotas-dibujo` (D-200, F23): medidas y relaciones de un dibujo en una cara, sin pantalla. Un dibujo guardado ya cumple sus cotas: quien rehace la malla lee
// las formas y no necesita esto.
export { estadoDeDibujo, type EstadoDibujo } from './estado';
export { cotasDe, llevaValor, problemaDeCota } from './ecuaciones';
export { CASI, proponer, type Propuesta } from './proponer';
export {
  acomodar,
  cambiarMedida,
  jalar,
  medidaDe,
  ponerCota,
  quitarCota,
  MARGEN_SALTO_MM,
  SALTO_POR_DEDO,
  TOLERANCIA_COTA_MM,
  type ClaseFalla,
  type CotaPuesta,
  type DibujoJalado,
  type DibujoResuelto,
  type FallaCota,
  type Jalon,
} from './resolver';
export { partesDe, type CaraConContorno, type Dibujo } from './sistema';
export type { DibujoConCotas } from './tipos';
