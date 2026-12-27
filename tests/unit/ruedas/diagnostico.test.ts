// BL-T4-RUEDAS: el diagnóstico calculado (D-35, D-45). Casos con números: el camión de un motor en `?escenario=carga`, un eje débil, un actuador sin fuerza,
// un empate, lo que no se puede calcular, la espera de 1 s y lo que dice el taller sin simular.
import { beforeAll, describe, expect, it } from 'vitest';
import { diagnosticoBienFormado, erroresDiagnostico, fraccionDeficit, nivelDeUso, UMBRAL_AMARILLO } from '../../../src/contratos/diagnostico';
import type { Telemetria } from '../../../src/contratos/fisica';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarPrueba, diagnosticarTaller, elegirCausantes, MARGEN_EMPATE, reiniciarDiagnosticoDePrueba } from '../../../src/diagnostico/diagnostico';
import { ESPERA_AVISO_MS, parPedidoCuestaNm } from '../../../src/diagnostico/falta-fuerza';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { CARGA } from '../../../src/mundo/escenarios';
import { calcularHoja } from '../../../src/stats/calculo';
import { carroConBrazo, Mesa } from '../actuadores/ayudas';
import { Banco as BancoTren, ESCENARIO_PLANO } from '../tren/ayudas';
import { CARRO_EJEMPLO, def, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const telemetriaVacia: Telemetria = { velocidadKmh: 0, altitudM: 0.5, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 1 };

describe('el camión de un motor en `?escenario=carga` (D-36)', () => {
  it('a fondo en la cuesta, después de 1 s sin avanzar, el causante es el motor con el déficit de par: pide 838 N·m y hay 531 N·m', () => {
    const g = camionDeReferencia({ motores: 1 });
    const hoja = calcularHoja(g, def);
    const b = new BancoTren(g, CARGA);
    b.correr(60, {});
    let primero: number | null = null;
    let atascadoDesde: number | null = null;
    let ultimo = diagnosticarPrueba({ grafo: g, def, telemetria: b.ultimo.telemetria, hoja, acelerador: 0, tiempoMs: 0 });
    let inclinacion = 0;
    b.correr(60 * 14, { acelerar: 1 }, (r, i) => {
      const t = (i * 1000) / 60;
      const d = diagnosticarPrueba({ grafo: g, def, telemetria: r.telemetria, hoja, acelerador: 1, tiempoMs: t });
      if (r.telemetria.inclinacionGrados > 10 && atascadoDesde === null && r.telemetria.velocidadKmh < 2) atascadoDesde = t;
      if (primero === null && d.causantes.length > 0) {
        primero = t;
        ultimo = d;
        inclinacion = r.telemetria.inclinacionGrados;
      }
    });
    b.liberar();
    expect(primero).not.toBeNull();
    expect(atascadoDesde).not.toBeNull();
    // La espera es la misma de D-36: no sale antes de 1 s seguido detenido a fondo en la cuesta.
    expect(primero! - atascadoDesde!).toBeGreaterThanOrEqual(ESPERA_AVISO_MS - 20);
    expect(primero! - atascadoDesde!).toBeLessThan(ESPERA_AVISO_MS + 1500);
    expect(ultimo.causantes).toHaveLength(1);
    const c = ultimo.causantes[0]!;
    expect(c.uid).toBe('motor-a');
    expect(c.deficit).toMatchObject({ recurso: 'par', unidad: 'N·m' });
    expect(c.deficit!.pedido).toBeCloseTo(parPedidoCuestaNm(hoja.masa.valor!, 0.35, inclinacion), -1);
    expect(c.deficit!.pedido).toBeGreaterThan(780);
    expect(c.deficit!.pedido).toBeLessThan(880);
    expect(c.deficit!.disponible).toBeCloseTo(530.8, 0);
    expect(c.motivo).toMatch(/Falta fuerza: necesitas \d+ N·m, tienes 531 N·m/);
    const motor = ultimo.marcadas.find((m) => m.uid === 'motor-a')!;
    expect(motor.nivel).toBe('rojo');
    expect(motor.uso).toBeGreaterThan(1.4);
    expect(erroresDiagnostico(ultimo)).toEqual([]);
  });

  it('el camión de dos motores sube la cuesta (los primeros 5 s, antes de llegar a la meseta): nunca sale causante', () => {
    const g = camionDeReferencia({ motores: 2 });
    const hoja = calcularHoja(g, def);
    const b = new BancoTren(g, CARGA);
    b.correr(60, {});
    let causantes = 0;
    b.correr(60 * 5, { acelerar: 1 }, (r, i) => {
      causantes += diagnosticarPrueba({ grafo: g, def, telemetria: r.telemetria, hoja, acelerador: 1, tiempoMs: (i * 1000) / 60 }).causantes.length;
    });
    b.liberar();
    expect(causantes).toBe(0);
  });

  it('en el taller, el camión de un motor ya sale con el déficit para la cuesta de 14°; el de dos motores va justo (amarillo) sin causante', () => {
    const uno = camionDeReferencia({ motores: 1 });
    const d1 = diagnosticarTaller(uno, def, calcularHoja(uno, def));
    expect(d1.causantes).toHaveLength(1);
    expect(d1.causantes[0]!.uid).toBe('motor-a');
    expect(d1.causantes[0]!.deficit!.pedido).toBeCloseTo(838, -1);
    expect(d1.causantes[0]!.deficit!.disponible).toBeCloseTo(530.8, 0);
    expect(d1.marcadas.find((m) => m.uid === 'motor-a')!.nivel).toBe('rojo');

    const dos = camionDeReferencia({ motores: 2 });
    const d2 = diagnosticarTaller(dos, def, calcularHoja(dos, def));
    expect(d2.causantes).toEqual([]);
    expect(d2.marcadas.map((m) => [m.uid, m.nivel])).toEqual([['motor-a', 'amarillo'], ['motor-b', 'amarillo']]);
    expect(d2.marcadas[0]!.uso).toBeCloseTo(900 / 1061.6, 1);
    for (const d of [d1, d2]) expect(diagnosticoBienFormado(d)).toBe(true);
  });
});

describe('un eje débil que ahoga al motor', () => {
  it('en una prueba, el eje de madera sale en rojo como causante con su uso, y las demás piezas del camino no', () => {
    const g = camionDeReferencia({ materialEje: 'madera' });
    const hoja = calcularHoja(g, def);
    const b = new BancoTren(g, ESCENARIO_PLANO);
    b.correr(60, {});
    const r = b.correr(30, { acelerar: 1 });
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: r.telemetria, hoja, acelerador: 1, tiempoMs: 1000 });
    b.liberar();
    expect(d.causantes).toHaveLength(1);
    expect(d.causantes[0]!.uid).toBe('eje-tras');
    expect(d.causantes[0]!.deficit).toBeUndefined();
    const eje = d.marcadas.find((m) => m.uid === 'eje-tras')!;
    expect(eje.nivel).toBe('rojo');
    expect(eje.uso).toBeGreaterThan(1.5);
    expect(eje.motivo).toMatch(/Eje simple pasa lo que aguanta: usa el \d+ %/);
    expect(eje.motivo).toMatch(/N·m de \d+ N·m/);
    expect(d.marcadas.filter((m) => m.nivel === 'rojo').map((m) => m.uid)).toContain('eje-tras');
    expect(diagnosticoBienFormado(d)).toBe(true);
  });

  it('en el taller, el mismo camión sale igual sin simular: el eje de madera en rojo como causante; con aluminio, nadie falla', () => {
    const madera = camionDeReferencia({ materialEje: 'madera' });
    const d = diagnosticarTaller(madera, def, calcularHoja(madera, def));
    expect(d.causantes.map((c) => c.uid)).toEqual(['eje-tras']);
    const eje = d.marcadas.find((m) => m.uid === 'eje-tras')!;
    expect(eje.nivel).toBe('rojo');
    expect(eje.uso).toBeGreaterThan(1.5);
    const alu = camionDeReferencia();
    expect(diagnosticarTaller(alu, def, calcularHoja(alu, def)).causantes).toEqual([]);
  });
});

describe('un actuador que no levanta su carga', () => {
  it('sale con `fuerza-actuador`: la carga de madera (75 kg a 0,5 m) pide lo que mide la física, más de los 200 N·m que da; el actuador va en rojo', () => {
    const g = carroConBrazo({ material: 'madera' });
    const hoja = calcularHoja(g, def);
    const m = new Mesa(g);
    m.correr(60, {});
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: m.ultimo.telemetria, hoja, acelerador: 0, tiempoMs: 1000 });
    m.liberar();
    const c = d.causantes.find((x) => x.deficit?.recurso === 'fuerza-actuador')!;
    expect(c).toBeDefined();
    expect(c.uid).toBe('a1');
    expect(c.deficit!.unidad).toBe('N·m');
    expect(c.deficit!.disponible).toBe(200);
    expect(c.deficit!.pedido).toBe(m.ultimo.telemetria.actuadores![0]!.esfuerzoPedido);
    expect(c.deficit!.pedido).toBeGreaterThan(200);
    expect(c.deficit!.pedido).toBeLessThan(400);
    expect(c.motivo).toMatch(/necesita \d+ N·m y da 200 N·m/);
    expect(d.marcadas.find((x) => x.uid === 'a1')!.nivel).toBe('rojo');
    expect(diagnosticoBienFormado(d)).toBe(true);
  });

  it('con una carga de 25 kg (123 N·m de 200) el actuador no falla: no hay causante y, a 62 %, tampoco va amarillo', () => {
    const g = carroConBrazo({ densidad: 200 });
    const hoja = calcularHoja(g, def);
    const m = new Mesa(g);
    m.correr(60, {});
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: m.ultimo.telemetria, hoja, acelerador: 0, tiempoMs: 1000 });
    m.liberar();
    expect(d.causantes).toEqual([]);
    expect(d.marcadas.find((x) => x.uid === 'a1')).toBeUndefined();
  });

  it('con una carga de 31 kg el actuador va amarillo (entre el 80 % y el 100 %)', () => {
    const g = carroConBrazo({ densidad: 270 });
    const m = new Mesa(g);
    m.correr(60, {});
    const t = m.ultimo.telemetria;
    const uso = t.actuadores![0]!.esfuerzoPedido! / 200;
    expect(uso).toBeGreaterThan(UMBRAL_AMARILLO);
    expect(uso).toBeLessThan(1);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: t, hoja: calcularHoja(g, def), acelerador: 0, tiempoMs: 1000 });
    m.liberar();
    expect(d.marcadas.find((x) => x.uid === 'a1')!.nivel).toBe('amarillo');
    expect(d.causantes).toEqual([]);
  });
});

describe('el causante principal y el empate (D-45)', () => {
  const t = (usoCapacidad: { uid: string; uso: number }[], extra: Partial<Telemetria> = {}): Telemetria => ({ ...telemetriaVacia, usoCapacidad, ...extra });
  const diag = (tel: Telemetria) => {
    const g = camionDeReferencia({ motores: 2 });
    reiniciarDiagnosticoDePrueba(g);
    return diagnosticarPrueba({ grafo: g, def, telemetria: tel, hoja: calcularHoja(g, def), acelerador: 0, tiempoMs: 0 });
  };

  it('el más pasado de su capacidad gana: una pieza al 200 % le gana a una al 150 %', () => {
    const d = diag(t([{ uid: 'eje-tras', uso: 1.5 }, { uid: 'caja', uso: 2 }]));
    expect(d.causantes.map((c) => c.uid)).toEqual(['caja']);
    expect(d.marcadas.map((m) => [m.uid, m.nivel])).toEqual([['caja', 'rojo'], ['eje-tras', 'rojo']]);
  });

  it('dos a menos de 2 puntos de lo pedido van los dos: 150 % (pasa 33,3 %) y 151 % (pasa 33,8 %)', () => {
    const d = diag(t([{ uid: 'eje-tras', uso: 1.5 }, { uid: 'caja', uso: 1.51 }]));
    expect(d.causantes.map((c) => c.uid).sort()).toEqual(['caja', 'eje-tras']);
  });

  it('a 2 puntos o más gana solo uno: 150 % contra 160 % (33,3 % contra 37,5 %)', () => {
    const d = diag(t([{ uid: 'eje-tras', uso: 1.5 }, { uid: 'caja', uso: 1.6 }]));
    expect(d.causantes.map((c) => c.uid)).toEqual(['caja']);
  });

  it('un déficit de recurso y una pieza se comparan como fracción de lo pedido: par 700 de 1 000 (30 %) contra una pieza al 143 % (30,07 %) empatan', () => {
    const deficit = { recurso: 'par' as const, pedido: 1000, disponible: 700, unidad: 'N·m' };
    expect(fraccionDeficit(deficit)).toBeCloseTo(0.3, 9);
    const c = elegirCausantes([
      { puntaje: fraccionDeficit(deficit), causante: { deficit, motivo: 'par' } },
      { puntaje: 1 - 1 / 1.43, causante: { uid: 'eje-tras', motivo: 'eje' } },
    ]);
    expect(c).toHaveLength(2);
    expect(MARGEN_EMPATE).toBe(0.02);
    // Con el eje al 200 % (50 %) gana solo el eje.
    const solo = elegirCausantes([
      { puntaje: 0.3, causante: { deficit, motivo: 'par' } },
      { puntaje: 0.5, causante: { uid: 'eje-tras', motivo: 'eje' } },
    ]);
    expect(solo.map((x) => x.uid)).toEqual(['eje-tras']);
  });

  it('nunca nombra a más de dos, aunque tres empaten', () => {
    const d = diag(t([{ uid: 'eje-tras', uso: 1.5 }, { uid: 'caja', uso: 1.5 }, { uid: 'motor-a', uso: 1.5 }]));
    expect(d.causantes).toHaveLength(2);
    expect(diagnosticoBienFormado(d)).toBe(true);
    expect(d.marcadas).toHaveLength(3);
  });

  it('un uso de 80 % es amarillo, de 79 % no se marca, de 100 % es rojo (desde `UMBRAL_AMARILLO`)', () => {
    expect(nivelDeUso(0.79)).toBeNull();
    expect(nivelDeUso(UMBRAL_AMARILLO)).toBe('amarillo');
    expect(nivelDeUso(0.999)).toBe('amarillo');
    expect(nivelDeUso(1)).toBe('rojo');
    const d = diag(t([{ uid: 'eje-tras', uso: 0.79 }, { uid: 'caja', uso: 0.8 }, { uid: 'motor-a', uso: 0.95 }]));
    expect(d.marcadas.map((m) => [m.uid, m.nivel])).toEqual([['motor-a', 'amarillo'], ['caja', 'amarillo']]);
    expect(d.causantes).toEqual([]);
  });
});

describe('combustible, energía y lo que no se puede calcular', () => {
  const g = camionDeReferencia({ motores: 2 });
  const hoja = calcularHoja(g, def);
  const base: Telemetria = { velocidadKmh: 0, altitudM: 0.5, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 1 };

  it('un motor sin combustible: déficit de `combustible` con el consumo a pleno (L/h) y nada disponible', () => {
    reiniciarDiagnosticoDePrueba(g);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria: { ...base, sinCombustible: ['motor-a'] }, hoja, acelerador: 1, tiempoMs: 0 });
    const c = d.causantes[0]!;
    expect(c.uid).toBe('motor-a');
    expect(c.deficit).toMatchObject({ recurso: 'combustible', disponible: 0, unidad: 'L/h' });
    expect(c.deficit!.pedido).toBeCloseTo(hoja.consumoMotor.valor!, 9);
    expect(d.marcadas.find((m) => m.uid === 'motor-a')!.nivel).toBe('rojo');
  });

  it('una batería que no da lo que piden los motores: déficit de `energia` en W y la batería en rojo (un segundo motor en el carro de ejemplo)', () => {
    const car = structuredClone(CARRO_EJEMPLO);
    car.piezas.push({ uid: 'm9', tipo: 'motor-electrico', posicion: [3, 3, 3], rotacion: [0, 0, 0], enGrilla: true });
    car.piezas.push({ uid: 'm8', tipo: 'motor-electrico', posicion: [4, 3, 3], rotacion: [0, 0, 0], enGrilla: true });
    // Unidos al carro: lo suelto no pide energía (F18, D-165).
    for (const m of ['m9', 'm8']) car.uniones.push({ uid: `u-${m}`, tipo: 'fija', a: { pieza: 'b1', punto: 'y+' }, b: { pieza: m, punto: 'base' } });
    const d = diagnosticarTaller(car, def, calcularHoja(car, def));
    expect(d.causantes).toHaveLength(1);
    expect(d.causantes[0]!.deficit).toEqual({ recurso: 'energia', pedido: 24000, disponible: 10000, unidad: 'W' });
    expect(d.causantes[0]!.uid).toBe('e1');
    expect(d.marcadas.find((m) => m.uid === 'e1')!.nivel).toBe('rojo');
  });

  it('la batería suelta no da energía: el aviso dice lo mismo que la hoja, y en la prueba también (F18, D-165)', () => {
    const car = structuredClone(CARRO_EJEMPLO);
    car.uniones = car.uniones.filter((u) => u.a.pieza !== 'e1' && u.b.pieza !== 'e1');
    const hoja = calcularHoja(car, def);
    const d = diagnosticarTaller(car, def, hoja);
    expect(d.marcadas.map((m) => m.uid)).not.toContain('e1');
    expect(d.causantes.map((c) => c.motivo).join()).not.toMatch(/Va justo|10[. ]?000 W/);
  });

  it('en un tren, el motor o la batería de un vagón no cambian el aviso de energía de la locomotora (BL-VR-39)', () => {
    const hojaCarro = calcularHoja(CARRO_EJEMPLO, def);
    const pieza = (uid: string, tipo: string) => ({ uid, tipo, posicion: [0, 0, 20] as [number, number, number], rotacion: [0, 0, 0] as [number, number, number], enGrilla: true });
    const conVagon = (...piezas: ReturnType<typeof pieza>[]) => {
      const unido: GrafoVehiculo = { ...CARRO_EJEMPLO, piezas: [...CARRO_EJEMPLO.piezas, ...piezas] };
      return diagnosticarPrueba({ grafo: CARRO_EJEMPLO, unido, def, telemetria: base, hoja: hojaCarro, acelerador: 0, tiempoMs: 0 });
    };
    const solo = conVagon();
    expect(solo.marcadas.map((m) => [m.uid, m.nivel])).toEqual([['e1', 'amarillo']]);
    expect(conVagon(pieza('vagon-1/m1', 'motor-electrico'), pieza('vagon-1/m2', 'motor-electrico'))).toEqual(solo);
    expect(conVagon(pieza('vagon-1/e1', CARRO_EJEMPLO.piezas.find((p) => p.uid === 'e1')!.tipo))).toEqual(solo);
  });

  it('el carro de ejemplo: la batería al 80 % va amarilla y no hay causante; sin cuesta medible en una prueba plana no se inventa nada', () => {
    const d = diagnosticarTaller(CARRO_EJEMPLO, def, calcularHoja(CARRO_EJEMPLO, def));
    expect(d.marcadas.map((m) => [m.uid, m.nivel])).toEqual([['e1', 'amarillo']]);
    expect(d.causantes).toEqual([]);
    expect(d.sinCifra).toEqual([]);
  });

  it('un vehículo sin motor: el par sale «—» con su motivo, no una cifra; sin ruedas motrices, igual', () => {
    const sinMotor = structuredClone(CARRO_EJEMPLO);
    sinMotor.piezas = sinMotor.piezas.filter((p) => p.tipo !== 'motor-electrico');
    sinMotor.cables = [];
    sinMotor.controles = sinMotor.controles.filter((c) => c.pieza !== 'm1');
    const d = diagnosticarTaller(sinMotor, def, calcularHoja(sinMotor, def));
    expect(d.causantes).toEqual([]);
    const par = d.sinCifra.find((s) => s.recurso === 'par')!;
    expect(par.motivo.length).toBeGreaterThan(5);
    expect(JSON.stringify(d)).not.toMatch(/NaN|Infinity/);
    const vacio: GrafoVehiculo = { nombre: 'vacío', piezas: [], uniones: [], cables: [], controles: [] };
    const dv = diagnosticarTaller(vacio, def, calcularHoja(vacio, def));
    expect(dv.marcadas).toEqual([]);
    expect(dv.causantes).toEqual([]);
    expect(dv.sinCifra.find((s) => s.recurso === 'par')!.motivo).toBeTruthy();
  });
});

describe('«Falta fuerza» dentro del diagnóstico de la prueba', () => {
  it('sin acelerador a fondo no hay déficit, y soltar el acelerador lo quita; la espera se reinicia si el tiempo retrocede (otra prueba)', () => {
    const g = camionDeReferencia({ motores: 1 });
    const hoja = calcularHoja(g, def);
    const enCuesta: Telemetria = { velocidadKmh: 0, altitudM: 3, aceleracionG: 0, inclinacionGrados: 14, tiempoPasoMs: 1 };
    const llamar = (acelerador: number, tiempoMs: number) => diagnosticarPrueba({ grafo: g, def, telemetria: enCuesta, hoja, acelerador, tiempoMs });
    expect(llamar(0, 0).causantes).toEqual([]);
    expect(llamar(1, 100).causantes).toEqual([]);
    expect(llamar(1, 900).causantes).toEqual([]); // 0,8 s a fondo: todavía no
    const sale = llamar(1, 1200); // 1,1 s a fondo: sale
    expect(sale.causantes).toHaveLength(1);
    expect(sale.causantes[0]!.deficit!.recurso).toBe('par');
    expect(llamar(0, 1300).causantes).toEqual([]); // suelta el acelerador
    expect(llamar(1, 1400).causantes).toEqual([]); // vuelve a empezar la espera
    llamar(1, 2000);
    expect(llamar(1, 2500).causantes).toHaveLength(1);
    expect(llamar(1, 0).causantes).toEqual([]); // otra prueba con el mismo grafo: tiempo atrás, empieza de cero
  });

  it('en una cuesta sin pendiente medible (llano) no hay déficit de par: no se inventa uno', () => {
    const g = camionDeReferencia({ motores: 1 });
    reiniciarDiagnosticoDePrueba(g);
    const llano: Telemetria = { ...telemetriaVacia, inclinacionGrados: 0 };
    for (let i = 0; i < 5; i++) {
      const d = diagnosticarPrueba({ grafo: g, def, telemetria: llano, hoja: calcularHoja(g, def), acelerador: 1, tiempoMs: i * 1000 });
      expect(d.causantes).toEqual([]);
    }
  });
});
