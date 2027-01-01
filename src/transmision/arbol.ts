// Nodo `transmision-armada` (F19, D-172, D-173): del grafo, el árbol de giro de cada motor, o lo primero que corta su camino. Puro: sin Rapier, sin Three y sin DOM.
//
// El giro pasa por dos bridas unidas y por los `giros` del grafo; una unión cualquiera no lo lleva. Una pieza de una entrada y una salida lo pasa en los dos sentidos: puesta al revés
// funciona igual, porque a la vista es la misma. Un diferencial solo recibe por su entrada.
import type { Uid } from '../contratos/comunes';
import type { ArbolGiro, CodigoFalta, FaltaGiro, NodoGiro, PapelGiro, PapelTransmision, TramoGiro } from '../contratos/transmision';
import { faltaGiro, PAPELES_TRANSMISION, piezasPorPoner, SIGUE_A } from '../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { esCategoriaRueda } from '../fisica/ruedas';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { partesUnidas } from '../vehiculo/unido';
import { cajasAMedias, conCajasArmadas, loQueFaltaEnCaja } from './caja-armada';

/** Lo que sale de una brida: por dónde, a qué pieza y a cuál de sus bridas. */
interface Paso {
  brida: string;
  otra: Uid;
  bridaOtra: string;
  tramo: TramoGiro;
  rota: boolean;
}

/** ¿Une dos bridas? Es la única clase de unión que lleva giro. Pura. */
export const esUnionDeBridas = (u: GrafoVehiculo['uniones'][number]): boolean => u.conector?.a.clase === 'brida' && u.conector.b.clase === 'brida';

/** El vehículo sin las uniones de bridas: así se reconoce un motor armado, sin tomar su acople y su caja por parte del cigüeñal. Sin ninguna, el mismo. Pura. */
export const grafoSinBridas = (grafo: GrafoVehiculo): GrafoVehiculo => (grafo.uniones.some(esUnionDeBridas) ? { ...grafo, uniones: grafo.uniones.filter((u) => !esUnionDeBridas(u)) } : grafo);

function pasosDeGiro(grafo: GrafoVehiculo): Map<Uid, Paso[]> {
  const pasos = new Map<Uid, Paso[]>();
  const poner = (de: Uid, p: Paso) => {
    const suyos = pasos.get(de) ?? [];
    // Dos por la misma brida no debería haber: vale la primera entera.
    const igual = suyos.findIndex((x) => x.brida === p.brida);
    if (igual < 0) suyos.push(p);
    else if (suyos[igual]!.rota && !p.rota) suyos[igual] = p;
    pasos.set(de, suyos);
  };
  const unir = (tramo: TramoGiro, a: Uid, bridaA: string, b: Uid, bridaB: string, rota: boolean) => {
    poner(a, { brida: bridaA, otra: b, bridaOtra: bridaB, tramo, rota });
    poner(b, { brida: bridaB, otra: a, bridaOtra: bridaA, tramo, rota });
  };
  for (const u of grafo.uniones) if (esUnionDeBridas(u)) unir({ por: 'union', uid: u.uid }, u.a.pieza, u.conector!.a.id, u.b.pieza, u.conector!.b.id, u.rota === true);
  for (const g of grafo.giros ?? []) unir({ por: 'giro', uid: g.uid }, g.a.pieza, g.a.brida, g.b.pieza, g.b.brida, g.rota === true);
  return pasos;
}

/** Un motor y las piezas por donde sale su giro: él mismo, o el cigüeñal de uno armado, que se nombra por su primer cilindro como en `planTren`. */
interface Fuente {
  motor: Uid;
  salidas: Uid[];
}
function fuentes(grafo: GrafoVehiculo, def: BuscarDef, llevanGiro: ReadonlyMap<Uid, Paso[]>): Fuente[] {
  const r: Fuente[] = grafo.piezas.filter((p) => ['motor', 'motor-cilindros', 'motor-propio'].includes(def(p.tipo)?.categoria ?? '') && llevanGiro.has(p.uid)).map((p) => ({ motor: p.uid, salidas: [p.uid] }));
  // Las bridas no cuentan para reconocerlo: con ellas, el cigüeñal quedaría en un solo cuerpo con la caja y con el chasis que la sostiene.
  for (const m of motoresArmados(grafoSinBridas(grafo), def)) {
    const motor = m.cilindros[0]?.cilindro;
    if (motor && m.ciguenal.some((c) => llevanGiro.has(c))) r.push({ motor, salidas: [...m.ciguenal] });
  }
  return r;
}

/** Una rueda motriz que no está unida al carro: el semieje la mueve, y ella no mueve a nadie (BL-T19-ARREGLOS, H3). */
export const MOTIVO_RUEDA_SUELTA = 'La rueda está suelta';

/** Un corte, antes de saber qué piezas sueltas hay por ahí. */
type Corte = Omit<FaltaGiro, 'motivo' | 'porPoner'>;

/** El árbol de giro de cada motor cuya brida da a una pieza de la transmisión, completo o con lo primero que le falta. Un motor que no sale aquí usa el camino de siempre (D-175). */
export function arbolesDeGiro(entrada: GrafoVehiculo, catalogo: BuscarDef): ArbolGiro[] {
  if (!entrada.giros?.length && !entrada.uniones.some(esUnionDeBridas)) return [];
  // Una caja armada en la mesa (D-177) es una caja más: la nombra su brida de entrada.
  const { grafo, def } = conCajasArmadas(entrada, catalogo);
  const pasos = pasosDeGiro(grafo);
  const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const defDe = (uid: Uid) => def(piezas.get(uid)?.tipo ?? '');
  let partes: Map<Uid, number> | null = null;
  const parteDe = () => (partes ??= partesUnidas(entrada));
  const papelDe = (uid: Uid): PapelTransmision | 'rueda' | null => defDe(uid)?.piezaTransmision?.papel ?? (esCategoriaRueda(defDe(uid)?.categoria) ? 'rueda' : null);

  const armados = fuentes(grafo, def, pasos).flatMap(({ motor, salidas }) => {
    const salida = salidas.flatMap((pieza) => (pasos.get(pieza) ?? []).map((paso) => ({ pieza, paso }))).find(({ paso }) => defDe(paso.otra)?.piezaTransmision);
    if (!salida) return [];
    const raiz: NodoGiro = { pieza: motor, papel: 'motor', llega: null, salidas: [] };
    const vistas = new Set<Uid>([motor, ...salidas]);
    let corte: Corte | null = null;

    /** Cruza un paso desde `nodo`; `pieza` es la que tiene la brida. Al primer corte se detiene todo. */
    const cruzar = (nodo: NodoGiro, pieza: Uid, p: Paso): void => {
      if (p.rota) {
        corte = { codigo: 'rota', pieza: p.otra };
        return;
      }
      if (vistas.has(p.otra)) {
        corte = { codigo: 'ciclo', pieza, brida: p.brida, con: p.otra };
        return;
      }
      const papel = papelDe(p.otra);
      const sigue = SIGUE_A[nodo.papel];
      if (!piezas.has(p.otra) && nodo.papel === 'diferencial') {
        corte = { codigo: 'falta-rueda', pieza: p.otra };
        return;
      }
      if (!papel || !sigue.includes(papel)) {
        // Si lo que hay va más adelante en el camino, falta lo de en medio; si no, sobra ahí.
        const orden: readonly PapelGiro[] = PAPELES_TRANSMISION;
        const falta = sigue[0]!;
        corte = papel && papel !== 'rueda' && nodo.papel !== 'diferencial' && orden.indexOf(papel) > orden.indexOf(falta) ? { codigo: `falta-${falta}` as CodigoFalta, pieza, brida: p.brida } : { codigo: 'sigue', pieza: p.otra };
        return;
      }
      const t = defDe(p.otra)?.piezaTransmision;
      if (papel === 'diferencial' && t?.entrada !== p.bridaOtra) {
        corte = { codigo: 'sigue', pieza: p.otra };
        return;
      }
      const hijo: NodoGiro = { pieza: p.otra, papel, llega: { ...p.tramo }, salidas: [] };
      vistas.add(p.otra);
      nodo.salidas.push(hijo);
      if (!t) return;
      const salen = [t.entrada, ...t.salidas].filter((b) => b !== p.bridaOtra);
      for (const brida of salen) {
        const siguiente = pasos.get(p.otra)?.find((x) => x.brida === brida);
        if (siguiente) cruzar(hijo, p.otra, siguiente);
        else if (papel !== 'diferencial') corte = { codigo: codigoQueFalta(t.papel), pieza: p.otra, brida };
        if (corte) return;
      }
      if (!hijo.salidas.length) corte = { codigo: 'falta-rueda', pieza: p.otra };
    };
    /** Con la brida libre. Tras la caja puede ir el cardán o el diferencial: sin ninguno de los dos, primero se pone el diferencial (`ORDEN_DE_PONER`). */
    const codigoQueFalta = (papel: PapelTransmision): CodigoFalta => {
      const hay = (x: PapelTransmision) => grafo.piezas.some((q) => papelDe(q.uid) === x);
      return papel === 'caja' && !hay('cardan') && !hay('diferencial') ? 'falta-diferencial' : (`falta-${SIGUE_A[papel][0]!}` as CodigoFalta);
    };

    cruzar(raiz, salida.pieza, salida.paso);
    if (!corte) {
      const suelta = enOrden(raiz).find((n) => n.papel === 'rueda' && parteDe().get(n.pieza) !== parteDe().get(motor));
      if (suelta) corte = { codigo: 'falta-rueda', pieza: suelta.pieza };
    }
    return [{ raiz, vistas, salida: salida.pieza, corte: corte as Corte | null }];
  });

  const enUnCamino = new Set(armados.flatMap((a) => [...a.vistas]));
  return armados.map(({ raiz, salida, corte }) => {
    const nodos = enOrden(raiz);
    const ruedas = corte ? [] : nodos.filter((n) => n.papel === 'rueda').map((n) => n.pieza);
    return { motor: raiz.pieza, raiz, ruedas, falta: corte && conLoQueFalta(corte, salida, nodos) };
  });

  /** Suma las piezas por poner. Cuentan las del camino y, de las que no están en ninguno, la más cercana al corte. */
  function conLoQueFalta({ codigo, pieza, brida, con }: Corte, salida: Uid, nodos: readonly NodoGiro[]): FaltaGiro {
    const mas = { ...(brida !== undefined ? { brida } : {}), ...(con !== undefined ? { con } : {}) };
    if (codigo === 'falta-rueda' && papelDe(pieza) !== 'diferencial') return { ...faltaGiro(codigo, pieza, mas), motivo: MOTIVO_RUEDA_SUELTA };
    // Donde va la caja hay una propia a la que le falta algo: eso es lo que falta, y no una comprada.
    if (codigo === 'sigue' || codigo === 'falta-caja') {
      const medias = cajasAMedias(entrada, catalogo);
      const suya = medias.find((c) => c.piezas.includes(pieza)) ?? (codigo === 'falta-caja' ? medias[0] : undefined);
      if (suya) return { ...faltaGiro('falta-caja', pieza, mas), motivo: loQueFaltaEnCaja(suya.casi) };
    }
    if (!codigo.startsWith('falta-') || codigo === 'falta-rueda') return faltaGiro(codigo, pieza, mas);
    const desde = piezas.get(pieza)!.posicion;
    const lejos = (p: PiezaColocada) => Math.hypot(...p.posicion.map((x, i) => x - desde[i]!));
    const puestas: Partial<Record<PapelTransmision, Uid>> = {};
    for (const papel of PAPELES_TRANSMISION) {
      const uid = nodos.find((n) => n.papel === papel)?.pieza ?? grafo.piezas.filter((p) => papelDe(p.uid) === papel && !enUnCamino.has(p.uid)).sort((a, b) => lejos(a) - lejos(b))[0]?.uid;
      if (uid) puestas[papel] = uid;
    }
    const porPoner = piezasPorPoner(salida, puestas);
    return faltaGiro(codigo, pieza, { ...mas, ...(porPoner.length ? { porPoner } : {}) });
  }
}

const enOrden = (n: NodoGiro): NodoGiro[] => [n, ...n.salidas.flatMap(enOrden)];
