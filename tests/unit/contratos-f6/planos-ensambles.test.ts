// BL-T6-CONTRATOS: planos con motor por dentro y escape (ida y vuelta, tolerancia) y el contrato nuevo de ensambles (D-48).
import { describe, expect, it } from 'vitest';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import type { GuardarEnsamble, MontarEnsamble, ResumenEnsamble } from '../../../src/contratos/ensambles';
import {
  CAMPO_MONTAJE_DESCARTADO,
  ensambleBienFormado,
  FORMATO_ENSAMBLE,
  leerEnsamble,
  resumenEnsamble,
  VERSION_ENSAMBLE,
} from '../../../src/contratos/ensambles';
import type { ResumenPlano } from '../../../src/contratos/planos';
import type { GrafoSerializado } from '../../../src/contratos/vehiculo';
import { VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import * as ejemplos from '../../../src/contratos/ejemplos';
import {
  ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO,
  ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO,
  PLANO_EJEMPLO,
  TIPOS_EJEMPLO_ENSAMBLES,
  VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO,
  VEHICULO_MOTOR_Y_ESCAPE_JSON,
} from '../../../src/contratos/ejemplos';

const todos = () => true;
const existe = (t: string) => TIPOS_EJEMPLO_ENSAMBLES.includes(t);

describe('planos de F5 y de F6', () => {
  it('VERSION_GRAFO no sube (cambios aditivos, D-33)', () => {
    expect(VERSION_GRAFO).toBe(1);
  });

  it('cada plano de ejemplo de antes de F6 se lee igual que antes: sin descartes ni migración', () => {
    const serializados = (Object.values(ejemplos) as unknown[]).filter(
      (v): v is GrafoSerializado => !!v && typeof v === 'object' && (v as { formato?: unknown }).formato === 'blocky.vehiculo',
    );
    expect(serializados.length).toBeGreaterThanOrEqual(2);
    for (const s of [...serializados.filter((s) => s !== VEHICULO_MOTOR_Y_ESCAPE_JSON), PLANO_EJEMPLO.vehiculo]) {
      const r = leerGrafo(JSON.parse(JSON.stringify(s)), todos);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.grafo).toEqual(s.grafo);
      expect(r.camposDescartados).toBeUndefined();
      expect(r.migrado).toBe(false);
    }
  });

  it('un plano con mecánica y escape se escribe y se lee igual (ida y vuelta)', () => {
    const r = leerGrafo(aTexto(VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO), todos);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO);
    expect(r.camposDescartados).toBeUndefined();
    expect(r.grafo.piezas.find((p) => p.uid === 'mc1')?.motor?.mecanica).toEqual(VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO.piezas[1]!.motor!.mecanica);
    expect(r.grafo.piezas.find((p) => p.uid === 'x1')?.escape).toEqual({ largoPenduloM: 0.5, dientes: 20 });
  });

  it('una mecánica mal armada se descarta en esa pieza: el motor y el plano abren', () => {
    const roto = structuredClone(VEHICULO_MOTOR_Y_ESCAPE_JSON);
    (roto.grafo.piezas[1]!.motor as unknown as { mecanica: unknown }).mecanica = { largoBielaMm: 'larga', compresion: 10 };
    const r = leerGrafo(JSON.stringify(roto), todos);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const motor = r.grafo.piezas.find((p) => p.uid === 'mc1')!.motor!;
    expect(motor.mecanica).toBeUndefined();
    expect(motor.cilindros).toHaveLength(4);
    expect(r.camposDescartados).toEqual(['mc1']);
    expect(r.grafo.piezas.find((p) => p.uid === 'x1')?.escape).toBeDefined();
  });

  it('un escape mal armado se descarta en esa pieza y el plano abre', () => {
    const roto = structuredClone(VEHICULO_MOTOR_Y_ESCAPE_JSON);
    (roto.grafo.piezas[2] as unknown as { escape: unknown }).escape = { largoPenduloM: 0.5, dientes: 'veinte' };
    const r = leerGrafo(roto, todos);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.piezas.find((p) => p.uid === 'x1')!.escape).toBeUndefined();
    expect(r.camposDescartados).toEqual(['x1']);
  });
});

describe('ensambles (D-48)', () => {
  it('los ensambles de ejemplo pasan su validador', () => {
    expect(VERSION_ENSAMBLE).toBe(1);
    expect(ensambleBienFormado(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO)).toBe(true);
    expect(ensambleBienFormado(ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO)).toBe(true);
    expect(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO.montaje).toHaveLength(2);
  });

  it('el validador estricto rechaza lo mal armado', () => {
    const e = ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO;
    expect(ensambleBienFormado({ ...e, nombre: '' })).toBe(false);
    expect(ensambleBienFormado({ ...e, masaKg: -1 })).toBe(false);
    expect(ensambleBienFormado({ ...e, cifras: [{ clave: 'par', valor: 1, unidad: '' }] })).toBe(false);
    expect(ensambleBienFormado({ ...e, montaje: [] })).toBe(false);
    expect(ensambleBienFormado({ ...e, montaje: [{ pieza: 'nadie', punto: 0, tipo: 'montaje' }] })).toBe(false);
    expect(ensambleBienFormado({ ...e, montaje: [{ pieza: 'm1', punto: -1, tipo: 'montaje' }] })).toBe(false);
    expect(ensambleBienFormado({ ...e, contenido: { ...e.contenido, formato: 'otro' } })).toBe(false);
  });

  it('un ensamble se escribe y se lee igual (ida y vuelta, con y sin la marca de archivo)', () => {
    const texto = JSON.stringify({ formato: FORMATO_ENSAMBLE, ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO });
    for (const entrada of [texto, structuredClone(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO)]) {
      const r = leerEnsamble(entrada, existe);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.ensamble).toEqual(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO);
      expect(r.camposDescartados).toEqual([]);
      expect(r.faltantes).toEqual([]);
    }
  });

  it('un ensamble con una pieza desconocida abre con «pieza faltante»', () => {
    const r = leerEnsamble(JSON.stringify(ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO), existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.faltantes).toEqual(['v1']);
    expect(r.ensamble.contenido.grafo.piezas).toHaveLength(3);
  });

  it('la lectura es tolerante con lo opcional y falla solo con lo que no se puede abrir', () => {
    const e = structuredClone(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO) as unknown as Record<string, unknown>;
    e.miniatura = 42;
    e.cifras = [{ clave: 'par', valor: 'mucho', unidad: 'N·m' }, { clave: 'potencia', valor: 1, unidad: 'kW' }];
    e.montaje = [{ pieza: 'nadie', punto: 0, tipo: 'montaje' }, { pieza: 'm1', punto: 0, tipo: 'montaje' }];
    const r = leerEnsamble(e, existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ensamble.miniatura).toBeNull();
    expect(r.ensamble.cifras).toEqual([{ clave: 'potencia', valor: 1, unidad: 'kW' }]);
    expect(r.ensamble.montaje).toEqual([{ pieza: 'm1', punto: 0, tipo: 'montaje' }]);
    expect(r.camposDescartados).toEqual(expect.arrayContaining(['#cifras', '#miniatura', CAMPO_MONTAJE_DESCARTADO]));

    expect(leerEnsamble('no es json', existe)).toMatchObject({ ok: false });
    expect(leerEnsamble({ ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, formato: 'blocky.vehiculo' }, existe)).toMatchObject({ ok: false });
    expect(leerEnsamble({ ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, version: 2 }, existe)).toMatchObject({ ok: false });
    expect(leerEnsamble({ ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, contenido: null }, existe)).toMatchObject({ ok: false });
    expect(leerEnsamble({ ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, montaje: [] }, existe)).toMatchObject({ ok: false });
  });

  it('una mecánica mal armada dentro del ensamble se descarta en esa pieza y el ensamble abre', () => {
    const e = structuredClone(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO);
    (e.contenido.grafo.piezas[0]!.motor as unknown as { mecanica: unknown }).mecanica = 'rota';
    const r = leerEnsamble(e, existe);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.camposDescartados).toEqual(['m1']);
    expect(r.ensamble.contenido.grafo.piezas[0]!.motor!.mecanica).toBeUndefined();
  });

  it('el resumen es como el de un plano, con la masa', () => {
    const r: ResumenEnsamble = resumenEnsamble(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO);
    const comoPlano: ResumenPlano = { id: r.id, nombre: r.nombre, actualizado: r.actualizado, miniatura: r.miniatura, piezas: r.piezas };
    expect(comoPlano.piezas).toBe(2);
    expect(r.masaKg).toBe(52);
  });

  it('las firmas de guardar y montar compilan con su forma', () => {
    const guardar: GuardarEnsamble = (_g, _d, uids, nombre) => (uids.length ? { ok: true, ensamble: { ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, nombre } } : { ok: false, motivo: 'elige una o más piezas' });
    const montar: MontarEnsamble = (destino, _d, _e, donde) => (donde.montaje === 0 ? { ok: true, grafo: destino, piezas: [] } : { ok: false, motivo: 'no encaja', fantasma: true });
    expect(guardar(VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO, () => undefined, [], 'x')).toEqual({ ok: false, motivo: 'elige una o más piezas' });
    expect(montar(VEHICULO_MOTOR_Y_ESCAPE_EJEMPLO, () => undefined, ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, { pieza: 'b1', punto: 2, montaje: 1 })).toMatchObject({ ok: false, fantasma: true });
  });
});
