// Nodo `entrada-controles` · «Manejar» (F21), modo «Manual»: el ratón hace de volante y su rueda de palanca. Lo mejor es que la página lo tome (Pointer Lock): así no se acaba la mesa ni se sale de la
// ventana. Donde el navegador no deja, por ejemplo dentro de un marco, el volante sigue el sitio del ratón sobre la pista. Al soltarlo, todo vuelve a 0.
import type { EntradaManejar } from './manejar';

/** `no`: falta el clic; `tomado`: la página lo tiene; `suelto`: no la dejaron, y cuenta dónde está. */
export type Toma = 'no' | 'tomado' | 'suelto';

/** Si este aparato tiene ratón y un navegador que sepa prestarlo: los iPad y los iPhone, no. */
export const hayRaton = (v: Window = window): boolean => typeof v.document.documentElement.requestPointerLock === 'function' && v.matchMedia('(any-pointer: fine)').matches;

/** Un salto más grande que esto entre dos avisos no es la mano: es el navegador, que a veces se equivoca. En puntos. */
const SALTO_PX = 320;
/** La rueda: lo que tiene que correr para contar, y el descanso para contar otra vez; así el resbalón de un panel táctil no mete tres marchas. En puntos y milisegundos. */
const RUEDA = { px: 40, calmaMs: 90, otraMs: 320 } as const;

export class RatonManejar {
  toma: Toma = 'no';
  /** El navegador lo prestó alguna vez: si ahora no, es que hay que esperar un segundo, no que nunca deje. */
  tuvo = false;
  private activo = false;
  private corrido = 0;
  private ultima = -1e9;
  private cambio = -1e9;
  private quita: (() => void) | null = null;

  constructor(private readonly el: HTMLElement, private readonly entrada: EntradaManejar, private readonly alCambiar: (t: Toma) => void) {}

  /** Empieza a contar, en «Manual» y sin los ajustes abiertos, o deja de contar y devuelve el ratón. */
  usar(si: boolean): void {
    if (si === this.activo) return;
    this.activo = si;
    const { el } = this;
    const d = el.ownerDocument;
    if (!si) {
      this.quita?.();
      this.quita = null;
      if (d.pointerLockElement === el) d.exitPointerLock();
      if (this.toma !== 'no') this.entrada.calmar();
      return this.pasa('no');
    }
    const mueve = (e: MouseEvent) => {
      if (this.toma === 'tomado') {
        if (Math.abs(e.movementX) < SALTO_PX) this.entrada.girar(e.movementX);
      } else if (this.toma === 'suelto') {
        const r = el.getBoundingClientRect();
        this.entrada.apuntar(1 - (2 * (e.clientX - r.left)) / Math.max(1, r.width));
      }
    };
    const sale = () => this.toma === 'suelto' && this.entrada.apuntar(0);
    const rueda = (e: WheelEvent) => {
      if (this.toma === 'no') return;
      e.preventDefault();
      const t = e.timeStamp;
      if (t - this.ultima > RUEDA.calmaMs) this.corrido = 0;
      const lista = t - this.ultima > RUEDA.calmaMs || t - this.cambio > RUEDA.otraMs;
      this.ultima = t;
      // Firefox cuenta en renglones.
      this.corrido += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      if (!lista || Math.abs(this.corrido) < RUEDA.px) return;
      this.entrada.palanca(this.corrido < 0);
      this.cambio = t;
      this.corrido = 0;
    };
    const cambia = () => {
      if (d.pointerLockElement === el) {
        this.tuvo = true;
        this.pasa('tomado');
      } else if (this.toma === 'tomado') {
        this.entrada.calmar();
        this.pasa('no');
      }
    };
    const niega = () => this.niega();
    el.addEventListener('mousemove', mueve);
    el.addEventListener('mouseleave', sale);
    el.addEventListener('wheel', rueda, { passive: false });
    d.addEventListener('pointerlockchange', cambia);
    d.addEventListener('pointerlockerror', niega);
    this.quita = () => {
      el.removeEventListener('mousemove', mueve);
      el.removeEventListener('mouseleave', sale);
      el.removeEventListener('wheel', rueda);
      d.removeEventListener('pointerlockchange', cambia);
      d.removeEventListener('pointerlockerror', niega);
    };
    this.pasa('no');
  }

  /** Pide el ratón; hace falta un clic. Primero sin la aceleración del sistema, que al volante lo hace impredecible; si no se puede, como venga. */
  async pedir(): Promise<void> {
    if (!this.activo || this.toma === 'tomado') return;
    const pide = async (o?: { unadjustedMovement: boolean }) => (this.el.requestPointerLock as (o?: object) => Promise<void> | undefined).call(this.el, o);
    try {
      await pide({ unadjustedMovement: true }).catch((e: unknown) => {
        if ((e as Error)?.name !== 'NotSupportedError') throw e;
        return pide();
      });
    } catch {
      this.niega();
    }
  }

  private niega(): void {
    if (this.activo && this.toma === 'no') this.pasa(this.tuvo ? 'no' : 'suelto');
  }
  private pasa(t: Toma): void {
    this.toma = t;
    this.alCambiar(t);
  }
}
