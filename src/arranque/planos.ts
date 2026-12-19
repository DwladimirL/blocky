// Arranque · guardado-planos: abrir, guardar, cargar, exportar, importar y borrar planos (IndexedDB y archivo `.blocky.json`).
import { recortarMecanicaDeGrafo } from '../editor/motor';
import { crearPlano, exportarArchivo } from '../planos/almacen';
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
    ui.aviso(`Plano «${nombre}» guardado en este navegador. Exportar deja una copia en archivo.`);
  }

  async function cargarPlano(id: string): Promise<void> {
    if (!almacen) return;
    const p = await almacen.cargar(id);
    if (!p) return ui.aviso('No encontré ese plano.', 'mal');
    abrirGrafo(p.vehiculo, p.nombre);
  }

  function abrirGrafo(datos: unknown, nombre: string): void {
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
    else ui.aviso(`Plano «${nombre}» cargado.`);
  }

  async function exportarPlano(id: string): Promise<void> {
    const p = await almacen?.cargar(id);
    if (p) exportarArchivo(p);
  }

  async function importar(f: File): Promise<void> {
    abrirGrafo(await f.text(), f.name.replace(/\.blocky\.json$|\.json$/, ''));
    ui.cerrarPlanos();
  }

  async function borrarPlano(id: string): Promise<void> {
    if (!almacen) return;
    await almacen.borrar(id);
    ui.mostrarPlanos(await almacen.listar());
  }

  ctx.abrirPlanos = abrirPlanos;
  ctx.guardarPlano = guardarPlano;
  ctx.cargarPlano = cargarPlano;
  ctx.exportarPlano = exportarPlano;
  ctx.importar = importar;
  ctx.borrarPlano = borrarPlano;
}
