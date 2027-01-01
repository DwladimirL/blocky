// BL-T24-SONIDO · el enganche con el juego: qué le llega a cada voz en cada cuadro, con y sin motor propio, y cuándo calla o suelta.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Contexto } from '../../../src/arranque/contexto';
import { SonidoDeMotores } from '../../../src/audio/motores';
import { registrarAudio } from '../../../src/audio/registro';
import { SeguidorSonido } from '../../../src/audio/seguidor';
import { cargarCatalogo, CATALOGO_CON_CINTA } from '../../../src/catalogo';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { CARRO_MOTOR_PROPIO_EJEMPLO, ESTADO_EN_MARCHA_EJEMPLO } from '../../../src/contratos/ejemplos/motor-propio';
import type { EstadoMotorPropio } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';

const def = cargarCatalogo(CATALOGO_CON_CINTA).obtener;
const DT = 1 / 60;
function juego(grafo: GrafoVehiculo, estados: EstadoMotorPropio[] | null) {
  const prueba = () => ({ sim: { cortesDeLaPrueba: [] as { cuelga: string[] }[] }, telemetria: { rpmMotor: 3100, velocidadKmh: 36 } });
  const ctx = { def, prueba: prueba(), pruebaGrafo: grafo, repeticion: { detenida: false }, motorPropio: estados && { estados } };
  return { ctx, prueba, cuadro: registrarAudio(ctx as unknown as Contexto) };
}

describe('enganche del sonido', () => {
  const voz = vi.spyOn(SeguidorSonido.prototype, 'cuadro');
  const empezar = vi.spyOn(SonidoDeMotores.prototype, 'empezar');
  const suenan = vi.spyOn(SonidoDeMotores.prototype, 'cuadro');
  const callar = vi.spyOn(SonidoDeMotores.prototype, 'callar');
  const salir = vi.spyOn(SonidoDeMotores.prototype, 'salir');
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    for (const f of [voz, empezar, suenan, callar, salir]) f.mockClear();
  });

  for (const estados of [null, []]) {
    it(`un vehículo sin motor propio llama a la misma voz con los mismos valores (${estados ? 'sin estados' : 'sin el nodo'})`, () => {
      const { cuadro } = juego(chasisDeEscalera(), estados);
      cuadro(DT, 0.7);
      expect(voz).toHaveBeenCalledWith({ rpmMotor: 3100, acelerador: 0.7, velocidadMs: 10, cintaMs: 0, masaKg: expect.any(Number), cilindros: 4, dtS: DT });
      expect(empezar).not.toHaveBeenCalled();
      expect(suenan).not.toHaveBeenCalled();
    });
  }

  it('con motor propio, el suyo va aparte; la pausa lo calla sin soltarlo y otra prueba empieza de nuevo', () => {
    const e = [ESTADO_EN_MARCHA_EJEMPLO];
    const { ctx, prueba, cuadro } = juego(CARRO_MOTOR_PROPIO_EJEMPLO, e);
    cuadro(DT, 1);
    cuadro(DT, 1);
    expect(voz.mock.lastCall![0]).toMatchObject({ rpmMotor: undefined, velocidadMs: 10 });
    expect(empezar).toHaveBeenCalledTimes(1);
    expect(suenan.mock.lastCall!.slice(0, 2)).toEqual([DT, e]);

    callar.mockClear();
    salir.mockClear();
    ctx.repeticion.detenida = true;
    cuadro(DT, 1);
    expect(callar).toHaveBeenCalled();
    expect(salir).not.toHaveBeenCalled();
    expect(suenan).toHaveBeenCalledTimes(2);
    ctx.repeticion.detenida = false;
    cuadro(DT, 1);
    expect(empezar).toHaveBeenCalledTimes(1);

    ctx.prueba.sim.cortesDeLaPrueba.push({ cuelga: ['m1', 'b4'] });
    cuadro(DT, 1);
    expect([...suenan.mock.lastCall![3]!]).toEqual(['m1', 'b4']);

    ctx.prueba = prueba();
    cuadro(DT, 1);
    expect(empezar).toHaveBeenCalledTimes(2);
    expect([...suenan.mock.lastCall![3]!]).toEqual([]);

    salir.mockClear();
    ctx.prueba = null as never;
    cuadro(DT, 0);
    cuadro(DT, 0);
    expect(salir).toHaveBeenCalledTimes(1);
  });
});
