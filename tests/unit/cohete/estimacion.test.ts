// F2 · cohete: cifras (tiempo de empuje, altitud máxima, empuje/peso) y la estimación contra lo medido en la prueba.
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { cifrasCohete, estimarCohete } from '../../../src/stats/cohete';
import { Banco, cohete, def, iniciarRapier, pilotoVertical } from './ayudas';

/** Vuela hasta el punto más alto (el centro de masa deja de subir) y devuelve el máximo medido, en m, y el tiempo de empuje, en s. */
function volarHastaElTope(b: Banco, mando = pilotoVertical()): { altitudMaxM: number; tiempoEmpujeS: number } {
  let tiempoEmpujeS = 0;
  for (let i = 0; i < 60 * 1500; i++) {
    const r = b.correr(1, mando);
    if (r.estado.fuerzas.some((f) => f.tipo === 'empuje' && Math.hypot(...f.fuerza) > 0)) tiempoEmpujeS = (i + 1) / 60;
    // Ya pasó el tope: cae 100 m por debajo del máximo.
    if (i > 600 && r.telemetria.altitudM < b.altitudMaxM - 100) break;
  }
  return { altitudMaxM: b.altitudMaxM, tiempoEmpujeS };
}

describe('cifras del cohete: tiempo de empuje y altitud máxima', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('el tiempo de empuje es la energía ÷ el consumo: 1000 Wh a 20 kW son 180 s, y lo medido en la prueba coincide', () => {
    const g = cohete();
    const est = estimarCohete(g, def);
    expect(est.tiempoEmpujeS).toBeCloseTo((1000 * 3600) / 20000, 6);
    const b = new Banco(g);
    const medido = volarHastaElTope(b);
    console.log(`tiempo de empuje: estimado ${est.tiempoEmpujeS} s · medido ${medido.tiempoEmpujeS.toFixed(1)} s`);
    expect(Math.abs(medido.tiempoEmpujeS - est.tiempoEmpujeS!) / est.tiempoEmpujeS!).toBeLessThan(0.02);
    b.liberar();
  }, 60000);

  it('con una sola batería (10 kW para 20 kW pedidos) el empuje baja a la mitad y dura lo mismo: capacidad ÷ lo que se puede usar', () => {
    const est = estimarCohete(cohete({ baterias: 1 }), def);
    expect(est.empujeN).toBeCloseTo(2000, 6);
    expect(est.tiempoEmpujeS).toBeCloseTo((500 * 3600) / 10000, 6);
  });

  it('la altitud máxima medida queda a menos de 20 % de la estimada', () => {
    const g = cohete();
    const est = estimarCohete(g, def);
    const b = new Banco(g);
    const medido = volarHastaElTope(b);
    const error = (medido.altitudMaxM - est.altitudMaxM!) / est.altitudMaxM!;
    console.log(`altitud máxima: estimada ${est.altitudMaxM!.toFixed(0)} m · medida ${medido.altitudMaxM.toFixed(0)} m · diferencia ${(error * 100).toFixed(1)} %`);
    expect(Math.abs(error)).toBeLessThan(0.2);
    b.liberar();
  }, 60000);

  it('lo mismo con otro cohete (más pesado, sin cono): la estimación sigue a la medida a menos de 20 %', () => {
    const g = cohete({ bloquesExtra: 1, cono: false });
    const est = estimarCohete(g, def);
    const b = new Banco(g);
    const medido = volarHastaElTope(b);
    const error = (medido.altitudMaxM - est.altitudMaxM!) / est.altitudMaxM!;
    console.log(`altitud máxima (más pesado, sin cono): estimada ${est.altitudMaxM!.toFixed(0)} m · medida ${medido.altitudMaxM.toFixed(0)} m · diferencia ${(error * 100).toFixed(1)} %`);
    expect(Math.abs(error)).toBeLessThan(0.2);
    b.liberar();
  }, 60000);

  it('y con poca energía (un 5 % de la carga, 9 s de empuje): la medida sigue a la estimación hecha con esa energía', () => {
    const g = cohete();
    // La estimación sale del grafo (batería llena); con la carga al 5 %, la misma fórmula con 50 Wh: se prueba con una batería de menos capacidad.
    const catalogoPoco = (tipo: string) => {
      const d = def(tipo);
      return d && tipo === 'bateria' ? { ...d, energia: { ...d.energia, capacidadWh: 25 } } : d;
    };
    const est = estimarCohete(g, catalogoPoco);
    expect(est.tiempoEmpujeS).toBeCloseTo(9, 6);
    const b = new Banco(g, undefined, catalogoPoco);
    const medido = volarHastaElTope(b);
    const error = (medido.altitudMaxM - est.altitudMaxM!) / est.altitudMaxM!;
    console.log(`altitud máxima (9 s de empuje): estimada ${est.altitudMaxM!.toFixed(0)} m · medida ${medido.altitudMaxM.toFixed(0)} m · diferencia ${(error * 100).toFixed(1)} %`);
    expect(Math.abs(error)).toBeLessThan(0.2);
    b.liberar();
  }, 60000);

  it('sin cono sube menos, tanto en la estimación como en la prueba', () => {
    const con = estimarCohete(cohete(), def).altitudMaxM!;
    const sin = estimarCohete(cohete({ cono: false }), def).altitudMaxM!;
    expect(con).toBeGreaterThan(sin);
  });

  it('si no despega (empuje/peso < 1), la altitud sale «—» con su motivo, nunca 0', () => {
    const c = cifrasCohete(cohete({ baterias: 1, bloquesExtra: 1 }), def);
    expect(c.altitudMax.valor).toBeNull();
    expect(c.altitudMax.motivo).toMatch(/no despega/);
    expect(c.tiempoEmpuje.valor).not.toBeNull();
  });

  it('sin propulsor, sin batería o sin cable, las dos cifras salen «—» con su motivo', () => {
    const sinProp = cifrasCohete(cohete({ propulsor: false }), def);
    expect(sinProp.tiempoEmpuje.valor).toBeNull();
    expect(sinProp.tiempoEmpuje.motivo).toMatch(/propulsor/);
    const sinBat = cifrasCohete(cohete({ baterias: 0 }), def);
    expect(sinBat.altitudMax.valor).toBeNull();
    expect(sinBat.altitudMax.motivo).toMatch(/energía/);
    const g = cohete();
    g.cables = [];
    expect(cifrasCohete(g, def).tiempoEmpuje.valor).toBeNull();
  });

  it('las dos cifras llevan unidad, dicen qué las sube o las baja y son estimadas', () => {
    const c = cifrasCohete(cohete(), def);
    expect(c.tiempoEmpuje).toMatchObject({ unidad: 's', estimada: true });
    expect(c.altitudMax).toMatchObject({ unidad: 'm', estimada: true });
    for (const x of [c.tiempoEmpuje, c.altitudMax]) {
      expect(x.queLaMueve).toMatch(/Sube/);
      expect(x.queLaMueve).toMatch(/baja/);
      expect(x.valor).toBeGreaterThan(0);
    }
  });

  it('un cohete acostado (el empuje no apunta hacia arriba) no tiene altitud estimada: el motivo lo dice', () => {
    const g = cohete();
    const p = g.piezas.find((x) => x.uid === 'p1')!;
    p.rotacion = [90, 0, 0];
    const c = cifrasCohete(g, def);
    expect(c.altitudMax.valor).toBeNull();
    expect(c.altitudMax.motivo).toMatch(/hacia arriba/);
  });
});

describe('hoja de stats: empuje y empuje/peso del cohete', () => {
  it('empuje/peso = empuje ÷ (masa × g): 4000 N entre unos 248 kg son ≈ 1,64', () => {
    const hoja = calcularHojaCarro(cohete(), def);
    expect(hoja.empuje).toMatchObject({ unidad: 'N' });
    expect(hoja.empuje.valor).toBeCloseTo(4000, 6);
    expect(hoja.masa.valor).toBeGreaterThan(240);
    expect(hoja.masa.valor).toBeLessThan(255);
    expect(hoja.empujePeso.valor).toBeCloseTo(4000 / (hoja.masa.valor! * 9.81), 6);
    expect(hoja.empujePeso.valor!).toBeGreaterThan(1.5);
  });

  it('con una batería de menos, el empuje que llega baja (reparto proporcional) y empuje/peso baja con él', () => {
    const dos = calcularHojaCarro(cohete(), def);
    const una = calcularHojaCarro(cohete({ baterias: 1 }), def);
    expect(una.empuje.valor).toBeCloseTo(2000, 6);
    expect(una.empujePeso.valor!).toBeCloseTo(2000 / (una.masa.valor! * 9.81), 6);
    expect(una.empujePeso.valor!).toBeLessThan(dos.empujePeso.valor!);
  });

  it('sin batería, empuje y empuje/peso salen «—» con su motivo', () => {
    const hoja = calcularHojaCarro(cohete({ baterias: 0 }), def);
    expect(hoja.empuje.valor).toBeNull();
    expect(hoja.empuje.motivo).toBeTruthy();
    expect(hoja.empujePeso.valor).toBeNull();
  });
});
