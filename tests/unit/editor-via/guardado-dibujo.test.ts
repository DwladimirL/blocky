// F8 (BL-T8-EDITOR-VIA): la vía se guarda en su propia base IndexedDB (ida y vuelta igual, un plano de antes carga igual),
// se dibuja en pocas mallas (los tramos que no guían, discontinuos y aparte) y las teclas del modo «Vía» pasan por la entrada.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { OVALO_EJEMPLO, VIA_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { PLANO_EJEMPLO } from '../../../src/contratos/ejemplos/planos';
import { FORMATO_VIA, leerVia, serializarVia, TECLAS_VIA, validarVia, type Via } from '../../../src/contratos/rieles';
import { AlmacenVias, BASE_VIAS, idViaDeEscenario } from '../../../src/rieles/almacen';
import { AlmacenPlanos } from '../../../src/planos/almacen';
import { armarGeometriaVia, DIBUJO_VIA } from '../../../src/render/via';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { leerGrafo } from '../../../src/vehiculo/serializacion';
import { cargarCatalogo } from '../../../src/catalogo';

describe('guardar la vía aparte de los planos', () => {
  it('ida y vuelta: guardar y cargar da la misma vía (óvalo y trazo libre)', async () => {
    const a = new AlmacenVias();
    for (const v of [OVALO_EJEMPLO, VIA_LIBRE_EJEMPLO]) {
      const g = await a.guardar(idViaDeEscenario(v.id), v);
      expect(g.via.formato).toBe(FORMATO_VIA);
      expect(await a.cargar(idViaDeEscenario(v.id))).toEqual(v);
      // La forma guardada es la del contrato: `leerVia` la acepta tal cual.
      expect(leerVia(serializarVia(v))).toEqual({ ok: true, via: v });
    }
    expect((await a.listar()).length).toBeGreaterThanOrEqual(2);
  });

  it('volver a guardar con el mismo id reemplaza y conserva la fecha de creación', async () => {
    const a = new AlmacenVias();
    const id = idViaDeEscenario('suelo');
    const g1 = await a.guardar(id, OVALO_EJEMPLO);
    const menos: Via = { ...OVALO_EJEMPLO, tramos: OVALO_EJEMPLO.tramos.slice(0, 3) };
    await new Promise((r) => setTimeout(r, 5));
    const g2 = await a.guardar(id, menos);
    expect(g2.creado).toBe(g1.creado);
    expect((await a.cargar(id))!.tramos).toHaveLength(3);
    await a.borrar(id);
    expect(await a.cargar(id)).toBeUndefined();
  });

  it('su base es otra: un plano guardado antes carga igual con la vía al lado', async () => {
    const planos = new AlmacenPlanos();
    await planos.guardar(structuredClone(PLANO_EJEMPLO));
    const vias = new AlmacenVias();
    await vias.guardar('x', OVALO_EJEMPLO);
    const p = await planos.cargar(PLANO_EJEMPLO.id);
    expect(p).toEqual(PLANO_EJEMPLO);
    const def = cargarCatalogo().obtener;
    expect(leerGrafo(p!.vehiculo, (t) => !!def(t)).ok).toBe(true);
    expect(BASE_VIAS).not.toBe('blocky');
    const bases = await indexedDB.databases();
    expect(bases.map((b) => b.name)).toContain(BASE_VIAS);
  });
});

describe('dibujo de la vía', () => {
  it('toda la vía son cuatro capas de triángulos; un tramo que no guía va a la capa discontinua, con huecos', () => {
    const g = armarGeometriaVia(OVALO_EJEMPLO.tramos);
    expect(g.noGuia).toHaveLength(0);
    for (const capa of [g.balasto, g.durmientes, g.rieles]) expect(capa.length % 9).toBe(0);
    expect(g.rieles.length).toBeGreaterThan(0);
    const recto = OVALO_EJEMPLO.tramos.find((t) => t.id === 'b')!;
    const lleno = armarGeometriaVia([recto]);
    const roto = armarGeometriaVia([recto], new Set(['b']));
    expect(roto.rieles).toHaveLength(0);
    expect(roto.noGuia.length).toBeGreaterThan(0);
    expect(roto.noGuia.length).toBeLessThan(lleno.rieles.length);
    // Durmientes cada DIBUJO_VIA.pasoDurmienteM.
    expect(lleno.durmientes.length / 18).toBe(Math.ceil(2 / DIBUJO_VIA.pasoDurmienteM - 0.5));
  });

  it('200 tramos se arman de una vez en pocos ms (criterio 15, sin medir en el teléfono)', () => {
    const tramos = Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, forma: { tipo: 'recto' as const, largoM: 2 }, posicion: [0, 0, 2 * i] as [number, number, number], rumboGrados: 0 }));
    expect(validarVia({ id: 'v', nombre: 'v', tramos })).toEqual([]);
    const t0 = performance.now();
    const g = armarGeometriaVia(tramos);
    const ms = performance.now() - t0;
    expect(g.rieles.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(500);
  });
});

describe('teclas del modo «Vía» (TECLAS_VIA)', () => {
  it('con el modo abierto, las teclas del contrato dan sus acciones; cerrado, el taller sigue igual', () => {
    const e = new EstadoEntrada();
    const pulsa = (codigo: string) => {
      e.procesarTecla(codigo, true);
      const a = e.leer(0);
      e.procesarTecla(codigo, false);
      e.leer(1);
      return a.pulsados;
    };
    expect(pulsa('KeyR').rotar).toBe(true);
    expect(pulsa('KeyV').modoVia).toBe(true);
    e.fijarModoVia(true);
    for (const [boton, teclas] of Object.entries(TECLAS_VIA)) for (const t of teclas) expect(pulsa(t)[boton as keyof ReturnType<typeof pulsa>]).toBe(true);
    expect(pulsa('KeyR').rotar).toBe(false);
    expect(pulsa('BracketRight').siguientePunto).toBe(true);
    e.fijarModoVia(false);
    expect(pulsa('Enter').colocar).toBe(true);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tren' });
    expect(pulsa('KeyV').modoVia).toBe(true);
  });

  it('abrir o cerrar el modo suelta lo que estaba apretado (los ejes vuelven a 0)', () => {
    const e = new EstadoEntrada();
    e.fijarModoVia(true);
    e.procesarTecla('KeyA', true);
    expect(e.leer(0).ejes.camaraX).toBe(-1);
    e.fijarModoVia(false);
    expect(e.leer(1).ejes.camaraX).toBe(0);
  });
});
