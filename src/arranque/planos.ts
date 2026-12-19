// Arranque · guardado-planos: abrir, guardar, cargar, exportar, importar y borrar planos (IndexedDB y archivo `.blocky.json`).
// BL-MJ-2: el autoguardado del taller (2 s después de cada cambio, una ranura) y, al abrir, la hoja «Seguir con lo de la última vez · Empezar de cero».
// Sin IndexedDB todo cae a la memoria de la pestaña y se avisa una vez («no se guarda al cerrar»).
import { recortarMecanicaDeGrafo } from '../editor/motor';
import { crearPlano, exportarArchivo } from '../planos/almacen';
import { AlmacenAutoguardado, Autoguardador, hayQueOfrecer } from '../planos/autoguardado';
import { AVISO_SIN_GUARDAR } from '../planos/tienda';
import { HojaRecuperar } from '../ui/recuperar';
import { leerGrafo, motivoCintasDescartadas } from '../vehiculo/serializacion';
import type { Contexto } from './contexto';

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
    abrirGrafo(p.vehiculo, p.nombre);
  }

  function abrirGrafo(datos: unknown, nombre: string, avisoBien = `Plano «${nombre}» cargado.`): void {
    const r = leerGrafo(datos, (t) => !!def(t));
    if (!r.ok) return ui.aviso(`No se pudo abrir: ${r.motivo}.`, 'mal');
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
    if (!hayQueOfrecer(guardado, inicio)) {
      guardador.reanudar();
      return;
    }
    const nombre = guardado.vehiculo.grafo.nombre;
    hoja = new HojaRecuperar(ctx.raiz, { piezas: guardado.piezas, guardado: guardado.guardado, nombre: nombre || undefined }, (e) => {
      hoja = null;
      if (e === 'seguir') abrirGrafo(guardado.vehiculo, nombre ?? '', 'Seguimos con lo de la última vez.');
      else void auto.descartar().catch(() => undefined);
      guardador.reanudar();
    });
  })();

  ctx.abrirPlanos = abrirPlanos;
  ctx.guardarPlano = guardarPlano;
  ctx.cargarPlano = cargarPlano;
  ctx.exportarPlano = exportarPlano;
  ctx.importar = importar;
  ctx.borrarPlano = borrarPlano;
}
