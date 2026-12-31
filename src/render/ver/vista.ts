// Nodo `vista-piezas` (F20, D-189, D-190): pone el estado de la vista en la escena, por la capa que ella deja (`registrarCapaVista`).
import { type Box3, Color, type Group, type Line, type Material, Plane, Vector3 } from 'three';
import type { Uid } from '../../contratos/comunes';
import { modoDePieza, type PlanoCorte } from '../../contratos/vista-piezas';
import type { CapaVista, Escena, PiezaDibujada } from '../escena';
import type { EstadoVer } from './estado';
import { cajaDe, planoDe, TapaCorte } from './tapa';

const mismoSalvoElSitio = (a: PlanoCorte | null, b: PlanoCorte | null): boolean => !!a && !!b && a.eje === b.eje && a.lado === b.lado && a.tapa === b.tapa && a.elegidoEntero === b.elegidoEntero;

export class VistaDelTaller {
  private readonly plano = new Plane();
  readonly tapa: TapaCorte;
  private readonly capa: CapaVista;
  private puesta = false;
  private antes: { corte: PlanoCorte | null; modos: unknown; todo: string; bordes: boolean } | null = null;
  private sinFlecha = false;
  private dibujadas: readonly PiezaDibujada[] = [];
  /** Las piezas se volvieron a dibujar y la caja puede ser otra. */
  alMedir: () => void = () => {};

  constructor(
    private readonly escena: Escena,
    private readonly estado: EstadoVer,
    elegidas: () => readonly Uid[],
    neutro: string,
  ) {
    this.tapa = new TapaCorte(escena.scene, this.plano, new Color(neutro));
    const { plano } = this;
    const vista = () => estado.vista;
    const corte = { plano, entera: (uid: Uid) => !!vista().corte?.elegidoEntero && elegidas().includes(uid) };
    this.capa = {
      modoDe: (uid) => modoDePieza(vista(), uid),
      get sinBordes() {
        return !vista().bordes;
      },
      get sinPiso() {
        return !!estado.aislado;
      },
      get corte() {
        return vista().corte ? corte : null;
      },
      alAplicar: (piezas) => this.alAplicar(piezas),
    };
  }

  /** Cambió la vista. Deslizar el corte solo mueve el plano: no vuelve a vestir las piezas. */
  aplicar(): void {
    const v = this.estado.vista;
    if (v.corte) planoDe(v.corte, this.plano);
    const antes = this.antes;
    this.antes = { corte: v.corte, modos: v.modos, todo: v.todo, bordes: v.bordes };
    const si = !this.estado.deSiempre;
    if (si !== this.puesta) {
      this.puesta = si;
      this.escena.registrarCapaVista(si ? this.capa : null);
    } else if (si && antes && antes.todo === v.todo && antes.bordes === v.bordes && mismosModos(antes.modos as ReadonlyMap<Uid, string>, v.modos) && mismoSalvoElSitio(antes.corte, v.corte)) this.tapa.mover();
    else this.escena.refrescarVista();
  }

  private alAplicar(piezas: readonly PiezaDibujada[]): void {
    this.dibujadas = piezas;
    const corte = this.estado.vista.corte;
    this.cortarCables(piezas.length && corte ? [this.plano] : null);
    if (!piezas.length || !corte) return this.tapa.quitar();
    this.tapa.medir(piezas);
    this.tapa.poner(piezas, corte.tapa);
    this.alMedir();
  }

  /** La escena corta las piezas; un cable no es de ninguna y quedaría en el aire. */
  private cortarCables(planos: Plane[] | null): void {
    const { cables } = this.escena as unknown as { cables: Group };
    cables.traverse((o) => {
      const m = (o as Line).material as Material | undefined;
      if (m) m.clippingPlanes = planos;
    });
  }

  /** Lo que mide lo que se ve, sin contar el corte: es lo que recorre su barra. Vacía sin corte. */
  get caja(): Box3 {
    return this.tapa.caja;
  }

  /** ¿Queda algo de esa pieza a la vista? Ni oculta ni del todo en el lado que quitó el corte. */
  seVe(uid: Uid): boolean {
    if (modoDePieza(this.estado.vista, uid) === 'oculta') return false;
    const d = this.dibujadas.find((p) => p.uid === uid);
    if (!d?.cortada) return true;
    const { min, max } = cajaDe(d.malla);
    const n = this.plano.normal;
    return this.plano.distanceToPoint(new Vector3(n.x > 0 ? max.x : min.x, n.y > 0 ? max.y : min.y, n.z > 0 ? max.z : min.z)) > 0;
  }

  /** «Solo esto» se mira sin piso: del piso se ocupa la escena (`sinPiso`); la flecha del frente no tiene cómo pedirse. Se llama en cada cuadro: la escena la vuelve a encender. */
  cuadro(aislado: boolean): void {
    const { flechaFrente } = this.escena as unknown as { flechaFrente: { visible: boolean } };
    if (aislado) flechaFrente.visible = false;
    else if (this.sinFlecha) flechaFrente.visible = this.escena.modoEscena === 'taller';
    this.sinFlecha = aislado;
  }
}

function mismosModos(a: ReadonlyMap<Uid, string>, b: ReadonlyMap<Uid, string>): boolean {
  return a.size === b.size && [...a].every(([u, m]) => b.get(u) === m);
}
