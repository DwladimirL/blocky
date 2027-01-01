// `src/render/escena/` · la calidad gráfica en vivo y las sombras (BL-MJ-6).
import { BackSide, Mesh } from 'three';
import { EVENTO_CALIDAD_CAMBIO, pixelRatioDe, type AjusteCalidad, type CambioCalidad, type DetalleCalidad, type EscalonCalidad } from '../../rendimiento/calidad';
import { fijarCalidadElegida, fijarEscalonAutoGuardado } from '../../rendimiento/ajustes';
import { EscenaEstudio } from './estudio';

export abstract class EscenaCalidad extends EscenaEstudio {
  /** Cambia el ajuste de calidad («automatica», «alta», «media», «baja»), lo guarda y lo aplica sin recrear la escena. */
  fijarAjusteCalidad(ajuste: AjusteCalidad): void {
    if (!['automatica', 'alta', 'media', 'baja'].includes(ajuste)) return;
    fijarCalidadElegida(ajuste);
    const cambio = this.calidad.fijarAjuste(ajuste);
    if (cambio) this.alCambiarCalidad(cambio);
    else this.avisarCalidad(this.calidad.escalon, ajuste === 'automatica' ? 'calidad automática' : 'calidad fija');
  }

  /** El pixel ratio con que se dibuja ahora. */
  get pixelRatio(): number {
    return this.renderer.getPixelRatio();
  }

  /** Densidad de efectos del escalón de calidad (0 a 1): quien dibuja partículas multiplica su cantidad por esto. */
  get densidadEfectos(): number {
    return this.calidad.escalon.densidadEfectos;
  }

  protected alCambiarCalidad(cambio: CambioCalidad): void {
    if (this.calidad.ajuste === 'automatica') fijarEscalonAutoGuardado(cambio.hacia.indice);
    this.aplicarCalidad(cambio.hacia, cambio.motivo);
  }

  /** Aplica un escalón: pixel ratio y sombras en vivo, sin recrear la escena ni el lienzo. El antialias rige desde la próxima carga. */
  protected aplicarCalidad(escalon: EscalonCalidad, motivo: string): void {
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const pr = pixelRatioDe(escalon, dpr);
    // `setPixelRatio` vuelve a fijar el tamaño del búfer con el mismo tamaño en CSS: el raycast y la interfaz no cambian.
    if (this.renderer.getPixelRatio() !== pr) this.renderer.setPixelRatio(pr);
    const sombras = escalon.sombras && this.permitido.sombras;
    if (this.renderer.shadowMap.enabled !== sombras) {
      this.renderer.shadowMap.enabled = sombras;
      this.sol.castShadow = sombras;
      // Los programas de los materiales llevan las sombras compiladas: se recompilan una vez al cambiar.
      this.scene.traverse((o) => {
        const m = (o as Mesh).material;
        if (!m) return;
        for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
      });
      this.cuadrosHastaMarcarSombras = 0;
      this.prepararPronto();
    }
    this.efectosAgua?.fijarDensidad(escalon.densidadEfectos);
    this.avisarCalidad(escalon, motivo);
  }

  protected avisarCalidad(escalon: EscalonCalidad, motivo: string): void {
    if (typeof document === 'undefined') return;
    const detail: DetalleCalidad = { ajuste: this.calidad.ajuste, escalon, pixelRatio: this.renderer.getPixelRatio(), motivo };
    document.dispatchEvent(new CustomEvent(EVENTO_CALIDAD_CAMBIO, { detail }));
  }

  /** Con sombras: las mallas opacas del vehículo y del mundo dan y reciben sombra (cada 30 cuadros entran las nuevas); el sol sigue a lo que se mira. */
  protected cuidarSombras(): void {
    this.cuidarEstudio();
    if (!this.renderer.shadowMap.enabled) return;
    if (this.ambiente.clase !== 'estudio') {
      const centro = this.modo === 'taller' ? this.orbita.target : this.camaraManejo.position;
      this.sol.target.position.set(centro.x, 0, centro.z);
      this.sol.position.set(centro.x + 6, 12, centro.z - 4);
    }
    if (this.cuadrosHastaMarcarSombras-- > 0) return;
    this.cuadrosHastaMarcarSombras = 30;
    this.scene.traverse((o) => {
      const malla = o as Mesh;
      if (!malla.isMesh || malla.userData.recibeSombra || malla.userData.sombraPropia || malla.userData.contornoElegida) return;
      const m = Array.isArray(malla.material) ? malla.material[0] : malla.material;
      const opaca = !!m && !m.transparent && m.depthTest !== false && m.visible !== false && m.side !== BackSide; // sin los cascos de contorno
      // Los botones reciben sombra pero no la hacen: sería otra pasada por cada uno (D-141).
      malla.castShadow = opaca && malla.name !== 'bl-boton-cuadrado';
      malla.receiveShadow = opaca;
    });
  }
}
