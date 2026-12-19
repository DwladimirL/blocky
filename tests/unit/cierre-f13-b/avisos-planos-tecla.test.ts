// BL-T13-CIERRE-B: el aviso «Se soltó» con su cifra, el diagnóstico con la pieza suelta, el resumen del daño al volver, los planos con daño mal armado y la tecla N.
import { describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { DESCRIPCION_ACCIONES, EVENTO_ABRIR_CLIMA, type BotonEntrada } from '../../../src/contratos/entrada';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Telemetria } from '../../../src/contratos/fisica';
import { FORMATO_GRAFO, VERSION_GRAFO, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { diagnosticarPrueba, reiniciarDiagnosticoDePrueba } from '../../../src/diagnostico/diagnostico';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada, tablasDeTeclas } from '../../../src/entrada/entrada';
import { QUE_HACER_SE_SOLTO, textoSeSolto } from '../../../src/manejo/prueba';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { textoFilaDano, textoPlacaDano } from '../../../src/ui/resumen-dano';
import { leerGrafo, motivoDanosDescartados } from '../../../src/vehiculo/serializacion';

const cat = cargarCatalogo(CATALOGO_F13);
const def = cat.obtener;

describe('«Se soltó» con su cifra (A9 de BL-P11)', () => {
  it('nombra la pieza, el golpe y lo que aguanta la unión, en N, y cuánto la pasó', () => {
    const t = textoSeSolto('el Brazo', 5200, 4500);
    expect(t).toBe(`Se soltó el Brazo: golpe de 5200 N. Su unión aguanta 4500 N y el golpe la pasó un 16 %. ${QUE_HACER_SE_SOLTO}`);
    // Desde 5 cifras, con espacio por miles, como el resumen del daño y la hoja.
    expect(textoSeSolto('el Frente', 442691, 120000)).toMatch(/^Se soltó el Frente: golpe de 442 691 N\. Su unión aguanta 120 000 N y el golpe la pasó un 269 %\./);
    expect(t).toMatch(/ N\./);
    // Sin cifra, el texto de respaldo (nunca «0 N»).
    expect(textoSeSolto('x', 0, 100)).not.toMatch(/0 N/);
  });
});

describe('diagnóstico de la prueba con lo que se soltó', () => {
  it('la pieza golpeada va en rojo, con su cifra (golpe contra capacidad) y como causante; lo que colgaba, en rojo', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    const [a, b] = [g.piezas[0]!.uid, g.piezas[1]!.uid];
    const telemetria: Telemetria = {
      velocidadKmh: 0,
      altitudM: 0,
      aceleracionG: 0,
      inclinacionGrados: 0,
      tiempoPasoMs: 1,
      soltadas: [{ pieza: a, uniones: ['u'], fuerzaN: 150_000, capacidadN: 120_000, cuelga: [a, b] }],
    };
    reiniciarDiagnosticoDePrueba(g);
    const d = diagnosticarPrueba({ grafo: g, def, telemetria, hoja: calcularHojaCarro(g, def), acelerador: 0, tiempoMs: 0 });
    const m = d.marcadas.find((x) => x.uid === a);
    expect(m?.nivel).toBe('rojo');
    expect(m?.uso).toBeCloseTo(1.25, 6);
    expect(m?.motivo).toMatch(/se soltó: golpe de 150.000 N contra 120.000 N que aguanta su unión/);
    expect(d.marcadas.find((x) => x.uid === b)?.nivel).toBe('rojo');
    expect(d.causantes.some((c) => c.uid === a)).toBe(true);
  });
});

describe('resumen del daño al volver al taller (Dano.md DA1/DA2/DA7)', () => {
  const resumen = {
    lineas: [
      { tipo: 'suelta' as const, pieza: 'm2', union: 'u2', cifra: { nombre: 'Golpe', valor: 144000, unidad: 'N', estimada: true, queLaMueve: 'x', decimales: 0 }, motivo: 'Golpe de 144 000 N contra 120 000 N que aguanta la unión' },
      { tipo: 'abollada' as const, pieza: 'm1', cifra: { nombre: 'Abolladura', valor: 69, unidad: '%', estimada: true, queLaMueve: 'y', decimales: 0 }, motivo: 'Golpe desde la mitad de lo que aguanta su unión' },
    ],
  };
  it('la placa cuenta uniones rotas y abolladas; sin daño no sale (DA7)', () => {
    expect(textoPlacaDano({ abolladuras: [{ pieza: 'm1', abolladura: 0.69, punto: [0, 0, 0] }], unionesRotas: ['u2'] }, resumen)).toBe('Daño de la prueba · 1 unión rota · 1 abollada');
    expect(textoPlacaDano({ abolladuras: [], unionesRotas: [] }, { lineas: [] })).toBeNull();
  });
  it('cada fila dice qué le pasó a la pieza y su cifra con unidad', () => {
    expect(textoFilaDano(resumen.lineas[0]!, 'Bloque')).toEqual({ titulo: 'Bloque · se soltó', cifra: 'rota · golpe 144 000 N > 120 000 N' });
    expect(textoFilaDano(resumen.lineas[1]!, 'Bloque')).toEqual({ titulo: 'Bloque · abollado', cifra: 'abollado · 69 % de su unión' });
  });
});

describe('planos con daño (D-121, pedido de BL-T13-CONTRATOS)', () => {
  const plano = (g: GrafoVehiculo) => JSON.stringify({ formato: FORMATO_GRAFO, version: VERSION_GRAFO, grafo: g });
  it('un daño mal armado se quita al abrir y el plano abre intacto en eso, con su aviso', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    (g.piezas[0] as { dano?: unknown }).dano = { abolladura: 5, punto: [0, 0, 0] };
    (g.uniones[0] as { rota?: unknown }).rota = 'si';
    const r = leerGrafo(plano(g), (t) => !!def(t));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo.piezas[0]!.dano).toBeUndefined();
    expect(r.grafo.uniones[0]!.rota).toBeUndefined();
    expect(r.danosDescartados).toEqual([g.piezas[0]!.uid, g.uniones[0]!.uid]);
    expect(motivoDanosDescartados(r)).toMatch(/se abren sin ese daño/);
    // El resto del plano igual que sin daño.
    const limpio = leerGrafo(plano(CARRO_EJEMPLO), (t) => !!def(t));
    expect(limpio.ok && limpio.grafo).toEqual(r.grafo);
  });
  it('un daño bien armado se conserva y no avisa', () => {
    const g: GrafoVehiculo = structuredClone(CARRO_EJEMPLO);
    g.piezas[0]!.dano = { abolladura: 0.4, punto: [0, 0.1, 0.2] };
    g.uniones[0]!.rota = true;
    const r = leerGrafo(plano(g), (t) => !!def(t));
    expect(r.ok && r.grafo.piezas[0]!.dano).toEqual({ abolladura: 0.4, punto: [0, 0.1, 0.2] });
    expect(r.ok && r.grafo.uniones[0]!.rota).toBe(true);
    expect(motivoDanosDescartados(r)).toBe('');
  });
});

describe('tecla N: abrir la hoja «Clima y terreno» (BL-P11)', () => {
  it('N en la prueba pulsa `abrirClima` y avisa con su evento; en el taller no', () => {
    expect(tablasDeTeclas().manejo.KeyN).toEqual({ boton: 'abrirClima' });
    expect(tablasDeTeclas().taller.KeyN).toBeUndefined();
    const e = new EstadoEntrada();
    const vistos: BotonEntrada[] = [];
    e.alPulsarBoton = (b) => vistos.push(b);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('KeyN', true);
    expect(e.leer(1).pulsados.abrirClima).toBe(true);
    expect(vistos).toEqual(['abrirClima']);
    expect(EVENTO_ABRIR_CLIMA).toBe('bl:abrir-clima');
  });
  it('la hoja «?» de la prueba la lista con su descripción', () => {
    expect(DESCRIPCION_ACCIONES.abrirClima.texto).toBe('Abrir o cerrar Clima y terreno');
    const fila = hojaDeAtajos('prueba').flatMap((g) => g.filas).find((f) => f.accion === 'abrirClima');
    expect(fila?.teclas.join(' ')).toMatch(/N/);
  });
});
