// F2 · cohete: cabeceo y guiñada (control), y qué pasa sin aletas ni control.
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { controlesPorDefecto, generarOrdenes, mandoDeVuelo, puedeManejarse } from '../../../src/manejo/ordenes';
import { Banco, cohete, def, iniciarRapier, nariz, pilotoVertical } from './ayudas';

const acciones = () => accionesVacias({ modo: 'manejo', vehiculo: 'cohete' });

describe('control del cohete: cabeceo y guiñada', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('cabeceo +1 inclina la nariz hacia +Z (adelante), y −1 hacia −Z', () => {
    for (const [signo, lado] of [[1, 1], [-1, -1]] as const) {
      const b = new Banco(cohete());
      b.correr(60 * 2, { empuje: 1, cabeceo: signo });
      const n = nariz(b.chasis);
      expect(Math.sign(n.z), `cabeceo ${signo}`).toBe(lado);
      expect(b.ultimo.telemetria.inclinacionGrados).toBeGreaterThan(20);
      expect(Math.abs(n.x)).toBeLessThan(Math.abs(n.z));
      b.liberar();
    }
  });

  it('guiñada +1 inclina la nariz hacia la derecha (−X) y −1 hacia la izquierda (+X), como girar en el carro', () => {
    for (const [signo, lado] of [[1, -1], [-1, 1]] as const) {
      const b = new Banco(cohete());
      b.correr(60 * 2, { empuje: 1, guinada: signo });
      const n = nariz(b.chasis);
      expect(Math.sign(n.x), `guiñada ${signo}`).toBe(lado);
      expect(b.ultimo.telemetria.inclinacionGrados).toBeGreaterThan(20);
      expect(Math.abs(n.z)).toBeLessThan(Math.abs(n.x));
      b.liberar();
    }
  });

  it('el mando pide una velocidad de giro: a tope gira unos 29 °/s, y al soltarlo el giro se frena y la nariz se queda donde está', () => {
    const b = new Banco(cohete());
    b.correr(60, { empuje: 1, cabeceo: 1 });
    const enGiro = b.chasis.velocidadAngular[0]!;
    expect(enGiro).toBeGreaterThan(0.35);
    expect(enGiro).toBeLessThan(0.65); // ≈ 0,5 rad/s
    b.correr(60, { empuje: 1 }); // suelta el mando
    expect(Math.abs(b.chasis.velocidadAngular[0]!)).toBeLessThan(0.05);
    const incl1 = b.ultimo.telemetria.inclinacionGrados;
    b.correr(60, { empuje: 1 });
    expect(Math.abs(b.ultimo.telemetria.inclinacionGrados - incl1)).toBeLessThan(5); // quedó inclinada, sin seguir girando
    b.liberar();
  });

  it('con el cabeceo asignado, sin tocar nada, el cohete sube casi derecho: el control frena el giro que le mete la desalineación del empuje', () => {
    const con = new Banco(cohete());
    const sin = new Banco(cohete({ controles: ['empujar'] }));
    con.correr(60 * 10, { empuje: 1 });
    sin.correr(60 * 10, { empuje: 1 });
    console.log(`inclinación a los 10 s sin tocar nada: con control ${con.ultimo.telemetria.inclinacionGrados.toFixed(1)}°, sin control ${sin.ultimo.telemetria.inclinacionGrados.toFixed(1)}°`);
    expect(con.ultimo.telemetria.inclinacionGrados).toBeLessThan(8);
    expect(sin.ultimo.telemetria.inclinacionGrados).toBeGreaterThan(con.ultimo.telemetria.inclinacionGrados * 2);
    con.liberar();
    sin.liberar();
  });

  it('el control mueve el empuje, no la energía: sin empuje el cabeceo no hace nada', () => {
    const b = new Banco(cohete());
    b.correr(60 * 3, { empuje: 0, cabeceo: 1 });
    expect(b.ultimo.telemetria.inclinacionGrados).toBeLessThan(1);
    b.liberar();
  });

  it('un piloto atento mantiene el cohete derecho con cabeceo y guiñada: inclinación casi 0 durante un minuto de vuelo', () => {
    const b = new Banco(cohete());
    let tope = 0;
    const piloto = pilotoVertical();
    for (let i = 0; i < 60 * 60; i++) tope = Math.max(tope, b.correr(1, piloto).telemetria.inclinacionGrados);
    expect(tope).toBeLessThan(1);
    expect(b.ultimo.telemetria.altitudM).toBeGreaterThan(2000);
    b.liberar();
  });

  it('sin aletas ni control el cohete se desvía: en 10 s ya está muy torcido, no vuela recto por arte de magia', () => {
    const sinNada = new Banco(cohete({ aletas: 0, cono: false, controles: ['empujar'] }));
    sinNada.correr(60 * 10, { empuje: 1 });
    expect(sinNada.ultimo.telemetria.inclinacionGrados).toBeGreaterThan(30);
    sinNada.liberar();
  });

  it('las aletas lo frenan: sin control, con aletas se tuerce menos que sin ellas', () => {
    const con = new Banco(cohete({ controles: ['empujar'] }));
    const sin = new Banco(cohete({ aletas: 0, controles: ['empujar'] }));
    con.correr(60 * 8, { empuje: 1 });
    sin.correr(60 * 8, { empuje: 1 });
    const a = con.ultimo.telemetria.inclinacionGrados;
    const b = sin.ultimo.telemetria.inclinacionGrados;
    console.log(`inclinación a los 8 s sin control: con aletas ${a.toFixed(1)}°, sin aletas ${b.toFixed(1)}°`);
    expect(a).toBeLessThan(b * 0.6);
    con.liberar();
    sin.liberar();
  });
});

describe('manejo: órdenes del cohete', () => {
  it('el propulsor trae por defecto empujar, cabeceo y guiñada', () => {
    expect(controlesPorDefecto('propulsor')).toEqual(['empujar', 'cabeceo', 'guinada']);
  });

  it('un cohete se puede manejar (propulsor con control), y uno sin control no', () => {
    expect(puedeManejarse(cohete(), def)).toEqual({ ok: true });
    expect(puedeManejarse(cohete({ controles: [] }), def).ok).toBe(false);
  });

  it('empujar: W (acelerar) pide el consumo del propulsor en W; sin tocar nada, 0', () => {
    const a = acciones();
    a.ejes.acelerar = 1;
    const o = generarOrdenes(a, cohete(), def, 0);
    expect(o.ordenes.filter((x) => x.tipo === 'empujar')).toEqual([{ pieza: 'p1', tipo: 'empujar', intensidad: 1, demandaW: 20000 }]);
    a.ejes.acelerar = 0.5;
    expect(generarOrdenes(a, cohete(), def, 0).demandaTotalW).toBe(10000);
    expect(generarOrdenes(acciones(), cohete(), def, 0).demandaTotalW).toBe(0);
  });

  it('cabeceo y guiñada salen de sus ejes de entrada, por pieza controlada', () => {
    const a = acciones();
    a.ejes.cabeceo = 0.5;
    a.ejes.guinada = -1;
    const o = generarOrdenes(a, cohete(), def, 0).ordenes.filter((x) => x.tipo === 'cabeceo' || x.tipo === 'guinada');
    expect(o).toEqual([
      { pieza: 'p1', tipo: 'cabeceo', intensidad: 0.5, demandaW: 0 },
      { pieza: 'p1', tipo: 'guinada', intensidad: -1, demandaW: 0 },
    ]);
  });

  it('con el control invertido, el signo se invierte', () => {
    const g = cohete();
    g.controles.find((c) => c.accion === 'cabeceo')!.invertir = true;
    const a = acciones();
    a.ejes.cabeceo = 1;
    expect(generarOrdenes(a, g, def, 0).ordenes.find((o) => o.tipo === 'cabeceo')!.intensidad).toBe(-1);
  });

  it('con el teclado y el toque de hoy: A/D o el joystick a los lados dan guiñada; S, cabeceo −1; Espacio o el botón Freno, cabeceo +1', () => {
    const a = acciones();
    a.ejes.girar = 1;
    expect(mandoDeVuelo(a, cohete(), def)).toEqual({ cabeceo: 0, guinada: 1 });
    const b = acciones();
    b.ejes.acelerar = -1;
    expect(mandoDeVuelo(b, cohete(), def)).toEqual({ cabeceo: -1, guinada: 0 });
    const c = acciones();
    c.botones.frenar = true;
    expect(mandoDeVuelo(c, cohete(), def)).toEqual({ cabeceo: 1, guinada: 0 });
    // Y W solo, que es el empuje, no mueve la nariz.
    const d = acciones();
    d.ejes.acelerar = 1;
    expect(mandoDeVuelo(d, cohete(), def)).toEqual({ cabeceo: 0, guinada: 0 });
  });

  it('un carro no recibe órdenes de vuelo ni cambia: sin controles de cabeceo o guiñada no hay nada que mandar', () => {
    const a = acciones();
    a.ejes.girar = 1;
    const carro = { nombre: 'x', piezas: [], uniones: [], cables: [], controles: [{ pieza: 'm1', accion: 'acelerar' as const, invertir: false }] };
    expect(generarOrdenes(a, carro, def, 0).ordenes.filter((o) => o.tipo === 'cabeceo' || o.tipo === 'guinada')).toEqual([]);
  });
});
