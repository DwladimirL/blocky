// Taller de motores (F21) · «Manejar»: la cuenta de los cortes. Un corte es un cuadro que llega mucho más tarde que los demás; si en ese rato la página estaba trabajando, es del juego, y si no, de afuera: la
// tarjeta de video, el navegador u otro programa. Sale en Ajustes, para saber qué pasa en cada máquina sin medir nada aparte. Puro.

/** Desde cuánto es un corte: lo menos, en ms, y contra lo que viene tardando un cuadro. Pasado `dormida` no es un corte: la pestaña estaba escondida. */
const CORTE = { ms: 34, veces: 2.6, dormida: 1500 } as const;
/** Lo que se recuerda, en segundos, y qué parte del rato hay que haber trabajado para que sea del juego. */
const RECUERDA_S = 60;
const SUYO = 0.55;

export class Cortes {
  private t = 0;
  private usual = 16.7;
  private lista: { t: number; ms: number; suyo: boolean }[] = [];

  /** Un cuadro más: cuánto pasó desde el anterior, y cuánto de eso trabajó la página, en milisegundos. */
  cuadro(pasoMs: number, trabajoMs: number): void {
    if (!(pasoMs > 0) || pasoMs > CORTE.dormida) return;
    this.t += pasoMs / 1000;
    if (pasoMs > Math.max(CORTE.ms, CORTE.veces * this.usual)) this.lista.push({ t: this.t, ms: pasoMs, suyo: trabajoMs > SUYO * pasoMs });
    // Uno suelto no mueve lo usual; si todos son así de lentos, sí.
    this.usual += (Math.min(pasoMs, 2 * this.usual) - this.usual) * 0.05;
    while (this.lista.length && this.lista[0]!.t < this.t - RECUERDA_S) this.lista.shift();
  }

  get cuenta(): { todos: number; suyos: number; largoMs: number; en: number } {
    return { todos: this.lista.length, suyos: this.lista.filter((c) => c.suyo).length, largoMs: Math.max(0, ...this.lista.map((c) => c.ms)), en: Math.min(RECUERDA_S, this.t) };
  }

  dice(): string {
    const { todos, suyos, largoMs, en } = this.cuenta;
    if (en < 5) return '';
    const rato = en < RECUERDA_S - 1 ? `En los últimos ${Math.round(en)} s` : 'En el último minuto';
    if (!todos) return ` ${rato}, ningún corte.`;
    const ajenos = todos - suyos;
    const de = !ajenos ? ' del juego' : !suyos ? ' de afuera (la tarjeta de video, el navegador u otro programa)' : `: ${suyos} del juego y ${ajenos} de afuera (la tarjeta de video, el navegador u otro programa)`;
    return ` ${rato}, ${todos === 1 ? 'un corte' : `${todos} cortes`}${de}; el más largo, ${Math.round(largoMs)} ms.`;
  }
}
