// Lo que se dice y se oye de las marchas (F19, `Marchas.md` v2): la placa, un aviso a la vez, la marcha en la repetición y las vueltas de verdad en neutro.
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { CASOS_TRANSMISION_EJEMPLO, CARRO_TRANSMISION_EJEMPLO, UIDS_TRANSMISION as U } from '../../../src/contratos/ejemplos/transmision';
import { accionesVacias } from '../../../src/contratos/entrada';
import { NEUTRO, REVERSA, type TelemetriaTransmision, type UsoPieza } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { ReproductorRepeticion } from '../../../src/manejo/repeticion/reproductor';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { avisoDeTransmision, marchasDeLista, sinLoDeTransmision, textoPlaca } from '../../../src/ui/marchas';
import { EscenaAnotada, escenaMuda } from '../repeticion/ayudas';
import { def, DT } from '../transmision/ayudas';

beforeAll(iniciarRapier);

const T: TelemetriaTransmision = {
  motor: U.motor, modo: 'automatico', marchas: 5, puesta: 2, cambio: null, rpmMotor: 2500, rpmCardan: 1200, patina: 0, usos: [], rotas: [], falta: null,
};
const uso = (papel: UsoPieza['papel'], x: number, unidad: UsoPieza['unidad'] = 'N·m'): UsoPieza => ({ pieza: papel, papel, llega: x * 100, aguanta: 100, unidad, uso: x });
const papelDe = (uid: string) => (uid === U.cardan ? ('cardan' as const) : undefined);
const aviso = (t: Partial<TelemetriaTransmision>, yaCerca = false) => avisoDeTransmision([{ ...T, ...t }], papelDe, yaCerca);
const casoSin = (nombre: string) => CASOS_TRANSMISION_EJEMPLO.find((c) => c.nombre === nombre)!;

describe('la placa', () => {
  const placa = (t: Partial<TelemetriaTransmision>) => textoPlaca({ t: { ...T, ...t }, pedida: 2, rpmCorte: 5000, parado: false });
  it('dice el modo, la marcha y qué tan cerca del corte va el motor', () => {
    expect(placa({})).toMatchObject({ arriba: 'Auto', de: null, marcha: '2', rpmPct: 50 });
    expect(placa({ modo: 'manual', puesta: REVERSA })).toMatchObject({ arriba: 'Manual', marcha: 'R' });
    expect(placa({ puesta: NEUTRO, rpmMotor: 9000 })).toMatchObject({ marcha: 'N', rpmPct: 100 });
  });
  it('mientras cambia enseña la vieja y la nueva; si patina, lo dice', () => {
    expect(placa({ cambio: { de: 2, a: 3 } as TelemetriaTransmision['cambio'], patina: 0.4 })).toMatchObject({ arriba: 'cambia', de: '2', marcha: '3' });
    expect(placa({ patina: 0.4 }).arriba).toBe('≈ patina');
  });
  it('sus vueltas llevan unidad y dicen qué las sube y qué las baja', () => {
    expect(placa({}).ayuda).toMatch(/rpm.*Suben al acelerar.*bajan/);
  });
  it('la lista va de R a la última', () => expect(marchasDeLista(3)).toEqual([REVERSA, NEUTRO, 1, 2, 3]));
});

describe('un aviso a la vez', () => {
  const rota = [{ ...uso('cardan', 1.4), pieza: U.cardan }] as unknown as TelemetriaTransmision['rotas'];
  const falta = casoSin('sin cardán').arbol.falta;
  it('gana la rota; por romperse sale desde el 85 % y no parpadea al borde', () => {
    expect(aviso({ rotas: rota, usos: [uso('caja', 0.95)] })?.tipo).toBe('rota');
    expect(aviso({ usos: [uso('caja', 0.9), uso('cardan', 0.88)] })).toMatchObject({ tipo: 'cerca', usoPct: 90, titulo: expect.stringContaining('90 %') });
    expect(aviso({ usos: [uso('caja', 0.82)] })).toBeNull();
    expect(aviso({ usos: [uso('caja', 0.82)] }, true)?.tipo).toBe('cerca');
    expect(aviso({ usos: [uso('caja', 0.79)] }, true)).toBeNull();
  });
  it('un cardán que gira de más pide bajar la velocidad, no una marcha más larga', () => {
    expect(aviso({ usos: [uso('cardan', 0.9, 'rpm')] })?.detalle).toContain('baja la velocidad');
    expect(aviso({ usos: [uso('cardan', 0.9)] })?.detalle).toContain('marcha más larga');
  });
  it('el embrague no avisa: patina, y eso va en la placa', () => expect(aviso({ usos: [uso('acople', 1.2)], patina: 0.5 })).toBeNull());
  it('dice qué falta y dónde se corta', () => {
    expect(aviso({ falta })).toMatchObject({ tipo: 'falta', titulo: 'Falta el cardán.', detalle: expect.stringContaining('después de la caja') });
  });
  it('en neutro lo dice solo si se eligió a mano', () => {
    expect(aviso({ modo: 'manual', puesta: NEUTRO })?.tipo).toBe('neutro');
    expect(aviso({ puesta: NEUTRO })).toBeNull();
  });
  it('sin nada que avisar, nada', () => expect(avisoDeTransmision([], papelDe)).toBeNull());
  it('la banda del diagnóstico no repite lo de la transmisión, y deja lo demás', () => {
    const d = { marcadas: [{ uid: 'caja', nivel: 'mal' }, { uid: 'r1', nivel: 'mal' }], causantes: [{ uid: 'caja', motivo: 'x' }, { motivo: 'pesa mucho' }] } as unknown as Parameters<typeof sinLoDeTransmision>[0];
    const q = sinLoDeTransmision(d, new Set(['caja']));
    expect([q.marcadas.map((m) => m.uid), q.causantes.map((c) => c.motivo)]).toEqual([['r1'], ['pesa mucho']]);
    expect(sinLoDeTransmision(d, new Set())).toBe(d);
  });
});

describe('en la prueba', () => {
  const sesion = (g: GrafoVehiculo) => new SesionPrueba(g, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
  const correr = (s: SesionPrueba, segundos: number, acelerar: number, cadaPaso = () => {}) => {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = acelerar;
    s.fijarAcciones(a);
    for (let i = 0; i < Math.round(segundos / DT); i++) {
      s.avanzar(DT);
      cadaPaso();
    }
  };

  it('la repetición enseña la marcha de cada instante; sin caja, ninguna', () => {
    const s = sesion(CARRO_TRANSMISION_EJEMPLO);
    const puestas: number[] = [];
    correr(s, 5, 1, () => puestas.push(s.telemetria.transmisiones![0]!.puesta));
    expect(new Set(puestas).size).toBeGreaterThan(1);
    const r = new ReproductorRepeticion(s.grabacion, { escena: new EscenaAnotada() });
    expect(r.ordenar({ orden: 'abrir', desde: 'prueba' })).toBe(true);
    r.ordenar({ orden: 'pausar' });
    r.cuadro(0);
    expect(s.grabacion.marchaVista).toBe(puestas[0]);
    r.ordenar({ orden: 'saltar', segundos: 60 });
    r.cuadro(0);
    expect(s.grabacion.marchaVista).toBe(puestas.at(-1));

    const sin = sesion(CARRO_EJEMPLO);
    expect(sin.grabacion.conMarcha).toBe(false);
  });

  it('el sonido sigue las vueltas del motor en neutro y mientras cambia', () => {
    const s = sesion(CARRO_TRANSMISION_EJEMPLO);
    let [cambiando, enNeutro] = [0, 0];
    const mirar = () => {
      const t = s.telemetria.transmisiones![0]!;
      if (t.cambio) cambiando++;
      if (t.puesta === NEUTRO) enNeutro++;
      expect(s.telemetria.rpmMotor).toBeCloseTo(t.rpmMotor, 6);
    };
    correr(s, 4, 1, mirar);
    s.marchas!.pedir(NEUTRO);
    correr(s, 1, 1, mirar);
    expect([cambiando > 0, enNeutro > 0]).toEqual([true, true]);
    expect(s.telemetria.rpmMotor).toBeGreaterThan(1000);
  });
});
