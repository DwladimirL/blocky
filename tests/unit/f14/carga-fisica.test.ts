// F14 · BL-T14-CARGA (D-124, D-126): el cargador de la física (una sola carga, reintento tras un fallo, aviso al cargar, fin de la primera carga)
// y los textos y teclas de la placa «Cargando la física…».
import { describe, expect, it } from 'vitest';
import { crearCargadorFisica, type ModuloFisica } from '../../../src/fisica/cargar';
import { accionDeTeclaPlaca, textoPlacaFisica, TEXTO_CARGANDO_FISICA, TEXTO_FALLO_FISICA, TEXTO_VOLVER_TALLER } from '../../../src/ui/cargando-fisica';

const falso = { marca: 'física' } as unknown as ModuloFisica;

describe('F14 · cargador de la física', () => {
  it('importa una sola vez: dos llamadas mientras carga y una después dan el mismo módulo', async () => {
    let veces = 0;
    const c = crearCargadorFisica(async () => {
      veces++;
      return falso;
    });
    expect(c.estado()).toBe('sin-pedir');
    expect(c.siEsta()).toBeNull();
    const a = c.cargar();
    const b = c.cargar();
    expect(c.estado()).toBe('cargando');
    expect(await a).toBe(falso);
    expect(await b).toBe(falso);
    expect(await c.cargar()).toBe(falso);
    expect(veces).toBe(1);
    expect(c.estado()).toBe('lista');
    expect(c.siEsta()).toBe(falso);
  });

  it('si falla, dice «fallo», no da el módulo y la siguiente llamada lo vuelve a intentar', async () => {
    let veces = 0;
    const c = crearCargadorFisica(async () => {
      veces++;
      if (veces === 1) throw new Error('sin red');
      return falso;
    });
    await expect(c.cargar()).rejects.toThrow('sin red');
    expect(c.estado()).toBe('fallo');
    expect(c.siEsta()).toBeNull();
    expect(await c.cargar()).toBe(falso);
    expect(veces).toBe(2);
    expect(c.estado()).toBe('lista');
  });

  it('alCargar avisa al cargar (y enseguida si ya cargó); dejar de oír lo quita', async () => {
    const c = crearCargadorFisica(async () => falso);
    const oidos: string[] = [];
    c.alCargar(() => oidos.push('a'));
    const dejar = c.alCargar(() => oidos.push('b'));
    dejar();
    await c.cargar();
    expect(oidos).toEqual(['a']);
    c.alCargar(() => oidos.push('c'));
    expect(oidos).toEqual(['a', 'c']);
  });

  it('terminada resuelve cuando la primera carga acaba, también si falla (el service worker la espera)', async () => {
    const bien = crearCargadorFisica(async () => falso);
    let fin = false;
    void bien.terminada().then(() => (fin = true));
    await Promise.resolve();
    expect(fin).toBe(false);
    await bien.cargar();
    await bien.terminada();
    const mal = crearCargadorFisica(async () => {
      throw new Error('sin red');
    });
    await mal.cargar().catch(() => {});
    await expect(mal.terminada()).resolves.toBeUndefined();
  });
});

describe('F14 · placa «Cargando la física…» (D-124)', () => {
  it('los textos de D-124', () => {
    expect(textoPlacaFisica('cargando')).toBe(TEXTO_CARGANDO_FISICA);
    expect(TEXTO_CARGANDO_FISICA).toBe('Cargando la física…');
    expect(textoPlacaFisica('fallo')).toBe(TEXTO_FALLO_FISICA);
    expect(TEXTO_FALLO_FISICA).toBe('No se pudo cargar la física. Revisa la conexión y vuelve a probar.');
    expect(TEXTO_VOLVER_TALLER).toBe('Volver al taller');
  });

  it('con teclado: Intro y Espacio pulsan «Volver al taller», Esc vuelve; las demás teclas pasan', () => {
    expect(accionDeTeclaPlaca('Enter')).toBe('pulsar');
    expect(accionDeTeclaPlaca('NumpadEnter')).toBe('pulsar');
    expect(accionDeTeclaPlaca('Space')).toBe('pulsar');
    expect(accionDeTeclaPlaca('Escape')).toBe('volver');
    expect(accionDeTeclaPlaca('KeyW')).toBeNull();
  });
});
