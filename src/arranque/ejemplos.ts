// Arranque · los ejemplos: el taller abre con un vehículo o mecanismo de ejemplo, por la dirección (`?ejemplo=…`) o desde la galería «Ejemplos» de
// primeros-pasos (BL-MJ-4, `abrirEjemplo`), y las capas con sus datos de ejemplo.
import { chasisDeEscalera, ID_EJEMPLO_ESCALERA } from '../catalogo/transmision-armada/ejemplo';
import { CARRO_EJEMPLO } from '../contratos/ejemplos/vehiculo';
import { CARRO_CHASIS_ESCULPIDO_F10 } from '../contratos/ejemplos/f10';
import { CAJA_SUELTA_EJEMPLO, CINTA_MUNDO_EJEMPLO, EMPUJADOR_EJEMPLO } from '../contratos/ejemplos/f12';
import { BRAZO_EJEMPLO, LOGICA_BRAZO_EJEMPLO } from '../contratos/ejemplos/logica';
import { ID_EJEMPLO_MOTOR, primerMotor } from '../contratos/ejemplos/motor-armado';
import { LOCOMOTORA_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../contratos/ejemplos/rieles';
import { FORMATO_ESCENARIO, VERSION_ESCENARIO, type EscenarioArmadoGuardado } from '../contratos/escenario-armado';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { BOTON_CAPA, CAPAS_VISTA, type CapaVista } from '../contratos/vistas';
import { bielaManivela, ID_EJEMPLO_BIELA, ID_EJEMPLO_RELOJ, primerReloj } from '../editor/ejemplos-mecanismos';
import { ID_EJEMPLO_MOTOR_BANCO, motorEnBanco } from '../editor/motor';
import { coheteGaleria, ID_EJEMPLO_ESCENARIO_CINTA } from '../primeros-pasos/galeria';
import { calcularHojaCarro } from '../stats/carro';
import type { BuscarDef } from '../vehiculo/geometria';
import { EJEMPLOS_CAPAS, proveedorDeEjemplo } from '../ui/capas-ejemplos';
import { kitDeFabrica } from '../primeros-pasos/kits';
import type { Contexto } from './contexto';

/** Los grafos de ejemplo por id (`?ejemplo=…` y la galería). Cada llamada da una copia nueva. */
export function ejemplosDelTaller(def: BuscarDef): Record<string, () => GrafoVehiculo> {
  return {
    // BL-MEC parte 3: `?ejemplo=primera-biela` abre el taller con el ejemplo guiado (el enlace de la guía del panel Unir lo abre en el banco).
    [ID_EJEMPLO_BIELA]: () => bielaManivela(def),
    // F6: `?ejemplo=primer-reloj` abre «Mi primer reloj» (escape + engranajes) del mismo modo.
    [ID_EJEMPLO_RELOJ]: () => primerReloj(def),
    // F6 (BL-T6-BANCO): `?ejemplo=motor-banco` abre un motor de 4 cilindros con su tanque, anclado al banco.
    [ID_EJEMPLO_MOTOR_BANCO]: () => motorEnBanco(),
    // F6 (BL-T6-T3-CIERRE): `?ejemplo=primer-motor` abre «Mi primer motor» (un cilindro armado a mano con Unir, D-63).
    [ID_EJEMPLO_MOTOR]: () => primerMotor(),
    // F8 (cierre de la tanda 3): `?ejemplo=locomotora` y `?ejemplo=tren` abren los trenes del contrato; con `&via=ovalo` se prueban en la vía.
    // F10 (cierre de la tanda 5): `?ejemplo=chasis-esculpido` abre el carro con el chasis esculpido en cuña, una rueda y un foco en puntos libres.
    'chasis-esculpido': () => structuredClone(CARRO_CHASIS_ESCULPIDO_F10),
    locomotora: () => structuredClone(LOCOMOTORA_EJEMPLO),
    tren: () => structuredClone(TREN_ROTULA_EJEMPLO),
    // BL-MJ-4 (galería «Ejemplos»): el carro de la rebanada, el cohete de referencia y el brazo con su regla de Lógica.
    carro: () => structuredClone(CARRO_EJEMPLO),
    // F19: `?ejemplo=chasis-escalera` abre un chasis de 3 m con motor y ruedas, sin transmisión, para ponérsela.
    [ID_EJEMPLO_ESCALERA]: () => chasisDeEscalera(),
    cohete: () => coheteGaleria(),
    brazo: () => structuredClone({ ...BRAZO_EJEMPLO, logica: LOGICA_BRAZO_EJEMPLO }),
    // El escenario con cinta abre el carro en el taller; el escenario armado lo pone `abrirEjemplo` (necesita `?f12`).
    [ID_EJEMPLO_ESCENARIO_CINTA]: () => structuredClone(CARRO_EJEMPLO),
    // F7 (BL-T7-CAPAS): `?ejemplo=capas-carro`, `capas-avion`, `capas-red` (y sus variantes) abren el vehículo de ejemplo del contrato con sus datos de capa.
    ...Object.fromEntries(Object.entries(EJEMPLOS_CAPAS).map(([id, j]) => [id, j.grafo])),
  };
}

/** El escenario armado del ejemplo «escenario con cinta»: caja suelta, empujador y cinta del contrato de F12, sobre el terreno `base`. */
export function escenarioCintaDeEjemplo(base: string, ahora: string = new Date().toISOString()): EscenarioArmadoGuardado {
  return {
    formato: FORMATO_ESCENARIO,
    version: VERSION_ESCENARIO,
    id: `ejemplo-cinta-${ahora}`,
    nombre: 'Ejemplo · cinta y empujador',
    base,
    creado: ahora,
    actualizado: ahora,
    elementos: structuredClone([CAJA_SUELTA_EJEMPLO, EMPUJADOR_EJEMPLO, CINTA_MUNDO_EJEMPLO]),
  };
}

/**
 * Abre un ejemplo en el taller (desde la galería): vuelve al taller si se estaba probando o en el mundo, reemplaza el grafo (se puede deshacer) y
 * encuadra. «Escenario con cinta» además importa su escenario armado y abre «Mundo · Objetos» (solo con `?f12`). false si el id no existe.
 */
export async function abrirEjemplo(ctx: Contexto, id: string): Promise<boolean> {
  const crear = ejemplosDelTaller(ctx.def)[id];
  if (!crear) return false;
  abrirEnElTaller(ctx, crear());
  if (id === ID_EJEMPLO_ESCENARIO_CINTA && ctx.modoEscenario) await abrirEscenarioCinta(ctx);
  return true;
}

/** Reemplaza lo que hay en el taller por `g`, en un paso que se deshace. Un kit a medio armar se cierra: ese vehículo ya no es el suyo (F18). */
function abrirEnElTaller(ctx: Contexto, g: GrafoVehiculo): void {
  if (ctx.prueba) ctx.volverAlTaller();
  if (ctx.modoViaAbierto()) ctx.salirVia();
  ctx.kit?.cerrar();
  ctx.taller.soltarTodo();
  // Las etapas se dicen aunque no haya: si no, quedarían las del vehículo de antes (`ModeloVehiculo.reemplazar`).
  ctx.modelo.reemplazar({ kit: undefined, ...g } as GrafoVehiculo);
  ctx.taller.refrescar();
  ctx.escena.centrarOrbita(ctx.modelo.grafo, ctx.def);
}

/** «Abrir armado» (F18): el vehículo terminado de un kit de fábrica, con sus etapas. false si el id no existe. */
export function abrirKitArmado(ctx: Contexto, id: string): boolean {
  const k = kitDeFabrica(id);
  if (k) abrirEnElTaller(ctx, k.crear());
  return !!k;
}

async function abrirEscenarioCinta(ctx: Contexto): Promise<void> {
  const modo = ctx.modoEscenario;
  if (!modo) return;
  await modo.importar(JSON.stringify(escenarioCintaDeEjemplo(ctx.escenario.id)));
  ctx.elegirPestanaMundo('objetos');
  ctx.entrarVia();
}

export function registrarEjemplos(ctx: Contexto): void {
  const { escena, entrada, modelo, def, ui, taller, modoViaUI } = ctx;
  const capas = ctx.capas!;
  ui.mostrarHoja(calcularHojaCarro(modelo.grafo, def), { piezas: 0, sinEnergia: 0, sueltas: 0 });
  const ejemplo = new URLSearchParams(location.search).get('ejemplo');
  const abrir = ejemplo ? ejemplosDelTaller(def)[ejemplo] : undefined;
  if (abrir) {
    modelo.reemplazar(abrir());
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
  // BL-MJ-4: `?f12&ejemplo=escenario-cinta` (la galería lo pide así sin la bandera) abre además el escenario armado, cuando el modo Escenario está listo.
  if (ejemplo === ID_EJEMPLO_ESCENARIO_CINTA && ctx.modoEscenario) {
    escena.centrarOrbita(modelo.grafo, def);
    void ctx.modoEscenario.listo.then(() => abrirEscenarioCinta(ctx));
  }
}
