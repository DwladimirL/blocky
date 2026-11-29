Blocky: sandbox de vehículos en el navegador

Arma vehículos con bloques y piezas, mira cómo cambia cada cifra antes de colocar una pieza, y manéjalos con teclado o con toque.

## Probarlo en tu PC (y en la tablet o el teléfono por la red de casa)

```powershell
cd C:\dev\Blocky
npm install
npm run dev -- --host
```

Abre la dirección `Local` en la PC, o la `Network` (por ejemplo `http://192.168.1.50:5173/`) en la tablet o el teléfono conectados al mismo wifi.

## Controles

| Acción | Teclado y ratón | Toque |
|---|---|---|
| Elegir pieza o herramienta | Clic en la paleta | Toque en la paleta |
| Ver la pieza candidata y su vista previa | Pasar el ratón | Un toque |
| Colocar, quitar o cablear | Clic o Enter | «Colocar» o tocar otra vez lo mismo |
| Recorrer los puntos de unión libres | `]` y `[` | — |
| Girar la candidata 15° | R | — |
| Girar la cámara del taller | Arrastrar, o WASD / flechas | Arrastrar con un dedo; pellizcar para acercar |
| Deshacer / rehacer | Ctrl+Z / Ctrl+Y | Botones de la paleta |
| Manejar | W/S o ↑/↓ acelera y da reversa; A/D o ←/→ gira | Joystick abajo a la izquierda |
| Frenar | Espacio | Botón «Freno» |
| Volver al punto de inicio | R | — |

## Desarrollo

- `npm test`: pruebas (Vitest).
- `npm run build`: tipos y build estático en `dist/`.
- `npm run capturas`: la rebanada completa en Chromium con Playwright; deja capturas en `tests/capturas/`.

Las convenciones están en `CLAUDE.md`.
