# `src/logica/` · lógica programable (F5)

Dos partes, cada una en su carpeta y con su sesión:

- `interprete/` — el intérprete: corre el grafo de bloques de `LogicaVehiculo` (`src/contratos/logica.ts`) en cada paso de física de una prueba. BL-T5-LOGICA.
- `lenguaje/` — el texto ↔ bloques (`lenguaje-dsl`). BL-T5-LENGUAJE.

## El intérprete

`InterpreteLogica(logica, grafo, def)` lo crea `SesionPrueba` (`src/manejo/prueba.ts`) con la copia del grafo que se prueba (D-11). Tres llamadas:

| Llamada | Cuándo | Qué hace |
|---|---|---|
| `fijarAcciones(acciones)` | una vez por cuadro de entrada | lee `grupo1`…`grupo9` y `modoSiguiente` (ya traducidos por `entrada-controles`; nunca una tecla); los flancos pasan una sola vez |
| `avanzar(telemetria, directas, dt)` | una vez por paso de física | evalúa los bloques y devuelve `{ ordenes, estado }`: las órdenes finales y el `EstadoLogica` para el monitor |
| `reiniciar()` | al reiniciar la prueba | primer modo, teclas alternadas apagadas, temporizadores y rampas en cero |

No ejecuta texto como código (D-38) y no conoce ningún objeto concreto: una salida manda una orden o un actuador a una pieza por su `uid`.

### Reglas que fijó el intérprete (además de los comentarios de `src/contratos/logica.ts`)

- **Solo corren las salidas sanas**: `salidasEjecutables(logica, validarLogica(...))`. El resto se lista en `salidasSinCorrer`.
- **Sin dato no se enciende**: un sensor sin dato (`rpm` sin motor, `energia` sin batería ni tanque, un actuador que no está en la física) vale «sin dato»; `comparar`, `umbral`, `no`, `elegir`… que dependen de él también, y una salida solo manda con `cuándo` encendido (sí). `y` es «no» si alguna entrada es «no» aunque otra no tenga dato; `o` es «sí» si alguna es «sí». Nunca se lee como 0.
- **Quién manda**: la última salida activa de la lista sobre la misma (pieza, orden) manda; si una acción directa pide lo mismo (misma pieza y misma orden), la directa no sale. Apagada la salida, vuelve la directa. `EstadoLogica.mandos` dice a quién le ganó (`'directa'` solo cuando el jugador sí estaba pidiendo algo distinto).
- **Tope**: con más de `TOPE_BLOQUES_POR_PASO` bloques el paso se corta. Salen las órdenes de las salidas que ya se calcularon enteras (las primeras de la lista) y ninguna de las demás; `cortada: true`.
- **`cambiar-modo` y `modoSiguiente`** valen desde el paso siguiente: nunca cambia el modo a mitad de un paso.
- **`llego` espera de verdad**: la telemetría llega con un paso de retraso, así que si en este paso la lógica (o el jugador) cambia el objetivo de un actuador, su `llego` cuenta como «no» y el paso se evalúa otra vez (hasta 3 pasadas; los bloques con memoria avanzan una sola vez). Además `llego` tiene histéresis: sigue encendido mientras el actuador esté a menos del doble de la tolerancia de la física, para que un servo que vibra un poco no haga parpadear a la regla que lo espera.
- **Orden de una pieza invertida**: `mandar-pieza` respeta `AsignacionControl.invertir` de esa pieza y esa acción, como el eje del jugador.

### Sensores nuevos de la telemetría

- `Telemetria.rpmMotor` (`src/fisica/simulacion.ts`): rpm del motor que más gira, estimadas desde el giro de las ruedas motrices (un motor de cilindros con camino: la rueda por lo que multiplica el camino). Ausente sin motor.
- `Telemetria.energiaFraccion` (`src/manejo/prueba.ts`, porque la carga vive en la sesión): carga de las baterías ÷ capacidad y, con motor de cilindros, litros ÷ capacidad de los tanques; con las dos, la más baja. Ausente sin batería ni tanque.

### Pruebas

`tests/unit/logica/`: `bloques` (una prueba por tipo), `reglas` (quién manda, tope, seguridad, generalidad, D-11 y el alerón con el intérprete solo), `fisica` (el alerón y el brazo en Rapier, los sensores), `manejo` (la sesión de prueba), `costo` (µs por paso de 50 reglas).
