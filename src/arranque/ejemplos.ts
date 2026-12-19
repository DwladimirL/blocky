// Arranque · los ejemplos de la dirección (`?ejemplo=…`): el taller abre con un vehículo o mecanismo de ejemplo, y las capas con sus datos de ejemplo.
import { CARRO_CHASIS_ESCULPIDO_F10 } from '../contratos/ejemplos/f10';
import { ID_EJEMPLO_MOTOR, primerMotor } from '../contratos/ejemplos/motor-armado';
import { LOCOMOTORA_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../contratos/ejemplos/rieles';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { BOTON_CAPA, CAPAS_VISTA, type CapaVista } from '../contratos/vistas';
import { bielaManivela, ID_EJEMPLO_BIELA, ID_EJEMPLO_RELOJ, primerReloj } from '../editor/ejemplos-mecanismos';
import { ID_EJEMPLO_MOTOR_BANCO, motorEnBanco } from '../editor/motor';
import { calcularHojaCarro } from '../stats/carro';
import { EJEMPLOS_CAPAS, proveedorDeEjemplo } from '../ui/capas-ejemplos';
import type { Contexto } from './contexto';

export function registrarEjemplos(ctx: Contexto): void {
  const { escena, entrada, modelo, def, ui, taller, modoViaUI } = ctx;
  const capas = ctx.capas!;
  // BL-MEC parte 3: `?ejemplo=primera-biela` abre el taller con el ejemplo guiado (el enlace de la guía del panel Unir lo abre en el banco).
  ui.mostrarHoja(calcularHojaCarro(modelo.grafo, def), { piezas: 0, sinEnergia: 0, sueltas: 0 });
  // F6: `?ejemplo=primer-reloj` abre «Mi primer reloj» (escape + engranajes) del mismo modo.
  const ejemplo = new URLSearchParams(location.search).get('ejemplo');
  // F6 (BL-T6-BANCO): `?ejemplo=motor-banco` abre un motor de 4 cilindros con su tanque, anclado al banco.
  // F6 (BL-T6-T3-CIERRE): `?ejemplo=primer-motor` abre «Mi primer motor» (un cilindro armado a mano con Unir, D-63).
  const ejemplos: Record<string, () => GrafoVehiculo> = {
    [ID_EJEMPLO_BIELA]: () => bielaManivela(def),
    [ID_EJEMPLO_RELOJ]: () => primerReloj(def),
    [ID_EJEMPLO_MOTOR_BANCO]: () => motorEnBanco(),
    [ID_EJEMPLO_MOTOR]: () => primerMotor(),
    // F8 (cierre de la tanda 3): `?ejemplo=locomotora` y `?ejemplo=tren` abren los trenes del contrato; con `&via=ovalo` se prueban en la vía.
    // F10 (cierre de la tanda 5): `?ejemplo=chasis-esculpido` abre el carro con el chasis esculpido en cuña, una rueda y un foco en puntos libres.
    'chasis-esculpido': () => structuredClone(CARRO_CHASIS_ESCULPIDO_F10),
    locomotora: () => structuredClone(LOCOMOTORA_EJEMPLO),
    tren: () => structuredClone(TREN_ROTULA_EJEMPLO),
    // F7 (BL-T7-CAPAS): `?ejemplo=capas-carro`, `capas-avion`, `capas-red` (y sus variantes) abren el vehículo de ejemplo del contrato con sus datos de capa.
    ...Object.fromEntries(Object.entries(EJEMPLOS_CAPAS).map(([id, j]) => [id, j.grafo])),
  };
  const abrirEjemplo = ejemplo ? ejemplos[ejemplo] : undefined;
  if (abrirEjemplo) {
    modelo.reemplazar(abrirEjemplo());
    taller.refrescar();
  }
  if (ejemplo && ejemplo in EJEMPLOS_CAPAS) {
    // `&calculo=real` deja el cálculo de `src/vistas/` con el vehículo de ejemplo (BL-T7-CIERRE: lo que la revisión en vivo hacía importando un plano).
    if (new URLSearchParams(location.search).get('calculo') !== 'real') capas.ponerProveedor(proveedorDeEjemplo(ejemplo));
    escena.centrarOrbita(modelo.grafo, def);
    // `&capas=esfuerzo,aire` enciende esas capas al abrir (capturas y pruebas): pasa por la entrada como una tecla.
    for (const c of (new URLSearchParams(location.search).get('capas') ?? '').split(',')) if (CAPAS_VISTA.includes(c as CapaVista)) entrada.pulsarUnaVez(BOTON_CAPA[c as CapaVista], 'ninguna');
  }
  ui.habilitarDeshacer(false, false);
  ui.fijarModo('taller');
  modoViaUI.fijarModoJuego('taller');
}
