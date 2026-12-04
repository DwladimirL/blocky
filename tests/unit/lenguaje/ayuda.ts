// Ayudas de las pruebas del lenguaje: el catálogo, vehículos de ejemplo y la comparación de lógicas sin mirar los `id`.
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO, CARRO_CON_NOMBRES_EJEMPLO, BRAZO_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { BloqueLogica, LogicaVehiculo } from '../../../src/contratos/logica';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { bloquesATexto, textoABloques } from '../../../src/logica/lenguaje';

export const def = cargarCatalogo().obtener;
export { CARRO_EJEMPLO, CARRO_CON_NOMBRES_EJEMPLO, BRAZO_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO };

/** Un vehículo que tiene de todo: el brazo (Tornamesa, Codo, Extensión), un motor llamado «Motor», una batería, ruedas y un propulsor. */
export const TODO: GrafoVehiculo = {
  ...BRAZO_EJEMPLO,
  nombre: 'Vehículo de pruebas del lenguaje',
  piezas: [
    ...BRAZO_EJEMPLO.piezas.map((p) => (p.uid === 'm1' ? { ...p, nombre: 'Motor' } : p.uid === 'e1' ? { ...p, nombre: 'Batería' } : p)),
    { uid: 'q1', tipo: 'propulsor', posicion: [0, 0.5, -1], rotacion: [0, 0, 0], enGrilla: true, nombre: 'Cohete' },
    { uid: 'a9', tipo: 'bisagra-motor', posicion: [1, 0.5, 1], rotacion: [0, 0, 0], enGrilla: true, nombre: 'puerta izquierda' },
  ],
};

export function ok(texto: string, grafo: GrafoVehiculo = TODO): LogicaVehiculo {
  const r = textoABloques(texto, grafo, def);
  if (!r.ok) throw new Error(`Se esperaba que «${texto}» se tradujera, pero dio: ${JSON.stringify(r.errores)}`);
  return r.logica;
}

export function errores(texto: string, grafo: GrafoVehiculo = TODO) {
  const r = textoABloques(texto, grafo, def);
  if (r.ok) throw new Error(`Se esperaba un error en «${texto}»`);
  return r.errores;
}

export const sinVacias = (t: string): string => t.split('\n').filter((l) => l !== '').join('\n');

/** Una regla sin los `id`: el bloque con sus entradas desplegadas. Una constante conectada a un objetivo o a una intensidad cuenta como fija (así se normaliza). */
export interface NodoArbol {
  tipo: string;
  parametros: Record<string, unknown>;
  hijos: NodoArbol[];
  nota?: string;
}
export function arboles(l: LogicaVehiculo): NodoArbol[] {
  const porId = new Map(l.bloques.map((b) => [b.id, b]));
  const nodo = (b: BloqueLogica): NodoArbol => ({ tipo: b.tipo, parametros: { ...b.parametros }, hijos: b.entradas.map((e) => nodo(porId.get(e) as BloqueLogica)) });
  const out: NodoArbol[] = [];
  for (const b of l.bloques) {
    if (!['mover-actuador', 'mandar-pieza', 'cambiar-modo'].includes(b.tipo)) continue;
    const n = nodo(b);
    const v = n.hijos[1];
    if (v && v.tipo === 'numero') {
      n.parametros[b.tipo === 'mover-actuador' ? 'objetivo' : 'intensidad'] = v.parametros.valor;
      n.hijos.pop();
    }
    out.push(n);
  }
  return out;
}

/** La nota que tiene cada salida, en orden (las notas de bloques interiores no cuentan: en el texto pertenecen a la regla). */
export const notasDeSalidas = (l: LogicaVehiculo): (string | undefined)[] => l.bloques.filter((b) => ['mover-actuador', 'mandar-pieza', 'cambiar-modo'].includes(b.tipo)).map((b) => b.nota);

/** Texto → bloques → texto y bloques → texto → bloques: devuelve lo que sale en cada vuelta. */
export function vuelta(l: LogicaVehiculo, g: GrafoVehiculo) {
  const texto = bloquesATexto(l, g, def);
  const r = textoABloques(texto, g, def);
  if (!r.ok) throw new Error(`El texto que salió no se traduce: ${JSON.stringify(r.errores)}\n${texto}`);
  return { texto, logica: r.logica, texto2: bloquesATexto(r.logica, g, def) };
}
