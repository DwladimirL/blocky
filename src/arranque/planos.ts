// Arranque · guardado-planos: abrir, guardar, cargar, exportar, importar y borrar planos (IndexedDB y archivo `.blocky.json`).
// BL-MJ-2: el autoguardado del taller (2 s después de cada cambio, una ranura) y, al abrir, la hoja «Seguir con lo de la última vez · Empezar de cero».
// BL-VR-10: si la placa «Algo falló» dejó una copia de rescate más nueva, la hoja ofrece además «Recuperar el vehículo de antes del fallo».
// Sin IndexedDB todo cae a la memoria de la pestaña y se avisa una vez («no se guarda al cerrar»).
// BL-MJ-15: «Plano con cotas…» en el panel de Planos (hoja A4 con vistas y cotas, `planos/dibujo/` + `ui/dibujo-tecnico.ts`), e importar guarda en «Planos».
import { recortarMecanicaDeGrafo } from '../editor/motor';
import { dibujarHoja, nombreArchivoSvg } from '../planos/dibujo/hoja';
import { guardarImportado, leerArchivoImportado } from '../planos/dibujo/importar';
import { calcularHoja } from '../stats/calculo';
import { HojaDibujoTecnico } from '../ui/dibujo-tecnico';
import { completarMiniatura, crearPlano, exportarArchivo } from '../planos/almacen';
import { AlmacenAutoguardado, Autoguardador, CLAVE_RESCATE, hayQueOfrecer, hayQueOfrecerRescate, leerRescate } from '../planos/autoguardado';
import { AVISO_SIN_GUARDAR } from '../planos/tienda';
import { HojaRecuperar } from '../ui/recuperar';
import { leerGrafo, motivoCintasDescartadas, motivoDanosDescartados } from '../vehiculo/serializacion';

/** Lo que da `leerGrafo` (el tipo no se exporta). */
type ResultadoLectura = ReturnType<typeof leerGrafo>;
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

  // — BL-MJ-15: plano con cotas —
  const masa = () => calcularHoja(modelo.grafo, def).masa;
  let dibujo: HojaDibujoTecnico | null = null;
  function abrirDibujo(): void {
    dibujo ??= new HojaDibujoTecnico({
      dibujar: (ocultas) => dibujarHoja(modelo.grafo, def, { ocultas, masa: masa() }),
      nombreArchivo: () => nombreArchivoSvg(modelo.vista.nombre),
      masa,
    });
    dibujo.abrir();
  }
  // BL-VR-13: el botón «Plano con cotas» viene en el HTML del panel de Planos (`ui/interfaz.ts`, debajo de «Guardar»); aquí solo se conecta.
  ctx.raiz.querySelector('[data-prueba="abrir-dibujo"]')?.addEventListener('click', abrirDibujo);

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
    // BL-VR-16 (pedido de BL-T13-CIERRE-B): también el daño mal armado que se quitó al leerlo (`motivoDanosDescartados`), igual que las cintas.
    for (const t of avisosDescartadosAlAbrir(r)) ui.aviso(t, 'mal');
    if (r.soloLectura) ui.aviso(`Abierto en solo lectura: ${r.motivo}.`, 'mal');
    else ui.aviso(avisoBien);
    return true;
  }

  async function exportarPlano(id: string): Promise<void> {
    const p = await almacen?.cargar(id);
    if (p) exportarArchivo(p);
  }

  /**
   * BL-MJ-15: importar abre el archivo y lo guarda en «Planos» al instante (sin foto: la gana enseguida, con el taller ya dibujado, como en BL-MJ-13).
   * Si ya hay uno con ese id o ese nombre, va como copia («… (2)») y el vehículo abierto toma ese nombre.
   */
  async function importar(f: File): Promise<void> {
    soltarHoja();
    const archivo = leerArchivoImportado(await f.text());
    const delGrafo = (archivo.vehiculo as { grafo?: { nombre?: unknown } } | null)?.grafo?.nombre;
    const nombre = archivo.nombre ?? (typeof delGrafo === 'string' && delGrafo ? delGrafo : f.name.replace(/\.blocky\.json$|\.json$/, ''));
    const abierto = abrirGrafo(archivo.vehiculo, nombre);
    ui.cerrarPlanos();
    if (!abierto || !almacen) return;
    try {
      const { plano, copia } = await guardarImportado(almacen, modelo.grafo, nombre, archivo.id);
      if (plano.nombre !== modelo.grafo.nombre) modelo.renombrar(plano.nombre);
      ui.aviso(copia ? `Guardado en Planos como «${plano.nombre}» (ya había uno igual).` : `Guardado en Planos como «${plano.nombre}».`);
      ui.mostrarPlanos(await almacen.listar());
      fotoQueFalta(plano.id);
    } catch {
      ui.aviso('Se abrió, pero no se pudo guardar en Planos. Guárdalo con «Guardar».', 'mal');
    }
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

/**
 * BL-VR-16: los avisos de lo que `leerGrafo` quitó por venir mal armado, en el orden en que salen al abrir un plano: la velocidad de las cintas (F12) y el daño
 * (F13, `motivoDanosDescartados`). Vacío si no se quitó nada. Pura.
 */
export function avisosDescartadosAlAbrir(r: ResultadoLectura): string[] {
  return [motivoCintasDescartadas(r), motivoDanosDescartados(r)].filter((t) => t !== '');
}
