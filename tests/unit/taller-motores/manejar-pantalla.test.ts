// «Manejar» (F21), lo que va entre quien maneja y el carro: controles, guía del volante, ajustes guardados, relojes según el motor, cabeza, terreno y desde dónde se oye.
import { describe, expect, it } from 'vitest';
import { EntradaManejar, TECLAS_MANEJAR, type AccionManejar, type Medio } from '../../../src/entrada/manejar';
import { calcular } from '../../../src/taller-motores/calculo';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { AJUSTES_NORMALES, CLAVE_MANEJAR, guardarManejar, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { GUIAS, conGuia, guiaVolante } from '../../../src/taller-motores/manejar/guia';
import { seOyeDesde } from '../../../src/taller-motores/manejar/oye';
import { ANCHO_M, Pista } from '../../../src/taller-motores/manejar/pista';
import { Cabeza, type Siente } from '../../../src/taller-motores/manejar/vista/cabeza';
import { escalaDe, lucesDe, topeMs } from '../../../src/taller-motores/manejar/vista/relojes';
import { Terreno } from '../../../src/taller-motores/manejar/vista/terreno';
import { Piloto } from './piloto';

const de = (id: string) => normalizar(DE_FABRICA.find((f) => f.id === id)!.config);
const pista = new Pista();

function montar(medio: Medio = 'teclas') {
  const v = Object.assign(new EventTarget(), { document: new EventTarget() });
  const acciones: AccionManejar[] = [];
  const medios: Medio[] = [];
  const mando = { connected: true, mapping: 'standard', id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  let hayMando = false;
  const e = new EntradaManejar((a) => acciones.push(a), (m) => medios.push(m), medio, () => (hayMando ? [mando as unknown as Gamepad] : []));
  e.conectar(v as unknown as Window);
  const tecla = (tipo: 'keydown' | 'keyup', code: string, mas = {}) => v.dispatchEvent(Object.assign(new Event(tipo), { code, ...mas }));
  const pasan = (s: number) => {
    for (let i = 0; i < s * 60; i++) e.leer(1 / 60);
  };
  return { v, e, acciones, medios, mando, tecla, pasan, conMando: () => (hayMando = true) };
}

describe('controles de «Manejar»', () => {
  it('con teclas, el volante gira poco a poco y regresa solo al soltar', () => {
    const t = montar();
    t.tecla('keydown', 'KeyA');
    t.e.leer(1 / 60);
    expect(t.e.volante).toBeGreaterThan(0);
    expect(t.e.volante).toBeLessThan(0.1);
    t.pasan(0.5);
    expect(t.e.volante).toBe(1);
    t.tecla('keyup', 'KeyA');
    t.pasan(0.5);
    expect(t.e.volante).toBe(0);
  });
  it('cada cosa se puede hacer con teclado, y una tecla sostenida es una sola acción', () => {
    const hace = new Set(Object.values(TECLAS_MANEJAR));
    for (const a of ['gas', 'freno', 'izquierda', 'derecha', 'subir', 'bajar', 'carroceria', 'vista', 'ayuda', 'volver', 'encender', 'ajustes', 'nitro'] as const) expect(hace.has(a), a).toBe(true);
    const t = montar();
    t.tecla('keydown', 'KeyE');
    t.tecla('keydown', 'KeyE', { repeat: true });
    t.tecla('keydown', 'KeyB', { ctrlKey: true });
    expect(t.acciones).toEqual(['subir']);
  });
  it('al perder el foco o esconder la página, los tres ejes vuelven a 0', () => {
    for (const quien of ['ventana', 'pagina'] as const) {
      const t = montar();
      for (const k of ['KeyW', 'KeyD', 'Space']) t.tecla('keydown', k);
      t.pasan(0.5);
      expect([t.e.gas, t.e.freno, t.e.volante]).toEqual([1, 1, -1]);
      if (quien === 'ventana') t.v.dispatchEvent(new Event('blur'));
      else t.v.document.dispatchEvent(new Event('visibilitychange'));
      t.pasan(0.1);
      expect([t.e.gas, t.e.freno, t.e.volante].map(Math.abs)).toEqual([0, 0, 0]);
    }
  });
  it('un dedo manda en lo suyo y avisa que cambien los controles; al levantarlo, su eje vuelve a 0', () => {
    const t = montar();
    t.e.tocar('gas', 0.7);
    t.e.tocar('volante', -3);
    t.e.leer(1 / 60);
    expect(t.medios).toEqual(['dedos']);
    expect([t.e.gas, t.e.volante]).toEqual([0.7, -1]);
    t.e.tocar('gas', null);
    t.e.tocar('volante', null);
    t.pasan(0.5);
    expect([t.e.gas, t.e.volante].map(Math.abs)).toEqual([0, 0]);
  });
  it('un mando quieto no le quita el carro al teclado; al usarlo, sí', () => {
    const t = montar();
    t.conMando();
    t.mando.axes[0] = 0.05;
    t.tecla('keydown', 'KeyW');
    t.pasan(0.4);
    expect([t.e.gas, t.e.medio]).toEqual([1, 'teclas']);
    t.mando.axes[0] = 1;
    t.mando.buttons[7]!.value = 0.5;
    t.mando.buttons[5]!.pressed = true;
    t.pasan(0.1);
    expect(t.e.medio).toBe('mando');
    expect(t.e.gas).toBeCloseTo(0.29, 2);
    expect(t.e.volante).toBeCloseTo(-1);
    expect(t.acciones).toEqual(['subir']);
  });
  it('el nitro dura lo que se aprieta, con la tecla, el dedo o el botón de abajo del mando, y se suelta al perder el foco', () => {
    const t = montar();
    const va = () => (t.e.leer(1 / 60), t.e.nitro);
    t.tecla('keydown', 'KeyN');
    expect(va()).toBe(true);
    t.tecla('keyup', 'KeyN');
    expect(va()).toBe(false);
    t.e.tocarNitro(true);
    expect(va()).toBe(true);
    t.v.dispatchEvent(new Event('blur'));
    expect(va()).toBe(false);
    t.conMando();
    t.mando.buttons[7]!.value = 1;
    t.mando.buttons[0]!.pressed = true;
    expect(va()).toBe(true);
    expect(t.acciones).toEqual([]);
  });
  it('desconectado no oye nada', () => {
    const t = montar();
    t.e.soltar();
    t.tecla('keydown', 'KeyB');
    expect(t.acciones).toEqual([]);
  });
});

describe('guía del volante', () => {
  /** Alguien que solo pisa gas y freno, sin tocar el volante: cuántos metros avanza y cuánto tiempo va por el pasto o contra la baranda. */
  function vuelta(cuanto: number, hasta: number) {
    const c = de('v8-cruzado');
    const m = new Marcha(c);
    m.encender();
    for (let i = 0; i < 1500; i++) m.avanzar(0.001);
    const k = new CarroEnPista(m, pista, c);
    k.poner(60);
    const pies = new Piloto(k, c, 0.45);
    let afuera = 0;
    for (let t = 0; t < 200 && k.sM < hasta; t += 1 / 60) {
      pies.maneja();
      k.pideVolante = conGuia(0, guiaVolante(k), cuanto);
      k.avanzar(1 / 60);
      m.sacarSucesos();
      if (k.piso === 'pasto' || k.raspa) afuera += 1 / 60;
    }
    return { llega: k.sM, afuera };
  }
  it('«Mucha» da la vuelta entera sin que nadie toque el volante; «Nada» acaba contra la baranda', () => {
    const con = vuelta(GUIAS.mucha.cuanto, pista.largoM + 60);
    expect(con.llega).toBeGreaterThan(pista.largoM);
    expect(con.afuera).toBeLessThan(1);
    expect(vuelta(GUIAS.nada.cuanto, 1200).afuera).toBeGreaterThan(5);
  });
  it('quien maneja siempre gana: a fondo para un lado, la guía casi no estorba', () => {
    expect(conGuia(1, -1, GUIAS.poca.cuanto)).toBeGreaterThan(0.8);
    expect(conGuia(-1, 1, GUIAS.mucha.cuanto)).toBeLessThan(-0.7);
    expect(conGuia(0.3, 1, 0)).toBe(0.3);
  });
});

describe('ajustes de «Manejar»', () => {
  const almacen = (v: string | null = null) => {
    let x = v;
    return { getItem: () => x, setItem: (_: string, n: string) => void (x = n) };
  };
  it('lo que se guarda vuelve igual', () => {
    const a = almacen();
    const v = { ...AJUSTES_NORMALES, guia: 'nada', automatica: false, llantas: 0.4, calidad: 'baja' } as const;
    expect(guardarManejar(a, v)).toBe(true);
    expect(leerManejar(a)).toEqual(v);
  });
  it('sin almacén, con basura o con valores raros, queda lo normal', () => {
    expect(CLAVE_MANEJAR).toBe('blocky.motores.manejar');
    for (const s of [null, '{', '7', '[]', JSON.stringify({ guia: 'toda', llantas: 'x', calidad: 3, ayuda: null })]) expect(leerManejar(almacen(s))).toEqual(AJUSTES_NORMALES);
    expect(leerManejar(null)).toEqual(AJUSTES_NORMALES);
    expect(leerManejar(almacen('{"llantas":9}')).llantas).toBe(2);
  });
});

describe('relojes según el motor', () => {
  it('los de todos los motores llegan más allá de su corte y de su velocidad tope, con números que se leen', () => {
    for (const f of DE_FABRICA) {
      const c = normalizar(f.config);
      const r = calcular(c);
      const e = escalaDe(c, r);
      expect(e.rpmMax * 1000, f.id).toBeGreaterThan(c.rpmCorte);
      expect(e.kmhMax, f.id).toBeGreaterThan(topeMs(c, r) * 3.6);
      for (const n of [e.rpmMax / e.rpmPaso, e.velMax / e.velPaso]) {
        expect(Math.abs(n - Math.round(n)), f.id).toBeLessThan(1e-9);
        expect(n, f.id).toBeGreaterThanOrEqual(5);
        expect(n, f.id).toBeLessThanOrEqual(20);
      }
      expect(lucesDe(e, c.rpmCorte), f.id).toBe(9);
      expect(lucesDe(e, c.rpmCorte * 0.5), f.id).toBe(0);
    }
  });
  it('uno de carreras y uno de camión no llevan el mismo', () => {
    const e = (id: string) => escalaDe(de(id), calcular(de(id)));
    expect(e('v8-cruzado').rpmMax).toBe(8);
    expect(e('v8-chico').rpmMax).toBe(9);
    expect(e('v8-biturbo').bar).toBeGreaterThan(1);
    expect(e('v8-cruzado').bar).toBe(0);
  });
});

describe('la cabeza de quien maneja', () => {
  const quieto: Siente = { ejeG: 0, ladoG: 0, carga: 1, velMs: 30, cabeceo: 0, ladeo: 0, sM: 300, xM: 0, desvia: 0 };
  const tras = (e: Partial<Siente>, cuanto = 1) => {
    const c = new Cabeza(pista);
    for (let i = 0; i < 90; i++) c.avanzar(1 / 60, { ...quieto, ...e }, cuanto);
    return c;
  };
  it('se va para atrás al acelerar, para adelante al frenar y hacia afuera en la curva, unos centímetros', () => {
    expect(tras({ ejeG: 0.8 }).z).toBeLessThan(-0.01);
    expect(tras({ ejeG: -1 }).z).toBeGreaterThan(0.01);
    // Curva a la izquierda: la cabeza, a la derecha.
    expect(tras({ ladoG: 1 }).x).toBeLessThan(-0.01);
    for (const e of [{ ejeG: 9 }, { ladoG: -9 }, { carga: 5 }]) {
      const c = tras(e);
      expect(Math.hypot(c.x, c.y, c.z)).toBeLessThan(0.09);
    }
  });
  it('el hueco de un cambio da un tirón: la cabeza se va adelante y vuelve en menos de medio segundo', () => {
    const c = tras({ ejeG: 0.7 });
    const z: number[] = [];
    for (let i = 0; i < 30; i++) {
      c.avanzar(1 / 60, { ...quieto, ejeG: i < 7 ? 0.1 : 0.7 });
      z.push(c.z);
    }
    const va = Math.max(...z);
    expect(va - z[0]!).toBeGreaterThan(0.015);
    expect(z.indexOf(va)).toBeLessThan(12);
    expect(Math.abs(z[29]! - tras({ ejeG: 0.7 }).z)).toBeLessThan(0.008);
  });
  it('un toque de lado no la deja meciéndose: se pasa apenas de su sitio y se queda', () => {
    const c = tras({ velMs: 3 });
    const x: number[] = [];
    for (let i = 0; i < 120; i++) {
      c.avanzar(1 / 60, { ...quieto, velMs: 3, ladoG: 0.3 });
      x.push(-c.x);
    }
    expect(x[119]!).toBeGreaterThan(0.008);
    expect(Math.max(...x)).toBeLessThan(1.1 * x[119]!);
    expect(Math.min(...x.slice(20))).toBeGreaterThan(0.85 * x[119]!);
  });
  it('despacio mira hacia donde dobla el carro, aunque la pista siga derecha; rápido, hacia la pista; y nunca arranca de golpe', () => {
    const s = Array.from({ length: Math.floor(pista.largoM) }, (_, i) => i).reduce((a, b) => (Math.abs(pista.punto(b).curva) < Math.abs(pista.punto(a).curva) ? b : a));
    const doblando = { sM: s, desvia: 0.3, giraRadS: 0.4 };
    const lento = tras({ ...doblando, velMs: 3 });
    expect(lento.mira).toBeGreaterThan(0.08);
    expect(tras({ ...doblando, velMs: 25 }).mira).toBeLessThan(-0.05);
    const c = tras({ sM: s, velMs: 3 });
    const antes = c.mira;
    c.avanzar(1 / 60, { ...quieto, ...doblando, velMs: 3 });
    expect(Math.abs(c.mira - antes)).toBeLessThan(0.003);
  });
  it('el que brinca es el carro: los ojos no sueltan la pista', () => {
    // Un brinco de la carrocería, ocho veces por segundo. Lo que ve del mundo es lo que se mece el carro menos lo que deshacen los ojos.
    const c = tras({ velMs: 60 });
    // Hacia dónde mira sin brincos: lo que sube o baja la pista más adelante no es un brinco.
    const mira = c.baja;
    let [mundo, cabina, antes] = [0, 0, 0];
    for (let i = 0; i < 240; i++) {
      const e = { cabeceo: 0.006 * Math.sin(i * 0.84), ladeo: 0.004 * Math.cos(i * 0.84) };
      c.avanzar(1 / 60, { ...quieto, velMs: 60, ...e });
      mundo += (e.cabeceo - (c.baja - mira)) ** 2 + (e.ladeo - c.ladea) ** 2;
      cabina += (c.baja - mira + c.tiembla.baja) ** 2 + (c.ladea + c.tiembla.ladea) ** 2;
      antes += e.cabeceo ** 2 + e.ladeo ** 2;
    }
    expect(Math.sqrt(mundo / antes)).toBeLessThan(0.15);
    expect(Math.sqrt(cabina / antes)).toBeGreaterThan(0.9);
    // Con la cabeza quieta no tiembla nada.
    expect(Object.values(tras({ velMs: 60 }, 0).tiembla).every((x) => Math.abs(x) < 1e-9)).toBe(true);
  });
  it('tiembla más cuanto más corre, y más en pavimento gastado', () => {
    const tiembla = (e: Partial<Siente>) => {
      const c = tras(e);
      let suma = 0;
      for (let i = 0; i < 240; i++) {
        c.avanzar(1 / 60, { ...quieto, ...e });
        suma += c.tiembla.baja ** 2;
      }
      return Math.sqrt(suma / 240);
    };
    const [lento, medio, rapido] = [14, 42, 75].map((velMs) => tiembla({ velMs }));
    expect(medio).toBeGreaterThan(1.5 * lento!);
    expect(rapido).toBeGreaterThan(1.5 * medio!);
    expect(tiembla({ velMs: 42, gastado: 3 })).toBeGreaterThan(1.2 * medio!);
  });
  it('quieta para quien se marea, y busca la salida de la curva', () => {
    const c = tras({ ejeG: 1, ladoG: 1, carga: 1.5 }, 0);
    expect(Math.hypot(c.x, c.y, c.z)).toBeLessThan(1e-9);
    const s = Array.from({ length: Math.floor(pista.largoM) }, (_, i) => i).reduce((a, b) => (pista.punto(b).curva > pista.punto(a).curva ? b : a));
    expect(tras({ sM: s - 12, velMs: 20 }).mira).toBeGreaterThan(0.1);
  });
});

describe('el terreno', () => {
  const t = new Terreno(pista);
  it('nunca tapa el asfalto: junto a la pista queda por debajo', () => {
    for (let s = 0; s < pista.largoM; s += 9)
      for (const l of [-ANCHO_M / 2, 0, ANCHO_M / 2]) {
        const [x, y, z] = t.orilla(s, l);
        expect(t.en(t.malla, x, z), `${s} m, a ${l} m del eje`).toBeLessThan(y);
      }
  });
  it('bajo el puente hay un hueco hondo, y todo sale con número', () => {
    const q = pista.punto(1682);
    expect(q.y - t.en(t.alto, q.x, q.z)).toBeGreaterThan(8);
    expect(t.alto.every(Number.isFinite) && t.malla.every(Number.isFinite)).toBe(true);
  });
});

describe('desde dónde se oye', () => {
  it('con las ventanas arriba se oye encerrado; junto al motor, el motor', () => {
    expect(seOyeDesde('abajo', 'completa', 'adentro').camara).toBe('atras');
    expect(seOyeDesde('arriba', 'completa', 'adentro').camara).toBe('cabina');
    // Sin carrocería no hay vidrios que tapen nada.
    expect(seOyeDesde('arriba', 'desnuda', 'adentro').camara).toBe('atras');
    for (const [modo, lado] of [['motor', 'adentro'], ['completa', 'cofre']] as const) expect(seOyeDesde('arriba', modo, lado).camara).toBe('motor');
  });
});
