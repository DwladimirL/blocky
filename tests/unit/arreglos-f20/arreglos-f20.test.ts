// BL-T20-ARREGLOS: una prueba por hallazgo de la revisión en vivo del taller técnico (H1 a H4, H10, H12, H13, H17, H18). Sin pantalla: lo que se ve lo recorre `tests/e2e/arreglos-f20.cjs`.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Uid } from '../../../src/contratos/comunes';
import * as contratos from '../../../src/contratos/seleccion';
import { accionesPara, type IdAccionSeleccion } from '../../../src/contratos/seleccion';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { VerEnJuego } from '../../../src/contratos/vista-piezas';
import { registrarVer } from '../../../src/arranque/ver';
import { EditorGizmo } from '../../../src/editor/gizmo';
import { EditorSeleccion, seleccionDePiezas } from '../../../src/editor/seleccion';
import { seccionAspecto } from '../../../src/ui/aspecto';
import { BarraContextual } from '../../../src/ui/barra-contextual';
import { cajaVehiculo } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { def } from '../motor-chico/ayudas';

const placas: { faltan: number; solo: string | null; mostrarTodo: () => void }[] = [];
vi.mock('../../../src/ui/ver', () => ({
  BarraCorte: class {
    poner() {}
  },
  PlacaFaltan: class {
    constructor(_: unknown, private mostrarTodo: () => void) {}
    poner(faltan: number, solo: string | null) {
      placas.push({ faltan, solo, mostrarTodo: this.mostrarTodo });
    }
  },
  pintarVer: () => {},
}));
vi.mock('../../../src/ui/ayuda-teclas', () => ({ mostrarEnAyuda: () => {} }));
vi.mock('../../../src/render/ver', async (original) => ({
  ...(await original<object>()),
  VistaDelTaller: class {
    aplicar() {}
    seVe = () => true;
    caja = { isEmpty: () => true };
  },
}));
afterEach(() => vi.unstubAllGlobals());

/** Un carro de 18 piezas con el motor armado (6) como conjunto «Motor». */
const CARRO = JSON.parse(readFileSync(new URL('./carro-motor-conjunto.json', import.meta.url), 'utf8')) as GrafoVehiculo;
const PISTON = 'ap1';
const MOTOR = CARRO.piezas.filter((p) => p.conjunto === 'cm').map((p) => p.uid);
const RUEDAS = CARRO.piezas.filter((p) => p.tipo === 'rueda').map((p) => p.uid);

function taller() {
  const modelo = new ModeloVehiculo(structuredClone(CARRO));
  const sel = new EditorSeleccion(modelo, def);
  const abiertas: string[] = [];
  sel.ponerOyentes({ abrirMesa: (id) => (abiertas.push(id), { ok: true }), contextoF10: () => ({ listas: [...contratos.ACCIONES_F10] }) });
  const plano = () => JSON.stringify(modelo.vista);
  return { modelo, sel, gizmo: new EditorGizmo(modelo, def, sel), abiertas, plano };
}

describe('H1: una sola pieza de un conjunto, desde el árbol', () => {
  it('su fila elige solo esa pieza; la del conjunto y tocarla en la escena, el conjunto entero', () => {
    const { sel, plano } = taller();
    const antes = plano();
    sel.elegirDelArbol([PISTON]);
    expect(sel.miradas).toEqual([PISTON]);
    expect(sel.parteDe).toEqual({ conjunto: 'cm', texto: 'Es parte de Motor' });
    expect(sel.nombre()).toBe('Pistón de motor');
    sel.elegirDelArbol(MOTOR);
    expect([...sel.miradas].sort()).toEqual([...MOTOR].sort());
    expect(sel.parteDe).toBeNull();
    sel.elegirDelArbol([PISTON]);
    sel.tocarPieza(PISTON);
    expect(sel.miradas).toHaveLength(MOTOR.length);
    expect(plano()).toBe(antes);
  });

  it('no hay de dónde agarrarla: sin gizmo, y solo se ofrece abrir el conjunto en la mesa', () => {
    const { sel, gizmo, abiertas } = taller();
    sel.elegirDelArbol(MOTOR);
    expect(gizmo.estado()).not.toBeNull();
    sel.elegirDelArbol([PISTON]);
    expect(gizmo.estado()).toBeNull();
    expect(sel.piezas).toEqual([]);
    expect(sel.acciones().map((a) => a.id as string)).toEqual(['mesa']);
    expect(sel.aplicarAccion('mesa' as IdAccionSeleccion).ok).toBe(true);
    expect(abiertas).toEqual(['cm']);
  });

  it('ninguna acción de la barra ni de las teclas la mueve, la copia, la quita ni la separa', () => {
    const cadaUna = new Set<string>(
      Object.entries(contratos).flatMap(([n, v]) => (/^ACCIONES_F\d+$/.test(n) ? [...(v as unknown as readonly string[])] : [])),
    );
    for (const s of [...CARRO.piezas.map((p) => ({ tipo: 'pieza' as const, pieza: p.uid })), seleccionDePiezas(MOTOR), seleccionDePiezas([PISTON, RUEDAS[0]!]), { tipo: 'punto' as const, pieza: 'b1', punto: 'x+' }])
      for (const a of accionesPara(s as contratos.Seleccion, CARRO, def)) cadaUna.add(a.id);
    for (const id of ['quitar', 'duplicar', 'copiar', 'ajustar', 'modelar', 'conectar', 'unir', 'soldar', 'separar', 'guardar']) expect(cadaUna).toContain(id);
    for (const id of cadaUna) {
      const { sel, plano } = taller();
      const antes = plano();
      sel.elegirDelArbol([PISTON]);
      sel.aplicarAccion(id as IdAccionSeleccion);
      expect(plano(), id).toBe(antes);
      expect(sel.herramienta, id).toBeNull();
    }
  });

  it('dice por qué no, y con otra pieza suelta tampoco', () => {
    const { sel, plano } = taller();
    const antes = plano();
    sel.elegirDelArbol([PISTON]);
    expect(sel.aplicarAccion('quitar')).toMatchObject({ ok: false, motivo: 'Es parte de Motor: para cambiarla, ábrelo en la mesa.' });
    sel.elegirDelArbol([PISTON, RUEDAS[0]!]);
    expect(sel.aplicarAccion('quitar').ok).toBe(false);
    expect(plano()).toBe(antes);
  });

  it('se pinta sola, en un paso de Deshacer, y sigue elegida', () => {
    const { modelo, sel, plano } = taller();
    const antes = plano();
    sel.elegirDelArbol([PISTON]);
    modelo.fijarAspecto(sel.miradas, { color: 'rojo' });
    expect(modelo.vista.piezas.filter((p, i) => p.color !== CARRO.piezas[i]!.color).map((p) => p.uid)).toEqual([PISTON]);
    modelo.deshacer();
    expect(plano()).toBe(antes);
    expect(sel.miradas).toEqual([PISTON]);
  });

  it('subir de nivel la suelta, y dentro de la mesa se elige como siempre', () => {
    const { sel } = taller();
    sel.elegirDelArbol([PISTON]);
    sel.subirNivel();
    expect(sel.miradas).toEqual([]);
    sel.fijarMesa('cm');
    sel.elegirDelArbol([PISTON]);
    expect(sel.piezas).toEqual([PISTON]);
    expect(sel.parteDe).toBeNull();
  });
});

/** La barra sin pantalla: `raiz` responde por las cajas que hay. */
const barraCon = (cajas: Record<string, { top?: number; bottom?: number; click?: () => void }>, campos: object) =>
  Object.assign(Object.create(BarraContextual.prototype), {
    raiz: {
      querySelectorAll: () => [],
      querySelector: (s: string) => {
        const c = Object.entries(cajas).find(([k]) => s.includes(k))?.[1];
        return c ? { checkVisibility: () => true, getBoundingClientRect: () => ({ top: 0, bottom: 0, ...c }), style: {}, click: c.click } : null;
      },
    },
    reserva: { arriba: 60, abajo: 0, izquierda: 0, derecha: 0 },
    ...campos,
  });

describe('H2 y H10: la placa, «Ver» y «Vistas» no se tapan', () => {
  it('H2: la barra y «Ver» empiezan debajo de la placa «sin mostrar»', () => {
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 800 });
    expect(barraCon({ 'bl-faltan': { top: 64, bottom: 108 } }, {}).reservaConHojas().arriba).toBe(108);
    expect(barraCon({}, {}).reservaConHojas().arriba).toBe(60);
  });

  it('H10: de «Ver» y «Vistas» queda el último que se abre', () => {
    // Un documento de mentira: cada elemento responde a cualquier `querySelector` con otro.
    const elemento = (): Record<string, unknown> => {
      const hijos = new Map<string, object>();
      return { dataset: {}, style: {}, hidden: true, classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, addEventListener() {}, append() {}, appendChild() {}, replaceChildren() {}, contains: () => false, focus() {}, querySelectorAll: () => [], querySelector: (q: string) => hijos.get(q) ?? (hijos.set(q, elemento()), hijos.get(q)) };
    };
    const vigias: ((c: object[]) => void)[] = [];
    vi.stubGlobal('document', { createElement: elemento, activeElement: null, addEventListener() {}, body: elemento() });
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 800, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
    vi.stubGlobal('MutationObserver', class {
      constructor(f: (c: object[]) => void) {
        vigias.push(f);
      }
      observe() {}
    });
    const raiz = elemento();
    let toques = 0;
    const deVistas = { click: () => toques++ };
    const buscar = raiz.querySelector as (q: string) => object;
    raiz.querySelector = (q: string) => (q.includes('data-abrir="vistas"') ? deVistas : buscar(q));
    const b = new BarraContextual(raiz as unknown as HTMLElement);
    Object.assign(b, { datos: {}, colocar() {}, mostrar() {} });
    b.fijarVer(() => {});
    b.abrirVer(true);
    expect(toques).toBe(1);
    expect(b.verAbierto).toBe(true);
    vigias[0]!([{ target: { matches: (q: string) => q.includes('.bl-vistas') } }]);
    expect(b.verAbierto).toBe(false);
  });
});

/** `registrarVer` con lo justo: lo que encuadra la cámara queda en `encuadres`. */
function conVer() {
  const t = taller();
  placas.length = 0;
  const encuadres: { min: number[]; max: number[] }[] = [];
  vi.stubGlobal('document', { addEventListener() {} });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  let mesa: string | null = null;
  const nada = () => {};
  const ctx = {
    raiz: {},
    escena: { enfocar: (c: { min: { toArray(): number[] }; max: { toArray(): number[] } }) => encuadres.push({ min: c.min.toArray(), max: c.max.toArray() }), refrescarVista: nada },
    entrada: { fijarConsultaF20: nada, oirBoton: nada },
    modelo: t.modelo,
    def,
    taller: {
      sel: t.sel,
      get mesaAbierta() {
        return mesa;
      },
    },
    prueba: null,
    modoViaAbierto: () => false,
    secciones: { registrar: nada, avisar: nada },
    entradasVista: { registrar: nada, avisar: nada },
    camaraUI: { ponerEntradas: nada },
    procesarSeleccionAmplia: (a: unknown) => a,
  } as unknown as Parameters<typeof registrarVer>[0] & { ver: VerEnJuego };
  registrarVer(ctx);
  const abrirMesa = (id: string | null) => ((mesa = id), t.sel.fijarMesa(id));
  return { ...t, ver: ctx.ver, encuadres, abrirMesa };
}
const cajaDe = (uids: readonly Uid[]) => {
  const c = cajaVehiculo({ ...CARRO, piezas: CARRO.piezas.filter((p) => uids.includes(p.uid)) }, def);
  return { min: c.min.toArray(), max: c.max.toArray() };
};

describe('H3: «Mostrar todo» en la mesa', () => {
  it('cuenta y encuadra solo lo de la mesa', () => {
    const { ver, encuadres, abrirMesa } = conVer();
    abrirMesa('cm');
    ver.soloEsto(['ac1']);
    expect(placas.at(-1)!.faltan).toBe(MOTOR.length - 1);
    placas.at(-1)!.mostrarTodo();
    expect(encuadres.at(-1)).toEqual(cajaDe(MOTOR));
    expect(placas.at(-1)!.faltan).toBe(0);
  });

  it('al salir vuelve a contar el vehículo', () => {
    const { ver, abrirMesa } = conVer();
    ver.fijarModo(RUEDAS, 'oculta');
    abrirMesa('cm');
    expect(placas.at(-1)!.faltan).toBe(0);
    abrirMesa(null);
    expect(placas.at(-1)!.faltan).toBe(4);
  });
});

describe('H4 y H17: lo que no se ve', () => {
  it('H4: elegir todo deja fuera lo oculto, lo dice, y quitar no se lo lleva', () => {
    const { modelo, sel, ver } = conVer();
    ver.fijarModo(RUEDAS, 'oculta');
    const r = sel.aplicarAccion('elegirTodo');
    expect(r).toMatchObject({ ok: true, aviso: 'Lo que se ve · 14 piezas. Las 4 ocultas quedan fuera.' });
    expect(sel.aplicarAccion('quitar').ok).toBe(true);
    expect(modelo.vista.piezas.map((p) => p.uid).sort()).toEqual([...RUEDAS].sort());
  });

  it('H4: Supr no borra algo elegido que no se ve; con todo oculto, elegir todo no elige nada', () => {
    const { sel, ver, plano } = conVer();
    const antes = plano();
    sel.elegir(seleccionDePiezas(RUEDAS));
    ver.fijarModo([RUEDAS[0]!], 'oculta');
    expect(sel.aplicarAccion('quitar')).toMatchObject({ ok: false, motivo: '1 de las 4 elegidas está oculta: muéstralo antes de quitarlo.' });
    expect(plano()).toBe(antes);
    ver.fijarModo(CARRO.piezas.map((p) => p.uid), 'oculta');
    expect(sel.aplicarAccion('elegirTodo').ok).toBe(false);
  });

  it('H17: sin gizmo si todo lo elegido está oculto; con algo a la vista, sí', () => {
    const { sel, gizmo, ver } = conVer();
    sel.elegir(seleccionDePiezas(RUEDAS));
    ver.fijarModo(RUEDAS.slice(1), 'oculta');
    expect(gizmo.estado()).not.toBeNull();
    ver.fijarModo(RUEDAS, 'oculta');
    expect(gizmo.estado()).toBeNull();
  });
});

describe('H12, H13 y H18: el panel', () => {
  it('H12: «Color de fábrica» quita el color puesto a mano en un paso; sin color puesto, no se toca', () => {
    const { modelo } = taller();
    const antes = modelo.vista.piezas.find((p) => p.uid === PISTON)!.color;
    expect(antes).toBeUndefined();
    let tocar: (e: object) => void = () => {};
    const cuerpo = { innerHTML: '', querySelector: () => ({ addEventListener: (_: string, f: typeof tocar) => (tocar = f) }) };
    const seccion = seccionAspecto(def, (uids, cambios) => modelo.fijarAspecto(uids, cambios));
    const pintar = () => seccion.pintar(cuerpo as unknown as HTMLElement, { grafo: modelo.vista as GrafoVehiculo, elegidas: [PISTON] } as never);
    const apagado = () => /data-prueba="color-fabrica"[^>]*disabled/.test(cuerpo.innerHTML);
    pintar();
    expect(cuerpo.innerHTML).toContain('Color de fábrica');
    expect(apagado()).toBe(true);
    modelo.fijarAspecto([PISTON], { color: 'rojo' });
    pintar();
    expect(apagado()).toBe(false);
    tocar({ target: { closest: () => ({ dataset: { prueba: 'color-fabrica' } }) } });
    expect(modelo.vista.piezas.find((p) => p.uid === PISTON)!.color).toBeUndefined();
    modelo.deshacer();
    expect(modelo.vista.piezas.find((p) => p.uid === PISTON)!.color).toBe('rojo');
  });

  it('H13: el nombre de lo elegido también es el de un conjunto, y nunca queda vacío', () => {
    const { modelo, sel } = taller();
    sel.elegirDelArbol(MOTOR);
    expect(sel.comprobarNombre('Motor rojo')).toBeNull();
    expect(sel.renombrar('Motor rojo').ok).toBe(true);
    expect(modelo.vista.conjuntos![0]!.nombre).toBe('Motor rojo');
    expect(sel.renombrar('  ').ok).toBe(false);
    modelo.deshacer();
    expect(modelo.vista.conjuntos![0]!.nombre).toBe('Motor');
  });

  it('H18: «estimado sin simular» se lee: 4,5 de contraste o más, de día y de noche', () => {
    const css = (r: string) => readFileSync(new URL(`../../../src/${r}`, import.meta.url), 'utf8');
    const regla = /\.bl-diag \.bl-diag__estimado \{ color: var\((--[\w-]+)\); opacity: 1; \}/.exec(css('ui/inspector/inspector.css'));
    expect(regla).not.toBeNull();
    const de = (token: string) => [...css('estilo/tokens.css').matchAll(new RegExp(`^ *${token}: (#[0-9a-f]{6});`, 'gm'))].map((m) => m[1]!);
    const luz = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i]!, 0);
    const contraste = (a: string, b: string) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);
    for (const fondo of ['--worse-tint', '--warn-tint'])
      for (const i of [0, 1]) expect(contraste(de(regla![1]!)[i]!, de(fondo)[i]!), `${fondo} ${i}`).toBeGreaterThanOrEqual(4.5);
  });
});
