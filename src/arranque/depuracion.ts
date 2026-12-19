// Arranque · gancho para las pruebas automáticas y la depuración (`window.__blocky`, sin efecto en el juego).
import { calcularHojaCarro } from '../stats/carro';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { puntosEnVehiculo } from '../vehiculo/geometria';
import type { Contexto } from './contexto';
import type { ViaParaPruebas } from './via';

export function registrarDepuracion(ctx: Contexto, via: ViaParaPruebas): void {
  const { escena, entrada, modelo, def, medidor, taller, editorVia, modoVia, pantallaConvoy, editorTecnico, panelTecnico } = ctx;
  (window as unknown as Record<string, unknown>).__blocky = {
    /** El estado de entrada, para que las pruebas pulsen botones de grupo (`botonTactil('grupoN', true)`). */
    entrada,
    estado: () => {
      const prueba = ctx.prueba;
      return {
        // F12 (pedido de BL-T12-CIERRE): con la pestaña Objetos de «Mundo» abierta, 'mundo'.
        modo: ctx.modoEscenario?.abierto ? 'mundo' : modoVia.abierto ? 'via' : prueba ? 'manejo' : 'taller',
        /** F8: la vía del modo «Vía» (la que va a la prueba), su estado en pantalla, sus fallos y si está cerrada. */
        via: { via: editorVia.via, estado: editorVia.estado, fallos: editorVia.fallos, cerrada: editorVia.cerrada, libres: editorVia.libres.length, herramienta: editorVia.herramienta },
        grafo: modelo.grafo,
        hoja: calcularHojaCarro(modelo.grafo, def),
        telemetria: prueba?.telemetria ?? null,
        balance: prueba?.balance ?? null,
        balanceCombustible: prueba?.balanceCombustible ?? null,
        fps: medidor.fps,
        candidata: taller.estadoCandidata,
        /** F9 (cierre de la tanda 3b): lo elegido, la herramienta abierta y su pestaña. */
        seleccion: { seleccion: taller.sel.seleccion, herramienta: taller.sel.herramienta, pestana: taller.sel.pestana },
        diagnostico: ctx.diagnostico,
        /** El estado de la lógica en el último paso (reglas, lecturas, mandos y modo), o `null` sin lógica o en el taller. */
        logica: prueba?.estadoLogica ?? null,
        /** F8 (cierre de la tanda 4): el convoy de la prueba (creaciones y enganches) y lo elegido en «Poner en la vía». */
        convoy: prueba?.convoy ?? null,
        erroresConvoy: prueba?.erroresConvoy ?? [],
        elegidasConvoy: pantallaConvoy.elegidasAhora,
      };
    },
    /** Dónde está en pantalla un punto de unión (o el centro de una pieza si no se da punto). */
    enPantalla: (uid: string, punto?: string) => {
      const p = modelo.vista.piezas.find((x) => x.uid === uid);
      const d = p && def(p.tipo);
      if (!p || !d) return null;
      if (!punto) return escena.aPantalla(p.posicion);
      const pt = puntosEnVehiculo(d, p).find((x) => x.id === punto);
      if (!pt) return null;
      // Un poco hacia adentro de la cara, para que el raycast toque esa cara.
      return escena.aPantalla(pt.posicion.clone().addScaledVector(pt.normal, -0.02));
    },
    escena,
    /** F8: el modo «Vía» para las pruebas: dónde queda en pantalla un punto del mundo o un extremo libre, y la vía guardada ya leída. */
    via: {
      aPantalla: (p: [number, number, number]) => escena.aPantalla(p),
      extremosEnPantalla: () => editorVia.libres.map((e) => ({ tramo: e.tramo, lado: e.lado, posicion: e.posicion, ...escena.aPantalla(e.posicion) })),
      cargada: via.cargada,
      guardarYa: via.guardarYa,
      triangulos: () => via.dibujoVia.triangulos,
      /** Un toque en el suelo en ese punto del mundo (como un dedo: apunta o marca, sin colocar). */
      tocarSuelo: (p: [number, number, number]) => modoVia.tocar(p, true),
    },
    /** F7: las capas de análisis (encendidas, túnel, objetos en la escena, piezas pintadas, etiquetas y los datos que se dibujan). */
    capas: () => ctx.capas?.resumen() ?? null,
    /** F10 (cierre de la tanda 5): el modo técnico (hoja y editor), el espejo y el encaje, para las pruebas de punta a punta. */
    tecnico: { panel: panelTecnico, editor: editorTecnico },
    f10: {
      espejo: () => ctx.espejo,
      ponerEspejo: ctx.ponerEspejo,
      modoEncaje: () => taller.modoEncaje,
      apoyoVisible: () => escena.apoyoVisible,
      /** BL-T11-DEUDA (ES5): el anillo «⟲N» del fantasma. */
      anilloNormalVisible: () => escena.anilloNormalVisible,
      planoEspejoVisible: () => escena.planoEspejoVisible,
      /** Abre un grafo como si se cargara un plano (un paso de deshacer), para preparar una prueba sin contar sus pasos. */
      abrirGrafo: (g: GrafoVehiculo) => {
        modelo.reemplazar(g);
        taller.refrescar();
      },
    },
  };
}
