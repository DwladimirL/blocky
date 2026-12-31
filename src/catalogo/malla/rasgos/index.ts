// Nodo `rasgos-pieza` (D-142, D-143): los dibujos de una cara, de la receta a la malla. El contrato está en `src/contratos/rasgos.ts`; la pantalla, en
// `src/editor/dibujo/`.
export { caraTocada, carasPlanas, type CaraDePieza, type ResultadoCara } from './cara';
export { areaDeContorno, contornosDeForma, contornosDeRasgo, medidasDeForma, puntoDeCara, puntoEnCara } from './formas';
export { ALISADO_POR_DEFECTO, alisarTrazo, contornoDeTrazo, lineaDeTrazo, simplificarTrazo, type ResultadoTrazo } from './trazo';
export { correDelMolde, enElMolde, mallaDelMolde, moldeDeHondo, type MoldeHondo } from './jalar';
export {
  aplicarRasgos,
  borrarRasgo,
  cambiaElChoque,
  cambiarRasgo,
  contornosEnPieza,
  encimaDe,
  formaDePartida,
  hondoMaximo,
  idLibre,
  rasgoEnPunto,
  rasgosVigentes,
  rehacerRasgos,
  type CambioRasgo,
  type FallaRasgos,
  type ResultadoAplicar,
  type ResultadoRasgos,
} from './rehacer';
