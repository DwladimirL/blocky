// F24 (`MotorPropio.md`, M18 a M24 y M27) · manejar tu motor: la barra de vueltas con la marca del corte, un aviso a la vez y el botón Nitro, que se mantiene apretado. Lo llama el bucle cada vez que
// pinta las cifras (`src/arranque/bucle-juego.ts`).
import type { Contexto } from '../../arranque/contexto';
import type { EstadoMotorPropio, MotorPropio } from '../../contratos/motor-propio';
import type { Uid } from '../../contratos/comunes';
import type { TelemetriaTransmision } from '../../contratos/transmision';
import { enlazarBotonMantenido } from '../../entrada/controles-tactiles';
import type { SesionPrueba } from '../../manejo/prueba';
import type { CifrasMotorPropio } from '../../motor-propio/puerto';
import type { AvisoTransmision } from '../marchas';
import { avisoDelMotor } from './avisos';
import { entero } from './numero';

/** Uno de un instante no se alcanza a leer: se queda este rato. */
const QUEDA_MS = 1500;
/** Estas pintadas seguidas en el corte y ya no es un cambio de marcha. */
const PINTADAS_EN_CORTE = 3;
/** Con varios motores, el más urgente. */
const ORDEN: readonly AvisoTransmision['tipo'][] = ['rota', 'no', 'gas', 'falta', 'cerca', 'corte', 'neutro'];

/** Hasta dónde llega la barra y dónde va la marca del corte, en %. Pura. */
export function barraDeVueltas(rpm: number, corte: number, aguanta: number | null): { llena: number; marca: number; pasa: boolean } {
  const tope = Math.max(corte, aguanta ?? corte) * 1.08;
  const pct = (n: number) => Math.round(Math.min(1, Math.max(0, n / tope)) * 1000) / 10;
  return { llena: pct(rpm), marca: pct(corte), pasa: rpm >= corte };
}

/** En Auto la caja sube sola: «En el corte» solo tiene algo que decir si ya no le queda marcha, o en reversa. Pura. */
export function subeSola(t: Pick<TelemetriaTransmision, 'falta' | 'modo' | 'puesta' | 'marchas'> | undefined): boolean {
  return !!t && !t.falta && t.modo === 'automatico' && t.puesta >= 0 && t.puesta < t.marchas;
}

export class MandosDeMotor {
  private readonly nitro = document.createElement('button');
  private readonly soltar: () => void;
  /** Lo de cada motor que no cambia en la prueba. */
  private readonly fijas = new Map<Uid, { cifras: CifrasMotorPropio | null; aguanta: number | null }>();
  private de: SesionPrueba | null = null;
  private enCorte = 0;
  private puesto: { aviso: AvisoTransmision; hasta: number } | null = null;

  constructor(
    private readonly ctx: Contexto,
    private readonly cifras: (m: MotorPropio) => CifrasMotorPropio | null,
    private readonly aguanta: (m: MotorPropio) => number | null,
  ) {
    const b = this.nitro;
    b.type = 'button';
    b.className = 'bl-boton bl-mot-nitro';
    b.dataset.accion = 'nitro';
    b.dataset.prueba = 'nitro';
    b.hidden = true;
    b.innerHTML = '<b>Nitro</b><small></small>';
    b.setAttribute('aria-label', 'Óxido nitroso: mantén apretado (F)');
    this.soltar = enlazarBotonMantenido(b, ctx.entrada, 'nitroso');
    // El gesto es del botón, no de la cámara. Si el dedo se sale del botón, se suelta.
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('pointermove', (e) => {
      if (b.getAttribute('aria-pressed') !== 'true') return;
      const r = b.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.soltar();
    });
    window.addEventListener('blur', this.soltar);
    document.addEventListener('visibilitychange', () => document.visibilityState !== 'visible' && this.soltar());
    ctx.raiz.append(b);
  }

  private deMotor(uid: Uid): { cifras: CifrasMotorPropio | null; aguanta: number | null } {
    const ya = this.fijas.get(uid);
    if (ya?.cifras && ya.aguanta !== null) return ya;
    const m = this.ctx.pruebaGrafo?.piezas.find((p) => p.uid === uid)?.motorPropio;
    const r = { cifras: m ? this.cifras(m) : null, aguanta: m ? this.aguanta(m) : null };
    this.fijas.set(uid, r);
    return r;
  }

  private otraPrueba(prueba: SesionPrueba | null): void {
    if (this.de === prueba) return;
    this.de = prueba;
    this.fijas.clear();
    this.enCorte = 0;
    this.puesto = null;
  }

  /** El aviso de ahora. Mientras dice algo del motor, lo de la rueda que patina no sale además en el HUD ni en su banda (`motor-propio.css`): una cosa a la vez. */
  aviso(prueba: SesionPrueba, motores: readonly EstadoMotorPropio[], deTransmision: AvisoTransmision | null): AvisoTransmision | null {
    const a = this.elMasUrgente(prueba, motores, deTransmision);
    this.ctx.raiz.toggleAttribute('data-aviso-motor', motores.length > 0 && a !== null);
    return a;
  }

  private elMasUrgente(prueba: SesionPrueba, motores: readonly EstadoMotorPropio[], deTransmision: AvisoTransmision | null): AvisoTransmision | null {
    this.otraPrueba(prueba);
    if (!motores.length) return deTransmision;
    const t = (prueba.telemetria.transmisiones ?? []).find((x) => x.marchas > 0);
    const corta = !subeSola(t) && motores.some((e) => e.estado === 'encendido' && (e.cortando || e.rpm >= (this.deMotor(e.pieza).cifras?.rpmCorte ?? Infinity)));
    this.enCorte = corta ? this.enCorte + 1 : 0;
    const irrompible = this.ctx.pruebaGrafo?.irrompible === true;
    const avisos = motores.flatMap((e) => {
      const { cifras } = this.deMotor(e.pieza);
      const a = avisoDelMotor(e, {
        noEnciende: cifras?.noEnciende ?? '',
        rpmCorte: cifras?.rpmCorte ?? e.rpm,
        enCorte: this.enCorte >= PINTADAS_EN_CORTE && e.rpm > (cifras?.rpmCorte ?? 0) * 0.9,
        siguiente: t && !t.falta && t.modo === 'manual' && t.puesta >= 1 && t.puesta < t.marchas ? `${t.puesta + 1}.ª` : null,
        irrompible,
        deTransmision,
        yaCerca: this.puesto?.aviso.tipo === 'cerca',
      });
      return a ? [a] : [];
    });
    const a = avisos.sort((x, y) => ORDEN.indexOf(x.tipo) - ORDEN.indexOf(y.tipo))[0] ?? null;
    const ahora = performance.now();
    const breve = (x: AvisoTransmision) => x.tipo === 'cerca' || x.tipo === 'corte';
    if (a && breve(a)) this.puesto = { aviso: a, hasta: ahora + QUEDA_MS };
    else if (a || !this.puesto || ahora > this.puesto.hasta) this.puesto = null;
    else return this.puesto.aviso;
    return a;
  }

  hud(prueba: SesionPrueba | null, motores: readonly EstadoMotorPropio[]): void {
    this.otraPrueba(prueba);
    this.ponerNitro(motores);
    const e = prueba ? motores[0] : undefined;
    if (!e) return;
    const { raiz } = this.ctx;
    const cifra = raiz.querySelector<HTMLElement>('.bl-hud__cifra[data-nombre^="Motor"]');
    const { cifras, aguanta } = this.deMotor(e.pieza);
    if (cifra && cifras) {
      const { llena, marca, pasa } = barraDeVueltas(e.rpm, cifras.rpmCorte, aguanta);
      const corte = entero(cifras.rpmCorte);
      cifra.insertAdjacentHTML(
        'beforeend',
        `<span class="bl-mot-barra" role="img" aria-label="${entero(e.rpm)} de ${corte} rpm de corte"${pasa ? ' data-pasa' : ''}><i style="width:${llena}%"></i><u style="left:calc(${marca}% - 1px)"></u></span><span class="bl-mot-corte">corte ${corte}</span>`,
      );
    }
    cifra?.toggleAttribute('data-mal', e.estado === 'roto');
    raiz.querySelector('.bl-hud__cifra[data-nombre="Combustible"]')?.toggleAttribute('data-mal', e.estado !== 'roto' && e.causa !== '' && e.causa !== cifras?.noEnciende);
  }

  /** Solo si el motor lleva óxido nitroso. Con él a la vista, «Cámara» está en «Más». */
  private ponerNitro(motores: readonly EstadoMotorPropio[]): void {
    const b = this.nitro;
    const con = motores.filter((e) => e.nitrosoS !== null);
    const { raiz } = this.ctx;
    raiz.toggleAttribute('data-nitro', con.length > 0);
    if (!con.length) {
      if (!b.hidden) this.soltar();
      b.hidden = true;
      return;
    }
    b.hidden = false;
    const s = Math.max(...con.map((e) => e.nitrosoS!));
    const texto = s > 0 ? `${s < 10 ? s.toFixed(1).replace('.', ',').replace(',0', '') : Math.round(s)} s` : 'vacía';
    const dice = b.lastElementChild!;
    if (dice.textContent !== texto) dice.textContent = texto;
    b.title = 'Más fuerza mientras lo aprietas. Los segundos que quedan bajan al usarlo a fondo y la botella se llena sola al soltarlo; duran más con una botella más grande.';
    b.toggleAttribute('data-vacio', s <= 0);
    // A la izquierda de Freno con el dedo; sin él, de la placa de las marchas.
    const r = raiz.getBoundingClientRect();
    const de = ['.bl-boton--freno', '.bl-cambio'].map((c) => raiz.querySelector<HTMLElement>(c)?.getBoundingClientRect()).filter((x) => x?.width);
    const lado = de[0];
    const izquierda = lado ? Math.min(...de.map((x) => x!.left), lado.left) - 88 : r.right - 96;
    const arriba = lado ? lado.top + (lado.height - 72) / 2 : r.bottom - 96;
    b.style.left = `${Math.round(Math.max(8, izquierda - r.left))}px`;
    b.style.top = `${Math.round(Math.min(r.height - 80, arriba - r.top))}px`;
  }
}
