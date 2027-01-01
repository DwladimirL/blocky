// Un piloto de mentira para las pruebas de «Manejar»: mira la pista adelante, frena a tiempo y sigue el centro. `aprieta`: con qué parte del agarre maneja.
import type { ConfigMotor } from '../../../src/taller-motores/modelo';
import { CarroEnPista, picoRad } from '../../../src/taller-motores/manejar/carro';
import type { Pista } from '../../../src/taller-motores/manejar/pista';

const G = 9.81;

/** La velocidad a la que se puede pasar por cada metro, contando lo que se tarda en frenar para el que sigue. */
export function ritmo(pista: Pista, agarre: number, aprieta: number): Float64Array {
  const n = Math.round(pista.largoM);
  const v = Float64Array.from({ length: n }, (_, s) => {
    const p = pista.punto(s);
    const lado = Math.abs(p.curva) - (agarre * aprieta * p.valle);
    const g = G * (agarre * aprieta + Math.abs(Math.sin(p.peralte)));
    return lado <= g / 95 ** 2 ? 95 : Math.sqrt(g / lado);
  });
  for (let s = 2 * n; s-- > 0; ) {
    const [a, b] = [s % n, (s + 1) % n];
    const frena = G * Math.max(0.2, agarre * aprieta * 0.75 + pista.punto(a).cuesta);
    v[a] = Math.min(v[a]!, Math.sqrt(v[b]! ** 2 + 2 * frena));
  }
  return v;
}

export class Piloto {
  private readonly v: Float64Array;
  constructor(readonly carro: CarroEnPista, private readonly c: ConfigMotor, aprieta = 0.8) {
    this.v = ritmo(carro.pista, carro.agarre, aprieta);
  }
  /** Pone el volante, los pedales y la marcha para este cuadro. */
  maneja(): void {
    const { carro: k, c, v: tabla } = this;
    const { marcha: m, pista } = k;
    const v = m.velMs;
    const p = pista.punto(k.sM + 2 + 0.16 * v);
    const mu = k.agarre * Math.max(0.3, k.carga);
    const alcanza = Math.min(0.6, (2.7 * mu * G) / Math.max(1, v * v) + 1.25 * picoRad(k.agarre));
    const quiere = 2.7 * p.curva + ((v * v * p.curva) / (mu * G)) * 0.1 * picoRad(k.agarre) - 1.1 * k.desvia - (0.5 * k.xM) / (4 + 0.5 * v) - 0.12 * (k.giraRadS - v * p.curva);
    k.pideVolante = Math.min(1, Math.max(-1, quiere / alcanza));
    const falta = tabla[Math.floor(k.sM + 0.05 * v) % tabla.length]! - v;
    k.gas = Math.min(1, Math.max(0, 0.25 + falta * 0.35));
    k.freno = falta < -0.5 ? Math.min(1, -falta * 0.3) : 0;
    if (k.freno > 0.05) k.gas = 0;
    m.automatica = false;
    if (m.cambiando > 0 || m.estado !== 'encendido') return;
    if (m.marcha === 0) m.pedirMarcha(1);
    else if (m.rpm > c.rpmCorte * 0.97 && m.marcha < c.marchas.length && !m.patina) m.pedirMarcha(m.marcha + 1);
    else if (m.marcha > 1 && v > 6 && m.rpmRueda(m.marcha - 1) < c.rpmCorte * (k.freno > 0 ? 0.85 : 0.68)) m.pedirMarcha(m.marcha - 1);
  }
}
