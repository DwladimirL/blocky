// Nodo `guardado-planos` (BL-MJ-15): importar un archivo lo guarda en «Planos» al instante. Si el archivo trae un plano entero (`PlanoGuardado`, con id) y
// ese id ya está, o si ya hay un plano con ese nombre (el `.blocky.json` exportado solo trae el vehículo, sin id: el nombre es lo que lo identifica), se
// guarda como copia con otro id y «nombre (2)», «(3)»…; nunca pisa un plano que ya estaba. Puro (el almacén se pasa).
import type { PlanoGuardado } from '../../contratos/planos';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { crearPlano, nuevoId, type AlmacenPlanos } from '../almacen';

export type AlmacenImportar = Pick<AlmacenPlanos, 'cargar' | 'guardar' | 'listar'>;

/** Lo que trae un archivo importado: el vehículo (lo que se abre) y, si era un plano entero, su id y nombre. */
export interface ArchivoImportado {
  vehiculo: unknown;
  /** F18 (D-160): la referencia del kit que se estaba armando. Sin validar: la revisa `leerArmandoDePlano`. */
  armando?: PlanoGuardado['armando'];
  id?: string;
  nombre?: string;
}

/** Separa el vehículo de un archivo: un `.blocky.json` exportado (solo el vehículo) o un plano entero (`{ id, nombre, vehiculo }`). No valida el vehículo. */
export function leerArchivoImportado(texto: string): ArchivoImportado {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    // Que lo rechace la lectura del grafo con su motivo.
    return { vehiculo: texto };
  }
  if (datos && typeof datos === 'object' && 'vehiculo' in datos && typeof (datos as { id?: unknown }).id === 'string') {
    const p = datos as Partial<PlanoGuardado>;
    return { vehiculo: p.vehiculo, id: p.id, ...(typeof p.nombre === 'string' ? { nombre: p.nombre } : {}), ...(p.armando ? { armando: p.armando } : {}) };
  }
  if (datos && typeof datos === 'object' && 'armando' in datos) {
    const { armando, ...vehiculo } = datos as { armando?: PlanoGuardado['armando'] };
    return { vehiculo, ...(armando ? { armando } : {}) };
  }
  return { vehiculo: datos };
}

/** «nombre», o «nombre (2)», «(3)»… el primero que no está en `usados`. Pura. */
export function nombreLibre(nombre: string, usados: ReadonlySet<string>): string {
  if (!usados.has(nombre)) return nombre;
  const base = nombre.replace(/ \(\d+\)$/, '');
  for (let n = 2; ; n++) {
    const c = `${base} (${n})`;
    if (!usados.has(c)) return c;
  }
}

/**
 * Guarda el vehículo importado como plano nuevo. Con el mismo id o el mismo nombre que uno guardado, va como copia («… (2)») con id nuevo.
 * Devuelve el plano guardado (su nombre es el que hay que poner al vehículo abierto).
 */
export async function guardarImportado(
  almacen: AlmacenImportar,
  grafo: GrafoVehiculo,
  nombre: string,
  idArchivo?: string,
  miniatura: string | null = null,
  armando: GrafoVehiculo | null = null,
): Promise<{ plano: PlanoGuardado; copia: boolean }> {
  const lista = await almacen.listar();
  const usados = new Set(lista.map((p) => p.nombre));
  const idOcupado = idArchivo ? !!(await almacen.cargar(idArchivo)) : false;
  const copia = idOcupado || usados.has(nombre);
  // Una copia siempre lleva su número, aunque su nombre no estuviera: así se ve que es otra copia del mismo plano.
  const final = copia ? nombreLibre(nombre, new Set([...usados, nombre])) : nombre;
  const id = idArchivo && !idOcupado ? idArchivo : nuevoId();
  const plano = crearPlano(grafo, final, miniatura, id, undefined, armando);
  await almacen.guardar(plano);
  return { plano, copia };
}
