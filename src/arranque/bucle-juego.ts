// Arranque · el bucle del juego (`src/bucle.ts`: paso fijo de física con acumulador y dibujo interpolado): lee la entrada cada cuadro, avanza la prueba,
// dibuja la escena y, cada 100 ms en la prueba, pone al día el HUD, el banco, el monitor de la lógica y el diagnóstico en vivo.
import { Bucle } from '../bucle';
import { diagnosticarPrueba, reiniciarDiagnosticoDePrueba } from '../diagnostico/diagnostico';
import { estadoPanelBanco } from '../ui/estado-banco';
import { avisoDeEvento, avisoDeObjeto, type AvisoBanda } from '../render/objetos-mundo';
import type { EventoCinta } from '../fisica/cinta';
import { SUELTOS_AVISO_FPS } from '../fisica/puras';
import type { SesionPrueba } from '../manejo/prueba';
import type { Contexto } from './contexto';
import { registrarAudio } from '../audio/registro';
import { registrarTelemetria } from '../telemetria/registro';
import { AVISO_SIN_MOTOR, avisoDeTransmision, avisoSinTransmision, MarchasUI, type AvisoTransmision, MOTIVO_SIN_CAMINO } from '../ui/marchas';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { faltaMotor, motorSinRuedas, propiosSinCamino } from '../transmision';
import { MOTIVO_REVERSA, MOTIVO_SIN_REVERSA } from '../manejo/marchas';
import type { Grabacion } from '../manejo/repeticion/grabadora';
import { AvisoQuieto, MotorPruebaUI, type EstadoMotorPrueba } from '../ui/motor-prueba';
import type { EstadosDeCuadro } from './motor-propio';
import { gancho } from '../ui/motor-propio/gancho';
import { conjuntoEnBanco } from './prueba';

/** F12: el aviso de banda A1 de un evento de la cinta (misma forma que los de los objetos). Pura. */
export function avisoDeCinta(ev: EventoCinta): AvisoBanda {
  return { tipo: ev.tipo, clave: `${ev.tipo}:${ev.cinta}`, titulo: ev.titulo, cifra: ev.cifra, queHacer: ev.queHacer, ...(ev.id ? { id: ev.id } : {}) };
}

/**
 * BL-T12-ARREGLOS (BL-F12-VIVO, umbral de A4): los FPS de base de este equipo, para que «Fluidez baja con sueltos» sea relativo (`umbralFpsSueltos`). La base es la
 * de la última prueba sin sueltos (o con menos de `SUELTOS_AVISO_FPS`), leída tras `ASENTAR_S` de prueba; mientras no hubo ninguna, los FPS del taller justo antes de
 * probar (el taller no corre física: esa base es algo más alta que la real, sin medir cuánto). Pura salvo su estado.
 */
export class BaseFps {
  static readonly ASENTAR_S = 2;
  private dePrueba = 0;
  private deTaller = 0;
  private enPruebaS = 0;
  private prueba: unknown = null;

  /** Un cuadro del taller (sin prueba). */
  taller(fps: number): void {
    this.prueba = null;
    this.enPruebaS = 0;
    if (fps > 0) this.deTaller = fps;
  }

  /** Un cuadro de la prueba `prueba` con `sueltos` sueltos en la física. */
  enPrueba(prueba: unknown, fps: number, dtS: number, sueltos: number): void {
    if (prueba !== this.prueba) {
      this.prueba = prueba;
      this.enPruebaS = 0;
    }
    this.enPruebaS += dtS;
    if (sueltos < SUELTOS_AVISO_FPS && fps > 0 && this.enPruebaS >= BaseFps.ASENTAR_S) this.dePrueba = fps;
  }

  /** La base: la de una prueba sin sueltos si hubo; si no, la del taller; 0 si no hay ninguna (umbral fijo de 50 FPS). */
  get fps(): number {
    return this.dePrueba || this.deTaller;
  }
}

/**
 * F12 (BL-T12-CIERRE): cada cuadro de la prueba, los objetos sueltos se dibujan en su pose, la física se entera de los FPS (aviso de fluidez) y los eventos
 * nuevos (objetos y cintas) y los avisos de lo que no apareció van a la banda. Sin `?f12` (sin objetos ni cintas en la física) no hace nada.
 */
function cuadroF12(ctx: Contexto, prueba: SesionPrueba, dtS: number, base: BaseFps): void {
  const objetos = prueba.sim.objetos;
  const banda = ctx.bandaAvisos;
  const modo = ctx.modoEscenario;
  const fpsBase = base.fps;
  base.enPrueba(prueba, ctx.medidor.fps, dtS, objetos?.sueltosEnPrueba ?? 0);
  if (objetos) {
    modo?.dibujo.ponerPoses(objetos.poses());
    objetos.informarFps(ctx.medidor.fps, dtS, fpsBase);
    if (banda) {
      for (const ev of objetos.tomarEventos()) banda.avisar(avisoDeEvento(ev));
      // «No aparece» y «mal armado» salen al crear los objetos (la banda no repite un aviso en la misma prueba).
      for (const a of objetos.avisos) if (a.motivo === 'no-aparece' || a.motivo === 'mal-armado') banda.avisar(avisoDeObjeto(a, modo?.editor.elementos ?? []));
    }
  }
  if (banda) for (const ev of prueba.sim.tomarEventosCinta()) banda.avisar(avisoDeCinta(ev));
  ctx.toquePrueba?.cuadro(prueba);
}

/** F17 (R1 a R7): lo que la pantalla dice de los motores armados de la prueba. */
function estadoDeMotores(ctx: Contexto, prueba: SesionPrueba, quieto: AvisoQuieto, ahoraMs: number): EstadoMotorPrueba {
  const vistas = ctx.escena.vistasDeMotores;
  const cerca = vistas.reduce<(typeof vistas)[number] | null>((m, v) => (m && m.fraccion >= v.fraccion ? m : v), null);
  const parado = vistas.length > 0 && !prueba.enBanco ? prueba.motorQuieto : null;
  return {
    conBoton: hayMotorPorVer(ctx),
    encendido: ctx.escena.verPorDentro,
    vista: cerca?.vista ?? null,
    quieto: parado,
    aviso: prueba.avisoMotor(quieto.toca(parado, ahoraMs)),
  };
}

/** «Ver por dentro» vale en la prueba, con un motor armado con piezas chicas. En el banco ya van siempre en corte. */
const hayMotorPorVer = (ctx: Contexto): boolean => !!ctx.prueba && !ctx.prueba.enBanco && ctx.escena.vistasDeMotores.some((m) => m.chico);

/**
 * F19 (D-179, `Marchas.md`): las marchas al manejar. La placa, sus botones, la lista y las teclas `.` `,` y Z piden a `prueba.marchas`; sin una caja de marchas en el vehículo no hay
 * placa y las teclas hacen lo de siempre. Devuelve lo que el bucle llama: en cada cuadro del HUD (null: fuera de la prueba) y en cada cuadro de la repetición.
 */
function registrarMarchas(ctx: Contexto): { hud: (prueba: SesionPrueba | null) => void; repeticion: () => void } {
  const { entrada, ui, def } = ctx;
  const deCaja = (p: SesionPrueba) => (p.telemetria.transmisiones ?? []).find((t) => t.marchas > 0);
  const pedir = (f: (p: SesionPrueba) => string | null) => {
    const p = ctx.prueba;
    const t = p && !ctx.repeticion?.detenida ? deCaja(p) : undefined;
    if (!p || !t) return;
    const motivo = t.falta ? MOTIVO_SIN_CAMINO : f(p);
    if (motivo) ui.aviso(motivo);
    pintar(p);
  };
  const pulsar = (b: 'marchaSubir' | 'marchaBajar') => () => entrada.pulsarUnaVez(b, ctx.esTactil() ? 'toque' : 'raton');
  const pantalla = new MarchasUI(ctx.raiz, {
    subir: pulsar('marchaSubir'),
    bajar: pulsar('marchaBajar'),
    poner: (n) => pedir((p) => p.marchas.pedir(n)),
    modo: (m) => pedir((p) => (p.marchas.fijarModo(m), null)),
    decir: (motivo) => ui.aviso(motivo),
    motivoReversa: MOTIVO_REVERSA,
    motivoSinReversa: MOTIVO_SIN_REVERSA,
  });
  entrada.fijarConsultaF19('marchas', () => !!ctx.prueba && !ctx.repeticion?.detenida && !!deCaja(ctx.prueba));
  entrada.oirBoton('marchaSubir', () => pedir((p) => p.marchas.pedir('subir')));
  entrada.oirBoton('marchaBajar', () => pedir((p) => p.marchas.pedir('bajar')));
  entrada.oirBoton('marchaModo', () => pedir((p) => (p.marchas.fijarModo(deCaja(p)!.modo === 'manual' ? 'automatico' : 'manual'), null)));
  mostrarEnAyuda('marchas');

  let grabacion: Grabacion | null = null;
  /** Lo que le falta a este carro para andar, si no tiene una transmisión que lo diga: no cambia durante la prueba. */
  let sinTransmision: AvisoTransmision | null = null;
  /** El aviso de por romperse que está a la vista y hasta cuándo se queda aunque ya no toque: uno de un instante no se alcanza a leer. */
  let cerca: { aviso: AvisoTransmision; hastaMs: number } | null = null;
  function pintar(prueba: SesionPrueba | null): void {
    const todas = prueba?.telemetria.transmisiones ?? [];
    let aviso = avisoDeTransmision(todas, (uid) => def(ctx.pruebaGrafo?.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.piezaTransmision?.papel, !!cerca, ctx.pruebaGrafo?.irrompible === true);
    // Un motor al que nada le lleva la fuerza a las ruedas no tiene transmisión que lo diga. En el banco no hace falta: ahí se prueba quieto.
    if (!aviso && prueba && !prueba.enBanco) aviso = sinTransmision;
    const ahora = performance.now();
    if (aviso?.tipo === 'cerca') cerca = { aviso, hastaMs: ahora + 1500 };
    else if (cerca && !aviso && todas.length && ahora < cerca.hastaMs) aviso = cerca.aviso;
    else cerca = null;
    const t = prueba ? deCaja(prueba) : undefined;
    const pide = t && prueba!.marchas.pedidaDe(t.motor);
    // Lo pedido se ve ya, sin esperar al paso siguiente de la física.
    if (prueba) aviso = gancho.de?.aviso(prueba, ctx.motorPropio?.estados ?? [], aviso) ?? aviso;
    pantalla.mostrar(t ? { t: pide ? { ...t, modo: pide.modo } : t, pedida: t.falta ? t.puesta : (pide?.pedida ?? t.puesta), rpmCorte: prueba!.marchas.rpmCorteDe(t.motor) ?? 0, parado: prueba!.marchas.parado, sinReversa: prueba!.marchas.sinReversaDe(t.motor) } : null, aviso);
  }
  return {
    hud(prueba) {
      if (prueba && grabacion !== prueba.grabacion) {
        grabacion = prueba.grabacion;
        cerca = null;
        const piezas = ctx.pruebaGrafo?.piezas ?? [];
        const deCamino = (prueba.telemetria.transmisiones ?? []).flatMap((t) => (t.falta ? [t.falta.pieza] : []));
        // F24 (D-205): junto a otro que sí anda, un motor propio sin transmisión también dice lo que le falta.
        const sinRuedas = motorSinRuedas(prueba.unido, def) ?? propiosSinCamino(prueba.unido, def)[0] ?? null;
        sinTransmision = avisoSinTransmision(sinRuedas) ?? (faltaMotor(prueba.unido, def) ? AVISO_SIN_MOTOR : null);
        if (sinRuedas) deCamino.push(sinRuedas.motor);
        ui.fijarPiezasTransmision(new Set([...deCamino, ...piezas.filter((p) => def(p.tipo)?.piezaTransmision).map((p) => p.uid)]));
      }
      pintar(prueba);
    },
    repeticion: () => pantalla.enRepeticion(grabacion?.marchaVista ?? null),
  };
}

export function registrarBucle(ctx: Contexto): void {
  const { raiz, escena, entrada, medidor, def, ui, taller, panelBanco, modoVia, pantallaConvoy, gestoGizmo } = ctx;
  let cuadro = 0;
  const baseFps = new BaseFps();
  // Lo puso `registrarMotorPropio`, que va antes en `main.ts`.
  const propios = ctx.motorPropio as EstadosDeCuadro;
  // BL-MJ-3: el sonido sigue a la telemetría en cada cuadro de dibujo (motor, viento, cinta y golpes).
  const sonarCuadro = registrarAudio(ctx);
  // BL-MJ-9: la telemetría muestrea la prueba cada 100 ms (búfer de 5 min) y pone al día su panel de gráficas.
  const telemetriaCuadro = registrarTelemetria(ctx);
  // F17: «Ver por dentro» y los avisos de los motores armados a mano.
  const motorUI = new MotorPruebaUI(raiz, {
    verPorDentro: () => entrada.pulsarUnaVez('verPorDentro', ctx.esTactil() ? 'toque' : 'raton'),
    alTaller: () => entrada.pulsarUnaVez('subirNivel', ctx.esTactil() ? 'toque' : 'raton'),
  });
  // F19: las marchas.
  const marchas = registrarMarchas(ctx);
  const quieto = new AvisoQuieto();
  let conMotorUI = false;
  let ultimoHud = 0;
  let aceleradorHud = 0;
  let aceleradorBanco = 0;
  const bucle = new Bucle({
    alCuadro: (dt) => {
      const a = entrada.leer(cuadro++);
      // F15 (D-132): con la repetición abierta, la entrada es toda de sus mandos; si no, Mayús + P o «Repetición» la abren.
      if (ctx.repeticion?.atender(a, dt)) return;
      aceleradorHud = a.ejes.acelerar;
      aceleradorBanco = a.ejes.aceleradorBanco;
      // Reaparecer olvida lo que el diagnóstico recuerda de la cuesta (la espera de 1 s de «Falta fuerza»).
      if (ctx.prueba && ctx.pruebaGrafo && a.pulsados.reiniciar) reiniciarDiagnosticoDePrueba(ctx.pruebaGrafo);
      // F12: reiniciar devuelve los objetos a su salida y sus avisos pueden volver a salir.
      if (ctx.prueba && a.pulsados.reiniciar) ctx.bandaAvisos?.vaciar();
      // F9: Esc o «◀ Taller» (`subirNivel`) corta el arrastre del gizmo y sale del modo Vía o de la prueba; en el taller lo baja un nivel el editor.
      if (a.pulsados.subirNivel) {
        if (gestoGizmo.asaActiva) gestoGizmo.cancelar('subirNivel');
        // BL-T14-CARGA (D-124): esperando la física para probar, Esc o «◀ Taller» cancelan la espera y se queda en el taller.
        if (ctx.cancelarCargaFisica()) return;
        // F12: en la pestaña Objetos, Esc cierra primero lo de más arriba (Mis escenarios, Ajustar, la ficha, lo elegido); sin nada, sale del mundo.
        if (ctx.modoEscenario?.abierto && ctx.modoEscenario.subirNivel()) return;
        if (ctx.modoViaAbierto()) return ctx.salirVia();
        if (ctx.prueba) return ctx.volverAlTaller();
      }
      // F8: V (o el botón Vía) abre o cierra el modo «Vía», también desde la prueba.
      if (a.pulsados.modoVia) {
        if (ctx.modoViaAbierto()) ctx.salirVia();
        else ctx.entrarVia();
        return;
      }
      const modoEsc = ctx.modoEscenario;
      if (modoEsc?.abierto) {
        // F12: con un objeto elegido, las flechas lo mueven (si no, giran la cámara), como en el taller F9.
        entrada.fijarHaySeleccion(!!modoEsc.editor.elegido);
        modoEsc.procesar(a, dt);
        return;
      }
      if (modoVia.abierto) {
        modoVia.procesar(a, dt);
        return;
      }
      ctx.capas?.procesar(a);
      if (a.pulsados.verPorDentro && hayMotorPorVer(ctx)) escena.alternarVerPorDentro();
      if (ctx.prueba) {
        // F15: en pausa al volver de la repetición, el vehículo no recibe mandos.
        if (!ctx.repeticion?.enPausa) ctx.prueba.fijarAcciones(a);
      }
      else taller.procesar(ctx.procesarSeleccionAmplia(a), dt);
    },
    alPaso: (dt) => {
      if (!ctx.repeticion?.detenida) ctx.prueba?.avanzar(dt);
    },
    alDibujar: (alfa, dt) => {
      const prueba = ctx.prueba;
      const vuelo = ctx.vuelo;
      const dibujoEnganches = ctx.dibujoEnganches;
      const ahora = performance.now();
      medidor.marcar(ahora);
      const repe = ctx.repeticion;
      // F24 (D-204): los motores propios de este cuadro, antes de que los lean el dibujo y el sonido. La repetición y la pausa no los mueven.
      propios.poner(prueba, !!repe?.detenida);
      if (repe?.abierta) {
        // F15: la escena la mueve el reproductor. Ni física, ni telemetría, ni avisos; el sonido calla solo.
        repe.cuadro(dt);
        marchas.repeticion();
        sonarCuadro(dt, 0);
        escena.dibujar();
        return;
      }
      // F17 (D-148): con la mesa abierta, el motor chico se ve en corte.
      escena.fijarCorteTaller(!!ctx.mesa?.conjunto);
      if (!prueba && conMotorUI) {
        conMotorUI = false;
        motorUI.mostrar(null);
        marchas.hud(null);
        gancho.de?.hud(null, []);
      }
      const enPausa = !!repe?.enPausa;
      // En pausa se dibuja el último paso, quieto (`alfa` seguiría moviéndose entre los dos últimos).
      if (repe && enPausa) dt = repe.dtEnPausa(dt);
      prueba?.dibujar(enPausa ? 1 : alfa, dt);
      // F12: los chevrones de las Cintas del vehículo corren en la prueba (quietas sin `?f12`: `escena.cintasQuietas`).
      if (prueba) escena.avanzarCintas(dt);
      if (prueba && dibujoEnganches) dibujoEnganches.actualizar(prueba.sim.puntosEnganches());
      ctx.capas?.actualizar(ahora);
      modoVia.cuadro();
      ctx.modoEscenario?.cuadro();
      sonarCuadro(dt, aceleradorHud);
      telemetriaCuadro(ahora);
      repe?.cuadroPrueba(ahora);
      if (prueba && enPausa) ctx.modoEscenario?.dibujo.ponerPoses(prueba.sim.objetos?.poses() ?? []);
      else if (prueba) cuadroF12(ctx, prueba, dt, baseFps);
      else if (ctx.f12) baseFps.taller(medidor.fps);
      ctx.cuadroGizmo();
      escena.moverMotoresPropios(propios.estados);
      escena.dibujar();
      ctx.seguirGizmo();
      if (prueba && ahora - ultimoHud > 100) {
        ultimoHud = ahora;
        ui.mostrarHUDVuelo(vuelo ? vuelo.leer(prueba.telemetria, prueba.balance, ahora, aceleradorHud) : null);
        ui.mostrarHUD(prueba.cifrasHUD(medidor.fps));
        conMotorUI = true;
        motorUI.mostrar(estadoDeMotores(ctx, prueba, quieto, ahora));
        marchas.hud(prueba);
        gancho.de?.hud(prueba, propios.estados);
        // F12: la banda de avisos sigue el borde de abajo del HUD (su alto cambia con sus avisos).
        ctx.bandaAvisos?.colocar();
        ctx.toquePrueba?.refrescar();
        if (prueba.convoy) pantallaConvoy.actualizar(prueba.telemetria.enganches ?? []);
        if (prueba.enBanco) {
          const b = prueba.banco;
          const mb = prueba.motorBanco;
          const tope = prueba.motorConTope;
          panelBanco.actualizar(
            estadoPanelBanco({
              telemetria: prueba.telemetria,
              tiempoS: prueba.tiempoS,
              motor:
                b && mb
                  ? { uid: b.uid, config: prueba.configMotorBanco!, resultado: b.resultado, vista: b.vista, freno: b.estadoFreno, cargaMaxNm: b.cargaMaxNm, bancadas: b.bancadas, rpm: mb.rpm, acelerador: aceleradorBanco, armado: prueba.bancoArmado, sinCarga: prueba.giraSinCarga }
                  : null,
              conTope: tope ? { rpm: tope.rpm, topeRpm: tope.tope!.rpm, mueve: tope.tope!.mueve, acelerador: aceleradorBanco } : null,
              deConjunto: conjuntoEnBanco() !== null,
            }),
          );
        }
        // Monitor de reglas, modo activo y «la regla manda» (D-38): `null` si el vehículo no tiene lógica.
        ui.mostrarEstadoLogica(prueba.estadoLogica);
        const pruebaGrafo = ctx.pruebaGrafo;
        const pruebaHoja = ctx.pruebaHoja;
        if (pruebaGrafo && pruebaHoja && !enPausa) {
          ctx.mostrarDiag(diagnosticarPrueba({ grafo: pruebaGrafo, unido: prueba.unido, def, telemetria: prueba.telemetria, hoja: pruebaHoja, acelerador: aceleradorHud, tiempoMs: ahora }));
        }
      }
    },
  });

  ctx.bucle = bucle;
  const redimensionar = () => escena.ajustarTamano();
  window.addEventListener('resize', redimensionar);
  redimensionar();
  bucle.iniciar();
}
