// Lo que comparten las pruebas del encaje de F16: un taller de juguete sin pantalla.
import { cargarCatalogo } from '../../../src/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { grafoVacio, type GrafoVehiculo, type PiezaColocada } from '../../../src/contratos/vehiculo';
import { ManoEncaje, type PunteroMano, type ResultadoMano } from '../../../src/editor/conectores/mano';
import { grafoCon } from '../../../src/editor/candidata';

export const def = cargarCatalogo().obtener;
export const pz = (uid: string, tipo: string, posicion: Vec3, rotacion: Vec3 = [0, 0, 0], mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion, enGrilla: true, ...mas });
export const con = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio(), piezas });

/** El dedo sobre `punto`, con la cámara a 3 m en la dirección `desde`. Un píxel mide 1 mm por metro de fondo (a 3 m, 28 px son 84 mm: manda el radio en metros). */
export function dedo(punto: Vec3, desde: Vec3 = [0, 0, 1]): PunteroMano {
  const n = Math.hypot(...desde);
  const u = desde.map((x) => x / n);
  return { rayo: { origen: punto.map((x, i) => x + u[i]! * 3) as Vec3, dir: u.map((x) => -x) as Vec3 }, metrosPorPx: (f) => f / 1000 };
}

export class Banco {
  grafo: GrafoVehiculo;
  readonly mano: ManoEncaje;
  constructor(...piezas: PiezaColocada[]) {
    this.grafo = con(...piezas);
    this.mano = new ManoEncaje(() => this.grafo, def);
  }
  apuntar(tipo: string, punto: Vec3, desde?: Vec3): ResultadoMano {
    this.mano.tomar(tipo);
    return this.mano.apuntar(dedo(punto, desde));
  }
  /** Coloca lo que hay en la mano, como al soltar. */
  soltar(): PiezaColocada {
    const c = this.mano.resultado?.candidata;
    if (!c?.valida) throw new Error(`no se puede soltar: ${c?.motivo ?? 'nada en la mano'}`);
    this.grafo = grafoCon(this.grafo, c);
    return this.grafo.piezas.at(-1)!;
  }
}
