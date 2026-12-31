# La escena, por capas

`src/render/escena.ts` es la fachada: exporta `Escena` y lo que otros leen. La clase es una cadena, un archivo por responsabilidad: `base` → `camara-taller` → `asas` → `calidad` → `piezas` → `mundo` → `marcas` → `mano` → `taller` → `vistas` → `motores` → `manejo` → `repeticion`.

- Los campos con valor inicial van solo en `base.ts`; un método que una capa anterior llama se declara `abstract` ahí.
- `materiales.ts`: el único sitio que decide el material de una pieza (`materialDePieza`) y de sus bordes (`materialDeBorde`). Lo del taller se cambia en `donde: 'taller'`; `'prueba'` es el mundo. El motor por dentro y los botones del taller tienen los suyos.
- `vista-tipos.ts` y `vistas.ts`: las dos entradas de lo que solo se ve, sin tocar el grafo.
  - Los tipos salen de `src/contratos/vista-piezas.ts`.
  - `tomarPosesTaller({ id, alCerrar })` da el control de las poses pasajeras (`poner`, `soltar`); en la prueba, o sin vehículo, da `null`. Solo hay un dueño: quien las toma se las quita al de antes. Editar el vehículo o probarlo las cierra y avisa con el motivo.
  - `registrarCapaVista(capa)` pone el modo de cada pieza (`ModoVista`), si van sin bordes y el plano de corte; `refrescarVista()` tras cambiar algo. El toque sigue lo que se ve. Con `null`, el dibujo queda como si no existiera.
  - La foto de un plano (`miniatura`) ignora las dos.
- El lienzo tiene búfer de plantilla, para tapas de corte.

Se comprueba con `tests/unit/escena-f20/` y `node tests/e2e/escena-f20.cjs` (con `--guardar <carpeta>` y `--comparar <carpeta>` coteja las fotos de dos construcciones, píxel por píxel).
