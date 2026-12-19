// BL-T12-ARREGLOS 1 (BL-F12-VIVO M0–M5, `Materiales.md`): fricción y rebote en Modelar · Forma y la hoja «Material · Bloque», solo con `?f12`.
import { describe, expect, it } from 'vitest';
import { MATERIALES } from '../../../src/catalogo/materiales';
import { contarControles } from '../../../src/ui/barra-contextual';
import { htmlForma, type EstadoPanel } from '../../../src/ui/panel-forma';
import { htmlHojaMaterial, materialVecino, subeBajaCon, type MaterialForma } from '../../../src/ui/material-forma';

const opciones = MATERIALES.map((m) => ({ id: m.id, nombre: m.nombre, densidadKgM3: m.densidadKgM3, friccion: m.friccion ?? null, rebote: m.rebote ?? null }));
const CON: MaterialForma = { actual: 'madera', opciones, contacto: { suelo: { nombre: 'el suelo', friccion: 1, rebote: 0 } } };
const FORMA: NonNullable<EstadoPanel['forma']> = {
  nombre: 'Bloque',
  ajustable: true,
  parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 600 },
  rangos: { escala: [0.25, 4], ahusado: [0, 0.9], densidadKgM3: [50, 8000] },
  medidas: [0.5, 0.5, 0.5],
  masaKg: 75,
  volumenM3: 0.125,
  material: CON,
};
const MODELAR: EstadoPanel = { herramienta: 'forma', libre: false, pasoLibreM: 0, eje: 'y', giro: [0, 0, 0], forma: FORMA, soldar: null, pestanasModelar: ['forma'] };
const plegado = (h: string) => contarControles(h, { sinAvanzado: true });

describe('M0: sin ?f12 Forma queda como F11', () => {
  it('<select> de material, sin Fricción ni Rebote, «Más (2)»', () => {
    const sin = { ...MODELAR, forma: { ...FORMA, material: { actual: 'madera', opciones: opciones.map(({ id, nombre }) => ({ id, nombre })) } } };
    const h = htmlForma(sin, false);
    expect(h).toContain('<select class="bl-selector" data-campo-forma="material"');
    expect(h).not.toContain('data-cifra="friccion"');
    expect(h).toMatch(/Más \(2\) ▾/);
  });
});

describe('M1/M3: con ?f12, Fricción y Rebote con qué las mueve y «Más (3)»', () => {
  it('las dos cifras de la tabla real, sin <select>', () => {
    const h = htmlForma(MODELAR, false);
    expect(h).not.toContain('<select');
    expect(h).toMatch(/data-cifra="friccion"[\s\S]*0,4[\s\S]*data-cifra="rebote"[\s\S]*0,3/);
    expect(h).toContain('Material: Madera. Elegir otro');
    expect(h).toMatch(/Más \(3\) ▾/);
  });

  it('«sube con / baja con» sale de la tabla de BL-T12-CONTACTO', () => {
    expect(subeBajaCon(opciones, 'friccion')).toBe('Sube con Acero; baja con Fibra.');
    expect(subeBajaCon(opciones, 'rebote')).toBe('Sube con Madera; baja con Aluminio o Fibra.');
  });

  it('«Con lo que toca»: promedio de la fricción y el mayor de los rebotes sobre el suelo', () => {
    const h = htmlForma(MODELAR, true);
    expect(h).toMatch(/Con lo que toca:[\s\S]*agarra <strong>0,70<\/strong> \(el promedio de las dos\)[\s\S]*rebota <strong>0,30<\/strong> \(el mayor de los dos\)/);
  });

  it('a la vista no suma controles (el botón reemplaza al <select>)', () => {
    expect(plegado(htmlForma(MODELAR, false))).toBe(plegado(htmlForma({ ...MODELAR, forma: { ...FORMA, material: { actual: 'madera', opciones } } }, false)));
  });
});

describe('M4: material sin cifra, «—» con motivo y nunca 0', () => {
  it('dos «—», el aviso y ningún 0', () => {
    const sinDato = { ...CON, actual: 'x', opciones: [...opciones, { id: 'x', nombre: 'Cobre', densidadKgM3: 8900, friccion: null, rebote: null }] };
    const h = htmlForma({ ...MODELAR, forma: { ...FORMA, material: sinDato } }, false);
    expect(h.match(/bl-cifra--sin/g)?.length).toBe(2);
    expect(h).toContain('El Cobre aún no trae fricción ni rebote.');
    expect(h).not.toMatch(/data-cifra="friccion"[^>]*>[\s\S]{0,80}>0</);
  });
});

describe('M2/M5: hoja «Material · Bloque»', () => {
  it('una fila por material con densidad, fricción y rebote; la marcada en accent; pie «Usar Acero»', () => {
    const h = htmlHojaMaterial(CON, 'Bloque', 'acero', 75, 0.125);
    expect(h).toContain('data-herr="material"');
    expect(h.match(/role="option"/g)?.length).toBe(4);
    expect(h).toMatch(/aria-selected="true" data-material="acero"/);
    expect(h).toContain('7.850 kg/m³ · fricción 0,57 · rebote 0,25');
    expect(h).toContain('Usar Acero');
    // Masa 75 → 981,3 kg ▲ en rojo (75 × 7 850 / 600); fricción 0,4 → 0,57 ▲ en verde.
    expect(h).toMatch(/material-delta-masa[^>]*>75,0 → 981,3 kg ▲/);
    expect(h).toMatch(/bl-peor" data-prueba="material-delta-masa"/);
    expect(h).toMatch(/bl-mejor" data-prueba="material-delta-friccion"/);
  });

  it('con la hoja abierta, Forma deja su sitio a la lista', () => {
    const h = htmlForma(MODELAR, false, 'acero');
    expect(h).toContain('role="listbox"');
    expect(h).not.toContain('data-campo-forma="medidaX"');
  });

  it('↑ ↓ recorren sin dar la vuelta', () => {
    expect(materialVecino(CON, 'madera', 1)).toBe('aluminio');
    expect(materialVecino(CON, 'madera', -1)).toBe('madera');
    expect(materialVecino(CON, 'fibra', 1)).toBe('fibra');
  });
});
