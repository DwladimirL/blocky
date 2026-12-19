// BL-T11-HOJAS: lo común de las pruebas de las pestañas de Modelar (catálogo, un Bloque colocado, el controlador con un anfitrión sin escena).
import { Vector3 } from 'three';
import { cargarCatalogo } from '../../../src/catalogo';
import { grafoVacio, type PiezaColocada } from '../../../src/contratos/vehiculo';
import type { PestanaHerramienta } from '../../../src/contratos/seleccion';
import { candidataEnSuelo } from '../../../src/editor/candidata';
import { EditorSeleccion } from '../../../src/editor/seleccion';
import type { Escena } from '../../../src/render/escena';
import { ModelarF11 } from '../../../src/ui/modelar/controlador';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';

export const def = cargarCatalogo().obtener;

/** Un vehículo con un Bloque en el suelo (y otro al lado si `dos`). */
export function conBloques(dos = false): { modelo: ModeloVehiculo; uids: string[] } {
  const modelo = new ModeloVehiculo(grafoVacio('Prueba'));
  const uids: string[] = [];
  const c = candidataEnSuelo(modelo.grafo, def, 'bloque', new Vector3(0.5, 0, 0), [0, 0, 0])!;
  modelo.colocar(c.pieza, c.uniones, c.controles);
  uids.push(c.pieza.uid);
  if (dos) {
    // El segundo, corrido 250 mm en X: se mete en medio Bloque del primero.
    const p = c.pieza.posicion;
    const otra: PiezaColocada = { ...structuredClone(c.pieza), uid: 'b-herramienta', posicion: [p[0] + 0.25, p[1], p[2]] };
    modelo.colocar(otra, [], []);
    uids.push(otra.uid);
  }
  return { modelo, uids };
}

export function pieza(modelo: ModeloVehiculo, uid: string): PiezaColocada {
  return modelo.grafo.piezas.find((p) => p.uid === uid)!;
}

/** El controlador sobre un modelo, sin escena (las pruebas no dibujan): avisos y sincronizaciones quedan anotados. */
export function controlador(modelo: ModeloVehiculo, espejo = false) {
  const sel = new EditorSeleccion(modelo, def);
  const avisos: string[] = [];
  let sincronizaciones = 0;
  const c = new ModelarF11({
    sel,
    def,
    modelo,
    escena: {} as Escena,
    espejo,
    sincronizarPanel: () => void sincronizaciones++,
    avisarNo: (motivo) => (avisos.push(motivo), { ok: false, motivo }),
    aviso: (t) => void avisos.push(t),
    elegirPestana: (p: PestanaHerramienta) => sel.elegirPestana(p),
    abrirHerramienta: (h) => sel.abrirHerramienta(h),
  });
  return { c, sel, avisos, sincronizaciones: () => sincronizaciones };
}
