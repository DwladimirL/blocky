// F20 y F22 · BL-T20-CONTRATOS (criterio 13 de F20): las teclas nuevas no pisan ninguna hasta que su frente las pide, y los registros del panel dan de alta en orden.
import { describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { BOTONES, BOTONES_F20, DESCRIPCION_ACCIONES, FRENTE_DE_BOTON_F20, FRENTES_F20, TECLAS_F20, TECLAS_F20_DE_CONTEXTO, type BotonEntrada, type FrenteF20 } from '../../../src/contratos/entrada';
import { crearRegistro, ordenDeSecciones, type SeccionInspector } from '../../../src/contratos/inspector';
import { relacionesPosibles } from '../../../src/contratos/relaciones';
import { ACCIONES_F20, accionesF20Para, MOTIVO_SIN_OTRA_PIEZA } from '../../../src/contratos/seleccion';
import { modoComun, modoDePieza, ocultasDe, VISTA_INICIAL, type ModoVista } from '../../../src/contratos/vista-piezas';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const TECLAS = Object.values(TECLAS_F20).flat() as string[];
const deF20 = (b: string) => (BOTONES_F20 as readonly string[]).includes(b);
function toque(e: EstadoEntrada, t: string, repetida = false): { usada: boolean; botones: BotonEntrada[] } {
  const mod = { ctrl: t.includes('Ctrl+'), shift: t.includes('Shift+') };
  const codigo = t.split('+').at(-1)!;
  const usada = e.procesarTecla(codigo, true, mod, repetida);
  const p = e.leer(1).pulsados;
  e.procesarTecla(codigo, false, mod);
  e.leer(2);
  return { usada, botones: BOTONES.filter((b) => p[b]) };
}
function entrada(donde: 'taller' | 'via' | 'prueba' = 'taller', frentes: readonly FrenteF20[] = [], vale = true): EstadoEntrada {
  const e = new EstadoEntrada();
  if (donde === 'prueba') e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
  if (donde === 'via') e.fijarModoVia(true);
  for (const f of frentes) e.fijarConsultaF20(f, () => vale);
  return e;
}

describe('las teclas de F20 y F22', () => {
  it('cada botón tiene una tecla propia, frente y descripción', () => {
    for (const tabla of [TECLAS_F20, FRENTE_DE_BOTON_F20]) expect(Object.keys(tabla)).toEqual([...BOTONES_F20]);
    for (const b of BOTONES_F20) expect([BOTONES.includes(b), DESCRIPCION_ACCIONES[b].texto.length > 0]).toEqual([true, true]);
    expect(new Set(Object.values(FRENTE_DE_BOTON_F20))).toEqual(new Set(FRENTES_F20));
    expect(new Set(TECLAS).size).toBe(TECLAS.length);
  });
  it('estaban libres en el taller, menos las que se dicen de contexto', () => {
    for (const t of TECLAS.filter((x) => !(TECLAS_F20_DE_CONTEXTO as readonly string[]).includes(x))) expect(toque(entrada(), t), t).toEqual({ usada: false, botones: [] });
  });
  it('sin nada que hacer, cada tecla hace lo de antes en todas partes', () => {
    for (const d of ['taller', 'via', 'prueba'] as const) for (const t of TECLAS) expect(toque(entrada(d, FRENTES_F20, false), t), `${t} ${d}`).toEqual(toque(entrada(d), t));
  });
  it('enganchadas, pulsan lo suyo solo en el taller, y con Ctrl no', () => {
    for (const b of BOTONES_F20) {
      const [t] = TECLAS_F20[b];
      const f = [FRENTE_DE_BOTON_F20[b]];
      expect(toque(entrada('taller', f), t), b).toEqual({ usada: true, botones: [b] });
      for (const d of ['via', 'prueba'] as const) expect(toque(entrada(d, f), t).botones.filter(deF20)).toEqual([]);
      expect(toque(entrada('taller', f), `Ctrl+${t}`).botones.filter(deF20)).toEqual([]);
      expect(toque(entrada('taller', f), t, true).botones.filter(deF20), b).toEqual(f[0] === 'mover' ? [b] : []);
    }
  });
  it('la hoja «?» no lista ninguna hasta que su frente funcione', () => {
    const filas = (listos: readonly FrenteF20[]) => hojaDeAtajos('taller', new Set(listos)).flatMap((g) => g.filas).map((f) => f.accion).filter(deF20).sort();
    expect(filas([])).toEqual([]);
    expect(filas(FRENTES_F20)).toEqual([...BOTONES_F20].sort());
  });
});

describe('la barra, el panel y la vista', () => {
  it('las relaciones posibles salen con la más natural primero', () => {
    expect(relacionesPosibles('cara', 'cara')).toEqual(['coincidente', 'distancia', 'paralela', 'angulo']);
    expect(relacionesPosibles('cara', 'eje')).toEqual(['coincidente', 'paralela', 'angulo', 'distancia']);
    expect(relacionesPosibles('eje', 'arista')).toEqual(['concentrica', 'paralela', 'distancia', 'angulo']);
    expect(relacionesPosibles('eje', 'punto')).toEqual(['concentrica', 'distancia']);
  });
  it('las acciones salen solo si están listas; «Relacionar» pide otra pieza', () => {
    const f20 = { listas: ACCIONES_F20 };
    expect(accionesF20Para(['b1'], CARRO_EJEMPLO)).toEqual([]);
    expect(accionesF20Para(['zz'], CARRO_EJEMPLO, { f20 })).toEqual([]);
    expect(accionesF20Para(['b1'], CARRO_EJEMPLO, { f20 }).map((x) => [x.id, x.disponible])).toEqual([['ver', true], ['relacionar', true]]);
    expect(accionesF20Para(['b1'], { piezas: CARRO_EJEMPLO.piezas.slice(0, 1) }, { f20 })[1]).toMatchObject({ disponible: false, motivo: MOTIVO_SIN_OTRA_PIEZA });
  });
  it('el registro ordena, reemplaza por id, avisa y se quita', () => {
    const s = (id: SeccionInspector['id'], titulo: string = id): SeccionInspector => ({ id, titulo, abierta: true, estado: () => ({ tipo: 'no-va' }), pintar: () => {} });
    const r = crearRegistro(ordenDeSecciones);
    let avisos = 0;
    const dejar = r.alCambiar(() => avisos++);
    const quitarViejo = r.registrar(s('pasos'));
    r.registrar(s('pieza'));
    r.registrar(s('pasos', 'nuevo'));
    quitarViejo();
    expect([r.lista.map((x) => x.titulo), avisos]).toEqual([['pieza', 'nuevo'], 3]);
    r.avisar();
    dejar();
    r.avisar();
    expect(avisos).toBe(4);
  });
  it('el modo propio manda sobre el de todo, y una mezcla no tiene modo común', () => {
    const v = { ...VISTA_INICIAL, todo: 'transparente' as const, modos: new Map<string, ModoVista>([['a', 'oculta'], ['b', 'normal']]) };
    expect(['a', 'b', 'c'].map((u) => modoDePieza(v, u))).toEqual(['oculta', 'normal', 'transparente']);
    expect([modoComun(v, ['a']), modoComun(v, ['a', 'b']), modoComun(v, [])]).toEqual(['oculta', null, null]);
    expect(ocultasDe(v, [{ uid: 'a' }, { uid: 'b' }])).toEqual(['a']);
  });
});
