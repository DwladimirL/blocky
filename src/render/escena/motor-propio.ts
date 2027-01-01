// `src/render/escena/` · los motores propios (F24, D-209): qué piezas llevan uno y qué les pasa. El dibujo baja a pedido (D-210); hasta que llega, se ve la caja de la pieza.
import { Color, type Group, type Mesh, type MeshToonMaterial } from 'three';
import type { Uid } from '../../contratos/comunes';
import type { EstadoMotorPropio } from '../../contratos/motor-propio';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { crearTrozoAPedido } from '../../perezoso/cargador';
import type { DondeSeDibuja } from './materiales';
import { EscenaVistas } from './vistas';

const TROZO = crearTrozoAPedido('el motor', () => import('../../perezoso/dibujo-motor'));
const SIN_ENERGIA = new Color('#8f8f8f');

export abstract class EscenaMotorPropio extends EscenaVistas {
  /** Dibuja el motor de cada pieza que lleve uno, en lugar de su caja. Sin ninguna, no hace ni baja nada. */
  protected ponerMotoresPropios(piezas: readonly PiezaColocada[], donde: DondeSeDibuja, manejando: boolean): void {
    const suyas = piezas.filter((p) => p.motorPropio);
    if (suyas.length === 0) return;
    const poner = (): void => {
      for (const p of suyas) {
        const malla = (manejando ? this.piezasManejo.get(p.uid)?.malla : this.mallas.get(p.uid));
        if (!malla || malla.userData.hueco) continue;
        const contorno = (manejando ? this.piezasManejo.get(p.uid)?.contorno : this.contornosTaller.get(p.uid)) ?? null;
        this.motoresPropios!.poner({ pieza: p as typeof p & { motorPropio: NonNullable<typeof p.motorPropio> }, malla, contorno, donde, manejando });
        this.marcarMotorPropio(p.uid, malla);
      }
    };
    if (this.motoresPropios) return poner();
    TROZO.cargar().then(
      (m) => {
        this.motoresPropios ??= m.crearMotoresPropios((uid, malla) => this.marcarMotorPropio(uid, malla));
        // Mientras bajaba pudo cambiar el vehículo: se piden los de ahora.
        if (this.ultimoGrafo) this.ponerMotoresPropios(this.ultimoGrafo.grafo.piezas, this.tallerDibujado ?? 'taller', false);
        if (this.manejoGrafo) this.ponerMotoresPropios(this.manejoGrafo.grafo.piezas, 'prueba', true);
      },
      // Sin red se queda la caja; el próximo cambio lo vuelve a pedir.
      () => undefined,
    );
  }

  /** Le pasa al motor la marca de su pieza: el marco de lo elegido, el tinte del diagnóstico o de una capa. */
  private marcarMotorPropio(uid: Uid, malla: Mesh): void {
    const deTaller = this.mallas.get(uid) === malla;
    const color = (malla.material as MeshToonMaterial).color;
    const base = malla.userData.colorBase as Color | undefined;
    const marcas = deTaller ? (this.ultimoGrafo?.marcas ?? {}) : {};
    const quitar = marcas.aQuitar === uid;
    const pintada = quitar || (!!base && !color.equals(base));
    const senalada = quitar || marcas.resaltada === uid || marcas.ancla === uid || marcas.origenCable === uid || (!!marcas.seleccion?.includes(uid) && this.eligiendoColor === null);
    this.motoresPropios!.marcar(malla, {
      tinte: pintada ? color : marcas.sinEnergia?.includes(uid) ? SIN_ENERGIA : null,
      marco: pintada ? color : senalada ? this.colores.acento! : null,
    });
    if (deTaller) this.vestirPieza(uid);
  }

  protected override repintar(uid: Uid): void {
    super.repintar(uid);
    const malla = this.modo === 'manejo' ? this.piezasManejo.get(uid)?.malla : this.mallas.get(uid);
    if (malla && this.motoresPropios?.lleva(malla)) this.marcarMotorPropio(uid, malla);
  }

  protected override vistasTrasRehacer(): void {
    this.ponerMotoresPropios(this.ultimoGrafo!.grafo.piezas, this.tallerDibujado ?? 'taller', false);
    super.vistasTrasRehacer();
  }

  /** Lo que se va a soltar no puede llevarse las formas que comparten otros motores. */
  protected override vaciar(g: Group): void {
    this.motoresPropios?.soltar(g);
    super.vaciar(g);
  }

  /**
   * F24: cómo va cada motor propio de la prueba (`MotorPropioEnJuego.estados`), una vez por cuadro. El dibujo sigue sus grados, no las vueltas por el tiempo; uno roto se ve en pedazos y con
   * humo. Sin motores, o mientras baja su dibujo, no hace nada.
   */
  moverMotoresPropios(estados: readonly EstadoMotorPropio[]): void {
    this.motoresPropios?.mover(estados);
  }
}
