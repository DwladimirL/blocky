// F9 (BL-T9-INTERFAZ): la cuenta de primer nivel (criterio 13, `Seleccion.md` § Cuenta de primer nivel) leída de las plantillas de la interfaz, con la regla
// del inventario (`informes/F9-inventario.md` § 1): controles a la vista en el taller en reposo; las piezas del catálogo (y Boceto, que es una) no cuentan.
// La e2e `tests/e2e/taller-f9.cjs` la cuenta en la app de verdad en 1280 × 800, 1024 × 1366 y 1366 × 1024.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contarControles } from '../../../src/ui/barra-contextual';
import { botonEncuadrar } from '../../../src/ui/camara-taller';
import { CATALOGO_F13 } from '../../../src/catalogo';
import { entradasDePaleta } from '../../../src/catalogo/paleta';
import { ID_PIEZA_BOCETO } from '../../../src/ui/interfaz';
import { htmlPaleta } from '../../../src/ui/paleta';

const leer = (f: string) => readFileSync(f, 'utf8');
const INTERFAZ = leer('src/ui/interfaz.ts');
/** F20 (D-192): la cabecera del panel derecho, con el único control que se ve sin nada elegido. */
const HTML_CABECERA = entre(leer('src/ui/inspector/panel.ts'), 'export const HTML_CABECERA', '`;');
const CAMARA = leer('src/ui/camara-taller.ts');

/** Un trozo de plantilla entre dos marcas del fuente. */
function entre(texto: string, desde: string, hasta: string): string {
  const i = texto.indexOf(desde);
  const j = texto.indexOf(hasta, i + desde.length);
  if (i < 0 || j < 0) throw new Error(`no está ${desde}`);
  return texto.slice(i, j + hasta.length);
}

const BARRA = entre(INTERFAZ, '<header class="bl-barra">', '</header>');
const COLUMNA = entre(CAMARA, '<div class="bl-camara-taller__columna">', '</div>');

describe('primer nivel: 12 (antes 23)', () => {
  it('barra superior: ↶ · ↷ · Lógica · Planos · Probar ▶ a la vista (Vía la pone modo-via.ts); «◀ Taller» escondido en el taller', () => {
    expect(contarControles(BARRA)).toBe(5);
    expect(BARRA).toMatch(/data-accion="subirNivel"[^>]*hidden/);
    expect(leer('src/perezoso/botones-mundo.ts')).toMatch(/data-prueba="boton-via"/);
  });

  it('↶ ↷ en la barra, a la izquierda de Lógica', () => {
    expect(BARRA.indexOf('data-accion="deshacer"')).toBeLessThan(BARRA.indexOf('data-accion="logica"'));
    expect(BARRA.indexOf('data-accion="rehacer"')).toBeLessThan(BARRA.indexOf('data-accion="logica"'));
  });

  it('paleta: solo piezas, Boceto primero; ninguna de las 9 herramientas ni el historial', () => {
    const paleta = entre(INTERFAZ, '<nav class="bl-paleta"', '</nav>');
    expect(paleta).not.toMatch(/data-herramienta=/);
    expect(paleta).not.toMatch(/data-accion="(?:deshacer|rehacer)"/);
    // F18 (D-166): la lista la arma `htmlPaleta`, con el catálogo por grupos.
    const lista = htmlPaleta(entradasDePaleta(CATALOGO_F13.piezas), { enMesa: false, icono: () => '' });
    expect(lista).not.toMatch(/data-(?:herramienta|accion)=/);
    expect(lista.match(/data-pieza="([^"]+)"/)![1]).toBe(ID_PIEZA_BOCETO);
    expect(ID_PIEZA_BOCETO).toBe('boceto');
  });

  it('columna de vista: Encuadrar · Vistas (Capas la suma capas.ts); Enfocar, Ver todo y Duplicar ya no están', () => {
    expect(contarControles(COLUMNA)).toBe(2);
    expect(COLUMNA).toMatch(/data-prueba="encuadrar"/);
    expect(CAMARA).not.toMatch(/data-boton="(?:duplicar|copiar|pegar|verTodo|enfocar)"/);
    expect(leer('src/perezoso/capas-boton.ts')).toMatch(/bl-camara-taller__columna/);
  });

  it('Encuadrar: lo elegido (F) o todo (Inicio)', () => {
    expect(botonEncuadrar(true)).toBe('enfocar');
    expect(botonEncuadrar(false)).toBe('verTodo');
    expect(botonEncuadrar(null)).toBe('verTodo');
  });

  it('la suma da 12: barra 4 + historial 2 + Buscar y Árbol 2 + columna 3 + stats 1', () => {
    const barra = contarControles(BARRA) - 2 + 1; // sin ↶ ↷, con Vía
    const historial = 2;
    // F20 (D-188, `ArbolPiezas.md`): la pestaña activa es el campo de buscar de su lista y la otra un botón. «Mis piezas» es la primera fila de la lista de Piezas.
    const pestanas = (leer('src/ui/paleta.ts').match(/<input /g) ?? []).length + (leer('src/ui/paleta.ts').match(/data-izq="arbol"/g) ?? []).length;
    const columna = contarControles(COLUMNA) + 1; // + Capas
    const stats = (HTML_CABECERA.match(/class="bl-stats__titulo"/g) ?? []).length;
    expect({ barra, historial, pestanas, columna, stats }).toEqual({ barra: 4, historial: 2, pestanas: 2, columna: 3, stats: 1 });
    expect(barra + historial + pestanas + columna + stats).toBe(12);
  });
});

describe('salir siempre igual: «◀ Taller»', () => {
  it('es el primer control de la barra (arriba a la izquierda) y pasa por la acción abstracta `subirNivel`', () => {
    expect(BARRA.indexOf('data-accion="subirNivel"')).toBeLessThan(BARRA.indexOf('bl-marca'));
    expect(INTERFAZ).toMatch(/this\.acciones\.pulsar\('subirNivel'\)/);
  });

  it('se ve en Lógica (en la prueba está el del HUD, D-179); sin quien oiga `subirNivel`, vuelve de la prueba', () => {
    expect(INTERFAZ).toMatch(/this\.subir\.hidden = enPrueba \|\| !\(this\.logicaAbierta \|\| this\.subirPedido\)/);
    expect(INTERFAZ).toMatch(/if \(this\.raiz\.dataset\.modo === 'manejo'\) return this\.acciones\.volver\(\)/);
  });
});

describe('tres herramientas, desde la barra contextual', () => {
  it('las hojas usan la cabecera común con ✕ y las pestañas del contrato', () => {
    for (const f of ['src/ui/panel-forma.ts', 'src/ui/panel-esculpir.ts', 'src/ui/panel-unir.ts', 'src/ui/panel-boceto.ts']) expect(leer(f)).toMatch(/htmlCabezaHoja\(/);
    expect(leer('src/ui/panel-forma.ts')).toMatch(/herramienta: 'modelar'/);
    expect(leer('src/ui/panel-unir.ts')).toMatch(/herramienta: 'conectar'/);
  });

  it('nada de colores escritos a mano en el CSS nuevo: todo sale de tokens', () => {
    const css = leer('src/ui/barra-contextual.css');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    for (const t of ['--barra-ctx', '--eje-x', '--eje-y', '--eje-z', '--touch-min', '--accent']) expect(css).toContain(t);
  });
});
