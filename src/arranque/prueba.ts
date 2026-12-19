// Arranque · manejo-vehiculo: entrar a la prueba («Probar ▶») y volver al taller. Probar no cambia el grafo (D-11): la física trabaja sobre una copia.
import type { PerfilEntrada } from '../contratos/entrada';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { diagnosticarTaller, reiniciarDiagnosticoDePrueba } from '../diagnostico/diagnostico';
import { esUnionDeMecanismo, rotulasEntreRuedas } from '../fisica/simulacion';
import { puedeManejarse, tipoVehiculoDe, usaJoystick } from '../manejo/ordenes';
import { SesionPrueba } from '../manejo/prueba';
import { DibujoEnganches } from '../render/enganche';
import { avisoCintaQuieta } from '../render/objetos-mundo';
import { mecanismosEnVivo } from '../rendimiento/ajustes';
import { calcularHojaCarro } from '../stats/carro';
import { masaGrafoKg, textoPlacaTren } from '../ui/convoy';
import { crearSeguidorAvisos, crearSeguidorVuelo } from '../ui/hud-vuelo';
import type { Contexto } from './contexto';

export function registrarPrueba(ctx: Contexto): void {
  const { lienzo, escena, entrada, tactil, modelo, def, ui, taller, camaraUI, panelBanco, editorVia, modoViaUI, pantallaConvoy, esTactil } = ctx;
  /**
   * D-78: cuántos mecanismos quedan rígidos en esta prueba porque «Mecanismos en vivo» está apagado. La prueba dice si quedó alguno
   * (`SesionPrueba.mecanismosQuedanRigidos`, BL-T8-VIA); la cuenta descuenta las rótulas entre partes con ruedas propias (los vagones), que se simulan siempre.
   */
  function mecanismosRigidos(sesion: SesionPrueba, g: GrafoVehiculo): number {
    if (!sesion.mecanismosQuedanRigidos) return 0;
    const vivas = rotulasEntreRuedas(g, def);
    return Math.max(1, g.uniones.filter((u) => esUnionDeMecanismo(u, g, def) && !vivas.has(u.uid)).length);
  }

  const perfil = (modo: PerfilEntrada['modo'], vehiculo: PerfilEntrada['vehiculo'] = 'tierra'): PerfilEntrada => ({ modo, vehiculo });

  function entrarPrueba(): void {
    const g = modelo.grafo;
    // F8 (`ModoVia.md`, V1): «Probar ▶» con un tren y sin vía abre el modo «Vía» vacío.
    if (editorVia.via.tramos.length === 0 && g.piezas.some((p) => p.tipo === 'rueda-tren' || def(p.tipo)?.categoria === 'rueda-tren')) {
      ctx.entrarVia();
      ui.aviso('Tu tren necesita vía: arma una con Recto, Curva o Pendiente y toca «Probar en la vía».');
      return;
    }
    let escenario = ctx.escenarioDePrueba();
    // F12 (BL-T12-CIERRE, D-110): con `?f12`, el escenario armado abierto (sueltos, cintas, empujadores) se suma a la geometría de esta prueba como copia (D-11).
    const modoEsc = ctx.f12 ? ctx.modoEscenario : null;
    if (modoEsc) {
      const armados = modoEsc.elementosParaPrueba();
      if (armados.length > 0) escenario = { ...escenario, geometria: [...escenario.geometria, ...armados] };
    }
    const ok = puedeManejarse(g, def, escenario);
    if (!ok.ok) {
      ui.aviso(ok.motivo, 'mal');
      return;
    }
    // BL-T9-CIERRE (BL-F9-VIVO 1): la hoja de herramienta abierta (Modelar, Conectar, Ajustar) y lo elegido no pasan a la prueba: la hoja tapaba el
    // freno y el joystick. Se cierra la hoja y se suelta la selección, como al entrar al modo Vía.
    taller.soltarTodo();
    taller.activar(false);
    // Con un propulsor el perfil es de cohete: aparece el segundo joystick (cabeceo y guiñada) y las teclas de vuelo (D-27).
    entrada.cambiarPerfil(perfil('manejo', tipoVehiculoDe(g, def)));
    // BL-MEC: «Mecanismos en vivo» (ajuste de rendimiento) mueve los mecanismos armados también fuera del banco.
    // F8 (cierre de la tanda 3): la vía del modo «Vía» va a la prueba por `opciones.via`; la prueba la copia (D-11) y pone el tren sobre ella.
    // F8 (cierre de la tanda 4): con vagones elegidos en «Poner en la vía», el escenario lleva el convoy y la prueba lee sus planos (copias, D-11).
    const convoy = ctx.convoyDePrueba(escenario, g);
    if (pantallaConvoy.elegidasAhora.length > 0 && escenario.via && !convoy) ui.aviso('Los vagones elegidos no caben en esta vía: pruebas tu creación sola.', 'mal');
    if (convoy) escenario = { ...escenario, convoy };
    // F12: `f12` llega a `SimulacionVehiculo` por las opciones de la prueba (`SesionPrueba` las pasa enteras a la física).
    const opcionesPrueba = {
      mecanismosEnVivo: mecanismosEnVivo(),
      ...(escenario.via ? { via: escenario.via } : {}),
      planos: (id: string) => ctx.planosConvoy.get(id)?.vehiculo.grafo ?? null,
      f12: ctx.f12,
    };
    const prueba = new SesionPrueba(g, def, escenario, escena, (t) => ui.aviso(t), opcionesPrueba);
    if (modoEsc) {
      // Los objetos se dibujan desde su lugar de salida; el bucle los mueve con la física cada cuadro.
      modoEsc.dibujo.mostrar(true);
      modoEsc.dibujo.dibujar(modoEsc.editor.elementos, null);
    }
    ctx.bandaAvisos?.vaciar();
    // D-108: sin `?f12` una Cinta del vehículo pesa y choca, pero no mueve nada: se dice en la banda (A6).
    if (!ctx.f12 && g.piezas.some((p) => !!def(p.tipo)?.cinta)) ctx.bandaAvisos?.avisar(avisoCintaQuieta());
    ctx.prueba = prueba;
    if (convoy && prueba.convoy) {
      pantallaConvoy.empezarPrueba(convoy, prueba.convoy);
      ctx.dibujoEnganches = new DibujoEnganches(escena.scene);
    } else {
      if (prueba.erroresConvoy.length > 0) ui.aviso(`El tren no se armó (${prueba.erroresConvoy[0]}): pruebas tu creación sola.`, 'mal');
      // BL-T8-CIERRE (BL-F8-VIVO 3): en la vía, la placa sale también con la creación sola (y sus cuerpos, si lleva rótulas: `TrenEnVia.md` T4).
      if (escenario.via) pantallaConvoy.mostrarPlaca(textoPlacaTren([{ masaKg: masaGrafoKg(g, def) }], ctx.cuerposDeTren(prueba, g)));
    }
    ctx.pruebaGrafo = g;
    ctx.pruebaHoja = calcularHojaCarro(g, def);
    reiniciarDiagnosticoDePrueba(g);
    ctx.mostrarDiag(null);
    // El monitor de la lógica (D-38) empieza en «—»; cada 100 ms recibe el `EstadoLogica` del intérprete.
    ui.mostrarEstadoLogica(null);
    ctx.vuelo = crearSeguidorVuelo(g, def);
    // Un vehículo sin propulsor ni motor de cilindros (un carro eléctrico) no tiene HUD de vuelo, pero sí los avisos de la física (D-31, D-32).
    ctx.vuelo ??= crearSeguidorAvisos(g, def);
    ctx.bucle.reiniciarAcumulador();
    ui.fijarModo('manejo');
    modoViaUI.fijarModoJuego('manejo');
    modoViaUI.mostrarAvisoRigidos(mecanismosRigidos(prueba, g));
    camaraUI.mostrar(false);
    ctx.capas?.fijarModo('manejo');
    // En el banco (D-44), un mecanismo sin ruedas ni motores se manda solo con los botones de grupo: sin joystick ni freno (Distribucion.md D8).
    // F6 (`BancoMotor.md`, Controles): un motor anclado solo tampoco tiene joystick ni freno: el gas va en la barra «Acelerador» y el freno es el del dinamómetro.
    const soloMotor = !!prueba.banco && !g.piezas.some((p) => ['rueda', 'rueda-tren', 'propulsor'].includes(def(p.tipo)?.categoria ?? ''));
    tactil.mostrar(esTactil(), { sinMarcha: !!escenario.banco && (!usaJoystick(g, def) || soloMotor) });
    ctx.pintarSeleccion();
    lienzo.focus();
  }

  function volverAlTaller(): void {
    const prueba = ctx.prueba;
    if (!prueba) return;
    prueba.salir();
    pantallaConvoy.salirPrueba();
    ctx.toquePrueba?.salir();
    // F12: la banda se vacía y los objetos vuelven a dibujarse en su lugar de salida (la prueba los movía; el escenario no cambió, D-11).
    ctx.bandaAvisos?.vaciar();
    const modoEsc = ctx.modoEscenario;
    if (modoEsc) {
      modoEsc.dibujo.quitarTodo();
      modoEsc.dibujo.dibujar(modoEsc.editor.elementos, null);
    }
    ctx.dibujoEnganches?.quitar();
    ctx.dibujoEnganches = null;
    panelBanco.actualizar(null);
    entrada.fijarEje('aceleradorBanco', 0, 'ninguna');
    if (ctx.pruebaGrafo) reiniciarDiagnosticoDePrueba(ctx.pruebaGrafo);
    ctx.prueba = null;
    ctx.pruebaGrafo = null;
    ctx.pruebaHoja = null;
    ctx.vuelo = null;
    ui.mostrarEstadoLogica(null);
    entrada.cambiarPerfil(perfil('taller'));
    tactil.mostrar(false);
    escena.fijarCielo(ctx.escenario.franjasAltitud[0]!.colorCielo);
    ui.fijarModo('taller');
    modoViaUI.fijarModoJuego('taller');
    camaraUI.mostrar(true);
    ctx.capas?.fijarModo('taller');
    taller.activar(true);
    taller.refrescar();
    ctx.mostrarDiag(diagnosticarTaller(modelo.grafo, def, calcularHojaCarro(modelo.grafo, def)));
    ctx.pintarSeleccion();
  }
  ctx.entrarPrueba = entrarPrueba;
  ctx.volverAlTaller = volverAlTaller;
  // BL-MJ-5 (H5): P prueba desde el taller, como «Probar ▶» (la tecla solo está en la tabla del taller; en la prueba, P sigue pausando el banco).
  // Esc ya volvía: `subirNivel` en la prueba llama a `volverAlTaller` (bucle-juego.ts).
  entrada.oirBoton('probar', () => {
    if (!ctx.prueba) entrarPrueba();
  });
}
