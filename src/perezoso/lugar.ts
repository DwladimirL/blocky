// Lo que un trozo encuentra igual que si se hubiera creado al arrancar (F20, BL-T20-PESO): su sitio en la página y su turno al envolver funciones del contexto.
import type { Contexto } from '../arranque/contexto';

/** Guarda el sitio de lo que llegará después al final de `padre`: lo que cree `crear` queda donde estaría, y tapa o se deja tapar igual que antes. */
export function guardarLugar(padre: HTMLElement): <T>(crear: () => T) => T {
  const marca = document.createComment('perezoso');
  padre.append(marca);
  return (crear) => {
    const estaban = new Set<ChildNode>(padre.childNodes);
    const r = crear();
    // Lo que se puso adelante a propósito se queda adelante.
    const hijos = [...padre.childNodes];
    for (const hijo of hijos.slice(hijos.indexOf(marca) + 1)) if (!estaban.has(hijo)) marca.before(hijo);
    return r;
  };
}

type Envolvible = 'procesarSeleccionAmplia' | 'escenarioDePrueba' | 'cuadroGizmo';

export type Turno<K extends Envolvible> = (envolver: (deAntes: Contexto[K]) => Contexto[K]) => void;

/** Reserva el turno para envolver `ctx[clave]`: los que envuelvan después quedan por fuera aunque el trozo llegue más tarde. */
export function guardarTurno<K extends Envolvible>(ctx: Pick<Contexto, K>, clave: K): Turno<K> {
  const deAntes = ctx[clave] as Contexto[K];
  let ahora = deAntes as (...a: unknown[]) => unknown;
  (ctx as Record<K, unknown>)[clave] = (...a: unknown[]) => ahora(...a);
  return (envolver) => void (ahora = envolver(deAntes) as (...a: unknown[]) => unknown);
}

export type TurnoDeSalir = (cerrar: () => void) => void;

/** Reserva el turno de lo que se cierra al probar o al ir a la vía. Va detrás de los que se enganchan en esta misma vuelta, que son los que ponen esas dos funciones. */
export function guardarTurnoDeSalir(ctx: Contexto): TurnoDeSalir {
  let cerrar = (): void => {};
  queueMicrotask(() => {
    const { entrarPrueba, entrarVia } = ctx;
    ctx.entrarPrueba = () => (cerrar(), entrarPrueba());
    ctx.entrarVia = () => (cerrar(), entrarVia());
  });
  return (c) => void (cerrar = c);
}

/**
 * Reserva los turnos de un `registrar…` que llegará en un trozo y devuelve cómo registrarlo después: envuelve las funciones del contexto como si hubiera corrido
 * aquí. Lo que deje en el contexto pasa al de verdad.
 */
export function guardarTurnos(ctx: Contexto): (registrar: (ctx: Contexto) => void) => void {
  const enCuadro = guardarTurno(ctx, 'cuadroGizmo');
  const alProcesar = guardarTurno(ctx, 'procesarSeleccionAmplia');
  const alSalir = guardarTurnoDeSalir(ctx);
  return (registrar) => {
    const suyo = Object.create(ctx) as Contexto;
    const nada = (): void => {};
    suyo.entrarPrueba = nada;
    suyo.entrarVia = nada;
    enCuadro((antes) => ((suyo.cuadroGizmo = antes), () => suyo.cuadroGizmo()));
    alProcesar((antes) => ((suyo.procesarSeleccionAmplia = antes), (a) => suyo.procesarSeleccionAmplia(a)));
    alSalir(() => suyo.entrarPrueba());
    registrar(suyo);
    const { cuadroGizmo: _c, procesarSeleccionAmplia: _p, entrarPrueba: _e, entrarVia: _v, ...resto } = suyo;
    Object.assign(ctx, resto);
  };
}
