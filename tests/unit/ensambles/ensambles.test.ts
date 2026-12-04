// BL-T6-ENSAMBLES (D-48, criterios 8, 9, 10 y 12 de F6): guardar varias piezas como ensamble y montarlo como copia en otra creación.
import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import { ensambleBienFormado, leerEnsamble } from '../../../src/contratos/ensambles';
import { CARRO_EJEMPLO, ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO, LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { logicaBienFormada } from '../../../src/contratos/logica';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { AlmacenEnsambles, calcularMontaje, guardarEnsamble, MONTAR_ENSAMBLE, montarEnsamble, montarEnVacio, textoArchivoEnsamble } from '../../../src/ensambles';
import { planTren } from '../../../src/fisica/tren-motriz';
import { cifrasMotor } from '../../../src/stats/motor';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { configsDeMotores } from '../../../src/ensambles/guardar';
import { masaKg } from '../../../src/vehiculo/geometria';

const def = cargarCatalogo().obtener;
const existe = (t: string) => def(t) !== undefined;

const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const pieza = (uid: string, tipo: string, posicion: [number, number, number], extra: Partial<PiezaColocada> = {}): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: true, ...extra });

/** Un motor de 6 cilindros más grande que el de fábrica: así las cifras prueban que viaja la configuración de la pieza, no la del catálogo. */
const MOTOR_6: ConfiguracionMotorCilindros = {
  material: 'aluminio',
  cilindros: [0, 1, 2, 3, 4, 5].map((i) => ({ posicionMm: 60 + i * 70, anguloBancadaGrados: 0, diametroMm: 90, carreraMm: 86 })),
};

/** Carro de origen: tres bloques, el motor sobre el del medio, la caja detrás del motor y el tanque delante, cableado al motor. */
const CARRO_ORIGEN: GrafoVehiculo = {
  nombre: 'Carro de origen',
  piezas: [
    pieza('b1', 'bloque', [0, 0.25, 0]),
    pieza('b2', 'bloque', [0, 0.25, -0.5]),
    pieza('b3', 'bloque', [0, 0.25, 0.5]),
    pieza('m1', 'motor-cilindros', [0, 0.75, 0], { motor: MOTOR_6, nombre: 'Motor' }),
    pieza('c1', 'caja-cambios', [0, 0.75, -0.5]),
    pieza('t1', 'tanque-combustible', [0, 0.65, 0.5]),
  ],
  uniones: [fija('u1', 'b1', 'z-', 'b2', 'z+'), fija('u2', 'b1', 'z+', 'b3', 'z-'), fija('u3', 'b1', 'y+', 'm1', 'base'), fija('u4', 'm1', 'z-', 'c1', 'entrada'), fija('u5', 'b3', 'y+', 't1', 'base')],
  cables: [{ uid: 'k1', desde: 't1', hasta: 'm1' }],
  controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }],
};

function guardado(grafo: GrafoVehiculo, uids: string[], nombre = 'Motor y caja') {
  const r = guardarEnsamble(grafo, def, uids, nombre);
  if (!r.ok) throw new Error(r.motivo);
  return r.ensamble;
}

const indiceMontaje = (e: ReturnType<typeof guardado>, tipo: string) => e.montaje.findIndex((m) => m.tipo === tipo);
const punto = (tipo: string, id: string) => def(tipo)!.puntosUnion.findIndex((p) => p.id === id);

describe('guardarEnsamble', () => {
  const e = guardado(CARRO_ORIGEN, ['m1', 'c1']);

  it('lleva las piezas elegidas con sus uniones de adentro, su lógica y su control, al origen, y no cambia el grafo', () => {
    const antes = structuredClone(CARRO_ORIGEN);
    guardado(CARRO_ORIGEN, ['m1', 'c1']);
    expect(CARRO_ORIGEN).toEqual(antes);
    expect(ensambleBienFormado(e)).toBe(true);
    const g = e.contenido.grafo;
    expect(g.piezas.map((p) => p.uid).sort()).toEqual(['c1', 'm1']);
    expect(g.uniones.map((u) => u.uid)).toEqual(['u4']);
    expect(g.cables).toEqual([]);
    expect(g.controles).toEqual([{ pieza: 'm1', accion: 'acelerar', invertir: false }]);
    // Centro de la caja de las dos piezas en el origen: el motor (z de −0,25 a 0,25) y la caja (z de −0,75 a −0,25) → centro en z = −0,25.
    expect(g.piezas.find((p) => p.uid === 'm1')!.posicion).toEqual([0, 0, 0.25]);
    expect(g.piezas.find((p) => p.uid === 'c1')!.posicion).toEqual([0, 0, -0.25]);
    expect(g.piezas.find((p) => p.uid === 'm1')!.motor).toEqual(MOTOR_6);
  });

  it('propone los puntos de montaje: por donde tocaba al resto, el eje de salida libre y la entrada de combustible', () => {
    expect(e.montaje).toContainEqual({ pieza: 'm1', punto: punto('motor-cilindros', 'base'), tipo: 'montaje' });
    expect(e.montaje).toContainEqual({ pieza: 'c1', punto: punto('caja-cambios', 'salida'), tipo: 'eje-salida' });
    expect(e.montaje.filter((m) => m.tipo === 'combustible').map((m) => m.pieza)).toEqual(['m1']);
    expect(new Set(e.montaje.map((m) => `${m.pieza}|${m.punto}`)).size).toBe(e.montaje.length);
  });

  it('un motor solo propone su cigüeñal como eje de salida', () => {
    const solo = guardado(CARRO_ORIGEN, ['m1'], 'Motor solo');
    const ejes = solo.montaje.filter((m) => m.tipo === 'eje-salida');
    expect(ejes).toHaveLength(1);
    expect(['z+', 'z-']).toContain(def('motor-cilindros')!.puntosUnion[ejes[0]!.punto]!.id);
  });

  it('masa y cifras principales con unidad: las del motor ajustado', () => {
    const esperada = CARRO_ORIGEN.piezas.filter((p) => p.uid === 'm1' || p.uid === 'c1').reduce((m, p) => m + masaKg(def(p.tipo)!, p), 0);
    expect(e.masaKg).toBeCloseTo(esperada, 1);
    const par = e.cifras.find((c) => c.clave === 'parMotor')!;
    const pot = e.cifras.find((c) => c.clave === 'potenciaMotor')!;
    expect(par.unidad).toBe('N·m');
    expect(pot.unidad).toBe('kW');
    const h = cifrasMotor(CARRO_ORIGEN, def, { configs: { m1: MOTOR_6 } });
    expect(par.valor).toBeCloseTo(h.parMotor.valor!, 6);
    expect(pot.valor).toBeCloseTo(h.potenciaMotor.valor!, 6);
    for (const c of e.cifras) expect(c.unidad.trim()).not.toBe('');
  });

  it('sin nombre o sin piezas da el motivo', () => {
    expect(guardarEnsamble(CARRO_ORIGEN, def, ['m1'], '  ')).toEqual({ ok: false, motivo: 'ponle un nombre al ensamble' });
    expect(guardarEnsamble(CARRO_ORIGEN, def, ['nada'], 'X').ok).toBe(false);
  });
});

describe('montarEnsamble', () => {
  const e = guardado(CARRO_ORIGEN, ['m1', 'c1']);
  const base = indiceMontaje(e, 'montaje');
  // b5 (0,25 · 0,25 · −0,5) del carro de ejemplo: su cara de arriba está libre.
  const donde = { pieza: 'b5', punto: punto('bloque', 'y+'), montaje: base };

  it('cumple la firma del contrato', () => {
    expect(MONTAR_ENSAMBLE).toBe(montarEnsamble);
  });

  it('inserta una copia con uids nuevos, unida por su punto de montaje, sin tocar el grafo destino', () => {
    const antes = structuredClone(CARRO_EJEMPLO);
    const r = montarEnsamble(CARRO_EJEMPLO, def, e, donde);
    expect(CARRO_EJEMPLO).toEqual(antes);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.piezas).toHaveLength(2);
    const viejos = new Set(CARRO_EJEMPLO.piezas.map((p) => p.uid));
    for (const uid of r.piezas) expect(viejos.has(uid)).toBe(false);
    const g = r.grafo;
    const motor = g.piezas.find((p) => r.piezas.includes(p.uid) && p.tipo === 'motor-cilindros')!;
    const caja = g.piezas.find((p) => r.piezas.includes(p.uid) && p.tipo === 'caja-cambios')!;
    expect(motor.posicion).toEqual([0.25, 0.75, -0.5]);
    expect(caja.posicion).toEqual([0.25, 0.75, -1]);
    expect(g.uniones).toContainEqual(expect.objectContaining({ tipo: 'fija', a: { pieza: 'b5', punto: 'y+' }, b: { pieza: motor.uid, punto: 'base' } }));
    expect(g.uniones).toContainEqual(expect.objectContaining({ a: { pieza: motor.uid, punto: 'z-' }, b: { pieza: caja.uid, punto: 'entrada' } }));
    expect(g.controles).toContainEqual({ pieza: motor.uid, accion: 'acelerar', invertir: false });
    // «Motor» no existe en el carro de ejemplo: la copia conserva su nombre.
    expect(motor.nombre).toBe('Motor');
    // Solo cambia por el modelo: aplicar el grafo es un paso de deshacer.
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    m.aplicarCambio(g);
    expect(m.vista.piezas).toHaveLength(CARRO_EJEMPLO.piezas.length + 2);
    m.deshacer();
    expect(m.vista).toEqual(CARRO_EJEMPLO);
  });

  it('cambiar el ensamble guardado después no cambia lo ya montado (es copia)', () => {
    const copia = structuredClone(e);
    const r = montarEnsamble(CARRO_EJEMPLO, def, copia, donde);
    if (!r.ok) throw new Error(r.motivo);
    const montado = structuredClone(r.grafo);
    copia.contenido.grafo.piezas[0]!.motor = { material: 'acero', cilindros: [] };
    copia.contenido.grafo.piezas[0]!.posicion = [9, 9, 9];
    copia.contenido.grafo.uniones.length = 0;
    expect(r.grafo).toEqual(montado);
  });

  it('si no encaja (choca), da fantasma rojo con motivo y el grafo no cambia', () => {
    const antes = structuredClone(CARRO_EJEMPLO);
    // Sobre b1, la caja (detrás del motor) cae encima de la batería.
    const r = montarEnsamble(CARRO_EJEMPLO, def, e, { pieza: 'b1', punto: punto('bloque', 'y+'), montaje: base });
    expect(r).toEqual({ ok: false, fantasma: true, motivo: expect.stringMatching(/^choca con/) });
    expect(CARRO_EJEMPLO).toEqual(antes);
    // El cálculo devuelve igual el fantasma para dibujarlo en rojo.
    const c = calcularMontaje(CARRO_EJEMPLO, def, e, { pieza: 'b1', punto: punto('bloque', 'y+'), montaje: base });
    expect(c.ok).toBe(false);
    expect(c.fantasma!.piezas).toHaveLength(CARRO_EJEMPLO.piezas.length + 2);
  });

  it('un punto ocupado o que no admite la unión tampoco se aplica', () => {
    const ocupado = montarEnsamble(CARRO_EJEMPLO, def, e, { pieza: 'b3', punto: punto('bloque', 'y+'), montaje: base });
    expect(ocupado).toMatchObject({ ok: false, fantasma: true, motivo: expect.stringContaining('ocupado') });
    const rueda = montarEnsamble(CARRO_EJEMPLO, def, e, { pieza: 'r1', punto: 0, montaje: base });
    expect(rueda).toMatchObject({ ok: false, fantasma: true });
  });

  it('−15° y +15° giran la copia sobre la normal del punto', () => {
    const r = calcularMontaje(CARRO_EJEMPLO, def, e, { pieza: 'b5', punto: punto('bloque', 'y+'), montaje: base }, 90);
    expect(r.ok).toBe(true);
    const motor = r.fantasma!.piezas.find((p) => r.piezas.includes(p.uid) && p.tipo === 'motor-cilindros')!;
    expect(motor.rotacion[1]).toBeCloseTo(90, 3);
  });

  it('pieza faltante: un ensamble que nombra una pieza que ya no existe se monta igual y la marca', () => {
    const l = leerEnsamble(JSON.parse(JSON.stringify(ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO)), existe);
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    expect(l.faltantes).toEqual(['v1']);
    const c = calcularMontaje(CARRO_EJEMPLO, def, l.ensamble, { pieza: 'b5', punto: punto('bloque', 'y+'), montaje: 0 });
    expect(c.ok).toBe(true);
    expect(c.faltantes).toHaveLength(1);
    const hueco = c.fantasma!.piezas.find((p) => p.uid === c.faltantes[0])!;
    expect(hueco.tipo).toBe('pieza-retirada');
    // Se carga como «pieza faltante» al leer el plano, sin tumbarlo.
    const ida = leerGrafo(JSON.parse(aTexto(c.fantasma!)), existe);
    expect(ida.ok && ida.faltantes).toEqual([hueco.uid]);
  });

  it('el ejemplo del contrato («Motor y caja») encaja por su eje de salida', () => {
    const c = calcularMontaje(CARRO_EJEMPLO, def, ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, { pieza: 'b5', punto: punto('bloque', 'y+'), montaje: 0 });
    expect(c.ok).toBe(true);
    expect(c.encajan).toContain(0);
  });

  it('un plano con un ensamble montado se guarda y se carga igual (criterio 12)', () => {
    const r = montarEnsamble(CARRO_EJEMPLO, def, e, donde);
    if (!r.ok) throw new Error(r.motivo);
    const l = leerGrafo(JSON.parse(aTexto(r.grafo)), existe);
    expect(l.ok && l.grafo).toEqual(r.grafo);
  });
});

describe('la lógica viaja con el ensamble', () => {
  const destinoConLogica: GrafoVehiculo = {
    ...CARRO_EJEMPLO,
    logica: { modos: ['normal'], bloques: [{ id: 'tecla2', tipo: 'tecla', parametros: { grupo: 1, modo: 'mantenida' }, entradas: [] }, { id: 'abre', tipo: 'mandar-pieza', parametros: { pieza: 'm1', orden: 'acelerar', intensidad: 1 }, entradas: ['tecla2'] }] },
  };
  const origen: GrafoVehiculo = { ...VEHICULO_CON_ALETA_EJEMPLO, logica: LOGICA_DOS_MODOS_EJEMPLO };

  it('al guardar se queda con las reglas que solo nombran sus piezas', () => {
    const e = guardado(origen, ['a1', 'b7'], 'Aleta');
    const l = e.contenido.grafo.logica!;
    expect(l.bloques.map((b) => b.id)).toEqual(LOGICA_DOS_MODOS_EJEMPLO.bloques.map((b) => b.id));
    expect(l.modos).toEqual(['normal', 'sport']);
    // Sin la aleta, ninguna regla viaja.
    expect(guardado(origen, ['b7'], 'Placa').contenido.grafo.logica).toBeUndefined();
  });

  it('al montar se copia con los uids nuevos y los ids de bloque que chocan cambian, con sus entradas', () => {
    const e = guardado(origen, ['a1', 'b7'], 'Aleta');
    const ap = def('bisagra-motor')!.puntosUnion.findIndex((p) => p.id === 'base');
    const i = e.montaje.findIndex((m) => m.pieza === 'a1' && m.punto === ap);
    expect(i).toBeGreaterThanOrEqual(0);
    const r = montarEnsamble(destinoConLogica, def, e, { pieza: 'b5', punto: punto('bloque', 'y+'), montaje: i });
    if (!r.ok) throw new Error(r.motivo);
    const l = r.grafo.logica!;
    expect(logicaBienFormada(l)).toBe(true);
    expect(l.modos).toEqual(['normal', 'sport']);
    const aleta = r.grafo.piezas.find((p) => r.piezas.includes(p.uid) && p.tipo === 'bisagra-motor')!;
    expect(aleta.uid).not.toBe('a1');
    const nuevos = l.bloques.slice(destinoConLogica.logica!.bloques.length);
    expect(nuevos.filter((b) => b.tipo === 'mover-actuador').map((b) => (b.parametros as { pieza: string }).pieza)).toEqual([aleta.uid, aleta.uid]);
    const t = nuevos.find((b) => b.tipo === 'tecla')!;
    expect(t.id).not.toBe('tecla2');
    expect(nuevos.find((b) => b.tipo === 'o')!.entradas[0]).toBe(t.id);
    // La lógica del destino sigue igual.
    expect(l.bloques.slice(0, 2)).toEqual(destinoConLogica.logica!.bloques);
  });
});

describe('criterio 9: el motor de un carro en otro y en el banco, mismas cifras', () => {
  const e = guardado(CARRO_ORIGEN, ['m1', 'c1']);
  const cifras = (g: GrafoVehiculo) => cifrasMotor(g, def, { configs: configsDeMotores(g, def) });
  const deMotor = (g: GrafoVehiculo, uid: string) => planTren(g, def).motores.find((m) => m.uid === uid)!.resultado;

  it('mismo par máximo, potencia y curva en el carro de origen, en otro carro y en el banco', () => {
    const origen = cifras(CARRO_ORIGEN);
    const otro = montarEnsamble(CARRO_EJEMPLO, def, e, { pieza: 'b5', punto: punto('bloque', 'y+'), montaje: indiceMontaje(e, 'montaje') });
    const banco = montarEnVacio({ nombre: 'Banco', piezas: [], uniones: [], cables: [], controles: [] }, def, e);
    if (!otro.ok || !banco.ok) throw new Error('no se montó');
    for (const g of [otro.grafo, banco.grafo]) {
      const h = cifras(g);
      expect(h.parMotor.valor).toBeCloseTo(origen.parMotor.valor!, 9);
      expect(h.potenciaMotor.valor).toBeCloseTo(origen.potenciaMotor.valor!, 9);
      expect(h.rpmMotor.valor).toBeCloseTo(origen.rpmMotor.valor!, 9);
    }
    const mo = deMotor(CARRO_ORIGEN, 'm1');
    const mOtro = deMotor(otro.grafo, otro.piezas.find((u) => otro.grafo.piezas.find((p) => p.uid === u)!.tipo === 'motor-cilindros')!);
    const mBanco = deMotor(banco.grafo, banco.piezas.find((u) => banco.grafo.piezas.find((p) => p.uid === u)!.tipo === 'motor-cilindros')!);
    for (const m of [mOtro, mBanco]) {
      expect(m.parMaxNm).toBeCloseTo(mo.parMaxNm, 9);
      expect(m.potenciaKW).toBeCloseTo(mo.potenciaKW, 9);
      expect(JSON.stringify((m as { curva?: unknown }).curva)).toBe(JSON.stringify((mo as { curva?: unknown }).curva));
    }
    // En el banco queda apoyado en el suelo.
    const motorBanco = banco.grafo.piezas.find((p) => p.tipo === 'motor-cilindros')!;
    expect(motorBanco.posicion[1]).toBeCloseTo(0.25, 6);
  });
});

describe('biblioteca de ensambles (IndexedDB aparte de los planos y .json)', () => {
  it('guarda, lista con sus fichas, carga, renombra, duplica y borra', async () => {
    const a = new AlmacenEnsambles(existe, indexedDB);
    const e = guardado(CARRO_ORIGEN, ['m1', 'c1']);
    await a.guardar(e);
    const lista = await a.listar();
    const f = lista.find((x) => x.id === e.id)!;
    expect(f).toMatchObject({ nombre: 'Motor y caja', piezas: 2, puntosMontaje: e.montaje.length, faltantes: [] });
    expect((await a.cargar(e.id))!.ensamble).toEqual(e);
    expect(await a.renombrar(e.id, 'Motor 6')).toEqual({ ok: true });
    const d = await a.duplicar(e.id);
    expect(d!.nombre).toBe('Motor 6 (copia)');
    expect(await a.renombrar(d!.id, 'motor 6')).toEqual({ ok: false, motivo: 'ya hay un ensamble «Motor 6»' });
    await a.borrar(e.id);
    await a.borrar(d!.id);
    expect((await a.listar()).some((x) => x.id === e.id || x.id === d!.id)).toBe(false);
    // Los planos viven en otra base: la de ensambles no los toca.
    const bases = await indexedDB.databases();
    expect(bases.map((b) => b.name)).toContain('blocky-ensambles');
  });

  it('exportar e importar .json: ida y vuelta, con id nuevo y nombre libre', async () => {
    const a = new AlmacenEnsambles(existe, indexedDB);
    const e = guardado(CARRO_ORIGEN, ['m1', 'c1'], 'Ida y vuelta');
    await a.guardar(e);
    const texto = textoArchivoEnsamble(e);
    expect(JSON.parse(texto).formato).toBe('blocky.ensamble');
    const r = await a.importar(texto);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ensamble.id).not.toBe(e.id);
    expect(r.ensamble.nombre).toBe('Ida y vuelta (2)');
    expect(r.ensamble.contenido).toEqual(e.contenido);
    expect(r.ensamble.montaje).toEqual(e.montaje);
  });

  it('importar algo que no es un ensamble no cambia nada y da el motivo', async () => {
    const a = new AlmacenEnsambles(existe, indexedDB);
    const antes = (await a.listar()).length;
    expect(await a.importar('{"formato":"blocky.vehiculo"}')).toEqual({ ok: false, motivo: 'no es un ensamble de Blocky' });
    expect(await a.importar('no es json')).toEqual({ ok: false, motivo: 'el archivo no es JSON válido' });
    expect((await a.listar()).length).toBe(antes);
  });

  it('lectura tolerante: el ensamble con una pieza que ya no existe se importa y su ficha la nombra', async () => {
    const a = new AlmacenEnsambles(existe, indexedDB);
    const r = await a.importar(textoArchivoEnsamble(ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.faltantes).toEqual(['pieza-retirada']);
    expect((await a.listar()).find((x) => x.id === r.ensamble.id)!.faltantes).toEqual(['pieza-retirada']);
  });
});

describe('generalidad (criterio 10)', () => {
  it('src/ensambles no nombra ejemplos («reloj», «biela», «primera») ni tipos de pieza de un ejemplo', () => {
    const dir = 'src/ensambles';
    for (const { name: f } of readdirSync(dir, { withFileTypes: true })) {
      const t = readFileSync(`${dir}/${f}`, 'utf8');
      expect(t).not.toMatch(/reloj|biela|primera|Motor y caja/i);
    }
  });
});
