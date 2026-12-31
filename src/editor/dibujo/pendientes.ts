// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): los contornos sin hondo. Son de la sesión: no van al grafo ni al plano, se quedan en su cara también con
// «Dibujar» cerrado y Deshacer los quita. Un contorno que recibió su hondo deja de verse porque la pieza ya trae el dibujo con su mismo id; si ese paso se deshace,
// el contorno vuelve solo. Puro: el controlador le da el grafo y el lugar en el historial.
import type { Uid } from '../../contratos/comunes';
import type { ContornoPendiente, Rasgo } from '../../contratos/rasgos';
import { pasosDePieza } from '../../contratos/pasos';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { idLibre } from '../../catalogo/malla/rasgos';
import { conHondo, dibujosALaVista, type ConDibujos } from './cambio';

interface Guardado {
  pieza: Uid;
  contorno: ContornoPendiente;
  /** Dónde estaba el historial al dibujarlo: Deshacer lo quita antes que ese paso, y después de los que vinieron luego. */
  indice: number;
}

export class ContornosPendientes {
  private lista: Guardado[] = [];
  /** Los ids que ya se usaron en la sesión: un dibujo borrado puede volver con Deshacer. */
  private readonly usados = new Map<Uid, Set<string>>();

  /** Los que se ven en una pieza: los que no son ya un dibujo de ella. */
  de(p: ConDibujos & Pick<PiezaColocada, 'uid'>): ContornoPendiente[] {
    const suyos = this.lista.filter((x) => x.pieza === p.uid);
    if (!suyos.length) return [];
    const hechos = new Set(dibujosALaVista(p).map((r) => r.id));
    return suyos.filter((x) => !hechos.has(x.contorno.id)).map((x) => x.contorno);
  }

  /** Un id que no usa ningún dibujo ni contorno de la pieza, de ahora o de antes. */
  idNuevo(p: ConDibujos & Pick<PiezaColocada, 'uid'>): string {
    const usados = [...(this.usados.get(p.uid) ?? [])].map((id) => ({ id }) as Rasgo);
    // También los de sus pasos, apagados o de otra clase (F23): el número no se repite.
    const pasos = (pasosDePieza(p)?.lista ?? []).map(({ id }) => ({ id }) as Rasgo);
    return idLibre([...pasos, ...usados]);
  }

  poner(pieza: Uid, contorno: ContornoPendiente, indice: number): void {
    const i = this.lista.findIndex((x) => x.pieza === pieza && x.contorno.id === contorno.id);
    if (i >= 0) this.lista[i] = { ...this.lista[i]!, contorno };
    else this.lista.push({ pieza, contorno, indice });
    if (!this.usados.has(pieza)) this.usados.set(pieza, new Set());
    this.usados.get(pieza)!.add(contorno.id);
  }

  quitar(pieza: Uid, id?: string): void {
    this.lista = this.lista.filter((x) => x.pieza !== pieza || (id !== undefined && x.contorno.id !== id));
  }

  vaciar(): void {
    this.lista = [];
    this.usados.clear();
  }

  /** El último contorno a la vista que se dibujó después del último paso del historial: el que quita Deshacer. */
  paraDeshacer(g: Readonly<GrafoVehiculo>, indice: number): { pieza: Uid; contorno: ContornoPendiente } | null {
    for (let i = this.lista.length - 1; i >= 0; i--) {
      const x = this.lista[i]!;
      if (x.indice < indice) continue;
      const p = g.piezas.find((q) => q.uid === x.pieza);
      if (p && this.de(p).some((c) => c.id === x.contorno.id)) return x;
    }
    return null;
  }

  /** Las piezas con algún contorno a la vista. */
  piezas(g: Readonly<GrafoVehiculo>): { pieza: PiezaColocada; contornos: ContornoPendiente[] }[] {
    const uids = new Set(this.lista.map((x) => x.pieza));
    return g.piezas.flatMap((p) => {
      const contornos = uids.has(p.uid) ? this.de(p) : [];
      return contornos.length ? [{ pieza: p as PiezaColocada, contornos }] : [];
    });
  }
}

const orden = (id: string) => Number(/^r(\d+)$/.exec(id)?.[1] ?? 0);
/** Los dibujos de una pieza y sus contornos en el orden en que se hicieron: así «Círculo 1» no cambia de nombre al darle hondo antes al 2. Pura. */
export function listaParaNombrar(rasgos: readonly Rasgo[], pendientes: readonly ContornoPendiente[]): Rasgo[] {
  return [...rasgos, ...pendientes.map((c) => conHondo(c, 1))].sort((a, b) => orden(a.id) - orden(b.id));
}
