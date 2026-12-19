// Arranque · el bucle del juego (`src/bucle.ts`: paso fijo de física con acumulador y dibujo interpolado): lee la entrada cada cuadro, avanza la prueba,
// dibuja la escena y, cada 100 ms en la prueba, pone al día el HUD, el banco, el monitor de la lógica y el diagnóstico en vivo.
import { Bucle } from '../bucle';
import { diagnosticarPrueba, reiniciarDiagnosticoDePrueba } from '../diagnostico/diagnostico';
import { estadoPanelBanco } from '../ui/estado-banco';
import type { Contexto } from './contexto';

export function registrarBucle(ctx: Contexto): void {
  const { escena, escenario, entrada, medidor, def, ui, taller, panelBanco, modoVia, pantallaConvoy, gestoGizmo } = ctx;
  let cuadro = 0;
  let ultimoHud = 0;
  let aceleradorHud = 0;
  let aceleradorBanco = 0;
  const bucle = new Bucle({
    alCuadro: (dt) => {
      const a = entrada.leer(cuadro++);
      aceleradorHud = a.ejes.acelerar;
      aceleradorBanco = a.ejes.aceleradorBanco;
      // Reaparecer olvida lo que el diagnóstico recuerda de la cuesta (la espera de 1 s de «Falta fuerza»).
      if (ctx.prueba && ctx.pruebaGrafo && a.pulsados.reiniciar) reiniciarDiagnosticoDePrueba(ctx.pruebaGrafo);
      // F9: Esc o «◀ Taller» (`subirNivel`) corta el arrastre del gizmo y sale del modo Vía o de la prueba; en el taller lo baja un nivel el editor.
      if (a.pulsados.subirNivel) {
        if (gestoGizmo.asaActiva) gestoGizmo.cancelar('subirNivel');
        if (modoVia.abierto) return ctx.salirVia();
        if (ctx.prueba) return ctx.volverAlTaller();
      }
      // F8: V (o el botón Vía) abre o cierra el modo «Vía», también desde la prueba.
      if (a.pulsados.modoVia) {
        if (modoVia.abierto) ctx.salirVia();
        else ctx.entrarVia();
        return;
      }
      if (modoVia.abierto) {
        modoVia.procesar(a, dt);
        return;
      }
      ctx.capas?.procesar(a);
      if (ctx.prueba) ctx.prueba.fijarAcciones(a);
      else taller.procesar(ctx.procesarSeleccionAmplia(a), dt);
    },
    alPaso: (dt) => ctx.prueba?.avanzar(dt),
    alDibujar: (alfa, dt) => {
      const prueba = ctx.prueba;
      const vuelo = ctx.vuelo;
      const dibujoEnganches = ctx.dibujoEnganches;
      const ahora = performance.now();
      medidor.marcar(ahora);
      prueba?.dibujar(alfa, dt);
      if (prueba && dibujoEnganches) dibujoEnganches.actualizar(prueba.sim.puntosEnganches());
      ctx.capas?.actualizar(ahora);
      modoVia.cuadro();
      ctx.cuadroGizmo();
      escena.dibujar();
      ctx.seguirGizmo();
      if (prueba && ahora - ultimoHud > 100) {
        ultimoHud = ahora;
        ui.mostrarHUDVuelo(vuelo ? vuelo.leer(prueba.telemetria, prueba.balance, ahora, aceleradorHud) : null);
        ui.mostrarHUD(prueba.cifrasHUD(medidor.fps));
        if (prueba.convoy) pantallaConvoy.actualizar(prueba.telemetria.enganches ?? []);
        if (escenario.banco) {
          const b = prueba.banco;
          const mb = prueba.motorBanco;
          panelBanco.actualizar(
            estadoPanelBanco({
              telemetria: prueba.telemetria,
              tiempoS: prueba.tiempoS,
              motor:
                b && mb
                  ? { uid: b.uid, config: prueba.configMotorBanco!, resultado: b.resultado, vista: b.vista, freno: b.estadoFreno, cargaMaxNm: b.cargaMaxNm, bancadas: b.bancadas, rpm: mb.rpm, acelerador: aceleradorBanco }
                  : null,
            }),
          );
        }
        // Monitor de reglas, modo activo y «la regla manda» (D-38): `null` si el vehículo no tiene lógica.
        ui.mostrarEstadoLogica(prueba.estadoLogica);
        const pruebaGrafo = ctx.pruebaGrafo;
        const pruebaHoja = ctx.pruebaHoja;
        if (pruebaGrafo && pruebaHoja) {
          ctx.mostrarDiag(diagnosticarPrueba({ grafo: pruebaGrafo, def, telemetria: prueba.telemetria, hoja: pruebaHoja, acelerador: aceleradorHud, tiempoMs: ahora }));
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
