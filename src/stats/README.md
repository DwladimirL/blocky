Carpeta del nodo `calculo-stats` de MAPA.md.

`motor.ts` calcula las siete cifras del motor de cilindros (cilindrada, par, potencia, giro, consumo, combustible restante y autonomía); son claves de `CLAVES_STAT` (D-33) y salen «—» con su motivo si no hay motor de cilindros ni tanque cableado.

`tren.ts` calcula la hoja del tren motriz: el par en las ruedas motrices (`parRueda`) y el tiempo de 0 a 30 km/h (`aceleracion`), con las mismas fórmulas que la física. Son claves de `CLAVES_STAT` (D-34) y salen «—» con su motivo si no hay motor de cilindros.
