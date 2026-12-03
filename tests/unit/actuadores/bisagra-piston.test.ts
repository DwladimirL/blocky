// BL-T4-ACTUADORES · criterio 4 de F4: una bisagra con motor y un pistón llevan su lado móvil al objetivo, con fuerza y velocidad limitadas;
// sin fuerza se quedan donde llegan con el aviso y las dos cifras (D-35); un objetivo fuera de recorrido se recorta; sin energía quedan quietos.
import { beforeAll, describe, expect, it } from 'vitest';
import { carroCon, carroConBrazo, fija, iniciarRapier, Mesa } from './ayudas';

const grafoDe = (g: unknown) => JSON.stringify(g);
const cuenta = (m: Mesa, aviso: string) => m.avisos.filter((a) => a === aviso).length;

describe('bisagra con motor', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('lleva su lado móvil al objetivo a su velocidad, lo sostiene con el peso encima y vuelve', () => {
    const g = carroConBrazo();
    const antes = grafoDe(g);
    const m = new Mesa(g);
    m.correr(60, {});
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    expect(m.actuador('a1').esfuerzo).toBeCloseTo(m.actuador('a1').pedido, -1); // sostiene el peso del brazo: unos 123 N·m
    let velMax = 0;
    m.correr(150, { a1: 60 }, 0, (r) => (velMax = Math.max(velMax, Math.abs(r.telemetria.actuadores![0]!.velocidad))));
    const a = m.actuador('a1');
    expect(a.unidad).toBe('grados');
    expect(a.posicion).toBeGreaterThan(59);
    expect(a.posicion).toBeLessThan(61);
    expect(a.llego).toBe(true);
    expect(a.esfuerzoMax).toBe(200);
    // Va a su velocidad (90 °/s): ni más rápido de lo que dice la pieza (con un 10 % de holgura) ni a paso de tortuga.
    expect(velMax).toBeLessThan(99);
    expect(velMax).toBeGreaterThan(80);
    expect(m.avisos).not.toContain('actuador-sin-fuerza');
    m.correr(180, { a1: 0 });
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    expect(m.actuador('a1').llego).toBe(true);
    expect(grafoDe(g)).toBe(antes); // D-11: probar no toca el grafo
    m.liberar();
  });

  it('tarda más o menos lo que dice su velocidad: 60° a 90 °/s, cerca de 0,7 s', () => {
    const m = new Mesa(carroConBrazo());
    m.correr(60, {});
    let pasos = 0;
    do {
      m.paso({ a1: 60 });
      pasos++;
    } while (!m.actuador('a1').llego && pasos < 600);
    const segundos = pasos / 60;
    expect(segundos).toBeGreaterThan(0.6);
    expect(segundos).toBeLessThan(1.3);
    m.liberar();
  });

  it('un objetivo fuera del recorrido se recorta al límite y avisa una sola vez', () => {
    const m = new Mesa(carroConBrazo({ activo: 90 }));
    m.correr(60, {});
    m.correr(200, { a1: 150 });
    const a = m.actuador('a1');
    expect(a.objetivo).toBeCloseTo(90, 3); // recortado al máximo del recorrido (−90° a 90°)
    expect(a.posicion).toBeGreaterThan(88);
    expect(a.posicion).toBeLessThan(91.5);
    expect(cuenta(m, 'objetivo-recortado')).toBe(1);
    // Al pedir uno dentro del recorrido, el aviso se rearma.
    m.correr(60, { a1: 30 });
    m.correr(60, { a1: -200 });
    expect(m.actuador('a1').objetivo).toBeCloseTo(-90, 3);
    expect(cuenta(m, 'objetivo-recortado')).toBe(2);
    m.liberar();
  });

  it('sin fuerza: una carga de unos 368 N·m en una bisagra de 200 N·m no llega, se queda donde llega y avisa con lo que pide y lo que tiene', () => {
    const m = new Mesa(carroConBrazo({ material: 'madera' })); // 75 kg a 0,5 m del eje
    m.correr(60, {});
    m.correr(180, { a1: 60 });
    const a = m.actuador('a1');
    expect(a.llego).toBe(false);
    expect(a.posicion).toBeLessThan(0); // la bisagra no levanta nada: el brazo se asienta donde su par alcanza
    expect(a.posicion).toBeGreaterThan(-90);
    expect(a.esfuerzo).toBeGreaterThan(199);
    expect(a.esfuerzo).toBeLessThanOrEqual(200.0001); // nunca pasa de su tope
    expect(a.esfuerzoMax).toBe(200);
    expect(a.pedido).toBeGreaterThan(200); // la carga pide más de lo que hay (en N·m)
    expect(cuenta(m, 'actuador-sin-fuerza')).toBe(1);
    expect(m.avisosActuador.filter((x) => x.aviso === 'actuador-sin-fuerza').map((x) => x.uid)).toEqual(['a1']);
    // Quieto donde llegó: sin números rotos, sin reaparecer (D-17).
    const p1 = m.actuador('a1').posicion;
    m.correr(60, { a1: 60 });
    expect(Math.abs(m.actuador('a1').posicion - p1)).toBeLessThan(2);
    expect(Number.isFinite(m.actuador('a1').esfuerzo)).toBe(true);
    expect(m.avisos.filter((x) => x.startsWith('reaparicion'))).toEqual([]);
    m.liberar();
  });

  it('con una carga que sí alcanza (25 kg, 123 N·m) no hay aviso de fuerza', () => {
    const m = new Mesa(carroConBrazo());
    m.correr(60, {});
    m.correr(150, { a1: 60 });
    expect(m.actuador('a1').pedido).toBeLessThan(200);
    expect(cuenta(m, 'actuador-sin-fuerza')).toBe(0);
    m.liberar();
  });

  it('sin energía se queda quieto, no llega y avisa una sola vez', () => {
    const m = new Mesa(carroConBrazo({ conCable: false }));
    m.correr(60, {});
    const antes = m.actuador('a1').posicion;
    m.correr(180, { a1: 60 });
    const a = m.actuador('a1');
    expect(a.llego).toBe(false);
    expect(Math.abs(a.posicion - antes)).toBeLessThan(3); // quieto: sostiene donde estaba
    expect(cuenta(m, 'actuador-sin-energia')).toBe(1);
    m.liberar();
  });

  it('el estado trae las nueve cifras del contrato con su unidad', () => {
    const m = new Mesa(carroConBrazo());
    m.correr(30, { a1: 30 });
    const a = m.actuador('a1');
    expect(Object.keys(a)).toHaveLength(10);
    expect(Object.keys(a)).toEqual(expect.arrayContaining(['uid', 'unidad', 'posicion', 'objetivo', 'velocidad', 'esfuerzo', 'esfuerzoMax', 'llego', 'pedido', 'esfuerzoPedido']));
    expect(m.ultimo.telemetria.ejesBanco).toBeUndefined(); // fuera del banco no hay ejes de banco
    m.liberar();
  });
});

/** El carro con un pistón vertical que levanta un bloque. `densidad` (kg/m³) cambia su masa: 200 → 25 kg; 2 400 → 300 kg (2 943 N). */
function carroConPiston(carga: { densidad?: number } = {}) {
  return carroCon(
    [
      { uid: 'p1', tipo: 'piston', posicion: [-0.25, 0.75, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 0.5 } },
      { uid: 'c1', tipo: 'bloque', posicion: [-0.25, 1.25, -0.5], rotacion: [0, 0, 0], enGrilla: true, ...(carga.densidad ? { parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: carga.densidad } } : {}) },
    ],
    [fija('up1', 'b6', 'y+', 'p1', 'base'), fija('up2', 'p1', 'punta', 'c1', 'y-')],
    [{ uid: 'cb1', desde: 'e1', hasta: 'p1' }],
  );
}

describe('pistón', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('lleva su pieza a la posición pedida, a su velocidad, la sostiene y la baja', () => {
    const g = carroConPiston();
    const antes = grafoDe(g);
    const m = new Mesa(g);
    m.correr(60, {});
    const y0 = m.cuerpoDe('c1').posicion[1];
    let velMax = 0;
    m.correr(150, { p1: 0.3 }, 0, (r) => (velMax = Math.max(velMax, Math.abs(r.telemetria.actuadores![0]!.velocidad))));
    const a = m.actuador('p1');
    expect(a.unidad).toBe('m');
    expect(a.posicion).toBeGreaterThan(0.29);
    expect(a.posicion).toBeLessThan(0.31);
    expect(a.llego).toBe(true);
    expect(a.esfuerzo).toBeGreaterThan(200); // sostiene 25 kg: unos 245 N
    expect(a.esfuerzo).toBeLessThan(300);
    expect(velMax).toBeLessThan(0.28); // 0,25 m/s
    expect(velMax).toBeGreaterThan(0.2);
    // La pieza de la punta subió lo que marca el pistón (el chasis se asienta unos milímetros por el reparto de peso).
    expect(m.cuerpoDe('c1').posicion[1] - y0).toBeGreaterThan(0.27);
    m.correr(180, { p1: 0 });
    expect(m.actuador('p1').posicion).toBeLessThan(0.01);
    expect(grafoDe(g)).toBe(antes);
    m.liberar();
  });

  it('pide el tope del recorrido y no lo pasa: 0,8 m se recorta a 0,5 m con aviso', () => {
    const m = new Mesa(carroConPiston());
    m.correr(60, {});
    m.correr(240, { p1: 0.8 });
    const a = m.actuador('p1');
    expect(a.objetivo).toBeCloseTo(0.5, 4);
    expect(a.posicion).toBeLessThan(0.5 + 0.01);
    expect(a.posicion).toBeGreaterThan(0.49);
    expect(cuenta(m, 'objetivo-recortado')).toBe(1);
    m.liberar();
  });

  it('sin fuerza: un bloque de 300 kg (2 943 N) en un pistón de 2 000 N no sube y avisa', () => {
    const m = new Mesa(carroConPiston({ densidad: 2400 }));
    m.correr(60, {});
    const y0 = m.cuerpoDe('c1').posicion[1];
    m.correr(180, { p1: 0.5 });
    const a = m.actuador('p1');
    expect(a.llego).toBe(false);
    // El pistón empuja con todo lo que tiene y no levanta el bloque: el que cede es el chasis (se asienta en su suspensión).
    expect(m.cuerpoDe('c1').posicion[1] - y0).toBeLessThan(0.02);
    expect(a.esfuerzo).toBeGreaterThan(1990);
    expect(a.esfuerzo).toBeLessThanOrEqual(2000.0001);
    expect(a.pedido).toBeGreaterThan(2800);
    expect(a.pedido).toBeLessThan(3100);
    expect(cuenta(m, 'actuador-sin-fuerza')).toBe(1);
    expect(m.avisos.filter((x) => x.startsWith('reaparicion'))).toEqual([]);
    m.liberar();
  });
});
