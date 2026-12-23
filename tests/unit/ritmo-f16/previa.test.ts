// F16 · BL-T16-RITMO: la vista previa de «Dibujar» que no sale del molde se rehace en un Web Worker. Aquí el worker es de mentira: guarda los mensajes (copiados,
// como los copia el navegador) y contesta cuando la prueba quiere, con el mismo código que corre en el de verdad.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MallaPieza } from '../../../src/contratos/malla';
import * as cambio from '../../../src/editor/dibujo/cambio';
import type { MarcaPrevia } from '../../../src/editor/dibujo/controlador';
import { atenderPrevia, CalculoPrevia, ESPERA_MAX_MS, type AvisoPrevia, type MensajePrevia, type Obrero } from '../../../src/editor/dibujo/previa';
import { grafoDe, montar, pieza } from '../dibujo-f16/ayuda';

const FRENTE = [0, 0, 1] as [number, number, number];
const forma = (m: MallaPieza | undefined) => ({ v: m!.vertices.map((x) => x.p.join()).sort(), caras: m!.caras.length });

afterEach(() => void vi.restoreAllMocks());

class ObreroDePrueba implements Obrero {
  onmessage: Obrero['onmessage'] = null;
  onerror: Obrero['onerror'] = null;
  onmessageerror: Obrero['onmessageerror'] = null;
  cola: MensajePrevia[] = [];
  recibidos: MensajePrevia[] = [];
  vivo = true;
  private readonly atender = atenderPrevia();
  postMessage(m: MensajePrevia): void {
    const c = structuredClone(m);
    this.cola.push(c);
    this.recibidos.push(c);
  }
  terminate(): void {
    this.vivo = false;
  }
  avisar(a: AvisoPrevia): void {
    this.onmessage?.({ data: structuredClone(a) });
  }
  /** Contesta el pedido más viejo. */
  contestar(): void {
    this.avisar(this.atender(this.cola.shift()!));
  }
  romper(): void {
    this.onerror?.({} as never);
  }
}

/** Un bloque con un círculo de 200 mm a 50 mm de hondo, elegido, y su worker listo. */
function conCirculo(o: { listo?: boolean } = {}) {
  const t = montar(grafoDe(pieza('a')));
  const obreros: ObreroDePrueba[] = [];
  const reloj = { ms: 0 };
  t.d.calculo = new CalculoPrevia<MarcaPrevia>(() => (obreros.push(new ObreroDePrueba()), obreros.at(-1)!), () => reloj.ms);
  t.abrir('a');
  if (o.listo !== false) obreros[0]!.avisar({ listo: true });
  const c = t.cara('a', FRENTE);
  t.arrastrar(c.px([0, 0]), c.px([100, 0]));
  t.d.ponerHondo(50);
  const empezar = (asa: 'mover' | 'hondo' | 'ancho', de = c.px([0, 0], asa === 'hondo' ? -50 : 0)) => t.d.empezarAsa(asa, de.x, de.y);
  const ir = (u: number, v = 0, h = 0) => {
    const q = c.px([u, v], h);
    t.d.moverAsa(q.x, q.y);
  };
  /** El centro (u) del contorno que se ve ahora. */
  const contornoEn = () => t.d.escenaDibujo().vivo!.centroMm[0];
  return { t, c, reloj, obreros, get o() { return obreros.at(-1)!; }, empezar, ir, contornoEn };
}
/** Lo que queda en la pieza al hacer el mismo gesto sin worker. */
function sinWorker(asa: 'mover' | 'hondo', ...pasos: [number, number, number][]) {
  const x = conCirculo();
  x.t.d.calculo = null;
  x.empezar(asa);
  for (const p of pasos) x.ir(...p);
  x.t.d.soltarAsa();
  return JSON.stringify(x.t.p('a'));
}

describe('1 · rehacer fuera del cuadro', () => {
  it('el cuadro nunca rehace la pieza; el contorno sigue al dedo y la malla llega después', () => {
    const x = conCirculo();
    const rehacer = vi.spyOn(cambio, 'piezaConDibujos');
    x.empezar('mover');
    rehacer.mockClear();
    for (const u of [50, 100, 175, 200]) {
      x.ir(u);
      expect(x.contornoEn()).toBe(u);
      expect(x.t.d.cuadro()).toBe(false);
      expect(x.t.d.previaAhora).toBeNull();
    }
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora).not.toBeNull();
    expect(rehacer).not.toHaveBeenCalled();
  });
  it('un cálculo a la vez, y al terminar toma la última posición, no la cola', () => {
    const x = conCirculo();
    x.empezar('mover');
    for (const u of [25, 50, 75, 100, 200]) (x.ir(u), x.t.d.cuadro());
    expect(x.o.recibidos.map((m) => m.lista[0]!.centroMm[0])).toEqual([25]);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.o.recibidos.map((m) => m.lista[0]!.centroMm[0])).toEqual([25, 200]);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    // Ya está al día: no pide más.
    expect(x.t.d.cuadro()).toBe(false);
    expect(x.o.recibidos.length).toBe(2);
    // Las mallas del gesto viajan una sola vez.
    expect(x.o.recibidos.map((m) => !!m.mallas)).toEqual([true, false]);
    const previa = forma(x.t.d.previaAhora!.pieza.malla);
    x.t.d.soltarAsa();
    expect(previa).toEqual(forma(x.t.p('a').malla));
  });
  it('un resultado viejo no pisa a uno nuevo del molde', () => {
    const x = conCirculo();
    x.empezar('hondo');
    x.ir(0, 0, -100);
    expect(x.t.d.cuadro()).toBe(true);
    // Levantar sale del molde: se pide. Antes de que llegue, el dedo vuelve adentro y el molde ya enseña la medida nueva.
    x.ir(0, 0, 60);
    expect(x.t.d.cuadro()).toBe(false);
    expect(x.o.cola.length).toBe(1);
    x.ir(0, 0, -80);
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora!.hondoMm).toBe(80);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(false);
    expect(x.t.d.previaAhora!.hondoMm).toBe(80);
  });
  it('el primer hondo arma su molde en el worker; después solo corre el piso, sin pedir nada', () => {
    const x = conCirculo();
    x.t.modelo.deshacer();
    x.empezar('hondo', x.c.px([0, 0]));
    x.ir(0, 0, -20);
    expect(x.t.d.cuadro()).toBe(false);
    x.ir(0, 0, -40);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    // Lo pedido era a 20 mm: el molde lo trae a donde está el dedo.
    expect(x.t.d.previaAhora!.hondoMm).toBe(40);
    for (const h of [60, 90, 120]) {
      x.ir(0, 0, -h);
      expect(x.t.d.cuadro()).toBe(true);
      expect(x.t.d.previaAhora!.hondoMm).toBe(h);
    }
    expect(x.o.recibidos.length).toBe(1);
  });
  it('donde no cabe se ve la pieza como estaba, con el contorno', () => {
    const x = conCirculo();
    x.empezar('mover');
    (x.ir(100), x.t.d.cuadro(), x.o.contestar(), x.t.d.cuadro());
    expect(x.t.d.previaAhora).not.toBeNull();
    (x.ir(900), x.t.d.cuadro(), x.o.contestar());
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora).toBeNull();
    expect(x.contornoEn()).toBe(900);
  });
});

describe('2 · al soltar manda el camino de siempre', () => {
  it('queda lo mismo que sin worker, y lo que llega tarde no cambia nada', () => {
    const espera = sinWorker('mover', [100, 0, 0], [200, 0, 0]);
    const x = conCirculo();
    x.empezar('mover');
    (x.ir(100), x.t.d.cuadro(), x.ir(200));
    x.t.d.soltarAsa();
    expect(JSON.stringify(x.t.p('a'))).toBe(espera);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(false);
    expect(x.t.d.previaAhora).toBeNull();
    // Tampoco se cuela en el gesto siguiente.
    x.empezar('mover', x.c.px([200, 0]));
    expect(x.t.d.cuadro()).toBe(false);
    expect(x.t.d.previaAhora).toBeNull();
    expect(JSON.stringify(x.t.p('a'))).toBe(espera);
  });
  it.each([
    ['cancelar', (x: ReturnType<typeof conCirculo>) => x.t.d.cancelarAsa()],
    ['perder el foco', (x: ReturnType<typeof conCirculo>) => x.t.d.soltarPunteros()],
    ['cerrar Dibujar', (x: ReturnType<typeof conCirculo>) => x.t.d.terminar()],
    ['cargar un plano', (x: ReturnType<typeof conCirculo>) => x.t.d.alCargarPlano()],
  ])('%s a mitad de un cálculo no deja rastro', (_n, hacer) => {
    const x = conCirculo();
    const antes = JSON.stringify(x.t.modelo.vista);
    const pasos = x.t.pasos();
    x.empezar('mover');
    (x.ir(200), x.t.d.cuadro());
    hacer(x);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(false);
    expect(x.t.d.previaAhora).toBeNull();
    expect(JSON.stringify(x.t.modelo.vista)).toBe(antes);
    expect(x.t.pasos()).toBe(pasos);
  });
  it('Deshacer y borrar a mitad de un cálculo, tampoco', async () => {
    for (const hacer of ['deshacer', 'borrar'] as const) {
      const x = conCirculo();
      await Promise.resolve();
      x.empezar('mover');
      (x.ir(200), x.t.d.cuadro());
      if (hacer === 'deshacer') x.t.modelo.deshacer();
      else (x.t.d.soltarPunteros(), x.t.d.borrar());
      const queda = JSON.stringify(x.t.modelo.vista);
      await Promise.resolve();
      x.o.contestar();
      expect(x.t.d.cuadro(), hacer).toBe(false);
      expect(x.t.d.previaAhora, hacer).toBeNull();
      expect(JSON.stringify(x.t.modelo.vista), hacer).toBe(queda);
      expect(cambio.dibujosDe(x.t.p('a')).length, hacer).toBe(0);
    }
  });
});

describe('3 · si el worker no arranca o falla', () => {
  const contornoSolo = (x: ReturnType<typeof conCirculo>) => {
    const rehacer = vi.spyOn(cambio, 'piezaConDibujos');
    x.empezar('mover');
    rehacer.mockClear();
    (x.ir(100), x.t.d.cuadro(), x.ir(200), x.t.d.cuadro());
    expect(rehacer).not.toHaveBeenCalled();
    expect(x.t.d.previaAhora).toBeNull();
    expect(x.contornoEn()).toBe(200);
    x.t.d.soltarAsa();
    expect(JSON.stringify(x.t.p('a'))).toBe(sinWorker('mover', [100, 0, 0], [200, 0, 0]));
  };
  it('no hay worker en este navegador', () => {
    const x = conCirculo();
    x.t.d.calculo = new CalculoPrevia<MarcaPrevia>(() => {
      throw new Error('sin Worker');
    });
    contornoSolo(x);
  });
  it('todavía no carga', () => contornoSolo(conCirculo({ listo: false })));
  it('se cae a mitad: la malla vieja no se queda colgada, y el gesto siguiente estrena otro', () => {
    const x = conCirculo();
    x.empezar('mover');
    (x.ir(50), x.t.d.cuadro(), x.o.contestar(), x.t.d.cuadro());
    expect(x.t.d.previaAhora).not.toBeNull();
    (x.ir(100), x.t.d.cuadro());
    x.o.romper();
    expect(x.o.vivo).toBe(false);
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora).toBeNull();
    x.ir(200);
    x.t.d.cuadro();
    expect(x.t.d.previaAhora).toBeNull();
    x.t.d.soltarAsa();
    expect(cambio.dibujosDe(x.t.p('a'))[0]!.centroMm[0]).toBe(200);
    x.empezar('mover', x.c.px([200, 0]));
    expect(x.obreros.length).toBe(2);
    x.o.avisar({ listo: true });
    (x.ir(0), x.t.d.cuadro(), x.o.contestar());
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora).not.toBeNull();
  });
  it('no contesta: pasado el tope se da por perdido', () => {
    const x = conCirculo();
    x.empezar('mover');
    (x.ir(50), x.t.d.cuadro(), x.o.contestar(), x.t.d.cuadro());
    (x.ir(100), x.t.d.cuadro());
    x.reloj.ms += ESPERA_MAX_MS + 1;
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora).toBeNull();
    expect(x.o.vivo).toBe(false);
  });
  it('caído, el hondo sigue saliendo del molde, y fuera de él se quita la malla', () => {
    const x = conCirculo();
    x.empezar('hondo');
    x.o.romper();
    x.ir(0, 0, -100);
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora!.hondoMm).toBe(100);
    x.ir(0, 0, 60);
    expect(x.t.d.cuadro()).toBe(true);
    expect(x.t.d.previaAhora).toBeNull();
  });
});

describe('5 · el repaso cuenta desde el último movimiento del dedo', () => {
  it('no se pide mientras el dedo se mueve, aunque la medida no cambie', () => {
    let ms = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => ms);
    const x = conCirculo();
    x.t.d.campo('ancho', 250);
    x.empezar('mover');
    x.ir(175);
    x.t.d.soltarAsa();
    x.empezar('hondo', x.c.px([175, 0], -50));
    // Levantar y volver a hundir: el molde nuevo sale del CSG, y lo que se corre con él se repasa.
    for (const h of [40, -60]) (x.ir(175, 0, h), x.t.d.cuadro(), x.o.contestar(), x.t.d.cuadro());
    x.ir(175, 0, -80);
    expect(x.t.d.cuadro()).toBe(true);
    const pedidos = x.o.recibidos.length;
    const q = x.c.px([175, 0], -80);
    for (let i = 0; i < 10; i++) {
      ms += 100;
      x.t.d.moverAsa(q.x + (i % 2) * 0.2, q.y);
      x.t.d.cuadro();
    }
    expect(x.o.recibidos.length).toBe(pedidos);
    ms += 360;
    x.t.d.cuadro();
    expect(x.o.recibidos.length).toBe(pedidos + 1);
    x.o.contestar();
    expect(x.t.d.cuadro()).toBe(true);
    ms += 1000;
    x.t.d.cuadro();
    expect(x.o.recibidos.length).toBe(pedidos + 1);
  });
});
