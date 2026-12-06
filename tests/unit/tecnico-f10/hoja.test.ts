// BL-T10-TECNICO: la hoja técnica como HTML (estados T1–T6 de `ModoTecnico.md`), el teclado numérico propio, la preferencia y lo que piden los campos escritos.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { leerTecnico, type LecturaTecnica } from '../../../src/editor/modo-tecnico';
import {
  CLAVE_PREFERENCIA_TECNICO,
  guardarPreferenciaTecnico,
  htmlInterruptorTecnico,
  htmlTecladoNumerico,
  htmlTecnico,
  leerPreferenciaTecnico,
  pasoDeCampo,
  placaDeEstado,
  teclearNumero,
  TECLAS_NUMERICAS,
  valoresPedidos,
  type EstadoHojaTecnica,
} from '../../../src/ui/modo-tecnico';

const def = cargarCatalogo().obtener;
const bloque = leerTecnico(CARRO_EJEMPLO, def, { tipo: 'pieza', pieza: 'b1' })!;
const rueda = leerTecnico(CARRO_EJEMPLO, def, { tipo: 'pieza', pieza: 'r1' })!;
const varias = leerTecnico(CARRO_EJEMPLO, def, { tipo: 'varias', piezas: ['m1', 'e1'] })!;
const estado = (lectura: LecturaTecnica, mas: Partial<EstadoHojaTecnica> = {}): EstadoHojaTecnica => ({ lectura, pendientes: {}, editando: null, mal: null, tactil: false, ...mas });
const cuenta = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe('interruptor de «Más» (T1)', () => {
  it('apagado por defecto y con su nota', () => {
    const h = htmlInterruptorTecnico(false);
    expect(h).toContain('role="switch"');
    expect(h).toContain('aria-checked="false"');
    expect(h).toContain('Modo técnico: apagado');
    expect(h).toContain('Para quien quiere más detalle');
    expect(htmlInterruptorTecnico(true)).toContain('aria-checked="true"');
  });
  it('la preferencia se recuerda; sin almacén queda apagada', () => {
    const datos = new Map<string, string>();
    const almacen = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
    expect(leerPreferenciaTecnico(almacen)).toBe(false);
    guardarPreferenciaTecnico(true, almacen);
    expect(datos.get(CLAVE_PREFERENCIA_TECNICO)).toBe('1');
    expect(leerPreferenciaTecnico(almacen)).toBe(true);
    expect(leerPreferenciaTecnico(null)).toBe(false);
  });
});

describe('la hoja (T2–T6)', () => {
  it('una pieza: posición, giro y tamaño, cada campo con su eje, unidad y que acepta coma', () => {
    const h = htmlTecnico(estado(bloque));
    expect(h).toContain('Bloque 1 · técnico');
    expect(cuenta(h, /data-campo="/g)).toBe(9);
    expect(cuenta(h, /inputmode="decimal"/g)).toBe(9);
    for (const e of ['x', 'y', 'z']) expect(h).toContain(`data-eje="${e}"`);
    expect(h).toContain('Posición <span class="bl-tecnico__unidad">mm</span>');
    expect(h).toContain('Giro <span class="bl-tecnico__unidad">°</span>');
    expect(h).toContain('Tamaño <span class="bl-tecnico__unidad">mm</span>');
    expect(h).toContain('value="250"');
    expect(h).toContain('value="0,0"');
    expect(h).toContain('Un cambio = un paso de Deshacer');
    // Toda cifra dice qué la sube o la baja.
    expect(cuenta(h, /title="La cambias tú/g)).toBe(9);
  });
  it('lo que no se estira no tiene fila Tamaño y dice por qué (T6)', () => {
    const h = htmlTecnico(estado(rueda));
    expect(cuenta(h, /data-campo="/g)).toBe(6);
    expect(h).not.toContain('data-fila="tamano"');
    expect(h).toContain('no se estira');
  });
  it('lo unido o varias: escala en % y «Mover de a» en m (T3)', () => {
    const h = htmlTecnico(estado(varias));
    expect(h).toContain('data-campo="escala"');
    expect(h).toContain('value="100"');
    expect(h).toMatch(/Mover de a <b>0,5 m<\/b>/);
  });
  it('escribiendo: anillo de foco y placa «Z: 1 000 → 1 250 mm» (T4)', () => {
    const e = estado(bloque, { editando: 'posicionZ', pendientes: { posicionZ: '1250' } });
    const h = htmlTecnico(e);
    expect(h).toMatch(/class="bl-campo bl-tecnico__campo is-editando is-cambiado"[^>]*data-campo="posicionZ"/);
    expect(placaDeEstado(e)).toBe('Z: 500 → 1 250 mm');
  });
  it('fuera de rango: campo .is-mal y aviso que no aplica (T5)', () => {
    const e = estado(bloque, { editando: 'posicionX', pendientes: { posicionX: '12000' } });
    const p = valoresPedidos(e);
    expect(p.error?.campo).toBe('posicionX');
    expect(p.error?.texto).toMatch(/^X: 12 000 mm está fuera del taller/);
    expect(p.valores).toEqual(bloque.valores);
    const h = htmlTecnico({ ...e, mal: p.error });
    expect(h).toContain('is-mal');
    expect(h).toContain('aria-invalid="true"');
    expect(h).toContain('role="alert"');
    expect(placaDeEstado({ ...e, mal: p.error })).toBeNull();
  });
  it('con el dedo: teclado numérico propio y no el del sistema', () => {
    const h = htmlTecnico(estado(bloque, { tactil: true }));
    expect(cuenta(h, /inputmode="none"/g)).toBe(9);
    expect(h).toContain('class="bl-tecnum"');
    expect(h).not.toContain('bl-tecnico__teclas');
    expect(htmlTecnico(estado(bloque))).toContain('Tab campo siguiente');
  });
  it('el teclado numérico: 16 teclas en el orden de BL-P8, todas botones', () => {
    expect(TECLAS_NUMERICAS).toEqual(['7', '8', '9', 'borrar', '4', '5', '6', 'signo', '1', '2', '3', 'coma', '0', 'menos1', 'mas1', 'aplicar']);
    const h = htmlTecladoNumerico();
    expect(cuenta(h, /<button type="button"/g)).toBe(16);
    expect(h).toContain('Aplicar ↵');
  });
});

describe('escribir con el teclado numérico', () => {
  it('dígitos, coma, signo y borrar; la primera tecla empieza de cero', () => {
    expect(teclearNumero('625', '8', true)).toBe('8');
    expect(teclearNumero('8', '1')).toBe('81');
    expect(teclearNumero('81', '2')).toBe('812');
    expect(teclearNumero('812', 'borrar')).toBe('81');
    expect(teclearNumero('7', 'coma')).toBe('7,');
    expect(teclearNumero('7,', 'coma')).toBe('7,');
    expect(teclearNumero('7,', '5')).toBe('7,5');
    expect(teclearNumero('250', 'signo')).toBe('−250');
    expect(teclearNumero('−250', 'signo')).toBe('250');
    expect(teclearNumero('0', '4')).toBe('4');
    expect(teclearNumero('1 250', '0')).toBe('12500');
  });
  it('↑ ↓ y ±1 suman 1 mm o 0,1°; con Mayús, diez veces', () => {
    expect(pasoDeCampo('posicionX')).toBe(1);
    expect(pasoDeCampo('posicionX', true)).toBe(10);
    expect(pasoDeCampo('giroY')).toBe(0.1);
    expect(pasoDeCampo('giroY', true)).toBe(1);
  });
  it('lo escrito con coma o punto pide el mismo valor; lo que no es número se dice', () => {
    const a = valoresPedidos(estado(rueda, { pendientes: { giroX: '7,5', posicionX: '812' } }));
    const b = valoresPedidos(estado(rueda, { pendientes: { giroX: '7.5', posicionX: '812' } }));
    expect(a.error).toBeNull();
    expect(a.valores).toEqual(b.valores);
    expect(a.valores.posicionMm[0]).toBe(812);
    expect(a.valores.giroDecimas[0]).toBe(75);
    expect(valoresPedidos(estado(rueda, { pendientes: { posicionX: 'abc' } })).error?.texto).toMatch(/no es un número/);
  });
});
