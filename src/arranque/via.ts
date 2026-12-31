// Arranque · rieles (F8) y el taller del mundo: el botón «Mundo» (V) y lo que el juego lee de él. La vía, los objetos y sus pantallas están en `src/perezoso/mundo.ts` (F20,
// BL-T20-PESO) y llegan al abrirlo. Si hay algo guardado en este terreno (una vía o un escenario armado) se traen con el taller ya a la vista: se ven en él y van a la prueba, así
// que «Probar ▶» los espera. La vía se guarda en su propia base IndexedDB (`blocky-vias`) y va a la prueba por `EscenarioMundo.via`. `?via=ovalo` abre el óvalo del contrato.
import type { Cifra } from '../contratos/stats';
import type { Via } from '../contratos/rieles';
import type { EditorVia } from '../rieles/editor-via';
import type { ModoVia } from '../editor/modo-via';
import { AlmacenEscenarios } from '../escenarios/almacen';
import { BotonesMundo } from '../perezoso/botones-mundo';
import { abrirTrozo, cancelarPendiente, crearTrozo } from '../perezoso/cargador';
import { guardarLugar } from '../perezoso/lugar';
import type { DibujoVia } from '../render/via';
import { AlmacenVias, idViaDeEscenario } from '../rieles/almacen';
import type { ModoViaUI, PestanaMundo } from '../ui/modo-via';
import type { Contexto } from './contexto';

/** Lo que las pruebas automáticas leen del modo «Vía» (`depuracion.ts`). */
export interface ViaParaPruebas {
  dibujoVia: Pick<DibujoVia, 'triangulos'>;
  cargada: () => Promise<void>;
  guardarYa: () => Promise<void>;
}

/** Lo que da el trozo del mundo. */
export interface ViaEnJuego extends ViaParaPruebas {
  editorVia: EditorVia;
  modoVia: ModoVia;
  modoViaUI: ModoViaUI;
  /** «Mundo» está abierto, en cualquiera de sus pestañas. */
  abierto(): boolean;
  entrar(): void;
  salir(): void;
  elegirPestana(p: PestanaMundo): void;
}

/** Lo que el juego usa de la vía, esté cargada o no. */
export type EditorViaEnJuego = Pick<EditorVia, 'via' | 'estado' | 'fallos' | 'cerrada' | 'libres' | 'herramienta'>;
export type ModoViaEnJuego = Pick<ModoVia, 'abierto' | 'procesar' | 'cuadro' | 'tocar'>;
export type ModoViaUIEnJuego = Pick<BotonesMundo, 'fijarModoJuego' | 'mostrarAvisoRigidos'> & Pick<ModoViaUI, 'fijarCifrasTren'>;

const trozoMundo = crearTrozo('el taller del mundo', () => import('../perezoso/mundo'));

/** Con esto en la dirección, el mundo se trae antes de armar el taller (`main.ts`): abre con ello puesto. */
export const pideMundo = (busqueda: string): boolean => ['via', 'convoy'].some((k) => new URLSearchParams(busqueda).has(k));
export const traerMundo = (): Promise<unknown> => trozoMundo.cargar();

/** ¿Hay una vía o un escenario armado guardados en este terreno? Sin almacenamiento, no. */
async function hayAlgoGuardado(idVia: string, terreno: string): Promise<boolean> {
  const [via, escenarios] = await Promise.all([
    (async () => new AlmacenVias().cargar(idVia))().catch(() => undefined),
    (async () => new AlmacenEscenarios().listarDeTerreno(terreno))().catch(() => []),
  ]);
  return !!via?.tramos.length || escenarios.length > 0;
}

export function registrarVia(ctx: Contexto): ViaParaPruebas {
  const { raiz, escenario } = ctx;
  const enSuLugar = guardarLugar(raiz);
  let real: ViaEnJuego | null = null;
  let pestana: PestanaMundo = 'via';
  let cifrasTren: Cifra[] = [];
  const vacia: Via = escenario.via ?? { id: idViaDeEscenario(escenario.id), nombre: 'Mi vía', tramos: [] };

  const botones = new BotonesMundo(
    raiz,
    ctx.f12,
    {
      entrar: () => ctx.entrarVia(),
      salir: () => ctx.salirVia(),
      probar: () => (ctx.salirVia(), ctx.entrarPrueba()),
      tren: () => void ctx.alternarHojaConvoy(),
    },
    () => !!real?.modoVia.abierto,
  );
  type Mundo = NonNullable<ReturnType<typeof trozoMundo.siEsta>>;
  const crear = (m: Mundo): ViaEnJuego => {
    if (real) return real;
    real = enSuLugar(() => m.crearMundo(ctx, botones, pestana));
    real.modoViaUI.fijarCifrasTren(cifrasTren);
    return real;
  };
  const con = (hacer: (v: ViaEnJuego) => void): void => (real ? hacer(real) : abrirTrozo(trozoMundo, (m) => hacer(crear(m))));

  ctx.editorVia = {
    get via() {
      return real?.editorVia.via ?? vacia;
    },
    get estado() {
      return real?.editorVia.estado ?? 'vacio';
    },
    get fallos() {
      return real?.editorVia.fallos ?? [];
    },
    get cerrada() {
      return !!real?.editorVia.cerrada;
    },
    get libres() {
      return real?.editorVia.libres ?? [];
    },
    get herramienta() {
      return real?.editorVia.herramienta ?? null;
    },
  } as EditorViaEnJuego;
  ctx.modoVia = {
    get abierto() {
      return !!real?.modoVia.abierto;
    },
    procesar: (a, dt) => real?.modoVia.procesar(a, dt),
    cuadro: () => real?.modoVia.cuadro(),
    tocar: (p, si) => real?.modoVia.tocar(p, si),
  } as ModoViaEnJuego;
  ctx.modoViaUI = {
    fijarModoJuego: (m) => botones.fijarModoJuego(m),
    mostrarAvisoRigidos: (n, porSoltar) => botones.mostrarAvisoRigidos(n, porSoltar),
    fijarCifrasTren(c) {
      cifrasTren = c;
      real?.modoViaUI.fijarCifrasTren(c);
    },
  };
  /** La vía de la prueba: la del modo «Vía» si tiene tramos (la física la usa por `EscenarioMundo.via`, BL-T8-VIA). */
  ctx.escenarioDePrueba = () => (ctx.editorVia.via.tramos.length > 0 ? { ...escenario, via: structuredClone(ctx.editorVia.via) } : escenario);
  ctx.convoyDePrueba = () => null;
  ctx.modoViaAbierto = () => !!real?.abierto();
  ctx.entrarVia = () => con((v) => v.entrar());
  ctx.salirVia = () => real?.salir();
  ctx.elegirPestanaMundo = (p) => {
    pestana = p;
    real?.elegirPestana(p);
  };
  ctx.cargarMundo = async () => {
    crear(await trozoMundo.cargar());
    await ctx.modoEscenario?.listo;
  };

  // Lo guardado: se mira enseguida y, si hay, el mundo se trae sin que nadie lo pida.
  const guardado = crearTrozo('lo que armaste en el mundo', async () => {
    if (!real && !escenario.via && !(await hayAlgoGuardado(vacia.id, escenario.id))) return true;
    await ctx.cargarMundo();
    await real?.cargada();
    return true;
  });
  const ya = pideMundo(location.search) ? trozoMundo.siEsta() : null;
  if (ya) crear(ya);
  guardado.cargar().catch(() => undefined);
  // Después de los que envuelven `entrarPrueba` al engancharse: lo primero es saber qué hay en el terreno.
  setTimeout(() => {
    const { entrarPrueba } = ctx;
    ctx.entrarPrueba = () => {
      // Lo que se había tocado y todavía no llegaba ya no viene a cuento.
      cancelarPendiente();
      const m = trozoMundo.siEsta();
      if (m) crear(m);
      // Tocar los objetos y las cintas en la prueba también es del mundo: sin red, se prueba igual.
      else trozoMundo.cargar().then(crear, () => undefined);
      if (guardado.siEsta()) entrarPrueba();
      else abrirTrozo(guardado, entrarPrueba);
    };
  });

  return {
    dibujoVia: {
      get triangulos() {
        return real?.dibujoVia.triangulos ?? 0;
      },
    },
    cargada: async () => {
      await guardado.cargar();
      await real?.cargada();
    },
    guardarYa: async () => real?.guardarYa(),
  };
}
