// Nodo `piezas-transmision` (F19, BL-T19-ARREGLOS, H3): una rueda que el diferencial gira sin estar unida al carro. Aquí se vuelve a unir donde estaba: se repara su unión si está rota o, si no
// la tiene, se corre a lo largo de su eje hasta la pieza de estructura más cercana y se une con su bisagra de siempre. Puro.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { arbolesDeGiro, MOTIVO_RUEDA_SUELTA } from '../../transmision';
import { reparar } from '../../vehiculo/dano';
import { puntosEnVehiculo, type BuscarDef } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { partesUnidas } from '../../vehiculo/unido';
import { alDiaTransmision } from './cadena';

/** Lo más que se corre una rueda para volver a su sitio, en m. Más lejos, no se sabe cuál es: la pone el jugador. */
const ALCANCE_M = 1;
/** Salirse de la línea del semieje cuesta esto por cada metro de más: la buena es la que queda frente a ella. */
const PESA_FUERA_DE_LINEA = 8;

/** El vehículo con esa rueda otra vez unida, o null si no hay de dónde. Pura. */
export function unirRuedaSuelta(g: GrafoVehiculo, def: BuscarDef, rueda: Uid): GrafoVehiculo | null {
  const suelta = (x: GrafoVehiculo) => arbolesDeGiro(x, def).some((a) => a.falta?.motivo === MOTIVO_RUEDA_SUELTA && a.falta.pieza === rueda);
  const p = g.piezas.find((x) => x.uid === rueda);
  const d = p && def(p.tipo);
  if (!p || !d) return null;
  const rota = g.uniones.some((u) => u.rota === true && (u.a.pieza === rueda || u.b.pieza === rueda));
  if (rota) {
    const r = reparar(g, [rueda]).grafo;
    if (!suelta(r)) return alDiaTransmision(r, def);
  }
  const eje = puntosEnVehiculo(d, p).find((x) => x.id === 'eje');
  if (!eje) return null;
  // El carro es la parte de quien la gira.
  const giro = g.giros?.find((x) => x.a.pieza === rueda || x.b.pieza === rueda);
  const partes = partesUnidas(g);
  const carro = giro && partes.get(giro.a.pieza === rueda ? giro.b.pieza : giro.a.pieza);
  const usados = new Set(g.uniones.flatMap((u) => [`${u.a.pieza}/${u.a.punto}`, `${u.b.pieza}/${u.b.punto}`]));
  const sitios = g.piezas.flatMap((q) => {
    const dq = def(q.tipo);
    if (dq?.categoria !== 'estructura' || partes.get(q.uid) !== carro) return [];
    return puntosEnVehiculo(dq, q).flatMap((punto) => {
      if (usados.has(`${q.uid}/${punto.id}`) || punto.normal.dot(eje.normal) > -0.98) return [];
      const va = punto.posicion.clone().sub(eje.posicion);
      const enLinea = eje.normal.clone().multiplyScalar(va.dot(eje.normal));
      const fuera = va.distanceTo(enLinea);
      return va.length() > ALCANCE_M ? [] : [{ q, punto, va, cuesta: va.length() + PESA_FUERA_DE_LINEA * fuera }];
    });
  });
  const mejor = sitios.sort((a, b) => a.cuesta - b.cuesta)[0];
  if (!mejor) return null;
  const posicion = new Vector3(...p.posicion).add(mejor.va).toArray().map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3;
  const nuevo: GrafoVehiculo = {
    ...g,
    piezas: g.piezas.map((x) => (x.uid === rueda ? { ...x, posicion } : x)),
    uniones: [...g.uniones, { uid: nuevoUid(g, 'u'), tipo: 'bisagra', a: { pieza: mejor.q.uid, punto: mejor.punto.id }, b: { pieza: rueda, punto: 'eje' } }],
  };
  const listo = alDiaTransmision(nuevo, def);
  return suelta(listo) ? null : listo;
}
