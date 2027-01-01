// «Manejar» (F21), modo «Manual»: el ratón es el volante, su rueda la palanca, y la W pisa de a poco. Cada cifra sale de la entrada de verdad contra la física de verdad.
import { describe, expect, it } from 'vitest';
import { EntradaManejar, TECLAS_MANEJAR, type AccionManejar } from '../../../src/entrada/manejar';
import { RatonManejar, hayRaton, type Toma } from '../../../src/entrada/manejar-raton';
import { AJUSTES_NORMALES, leerManejar } from '../../../src/taller-motores/manejar/ajustes';
import { CarroEnPista } from '../../../src/taller-motores/manejar/carro';
import { GUIAS, conGuia, guiaVolante } from '../../../src/taller-motores/manejar/guia';
import { acomodar, siente } from '../../../src/taller-motores/manejar/modos';
import { Pista } from '../../../src/taller-motores/manejar/pista';
import { Marcha } from '../../../src/taller-motores/marcha';
import { DE_FABRICA, normalizar } from '../../../src/taller-motores/modelo';

const DT = 1 / 120;
function montar(modo: 'manual' | 'piloto' | 'directo' = 'manual') {
  const v = Object.assign(new EventTarget(), { document: new EventTarget() });
  const acciones: AccionManejar[] = [];
  const e = new EntradaManejar((a) => acciones.push(a), () => {}, 'teclas', () => []);
  e.modo = modo;
  e.conectar(v as unknown as Window);
  const tecla = (tipo: 'keydown' | 'keyup', code: string) => v.dispatchEvent(Object.assign(new Event(tipo), { code }));
  const pasa = (s: number) => {
    for (let t = 0; t < s - DT / 2; t += DT) e.leer(DT);
  };
  return { e, v, tecla, pasa, acciones };
}

describe('el volante con el ratón', () => {
  it('se queda donde se deja, cerca del centro es más fino, y a la derecha gira a la derecha', () => {
    const { e, pasa } = montar();
    e.girar(-450);
    pasa(0.1);
    const medio = e.volante;
    expect(medio).toBeGreaterThan(0.2);
    expect(medio).toBeLessThan(0.45);
    pasa(3);
    expect(e.volante).toBe(medio);
    e.girar(450);
    pasa(DT);
    expect(e.volante).toBeCloseTo(0, 5);
    e.girar(5000);
    pasa(DT);
    expect(e.volante).toBe(-1);
  });
  it('«Cuánto gira el ratón» lo hace más rápido', () => {
    const { e, pasa } = montar();
    e.raton = 2;
    e.girar(-450);
    pasa(DT);
    expect(e.volante).toBe(1);
  });
  it('la A y la D también giran y regresan solas; el ratón sigue desde donde quedaron, sin brinco', () => {
    const { e, tecla, pasa } = montar();
    e.girar(-300);
    pasa(0.1);
    tecla('keydown', 'KeyD');
    pasa(1.5);
    expect(e.volante).toBe(-1);
    // Con la tecla puesta, rozar el ratón no cuenta.
    e.girar(-200);
    pasa(DT);
    expect(e.volante).toBe(-1);
    tecla('keyup', 'KeyD');
    pasa(0.1);
    const va = e.volante;
    expect(va).toBeGreaterThan(-1);
    e.girar(0);
    pasa(DT);
    expect(e.volante).toBeCloseTo(va, 5);
    tecla('keydown', 'KeyA');
    pasa(0.2);
    tecla('keyup', 'KeyA');
    pasa(1);
    expect(e.volante).toBe(0);
  });
  it('sin poder tomarlo, cuenta dónde está sobre la pista', () => {
    const { e, pasa } = montar();
    e.apuntar(0.8);
    pasa(DT);
    expect(e.volante).toBe(1);
    e.apuntar(0);
    pasa(DT);
    expect(e.volante).toBe(0);
  });
  it('en los otros modos el ratón no gira nada', () => {
    const { e, pasa } = montar('piloto');
    e.girar(-900);
    pasa(0.5);
    expect(e.volante).toBe(0);
  });
});

describe('la fuerza con las teclas', () => {
  it('la W llega a fondo en 0,8 s y vuelve en 0,5; con toques se sostiene a medias', () => {
    const { e, tecla, pasa } = montar();
    tecla('keydown', 'KeyW');
    pasa(0.4);
    expect(e.gas).toBeCloseTo(0.5, 1);
    pasa(0.42);
    expect(e.gas).toBe(1);
    tecla('keyup', 'KeyW');
    pasa(0.25);
    expect(e.gas).toBeCloseTo(0.5, 1);
    let [menos, mas] = [1, 0];
    for (let i = 0; i < 12; i++) {
      tecla('keydown', 'KeyW');
      pasa(0.16);
      if (i > 2) mas = Math.max(mas, e.gas);
      tecla('keyup', 'KeyW');
      pasa(0.1);
      if (i > 2) menos = Math.min(menos, e.gas);
    }
    expect(menos).toBeGreaterThan(0.25);
    expect(mas).toBeLessThan(0.8);
  });
  it('Mayús lo lleva a fondo de una vez, y solo en «Manual»', () => {
    expect([TECLAS_MANEJAR.ShiftLeft, TECLAS_MANEJAR.ShiftRight]).toEqual(['fondo', 'fondo']);
    const m = montar();
    m.tecla('keydown', 'ShiftLeft');
    m.pasa(0.2);
    expect(m.e.gas).toBe(1);
    const p = montar('piloto');
    p.tecla('keydown', 'ShiftLeft');
    p.pasa(0.5);
    expect(p.e.gas).toBe(0);
  });
  it('al perder el foco, fuerza y volante vuelven a 0', () => {
    const { e, v, tecla, pasa } = montar();
    tecla('keydown', 'KeyW');
    e.girar(-400);
    pasa(0.5);
    v.dispatchEvent(new Event('blur'));
    pasa(DT);
    expect([e.gas, e.volante, e.freno, e.mano]).toEqual([0, 0, 0, 0]);
  });
});

/** Una página de mentira que presta el ratón, o no: `niega`, los errores que va dando. */
function pagina(niega: string[] = []) {
  const { e, pasa, acciones } = montar();
  const d = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, exitPointerLock: () => presta(null) });
  const presta = (a: unknown) => {
    d.pointerLockElement = a;
    d.dispatchEvent(new Event('pointerlockchange'));
  };
  const pedidos: unknown[] = [];
  const el = Object.assign(new EventTarget(), {
    ownerDocument: d,
    getBoundingClientRect: () => ({ left: 0, width: 1000 }),
    requestPointerLock: async (o?: unknown) => {
      pedidos.push(o);
      const no = niega.shift();
      if (no) throw Object.assign(new Error(no), { name: no });
      presta(el);
    },
  });
  const tomas: Toma[] = [];
  const r = new RatonManejar(el as unknown as HTMLElement, e, (t) => tomas.push(t));
  const manda = (tipo: string, mas: object) => el.dispatchEvent(Object.assign(new Event(tipo, { cancelable: true }), mas));
  const rueda = (deltaY: number, t: number) => {
    const ev = new Event('wheel', { cancelable: true });
    Object.defineProperty(ev, 'timeStamp', { value: t });
    el.dispatchEvent(Object.assign(ev, { deltaY, deltaMode: 0 }));
  };
  return { e, r, pasa, acciones, pedidos, presta, tomas, manda, rueda };
}

describe('tomar el ratón', () => {
  it('pide el movimiento sin acelerar; si el aparato no sabe, como venga', async () => {
    const p = pagina(['NotSupportedError']);
    p.r.usar(true);
    await p.r.pedir();
    expect(p.pedidos).toEqual([{ unadjustedMovement: true }, undefined]);
    expect(p.r.toma).toBe('tomado');
    p.manda('mousemove', { movementX: -200 });
    // Un brinco imposible no es la mano.
    p.manda('mousemove', { movementX: 4000 });
    p.pasa(DT);
    expect(p.e.volante).toBeGreaterThan(0.05);
  });
  it('al soltarse con Esc, todo a 0; y si lo niega por ir muy seguido, sigue esperando el clic', async () => {
    const niega: string[] = [];
    const p = pagina(niega);
    p.r.usar(true);
    await p.r.pedir();
    p.manda('mousemove', { movementX: -300 });
    p.pasa(DT);
    p.presta(null);
    p.pasa(DT);
    expect([p.e.volante, p.r.toma]).toEqual([0, 'no']);
    p.manda('mousemove', { movementX: -300 });
    p.pasa(DT);
    expect(p.e.volante).toBe(0);
    // El navegador pide un segundo antes de prestarlo otra vez: no es que nunca deje.
    niega.push('SecurityError');
    await p.r.pedir();
    expect(p.r.toma).toBe('no');
    await p.r.pedir();
    expect(p.r.toma).toBe('tomado');
  });
  it('donde el navegador no deja, sigue el sitio del ratón; al salirse de la pista, al centro', async () => {
    const p = pagina(['SecurityError']);
    p.r.usar(true);
    await p.r.pedir();
    expect(p.tomas).toEqual(['no', 'suelto']);
    p.manda('mousemove', { clientX: 900 });
    p.pasa(DT);
    expect(p.e.volante).toBe(-1);
    p.manda('mouseleave', {});
    p.pasa(DT);
    expect(p.e.volante).toBe(0);
  });
  it('abrir los ajustes lo devuelve, y fuera de «Manual» no se pide', async () => {
    const p = pagina();
    await p.r.pedir();
    expect(p.pedidos).toEqual([]);
    p.r.usar(true);
    await p.r.pedir();
    p.r.usar(false);
    expect(p.r.toma).toBe('no');
    p.manda('mousemove', { movementX: -300 });
    p.pasa(DT);
    expect(p.e.volante).toBe(0);
  });
  it('la rueda cambia de marcha: una por muesca, y un resbalón largo no mete tres', async () => {
    const p = pagina();
    p.r.usar(true);
    await p.r.pedir();
    p.rueda(-100, 1000);
    p.rueda(-100, 1200);
    p.rueda(100, 1500);
    expect(p.acciones).toEqual(['subir', 'subir', 'bajar']);
    for (let t = 0; t < 300; t += 16) p.rueda(-30, 3000 + t);
    expect(p.acciones.length).toBe(4);
  });
  it('sin ratón que tomar, como en un iPad, no se ofrece', () => {
    const v = (toma: boolean, fino: boolean) => ({ document: { documentElement: toma ? { requestPointerLock() {} } : {} }, matchMedia: () => ({ matches: fino }) }) as unknown as Window;
    expect([hayRaton(v(true, true)), hayRaton(v(false, true)), hayRaton(v(true, false))]).toEqual([true, false, false]);
  });
  it('lo que gira el ratón se guarda, entre 25 y 300 %', () => {
    const lee = (v: unknown) => leerManejar({ getItem: () => JSON.stringify(v), setItem() {} });
    expect(AJUSTES_NORMALES.raton).toBe(1);
    expect(lee({ manejo: 'manual', raton: 1.5 })).toMatchObject({ manejo: 'manual', raton: 1.5 });
    expect([lee({ raton: 9 }).raton, lee({ raton: 0 }).raton, lee({ raton: 'x' }).raton]).toEqual([3, 0.25, 1]);
  });
});

it('una persona simulada da la vuelta entera con el ratón y toques de W, con la ayuda «Poca», sin salirse', () => {
  const pista = new Pista();
  const c = normalizar(DE_FABRICA.find((f) => f.id === 'v8-cruzado')!.config);
  const m = new Marcha(c);
  m.encender();
  for (let i = 0; i < 2500; i++) m.avanzar(0.001);
  const k = new CarroEnPista(m, pista, c);
  k.poner(60);
  m.automatica = true;
  m.pedirMarcha(1);
  const { e, tecla } = montar();
  const limita = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  const pone = (code: string, si: boolean, antes: Set<string>) => {
    if (si === antes.has(code)) return;
    tecla(si ? 'keydown' : 'keyup', code);
    if (si) antes.add(code);
    else antes.delete(code);
  };
  const puestas = new Set<string>();
  const ve: number[] = [];
  let [x, fuera, s, antes, t] = [0, 0, 0, k.sM, 0];
  for (; t < 220 && s < pista.largoM; t += DT) {
    // Ve la curva con 0,2 s de retraso y lleva la mano hacia ahí, a lo más a 3500 puntos por segundo.
    ve.push(guiaVolante(k));
    const q = ve[Math.max(0, ve.length - 25)]!;
    const d = limita((-Math.sign(q) * Math.abs(q) ** (1 / 1.45) * 900 - x) * (DT / 0.06), -3500 * DT, 3500 * DT);
    x += d;
    e.girar(d);
    let tope = 90;
    for (let a = 0; a <= 160; a += 8) {
      const curva = Math.abs(pista.punto(k.sM + a).curva);
      if (curva > 1e-4) tope = Math.min(tope, Math.sqrt((0.65 * 9.81) / curva + 14 * a));
    }
    const quiere = limita((tope - m.velMs) / 3, 0, 1);
    pone('KeyW', quiere > 0 && (quiere >= 1 || e.gas < quiere - (puestas.has('KeyW') ? 0 : 0.15)), puestas);
    pone('KeyS', m.velMs > tope + 1 && m.velMs <= tope + 5, puestas);
    pone('Space', m.velMs > tope + 5, puestas);
    e.leer(DT, siente(k));
    acomodar(k, e);
    [k.gas, k.freno] = [e.gas, e.freno];
    k.pideVolante = conGuia(e.volante, guiaVolante(k), GUIAS.poca.cuanto);
    k.avanzar(DT);
    m.sacarSucesos();
    const ds = (k.sM - antes + pista.largoM) % pista.largoM;
    if (ds < 50) s += ds;
    antes = k.sM;
    if (k.piso === 'pasto' || k.raspa) fuera += DT;
  }
  expect(s).toBeGreaterThanOrEqual(pista.largoM);
  expect(fuera).toBe(0);
  expect(t).toBeLessThan(160);
});
