// Capa de aire (F7, criterio 4; D-41, D-9, D-66): las fuerzas del aire por pieza, su centro de presión, sustentación y arrastre, y las líneas de aire.
// - En la prueba mandan las fuerzas de aire del paso (`EstadoFisico.fuerzas` con `esFuerzaAerodinamica`), pasadas del marco del mundo al del vehículo
//   con la pose de su cuerpo principal (el de más masa, como el chasis de la física) al empezar el paso, que es la que usó la física (`poseAntesDelPaso`).
// - En el taller no hay física: las mismas fórmulas de la física (`aplicarAletasTierra` y el arrastre del vehículo en src/fisica/simulacion.ts, o las del
//   cohete) con el viento del túnel de frente. Las diferencias declaradas: sin el tope de impulso de la física (solo cuenta con masas chicas a mucha
//   velocidad) y el arrastre del vehículo en el centro de masa de todas sus piezas (la física lo pone en el de su cuerpo principal).
// Puro: no cambia el grafo (D-11).
import { Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { EstadoCuerpo, EstadoFisico, FuerzaPieza } from '../contratos/fisica';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { BuscarDefinicion, CalcularAire, CapaAire } from '../contratos/vistas';
import { centroDePresion, descomponerAire, esFuerzaAerodinamica, LINEAS_AIRE_MIN, LINEAS_AIRE_POR_DEFECTO } from '../contratos/vistas';
import { datosAletas } from '../fisica/aletas';
import { cdACuerpoM2, cdAAletaM2, cdAConoM2, datosCohete } from '../fisica/cohete';
import { cdACuerpoVehiculoM2, CN_CUERPO, DENSIDAD_AIRE_NIVEL_MAR, PASO_FISICA_S } from '../fisica/constantes';
import { centroDeMasa, masaPiezaKg } from '../fisica/ruedas';
import { vehiculoUnido } from '../vehiculo/unido';
import { cajaPieza, cajaVehiculo } from '../vehiculo/geometria';
import type { FuenteDesvio } from './lineas';
import { trazarLineas } from './lineas';

/** Una fuerza de aire en el marco del vehículo: la pieza a la que la anota la física, la fuerza (N), su punto (m) y si es la del vehículo entero. */
export interface FuerzaAire {
  uid: Uid;
  fuerza: Vec3;
  punto: Vec3;
  /** true si es el arrastre del vehículo entero (o del cuerpo de un cohete), no de una pieza. */
  delCuerpo: boolean;
}

/** Textos de la capa sin centro de presión o con menos líneas. */
export const MOTIVO_SIN_VIENTO = 'Sin viento: a 0 km/h el aire no empuja ninguna pieza.';
export const MOTIVO_SIN_AIRE = 'Sin aire: con densidad 0 el aire no empuja ninguna pieza.';
export const MOTIVO_SIN_PIEZAS = 'Ninguna pieza da fuerza de aire a esta velocidad.';
export const MOTIVO_SIN_PIEZAS_COLOCADAS = 'No hay piezas: nada que el aire empuje.';
/** Solo arrastra el cuerpo (sin alas, aletas ni conos): hay arrastre en N pero no centro de presión (criterio 4, hallazgo 2 de BL-F7-VIVO). */
export const MOTIVO_SOLO_CUERPO = 'Sin alas, aletas ni conos: solo arrastra el cuerpo, que no da centro de presión.';
export function motivoMenosLineas(dibujadas: number, pedidas: number): string {
  if (dibujadas === 0) return `Con menos de ${LINEAS_AIRE_MIN} líneas no se ve por dónde se desvía el aire: la capa apaga sus líneas para no bajar la fluidez.`;
  if (dibujadas === LINEAS_AIRE_POR_DEFECTO && pedidas > dibujadas) return `Como mucho ${LINEAS_AIRE_POR_DEFECTO} líneas: con más no se distinguen.`;
  return `Menos líneas (${dibujadas} de ${pedidas}) para no bajar la fluidez.`;
}

const aV = (v: Vector3): Vec3 => [v.x, v.y, v.z];

/** La primera pieza con definición: a ella anota el taller el arrastre del vehículo entero (la física lo anota a la primera de su cuerpo principal). */
function piezaDelCuerpo(grafo: GrafoVehiculo, def: BuscarDefinicion): Uid {
  return (grafo.piezas.find((p) => def(p.tipo)) ?? grafo.piezas[0])?.uid ?? '';
}

/**
 * Las fuerzas del aire en el taller, con el vehículo moviéndose a `vel` (m/s, marco del vehículo) en aire de densidad `rho`: las mismas fórmulas que la física.
 * - Sin propulsor: cada aleta, normal −½·ρ·CN·A·|v|·(v·n)·n y de canto −½·ρ·Cd·A·|v|·v; el vehículo, −½·ρ·CdA·|v|·v en su centro de masa (CdA = 0,9 × área de frente del cuerpo, sin aletas ni alas: `areaFrontalCuerpoM2`).
 * - Con propulsor (cohete): el cuerpo (de frente en el centro de masa y de lado en su centro de presión), cada cono y cada aleta, como `aplicarCohete`.
 */
export function fuerzasAireTaller(completo: GrafoVehiculo, def: BuscarDefinicion, vel: Vector3, rho: number): FuerzaAire[] {
  // F18 (D-165): el aire del vehículo no cuenta lo suelto, como la física y la hoja.
  const grafo = vehiculoUnido(completo, def);
  const rapidez = vel.length();
  if (!(rapidez >= 0.01) || !(rho > 0)) return [];
  const out: FuerzaAire[] = [];
  const com = centroDeMasa(grafo, def);
  const cuerpo = piezaDelCuerpo(grafo, def);
  const dc = datosCohete(grafo, def);
  if (!dc) {
    for (const a of datosAletas(grafo, def)) {
      const n = a.normalLocal.clone().normalize();
      const f = n.multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * rapidez * vel.dot(a.normalLocal.clone().normalize())).add(vel.clone().multiplyScalar(-0.5 * rho * a.cdCanto * a.areaM2 * rapidez));
      out.push({ uid: a.uid, fuerza: aV(f), punto: aV(a.posLocal), delCuerpo: false });
    }
    const cdA = cdACuerpoVehiculoM2(grafo, def);
    if (cdA > 0) out.push({ uid: cuerpo, fuerza: aV(vel.clone().multiplyScalar(-0.5 * rho * cdA * rapidez)), punto: aV(com), delCuerpo: true });
    return out;
  }
  const eje = dc.ejeLocal.clone().normalize();
  const ax = vel.dot(eje);
  const axial = (cdA: number) => eje.clone().multiplyScalar(-0.5 * rho * cdA * Math.abs(ax) * ax);
  if (cdACuerpoM2(dc) > 0) out.push({ uid: cuerpo, fuerza: aV(axial(cdACuerpoM2(dc))), punto: aV(com), delCuerpo: true });
  const lat = vel.clone().addScaledVector(eje, -ax);
  const vl = lat.length();
  if (vl > 1e-3 && dc.areaLateralM2 > 0) out.push({ uid: cuerpo, fuerza: aV(lat.multiplyScalar(-0.5 * rho * CN_CUERPO * dc.areaLateralM2 * vl)), punto: aV(dc.cpLocal), delCuerpo: true });
  for (const c of dc.conos) out.push({ uid: c.uid, fuerza: aV(axial(cdAConoM2(c))), punto: aV(c.posLocal), delCuerpo: false });
  for (const a of dc.aletas) {
    const n = a.normalLocal.clone().normalize();
    const lateral = n.clone().multiplyScalar(-0.5 * rho * a.cn * a.areaM2 * rapidez * vel.dot(n));
    out.push({ uid: a.uid, fuerza: aV(lateral.add(axial(cdAAletaM2(a)))), punto: aV(a.posLocal), delCuerpo: false });
  }
  return out;
}

/** El cuerpo principal del estado: el de más masa (como el chasis de la física). Sin masas que sumar, el de más piezas. */
export function cuerpoPrincipal(grafo: GrafoVehiculo, def: BuscarDefinicion, cuerpos: readonly EstadoCuerpo[]): EstadoCuerpo | undefined {
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  let mejor: EstadoCuerpo | undefined;
  let masaMejor = -1;
  for (const c of cuerpos) {
    let m = 0;
    for (const uid of c.piezas) {
      const p = porUid.get(uid);
      const d = p && def(p.tipo);
      if (p && d) m += masaPiezaKg(d, p);
    }
    const peso = m > 0 ? m : c.piezas.length * 1e-6;
    if (peso > masaMejor) {
      masaMejor = peso;
      mejor = c;
    }
  }
  return mejor;
}

/**
 * La pose del cuerpo al empezar el paso. La física calcula las fuerzas (y sus puntos) con la pose de antes de avanzar y el estado trae la de después:
 * a 100 km/h, un paso de 1/60 s mueve el vehículo 0,46 m. Se deshace el paso con la velocidad de después (Euler semiimplícito de Rapier:
 * x₁ = x₀ + v₁·dt, exacto en la traslación; el giro, con ω₁·dt, aproximado al orden de dt²).
 */
export function poseAntesDelPaso(c: EstadoCuerpo, dtS: number = PASO_FISICA_S): { posicion: Vector3; rotacion: Quaternion } {
  const posicion = new Vector3(...c.posicion).addScaledVector(new Vector3(...c.velocidadLineal), -dtS);
  const w = new Vector3(...c.velocidadAngular);
  const angulo = w.length() * dtS;
  const rotacion = new Quaternion(...c.rotacion);
  if (angulo > 1e-12) rotacion.premultiply(new Quaternion().setFromAxisAngle(w.normalize(), -angulo));
  return { posicion, rotacion };
}

/** Del marco del mundo al del vehículo con la pose de un cuerpo al empezar el paso (sus piezas están en el marco del vehículo respecto de su origen). */
export function aMarcoVehiculo(c: EstadoCuerpo | undefined): { punto: (p: Vec3) => Vec3; vector: (v: Vec3) => Vec3 } {
  if (!c) return { punto: (p) => [...p], vector: (v) => [...v] };
  const pose = poseAntesDelPaso(c);
  const inversa = pose.rotacion.invert();
  const t = pose.posicion;
  return {
    punto: (p) => aV(new Vector3(...p).sub(t).applyQuaternion(inversa)),
    vector: (v) => aV(new Vector3(...v).applyQuaternion(inversa)),
  };
}

/** Las fuerzas de aire de un paso de la prueba, en el marco del vehículo, y la velocidad del vehículo en ese marco (m/s). */
export function fuerzasAirePrueba(grafo: GrafoVehiculo, def: BuscarDefinicion, estado: EstadoFisico): { fuerzas: FuerzaAire[]; velocidad: Vec3 } {
  const principal = cuerpoPrincipal(grafo, def, estado.cuerpos);
  const marco = aMarcoVehiculo(principal);
  const fuerzas = estado.fuerzas
    .filter((f: FuerzaPieza) => esFuerzaAerodinamica(f))
    .map((f) => ({ uid: f.pieza, fuerza: marco.vector(f.fuerza), punto: marco.punto(f.punto), delCuerpo: f.tipo === undefined }));
  // La dirección del viento del paso: la del arrastre del vehículo entero (la física lo pone contra la velocidad de antes del paso); sin él, la velocidad
  // del cuerpo principal después del paso (la gravedad del paso la tuerce un poco: a 100 km/h, unos 0,3°).
  const arrastre = fuerzas.find((f) => f.delCuerpo && Math.hypot(...f.fuerza) > 1e-9);
  const velocidad: Vec3 = principal ? marco.vector(principal.velocidadLineal) : [0, 0, 0];
  if (arrastre) {
    const m = Math.hypot(...arrastre.fuerza);
    const rapidez = Math.hypot(...velocidad);
    return { fuerzas, velocidad: [(-arrastre.fuerza[0] / m) * rapidez, (-arrastre.fuerza[1] / m) * rapidez, (-arrastre.fuerza[2] / m) * rapidez] };
  }
  return { fuerzas, velocidad };
}

/** Radio del desvío de cada fuerza, en m: el de la pieza (media diagonal de su caja, 0,25 m o más); el del cuerpo, media anchura de la creación de través al viento. */
function fuentesDesvio(grafo: GrafoVehiculo, def: BuscarDefinicion, fuerzas: readonly FuerzaAire[], caja: { min: Vec3; max: Vec3 }, w: Vec3): FuenteDesvio[] {
  const porUid = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const medio: Vec3 = [(caja.max[0] - caja.min[0]) / 2, (caja.max[1] - caja.min[1]) / 2, (caja.max[2] - caja.min[2]) / 2];
  const deTraves = Math.max(0.25, Math.hypot(medio[0] * Math.sqrt(1 - w[0] * w[0]), medio[1] * Math.sqrt(1 - w[1] * w[1]), medio[2] * Math.sqrt(1 - w[2] * w[2])) / Math.SQRT2);
  return fuerzas.map((f) => {
    if (f.delCuerpo) return { punto: f.punto, fuerza: f.fuerza, radioM: deTraves };
    const p = porUid.get(f.uid);
    const d = p && def(p.tipo);
    if (!p || !d) return { punto: f.punto, fuerza: f.fuerza, radioM: 0.25 };
    const c = cajaPieza(d, p);
    const tam = c.isEmpty() ? new Vector3(0.5, 0.5, 0.5) : c.getSize(new Vector3());
    return { punto: f.punto, fuerza: f.fuerza, radioM: Math.max(0.25, tam.length() / 2) };
  });
}

/** Sustentación y arrastre de cada pieza que da fuerza de aire (descompuestas con el mismo viento que la suma), en el orden en que aparecen. */
function porPieza(fuerzas: readonly FuerzaAire[], velocidad: Vec3): NonNullable<CapaAire['porPieza']> {
  const grupos = new Map<Uid, { fuerza: Vec3 }[]>();
  for (const f of fuerzas) {
    const g = grupos.get(f.uid);
    if (g) g.push(f);
    else grupos.set(f.uid, [f]);
  }
  return [...grupos].map(([uid, fs]) => ({ uid, ...descomponerAire(fs, velocidad) }));
}

/**
 * Capa de aire (contrato `CalcularAire`). `velocidadKmh`: la del túnel en el taller o la real en la prueba (la dirección sale del cuerpo principal; si
 * está quieto, de frente). `lineasPedidas`: se dibujan hasta `LINEAS_AIRE_POR_DEFECTO`; por debajo de `LINEAS_AIRE_MIN`, ninguna, y lo dice.
 */
export const calcularAire: CalcularAire = (completo, def, estado, velocidadKmh, lineasPedidas, densidadAireKgM3 = DENSIDAD_AIRE_NIVEL_MAR) => {
  // F18 (D-165): sin lo suelto, como la física.
  const grafo = vehiculoUnido(completo, def);
  const pedidas = Number.isFinite(lineasPedidas) ? Math.max(0, Math.round(lineasPedidas)) : 0;
  const rapidez = Number.isFinite(velocidadKmh) ? Math.max(0, velocidadKmh) / 3.6 : 0;
  const rho = Number.isFinite(densidadAireKgM3) ? densidadAireKgM3 : DENSIDAD_AIRE_NIVEL_MAR;
  const cm = aV(centroDeMasa(grafo, def));
  const quieta = (motivo: string): CapaAire => ({ lineas: [], centroPresion: null, motivo, sustentacionN: 0, arrastreN: 0, lineasPedidas: pedidas, lineasDibujadas: 0, centroMasa: cm, porPieza: [] });
  if (grafo.piezas.length === 0) return quieta(MOTIVO_SIN_PIEZAS_COLOCADAS);
  if (!(rapidez >= 0.01)) return quieta(MOTIVO_SIN_VIENTO);
  if (!(rho > 0)) return quieta(MOTIVO_SIN_AIRE);

  // Hacia dónde va el vehículo, en su marco: en la prueba, la velocidad de su cuerpo principal; en el taller, de frente (un cohete, a lo largo de su eje).
  let fuerzas: FuerzaAire[];
  let dir: Vector3;
  if (estado) {
    const p = fuerzasAirePrueba(grafo, def, estado);
    fuerzas = p.fuerzas;
    dir = new Vector3(...p.velocidad);
    if (dir.length() < 1e-6) dir.set(0, 0, 1);
  } else {
    const dc = datosCohete(grafo, def);
    dir = dc ? dc.ejeLocal.clone() : new Vector3(0, 0, 1);
    fuerzas = fuerzasAireTaller(grafo, def, dir.clone().normalize().multiplyScalar(rapidez), rho);
  }
  dir.normalize();
  const velocidad: Vec3 = [dir.x * rapidez, dir.y * rapidez, dir.z * rapidez];

  // Solo el arrastre del vehículo entero (en su centro de masa) no es un centro de presión: hace falta una pieza que dé fuerza de aire propia.
  const conPiezas = fuerzas.some((f) => !f.delCuerpo && Math.hypot(...f.fuerza) > 1e-9);
  const cp = conPiezas ? centroDePresion(fuerzas) : null;
  const { sustentacionN, arrastreN } = descomponerAire(fuerzas, velocidad);

  const dibujar = pedidas < LINEAS_AIRE_MIN ? 0 : Math.min(pedidas, LINEAS_AIRE_POR_DEFECTO);
  const c = cajaVehiculo(grafo, def);
  const caja = c.isEmpty() ? { min: [cm[0] - 0.25, cm[1] - 0.25, cm[2] - 0.25] as Vec3, max: [cm[0] + 0.25, cm[1] + 0.25, cm[2] + 0.25] as Vec3 } : { min: aV(c.min), max: aV(c.max) };
  const w: Vec3 = [-dir.x, -dir.y, -dir.z];
  const lineas = dibujar > 0 ? trazarLineas(fuentesDesvio(grafo, def, fuerzas, caja, w), caja.min, caja.max, w, dibujar) : [];

  return {
    lineas,
    centroPresion: cp,
    ...(cp === null ? { motivo: !conPiezas && fuerzas.length > 0 ? MOTIVO_SOLO_CUERPO : MOTIVO_SIN_PIEZAS } : {}),
    sustentacionN,
    arrastreN,
    lineasPedidas: pedidas,
    lineasDibujadas: lineas.length,
    ...(lineas.length < pedidas ? { motivoLineas: motivoMenosLineas(lineas.length, pedidas) } : {}),
    centroMasa: cm,
    porPieza: porPieza(fuerzas, velocidad),
  };
};
