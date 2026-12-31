// BL-T17-GUIA (D-152): lo que dice la guía en cada estado, con su botón; nunca «Listo» si el motor no se reconoce o no tiene combustible; y los nombres de quien arma, escapados.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { medidasAjustablesDe } from '../../../src/contratos/catalogo';
import { CODIGOS_FALTA } from '../../../src/contratos/motor-chico';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { filasAjustePieza } from '../../../src/editor/ajuste-pieza';
import { textoLazo } from '../../../src/editor/motor-chico/lugar';
import { CODIGO_EN_PANTALLA, GUIA_VACIA, vistaDeGuia, type OpcionesGuia, type VistaGuia } from '../../../src/editor/motor-chico/vista-guia';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { datosDeMedida, filasDeMedidas } from '../../../src/editor/motor-chico/vista-medidas';
import { htmlGuia } from '../../../src/ui/guia-motor';
import { diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { motoresDe } from '../../../src/vehiculo/guia-motor';
import { motoresArmados } from '../../../src/vehiculo/reconocer-mecanismos';
import { def, junto, motorAMano, sin, UIDS as U } from '../motor-chico/ayudas';

// Como en el juego: la guía prueba su botón antes de ofrecerlo.
beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));
afterAll(() => fijarCerrarLazo(null));

const MESA: OpcionesGuia = { donde: 'mesa', hayVehiculo: false };
const ver = (g: GrafoVehiculo, op: Partial<OpcionesGuia> & { cerca?: string } = {}): VistaGuia => {
  const { cerca, ...resto } = op;
  const o = { ...MESA, ...resto };
  return vistaDeGuia(g, def, diagnosticarConCompletar(g, def, { ...(cerca ? { cerca } : {}), ...(o.litros ? { litros: o.litros } : {}) })!, o);
};
const sinUnion = (g: GrafoVehiculo, ...uids: string[]): GrafoVehiculo => ({ ...g, uniones: g.uniones.filter((u) => !uids.includes(u.uid)) });
const cubo = (g: GrafoVehiculo, posicion: [number, number, number], lado: number, nombre?: string): GrafoVehiculo => ({
  ...g,
  piezas: [...g.piezas, { uid: 'x1', tipo: 'bloque', posicion, rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [lado, lado, lado], ahusado: 0, densidadKgM3: 700 }, ...(nombre ? { nombre } : {}) }],
});

const M = motorAMano;
const ESTADOS: [string, GrafoVehiculo, string, string][] = [
  ['falta el cigüeñal', sin(M(), U.ciguenal, U.biela, U.piston, U.culata), 'falta-ciguenal', 'Tomar el cigüeñal'],
  ['falta la biela', sin(M(), U.biela, U.piston, U.culata), 'falta-biela', 'Tomar la biela'],
  ['falta el pistón', sin(M(), U.piston, U.culata), 'falta-piston', 'Tomar el pistón'],
  ['falta la culata', sin(M(), U.culata), 'falta-culata', 'Tomar la culata'],
  // Las dos ya están en su sitio, solo sin su unión (BL-VR-53): se unen ahí.
  ['falta unir', sinUnion(M(), 'u4'), 'unir', 'Unir aquí'],
  ['la biela no da la vuelta', M({ carrera: 80, largo: 100, alto: 230 }), 'biela-no-gira', 'Ponerla de 130 mm'],
  ['el tope corta la carrera', M({ largo: 110, alto: 120 }), 'tope', 'Poner el bloque de 155 mm de alto'],
  ['algo choca con el cigüeñal', cubo(M(), [0.06, 0.58, 0], 0.1), 'choca', 'Elegir el Bloque'],
  ['falta el tanque', sin(M(), U.tanque, U.chasis), 'sin-tanque', 'Poner tanque con cable'],
  ['falta el cable', { ...M(), cables: [] }, 'sin-cable', 'Cablear al tanque'],
];

describe('cada estado con su botón', () => {
  it.each(ESTADOS)('%s', (_n, g, codigo, boton) => {
    const v = ver(g);
    expect(v.codigo).toBe(codigo);
    expect(v.principal?.texto).toContain(boton);
    expect(v.tono).not.toBe('listo');
    expect(v.marcas.length).toBeGreaterThan(0);
    expect(v.hechas).toBe(v.lista.filter((c) => c.estado === 'hecho').length);
    expect(v.hechas).toBeLessThan(6);
    expect(v.lista.filter((c) => c.estado === 'ahora' || c.estado === 'revisa')).toHaveLength(1);
    expect(v.potenciaKW).toBeNull();
    const html = htmlGuia({ vista: v, masaKg: 5.4, enMano: null });
    expect(html.match(/bl-guia-accion/g)).toHaveLength(1);
    expect(html).toMatch(/Potencia[^]*—[^]*kW/);
  });

  it('hay un código en pantalla para cada falta, todos distintos', () => {
    expect(new Set(CODIGOS_FALTA.map((c) => CODIGO_EN_PANTALLA[c])).size).toBe(CODIGOS_FALTA.length);
  });

  it('la mesa vacía empieza por el bloque', () => {
    expect(GUIA_VACIA).toMatchObject({ codigo: 'empieza', hechas: 0, sigue: 'motor-bloque', principal: { texto: 'Poner el bloque' } });
    expect(htmlGuia({ vista: GUIA_VACIA, masaKg: null, enMano: null })).toMatch(/0 de 6[^]*Masa del conjunto[^]*—/);
  });

  it('«Completar» solo si puede; si no, dice qué estorba y lo ofrece primero', () => {
    const g = sin(M(), U.biela, U.piston, U.culata);
    expect(ver(g)).toMatchObject({ completa: true, noCompleta: null, secundarias: [{ id: 'completar', texto: 'Completar: biela y pistón' }] });
    const v = ver(cubo(g, [0, 0.68, 0], 0.04, 'Taco'));
    expect(v.completa).toBe(false);
    expect(v.noCompleta).toContain('Taco');
    expect(v.principal).toEqual({ id: 'estorbo', texto: 'Elegir Taco' });
    expect(v.secundarias).toEqual([{ id: 'tomar', texto: 'Tomar la biela' }]);
    expect(v.marcas).toMatchObject([{ estorba: true }]);
  });
});

describe('«Listo: gira»', () => {
  it('con todo y el tanque lleno: litros, potencia con unidad, y el volante aparte', () => {
    const v = ver(M());
    expect(v).toMatchObject({ codigo: 'listo', titulo: 'Listo: gira', hechas: 6, principal: { id: 'girar' }, secundarias: [{ id: 'volante' }] });
    expect(v.texto).toMatch(/60\u00a0L/);
    expect(v.potenciaKW).toBeGreaterThan(0);
    expect(ver(M(), { hayVehiculo: true }).secundarias.map((s) => s.id)).toEqual(['montar', 'volante']);
    expect(ver(M(), { donde: 'montada', hayVehiculo: true }).secundarias.map((s) => s.id)).toEqual(['volante']);
  });
  it('nunca si no se reconoce el motor o si no hay combustible', () => {
    for (const [, g] of ESTADOS) {
      const v = ver(g);
      const gira = motoresArmados(g, def).length > 0;
      expect(gira && v.tono === 'listo').toBe(false);
    }
    for (const uid of [U.bloque, U.ciguenal, U.biela, U.piston, U.culata, U.tanque]) {
      const g = sin(M(), uid);
      const d = diagnosticarConCompletar(g, def);
      if (d) expect(vistaDeGuia(g, def, d, MESA).tono, uid).not.toBe('listo');
      else expect(uid).toBe(U.bloque);
    }
    const vacio = ver(M(), { litros: { [U.tanque]: 0 } });
    expect(vacio).toMatchObject({ codigo: 'vacio', principal: { texto: 'Llenarlo: 60 L' } });
    expect(vacio.texto).toMatch(/0 de 60/);
  });
});

describe('dónde se está', () => {
  it('montado y sin tanque: se pone en el vehículo', () => {
    const g = sin(M(), U.tanque);
    expect(ver(g, { donde: 'montada', hayVehiculo: true })).toMatchObject({ principal: { id: 'volver' }, sigue: null });
    expect(ver(g, { donde: 'vehiculo', hayVehiculo: true })).toMatchObject({ principal: { id: 'tomar-tanque' }, sigue: 'tanque-combustible' });
  });
  it('desde el vehículo, lo del motor se arregla en la mesa', () => {
    const g = sin(M(), U.culata);
    g.piezas = g.piezas.map((p) => (p.uid === U.bloque ? { ...p, conjunto: 'conjunto-1' } : p));
    expect(ver(g, { donde: 'vehiculo', hayVehiculo: true })).toMatchObject({ principal: { id: 'mesa', texto: 'Abrir en la mesa' }, completa: false });
  });
  it('dos motores: habla del que se toca y ofrece el otro', () => {
    const g = junto(sin(M(), U.culata), sin(M(), U.biela, U.piston), 'o-', [1, 0, 0]);
    expect(motoresDe(g, def)).toEqual([[U.bloque], [`o-${U.bloque}`]]);
    const v = ver(g, { cerca: `o-${U.ciguenal}` });
    expect(v).toMatchObject({ codigo: 'falta-biela', motor: { cual: 2, de: 2, otro: 1, bloqueDelOtro: U.bloque } });
    expect(htmlGuia({ vista: v, masaKg: 1, enMano: null })).toMatch(/Motor 2 de 2[^]*Ver el motor 1/);
  });
});

it('los nombres de quien arma salen escapados', () => {
  const malo = '<img src=x onerror=alert(1)>';
  for (const g of [cubo(M(), [0.06, 0.58, 0], 0.1, malo), cubo(sin(M(), U.biela, U.piston, U.culata), [0, 0.68, 0], 0.04, malo)]) {
    const html = htmlGuia({ vista: ver(g), masaKg: 1, enMano: null });
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
  }
});

it('la pieza en la mano: la guía dice qué hacer con ella y no repite el botón', () => {
  const vista = ver(sin(M(), U.biela));
  const html = htmlGuia({ vista, masaKg: 1, enMano: { nombre: 'la biela', entra: true } });
  expect(html).toContain('La biela ya está en su lugar. Tócala para dejarla ahí, o arrástrala.');
  expect(html).not.toContain('bl-guia-accion');
  expect(htmlGuia({ vista, masaKg: 1, enMano: { nombre: 'el pistón', entra: false } })).toContain('Así no entra');
  expect(textoLazo(sin(M(), U.piston), def, 'motor-piston', U.bloque)).toBe('se une a la Biela · sube y baja 50 mm');
  expect(textoLazo(sin(M(), U.biela), def, 'motor-biela', U.ciguenal)).toBe('se une al Pistón, que sube y baja 50 mm');
  expect(textoLazo(sin(M(), U.biela, U.piston), def, 'motor-piston', U.bloque)).toBeNull();
});

describe('el paso de medida y su hoja', () => {
  const g = M();
  const pieza = (uid: string) => g.piezas.find((p) => p.uid === uid)!;
  const medida = (uid: string, id: string) => medidasAjustablesDe(def(pieza(uid).tipo)).find((m) => m.id === id)!;
  it('avisa antes qué otras piezas cambian', () => {
    expect(datosDeMedida(g, def, pieza(U.bloque), medida(U.bloque, 'diametro'))).toMatchObject({ valor: 50, tope: null, nota: 'El pistón y la culata cambian con él. Es un solo Deshacer.', hoja: true });
    expect(datosDeMedida(g, def, pieza(U.biela), medida(U.biela, 'largo')).nota).toBeNull();
  });
  it('en el tope dice qué hacer', () => {
    const viga = { tipo: 'viga-chica', medidas: { largo: 400 } };
    const m = medidasAjustablesDe(def('viga-chica'))[0]!;
    expect(datosDeMedida(g, def, viga, m)).toMatchObject({ tope: 'max', nota: '400 mm es lo máximo: une dos' });
    expect(datosDeMedida(g, def, { ...viga, medidas: { largo: m.min } }, m).tope).toBe('min');
  });
  it('una fila por medida, con qué mueve y lo que pesa antes y después', () => {
    for (const p of g.piezas) {
      const filas = filasDeMedidas(g, def, p);
      expect(filas.map((f) => f.id)).toEqual(medidasAjustablesDe(def(p.tipo)).map((m) => m.id));
      for (const f of filas) expect(f.queCambia.length > 0 && f.peso.ahoraKg > 0 && f.peso.conKg > 0).toBe(true);
    }
    const largo = filasDeMedidas(g, def, pieza(U.biela)).find((f) => f.id === 'largo')!;
    expect(largo.peso.conKg).toBeGreaterThan(largo.peso.ahoraKg);
  });
  it('el diámetro del bloque chico ya no sale en «Ajustar»: vive en sus medidas', () => {
    expect(filasAjustePieza(def('motor-bloque')!, pieza(U.bloque)).map((f) => f.campo)).toEqual(['compresion', 'mezcla', 'avanceGrados']);
    expect(filasAjustePieza(def('cilindro-combustion')!, { ...pieza(U.bloque), tipo: 'cilindro-combustion' }).map((f) => f.campo)).toContain('diametroMm');
  });
});
