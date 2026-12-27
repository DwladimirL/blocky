// F8 (BL-T8-EDITOR-VIA): el HTML de la pantalla del modo «Vía» (puro) y el aviso de mecanismos rígidos (D-78).
import { describe, expect, it } from 'vitest';
import { OVALO_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { RADIO_MIN_M } from '../../../src/contratos/rieles';
import { EditorVia } from '../../../src/rieles/editor-via';
import { chipsDe } from '../../../src/editor/modo-via';
import { colorFila, htmlHojaVia, htmlPaletaVia, htmlStatsVia, resumenVia, textoAvisoRigidos, vistaDe } from '../../../src/ui/modo-via';

describe('hoja del modo «Vía»', () => {
  it('V1 vacía, V2 colocando con forma y pie, V3 con aviso y Encajar, V8 quitar', () => {
    const ed = new EditorVia();
    expect(htmlHojaVia(vistaDe(ed))).toContain('Arma la vía de tu tren');
    ed.elegir('curva');
    const v2 = htmlHojaVia(vistaDe(ed));
    for (const t of ['Curva · 90°', 'data-via="angulo-15"', 'data-via="girar-menos"', 'data-via="girar-mas"', 'data-via="colocar"', 'antes', 'después']) expect(v2).toContain(t);
    expect(v2).not.toContain('data-via="encajar"');
    ed.colocar();
    ed.elegir('recto');
    ed.apuntar([20, 0, 20]);
    const v3 = vistaDe(ed);
    expect(v3.estado).toBe('aviso');
    const h3 = htmlHojaVia(v3);
    expect(h3).toContain('No conecta');
    expect(h3).toContain('del extremo libre');
    expect(h3).toContain('data-via="encajar"');
    ed.reemplazar(OVALO_EJEMPLO);
    ed.elegir('quitar');
    ed.apuntar([0, 0.5, 5]);
    expect(htmlHojaVia(vistaDe(ed))).toContain('Quitar Recto · la vía queda abierta en 2 extremos');
  });

  it('la fila de radio se pinta roja si la curva pasa bajo RADIO_MIN_M, y verde si deja de pasar', () => {
    const c = (valor: number) => ({ nombre: 'Radio mín.', valor, unidad: 'm', estimada: true, decimales: 1, queLaMueve: 'x' });
    expect(colorFila('radioMin', c(RADIO_MIN_M + 1), c(RADIO_MIN_M - 0.5))).toBe('bl-peor');
    expect(colorFila('radioMin', c(RADIO_MIN_M - 0.5), c(RADIO_MIN_M + 1))).toBe('bl-mejor');
    expect(colorFila('largo', c(1), c(2))).toBe('');
  });

  it('la paleta trae Recto, Curva, Pendiente y Quitar; los stats, las cuatro cifras con unidad; el resumen dice «cerrada ✓»', () => {
    const p = htmlPaletaVia();
    for (const t of ['tramo-recto', 'tramo-curva', 'tramo-pendiente', 'via-quitar', 'via-deshacer']) expect(p).toContain(t);
    const ed = new EditorVia(OVALO_EJEMPLO);
    const v = vistaDe(ed);
    const s = htmlStatsVia(v);
    for (const t of ['Vía', 'Radio mín.', 'Pendiente máx.', 'Tramos']) expect(s).toContain(t);
    expect(resumenVia(v)).toMatch(/^8 tramos · [\d,]+ m · cerrada ✓$/);
  });

  it('chips: el fantasma dice «Encaja ✓», cada tramo que no guía su cifra, y las pendientes su %', () => {
    const ed = new EditorVia(OVALO_EJEMPLO);
    expect(chipsDe(ed, null).filter((c) => c.clase === 'pendiente')).toHaveLength(2);
    ed.elegir('quitar');
    ed.quitar('b');
    ed.elegir('recto');
    ed.apuntar([0, 0.5, 4]);
    expect(chipsDe(ed, ed.fantasma())[0]).toMatchObject({ texto: 'Encaja ✓', clase: 'encaja' });
    ed.apuntar([3, 0, 4]);
    expect(chipsDe(ed, ed.fantasma())[0]!.texto).toMatch(/^No conecta · [\d,]+ m$/);
  });
});

describe('aviso de mecanismos rígidos (D-78)', () => {
  it('dice cuántos quedan rígidos y qué hacer; con 0 no hay aviso', () => {
    expect(textoAvisoRigidos(0)).toBe('');
    expect(textoAvisoRigidos(1)).toContain('1 mecanismo queda rígido');
    expect(textoAvisoRigidos(3)).toContain('3 mecanismos quedan rígidos');
    expect(textoAvisoRigidos(2)).toContain('toca la pieza para ver por qué');
    expect(textoAvisoRigidos(2, true)).toContain('Más → Soltar los mecanismos');
  });
});
