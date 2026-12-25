// F18 · BL-T18-CONTRATOS (D-162, D-164, D-166): las teclas del kit, de separar, del buscador y de las etapas. Sin enganchar nada cambia; enganchadas, solo en su contexto.
import { describe, expect, it } from 'vitest';
import {
  BOTONES,
  BOTONES_F18,
  DESCRIPCION_ACCIONES,
  FRENTE_DE_BOTON_F18,
  FRENTES_F18,
  TECLAS_F16,
  TECLAS_F17,
  TECLAS_F18,
  TECLAS_F18_DE_CONTEXTO,
  type BotonEntrada,
} from '../../../src/contratos/entrada';
import { KIT_MOTOR_EJEMPLO } from '../../../src/contratos/ejemplos';
import { ACCIONES_F18, accionesF18Para, accionSepararPara, conLoSoldado, puedeJalar, TECLAS_F10, TECLAS_F11, TECLAS_TALLER_F9, UMBRAL_SEPARAR_PX, type InicioDeJalar } from '../../../src/contratos/seleccion';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const deF18 = (b: string) => (BOTONES_F18 as readonly string[]).includes(b);
const mods = (t: string) => ({ ctrl: t.includes('Ctrl+'), shift: t.includes('Shift+') });
const codigo = (t: string) => t.split('+').at(-1)!;
const TECLAS = [...new Set(Object.values(TECLAS_F18).flat() as string[])];
/** Lo que hace una tecla: si la usó al bajar y al subir, y qué botones pulsó. */
function toque(e: EstadoEntrada, t: string, repetida = false): { usada: boolean[]; botones: BotonEntrada[] } {
  const baja = e.procesarTecla(codigo(t), true, mods(t), repetida);
  const p = e.leer(1).pulsados;
  const sube = e.procesarTecla(codigo(t), false, mods(t));
  e.leer(2);
  return { usada: [baja, sube], botones: BOTONES.filter((b) => p[b]) };
}
/** Una entrada con todo lo que puede cambiar una tecla encendido, y los frentes de F18 que se digan. */
function entrada(f18: Partial<Record<(typeof FRENTES_F18)[number], boolean>> = {}, algoElegido = false): EstadoEntrada {
  const e = new EstadoEntrada();
  e.fijarHaySeleccion(algoElegido);
  for (const f of FRENTES_F18) if (f18[f] !== undefined) e.fijarConsultaF18(f, () => f18[f]!);
  return e;
}

describe('teclas de F18', () => {
  it('cada botón tiene tecla, frente y descripción', () => {
    for (const tabla of [TECLAS_F18, FRENTE_DE_BOTON_F18]) expect(Object.keys(tabla)).toEqual([...BOTONES_F18]);
    for (const b of BOTONES_F18) expect([BOTONES.includes(b), DESCRIPCION_ACCIONES[b].texto.length > 0]).toEqual([true, true]);
    expect(new Set(Object.values(FRENTE_DE_BOTON_F18))).toEqual(new Set(FRENTES_F18));
  });
  it('ninguna estaba en uso, salvo las declaradas de contexto', () => {
    const declaradas = new Set<string>([TECLAS_F16, TECLAS_F17, TECLAS_F10, TECLAS_F11, TECLAS_TALLER_F9].flatMap((t) => Object.values(t).flat() as string[]));
    for (const t of TECLAS) {
      // Lo que hacía de verdad en el taller, con y sin algo elegido, y lo que declaran las tablas de contexto de antes.
      const hacia = [entrada(), entrada({}, true)].some((e) => toque(e, t).botones.length > 0);
      expect(hacia || declaradas.has(t), t).toBe((TECLAS_F18_DE_CONTEXTO as readonly string[]).includes(t));
    }
    // Entre ellas solo se comparten «,» y «.»: el kit y las instrucciones no están abiertos a la vez.
    const todas = Object.values(TECLAS_F18).flat() as string[];
    expect(todas.filter((t, i) => todas.indexOf(t) !== i)).toEqual(['Period', 'Comma']);
  });
  it('sin enganchar, y enganchadas con nada que hacer, cada tecla hace lo mismo que antes de F18', () => {
    const NADA = { kit: false, separar: false, paleta: false, instrucciones: false };
    // Lo de develop 21d7e6b, escrito a mano: Mayús + U abre Conectar igual que la U, y las demás no hacen nada.
    const antes: Record<string, { usada: boolean[]; botones: BotonEntrada[] }> = { 'Shift+KeyU': { usada: [true, true], botones: ['herramientaConectar'] } };
    for (const t of TECLAS)
      for (const elegido of [false, true])
        for (const f18 of [{}, NADA]) {
          expect(toque(entrada(f18, elegido), t), t).toEqual(antes[t] ?? { usada: [false, false], botones: [] });
          const conGuia = entrada(f18, elegido);
          conGuia.fijarConsultaGuia(() => true);
          if (codigo(t) === 'KeyQ') expect(toque(conGuia, t).botones).toEqual([mods(t).shift ? 'guiaCompletar' : 'guiaIr']);
        }
  });
  it('enganchado un frente, sus teclas pulsan lo suyo y las de los demás siguen igual', () => {
    for (const f of FRENTES_F18) {
      const e = entrada({ [f]: true });
      for (const b of BOTONES_F18) {
        const dados = toque(e, TECLAS_F18[b][0]).botones;
        if (FRENTE_DE_BOTON_F18[b] === f) expect(dados).toEqual([b]);
        else expect(dados).not.toContain(b);
      }
      e.fijarConsultaF18(f, null);
      expect(TECLAS.flatMap((t) => toque(e, t).botones).filter(deF18)).toEqual([]);
    }
  });
  it('con un kit abierto, Q es del kit y no de la guía; Q con Ctrl o Alt no es de nadie', () => {
    const e = entrada({ kit: true, instrucciones: true });
    e.fijarConsultaGuia(() => true);
    expect(['KeyQ', 'Shift+KeyQ', 'Period', 'Comma'].map((t) => toque(e, t).botones)).toEqual([['kitTomar'], ['kitCompletar'], ['kitSiguiente'], ['kitAnterior']]);
    expect(toque(e, 'Ctrl+KeyQ').botones).toEqual([]);
    e.procesarTecla('KeyQ', true, { ctrl: false, shift: false, alt: true });
    expect(e.leer(1).pulsados.kitTomar).toBe(false);
  });
  it('la consulta sabe por qué botón se pregunta: abrir los kits vale sin ninguno abierto', () => {
    const e = new EstadoEntrada();
    e.fijarConsultaF18('kit', (b) => b === 'kitAbrir');
    expect(['Shift+KeyK', 'KeyQ', 'Period'].map((t) => toque(e, t).botones)).toEqual([['kitAbrir'], [], []]);
    // K sola sigue siendo de la mesa.
    e.fijarConsultaMesa(() => 'abrir');
    expect(toque(e, 'KeyK').botones).toEqual(['mesaAbrir']);
  });
  it('mantener no repite, y en la prueba, en la Vía y en la repetición no hay ninguna', () => {
    const todos = { kit: true, separar: true, paleta: true, instrucciones: true };
    const e = entrada(todos);
    for (const t of TECLAS) expect(toque(e, t, true).botones.filter(deF18)).toEqual([]);
    e.fijarModoVia(true);
    expect(TECLAS.flatMap((t) => toque(e, t).botones).filter(deF18)).toEqual([]);
    e.fijarModoVia(false);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    expect(TECLAS.flatMap((t) => toque(e, t).botones).filter(deF18)).toEqual([]);
  });
  it('con el dedo, cada una se pulsa desde su botón en pantalla', () => {
    const e = new EstadoEntrada();
    for (const b of BOTONES_F18) {
      e.pulsarUnaVez(b, 'toque');
      expect(e.leer(1).pulsados[b]).toBe(true);
    }
  });
  it('la hoja «?» no lista ninguna hasta que su frente funciona', () => {
    const acciones = (h: ReturnType<typeof hojaDeAtajos>) => h.flatMap((g) => g.filas.map((f) => f.accion)).filter(deF18);
    for (const modo of ['taller', 'prueba', 'via', 'mundo', 'repeticion'] as const) expect(acciones(hojaDeAtajos(modo))).toEqual([]);
    for (const f of FRENTES_F18) expect(acciones(hojaDeAtajos('taller', new Set([f]))).sort()).toEqual(BOTONES_F18.filter((b) => FRENTE_DE_BOTON_F18[b] === f).sort());
    expect(acciones(hojaDeAtajos('prueba', new Set(FRENTES_F18)))).toEqual([]);
    const buscar = hojaDeAtajos('taller', new Set(['paleta'])).flatMap((g) => g.filas).find((f) => f.accion === 'paletaBuscar');
    expect(buscar).toMatchObject({ teclas: ['Ctrl + F'], texto: 'Buscar una pieza' });
  });
});

describe('separar (D-164)', () => {
  const g = KIT_MOTOR_EJEMPLO;
  const LISTA = { f18: { listas: ['separar'] } } as const;
  it('se va con su soldadura y, desde afuera, con su conjunto; en la mesa, pieza por pieza', () => {
    expect(conLoSoldado(['d1'], g)).toEqual(['m1', 'c1', 'd1', 'p1', 'k1', 'v1']);
    expect(conLoSoldado(['d1'], g, 'motor-1')).toEqual(['d1']);
    expect(conLoSoldado(['b1'], g)).toEqual(['b1']);
    const soldado = { ...g, piezas: g.piezas.map((p) => (['b1', 't1'].includes(p.uid) ? { ...p, soldadura: 's1' } : p)) };
    expect(conLoSoldado(['t1'], soldado)).toEqual(['b1', 't1']);
    expect(conLoSoldado(['zz'], g)).toEqual([]);
  });
  it('no sale hasta que su frente la pone; luego, encendida solo si algo la une a lo demás', () => {
    expect(accionSepararPara(['t1'], g)).toBeNull();
    expect(accionSepararPara([], g, LISTA)).toBeNull();
    expect(accionSepararPara(['t1'], g, LISTA)).toEqual({ id: 'separar', etiqueta: 'Separar', herramienta: null, disponible: true, lugar: 'barra', boton: 'separar' });
    expect(accionSepararPara(['t1'], { ...g, uniones: [] }, LISTA)).toMatchObject({ disponible: false, motivo: 'No está unida a nada más.' });
    // Todo elegido: no queda nada de qué separarlo.
    expect(accionSepararPara(g.piezas.map((p) => p.uid), g, LISTA)).toMatchObject({ disponible: false });
  });
  it('una pieza suelta trae «Unir» en lugar de «Separar», y «La otra» solo desde «Verlas»', () => {
    const suelto = { ...g, uniones: [] };
    const ids = (piezas: string[], f18: object, mesa: string | null = null) => accionesF18Para(piezas, suelto, { f18: { listas: ACCIONES_F18, ...f18 } }, mesa).map((a) => a.id);
    expect(accionesF18Para(['t1'], g)).toEqual([]);
    expect(accionesF18Para(['t1'], g, { f18: { sueltas: ['t1'], viendoSueltas: true } })).toEqual([]);
    expect(ids(['t1'], {})).toEqual(['separar']);
    expect(ids(['t1'], { sueltas: ['t1', 'b1'] })).toEqual(['unirSuelta']);
    expect(ids(['t1'], { sueltas: ['t1', 'b1'], viendoSueltas: true })).toEqual(['unirSuelta', 'otraSuelta']);
    expect(ids(['t1'], { sueltas: ['t1'], viendoSueltas: true })).toEqual(['unirSuelta']);
    // Una suelta y otra que no: manda separar. En la mesa, la pieza suelta del conjunto va sola.
    expect(ids(['t1', 'b1'], { sueltas: ['t1'] })).toEqual(['separar']);
    expect(ids(['d1'], { sueltas: ['d1'] }, 'motor-1')).toEqual(['unirSuelta']);
    expect(accionesF18Para(['t1'], g, { f18: { listas: ['unirSuelta'], sueltas: ['t1'] } })).toEqual([{ id: 'unirSuelta', etiqueta: 'Unir', herramienta: null, disponible: true, lugar: 'barra' }]);
  });
  it('«Convertir en kit» sale en «Más» solo con un conjunto entero elegido desde afuera', () => {
    const motor = g.piezas.filter((p) => p.conjunto === 'motor-1').map((p) => p.uid);
    const f18 = { listas: ['convertirEnKit'] } as const;
    expect(accionesF18Para(motor, g, { f18 })).toEqual([{ id: 'convertirEnKit', etiqueta: 'Convertir en kit', herramienta: null, disponible: true, lugar: 'mas' }]);
    expect(accionesF18Para(motor, g, { f18 }, 'motor-1')).toEqual([]);
    for (const otras of [motor.slice(1), [...motor, 't1'], ['t1'], []]) expect(accionesF18Para(otras, g, { f18 })).toEqual([]);
    expect(accionesF18Para(motor, g, { f18: { listas: ACCIONES_F18 } }).map((a) => a.id)).toEqual(['separar', 'convertirEnKit']);
  });
  it('solo empieza sobre lo ya elegido, fuera de las asas y sin Mayús', () => {
    const i: InicioDeJalar = { pieza: 't1', asa: null, elegidas: ['t1'], mayus: false };
    expect(puedeJalar(i)).toBe(true);
    for (const cambio of [{ pieza: null }, { pieza: 'b1' }, { asa: 'mover-x' as InicioDeJalar['asa'] }, { mayus: true }, { elegidas: [] }]) expect(puedeJalar({ ...i, ...cambio })).toBe(false);
    expect(UMBRAL_SEPARAR_PX.dedo).toBeGreaterThan(UMBRAL_SEPARAR_PX.raton);
  });
});
