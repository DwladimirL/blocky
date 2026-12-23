// Arranque · repeticion-prueba (F15, BL-T15-REPETICION, D-129 a D-134): une la grabación de la prueba, el reproductor y su pantalla. Abre y cierra la repetición desde
// la prueba y desde el taller, guarda la grabación al volver al taller y la suelta cuando ya no vale, y deja la prueba en pausa al volver. Ver no escribe el grafo (D-11).
import { accionesVacias, type AccionesEntrada, type BotonEntrada } from '../contratos/entrada';
import {
  repeticionCaducada,
  SALTO_REPETICION_S,
  SIN_PRUEBA_QUE_REPETIR,
  VELOCIDADES_REPETICION,
  type DisponibilidadRepeticion,
  type EstadoRepeticion,
  type OrdenRepeticion,
} from '../contratos/repeticion';
import { PASO_FISICA_S } from '../fisica/constantes';
import type { Grabacion } from '../manejo/repeticion/grabadora';
import { ReproductorRepeticion } from '../manejo/repeticion/reproductor';
import { DibujoEnganches } from '../render/enganche';
import { ponerRepeticionEnMas } from '../ui/barra-contextual';
import { camaraQueSigue, RepeticionUI } from '../ui/repeticion';
import { SIN_RESERVA, type Reserva } from '../ui/zona-libre';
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

/** La orden de cada botón de la repetición, según cómo está. null: ese botón no es una orden (o no cambia nada). Pura. */
export function ordenDeBoton(b: BotonEntrada, e: EstadoRepeticion): OrdenRepeticion | null {
  const velocidad = (paso: 1 | -1): OrdenRepeticion | null => {
    const v = VELOCIDADES_REPETICION[VELOCIDADES_REPETICION.indexOf(e.velocidad) + paso];
    return v === undefined ? null : { orden: 'velocidad', velocidad: v };
  };
  switch (b) {
    case 'subirNivel':
      return { orden: 'cerrar' };
    case 'repeticionMarcha':
      return { orden: e.enMarcha ? 'pausar' : 'reproducir' };
    case 'repeticionAtras':
      return { orden: 'saltar', segundos: -SALTO_REPETICION_S };
    case 'repeticionAdelante':
      return { orden: 'saltar', segundos: SALTO_REPETICION_S };
    case 'repeticionCuadroAtras':
      return { orden: 'saltar-muestras', muestras: -1 };
    case 'repeticionCuadroAdelante':
      return { orden: 'saltar-muestras', muestras: 1 };
    case 'repeticionLenta':
      return velocidad(1);
    case 'repeticionRapida':
      return velocidad(-1);
    case 'camaraSiguiente':
      return { orden: 'camara', camara: camaraQueSigue(e.camaras, e.camara) };
    default:
      return null;
  }
}

/** Los botones que se leen con la repetición abierta. Salir va al final: lo demás del mismo cuadro ya no importa. */
const BOTONES_ABIERTA = [
  'repeticionMarcha',
  'repeticionAtras',
  'repeticionAdelante',
  'repeticionCuadroAtras',
  'repeticionCuadroAdelante',
  'repeticionLenta',
  'repeticionRapida',
  'camaraSiguiente',
  'subirNivel',
] as const satisfies readonly BotonEntrada[];

/** Un toque en la escena que se mueve menos de esto, en px, no es un arrastre: la cámara queda como estaba. */
const TOQUE_PX = 6;
/** Cada cuánto se recoloca lo de la prueba, en ms. */
const REFRESCO_MS = 100;
/** Cuánto se deja mover la cámara tras reaparecer en pausa, en s. */
const ASENTAR_CAMARA_S = 1.5;
/** Lo de arriba en la prueba y en el taller: las placas van debajo. */
const DE_ARRIBA = '.bl-barra, .bl-hud, [data-prueba="aviso12"], [data-prueba="lectura-objeto"]';

function bajoLoDeArriba(raiz: HTMLElement): number {
  let abajo = 0;
  for (const e of raiz.querySelectorAll<HTMLElement>(DE_ARRIBA)) {
    if (e.closest('[hidden]')) continue;
    const r = e.getBoundingClientRect();
    if (r.height > 0) abajo = Math.max(abajo, r.bottom);
  }
  return abajo;
}

export function registrarRepeticion(ctx: Contexto): void {
  const { raiz, lienzo, escena, entrada, taller, ui, esTactil } = ctx;
  const guarda = new GuardaRepeticion();
  let repro: ReproductorRepeticion | null = null;
  let enPausa = false;
  let asentarS = 0;
  /** Los enganches que se dibujan aquí al abrir desde el taller (la prueba ya tiene los suyos). */
  let enganchesPropios: DibujoEnganches | null = null;
  let reservaTaller: Reserva | null = null;
  let corriaAlArrastrar = false;
  let ultimoRefrescoMs = -Infinity;

  const ordenar = (o: OrdenRepeticion): boolean => {
    if (!repro) return false;
    const hecho = repro.ordenar(o);
    // «Cerrar» la cierra; un fallo al mostrarla, también.
    if (!repro.abierta) terminar();
    return hecho;
  };

  const pantalla = new RepeticionUI(raiz, {
    pulsar: (b) => entrada.pulsarUnaVez(b, esTactil() ? 'toque' : 'raton'),
    irA: (instanteS) => ordenar({ orden: 'ir-a', instanteS }),
    arrastrar: (si) => {
      if (!repro) return;
      const e = repro.estado;
      if (si) {
        corriaAlArrastrar = e.enMarcha;
        ordenar({ orden: 'pausar' });
      } else if (corriaAlArrastrar && !e.alFinal) ordenar({ orden: 'reproducir' });
    },
    velocidad: (velocidad) => ordenar({ orden: 'velocidad', velocidad }),
    camara: (camara) => ordenar({ orden: 'camara', camara }),
  });
  const ponerEnMas = ponerRepeticionEnMas(document, () => entrada.pulsarUnaVez('repeticion', esTactil() ? 'toque' : 'raton'));
  const pintarMas = () => ponerEnMas(guarda.disponible, guarda.grabacion?.duracionS ?? 0);
  pintarMas();

  function ponerPausa(si: boolean): void {
    enPausa = si;
    asentarS = 0;
    entrada.fijarPausa(si);
    pantalla.mostrarPausa(si);
    escena.pausarParticulas(si);
    if (!si) ctx.bucle.reiniciarAcumulador();
  }

  /** Cómo queda la prueba al volver de la repetición: donde estaba, con los mandos sueltos y en pausa hasta «▶ Seguir». Para que siga sola, quitar `ponerPausa`. */
  function volverALaPrueba(): void {
    entrada.soltarTodo();
    ctx.bucle.reiniciarAcumulador();
    ponerPausa(true);
  }

  function abrir(): void {
    const { prueba } = ctx;
    const desde = prueba ? 'prueba' : 'taller';
    const g = prueba ? prueba.grabacion : guarda.grabacion;
    const d = g ? g.disponible : guarda.disponible;
    if (!g || !d.ok) {
      pantalla.colocarPlacas(bajoLoDeArriba(raiz) + 8);
      pantalla.motivo(d.ok ? null : d.texto);
      return;
    }
    // Esperando la física para probar (D-124): ver la repetición cancela la espera.
    ctx.cancelarCargaFisica();
    const mundo = ctx.modoEscenario?.dibujo ?? null;
    if (desde === 'taller') {
      taller.soltarTodo();
      taller.activar(false);
      if (g.enganches.length > 0) enganchesPropios = new DibujoEnganches(escena.scene);
      mundo?.mostrar(true);
      // Los paneles del taller se esconden: la vista se centra en la pantalla entera.
      reservaTaller = escena.zonaReservada;
      escena.reservarEspacio(0, 0);
    }
    // F17: los motores de una prueba en el banco van en corte también al repetirla.
    escena.motoresEnCorte = !!g.escenario.banco;
    repro = new ReproductorRepeticion(g, { escena, objetos: mundo, enganches: enganchesPropios ?? ctx.dibujoEnganches });
    entrada.fijarRepeticion(true);
    pantalla.mostrarPausa(false);
    pantalla.abrir(desde, esTactil());
    lienzo.focus({ preventScroll: true });
    if (ordenar({ orden: 'abrir', desde })) pantalla.pintar(repro.estado);
  }

  /** Se cerró (Esc, «◀ Volver…» o un fallo): vuelve lo que había. */
  function terminar(): void {
    if (!repro) return;
    const { fallo } = repro.estado;
    repro = null;
    entrada.fijarRepeticion(false);
    pantalla.cerrar();
    if (ctx.prueba) volverALaPrueba();
    else {
      enganchesPropios?.quitar();
      enganchesPropios = null;
      const modo = ctx.modoEscenario;
      if (modo) {
        // Los objetos vuelven a su lugar de salida, como al volver de la prueba.
        modo.dibujo.quitarTodo();
        modo.dibujo.dibujar(modo.editor.elementos, null);
      }
      const r = reservaTaller ?? SIN_RESERVA;
      escena.reservarEspacio(r.arriba, r.abajo, r.izquierda, r.derecha);
      taller.activar(true);
      taller.refrescar();
      ctx.pintarSeleccion();
    }
    lienzo.focus({ preventScroll: true });
    if (fallo) ui.aviso(fallo, 'mal');
  }

  /** Reaparecer en pausa: un solo paso de física, sin mandos, y sigue en pausa. */
  function reaparecerEnPausa(a: AccionesEntrada): void {
    const solo = accionesVacias(a.perfil, a.cuadro);
    solo.pulsados.reiniciar = true;
    solo.botones.reiniciar = true;
    ctx.prueba?.fijarAcciones(solo);
    ctx.prueba?.avanzar(PASO_FISICA_S);
    asentarS = ASENTAR_CAMARA_S;
  }

  /** Mover la cámara a mano en Persecución o en Pieza pasa a Libre, desde el ángulo que había. */
  const pasarALibre = (): void => {
    if (repro && repro.estado.camara.tipo !== 'libre') ordenar({ orden: 'camara', camara: { tipo: 'libre' } });
  };

  ctx.repeticion = {
    get abierta() {
      return repro !== null;
    },
    get enPausa() {
      return enPausa;
    },
    get detenida() {
      return repro !== null || enPausa;
    },
    atender(a, dtS) {
      if (!repro) {
        if (a.pulsados.repeticion && !ctx.modoViaAbierto()) {
          abrir();
          return repro !== null;
        }
        if (enPausa && a.pulsados.reiniciar) reaparecerEnPausa(a);
        if (enPausa && a.pulsados.seguirPrueba) ponerPausa(false);
        return false;
      }
      const { camaraX, camaraY } = a.ejes;
      if (camaraX !== 0 || camaraY !== 0) {
        pasarALibre();
        escena.girarRepeticion(camaraX, camaraY, dtS);
      }
      escena.acercarRepeticion(Number(a.botones.repeticionAcercar) - Number(a.botones.repeticionAlejar), dtS);
      for (const b of BOTONES_ABIERTA) {
        const o = a.pulsados[b] && repro ? ordenDeBoton(b, repro.estado) : null;
        if (o) ordenar(o);
      }
      return true;
    },
    cuadro(dtS) {
      if (!repro) return;
      repro.cuadro(dtS);
      if (repro.abierta) pantalla.pintar(repro.estado);
      else terminar();
    },
    dtEnPausa(dtS) {
      if (asentarS <= 0) return 0;
      asentarS -= dtS;
      return dtS;
    },
    cuadroPrueba(ahoraMs) {
      if (ahoraMs - ultimoRefrescoMs < REFRESCO_MS) return;
      ultimoRefrescoMs = ahoraMs;
      const { prueba } = ctx;
      if (!prueba) return pantalla.mostrarBoton(null);
      // Encima de «Gráficas», que ya se coloca sola bajo el HUD (`src/telemetria/registro.ts`); aquí también se le dice cuánto alto calculó.
      // F17: arriba de los dos va «Ver por dentro» cuando hay un motor armado con piezas chicas (`src/ui/motor-prueba.ts`), y «Repetición» baja un puesto.
      const dentro = raiz.querySelector<HTMLElement>('.bl-ver-dentro:not([hidden])');
      const poner = (izquierda: string, arriba: string) => {
        if (dentro) Object.assign(dentro.style, { left: izquierda, top: arriba });
        pantalla.mostrarBoton(prueba.grabacion.disponible, { izquierda, arriba: dentro ? `calc(${arriba} + var(--touch-min) + var(--space-2))` : arriba });
      };
      const graficas = document.querySelector<HTMLElement>('.bl-telemetria--prueba');
      if (graficas) {
        graficas.style.setProperty('--bl-telemetria-alto', graficas.querySelector<HTMLElement>('.bl-telemetria__cuerpo')?.style.maxHeight || 'calc(100vh - 140px)');
        poner(graficas.style.left || '8px', graficas.style.top || '0px');
      } else poner('8px', `${bajoLoDeArriba(raiz) + 8}px`);
      pantalla.colocarPlacas(bajoLoDeArriba(raiz) + 8);
    },
    cerrar() {
      if (repro) ordenar({ orden: 'cerrar' });
    },
    alEmpezarPrueba() {
      if (repro) ordenar({ orden: 'cerrar' });
      if (enPausa) ponerPausa(false);
      guarda.olvidar();
      pantalla.motivo(null);
      pintarMas();
    },
    alVolverAlTaller(g) {
      if (repro) ordenar({ orden: 'cerrar' });
      if (enPausa) ponerPausa(false);
      pantalla.mostrarBoton(null);
      pantalla.motivo(null);
      guarda.guardar(g);
      pintarMas();
    },
    soltar(causa) {
      if (repro && !ctx.prueba) ordenar({ orden: 'cerrar' });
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

  conectarEscena(lienzo, {
    alEmpezar: () => {
      const antes = repro?.estado.camara;
      if (!antes || antes.tipo === 'libre') return null;
      pasarALibre();
      return () => void ordenar({ orden: 'camara', camara: antes });
    },
  });
}

/**
 * Arrastrar la escena en Persecución o Pieza pasa a Libre. Se oye en la fase de captura de la ventana: cuando `OrbitControls` recibe el mismo `pointerdown`, ya está
 * encendido y el gesto es suyo desde el principio. Si resulta un toque sin arrastre, vuelve la cámara de antes (`deshacer`).
 */
function conectarEscena(lienzo: HTMLElement, m: { alEmpezar: () => (() => void) | null }): void {
  let gesto: { id: number; x: number; y: number; deshacer: () => void } | null = null;
  window.addEventListener(
    'pointerdown',
    (e) => {
      // Otro dedo: ya es un gesto de cámara.
      if (gesto) gesto = null;
      else if (e.target === lienzo) {
        const deshacer = m.alEmpezar();
        if (deshacer) gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, deshacer };
      }
    },
    { capture: true },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (gesto && e.pointerId === gesto.id && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > TOQUE_PX) gesto = null;
    },
    { capture: true },
  );
  window.addEventListener('pointerup', (e) => {
    if (gesto?.id !== e.pointerId) return;
    gesto.deshacer();
    gesto = null;
  });
}
