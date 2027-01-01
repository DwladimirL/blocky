// F24 (M25, M26) · el «+» de lo que falta no le cae encima al motor: tocar el motor lo elige, y tocar el «+» pone la pieza. Baja con la pantalla del motor; mientras tanto el «+» va en el medio de su
// pieza, como siempre.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { entraEn } from '../../render/silueta';
import { cajaOrientada, type BuscarDef, type CajaOrientada } from '../../vehiculo/geometria';

/** A esta distancia del medio del motor en pantalla, el «+» ya no se confunde con él. */
const LEJOS_DEL_MEDIO_PX = 48;
/** El «+» se toca en 44 px. */
const TOQUE_MARCA_PX = 22;

/** Lo que hace falta de la escena. */
export interface Vista {
  aPantalla(p: Vec3): { x: number; y: number };
  rayoPantalla(x: number, y: number): { origen: Vec3; dir: Vec3 };
}

/** El medio, el de cada cara y las esquinas de una caja: dónde puede ir su marca, en orden. Pura. */
export function sitiosDe(c: CajaOrientada): Vec3[] {
  const pasos = [-1, 0, 1];
  const cuantos = (s: readonly number[]) => s.filter(Boolean).length;
  return pasos
    .flatMap((i) => pasos.flatMap((j) => pasos.map((k) => [i, j, k])))
    .filter((s) => cuantos(s) !== 2)
    .sort((a, b) => cuantos(a) - cuantos(b))
    .map((s) => s.reduce((v, x, e) => v.addScaledVector(c.ejes[e]!, x * c.mitad[e]! * 0.9), c.centro.clone()).toArray());
}

const entra = (c: CajaOrientada, r: { origen: Vec3; dir: Vec3 }) => entraEn(c, new Vector3(...r.origen), new Vector3(...r.dir).normalize());

/** El primer sitio que no pisa al motor; si los pisa todos, el que quede delante de él y más lejos de su medio. null: ninguno, y la marca no sale. Pura. */
export function lugarDe(motor: CajaOrientada, falta: CajaOrientada, v: Vista): Vec3 | null {
  let lejos: { p: Vec3; px: number } | null = null;
  for (const p of sitiosDe(falta)) {
    const { x, y } = v.aPantalla(p);
    const rayo = v.rayoPantalla(x, y);
    const d = entra(motor, rayo);
    if (d === null) return p;
    if (d < new Vector3(...p).distanceTo(new Vector3(...rayo.origen))) continue;
    const medio = v.aPantalla(motor.centro.toArray());
    const px = Math.hypot(x - medio.x, y - medio.y);
    if (px >= LEJOS_DEL_MEDIO_PX && px > (lejos?.px ?? 0)) lejos = { p, px };
  }
  return lejos?.p ?? null;
}

export class MarcaJuntoAlMotor {
  private de: { g: GrafoVehiculo; uid: Uid; caja: CajaOrientada } | null = null;

  constructor(
    private readonly grafo: () => GrafoVehiculo,
    private readonly def: BuscarDef,
    private readonly vista: Vista,
  ) {}

  private caja(uid: Uid): CajaOrientada | null {
    const g = this.grafo();
    if (this.de?.g === g && this.de.uid === uid) return this.de.caja;
    const p = g.piezas.find((x) => x.uid === uid);
    const d = p && this.def(p.tipo);
    if (!p || !d) return null;
    this.de = { g, uid, caja: cajaOrientada(d, p) };
    return this.de.caja;
  }

  lugar(uid: Uid, falta: PiezaColocada): Vec3 | null {
    const c = this.caja(uid);
    return c ? lugarDe(c, cajaOrientada(this.def(falta.tipo)!, falta), this.vista) : falta.posicion;
  }

  /** ¿Es del motor ese toque? Sí si le pega y no es de ningún «+». */
  toca(uid: Uid, faltan: readonly PiezaColocada[], x: number, y: number): boolean {
    const c = this.caja(uid);
    if (!c || entra(c, this.vista.rayoPantalla(x, y)) === null) return false;
    return !faltan.some((f) => {
      const p = this.lugar(uid, f);
      const m = p && this.vista.aPantalla(p);
      return !!m && Math.hypot(m.x - x, m.y - y) <= TOQUE_MARCA_PX;
    });
  }
}
