// F17 (BL-T17-KIT): las cinco piezas chicas en su medida más chica, la de fábrica y la más grande (D-149, D-153).
import { describe, expect, it } from 'vitest';
import { CATALOGO_BASE, PIEZAS_F17 } from '../../../src/catalogo';
import { esChica } from '../../../src/catalogo/chicas';
import { carasDePieza, conectoresDePieza, lugarDeBoton } from '../../../src/catalogo/conectores';
import { medidaPrincipal, validarCatalogo, type MedidasPieza } from '../../../src/contratos/catalogo';
import { idConectorBienFormado } from '../../../src/contratos/conectores';
import { agujerosLocales } from '../../../src/vehiculo/agujeros';
import { colliderEscalado, masaKg, medidasLocales, puntosEnVehiculo, volumenM3 } from '../../../src/vehiculo/geometria';
import { def, pz } from './ayudas';

const IDS = ['viga-chica', 'eje-chico', 'pasador', 'casquillo', 'engranaje-chico'];
interface Caso {
  id: string;
  cual: string;
  medidas: MedidasPieza | undefined;
}
const casos = IDS.flatMap((id): Caso[] => {
  const d = def(id)!;
  const m = medidaPrincipal(d);
  const con = (v: number): MedidasPieza => ({ [m!.id]: v });
  return m ? ([['mínima', con(m.min)], ['de fábrica', undefined], ['máxima', con(m.max)]] as const).map(([cual, medidas]) => ({ id, cual, medidas })) : [{ id, cual: 'única', medidas: undefined }];
});
const pieza = (id: string, medidas?: MedidasPieza) => pz('p', id, [0, 0, 0], [0, 0, 0], medidas ? { medidas } : {});

describe('las cinco piezas chicas', () => {
  it('están en el catálogo, son válidas y ninguna de antes es chica', () => {
    expect(PIEZAS_F17.map((d) => d.id).filter((id) => IDS.includes(id))).toEqual(IDS);
    expect(validarCatalogo({ version: 1, piezas: PIEZAS_F17 }).ok).toBe(true);
    for (const id of IDS) expect(esChica(def(id)!), id).toBe(true);
    for (const d of CATALOGO_BASE.piezas) expect(esChica(d), d.id).toBe(false);
  });

  it('dicen qué sube y qué baja, con su unidad, y como mucho tres cifras', () => {
    for (const id of IDS) {
      const d = def(id)!;
      expect(d.stats.length).toBeLessThanOrEqual(3);
      expect(d.stats.every((s) => s.unidad.length > 0)).toBe(true);
      expect(d.descripcion).toMatch(/kg|pesa/);
      if (medidaPrincipal(d)) expect(medidaPrincipal(d)!.queCambia).toMatch(/pesa más/);
    }
  });

  it.each(casos)('$id $cual: choque, puntos, agujeros, conectores, volumen y peso van juntos', ({ id, medidas }) => {
    const d = def(id)!;
    const p = pieza(id, medidas);
    const caja = medidasLocales(colliderEscalado(d, p));
    // Los puntos de unión están en la superficie de su caja.
    for (const q of puntosEnVehiculo(d, p)) {
      const eje = [q.normal.x, q.normal.y, q.normal.z].findIndex((x) => Math.abs(x) > 0.99);
      expect(Math.abs(q.posicion.getComponent(eje)), q.id).toBeCloseTo(caja[eje]! / 2, 6);
      for (const k of [0, 1, 2]) expect(Math.abs(q.posicion.getComponent(k))).toBeLessThanOrEqual(caja[k]! / 2 + 1e-9);
    }
    const agujeros = agujerosLocales(d, p);
    const conectores = conectoresDePieza(d, p);
    expect(conectores.filter((c) => c.clase === 'agujero')).toHaveLength(agujeros.length);
    for (const c of conectores) {
      expect(idConectorBienFormado(c.id)).toBe(true);
      for (const k of [0, 1, 2]) expect(Math.abs(c.posicion[k]!)).toBeLessThanOrEqual(caja[k]! / 2 + 1e-9);
      if (c.clase === 'agujero') expect(c).toMatchObject({ radioM: 0.01, largoM: 0.025 });
      if (c.clase === 'eje' || c.clase === 'pasador') expect(c.largoM).toBeCloseTo(caja[0], 9);
    }
    const v = volumenM3(d, p);
    const deCaja = caja[0] * caja[1] * caja[2];
    expect(v).toBeCloseTo(colliderEscalado(d, p).tipo === 'caja' ? deCaja : (deCaja * Math.PI) / 4, 9);
    // El peso es su volumen por la densidad de su material; el engranaje va medio hueco, y al casquillo se le quita el agujero.
    const lleno: Record<string, number> = { 'viga-chica': 2700, 'eje-chico': 7850, pasador: 7850, casquillo: 7850 * 0.75, 'engranaje-chico': 7850 / 2 };
    expect(Math.abs(masaKg(d, p) - v * lleno[id]!)).toBeLessThanOrEqual(5.1e-4);
  });

  it('la viga lleva un agujero cada 50 mm, a 25 mm de la punta', () => {
    for (const largo of [50, 100, 200, 400]) {
      const h = agujerosLocales(def('viga-chica')!, pieza('viga-chica', { largo }));
      expect(h).toHaveLength(largo / 50);
      expect(h[0]![0]).toBeCloseTo(-largo / 2000 + 0.025, 9);
    }
  });

  it('pesan lo calculado en papel en D-149 y D-153, con la diferencia a la vista', () => {
    // [pieza, medidas, papel en kg, lo que pesa]
    const papel: [string, MedidasPieza | undefined, number, number][] = [
      ['viga-chica', { largo: 400 }, 1.3, 1.35], // +3,8 %: el papel redondeó hacia abajo 400 × 50 × 25 mm de aluminio
      ['eje-chico', { largo: 400 }, 1.0, 0.986], // −1,4 %
      ['pasador', undefined, 0.12, 0.123], // +2,5 %
      ['engranaje-chico', { dientes: 8 }, 0.2, 0.193], // −3,5 %
      ['engranaje-chico', { dientes: 24 }, 1.7, 1.734], // +2,0 %
      ['engranaje-chico', { dientes: 40 }, 4.8, 4.817], // +0,4 %
    ];
    for (const [id, medidas, kg, real] of papel) {
      const m = masaKg(def(id)!, pieza(id, medidas));
      expect(m, id).toBeCloseTo(real, 3);
      expect(Math.abs(m / kg - 1), id).toBeLessThan(0.04);
    }
  });
});

describe('los botones cada 25 mm', () => {
  it('la viga los lleva en sus cantos y sus puntas, de 14 × 4 mm, y no en la cara de los agujeros', () => {
    const p = pieza('viga-chica', { largo: 100 });
    const caras = carasDePieza(def('viga-chica')!, p);
    expect(caras.map((c) => [c.punto, c.lugares.length])).toEqual([['x+', 2], ['x-', 2], ['y+', 4], ['y-', 4]]);
    const b = conectoresDePieza(def('viga-chica')!, p).filter((c) => c.clase === 'boton');
    expect(b).toHaveLength(12);
    for (const c of b) {
      expect(c.radioM).toBeCloseTo(0.007, 9);
      expect(c.largoM).toBeCloseTo(0.004, 9);
    }
  });

  it('las piezas de antes siguen cada 125 mm, con sus mismos ids', () => {
    const c = carasDePieza(def('bloque')!, pz('b', 'bloque', [0, 0, 0]));
    expect(c).toHaveLength(6);
    expect(c.every((x) => x.pasoM === 0.125 && x.lugares.length === 16)).toBe(true);
  });

  it('en el bloque de motor no hay ninguno sobre la boca del cilindro', () => {
    const p = pz('m', 'motor-bloque', [0, 0, 0]);
    const d = def('motor-bloque')!;
    const camisa = conectoresDePieza(d, p).find((c) => c.clase === 'camisa')!;
    const arriba = carasDePieza(d, p).filter((c) => c.normal[1] > 0.9);
    expect(arriba.length).toBeGreaterThan(0);
    for (const cara of arriba) {
      expect(cara.lugares.length).toBeLessThan(cara.cuantos[0] * cara.cuantos[1]);
      for (const i of cara.lugares) {
        const [x, , z] = lugarDeBoton(cara, i);
        expect(Math.hypot(x - camisa.posicion[0], z - camisa.posicion[2])).toBeGreaterThanOrEqual(camisa.radioM);
      }
    }
  });
});
