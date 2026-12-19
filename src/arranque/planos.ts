// Arranque · guardado-planos: abrir, guardar, cargar, exportar, importar y borrar planos (IndexedDB y archivo `.blocky.json`).
// BL-MJ-2: el autoguardado del taller (2 s después de cada cambio, una ranura) y, al abrir, la hoja «Seguir con lo de la última vez · Empezar de cero».
// BL-VR-10: si la placa «Algo falló» dejó una copia de rescate más nueva, la hoja ofrece además «Recuperar el vehículo de antes del fallo».
// Sin IndexedDB todo cae a la memoria de la pestaña y se avisa una vez («no se guarda al cerrar»).
import { recortarMecanicaDeGrafo } from '../editor/motor';
import { completarMiniatura, crearPlano, exportarArchivo } from '../planos/almacen';
import { AlmacenAutoguardado, Autoguardador, CLAVE_RESCATE, hayQueOfrecer, hayQueOfrecerRescate, leerRescate } from '../planos/autoguardado';
import { AVISO_SIN_GUARDAR } from '../planos/tienda';
import { HojaRecuperar } from '../ui/recuperar';
import { leerGrafo, motivoCintasDescartadas } from '../vehiculo/serializacion';
import type { Contexto } from './contexto';

/** La copia de rescate en `localStorage` (Safari privado puede tirar al leer o escribir: entonces no hay copia). */
function leerCopiaRescate(): string | null {
  try {
    return localStorage.getItem(CLAVE_RESCATE);
  } catch {
    return null;
  }
}
function borrarCopiaRescate(): void {
  try {
    localStorage.removeItem(CLAVE_RESCATE);
  } catch {
    /* sin localStorage no hay copia que borrar */
  }
}

export function registrarPlanos(ctx: Contexto): void {
  const { escena, modelo, def, almacen, ui, taller } = ctx;
  async function abrirPlanos(): Promise<void> {
    if (!almacen) return ui.aviso('Este navegador no deja guardar planos (IndexedDB).', 'mal');
    ui.abrirPlanos(modelo.vista.nombre, await almacen.listar());
  }

  async function guardarPlano(nombre: string): Promise<void> {
    if (!almacen) return;
    modelo.renombrar(nombre);
    const previo = await almacen.porNombre(nombre);
    const plano = crearPlano(modelo.grafo, nombre, escena.miniatura(), previo?.id, previo?.creado);
    await almacen.guardar(plano);
    ui.mostrarPlanos(await almacen.listar());
    if (await almacen.listo()) ui.aviso(`Plano «${nombre}» guardado en este navegador. Exportar deja una copia en archivo.`);
    else ui.aviso(`Plano «${nombre}» guardado solo en esta pestaña: no se guarda al cerrar (el navegador no deja guardar). Exportar deja una copia en archivo.`, 'mal');
  }

  async function cargarPlano(id: string): Promise<void> {
    if (!almacen) return;
    const p = await almacen.cargar(id);
    if (!p) return ui.aviso('No encontré ese plano.', 'mal');
    soltarHoja();
    if (abrirGrafo(p.vehiculo, p.nombre) && !p.miniatura) fotoQueFalta(p.id);
  }

  /**
   * BL-MJ-13: un plano sin foto (viejo, de rescate o importado y guardado antes de que hubiera foto) la gana al abrirse. Va después de la apertura
   * (el taller ya está dibujado con el vehículo nuevo) y sin esperarla: abrir no se demora. La lista de planos se refresca (abierta o no) para que la muestre.
   */
  function fotoQueFalta(id: string): void {
    if (!almacen) return;
    setTimeout(() => {
      void completarMiniatura(almacen, id, () => escena.miniatura()).then(async (foto) => {
        if (foto) ui.mostrarPlanos(await almacen.listar());
      });
    }, 0);
  }

  /** Abre el vehículo; true si se abrió. */
  function abrirGrafo(datos: unknown, nombre: string, avisoBien = `Plano «${nombre}» cargado.`): boolean {
    const r = leerGrafo(datos, (t) => !!def(t));
    if (!r.ok) {
      ui.aviso(`No se pudo abrir: ${r.motivo}.`, 'mal');
      return false;
    }
    // Criterio 4 de F6: la mecánica de un motor fuera de rango se recorta al abrir y se avisa (no queda guardada fuera de rango).
    const rec = recortarMecanicaDeGrafo(r.grafo, def);
    modelo.reemplazar(rec.grafo);
    taller.alCargarPlano(rec.recortes);
    if (rec.recortes.size) ui.aviso(`Motor con valores fuera de rango: ${[...rec.recortes.values()][0]} Ajustar → motor → Por dentro lo muestra.`, 'mal');
    escena.centrarOrbita(r.grafo, def);
    if (r.faltantes.length) ui.aviso(`${r.faltantes.length} pieza(s) faltante(s) en el catálogo: se ven como un hueco «?».`, 'mal');
    // BL-T12-ARREGLOS (pedido de BL-T12-CIERRE, criterio 11): una cinta con la velocidad mal armada se abre con la de su pieza, y se dice.
    const cintas = motivoCintasDescartadas(r);
    if (cintas) ui.aviso(cintas, 'mal');
    if (r.soloLectura) ui.aviso(`Abierto en solo lectura: ${r.motivo}.`, 'mal');
    else ui.aviso(avisoBien);
    return true;
  }

  async function exportarPlano(id: string): Promise<void> {
    const p = await almacen?.cargar(id);
    if (p) exportarArchivo(p);
  }

  async function importar(f: File): Promise<void> {
    soltarHoja();
    abrirGrafo(await f.text(), f.name.replace(/\.blocky\.json$|\.json$/, ''));
    ui.cerrarPlanos();
  }

  async function borrarPlano(id: string): Promise<void> {
    if (!almacen) return;
    await almacen.borrar(id);
    ui.mostrarPlanos(await almacen.listar());
  }

  // — BL-MJ-2: autoguardado y hoja de recuperar —
  const inicio = modelo.grafo;
  const auto = new AlmacenAutoguardado();
  const guardador = new Autoguardador(auto, () => modelo.grafo, {
    alFallar: () => ui.aviso('No se pudo guardar solo lo que armaste (almacenamiento del navegador). Guarda un plano o expórtalo.', 'mal'),
  });
  // Hasta saber si hay algo que ofrecer, no se escribe: así un cambio temprano no pisa lo de la última vez.
  guardador.pausar();
  modelo.alCambiar(() => guardador.cambio());
  let hoja: HojaRecuperar | null = null;
  /** El jugador abrió otro plano antes de responder: la hoja se va y el autoguardado sigue con lo que abrió. */
  function soltarHoja(): void {
    if (!hoja?.abierta) return;
    hoja.cerrar();
    hoja = null;
    borrarCopiaRescate();
    guardador.reanudar();
  }
  // Al ocultar o cerrar la pestaña, se escribe ya lo pendiente (sin esperar los 2 s).
  const escribirYa = () => void guardador.ya();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') escribirYa();
  });
  window.addEventListener('pagehide', escribirYa);
  // Una dirección que pide un vehículo (`?ejemplo=…`) manda: no se ofrece lo de la última vez.
  const pideVehiculo = new URLSearchParams(location.search).has('ejemplo');
  void (async () => {
    const persistente = await auto.listo();
    if (!persistente) ui.aviso(AVISO_SIN_GUARDAR, 'mal');
    const guardado = pideVehiculo ? undefined : await auto.leer().catch(() => undefined);
    // La copia de rescate se mira solo si nadie pidió un vehículo por la dirección; rota o sin nada nuevo que ofrecer, se borra.
    const rescateLeido = pideVehiculo ? null : leerRescate(leerCopiaRescate());
    const rescate = hayQueOfrecerRescate(rescateLeido, guardado, inicio) ? rescateLeido : null;
    if (!rescate && rescateLeido) borrarCopiaRescate();
    const seguir = hayQueOfrecer(guardado, inicio);
    if (!seguir && !rescate) {
      guardador.reanudar();
      return;
    }
    const nombre = guardado?.vehiculo.grafo.nombre;
    const nombreRescate = rescate?.vehiculo.grafo.nombre;
    hoja = new HojaRecuperar(
      ctx.raiz,
      {
        piezas: guardado?.piezas ?? 0,
        guardado: guardado?.guardado ?? '',
        nombre: nombre || undefined,
        seguir,
        rescate: rescate ? { piezas: rescate.piezas, guardado: rescate.guardado, nombre: nombreRescate || undefined } : undefined,
      },
      (e) => {
        hoja = null;
        // Usada o descartada, la copia de rescate se borra.
        borrarCopiaRescate();
        if (e === 'rescate' && rescate) abrirGrafo(rescate.vehiculo, nombreRescate ?? '', 'Recuperamos el vehículo de antes del fallo.');
        else if (e === 'seguir' && guardado) abrirGrafo(guardado.vehiculo, nombre ?? '', 'Seguimos con lo de la última vez.');
        else void auto.descartar().catch(() => undefined);
        guardador.reanudar();
      },
    );
  })();

  /** BL-VR-10 (pedido de BL-MJ-2): el autoguardado para las e2e (`window.__blocky.autoguardado`, `depuracion.ts`): la ranura y escribir ya. */
  ctx.autoguardado = { leer: () => auto.leer(), ya: () => guardador.ya(), enPausa: () => guardador.enPausa };

  ctx.abrirPlanos = abrirPlanos;
  ctx.guardarPlano = guardarPlano;
  ctx.cargarPlano = cargarPlano;
  ctx.exportarPlano = exportarPlano;
  ctx.importar = importar;
  ctx.borrarPlano = borrarPlano;
}
