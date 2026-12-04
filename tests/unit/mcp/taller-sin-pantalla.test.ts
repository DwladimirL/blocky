// BL-MCP: el taller y la prueba sin pantalla que usa el servidor MCP (tools/mcp/). Arma un carro con las mismas funciones del taller,
// lo prueba en la física real y comprueba que el plano exportado se vuelve a abrir igual.
import { describe, expect, it } from 'vitest';
import { PUERTA_EJEMPLO_JSON } from '../../../src/contratos/ejemplos/vehiculo';
import { probarVehiculo } from '../../../tools/mcp/prueba-sin-pantalla';
import { ErrorTaller, TallerSinPantalla } from '../../../tools/mcp/taller-sin-pantalla';

/** Chasis de 2 × 3 bloques, 4 ruedas, motor y batería cableada: el carro de la rebanada, armado pieza a pieza como lo haría el MCP. */
function armarCarro(t: TallerSinPantalla) {
  t.crearVehiculo('Carro MCP');
  const b1 = t.ponerPieza(undefined, { tipo: 'bloque' }).uid;
  const b2 = t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b1, punto: 'x-' } }).uid;
  const b3 = t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b1, punto: 'z-' } }).uid;
  const b4 = t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b3, punto: 'x-' } }).uid;
  const b5 = t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b3, punto: 'z-' } }).uid;
  const b6 = t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b5, punto: 'x-' } }).uid;
  for (const [pieza, punto] of [[b1, 'x+'], [b2, 'x-'], [b5, 'x+'], [b6, 'x-']] as const) t.ponerPieza(undefined, { tipo: 'rueda', en: { pieza, punto } });
  const m = t.ponerPieza(undefined, { tipo: 'motor-electrico', en: { pieza: b4, punto: 'y+' }, nombre: 'Motor' }).uid;
  const e = t.ponerPieza(undefined, { tipo: 'bateria', en: { pieza: b3, punto: 'y+' } }).uid;
  t.cablear(undefined, e, m);
  return { b1, b2, b3, b4, b5, b6, m, e };
}

describe('taller sin pantalla (BL-MCP)', () => {
  it('arma el carro pieza a pieza: uniones automáticas, controles por defecto y sin piezas sueltas', () => {
    const t = new TallerSinPantalla();
    armarCarro(t);
    const v = t.verVehiculo();
    expect(v.piezas).toHaveLength(12);
    expect(v.sueltas).toEqual([]);
    // b4 se une a b3 (al ponerlo) y a b2 (vecina que queda de frente): una unión extra automática.
    expect(v.uniones.length).toBeGreaterThanOrEqual(13);
    expect(v.controles.some((c) => c.accion === 'acelerar')).toBe(true);
    expect(v.cables).toHaveLength(1);
  });

  it('dice qué arreglar: punto ocupado, pieza que no existe, primera pieza enganchada', () => {
    const t = new TallerSinPantalla();
    t.crearVehiculo('x');
    expect(() => t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: 'b1', punto: 'x+' } })).toThrow(ErrorTaller);
    const b1 = t.ponerPieza(undefined, { tipo: 'bloque' }).uid;
    t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b1, punto: 'x+' } });
    expect(() => t.ponerPieza(undefined, { tipo: 'bloque', en: { pieza: b1, punto: 'x+' } })).toThrow(/no está libre/);
    expect(() => t.ponerPieza(undefined, { tipo: 'cohete-magico', en: { pieza: b1, punto: 'x-' } })).toThrow(/catálogo/);
    expect(() => t.ponerPieza(undefined, { tipo: 'bloque' })).toThrow(/punto libre/);
  });

  it('las stats salen con unidad, y «—» con motivo en lugar de 0', () => {
    const t = new TallerSinPantalla();
    armarCarro(t);
    const s = t.verStats();
    expect(s.cifras.length).toBeGreaterThan(3);
    for (const c of s.cifras) {
      expect(c.unidad).toBeTypeOf('string');
      expect(c.queLaMueve.length).toBeGreaterThan(0);
      if (c.valor === '—') expect(c.motivo).toBeTruthy();
    }
  });

  it('exporta un plano que el juego vuelve a abrir igual', () => {
    const t = new TallerSinPantalla();
    armarCarro(t);
    const texto = t.exportarPlano();
    const r = t.importarPlano(texto, 'copia');
    expect(r.piezas).toBe(12);
    expect(r.faltantes).toEqual([]);
    expect(t.verVehiculo('copia').uniones).toEqual(t.verVehiculo('carro-mcp').uniones);
  });

  it('la lógica entra por texto, con errores por línea si algo no existe', () => {
    const t = new TallerSinPantalla();
    armarCarro(t);
    const mal = t.fijarLogica(undefined, 'cuando tecla 1: Motorr a 1');
    expect(mal.ok).toBe(false);
    const bien = t.fijarLogica(undefined, 'cuando tecla 1: Motor a 1');
    expect(bien.ok).toBe(true);
    expect(t.verLogica().texto).toContain('Motor');
  });

  it('prueba el carro en la física real: acelera, mide y no toca el grafo (D-11)', async () => {
    const t = new TallerSinPantalla();
    armarCarro(t);
    const antes = t.exportarPlano();
    const r = await probarVehiculo(t.modelo().grafo, t.def, { duracionS: 5, guion: [{ desde: 0, hasta: 1 }, { desde: 1, acelerar: 1 }] });
    console.log('MCP carro 4 s a fondo:', r.resumen);
    expect(r.resumen.velocidadMaxKmh).toBeGreaterThan(20);
    expect(r.resumen.desplazamientoM![2]).toBeGreaterThan(5);
    expect(r.resumen.energiaWh.final).toBeLessThan(r.resumen.energiaWh.inicial);
    expect(r.muestras.length).toBeGreaterThanOrEqual(10);
    expect(t.exportarPlano()).toBe(antes);
  });

  it('no prueba un vehículo sin motor ni control, y dice por qué', async () => {
    const t = new TallerSinPantalla();
    t.crearVehiculo('ladrillo');
    t.ponerPieza(undefined, { tipo: 'bloque' });
    await expect(probarVehiculo(t.modelo().grafo, t.def, { duracionS: 1, guion: [] })).rejects.toThrow(/motor ni control/);
  });

  it('mueve un actuador por su grupo y por la lógica, y lo mide', async () => {
    const t = new TallerSinPantalla();
    t.importarPlano(JSON.stringify(PUERTA_EJEMPLO_JSON), 'puerta');
    const porBoton = await probarVehiculo(t.modelo().grafo, t.def, { duracionS: 3, guion: [{ desde: 0.5, pulsar: [1] }] });
    const a1 = porBoton.actuadoresFinal.find((a) => a.uid === 'a1')!;
    expect(a1.objetivo).toBe(90);
    expect(a1.posicion).toBeGreaterThan(80);
    t.nombrarPieza(undefined, 'a1', 'Puerta');
    const l = t.fijarLogica(undefined, 'cuando tecla 2: Puerta a 45°');
    expect(l.ok).toBe(true);
    const porLogica = await probarVehiculo(t.modelo().grafo, t.def, { duracionS: 3, guion: [{ desde: 0.5, pulsar: [2] }] });
    expect(porLogica.actuadoresFinal.find((a) => a.uid === 'a1')!.posicion).toBeCloseTo(45, -1);
  });
});
