// Lo que comparten las pruebas de las piezas chicas (BL-T17-KIT): el catálogo con las seis piezas de motor de prueba y un taller de juguete sin pantalla.
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { MedidasPieza } from '../../../src/contratos/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { PIEZAS_MOTOR_CHICO_EJEMPLO } from '../../../src/contratos/ejemplos/motor-chico';
import { grafoVacio, type GrafoVehiculo, type PiezaColocada } from '../../../src/contratos/vehiculo';
import { grafoCon } from '../../../src/editor/candidata';
import { ManoEncaje, type PunteroMano, type ResultadoMano } from '../../../src/editor/conectores/mano';
import type { BuscarDef } from '../../../src/vehiculo/geometria';

const deMotor = new Map(PIEZAS_MOTOR_CHICO_EJEMPLO.map((d) => [d.id, d]));
const delJuego = cargarCatalogo(CATALOGO_F13);
export const def: BuscarDef = (tipo) => deMotor.get(tipo) ?? delJuego.obtener(tipo);

export const pz = (uid: string, tipo: string, posicion: Vec3, rotacion: Vec3 = [0, 0, 0], mas: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion, enGrilla: true, ...mas });
export const con = (...piezas: PiezaColocada[]): GrafoVehiculo => ({ ...grafoVacio(), piezas });

/** El dedo sobre `punto`, con la cámara a `lejosM` en la dirección `desde`. Un píxel mide `mmPorPx` a esa distancia. */
export function dedo(punto: Vec3, desde: Vec3 = [0, 0, 1], o: { lejosM?: number; mmPorPx?: number; tactil?: boolean } = {}): PunteroMano {
  const [lejosM, mmPorPx] = [o.lejosM ?? 0.6, o.mmPorPx ?? 0.5];
  const n = Math.hypot(...desde);
  const u = desde.map((x) => x / n);
  return { rayo: { origen: punto.map((x, i) => x + u[i]! * lejosM) as Vec3, dir: u.map((x) => -x) as Vec3 }, metrosPorPx: (f) => (f / lejosM) * (mmPorPx / 1000), ...(o.tactil ? { tactil: true } : {}) };
}

export class Banco {
  grafo: GrafoVehiculo;
  readonly mano: ManoEncaje;
  constructor(...piezas: PiezaColocada[]) {
    this.grafo = con(...piezas);
    this.mano = new ManoEncaje(() => this.grafo, def);
  }
  tomar(tipo: string, medidas?: MedidasPieza): this {
    this.mano.tomar(tipo, medidas ? ({ medidas } as Partial<PiezaColocada>) : undefined);
    return this;
  }
  apuntar(punto: Vec3, desde?: Vec3, o?: Parameters<typeof dedo>[2]): ResultadoMano {
    return this.mano.apuntar(dedo(punto, desde, o));
  }
  /** Coloca lo que hay en la mano, como al soltar. */
  soltar(): PiezaColocada {
    const c = this.mano.resultado?.candidata;
    if (!c?.valida) throw new Error(`no se puede soltar: ${c?.motivo ?? 'nada en la mano'}`);
    this.grafo = grafoCon(this.grafo, c);
    return this.grafo.piezas.at(-1)!;
  }
}
