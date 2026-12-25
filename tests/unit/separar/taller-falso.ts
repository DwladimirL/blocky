// Un taller de verdad (`Taller`) sin pantalla: la escena contesta lo mínimo y anota lo que se le pide. Así se prueba separar, soltar y volver a unir con el código del juego.
import { Vector3 } from 'three';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { Taller } from '../../../src/editor/taller';
import type { Escena } from '../../../src/render/escena';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { def } from '../taller-f9/ayuda';

/** Un elemento de página que acepta todo y no hace nada: los paneles del taller se crean en él sin dibujarse. */
const nadie: unknown = new Proxy(() => {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? () => [][Symbol.iterator]() : k === 'length' ? 0 : nadie),
  set: () => true,
  deleteProperty: () => true,
  apply: () => nadie,
});

export function tallerFalso(grafo: GrafoVehiculo) {
  (globalThis as { document?: unknown }).document = nadie;
  const respuestas: Record<string, unknown> = {
    lienzo: nadie,
    raycastPiezas: () => null,
    raycastSuelo: () => new Vector3(),
    asaBajo: () => null,
    deUnaVez: (hacer: () => unknown) => hacer(),
    aPantalla: () => ({ x: 0, y: 0 }),
    rayoPantalla: () => ({ origen: [0, 5, 0], dir: [0, -1, 0] }),
    metrosPorPx: () => 0,
    zonaReservada: { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 },
    gizmoDibujado: null,
  };
  const escena = new Proxy(respuestas, { get: (t, k: string) => (k in t ? t[k] : () => null) }) as unknown as Escena;
  const modelo = new ModeloVehiculo(grafo);
  const avisos: string[] = [];
  const dicho: string[] = [];
  const nada = () => {};
  const taller = new Taller(modelo, def, escena, { alCambiarGrafo: nada, alVistaPrevia: nada, alAviso: (t: string) => void avisos.push(t), alCambiarPiezaEnMano: nada, alPulsarAccion: nada });
  taller.ponerPantallaMano({ alMano: nada, alEncajar: nada });
  taller.ponerPantallaSeparar({ alSeparar: nada, alCancelar: () => void dicho.push('cancelada'), alSoltar: (d) => void dicho.push(d.texto) });
  taller.activar(true);
  return { modelo, taller, avisos, dicho };
}

/** Lo que hace a dos vehículos iguales para quien juega: las piezas donde están y qué con qué se une. */
export const huella = (g: GrafoVehiculo) => ({
  piezas: g.piezas.map((p) => `${p.uid}@${p.posicion.map((x) => x.toFixed(3)).join()}/${p.rotacion.map((x) => x.toFixed(1)).join()}`).sort(),
  uniones: g.uniones.map((u) => `${u.tipo}:${[`${u.a.pieza}.${u.a.punto}`, `${u.b.pieza}.${u.b.punto}`].sort().join('-')}`).sort(),
  cables: g.cables.map((c) => `${c.desde}>${c.hasta}`).sort(),
});
