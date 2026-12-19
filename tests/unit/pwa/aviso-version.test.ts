// BL-MJ-1: placa «Hay una versión nueva · Recargar», configuración del service worker y enganche en index.html.
// La prueba de punta a punta (sin red, versión nueva) es tests/unit/pwa/sin-conexion.cjs (`npm run sin-conexion`).
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accionDeTecla, mostrarAvisoVersion, TEXTO_AVISO, TEXTO_LUEGO, TEXTO_RECARGAR } from '../../../src/pwa/aviso-version';

// Vitest corre desde la raíz del repo: las rutas son relativas a ella.

// DOM mínimo para Node: lo justo que usa aviso-version.ts.
type Oyente = (e: unknown) => void;
class NodoFalso {
  readonly hijos: NodoFalso[] = [];
  padre: NodoFalso | null = null;
  className = '';
  textContent = '';
  type = '';
  disabled = false;
  readonly atributos = new Map<string, string>();
  private readonly oyentes = new Map<string, Oyente[]>();
  constructor(readonly tagName: string) {}
  setAttribute(n: string, v: string) {
    this.atributos.set(n, v);
  }
  addEventListener(t: string, f: Oyente) {
    this.oyentes.set(t, [...(this.oyentes.get(t) ?? []), f]);
  }
  emitir(t: string, e: unknown) {
    for (const f of this.oyentes.get(t) ?? []) f(e);
  }
  append(...ns: NodoFalso[]) {
    for (const n of ns) {
      n.padre = this;
      this.hijos.push(n);
    }
  }
  remove() {
    if (!this.padre) return;
    this.padre.hijos.splice(this.padre.hijos.indexOf(this), 1);
    this.padre = null;
  }
  click() {
    if (!this.disabled) this.emitir('click', {});
  }
  buscar(clase: string): NodoFalso | null {
    for (const h of this.hijos) {
      if (h.className.split(' ').includes(clase)) return h;
      const r = h.buscar(clase);
      if (r) return r;
    }
    return null;
  }
}
class BotonFalso extends NodoFalso {}
function documentoFalso() {
  const body = new NodoFalso('BODY');
  return {
    body,
    createElement: (t: string) => (t === 'button' ? new BotonFalso('BUTTON') : new NodoFalso(t.toUpperCase())),
    querySelector: (sel: string) => body.buscar(sel.replace(/^\./, '')),
  };
}
const tecla = (code: string, target: NodoFalso) => {
  const e = { code, target, prevenido: false, detenido: false, preventDefault() { e.prevenido = true; }, stopPropagation() { e.detenido = true; } };
  return e;
};

describe('aviso de versión nueva', () => {
  const previo = (globalThis as Record<string, unknown>).HTMLButtonElement;
  beforeAll(() => {
    (globalThis as Record<string, unknown>).HTMLButtonElement = BotonFalso;
  });
  afterAll(() => {
    (globalThis as Record<string, unknown>).HTMLButtonElement = previo;
  });

  it('dice «Hay una versión nueva · Recargar»', () => {
    expect(TEXTO_AVISO).toBe('Hay una versión nueva');
    expect(TEXTO_RECARGAR).toBe('Recargar');
    expect(TEXTO_LUEGO).toBe('Más tarde');
  });

  it('Intro y Espacio pulsan, Esc cierra, el resto no es de la placa', () => {
    expect(accionDeTecla('Enter')).toBe('pulsar');
    expect(accionDeTecla('NumpadEnter')).toBe('pulsar');
    expect(accionDeTecla('Space')).toBe('pulsar');
    expect(accionDeTecla('Escape')).toBe('cerrar');
    expect(accionDeTecla('KeyW')).toBeNull();
    expect(accionDeTecla('Tab')).toBeNull();
  });

  it('pone la placa con dos botones y se anuncia sin tomar el foco', () => {
    const doc = documentoFalso();
    const aviso = mostrarAvisoVersion(doc as unknown as Document, () => {});
    const raiz = aviso.raiz as unknown as NodoFalso;
    expect(doc.body.hijos).toContain(raiz);
    expect(raiz.atributos.get('role')).toBe('status');
    expect(raiz.buscar('bl-aviso-version__recargar')?.textContent).toBe('Recargar');
    expect(raiz.buscar('bl-aviso-version__luego')?.textContent).toBe('Más tarde');
    // Una segunda versión nueva no pone otra placa.
    expect(mostrarAvisoVersion(doc as unknown as Document, () => {}).raiz).toBe(aviso.raiz);
    expect(doc.body.hijos.length).toBe(1);
  });

  it('«Recargar» llama una vez (toque o teclado) y «Más tarde» o Esc la quitan', () => {
    const doc = documentoFalso();
    let recargas = 0;
    const raiz = mostrarAvisoVersion(doc as unknown as Document, () => recargas++).raiz as unknown as NodoFalso;
    const recargar = raiz.buscar('bl-aviso-version__recargar')!;
    const e = tecla('Space', recargar);
    raiz.emitir('keydown', e);
    expect(recargas).toBe(1);
    expect(e.prevenido && e.detenido).toBe(true);
    recargar.click();
    expect(recargas).toBe(1);
    const otra = tecla('KeyW', recargar);
    raiz.emitir('keydown', otra);
    expect(otra.detenido).toBe(false);
    raiz.emitir('keydown', tecla('Escape', recargar));
    expect(doc.body.hijos.length).toBe(0);

    const raiz2 = mostrarAvisoVersion(doc as unknown as Document, () => recargas++).raiz as unknown as NodoFalso;
    raiz2.buscar('bl-aviso-version__luego')!.click();
    expect(doc.body.hijos.length).toBe(0);
    expect(recargas).toBe(1);
  });

  it('la placa solo usa tokens de tokens.css (sin colores a mano)', () => {
    const css = readFileSync('src/pwa/aviso-version.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    expect(css).toMatch(/var\(--z-toast\)/);
    expect(css).toMatch(/min-height: var\(--touch-min\)/);
  });
});

describe('service worker y manifiesto', () => {
  it('index.html carga el registro y deja el enlace al manifiesto al plugin', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('src="/src/pwa/registro.ts"');
    expect(html).not.toContain('rel="manifest"');
    expect(readdirSync('public', { withFileTypes: true }).map((e) => e.name)).not.toContain('manifest.webmanifest');
  });

  it('la configuración pide aviso antes de cambiar de versión y precache con tope para el WebAssembly', async () => {
    const cfg = readFileSync('vite.config.ts', 'utf8');
    expect(cfg).toContain("registerType: 'prompt'");
    expect(cfg).toContain("base: './'");
    expect(cfg).toContain("display: 'standalone'");
    expect(cfg).toContain("orientation: 'any'");
    const { PRECACHE_TOPE_BYTES } = await import('../../../vite.config');
    // El JS de la app con Rapier dentro pesa ~6,3 MB; el tope por defecto de Workbox (2 MB) lo dejaría fuera.
    expect(PRECACHE_TOPE_BYTES).toBeGreaterThanOrEqual(8 * 1024 * 1024);
  });
});
