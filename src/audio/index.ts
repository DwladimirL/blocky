// Audio (BL-MJ-3): sonido sintetizado del juego. Ver `sonido.ts` (contexto y preferencia), `voces.ts` (síntesis) y `curvas.ts` (cifras puras).
export * from './curvas';
export { MotorSonoro, VozViento, VozCinta, golpe, clic, bufferRuido } from './voces';
export { Sonido, entornoNavegador, type EntornoSonido } from './sonido';
export { SeguidorSonido, ENTRE_GOLPES_S, type CuadroSonido, type VocesSonido } from './seguidor';
