// Taller de motores (F21) · «Manejar»: lo que va escrito encima de la pista se esconde solo al ir andando (auto-hide HUD) y vuelve en cuanto alguien lo busca o el carro se para. También decide qué
// avisos salen: el agarre, el antibloqueo y el control de empuje solo cuando de verdad trabajan. Puro.

/** Andando a más de esto, en m/s, empieza a contar; debajo de lo otro, un rato, está parado. */
const ANDA_MS = 4;
const PARA = { ms: 1.2, s: 1.2 } as const;
/** Lo que se queda a la vista después de buscarlo, y al arrancar. */
export const QUEDA_S = 4;

export class Despeja {
  /** ¿Queda solo lo que se lee manejando? */
  solo = false;
  private falta: number = QUEDA_S;
  private parado = 0;

  /** Alguien movió el ratón, tocó la pantalla o llegó con el tabulador. */
  llama(s: number = QUEDA_S): void {
    this.falta = Math.max(this.falta, s);
    this.solo = false;
  }
  avanzar(dt: number, velMs: number): boolean {
    const v = Math.abs(velMs);
    this.parado = v < PARA.ms ? this.parado + dt : 0;
    if (this.parado > PARA.s) this.llama(1.5);
    else if (v > ANDA_MS) this.falta = Math.max(0, this.falta - dt);
    this.solo = this.falta <= 0;
    return this.solo;
  }
}

export type DiceAgarre = 'bien' | 'al límite' | 'derrapa';
/** El agarre en una palabra. `uso`: lo que usan las llantas de lo que dan, en %. */
export const diceAgarre = (uso: number): DiceAgarre => (uso >= 103 ? 'derrapa' : uso >= 86 ? 'al límite' : 'bien');

export interface Trabajan {
  abs: boolean;
  empuje: boolean;
  /** `null`: va bien, no hay nada que avisar. */
  agarre: Exclude<DiceAgarre, 'bien'> | null;
}
/** Lo que un aviso se queda después de apagarse, para que no parpadee. */
const SIGUE_S = 0.55;

export class Avisos {
  private readonly queda = { abs: 0, empuje: 0, limite: 0, derrapa: 0 };
  avanzar(dt: number, d: { abs: boolean; empuje: boolean; agarre: number; velMs: number }): Trabajan {
    const q = this.queda;
    const dice = Math.abs(d.velMs) < 3 ? 'bien' : diceAgarre(d.agarre);
    for (const [k, si] of [['abs', d.abs], ['empuje', d.empuje], ['limite', dice !== 'bien'], ['derrapa', dice === 'derrapa']] as const) q[k] = si ? SIGUE_S : Math.max(0, q[k] - dt);
    return { abs: q.abs > 0, empuje: q.empuje > 0, agarre: q.derrapa > 0 ? 'derrapa' : q.limite > 0 ? 'al límite' : null };
  }
}
