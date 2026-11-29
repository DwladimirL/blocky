// BL-T3-MOTOR · `calculo-stats`: cifras del motor de cilindros, vista previa ▲▼ y altitud máxima del cohete (D-28, D-32).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_BASE } from '../../../src/catalogo';
import { calcularMotorCilindros, CONFIGURACION_MOTOR_BASE, PIEZA_MOTOR_CILINDROS } from '../../../src/catalogo/motor';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { cohete } from '../cohete/ayudas';
import { cifrasCohete } from '../../../src/stats/cohete';
import { CLAVES_MOTOR, cifrasMotor, diferenciaMotor } from '../../../src/stats/motor';

const def = cargarCatalogo({ ...CATALOGO_BASE, piezas: [...CATALOGO_BASE.piezas, PIEZA_MOTOR_CILINDROS] }).obtener;
const pieza = (uid: string, tipo: string, x: number): PiezaColocada => ({ uid, tipo, posicion: [x, 0, 0], rotacion: [0, 0, 0], enGrilla: true });
function grafo(motores: string[], tanques: string[], cables: Array<[string, string]>): GrafoVehiculo {
  return {
    nombre: 'prueba',
    piezas: [...motores.map((u, i) => pieza(u, 'motor-cilindros', i)), ...tanques.map((u, i) => pieza(u, 'tanque-combustible', 10 + i))],
    uniones: [],
    cables: cables.map(([desde, hasta], i) => ({ uid: `c${i}`, desde, hasta })),
    controles: [],
  };
}
const motor = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);
const cuatroAncho: ConfiguracionMotorCilindros = { cilindros: CONFIGURACION_MOTOR_BASE.cilindros.map((c, i) => ({ ...c, posicionMm: 60 + i * 120, diametroMm: 100 })) };

describe('cifras del motor de cilindros', () => {
  it('con un motor y un tanque cableado salen las siete cifras con valor, unidad y qué las mueve', () => {
    const h = cifrasMotor(grafo(['m1'], ['t1'], [['t1', 'm1']]), def);
    expect(Object.keys(h)).toEqual([...CLAVES_MOTOR]);
    for (const k of CLAVES_MOTOR) {
      expect(h[k].valor, k).not.toBeNull();
      expect(h[k].unidad.trim(), k).not.toBe('');
      expect(h[k].queLaMueve.trim(), k).not.toBe('');
      expect(h[k].estimada, k).toBe(true);
    }
    expect(h.cilindrada).toMatchObject({ unidad: 'cm³', valor: motor.cilindradaCm3 });
    expect(h.parMotor).toMatchObject({ unidad: 'N·m', valor: motor.parMaxNm });
    expect(h.potenciaMotor).toMatchObject({ unidad: 'kW', valor: motor.potenciaKW });
    expect(h.rpmMotor).toMatchObject({ unidad: 'rpm', valor: motor.rpmMax });
    expect(h.consumoMotor).toMatchObject({ unidad: 'L/h', valor: motor.consumoLh });
    expect(h.combustibleRestante).toMatchObject({ unidad: 'L', valor: 60 });
    expect(h.autonomiaCombustible).toMatchObject({ unidad: 'min' });
    expect(h.autonomiaCombustible.valor).toBeCloseTo((60 / motor.consumoLh) * 60, 6);
  });

  it('la autonomía es litros ÷ consumo a pleno, y con el tanque a medias baja a la mitad', () => {
    const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);
    const llena = cifrasMotor(g, def).autonomiaCombustible.valor!;
    const media = cifrasMotor(g, def, { litros: { t1: 30 } });
    expect(media.combustibleRestante.valor).toBe(30);
    expect(media.autonomiaCombustible.valor!).toBeCloseTo(llena / 2, 9);
  });

  it('sin motor de cilindros todo sale «—» con su motivo, nunca 0', () => {
    const h = cifrasMotor(grafo([], ['t1'], []), def);
    for (const k of CLAVES_MOTOR) {
      expect(h[k].valor, k).toBeNull();
      expect(h[k].motivo, k).toBe('no hay motor de cilindros');
    }
  });

  it('un motor sin cilindros sale «—» y dice que no tiene cilindros', () => {
    const h = cifrasMotor(grafo(['m1'], ['t1'], [['t1', 'm1']]), def, { configs: { m1: { cilindros: [] } } });
    expect(h.parMotor.valor).toBeNull();
    expect(h.parMotor.motivo).toBe('el motor no tiene cilindros');
  });

  it('con el tanque sin cable, el par y el consumo salen pero el combustible y la autonomía dicen «—» y por qué', () => {
    const h = cifrasMotor(grafo(['m1'], ['t1'], []), def);
    expect(h.parMotor.valor).toBe(motor.parMaxNm);
    expect(h.combustibleRestante.valor).toBeNull();
    expect(h.combustibleRestante.motivo).toContain('cable');
    expect(h.autonomiaCombustible.valor).toBeNull();
  });

  it('con un motor sin tanque (otro motor sí lo tiene) la autonomía dice «—» porque ese motor da 0', () => {
    const h = cifrasMotor(grafo(['m1', 'm2'], ['t1'], [['t1', 'm1']]), def);
    expect(h.combustibleRestante.valor).toBe(60);
    expect(h.autonomiaCombustible.valor).toBeNull();
    expect(h.autonomiaCombustible.motivo).toContain('sin combustible');
  });

  it('dos motores suman cilindrada, par, potencia y consumo; las rpm son las del más lento', () => {
    const lento: ConfiguracionMotorCilindros = { cilindros: [{ posicionMm: 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 100 }] };
    const g = grafo(['m1', 'm2'], ['t1'], [['t1', 'm1'], ['t1', 'm2']]);
    const h = cifrasMotor(g, def, { configs: { m2: lento } });
    const a = calcularMotorCilindros(CONFIGURACION_MOTOR_BASE);
    const b = calcularMotorCilindros(lento);
    expect(h.parMotor.valor).toBeCloseTo(a.parMaxNm + b.parMaxNm, 9);
    expect(h.cilindrada.valor).toBeCloseTo(a.cilindradaCm3 + b.cilindradaCm3, 9);
    expect(h.consumoMotor.valor).toBeCloseTo(a.consumoLh + b.consumoLh, 9);
    expect(h.rpmMotor.valor).toBe(Math.min(a.rpmMax, b.rpmMax));
    expect(h.autonomiaCombustible.valor).toBeCloseTo((60 / (a.consumoLh + b.consumoLh)) * 60, 6);
  });
});

describe('vista previa ▲▼ del motor', () => {
  const g = grafo(['m1'], ['t1'], [['t1', 'm1']]);

  it('cilindros más anchos: sube la cilindrada, el par y la potencia (verde) y sube el consumo (rojo), con sus deltas', () => {
    const antes = cifrasMotor(g, def);
    const despues = cifrasMotor(g, def, { configs: { m1: cuatroAncho } });
    const d = Object.fromEntries(diferenciaMotor(antes, despues).map((c) => [c.clave, c]));
    expect(d.cilindrada).toMatchObject({ sentido: 'sube', esMejor: null });
    expect(d.parMotor).toMatchObject({ sentido: 'sube', esMejor: true });
    expect(d.potenciaMotor).toMatchObject({ sentido: 'sube', esMejor: true });
    expect(d.consumoMotor).toMatchObject({ sentido: 'sube', esMejor: false });
    expect(d.autonomiaCombustible).toMatchObject({ sentido: 'baja', esMejor: false });
    expect(d.parMotor!.delta!).toBeGreaterThan(0);
    expect(d.rpmMotor).toMatchObject({ sentido: 'igual', esMejor: null });
  });

  it('quitar el cable del tanque hace desaparecer la autonomía (rojo); ponerlo la hace aparecer (verde)', () => {
    const con = cifrasMotor(g, def);
    const sin = cifrasMotor(grafo(['m1'], ['t1'], []), def);
    expect(diferenciaMotor(con, sin).find((c) => c.clave === 'autonomiaCombustible')).toMatchObject({ sentido: 'desaparece', esMejor: false, delta: null });
    expect(diferenciaMotor(sin, con).find((c) => c.clave === 'autonomiaCombustible')).toMatchObject({ sentido: 'aparece', esMejor: true });
  });

  it('una modificación que no cambia nada deja todo igual y sin color', () => {
    const h = cifrasMotor(g, def);
    for (const c of diferenciaMotor(h, h)) expect(c).toMatchObject({ sentido: 'igual', esMejor: null });
  });
});

describe('altitud máxima si vuela recto (D-28)', () => {
  it('la cifra del cohete se llama «altitud máxima si vuela recto» y su «qué la mueve» dice que inclinarse la baja', () => {
    const vacio: GrafoVehiculo = { nombre: 'vacío', piezas: [], uniones: [], cables: [], controles: [] };
    const c = cifrasCohete(vacio, def).altitudMax;
    expect(c.nombre).toBe('Altitud máxima si vuela recto');
    expect(c.unidad).toBe('m');
    expect(c.queLaMueve.toLowerCase()).toContain('inclinarse la baja');
    expect(c.valor).toBeNull();
    expect(c.motivo).toBeTruthy();
  });

  it('en un cohete real la cifra sigue valiendo lo de siempre (≈18 700 m) pero con el nombre nuevo', () => {
    const c = cifrasCohete(cohete(), def).altitudMax;
    expect(c.nombre).toBe('Altitud máxima si vuela recto');
    expect(c.valor!).toBeGreaterThan(10000);
  });
});
