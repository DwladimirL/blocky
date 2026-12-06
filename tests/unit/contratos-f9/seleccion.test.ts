// F9 (BL-T9-CONTRATOS): el contrato de la selección del taller contra la tabla de `Seleccion.md` (S1–S8) sobre «Mi primera biela» y el carro de las capas.
import { describe, expect, it } from 'vitest';
import type { AccionSeleccion, Seleccion } from '../../../src/contratos/seleccion';
import {
  accionesPara,
  alternarEnSeleccion,
  loUnido,
  motivoNoSoldar,
  NADA,
  nombreDeSeleccion,
  pestanasConectar,
  pestanasModelar,
  piezasDe,
  seleccionBienFormada,
  seleccionLoUnido,
  seleccionValida,
} from '../../../src/contratos/seleccion';
import {
  SELECCION_BIELA_BISAGRA,
  SELECCION_BIELA_BLOQUE,
  SELECCION_BIELA_PUNTO,
  SELECCION_BIELA_VARIAS_SOLDAR,
  SELECCION_BIELA_VARIAS_UNIR,
  SELECCION_CARRO_FALTANTE,
  SELECCION_CARRO_GRUPO,
  SELECCION_CARRO_RUEDA,
  SELECCION_CARRO_TRES,
  SELECCION_NADA,
} from '../../../src/contratos/ejemplos';
import { CARRO_ESFUERZO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { CATALOGO_BASE } from '../../../src/catalogo/piezas-base';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { conectadas } from '../../../src/editor/grupo';
import { evaluarSoldadura } from '../../../src/vehiculo/soldadura';
import { def } from '../actuadores/ayudas';
import { quitarPunto } from '../../../src/editor/esculpir';

const BIELA: GrafoVehiculo = bielaManivela(def);
const CARRO = CARRO_ESFUERZO_EJEMPLO;

/** La barra como la ve el jugador: etiquetas en orden, con «(apagada)» si no está disponible. */
const barra = (a: AccionSeleccion[]) => a.filter((x) => x.lugar === 'barra').map((x) => (x.disponible ? x.etiqueta : `${x.etiqueta} (apagada)`));
const menu = (a: AccionSeleccion[]) => a.filter((x) => x.lugar === 'mas').map((x) => x.id);
const de = (a: AccionSeleccion[], id: string) => a.find((x) => x.id === id)!;

describe('accionesPara: la barra de `Seleccion.md` para cada caso', () => {
  it('S1 nada: sin barra', () => {
    expect(accionesPara(SELECCION_NADA, BIELA, def)).toEqual([]);
  });

  it('S2 un bloque: Modelar · Conectar · Duplicar · Quitar · Elegir más · Más (sin Ajustar)', () => {
    const a = accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def);
    expect(barra(a)).toEqual(['Modelar', 'Conectar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
    expect(de(a, 'modelar').herramienta).toBe('modelar');
    expect(de(a, 'conectar').herramienta).toBe('conectar');
    expect(de(a, 'duplicar').herramienta).toBeNull();
    expect(menu(a)).toEqual(['copiar', 'pegar', 'elegirLoUnido', 'encuadrar', 'guardar', 'anclarBanco']);
  });

  it('S2 una bisagra con motor: Ajustar primero, y no se modela', () => {
    expect(barra(accionesPara(SELECCION_BIELA_BISAGRA, BIELA, def))).toEqual(['Ajustar', 'Conectar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
  });

  it('S2 una rueda con medida: Ajustar; la batería no (no tiene nada que ajustar) pero tampoco se modela salvo su material', () => {
    expect(barra(accionesPara(SELECCION_CARRO_RUEDA, CARRO, def))[0]).toBe('Ajustar');
    // La batería: nada que ajustar ni material que elegir (solo el de fábrica).
    expect(barra(accionesPara({ tipo: 'pieza', pieza: 'e1' }, CARRO, def))).toEqual(['Conectar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
    expect(pestanasModelar(def('bateria'))).toEqual([]);
    expect(pestanasModelar(def('bloque'))).toEqual(['forma', 'puntos', 'huecos']);
    // El motor de cilindros: Ajustar (su motor) y Modelar · Forma (su material, que sale de Ajustar).
    expect(pestanasModelar(def('motor-cilindros'))).toEqual(['forma']);
    expect(pestanasModelar(def('engranaje-16'))).toEqual([]);
  });

  it('S2 una pieza faltante: Conectar y Duplicar apagados con su motivo; Quitar sí', () => {
    const a = accionesPara(SELECCION_CARRO_FALTANTE, CARRO, def);
    expect(barra(a)).toEqual(['Conectar (apagada)', 'Duplicar (apagada)', 'Quitar', 'Elegir más', 'Más']);
    expect(de(a, 'conectar').motivo).toMatch(/ya no está en el catálogo/);
  });

  it('S3 un punto: Quitar punto · Sumar punto · Más; una esquina no se quita, un punto sumado sí', () => {
    const a = accionesPara(SELECCION_BIELA_PUNTO, BIELA, def);
    expect(barra(a)).toEqual(['Quitar punto (apagada)', 'Sumar punto', 'Más']);
    expect(de(a, 'quitarPunto').motivo).toMatch(/esquinas no se quitan/);
    // El mismo motivo que da el editor al intentarlo.
    expect(quitarPunto(BIELA, def, 'c1', 'v3')).toMatchObject({ ok: false });
    expect(JSON.stringify(quitarPunto(BIELA, def, 'c1', 'v3'))).toContain('las ocho esquinas no se quitan');
    expect(menu(a)).toEqual(['encuadrar']);
    const g = structuredClone(BIELA);
    g.piezas.find((p) => p.uid === 'c1')!.esculpido = { puntos: [{ id: 'p1', posicion: [0, 0.25, 0], arista: ['v4', 'v6'] }], huecos: [] };
    expect(barra(accionesPara({ tipo: 'punto', pieza: 'c1', punto: 'p1' }, g, def))).toEqual(['Quitar punto', 'Sumar punto', 'Más']);
    // Con el máximo de puntos, Sumar punto sale apagado.
    g.piezas.find((p) => p.uid === 'c1')!.esculpido!.puntos = Array.from({ length: 24 }, (_, i) => ({ id: `p${i + 1}`, posicion: [0, 0, 0] as [number, number, number] }));
    expect(barra(accionesPara({ tipo: 'punto', pieza: 'c1', punto: 'p1' }, g, def))).toEqual(['Quitar punto', 'Sumar punto (apagada)', 'Más']);
  });

  it('S4 lo unido: Soldar · Guardar · Duplicar · Quitar · Elegir más · Más; en el carro, Soldar apagado porque hay ruedas y bisagras', () => {
    const a = accionesPara(SELECCION_CARRO_GRUPO, CARRO, def);
    expect(barra(a)).toEqual(['Soldar (apagada)', 'Guardar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
    expect(de(a, 'soldar').motivo).toMatch(/no es de estructura/);
    expect(de(a, 'elegirLoUnido').disponible).toBe(false);
  });

  it('S5 dos que no se tocan: Unir (abre Conectar); dos que se tocan: Soldar en su lugar', () => {
    const unir = accionesPara(SELECCION_BIELA_VARIAS_UNIR, BIELA, def);
    expect(barra(unir)).toEqual(['Unir', 'Guardar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
    expect(de(unir, 'unir').herramienta).toBe('conectar');
    const soldar = accionesPara(SELECCION_BIELA_VARIAS_SOLDAR, BIELA, def);
    expect(barra(soldar)).toEqual(['Soldar', 'Guardar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
  });

  it('S5 tres piezas: Unir apagado (solo con exactamente 2) y Soldar', () => {
    const a = accionesPara(SELECCION_CARRO_TRES, CARRO, def);
    expect(barra(a)).toEqual(['Unir (apagada)', 'Soldar', 'Guardar', 'Duplicar', 'Quitar', 'Elegir más', 'Más']);
    expect(de(a, 'unir').motivo).toBe('Unir junta exactamente 2 piezas: tienes 3.');
  });

  it('el editor puede decir qué se toca con su prueba de caras', () => {
    const a = accionesPara(SELECCION_BIELA_VARIAS_UNIR, BIELA, def, { seTocan: () => true });
    expect(barra(a)[0]).toMatch(/^Soldar/);
  });

  it('S6 y S7: Elegir más y la herramienta abierta salen activos; Pegar solo con algo copiado', () => {
    const a = accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def, { eligiendoMas: true, herramientaAbierta: 'modelar', hayCopia: true });
    expect(de(a, 'elegirMas').activa).toBe(true);
    expect(de(a, 'modelar').activa).toBe(true);
    expect(de(a, 'conectar').activa).toBe(false);
    expect(de(a, 'pegar').disponible).toBe(true);
    expect(de(accionesPara(SELECCION_BIELA_BLOQUE, BIELA, def), 'pegar').motivo).toMatch(/No hay nada copiado/);
  });

  it('toda acción apagada trae su motivo y ninguna disponible lo trae; los ids no se repiten', () => {
    for (const s of [SELECCION_BIELA_BLOQUE, SELECCION_BIELA_BISAGRA, SELECCION_BIELA_PUNTO, SELECCION_BIELA_VARIAS_UNIR, SELECCION_BIELA_VARIAS_SOLDAR]) {
      const a = accionesPara(s, BIELA, def);
      for (const x of a) expect(x.disponible ? x.motivo === undefined : !!x.motivo).toBe(true);
      expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
    }
  });

  it('acepta el catálogo entero en lugar de la función de búsqueda', () => {
    expect(accionesPara(SELECCION_BIELA_BISAGRA, BIELA, CATALOGO_BASE)).toEqual(accionesPara(SELECCION_BIELA_BISAGRA, BIELA, def));
  });

  it('la placa dice qué está elegido', () => {
    expect(nombreDeSeleccion(SELECCION_BIELA_BLOQUE, BIELA, def)).toBe('Manivela');
    expect(nombreDeSeleccion(SELECCION_BIELA_PUNTO, BIELA, def)).toBe('Punto v3 · Manivela');
    expect(nombreDeSeleccion(SELECCION_BIELA_VARIAS_UNIR, BIELA, def)).toBe('2 piezas · no se tocan');
    expect(nombreDeSeleccion(SELECCION_BIELA_VARIAS_SOLDAR, BIELA, def)).toBe('2 piezas · se tocan');
    expect(nombreDeSeleccion(SELECCION_CARRO_GRUPO, CARRO, def)).toBe('Lo unido · 13 piezas');
  });
});

describe('Soldar: las mismas reglas que el editor', () => {
  it('motivoNoSoldar coincide con evaluarSoldadura de src/vehiculo/soldadura.ts', () => {
    const casos: [GrafoVehiculo, string[]][] = [
      [BIELA, ['b1', 'b2']],
      [BIELA, ['d1', 'p1']],
      [BIELA, ['b2', 'm1']],
      [BIELA, ['b1']],
      [CARRO, ['b1', 'b2', 'b3']],
      [CARRO, ['b1', 'b6']],
      [CARRO, piezasDe(SELECCION_CARRO_GRUPO)],
    ];
    for (const [g, uids] of casos) {
      const ev = evaluarSoldadura(g, def, uids);
      expect(motivoNoSoldar(g, def, uids)).toBe(ev.ok ? null : ev.motivo);
    }
  });

  it('ya soldadas: Soldar apagado y dice cómo separarlas', () => {
    const g = structuredClone(BIELA);
    for (const p of g.piezas) if (p.uid === 'b1' || p.uid === 'b2') p.soldadura = 's1';
    expect(motivoNoSoldar(g, def, ['b1', 'b2'])).toMatch(/ya están soldadas/);
  });
});

describe('seleccionValida: nunca apunta a una pieza que no existe', () => {
  const sin = (g: GrafoVehiculo, uid: string): GrafoVehiculo => ({
    ...g,
    piezas: g.piezas.filter((p) => p.uid !== uid),
    uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid),
    cables: g.cables.filter((c) => c.desde !== uid && c.hasta !== uid),
  });

  it('tras quitar la pieza elegida, vuelve a «nada»', () => {
    expect(seleccionValida(SELECCION_BIELA_BLOQUE, sin(BIELA, 'c1'))).toEqual(NADA);
    expect(seleccionValida(SELECCION_BIELA_PUNTO, sin(BIELA, 'c1'))).toEqual(NADA);
    expect(accionesPara(SELECCION_BIELA_BLOQUE, sin(BIELA, 'c1'), def)).toEqual([]);
  });

  it('un punto que ya no está sube a su pieza; uno que está queda igual (el mismo objeto)', () => {
    expect(seleccionValida({ tipo: 'punto', pieza: 'c1', punto: 'p9' }, BIELA)).toEqual({ tipo: 'pieza', pieza: 'c1' });
    expect(seleccionValida(SELECCION_BIELA_PUNTO, BIELA)).toBe(SELECCION_BIELA_PUNTO);
  });

  it('varias y grupo se quedan con las que existen; con una, esa pieza; un grupo sin ancla toma otra', () => {
    expect(seleccionValida(SELECCION_CARRO_TRES, sin(CARRO, 'b2'))).toEqual({ tipo: 'varias', piezas: ['b1', 'b3'] });
    expect(seleccionValida(SELECCION_BIELA_VARIAS_UNIR, sin(BIELA, 'd1'))).toEqual({ tipo: 'pieza', pieza: 'p1' });
    const g = seleccionValida(SELECCION_CARRO_GRUPO, sin(CARRO, 'b1'));
    expect(g.tipo === 'grupo' && g.ancla).toBe('b2');
    expect(g.tipo === 'grupo' && g.piezas.includes('b1')).toBe(false);
    expect(seleccionValida(SELECCION_CARRO_TRES, CARRO)).toBe(SELECCION_CARRO_TRES);
  });

  it('seleccionBienFormada valida la forma', () => {
    for (const s of [SELECCION_NADA, SELECCION_BIELA_BLOQUE, SELECCION_BIELA_PUNTO, SELECCION_CARRO_GRUPO, SELECCION_CARRO_TRES]) expect(seleccionBienFormada(s)).toBe(true);
    for (const x of [null, {}, { tipo: 'union', uid: 'u1' }, { tipo: 'pieza' }, { tipo: 'varias', piezas: ['b1'] }, { tipo: 'varias', piezas: ['b1', 'b1'] }, { tipo: 'grupo', ancla: 'zz', piezas: ['b1', 'b2'] }])
      expect(seleccionBienFormada(x)).toBe(false);
  });
});

describe('lo unido y elegir más', () => {
  it('loUnido da lo mismo que conectadas del editor', () => {
    for (const [g, u] of [
      [BIELA, 'c1'],
      [CARRO, 'b1'],
      [CARRO, 'z1'],
    ] as const)
      expect(new Set(loUnido(g, u))).toEqual(new Set(conectadas(g, [u])));
    expect(loUnido(CARRO, 'z1')).toEqual(['z1']);
    expect(seleccionLoUnido(CARRO, 'z1')).toEqual({ tipo: 'pieza', pieza: 'z1' });
    expect(seleccionLoUnido(CARRO, 'no-existe')).toEqual(NADA);
    expect(SELECCION_CARRO_GRUPO.tipo === 'grupo' && SELECCION_CARRO_GRUPO.piezas.length).toBe(13);
  });

  it('alternarEnSeleccion suma y quita piezas en orden', () => {
    let s: Seleccion = NADA;
    s = alternarEnSeleccion(s, 'd1');
    expect(s).toEqual({ tipo: 'pieza', pieza: 'd1' });
    s = alternarEnSeleccion(s, 'p1');
    expect(s).toEqual(SELECCION_BIELA_VARIAS_UNIR);
    s = alternarEnSeleccion(s, 'd1');
    expect(s).toEqual({ tipo: 'pieza', pieza: 'p1' });
    expect(alternarEnSeleccion(s, 'p1')).toEqual(NADA);
  });

  it('Conectar muestra sus pestañas según las piezas', () => {
    expect(pestanasConectar([def('bloque'), def('bloque')])).toEqual(['unir', 'soldar']);
    expect(pestanasConectar([def('bateria')])).toEqual(['unir', 'cable']);
    expect(pestanasConectar([undefined])).toEqual([]);
  });
});
