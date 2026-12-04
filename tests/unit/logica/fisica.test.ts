// BL-T5-LOGICA en la física real (Rapier): el alerón que se despliega solo, el brazo de tres actuadores en secuencia con una sola tecla, y los dos sensores nuevos de la telemetría.
import { beforeAll, describe, expect, it } from 'vitest';
import { BRAZO_EJEMPLO, LOGICA_BRAZO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { BloqueLogica, LogicaVehiculo } from '../../../src/contratos/logica';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { validarLogica } from '../../../src/contratos/logica';
import { carroCon, carroConAleron, def, logicaDe, ManejoConLogica } from './ayudas';
import { brazoLiviano } from './brazo';

beforeAll(async () => {
  await iniciarRapier();
});

const bl = (id: string, tipo: BloqueLogica['tipo'], parametros: Record<string, unknown>, entradas: string[] = []): BloqueLogica => ({ id, tipo, parametros, entradas }) as BloqueLogica;

/** «Si la velocidad pasa de `enciende` km/h (con histéresis a `apaga`), el alerón a 80°». Una regla de velocidad con un umbral que el carro de referencia alcanza. */
const reglaDeVelocidad = (enciende: number, apaga: number): LogicaVehiculo =>
  logicaDe([bl('v', 'sensor', { sensor: 'velocidad' }), bl('r', 'umbral', { enciende, apaga }, ['v']), bl('despliega', 'mover-actuador', { pieza: 'a1', objetivo: 80 }, ['r'])]);

describe('alerón que se despliega solo al pasar una velocidad', () => {
  it('la regla es válida contra el carro con alerón y no cambia su grafo al probar', () => {
    const g = carroConAleron(reglaDeVelocidad(40, 35));
    expect(validarLogica(g.logica!, g, def)).toEqual([]);
  });

  it('el carro de referencia acelera solo, pasa los 40 km/h y el alerón se despliega: a 80° y llegado', () => {
    const g = carroConAleron(reglaDeVelocidad(40, 35));
    const antes = JSON.stringify(g);
    const m = new ManejoConLogica(g);
    m.esperar(30);
    expect(m.actuador('a1').posicion).toBeLessThan(1); // parado: plegado
    let pasoUmbral = -1;
    for (let i = 0; i < 1800 && pasoUmbral < 0; i++) {
      m.esperar(1, { acelerar: 1 });
      if (m.telemetria.velocidadKmh > 40) pasoUmbral = i;
    }
    console.log(`logica · el carro de referencia pasa los 40 km/h a los ${(pasoUmbral / 60).toFixed(1)} s de acelerar a fondo`);
    expect(pasoUmbral).toBeGreaterThan(0);
    m.esperar(240, { acelerar: 1 });
    expect(m.actuador('a1').posicion).toBeGreaterThan(79);
    expect(m.actuador('a1').llego).toBe(true);
    expect(m.estado!.salidas.find((s) => s.bloque === 'despliega')!.activa).toBe(true);
    expect(m.ordenes.find((o) => o.pieza === 'a1')!.origen).toBe('logica');
    expect(JSON.stringify(g)).toBe(antes);
    m.liberar();
  });

  /** Metros que recorre el carro, sin acelerar, desde 30 m/s hasta bajar a 15 m/s. */
  function metrosHastaLaMitad(conRegla: boolean): { metros: number; segundos: number; alerón: number } {
    const m = new ManejoConLogica(carroConAleron(reglaDeVelocidad(40, 35)), undefined, conRegla);
    m.esperar(60);
    m.sim.fijarVelocidad([0, 0, 30]);
    let metros = 0;
    let pasos = 0;
    while (pasos < 6000) {
      m.esperar(1);
      pasos++;
      const c = m.ultimo.estado.cuerpos.find((x) => x.id === m.sim.cuerpoDe('b1'))!;
      const rapidez = Math.hypot(...c.velocidadLineal);
      metros += rapidez / 60;
      if (rapidez < 15) break;
    }
    const alerón = m.actuador('a1').posicion;
    m.liberar();
    return { metros, segundos: pasos / 60, alerón };
  }

  it('con la regla frena en menos metros que sin ella (las dos cifras, de 30 a 15 m/s)', () => {
    const sin = metrosHastaLaMitad(false);
    const con = metrosHastaLaMitad(true);
    console.log(`logica · alerón · metros hasta la mitad desde 30 m/s: sin regla ${sin.metros.toFixed(1)} m (${sin.segundos.toFixed(1)} s), con regla ${con.metros.toFixed(1)} m (${con.segundos.toFixed(1)} s)`);
    expect(Math.abs(sin.alerón)).toBeLessThan(1);
    expect(con.alerón).toBeGreaterThan(75);
    expect(sin.metros).toBeGreaterThan(150);
    expect(con.metros).toBeLessThan(sin.metros * 0.9);
    expect(con.segundos).toBeLessThan(sin.segundos);
  });
});

describe('secuencia del brazo con una tecla (sin código nuevo para ese brazo)', () => {
  it('la lógica del ejemplo del contrato (tecla 5) es válida contra el brazo de ejemplo y contra este brazo liviano', () => {
    expect(validarLogica(LOGICA_BRAZO_EJEMPLO, BRAZO_EJEMPLO, def)).toEqual([]);
    expect(validarLogica(LOGICA_BRAZO_EJEMPLO, brazoLiviano(), def)).toEqual([]);
  });

  it('tecla 5: la tornamesa llega a 45°, después el codo a −30° y después el pistón a 0,3 m, cada uno cuando toca; otra vez tecla 5 y vuelven los tres', () => {
    const g = brazoLiviano(LOGICA_BRAZO_EJEMPLO);
    const antes = JSON.stringify(g);
    const m = new ManejoConLogica(g);
    m.esperar(60);
    for (const u of ['a1', 'a2', 'p1']) expect(m.actuador(u).llego).toBe(true);

    const meta = { a1: { objetivo: 45, tol: 1.5 }, a2: { objetivo: -30, tol: 1.5 }, p1: { objetivo: 0.3, tol: 0.02 } } as const;
    const inicio: Record<string, number> = {};
    const llegada: Record<string, number> = {};
    let paso = 0;
    const mirar = () => {
      paso++;
      for (const u of ['a1', 'a2', 'p1'] as const) {
        const a = m.actuador(u);
        const reposo = 0;
        const tol = u === 'p1' ? 0.01 : 2;
        if (inicio[u] === undefined && Math.abs(a.posicion - reposo) > tol) inicio[u] = paso;
        if (llegada[u] === undefined && Math.abs(a.posicion - meta[u].objetivo) <= meta[u].tol && inicio[u] !== undefined) llegada[u] = paso;
      }
    };
    m.cuadro({ pulsar: [5] });
    mirar();
    // Hasta que llegan los tres y un segundo más. (Más allá, con el pistón extendido, la tornamesa de este brazo se va despacio de su objetivo: es la física de los actuadores, que
    // pasa igual sin lógica con los botones de grupo; se anota en la entrega y no es parte de esta prueba.)
    for (let i = 0; i < 600 && !(llegada.a1 && llegada.a2 && llegada.p1 && paso > Math.max(llegada.a1, llegada.a2, llegada.p1) + 30); i++) {
      m.esperar(1);
      mirar();
    }
    console.log(`logica · brazo · arranque (paso de 1/60 s): ${JSON.stringify(inicio)} · llegada: ${JSON.stringify(llegada)}`);
    for (const u of ['a1', 'a2', 'p1']) expect(llegada[u], `${u} llegó`).toBeDefined();
    // Cada uno empieza después de que llegó el anterior (el codo) o 1 s después de que llegó la tornamesa (el pistón), y nada empieza antes de tiempo.
    expect(inicio.a1).toBeLessThan(10);
    expect(inicio.a2!).toBeGreaterThanOrEqual(llegada.a1! - 1);
    expect(inicio.p1!).toBeGreaterThanOrEqual(llegada.a1! + 59);
    expect(llegada.a1!).toBeLessThan(llegada.a2!);
    expect(llegada.a1!).toBeLessThan(llegada.p1!);
    expect(m.actuador('a1').posicion).toBeCloseTo(45, 0);
    expect(m.actuador('a2').posicion).toBeCloseTo(-30, 0);
    expect(m.actuador('p1').posicion).toBeCloseTo(0.3, 1);
    expect(m.estado!.salidas.every((s) => s.activa)).toBe(true);
    expect(m.avisos.filter((a) => a !== 'paso-lento')).toEqual([]); // `paso-lento` depende de la carga de la máquina, no de la física

    // Tecla 5 otra vez: las tres salidas se apagan y cada actuador vuelve a su reposo (su acción directa).
    m.cuadro({ pulsar: [5] });
    m.esperar(300);
    for (const u of ['a1', 'a2', 'p1']) {
      expect(Math.abs(m.actuador(u).posicion), u).toBeLessThan(u === 'p1' ? 0.02 : 2);
      expect(m.actuador(u).llego).toBe(true);
    }
    expect(m.estado!.salidas.some((s) => s.activa)).toBe(false);
    expect(JSON.stringify(g)).toBe(antes);
    m.liberar();
  });
});

describe('sensores nuevos de la telemetría (rpm del motor y energía restante)', () => {
  it('rpmMotor sube con la velocidad de las ruedas motrices y no pasa de lo que da el motor; energiaFraccion baja al gastar', () => {
    const g = carroConAleron();
    const m = new ManejoConLogica(g);
    m.esperar(30);
    expect(m.telemetria.rpmMotor).toBeLessThan(2); // parado (las ruedas aún se asientan)
    expect(m.telemetria.energiaFraccion).toBeCloseTo(1, 3);
    const rpm: number[] = [];
    for (let i = 0; i < 300; i++) {
      m.esperar(1, { acelerar: 1 });
      rpm.push(m.telemetria.rpmMotor!);
    }
    console.log(`logica · rpmMotor tras 5 s a fondo: ${rpm.at(-1)!.toFixed(0)} rpm · energía restante ${(m.telemetria.energiaFraccion! * 100).toFixed(2)} %`);
    expect(rpm.at(-1)!).toBeGreaterThan(rpm[10]!);
    expect(rpm.at(-1)!).toBeGreaterThan(50);
    const rpmMax = def('motor-electrico')!.stats.find((s) => s.clave === 'rpmMax')!.valor;
    expect(Math.max(...rpm)).toBeLessThanOrEqual(rpmMax * 1.05);
    expect(m.telemetria.energiaFraccion!).toBeLessThan(1);
    expect(m.telemetria.energiaFraccion!).toBeGreaterThan(0);
    m.liberar();
  });

  it('sin motor no hay rpmMotor: el sensor sale «—»', () => {
    const g = carroCon([], [], []);
    g.piezas = g.piezas.filter((p) => p.uid !== 'm1');
    g.cables = [];
    g.controles = g.controles.filter((c) => c.pieza !== 'm1');
    const m = new ManejoConLogica(g);
    m.esperar(5);
    expect(m.telemetria.rpmMotor).toBeUndefined();
    m.liberar();
  });
});
