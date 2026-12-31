// F23 · BL-T23-PASOS: las medidas de un dibujo (`DibujoConMedidas.md`). Qué se ofrece al tocar, poner, cambiar, solo leer, lo imposible y jalar. Sin DOM ni escena.
import { describe, expect, it } from 'vitest';
import type { PlanoCara, PuntoCara } from '../../../src/contratos/rasgos';
import { cotasDe } from '../../../src/catalogo/malla/cotas';
import type { DibujoVivo } from '../../../src/editor/dibujo/controlador';
import { jalarConCotas, MedidasDibujo, ofertasDe, repartirCotas, TEXTO_SOLO_LEE, type DibujoDeCara } from '../../../src/editor/dibujo/medidas';
import { htmlBarraMedidas, htmlListaMedidas, lugarLibre, textoLibres } from '../../../src/ui/modelar/medidas';

const PLANO: PlanoCara = { origenMm: [0, 0, 250], normal: [0, 0, 1], ejeU: [1, 0, 0] };
const CARA = { plano: PLANO, contornoMm: [[[-250, -250], [250, -250], [250, 250], [-250, 250]]] } as unknown as NonNullable<DibujoDeCara['cara']>;
const circulo = (id: string, centroMm: PuntoCara, radioMm = 40): DibujoVivo => ({ id, plano: PLANO, centroMm, giroGrados: 0, forma: { tipo: 'circulo', radioMm }, hondoMm: 0 }) as DibujoVivo;

function montar(...rasgos: DibujoVivo[]) {
  let d: DibujoDeCara = { plano: PLANO, cara: CARA, rasgos, todos: rasgos };
  const nombres: string[] = [];
  const m = new MedidasDibujo({
    dibujo: () => d,
    guardar: (r, nombre) => ((d = { ...d, rasgos: r, todos: r }), nombres.push(nombre), null),
    enPantalla: ([u, v]) => ({ x: 500 + u, y: 400 - v }),
    jalando: () => false,
    avisar: () => {},
  });
  const c = (id: string) => d.rasgos.find((r) => r.id === id)!;
  return { m, d: () => d, c, nombres };
}
const en = (rasgo: string) => ({ rasgo, parte: 'centro' }) as const;

describe('tocar', () => {
  it('una cosa ofrece su medida; dos, sus relaciones; nunca Tangente', () => {
    const t = montar(circulo('r1', [-110, 40]), circulo('r2', [120, -20], 25));
    t.m.tocar(en('r1'));
    expect(t.m.estado()!.ofertas.map((o) => o.id)).toEqual(['diametro', 'centrado']);
    t.m.tocar(en('r2'));
    expect(t.m.estado()!.elegidos).toHaveLength(2);
    expect(t.m.estado()!.ofertas.map((o) => o.id)).toEqual(['distancia', 'igual', 'alineado', 'espejo']);
    expect(JSON.stringify(ofertasDe(t.d(), [en('r1'), en('r2')]))).not.toMatch(/tangente/i);
  });

  it('un dibujo sin medidas no es un error: dice cuántas quedan', () => {
    const e = montar(circulo('r1', [0, 0])).m.estado()!;
    expect(e).toMatchObject({ filas: [], aviso: null, libres: 3 });
    expect(textoLibres(e.libres)).toBe('Quedan 3 medidas libres');
    expect(textoLibres(1)).toBe('Queda 1 medida libre');
    expect(textoLibres(0)).toBe('Todo tiene su medida');
  });

  it('un lado se toca cerca, y no lejos', () => {
    const t = montar(circulo('r1', [0, 0]));
    expect(t.m.ladoCerca(255, 400, 10)).toMatchObject({ parte: 'lado' });
    expect(t.m.ladoCerca(300, 400, 10)).toBeNull();
  });
});

describe('poner y cambiar', () => {
  it('poner una medida no mueve nada y la deja abierta', () => {
    const t = montar(circulo('r1', [-110, 40]));
    t.m.tocar(en('r1'));
    expect(t.m.poner('diametro')).toBe(true);
    expect(t.c('r1')).toMatchObject({ centroMm: [-110, 40], forma: { radioMm: 40 } });
    expect(t.m.estado()).toMatchObject({ libres: 2, filas: [{ tipo: 'radio', valor: 80, soloLee: false }] });
    expect(t.m.cota).not.toBeNull();
    expect(t.nombres).toEqual(['Poner medida']);
    t.m.sumar(1);
    expect((t.c('r1').forma as { radioMm: number }).radioMm).toBeCloseTo(42.5, 3);
  });

  it('dos iguales cambian juntos', () => {
    const t = montar(circulo('r1', [-110, 40]), circulo('r2', [120, -20], 25));
    t.m.tocar(en('r1'));
    t.m.poner('diametro');
    t.m.soltar();
    t.m.tocar(en('r1'));
    t.m.tocar(en('r2'));
    expect(t.m.poner('igual')).toBe(true);
    t.m.escribir(100, t.m.estado()!.filas.find((f) => f.tipo === 'radio')!.id);
    for (const id of ['r1', 'r2']) expect((t.c(id).forma as { radioMm: number }).radioMm).toBeCloseTo(50, 2);
  });

  it('lo imposible no se aplica y dice por qué', () => {
    const t = montar(circulo('r1', [0, 0]));
    t.m.tocar(en('r1'));
    t.m.poner('diametro');
    const antes = JSON.stringify(t.d());
    expect(t.m.escribir(5000)).toBe(false);
    expect(JSON.stringify(t.d())).toBe(antes);
    expect(t.m.estado()!.aviso).toMatchObject({ motivo: 'no-cumple', texto: expect.stringMatching(/Quedó como estaba/) });
  });

  it('una que ya sale de las otras queda solo para leer', () => {
    const t = montar(circulo('r1', [-110, 40]), circulo('r2', [120, -20]));
    t.m.tocar(en('r1'));
    t.m.poner('diametro');
    t.m.soltar();
    t.m.tocar(en('r1'));
    t.m.tocar(en('r2'));
    t.m.poner('igual');
    t.m.soltar();
    t.m.tocar(en('r2'));
    t.m.poner('diametro');
    const f = t.m.estado()!.filas.at(-1)!;
    expect(t.m.estado()!.filas.filter((x) => x.soloLee)).toHaveLength(1);
    t.m.elegirCota(t.m.estado()!.filas.find((x) => x.soloLee)!.id);
    expect(t.m.estado()!.aviso).toEqual({ motivo: 'solo-lee', texto: TEXTO_SOLO_LEE });
    expect(f.valor).toBeCloseTo(80, 2);
  });

  it('quitar deja la forma donde estaba y libera la medida', () => {
    const t = montar(circulo('r1', [30, 40]));
    t.m.tocar(en('r1'));
    t.m.poner('diametro');
    expect(t.m.quitar()).toBe(true);
    expect(t.m.estado()).toMatchObject({ filas: [], libres: 3 });
    expect(t.c('r1')).toMatchObject({ centroMm: [30, 40], forma: { radioMm: 40 } });
  });
});

describe('jalar', () => {
  it('respeta la distancia puesta: uno lleva al otro', () => {
    const t = montar(circulo('r1', [-100, 0]), circulo('r2', [100, 0]));
    t.m.tocar(en('r1'));
    t.m.tocar(en('r2'));
    expect(t.m.poner('distancia')).toBe(true);
    const lejos = (r: DibujoVivo[]) => Math.hypot(r[0]!.centroMm[0] - r[1]!.centroMm[0], r[0]!.centroMm[1] - r[1]!.centroMm[1]);
    const antes = lejos(t.d().rasgos);
    const r = jalarConCotas(t.d(), 'r1', 'mover', [-60, 50]);
    expect(r.find((x) => x.id === 'r1')!.centroMm).not.toEqual([-100, 0]);
    expect(lejos(r)).toBeCloseTo(antes, 1);
  });

  it('una medida hacia un contorno sin hondo la guarda ese contorno, no la pieza', () => {
    const hecho = { ...circulo('r1', [-100, 0]), hondoMm: 40 } as DibujoVivo;
    const t = montar(hecho, circulo('r2', [100, 0]));
    t.m.tocar(en('r2'));
    t.m.tocar(en('r1'));
    t.m.poner('distancia');
    const r = repartirCotas(t.d().rasgos);
    expect(r.find((x) => x.id === 'r1')!.cotas ?? []).toHaveLength(0);
    expect(r.find((x) => x.id === 'r2')!.cotas).toHaveLength(1);
    expect(cotasDe(r)).toHaveLength(1);
  });
});

describe('lo que se ve', () => {
  it('la barra y la lista dicen «medida», nunca «cota», y escapan los nombres', () => {
    const t = montar(circulo('r1', [0, 0]));
    t.m.tocar(en('r1'));
    t.m.poner('diametro');
    const html = htmlBarraMedidas(t.m.estado()!) + htmlListaMedidas(t.m.estado()!);
    expect(html).toContain('Quedan 2 medidas libres');
    expect(html).toContain('data-prueba="medida-valor"');
    expect(html.replace(/<[^>]*>/g, ' ')).not.toMatch(/\bcota/i);
    const f = { ...t.m.estado()!.filas[0]!, nombre: '<b>x' };
    expect(htmlListaMedidas({ filas: [f], libres: 0, cota: null })).toContain('&lt;b&gt;x');
  });
  it('dos plaquitas en el mismo sitio se apartan', () => {
    const a = lugarLibre({ x: 100, y: 100 }, []);
    expect(lugarLibre({ x: 100, y: 100 }, [a])).not.toEqual(a);
  });
  it('una plaquita bajo la hoja sale por su orilla', () => {
    const hoja = { left: 600, top: 500, right: 900, bottom: 900 };
    expect(lugarLibre({ x: 620, y: 700 }, [], hoja).x).toBeLessThan(600);
    expect(lugarLibre({ x: 700, y: 520 }, [], hoja).y).toBeLessThan(500);
    expect(lugarLibre({ x: 100, y: 100 }, [], hoja)).toEqual({ x: 100, y: 100 });
  });
});
