// BL-MEC · parte 2 (D-40): engranajes, correa y cremallera acoplan giros por relación, sin dientes que choquen. El reloj de 4 ejes no se desfasa en 10 minutos.
import { beforeAll, describe, expect, it } from 'vitest';
import { BANCO } from '../../../src/mundo/escenarios';
import { unir } from '../../../src/editor/unir';
import { relacionAcople } from '../../../src/vehiculo/acoples';
import { def, iniciarRapier, Mesa, suelo } from '../actuadores/ayudas';
import { reloj } from './engranajes-ayudas';

const PASOS_POR_S = 60;

describe('relación de un acople (puro)', () => {
  it('8 con 24 engranados: la segunda gira 3 veces más lento y al revés', () => {
    const g = reloj({ ejes: 2 });
    const r = relacionAcople(g, def, 'g1', 'g2', 'engranaje');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.relacion).toBeCloseTo(-1 / 3, 6);
    expect(r.texto).toContain('3 veces más lento');
    expect(r.texto).toContain('al revés');
  });

  it('con correa giran en el mismo sentido; sin tocarse no engranan y lo dice con la distancia', () => {
    const g = reloj({ ejes: 2 });
    const c = relacionAcople(g, def, 'g1', 'g2', 'correa');
    expect(c.ok && c.relacion).toBeCloseTo(1 / 3, 6);
    g.piezas.find((p) => p.uid === 'g2')!.posicion[0] += 0.2;
    const lejos = relacionAcople(g, def, 'g1', 'g2', 'engranaje');
    expect(lejos.ok).toBe(false);
    if (!lejos.ok) expect(lejos.motivo).toMatch(/no se tocan.*0,6 m.*0,4 m/);
  });

  it('una bisagra, un bloque o dos cremalleras no se acoplan; «Unir» lo explica', () => {
    const g = reloj({ ejes: 2 });
    const r = unir(g, def, 'g1', 'v1', { tipo: 'engranaje' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain('no es un engranaje');
  });

  it('una cremallera debajo de un engranaje de 16: avanza 2π·0,2 m por vuelta', () => {
    const g = reloj({ ejes: 2 });
    g.piezas.push({ uid: 'k9', tipo: 'engranaje-16', posicion: [0.5, 1.1, 0.35], rotacion: [0, 0, 0], enGrilla: false });
    g.piezas.push({ uid: 'r9', tipo: 'cremallera', posicion: [0.5, 1.1 - 0.2 - 0.05, 0.35], rotacion: [0, 0, 0], enGrilla: false });
    const r = relacionAcople(g, def, 'k9', 'r9', 'engranaje');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Math.abs(r.relacion)).toBeCloseTo(0.2, 6);
    expect(r.clase).toBe('cremallera');
  });
});

describe('engranajes en el banco (física)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('8 → 24: el segundo eje gira a un tercio y al revés', () => {
    const m = new Mesa(reloj({ ejes: 2, rpm: 15 }), BANCO);
    m.correr(30);
    m.correr(4 * PASOS_POR_S, { m1: 0 });
    const [e] = m.sim.estadosAcoples();
    expect(e).toBeDefined();
    const vueltasA = e!.posA / (2 * Math.PI);
    const vueltasB = e!.posB / (2 * Math.PI);
    console.log(`[BL-MEC2] 8→24: eje 1 ${vueltasA.toFixed(3)} vueltas, eje 2 ${vueltasB.toFixed(3)} (relación medida ${(vueltasB / vueltasA).toFixed(4)}, teórica −0,3333)`);
    expect(Math.abs(vueltasA)).toBeGreaterThan(0.8);
    expect(vueltasB / vueltasA).toBeCloseTo(-1 / 3, 2);
    m.liberar();
  });

  it('reloj de 4 ejes durante 10 minutos simulados: el último eje no se desfasa (deriva < 1°)', () => {
    const m = new Mesa(reloj({ ejes: 4, rpm: 15 }), BANCO);
    m.correr(30);
    let errorMaxRad = 0;
    const t0 = performance.now();
    m.correr(10 * 60 * PASOS_POR_S, { m1: 0 }, 0, () => {
      for (const e of m.sim.estadosAcoples()) errorMaxRad = Math.max(errorMaxRad, Math.abs(e.error));
    });
    const ms = performance.now() - t0;
    const es = m.sim.estadosAcoples();
    const eje1 = es[0]!.posA;
    const eje4 = es[2]!.posB;
    const teorico = eje1 * (-1 / 3) ** 3;
    const derivaGrados = ((eje4 - teorico) * 180) / Math.PI;
    console.log(
      `[BL-MEC2] reloj 4 ejes, 10 min: eje 1 ${(eje1 / (2 * Math.PI)).toFixed(2)} vueltas, eje 4 ${(eje4 / (2 * Math.PI)).toFixed(3)} (teórico ${(teorico / (2 * Math.PI)).toFixed(3)}), deriva ${derivaGrados.toFixed(3)}°, desfase máx por par ${((errorMaxRad * 180) / Math.PI).toFixed(3)}°, ${(ms / 36000).toFixed(3)} ms/paso`,
    );
    expect(Math.abs(eje1 / (2 * Math.PI))).toBeGreaterThan(100);
    expect(Math.abs(derivaGrados)).toBeLessThan(1);
    m.liberar();
  }, 120_000);

  it('el par pasa: con un brazo pesado en el último eje, el motor necesita más esfuerzo que sin carga', () => {
    const esfuerzo = (carga: boolean) => {
      const m = new Mesa(reloj({ ejes: 2, carga }), BANCO);
      m.correr(30);
      let max = 0;
      m.correr(4 * PASOS_POR_S, { m1: 0 }, 0, () => (max = Math.max(max, Math.abs(m.actuador('m1').esfuerzo))));
      m.liberar();
      return max;
    };
    const sin = esfuerzo(false);
    const con = esfuerzo(true);
    console.log(`[BL-MEC2] esfuerzo del motor: sin carga ${sin.toFixed(1)} N·m, con brazo ${con.toFixed(1)} N·m`);
    expect(con).toBeGreaterThan(sin * 1.5);
  });

  it('piñón y cremallera: el giro se vuelve avance (2π·r por vuelta) y la corredera la frena en su tope', () => {
    let g = reloj({ ejes: 1 });
    g.piezas = g.piezas.map((p) => (p.uid === 'g1' ? { ...p, tipo: 'engranaje-16' } : p));
    g.piezas.push({ uid: 'r1', tipo: 'cremallera', posicion: [-0.7, 1.1 - 0.2 - 0.05, 0.35], rotacion: [0, 0, 0], enGrilla: false });
    g.uniones.push({ uid: 'ur', tipo: 'corredera', a: { pieza: 'v1', punto: 'z+' }, b: { pieza: 'r1', punto: 'z-' }, ancla: [-0.7, 0.85, 0.35], eje: [1, 0, 0], recorrido: [-1, 1] });
    const r = unir(g, def, 'g1', 'r1', { tipo: 'engranaje' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    g = r.grafo;
    const m = new Mesa(g, BANCO);
    m.correr(30);
    const x0 = m.cuerpoDe('r1').posicion[0]! - m.cuerpoDe('v1').posicion[0]!;
    m.correr(2 * PASOS_POR_S, { m1: 0 });
    const [e] = m.sim.estadosAcoples();
    const x1 = m.cuerpoDe('r1').posicion[0]! - m.cuerpoDe('v1').posicion[0]!;
    const esperado = e!.posA * 0.2;
    console.log(`[BL-MEC2] cremallera: piñón ${(e!.posA / (2 * Math.PI)).toFixed(3)} vueltas, avance ${(x1 - x0).toFixed(4)} m (teórico ${Math.abs(esperado).toFixed(4)} m)`);
    expect(Math.abs(x1 - x0)).toBeCloseTo(Math.abs(esperado), 2);
    expect(Math.abs(x1 - x0)).toBeGreaterThan(0.5);
    m.liberar();
  });

  it('correa: las dos poleas giran en el mismo sentido, a cualquier distancia', () => {
    let g = reloj({ ejes: 2 });
    g.uniones = g.uniones.filter((u) => u.tipo !== 'engranaje');
    g.piezas.find((p) => p.uid === 'g2')!.posicion[0] = 0.5;
    g.uniones.find((u) => u.uid === 'ue1')!.ancla = [0.5, 1.1, 0.35];
    const r = unir(g, def, 'g1', 'g2', { tipo: 'correa' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    g = r.grafo;
    const m = new Mesa(g, BANCO);
    m.correr(30);
    m.correr(2 * PASOS_POR_S, { m1: 0 });
    const [e] = m.sim.estadosAcoples();
    expect(e!.posB / e!.posA).toBeCloseTo(1 / 3, 2);
    m.liberar();
  });

  it('fuera del banco el tren queda rígido (D-47) y el grafo no cambia (D-11)', () => {
    const g = reloj({ ejes: 2 });
    const antes = JSON.stringify(g);
    const m = new Mesa(g, suelo());
    m.correr(60, { m1: 0 });
    expect(m.sim.estadosAcoples()).toEqual([]);
    expect(JSON.stringify(g)).toBe(antes);
    m.liberar();
  });
});

describe('poner un engranaje en un agujero', () => {
  it('cada agujero de la viga es un punto de unión en sus dos caras (sin repetir el del centro)', async () => {
    const { puntosEnVehiculo } = await import('../../../src/vehiculo/geometria');
    const viga = { uid: 'v', tipo: 'viga', posicion: [0, 0, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true };
    const ids = puntosEnVehiculo(def('viga')!, viga).map((p) => p.id);
    // 5 agujeros × 2 caras, menos el del centro (ya es z+ / z−), más las 6 caras.
    expect(ids.filter((i) => i.startsWith('agujero-'))).toHaveLength(8);
    expect(ids).toContain('agujero-0+');
    expect(ids).not.toContain('agujero-2+');
  });

  it('un engranaje puesto en un agujero queda en bisagra con su giro en el agujero; en una cara sin agujero, fijo', async () => {
    const { candidataEnPunto } = await import('../../../src/editor/candidata');
    const { puntosEnVehiculo } = await import('../../../src/vehiculo/geometria');
    const g = reloj({ ejes: 1 });
    const pts = puntosEnVehiculo(def('viga')!, g.piezas.find((p) => p.uid === 'v1')!);
    const hueco = pts.find((p) => p.id === 'agujero-6+')!;
    const c = candidataEnPunto(g, def, 'engranaje-24', hueco)!;
    expect(c.uniones[0]!.tipo).toBe('bisagra');
    expect(c.uniones[0]!.ancla).toEqual([0.3, 1.1, 0]);
    expect(c.uniones[0]!.eje).toEqual([0, 0, 1]);
    const arriba = pts.find((p) => p.id === 'y+')!;
    expect(candidataEnPunto(g, def, 'engranaje-24', arriba)!.uniones[0]!.tipo).toBe('fija');
  });
});

describe('el mismo reloj armado del otro lado de la viga', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });
  it('gira igual (los signos salen de cómo está armado)', () => {
    const m = new Mesa(reloj({ ejes: 4, lado: -1 }), BANCO);
    m.correr(30);
    m.correr(4 * PASOS_POR_S, { m1: 0 });
    const es = m.sim.estadosAcoples();
    expect(es).toHaveLength(3);
    expect(Math.abs(es[0]!.posA / (2 * Math.PI))).toBeGreaterThan(0.9);
    expect(es[2]!.posB / es[0]!.posA).toBeCloseTo(-1 / 27, 3);
    m.liberar();
  });
});

describe('«Unir» avisa si un engranaje todavía no gira', () => {
  it('pegado a otro que gira en la viga no avisa; suelto en el aire, sí', () => {
    const g = reloj({ ejes: 4 });
    const ok = unir(g, def, 'h3', 'g4', { tipo: 'engranaje' });
    expect(ok.ok && ok.notas.some((n) => n.includes('todavía no'))).toBe(false);
    g.uniones = g.uniones.filter((u) => u.uid !== 'ue3');
    const sinEje = unir(g, def, 'h3', 'g4', { tipo: 'engranaje' });
    expect(sinEje.ok && sinEje.notas.some((n) => n.includes('Engranaje de 24 todavía no gira'))).toBe(true);
  });
});
