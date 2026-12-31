// BL-T19-ARREGLOS · H4, H7, H9 y lo que pidió la caja armada: lo que se dice mientras se maneja, los convoyes y las reglas de lógica.
import { beforeAll, describe, expect, it } from 'vitest';
import { diagnosticarPrueba } from '../../../src/diagnostico/diagnostico';
import { REVERSA, type TelemetriaTransmision } from '../../../src/contratos/transmision';
import { repartoDe, TEXTO_RIGIDA } from '../../../src/editor/taller/vivos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { bloquesATexto, textoABloques } from '../../../src/logica/lenguaje';
import { cajasDeCambios, problemasDeLogica } from '../../../src/logica/lenguaje/marcha';
import { armarGrafoConvoy } from '../../../src/rieles/convoy';
import { calcularHoja } from '../../../src/stats/calculo';
import { arbolesDeGiro, cajasArmadas, TransmisionesDePrueba, unionesDeCajas } from '../../../src/transmision';
import { avisoDeTransmision } from '../../../src/ui/marchas';
import { carroConCaja } from '../caja-armada/ayudas';
import { carroCompleto, correr, def, probar } from './ayudas';

beforeAll(iniciarRapier);

describe('H4 · la rueda que patina', () => {
  it('compara lo que pide el motor con lo que agarra el suelo, y dice que patina', () => {
    const g = carroCompleto();
    const s = probar(g);
    correr(s, 1.2, 1);
    const l = s.telemetria.limites!.find((x) => x.tipo === 'rueda-patina')!;
    expect(l.pedidoNm).toBeGreaterThan(l.capacidadNm * 2);
    // El pedido es el del motor a través de la 1.ª: a cada rueda, la mitad de lo que dice la hoja o menos.
    expect(l.pedidoNm).toBeLessThanOrEqual(calcularHoja(g, def).parRueda.valor! / 2 + 1);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: s.telemetria, hoja: calcularHoja(g, def), acelerador: 1, tiempoMs: 1200 });
    const dice = d.marcadas.find((m) => m.uid === l.uid)!.motivo;
    expect(dice).toMatch(/patina: le llegan .* N·m y el suelo solo agarra/);
    expect(dice).not.toContain('de lo que aguanta');
  });
});

describe('H7 · dos cajas propias en un convoy', () => {
  it('cada una es la suya, y las dos creaciones reciben fuerza', () => {
    const uno = carroConCaja();
    const convoy = { creaciones: [{ id: 'a', plano: null }, { id: 'b', plano: 'p' }], enganches: [] } as unknown as Parameters<typeof armarGrafoConvoy>[0];
    const { grafo } = armarGrafoConvoy(convoy, uno, () => structuredClone(uno));
    expect(grafo.conjuntos!.map((c) => c.id)).toEqual(['conjunto-1', 'b/conjunto-1']);
    expect(cajasArmadas(grafo, def)).toHaveLength(2);
    const arboles = arbolesDeGiro(grafo, def);
    expect(arboles.map((a) => a.falta)).toEqual([null, null]);
    const t = new TransmisionesDePrueba(arboles, grafo, def);
    const rueda = () => ({ sueloMs: 0, radioM: 0.35, inerciaKgM2: 1, cargaN: 1500, agarreMu: 1, frenoNm: 0 });
    for (let i = 0; i < 90; i++) {
      t.decidir(1 / 60, () => ({ mando: 1, energia: 1 }), rueda);
      t.paso(1 / 60, rueda);
    }
    for (const a of arboles) for (const r of a.ruedas) expect(t.salidaDe(r)!.parNm, r).toBeGreaterThan(50);
  });
});

describe('H9 · con «Irrompible» nada va a romperse', () => {
  const alLimite = { motor: 'm', modo: 'automatico', marchas: 5, puesta: 1, cambio: null, rpmMotor: 3000, rpmCardan: 900, patina: 0, rotas: [], falta: null, usos: [{ pieza: 'k', papel: 'cardan', llega: 95, aguanta: 100, unidad: 'N·m', uso: 0.95 }] } as TelemetriaTransmision;
  it('sin él avisa que está por romperse; con él, no', () => {
    expect(avisoDeTransmision([alLimite], () => 'cardan')).toMatchObject({ tipo: 'cerca' });
    expect(avisoDeTransmision([alLimite], () => 'cardan', false, true)).toBeNull();
  });
});

describe('lo que pidió la caja armada', () => {
  it('las reglas de lógica la ven: la primera sirve sin nombrarla, y nombrarla por su brida también vale', () => {
    const g = carroConCaja();
    const [caja] = cajasDeCambios(g, def);
    expect(caja).toEqual({ uid: 'f1', marchas: 2 });
    const r = textoABloques('cuando tecla 1: marcha a 2', g, def);
    if (!r.ok) throw new Error(JSON.stringify(r.errores));
    expect(r.logica.bloques.find((b) => b.tipo === 'mandar-pieza')!.parametros).toMatchObject({ pieza: 'f1', orden: 'marcha', marcha: 2 });
    expect(problemasDeLogica(r.logica, g, def)).toEqual([]);
    expect(bloquesATexto(r.logica, g, def)).toContain('marcha a 2');
    const conNombre = { ...g, piezas: g.piezas.map((p) => (p.uid === 'f1' ? { ...p, nombre: 'Mi caja' } : p)) };
    expect(textoABloques('cuando tecla 1: "Mi caja" marcha a 1', conNombre, def)).toMatchObject({ ok: true });
    expect(textoABloques('cuando tecla 1: "Rueda 1" marcha a 1', conNombre, def)).toMatchObject({ ok: false });
  });
  it('en el taller, sus articulaciones van rígidas por cálculo, no «de banco»', () => {
    const g = carroConCaja();
    const suyas = new Set(unionesDeCajas(g, def));
    const razones = new Set(repartoDe(g, def).rigidas.filter((x) => suyas.has(x.union)).map((x) => x.razon));
    expect([...razones]).toEqual(['formula']);
    expect(TEXTO_RIGIDA.formula).toContain('la caja que armaste');
  });
  it('una caja sin reversa lo sabe, para que R salga apagada con su motivo', () => {
    const s = probar(carroConCaja());
    const motor = s.telemetria.transmisiones?.[0]?.motor ?? arbolesDeGiro(s.unido, def)[0]!.motor;
    expect(s.marchas.sinReversaDe(motor)).toBe(true);
    expect(s.marchas.pedir(REVERSA)).toContain('no tiene reversa');
  });
});
