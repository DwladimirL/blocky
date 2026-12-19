# clima (F13, D-115, D-120, D-123)

- `factores.ts`: `TABLA_FACTORES_CLIMA` (lluvia y nieve a intensidad 1, cada cifra con su fuente), `factorDelClima(estado)` → `FactorClima` del contrato, `multiplicadoresClima(estado)` → `{ agarre, friccion }` para la física.
- `frenada.ts`: frenada ideal μ·g (fórmula y a paso fijo) para la medida de D-118.
- Dibujo: partículas en `src/render/clima.ts` (`ParticulasClima`), superficie del agua en `src/render/agua.ts` (`AguaDibujo`). La altura de las olas es `alturaOla` de `src/contratos/clima.ts`, la misma que usa la física.
- Enganche (BL-T13-CIERRE-A): multiplicar el μ de `ruedas.ts` por `agarre` y la fricción de `contacto.ts` por `friccion`; poner `ParticulasClima.grupo` y un `AguaDibujo` por elemento `agua` en la escena; pasar a `actualizar` el mismo tiempo de la prueba que recibe la física.
