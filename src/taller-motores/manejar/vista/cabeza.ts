// Taller de motores (F21) · «Manejar»: la cabeza de quien maneja. Se va para atrás al acelerar, para adelante al frenar y hacia afuera en la curva, y mira hacia donde va la pista. Puro.
import type { Pista } from '../pista';
import { Muelle } from '../peso';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Lo que se mueve por cada g, en metros: cuello y asiento ceden poco. */
const POR_G = { lado: 0.03, largo: 0.035, alto: 0.022 };
const HZ = { lado: 1.8, largo: 1.9, alto: 3.2 };
/** Lo más que gira para buscar la curva, en radianes. */
const MIRA_MAX = 0.42;

export interface Siente {
  ejeG: number;
  ladoG: number;
  /** Lo que pesa contra parado. */
  carga: number;
  velMs: number;
  /** Lo que se mueve la carrocería, en radianes. */
  cabeceo: number;
  ladeo: number;
  sM: number;
  xM: number;
  desvia: number;
}

export class Cabeza {
  /** Lo que se aparta de su sitio, en metros, y lo que gira, en radianes: positivo a la izquierda, hacia arriba y hacia adelante. */
  x = 0;
  y = 0;
  z = 0;
  mira = 0;
  baja = 0;
  ladea = 0;
  private readonly lado = new Muelle();
  private readonly largo = new Muelle();
  private readonly alto = new Muelle();

  constructor(private readonly pista: Pick<Pista, 'punto'>) {}

  /** Hacia dónde queda la pista un segundo más adelante, contra el frente del carro. */
  busca(e: Pick<Siente, 'velMs' | 'sM' | 'xM' | 'desvia'>): number {
    const lejos = limita(0.95 * e.velMs, 9, 55);
    const p = this.pista.punto(e.sM);
    const q = this.pista.punto(e.sM + lejos);
    const [dx, dz] = [q.x - p.x - Math.cos(p.rumbo) * e.xM, q.z - p.z + Math.sin(p.rumbo) * e.xM];
    const a = Math.atan2(dx, dz) - p.rumbo - e.desvia;
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  /** `cuanto`: de 0 (quieta, para quien se marea) a 1. */
  avanzar(dt: number, e: Siente, cuanto = 1): void {
    const g = (x: number) => limita(x, -1.6, 1.6) * cuanto;
    this.lado.paso(dt, -g(e.ladoG) * POR_G.lado, HZ.lado);
    this.largo.paso(dt, -g(e.ejeG) * POR_G.largo, HZ.largo);
    this.alto.paso(dt, -g(e.carga - 1) * POR_G.alto, HZ.alto);
    [this.x, this.z, this.y] = [this.lado.x, this.largo.x, this.alto.x];
    // Los ojos se quedan con el horizonte: deshacen parte de lo que se mece el carro, y todo para quien se marea.
    const quieta = 1 - 0.55 * cuanto;
    this.ladea = -e.ladeo * quieta;
    this.baja = -e.cabeceo * quieta;
    const meta = limita(this.busca(e) * 0.62 * limita(e.velMs / 6, 0, 1), -MIRA_MAX, MIRA_MAX) * (0.5 + 0.5 * cuanto);
    this.mira += (meta - this.mira) * Math.min(1, dt / 0.22);
  }

  /** De vuelta a su sitio de golpe: al volver a la pista. */
  calmar(): void {
    for (const m of [this.lado, this.largo, this.alto]) m.quieto();
    this.x = this.y = this.z = this.mira = this.baja = this.ladea = 0;
  }
}
