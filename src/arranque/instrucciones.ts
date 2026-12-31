// Arranque · F18 (nodo `kit-etapas`, D-159, D-163): convertir en kit lo que ya está armado y ordenar sus etapas. La pantalla y lo que hace están en `src/perezoso/instrucciones.ts`
// (F20, BL-T20-PESO), que llega la primera vez que se abre o que hay un kit que ofrecer; de guardar, compartir y convertir se encarga `planos.ts`, que se engancha con `fijarPlanos`.
import { etapasDe } from '../contratos/kit';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { ResultadoAccion } from '../editor/seleccion';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import { guardarLugar, guardarTurno, guardarTurnoDeSalir } from '../perezoso/lugar';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import '../ui/instrucciones.css';
import type { Contexto } from './contexto';

/** Lo que hace falta para abrir la pantalla con el kit que ya está en el taller. */
export interface AbrirInstrucciones {
  /** El plano que se guarda solo; null si no hay dónde. */
  plano: string | null;
  /** El vehículo al que se vuelve al salir, si el kit es solo un conjunto suyo. */
  volverA?: GrafoVehiculo;
}

/** Lo que ponen los planos: guardar el kit, compartirlo y convertir un conjunto. */
export interface PlanosDeInstrucciones {
  guardar(plano: string, grafo: GrafoVehiculo): Promise<boolean>;
  compartir(plano: string | null): void;
  convertirConjunto(conjunto: string): ResultadoAccion;
}

/** Lo que las instrucciones comparten con los demás archivos de enganche (`ctx.instrucciones`). */
export interface InstruccionesEnJuego {
  /** ¿Está a la vista la lista de etapas para cambiarla? */
  readonly abiertas: boolean;
  /** Muestra las etapas del kit que está en el taller. */
  abrir(op: AbrirInstrucciones): void;
  /** Sale y deja el kit en el taller, guardado. */
  cerrar(): void;
  /** Un enlace o un archivo trajo un kit: armarlo o quedárselo armado. */
  ofrecerArmar(): void;
  fijarPlanos(p: PlanosDeInstrucciones): void;
}

const trozoInstrucciones = crearTrozo('las instrucciones', () => import('../perezoso/instrucciones'));

export function registrarInstrucciones(ctx: Contexto): void {
  const { raiz, modelo, taller } = ctx;
  const turnos = { procesar: guardarTurno(ctx, 'procesarSeleccionAmplia'), alSalir: guardarTurnoDeSalir(ctx) };
  const lugares = [guardarLugar(raiz), guardarLugar(raiz.querySelector<HTMLElement>('.bl-barra')!)] as const;
  let planos: PlanosDeInstrucciones | null = null;
  let real: Omit<InstruccionesEnJuego, 'fijarPlanos'> | null = null;

  const con = (hacer: (i: NonNullable<typeof real>) => void): void => {
    if (real) return hacer(real);
    // Si mientras llega se cambia el vehículo, ya no es de lo que se hablaba.
    const { piezas } = modelo.vista;
    abrirTrozo(trozoInstrucciones, (m) => {
      real ??= lugares[0](() => lugares[1](() => m.crearInstrucciones(ctx, turnos, planos)));
      if (modelo.vista.piezas === piezas && !ctx.prueba) hacer(real);
    });
  };

  mostrarEnAyuda('instrucciones');
  taller.sel.ponerOyentes({ convertirEnKit: (conjunto) => planos?.convertirConjunto(conjunto) ?? { ok: false, motivo: 'Todavía no se puede.' } });
  ctx.instrucciones = {
    get abiertas() {
      return !!real?.abiertas;
    },
    abrir: (op) => con((i) => i.abrir(op)),
    cerrar: () => real?.cerrar(),
    ofrecerArmar: () => void (etapasDe(modelo.vista).length && con((i) => i.ofrecerArmar())),
    fijarPlanos: (p) => (planos = p),
  };
  // Para las e2e: el trozo pone el suyo al llegar.
  type Pruebas = Record<string, (...a: unknown[]) => unknown>;
  const ventana = window as unknown as { __blockyInstr: Pruebas };
  const alLlegar = (nombre: string) => [nombre, (...a: unknown[]) => new Promise((listo) => con(() => listo(ventana.__blockyInstr[nombre]!(...a))))] as const;
  ventana.__blockyInstr = {
    estado: () => null,
    abrirAqui: () => ctx.instrucciones!.abrir({ plano: null }),
    ...Object.fromEntries(['guardar', 'elegirConjunto', 'medir', 'costoEscena'].map(alLlegar)),
  };
}
