// Física del cohete (nodo `simulacion-fisica`, contrato `fuerzas-de-piezas`): lo que se lee del grafo para empujar y para el aire.
// Puro (sin Rapier): lo usan la simulación (empuje, arrastre y torque de cada paso) y `calculo-stats` (tiempo de empuje y altitud máxima),
// para que la estimación y la medida salgan de los mismos números.
import { Box3, Quaternion, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { esParametrica, parametrosEfectivos } from '../catalogo/parametricas/forma';
import type { BuscarDef } from '../vehiculo/geometria';
import { cajaPieza, colliderEscalado, cuaternionDe } from '../vehiculo/geometria';
import { AHUSADO_CONO_MAX, COEF_ARRASTRE, COSENO_CONO_ALINEADO, DESALINEACION_EMPUJE_GRADOS, REDUCCION_CONO_MAX } from './constantes';

/** Una orden de vuelo: cabeceo o guiñada de una pieza controlada, de −1 a 1. (El contrato `ordenes` solo trae `empujar`: ver la entrega.) */
export interface OrdenVuelo {
  pieza: Uid;
  tipo: 'cabeceo' | 'guinada';
  intensidad: number;
}

export interface PropulsorDatos {
  uid: Uid;
  /** Empuje con la energía y el mando a tope, en N. */
  empujeN: number;
  consumoW: number;
  /** Cuánto puede girar el empuje para cabeceo o guiñada, en rad. */
  cardanRad: number;
  /** Centro de la pieza y eje de empuje (su +Y local, girado con la pieza), en el marco del vehículo. */
  posLocal: Vector3;
  dirLocal: Vector3;
}

export interface AletaDatos {
  uid: Uid;
  posLocal: Vector3;
  /** Normal de la placa (su lado más fino), en el marco del vehículo. */
  normalLocal: Vector3;
  areaM2: number;
  /** Fuerza lateral del aire por m² (×). */
  cn: number;
  /** Fracción del área que cuenta como arrastre cuando el aire pasa de canto. */
  cdCanto: number;
}

export interface ConoDatos {
  uid: Uid;
  posLocal: Vector3;
  /** Área de la base que cubre del frente del cohete, en m². */
  areaBaseM2: number;
  /** Cuánto baja el arrastre de esa área (0 a 1): sube con el ahusado. */
  reduccion: number;
}

export interface DatosCohete {
  propulsores: PropulsorDatos[];
  aletas: AletaDatos[];
  /** Solo los conos con la punta hacia donde va el cohete. */
  conos: ConoDatos[];
  /** Eje del cohete (hacia donde empuja, promedio de los propulsores), en el marco del vehículo. */
  ejeLocal: Vector3;
  /** Área vista de frente (sin las aletas), en m². */
  areaFrontalM2: number;
  /** Parte del área de frente que cubren los conos, en m². */
  areaCubiertaM2: number;
  /** Área vista de lado (largo × ancho medio, sin las aletas), en m². */
  areaLateralM2: number;
  /** Centro de presión del cuerpo: el centro de su caja envolvente (sin las aletas), en el marco del vehículo. */
  cpLocal: Vector3;
}

function stat(def: BuscarDef, tipo: string, clave: string): number | undefined {
  return def(tipo)?.stats.find((s) => s.clave === clave)?.valor;
}

const EJE_Y = new Vector3(0, 1, 0);

/**
 * Lee del grafo todo lo del cohete, o devuelve null si no hay ningún propulsor (entonces el vehículo no es un cohete
 * y la física no cambia: el carro sigue con su arrastre de siempre).
 */
export function datosCohete(grafo: GrafoVehiculo, def: BuscarDef): DatosCohete | null {
  const propulsores: PropulsorDatos[] = [];
  const aletas: AletaDatos[] = [];
  const conosTodos: { uid: Uid; posLocal: Vector3; ejeLocal: Vector3; areaBaseM2: number; ahusado: number; reduccionMax: number }[] = [];
  const caja = new Box3();
  for (const p of grafo.piezas) {
    const d = def(p.tipo);
    if (!d) continue;
    const q = cuaternionDe(p.rotacion);
    const pos = new Vector3(...p.posicion);
    const empuje = d.categoria === 'propulsor' ? stat(def, p.tipo, 'empuje') : undefined;
    const cn = stat(def, p.tipo, 'cn');
    const reduccionCono = stat(def, p.tipo, 'reduccionArrastre');
    if (empuje !== undefined) {
      propulsores.push({
        uid: p.uid,
        empujeN: empuje,
        consumoW: d.energia.consumoW,
        cardanRad: (((stat(def, p.tipo, 'cardan') ?? 0) * Math.PI) / 180),
        posLocal: pos,
        dirLocal: EJE_Y.clone().applyQuaternion(q),
      });
    }
    if (cn !== undefined) {
      // Una placa: su normal es el lado más fino del collider; su área, el producto de los otros dos.
      const c = colliderEscalado(d, p);
      const m = c.tipo === 'caja' ? c.medidas : ([0.5, 0.5, 0.05] as const);
      const fino = m[0] <= m[1] && m[0] <= m[2] ? 0 : m[1] <= m[2] ? 1 : 2;
      const normal = new Vector3(fino === 0 ? 1 : 0, fino === 1 ? 1 : 0, fino === 2 ? 1 : 0).applyQuaternion(q);
      const area = fino === 0 ? m[1] * m[2] : fino === 1 ? m[0] * m[2] : m[0] * m[1];
      aletas.push({ uid: p.uid, posLocal: pos, normalLocal: normal, areaM2: area, cn, cdCanto: stat(def, p.tipo, 'cdCanto') ?? 0 });
      continue; // las aletas no cuentan para la forma del cuerpo
    }
    if (reduccionCono !== undefined && esParametrica(d)) {
      const m = colliderEscalado(d, p);
      const medidas = m.tipo === 'caja' ? m.medidas : ([0.5, 0.5, 0.5] as const);
      conosTodos.push({
        uid: p.uid,
        posLocal: pos,
        ejeLocal: EJE_Y.clone().applyQuaternion(q),
        areaBaseM2: medidas[0] * medidas[2],
        ahusado: parametrosEfectivos(d, p.parametros).ahusado,
        reduccionMax: reduccionCono / 100,
      });
    }
    caja.union(cajaPieza(d, p));
  }
  if (propulsores.length === 0) return null;

  const eje = propulsores.reduce((s, x) => s.add(x.dirLocal), new Vector3());
  if (eje.lengthSq() < 1e-6) eje.copy(EJE_Y);
  eje.normalize();

  // Áreas desde la caja del cuerpo: de frente = las dos medidas que no son del eje; de lado = largo × ancho medio.
  let areaFrontalM2 = 0;
  let areaLateralM2 = 0;
  const cp = new Vector3();
  if (!caja.isEmpty()) {
    const tam = caja.getSize(new Vector3());
    const k = Math.abs(eje.x) >= Math.abs(eje.y) && Math.abs(eje.x) >= Math.abs(eje.z) ? 'x' : Math.abs(eje.y) >= Math.abs(eje.z) ? 'y' : 'z';
    const otras = (['x', 'y', 'z'] as const).filter((a) => a !== k);
    areaFrontalM2 = tam[otras[0]!] * tam[otras[1]!];
    areaLateralM2 = tam[k] * ((tam[otras[0]!] + tam[otras[1]!]) / 2);
    caja.getCenter(cp);
  }

  // Un cono cuenta si su punta (+Y local) apunta hacia donde va el cohete; cubre su base del área de frente, sin pasarse.
  const conos: ConoDatos[] = [];
  let restante = areaFrontalM2;
  for (const c of conosTodos) {
    if (c.ejeLocal.dot(eje) < COSENO_CONO_ALINEADO || restante <= 0) continue;
    const area = Math.min(c.areaBaseM2, restante);
    restante -= area;
    conos.push({ uid: c.uid, posLocal: c.posLocal, areaBaseM2: area, reduccion: Math.min(1, (c.reduccionMax || REDUCCION_CONO_MAX) * (c.ahusado / AHUSADO_CONO_MAX)) });
  }
  return { propulsores, aletas, conos, ejeLocal: eje, areaFrontalM2, areaCubiertaM2: areaFrontalM2 - restante, areaLateralM2, cpLocal: cp };
}

/** CdA del cuerpo sin cono, en m²: el coeficiente de arrastre de siempre por el área de frente que los conos no cubren. */
export function cdACuerpoM2(d: DatosCohete): number {
  return COEF_ARRASTRE * Math.max(0, d.areaFrontalM2 - d.areaCubiertaM2);
}

/** CdA de un cono, en m²: su área cubierta con el arrastre bajado por su ahusado. */
export function cdAConoM2(c: ConoDatos): number {
  return COEF_ARRASTRE * (1 - c.reduccion) * c.areaBaseM2;
}

/** CdA de una aleta de canto (el aire pasando a lo largo de ella), en m². */
export function cdAAletaM2(a: AletaDatos): number {
  return a.cdCanto * a.areaM2;
}

/** CdA total a lo largo del eje del cohete, en m²: cuerpo + conos + aletas de canto. Lo usa la estimación de la altitud máxima. */
export function cdAAxialM2(d: DatosCohete): number {
  return cdACuerpoM2(d) + d.conos.reduce((s, c) => s + cdAConoM2(c), 0) + d.aletas.reduce((s, a) => s + cdAAletaM2(a), 0);
}

/**
 * Dirección del empuje de un propulsor en el marco del vehículo: su eje, girado por el cabeceo y la guiñada (hasta `cardanRad`)
 * y por la desalineación fija de siempre. Con el propulsor debajo del centro de masa, el empuje girado hacia atrás inclina la nariz
 * hacia adelante: `cabeceo` +1 lleva la nariz hacia +Z; `guinada` +1, hacia la derecha (−X), como `girar` en el carro.
 */
export function direccionEmpuje(dirLocal: Vector3, cabeceo: number, guinada: number, cardanRad: number): Vector3 {
  const eje1 = new Vector3(1, 0, 0);
  const eje2 = new Vector3().crossVectors(eje1, dirLocal);
  if (eje2.lengthSq() < 1e-6) eje2.set(0, 0, 1);
  eje2.normalize();
  const desalineacion = (DESALINEACION_EMPUJE_GRADOS * Math.PI) / 180;
  const q1 = new Quaternion().setFromAxisAngle(eje1, -cabeceo * cardanRad + desalineacion);
  const q2 = new Quaternion().setFromAxisAngle(eje2, -guinada * cardanRad + desalineacion * 0.6);
  return dirLocal.clone().applyQuaternion(q2).applyQuaternion(q1).normalize();
}
