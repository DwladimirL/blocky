// Ayudas de las pruebas de BL-T4-VISTA: el catálogo, el carro de ejemplo y un modelo con deshacer.
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { DefinicionPieza } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

export const def: BuscarDef = cargarCatalogo().obtener;
export { CARRO_EJEMPLO };

/** El carro de ejemplo, copiado. */
export const carro = (): GrafoVehiculo => structuredClone(CARRO_EJEMPLO);

/** Los uids de las ruedas de un grafo. */
export const ruedasDe = (g: GrafoVehiculo): string[] => g.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda').map((p) => p.uid);

export const modelo = (g: GrafoVehiculo = carro()): ModeloVehiculo => new ModeloVehiculo(g);

/** El mismo catálogo, con la rueda renombrada «neumatico-x» y otro nombre: el panel y el dibujo no deben depender del id de la pieza (mecanismos y ruedas son generales). */
export const defRenombrada: BuscarDef = (tipo) => {
  const real = tipo === 'neumatico-x' ? 'rueda' : tipo;
  const d = def(real);
  return d && real === 'rueda' ? ({ ...d, id: 'neumatico-x', nombre: 'Neumático X' } as DefinicionPieza) : d;
};
