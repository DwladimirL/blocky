// BL-T15-GRABAR (F15, criterios 7, 8 y 10): la grabadora en una prueba de verdad y el reproductor sobre una escena que anota: la última muestra es lo que se veía,
// un golpe se deshace al ir atrás, Reiniciar es un corte, se puede ver al volver al taller, el grafo no cambia y el peor caso cabe y se graba en su tiempo.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { estadoRepeticionBienFormado, TOPE_REPETICION_BYTES } from '../../../src/contratos/repeticion';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { GrabadoraPrueba, type FuenteFisica } from '../../../src/manejo/repeticion/grabadora';
import { ReproductorRepeticion } from '../../../src/manejo/repeticion/reproductor';
import { ParticulasClima } from '../../../src/render/clima';
import { def, EscenaAnotada, escenaMuda, peorCaso, PISTA_CON_MURO, TRINEO } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const PASO = 1 / 60;
/** Sin tocar nada, salvo que la prueba ya tenga sus acciones. */
const QUIETO = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
const conMando = new WeakSet<SesionPrueba>();
const correr = (s: SesionPrueba, pasos: number) => {
  if (!conMando.has(s)) s.fijarAcciones(QUIETO);
  for (let i = 0; i < pasos; i++) s.avanzar(PASO);
};
function acelerando(s: SesionPrueba): SesionPrueba {
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  a.ejes.girar = 0.4;
  s.fijarAcciones(a);
  conMando.add(s);
  return s;
}
/** Las poses de la física ahora. */
const vivas = (s: SesionPrueba) =>
  Array.from({ length: s.sim.cantidadCuerpos }, (_, id) => {
    const p = s.sim.poseInterpolada(id, 1)!;
    return { posicion: [p.posicion.x, p.posicion.y, p.posicion.z], giro: p.rotacion.clone() };
  });
function esperarPoses(e: EscenaAnotada, poses: ReturnType<typeof vivas>): void {
  poses.forEach((p, id) => {
    const x = e.poses.get(id)!;
    x.posicion.forEach((v, i) => expect(v).toBeCloseTo(p.posicion[i]!, 9));
    // Componente a componente: `angleTo` amplifica el redondeo del Float32 cerca de 0.
    (['x', 'y', 'z', 'w'] as const).forEach((c) => expect(x.giro[c]).toBeCloseTo(p.giro[c], 6));
  });
}

describe('grabar y ver una prueba', () => {
  it('no cambia el grafo, y cada instante muestra lo que la física tenía en su paso', () => {
    const taller = structuredClone(CARRO_EJEMPLO);
    const s = acelerando(new SesionPrueba(taller, def, ESCENARIO_EJEMPLO, escenaMuda, () => {}, { f13: true }));
    const e = new EscenaAnotada();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    correr(s, 30);
    expect(r.ordenar({ orden: 'abrir', desde: 'prueba' })).toBe(false);
    expect(r.estado.disponible).toMatchObject({ ok: false, motivo: 'poca-grabacion', grabadoS: expect.closeTo(0.5, 9) });
    correr(s, 150);
    const aLos3 = vivas(s);
    correr(s, 60);
    const ahora = vivas(s);
    const copia = JSON.stringify(s.grabacion.grafo);
    expect(r.ordenar({ orden: 'abrir', desde: 'prueba' })).toBe(true);
    expect(r.estado).toMatchObject({ abiertaDesde: 'prueba', instanteS: 0, enMarcha: true, velocidad: 1 });
    expect(r.estado.duracionS).toBeCloseTo(4, 9);
    r.ordenar({ orden: 'pausar' });
    r.ordenar({ orden: 'ir-a', instanteS: 3 });
    esperarPoses(e, aLos3);
    expect(estadoRepeticionBienFormado(r.estado)).toEqual({ ok: true });
    r.ordenar({ orden: 'ir-a', instanteS: 99 });
    expect(r.estado.alFinal).toBe(true);
    esperarPoses(e, ahora);
    // Cerrar deja la escena en la última muestra: lo que la prueba tenía al abrir.
    r.ordenar({ orden: 'ir-a', instanteS: 1 });
    r.ordenar({ orden: 'cerrar' });
    esperarPoses(e, ahora);
    expect(vivas(s)).toEqual(ahora);
    expect(e.abierta).toBeNull();
    // D-11: ni el del taller ni la copia de la prueba.
    expect(taller).toEqual(CARRO_EJEMPLO);
    expect(JSON.stringify(s.grabacion.grafo)).toBe(copia);
    s.salir();
  });

  it('va a 1×, ½× y ¼×, para al final, vuelve a empezar y avanza muestra por muestra', () => {
    const s = new SesionPrueba(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, escenaMuda, () => {});
    correr(s, 120);
    const r = new ReproductorRepeticion(s.grabacion, { escena: new EscenaAnotada() });
    r.ordenar({ orden: 'abrir', desde: 'prueba' });
    r.cuadro(0.4);
    expect(r.estado.instanteS).toBeCloseTo(0.4, 9);
    r.ordenar({ orden: 'velocidad', velocidad: 0.25 });
    r.cuadro(0.4);
    expect(r.estado.instanteS).toBeCloseTo(0.5, 9);
    r.ordenar({ orden: 'saltar', segundos: 0.5 });
    expect(r.estado.instanteS).toBeCloseTo(1, 9);
    for (let i = 1; i <= 5; i++) {
      r.ordenar({ orden: 'saltar-muestras', muestras: 1 });
      expect(r.estado.instanteS).toBeCloseTo(1 + i / 60, 9);
    }
    r.ordenar({ orden: 'saltar-muestras', muestras: -6 });
    expect(r.estado).toMatchObject({ instanteS: expect.closeTo(59 / 60, 9), enMarcha: false });
    // Pegado a una muestra (como queda al pausar), «un cuadro» va a la de al lado y no a la que ya se ve.
    for (const [desvio, muestras, llega] of [[-1e-4, 1, 61], [1e-4, 1, 61], [-1e-4, -1, 59], [1e-4, -1, 59], [0.008, 1, 61], [0.008, -1, 60]] as const) {
      r.ordenar({ orden: 'ir-a', instanteS: 1 + desvio });
      r.ordenar({ orden: 'saltar-muestras', muestras });
      expect(r.estado.instanteS, `${desvio} ${muestras}`).toBeCloseTo(llega / 60, 9);
    }
    r.ordenar({ orden: 'reproducir' });
    r.ordenar({ orden: 'velocidad', velocidad: 1 });
    r.cuadro(5);
    expect(r.estado).toMatchObject({ alFinal: true, enMarcha: false, instanteS: r.estado.duracionS });
    r.ordenar({ orden: 'reproducir' });
    expect(r.estado).toMatchObject({ instanteS: 0, enMarcha: true });
    expect(r.ordenar({ orden: 'camara', camara: { tipo: 'pieza', pieza: 'no-hay' } })).toBe(false);
    expect(r.ordenar({ orden: 'camara', camara: { tipo: 'persecucion' } })).toBe(true);
    s.salir();
  });

  it('un choque: lo suelto y lo abollado se deshacen al ir atrás, y desde el taller se ve con la física liberada', () => {
    const s = new SesionPrueba(TRINEO, def, PISTA_CON_MURO, escenaMuda, () => {}, { f13: true });
    correr(s, 60);
    s.sim.fijarVelocidad([0, 0, 25]);
    correr(s, 90);
    expect(s.sim.cortesDeLaPrueba.length).toBeGreaterThan(0);
    const ahora = vivas(s);
    const cuerposAhora = TRINEO.piezas.map((p) => s.sim.cuerpoDe(p.uid));
    s.salir();

    const e = new EscenaAnotada();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    expect(r.ordenar({ orden: 'abrir', desde: 'taller' })).toBe(true);
    expect(e.abierta).toBe('taller');
    // Empieza entero.
    expect(new Set(TRINEO.piezas.map((p) => e.cuerpoDe.get(p.uid))).size).toBe(1);
    expect(e.abolladas.size).toBe(0);
    const marcas = r.estado.marcas;
    expect(marcas.some((m) => m.tipo === 'se-solto')).toBe(true);
    expect(marcas.some((m) => m.tipo === 'se-abollo')).toBe(true);
    expect(estadoRepeticionBienFormado(r.estado)).toEqual({ ok: true });
    r.ordenar({ orden: 'ir-a', instanteS: 10 });
    expect(TRINEO.piezas.map((p) => e.cuerpoDe.get(p.uid))).toEqual(cuerposAhora);
    expect(e.abolladas.size).toBeGreaterThan(0);
    esperarPoses(e, ahora);
    r.ordenar({ orden: 'ir-a', instanteS: 0.5 });
    expect(new Set(TRINEO.piezas.map((p) => e.cuerpoDe.get(p.uid))).size).toBe(1);
    expect(e.abolladas.size).toBe(0);
    r.ordenar({ orden: 'cerrar' });
    expect([e.abierta, e.cerradas]).toEqual([null, 1]);
  });

  it('Reiniciar es un corte: sale marcado y no se interpola a través de él', () => {
    const s = acelerando(new SesionPrueba(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, escenaMuda, () => {}));
    correr(s, 180);
    const antes = vivas(s)[0]!.posicion;
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.pulsados.reiniciar = true;
    s.fijarAcciones(a);
    s.fijarAcciones(accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }));
    correr(s, 60);
    const e = new EscenaAnotada();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    r.ordenar({ orden: 'abrir', desde: 'prueba' });
    const corte = r.estado.marcas.find((m) => m.tipo === 'reaparicion')!;
    expect(corte.instanteS).toBeCloseTo(181 / 60, 6);
    r.ordenar({ orden: 'ir-a', instanteS: corte.instanteS - 0.5 / 60 });
    e.poses.get(0)!.posicion.forEach((v, i) => expect(v).toBeCloseTo(antes[i]!, 9));
    r.cuadro(1 / 60);
    expect(e.ultimoSalto).toBe(true);
    expect(e.poses.get(0)!.posicion[2]).toBeLessThan(antes[2]! - 0.5);
    s.salir();
  });

  it('si algo falla al mostrarla, se cierra con su motivo y la prueba no se cae', () => {
    const s = new SesionPrueba(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, escenaMuda, () => {});
    correr(s, 90);
    const e = new EscenaAnotada();
    const r = new ReproductorRepeticion(s.grabacion, { escena: e });
    r.ordenar({ orden: 'abrir', desde: 'prueba' });
    e.romper = 'fallo de prueba';
    const original = console.error;
    console.error = () => {};
    r.cuadro(0.1);
    console.error = original;
    expect(r.estado).toMatchObject({ abiertaDesde: null, enMarcha: false, disponible: { ok: true }, fallo: expect.stringMatching(/^No se pudo mostrar/) });
    expect(e.abierta).toBeNull();
    e.romper = null;
    expect(r.ordenar({ orden: 'abrir', desde: 'prueba' })).toBe(true);
    expect(r.estado.fallo).toBeNull();
    correr(s, 1);
    s.salir();
  });

  it('si no cabe en la memoria, no graba y dice por qué', () => {
    const s = new SesionPrueba(CARRO_EJEMPLO, def, ESCENARIO_EJEMPLO, escenaMuda, () => {});
    const g = new GrabadoraPrueba(s.sim as FuenteFisica, { grafo: s.grabacion.grafo, def, escenario: ESCENARIO_EJEMPLO, topeBytes: 10_000 });
    for (let i = 0; i < 90; i++) g.paso({ velocidadKmh: 0, altitudM: 0 });
    const d = g.grabacion.disponible;
    expect(d).toMatchObject({ ok: false, motivo: 'no-cabe' });
    if (!d.ok) expect(d.texto).toMatch(/8 MB/);
    s.salir();
  });
});

describe('el peor caso de D-130', () => {
  it('locomotora, ocho vagones y 200 objetos: cabe en 8 MB a 60 por segundo y grabar cuesta como mucho 0,5 ms de mediana', () => {
    const { escenario, planos } = peorCaso();
    const s = new SesionPrueba({ nombre: 'vacío', piezas: [], uniones: [], cables: [], controles: [] }, def, escenario, escenaMuda, () => {}, { f12: true, f13: true, planos });
    expect(s.erroresConvoy).toEqual([]);
    const g = s.grabacion;
    expect(s.convoy!.creaciones).toHaveLength(9);
    expect(g.objetos).toHaveLength(200);
    const tiempos: number[] = [];
    const paso = s.grabadora.paso.bind(s.grabadora);
    s.grabadora.paso = (...a) => {
      const t = performance.now();
      paso(...a);
      tiempos.push(performance.now() - t);
    };
    correr(s, 660);
    tiempos.sort((a, b) => a - b);
    const cuantil = (q: number) => tiempos[Math.floor(q * (tiempos.length - 1))]!;
    console.log(`peor caso: ${s.sim.cantidadCuerpos} cuerpos + 200 objetos · ${(g.anillo.bytes / 1e6).toFixed(2)} MB · grabar: mediana ${cuantil(0.5).toFixed(3)} ms, p95 ${cuantil(0.95).toFixed(3)}, p99 ${cuantil(0.99).toFixed(3)}, máx ${cuantil(1).toFixed(3)}`);
    expect(g.anillo.cadaPasos).toBe(1);
    expect(g.anillo.bytes).toBeLessThanOrEqual(TOPE_REPETICION_BYTES);
    expect(g.duracionS).toBeCloseTo(10, 9);
    expect(cuantil(0.5)).toBeLessThanOrEqual(0.5);
    s.salir();
  }, 60_000);
});

describe('piezas sueltas', () => {
  it('nada de `src/manejo/repeticion/` importa la física (D-124)', () => {
    for (const f of ['eventos', 'grabadora', 'reproductor']) {
      const texto = readFileSync(new URL(`../../../src/manejo/repeticion/${f}.ts`, import.meta.url), 'utf8');
      for (const m of texto.matchAll(/^import\s+(type\s+)?[^;]*?from '([^']+)'/gm)) if (/fisica|rapier|\/prueba'?$/.test(m[2]!)) expect(m[1], `${f}: ${m[2]}`).toBeTruthy();
    }
  });

  it('la lluvia va al tiempo de la repetición y al soltarla sigue desde donde estaba, sin salto', () => {
    const p = new ParticulasClima();
    p.actualizar(5, [0, 0, 0]);
    expect(p.tiempoDibujadoS).toBe(5);
    p.fijarTiempo(2);
    p.actualizar(8, [0, 0, 0]);
    expect(p.tiempoDibujadoS).toBe(2);
    p.fijarTiempo(5);
    p.fijarTiempo(null);
    p.actualizar(20, [0, 0, 0]);
    expect(p.tiempoDibujadoS).toBeCloseTo(5, 9);
    p.actualizar(21, [0, 0, 0]);
    expect(p.tiempoDibujadoS).toBeCloseTo(6, 9);
  });
});
