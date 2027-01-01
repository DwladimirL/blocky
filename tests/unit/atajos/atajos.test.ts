// BL-MJ-5 (H5, H12 del inventario de F9): atajos coherentes y la hoja «?» generada desde el contrato.
import { describe, expect, it } from 'vitest';
import {
  accionesSinDescripcion,
  BOTONES,
  BOTONES_ATAJOS,
  BOTONES_F24,
  DESCRIPCION_ACCIONES,
  EJES,
  MODOS_AYUDA,
  TECLAS_ATAJOS,
  type BotonEntrada,
} from '../../../src/contratos/entrada';
import { TECLAS_F10, TECLAS_F11, TECLAS_TALLER_F9 } from '../../../src/contratos/seleccion';
import { TECLAS_VIA } from '../../../src/contratos/rieles';
import { TECLAS_VISTAS } from '../../../src/contratos/vistas';
import { atajosDelModo, etiquetaTecla, hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada, tablasDeTeclas } from '../../../src/entrada/entrada';
import { htmlHojaAtajos } from '../../../src/ui/ayuda-teclas';

const SIN = { ctrl: false, shift: false };
const pulsado = (e: EstadoEntrada, b: BotonEntrada) => e.leer(1).pulsados[b];
const microtareas = () => new Promise<void>((r) => queueMicrotask(r));

describe('contrato entrada.ts: descripciones y botones de BL-MJ-5 (aditivo)', () => {
  it('cada acción del contrato tiene descripción con grupo', () => {
    expect(accionesSinDescripcion()).toEqual([]);
    for (const a of [...EJES, ...BOTONES]) expect(DESCRIPCION_ACCIONES[a].texto.length).toBeGreaterThan(0);
    expect(Object.keys(DESCRIPCION_ACCIONES).sort()).toEqual([...EJES, ...BOTONES].sort());
  });

  it('los botones nuevos van juntos entre «ver todo» y las vistas exactas, sin mover los de antes', () => {
    const i = BOTONES.indexOf('probar');
    expect(BOTONES[i - 1]).toBe('verTodo');
    expect(BOTONES.slice(i, i + BOTONES_ATAJOS.length)).toEqual([...BOTONES_ATAJOS]);
    expect(BOTONES[i + BOTONES_ATAJOS.length]).toBe('vistaFrente');
    expect(Object.keys(TECLAS_ATAJOS).sort()).toEqual([...BOTONES_ATAJOS].sort());
    expect(new Set(BOTONES).size).toBe(BOTONES.length);
  });
});

describe('ningún atajo nuevo pisa uno existente', () => {
  const nuevas = Object.values(TECLAS_ATAJOS).flat() as string[];
  const deAntes = [TECLAS_TALLER_F9, TECLAS_F10, TECLAS_F11, TECLAS_VIA, TECLAS_VISTAS].flatMap((t) => Object.values(t).flat()) as string[];

  it('ninguna tecla nueva está en las tablas de teclas de los contratos de antes', () => {
    for (const t of nuevas) expect(deAntes).not.toContain(t);
  });

  it('no usa ninguna de las 7 teclas que ya cambian de sentido entre modos (H4)', () => {
    const h4 = ['KeyR', 'KeyF', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyV', 'BracketLeft', 'BracketRight', ...[1, 2, 3, 4, 5, 6].map((n) => `Digit${n}`)];
    for (const t of nuevas) expect(h4).not.toContain(t.replace(/^(Ctrl|Shift|Alt)\+/, ''));
  });

  it('en el taller, las teclas de siempre siguen con su acción y solo las teclas nuevas llevan acciones nuevas', () => {
    const { taller, manejo, via, tallerCtrl } = tablasDeTeclas();
    for (const [codigo, m] of Object.entries(taller)) {
      if ('boton' in m && (BOTONES_ATAJOS as readonly string[]).includes(m.boton)) expect(nuevas).toContain(codigo);
    }
    // La prueba y la Vía no ganan ni pierden teclas por BL-MJ-5.
    for (const m of [...Object.values(manejo), ...Object.values(via)]) if ('boton' in m) expect(BOTONES_ATAJOS as readonly string[]).not.toContain(m.boton);
    expect(manejo.KeyP).toEqual({ boton: 'bancoPausa' });
    expect(taller.KeyM).toEqual({ boton: 'espejo' });
    expect(taller.KeyB).toEqual({ boton: 'elegirCaja' });
    expect(tallerCtrl).toMatchObject({ KeyC: 'copiar', KeyV: 'pegar', KeyD: 'duplicar', KeyA: 'elegirTodo', KeyO: 'abrirPlanos' });
  });

  it('cada tecla de una tabla del taller, la prueba o la Vía lleva a una sola acción en su modo (sin dobles)', () => {
    for (const modo of MODOS_AYUDA) {
      const vistas = new Map<string, string>();
      for (const f of atajosDelModo(modo)) {
        for (const t of f.teclas) {
          const clave = `${t}|${f.contexto ?? ''}`;
          if (vistas.has(clave)) expect(`${modo}: ${t} → ${vistas.get(clave)} y ${f.accion}`).toBe('una sola acción');
          vistas.set(clave, `${f.accion}${f.signo}`);
        }
      }
    }
  });
});

describe('teclas: Esc vuelve, P prueba, ? abre la hoja', () => {
  it('Esc en la prueba es «subirNivel» (bucle-juego.ts lo lleva a volverAlTaller)', () => {
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    expect(e.procesarTecla('Escape', true, SIN)).toBe(true);
    expect(pulsado(e, 'subirNivel')).toBe(true);
  });

  it('P en el taller pulsa «probar» y avisa a quien lo oye después del cuadro; en la prueba P sigue pausando el banco', async () => {
    const e = new EstadoEntrada();
    let veces = 0;
    e.oirBoton('probar', () => veces++);
    e.procesarTecla('KeyP', true, SIN);
    const a = e.leer(1);
    expect(a.pulsados.probar).toBe(true);
    expect(veces).toBe(0);
    await microtareas();
    expect(veces).toBe(1);
    e.procesarTecla('KeyP', false, SIN);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('KeyP', true, SIN);
    const b = e.leer(2);
    expect(b.pulsados.probar).toBe(false);
    expect(b.pulsados.bancoPausa).toBe(true);
    await microtareas();
    expect(veces).toBe(1);
  });

  it('L, O, U, T y Ctrl + O en el taller; nada de eso en el modo Vía', () => {
    const e = new EstadoEntrada();
    const casos: [string, BotonEntrada][] = [
      ['KeyL', 'abrirLogica'],
      ['KeyO', 'herramientaModelar'],
      ['KeyU', 'herramientaConectar'],
      ['KeyT', 'herramientaAjustar'],
    ];
    for (const [c, b] of casos) {
      e.procesarTecla(c, true, SIN);
      expect(pulsado(e, b)).toBe(true);
      e.procesarTecla(c, false, SIN);
      e.leer(2);
    }
    expect(e.procesarTecla('KeyO', true, { ctrl: true, shift: false })).toBe(true);
    expect(pulsado(e, 'abrirPlanos')).toBe(true);
    e.fijarModoVia(true);
    for (const [c] of casos) expect(e.procesarTecla(c, true, SIN)).toBe(false);
    e.procesarTecla('KeyO', true, { ctrl: true, shift: false });
    expect(pulsado(e, 'abrirPlanos')).toBe(false);
  });

  it('«?» (Mayús + / o el carácter) pulsa la hoja en los cuatro modos, y un oyente que se quita ya no se entera', async () => {
    const e = new EstadoEntrada();
    let veces = 0;
    const quitar = e.oirBoton('ayudaTeclas', () => veces++);
    const modos: [() => void, string][] = [
      [() => undefined, 'taller'],
      [() => e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' }), 'prueba'],
      [() => (e.cambiarPerfil({ modo: 'taller', vehiculo: 'tierra' }), e.fijarModoVia(true)), 'via'],
      [() => e.fijarObjetosMundo(true), 'mundo'],
    ];
    for (const [poner, modo] of modos) {
      poner();
      expect(e.modoAyuda).toBe(modo);
      expect(e.procesarTecla('Slash', true, { ctrl: false, shift: true })).toBe(true);
      expect(pulsado(e, 'ayudaTeclas')).toBe(true);
      e.pulsarAyuda();
      expect(pulsado(e, 'ayudaTeclas')).toBe(true);
    }
    await microtareas();
    expect(veces).toBe(8);
    quitar();
    e.pulsarAyuda();
    e.leer(9);
    await microtareas();
    expect(veces).toBe(8);
  });
});

describe('hoja «?» generada desde el contrato', () => {
  it('cada acción del contrato aparece en la hoja de al menos un modo', () => {
    const vistas = new Set(MODOS_AYUDA.flatMap((m) => atajosDelModo(m).map((f) => f.accion)));
    const faltan = [...EJES, ...BOTONES].filter((a) => !vistas.has(a));
    // F24 (BL-T24-CONTRATOS): el óxido nitroso está declarado y no se ofrece todavía.
    expect(faltan).toEqual([...BOTONES_F24]);
  });

  it('cada fila tiene teclas o el botón en pantalla, y los grupos salen en orden y sin vacíos', () => {
    for (const m of MODOS_AYUDA) {
      const hoja = hojaDeAtajos(m);
      expect(hoja.length).toBeGreaterThan(0);
      for (const g of hoja) {
        expect(g.filas.length).toBeGreaterThan(0);
        for (const f of g.filas) expect(f.teclas.length > 0 || !!f.soloPantalla).toBe(true);
      }
    }
  });

  it('cada modo lista sus atajos: Esc y ? en todos, P solo en el taller, la pausa del banco en la prueba', () => {
    const teclasDe = (m: (typeof MODOS_AYUDA)[number], a: string) => atajosDelModo(m).filter((f) => f.accion === a).flatMap((f) => f.teclas);
    for (const m of MODOS_AYUDA) {
      expect(teclasDe(m, 'subirNivel')).toContain('Esc');
      expect(teclasDe(m, 'ayudaTeclas')).toContain('?');
    }
    expect(teclasDe('taller', 'probar')).toEqual(['P']);
    expect(teclasDe('prueba', 'probar')).toEqual([]);
    expect(teclasDe('prueba', 'bancoPausa')).toEqual(['P']);
    expect(teclasDe('taller', 'abrirPlanos')).toEqual(['Ctrl + O']);
    expect(teclasDe('via', 'viaAnadirPunto')).toEqual(['N']);
    expect(teclasDe('mundo', 'asaSiguiente')).toEqual(['Tab']);
    // Un eje sale por sentido: acelerar con W o ↑, marcha atrás con S o ↓.
    const acelerar = atajosDelModo('prueba').filter((f) => f.accion === 'acelerar');
    expect(acelerar.find((f) => f.signo === 1)?.teclas).toEqual(['W', '↑']);
    expect(acelerar.find((f) => f.signo === -1)?.texto).toBe('Marcha atrás');
  });

  it('etiquetas legibles de las teclas', () => {
    expect(etiquetaTecla('KeyW')).toBe('W');
    expect(etiquetaTecla('Alt+Shift+ArrowUp')).toBe('Alt + Mayús + ↑');
    expect(etiquetaTecla('Ctrl+KeyO')).toBe('Ctrl + O');
    expect(etiquetaTecla('Shift+Slash')).toBe('?');
    expect(etiquetaTecla('Numpad3')).toBe('3 (num.)');
    expect(etiquetaTecla('Digit0')).toBe('0');
  });

  it('el HTML de la hoja tiene una fila por acción con sus teclas en <kbd>', () => {
    const html = htmlHojaAtajos(hojaDeAtajos('taller'));
    expect(html).toContain('data-accion="probar"');
    expect(html).toContain('<kbd>P</kbd>');
    expect(html).toContain('data-accion="frenteIzquierda"');
    expect(html).toContain('Botón: «⟲ Izquierda al frente» de la cámara');
    expect(html).not.toContain('<script');
  });
});

describe('silencio (pedido de BL-MJ-3)', () => {
  it('Mayús + M silencia en los cuatro modos y le gana a la M sola; la M sola sigue igual', () => {
    const e = new EstadoEntrada();
    expect(e.procesarTecla('KeyM', true, { ctrl: false, shift: true })).toBe(true);
    let a = e.leer(1);
    expect(a.pulsados.silencio).toBe(true);
    expect(a.pulsados.espejo).toBe(false);
    e.procesarTecla('KeyM', false, SIN);
    e.procesarTecla('KeyM', true, SIN);
    a = e.leer(2);
    expect(a.pulsados.espejo).toBe(true);
    expect(a.pulsados.silencio).toBe(false);
    e.procesarTecla('KeyM', false, SIN);
    e.leer(3);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('KeyM', true, { ctrl: false, shift: true });
    a = e.leer(4);
    expect(a.pulsados.silencio).toBe(true);
    expect(a.pulsados.modoSiguiente).toBe(false);
    e.cambiarPerfil({ modo: 'taller', vehiculo: 'tierra' });
    e.fijarModoVia(true);
    e.procesarTecla('KeyM', true, { ctrl: false, shift: true });
    expect(pulsado(e, 'silencio')).toBe(true);
    for (const m of MODOS_AYUDA) expect(atajosDelModo(m).find((f) => f.accion === 'silencio')?.teclas).toEqual(['Mayús + M']);
  });
});

describe('el audio atiende Mayús + M (BL-MJ-3 + BL-MJ-5)', () => {
  it('oirAtajoSilencio alterna el sonido y marca el evento como atendido; al dejar de oír, nadie lo atiende', async () => {
    const { oirAtajoSilencio } = await import('../../../src/audio/registro');
    const { EVENTO_ALTERNAR_SILENCIO } = await import('../../../src/entrada/entrada');
    const destino = new EventTarget();
    let veces = 0;
    const quitar = oirAtajoSilencio(destino, { alternarSilencio: () => void veces++ });
    const nadie = destino.dispatchEvent(new Event(EVENTO_ALTERNAR_SILENCIO, { cancelable: true }));
    expect(nadie).toBe(false);
    expect(veces).toBe(1);
    quitar();
    expect(destino.dispatchEvent(new Event(EVENTO_ALTERNAR_SILENCIO, { cancelable: true }))).toBe(true);
    expect(veces).toBe(1);
  });
});
