// F16 (D-137 a D-140): la pieza en la mano salta al conector, cae en la cuadrícula y queda unida sola.
import { describe, expect, it } from 'vitest';
import { conectoresDePieza } from '../../../src/catalogo/conectores';
import { erroresDeConectores, parejaUnidaBienFormada } from '../../../src/contratos/conectores';
import { conArticulo } from '../../../src/editor/conectores/nombres';
import { cargarCatalogo } from '../../../src/catalogo';
import { Banco, dedo, def, pz } from './ayudas';

describe('conectores de fábrica (D-137)', () => {
  it('todas las piezas del catálogo dan conectores bien formados, con puntos que existen', () => {
    for (const d of cargarCatalogo().porId.values()) {
      const cs = conectoresDePieza(d, pz('p', d.id, [0, 0, 0]));
      expect(erroresDeConectores(cs), d.id).toEqual([]);
    }
  });
  it('un bloque de 0,5 m tiene 4 × 4 botones por cara; la viga, 5 agujeros y ningún botón en su costado de 0,1 m', () => {
    const de = (id: string) => conectoresDePieza(def(id)!, pz('p', id, [0, 0, 0]));
    expect(de('bloque')).toHaveLength(96);
    expect(de('viga').filter((c) => c.clase === 'agujero')).toHaveLength(5);
    expect(de('viga').filter((c) => c.clase === 'boton')).toHaveLength(0);
    expect(de('varilla')).toMatchObject([{ clase: 'eje', radioM: 0.03, largoM: 1 }]);
    expect(de('eje-transmision')).toMatchObject([{ clase: 'eje', radioM: 0.04, largoM: 1 }]);
    expect(de('rueda')).toHaveLength(0);
  });
  it('la varilla y el agujero crecen con su pieza', () => {
    const parametros = { escala: [2, 1, 1] as [number, number, number], ahusado: 0, densidadKgM3: 7850 };
    expect(conectoresDePieza(def('varilla')!, pz('p', 'varilla', [0, 0, 0], [0, 0, 0], { parametros }))[0]!.largoM).toBe(2);
    expect(conectoresDePieza(def('viga')!, pz('p', 'viga', [0, 0, 0], [0, 0, 0], { parametros })).filter((c) => c.clase === 'agujero')).toHaveLength(10);
  });
});

describe('conector: eje en agujero (D-138)', () => {
  it('la varilla salta al agujero más cercano, a lo largo de él, y queda con bisagra', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    const r = b.apuntar('varilla', [0.43, 1.04, 0.05]);
    expect(r.encaje).toMatchObject({ estado: 'conector', union: 'bisagra', noEncaja: null, elegido: 0 });
    expect(r.encaje.candidatos[0]!.nombre).toBe('agujero 5 de la Viga');
    const c = r.candidata!;
    expect(c.pieza.posicion).toEqual([0.4, 1, 0]);
    expect(c.uniones).toHaveLength(1);
    const u = c.uniones[0]!;
    expect(u).toMatchObject({ tipo: 'bisagra', a: { pieza: 'v', punto: 'agujero-4+' }, b: { punto: 'x+' }, ancla: [0.4, 1, 0], conector: { a: { id: 'agujero-4', clase: 'agujero' }, b: { id: 'eje', clase: 'eje' } } });
    expect(Math.abs(u.eje![2])).toBeCloseTo(1, 6);
    expect(parejaUnidaBienFormada(u.conector, u)).toBe(true);
  });

  it('pasa por las dos vigas que tiene en fila y se une a las dos', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]), pz('w', 'viga', [0, 1, -0.3]));
    const c = b.apuntar('varilla', [0, 1, 0.05]).candidata!;
    expect(c.valida).toBe(true);
    expect(c.uniones.map((u) => [u.tipo, u.a.pieza])).toEqual([['bisagra', 'v'], ['bisagra', 'w']]);
  });

  it('si centrada choca, entra a ras por el otro lado', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]), pz('b', 'bloque', [0, 1, -0.3]));
    const c = b.apuntar('varilla', [0, 1, 0.05]).candidata!;
    expect(c.valida).toBe(true);
    expect(c.pieza.posicion[2]).toBeCloseTo(0.45, 6);
  });

  it('un engranaje entra en la varilla donde apunta el dedo, pegado a la viga, y gira en ella', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0, 1, 0.05]);
    const varilla = b.soltar();
    const r = b.apuntar('engranaje-8', [0, 1.03, 0.07], [1, 0.4, 0]);
    expect(r.encaje).toMatchObject({ estado: 'conector', union: 'bisagra' });
    expect(r.candidata!.uniones[0]).toMatchObject({ tipo: 'bisagra', a: { pieza: varilla.uid }, conector: { a: { clase: 'eje' }, b: { clase: 'agujero' } } });
    expect(r.candidata!.pieza.posicion[2]).toBeCloseTo(0.1, 6);
    expect(r.candidata!.valida).toBe(true);
  });
});

describe('cada «no entra» dice por qué', () => {
  it('muy grueso, con las dos medidas', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.mano.tomar('varilla', { parametros: { escala: [1, 100 / 60, 100 / 60], ahusado: 0, densidadKgM3: 7850 } });
    expect(b.mano.apuntar(dedo([0, 1, 0.05])).encaje.noEncaja).toMatchObject({ codigo: 'muy-grueso', medidasMm: [100, 80] });
  });
  it('ocupado, con quién; y «Siguiente» pasa a uno libre', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0, 1, 0.05]);
    const uid = b.soltar().uid;
    const r = b.apuntar('varilla', [0, 1.02, 0.05], [0.5, 0.5, 1]);
    expect(r.encaje.noEncaja).toMatchObject({ codigo: 'ocupado', con: uid });
    expect(r.candidata!.valida).toBe(false);
    expect(b.mano.siguiente(1, dedo([0, 1, 0]))).toBe(true);
    expect(b.mano.resultado!.encaje.noEncaja).toBeNull();
  });
  it('agujero con agujero pide un pasador, y solo encima del agujero', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    expect(b.apuntar('engranaje-8', [0, 1, 0.05]).encaje.noEncaja).toMatchObject({ codigo: 'dos-agujeros' });
    expect(b.apuntar('engranaje-8', [0.1, 1, 0.05]).encaje.estado).toBe('superficie');
  });
  it('no cabe: choca, con quién', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]), pz('c', 'bloque', [0, 0.9, 0]));
    expect(b.apuntar('bloque', [0.2, 0.5, 0.2], [0.3, 0.3, 1]).encaje.noEncaja).toMatchObject({ codigo: 'choca', con: 'c' });
  });
});

describe('cuadrícula de botones (D-139)', () => {
  it('un bloque sobre otro cae a pasos de 0,125 m y queda fijo por los puntos de sus caras', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    const r = b.apuntar('bloque', [0.13, 0.5, -0.1], [0.2, 1, 0.2]);
    expect(r.encaje).toMatchObject({ estado: 'cuadricula', union: 'fija' });
    expect(r.candidata!.pieza.posicion).toEqual([0.125, 0.75, -0.125]);
    const u = r.candidata!.uniones[0]!;
    expect(u).toMatchObject({ tipo: 'fija', a: { pieza: 'b', punto: 'y+' }, b: { punto: 'y-' } });
    expect(u.ancla).toBeUndefined();
    expect(parejaUnidaBienFormada(u.conector, u)).toBe(true);
    expect(r.agarrados).toHaveLength(9);
  });

  it('tres piezas sobre la misma cara caen en la misma cuadrícula, aunque el dedo no apunte justo', () => {
    const grande = { parametros: { escala: [3, 1, 1] as [number, number, number], ahusado: 0, densidadKgM3: 600 } };
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0], [0, 0, 0], grande));
    for (const x of [-0.47, 0.02, 0.51]) {
      b.apuntar('bloque', [x, 0.5, 0.03], [0, 1, 0.1]);
      b.soltar();
    }
    expect(b.grafo.piezas.slice(1).map((p) => p.posicion)).toEqual([[-0.5, 0.75, 0], [0, 0.75, 0], [0.5, 0.75, 0]]);
    // Cada una quedó unida a la de abajo y a la que tiene al lado.
    expect(b.grafo.uniones).toHaveLength(5);
    expect(b.grafo.uniones.every((u) => u.tipo === 'fija' && u.a.punto !== 'libre' && u.b.punto !== 'libre')).toBe(true);
  });

  it('un lado impar sobre uno par se corre medio paso para que los botones coincidan', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    // El motor mide 0,4 × 0,5 m por abajo: 3 × 4 botones.
    const r = b.apuntar('motor-electrico', [0, 0.5, 0], [0.1, 1, 0]);
    expect(Math.abs(r.candidata!.pieza.posicion[0])).toBeCloseTo(0.0625, 6);
    expect(r.candidata!.pieza.posicion[2]).toBeCloseTo(0, 6);
    expect(r.agarrados).toHaveLength(12);
  });

  it('sobre una pieza inclinada queda inclinada igual', () => {
    const b = new Banco(pz('b', 'bloque', [0, 1, 0], [0, 0, 30]));
    const s = Math.PI / 6;
    const r = b.apuntar('bloque', [-Math.sin(s) * 0.25, 1 + Math.cos(s) * 0.25, 0], [0, 1, 0.1]);
    expect(r.encaje.estado).toBe('cuadricula');
    expect(r.candidata!.pieza.rotacion).toEqual([0, 0, 30]);
  });

  it('un costado curvo, uno angosto o una rueda van por la superficie', () => {
    const b = new Banco(pz('t', 'piston', [0, 1, 0]), pz('v', 'viga', [2, 1, 0]));
    expect(b.apuntar('bloque', [0, 1, 0.1]).encaje.estado).toBe('superficie');
    expect(b.apuntar('bloque', [2, 1.1, 0], [0, 1, 0]).encaje.estado).toBe('superficie');
    b.grafo = { ...b.grafo, piezas: [pz('b', 'bloque', [0, 1, 0])] };
    expect(b.apuntar('rueda', [0.25, 1, 0], [1, 0, 0]).encaje.estado).toBe('superficie');
  });

  it('un propulsor no se pone de cabeza para usar los botones de su punta', () => {
    const b = new Banco(pz('b', 'bloque', [0, 1, 0]));
    expect(b.apuntar('propulsor', [0, 1.25, 0], [0, 1, 0.1]).encaje.estado).toBe('superficie');
    const abajo = b.apuntar('propulsor', [0, 0.75, 0], [0, -1, 0.1]);
    expect(abajo.encaje.estado).toBe('cuadricula');
    expect(abajo.candidata!.pieza.rotacion).toEqual([0, 0, 0]);
  });
});

describe('donde la cuadrícula choca y la superficie cabe', () => {
  it('el motor de lado impar entra centrado entre dos ruedas pegadas al bloque', () => {
    const b = new Banco(pz('b', 'bloque', [-0.25, 0.25, 0.25]), pz('r1', 'rueda', [0.125, 0.25, 0.25], [-180, 0, -180]), pz('r2', 'rueda', [-0.625, 0.25, 0.25]));
    for (const x of [-0.27, -0.25, -0.2501, -0.23]) {
      const r = b.apuntar('motor-electrico', [x, 0.5, 0.25], [0, 1, 0.001]);
      expect(r.encaje.estado, `x ${x}`).toBe('superficie');
      expect(r.candidata!.valida).toBe(true);
      expect(r.candidata!.pieza.posicion[0]).toBeCloseTo(-0.25, 6);
      // Se queda quieta la mano y se vuelve a calcular: no parpadea.
      expect(b.mano.recalcular().encaje.estado).toBe('superficie');
    }
  });
});

describe('imán (D-140)', () => {
  const viga = pz('v', 'viga', [0, 1, 0]);
  it('agarra a 0,12 m y suelta a 0,18 m: temblar en el borde no lo hace parpadear', () => {
    const b = new Banco({ ...viga, parametros: { escala: [0.6, 3, 1], ahusado: 0, densidadKgM3: 2700 } });
    b.mano.tomar('varilla');
    const en = (y: number) => b.mano.apuntar(dedo([0, 1 + y, 0.05])).encaje.estado;
    expect(en(0.13)).toBe('superficie');
    expect(en(0.119)).toBe('conector');
    const estados = Array.from({ length: 20 }, (_, i) => en(0.12 + (i % 2 ? 0.01 : -0.01)));
    expect(new Set(estados)).toEqual(new Set(['conector']));
    expect(en(0.185)).toBe('superficie');
    expect(en(0.13)).toBe('superficie');
  });
  it('entre dos agujeros tampoco parpadea, y con decisión pasa al otro', () => {
    const b = new Banco(viga);
    b.mano.tomar('varilla');
    const cual = (x: number) => {
      const e = b.mano.apuntar(dedo([x, 1, 0.05])).encaje;
      return e.candidatos[e.elegido!]!.puesta.conector;
    };
    expect(cual(0.05)).toBe('agujero-2');
    expect(new Set(Array.from({ length: 20 }, (_, i) => cual(0.1 + (i % 2 ? 0.008 : -0.008))))).toEqual(new Set(['agujero-2']));
    expect(cual(0.17)).toBe('agujero-3');
    expect(new Set(Array.from({ length: 20 }, (_, i) => cual(0.1 + (i % 2 ? 0.008 : -0.008))))).toEqual(new Set(['agujero-3']));
  });
  it('en el borde entre dos lugares de la cuadrícula tampoco', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.mano.tomar('bloque');
    const x = (d: number) => b.mano.apuntar(dedo([d, 0.5, 0], [0, 1, 0])).candidata!.pieza.posicion[0];
    x(0);
    expect(new Set(Array.from({ length: 20 }, (_, i) => x(0.0625 + (i % 2 ? 0.006 : -0.006))))).toEqual(new Set([0]));
    expect(x(0.08)).toBe(0.125);
  });
  it('conector antes que cuadrícula: con una varilla cerca del agujero no manda la cara', () => {
    const b = new Banco(viga, pz('b', 'bloque', [0, 0.65, 0]));
    expect(b.apuntar('varilla', [0, 0.95, 0.05]).encaje.estado).toBe('conector');
  });
  it('lo que queda detrás de la pieza tocada no agarra', () => {
    const b = new Banco(viga, pz('b', 'bloque', [0, 1, 0.8]));
    expect(b.apuntar('varilla', [0, 1, 1.05]).encaje.estado).toBe('superficie');
  });
});

describe('Siguiente, girar y flechas', () => {
  it('desde lejos salta al más cercano y sigue por distancia; hacia atrás vuelve', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.mano.tomar('varilla');
    expect(b.mano.apuntar(dedo([0.45, 2.5, 0])).encaje.estado).toBe('lejos');
    const cual = () => b.mano.resultado!.encaje.candidatos[b.mano.resultado!.encaje.elegido!]!.puesta.conector;
    b.mano.siguiente(1, dedo([0, 0, 0]));
    expect(cual()).toBe('agujero-4');
    expect(b.mano.resultado!.encaje.candidatos).toHaveLength(5);
    b.mano.siguiente(1, dedo([0, 0, 0]));
    expect(cual()).toBe('agujero-3');
    b.mano.siguiente(-1, dedo([0, 0, 0]));
    expect(cual()).toBe('agujero-4');
  });
  it('un bloque pasa de cara en cara', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.mano.tomar('bloque');
    const vistas = new Set<string>();
    for (let i = 0; i < 6; i++) {
      expect(b.mano.siguiente(1, dedo([0, 0.25, 0], [1, 1, 1]))).toBe(true);
      vistas.add(b.mano.resultado!.encaje.candidatos[0]!.nombre);
    }
    expect(vistas.size).toBe(6);
  });
  it('una pieza sin conectores deja «Siguiente» a los puntos de siempre', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.mano.tomar('rueda');
    expect(b.mano.siguiente(1, dedo([0, 0, 0]))).toBe(false);
  });
  it('Girar 90° en la cuadrícula cambia el lado; cuatro veces la deja igual', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    const antes = b.apuntar('bateria', [0, 0.5, 0], [0.1, 1, 0.1]).candidata!.pieza;
    b.mano.girar(90);
    const g = b.mano.resultado!.candidata!.pieza;
    expect(Math.abs(g.rotacion[1])).toBe(90);
    for (let i = 0; i < 3; i++) b.mano.girar(90);
    expect(b.mano.resultado!.candidata!.pieza.rotacion).toEqual(antes.rotacion);
  });
  it('el eje X de «Más» la acuesta: cambia la cara que se apoya', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.apuntar('bloque', [0, 0.5, 0], [0.1, 1, 0.1]);
    b.mano.elegirEje('x');
    b.mano.girar(90);
    expect(b.mano.resultado!.candidata!.uniones[0]!.b.punto).toMatch(/^z[+-]$/);
  });
  it('las flechas mueven un botón; al acabarse la cara, no se mueve', () => {
    const b = new Banco(pz('b', 'bloque', [0, 0.25, 0]));
    b.apuntar('bloque', [0, 0.5, 0], [0, 1, 0]);
    expect(b.mano.mover([1, 0, 0])).toBe(true);
    expect(b.mano.resultado!.candidata!.pieza.posicion).toEqual([0.125, 0.75, 0]);
    b.mano.mover([1, 0, 0]);
    b.mano.mover([1, 0, 0]);
    expect(b.mano.mover([1, 0, 0])).toBe(false);
    expect(b.mano.resultado!.candidata!.pieza.posicion).toEqual([0.375, 0.75, 0]);
  });
  it('en un agujero, las flechas corren la varilla a lo largo o pasan al agujero de al lado', () => {
    const b = new Banco(pz('v', 'viga', [0, 1, 0]));
    b.apuntar('varilla', [0, 1, 0.05]);
    expect(b.mano.mover([0, 0, 1])).toBe(true);
    expect(b.mano.resultado!.candidata!.pieza.posicion).toEqual([0, 1, 0.125]);
    expect(b.mano.mover([1, 0, 0])).toBe(true);
    expect(b.mano.resultado!.candidata!.pieza.posicion).toEqual([0.2, 1, 0]);
  });
});

it('los nombres llevan su artículo', () => {
  expect(['Viga', 'Bloque', 'Batería', 'Hélice', 'Engranaje', 'Transmisión corta'].map((n) => conArticulo(n))).toEqual(['la Viga', 'el Bloque', 'la Batería', 'la Hélice', 'el Engranaje', 'la Transmisión corta']);
  expect(conArticulo('Motor', true)).toBe('del Motor');
});
