// BL-T7-CIERRE: arreglos de la revisión en vivo de F7 (`BL/revisiones/F7-vivo.md`) que se prueban sin navegador.
import { describe, expect, it } from 'vitest';
import { ESFUERZO_CARRO_EJEMPLO } from '../../../src/contratos/ejemplos/vistas';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { ESPACIO, formaCorta, lineaResumenEsfuerzo, resumenEsfuerzo, textoSinCarga } from '../../../src/ui/capas-texto';
import { AVISO_ELECTRICO_TALLER, avisoEsfuerzoTaller, calcularEsfuerzo } from '../../../src/vistas/esfuerzo';
import { calcularAire } from '../../../src/vistas';
import { def } from '../vistas/ayudas';

const E = ESPACIO;
const nombres = new Map([['x1', 'Eje']]);

describe('decisión 1c: sin carga es azul 0 % y la leyenda lo cuenta aparte', () => {
  it('el carro de ejemplo: «Eje 95 % · 9 piezas sin carga · 1 sin dato»', () => {
    const r = resumenEsfuerzo(ESFUERZO_CARRO_EJEMPLO, nombres, new Set());
    expect(r.sinCarga).toBe(9);
    expect(lineaResumenEsfuerzo(r, ESFUERZO_CARRO_EJEMPLO.length - r.sinDato)).toBe(`Eje 95${E}% · 9${E}piezas sin carga · 1 sin dato`);
  });

  it('todo sin carga: no dice «Todas bajo 80 %», solo cuántas', () => {
    const l = [{ uid: 'a', uso: 0 }, { uid: 'b', uso: 0 }];
    const r = resumenEsfuerzo(l, nombres, new Set());
    expect(r.ningunaCalculable).toBeNull();
    expect(lineaResumenEsfuerzo(r, 2)).toBe(textoSinCarga(2));
    expect(formaCorta('esfuerzo', { esfuerzo: l })).toBe(textoSinCarga(2));
  });

  it('forma corta: lo que carga y cuántas sin carga; el gris sigue siendo «sin dato»', () => {
    expect(formaCorta('esfuerzo', { esfuerzo: [{ uid: 'a', uso: 0.3 }, { uid: 'b', uso: 0 }] })).toBe(`todo bajo 80 % · 1${E}sin carga`);
    expect(formaCorta('esfuerzo', { esfuerzo: [{ uid: 'a', uso: null, motivo: 'x' }] })).toBe('— sin dato');
    expect(textoSinCarga(1)).toBe(`1${E}pieza sin carga`);
  });
});

describe('hallazgo 3: el taller dice que no estima los motores eléctricos', () => {
  it('con motor eléctrico avisa, y las piezas siguen azules (0 %), no grises', () => {
    const tieneElectrico = CARRO_EJEMPLO.piezas.some((p) => def(p.tipo)?.categoria === 'motor');
    expect(tieneElectrico).toBe(true);
    expect(avisoEsfuerzoTaller(CARRO_EJEMPLO, def)).toBe(AVISO_ELECTRICO_TALLER);
    const l = calcularEsfuerzo(CARRO_EJEMPLO, def, null);
    expect(l.filter((e) => e.uso === null).length).toBe(0);
  });

  it('sin motor eléctrico no avisa', () => {
    const sin = { ...CARRO_EJEMPLO, piezas: CARRO_EJEMPLO.piezas.filter((p) => def(p.tipo)?.categoria !== 'motor') };
    expect(avisoEsfuerzoTaller(sin, def)).toBeNull();
  });
});

describe('hallazgo 2: sin piezas aerodinámicas, arrastre sí, centro de presión no', () => {
  it('la forma corta da el arrastre aunque no haya centro de presión', () => {
    const c = calcularAire(CARRO_EJEMPLO, def, null, 100, 24);
    expect(c.centroPresion).toBeNull();
    expect(formaCorta('aire', { aire: c })).toMatch(new RegExp(`^Sust\\. 0${E}N · Arr\\. [\\d${E}]+${E}N$`));
  });
});
