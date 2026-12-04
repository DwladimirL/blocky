// BL-T4-TALLER (f) y (e): el HUD de mecanismos (posición en ° o m y si llegó, avisos con su cifra y pieza resaltada) y las medidas del banco.
import { describe, expect, it } from 'vitest';
import type { EstadoActuador } from '../../../src/contratos/fisica';
import { clavesDelPanel } from '../../../src/ui/claves-panel';
import {
  ESPERA_AVISO_MS,
  hayDatosMecanismos,
  htmlBanco,
  htmlMecanismos,
  infoActuadores,
  MAX_LINEAS_ACTUADOR,
  QUE_MUEVE_MECANISMO,
  SeguidorMecanismos,
  textoDeAvisosFisica,
} from '../../../src/ui/hud-mecanismos';
import { crearSeguidorAvisos, htmlHudVuelo } from '../../../src/ui/hud-vuelo';
import { calcularHojaCarro } from '../../../src/stats/carro';
import { def, puerta, puertaCon } from './ayudas';

const estado = (c: Partial<EstadoActuador> = {}): EstadoActuador => ({ uid: 'a1', unidad: 'grados', posicion: 0, objetivo: 90, velocidad: 0, esfuerzo: 0, esfuerzoMax: 200, llego: false, ...c });
const seguidor = (g = puerta()) => new SeguidorMecanismos(infoActuadores(g, def), new Map(g.piezas.map((p) => [p.uid, def(p.tipo)!.nombre])), textoDeAvisosFisica(g, def));

describe('líneas por actuador', () => {
  it('un actuador con grupo sale con su posición en °, su objetivo y si llegó', () => {
    const d = seguidor().leer({ actuadores: [estado({ posicion: 37.2, velocidad: 60, esfuerzo: 50 })] }, 0);
    expect(d.lineas).toHaveLength(1);
    const html = htmlMecanismos(d);
    expect(html).toContain('data-prueba="linea-actuador"');
    expect(html).toContain('data-grupo="1"');
    expect(html).toContain('data-llego="false"');
    expect(html).toContain('bl-cifra__unidad">°<');
    expect(html).toContain('en camino');
    expect(html).toMatch(/data-mueve="[^"]+/);
    const llego = htmlMecanismos(seguidor().leer({ actuadores: [estado({ posicion: 90, llego: true })] }, 0));
    expect(llego).toContain('llegó');
    expect(llego).toContain('data-llego="true"');
  });

  it('BL-MEC: una bisagra en giro continuo dice «girando · N rpm», no «→ objetivo · en camino»', () => {
    const g = puertaCon({ giro: { rpm: 15 } });
    const html = htmlMecanismos(seguidor(g).leer({ actuadores: [estado({ posicion: 400, objetivo: 400, velocidad: 90, esfuerzo: 20 })] }, 0));
    expect(html).toContain('girando');
    expect(html).toContain('bl-cifra__unidad">rpm<');
    expect(html).toContain('>15<');
    expect(html).not.toContain('en camino');
    expect(html).not.toContain('→');
    const quieta = htmlMecanismos(seguidor(g).leer({ actuadores: [estado({ posicion: 400, objetivo: 400, velocidad: 0, llego: true })] }, 0));
    expect(quieta).toContain('quieta');
    expect(quieta).toContain('data-giro="false"');
  });

  it('un pistón se lee en m con dos decimales', () => {
    const g = puerta();
    g.piezas.push({ uid: 'p9', tipo: 'piston', posicion: [1, 1, 1], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 2, modo: 'mantener', reposo: 0, activo: 0.5 } });
    const html = htmlMecanismos(seguidor(g).leer({ actuadores: [estado({ uid: 'p9', unidad: 'm', posicion: 0.2, objetivo: 0.5, esfuerzoMax: 2000 })] }, 0));
    expect(html).toContain('bl-cifra__unidad">m<');
    expect(html).toContain('0,2');
  });

  it('un actuador sin grupo no ocupa línea; sin telemetría de actuadores no hay nada que mostrar', () => {
    expect(seguidor(puertaCon({ grupo: null })).leer({ actuadores: [estado()] }, 0).lineas).toEqual([]);
    const vacio = seguidor().leer({}, 0);
    expect(hayDatosMecanismos(vacio)).toBe(false);
    expect(htmlMecanismos(vacio)).toBe('');
    expect(hayDatosMecanismos(undefined)).toBe(false);
  });

  it('con más de tres actuadores se muestran tres y «+N más»', () => {
    const g = puerta();
    for (let i = 0; i < 4; i++) g.piezas.push({ uid: `x${i}`, tipo: 'piston', posicion: [i, 2, 0], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 3, modo: 'alternar', reposo: 0, activo: 0.5 } });
    const estados = ['a1', 'x0', 'x1', 'x2', 'x3'].map((uid) => estado({ uid }));
    const d = seguidor(g).leer({ actuadores: estados }, 0);
    expect(d.lineas).toHaveLength(5);
    const html = htmlMecanismos(d);
    expect((html.match(/data-prueba="linea-actuador"/g) ?? []).length).toBe(MAX_LINEAS_ACTUADOR);
    expect(html).toContain('+2 más');
  });

  it('el nombre lleva número cuando hay dos piezas iguales', () => {
    const g = puerta();
    g.piezas.push({ uid: 'x1', tipo: 'bisagra-motor', posicion: [3, 1, 0], rotacion: [0, 0, 0], enGrilla: true });
    expect(infoActuadores(g, def).map((i) => i.nombre)).toEqual(['Bisagra con motor 1', 'Bisagra con motor 2']);
  });
});

describe('avisos', () => {
  it('«sin fuerza»: en rojo y en cuanto la física lo dice (la carga pide más de lo que da), con el texto de la física: nombre, N·m pedidos y N·m que hay; pieza resaltada y qué lo sube o lo baja', () => {
    const s = seguidor();
    // BL-T4-VISTA: una sola fuente. Con la carga bajo el máximo no hay aviso aunque el actuador esté a tope y quieto.
    expect(s.leer({ actuadores: [estado({ posicion: 38, esfuerzo: 200, esfuerzoPedido: 150 })] }, 0).avisos).toEqual([]);
    const atascado = estado({ posicion: 38, objetivo: 90, esfuerzo: 200, velocidad: 0, esfuerzoPedido: 248 });
    const d = s.leer({ actuadores: [atascado] }, 0);
    expect(d.avisos).toHaveLength(1);
    const a = d.avisos[0]!;
    expect(a).toMatchObject({ tipo: 'sin-fuerza', nivel: 'rojo', uid: 'a1' });
    expect(a.texto).toBe('Falta fuerza en Bisagra con motor: necesitas 248 N·m, tienes 200 N·m. Se queda donde llega.');
    expect(a.queLoMueve).toBe(QUE_MUEVE_MECANISMO['sin-fuerza']);
    expect(d.resaltadas).toContainEqual({ uid: 'a1', nivel: 'rojo' });
    const html = htmlMecanismos(d);
    expect(html).toContain('bl-alerta--rojo');
    expect(html).toContain('data-tipo="sin-fuerza"');
    expect(html).toContain('data-mueve="');
  });

  it('un mecanismo que se mueve, o que llegó, no avisa; y el aviso se apaga solo cuando vuelve a moverse', () => {
    const s = seguidor();
    s.leer({ actuadores: [estado({ esfuerzo: 200, esfuerzoPedido: 150 })] }, 0);
    expect(s.leer({ actuadores: [estado({ esfuerzo: 200, velocidad: 45, esfuerzoPedido: 150 })] }, 1000).avisos).toEqual([]);
    expect(s.leer({ actuadores: [estado({ posicion: 90, llego: true, esfuerzo: 10 })] }, 2000).avisos).toEqual([]);
  });

  it('«sin energía»: quieto, sin llegar y sin empujar, en amarillo', () => {
    const s = seguidor();
    s.leer({ actuadores: [estado({ esfuerzo: 0 })] }, 0);
    const d = s.leer({ actuadores: [estado({ esfuerzo: 0 })] }, ESPERA_AVISO_MS + 10);
    expect(d.avisos[0]).toMatchObject({ tipo: 'sin-energia', nivel: 'amarillo' });
    expect(d.avisos[0]!.texto).toBe('Bisagra con motor no recibe energía y se queda quieto: únelo con un cable a una batería.');
    expect(d.resaltadas).toContainEqual({ uid: 'a1', nivel: 'amarillo' });
  });

  it('«objetivo recortado»: si activo pide más que el recorrido y la física va al límite', () => {
    const g = puertaCon({ activo: 120 });
    const d = seguidor(g).leer({ actuadores: [estado({ objetivo: 90, posicion: 90, llego: true })] }, 0);
    expect(d.avisos[0]).toMatchObject({ tipo: 'objetivo-recortado', nivel: 'amarillo' });
    expect(d.avisos[0]!.texto).toBe('Bisagra con motor: el objetivo está fuera de su recorrido (de -90° a 90°); va hasta el límite.');
  });

  it('desde el 80 % del esfuerzo máximo la línea pasa a amarillo y la pieza se resalta', () => {
    const d = seguidor().leer({ actuadores: [estado({ esfuerzo: 170, velocidad: 30 })] }, 0);
    expect(d.lineas[0]!.nivel).toBe('amarillo');
    expect(d.resaltadas).toEqual([{ uid: 'a1', nivel: 'amarillo' }]);
    expect(seguidor().leer({ actuadores: [estado({ esfuerzo: 50, velocidad: 30 })] }, 0).resaltadas).toEqual([]);
  });

  it('el HUD de manejo de un vehículo sin motor de cilindros ni propulsor también lleva los mecanismos (aviso y línea)', () => {
    const g = puerta();
    const s = crearSeguidorAvisos(g, def);
    const hoja = calcularHojaCarro(g, def);
    expect(hoja).toBeTruthy();
    const datos = s.leer({ altitudM: 0, actuadores: [estado({ esfuerzo: 200, esfuerzoPedido: 250 })] }, { cargaTotalWh: 0, capacidadTotalWh: 0 }, 0);
    expect(datos.mecanismos?.lineas).toHaveLength(1);
    const despues = s.leer({ altitudM: 0, actuadores: [estado({ esfuerzo: 200, esfuerzoPedido: 250 })] }, { cargaTotalWh: 0, capacidadTotalWh: 0 }, ESPERA_AVISO_MS + 50);
    expect(htmlHudVuelo(despues)).toContain('data-tipo="sin-fuerza"');
    expect(htmlHudVuelo(despues)).toContain('data-prueba="linea-actuador"');
  });
});

describe('banco de pruebas', () => {
  const filas = [{ uid: 'm1', rpm: 3200, parNm: 142.5, potenciaKW: 47.75 }];

  it('las medidas del eje llevan unidad (rpm, N·m, kW) y dicen qué las sube o las baja', () => {
    const d = seguidor().leer({ ejesBanco: filas }, 0);
    expect(d.banco).toHaveLength(1);
    const html = htmlBanco(d.banco!);
    for (const u of ['rpm', 'N·m', 'kW']) expect(html).toContain(`bl-cifra__unidad">${u}<`);
    expect(html).toContain('data-campo="rpm"');
    expect(html).toContain('data-campo="par"');
    expect(html).toContain('data-campo="potencia"');
    expect((html.match(/data-mueve="/g) ?? []).length).toBe(3);
    expect(htmlMecanismos(d)).toContain('data-prueba="panel-banco"');
  });

  it('sin ejes que medir sale «—» con su motivo, nunca 0; fuera del banco no hay panel', () => {
    const html = htmlBanco([]);
    expect(html).toContain('—');
    expect(html).toContain('sin ejes que medir');
    expect(seguidor().leer({}, 0).banco).toBeNull();
    expect(htmlMecanismos(seguidor().leer({}, 0))).not.toContain('panel-banco');
  });
});

describe('la hoja del taller trae el tiempo de despliegue', () => {
  it('con un actuador, `tiempoDespliegue` entra al panel de cifras; sin él, no', () => {
    const conPuerta = calcularHojaCarro(puerta(), def);
    expect(conPuerta.tiempoDespliegue.valor).not.toBeNull();
    expect(clavesDelPanel(false, false, conPuerta)).toContain('tiempoDespliegue');
    const sin = puerta();
    sin.piezas = sin.piezas.filter((p) => p.tipo !== 'bisagra-motor');
    sin.uniones = sin.uniones.filter((u) => u.a.pieza !== 'a1' && u.b.pieza !== 'a1');
    sin.cables = sin.cables.filter((c) => c.hasta !== 'a1');
    expect(clavesDelPanel(false, false, calcularHojaCarro(sin, def))).not.toContain('tiempoDespliegue');
  });
});
