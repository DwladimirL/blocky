// El sensor y la orden `marcha` de la lógica (F19, D-179): en texto, en bloques, en el editor de botones y corriendo en una prueba.
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { REVERSA } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cambiarTermino, cambiarTipoEntonces, cambiarTipoTermino, contextoCambios, elegirMarcha, elegirPiezaEntonces } from '../../../src/editor/logica/cambios';
import { leerEnFrase } from '../../../src/editor/logica/frases';
import { listarReglas, reemplazarRegla, reglaNueva } from '../../../src/editor/logica/regla';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { bloquesATexto, textoABloques } from '../../../src/logica/lenguaje';
import { conCajaPuesta, problemasDeLogica, SIN_CAJA } from '../../../src/logica/lenguaje/marcha';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { resumenMonitor } from '../../../src/ui/logica/monitor-modelo';
import { escenaMuda } from '../repeticion/ayudas';
import { carroPesado, def, DT, U } from '../transmision/ayudas';

beforeAll(iniciarRapier);

const leer = (texto: string, g: GrafoVehiculo = carroPesado()): LogicaVehiculo => {
  const r = textoABloques(texto, g, def);
  if (!r.ok) throw new Error(JSON.stringify(r.errores));
  return r.logica;
};
const error = (texto: string, g: GrafoVehiculo = carroPesado()): string => {
  const r = textoABloques(texto, g, def);
  return r.ok ? '' : r.errores[0]!.mensaje;
};
const orden = (l: LogicaVehiculo) => l.bloques.find((b) => b.tipo === 'mandar-pieza')!.parametros;

describe('en texto', () => {
  it.each(['cuando marcha = R: marcha sube', 'cuando tecla 1: marcha baja', 'cuando tecla 1: marcha a 4', 'cuando tecla 1: marcha a R', 'cuando marcha > 3: marcha a N', 'cuando marcha > 3, hasta bajar de 2: marcha baja', 'cuando tecla 1: marcha a (si modo sport entonces 3 si no 1)'])(
    '«%s» va a bloques y vuelve igual',
    (regla) => {
      const texto = `${regla.includes('sport') ? 'modos: eco, sport\n\n' : ''}${regla}`.replace('a (si modo sport entonces 3 si no 1)', 'a si modo sport entonces 3 si no 1');
      expect(bloquesATexto(leer(texto), carroPesado(), def)).toBe(texto);
    },
  );

  it('sin nombre va a la primera caja; también vale con su nombre, y R se lee en minúscula', () => {
    expect(orden(leer('cuando tecla 1: marcha sube'))).toEqual({ pieza: U.caja, orden: 'marcha', marcha: 'subir' });
    const g = carroPesado();
    g.piezas = g.piezas.map((p) => (p.uid === U.caja ? { ...p, nombre: 'Caja' } : p));
    expect(orden(leer('cuando tecla 1: Caja marcha a r', g))).toEqual({ pieza: U.caja, orden: 'marcha', marcha: REVERSA });
    expect(orden(leer('cuando tecla 1: Caja a 2', g))).toEqual({ pieza: U.caja, orden: 'marcha', marcha: 2 });
  });

  it('dice qué está mal: una marcha que no existe, una unidad, una pieza que no es caja', () => {
    expect(error('cuando tecla 1: marcha a 12')).toContain('de 1 a 9');
    expect(error('cuando tecla 1: marcha a 2 km/h')).toContain('sin unidad');
    expect(error('cuando tecla 1: marcha')).toContain('sube');
    const g = carroPesado();
    g.piezas = g.piezas.map((p) => (p.uid === U.motor ? { ...p, nombre: 'Motor' } : p));
    expect(error('cuando tecla 1: Motor marcha sube', g)).toContain('no tiene marchas');
  });

  it('sin caja la regla se guarda, no corre y dice por qué; al poner una caja, ya va a ella', () => {
    const l = leer('cuando marcha = R: marcha sube', CARRO_EJEMPLO);
    expect(bloquesATexto(l, CARRO_EJEMPLO, def)).toBe('cuando marcha = R: marcha sube');
    expect(problemasDeLogica(l, CARRO_EJEMPLO, def).map((p) => p.motivo)).toEqual([SIN_CAJA]);
    expect(orden(conCajaPuesta(l, carroPesado(), def))).toMatchObject({ pieza: U.caja });
    expect(problemasDeLogica(l, carroPesado(), def)).toEqual([]);
  });
});

describe('en el editor de botones', () => {
  it('arma «marcha > 3 → marcha a R» y la vuelve a leer igual', () => {
    const g = carroPesado();
    const c = contextoCambios(g, def, []);
    let r = cambiarTipoTermino(reglaNueva(), 0, 'sensor', c);
    r = cambiarTermino(r, 0, 'sensor', 'marcha', c);
    expect(r.cuando.terminos[0]!.entrada).toEqual({ tipo: 'sensor', sensor: 'marcha', op: '=', valor: REVERSA });
    r = cambiarTermino(cambiarTermino(r, 0, 'op', '>', c), 0, 'valor', 3, c);
    r = elegirMarcha(cambiarTipoEntonces(r, 'marcha', c), REVERSA);
    const { logica, id } = reemplazarRegla(null, null, r);
    expect(listarReglas(logica)[0]).toMatchObject({ id, sencilla: r });
    expect(problemasDeLogica(logica, g, def)).toEqual([]);
    expect(bloquesATexto(logica, g, def)).toBe('cuando marcha > 3: marcha a R');
    expect(leerEnFrase(r, { nombre: () => 'x', unidad: () => '' })).toBe('Cuando la marcha pasa de 3, la caja pone la reversa y queda en Manual.');
  });

  it('tocar la caja en la escena pone la orden de marcha', () => {
    const c = contextoCambios(carroPesado(), def, []);
    expect(elegirPiezaEntonces(reglaNueva(), U.caja, c).entonces).toEqual({ tipo: 'marcha', pieza: U.caja, marcha: 'subir' });
    expect(cambiarTipoEntonces(elegirPiezaEntonces(reglaNueva(), U.caja, c), 'potencia', c).entonces).toEqual({ tipo: 'potencia', orden: 'acelerar', intensidad: 1, rampaS: 0 });
  });
});

describe('corriendo', () => {
  const probar = (texto: string, g = carroPesado()) => {
    const s = new SesionPrueba({ ...g, logica: leer(texto, g) }, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
    const correr = (segundos: number, acelerar = 0, tecla = false) => {
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
      a.ejes.acelerar = acelerar;
      a.botones.grupo1 = a.pulsados.grupo1 = tecla;
      s.fijarAcciones(a);
      for (let i = 0; i < Math.round(segundos / DT); i++) s.avanzar(DT);
    };
    const t = () => s.telemetria.transmisiones![0]!;
    return { s, correr, t };
  };

  it('«sube» cuenta una vez por cada vez que se enciende, y pasa a Manual', () => {
    const { correr, t, s } = probar('mientras tecla 1: marcha sube');
    correr(0.5);
    expect(t()).toMatchObject({ modo: 'automatico', puesta: 1 });
    correr(2, 0, true);
    expect(t()).toMatchObject({ modo: 'manual', puesta: 2 });
    correr(0.1);
    correr(2, 0, true);
    expect(t().puesta).toBe(3);
    s.salir();
  });

  it('el sensor lee la marcha puesta, y la regla la usa', () => {
    const g = carroPesado();
    const { correr, t, s } = probar('cuando marcha > 2: marcha a 2', g);
    correr(8, 1);
    expect(t()).toMatchObject({ modo: 'manual', puesta: 2 });
    expect(s.estadoLogica!.lecturas[0]).toMatchObject({ valor: 2, unidad: '' });
    expect(resumenMonitor(leer('cuando marcha > 2: marcha a 2', g), s.estadoLogica, { nombre: () => 'x', unidad: () => '' }).filas[0]!.lecturas).toEqual(['marcha 2']);
    s.salir();
  });

  it('sin caja, el sensor sale «—» con su motivo y nada se enciende', () => {
    const s = new SesionPrueba({ ...CARRO_EJEMPLO, logica: leer('cuando marcha < 9: marcha sube', CARRO_EJEMPLO) }, def, SUELO_CON_RAMPA, escenaMuda, () => {}, {});
    s.fijarAcciones(accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }));
    s.avanzar(DT);
    expect(s.logica!.problemas.map((p) => p.motivo)).toEqual([SIN_CAJA]);
    expect(s.estadoLogica!.salidas).toEqual([]);
    s.salir();
  });
});
