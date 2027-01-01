// F24 (`MotorPropio.md`, M1 a M5): «Mis motores» y «Todos los motores». Lo escrito por otro sale como texto, nunca como HTML.
import { describe, expect, it } from 'vitest';
import { deFabrica, familiaDe, formaDe, guardadoDe, listas, misMotores, traer, copiaDe } from '../../../src/ui/motor-propio/datos';
import { CUANTOS_DE_FABRICA, cuadra, detalleDe, entradaDe, htmlGrupo, htmlTodos } from '../../../src/ui/motor-propio/paleta';
import { textoDeMotor } from '../../../src/contratos/motor-propio';
import { guardarMios } from '../../../src/taller-motores/guardados';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { CLAVE_RECADO } from '../../../src/taller-motores/recado';
import { CLAVE_DEL_RECADO, CLAVE_VUELTA, seVuelve } from '../../../src/ui/motor-propio/vuelta';

const almacen = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const de = (id: string, nombre: string) => normalizar({ ...structuredClone(DE_FABRICA.find((d) => d.id === id)!.config), nombre });
const conMios = () => {
  const a = almacen();
  guardarMios(a, [de('rotativo', 'Rotativo de dos'), de('v8-cruzado', 'Mi V8 bravo')]);
  return a;
};
const MALO = '<img src=x onerror=alert(1)>';

describe('la lista de motores', () => {
  it('el botón dice cuántos hay sin bajar los de fábrica, y la cuenta es la verdadera', () => {
    expect(CUANTOS_DE_FABRICA).toBe(DE_FABRICA.length);
    expect(htmlGrupo('lleno', misMotores(conMios()), 2)).toContain(String(CUANTOS_DE_FABRICA + 2));
  });

  it('el guardado más nuevo va primero, con su potencia y su peso', () => {
    const [primero] = misMotores(conMios());
    expect(primero).toMatchObject({ id: 'mio:Mi V8 bravo', nombre: 'Mi V8 bravo' });
    expect(detalleDe(primero!)).toBe('512 hp · 200 kg');
  });

  it('vacía y sin almacén dicen qué hacer', () => {
    expect(htmlGrupo('vacio', [], 0)).toContain('Aún no has guardado ninguno.');
    expect(htmlGrupo('sin-almacen', [], 0)).toContain('Este navegador no deja guardar. Pega un motor o usa los de fábrica.');
  });

  it('cada motor de fábrica tiene forma y familia, y las familias suman el total', () => {
    const l = listas(conMios(), true);
    const cuenta = new Map<string, number>();
    for (const d of DE_FABRICA) {
      expect(formaDe(d.config)).toBeTruthy();
      const f = familiaDe(d.config);
      cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
    }
    expect([...cuenta.values()].reduce((a, b) => a + b, 0)).toBe(DE_FABRICA.length);
    expect(Object.keys(l.familias).sort()).toEqual([...cuenta.keys()].sort());
    expect(htmlTodos(l, null, '')).toContain(`De fábrica · ${DE_FABRICA.length}`);
  });

  it('el filtro y lo escrito se juntan', () => {
    const l = listas(conMios(), true);
    const html = htmlTodos(l, 'sin-valvulas', '');
    expect(html).toContain('Rotativo de dos');
    expect(html).not.toContain('Mi V8 bravo');
    const v8 = misMotores(conMios())[0]!;
    expect([cuadra(v8, 'v8', l.familias), cuadra(v8, 'BRAVO', l.familias), cuadra(v8, 'rotativo', l.familias)]).toEqual([true, true, false]);
  });

  it('un nombre con HTML sale como texto en la lista, en el grupo y en el buscador', () => {
    const a = almacen();
    guardarMios(a, [{ ...de('v8-cruzado', 'x'), nombre: MALO }]);
    const l = listas(a, false);
    for (const html of [htmlGrupo('lleno', l.mios, 1), htmlTodos(l, null, '')]) expect(html).not.toContain('<img');
    expect(entradaDe(l.mios[0]!).icono).not.toContain('<img');
  });
});

describe('tomar y pegar un motor', () => {
  it('uno de Mis motores sale como copia y recuerda de cuál salió; uno de fábrica, no', () => {
    const a = conMios();
    expect(copiaDe(a, 'mio:Mi V8 bravo')?.origen?.nombre).toBe('Mi V8 bravo');
    expect(copiaDe(a, deFabrica()[0]!.id)?.origen).toBeUndefined();
    expect(copiaDe(a, 'mio:ya no está')).toBeNull();
    expect(guardadoDe(a, 'Mi V8 bravo')?.config.nombre).toBe('Mi V8 bravo');
  });
  it('pega lo de «Copiar motor» y rechaza lo demás', () => {
    const a = conMios();
    const m = copiaDe(a, 'mio:Mi V8 bravo')!;
    expect(traer(almacen(), textoDeMotor({ ...m, config: { ...m.config, nombre: 'Prestado' } }))).toMatchObject({ ok: true, id: 'mio:Prestado' });
    for (const malo of ['hola', '{}', '[1,2', '{"formato":"otro"}']) expect(traer(almacen(), malo).ok).toBe(false);
  });
});

describe('volver del taller de motores', () => {
  it('se vuelve si se salió de aquí o si dejó un motor, y se pregunta una vez', () => {
    expect(CLAVE_DEL_RECADO).toBe(CLAVE_RECADO);
    const a = almacen();
    expect(seVuelve(a)).toBe(false);
    a.setItem(CLAVE_VUELTA, '1');
    expect([seVuelve(a), seVuelve(a)]).toEqual([true, false]);
    a.setItem(CLAVE_RECADO, JSON.stringify({ para: 'carro', motor: {}, pieza: null, vehiculo: '' }));
    expect(seVuelve(a)).toBe(true);
    a.setItem(CLAVE_RECADO, JSON.stringify({ para: 'taller', motor: {}, pieza: null, vehiculo: '' }));
    expect(seVuelve(a)).toBe(false);
    expect(seVuelve(null)).toBe(false);
  });
});
