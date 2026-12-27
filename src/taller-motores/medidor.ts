// Taller de motores (F21) · mide si se traba: guarda cada cuadro durante un rato y dice cuántos cortes hubo, qué acababa de pasar y si se fueron en cuentas de la página o en
// dibujar. Puro: la pantalla le pasa los tiempos.
import { fmt } from './calculo';

export interface Muestra {
  /** Instante del cuadro y lo que pasó desde el anterior, en ms. */
  t: number;
  entre: number;
  /** Lo que tardó la página en hacer sus cuentas y en pedir el dibujo, en ms. */
  cuentas: number;
}

/** Un rato en que un hilo aparte tampoco corrió: acaba en `t` y duró `ms`. */
export interface Hueco {
  t: number;
  ms: number;
}

export interface Corte {
  t: number;
  ms: number;
  cuentas: number;
  tras: string | null;
  /** Se paró también el hilo aparte: no fue el dibujo, fue el navegador entero. `null` si no se pudo saber. */
  todo: boolean | null;
}

export interface Informe {
  segundos: number;
  mediana: number;
  cortes: Corte[];
}

/** Un cuadro es un corte si tarda más del doble de lo normal y pasa de 25 ms: menos no se nota. */
export function resumir(muestras: readonly Muestra[], marcas: readonly { t: number; que: string }[], paros: readonly Hueco[] | null = null): Informe {
  const l = muestras.map((m) => m.entre).sort((a, b) => a - b);
  const mediana = l[l.length >> 1] ?? 0;
  const cortes = muestras.flatMap((m, i) => {
    if (m.entre <= Math.max(25, 2.1 * mediana)) return [];
    // Las cuentas que lo alargaron son las del cuadro anterior: el tiempo se mide de principio a principio.
    const antes = marcas.filter((x) => x.t <= m.t && x.t > m.t - m.entre - 700).at(-1);
    const juntos = paros?.reduce((a, p) => a + Math.max(0, Math.min(m.t, p.t) - Math.max(m.t - m.entre, p.t - p.ms)), 0);
    return [{ t: m.t, ms: m.entre, cuentas: muestras[i - 1]?.cuentas ?? 0, tras: antes?.que ?? null, todo: juntos === undefined ? null : juntos > m.entre * 0.5 }];
  });
  return { segundos: l.reduce((a, b) => a + b, 0) / 1000, mediana, cortes };
}

export function decirInforme(x: Informe, huecos: number | null, equipo: string): string {
  const peores = [...x.cortes].sort((a, b) => b.ms - a.ms).slice(0, 8).sort((a, b) => a.t - b.t);
  const uno = (c: Corte) => `· ${fmt(c.ms)} ms${c.tras ? `, tras ${c.tras}` : ''}: ${c.todo ? 'se congeló el navegador entero, no solo el taller' : `${fmt(c.cuentas)} ms de cuentas y ${fmt(Math.max(0, c.ms - c.cuentas))} de dibujar o esperar`}`;
  const ajenos = x.cortes.filter((c) => c.todo).length;
  return [
    `${fmt(1000 / Math.max(1, x.mediana))} cuadros por segundo en ${fmt(x.segundos)} s (uno cada ${fmt(x.mediana, 1)} ms). Más es más fluido.`,
    x.cortes.length ? `${fmt(x.cortes.length)} ${x.cortes.length === 1 ? 'corte' : 'cortes'} de la imagen${x.cortes.length > 8 ? '; los 8 peores' : ''}:` : 'Ningún corte de la imagen.',
    ...peores.map(uno),
    ...(ajenos ? [`En ${ajenos === x.cortes.length ? 'todos' : fmt(ajenos)} se paró también un reloj aparte que no dibuja: no es el motor ni el dibujo, es algo más en la computadora, como un controlador u otro programa.`] : []),
    huecos === null ? 'Este navegador no cuenta los cortes del sonido.' : huecos === 0 ? 'Ningún corte del sonido.' : `${fmt(huecos)} ${huecos === 1 ? 'corte' : 'cortes'} del sonido.`,
    equipo,
  ].join('\n');
}

export const DURA_MS = 20000;

export class Medidor {
  private muestras: Muestra[] = [];
  private marcas: { t: number; que: string }[] = [];
  private hasta = 0;
  private huecos0: number | null = null;

  get activo(): boolean {
    return this.hasta > 0;
  }
  falta(t: number): number {
    return Math.max(0, this.hasta - t) / 1000;
  }
  empezar(t: number, huecos: number | null): void {
    this.muestras = [];
    this.marcas = [];
    this.hasta = t + DURA_MS;
    this.huecos0 = huecos;
  }
  marcar(t: number, que: string): void {
    if (this.activo) this.marcas.push({ t, que });
  }
  /** Devuelve el informe cuando se acaba el tiempo. */
  cuadro(m: Muestra, huecos: () => number | null, equipo: () => string, paros: () => readonly Hueco[] | null = () => null): string | null {
    if (!this.activo) return null;
    this.muestras.push(m);
    if (m.t < this.hasta) return null;
    this.hasta = 0;
    const h = huecos();
    return decirInforme(resumir(this.muestras, this.marcas, paros()), h === null ? null : h - (this.huecos0 ?? 0), equipo());
  }
}
