// Ayudas de las pruebas de la caja armada (BL-T19-CAJA): la caja del contrato con otros dientes, con el collarín corrido o con un engranaje de paso.
import { CATALOGO_F13 } from '../../../src/catalogo';
import { CAJA_ARMADA_EJEMPLO, carroConTransmision, PIEZAS_TRANSMISION_EJEMPLO, UIDS_TRANSMISION } from '../../../src/contratos/ejemplos/transmision';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { cadenasDe } from '../../../src/editor/conectores/cadena';
import { ponerLoQueFalta } from '../../../src/editor/conectores/sitios-transmision';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { leerCajaDe, type DatosDeCaja } from '../../../src/transmision/caja-armada';

// El motor con brida es de prueba; las demás son las del juego.
const DEFS = new Map([...PIEZAS_TRANSMISION_EJEMPLO, ...CATALOGO_F13.piezas].map((d) => [d.id, d]));
export const def = (tipo: string) => DEFS.get(tipo);

export function cajaDe(g: GrafoVehiculo, conjunto: string | null = null): DatosDeCaja {
  const l = leerCajaDe(g, def, conjunto);
  if (!l?.datos) throw new Error(`no es una caja: ${JSON.stringify(l)}`);
  return l.datos;
}

export function conDientes(g: GrafoVehiculo, dientes: Record<Uid, number>): GrafoVehiculo {
  return { ...g, piezas: g.piezas.map((p) => (dientes[p.uid] ? { ...p, medidas: { dientes: dientes[p.uid]! } } : p)) };
}

/** El collarín corrido `dz` m a lo largo de su eje. */
export function correrCollarin(g: GrafoVehiculo, dz: number): GrafoVehiculo {
  return { ...g, piezas: g.piezas.map((p) => (p.uid === 'o1' ? { ...p, posicion: [p.posicion[0], p.posicion[1], p.posicion[2] + dz] } : p)) };
}

/** La 2.ª pasa a ser la reversa: 12 mueve a uno de paso de 16, y ese a uno de 24 en la salida. El de paso va en su propio eje, por arriba. */
export function conPaso(): GrafoVehiculo {
  const g = conDientes(structuredClone(CAJA_ARMADA_EJEMPLO), { n3: 12, n4: 24 });
  // Radios de 37,5, 50 y 75 mm: el de paso toca a los dos.
  const [a, b, d] = [0.0875, 0.125, 0.15];
  const x = (a ** 2 - b ** 2 + d ** 2) / (2 * d);
  const donde = [-0.075 + x, 0.5 + Math.sqrt(a ** 2 - x ** 2)] as const;
  const z = g.piezas.find((p) => p.uid === 'n3')!.posicion[2];
  g.piezas.push(
    { uid: 'e3', tipo: 'eje-chico', posicion: [...donde, z], rotacion: [0, 90, 0], enGrilla: false, medidas: { largo: 50 } },
    { uid: 'n5', tipo: 'engranaje-chico', posicion: [...donde, z], rotacion: [0, 0, 0], enGrilla: false, medidas: { dientes: 16 } },
  );
  const engranan = (uid: Uid, p: Uid, q: Uid) => ({ uid, tipo: 'engranaje' as const, a: { pieza: p, punto: 'z+' }, b: { pieza: q, punto: 'z+' } });
  g.uniones = [
    ...g.uniones.filter((u) => u.uid !== 'u13'),
    { uid: 'u14', tipo: 'bisagra', a: { pieza: 'n5', punto: 'z+' }, b: { pieza: 'e3', punto: 'x+' }, ancla: [...donde, z], eje: [0, 0, 1], conector: { a: { id: 'agujero-0', clase: 'agujero' }, b: { id: 'eje', clase: 'eje' } } },
    engranan('u15', 'n3', 'n5'),
    engranan('u16', 'n5', 'n4'),
  ];
  return g;
}

export const U = UIDS_TRANSMISION;

/** El carro de ejemplo del contrato con las piezas del juego: el chasis largo, y la caja comprada con esas marchas. */
export function carroConComprada(marchas: number[]): GrafoVehiculo {
  return carroConTransmision({ caja: { marchas } });
}

/** El mismo carro con la caja armada en el lugar de la comprada: sostenida por el chasis, y unida por sus bridas al acople y al cardán. */
export function carroConCaja(caja: GrafoVehiculo = CAJA_ARMADA_EJEMPLO): GrafoVehiculo {
  const g = carroConComprada([2, 1]);
  const uniones = g.uniones.map((u) =>
    u.uid === 'u5'
      ? { ...u, b: { pieza: 'f1', punto: 'z+' }, conector: { ...u.conector!, b: { id: 'brida', clase: 'brida' as const } } }
      : u.uid === 'u6'
        ? { ...u, a: { pieza: 'f2', punto: 'z+' }, conector: { ...u.conector!, a: { id: 'brida', clase: 'brida' as const } } }
        : u,
  );
  // Los uids de los dos ejemplos se pisan en las uniones.
  const suyas = caja.uniones.map((u) => ({ ...u, uid: `c${u.uid}` }));
  const alMedio = (z: number) => z + 0.1;
  return {
    ...g,
    piezas: [...g.piezas.filter((p) => p.uid !== U.caja), ...caja.piezas.map((p) => ({ ...p, conjunto: 'conjunto-1', posicion: [p.posicion[0], p.posicion[1] + 0.05, alMedio(p.posicion[2])] as [number, number, number] }))],
    uniones: [...uniones, ...suyas, { uid: 'u99', tipo: 'fija', a: { pieza: U.chasisMedio, punto: 'y+' }, b: { pieza: 'v1', punto: 'y-' } }],
    conjuntos: [{ id: 'conjunto-1', nombre: 'Mi caja', posicion: [0, 0, 0], rotacion: [0, 0, 0] }],
  };
}

/** Un chasis con motor, ruedas y acople, y la caja del kit terminada a su lado, en su conjunto: lo que hay antes de «Llevarla al carro». Sus uids llevan una q delante. */
export function carroConCajaAlLado(): GrafoVehiculo {
  const chasis = chasisDeEscalera();
  const g = ponerLoQueFalta(chasis, def, cadenasDe(chasis, def)[0]!.motor.pieza, false).grafo;
  const c = kitDeFabrica('kit-caja')!.crear();
  const mover = (v: Vec3): Vec3 => [v[0] + 2.2, v[1] + 0.3, v[2]];
  const conjunto = 'conjunto-7';
  return {
    ...g,
    piezas: [...g.piezas, ...c.piezas.map((p) => ({ ...p, uid: `q${p.uid}`, posicion: mover(p.posicion), conjunto }))],
    uniones: [...g.uniones, ...c.uniones.map((u) => ({ ...u, uid: `q${u.uid}`, a: { ...u.a, pieza: `q${u.a.pieza}` }, b: { ...u.b, pieza: `q${u.b.pieza}` }, ...(u.ancla ? { ancla: mover(u.ancla) } : {}) }))],
    conjuntos: [...(g.conjuntos ?? []), { ...c.conjuntos![0]!, id: conjunto, posicion: mover(c.conjuntos![0]!.posicion) }],
  };
}
