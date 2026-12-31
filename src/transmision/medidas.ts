// Nodo `transmision-armada` (F19, D-174, D-180): la configuración entera de cada pieza de un camino, a la medida de su motor, y lo que pesa. Puro.
//
// Manda lo puesto a mano; después, lo que pide el motor con `aLaMedida` de F21; al final, la fábrica. La reversa cuenta como una marcha más: también tiene que aguantar.
import type { Uid } from '../contratos/comunes';
import type { ArbolGiro, NodoGiro, TipoDiferencial } from '../contratos/transmision';
import { CAMPOS_A_LA_MEDIDA, LARGO_CARDAN_M } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { DefinicionPieza } from '../contratos/catalogo';
import { masaEmbragueKg } from '../taller-motores/transmision/acople';
import { masaCajaKg } from '../taller-motores/transmision/caja';
import { TRANSMISION_BASE } from '../taller-motores/transmision/cajas';
import { masaCardanKg } from '../taller-motores/transmision/cardan';
import { masaDiferencialKg } from '../taller-motores/transmision/diferencial';
import { aLaMedida, type ConfigTransmision } from '../taller-motores/transmision';
import { colliderEscalado, medidasLocales, type BuscarDef } from '../vehiculo/geometria';
import { arbolesDeGiro } from './arbol';
import { conCajasArmadas } from './caja-armada';
import { datosDeMotor } from './motores';

/** La de F21 más la reversa, que allá no existe. Los campos de una pieza que falta son los de la transmisión base. */
export type ConfigArmada = ConfigTransmision & { reversa: number };

/** Lo que le puede llegar a cada salida de un diferencial, como parte de lo que le entra: el autoblocante da hasta 2,5 veces más a una; el bloqueado, todo. */
export const A_UNA_SALIDA: Record<TipoDiferencial, number> = { abierto: 0.5, autoblocante: 2.5 / 3.5, bloqueado: 1 };

/** La configuración de cada pieza del camino de un motor: el acople, la caja, los cardanes y los diferenciales. Vale también con el camino incompleto. */
export function medidasDeTransmision(arbol: ArbolGiro, entrada: GrafoVehiculo, catalogo: BuscarDef): Map<Uid, ConfigArmada> {
  const { grafo, def } = conCajasArmadas(entrada, catalogo);
  const { parMaxNm, rpmCorte } = datosDeMotor(grafo, def, arbol.motor);
  const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const r = new Map<Uid, ConfigArmada>();

  /** Mide las piezas en línea desde `desde` hasta el próximo diferencial, y sigue por sus salidas. `marchas`: vueltas del motor por cada vuelta que entra a `desde`, por lo que recibe del par. */
  const medir = (desde: NodoGiro, antes: ConfigArmada, marchas: readonly number[] | null): void => {
    const linea: NodoGiro[] = [];
    for (let n: NodoGiro | undefined = desde; n && n.papel !== 'rueda'; n = n.papel === 'diferencial' ? undefined : n.salidas[0]) linea.push(n);
    if (!linea.length) return;
    let t: ConfigArmada = { ...antes };
    let aMano: Partial<ConfigArmada> = {};
    for (const n of linea) {
      const p = piezas.get(n.pieza)!;
      const d = def(p.tipo)!;
      t = { ...t, ...d.piezaTransmision!.fabrica, ...p.transmision };
      aMano = { ...aMano, ...Object.fromEntries(CAMPOS_A_LA_MEDIDA.flatMap((c) => (p.transmision?.[c] === undefined ? [] : [[c, p.transmision[c]]]))) };
      if (n.papel === 'cardan') t.cardanLargoM = Math.min(LARGO_CARDAN_M.max, Math.max(LARGO_CARDAN_M.min, Math.max(...medidasLocales(colliderEscalado(d, p)))));
    }
    // Una caja armada puede no tener reversa: va en 0 y no carga a nadie.
    const entran = marchas ?? [...t.marchas, t.reversa].filter((m) => m > 0);
    const c: ConfigArmada = { ...aLaMedida({ ...t, marchas: [...entran] }, parMaxNm, rpmCorte), marchas: [...t.marchas], ...aMano };
    for (const n of linea) r.set(n.pieza, c);
    const ultimo = linea.at(-1)!;
    if (ultimo.papel === 'diferencial') for (const s of ultimo.salidas) medir(s, c, entran.map((m) => m * c.relacionFinal * A_UNA_SALIDA[c.diferencial]));
  };
  const primera = arbol.raiz.salidas[0];
  if (primera) medir(primera, { ...TRANSMISION_BASE, reversa: Math.max(...TRANSMISION_BASE.marchas) }, null);
  return r;
}

/** Lo que pesa una pieza con esa configuración, en kg. */
function masaDePiezaKg(d: DefinicionPieza, c: ConfigArmada): number {
  switch (d.piezaTransmision!.papel) {
    case 'acople':
      // Como en `masaTransmisionKg` de F21: el disco y su plato, o el convertidor con su aceite.
      return c.acople === 'embrague' ? 2 * masaEmbragueKg(c) : 14 * (c.convertidorDiametroMm / 280) ** 3;
    case 'caja':
      return masaCajaKg({ ...c, marchas: [...c.marchas, c.reversa] });
    case 'cardan':
      return masaCardanKg(c);
    case 'diferencial':
      return masaDiferencialKg(c);
  }
}

/** Lo que pesa cada pieza de las transmisiones del vehículo, en kg. Las que no están en ningún camino no salen: pesan lo de su definición. */
export function masasDeTransmisionKg(grafo: GrafoVehiculo, def: BuscarDef): Map<Uid, number> {
  const r = new Map<Uid, number>();
  const tipos = new Map(grafo.piezas.map((p) => [p.uid, p.tipo]));
  for (const a of arbolesDeGiro(grafo, def)) {
    for (const [uid, c] of medidasDeTransmision(a, grafo, def)) {
      const d = def(tipos.get(uid)!)!;
      // Una caja armada no sale: ya pesan sus piezas.
      if (d.piezaTransmision) r.set(uid, masaDePiezaKg(d, c));
    }
  }
  return r;
}

const DE_PIEZA = '@';
/**
 * El mismo vehículo y su catálogo, con las piezas de la transmisión pesando lo de su medida: cada una pasa a un tipo propio, igual al suyo salvo la masa. Para las cuentas, no para
 * guardar. Sin transmisión, los mismos dos. Pura.
 */
export function conMasaDeTransmision(grafo: GrafoVehiculo, def: BuscarDef): { grafo: GrafoVehiculo; def: BuscarDef } {
  const masas = masasDeTransmisionKg(grafo, def);
  if (masas.size === 0) return { grafo, def };
  const propias = new Map<string, DefinicionPieza>();
  const piezas = grafo.piezas.map((p) => {
    const kg = masas.get(p.uid);
    if (kg === undefined) return p;
    const tipo = `${p.tipo}${DE_PIEZA}${p.uid}`;
    propias.set(tipo, { ...def(p.tipo)!, masa: { modo: 'fija', kg } });
    return { ...p, tipo };
  });
  return { grafo: { ...grafo, piezas }, def: (tipo) => propias.get(tipo) ?? def(tipo) };
}
