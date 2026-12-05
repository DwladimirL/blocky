// BL-T8-VIA: el tren sigue la vía de tramos fijos, frena al final sin caer, se detiene antes de un tramo que no guía, y el tren de tres cuerpos (4a) toma curvas.
// Las vías de las pruebas salen de las constantes del contrato (`RADIO_MIN_M`, `PENDIENTE_MAX_PCT`, `TOLERANCIA_ANCHO_M`): si cambian, las pruebas cambian con ellas.
import { beforeAll, describe, expect, it } from 'vitest';
import { LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { largoTramoM, PENDIENTE_MAX_PCT, RADIO_MIN_M, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import type { Via } from '../../../src/contratos/rieles';
import { calcularFaltaFuerza } from '../../../src/diagnostico/falta-fuerza';
import { rotulasEntreRuedas } from '../../../src/fisica/simulacion';
import { datosTrenVia } from '../../../src/stats/tren-via';
import { crucero, def, encadenar, escenarioCon, iniciarRapier, lazo, pendienteExacta, Tren } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const largoVia = (v: Via) => v.tramos.reduce((s, t) => s + largoTramoM(t), 0);

/** Corre el tren y junta lo que interesa de cada paso: desvío lateral más grande, si alguna rueda salió y la altura más baja del chasis. */
function recorrer(t: Tren, pasos: number, mando: Parameters<Tren['correr']>[1]) {
  let desvio = 0;
  let fuera = 0;
  let yMin = Infinity;
  t.correr(pasos, mando, (r) => {
    desvio = Math.max(desvio, t.desvioMax);
    const e = r.telemetria.tren!;
    if (e.ruedasEnVia < e.ruedasTren) fuera++;
    yMin = Math.min(yMin, t.chasis.posicion[1]);
  });
  const recorrido = Math.min(...t.guias.map((g) => g.recorridoM));
  return { desvio, fuera, yMin, recorrido };
}

describe('el tren sigue la vía', () => {
  it('la locomotora da una vuelta entera al óvalo de ejemplo (8 tramos, cuesta de 12,5 %) sin que ninguna rueda salga de su riel', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
    const r = recorrer(t, 60 * 12, crucero(25));
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect(r.recorrido).toBeGreaterThan(largoVia(OVALO_EJEMPLO));
    expect(t.avisos).not.toContain('fuera-de-via');
    expect(t.avisos).not.toContain('fin-de-via');
  });

  it('la telemetría del tren cuenta sus ruedas de tren, su masa y la pendiente que pisa', () => {
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
    let pendMax = 0;
    t.correr(60 * 3, crucero(15), (r) => (pendMax = Math.max(pendMax, Math.abs(r.telemetria.tren!.pendientePct))));
    const e = t.estadoTren!;
    t.liberar();
    const ruedas = LOCOMOTORA_EJEMPLO.piezas.filter((p) => p.tipo === 'rueda-tren').length;
    expect(e.ruedasTren).toBe(ruedas);
    expect(t.guias).toHaveLength(ruedas);
    expect(e.masaTotalKg).toBeCloseTo(datosTrenVia(LOCOMOTORA_EJEMPLO, def).masaKg!, 0);
    // La cuesta del óvalo: 0,5 m en 4 m = 12,5 %.
    expect(pendMax).toBeGreaterThan(10);
    expect(pendMax).toBeLessThan(15);
  });

  it('toma un lazo de curvas del radio mínimo de la vía (`RADIO_MIN_M`)', () => {
    const v = lazo(RADIO_MIN_M, 2);
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(v));
    const r = recorrer(t, 60 * 10, crucero(20));
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect(r.recorrido).toBeGreaterThan(largoVia(v));
  });

  it('sube la cuesta más empinada de la vía (`PENDIENTE_MAX_PCT`) y frena antes del final de arriba', () => {
    const p = pendienteExacta(PENDIENTE_MAX_PCT);
    const v = encadenar('cuesta', [{ tipo: 'recto', largoM: 8 }, ...Array.from({ length: Math.ceil(6 / p.largoM) }, () => ({ tipo: 'pendiente' as const, ...p })), { tipo: 'recto', largoM: 8 }]);
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(v));
    let altMax = -Infinity;
    const r = recorrer(t, 60 * 20, { acelerar: 1 });
    t.correr(1, { acelerar: 1 }, () => (altMax = Math.max(altMax, t.chasis.posicion[1])));
    t.liberar();
    const desnivel = Math.ceil(6 / p.largoM) * p.desnivelM;
    expect(r.fuera).toBe(0);
    expect(altMax).toBeGreaterThan(desnivel);
    expect(t.ultimo.telemetria.velocidadKmh).toBeLessThan(1);
    expect(t.avisos.filter((a) => a === 'fin-de-via')).toHaveLength(1);
  });

  it('un tren pesado que no alcanza la cuesta máxima se queda en la vía, y «Falta fuerza» lo calcula con la masa de todo el tren (D-36)', () => {
    const p = pendienteExacta(PENDIENTE_MAX_PCT);
    const v = encadenar('cuesta', [{ tipo: 'recto', largoM: 10 }, ...Array.from({ length: Math.ceil(8 / p.largoM) }, () => ({ tipo: 'pendiente' as const, ...p })), { tipo: 'recto', largoM: 8 }]);
    const t = new Tren(TREN_ROTULA_EJEMPLO, escenarioCon(v));
    const r = recorrer(t, 60 * 15, { acelerar: 1 });
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(t.avisos).not.toContain('fuera-de-via');
    const d = datosTrenVia(TREN_ROTULA_EJEMPLO, def);
    const sola = datosTrenVia(LOCOMOTORA_EJEMPLO, def);
    expect(d.masaKg!).toBeGreaterThan(2 * sola.masaKg!);
    const f = calcularFaltaFuerza(d, (Math.atan(PENDIENTE_MAX_PCT / 100) * 180) / Math.PI);
    expect(f.tipo).toBe('deficit');
    if (f.tipo !== 'deficit') return;
    expect(f.deficit.unidad).toBe('N·m');
    expect(f.deficit.pedido).toBeGreaterThan(f.deficit.disponible);
    // La locomotora sola, con el mismo par, sí la sube: lo que falta es por la masa de los vagones.
    expect(calcularFaltaFuerza(sola, (Math.atan(PENDIENTE_MAX_PCT / 100) * 180) / Math.PI).tipo).toBe('alcanza');
  });
});

describe('el final de la vía', () => {
  it('frena antes del final, no cae, avisa una vez y deja volver marcha atrás', () => {
    const v = encadenar('recta', [{ tipo: 'recto', largoM: 10 }, { tipo: 'recto', largoM: 10 }]);
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(v, [0, 0, 2]));
    const ida = recorrer(t, 60 * 12, { acelerar: 1 });
    const zFin = 20;
    const zParada = t.chasis.posicion[2];
    expect(t.ultimo.telemetria.velocidadKmh).toBeLessThan(1);
    expect(zParada).toBeLessThan(zFin);
    expect(ida.yMin).toBeGreaterThan(0);
    expect(ida.fuera).toBe(0);
    expect(t.avisos.filter((a) => a === 'fin-de-via')).toHaveLength(1);
    expect(t.sim.motivoFin).toBe('fin-de-via');
    // Marcha atrás: se aleja del final.
    t.correr(60 * 3, { acelerar: -1 });
    const zVuelta = t.chasis.posicion[2];
    t.liberar();
    expect(zVuelta).toBeLessThan(zParada - 1);
  });

  it('se detiene antes de un tramo que no guía (curva más cerrada que `RADIO_MIN_M`) y lo dice', () => {
    const v = encadenar('cerrada', [{ tipo: 'recto', largoM: 16 }, { tipo: 'curva', radioM: RADIO_MIN_M / 2, anguloGrados: 90 }]);
    const t = new Tren(LOCOMOTORA_EJEMPLO, escenarioCon(v, [0, 0, 2]));
    const r = recorrer(t, 60 * 10, { acelerar: 1 });
    t.liberar();
    expect(t.ultimo.telemetria.velocidadKmh).toBeLessThan(1);
    expect(r.fuera).toBe(0);
    expect(t.guias.every((g) => g.tramo === 't0')).toBe(true);
    expect(t.sim.motivoFin).toBe('tramo-sin-guia');
    expect(t.avisos).toContain('fin-de-via');
  });
});

describe('D-78: la rótula entre partes con ruedas propias siempre se simula', () => {
  it('el tren de tres cuerpos tiene dos rótulas vivas y nada queda rígido', () => {
    expect(rotulasEntreRuedas(TREN_ROTULA_EJEMPLO, def).size).toBe(2);
    const t = new Tren(TREN_ROTULA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
    expect(t.sim.mecanismosQuedanRigidos).toBe(false);
    t.liberar();
  });

  it('una rótula con ruedas de un solo lado no cuenta, y queda rígida con aviso', () => {
    // La locomotora con un bloque colgado de una rótula: del otro lado no hay ruedas.
    const g = structuredClone(LOCOMOTORA_EJEMPLO);
    const ancla = g.piezas.find((p) => p.tipo === 'bloque')!;
    g.piezas.push({ uid: 'colgado', tipo: 'bloque', posicion: [ancla.posicion[0], ancla.posicion[1] + 0.5, ancla.posicion[2]], rotacion: [0, 0, 0], enGrilla: true });
    g.uniones.push({ uid: 'rot', tipo: 'rotula', a: { pieza: ancla.uid, punto: 'y+' }, b: { pieza: 'colgado', punto: 'y-' } });
    expect(rotulasEntreRuedas(g, def).size).toBe(0);
    const t = new Tren(g, escenarioCon(OVALO_EJEMPLO));
    expect(t.sim.mecanismosQuedanRigidos).toBe(true);
    t.liberar();
    const vivo = new Tren(g, escenarioCon(OVALO_EJEMPLO), { mecanismosEnVivo: true });
    expect(vivo.sim.mecanismosQuedanRigidos).toBe(false);
    vivo.liberar();
  });

  it('el tren de tres cuerpos (4a) da la vuelta al óvalo sin salirse', () => {
    const t = new Tren(TREN_ROTULA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
    const r = recorrer(t, 60 * 14, crucero(20));
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect(r.recorrido).toBeGreaterThan(largoVia(OVALO_EJEMPLO));
  });

  it('el tren de tres cuerpos toma las curvas del radio mínimo a paso lento', () => {
    const v = lazo(RADIO_MIN_M, 2);
    const t = new Tren(TREN_ROTULA_EJEMPLO, escenarioCon(v));
    const r = recorrer(t, 60 * 10, crucero(12));
    t.liberar();
    expect(r.fuera).toBe(0);
    expect(r.desvio).toBeLessThan(TOLERANCIA_ANCHO_M);
    expect(r.recorrido).toBeGreaterThan(largoVia(v) / 2);
  });
});
