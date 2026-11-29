// El tren motriz dentro de la física de paso fijo (Rapier): el camión de referencia con uno y con dos motores, el combustible por paso,
// el motor que se ahoga y la rueda que patina. Todo con la simulación real y las acciones abstractas.
import { beforeAll, describe, expect, it } from 'vitest';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import type { EscenarioMundo } from '../../../src/contratos/mundo';
import { parMaxEjeNm } from '../../../src/catalogo/transmision';
import { Banco, ESCENARIO_PLANO, iniciarRapier, pasosHasta } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

describe('varios motores en la física: el camión de dos motores acelera más que el de uno', () => {
  it('de 0 a 30 km/h tarda menos con dos motores (medido), y no es solo un poco menos', () => {
    const uno = new Banco(camionDeReferencia({ motores: 1 }));
    const dos = new Banco(camionDeReferencia({ motores: 2 }));
    const tUno = pasosHasta(uno, 30) / 60;
    const tDos = pasosHasta(dos, 30) / 60;
    // eslint-disable-next-line no-console
    console.log(`0 a 30 km/h: 1 motor ${tUno.toFixed(2)} s, 2 motores ${tDos.toFixed(2)} s`);
    expect(Number.isFinite(tUno) && Number.isFinite(tDos)).toBe(true);
    expect(tDos).toBeLessThan(tUno);
    expect(tDos).toBeLessThan(tUno * 0.65);
    // Sin ahogarse ni patinar: con aluminio el eje aguanta y el agarre alcanza.
    expect(dos.ultimo.telemetria.limites).toBeUndefined();
    uno.liberar();
    dos.liberar();
  });
});

describe('tren motriz mixto en la física: el par llega a las ruedas que el camino alcanza', () => {
  it('con la caja y el eje trasero, las ruedas traseras traccionan y las delanteras (sin camino) no', () => {
    const b = new Banco(camionDeReferencia());
    b.correr(60, {});
    b.correr(30, { acelerar: 1 });
    const trac = (uid: string) => b.ultimo.ruedas.find((r) => r.pieza === uid)!.traccionN;
    expect(trac('r1')).toBeGreaterThan(500);
    expect(trac('r2')).toBeGreaterThan(500);
    expect(Math.abs(trac('f1'))).toBeLessThan(5);
    expect(Math.abs(trac('f2'))).toBeLessThan(5);
    // La tracción de las dos motrices es del mismo orden (un eje rígido): ninguna lleva el doble que la otra.
    expect(trac('r1') / trac('r2')).toBeGreaterThan(0.6);
    expect(trac('r1') / trac('r2')).toBeLessThan(1.7);
    b.liberar();
  });

  it('el camión avanza recto y de reversa con el acelerador hacia atrás', () => {
    const b = new Banco(camionDeReferencia());
    b.correr(60, {});
    b.correr(180, { acelerar: 1 });
    expect(b.velAdelante).toBeGreaterThan(2);
    expect(Math.abs(b.posicion.x)).toBeLessThan(0.5);
    b.liberar();
    const r = new Banco(camionDeReferencia());
    r.correr(60, {});
    r.correr(180, { acelerar: -1 });
    expect(r.velAdelante).toBeLessThan(-1);
    r.liberar();
  });
});

describe('combustible por paso (D-32)', () => {
  it('el motor gasta combustible al acelerar, y gasta menos al ralentí', () => {
    const b = new Banco(camionDeReferencia());
    const l0 = b.litrosTotal;
    b.correr(60, {});
    const ralenti = l0 - b.litrosTotal;
    const l1 = b.litrosTotal;
    b.correr(60, { acelerar: 1 });
    const aFondo = l1 - b.litrosTotal;
    expect(ralenti).toBeGreaterThan(0);
    expect(aFondo).toBeGreaterThan(ralenti * 3);
    b.liberar();
  });

  it('sin combustible el motor se detiene: no hay tracción y la telemetría lo dice', () => {
    const g = camionDeReferencia();
    const b = new Banco(g, ESCENARIO_PLANO, undefined, { litros: { tanque: 0 } });
    b.correr(60, {});
    b.correr(120, { acelerar: 1 });
    expect(b.ultimo.telemetria.sinCombustible).toEqual(['motor-a', 'motor-b']);
    expect(b.rapidez * 3.6).toBeLessThan(1);
    expect(b.ultimo.ruedas.find((r) => r.pieza === 'r1')!.traccionN).toBeCloseTo(0, 3);
    // Con combustible el mismo camión sí se mueve y la telemetría no reporta motores parados.
    const c = new Banco(g);
    c.correr(60, {});
    c.correr(120, { acelerar: 1 });
    expect(c.ultimo.telemetria.sinCombustible).toEqual([]);
    expect(c.rapidez * 3.6).toBeGreaterThan(3);
    b.liberar();
    c.liberar();
  });

  it('se acaba a mitad de camino: el camión avanza con combustible y se frena solo al quedarse en 0', () => {
    const b = new Banco(camionDeReferencia({ motores: 1 }), ESCENARIO_PLANO, undefined, { litros: { tanque: 0.05 } });
    b.correr(60, {});
    let seDetuvo = -1;
    b.correr(60 * 30, { acelerar: 1 }, (r, i) => {
      if (seDetuvo < 0 && (r.telemetria.sinCombustible?.length ?? 0) > 0) seDetuvo = i;
    });
    expect(seDetuvo).toBeGreaterThan(30);
    expect(b.litrosTotal).toBeCloseTo(0, 6);
    b.liberar();
  });
});

describe('capacidad en la física: el motor se ahoga sin romper nada (D-17)', () => {
  it('con ejes de madera (≈ 580 N·m) la caja pide 1 060 N·m y el motor se ahoga: baja, avisa una vez y el camión sigue siendo un solo cuerpo', () => {
    const madera = new Banco(camionDeReferencia({ materialEje: 'madera' }));
    const aluminio = new Banco(camionDeReferencia());
    const tMadera = pasosHasta(madera, 30) / 60;
    const tAluminio = pasosHasta(aluminio, 30) / 60;
    const lim = madera.ultimo.telemetria.limites ?? [];
    const ahogados = lim.filter((l) => l.tipo === 'motor-ahogado');
    expect(ahogados.map((l) => l.uid)).toEqual(['eje-tras']);
    expect(ahogados[0]!.capacidadNm).toBeCloseTo(parMaxEjeNm('madera'), 3);
    expect(ahogados[0]!.pedidoNm).toBeGreaterThan(ahogados[0]!.capacidadNm * 1.5);
    // Más lento que con el eje de aluminio, pero sin parar: limita, no rompe.
    expect(tMadera).toBeGreaterThan(tAluminio * 1.4);
    expect(Number.isFinite(tMadera)).toBe(true);
    expect(madera.ultimo.estado.cuerpos.find((c) => c.piezas.includes('eje-tras'))!.piezas).toEqual(expect.arrayContaining(['eje-tras', 'caja', 'motor-a', 'motor-b']));
    // El aviso sale una sola vez, cuando el límite empieza (no en cada paso).
    expect(madera.avisos.filter((a) => a === 'motor-ahogado')).toHaveLength(1);
    expect(aluminio.avisos).not.toContain('motor-ahogado');
    madera.liberar();
    aluminio.liberar();
  });

  it('con un solo motor el eje de madera aguanta (531 N·m < 580): no se ahoga', () => {
    const b = new Banco(camionDeReferencia({ motores: 1, materialEje: 'madera' }));
    pasosHasta(b, 30);
    expect(b.avisos).not.toContain('motor-ahogado');
    expect(b.ultimo.telemetria.limites).toBeUndefined();
    b.liberar();
  });
});

describe('capacidad en la física: la rueda patina cuando el agarre no alcanza (μ × carga)', () => {
  const HIELO: EscenarioMundo = { ...ESCENARIO_PLANO, id: 'hielo', geometria: [{ id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [6000, 1, 6000], rotacion: [0, 0, 0], friccion: 0.12 }] };

  it('en suelo resbaloso las ruedas motrices patinan: la telemetría da lo que pide el motor y lo que aguanta el agarre', () => {
    const b = new Banco(camionDeReferencia(), HIELO);
    b.correr(60, {});
    let visto: NonNullable<typeof b.ultimo.telemetria.limites> = [];
    b.correr(90, { acelerar: 1 }, (r) => {
      if ((r.telemetria.limites?.length ?? 0) > 0 && visto.length === 0) visto = r.telemetria.limites!;
    });
    const patinando = visto.filter((l) => l.tipo === 'rueda-patina');
    expect(patinando.map((l) => l.uid).sort()).toEqual(['r1', 'r2']);
    for (const l of patinando) {
      expect(l.pedidoNm).toBeGreaterThan(l.capacidadNm * 1.5);
      // μ × carga × radio: 0,12 × 1,1 × ~(carga de una rueda trasera ≈ 4 a 8 kN) × 0,35 m
      expect(l.capacidadNm).toBeGreaterThan(50);
      expect(l.capacidadNm).toBeLessThan(900);
    }
    expect(b.avisos).toContain('rueda-patina');
    b.liberar();
  });

  it('en suelo firme, sin freno, no patina', () => {
    const b = new Banco(camionDeReferencia());
    pasosHasta(b, 30);
    expect(b.avisos).not.toContain('rueda-patina');
    b.liberar();
  });
});
