// F12 (BL-T12-MODO, `ModoEscenario.md`): el HTML puro de la pestaña Objetos, la hoja Ajustar, «Mis escenarios» y el botón «Mundo» del modo Vía.
import { describe, expect, it } from 'vitest';
import { elementoDeFicha, cifrasEscenario } from '../../../../src/escenarios/editor-escenario';
import {
  fechaCorta,
  htmlBandaAviso,
  htmlHojaAjustar,
  htmlHojaColocar,
  htmlHojaEscenarios,
  htmlPaletaObjetos,
  htmlStatsEscenario,
  textoImportado,
  textoNoImportado,
  textoPista,
  type VistaMisEscenarios,
} from '../../../../src/ui/modo-escenario';
import { htmlBotonMundo, htmlPestanasMundo } from '../../../../src/ui/modo-via';

const mis = (o: Partial<VistaMisEscenarios> = {}): VistaMisEscenarios => ({
  estado: 'lleno',
  terreno: 'Pista de pruebas',
  filas: [
    { id: 'a', nombre: 'Rampa con cajas', objetos: 6, actualizado: '2026-12-18T17:20:00' },
    { id: 'b', nombre: 'Bolos', objetos: 1, actualizado: '2026-12-17T09:05:00' },
    { id: 'c', nombre: 'Viejo', objetos: 3, actualizado: '2026-12-01T09:05:00' },
  ],
  abierto: 'a',
  elegida: 'a',
  menu: null,
  renombrando: null,
  confirmarBorrar: null,
  aviso: null,
  sinGuardar: false,
  ahoraIso: '2026-12-18T18:00:00',
  ...o,
});

describe('Mundo con y sin f12', () => {
  it('sin f12 el botón sigue siendo «Vía» (ES0); con f12 se llama «Mundo»', () => {
    const viejo = htmlBotonMundo(false);
    expect(viejo).toContain('data-prueba="boton-via"');
    expect(viejo).toContain('data-modo-boton="via"');
    expect(viejo).toContain('>Vía</span>');
    expect(viejo).not.toContain('Mundo');
    const nuevo = htmlBotonMundo(true);
    expect(nuevo).toContain('data-prueba="boton-via"');
    expect(nuevo).toContain('>Mundo</span>');
    expect(nuevo).toContain('(V)');
  });
  it('las pestañas Vía · Objetos marcan la activa', () => {
    const h = htmlPestanasMundo('objetos');
    expect(h).toMatch(/data-pestana-mundo="objetos"[^>]*aria-selected="true"/);
    expect(h).toMatch(/data-pestana-mundo="via"[^>]*aria-selected="false"/);
  });
});

describe('pestaña Objetos', () => {
  it('la paleta trae Caja suelta, Pelota, Cinta, Empujador y Quitar, con las pestañas', () => {
    const p = htmlPaletaObjetos();
    for (const t of ['Caja suelta', 'Pelota', 'Cinta', 'Empujador', 'Quitar', 'Deshacer']) expect(p).toContain(t);
    expect(p).toContain('data-objeto="suelto"');
    expect(p).toContain('data-objeto="cinematico"');
    expect(p).toContain('role="tablist"');
  });
  it('la pista vacía nombra el escenario abierto (ES1) y la llena invita a tocar (ES2)', () => {
    expect(textoPista({ estado: 'vacio', nombre: 'Rampa con cajas', elegido: null })).toContain('“Rampa con cajas”');
    expect(textoPista({ estado: 'lleno', nombre: 'x', elegido: null })).toContain('Toca un objeto');
  });
  it('la hoja de colocar (ES3) muestra Sueltos y Masa suelta antes → después y Colocar', () => {
    const antes = cifrasEscenario([]);
    const f = elementoDeFicha('caja', 'fantasma', [0, 0, 0]);
    const h = htmlHojaColocar({ herramienta: 'caja', fantasma: f, antes, despues: cifrasEscenario([f]), motivo: null });
    expect(h).toContain('Caja suelta');
    expect(h).toContain('Si la colocas aquí');
    expect(h).toContain('Sueltos');
    expect(h).toContain('Masa suelta');
    expect(h).toContain('▲');
    expect(h).toContain('data-esc="colocar"');
  });
});

describe('Ajustar (ES4–ES7)', () => {
  it('caja suelta: Forma, Masa, Lado en mm, Fricción 0–2 y Rebote 0–1, y la línea de ayuda', () => {
    const h = htmlHojaAjustar(elementoDeFicha('caja', 'c', [0, 0, 0]));
    expect(h).toContain('data-esc="forma-caja"');
    expect(h).toMatch(/aria-checked="true" data-esc="forma-caja"/);
    expect(h).toContain('500 <span class="bl-cifra__unidad">mm');
    expect(h).toMatch(/data-esc-rango="friccion"[^>]*max="2"/);
    expect(h).toMatch(/data-esc-rango="rebote"[^>]*max="1"/);
    expect(h).toContain('Masa: más pesa, más cuesta empujarla.');
  });
  it('pelota: esfera elegida y rebote 0,8', () => {
    const h = htmlHojaAjustar(elementoDeFicha('pelota', 'p', [0, 0, 0]));
    expect(h).toMatch(/aria-checked="true" data-esc="forma-esfera"/);
    expect(h).toMatch(/data-esc-rango="rebote"[^>]*value="0.8"/);
  });
  it('empujador: A → B, Recorrido 4,0 m, Ida 8,0 s, Velocidad, Va y vuelve y ＋ Punto', () => {
    const h = htmlHojaAjustar(elementoDeFicha('empujador', 'm', [0, 0, 0]));
    expect(h).toContain('>A</span> → <span class="bl-esc-letra">B</span>');
    expect(h).toContain('Recorrido <strong>4,0 m</strong>');
    expect(h).toContain('Ida <strong>8,0 s</strong>');
    expect(h).toContain('Va y vuelve ✓');
    expect(h).toContain('＋ Punto');
  });
  it('cinta: Velocidad, Sentido, Largo y Fricción', () => {
    const h = htmlHojaAjustar(elementoDeFicha('cinta', 'k', [0, 0, 0]));
    for (const t of ['Velocidad', 'Adelante ▸', 'Largo', 'Fricción']) expect(h).toContain(t);
  });
  it('los stats del escenario llevan unidad y «—» con motivo', () => {
    const h = htmlStatsEscenario(cifrasEscenario([]));
    expect(h).toContain('Masa suelta');
    expect(h).toContain('—');
    expect(h).toContain('no hay objetos sueltos');
  });
});

describe('Mis escenarios (ES8–ES13)', () => {
  it('lleno: una fila por escenario, la abierta marcada, Importar y Exportar, ＋ Nuevo y Abrir', () => {
    const h = htmlHojaEscenarios(mis());
    expect(h.match(/data-esc="menu"/g)).toHaveLength(3);
    expect(h).toContain('bl-esc-fila--abierta');
    expect(h).toContain('6 objetos · hoy 17:20');
    expect(h).toContain('ayer 09:05');
    for (const t of ['Importar .json', 'Exportar .json', '＋ Nuevo', 'Abrir', 'se guardan solos']) expect(h).toContain(t);
  });
  it('vacío: el texto del contrato y Exportar y Abrir desactivados', () => {
    const h = htmlHojaEscenarios(mis({ estado: 'vacio', filas: [], abierto: null, elegida: null }));
    expect(h).toContain('Aún no hay escenarios en este terreno.');
    expect(h).toMatch(/data-esc="exportar"[^>]*disabled/);
    expect(h).toMatch(/data-esc="abrir"[^>]*disabled/);
  });
  it('carga: tres filas esqueleto y «Abriendo tus escenarios…»', () => {
    const h = htmlHojaEscenarios(mis({ estado: 'carga', filas: [] }));
    expect(h).toContain('Abriendo tus escenarios…');
    expect(h.match(/bl-esc-fila--esqueleto/g)).toHaveLength(3);
  });
  it('confirmar borrar: alertdialog con el texto, Cancelar y Borrar', () => {
    const h = htmlHojaEscenarios(mis({ confirmarBorrar: { id: 'a', nombre: 'Rampa con cajas' } }));
    expect(h).toContain('role="alertdialog"');
    expect(h).toContain('¿Borrar «Rampa con cajas»? Se borra de este navegador. Si no lo exportaste, no vuelve.');
    expect(h).toContain('data-esc="borrar-si"');
  });
  it('sin IndexedDB: la línea de aviso con data-sin-guardar', () => {
    const h = htmlHojaEscenarios(mis({ sinGuardar: true }));
    expect(h).toContain('data-sin-guardar');
    expect(h).toContain('Este navegador no deja guardar.');
  });
  it('menú ⋯ con Renombrar, Duplicar y Borrar; renombrar pone un campo', () => {
    expect(htmlHojaEscenarios(mis({ menu: 'b' }))).toMatch(/Renombrar[\s\S]*Duplicar[\s\S]*Borrar/);
    expect(htmlHojaEscenarios(mis({ renombrando: 'b' }))).toContain('data-esc-renombrar="b"');
  });
  it('importar con objetos mal armados dice cuántos entraron y por qué (ES11)', () => {
    const t = textoImportado('Rampa larga', 5, [
      { indice: 1, motivo: 'masa no positiva' },
      { indice: 4, motivo: 'forma desconocida (cubo)' },
    ]);
    expect(t).toBe('Se importó «Rampa larga» con 5 de 7 objetos. 2 venían mal armados y se dejaron fuera: masa no positiva y forma desconocida (cubo).');
    expect(textoImportado('X', 2, [])).toBe('Se importó «X» con 2 de 2 objetos.');
    expect(textoNoImportado('el archivo no es un escenario de Blocky')).toContain('No se importó nada');
  });
  it('fechas cortas', () => {
    expect(fechaCorta('2026-12-01T09:05:00', '2026-12-18T18:00:00')).toMatch(/1 dic/);
    expect(fechaCorta('basura', '2026-12-18T18:00:00')).toBe('—');
  });
});

describe('banda de avisos', () => {
  it('título, cifra, +N, ⌄ y «Qué hacer» al abrir', () => {
    const a = { tipo: 'cayo-fuera' as const, clave: 'k', titulo: 'La caja 1 cayó fuera del mundo.', cifra: 'Se quitó.', queHacer: 'Reinicia.' };
    expect(htmlBandaAviso(a, 2, false)).toContain('aria-label="Ver 2 avisos más"');
    expect(htmlBandaAviso(a, 0, false)).not.toContain('bl-aviso12__que');
    expect(htmlBandaAviso(a, 0, true)).toContain('<strong>Qué hacer:</strong> Reinicia.');
  });
});
