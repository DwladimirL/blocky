// F19 · BL-T19-CONTRATOS (D-174, D-177 a D-179): las teclas de las marchas no pisan ninguna, la barra solo muestra lo que esté listo, y la lógica conoce la orden y el sensor de la marcha.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CAJA_ARMADA_EJEMPLO, CARRO_CONVERTIDOR_EJEMPLO, CARRO_TRANSMISION_EJEMPLO, PIEZAS_TRANSMISION_EJEMPLO } from '../../../src/contratos/ejemplos';
import { BOTONES, BOTONES_F19, DESCRIPCION_ACCIONES, FRENTE_DE_BOTON_F19, FRENTES_F19, TECLAS_F19, type BotonEntrada, type FrenteF19, type PerfilEntrada } from '../../../src/contratos/entrada';
import { leerSensorMarcha, logicaBienFormada, ORDENES_LOGICA, ordenesQueAcepta, SENSOR_MARCHA, SENSORES_LOGICA, validarLogica, type LogicaVehiculo } from '../../../src/contratos/logica';
import { ACCIONES_F19, accionesF19Para, ETIQUETAS_F19, unionesConSuEje, type ContextoAcciones } from '../../../src/contratos/seleccion';
import type { TelemetriaTransmision } from '../../../src/contratos/transmision';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';

const PRUEBA: PerfilEntrada = { modo: 'manejo', vehiculo: 'tierra' };
const deF19 = (b: string) => (BOTONES_F19 as readonly string[]).includes(b);
const TECLAS = [...new Set(Object.values(TECLAS_F19).flat() as string[])];
const suyos = (f: FrenteF19) => BOTONES_F19.filter((b) => FRENTE_DE_BOTON_F19[b] === f);
function toque(e: EstadoEntrada, t: string, repetida = false): { usada: boolean[]; botones: BotonEntrada[] } {
  const mod = { ctrl: t.includes('Ctrl+'), shift: t.includes('Shift+') };
  const codigo = t.split('+').at(-1)!;
  const baja = e.procesarTecla(codigo, true, mod, repetida);
  const p = e.leer(1).pulsados;
  const sube = e.procesarTecla(codigo, false, mod);
  e.leer(2);
  return { usada: [baja, sube], botones: BOTONES.filter((b) => p[b]) };
}
interface Armado {
  prueba?: boolean;
  via?: boolean;
  kit?: boolean;
  guia?: boolean;
  f19?: readonly FrenteF19[];
}
function entrada(o: Armado = {}, vale = true): EstadoEntrada {
  const e = new EstadoEntrada();
  if (o.prueba) e.cambiarPerfil(PRUEBA);
  if (o.via) e.fijarModoVia(true);
  if (o.kit) e.fijarConsultaF18('kit', () => true);
  if (o.guia) e.fijarConsultaGuia(() => true);
  for (const f of o.f19 ?? []) e.fijarConsultaF19(f, () => vale);
  return e;
}
const LUGARES: Armado[] = [{}, { via: true }, { kit: true }, { guia: true }, { prueba: true }];

describe('las teclas de F19', () => {
  it('cada botón tiene tecla, frente y descripción', () => {
    for (const tabla of [TECLAS_F19, FRENTE_DE_BOTON_F19]) expect(Object.keys(tabla)).toEqual([...BOTONES_F19]);
    for (const b of BOTONES_F19) expect([BOTONES.includes(b), DESCRIPCION_ACCIONES[b].texto.length > 0]).toEqual([true, true]);
    expect(new Set(Object.values(FRENTE_DE_BOTON_F19))).toEqual(new Set(FRENTES_F19));
  });
  it('estaban libres en la prueba y en el taller sin kit ni guía', () => {
    for (const b of suyos('marchas')) expect(toque(entrada({ prueba: true }), TECLAS_F19[b][0])).toEqual({ usada: [false, false], botones: [] });
    for (const f of ['camino', 'caja'] as const) for (const b of suyos(f)) expect(toque(entrada(), TECLAS_F19[b][0])).toEqual({ usada: [false, false], botones: [] });
  });
  it('enganchadas sin nada que hacer, cada tecla hace lo de antes en todas partes', () => {
    for (const lugar of LUGARES) for (const t of TECLAS) expect(toque(entrada({ ...lugar, f19: FRENTES_F19 }, false), t), `${t} ${JSON.stringify(lugar)}`).toEqual(toque(entrada(lugar), t));
  });
  it('las marchas pulsan lo suyo solo en la prueba; el camino y la caja, solo en el taller', () => {
    for (const f of FRENTES_F19)
      for (const b of suyos(f)) {
        const en = (o: Armado) => toque(entrada({ ...o, f19: [f] }), TECLAS_F19[b][0]).botones;
        expect([en({ prueba: true }), en({}).filter(deF19)], b).toEqual(f === 'marchas' ? [[b], []] : [[], [b]]);
        expect(en({ via: true }).filter(deF19), b).toEqual([]);
      }
  });
  it('un kit abierto y la guía del motor mandan sobre el camino y la caja; en la mesa, la caja sobre el camino', () => {
    const f19 = ['camino', 'caja'] as const;
    expect(['KeyQ', 'Shift+KeyQ', 'Period'].map((t) => toque(entrada({ kit: true, f19 }), t).botones)).toEqual([['kitTomar'], ['kitCompletar'], ['kitSiguiente']]);
    expect(['KeyQ', 'Shift+KeyQ'].map((t) => toque(entrada({ guia: true, f19 }), t).botones)).toEqual([['guiaIr'], ['guiaCompletar']]);
    expect(['KeyQ', 'Shift+KeyQ', 'Period'].map((t) => toque(entrada({ f19 }), t).botones)).toEqual([['cajaSeguir'], ['caminoCompletar'], ['cajaMarcha']]);
  });
  it('mantener no repite, con Ctrl no son de nadie, y quitar la consulta las apaga', () => {
    for (const prueba of [true, false]) {
      const e = entrada({ prueba, f19: FRENTES_F19 });
      for (const t of TECLAS) expect([...toque(e, t, true).botones, ...toque(e, `Ctrl+${t}`).botones].filter(deF19), t).toEqual([]);
      for (const f of FRENTES_F19) e.fijarConsultaF19(f, null);
      expect(TECLAS.flatMap((t) => toque(e, t).botones).filter(deF19)).toEqual([]);
    }
  });
  it('con el dedo, cada una se pulsa desde su botón en pantalla', () => {
    const e = entrada({ prueba: true });
    for (const b of BOTONES_F19) {
      e.pulsarUnaVez(b);
      const p = e.leer(1).pulsados;
      expect(BOTONES.filter((x) => p[x])).toEqual([b]);
      e.leer(2);
    }
  });
  it('la hoja «?» no lista ninguna hasta que su frente funcione', () => {
    const filas = (listos: readonly FrenteF19[], modo: 'prueba' | 'taller') =>
      hojaDeAtajos(modo, new Set(listos))
        .flatMap((g) => g.filas)
        .map((f) => f.accion)
        .filter(deF19)
        .sort();
    expect([filas([], 'prueba'), filas([], 'taller')]).toEqual([[], []]);
    expect(filas(FRENTES_F19, 'prueba')).toEqual([...suyos('marchas')].sort());
    expect(filas(FRENTES_F19, 'taller')).toEqual([...suyos('camino'), ...suyos('caja')].sort());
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
  const def = cargarCatalogo({ ...CATALOGO_F13, piezas: [...CATALOGO_F13.piezas.filter((d) => !d.piezaTransmision), ...PIEZAS_TRANSMISION_EJEMPLO] }).obtener;
  const con = (parametros: object, entradas = ['k']): LogicaVehiculo =>
    ({ modos: [], bloques: [{ id: 'k', tipo: 'tecla', parametros: { grupo: 1, modo: 'mantener' }, entradas: [] }, { id: 'n', tipo: 'numero', parametros: { valor: 2, unidad: '' }, entradas: [] }, { id: 's', tipo: 'mandar-pieza', parametros, entradas }] }) as unknown as LogicaVehiculo;
  const errores = (parametros: object, entradas?: string[]) => validarLogica(con(parametros, entradas), CARRO_TRANSMISION_EJEMPLO, def).filter((e) => e.bloque === 's').map((e) => e.motivo).join(' ');

  it('solo la caja la acepta, y ninguna pieza de antes cambia sus órdenes', () => {
    expect(PIEZAS_TRANSMISION_EJEMPLO.map((d) => [d.id, ordenesQueAcepta(d).includes('marcha')])).toEqual([['motor-con-brida', false], ['acople', false], ['caja-marchas', true], ['cardan', false], ['diferencial', false]]);
    expect(CATALOGO_F13.piezas.filter((d) => ordenesQueAcepta(d).includes('marcha')).map((d) => d.id)).toEqual(['caja-marchas']);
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
