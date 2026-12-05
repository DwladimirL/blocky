// BL-T8-ENGANCHE: la sesión de prueba con convoy (arma el grafo copia, nombra los enganches, avisa con cifras al soltarse, no cambia ningún plano) y la pantalla del
// convoy (BL-P6 `TrenEnVia.md`): elegir creaciones, placa del tren, chips con la fuerza en N (unidad y qué la mueve), detalle y el dibujo del enganche. Puro, sin DOM.
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO, ESCENARIO_CONVOY_EJEMPLO, OVALO_EJEMPLO, PLANOS_CONVOY_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { PlanoGuardado } from '../../../src/contratos/planos';
import type { EstadoEnganche } from '../../../src/contratos/rieles';
import { DISTANCIA_ENGANCHE_M, erroresConvoy, prepararVia } from '../../../src/contratos/rieles';
import { SesionPrueba, textoEngancheSuelto } from '../../../src/manejo/prueba';
import type { Escena } from '../../../src/render/escena';
import { barraEnganche, puntoChipEnganche, tonoEnganche } from '../../../src/render/enganche';
import {
  arrastra,
  cifraEnganche,
  convoyDeElegidas,
  filaDePlano,
  htmlChipsEnganches,
  htmlDetalleEnganche,
  htmlHojaConvoy,
  idElegida,
  textoPlacaTren,
  tonoChip,
} from '../../../src/ui/convoy';
import { buscarPlano, def, escenarioCon, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;
const vacio = { nombre: 'Mi taller', piezas: [], uniones: [], cables: [], controles: [] };

describe('la sesión de prueba con un convoy', () => {
  it('arma el convoy de los planos, nombra cada enganche, publica su fuerza y no cambia el taller ni los planos (D-11)', () => {
    const planos = structuredClone(PLANOS_CONVOY_EJEMPLO);
    const taller = structuredClone(vacio);
    const antes = JSON.stringify([planos, taller]);
    const s = new SesionPrueba(taller, def, ESCENARIO_CONVOY_EJEMPLO, escenaMuda, () => {}, { planos: buscarPlano(planos) });
    expect(s.erroresConvoy).toEqual([]);
    expect(s.convoy!.creaciones.map((c) => c.nombre)).toEqual(['Locomotora', 'Vagón', 'Vagón']);
    expect(s.convoy!.enganches.map((g) => g.nombre)).toEqual(['Locomotora → Vagón', 'Vagón → Vagón']);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    for (let i = 0; i < 90; i++) s.avanzar(1 / 60);
    expect(s.enVia).toBe(true);
    expect(s.telemetria.enganches!.map((e) => e.estado)).toEqual(['enganchado', 'enganchado']);
    expect(s.telemetria.tren!.masaTotalKg).toBeCloseTo(s.convoy!.creaciones.reduce((x, c) => x + c.masaKg, 0), 0);
    s.salir();
    expect(JSON.stringify([planos, taller])).toBe(antes);
  });

  it('con un plano que falta, dice por qué y prueba la creación del taller sola', () => {
    const s = new SesionPrueba(structuredClone(CARRO_EJEMPLO), def, ESCENARIO_CONVOY_EJEMPLO, escenaMuda, () => {}, { planos: () => null });
    expect(s.convoy).toBeNull();
    expect(s.erroresConvoy.some((e) => /no existe/.test(e))).toBe(true);
    s.salir();
  });

  it('el aviso de un enganche suelto dice cuál, cuánto tiró y cuánto aguanta, en N', () => {
    expect(textoEngancheSuelto('Locomotora → Vagón', 5400, 5000)).toBe(
      'El enganche Locomotora → Vagón se soltó tirando: 5.400 de 5.000 N. Los de atrás quedan sueltos; se vuelve a enganchar al tocarse.',
    );
    expect(textoEngancheSuelto('A → B', -1200, 1000)).toMatch(/empujando: 1\.200 de 1\.000 N/);
  });
});

describe('elegir las creaciones', () => {
  const planoCarro: PlanoGuardado = { ...PLANOS_CONVOY_EJEMPLO[0]!, id: 'carro', nombre: 'Mi carro', vehiculo: { ...PLANOS_CONVOY_EJEMPLO[0]!.vehiculo, grafo: CARRO_EJEMPLO } };
  const filas = [...PLANOS_CONVOY_EJEMPLO, planoCarro].map((p) => filaDePlano(p, def));

  it('cada fila dice masa y ruedas de tren; una creación sin ruedas de tren sale desactivada con su motivo y sin botón', () => {
    expect(filas[0]).toMatchObject({ nombre: 'Locomotora', ruedasTren: 4, motivo: null });
    expect(filas[2]!.motivo).toMatch(/sin ruedas de tren/);
    const html = htmlHojaConvoy(filas, [{ id: 'plano-locomotora', plano: 'plano-locomotora' }]);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('— sin ruedas de tren: no sigue la vía');
    expect(html).not.toContain('data-poner="carro"');
    expect(html).toContain('data-poner="plano-vagon"');
    expect(html).toContain('430 kg · 4 ruedas de tren · 1 en la vía');
    expect(html).toContain('data-quitar="plano-locomotora"');
  });

  it('el mismo plano puede ir varias veces con otro id; lo elegido se pone en fila y enganchado, y la masa de cada lado del enganche se cuenta', () => {
    const el: { id: string; plano: string }[] = [];
    for (const p of ['plano-locomotora', 'plano-vagon', 'plano-vagon']) el.push({ id: idElegida(el, p), plano: p });
    expect(el.map((e) => e.id)).toEqual(['plano-locomotora', 'plano-vagon', 'plano-vagon-2']);
    const prep = prepararVia(OVALO_EJEMPLO);
    const c = convoyDeElegidas(prep, { tramo: 'b', distanciaM: 1, sentido: 1 }, el, filas)!;
    expect(erroresConvoy(prep, c, (id) => filas.some((f) => f.plano === id))).toEqual([]);
    expect(c.enganches).toHaveLength(2);
    expect(convoyDeElegidas(prep, { tramo: 'b', distanciaM: 1, sentido: 1 }, [{ id: 'x', plano: 'carro' }], filas)).toBeNull();
    const masa = (id: string) => filas.find((f) => f.plano === c.creaciones.find((x) => x.id === id)!.plano)!.masaKg;
    expect(arrastra(c, 'g1', masa)).toEqual({ creaciones: 2, masaKg: 620 });
    expect(arrastra(c, 'g2', masa)).toEqual({ creaciones: 1, masaKg: 310 });
    expect(textoPlacaTren([{ masaKg: 380 }, { masaKg: 310 }, { masaKg: 310 }])).toBe('3 creaciones · 1,0 t');
    expect(textoPlacaTren([{ masaKg: 380 }])).toBe('1 creación · 380 kg');
  });
});

describe('los enganches en la prueba', () => {
  const e = (x: Partial<EstadoEnganche>): EstadoEnganche => ({ id: 'g1', estado: 'enganchado', fuerzaN: 1060, fuerzaMaxN: 5000, separacionM: 0.15, ...x });

  it('la fuerza es una cifra medida en N, con qué la sube o la baja; suelto o sin enganchar sale «—» con su motivo, nunca 0', () => {
    const c = cifraEnganche('Locomotora → Vagón', e({}));
    expect(c).toMatchObject({ unidad: 'N', valor: 1060, estimada: false });
    expect(c.queLaMueve).toMatch(/Sube con la masa/);
    expect(c.queLaMueve).toMatch(/5\.000 N/);
    expect(cifraEnganche('x', e({ fuerzaN: -300 })).valor).toBe(300);
    const suelto = cifraEnganche('x', e({ estado: 'suelto', fuerzaN: 0 }));
    expect(suelto.valor).toBeNull();
    expect(suelto.motivo).toMatch(/suelto/);
    expect(cifraEnganche('x', e({ estado: 'esperando', fuerzaN: 0, separacionM: 0.6 })).motivo).toMatch(/0,60 m/);
  });

  it('el chip es un botón con su fuerza; desde el 80 % va en «cerca» y suelto en «pasado»; el detalle trae Fuerza ahora, Aguanta y el %', () => {
    expect(tonoChip(e({}))).toBe('normal');
    expect(tonoChip(e({ fuerzaN: 4000 }))).toBe('cerca');
    expect(tonoChip(e({ estado: 'suelto', fuerzaN: 0 }))).toBe('pasado');
    const html = htmlChipsEnganches([{ id: 'g1', nombre: 'Locomotora → Vagón' }], [e({})], 'g1');
    expect(html).toContain('<button type="button" class="bl-chip-enganche bl-chip-enganche--normal" data-enganche="g1"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('1.060 N');
    const d = htmlDetalleEnganche('Locomotora → Vagón', e({}), { creaciones: 2, masaKg: 620 });
    expect(d).toContain('Enganche · Locomotora → Vagón');
    expect(d).toContain('Arrastra 2 creaciones · 620 kg');
    expect(d).toContain('Fuerza ahora');
    expect(d).toContain('Aguanta');
    expect(d).toContain('Al 21 % de lo que aguanta');
    expect(d).toContain('data-cerrar');
  });

  it('el dibujo: una barra entre los dos extremos (no se dibuja esperando), con el tono de su estado y el chip encima', () => {
    expect(barraEnganche([0, 0, 0], [0, 0, 0.2], 'esperando')).toBeNull();
    const b = barraEnganche([0, 1, 0], [0, 1, 0.2], 'enganchado')!;
    expect(b.centro[2]).toBeCloseTo(0.1, 6);
    expect(b.largoM).toBeCloseTo(0.2, 6);
    expect(barraEnganche([0, 1, 0], [0, 1, 0], 'suelto')!.largoM).toBeGreaterThan(0);
    expect(tonoEnganche(e({ fuerzaN: 4500 }))).toBe('cerca');
    expect(tonoEnganche(e({ estado: 'suelto' }))).toBe('suelto');
    expect(puntoChipEnganche([0, 1, 0], [0, 1.2, 0])[1]).toBeGreaterThan(1.2);
    expect(DISTANCIA_ENGANCHE_M).toBeGreaterThan(0);
    void escenarioCon;
  });
});
