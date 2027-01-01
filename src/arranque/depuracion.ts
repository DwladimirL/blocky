// Arranque · gancho para las pruebas automáticas y la depuración (`window.__blocky`, sin efecto en el juego).
import { calcularHojaCarro } from '../stats/carro';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { puntosEnVehiculo } from '../vehiculo/geometria';
import type { Contexto } from './contexto';
import type { ViaParaPruebas } from './via';
import { CLAVE_RESCATE, textoRescate } from '../planos/autoguardado';
import { crearPlano } from '../planos/almacen';
import { instalarEnConsola, registro } from '../estabilidad/registro';
import { instalarCaptura } from '../estabilidad/captura';
import { banderasDeDireccion } from '../estabilidad/informe';
import { crearVigia } from '../estabilidad/vigia';
import { mostrarPlacaFallo, type PlacaFallo } from '../ui/fallo';
import { todoCargado } from '../perezoso/cargador';
import paquete from '../../package.json';

/** Clave de `localStorage` donde queda el vehículo al fallar (copia síncrona: se escribe aunque la página no aguante mucho más). Vive en `autoguardado.ts` (BL-VR-10), que la lee al abrir. */
export { CLAVE_RESCATE };
/** Nombre del plano que se guarda en «Planos» al fallar (se sobrescribe cada vez). */
export const NOMBRE_PLANO_RESCATE = 'Rescate (antes del fallo)';

/**
 * BL-MJ-7: si algo falla, el vehículo se guarda ANTES de avisar (copia en `localStorage` y plano «Rescate» en «Planos»)
 * y sale la placa «Algo falló · Seguir · Recargar · Copiar informe». Devuelve el vigía para las pruebas.
 */
function registrarEstabilidad(ctx: Contexto) {
  const { modelo, almacen, escena } = ctx;
  instalarEnConsola();
  let placa: PlacaFallo | null = null;
  /** El kit a medio armar, para seguirlo después. Si el fallo es suyo, se guarda el vehículo sin él. */
  const kitAMedias = () => {
    try {
      return ctx.kit?.armando ?? null;
    } catch {
      return null;
    }
  };
  const vigia = crearVigia({
    guardar: () => {
      const grafo = modelo.grafo;
      if (!grafo.piezas.length) return 'no había piezas que guardar';
      const armando = kitAMedias();
      let copia = true;
      try {
        // BL-VR-10: con la hora, para que al abrir se compare con lo autoguardado.
        localStorage.setItem(CLAVE_RESCATE, textoRescate(grafo, new Date().toISOString(), armando));
      } catch (e) {
        copia = false;
        registro.anotar('warn', `[rescate] sin copia en localStorage: ${e instanceof Error ? e.message : String(e)}`);
      }
      if (almacen) {
        // IndexedDB es asíncrono: se lanza ya y, si la página sigue viva, queda en «Planos». La copia de localStorage ya está.
        void almacen
          .porNombre(NOMBRE_PLANO_RESCATE)
          .then((previo) => almacen.guardar(crearPlano(grafo, NOMBRE_PLANO_RESCATE, null, previo?.id, previo?.creado, armando)))
          .catch((e: unknown) => registro.anotar('warn', `[rescate] no quedó en Planos: ${e instanceof Error ? e.message : String(e)}`));
        return `tu vehículo (${grafo.piezas.length} piezas) quedó guardado: ábrelo en Planos → «${NOMBRE_PLANO_RESCATE}»`;
      }
      if (!copia) throw new Error('el navegador no deja guardar');
      return `tu vehículo (${grafo.piezas.length} piezas) quedó guardado en este navegador`;
    },
    mostrar: (a, cerrar) => {
      placa = mostrarPlacaFallo(a, cerrar);
    },
    avisarDibujoRecuperado: () => placa?.dibujoRecuperado(),
    datos: () => ({
      version: `${paquete.version} · ${import.meta.env.MODE}`,
      navegador: navigator.userAgent,
      pantalla: `${window.innerWidth} × ${window.innerHeight} @${window.devicePixelRatio || 1}`,
      banderas: banderasDeDireccion(location.search),
    }),
  });
  instalarCaptura({ ventana: window, lienzo: escena.renderer.domElement, alFallar: vigia.alFallar, alRecuperarDibujo: vigia.alRecuperarDibujo });
  return vigia;
}

export function registrarDepuracion(ctx: Contexto, via: ViaParaPruebas): void {
  const { escena, entrada, modelo, def, medidor, taller, editorVia, modoVia, pantallaConvoy, editorTecnico, panelTecnico } = ctx;
  const vigia = registrarEstabilidad(ctx);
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
    /** BL-MJ-7: la placa «Algo falló». `probar` lanza un error sin atrapar a propósito (fuera de la pila actual) para verla. */
    fallo: {
      abierta: () => vigia.abierta,
      veces: () => vigia.vecesMostrada,
      rescate: () => localStorage.getItem(CLAVE_RESCATE),
      probar: (mensaje = 'Fallo de prueba') => {
        setTimeout(() => {
          throw new Error(mensaje);
        }, 0);
      },
    },
    /** BL-VR-10 (pedido de BL-MJ-2): el autoguardado del taller, para que las e2e no esperen 2 s: `ranura()` lee lo guardado y `ya()` escribe ya. */
    autoguardado: { ranura: ctx.autoguardado.leer, ya: ctx.autoguardado.ya, enPausa: ctx.autoguardado.enPausa },
    /** F7: las capas de análisis (encendidas, túnel, objetos en la escena, piezas pintadas, etiquetas y los datos que se dibujan). */
    capas: () => ctx.capas?.resumen() ?? null,
    /** F10 (cierre de la tanda 5): el modo técnico (hoja y editor), el espejo y el encaje, para las pruebas de punta a punta. */
    tecnico: { panel: panelTecnico, editor: editorTecnico },
    /** F20 (BL-T20-PESO): si ya bajó lo que se carga al usarlo. */
    todoCargado,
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
