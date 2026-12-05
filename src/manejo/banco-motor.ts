// Nodo `manejo-vehiculo` (F6, D-44, D-47; contrato visual `BancoMotor.md`): lo que el jugador elige en el banco con un motor de cilindros.
// Vive en la sesión de prueba, nunca en el grafo (D-11): la vista del motor por dentro (real, ⅟₁₆ o pausa; sección; cilindro), el freno del dinamómetro
// (sin freno, a mano o barrido) y las órdenes que eso agrega. Puro: se prueba en Node.
import type { ResultadoMotorCilindros } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { AccionesEntrada } from '../contratos/entrada';
import type { Telemetria } from '../contratos/fisica';
import type { OrdenesPiezas, OrdenPieza } from '../contratos/ordenes';
import { BarridoDinamometro } from '../fisica/dinamometro';

export type VistaMotor = 'real' | 'lenta' | 'pausa';
export type SeccionMotor = 'cilindro' | 'bancada' | 'todo';
export type FrenoBanco = 'libre' | 'mano' | 'barrido';

/** ⅟₁₆: la vista lenta dibuja el cigüeñal a 1/16 de su giro real (las cifras siguen en tiempo real). */
export const FACTOR_VISTA_LENTA = 1 / 16;
/** Paso de ◀ ▶ en pausa, en grados de cigüeñal. */
export const PASO_PAUSA_GRADOS = 15;
/** Tope de la carga a mano: dos veces el par máximo del motor (con más, se para seguro). */
export const CARGA_MAX_POR_PAR = 2;

export interface EstadoVistaMotor {
  vista: VistaMotor;
  seccion: SeccionMotor;
  /** Cilindro elegido con «Un cilindro» (índice en los que entraron). */
  cilindro: number;
  /** Ángulo del cigüeñal que se dibuja (0 a 720°): sigue al real, a ⅟₁₆ o queda quieto en pausa. */
  anguloDibujoGrados: number;
}

export interface EstadoFreno {
  freno: FrenoBanco;
  cargaManoNm: number;
  /** El barrido en curso: la rpm que busca y cuántos puntos lleva de cuántos. Null si no barre. */
  barrido: null | { objetivoRpm: number | null; hechos: number; total: number; terminado: boolean };
}

/**
 * El mando del banco para el motor medido (`uid`). La interfaz llama a los métodos de elegir (vista, sección, freno, carga) al tocar o con el teclado;
 * P y [ ] llegan como botones abstractos (`bancoPausa`, `bancoAtras15`, `bancoAdelante15`) en `procesar`.
 */
export class MandoBanco {
  private estadoVista: EstadoVistaMotor = { vista: 'real', seccion: 'todo', cilindro: 0, anguloDibujoGrados: 0 };
  private freno: FrenoBanco = 'libre';
  private cargaManoNm = 0;
  private barrido: BarridoDinamometro | null = null;
  readonly cargaMaxNm: number;
  readonly cilindros: number;

  constructor(
    readonly uid: Uid,
    readonly resultado: ResultadoMotorCilindros,
  ) {
    this.cargaMaxNm = Math.ceil(resultado.parMaxNm * CARGA_MAX_POR_PAR);
    this.cilindros = resultado.cilindros.length;
  }

  get vista(): Readonly<EstadoVistaMotor> {
    return this.estadoVista;
  }

  get estadoFreno(): EstadoFreno {
    const b = this.barrido;
    return {
      freno: this.freno,
      cargaManoNm: this.cargaManoNm,
      barrido: b ? { objetivoRpm: b.objetivo, hechos: b.hechos, total: b.objetivos.length, terminado: b.terminado } : null,
    };
  }

  /** Las bancadas del motor (ángulos distintos de sus cilindros): «Una bancada» solo se ofrece con más de una. */
  get bancadas(): number {
    return new Set(this.resultado.cilindros.map((c) => c.anguloBancadaGrados)).size;
  }

  fijarVista(v: VistaMotor): void {
    this.estadoVista = { ...this.estadoVista, vista: v };
  }

  fijarSeccion(s: SeccionMotor): void {
    if (s === 'bancada' && this.bancadas <= 1) s = 'todo';
    this.estadoVista = { ...this.estadoVista, seccion: s };
  }

  /** Elige el cilindro de «Un cilindro» (da la vuelta: ‹ en el primero va al último). */
  elegirCilindro(i: number): void {
    const n = Math.max(1, this.cilindros);
    this.estadoVista = { ...this.estadoVista, cilindro: ((Math.round(i) % n) + n) % n };
  }

  /** Pausa (P) o reanuda; en pausa, [ y ] mueven el cigüeñal ±15°. */
  procesar(a: AccionesEntrada): void {
    if (a.pulsados.bancoPausa) this.fijarVista(this.estadoVista.vista === 'pausa' ? 'real' : 'pausa');
    if (this.estadoVista.vista !== 'pausa') return;
    if (a.pulsados.bancoAtras15) this.moverPausa(-PASO_PAUSA_GRADOS);
    if (a.pulsados.bancoAdelante15) this.moverPausa(PASO_PAUSA_GRADOS);
  }

  moverPausa(grados: number): void {
    const v = this.estadoVista;
    if (v.vista !== 'pausa') return;
    // Al paso de 15° más cercano, para que la línea de la pausa diga ángulos redondos.
    const a = Math.round((v.anguloDibujoGrados + grados) / PASO_PAUSA_GRADOS) * PASO_PAUSA_GRADOS;
    this.estadoVista = { ...v, anguloDibujoGrados: ((a % 720) + 720) % 720 };
  }

  /** Lleva el ángulo dibujado según la vista: real sigue al de la física; ⅟₁₆ avanza a 1/16 del giro; pausa queda quieto. */
  dibujar(anguloRealGrados: number, rpm: number, dtS: number): number {
    const v = this.estadoVista;
    let a = v.anguloDibujoGrados;
    if (v.vista === 'real') a = anguloRealGrados;
    else if (v.vista === 'lenta') a = a + ((rpm * 360) / 60) * FACTOR_VISTA_LENTA * dtS;
    this.estadoVista = { ...v, anguloDibujoGrados: ((a % 720) + 720) % 720 };
    return this.estadoVista.anguloDibujoGrados;
  }

  fijarFreno(f: FrenoBanco): void {
    this.freno = f;
    this.barrido = f === 'barrido' ? new BarridoDinamometro(this.resultado) : null;
  }

  fijarCargaMano(cargaNm: number): void {
    this.cargaManoNm = Math.min(this.cargaMaxNm, Math.max(0, Number.isFinite(cargaNm) ? cargaNm : 0));
    if (this.freno !== 'mano') this.fijarFreno('mano');
  }

  /**
   * Agrega a las órdenes del paso lo del banco: con freno a mano, la orden `frenar` con `cargaNm` al motor; con barrido, el acelerador del motor a fondo
   * y la carga que pide el control. Al terminar el barrido vuelve a «sin freno». No toca las demás órdenes.
   */
  ordenes(base: OrdenesPiezas, telemetria: Telemetria, dtS: number, consumoW = 0): OrdenesPiezas {
    if (this.freno === 'libre') return base;
    let carga = this.cargaManoNm;
    let ordenes: OrdenPieza[] = base.ordenes;
    if (this.freno === 'barrido' && this.barrido) {
      const d = telemetria.dinamometro;
      const rpm = d && d.uid === this.uid ? d.rpm : 0;
      carga = this.barrido.paso(dtS, rpm, d?.curvaMedida ?? []);
      if (this.barrido.terminado) {
        // Terminó: el freno se suelta y la barra vuelve a mandar. La curva medida queda en la telemetría.
        this.freno = 'libre';
        return base;
      }
      ordenes = ordenes.filter((o) => !(o.pieza === this.uid && o.tipo === 'acelerar'));
      ordenes.push({ pieza: this.uid, tipo: 'acelerar', intensidad: 1, demandaW: consumoW });
    }
    ordenes = [...ordenes, { pieza: this.uid, tipo: 'frenar', intensidad: 0, demandaW: 0, cargaNm: carga }];
    return { paso: base.paso, ordenes, demandaTotalW: ordenes.reduce((s, o) => s + o.demandaW, 0) };
  }
}
