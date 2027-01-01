// «Manejar» (F21) con un mando: los nombres de sus botones, la palanca que pide lo mismo a cualquier velocidad, el freno de mano, y una vuelta entera con un pulgar que no es perfecto.
import { describe, expect, it } from 'vitest';
import { EntradaManejar, type AccionManejar, type Medio, type ModoManejo } from '../../../src/entrada/manejar';
import { PALANCA, gatillo, mandoDe, marcasDe, nombreBoton, palanca } from '../../../src/entrada/manejar-mando';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { GUIAS, conGuia, guiaVolante } from '../../../src/taller-motores/manejar/guia';
import { acomodar, siente } from '../../../src/taller-motores/manejar/modos';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { Vibra, type LoQuePasa } from '../../../src/taller-motores/manejar/vibra';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';

const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function montar(modo: ModoManejo = 'piloto', medio: Medio = 'teclas') {
  const pad = { connected: true, mapping: 'standard', id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const acciones: AccionManejar[] = [];
  const medios: Medio[] = [];
  const e = new EntradaManejar((a) => acciones.push(a), (m) => medios.push(m), medio, () => [pad as unknown as Gamepad]);
  e.modo = modo;
  return { pad, e, acciones, medios };
}

describe('el mando', () => {
  it('se reconoce por lo que escribe cada navegador, y sus botones se llaman como vienen marcados', () => {
    expect(['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', '054c-0ce6-Wireless Controller', 'DualSense Wireless Controller Extended Gamepad'].map(marcasDe)).toEqual(Array(3).fill('figuras-nuevo'));
    expect(['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', '054c-05c4-Wireless Controller', 'DUALSHOCK 4 Wireless Controller Extended Gamepad'].map(marcasDe)).toEqual(Array(3).fill('figuras'));
    expect(marcasDe('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('letras');
    expect([nombreBoton('054c-0ce6-x', 'mano'), nombreBoton('054c-0ce6-x', 'volver'), nombreBoton('054c-09cc-x', 'volver'), nombreBoton('otro', 'mano')]).toEqual(['□', 'Crear', 'SHARE', 'X']);
  });
  it('uno que el navegador no entiende no maneja: sus botones vendrían revueltos', () => {
    const { pad } = montar();
    expect(mandoDe([null, pad as unknown as Gamepad])).toBe(pad);
    expect(mandoDe([{ ...pad, mapping: '' } as unknown as Gamepad])).toBeNull();
  });

  it('una palanca floja no cuenta ni le quita el carro al teclado, y a fondo es a fondo aunque esté gastada', () => {
    for (const modo of ['piloto', 'directo', 'manual'] as const) {
      expect(palanca(0.035, modo, 200)).toBe(0);
      expect(palanca(0.97, modo, 200)).toBe(-1);
      expect(palanca(-1, modo, 0)).toBe(1);
    }
    for (const que of ['gas', 'freno'] as const) expect([0.02, 0.98, 1].map((v) => gatillo(v, que))).toEqual([0, 1, 1]);
    const t = montar();
    t.pad.axes[0] = 0.12;
    t.e.leer(1 / 60);
    expect([t.e.medio, t.e.volante]).toEqual(['teclas', 0]);
  });

  it('en «Piloto» la curva jala lo que se empuja la palanca, casi igual a 60 que a 200 km/h; en «Directo», a 200, un cuarto ya es más de la mitad', () => {
    class Patio extends Pista {
      override readonly anchoM = 1e9;
      override punto(s: number): ReturnType<Pista['punto']> {
        return Object.assign(super.punto(s), { curva: 0, cuesta: 0, valle: 0, peralte: 0, rumbo: 0 });
      }
      override paredM = () => Infinity;
    }
    const patio = new Patio();
    const c = normalizar(DE_FABRICA.find((f) => f.id === 'v8-cruzado')!.config);
    /** Los g que jala con la palanca sostenida ahí, a velocidad pareja. */
    const jala = (modo: ModoManejo, x: number, kmh: number) => {
      const m = new Marcha(c);
      m.encender();
      for (let i = 0; i < 1500; i++) m.avanzar(0.001);
      const k = new CarroEnPista(m, patio, c);
      k.poner(200, 0, kmh / 3.6);
      m.automatica = false;
      let g = 1;
      while (g < c.marchas.length && m.rpmRueda(g) > 4500) g++;
      m.pedirMarcha(g);
      acomodar(k, { modo, medio: 'mando', mano: 0, volante: 0 });
      let suma = 0;
      for (let i = 0; i < 264; i++) {
        k.pideVolante = palanca(-(PALANCA.holgura + (PALANCA.tope - PALANCA.holgura) * x), modo, kmh);
        k.gas = limita((kmh / 3.6 - m.velMs) * 0.5 + 0.15, 0, 1);
        k.avanzar(1 / 120);
        if (i >= 144) suma += k.ladoG / 120;
      }
      return suma;
    };
    for (const kmh of [60, 200]) {
      const [cuarto, medio, mucho] = [0.25, 0.5, 0.75].map((x) => jala('piloto', x, kmh));
      expect(cuarto, `a ${kmh}`).toBeGreaterThan(0.08);
      expect(cuarto, `a ${kmh}`).toBeLessThan(0.2);
      expect(medio, `a ${kmh}`).toBeGreaterThan(0.3);
      expect(medio, `a ${kmh}`).toBeLessThan(0.62);
      expect(mucho, `a ${kmh}`).toBeGreaterThan(0.7);
    }
    expect(jala('directo', 0.25, 200)).toBeGreaterThan(0.65);
  });

  it('a medio gatillo el carro pide menos de la mitad, y la sensibilidad cambia el medio camino pero nunca el fondo', () => {
    expect([gatillo(0.5, 'gas'), gatillo(0.5, 'freno')].map((v) => +v.toFixed(2))).toEqual([0.29, 0.35]);
    for (const que of ['gas', 'freno'] as const) {
      const l = [0.25, 0.5, 1, 1.5, 2].map((q) => gatillo(0.5, que, q));
      expect([...l].sort((a, b) => a - b)).toEqual(l);
      expect(l[0]).toBeLessThan(0.05);
      expect(l[4]).toBeGreaterThan(0.5);
      expect([0.25, 2].map((q) => gatillo(1, que, q))).toEqual([1, 1]);
    }
    const t = montar();
    t.pad.axes[0] = -0.5;
    t.pad.buttons[7]!.value = 0.5;
    const con = (q: number) => {
      t.e.sensible = { palanca: q, gas: q, freno: 1 };
      for (let i = 0; i < 90; i++) t.e.leer(1 / 60);
      return [t.e.volante, t.e.gas] as const;
    };
    const [poco, normal, mucho] = [con(0.5), con(1), con(2)];
    for (const i of [0, 1] as const) expect(poco[i] < 0.5 * normal[i] && normal[i] < 0.7 * mucho[i], `${i}`).toBe(true);
    expect(t.e.crudo).toEqual({ palanca: -0.5, gas: 0.5, freno: 0 });
  });

  it('la palanca llega en menos de una décima y media, sin el pulso del pulgar', () => {
    const t = montar();
    t.pad.axes[0] = -1;
    for (let i = 0; i < 9; i++) t.e.leer(1 / 60);
    expect(t.medios).toEqual(['mando']);
    expect(t.e.volante).toBeGreaterThan(0.9);
    const d = montar('directo');
    d.pad.axes[0] = -1;
    d.e.leer(1 / 60);
    expect(d.e.volante).toBe(1);
  });

  it('el freno de mano va en su botón mientras se mantiene, y frena a fondo; al soltarlo manda el gatillo', () => {
    const t = montar();
    t.pad.buttons[2]!.pressed = true;
    for (let i = 0; i < 8; i++) t.e.leer(1 / 60);
    expect([t.e.medio, t.e.mano, t.e.freno]).toEqual(['mando', 1, 1]);
    t.pad.buttons[2]!.pressed = false;
    t.pad.buttons[6]!.value = 0.5;
    t.e.leer(1 / 60);
    expect(t.e.mano).toBe(0);
    expect(t.e.freno).toBeCloseTo(gatillo(0.5, 'freno'), 5);
  });

  it('cada botón hace lo suyo una vez por apretón, y al desconectarse el carro vuelve a lo de antes, todo suelto', () => {
    const t = montar('piloto', 'dedos');
    const de = { 4: 'bajar', 5: 'subir', 3: 'vista', 1: 'carroceria', 8: 'volver', 9: 'ajustes', 12: 'ayuda', 13: 'manejo' } as const;
    for (const i of Object.keys(de)) {
      t.pad.buttons[Number(i)]!.pressed = true;
      t.e.leer(1 / 60);
      t.e.leer(1 / 60);
      t.pad.buttons[Number(i)]!.pressed = false;
      t.e.leer(1 / 60);
    }
    expect([...t.acciones].sort()).toEqual(Object.values(de).sort());
    expect(t.e.boton('mano')).toBe('□');
    t.pad.buttons[7]!.value = 1;
    t.e.leer(1 / 60);
    expect(t.e.gas).toBe(1);
    t.pad.connected = false;
    for (let i = 0; i < 60; i++) t.e.leer(1 / 60);
    expect([t.e.medio, t.e.gas, t.medios]).toEqual(['dedos', 0, ['mando', 'dedos']]);
  });

  it('una persona simulada da la vuelta con la palanca, con la ayuda «Poca», sin salirse de la pista', { timeout: 60000 }, () => {
    const pista = new Pista();
    const c = normalizar(DE_FABRICA.find((f) => f.id === 'v8-cruzado')!.config);
    const m = new Marcha(c);
    m.encender();
    for (let i = 0; i < 2500; i++) m.avanzar(0.001);
    const k = new CarroEnPista(m, pista, c);
    k.poner(60);
    m.automatica = true;
    m.pedirMarcha(1);
    const { pad, e } = montar('piloto', 'mando');
    const DT = 1 / 120;
    const ve: number[] = [];
    let [semilla, pulso, dedo, t, van, antes, fuera] = [7, 1, 0, 0, 0, k.sM, 0];
    for (let n = 0; van < pista.largoM && t < 300; n++, t += DT) {
      // Ve la curva dos décimas tarde, apunta con 12 % de error y el pulgar le tiembla 3 % del recorrido.
      ve.push(guiaVolante(k));
      const quiere = ve[Math.max(0, ve.length - 25)]!;
      if (n % 30 === 0) pulso = 1 + 0.12 * (((semilla = (semilla * 16807) % 2147483647) / 2147483647 - 0.5) * 2);
      let [bajo, alto] = [0, 1];
      for (let i = 0; i < 12; i++) {
        const x = (bajo + alto) / 2;
        if (-palanca(x, 'piloto', m.velMs * 3.6) < Math.abs(quiere)) bajo = x;
        else alto = x;
      }
      const meta = Math.abs(quiere) < 0.01 ? 0 : -Math.sign(quiere) * alto * pulso;
      dedo += limita((meta - dedo) * (DT / 0.05), -10 * DT, 10 * DT);
      pad.axes[0] = limita(dedo + 0.03 * (0.6 * Math.sin(14.5 * t) + 0.4 * Math.sin(32 * t + 1)), -1, 1);
      let tope = 90;
      for (let d = 0; d <= 160; d += 8) {
        const q = Math.abs(pista.punto(k.sM + d).curva);
        if (q > 1e-4) tope = Math.min(tope, Math.sqrt((0.8 * 9.81) / q + 14 * d));
      }
      pad.buttons[7]!.value = limita((tope - m.velMs) / 3, 0, 1);
      pad.buttons[6]!.value = limita((m.velMs - tope - 0.5) / 4, 0, 1);
      e.leer(DT, siente(k));
      acomodar(k, e);
      k.gas = e.gas;
      k.freno = e.freno;
      k.pideVolante = conGuia(e.volante, guiaVolante(k), GUIAS.poca.cuanto);
      k.avanzar(DT);
      m.sacarSucesos();
      const ds = (((k.sM - antes) % pista.largoM) + pista.largoM) % pista.largoM;
      if (ds < 50) van += ds;
      antes = k.sM;
      if (k.piso === 'pasto' || k.raspa) fuera += DT;
    }
    expect(fuera).toBe(0);
    expect(t).toBeLessThan(140);
  });
});

describe('la vibración', () => {
  const liso: LoQuePasa = { resbala: 0.3, arrastraMs: 0, pesa: 0, flojo: 0, abs: false, golpe: 0, patada: 0, piso: 'asfalto', baranda: false, kmh: 120 };
  /** Las órdenes de tantos segundos así. */
  const van = (v: Vibra, s: number, e: Partial<LoQuePasa>) => Array.from({ length: Math.round(s * 60) }, () => v.avanzar(1 / 60, { ...liso, ...e })).filter((q) => q !== null);

  it('rodando tranquilo no tiembla, y al dejar de temblar lo dice una sola vez', () => {
    const v = new Vibra();
    expect(van(v, 1, {})).toEqual([]);
    expect(van(v, 0.5, { piso: 'piano' }).length).toBeGreaterThan(3);
    expect(van(v, 1, {}).filter((q) => !q.fuerte && !q.suave)).toHaveLength(1);
  });
  it('el motor suave avisa antes de que la llanta se suelte y crece cuando ya se fue; el fuerte se queda quieto', () => {
    const suave = (e: Partial<LoQuePasa>) => van(new Vibra(), 0.5, e).at(-1)?.suave ?? 0;
    const [avisa, limite, suelta] = [suave({ resbala: 0.92 }), suave({ resbala: 1.05 }), suave({ resbala: 2, arrastraMs: 9 })];
    expect(avisa).toBeGreaterThan(0.1);
    expect(limite).toBeGreaterThan(avisa);
    expect(suelta).toBeGreaterThan(limite + 0.3);
    expect(van(new Vibra(), 0.5, { resbala: 2, arrastraMs: 9 }).every((q) => q.fuerte === 0)).toBe(true);
  });
  it('un golpe o un cambio llegan en el mismo cuadro, y se apagan en un par de décimas', () => {
    for (const e of [{ golpe: 0.8 }, { patada: 1 }]) {
      const v = new Vibra();
      van(v, 0.05, { piso: 'piano' });
      expect(v.avanzar(1 / 60, { ...liso, ...e })!.fuerte).toBeGreaterThan(0.55);
      expect(van(v, 0.4, {}).at(-1)).toMatchObject({ fuerte: 0, suave: 0 });
    }
  });
  it('el antibloqueo pulsa once veces por segundo', () => {
    const l = van(new Vibra(), 1, { abs: true }).map((q) => q.fuerte > 0.3);
    const sube = l.filter((x, i) => x && !l[i - 1]).length;
    expect(sube).toBeGreaterThanOrEqual(9);
    expect(sube).toBeLessThanOrEqual(12);
  });

  it('le habla al mando solo si sabe y se está usando, y dice si aquí no se puede', () => {
    const t = montar();
    expect(t.e.tiembla).toBe(false);
    const ordenes: unknown[] = [];
    Object.assign(t.pad, { vibrationActuator: { playEffect: (...o: unknown[]) => (ordenes.push(o), Promise.reject(new Error('se fue'))) } });
    t.e.temblar(1, 1, 50);
    expect(ordenes).toEqual([]);
    t.pad.buttons[7]!.value = 1;
    t.e.leer(1 / 60);
    t.e.temblar(2, 0.4, 50);
    expect(t.e.tiembla).toBe(true);
    expect(ordenes).toEqual([['dual-rumble', { duration: 50, strongMagnitude: 1, weakMagnitude: 0.4 }]]);
    t.pad.connected = false;
    expect(t.e.tiembla).toBeNull();
  });
  it('se apaga en los ajustes y se queda apagada', () => {
    expect(AJUSTES_NORMALES.vibra).toBe(true);
    expect(leerManejar({ getItem: () => JSON.stringify({ vibra: false }), setItem() {} }).vibra).toBe(false);
    expect(leerManejar({ getItem: () => '{}', setItem() {} }).vibra).toBe(true);
  });
});
