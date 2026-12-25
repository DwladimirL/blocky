// Nodo `ensambles` (D-48, F6): guardar varias piezas como ensamble, la biblioteca aparte de los planos y montar una copia en otra creación.
export { guardarEnsamble, puntosMontajePropuestos, cifrasDeEnsamble, masaDePiezasKg, subgrafoEnOrigen, subgrafoDe, conPuntosMontaje, configsDeMotores, esSalidaDeGiro, indicePunto, nuevoIdEnsamble, guardarComoPieza, nombrePropuestoPieza, nombreSinRepetir, NOMBRE_PIEZA_PROPUESTO } from './guardar';
export { montarEnsamble, MONTAR_ENSAMBLE, calcularMontaje, montarEnVacio, calcularMontajeEnSuperficie, GLIFO_MONTAJE, NOMBRE_MONTAJE, type CalculoMontaje } from './montar';
export { logicaDeEnsamble, sumarLogica, piezaDeBloque } from './logica';
export { AlmacenEnsambles, BASE_ENSAMBLES, fichaDe, textoArchivoEnsamble, nombreArchivoEnsamble, exportarArchivoEnsamble, type FichaEnsamble } from './almacen';
