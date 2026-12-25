// Taller de motores (F21): la transmisión como funciones puras, contra cifras publicadas.
import { describe, expect, it } from 'vitest';
import { aLaMedida, caladoRpm, camino, convertidor, dientes, parEmbragueNm, peorCaso, torsionGrados, velocidadCriticaRpm, type ConfigTransmision } from '../../../src/taller-motores/transmision';
import { TRANSMISION_BASE } from '../../../src/taller-motores/transmision/cajas';

/**
 * Carro de referencia: un roadster de 2 L y 6 marchas manuales. Publicado: 205 N·m, relaciones 5,087 · 2,991 · 2,035 · 1,594 · 1,286 · 1 y final 2,866
 * (roadster.blog, 2015); llantas 205/45 R17 y 219 km/h (zeperfs.com, ficha 7495). El corte de 7 500 rpm es un supuesto.
 */
const roadster: ConfigTransmision = { ...TRANSMISION_BASE, acople: 'embrague', marchas: [5.087, 2.991, 2.035, 1.594, 1.286, 1], relacionFinal: 2.866 };
const RADIO_M = (17 * 25.4) / 2000 + 0.205 * 0.45;

describe('camino de la fuerza', () => {
  it('el roadster de referencia: par en las ruedas y velocidad en sexta', () => {
    const t = aLaMedida(roadster, 205, 7500);
    const p = camino(t, 205, 4000, 1);
    expect(p.parRuedasNm).toBeCloseTo(205 * 5.087 * 2.866 * p.eficiencia, 6);
    expect(p.eficiencia).toBeGreaterThan(0.9);
    expect(p.eficiencia).toBeLessThan(0.95);
    // La potencia que entra es la que sale más la que se pierde.
    const w = (rpm: number) => (rpm * Math.PI) / 30;
    expect(p.parRuedasNm * w(p.rpmRuedas) + p.perdidasW).toBeCloseTo(205 * w(4000), 4);
    // 219 km/h publicados: en sexta, el motor va dentro de su zona de potencia y sin llegar al corte.
    const rpmA219 = (219 / 3.6 / RADIO_M / (2 * Math.PI)) * 60 * 2.866;
    expect(rpmA219).toBeGreaterThan(5000);
    expect(rpmA219).toBeLessThan(7500);
  });
  it('a la medida, todo aguanta; con el triple de par, dice qué se rompe', () => {
    const t = aLaMedida(roadster, 205, 7500);
    for (const e of peorCaso(t, 205, 7500)) expect(e.uso, e.nombre).toBeLessThan(0.9);
    const mal = peorCaso(t, 615, 7500).filter((e) => e.uso > 1).map((e) => e.id);
    expect(mal).toContain('embrague');
    expect(mal).toContain('caja');
    expect(camino(t, 615, 3000, 1).limita.uso).toBeGreaterThan(1);
  });
  it('un diente de más nunca falta: cada par suma los mismos y da casi la relación pedida', () => {
    for (const r of [5.087, 2.991, 1.594, 1, 0.73]) {
      const d = dientes(r);
      expect(d.entra + d.sale).toBe(62);
      expect(Math.abs(d.sale / d.entra / r - 1)).toBeLessThan(0.08);
    }
  });
});

describe('cardán', () => {
  const tubo = (material: ConfigTransmision['cardanMaterial'], pulgadas: number, largo: number, paredMm: number) => velocidadCriticaRpm({ cardanMaterial: material, cardanDiametroMm: pulgadas * 25.4, cardanParedMm: paredMm, cardanLargoM: largo * 0.0254 });
  it('su velocidad crítica cuadra con una tabla publicada (±10 %)', () => {
    // Tabla de Mark Williams Enterprises citada por Street Muscle: tubo de 3,5" de acero, 3,5" de aluminio y 3,75" de carbono, a 50" y 58". Las paredes son un supuesto.
    for (const [m, d, pared, a50, a58] of [['acero', 3.5, 2.1, 8063, 5963], ['aluminio', 3.5, 3.2, 7883, 5828], ['carbono', 3.75, 3, 10500, 7756]] as const) {
      expect(Math.abs(tubo(m, d, 50, pared) / a50 - 1), `${m} 50`).toBeLessThan(0.1);
      expect(Math.abs(tubo(m, d, 58, pared) / a58 - 1), `${m} 58`).toBeLessThan(0.1);
    }
  });
  it('el doble de largo latiguea a la cuarta parte de vueltas y se tuerce el doble', () => {
    expect(tubo('acero', 3, 40, 2) / tubo('acero', 3, 80, 2)).toBeCloseTo(4, 6);
    const t = { cardanMaterial: 'acero', cardanDiametroMm: 76, cardanParedMm: 2, cardanLargoM: 1 } as const;
    expect(torsionGrados({ ...t, cardanLargoM: 2 }, 900)).toBeCloseTo(2 * torsionGrados(t, 900), 9);
  });
});

describe('convertidor de par y embrague', () => {
  it('parado más que duplica el par; rodando deja de multiplicar y casi no patina', () => {
    const parado = convertidor(280, 2000, 0);
    expect(parado.parTurbinaNm / parado.parBombaNm).toBeCloseTo(2.232, 3);
    expect(parado.eficiencia).toBeCloseTo(0, 9);
    const rueda = convertidor(280, 2000, 1880);
    expect(rueda.parTurbinaNm / rueda.parBombaNm).toBeCloseTo(1, 3);
    expect(rueda.eficiencia).toBeGreaterThan(0.9);
    expect(convertidor(280, 1000, 2000).parBombaNm).toBeLessThan(0);
  });
  it('nunca crea energía', () => {
    for (let b = 100; b < 8000; b += 370) for (let t = 0; t < 8000; t += 410) expect(convertidor(260, b, t).eficiencia).toBeLessThanOrEqual(1);
  });
  it('uno chico deja subir más al motor antes de empujar', () => {
    expect(caladoRpm(230, 400)).toBeGreaterThan(caladoRpm(300, 400));
    const c = convertidor(250, caladoRpm(250, 400), 0);
    expect(c.parBombaNm).toBeCloseTo(400, 6);
  });
  it('un embrague de 240 mm pasa el par de un motor de calle; dos discos, el doble', () => {
    const uno = parEmbragueNm({ embragueDiametroMm: 240, embragueDiscos: 1 });
    expect(uno).toBeGreaterThan(250);
    expect(uno).toBeLessThan(550);
    expect(parEmbragueNm({ embragueDiametroMm: 240, embragueDiscos: 2 })).toBeCloseTo(2 * uno, 9);
  });
});
