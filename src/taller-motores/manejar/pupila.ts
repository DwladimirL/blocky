// Taller de motores (F21) · «Manejar»: los ojos se acostumbran a la luz (eye adaptation, auto-exposure). En el bosque y en el túnel se abren de a poco y se empieza a ver; al salir, todo deslumbra un
// instante. Sale de la sombra que ya se calculó para cada metro de la pista, sin medir la imagen. Puro.

/** Con pleno sol, y cuánto más se abre a oscuras del todo. */
export const ABRE = { sol: 0.87, oscuro: 1.55 } as const;
/** Lo que tarda en abrirse y en cerrarse, en segundos: el ojo se cierra más rápido de lo que se abre. */
const TARDA_S = { abre: 0.95, cierra: 0.38 } as const;
/** La luz se promedia un rato: una sombra suelta no mueve la pupila. */
const JUNTA_S = 0.5;
/** Un túnel con lámparas no es la noche. */
const LAMPARAS = 0.1;

export class Pupila {
  /** Por cuánto se multiplica la luz antes de llegar a la pantalla. */
  abre: number = ABRE.sol;
  private ve = 1;
  private salta = true;

  /** `luz`: la que le da ahora, de 0 a 1. */
  avanzar(dt: number, luz: number): number {
    this.ve = this.salta ? luz : this.ve + (luz - this.ve) * Math.min(1, dt / JUNTA_S);
    const meta = ABRE.sol * Math.min(ABRE.oscuro, ((1 + LAMPARAS) / (this.ve + LAMPARAS)) ** 0.19);
    this.abre = this.salta ? meta : this.abre + (meta - this.abre) * Math.min(1, dt / (meta > this.abre ? TARDA_S.abre : TARDA_S.cierra));
    this.salta = false;
    return this.abre;
  }
  saltar(): void {
    this.salta = true;
  }
}
