// `src/render/escena/` · la repetición de la prueba (F15).
import { Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CamaraSeguimiento } from '../camara-seguimiento';
import { tienePropulsor } from '../../ui/hud-vuelo';
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { RepeticionAbierta } from './comun';
import { EscenaManejo } from './manejo';

/** F15: al pasar a la cámara libre de la repetición, lo más cerca que queda el punto alrededor del que gira, en m. */
const LIBRE_MINIMO_M = 3;

export abstract class EscenaRepeticion extends EscenaManejo {
  // ——— Repetición (F15, D-131, D-132): la escena que mueve `ReproductorRepeticion` (`src/manejo/repeticion/reproductor.ts`) ———

  /** ¿Hay una repetición abierta? */
  get enRepeticion(): boolean {
    return this.repeticion !== null;
  }

  /**
   * Abre la repetición: guarda la cámara, el clima, el cielo y los relojes de ahora, y esconde la estela, las capas y las marcas. Sigue con la cámara que se
   * usaba en la prueba; desde el taller, con la de persecución. `relojS`: el tiempo de la prueba en la última muestra; `vehiculo`: dónde estaba el vehículo en ella.
   * `armar` (al abrirla desde el taller): el vehículo de esa prueba, que se arma sin física; al cerrar vuelve el taller con su vista.
   */
  abrirRepeticion(relojS: number, vehiculo: Vector3, armar: { grafo: GrafoVehiculo; def: BuscarDef; cuerpoDe: (uid: Uid) => number | undefined } | null = null): void {
    if (this.repeticion) this.cerrarRepeticion();
    const cam = this.camaraManejo;
    const libre = new OrbitControls(cam, this.lienzo);
    libre.enabled = false;
    libre.enableDamping = true;
    libre.minDistance = 0.5;
    libre.maxDistance = 200;
    libre.maxPolarAngle = Math.PI * 0.49;
    const r: RepeticionAbierta = {
      abriendo: true,
      vistaTaller: armar ? this.guardarVistaTaller() : null,
      orbitaActiva: this.orbita.enabled,
      seguimiento: this.seguimiento,
      camaraActiva: this.camaraActiva,
      posicion: cam.position.clone(),
      giro: cam.quaternion.clone(),
      bancoListo: this.bancoListo,
      miraBanco: this.miraBanco.clone(),
      tiempoPrueba: this.tiempoPrueba,
      clima: this.sesionClima,
      cielo: `#${this.cielo.color.getHexString()}`,
      relojInicialS: relojS,
      relojS,
      relojClimaS: this.particulas?.tiempoDibujadoS ?? 0,
      libre,
      camara: this.camaraActiva,
      ancla: vehiculo.clone(),
    };
    this.repeticion = r;
    this.orbita.enabled = false;
    // La cámara de persecución de la prueba tiene memoria: la repetición usa otra, y al cerrar vuelve la misma.
    this.seguimiento = new CamaraSeguimiento();
    if (armar) this.entrarManejo(armar.grafo, armar.def, armar.cuerpoDe);
    else if (this.manejoGrafo) this.seguimiento.reiniciar(tienePropulsor(this.manejoGrafo.grafo, this.manejoGrafo.def));
    r.abriendo = false;
    this.repintarMarcadas();
    if (this.efectosAgua) this.efectosAgua.grupo.visible = false;
    this.ponerCamaraRepeticion(this.camaraActiva);
  }

  /** Mueve los relojes de la escena al tiempo de la prueba `relojS`: las olas, las cintas, la lluvia y la nieve van al ritmo de la repetición, también hacia atrás. */
  fijarTiempoRepeticion(relojS: number): void {
    const r = this.repeticion;
    if (!r) return;
    this.tiempoPrueba = relojS;
    for (const c of this.cintas.values()) c.avanzar(relojS - r.relojS);
    this.particulas?.fijarTiempo(r.relojClimaS + relojS - r.relojInicialS);
    r.relojS = relojS;
  }

  /** Con la prueba en pausa, la lluvia y la nieve se quedan donde están; al seguir, caen desde ahí. */
  pausarParticulas(si: boolean): void {
    if (this.repeticion || !this.particulas) return;
    this.particulas.fijarTiempo(si ? this.particulas.tiempoDibujadoS : null);
  }

  /** La cámara de la repetición: `libre` (se gira a mano y acompaña al vehículo) o una de `listaCamaras` por su lugar (0 = persecución). */
  ponerCamaraRepeticion(cual: 'libre' | number): void {
    const r = this.repeticion;
    if (!r || (cual !== 'libre' && !this.camaras[cual])) return;
    if (r.camara === 'libre' && cual === 'libre') return;
    r.camara = cual;
    this.camaraActiva = cual === 'libre' ? 0 : cual;
    this.aplicarCamara();
    r.libre.enabled = cual === 'libre';
    if (cual !== 'libre') return;
    // Sigue desde el ángulo que había: gira alrededor de lo que se miraba, a la distancia del vehículo (desde una pieza cámara, a unos metros por delante).
    const lejos = Math.max(LIBRE_MINIMO_M, this.camaraManejo.position.distanceTo(r.ancla));
    this.camaraManejo.getWorldDirection(r.libre.target).multiplyScalar(lejos).add(this.camaraManejo.position);
    r.libre.update();
  }

  /** Un cuadro de la cámara de la repetición, con la pose del vehículo. `dtS`: lo que avanzó la repetición; `alinear`: fue un salto. */
  seguirRepeticion(posicion: Vector3, rotacion: Quaternion, dtS: number, alinear: boolean): void {
    const r = this.repeticion;
    if (!r) return;
    const delta = posicion.clone().sub(r.ancla);
    r.ancla.copy(posicion);
    if (r.camara !== 'libre') {
      this.seguir(posicion, rotacion, dtS, alinear);
      return;
    }
    // Acompaña al vehículo sin girar con él: la distancia y el ángulo que puso el jugador no cambian.
    r.libre.target.add(delta);
    this.camaraManejo.position.add(delta);
    r.libre.update();
  }

  /** Gira la cámara libre de la repetición con el teclado (ejes de -1 a 1), como `girarOrbita` en el taller. */
  girarRepeticion(dx: number, dy: number, dt: number): void {
    const r = this.repeticion;
    if (!r || r.camara !== 'libre' || (dx === 0 && dy === 0)) return;
    this.girarAlrededor(this.camaraManejo, r.libre, dx, dy, dt);
  }

  /** Acerca (1) o aleja (−1) la cámara libre de la repetición mientras se mantiene la tecla: el doble o la mitad de lejos cada 0,6 s, dentro de sus topes. */
  acercarRepeticion(sentido: number, dt: number): void {
    const r = this.repeticion;
    if (!r || r.camara !== 'libre' || sentido === 0) return;
    const off = this.camaraManejo.position.clone().sub(r.libre.target);
    const lejos = off.length() * 2 ** ((-sentido * dt) / 0.6);
    off.setLength(Math.min(r.libre.maxDistance, Math.max(r.libre.minDistance, lejos)));
    this.camaraManejo.position.copy(r.libre.target).add(off);
    r.libre.update();
  }

  /** Cierra la repetición y deja la escena como estaba: la prueba (con la misma cámara) o el taller (con la misma vista). Sin ninguna abierta, nada. */
  cerrarRepeticion(): void {
    const r = this.repeticion;
    if (!r) return;
    r.libre.dispose();
    this.fijarTiempoRepeticion(r.relojInicialS);
    this.repeticion = null;
    this.particulas?.fijarTiempo(null);
    this.tiempoPrueba = r.tiempoPrueba;
    this.seguimiento = r.seguimiento;
    this.orbita.enabled = r.orbitaActiva;
    if (this.sesionClima !== r.clima) this.fijarClimaEscena(r.clima);
    if (this.efectosAgua) this.efectosAgua.grupo.visible = true;
    if (r.vistaTaller) this.salirManejo();
    else {
      this.camaraActiva = r.camaraActiva;
      this.aplicarCamara();
    }
    this.fijarCielo(r.cielo, true);
    this.camaraManejo.position.copy(r.posicion);
    this.camaraManejo.quaternion.copy(r.giro);
    this.bancoListo = r.bancoListo;
    this.miraBanco.copy(r.miraBanco);
    r.vistaTaller?.();
    this.repintarMarcadas();
  }
}
