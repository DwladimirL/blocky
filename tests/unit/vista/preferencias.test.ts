// BL-MJ-11: cada ajuste de la hoja «Vista» se guarda y vuelve; los atributos de <html> que lee tokens.css; el texto de la calidad.
import { describe, expect, it } from 'vitest';
import { aplicarPreferencias, CLAVE_VISTA, guardarPreferencias, leerPreferencias, PREFERENCIAS_POR_DEFECTO, textoCalidad, type PreferenciasVista } from '../../../src/ui/vista';

function almacen() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
function raiz() {
  const a = new Map<string, string>();
  return { a, setAttribute: (k: string, v: string) => void a.set(k, v), removeAttribute: (k: string) => void a.delete(k) } as unknown as HTMLElement & { a: Map<string, string> };
}

describe('preferencias de vista (BL-MJ-11)', () => {
  it('sin nada guardado vale lo de por defecto (como el sistema)', () => {
    expect(leerPreferencias(almacen())).toEqual(PREFERENCIAS_POR_DEFECTO);
    expect(leerPreferencias(null)).toEqual(PREFERENCIAS_POR_DEFECTO);
  });

  const cambios: Partial<PreferenciasVista>[] = [
    { tema: 'claro' },
    { tema: 'oscuro' },
    { contraste: 'alto' },
    { tamanoTexto: 125 },
    { tamanoTexto: 150 },
    { movimientoReducido: true },
    { movimientoReducido: false },
    { tema: 'oscuro', contraste: 'alto', tamanoTexto: 150, movimientoReducido: true },
  ];
  for (const c of cambios) {
    it(`se guarda y vuelve al recargar: ${JSON.stringify(c)}`, () => {
      const s = almacen();
      const p = { ...PREFERENCIAS_POR_DEFECTO, ...c };
      guardarPreferencias(p, s);
      expect(leerPreferencias(s)).toEqual(p);
    });
  }

  it('volver a lo de por defecto borra la clave', () => {
    const s = almacen();
    guardarPreferencias({ ...PREFERENCIAS_POR_DEFECTO, tema: 'oscuro' }, s);
    expect(s.m.has(CLAVE_VISTA)).toBe(true);
    guardarPreferencias({ ...PREFERENCIAS_POR_DEFECTO }, s);
    expect(s.m.has(CLAVE_VISTA)).toBe(false);
  });

  it('un dato roto o de otra versión no rompe: cada campo malo vale su defecto', () => {
    const s = almacen();
    s.setItem(CLAVE_VISTA, '{no es json');
    expect(leerPreferencias(s)).toEqual(PREFERENCIAS_POR_DEFECTO);
    s.setItem(CLAVE_VISTA, JSON.stringify({ tema: 'violeta', contraste: 'alto', tamanoTexto: 300, movimientoReducido: 'si' }));
    expect(leerPreferencias(s)).toEqual({ ...PREFERENCIAS_POR_DEFECTO, contraste: 'alto' });
  });

  it('un almacenamiento que falla al escribir (navegación privada) no rompe', () => {
    const s = { getItem: () => null, setItem: () => { throw new Error('lleno'); }, removeItem: () => { throw new Error('lleno'); } };
    expect(() => guardarPreferencias({ ...PREFERENCIAS_POR_DEFECTO, tema: 'claro' }, s)).not.toThrow();
  });

  it('pone en <html> los atributos que lee tokens.css; lo de por defecto los quita', () => {
    const r = raiz();
    aplicarPreferencias(r, { tema: 'oscuro', contraste: 'alto', tamanoTexto: 125, movimientoReducido: true });
    expect(Object.fromEntries(r.a)).toEqual({ 'data-tema': 'oscuro', 'data-contraste': 'alto', 'data-texto': '125', 'data-movimiento': 'reducido' });
    aplicarPreferencias(r, { tema: 'claro', contraste: 'normal', tamanoTexto: 100, movimientoReducido: false });
    expect(Object.fromEntries(r.a)).toEqual({ 'data-tema': 'claro', 'data-movimiento': 'normal' });
    aplicarPreferencias(r, PREFERENCIAS_POR_DEFECTO);
    expect(r.a.size).toBe(0);
  });

  it('la calidad: fija dice su nivel; automática dice el escalón de ahora', () => {
    expect(textoCalidad('alta', 'alta')).toBe('Alta');
    expect(textoCalidad('baja', 'baja')).toBe('Baja');
    expect(textoCalidad('automatica', 'media')).toBe('Automática · ahora media');
  });
});
