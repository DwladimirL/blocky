// F17 (D-152, por autoavance): «Completar» pone la biela y el pistón que falten, unidos y con medidas que giran. Si se quita `completar-motor.ts`, se quita esta prueba.
import { describe, expect, it } from 'vitest';
import type { CodigoFalta, FaltaMotor } from '../../../src/contratos/motor-chico';
import { erroresDeDiagnostico, TIPO_DE_PAPEL } from '../../../src/contratos/motor-chico';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { completarMotor, diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { def, junto, motorAMano, sin, UIDS, type MedidasMotor } from './ayudas';

const U = UIDS;
const faltaDe = (g: GrafoVehiculo, codigo: CodigoFalta): FaltaMotor => diagnosticarMotor(g, def)!.faltas.find((f) => f.codigo === codigo)!;
const sinUnion = (g: GrafoVehiculo, ...uids: string[]) => ({ ...g, uniones: g.uniones.filter((u) => !uids.includes(u.uid)) });
/** Congela todo: escribir en el grafo de entrada revienta. */
const congelar = <T>(x: T): T => {
  if (x && typeof x === 'object') Object.values(x).forEach(congelar);
  return Object.freeze(x);
};

function completa(g: GrafoVehiculo, codigo: 'sin-biela' | 'sin-piston') {
  const antes = JSON.stringify(g);
  const r = completarMotor(congelar(structuredClone(g)), def, faltaDe(g, codigo));
  expect(JSON.stringify(g)).toBe(antes);
  if (!r.ok) throw new Error(r.motivo);
  const d = diagnosticarMotor(r.grafo, def)!;
  expect(d.faltas.map((f) => f.codigo)).not.toContain('sin-biela');
  expect(d.faltas.map((f) => f.codigo)).not.toContain('sin-piston');
  expect(erroresDeDiagnostico(d, r.grafo)).toEqual([]);
  return { ...r, d };
}

describe('lo que completa', () => {
  const MEDIDAS: MedidasMotor[] = [{}, { angulo: 90 }, { angulo: 180 }, { angulo: 225 }, { carrera: 80, largo: 160, alto: 240, diametro: 70 }, { carrera: 120, largo: 220, alto: 330, diametro: 120, angulo: 45 }, { carrera: 40, largo: 80, alto: 125, diametro: 40 }];

  it.each(MEDIDAS.map((m) => [JSON.stringify(m), m] as const))('sin biela, sin pistón o sin los dos, con %s: queda listo', (_n, m) => {
    for (const [fuera, codigo, nombre] of [
      [[U.biela], 'sin-biela', 'Completar: biela'],
      [[U.piston], 'sin-piston', 'Completar: pistón'],
      [[U.biela, U.piston], 'sin-biela', 'Completar: biela y pistón'],
      [[U.biela, U.piston], 'sin-piston', 'Completar: biela y pistón'],
    ] as const) {
      const g = sin(motorAMano(m), ...fuera);
      const r = completa(g, codigo);
      expect(r.nombre).toBe(nombre);
      expect(r.piezas).toHaveLength(fuera.length);
      expect(r.d).toMatchObject({ listo: true, faltas: [] });
      expect(motoresArmados(r.grafo, def)).toHaveLength(1);
      // Una sola unión por eslabón, con sus conectores.
      const lazo = r.grafo.uniones.filter((u) => u.tipo !== 'fija');
      expect(lazo.map((u) => u.tipo).sort()).toEqual(['bisagra', 'bisagra', 'bisagra', 'corredera']);
      expect(new Set(r.grafo.uniones.map((u) => u.uid)).size).toBe(r.grafo.uniones.length);
    }
  });

  it('sin culata ni tanque pone lo suyo y deja esas faltas', () => {
    expect(completa(sin(motorAMano(), U.biela, U.culata, U.tanque), 'sin-biela').d.faltas.map((f) => f.codigo)).toEqual(['sin-culata', 'sin-tanque']);
  });

  it('con el pistón a otra altura, lo corre hasta donde llega la biela y sus topes siguen valiendo', () => {
    const g = sin(motorAMano(), U.biela);
    const alto = { ...g, piezas: g.piezas.map((p) => (p.uid === U.piston ? { ...p, posicion: [0, p.posicion[1] + 0.013, 0] as [number, number, number] } : p)) };
    const r = completa(alto, 'sin-biela');
    expect(r.d.listo).toBe(true);
    expect(r.grafo.piezas.find((p) => p.uid === U.piston)!.posicion[1]).not.toBe(alto.piezas.find((p) => p.uid === U.piston)!.posicion[1]);
  });

  it('en un motor de un conjunto, las piezas nuevas entran en él', () => {
    const g = sin(motorAMano(), U.biela, U.piston);
    const enConjunto = { ...g, conjuntos: [{ id: 'motor-1', nombre: 'Motor', posicion: [0, 0.58, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number] }], piezas: g.piezas.map((p) => (p.uid === U.bloque ? { ...p, conjunto: 'motor-1' } : p)) };
    const r = completa(enConjunto, 'sin-biela');
    for (const uid of r.piezas) expect(r.grafo.piezas.find((p) => p.uid === uid)!.conjunto).toBe('motor-1');
  });

  it('con dos motores a medias, completa el de la falta y no toca el otro', () => {
    const g = junto(sin(motorAMano(), U.biela), sin(motorAMano(), U.biela), 'z', [1, 0, 0]);
    const falta = diagnosticarMotor(g, def, { cerca: 'zm1' })!.faltas[0]!;
    const r = completarMotor(g, def, falta);
    if (!r.ok) throw new Error(r.motivo);
    expect(diagnosticarMotor(r.grafo, def, { cerca: 'zm1' })).toMatchObject({ listo: true, aMedias: 1 });
    expect(diagnosticarMotor(r.grafo, def, { cerca: 'm1' })!.faltas[0]!.codigo).toBe('sin-biela');
  });

  it('el grafo que da lo acepta el modelo en un solo paso, y deshacer vuelve al de antes', () => {
    const g = sin(motorAMano(), U.biela, U.piston);
    const m = new ModeloVehiculo(g);
    const antes = JSON.stringify(m.grafo);
    const r = completa(m.grafo, 'sin-biela');
    expect(m.aplicarConNombre(r.grafo, r.nombre)).toBe(true);
    expect(JSON.stringify(m.grafo)).toBe(JSON.stringify(r.grafo));
    m.deshacer();
    expect(JSON.stringify(m.grafo)).toBe(antes);
  });
});

describe('lo que no puede completar, y por qué', () => {
  const no = (g: GrafoVehiculo, codigo: CodigoFalta) => {
    const r = completarMotor(congelar(structuredClone(g)), def, faltaDe(g, codigo));
    if (r.ok) throw new Error('lo completó');
    const oferta = diagnosticarConCompletar(g, def)!.faltas.find((f) => f.codigo === codigo)!.completar;
    return { ...r, oferta };
  };
  it('algo en el paso: dice qué pieza estorba, y la guía lo dice sin que se toque', () => {
    const g = sin(motorAMano(), U.biela, U.piston);
    const estorbo = { ...g, piezas: [...g.piezas, { uid: 'x1', tipo: 'bloque', posicion: [0, 0.68, 0] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: false, parametros: { escala: [0.04, 0.04, 0.04] as [number, number, number], ahusado: 0, densidadKgM3: 700 } }] };
    const r = no(estorbo, 'sin-biela');
    expect(r.choca).toBe('x1');
    expect(r.oferta).toEqual({ puede: false, motivo: r.motivo, choca: 'x1' });
  });
  it('un bloque donde no cabe ninguna biela con esa carrera', () => {
    expect(no(sin(motorAMano({ carrera: 80, largo: 130, alto: 150 }), U.biela, U.piston), 'sin-biela')).toMatchObject({ choca: U.bloque, motivo: expect.stringContaining('ninguna biela') });
  });
  it('la biela puesta que no da la vuelta, el cigüeñal suelto y el pistón más ancho', () => {
    expect(no(sin(motorAMano({ carrera: 80, largo: 100, alto: 230 }), U.piston), 'sin-piston').choca).toBe(U.biela);
    expect(no(sinUnion(sin(motorAMano(), U.biela), 'u2'), 'sin-biela').motivo).toContain('une antes el cigüeñal');
    expect(no(sin(motorAMano({ diametroPiston: 60 }), U.biela), 'sin-biela').choca).toBe(U.piston);
  });
  it('lo demás no se completa solo: ni la culata, ni el tanque, ni un motor sin cigüeñal', () => {
    for (const g of [sin(motorAMano(), U.culata), sin(motorAMano(), U.tanque), sin(motorAMano(), U.ciguenal, U.biela)]) {
      const d = diagnosticarConCompletar(g, def)!;
      for (const f of d.faltas) {
        expect(f, f.codigo).not.toHaveProperty('completar');
        expect(completarMotor(g, def, f).ok).toBe(false);
      }
    }
  });
  it('la oferta de la guía dice lo que pondría', () => {
    const d = diagnosticarConCompletar(sin(motorAMano(), U.biela, U.piston), def)!;
    expect(d.faltas.map((f) => f.completar)).toEqual([{ puede: true, piezas: ['biela', 'piston'] }, { puede: true, piezas: ['biela', 'piston'] }]);
    expect(def(TIPO_DE_PAPEL.biela)).toBeDefined();
  });
});
