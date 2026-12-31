// Nodo `inspector-contexto` (F20, D-192, `Inspector.md`): las cifras del vehículo por tipo, sin perder ninguna de las de antes, y la sección «Pieza».
import { describe, expect, it } from 'vitest';
import { ejemplosDelTaller } from '../../../src/arranque/ejemplos';
import { CATALOGO_F13 } from '../../../src/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { clavesDelPanel } from '../../../src/ui/claves-panel';
import { htmlFila, htmlSeccion } from '../../../src/ui/inspector/filas';
import { datosDePieza } from '../../../src/ui/inspector/pieza';
import { cifraPesoAtras, gruposDeCifras } from '../../../src/ui/inspector/resumen';

const POR_ID = new Map(CATALOGO_F13.piezas.map((p) => [p.id, p]));
const def = (id: string) => POR_ID.get(id);
const EJEMPLOS = ejemplosDelTaller(def);
const grupos = (grafo: GrafoVehiculo) => {
  const hay = (c: string) => grafo.piezas.some((p) => def(p.tipo)?.categoria === c);
  const datos = { hoja: calcularHojaCarro(grafo, def), grafo, def, conPropulsor: hay('propulsor'), conMotor: hay('motor-cilindros') };
  return { ...datos, g: gruposDeCifras(datos) };
};

describe('las cifras del vehículo', () => {
  it.each(Object.keys(EJEMPLOS))('%s: sale cada cifra de antes, ninguna repetida, y las «—» van juntas con su motivo', (id) => {
    const { g, hoja, conPropulsor, conMotor } = grupos(EJEMPLOS[id]!());
    const salen = [...g.principal, ...g.mas, ...g.noAplican];
    const nombres = salen.map((c) => c.nombre);
    for (const k of clavesDelPanel(conPropulsor, conMotor, hoja)) expect(nombres, k).toContain(hoja[k].nombre);
    // La autonomía de la batería y la del tanque se llaman igual desde F3: las distingue lo que las mueve.
    expect(new Set(salen.map((c) => c.nombre + c.queLaMueve)).size).toBe(salen.length);
    expect(g.principal.length).toBeLessThanOrEqual(5);
    expect([...g.principal, ...g.mas].every((c) => c.valor !== null)).toBe(true);
    expect(g.noAplican.every((c) => c.valor === null && !!c.motivo)).toBe(true);
    expect(salen.every((c) => c.queLaMueve.length > 0)).toBe(true);
  });

  it('«Lo principal» cambia con lo que es: carro, tren, avión, cohete y barco', () => {
    expect(grupos(EJEMPLOS.carro!()).g.tipo).toBe('carro');
    const tren = grupos(EJEMPLOS.tren!()).g;
    expect([tren.tipo, tren.principal[0]!.nombre]).toEqual(['tren', 'Masa del tren']);
    expect(grupos(EJEMPLOS['capas-avion']!()).g.tipo).toBe('avion');
    expect(grupos(EJEMPLOS.cohete!()).g.tipo).toBe('cohete');
    const barco = EJEMPLOS.carro!();
    barco.piezas.push({ ...barco.piezas[0]!, uid: 'h', tipo: 'helice', posicion: [0, 0.5, -3] });
    expect(grupos(barco).g.tipo).toBe('barco');
  });

  it('peso atrás: entre 0 y 100 % en el carro, sube al mover la batería atrás; sin ruedas, «—» con su motivo', () => {
    const g = EJEMPLOS.carro!();
    const antes = cifraPesoAtras(g, def).valor!;
    expect(antes).toBeGreaterThan(0);
    expect(antes).toBeLessThan(100);
    const bat = g.piezas.find((p) => p.tipo === 'bateria')!;
    bat.posicion = [bat.posicion[0], bat.posicion[1], bat.posicion[2] - 0.5];
    expect(cifraPesoAtras(g, def).valor!).toBeGreaterThan(antes);
    g.piezas = g.piezas.filter((p) => p.tipo !== 'rueda');
    expect(cifraPesoAtras(g, def)).toMatchObject({ valor: null, motivo: 'no hay ruedas' });
  });
});

describe('la sección «Pieza»', () => {
  const g = EJEMPLOS.carro!();
  const de = (tipo: string) => g.piezas.filter((p) => p.tipo === tipo).map((p) => p.uid);
  it('I4: la masa de varias se suma y todas juntas son el 100 %', () => {
    const una = datosDePieza(g, def, de('rueda').slice(0, 1), 'del carro');
    const cuatro = datosDePieza(g, def, de('rueda'), 'del carro');
    expect(cuatro.masa.valor!).toBeCloseTo(una.masa.valor! * 4, 6);
    expect(datosDePieza(g, def, g.piezas.map((p) => p.uid), 'del carro').masa.queLaMueve).toMatch(/^Son el 100,0 % del carro\./);
    expect(una.masa.queLaMueve).toMatch(/^Es el \d+,\d % del carro\./);
  });
  it('si los materiales no coinciden dice «Varios»', () => {
    expect(datosDePieza(g, def, g.piezas.map((p) => p.uid), 'del carro').material).toBe('Varios');
    expect(datosDePieza(g, def, de('bloque'), 'del carro').material).not.toBe('Varios');
  });
  it('el tamaño va en cm y sigue a la escala', () => {
    const h = structuredClone(g);
    const b = h.piezas.find((p) => p.tipo === 'bloque')!;
    expect(datosDePieza(h, def, [b.uid], 'del carro').tamano.texto).toBe('50 × 50 × 50');
    b.parametros = { escala: [2, 1, 1], ahusado: 0, densidadKgM3: 400 };
    expect(datosDePieza(h, def, [b.uid], 'del carro').tamano.texto).toBe('100 × 50 × 50');
  });
  it('una suelta dice que no cuenta en la masa del vehículo', () => {
    const h = structuredClone(g);
    h.piezas.push({ ...h.piezas.find((p) => p.tipo === 'bloque')!, uid: 'lejos', posicion: [20, 0.5, 20] });
    expect(datosDePieza(h, def, ['lejos'], 'del carro').masa.queLaMueve).toMatch(/^Está suelta: lo suelto no cuenta en la masa del carro\./);
  });
});

describe('el HTML', () => {
  it('lo que escribió otra persona sale como texto', () => {
    expect(htmlSeccion('x', '<b>A</b>', '<i>', false, '')).not.toMatch(/<b>|<i>/);
    expect(htmlFila({ nombre: '<img src=x>', valor: 1, unidad: 'm', estimada: false, decimales: 0, queLaMueve: '<b>' })).not.toMatch(/<img|<b>/);
  });
  it('una sección plegada conserva sus filas en la página: otros nodos escriben en ellas', () => {
    expect(htmlSeccion('x', 'A', '1 cifra', false, '<p>fila</p>')).toMatch(/aria-expanded="false".*hidden><p>fila<\/p>/);
  });
});
