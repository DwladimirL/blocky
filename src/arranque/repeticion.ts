// Arranque · repeticion-prueba (F15, BL-T15-REPETICION, D-129 a D-134): lo grabado en la última prueba y si se puede ver. El reproductor y su pantalla están en
// `src/perezoso/repeticion.ts` (F20, BL-T20-PESO): se piden al empezar la primera prueba, porque antes no hay nada que repetir, o al tocar «Repetición».
import type { AccionesEntrada } from '../contratos/entrada';
import { repeticionCaducada, SIN_PRUEBA_QUE_REPETIR, type DisponibilidadRepeticion } from '../contratos/repeticion';
import type { Grabacion } from '../manejo/repeticion/grabadora';
import { abrirTrozo, crearTrozo } from '../perezoso/cargador';
import { guardarLugar } from '../perezoso/lugar';
import type { crearRepeticion } from '../perezoso/repeticion';
import { ponerRepeticionEnMas } from '../ui/barra-contextual';
import '../ui/repeticion.css';
import type { Contexto } from './contexto';

/** Lo que el resto del arranque usa de la repetición (`ctx.repeticion`). */
export interface RepeticionEnJuego {
  readonly abierta: boolean;
  /** La prueba quedó en pausa al volver de la repetición. */
  readonly enPausa: boolean;
  /** Abierta o en pausa: la prueba no avanza ni suena. */
  readonly detenida: boolean;
  /** Las acciones de un cuadro. true: eran de la repetición y nadie más debe usarlas. */
  atender(a: AccionesEntrada, dtS: number): boolean;
  /** Un cuadro con la repetición abierta, en lugar de los pasos y del dibujo de la prueba. */
  cuadro(dtS: number): void;
  /** El `dt` con que se dibuja la prueba en pausa: 0, salvo justo después de reaparecer (la cámara va hasta el vehículo). */
  dtEnPausa(dtS: number): number;
  /** Cada cuadro sin la repetición abierta: el botón, la placa de la pausa y su sitio. */
  cuadroPrueba(ahoraMs: number): void;
  /** Cierra la repetición si está abierta: la prueba o el taller vuelven donde estaban. */
  cerrar(): void;
  alEmpezarPrueba(): void;
  alVolverAlTaller(g: Grabacion): void;
  /** Lo grabado ya no vale. `causa`: como sigue a «se borró al». */
  soltar(causa: string): void;
}

/** La grabación que se puede ver desde el taller, o por qué no hay (D-132). */
export class GuardaRepeticion {
  private g: Grabacion | null = null;
  private sin: DisponibilidadRepeticion = SIN_PRUEBA_QUE_REPETIR;

  get grabacion(): Grabacion | null {
    return this.g;
  }

  get disponible(): DisponibilidadRepeticion {
    return this.g ? this.g.disponible : this.sin;
  }

  guardar(g: Grabacion): void {
    this.g = g;
  }

  /** Empieza otra prueba: la suya reemplaza a esta. */
  olvidar(): void {
    this.g = null;
    this.sin = SIN_PRUEBA_QUE_REPETIR;
  }

  /** Ya no vale (cambió el terreno, se abrió Vía o Mundo). Sin nada guardado, el motivo de antes sigue siendo el bueno. */
  soltar(causa: string): void {
    if (this.g) this.sin = repeticionCaducada(causa);
    this.g = null;
  }
}

const trozoRepeticion = crearTrozo('la repetición', () => import('../perezoso/repeticion'));

export function registrarRepeticion(ctx: Contexto): void {
  const { raiz, escena, entrada, esTactil } = ctx;
  const guarda = new GuardaRepeticion();
  const ponerEnMas = ponerRepeticionEnMas(document, () => entrada.pulsarUnaVez('repeticion', esTactil() ? 'toque' : 'raton'));
  const pintarMas = () => ponerEnMas(guarda.disponible, guarda.grabacion?.duracionS ?? 0);
  pintarMas();

  const enSuLugar = guardarLugar(raiz);
  let real: ReturnType<typeof crearRepeticion> | null = null;
  type Modulo = { crearRepeticion: typeof crearRepeticion };
  const crear = (m: Modulo) => (real ??= enSuLugar(() => m.crearRepeticion(ctx, guarda, pintarMas)));

  ctx.repeticion = {
    get abierta() {
      return !!real?.abierta;
    },
    get enPausa() {
      return !!real?.enPausa;
    },
    get detenida() {
      return !!real?.detenida;
    },
    atender(a, dtS) {
      if (real) return real.atender(a, dtS);
      if (a.pulsados.repeticion && !ctx.modoViaAbierto()) abrirTrozo(trozoRepeticion, (m) => crear(m) && !ctx.modoViaAbierto() && real!.abrir());
      return false;
    },
    cuadro: (dtS) => real?.cuadro(dtS),
    dtEnPausa: (dtS) => real?.dtEnPausa(dtS) ?? 0,
    cuadroPrueba: (ahoraMs) => real?.cuadroPrueba(ahoraMs),
    cerrar: () => real?.cerrar(),
    alEmpezarPrueba() {
      if (real) return real.alEmpezarPrueba();
      guarda.olvidar();
      pintarMas();
      // Sin red, se vuelve a pedir en la próxima prueba o al tocar «Repetición».
      trozoRepeticion.cargar().then(crear, () => undefined);
    },
    alVolverAlTaller(g) {
      if (real) return real.alVolverAlTaller(g);
      guarda.guardar(g);
      pintarMas();
    },
    soltar(causa) {
      if (real) return real.soltar(causa);
      guarda.soltar(causa);
      pintarMas();
    },
  };

  // Cambiar el terreno suelta lo grabado, lo pida quien lo pida («Clima y terreno», un desafío o dejarlo): todos pasan por aquí.
  const construirMundo = escena.construirMundo.bind(escena);
  escena.construirMundo = (e) => {
    ctx.repeticion?.soltar('cambiar el terreno');
    construirMundo(e);
  };
}
