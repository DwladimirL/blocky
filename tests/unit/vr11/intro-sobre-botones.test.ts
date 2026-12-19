// BL-VR-11: Intro y Espacio sobre un botón o un campo de la interfaz son de ese control; sobre el lienzo, del juego (Intro = «colocar»).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { conectarTeclado, EstadoEntrada, teclaEsDelControl, type DestinoTecla } from '../../../src/entrada/entrada';

/** Un nodo de mentira: su etiqueta y la cadena de padres que mira `closest`. */
function nodo(tagName: string, padre: (DestinoTecla & { atrib?: Record<string, string> }) | null = null, atrib: Record<string, string> = {}) {
  const n: DestinoTecla & { atrib: Record<string, string>; padre: typeof padre } = {
    tagName,
    atrib,
    padre,
    closest(selector: string) {
      const partes = selector.split(',').map((s) => s.trim());
      let x: typeof n | null = n;
      while (x) {
        for (const p of partes) {
          const m = /^([a-z]*)(?:\[([a-z-]+)(?:="([^"]*)")?\])?$/.exec(p);
          if (!m) continue;
          const [, tag, attr, val] = m;
          if (tag && x.tagName!.toLowerCase() !== tag) continue;
          if (attr && (val === undefined ? !(attr in x.atrib) : x.atrib[attr] !== val)) continue;
          return x;
        }
        x = x.padre as typeof n | null;
      }
      return null;
    },
  };
  return n;
}

const cuerpo = nodo('BODY');
const lienzo = nodo('CANVAS', cuerpo);
const barra = nodo('DIV', cuerpo);
const probar = nodo('BUTTON', barra);
const iconoDeProbar = nodo('SPAN', probar);
const campo = nodo('INPUT', barra);
const lista = nodo('SELECT', barra);
const rolBoton = nodo('DIV', barra, { role: 'button' });
const enlace = nodo('A', barra, { href: '#' });

describe('teclaEsDelControl (pura)', () => {
  it('Intro, Intro del teclado numérico y Espacio sobre un botón son del botón', () => {
    for (const t of ['Enter', 'NumpadEnter', 'Space']) expect(teclaEsDelControl(t, probar)).toBe(true);
  });
  it('vale también con el foco en algo dentro del botón (su ícono)', () => {
    expect(teclaEsDelControl('Enter', iconoDeProbar)).toBe(true);
  });
  it('vale para campos, listas, role="button" y enlaces', () => {
    for (const d of [campo, lista, rolBoton, enlace]) expect(teclaEsDelControl('Enter', d)).toBe(true);
    expect(teclaEsDelControl('Enter', { tagName: 'DIV', isContentEditable: true })).toBe(true);
  });
  it('sobre el lienzo, la página o un contenedor que no es control, Intro es del juego', () => {
    for (const d of [lienzo, cuerpo, barra, null]) expect(teclaEsDelControl('Enter', d)).toBe(false);
  });
  it('las demás teclas siguen siendo del juego aunque el foco esté en un botón', () => {
    for (const t of ['KeyR', 'ArrowUp', 'Escape', 'KeyV', 'Delete']) expect(teclaEsDelControl(t, probar)).toBe(false);
  });
});

describe('conectarTeclado corta Intro y Espacio sobre los controles', () => {
  type Oyente = (e: unknown) => void;
  let oyentes: Map<string, Oyente>;
  let soltar: () => void;
  let estado: EstadoEntrada;
  const g = globalThis as { document?: unknown; HTMLElement?: unknown };
  const docAntes = g.document;
  const htmlAntes = g.HTMLElement;

  beforeEach(() => {
    // Sin DOM en Node: «es un HTMLElement» = tiene etiqueta (así esCampo y focoLibre miran los nodos de mentira).
    g.HTMLElement = class { static [Symbol.hasInstance](x: unknown) { return !!x && typeof (x as DestinoTecla).tagName === 'string'; } };
    g.document = { body: cuerpo, documentElement: nodo('HTML'), visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    oyentes = new Map();
    const ventana = { addEventListener: (t: string, f: Oyente) => oyentes.set(t, f), removeEventListener: (t: string) => oyentes.delete(t) } as unknown as Window;
    estado = new EstadoEntrada();
    soltar = conectarTeclado(estado, ventana);
  });
  afterEach(() => {
    soltar();
    g.document = docAntes;
    g.HTMLElement = htmlAntes;
  });

  const tecla = (code: string, key: string, target: unknown) => {
    const e = { code, key, target, repeat: false, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    oyentes.get('keydown')!(e);
    return e;
  };

  it('Intro sobre «Probar ▶»: el navegador hace el clic (no se cancela) y no se coloca nada', () => {
    const e = tecla('Enter', 'Enter', probar);
    expect(e.defaultPrevented).toBe(false);
    expect(estado.leer(1).pulsados.colocar).toBe(false);
  });
  it('Espacio sobre un botón no frena ni se cancela', () => {
    const e = tecla('Space', ' ', probar);
    expect(e.defaultPrevented).toBe(false);
    expect(estado.leer(1).botones.frenar).toBe(false);
  });
  it('Intro en un campo no coloca', () => {
    tecla('Enter', 'Enter', campo);
    expect(estado.leer(1).pulsados.colocar).toBe(false);
  });
  it('Intro con el foco en el lienzo sigue siendo «colocar»', () => {
    const e = tecla('Enter', 'Enter', lienzo);
    expect(e.defaultPrevented).toBe(true);
    expect(estado.leer(1).pulsados.colocar).toBe(true);
  });
});
