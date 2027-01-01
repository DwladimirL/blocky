// Nodo `render-escena`: dibuja el mundo y el vehículo, con la cámara orbital del taller y la de persecución.
// Repartida en capas en `src/render/escena/` (BL-T20-ESCENA, D-191): cada archivo es una clase que suma lo suyo a la de antes; aquí se cierra la cadena y se dibuja el cuadro.
// El aspecto final lo fija `estilo-visual` (D-22); aquí, formas simples con toon shading y contorno de aristas.
import { Color, Box3 } from 'three';
import { cajaVehiculo } from '../vehiculo/geometria';
import { ALTO_MINIATURA_PX, ANCHO_MINIATURA_PX, capturarPixeles, pixelesADataUrl } from './captura';
import { token } from './escena/comun';
import { EscenaRepeticion } from './escena/repeticion';

export type { FilaInsigniaDano, Impacto, Marcas } from './escena/comun';
export { FRACCION_ENCUADRE_BANCO, ID_CAMARA_MOTOR } from './escena/comun';
export { escalaDeDibujo } from './escena/formas';
export { type DondeSeDibuja, materialDeBorde, materialDePieza, type MaterialDePieza, type ParteDePieza, type PedidoDeMaterial } from './escena/materiales';
export type { CapaVista, ControlDePoses, DuenoDePoses, ModoVista, MotivoDeCierre, PiezaDibujada, PosesTaller, PoseTaller } from './escena/vista-tipos';
export { filasDeHojaDano } from './escena/marcas';
export { dibujoPlanoEspejo, MARGEN_PLANO_ESPEJO_M } from './escena/plano-espejo';

export class Escena extends EscenaRepeticion {
  dibujar(): void {
    const t0 = performance.now();
    const cambio = this.calidad.registrarCuadro(t0);
    if (cambio) this.alCambiarCalidad(cambio);
    this.cuidarSombras();
    const pasaronS = this.ultimoDibujoMs === 0 ? 0 : (t0 - this.ultimoDibujoMs) / 1000;
    this.cielo.avanzar(this.ultimoDibujoMs === 0 ? 0 : Math.min(0.25, (t0 - this.ultimoDibujoMs) / 1000));
    this.ultimoDibujoMs = t0;
    if (this.modo === 'taller') {
      this.avanzarViaje(t0);
      this.orbita.update();
    }
    // F13: la ola con el tiempo de la prueba (quieta en el taller) y las partículas alrededor de la cámara de la prueba.
    if (this.aguasDibujo.length > 0) for (const a of this.aguasDibujo) a.actualizar(this.modo === 'manejo' ? this.tiempoPrueba : 0);
    if (this.particulas) {
      this.particulas.grupo.visible = this.modo === 'manejo';
      if (this.modo === 'manejo') this.particulas.actualizar(t0 / 1000, this.camaraManejo.position);
    }
    this.transmision.cuadro(pasaronS);
    this.actualizarInteriores(pasaronS);
    this.motoresArmados?.alDia((uid) => this.interiores.some((m) => m.tapa(uid)));
    this.renderer.render(this.scene, this.modo === 'taller' ? this.camaraTaller : this.camaraManejo);
    this.motoresPropios?.barrer();
    this.dibujarGizmo();
    this.tiempoCuadroMs = performance.now() - t0;
  }

  /**
   * La foto del plano como data URL (BL-MJ-13, `captura.ts`): el vehículo entero desde tres cuartos fijos (adelante a la izquierda, 30° arriba),
   * con 10 % de margen, sobre el token de superficie, sin gizmo, fantasma, marcadores, grilla ni mundo. 192 × 120 px CSS dibujados al doble.
   * Fuera de pantalla: no mueve la cámara del taller, no borra el fantasma ni cambia el escalón de calidad. null si no se pudo dibujar.
   */
  miniatura(anchoPx = ANCHO_MINIATURA_PX, altoPx = ALTO_MINIATURA_PX): string | null {
    try {
      const caja = this.ultimoGrafo ? cajaVehiculo(this.ultimoGrafo.grafo, this.ultimoGrafo.def) : new Box3();
      const fondo = new Color(token('--surface', '#f3f5f6'));
      const foto = this.sinVistas(() => capturarPixeles(this.renderer, this.scene, caja, { mostrar: [this.grupoTaller, this.cables], fondo, anchoPx, altoPx }));
      return foto ? pixelesADataUrl(foto) : null;
    } catch {
      return null;
    }
  }
}
