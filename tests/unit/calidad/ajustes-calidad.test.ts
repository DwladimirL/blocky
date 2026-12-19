// BL-MJ-6: el ajuste «Calidad» se guarda en localStorage (`src/rendimiento/ajustes.ts`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calidadElegida, escalonAutoGuardado, fijarCalidadElegida, fijarEscalonAutoGuardado } from '../../../src/rendimiento/ajustes';

function almacenFalso(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('ajuste de calidad', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', almacenFalso());
    vi.stubGlobal('location', { search: '' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('por defecto es automática y se guarda lo elegido', () => {
    expect(calidadElegida()).toBe('automatica');
    fijarCalidadElegida('media');
    expect(calidadElegida()).toBe('media');
    fijarCalidadElegida('automatica');
    expect(localStorage.getItem('blocky.calidad')).toBeNull();
    expect(calidadElegida()).toBe('automatica');
  });

  it('?calidad=baja manda en esa visita; un valor raro se ignora', () => {
    fijarCalidadElegida('alta');
    vi.stubGlobal('location', { search: '?calidad=baja' });
    expect(calidadElegida()).toBe('baja');
    vi.stubGlobal('location', { search: '?calidad=ultra' });
    expect(calidadElegida()).toBe('alta');
    localStorage.setItem('blocky.calidad', 'ultra');
    expect(calidadElegida()).toBe('automatica');
  });

  it('recuerda el escalón automático', () => {
    expect(escalonAutoGuardado()).toBe(0);
    fijarEscalonAutoGuardado(3);
    expect(escalonAutoGuardado()).toBe(3);
    fijarEscalonAutoGuardado(0);
    expect(escalonAutoGuardado()).toBe(0);
  });

  it('sin almacenamiento (Node) vale automática y no falla', () => {
    vi.unstubAllGlobals();
    expect(calidadElegida()).toBe('automatica');
    expect(() => fijarCalidadElegida('baja')).not.toThrow();
  });
});
