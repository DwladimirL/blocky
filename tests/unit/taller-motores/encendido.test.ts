// Taller de motores (F21): el orden de encendido puesto a mano, los cilindros desconectados y los que descansan con poco gas.
import { describe, expect, it } from 'vitest';
import { calcular, HP_POR_KW } from '../../../src/taller-motores/calculo';
import { CalorEscape } from '../../../src/taller-motores/calor';
import { encendidos, intervalos, ordenesPosibles, pulsos, seguidos } from '../../../src/taller-motores/encendido';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, copiar, motorBase, normalizar, type ConfigMotor } from '../../../src/taller-motores/modelo';
import { MODIFICACIONES } from '../../../src/taller-motores/modificaciones';
import { desbalance, Vibracion } from '../../../src/taller-motores/vibracion';
import { configSonido } from '../../../src/taller-motores/a-sonido';
import { PERILLAS_NORMALES } from '../../../src/taller-motores/caracter';
import { EN_SILENCIO, Sintetizador, type EstadoSonido } from '../../../src/taller-motores/sintesis';

const con = (x: Partial<ConfigMotor>) => normalizar({ ...motorBase(), ...x });
const numeros = (c: ConfigMotor) => encendidos(c).map((e) => e.numero);
const LADOS = [1, 4, 2, 3, 5, 6, 7, 8];

describe('orden de encendido', () => {
  it('sale en el orden pedido, en los mismos huecos de siempre', () => {
    const c = con({ orden: LADOS });
    expect(numeros(c)).toEqual(LADOS);
    expect(intervalos(encendidos(c))).toEqual(Array(8).fill(90));
  });
  it('un orden que no sirve se deja: repetido, corto o en un motor que no se puede ordenar', () => {
    expect(con({ orden: [1, 1, 2, 3, 4, 5, 6, 7] }).orden).toEqual([]);
    expect(con({ orden: [1, 2, 3] }).orden).toEqual([]);
    expect(con({ disposicion: 'radial', cilindros: 9, orden: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).orden).toEqual([]);
    expect(con({ ciguenal: 'juntos', orden: LADOS }).orden).toEqual([]);
    expect(normalizar({ ...motorBase(), orden: 'x', duermen: null }).orden).toEqual([]);
  });
  it('un motor guardado antes de esto abre con su orden de fábrica y todos despiertos', () => {
    const { orden: _, duermen: __, descansa: ___, ...viejo } = motorBase();
    const c = normalizar(viejo);
    expect([c.orden, c.duermen, c.descansa]).toEqual([[], [], false]);
    expect(numeros(c)).toEqual([1, 5, 4, 2, 6, 3, 7, 8]);
  });
  it('con la V mal puesta, el golpe corrido sigue a su lado', () => {
    const c = con({ anguloV: 70, orden: LADOS });
    const e = encendidos(c);
    const der = e.filter((x) => x.bancada === 1).map((x) => x.enciende);
    expect(der.map((x) => x - 360)).toEqual([0, 90, 180, 270].map((x) => x - 20));
  });
  it('los dos órdenes de V8 cruzado quedan equilibrados; turnar los lados, no', () => {
    const mide = (c: ConfigMotor) => {
      const d = desbalance(encendidos(c));
      return Math.hypot(...d.unoAtras) + Math.hypot(...d.dosAdelante) + Math.hypot(...d.dosAtras) + d.parUno;
    };
    const l = Object.fromEntries(ordenesPosibles(motorBase()).map((o) => [o.id, mide(con({ orden: o.orden }))]));
    // Al par de una V8 cruzada lo anulan los contrapesos: solo queda lo que gira para el otro lado.
    expect(l.fabrica).toBeLessThan(1e-9);
    expect(l.cruzado).toBeLessThan(1e-9);
    expect(l.turnados).toBeGreaterThan(0.1);
  });
  it('los órdenes con nombre son distintos, completos y van para todos los motores de fábrica', () => {
    for (const f of DE_FABRICA) {
      const l = ordenesPosibles(f.config);
      const suyo = numeros({ ...f.config, orden: [] });
      const todos = l.map((o) => (o.orden.length ? o.orden : suyo).join());
      expect(new Set(todos).size, f.id).toBe(l.length);
      for (const o of l.slice(1)) expect(normalizar({ ...f.config, orden: o.orden }).orden, `${f.id} ${o.id}`).toEqual(o.orden);
    }
  });
  it('cuenta los golpes seguidos por el mismo lado, también al dar la vuelta', () => {
    expect(seguidos(encendidos(motorBase()))).toBe(2);
    expect(seguidos(encendidos(con({ orden: LADOS })))).toBe(4);
    expect(seguidos(encendidos(con({ ciguenal: 'normal' })))).toBe(1);
  });
  it('copiar no comparte las listas', () => {
    const a = con({ orden: LADOS, duermen: [2] });
    const b = copiar(a);
    b.orden.pop();
    b.duermen.pop();
    expect([a.orden.length, a.duermen.length]).toEqual([8, 1]);
  });
});

describe('cilindros desconectados', () => {
  it('cada uno quita fuerza, y el último no se puede quitar', () => {
    const hp = [0, 1, 2, 4].map((k) => calcular(con({ duermen: [2, 5, 7, 4].slice(0, k) })).potenciaKW * HP_POR_KW);
    // Los que no queman siguen rozando: se pierde algo más que su parte.
    expect(hp[1]).toBeLessThan(hp[0]! * 0.875);
    expect(hp[2]).toBeLessThan(hp[1]!);
    expect(hp[3]).toBeLessThan(hp[0]! * 0.5);
    expect(hp[3]).toBeGreaterThan(hp[0]! * 0.35);
    expect(con({ duermen: [1, 2, 3, 4, 5, 6, 7, 8] }).duermen).toHaveLength(7);
    expect(con({ duermen: [9, 0, 2.5, 2, 2] }).duermen).toEqual([2]);
  });
  it('avisa, y sabe si los que quedan llevan el compás', () => {
    expect(calcular(con({ duermen: [5] })).parejo).toBe(false);
    // De 1-5-4-2-6-3-7-8, uno sí y uno no: los cuatro que quedan van parejos.
    const c = con({ duermen: [5, 2, 3, 8] });
    expect(calcular(c).parejo).toBe(true);
    expect(calcular(c).avisos.map((a) => a.texto).join()).toContain('Empujan 4 de 8');
  });
  it('su tubo se queda frío mientras los demás se ponen al rojo', () => {
    const k = new CalorEscape();
    k.configurar([0, 0, 1, 1], 2);
    k.avanzar(40, { encendido: true, giro: 0.9, carga: 1, corte: 0, petardeo: 0, nitroso: 0, diesel: false, mezcla: 0.88 }, (i) => i === 1);
    expect(k.tubos[0]!.t[2]).toBeGreaterThan(500);
    expect(k.tubos[1]!.t[2]).toBeLessThan(200);
    expect(k.colas[0]!.t[4]).toBeGreaterThan(200);
  });
  it('en ralentí el bloque se sacude más', () => {
    const mece = (c: ConfigMotor) => {
      const v = new Vibracion();
      v.configurar(c, calcular(c));
      let grados = 0;
      let suma = 0;
      for (let i = 0; i < 1500; i++) {
        grados += 700 * 6 * 0.004;
        const x = v.avanzar(0.004, { ...EN_SILENCIO, rpm: 700, grados, encendido: true, carga: 0.1 }, 0.05, []).ladeo;
        if (i > 500) suma += Math.abs(x - 0.05 * 1.25);
      }
      return suma;
    };
    expect(mece(con({ duermen: [5] }))).toBeGreaterThan(1.5 * mece(con({})));
  });
});

describe('la mitad descansa', () => {
  const c = con({ descansa: true });
  it('uno sí y uno no: los que quedan llevan el compás', () => {
    const quedan = pulsos(c).filter((p) => p.duerme === 'no');
    expect(quedan).toHaveLength(4);
    expect(new Set(intervalos(quedan))).toEqual(new Set([180]));
    // Con uno desconectado, se reparte entre los siete que quedan.
    expect(encendidos({ ...c, duermen: [5] }).filter((e) => e.duerme === 'a-ratos')).toHaveLength(3);
  });
  it('solo en motores con válvulas y cuatro cilindros o más', () => {
    expect(con({ disposicion: 'rotativo', cilindros: 4, descansa: true }).descansa).toBe(false);
    expect(con({ disposicion: 'linea', cilindros: 4, ciclo: 'dos', descansa: true }).descansa).toBe(false);
    expect(con({ disposicion: 'linea', cilindros: 3, descansa: true }).descansa).toBe(false);
  });
  const rueda = (x: ConfigMotor, gas: number) => {
    const m = new Marcha(x);
    m.encender();
    m.avanzar(0.1);
    for (let i = 0; i < 30; i++) m.avanzar(0.1);
    m.gas = 0.7;
    m.pedirMarcha(1);
    for (let i = 0; i < 100; i++) m.avanzar(0.1);
    m.gas = gas;
    for (let i = 0; i < 40; i++) m.avanzar(0.1);
    return m;
  };
  it('duermen al ir suave y despiertan al pisarlo', () => {
    const m = rueda(c, 0.2);
    expect(m.descanso).toBe(1);
    m.gas = 1;
    m.avanzar(0.1);
    expect(m.descanso).toBe(0);
    expect(rueda(con({}), 0.2).descanso).toBe(0);
  });
  it('gasta menos en carretera y da la misma fuerza a fondo', () => {
    const [a, b] = [calcular(con({})), calcular(c)];
    expect(b.potenciaKW).toBe(a.potenciaKW);
    const ahorra = 1 - b.carretera!.litros / a.carretera!.litros;
    // Los de verdad ahorran entre un 5 y un 20 %.
    expect(ahorra).toBeGreaterThan(0.05);
    expect(ahorra).toBeLessThan(0.25);
    expect(b.carretera!.sinDescanso).toBeCloseTo(a.carretera!.litros, 9);
  });
});

describe('se oye', () => {
  const fs = 48000;
  /** Fuerza de unas notas, en partes de todo lo que suena. */
  function notas(c: ConfigMotor, rpm: number, ordenes: readonly number[], e: Partial<EstadoSonido> = {}): { de: number[]; total: number } {
    const s = new Sintetizador(fs);
    s.configurar(configSonido(c, calcular(c), PERILLAS_NORMALES));
    const izq = new Float32Array(128);
    const der = new Float32Array(128);
    const re = ordenes.map(() => 0);
    const im = ordenes.map(() => 0);
    let grados = 0;
    let suma = 0;
    for (let i = 0; i < 900; i++) {
      grados += (rpm * 6 * 128) / fs;
      s.fijar({ ...EN_SILENCIO, rpm, grados, gas: 0.25, carga: 0.3, encendido: true, ...e });
      s.procesar(izq, der);
      if (i < 200) continue;
      for (let k = 0; k < 128; k++) {
        const y = izq[k]! + der[k]!;
        suma += y * y;
        ordenes.forEach((o, j) => {
          const w = (2 * Math.PI * ((o * rpm) / 60) * (i * 128 + k)) / fs;
          re[j]! += y * Math.cos(w);
          im[j]! += y * Math.sin(w);
        });
      }
    }
    return { de: re.map((x, j) => Math.hypot(x, im[j]!)), total: Math.sqrt(suma) };
  }
  it('un V8 a medias suena a cuatro: aparece la nota del segundo orden y baja la del cuarto', () => {
    const c = con({ descansa: true, ciguenal: 'normal' });
    const ocho = notas(c, 2400, [2, 4]).de;
    const cuatro = notas(c, 2400, [2, 4], { descanso: 1 }).de;
    expect(cuatro[0]! / cuatro[1]!).toBeGreaterThan(2 * (ocho[0]! / ocho[1]!));
  });
  it('desconectar uno mete un tropezón que se repite por debajo de la nota del motor', () => {
    const c = { ciguenal: 'normal' } as const;
    const a = notas(con(c), 2400, [1.5]);
    const b = notas(con({ ...c, duermen: [5] }), 2400, [1.5]);
    expect(b.de[0]! / b.total).toBeGreaterThan(2 * (a.de[0]! / a.total));
  });
  it('por lados, cada tubo recibe sus golpes en ráfaga: sube la nota de una vez por ciclo', () => {
    const c = { ciguenal: 'normal', cruce: 'separados' } as const;
    const a = notas(con(c), 2400, [0.5]);
    const b = notas(con({ ...c, orden: LADOS }), 2400, [0.5]);
    expect(b.de[0]! / b.total).toBeGreaterThan(1.6 * (a.de[0]! / a.total));
    // Los de fábrica se oyen como estaban.
    for (const f of DE_FABRICA) expect(configSonido(f.config, calcular(f.config), PERILLAS_NORMALES).cercania, f.id).toBe(0);
  });
});

describe('modificaciones', () => {
  const hace = (id: string, c: ConfigMotor) => MODIFICACIONES.find((m) => m.id === id)!.hace(c);
  it('el orden pasa por todos y vuelve al de fábrica', () => {
    let c = motorBase();
    const vistos: string[] = [];
    for (let i = 0; i < ordenesPosibles(c).length; i++) {
      c = normalizar({ ...c, ...hace('orden', c) });
      vistos.push(c.orden.join());
    }
    expect(vistos.at(-1)).toBe('');
    expect(new Set(vistos).size).toBe(vistos.length);
  });
  it('desconecta de uno en uno hasta dejar uno', () => {
    let c = motorBase();
    let n = 0;
    for (let x = hace('desconectar', c); x; x = hace('desconectar', c)) {
      c = normalizar({ ...c, ...x });
      n++;
    }
    expect([n, c.duermen.length]).toEqual([7, 7]);
  });
});
