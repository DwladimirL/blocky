// BL-MEC · parte 3: el taller reconoce lo que se armó y da sus cifras antes de probarlo (carrera, λ, rpm de cada eje, carrera de la leva) y sus avisos.
import { describe, expect, it } from 'vitest';
import { unir } from '../../../src/editor/unir';
import { cifrasBielaManivela, reconocerMecanismos } from '../../../src/vehiculo/reconocer-mecanismos';
import { def } from '../actuadores/ayudas';
import { bielaManivela } from './ayudas';
import { reloj } from './engranajes-ayudas';
import { levaConSeguidor } from './leva.test';

const cifra = (m: ReturnType<typeof reconocerMecanismos>[number], nombre: string) => m.cifras.find((c) => c.nombre.startsWith(nombre))!;

describe('reconocer una biela-manivela', () => {
  it('da carrera 2·r, la manivela, la biela y λ; con un recorrido que alcanza, sin avisos', () => {
    const [m, ...resto] = reconocerMecanismos(bielaManivela({ radioM: 0.2, largoBielaM: 0.7 }), def);
    expect(resto).toHaveLength(0);
    expect(m!.tipo).toBe('biela-manivela');
    expect(cifra(m!, 'Carrera').valor).toBe('0,4');
    expect(cifra(m!, 'Manivela').valor).toBe('0,2');
    expect(cifra(m!, 'Biela').valor).toBe('0,7');
    expect(cifra(m!, 'λ').valor).toBe('0,29');
    expect(m!.cifras.every((c) => c.unidad && c.queLaMueve)).toBe(true);
    expect(m!.avisos).toEqual([]);
  });

  it('avisa si el tope de la corredera corta la carrera, con lo que necesita y lo que tiene', () => {
    const [m] = reconocerMecanismos(bielaManivela({ radioM: 0.2, largoBielaM: 0.7, recorrido: [-0.2, 0.05] }), def);
    expect(m!.avisos.join(' ')).toMatch(/El tope corta la carrera: el pistón necesita deslizar de -0,4 a 0 m y su corredera deja de -0,2 a 0,05 m/);
  });

  it('avisa del lazo imposible cuando la biela es más corta que la manivela más el desfase', () => {
    expect(cifrasBielaManivela(0.2, 0.15, 0).daLaVuelta).toBe(false);
    expect(cifrasBielaManivela(0.2, 0.7, 0).carreraM).toBeCloseTo(0.4, 6);
    // Con desfase, la carrera crece: √((L+r)² − e²) − √((L−r)² − e²).
    const conDesfase = cifrasBielaManivela(0.2, 0.7, 0.1).carreraM;
    expect(conDesfase).toBeCloseTo(Math.sqrt(0.9 ** 2 - 0.01) - Math.sqrt(0.5 ** 2 - 0.01), 4);
    // Armado: el pasador a 0,5 m del eje y la biela de 0,3 m (dibujada recta hacia arriba).
    let g = bielaManivela({ radioM: 0.2, largoBielaM: 0.7 });
    const pasador = g.uniones.find((u) => u.a.pieza === 'c1' && u.b.pieza === 'd1')!;
    const r = unir(g, def, 'c1', 'd1', { tipo: 'bisagra', ancla: [1, pasador.ancla![1] + 0.45, 0], eje: 'x' });
    if (!r.ok) throw new Error(r.motivo);
    g = r.grafo;
    const [m] = reconocerMecanismos(g, def);
    expect(m!.avisos.join(' ')).toContain('Lazo imposible');
    expect(cifra(m!, 'Carrera').valor).toBe('—');
  });
});

describe('reconocer trenes y levas', () => {
  it('reloj de 4 ejes a 15 rpm: el último eje va a 15 ÷ 27 = 0,556 rpm', () => {
    const ms = reconocerMecanismos(reloj({ ejes: 4, rpm: 15 }), def);
    const tren = ms.find((m) => m.tipo === 'tren')!;
    expect(tren.cifras).toHaveLength(4);
    expect(tren.cifras.map((c) => c.valor)).toEqual(['15', '5', '1,7', '0,556']);
  });

  it('leva: carrera del seguidor 2·e', () => {
    const [m] = reconocerMecanismos(levaConSeguidor(), def);
    expect(m!.tipo).toBe('leva');
    expect(cifra(m!, 'Carrera').valor).toBe('0,16');
  });
});
