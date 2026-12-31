// Arranque · F22, D-195, D-201 (nodo `mover-mecanismo`): mover el mecanismo jalando una pieza. `abierto`: hay piezas fuera de su sitio; `cerrar` las devuelve. Vacío hasta que lo llene BL-T22-MOVER: mientras tanto `ctx.moverMecanismo` es null y nada cambia. Sus teclas: `entrada.fijarConsultaF20('mover', …)` y `mostrarEnAyuda('mover')`.
import type { Contexto } from './contexto';

export function registrarMoverMecanismo(_ctx: Contexto): void {}
