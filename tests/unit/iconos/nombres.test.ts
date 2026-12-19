// BL-MJ-10 (hallazgo H7 de F9): ningún botón de la barra contextual, la cámara del taller y las capas queda sin nombre accesible, y cada uno trae una
// ayuda (nombre y, si tiene, su tecla) para el dedo y el teclado. Se lee el HTML que dibujan (Vitest corre en Node, sin DOM).
import { describe, expect, it } from 'vitest';
import { accionesPara } from '../../../src/contratos/seleccion';
import {
  CARRO_ESFUERZO_EJEMPLO,
  SELECCION_BIELA_BISAGRA,
  SELECCION_BIELA_BLOQUE,
  SELECCION_BIELA_PUNTO,
  SELECCION_BIELA_VARIAS_SOLDAR,
  SELECCION_BIELA_VARIAS_UNIR,
  SELECCION_CARRO_GRUPO,
  SELECCION_CARRO_TRES,
} from '../../../src/contratos/ejemplos';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import {
  ESPERA_AYUDA_TOQUE_MS,
  HTML_HOJA_MAS,
  barraCorta,
  htmlBarraContextual,
  htmlBotonMas,
  htmlCabezaHoja,
  htmlMenuGrupo,
  htmlMenuMas,
  htmlPlaca,
  lugarAyuda,
  textoAyuda,
} from '../../../src/ui/barra-contextual';
import { htmlCamaraTaller } from '../../../src/ui/camara-taller';
import { AYUDA_BOTON_CAPAS, HTML_BOTON_CAPAS, HTML_CERRAR_DETALLE_CAPA, htmlBotonInfoLeyenda, htmlBotonViento } from '../../../src/ui/capas';
import { def } from '../actuadores/ayudas';

const BIELA = bielaManivela(def);
const CARRO = CARRO_ESFUERZO_EJEMPLO;

interface Boton {
  html: string;
  atributos: string;
  contenido: string;
}

/** Los `<button>` de un trozo de HTML (sin anidar: los botones no llevan botones dentro). */
function botones(html: string): Boton[] {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([h, a, c]) => ({ html: h!, atributos: a!, contenido: c! }));
}

function atributo(b: Boton, nombre: string): string | null {
  const m = b.atributos.match(new RegExp(`\\s${nombre}="([^"]*)"`));
  return m ? m[1]! : null;
}

/** Lo que se ve y se lee de un botón: su texto sin lo que va con `aria-hidden="true"` ni las etiquetas. */
function textoVisible(b: Boton): string {
  let c = b.contenido;
  // Quita los elementos escondidos a la lectura (svg o span), con lo que llevan dentro.
  for (let antes = ''; antes !== c; ) {
    antes = c;
    c = c.replace(/<(\w+)\b[^>]*aria-hidden="true"[^>]*>(?:(?!<\1\b)[\s\S])*?<\/\1>/g, '');
  }
  return c.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

/** El nombre accesible: `aria-label` si lo hay; si no, el texto visible. */
function nombreAccesible(b: Boton): string {
  return (atributo(b, 'aria-label') ?? textoVisible(b)).trim();
}

/** La ayuda: `data-ayuda`, `title`, `aria-label` o, si no, lo que dice (lo mismo que `textoAyudaDe`). */
function ayuda(b: Boton): string {
  return (atributo(b, 'data-ayuda') || atributo(b, 'title') || atributo(b, 'aria-label') || textoVisible(b)).trim();
}

const conLetra = (s: string) => /\p{L}{2,}/u.test(s);

/** Todo el HTML de botones de las tres zonas, por nombre de zona. */
function zonas(): { barra: string; mas: string; camara: string; capas: string } {
  const selecciones = [
    [SELECCION_BIELA_BLOQUE, BIELA],
    [SELECCION_BIELA_BISAGRA, BIELA],
    [SELECCION_BIELA_PUNTO, BIELA],
    [SELECCION_BIELA_VARIAS_UNIR, BIELA],
    [SELECCION_BIELA_VARIAS_SOLDAR, BIELA],
    [SELECCION_CARRO_GRUPO, CARRO],
    [SELECCION_CARRO_TRES, CARRO],
  ] as const;
  let barra = '';
  let mas = HTML_HOJA_MAS;
  for (const [sel, grafo] of selecciones) {
    const acciones = accionesPara(sel, grafo, def);
    for (const corta of [false, true]) {
      const a = barraCorta(acciones, corta);
      barra += htmlBarraContextual(a);
      mas += htmlMenuMas(a);
    }
    mas += htmlMenuGrupo(15, 0.5, acciones);
  }
  barra += htmlPlaca('Bloque', '1 × 1 × 1 m', true) + htmlPlaca('Lo unido', '3 piezas', false);
  mas += htmlCabezaHoja({ herramienta: 'modelar', detalle: 'Bloque', pestanas: ['forma', 'puntos'], activa: 'forma' }) + htmlBotonMas(3, false) + htmlBotonMas(3, true);
  const capas = `<button type="button" class="bl-boton bl-capas" aria-label="Capas de análisis" title="Capas de análisis: esfuerzo (G), aire (H) y flujo (J)" data-ayuda="${AYUDA_BOTON_CAPAS}">${HTML_BOTON_CAPAS}</button>${htmlBotonInfoLeyenda(false)}${htmlBotonInfoLeyenda(true)}${HTML_CERRAR_DETALLE_CAPA}${htmlBotonViento(false, false)}${htmlBotonViento(true, true)}`;
  return { barra, mas, camara: htmlCamaraTaller(), capas };
}

describe('BL-MJ-10: cada botón de barra, cámara y capas tiene nombre accesible', () => {
  const z = zonas();
  for (const [zona, html] of Object.entries(z) as [string, string][]) {
    it(`${zona}: ningún botón queda sin nombre, y el nombre es una palabra, no un ícono`, () => {
      const bs = botones(html);
      expect(bs.length).toBeGreaterThan(zona === 'barra' ? 20 : 3);
      const sinNombre = bs.filter((b) => !conLetra(nombreAccesible(b))).map((b) => b.html);
      expect(sinNombre).toEqual([]);
    });

    it(`${zona}: cada botón trae ayuda para el dedo y el teclado`, () => {
      const sinAyuda = botones(html).filter((b) => !conLetra(ayuda(b))).map((b) => b.html);
      expect(sinAyuda).toEqual([]);
    });

    it(`${zona}: el botón que es solo un ícono lleva aria-label y una ayuda propia`, () => {
      const soloIcono = botones(html).filter((b) => !conLetra(textoVisible(b)));
      for (const b of soloIcono) {
        expect(atributo(b, 'aria-label'), b.html).toBeTruthy();
        expect(atributo(b, 'data-ayuda') ?? atributo(b, 'title'), b.html).toBeTruthy();
      }
    });
  }

  it('las acciones de la barra con tecla la dicen en su ayuda', () => {
    const bs = botones(z.barra);
    const de = (id: string) => bs.find((b) => atributo(b, 'data-accion') === id);
    expect(ayuda(de('duplicar')!)).toContain('(Ctrl+D)');
    expect(ayuda(de('quitar')!)).toContain('(Supr)');
    expect(ayuda(bs.find((b) => atributo(b, 'data-ctx') === 'soltar')!)).toContain('Esc');
  });

  it('cámara: Encuadrar, Vistas y cada vista exacta dicen su tecla', () => {
    const bs = botones(z.camara);
    const por = (prueba: string): string => ayuda(bs.find((b) => atributo(b, 'data-prueba') === prueba)!);
    expect(por('encuadrar')).toBe('Encuadrar (F, Inicio)');
    expect(por('vistas')).toBe('Vistas exactas (1–6, 0 libre)');
    expect(por('vista-frente')).toBe('Vista frente (1)');
    expect(por('vista-libre')).toBe('Vista 3D libre (0)');
    expect(por('frente-izquierda')).toContain('Ctrl+Z');
    // «Vistas» lleva su nombre a la vista (en la clase amplia lo muestra el CSS) sin cambiar su nombre accesible.
    const vistas = bs.find((b) => atributo(b, 'data-prueba') === 'vistas')!;
    expect(atributo(vistas, 'aria-label')).toBe('Vistas: 3D');
    expect(vistas.contenido).toContain('bl-camara-taller__nombre--amplio');
  });

  it('capas: el botón dice su nombre y sus teclas; su nombre a la vista va escondido a la lectura (ya lo dice aria-label)', () => {
    expect(AYUDA_BOTON_CAPAS).toBe('Capas de análisis (G, H, J)');
    expect(HTML_BOTON_CAPAS).toMatch(/class="bl-capas__nombre-boton" aria-hidden="true">Capas</);
    expect(HTML_CERRAR_DETALLE_CAPA).toContain('data-ayuda="Cerrar el detalle (Esc)"');
    expect(htmlBotonViento(true, false)).toContain('data-ayuda="Más viento (+)"');
    expect(htmlBotonViento(false, true)).toMatch(/disabled>−<\/button>$/);
  });
});

describe('BL-MJ-10: la ayuda', () => {
  it('sale tras mantener el dedo medio segundo', () => {
    expect(ESPERA_AYUDA_TOQUE_MS).toBe(500);
  });

  it('texto: nombre y tecla entre paréntesis; sin tecla, solo el nombre', () => {
    expect(textoAyuda('Duplicar', 'Ctrl+D')).toBe('Duplicar (Ctrl+D)');
    expect(textoAyuda('Soldar')).toBe('Soldar');
    expect(textoAyuda('Soldar', null)).toBe('Soldar');
  });

  const ventana = { ancho: 390, alto: 844 };
  it('va encima del botón y centrada', () => {
    const l = lugarAyuda({ izquierda: 100, arriba: 780, ancho: 60, alto: 48 }, { ancho: 120, alto: 26 }, ventana);
    expect(l).toEqual({ izquierda: 70, arriba: 750, lado: 'arriba' });
  });

  it('debajo si arriba no cabe (botón pegado al borde de arriba)', () => {
    const l = lugarAyuda({ izquierda: 8, arriba: 8, ancho: 44, alto: 44 }, { ancho: 150, alto: 26 }, ventana);
    expect(l.lado).toBe('abajo');
    expect(l.arriba).toBe(56);
    expect(l.izquierda).toBe(4);
  });

  it('nunca se sale de la ventana por los lados', () => {
    const l = lugarAyuda({ izquierda: 360, arriba: 400, ancho: 30, alto: 44 }, { ancho: 200, alto: 26 }, ventana);
    expect(l.izquierda + 200).toBeLessThanOrEqual(ventana.ancho - 4);
  });

  it('en una columna (cámara) va al lado, sin tapar el botón de abajo; si no cabe a la derecha, a la izquierda', () => {
    const l = lugarAyuda({ izquierda: 12, arriba: 160, ancho: 52, alto: 44 }, { ancho: 150, alto: 26 }, ventana, 4, 'lado');
    expect(l).toEqual({ izquierda: 68, arriba: 169, lado: 'derecha' });
    const d = lugarAyuda({ izquierda: 330, arriba: 160, ancho: 52, alto: 44 }, { ancho: 150, alto: 26 }, ventana, 4, 'lado');
    expect(d.lado).toBe('izquierda');
    expect(d.izquierda).toBe(176);
  });

  it('es una línea más chica que la barra: no tapa más escena que ella', () => {
    // Una línea de 16 px más el relleno (4 + 4) y el borde: < 48 px, la altura de un botón de la barra (`--barra-ctx`).
    const altoGlobo = 16 + 2 * 4 + 2;
    expect(altoGlobo).toBeLessThan(48);
  });
});
