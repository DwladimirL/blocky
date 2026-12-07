// Cierre de la tanda 5 de F10: el espejo en vivo como filtro del modelo (un paso de deshacer), puntos de una pieza espejada, acciones F10 en la barra,
// teclas M, Alt y Ctrl + Mayús + D, y el interruptor del modo técnico en «Más».
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO, CARRO_GEMELAS_F10, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { accionesVacias } from '../../../src/contratos/entrada';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { aplicarEspejo, duplicarVolteado, puntosConEspejo } from '../../../src/editor/simetria';
import { EditorSeleccion, ordenarAccionesF10 } from '../../../src/editor/seleccion';
import { moverGrupo } from '../../../src/editor/grupo';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { cargasIniciales, repartirEnergia } from '../../../src/energia/red';
import { iniciarRapier, SimulacionVehiculo } from '../../../src/fisica/simulacion';
import { generarOrdenes } from '../../../src/manejo/ordenes';
import { accionDeDato, datoAccion, htmlBarraContextual, htmlMenuMas } from '../../../src/ui/barra-contextual';
import { puntosEnVehiculo, v3 } from '../../../src/vehiculo/geometria';
import { ModeloVehiculo, type FiltroCambio } from '../../../src/vehiculo/modelo';

const def = cargarCatalogo().obtener;
const filtro: FiltroCambio = (a, d) => {
  const r = aplicarEspejo(a, d, def);
  return r.ok ? { ok: true, grafo: r.grafo } : { ok: false, motivo: r.motivo ?? '' };
};

describe('espejo en vivo: el filtro del modelo', () => {
  it('mover una pieza con gemela mueve la gemela en espejo, en un solo paso de deshacer', () => {
    const m = new ModeloVehiculo(CARRO_GEMELAS_F10);
    m.ponerFiltro(filtro);
    const r = moverGrupo(m.grafo, def, ['k1'], [0, 0, 0.25]);
    m.aplicarCambio(r.grafo);
    const k1 = m.vista.piezas.find((p) => p.uid === 'k1')!;
    const k2 = m.vista.piezas.find((p) => p.uid === 'k2')!;
    expect(k2.posicion[2]).toBeCloseTo(k1.posicion[2], 6);
    expect(k2.posicion[0]).toBeCloseTo(-k1.posicion[0], 6);
    m.deshacer();
    expect(m.vista).toEqual(CARRO_GEMELAS_F10);
  });

  it('quitar con el espejo quita también la gemela; sin espejo, la otra pierde la marca', () => {
    const m = new ModeloVehiculo(CARRO_GEMELAS_F10);
    m.ponerFiltro(filtro);
    m.quitar('k1');
    expect(m.vista.piezas.some((p) => p.uid === 'k2')).toBe(false);
    const sin = new ModeloVehiculo(CARRO_GEMELAS_F10);
    sin.quitar('k1');
    expect(sin.vista.piezas.find((p) => p.uid === 'k2')!.gemela).toBeUndefined();
  });

  it('si el filtro rechaza, nada cambia y avisa el motivo', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    const avisos: string[] = [];
    m.ponerFiltro(() => ({ ok: false, motivo: 'choca' }), (t) => avisos.push(t));
    m.renombrar('otro');
    expect(m.vista.nombre).toBe(CARRO_EJEMPLO.nombre);
    expect(m.puedeDeshacer()).toBe(false);
    expect(m.ultimoRechazo).toBe('choca');
    expect(avisos).toEqual(['choca']);
  });

  it('cargar un plano no pasa por el filtro', () => {
    const m = new ModeloVehiculo();
    m.ponerFiltro(() => ({ ok: false, motivo: 'no' }));
    m.reemplazar(CARRO_EJEMPLO);
    expect(m.vista.piezas.length).toBe(CARRO_EJEMPLO.piezas.length);
  });
});

describe('puntos de una pieza espejada (pedido de SIMETRIA a geometria.ts)', () => {
  it('`puntosEnVehiculo` lee la marca: igual que `puntosConEspejo`', () => {
    const g = CARRO_GEMELAS_F10;
    const k2 = g.piezas.find((p) => p.uid === 'k2')!;
    const d = def(k2.tipo)!;
    const a = puntosEnVehiculo(d, k2).map((x) => [x.id, v3(x.posicion), v3(x.normal)]);
    const b = puntosConEspejo(d, k2).map((x) => [x.id, x.posicion, x.normal]);
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < 3; j++) expect((a[i]![1] as number[])[j]).toBeCloseTo((b[i]![1] as number[])[j]!, 6);
      for (let j = 0; j < 3; j++) expect((a[i]![2] as number[])[j]).toBeCloseTo((b[i]![2] as number[])[j]!, 6);
    }
  });
});

describe('física de una copia volteada', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });
  const vel = (g: GrafoVehiculo) => {
    const sim = new SimulacionVehiculo(g, def, ESCENARIO_EJEMPLO);
    let carga = cargasIniciales(g, def);
    let v = 0;
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    for (let i = 0; i < 120; i++) {
      const o = generarOrdenes(a, g, def, i);
      const r = repartirEnergia(g, def, o, carga, 1 / 60);
      carga = r.cargaWh;
      v = sim.avanzar(o, r.reparto).telemetria.velocidadKmh;
    }
    return v;
  };
  it('un carro con las ruedas de un lado volteadas anda igual que el original', () => {
    const g = structuredClone(CARRO_EJEMPLO);
    const medio = { ...g, piezas: g.piezas.filter((p) => p.uid !== 'r2' && p.uid !== 'r4'), uniones: g.uniones.filter((u) => u.uid !== 'u9' && u.uid !== 'u11'), controles: g.controles.filter((c) => c.pieza !== 'r2' && c.pieza !== 'r4') };
    const r = duplicarVolteado(medio, def, ['r1', 'r3']);
    expect(r.ok).toBe(true);
    expect(vel(r.grafo)).toBeCloseTo(vel(g), 1);
  });
});

describe('acciones de F10 en la barra', () => {
  const editor = (g: GrafoVehiculo) => {
    const m = new ModeloVehiculo(g);
    const hechas: string[] = [];
    const sel = new EditorSeleccion(m, def, {
      contextoF10: () => ({ listas: ['espejo', 'duplicarVolteado', 'modoTecnico'], espejo: true }),
      accionF10: (id) => (hechas.push(id), { ok: true }),
    });
    return { sel, hechas };
  };

  it('«⇋ Espejo» primero en la barra (encendido) y «Volteado» junto a Duplicar; el resto de F10 en «Más», apagado lo de la tanda 6', () => {
    const { sel } = editor(CARRO_EJEMPLO);
    sel.elegir({ tipo: 'pieza', pieza: 'r1' });
    const a = sel.acciones();
    const barra = a.filter((x) => x.lugar === 'barra').map((x) => x.id);
    expect(barra[0]).toBe('espejo');
    expect(barra[barra.indexOf('duplicar') + 1]).toBe('duplicarVolteado');
    expect(a.find((x) => x.id === 'espejo')).toMatchObject({ activa: true, boton: 'espejo' });
    expect(a.find((x) => x.id === 'elegirTodo')).toMatchObject({ disponible: false, motivo: 'Llega en F10.' });
    expect(a.find((x) => x.id === 'modoTecnico')).toMatchObject({ disponible: true, lugar: 'mas' });
  });

  it('las acciones de F10 van a quien las hace; sin nada elegido, Espejo también', () => {
    const { sel, hechas } = editor(CARRO_EJEMPLO);
    expect(sel.aplicarAccion('espejo').ok).toBe(true);
    sel.elegir({ tipo: 'pieza', pieza: 'r1' });
    sel.aplicarAccion('duplicarVolteado');
    expect(hechas).toEqual(['espejo', 'duplicarVolteado']);
  });

  it('sin el contexto de F10, la barra es la de F9', () => {
    const m = new ModeloVehiculo(CARRO_EJEMPLO);
    const sel = new EditorSeleccion(m, def);
    sel.elegir({ tipo: 'pieza', pieza: 'r1' });
    expect(sel.acciones().some((x) => x.id === 'espejo')).toBe(false);
  });

  it('`ordenarAccionesF10` deja Volteado en «Más» si Duplicar no está en la barra', () => {
    const r = ordenarAccionesF10([
      { id: 'duplicarVolteado', etiqueta: 'Volteado', herramienta: null, disponible: true, lugar: 'mas' },
      { id: 'quitar', etiqueta: 'Quitar', herramienta: null, disponible: true, lugar: 'barra' },
    ]);
    expect(r.find((x) => x.id === 'duplicarVolteado')!.lugar).toBe('mas');
  });

  it('la barra pone `data-accion="volteado"` (Simetria.md) y «Más» el interruptor del modo técnico', () => {
    expect(datoAccion('duplicarVolteado')).toBe('volteado');
    expect(accionDeDato('volteado')).toBe('duplicarVolteado');
    const { sel } = editor(CARRO_EJEMPLO);
    sel.elegir({ tipo: 'pieza', pieza: 'r1' });
    expect(htmlBarraContextual(sel.acciones())).toContain('data-accion="volteado"');
    const mas = htmlMenuMas(sel.acciones());
    expect(mas).toContain('data-prueba="modo-tecnico"');
    expect(mas).toContain('role="switch"');
  });
});

describe('teclas de F10 (`TECLAS_F10`)', () => {
  it('Alt mantenido es `sinGrilla` mientras se mantiene; M es espejo; Ctrl + Mayús + D es Volteado y Ctrl + D sigue duplicando', () => {
    const e = new EstadoEntrada();
    e.procesarTecla('AltLeft', true, { ctrl: false, shift: false, alt: true });
    expect(e.leer(1).botones.sinGrilla).toBe(true);
    e.procesarTecla('AltLeft', false);
    expect(e.leer(2).botones.sinGrilla).toBe(false);
    e.procesarTecla('KeyM', true);
    expect(e.leer(3).pulsados.espejo).toBe(true);
    e.procesarTecla('KeyM', false);
    e.procesarTecla('KeyD', true, { ctrl: true, shift: true });
    const a = e.leer(4);
    expect(a.pulsados.duplicarVolteado).toBe(true);
    expect(a.pulsados.duplicar).toBe(false);
    e.procesarTecla('KeyD', true, { ctrl: true, shift: false });
    expect(e.leer(5).pulsados.duplicar).toBe(true);
  });
});
