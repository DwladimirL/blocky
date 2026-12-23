// D-150 en la repetición: un canal por motor armado, con su ángulo. Se ve lo mismo que en la prueba, y una grabación sin ese canal abre como siempre.
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Uid } from '../../../src/contratos/comunes';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { GrabadoraPrueba, type FuenteFisica } from '../../../src/manejo/repeticion/grabadora';
import { ReproductorRepeticion } from '../../../src/manejo/repeticion/reproductor';
import { SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { PASO_S } from '../hoja-armado/ayudas';
import { EscenaAnotada, escenaMuda } from '../repeticion/ayudas';
import { carroChico, def, golpear } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

/** Anota también los motores armados: su ángulo, y el que había cuando cada pieza cambió de cuerpo. */
class EscenaConMotores extends EscenaAnotada {
  readonly angulos = new Map<Uid, number>();
  readonly alSoltar = new Map<Uid, number>();
  mostrados: readonly Uid[] = [];
  mostrarMotoresArmados(uids: readonly Uid[]): void {
    this.mostrados = uids;
  }
  moverMotorArmado(uid: Uid, anguloGrados: number): void {
    this.angulos.set(uid, anguloGrados);
  }
  override moverPiezaACuerpo(uid: Uid, id: number): void {
    super.moverPiezaACuerpo(uid, id);
    this.alSoltar.set(uid, this.angulos.get('am1')!);
  }
}

function prueba(g = carroChico()): SesionPrueba {
  const s = new SesionPrueba(g, def, SUELO_CON_RAMPA, escenaMuda, () => {}, { f12: true, f13: true });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  s.fijarAcciones(a);
  return s;
}

describe('la repetición de un motor armado', () => {
  it('en cada instante, el ángulo que tenía en la prueba; 8 bytes por muestra y motor', () => {
    const s = prueba();
    const vistos: number[] = [];
    for (let i = 0; i < 300; i++) {
      s.avanzar(PASO_S);
      vistos.push(s.motoresArmados[0]!.anguloGrados);
    }
    expect(s.grabacion.armados).toEqual(['am1']);
    const e = new EscenaConMotores();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    expect(r.ordenar({ orden: 'abrir', desde: 'prueba' })).toBe(true);
    for (const n of [299, 200, 120, 40, 3, 250]) {
      r.ordenar({ orden: 'ir-a', instanteS: s.grabacion.anillo.tiempo(n) - s.grabacion.anillo.inicioS });
      expect(e.angulos.get('am1')).toBeCloseTo(vistos[n - (s.grabacion.anillo.cuantas - 300)]!, 6);
    }
    s.salir();

    const sin = new SesionPrueba({ ...carroChico(), cables: [] }, def, SUELO_CON_RAMPA, escenaMuda, () => {});
    const { sim } = sin;
    const nueva = (f: FuenteFisica) => new GrabadoraPrueba(f, { grafo: carroChico(), def, escenario: SUELO_CON_RAMPA }).grabacion;
    const fuenteDeAntes = new Proxy(sim, { get: (o, k) => (k === 'uidsArmados' || k === 'escribirAngulosArmados' ? undefined : typeof Reflect.get(o, k, o) === 'function' ? (Reflect.get(o, k, o) as () => void).bind(o) : Reflect.get(o, k, o)) });
    const [con, antes] = [nueva(sim), nueva(fuenteDeAntes)];
    expect(con.canalArmados).toBe(antes.canalArmados);
    expect([con.armados.length, antes.armados.length]).toEqual([1, 0]);
    // 10 s a 60 por segundo, y a lo más un par de muestras de margen.
    const muestras = (con.anillo.bytes - antes.anillo.bytes) / 8;
    expect(muestras).toBeGreaterThanOrEqual(600);
    expect(muestras).toBeLessThan(610);
    sin.salir();
  });

  it('sin el canal abre igual y no mueve ningún motor', () => {
    const s = prueba(CARRO_EJEMPLO);
    for (let i = 0; i < 120; i++) s.avanzar(PASO_S);
    expect(s.grabacion.armados).toEqual([]);
    const e = new EscenaConMotores();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    s.salir();
    expect(r.ordenar({ orden: 'abrir', desde: 'taller' })).toBe(true);
    r.ordenar({ orden: 'ir-a', instanteS: 1 });
    expect([e.mostrados, e.angulos.size]).toEqual([[], 0]);
  });

  it('desde el taller: lo que se soltó queda en el ángulo que tenía al soltarse, se vaya adelante o atrás', () => {
    const s = prueba();
    for (let i = 0; i < 120; i++) s.avanzar(PASO_S);
    golpear(s, 'ad1');
    s.avanzar(PASO_S);
    const roto = s.motoresArmados[0]!.anguloGrados;
    for (let i = 0; i < 60; i++) s.avanzar(PASO_S);
    s.salir();
    const e = new EscenaConMotores();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    r.ordenar({ orden: 'abrir', desde: 'taller' });
    expect(e.mostrados).toEqual(['am1']);
    for (const t of [99, 1, 99]) r.ordenar({ orden: 'ir-a', instanteS: t });
    expect(e.angulos.get('am1')).toBeCloseTo(roto, 6);
    expect(e.alSoltar.get('ad1')).toBeCloseTo(roto, 6);
  });
});
