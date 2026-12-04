// BL-T5-TEXTO · la ayuda con ejemplos (con las piezas del vehículo actual) y la fila de símbolos del teclado del teléfono.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { textoABloques } from '../../../src/logica/lenguaje';
import { ejemplosTexto, insertarEjemplo, insertarEnCursor, teclasAccesorio } from '../../../src/editor/logica/texto';
import { BRAZO_EJEMPLO, CARRO_CON_NOMBRES_EJEMPLO, CARRO_EJEMPLO, def, VEHICULO_CON_ALETA_EJEMPLO } from './ayuda';

describe('ayuda con ejemplos', () => {
  it('tres ejemplos: el alerón de RD-20, la secuencia del brazo y uno con modos', () => {
    expect(ejemplosTexto(BRAZO_EJEMPLO, def).map((e) => e.id)).toEqual(['aleron', 'secuencia', 'modos']);
  });
  it('nombran las piezas del vehículo actual y, con ellas, se traducen sin errores', () => {
    const ej = ejemplosTexto(BRAZO_EJEMPLO, def);
    expect(ej.find((e) => e.id === 'secuencia')!.lineas.join('\n')).toBe(
      'cuando tecla 5: Tornamesa a 45°\ncuando tecla 5 y Tornamesa llegó: Codo a -30°\ncuando tecla 5 y Codo llegó, después de 1 s: Extensión a 0,5 m',
    );
    for (const e of ej) {
      expect(e.falta).toBeNull();
      expect(textoABloques(insertarEjemplo('', e), BRAZO_EJEMPLO, def).ok).toBe(true);
    }
    const aleron = ejemplosTexto(VEHICULO_CON_ALETA_EJEMPLO, def)[0]!;
    expect(aleron.lineas).toEqual(['cuando tecla 2 o modo sport: Aleta a 30°', 'cuando velocidad > 200 km/h, hasta bajar de 190 km/h: Aleta a 70°']);
    expect(ejemplosTexto(CARRO_CON_NOMBRES_EJEMPLO, def)[2]!.lineas[1]).toContain('Motor a (si modo turbo');
  });
  it('sin la pieza que piden, dicen cuál falta y dejan «???» (que no se aplica)', () => {
    const [aleron, secuencia] = ejemplosTexto(CARRO_EJEMPLO, def);
    expect(aleron!.falta).toMatch(/bisagra con motor/);
    expect(secuencia!.falta).toMatch(/dos actuadores/);
    expect(aleron!.lineas[0]).toContain('???');
  });
  it('insertar suma los modos a la línea «modos:» que ya hay, sin repetir ni crear otra', () => {
    let t = '';
    for (const e of ejemplosTexto(BRAZO_EJEMPLO, def)) t = insertarEjemplo(t, e);
    expect(t.split('\n').filter((l) => l.startsWith('modos:'))).toEqual(['modos: normal, sport, eco, turbo']);
    expect(textoABloques(t, BRAZO_EJEMPLO, def).ok).toBe(true);
    expect(insertarEjemplo('modos: Sport # mío\ncuando tecla 1: Codo a 10°', ejemplosTexto(BRAZO_EJEMPLO, def)[0]!).split('\n')[0]).toBe('modos: Sport, normal # mío');
  });
});

describe('teclado y toque', () => {
  it('la fila de símbolos trae primero las piezas (entre comillas si hace falta) y después °, km/h, m, s, %, :, >, <, ", y, llegó', () => {
    const t = teclasAccesorio(CARRO_CON_NOMBRES_EJEMPLO, def);
    const fijas = t.filter((x) => !x.nombre).map((x) => x.texto);
    expect(fijas).toEqual(['°', 'km/h', 'm', 's', '%', ':', '>', '<', '"', 'y', 'llegó']);
    expect(t.findIndex((x) => !x.nombre)).toBeGreaterThan(0);
    expect(t.find((x) => x.texto === 'Rueda 1')!.inserta.trim()).toBe('"Rueda 1"');
  });
  it('insertar en el cursor no deja dos espacios seguidos y deja el cursor detrás', () => {
    expect(insertarEnCursor('cuando tecla 2: Aleta a 30', 26, 26, '°')).toEqual({ texto: 'cuando tecla 2: Aleta a 30°', cursor: 27 });
    expect(insertarEnCursor('cuando velocidad ', 17, 17, ' > ')).toEqual({ texto: 'cuando velocidad > ', cursor: 19 });
    expect(insertarEnCursor('cuando tecla 5 y Codo', 21, 21, ' llegó')).toEqual({ texto: 'cuando tecla 5 y Codo llegó', cursor: 27 });
    expect(insertarEnCursor('ab', 0, 2, 'x')).toEqual({ texto: 'x', cursor: 1 });
  });
  it('el área de texto es un <textarea>: `src/entrada/` ignora sus teclas (ninguna tecla de juego mientras se escribe)', () => {
    const ui = readFileSync('src/ui/logica/texto-logica.ts', 'utf8');
    expect(ui).toMatch(/el\('textarea'/);
    const entrada = readFileSync('src/entrada/entrada.ts', 'utf8');
    expect(entrada).toMatch(/tagName === 'TEXTAREA'/);
  });
});

it('ningún `eval(` ni `new Function` en src/ (criterio 8)', () => {
  const malos: string[] = [];
  const andar = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) andar(p);
      else if (/\.(ts|js)$/.test(e.name) && /\beval\(|new Function/.test(readFileSync(p, 'utf8'))) malos.push(p);
    }
  };
  andar('src');
  expect(malos).toEqual([]);
});
