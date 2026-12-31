// `src/render/escena/` · el aspecto de estudio del taller (F20, D-186, D-191): cuándo va y con qué. Cómo es, en `src/render/estudio/`.
import { Color, type InstancedMesh, type Material } from 'three';
import type { Uid } from '../../contratos/comunes';
import { cajaVehiculo } from '../../vehiculo/geometria';
import type { ClaseDeAmbiente } from '../estudio/ambiente';
import { materialDeEstudio } from '../estudio/materiales';
import { EscenaAsas } from './asas';
import { type Marcas, token } from './comun';
import type { DondeSeDibuja } from './materiales';

/** Cuadros que se dejan pasar antes de preparar los programas del otro ambiente: el taller ya está a la vista. */
const CUADROS_PARA_PREPARAR = 20;

const claveDe = (uids: readonly Uid[] | undefined): string => [...(uids ?? [])].sort().join();

export abstract class EscenaEstudio extends EscenaAsas {
  /** Con qué materiales va el taller ahora: los de estudio, o los de siempre en el modo Mundo, con la calidad baja o con el estudio apagado. */
  protected get dondeTaller(): DondeSeDibuja {
    return this.permitido.material && this.calidad.escalon.materialEstudio && !this.tallerEnElMundo() ? 'taller' : 'prueba';
  }

  /** El ambiente puesto ahora (para las pruebas y la revisión en vivo). */
  get ambienteDelTaller(): ClaseDeAmbiente {
    return this.ambiente.clase;
  }

  private get ambienteQueToca(): ClaseDeAmbiente {
    if (this.modo !== 'taller' || this.tallerEnElMundo()) return 'mundo';
    return this.dondeTaller === 'taller' ? 'estudio' : 'fondo';
  }

  /** En cada cuadro, antes de dibujar: el ambiente que toca, y el taller rehecho si cambió de materiales. */
  protected cuidarEstudio(): void {
    if (this.modo === 'taller' && this.tallerDibujado && this.tallerDibujado !== this.dondeTaller && this.ultimoGrafo) this.construirTaller(this.ultimoGrafo.grafo, this.ultimoGrafo.def, this.ultimoGrafo.marcas);
    this.ponerAmbiente(this.ambienteQueToca);
    if (this.cuadrosHastaPreparar > 0 && --this.cuadrosHastaPreparar === 0) this.ambiente.preparar(this.camaraManejo, this.mundo);
  }

  private ponerAmbiente(clase: ClaseDeAmbiente): void {
    const antes = this.ambiente.clase;
    this.ambiente.poner(clase);
    if (clase === 'mundo') {
      if (antes === 'mundo') return;
      // El terreno y su rejilla, como los deja la escena sin estudio.
      this.mundo.visible = this.modo === 'manejo' || this.vista === null;
      this.rejilla.visible = this.modo === 'taller';
      return;
    }
    this.mundo.visible = false;
    this.rejilla.visible = false;
    this.ambiente.verPiso(!this.aislar && !this.capaVista?.sinPiso);
    if (clase === 'estudio' && this.renderer.shadowMap.enabled) this.seguirBulto();
  }

  private seguirBulto(): void {
    const b = this.bultoTaller;
    const { grafo, def } = this.ultimoGrafo ?? {};
    if (grafo && def && b.de !== grafo) {
      b.de = grafo;
      const caja = cajaVehiculo(grafo, def);
      if (!caja.isEmpty()) {
        caja.getCenter(b.centro);
        b.radio = caja.min.distanceTo(caja.max) / 2;
      }
    }
    this.ambiente.seguir(b.centro, b.radio);
  }

  /** Lo que se guarda o se fotografía desde la prueba lleva también la luz del taller. */
  protected conLuzDelTaller<T>(hacer: () => T): T {
    const antes = this.ambiente.clase;
    if (this.tallerDibujado !== 'taller' || antes === 'estudio') return hacer();
    this.ambiente.poner('estudio');
    try {
      return hacer();
    } finally {
      this.ambiente.poner(antes);
    }
  }

  protected prepararPronto(): void {
    this.cuadrosHastaPreparar = CUADROS_PARA_PREPARAR;
  }

  /** Los colores del fondo y del piso, de los tokens. Se llama al cambiar de tema. */
  repintarEstudio(): void {
    this.ambiente.pintar({ alto: new Color(token('--estudio-alto', '#fbfcfd')), bajo: new Color(token('--estudio-bajo', '#c9d0d7')), cuadricula: new Color(token('--world-grid-major', '#8d9792')) });
  }

  // ——— Probarle un color a lo elegido ———

  /** Lo elegido ahora se ve sin tinte y con un contorno de acento, para ver el color de verdad. Al elegir otra cosa vuelve el tinte. */
  verColorDeLoElegido(): void {
    const g = this.ultimoGrafo;
    const clave = claveDe(g?.marcas.seleccion);
    if (!g || !clave || clave === this.eligiendoColor) return;
    this.eligiendoColor = clave;
    this.construirTaller(g.grafo, g.def, g.marcas);
  }

  /** ¿Va lo elegido sin tinte? (para las pruebas) */
  get probandoColor(): boolean {
    return this.eligiendoColor !== null;
  }

  /** El taller se vuelve a armar con estas marcas: con qué materiales, y si se eligió otra cosa, con su tinte. */
  protected alArmarTaller(marcas: Marcas): DondeSeDibuja {
    if (this.eligiendoColor !== null && this.eligiendoColor !== claveDe(marcas.seleccion)) this.eligiendoColor = null;
    // Las piezas nuevas dan sombra desde el primer cuadro: si no, la del piso parpadea en cada cambio.
    this.cuadrosHastaMarcarSombras = 0;
    if (this.tallerDibujado === null) this.prepararPronto();
    this.tallerDibujado = this.dondeTaller;
    this.vestirBotones();
    return this.tallerDibujado;
  }

  /** Los botones de las caras, con el material del taller. */
  protected vestirBotones(): void {
    const malla = this.botones?.grupo.children[0] as InstancedMesh | undefined;
    if (!malla) return;
    const deEstudio = this.tallerDibujado === 'taller';
    const siempre = (malla.userData.deSiempre ??= malla.material) as Material;
    if (deEstudio) malla.userData.deEstudio ??= materialDeEstudio({ acabado: 'plastico', color: new Color(1, 1, 1) });
    malla.material = deEstudio ? (malla.userData.deEstudio as Material) : siempre;
  }
}
