# El lenguaje de la lógica

Un lenguaje corto para escribir lo que hace tu vehículo: **una regla por línea, en español, con las unidades a la vista**. Lo que escribes aquí se ve igual en botones y barras, y lo que armas con botones se ve aquí como texto. El texto **nunca se ejecuta**: solo se traduce a bloques (`LogicaVehiculo`), y los bloques son la verdad (`D-38`).

El lenguaje es general: no sabe qué es una puerta, un alerón ni un brazo. Nombra las piezas **por el nombre que les das tú** (el que escribes en el taller).

## Un ejemplo completo

```
modos: normal, sport

# alerón de ejemplo
cuando tecla 2 o modo sport: aleta a 30°
cuando velocidad > 200 km/h, hasta bajar de 190 km/h: aleta a 70°

# brazo de tres actuadores, en secuencia
cuando tecla 5: base a 45°
cuando tecla 5 y base llegó: codo a -30°
cuando tecla 5 y codo llegó, después de 1 s: pinza a 0,3 m

cuando energía < 10 %: motor a 0
cuando tecla 9 pulsada: modo siguiente
```

- Cada línea es una de tres cosas: `modos: …`, una regla que empieza con `cuando` (o con `mientras tecla N`), o un comentario que empieza con `#`.
- **El orden de las líneas es la prioridad**: si dos reglas mandan a la misma pieza al mismo tiempo, gana la de abajo. (Con el ejemplo de arriba, a más de 200 km/h el alerón va a 70° aunque tengas la tecla 2 puesta.)
- Mayúsculas y tildes no importan en las palabras del lenguaje (`Energia` = `energía`), ni en los nombres de tus piezas.
- Los números llevan **coma decimal** (`0,3 m`); el punto también se entiende. Los grados se escriben `30°` o `30 grados`. El signo menos puede ser `-` o `−`.
- Los números llevan su **unidad siempre** (menos las intensidades de −1 a 1, que no tienen). Sin unidad, el lenguaje te dice cuál esperaba: «Falta la unidad: ¿km/h?».

## La regla

```
cuando <condición>: <acción>
```

### Condiciones

| Escribes | Significa | Bloque |
|---|---|---|
| `tecla 2` | la tecla 2 **alternada**: cada pulsación la enciende o la apaga (empieza apagada) | `tecla` (alternada) |
| `mientras tecla 2` | encendida **mientras** se mantiene pulsada | `tecla` (mantenida) |
| `tecla 2 pulsada` | encendida solo el instante en que baja | `tecla` (pulsada) |
| `modo sport` | el modo activo es «sport» | `modo-es` |
| `base llegó` | el actuador «base» llegó a su objetivo | `sensor` `llego` |
| `velocidad > 200 km/h` | comparar dos valores (`<`, `>`, `<=`, `>=`, `=`; también `≤`, `≥`, `==`) | `comparar` |
| `velocidad = 100 km/h ± 2 km/h` | igual con margen (solo con `=`) | `comparar` con `tolerancia` |
| `velocidad > 200 km/h, hasta bajar de 190 km/h` | **umbral con histéresis**: se enciende al pasar de 200 y no se apaga hasta bajar de 190 (no parpadea) | `umbral` |
| `energía < 15 %, hasta subir de 25 %` | lo mismo hacia abajo: se enciende al bajar de 15 y se apaga al subir de 25 | `umbral` |
| `a y b`, `a o b`, `no a` | y, o, no (la `y` se lee antes que la `o`; hasta 8 condiciones en una cadena) | `y`, `o`, `no` |
| `( … )` | agrupar | |
| `<condición>, después de 1 s` | se enciende cuando la condición lleva 1 s encendida | `temporizador` |
| `<condición>, apagar tras 2 s` | se apaga cuando la condición lleva 2 s apagada | `temporizador` |
| `<condición>, después de 1 s, apagar tras 2 s` | las dos esperas juntas | `temporizador` |

Para esperar dentro de una condición más larga, agrúpala: `(tecla 1, después de 1 s) o tecla 2`.

### Sensores (valores que se leen)

| Escribes | Qué es | Unidad |
|---|---|---|
| `velocidad` | rapidez del vehículo | km/h |
| `altitud` | altura sobre el suelo | m |
| `inclinación` | inclinación del vehículo | ° |
| `aceleración` | aceleración | g |
| `rpm` | vueltas por minuto del motor que más gira | rpm |
| `marcha` | la marcha puesta en la caja de cambios: `R`, `N`, `1`, `2`… (`R` cuenta como −1 y `N` como 0) | — |
| `energía` | lo que queda de energía | % |
| `tiempo` | segundos desde que empezó la prueba | s |
| `posición de base` | dónde está un actuador (en grados o en metros según sea) | ° o m |

Un sensor sin dato (`rpm` sin motor, `energía` sin batería) no se lee como 0: la regla que depende de él no se enciende.

### Valores

Un valor es un número con unidad (`45°`, `200 km/h`, `0,3 m`, `10 %`, `2 s`), un sensor, o:

| Escribes | Significa | Bloque |
|---|---|---|
| `30° en 2 s` | llegar a 30° en 2 s, a velocidad constante (también sobre un sensor) | `rampa` |
| `si modo turbo entonces 1 si no 0,4` | elegir entre dos valores según una condición | `elegir` |
| `(si … entonces … si no …) en 1 s` | los paréntesis dicen a qué se aplica el `en` | |

### Acciones

| Escribes | Significa | Bloque |
|---|---|---|
| `aleta a 30°` | llevar un **actuador** (bisagra con motor o pistón) a 30° (o a 0,3 m) mientras la condición esté encendida; la unidad es la del actuador y el objetivo tiene que caber en su recorrido | `mover-actuador` |
| `motor a 0,5` | mandar a una pieza su orden de siempre con una intensidad de −1 a 1 (motor: acelerar) | `mandar-pieza` |
| `"Rueda 1" frenar a 1` | otra orden de la pieza, con su verbo después de la pieza: `acelerar`, `frenar` (de 0 a 1), `girar`, `empujar`, `cabeceo`, `guinada` | `mandar-pieza` |
| `motor a 1 en 2 s` | la intensidad puede ser una rampa, una elección… | |
| `marcha sube` · `marcha baja` | una marcha más o una menos en la caja de cambios, que queda en Manual; actúa solo cuando la condición **se enciende** | `mandar-pieza` |
| `marcha a 4` · `marcha a R` | poner esa marcha mientras la condición esté encendida. Con varias cajas se nombra cuál: `"Caja 2" marcha a 1`. Sin caja, la regla se guarda y no hace nada | `mandar-pieza` |
| `modo siguiente` | pasar al modo siguiente (el último vuelve al primero); actúa solo cuando la condición **se enciende** | `cambiar-modo` |
| `modo eco` | pasar al modo «eco» | `cambiar-modo` |

Cuando la condición se apaga, la regla deja de mandar y la pieza vuelve a lo que le diga tu control (su botón de grupo, su tecla…).

### Modos

`modos: normal, sport` (una sola línea, hasta 8 modos). El primero es con el que arranca la prueba.

## Nombres y comillas

- Un nombre **de una sola palabra** se escribe tal cual: `aleta`, `Tornamesa`.
- Un nombre **con espacios**, con números al principio, o que sea una palabra del lenguaje, va **entre comillas**: `"puerta izquierda" a 90°`, `"Rueda 1" frenar a 1`, `"velocidad"`. Las comillas curvas del teléfono (“ ” « ») sirven igual. Dentro de un nombre, una comilla se escribe `\"`.
- Las piezas sin nombre propio se llaman `<nombre de su tipo> <n>` (`"Bisagra con motor 2"`); darle nombre a una no cambia el nombre de las demás.
- Una pieza que no existe es un error: nunca se crea.

Palabras del lenguaje (no sirven como nombre sin comillas): `cuando`, `mientras`, `tecla`, `pulsada`, `modo`, `modos`, `siguiente`, `y`, `o`, `no`, `llegó`, `hasta`, `bajar`, `subir`, `de`, `después`, `apagar`, `tras`, `a`, `en`, `si`, `entonces`, `posición`, los sensores, los verbos de las órdenes y las unidades.

## Comentarios

`# lo que quieras` se guarda con la regla de **abajo**. Un comentario al final de una regla pasa a ir encima de ella. Un comentario sin regla debajo se guarda con la última regla. Cada regla guarda hasta 200 caracteres de comentario.

## Texto normalizado

Al traducir de un lado a otro, el texto queda en su forma normalizada: `modos:` arriba, una línea en blanco después de ella y antes de cada regla con comentario, comentarios encima de su regla, coma decimal, `°` pegado al número, tildes, comillas rectas solo donde hacen falta, y `mientras tecla N` sin `cuando` delante. Las líneas en blanco entre reglas no se guardan.

La ida y vuelta es exacta con estas salvedades, y por eso no cambian lo que hace el vehículo:

- **Los `id` de los bloques** se vuelven a numerar (`b1`, `b2`… en el orden del texto).
- **Un bloque que varias reglas comparten** (lo que se arma con botones) se **repite** en cada regla del texto, y al volver cada regla trae sus propios bloques.
- **Una constante conectada a un objetivo o a una intensidad** se vuelve el valor fijo de la salida.
- **Los comentarios de bloques interiores** pasan a la regla (se juntan encima de ella, sin repetirse).
- El nombre de un modo se escribe como en la línea `modos:`.
- Un texto que se escribe en más de una forma (`30 grados` o `30°`, `0.3` o `0,3`, `Energia` o `energía`) vuelve en una sola.

## Errores

Un texto con errores no se traduce y la lógica que ya corre **no cambia**. Cada error trae la línea y la columna (desde 1), un mensaje que dice qué se esperaba y, a veces, una sugerencia:

```
cuando velocidad > 200: aleta a 30°
                      ^ 1:23  Falta la unidad: ¿km/h?   (sugerencia: …por ejemplo 200 km/h.)

cuando tecla 1: Alta a 30°
                ^ 1:17  No hay ninguna pieza llamada «Alta».   (sugerencia: ¿Quisiste decir «Aleta»?)
```

También avisa si hay grados en un pistón (o metros en una bisagra), si el objetivo se sale del recorrido, si la pieza no recibe esa orden, si falta o sobra algo, o si un nombre con espacios no lleva comillas.

## Lo que el lenguaje no hace

No hay bucles, variables, funciones, ni acceso al navegador: solo lo que los bloques pueden expresar (`D-38`). Una lógica de más de 512 bloques por paso (`TOPE_BLOQUES_POR_PASO`) se traduce, pero el intérprete corta el paso; el archivo acepta hasta 2048 bloques.

## Para quien programa

```ts
import { textoABloques, bloquesATexto, normalizarTexto } from './lenguaje';

const r = textoABloques(texto, grafo, buscarDef); // { ok: true, logica } | { ok: false, errores: ErrorTexto[] }
const texto = bloquesATexto(logica, grafo, buscarDef); // `buscarDef` es opcional (ver abajo)
```

- `textoABloques` nunca lanza: devuelve `errores` con `linea`, `columna`, `mensaje` y a veces `sugerencia`, y no toca el grafo ni la lógica de entrada.
- `bloquesATexto` sirve para cualquier lógica, también la que tiene reglas a medias: lo que falta (una ranura vacía, una pieza que ya no está) sale como `???`, y ese texto no se traduce de vuelta hasta que se complete. Sin `buscarDef`, las piezas sin nombre se nombran con el id de su tipo y los verbos de las órdenes siempre se escriben.
- `normalizarTexto(texto, grafo, buscarDef)` es texto → bloques → texto, o sus errores.
- Con 100 líneas de reglas, texto → bloques toma unos 2 ms y bloques → texto menos de 1 ms (medido en Node, ver `tests/unit/lenguaje/seguridad-y-velocidad.test.ts`).
