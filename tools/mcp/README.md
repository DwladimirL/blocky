# `tools/mcp/` · servidor MCP de Blocky (BL-MCP)

Un servidor [MCP](https://modelcontextprotocol.io) que deja a Claude **armar vehículos pieza a pieza y probarlos en la física real del juego, sin pantalla**. Lo que arma se exporta como plano `.json` y se abre en el juego con Planos → «Importar archivo…».

No es una copia del juego: llama a los mismos módulos que usa el taller y la prueba de manejo.

| Parte | Qué usa del juego |
|---|---|
| Colocar piezas | `candidataEnPunto` / `candidataEnSuelo` (`src/editor/candidata.ts`): mismo encaje, mismos choques, mismas uniones automáticas |
| Cambiar el vehículo | `ModeloVehiculo` (`src/vehiculo/modelo.ts`), con deshacer; nadie más toca el grafo |
| Lógica | `textoABloques` / `bloquesATexto` (`src/logica/lenguaje/`), el mismo lenguaje del modo Texto |
| Stats y diagnóstico | `calcularHojaCarro`, `diagnosticarTaller`, `diagnosticarPrueba` |
| Probar | `SesionPrueba` (`src/manejo/prueba.ts`) con una escena vacía: Rapier, energía, combustible, actuadores e intérprete de lógica a 60 pasos/s |
| Planos | `aTexto` / `leerGrafo` (`src/vehiculo/serializacion.ts`): el JSON `blocky.vehiculo` del juego |

## Instalar en Claude Code (Windows PowerShell)

Una vez, y cada vez que quieras la versión nueva del juego en el servidor:

```powershell
cd C:\dev\Blocky
git checkout develop
git pull
npm install
npm run mcp:build
claude mcp add blocky --scope user -- node C:\dev\Blocky\tools\mcp\dist\blocky-mcp.mjs
claude mcp list
```

- `npm run mcp:build` deja todo en un solo archivo, `tools/mcp/dist/blocky-mcp.mjs` (≈ 6 MB: lleva Rapier dentro). No se sube al repo.
- `claude mcp list` debe mostrar `blocky: ... ✓ Connected`. Si ya estaba registrado, `claude mcp remove blocky --scope user` y vuelve a añadirlo.
- Abre Claude Code (`claude`) en cualquier carpeta y pide, por ejemplo: «Con el MCP de Blocky, arma un carro de 4 ruedas que suba la rampa a más de 30 km/h y guárdalo en C:\dev\Blocky\planos\carro.json».

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `listar_piezas`, `describir_pieza` | El catálogo: tipos, puntos de unión, masa, rangos |
| `crear_vehiculo`, `listar_vehiculos`, `borrar_vehiculo`, `ver_vehiculo` | Vehículos en memoria del servidor (se pierden al cerrarlo: exporta el plano) |
| `poner_pieza` | La primera al suelo; las demás en un punto libre (`en: { pieza, punto }`), con `giro` opcional en pasos de 15° |
| `quitar_pieza`, `unir_puntos`, `cablear`, `asignar_control`, `ajustar_pieza`, `nombrar_pieza`, `anclar_banco`, `deshacer` | Lo mismo que en el taller |
| `fijar_logica`, `ver_logica` | La lógica como texto (guía: `src/logica/lenguaje/README.md`) |
| `ver_stats` | Hoja estimada con unidad y qué mueve cada cifra; diagnóstico del taller |
| `probar` | Prueba con un guion de mandos por tramos; devuelve resumen, límites del tren motriz, causantes, actuadores, lógica y muestras |
| `exportar_plano`, `importar_plano` | El `.json` del juego, con ruta completa |

Una pieza se nombra por su uid (`b1`, `r2`) o por su nombre («Motor»). Ejes: X a la izquierda, Y arriba, Z adelante; grilla de 0,5 m.

### Guion de `probar`

```json
[
  { "desde": 0, "hasta": 1 },
  { "desde": 1, "acelerar": 1 },
  { "desde": 6, "acelerar": 0.5, "girar": 1, "pulsar": [1] },
  { "desde": 9, "frenar": true, "mantener": [2] }
]
```

Cada tramo sostiene sus ejes (de −1 a 1) hasta `hasta` o hasta el tramo siguiente; `pulsar` (grupos 1–9, `modoSiguiente`, `reiniciar`) se pulsa una vez al empezar. Escenarios: `suelo-con-rampa` (por defecto), `lomas-y-tramo`, `plataforma-lanzamiento`, `carga`, `banco`. Máximo 120 s de simulación; 5 s de carro tardan ≈ 0,3 s de CPU (medido en la nube).

## Límites

- Sin pantalla no se esculpe, no se cambia la forma de una pieza paramétrica y no se suelda: un plano que ya lo trae se abre y se prueba igual.
- El estado vive en el proceso: cerrar Claude Code borra los vehículos que no exportaste.
- Lee y escribe solo los archivos que le pidas, con ruta completa.

## Pruebas

`tests/unit/mcp/`: el taller y la prueba sin pantalla (carro armado pieza a pieza, actuador por botón y por lógica, D-11) y el servidor de punta a punta con un cliente MCP en memoria. Corren con `npm test` y en el CI.
