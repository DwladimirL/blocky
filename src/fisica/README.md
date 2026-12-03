Carpeta del nodo `simulacion-fisica` de MAPA.md.

`tren-motriz.ts` reparte el par de los motores de cilindros a las ruedas por la transmisión (D-30, mixto: sin piezas de transmisión reparte por cable), con la capacidad de cada pieza del camino (D-31: limita, no rompe) y el combustible por paso (D-32); sus avisos salen en `Telemetria.limites`, `sinCombustible` y `sinCamino`.
