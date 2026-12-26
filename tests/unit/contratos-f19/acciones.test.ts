// F19 · BL-T19-CONTRATOS (D-174, D-177 a D-179): las teclas de las marchas no pisan ninguna, la barra solo muestra lo que esté listo, y la lógica conoce la orden y el sensor de la marcha.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CAJA_ARMADA_EJEMPLO, CARRO_CONVERTIDOR_EJEMPLO, CARRO_TRANSMISION_EJEMPLO, PIEZAS_TRANSMISION_EJEMPLO } from '../../../src/contratos/ejemplos';
import { BOTONES, BOTONES_F19, DESCRIPCION_ACCIONES, TECLAS_F19, type BotonEntrada, type PerfilEntrada } from '../../../src/contratos/entrada';
import { leerSensorMarcha, logicaBienFormada, ORDENES_LOGICA, ordenesQueAcepta, SENSOR_MARCHA, SENSORES_LOGICA, validarLogica, type LogicaVehiculo } from '../../../src/contratos/logica';
import { ACCIONES_F19, accionesF19Para, ETIQUETAS_F19, unionesConSuEje, type ContextoAcciones } from '../../../src/contratos/seleccion';
import type { TelemetriaTransmision } from '../../../src/contratos/transmision';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const PRUEBA: PerfilEntrada = { modo: 'manejo', vehiculo: 'tierra' };
const TECLAS = Object.values(TECLAS_F19).flat() as string[];
function toque(e: EstadoEntrada, codigo: string, o: { repetida?: boolean; ctrl?: boolean; shift?: boolean } = {}): { usada: boolean[]; botones: BotonEntrada[] } {
  const mod = { ctrl: !!o.ctrl, shift: !!o.shift };
  const baja = e.procesarTecla(codigo, true, mod, !!o.repetida);
  const p = e.leer(1).pulsados;
  const sube = e.procesarTecla(codigo, false, mod);
  e.leer(2);
  return { usada: [baja, sube], botones: BOTONES.filter((b) => p[b]) };
}
function enPrueba(consulta?: () => boolean): EstadoEntrada {
  const e = new EstadoEntrada();
  e.cambiarPerfil(PRUEBA);
  if (consulta) e.fijarConsultaF19(consulta);
  return e;
}

describe('las teclas de las marchas', () => {
  it('cada botón tiene tecla y descripción', () => {
    expect(Object.keys(TECLAS_F19)).toEqual([...BOTONES_F19]);
    for (const b of BOTONES_F19) expect([BOTONES.includes(b), DESCRIPCION_ACCIONES[b].texto.length > 0]).toEqual([true, true]);
  });
  it('en la prueba estaban libres; sin enganchar, o sin caja, siguen sin hacer nada', () => {
    for (const e of [enPrueba(), enPrueba(() => false)]) for (const t of TECLAS) expect(toque(e, t), t).toEqual({ usada: [false, false], botones: [] });
  });
  it('con una caja, cada una pulsa lo suyo una vez; con Ctrl o Mayús, ninguna', () => {
    const e = enPrueba(() => true);
    expect(TECLAS.map((t) => toque(e, t).botones)).toEqual(BOTONES_F19.map((b) => [b]));
    for (const t of TECLAS) {
      expect(toque(e, t, { repetida: true }).botones).toEqual([]);
      for (const m of [{ ctrl: true }, { shift: true }]) expect(toque(e, t, m).botones.filter((b) => (BOTONES_F19 as readonly string[]).includes(b))).toEqual([]);
    }
    e.fijarConsultaF19(null);
    expect(TECLAS.flatMap((t) => toque(e, t).botones)).toEqual([]);
  });
  it('en el taller, en la Vía y con un kit abierto hacen lo de antes aunque haya caja', () => {
    const armar = (via: boolean, kit: boolean, f19: boolean) => {
      const e = new EstadoEntrada();
      if (f19) e.fijarConsultaF19(() => true);
      if (kit) e.fijarConsultaF18('kit', () => true);
      e.fijarModoVia(via);
      return e;
    };
    for (const via of [false, true]) for (const kit of [false, true]) for (const t of TECLAS) expect(toque(armar(via, kit, true), t), `${t} vía ${via} kit ${kit}`).toEqual(toque(armar(via, kit, false), t));
  });
  it('con el dedo, cada una se pulsa desde su botón en pantalla', () => {
    const e = enPrueba();
    for (const b of BOTONES_F19) {
      e.pulsarUnaVez(b);
      const p = e.leer(1).pulsados;
      expect(BOTONES.filter((x) => p[x])).toEqual([b]);
      e.leer(2);
    }
  });
  it('la hoja «?» no las muestra hasta que funcionen', () => {
    const filas = (listos: ReadonlySet<'marchas'>, modo: 'prueba' | 'taller') => hojaDeAtajos(modo, listos).flatMap((g) => g.filas).filter((f) => (BOTONES_F19 as readonly string[]).includes(f.accion)).map((f) => f.accion);
    expect([filas(new Set(), 'prueba'), filas(new Set(['marchas']), 'prueba'), filas(new Set(['marchas']), 'taller')]).toEqual([[], [...BOTONES_F19], []]);
  });
});

describe('las acciones de lo elegido', () => {
  const f19: ContextoAcciones['f19'] = { listas: ACCIONES_F19, articulaciones: ['u8'], esDeTransmision: (u) => ['a1', 'c1', 'k1', 'd1'].includes(u) };
  const de = (piezas: string[], g = CARRO_TRANSMISION_EJEMPLO, c = f19) => accionesF19Para(piezas, g, { f19: c }).map((a) => [a.id, a.etiqueta, a.activa ?? null, a.disponible]);
  it('ninguna sale si no está lista, sin nada elegido o en un contexto de antes', () => {
    expect(accionesF19Para(['n1'], CAJA_ARMADA_EJEMPLO, {})).toEqual([]);
    expect(de(['n1'], CAJA_ARMADA_EJEMPLO, { ...f19, listas: [] })).toEqual([]);
    expect(de([])).toEqual([]);
    expect(de(['zz'])).toEqual([]);
  });
  it('«Fijo al eje» sale en una pieza puesta en un eje, y ya fija dice «Gira suelto»', () => {
    expect(de(['n2'], CAJA_ARMADA_EJEMPLO)).toEqual([['fijoAlEje', ETIQUETAS_F19.fijoAlEje, false, true]]);
    expect(de(['n1'], CAJA_ARMADA_EJEMPLO)).toEqual([['fijoAlEje', 'Gira suelto', true, true]]);
    expect(de(['n1', 'n2'], CAJA_ARMADA_EJEMPLO)).toEqual([]);
    // El eje no se fija a sí mismo: la acción es de la pieza del agujero.
    expect([unionesConSuEje('e1', CAJA_ARMADA_EJEMPLO).length, unionesConSuEje('n1', CAJA_ARMADA_EJEMPLO).map((u) => u.uid)]).toEqual([0, ['u5']]);
  });
  it('«Rígida al manejar» mira solo las articulaciones hechas a mano', () => {
    expect(de(['r1'])).toEqual([['rigidaAlManejar', ETIQUETAS_F19.rigidaAlManejar, true, true]]);
    const viva = { ...CARRO_TRANSMISION_EJEMPLO, uniones: CARRO_TRANSMISION_EJEMPLO.uniones.map((u) => (u.uid === 'u8' ? { ...u, viva: true as const } : u)) };
    expect(de(['r1'], viva)).toEqual([['rigidaAlManejar', ETIQUETAS_F19.rigidaAlManejar, false, true]]);
    expect(de(['r2'])).toEqual([]);
  });
  it('«A la medida» se apaga si ya sigue al motor, y dice por qué', () => {
    expect(de(['c1'])).toEqual([['aLaMedida', ETIQUETAS_F19.aLaMedida, null, false]]);
    expect(de(['c1'], CARRO_CONVERTIDOR_EJEMPLO)).toEqual([['aLaMedida', ETIQUETAS_F19.aLaMedida, null, true]]);
    // Elegir convertidor no es una medida puesta a mano.
    expect(de(['a1'], CARRO_CONVERTIDOR_EJEMPLO)).toEqual([['aLaMedida', ETIQUETAS_F19.aLaMedida, null, false]]);
    expect(accionesF19Para(['c1'], CARRO_TRANSMISION_EJEMPLO, { f19 })[0]!.motivo).toMatch(/motor/);
  });
});

describe('la marcha en la lógica (D-179)', () => {
  const def = cargarCatalogo({ ...CATALOGO_F13, piezas: [...CATALOGO_F13.piezas, ...PIEZAS_TRANSMISION_EJEMPLO] }).obtener;
  const con = (parametros: object, entradas = ['k']): LogicaVehiculo =>
    ({ modos: [], bloques: [{ id: 'k', tipo: 'tecla', parametros: { grupo: 1, modo: 'mantener' }, entradas: [] }, { id: 'n', tipo: 'numero', parametros: { valor: 2, unidad: '' }, entradas: [] }, { id: 's', tipo: 'mandar-pieza', parametros, entradas }] }) as unknown as LogicaVehiculo;
  const errores = (parametros: object, entradas?: string[]) => validarLogica(con(parametros, entradas), CARRO_TRANSMISION_EJEMPLO, def).filter((e) => e.bloque === 's').map((e) => e.motivo).join(' ');

  it('solo la caja la acepta, y ninguna pieza de antes cambia sus órdenes', () => {
    expect(PIEZAS_TRANSMISION_EJEMPLO.map((d) => [d.id, ordenesQueAcepta(d).includes('marcha')])).toEqual([['motor-con-brida', false], ['acople', false], ['caja-marchas', true], ['cardan', false], ['diferencial', false]]);
    expect(CATALOGO_F13.piezas.some((d) => ordenesQueAcepta(d).includes('marcha'))).toBe(false);
    expect(ORDENES_LOGICA).toContain('marcha');
  });
  it('subir, bajar, una marcha o la que dé un bloque; nada más', () => {
    for (const marcha of ['subir', 'bajar', -1, 0, 3]) expect(errores({ pieza: 'c1', orden: 'marcha', marcha }), String(marcha)).toBe('');
    expect(errores({ pieza: 'c1', orden: 'marcha' }, ['k', 'n'])).toBe('');
    expect(errores({ pieza: 'c1', orden: 'marcha' })).toMatch(/subir, bajar/);
    expect(errores({ pieza: 'c1', orden: 'marcha', marcha: 1 }, ['k', 'n'])).toMatch(/deja solo una/);
    expect(errores({ pieza: 'c1', orden: 'marcha', marcha: 1, intensidad: 1 })).toMatch(/no lleva intensidad/);
    expect(errores({ pieza: 'm1', orden: 'marcha', marcha: 1 })).not.toBe('');
    for (const marcha of ['arriba', 1.5, 99, {}, null]) expect(logicaBienFormada(con({ pieza: 'c1', orden: 'marcha', marcha })), String(marcha)).toBe(false);
    expect(logicaBienFormada(con({ pieza: 'm1', orden: 'acelerar', intensidad: 1, marcha: 1 }))).toBe(false);
  });
  it('el sensor lee la puesta, y sin caja no da 0: dice por qué', () => {
    expect(leerSensorMarcha({ transmisiones: [{ puesta: -1 } as TelemetriaTransmision] })).toEqual({ valor: -1 });
    expect([leerSensorMarcha({}), leerSensorMarcha({ transmisiones: [] })]).toEqual([{ valor: null, motivo: 'sin caja de marchas' }, { valor: null, motivo: 'sin caja de marchas' }]);
    expect(SENSORES_LOGICA as readonly string[]).not.toContain(SENSOR_MARCHA);
  });
});
