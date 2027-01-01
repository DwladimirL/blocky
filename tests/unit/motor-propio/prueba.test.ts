// F24: el motor propio en la prueba de verdad, con Rapier: mueve el carro, gasta, usa su óxido nitroso, se rompe y lo cuenta.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EstadosDeCuadro } from '../../../src/arranque/motor-propio';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { EstadoMotorPropio } from '../../../src/contratos/motor-propio';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarPrueba, diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { usarCodigoMotorPropio } from '../../../src/motor-propio/puerto';
import { calcularHoja } from '../../../src/stats/calculo';
import { faltaMotor, motorSinRuedas } from '../../../src/transmision';
import { aplicarDano, reparar } from '../../../src/vehiculo/dano';
import { escenaMuda } from '../repeticion/ayudas';
import { carroCon, conCodigo, copiaDe, def, fabrica, UID } from './ayuda';

const DT = 1 / 60;
/** El carro de ejemplo carga más atrás y rueda solo, despacio, también sin motor: no llega a esto. */
const QUIETO_KMH = 2;
const V8 = copiaDe(fabrica('v8-cruzado'));
const LLANO = { ...SUELO_CON_RAMPA, geometria: [SUELO_CON_RAMPA.geometria[0]!] };
/** El mismo carro sin las piezas de la transmisión. */
const sinTransmision = (g: GrafoVehiculo, quitar = ['a1', 'c2', 'c3', 'd1']): GrafoVehiculo => ({
  ...g,
  piezas: g.piezas.filter((p) => !quitar.includes(p.uid)),
  uniones: g.uniones.filter((u) => !quitar.includes(u.a.pieza) && !quitar.includes(u.b.pieza)),
  giros: (g.giros ?? []).filter((x) => !quitar.includes(x.a.pieza) && !quitar.includes(x.b.pieza)),
});
const sinCable = (g: GrafoVehiculo): GrafoVehiculo => ({ ...g, cables: [] });

interface Mando {
  acelerar?: number;
  nitroso?: boolean;
  frenar?: boolean;
}
class Prueba {
  readonly s: SesionPrueba;
  readonly cuadros: EstadoMotorPropio[][] = [];
  constructor(readonly grafo: GrafoVehiculo, escenario = LLANO) {
    this.s = new SesionPrueba(grafo, def, escenario, escenaMuda, () => {}, { f12: true, f13: true });
  }
  /** Un cuadro cada `porCuadro` pasos. */
  correr(segundos: number, m: Mando = {}, porCuadro = 1, reiniciar = false): this {
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = m.acelerar ?? 0;
    a.botones.nitroso = m.nitroso ?? false;
    a.botones.frenar = m.frenar ?? false;
    a.pulsados.reiniciar = reiniciar;
    this.s.fijarAcciones(a);
    for (let i = 1; i <= Math.round(segundos / DT); i++) {
      this.s.avanzar(DT);
      const { posicion: p } = this.s.sim.poseInterpolada(0, 1)!;
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      if (i % porCuadro === 0) this.cuadros.push([...this.s.tomarMotoresPropios()]);
    }
    return this;
  }
  get m(): EstadoMotorPropio {
    return this.cuadros.at(-1)![0]!;
  }
  get kmh(): number {
    return this.s.telemetria.velocidadKmh;
  }
  get sucesos(): string[] {
    return this.cuadros.flatMap((c) => c.flatMap((e) => e.sucesos));
  }
  diagnostico() {
    return diagnosticarPrueba({ grafo: this.grafo, unido: this.s.unido, def, telemetria: this.s.telemetria, hoja: calcularHoja(this.grafo, def), acelerador: 1, tiempoMs: 1000 }).causantes.map((c) => c.motivo);
  }
}

let p: Prueba | null = null;
const probar = (g: GrafoVehiculo, escenario = LLANO): Prueba => (p = new Prueba(g, escenario));
beforeAll(iniciarRapier);
beforeEach(conCodigo);
afterEach(() => {
  p?.s.sim.liberar();
  p = null;
});

describe('con su transmisión', () => {
  it('enciende, mueve el carro, cambia y lo cuenta una sola vez', () => {
    const r = probar(carroCon(V8)).correr(1.5);
    expect(r.kmh).toBeLessThan(QUIETO_KMH);
    expect(r.m).toMatchObject({ pieza: UID, estado: 'encendido', causa: '', chispa: true });
    expect(r.sucesos.filter((s) => s === 'arranque' || s === 'enciende')).toEqual(['arranque', 'enciende']);
    const ralenti = r.m.gastoLh;
    // Liviano y con ruedas chicas: patina toda la primera.
    r.correr(9, { acelerar: 1 }, 3);
    expect(r.kmh).toBeGreaterThan(70);
    expect(r.m.marcha).toBeGreaterThan(1);
    expect(r.m.rpmCardan).toBeGreaterThan(500);
    expect(r.m.velMs * 3.6).toBeCloseTo(r.kmh, 0);
    expect(r.m.gastoLh).toBeGreaterThan(5 * ralenti);
    const cambios = r.sucesos.filter((s) => s === 'cambio-sube').length;
    expect(cambios).toBe(r.m.haciaMarcha - 1);
    expect(r.sucesos).not.toContain('rompe-tren');
    expect(r.s.telemetria.transmisiones![0]!.rpmMotor).toBe(r.m.rpm);
    expect(r.s.telemetria.rpmMotor).toBe(r.m.rpm);
    expect(r.s.cifrasHUD(60).map((c) => c.nombre)).toEqual(expect.arrayContaining(['Motor', 'Combustible']));
    expect(r.diagnostico().join()).not.toContain('Tu motor');
  });

  it('en pausa o en la repetición sigue igual, sin repetir sucesos; fuera de la prueba, vacío', () => {
    const r = probar(carroCon(V8)).correr(0.5);
    r.s.tomarMotoresPropios();
    for (let i = 0; i < 90; i++) r.s.avanzar(DT);
    const c = new EstadosDeCuadro();
    c.poner(r.s, false);
    const [antes] = c.estados;
    expect(antes!.sucesos).toContain('enciende');
    c.poner(r.s, true);
    expect(c.estados).toEqual([{ ...antes, sucesos: [] }]);
    const quietos = c.estados;
    c.poner(r.s, true);
    expect(c.estados).toBe(quietos);
    c.poner(r.s, false);
    expect(c.estados[0]!.sucesos).toEqual([]);
    c.poner(null, false);
    expect(c.estados).toEqual([]);
  });

  it('los mismos sucesos con un cuadro por paso o cada diez', () => {
    const seguido = (porCuadro: number) => {
      const r = new Prueba(carroCon(V8)).correr(5, { acelerar: 1 }, porCuadro);
      r.s.sim.liberar();
      return r.sucesos;
    };
    expect(seguido(10)).toEqual(seguido(1));
  });

  it('la repetición guarda en cada paso sus grados, sus vueltas y si está roto', () => {
    const p = new Prueba(carroCon(V8)).correr(2, { acelerar: 1 });
    const { grabacion: g } = p.s;
    const canales = (k: number) => [0, 1, 2].map((i) => g.anillo.canal(k, g.canalPropios + i));
    expect(g.propios).toEqual([UID]);
    const [grados, rpm, roto] = canales(g.anillo.cuantas - 1);
    expect([grados, rpm, roto]).toEqual([p.m.grados, p.m.rpm, 0]);
    expect(grados).toBeGreaterThan(canales(60)[0]!);
  });

  it('reaparecer lo deja como nuevo y no le devuelve los grados', () => {
    const r = probar(carroCon(V8)).correr(4, { acelerar: 1 });
    const { grados } = r.m;
    r.correr(DT, {}, 1, true);
    expect(r.m.estado).toBe('arrancando');
    expect(r.m.grados).toBeGreaterThanOrEqual(grados);
    r.correr(2);
    expect(r.m.estado).toBe('encendido');
    expect(r.kmh).toBeLessThan(QUIETO_KMH);
  });

  it('gasta lo que dice, del tanque del vehículo', () => {
    const r = probar(carroCon(V8)).correr(1.5);
    const antes = r.s.balanceCombustible.litrosTotal;
    r.correr(5, { acelerar: 1 });
    const litros = r.cuadros.slice(-300).reduce((s, c) => s + (c[0]!.gastoLh / 3600) * DT, 0);
    expect(antes - r.s.balanceCombustible.litrosTotal).toBeCloseTo(litros, 3);
    expect(litros).toBeGreaterThan(0.01);
  });

  it('sin tanque no enciende; si se vacía, se apaga y el carro rueda libre', () => {
    const r = probar(sinCable(carroCon(V8))).correr(2, { acelerar: 1 });
    expect(r.m).toMatchObject({ estado: 'apagado', rpm: 0, gastoLh: 0, sucesos: [] });
    expect(r.m.causa).toContain('el tanque no tiene cable');
    expect(r.kmh).toBeLessThan(QUIETO_KMH);
    expect(r.diagnostico()[0]).toContain('Une el tanque a tu motor con un cable');
    r.s.sim.liberar();

    const v = probar(carroCon(V8)).correr(4, { acelerar: 1 });
    const litros = (v.s as unknown as { litros: Record<string, number> }).litros;
    for (const k of Object.keys(litros)) litros[k] = 0;
    const kmh = v.kmh;
    v.correr(4, { acelerar: 1 });
    expect(v.m.estado).toBe('apagado');
    expect(v.m.causa).toContain('Se acabó el combustible');
    expect(v.sucesos.filter((s) => s === 'apaga')).toHaveLength(1);
    expect(v.m.rpm).toBeLessThan(50);
    // Lo que les queda de giro a las ruedas que patinaban aún empuja un momento.
    expect(v.kmh).toBeLessThan(1.05 * kmh);
    expect(v.kmh).toBeGreaterThan(0.5 * kmh);
  });

  it('el óxido nitroso entra con el botón, gasta la botella y se rellena al soltarlo', () => {
    const r = probar(carroCon(copiaDe({ ...fabrica('v8-cruzado'), nitrosoHp: 150, internos: 'forjados' }))).correr(1.5);
    const { nitrosoS } = r.m;
    expect(nitrosoS).toBeGreaterThan(1);
    r.correr(2, { acelerar: 1, nitroso: true });
    // En los cambios de marcha se corta.
    expect(Math.max(...r.cuadros.map((c) => c[0]!.chorro))).toBeGreaterThan(0.9);
    expect(r.m.nitrosoS).toBeLessThan(nitrosoS!);
    const { botella } = r.m;
    r.correr(1, { acelerar: 1 });
    expect(r.m.chorro).toBe(0);
    expect(r.m.botella).toBeGreaterThan(botella);
    expect(probar(carroCon(V8)).correr(1).m.nitrosoS).toBeNull();
  });
});

describe('sin transmisión (D-205)', () => {
  it('enciende y sube de vueltas, no mueve las ruedas y dice lo que falta', () => {
    const g = sinTransmision(carroCon(V8));
    // Aunque las ruedas tengan la orden de acelerar: no va por cable.
    expect(g.controles.some((c) => c.accion === 'acelerar')).toBe(true);
    const r = probar(g).correr(1.5).correr(2, { acelerar: 1 });
    expect(r.m).toMatchObject({ estado: 'encendido', marcha: 0, haciaMarcha: 0, rpmCardan: 0, trenRoto: null, sostiene: 0 });
    expect(r.m.rpm).toBeGreaterThan(4000);
    expect(r.s.telemetria.rpmMotor).toBe(r.m.rpm);
    expect(r.kmh).toBeLessThan(QUIETO_KMH);
    expect(motorSinRuedas(g, def)).toMatchObject({ motor: UID, falta: 'transmision' });
    expect(motorSinRuedas(sinTransmision(carroCon(V8), ['a1']), def)).toMatchObject({ motor: UID, falta: 'acople' });
    expect(faltaMotor(carroCon(V8), def)).toBe(false);
    const hoja = calcularHoja(g, def);
    expect(hoja.potenciaMotor.valor).toBeGreaterThan(300);
    for (const k of ['velocidadMax', 'parRueda', 'aceleracion'] as const) expect(hoja[k]).toMatchObject({ valor: null, motivo: expect.stringContaining('falta la transmisión') });
    expect(diagnosticarTaller(g, def, hoja).causantes[0]!.motivo).toContain('falta la transmisión');
  });

  it('con media transmisión también gira solo, y el camino dice dónde se corta', () => {
    const g = sinTransmision(carroCon(V8), ['d1']);
    const r = probar(g).correr(1.5).correr(1, { acelerar: 1 });
    expect(r.m.rpm).toBeGreaterThan(3000);
    expect(r.kmh).toBeLessThan(QUIETO_KMH);
    expect(r.s.telemetria.transmisiones![0]!.falta).not.toBeNull();
  });
});

describe('se rompe (D-207)', () => {
  const debil = copiaDe({ ...fabrica('v8-cruzado'), internos: 'serie', nitrosoHp: 400, rpmCorte: 9500, limitador: false } as ReturnType<typeof fabrica>);
  const suelto = sinTransmision(carroCon(debil));

  it('con su causa y sus cifras, llega al taller y «Reparar» lo arregla', () => {
    const r = probar(suelto).correr(1.5).correr(6, { acelerar: 1, nitroso: true });
    expect(r.m.estado).toBe('roto');
    expect(r.m.causa.length).toBeGreaterThan(20);
    expect(r.m.esfuerzo!.uso).toBeGreaterThan(1);
    expect(r.sucesos.filter((s) => s === 'revienta')).toHaveLength(1);
    expect(r.m.gastoLh).toBe(0);
    expect(r.diagnostico()[0]).toMatch(/está roto\..*Reparar/);
    const { dano } = r.s.danoFinal;
    expect(dano.motoresRotos).toEqual([{ pieza: UID, causa: r.m.causa }]);

    const roto = aplicarDano(suelto, dano);
    r.s.sim.liberar();
    const otra = probar(roto).correr(1.5, { acelerar: 1 });
    expect(otra.m).toMatchObject({ estado: 'roto', rpm: 0, gastoLh: 0, causa: r.m.causa });
    expect(otra.sucesos).toEqual([]);
    expect(otra.s.danoFinal.dano.motoresRotos).toBeUndefined();
    expect(calcularHoja(roto, def).potenciaMotor).toMatchObject({ valor: null, motivo: expect.stringContaining('roto') });
    expect(diagnosticarTaller(roto, def, calcularHoja(roto, def)).causantes[0]!.motivo).toContain('Reparar');
    otra.s.sim.liberar();
    expect(probar(reparar(roto, null).grafo).correr(1.5).m.estado).toBe('encendido');
  });

  it('con «Irrompible» aguanta', () => {
    const r = probar({ ...suelto, irrompible: true }).correr(1.5).correr(6, { acelerar: 1, nitroso: true });
    expect(r.m.estado).toBe('encendido');
    expect(r.s.danoFinal.dano.motoresRotos).toBeUndefined();
  });
});

describe('casos raros', () => {
  it('uno que no enciende lo intenta una vez y dice qué cambiar', () => {
    const g = carroCon(copiaDe({ ...fabrica('diesel'), compresion: 9 }));
    const r = probar(g).correr(4, { acelerar: 1 });
    expect(r.sucesos).toEqual(['arranque', 'no-enciende']);
    expect(r.m).toMatchObject({ estado: 'apagado', gastoLh: 0 });
    expect(r.m.causa).toContain('compresión');
    expect(r.diagnostico()[0]).toContain('compresión');
    expect(calcularHoja(g, def).parMotor).toMatchObject({ valor: null, motivo: expect.stringContaining('compresión') });
  });

  it('ocho a la vez, con transmisión y sin ella', () => {
    const g = carroCon(V8);
    const otros = ['triangulo', 'dos-tiempos', 'rotativo', 'cuatro-electrico', 'giratoria', 'v24', 'dragster'].map((id, i) => ({ ...g.piezas.find((x) => x.uid === UID)!, uid: `o${i}`, posicion: [0, 3 + 2 * i, 0] as [number, number, number], motorPropio: copiaDe(fabrica(id)) }));
    const todos: GrafoVehiculo = {
      ...g,
      piezas: [...g.piezas, ...otros],
      uniones: [...g.uniones, ...otros.map((o, i) => ({ uid: `uo${i}`, tipo: 'fija' as const, a: { pieza: 'b1', punto: 'y+' }, b: { pieza: o.uid, punto: 'apoyo-1' } }))],
      cables: [...g.cables, ...otros.map((o, i) => ({ uid: `co${i}`, desde: UID, hasta: o.uid }))],
      controles: [...g.controles, ...otros.map((o) => ({ pieza: o.uid, accion: 'acelerar' as const, invertir: false }))],
    };
    const r = probar(todos).correr(1.5).correr(4, { acelerar: 1, nitroso: true });
    const estados = r.cuadros.at(-1)!;
    expect(estados.map((e) => e.pieza)).toEqual(todos.piezas.filter((x) => x.motorPropio).map((x) => x.uid));
    expect(estados).toHaveLength(8);
    for (const e of estados) for (const [k, v] of Object.entries(e)) if (typeof v === 'number') expect(Number.isFinite(v), `${e.pieza} ${k}`).toBe(true);
  });

  it('en el banco también enciende', () => {
    const r = probar({ ...sinTransmision(carroCon(V8)), anclaBanco: 'b1' }, BANCO).correr(1.5);
    expect(r.m.estado).toBe('encendido');
  });

  it('sin el código del taller de motores: la hoja dice que se está cargando y la prueba no se cae', () => {
    usarCodigoMotorPropio(null);
    const g = carroCon(V8);
    const hoja = calcularHoja(g, def);
    for (const k of ['cilindrada', 'parMotor', 'potenciaMotor', 'consumoMotor', 'parRueda', 'velocidadMax'] as const) expect(hoja[k], k).toMatchObject({ valor: null, motivo: expect.stringContaining('cargando') });
    expect(diagnosticarTaller(g, def, hoja).causantes.map((c) => c.motivo).join()).not.toContain('Tu motor');
    probar(g);
    p!.s.avanzar(DT);
    expect(p!.s.tomarMotoresPropios()).toEqual([]);
    conCodigo();
    expect(calcularHoja(g, def).velocidadMax.valor).toBeGreaterThan(100);
  });
});
