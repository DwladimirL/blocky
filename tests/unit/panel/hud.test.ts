// BL-T3-PANEL · el HUD de manejo y de vuelo: avisos de capacidad, batería vacía o «Quedan N min», inclinación, altitud alcanzada y estimada (D-28),
// cifras que se esconden con 0 Wh y un ancho que no cambia con la velocidad de tres cifras (revisión en vivo de F2).
import { describe, expect, it } from 'vitest';
import { TELEMETRIA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { Cifra, CifraStat, ClaveStat } from '../../../src/contratos/stats';
import {
  avisosDeCapacidad,
  BATERIA_VACIA_WH,
  crearSeguidorVuelo,
  datosVuelo,
  htmlHudVuelo,
  type HojaVuelo,
  SeguidorVuelo,
  sinCifrasMuertas,
  sinRepetirVuelo,
  textoAvisoCapacidad,
  textoQuedan,
} from '../../../src/ui/hud-vuelo';
import { anchoNumeroCh, htmlCifra } from '../../../src/ui/cifras';
import { ICONOS } from '../../../src/ui/interfaz';
import { def, pieza, vehiculoConMotor } from './ayudas';
import { cohete } from '../cohete/ayudas';

const cifra = (nombre: string, valor: number | null, unidad: string, decimales = 0): Cifra => ({ nombre, valor, unidad, estimada: false, decimales, queLaMueve: 'Sube con una cosa; baja con otra.' });
const cifraStat = (clave: ClaveStat, c: Cifra): CifraStat => ({ ...c, clave, mejorSi: 'sube' });
const hoja: HojaVuelo = {
  empujePeso: cifraStat('empujePeso', { ...cifra('Empuje / peso', 1.64, '×', 2), estimada: true }),
  tiempoEmpuje: cifraStat('tiempoEmpuje', { ...cifra('Tiempo de empuje', 180, 's'), estimada: true }),
  altitudMax: cifraStat('altitudMax', { ...cifra('Altitud máxima si vuela recto', 18731, 'm'), estimada: true }),
};
const entrada = (cargaWh: number, extra: Partial<Parameters<typeof datosVuelo>[0]> = {}) => ({
  telemetria: { ...TELEMETRIA_EJEMPLO, altitudM: 1200, inclinacionGrados: 12.4 },
  velocidadVerticalMs: 40,
  balance: { cargaTotalWh: cargaWh, capacidadTotalWh: 1000 },
  hoja,
  ...extra,
});

describe('avisos de capacidad: «Motor ahogado» y «Rueda patina»', () => {
  const limite = (tipo: string, pedidoNm: number, capacidadNm: number, uid = 'x') => ({ uid, tipo, pedidoNm, capacidadNm });

  it('dicen el par pedido y el que aguanta, en N·m', () => {
    const a = avisosDeCapacidad({ limites: [limite('motor-ahogado', 520, 300)] });
    expect(a).toHaveLength(1);
    expect(textoAvisoCapacidad(a[0]!)).toBe('Motor ahogado: pide 520 N·m · aguanta 300 N·m');
    const r = avisosDeCapacidad({ limites: [limite('rueda-patina', 1200.4, 800)] });
    expect(textoAvisoCapacidad(r[0]!)).toBe('Rueda patina: pide 1.200 N·m · aguanta 800 N·m');
    for (const x of [...a, ...r]) expect(x.queLoMueve.length).toBeGreaterThan(40);
  });

  it('si la telemetría no trae `limites` (la otra sesión aún no los publica), no hay avisos y nada falla', () => {
    expect(avisosDeCapacidad(TELEMETRIA_EJEMPLO)).toEqual([]);
    expect(avisosDeCapacidad(undefined)).toEqual([]);
    expect(avisosDeCapacidad(null)).toEqual([]);
    expect(avisosDeCapacidad({ limites: 'no soy una lista' })).toEqual([]);
  });

  it('ignora lo que no es un límite bien armado y lo que no se pasa de lo que aguanta', () => {
    const basura = [null, 3, { tipo: 'motor-ahogado' }, limite('otro', 10, 1), limite('motor-ahogado', Number.NaN, 5), limite('motor-ahogado', 100, 300), limite('rueda-patina', 50, 50)];
    expect(avisosDeCapacidad({ limites: basura })).toEqual([]);
  });

  it('con varias piezas del mismo tipo sale la peor y cuántas son; un motor y una rueda a la vez dan dos avisos', () => {
    const a = avisosDeCapacidad({ limites: [limite('rueda-patina', 400, 300, 'r1'), limite('rueda-patina', 900, 300, 'r2'), limite('rueda-patina', 350, 300, 'r3'), limite('motor-ahogado', 520, 300, 'm1')] });
    expect(a.map((x) => x.tipo)).toEqual(['motor-ahogado', 'rueda-patina']);
    expect(a[1]).toMatchObject({ pedidoNm: 900, capacidadNm: 300, piezas: 3 });
    expect(textoAvisoCapacidad(a[1]!)).toContain('(+2 más)');
  });

  it('una pieza que aguanta 0 N·m también avisa', () => {
    expect(avisosDeCapacidad({ limites: [limite('motor-ahogado', 10, 0)] })).toHaveLength(1);
  });

  it('el HUD los muestra, con role=status y su «qué los mueve»; un carro con motor de cilindros los muestra sin el resto del HUD de vuelo', () => {
    const conVuelo = htmlHudVuelo(datosVuelo(entrada(500, { telemetria: { altitudM: 5, inclinacionGrados: 0, ...{ limites: [limite('motor-ahogado', 520, 300)] } } })));
    expect(conVuelo).toContain('data-prueba="aviso-capacidad"');
    expect(conVuelo).toContain('Motor ahogado: pide 520 N·m · aguanta 300 N·m');
    expect(conVuelo).toContain('role="status"');
    expect(conVuelo).toContain('data-mueve="');
    const soloCarro = htmlHudVuelo(datosVuelo(entrada(500, { conVuelo: false, telemetria: { altitudM: 0, ...{ limites: [limite('rueda-patina', 900, 300)] } } })));
    expect(soloCarro).toContain('Rueda patina');
    expect(soloCarro).not.toContain('bl-vuelo__cifras');
    expect(htmlHudVuelo(datosVuelo(entrada(500, { conVuelo: false })))).toBe('');
  });

  it('el seguidor de la prueba existe con un propulsor y con un motor de cilindros, y no con un carro eléctrico', () => {
    expect(crearSeguidorVuelo(cohete(), def)!.conVuelo).toBe(true);
    const conMotor = crearSeguidorVuelo(vehiculoConMotor(), def)!;
    expect(conMotor.conVuelo).toBe(false);
    const d = conMotor.leer({ ...TELEMETRIA_EJEMPLO, ...{ limites: [limite('motor-ahogado', 520, 300)] } }, { cargaTotalWh: 0, capacidadTotalWh: 0 }, 0);
    expect(d.capacidad).toHaveLength(1);
    const electrico = { nombre: 'x', piezas: [pieza('m', 'motor-electrico'), pieza('r', 'rueda')], uniones: [], cables: [], controles: [] };
    expect(crearSeguidorVuelo(electrico, def)).toBeNull();
  });
});

describe('«Batería vacía» y «Quedan N min»', () => {
  it('con carga dice cuánto empuje a pleno queda: 180 s de 1 000 Wh, con 500 Wh quedan 90 s = 2 min (redondeado); bajo el minuto, en segundos', () => {
    expect(datosVuelo(entrada(1000)).energia.aviso).toMatchObject({ tipo: 'quedan', texto: 'Quedan 3 min' });
    expect(datosVuelo(entrada(500)).energia.aviso?.texto).toBe('Quedan 2 min');
    expect(datosVuelo(entrada(200)).energia.aviso?.texto).toBe('Quedan 36 s');
    expect(datosVuelo(entrada(1)).energia.aviso?.texto).toBe('Quedan 1 s');
    expect(textoQuedan(60)).toBe('Quedan 1 min');
    expect(textoQuedan(59.4)).toBe('Quedan 59 s');
  });

  it('en 0 Wh dice «Batería vacía» y la barra pasa a color de aviso', () => {
    const d = datosVuelo(entrada(0));
    expect(d.energia.aviso).toMatchObject({ tipo: 'vacia', texto: 'Batería vacía' });
    expect(d.energia.vacia).toBe(true);
    const html = htmlHudVuelo(d);
    expect(html).toContain('Batería vacía');
    expect(html).toContain('bl-vuelo__energia--baja');
    expect(html).toContain('aria-valuenow="0"');
    expect(datosVuelo(entrada(BATERIA_VACIA_WH)).energia.vacia).toBe(true);
    expect(datosVuelo(entrada(BATERIA_VACIA_WH + 1)).energia.vacia).toBe(false);
  });

  it('sin tiempo de empuje en la hoja (hay un generador) no inventa un «Quedan»; sin baterías tampoco hay aviso', () => {
    expect(datosVuelo(entrada(500, { hoja: { empujePeso: hoja.empujePeso } })).energia.aviso).toBeNull();
    expect(datosVuelo(entrada(0, { balance: { cargaTotalWh: 0, capacidadTotalWh: 0 } })).energia.aviso).toBeNull();
  });

  it('con 0 Wh el empuje/peso sale del HUD (el dato sigue), y con carga sale', () => {
    expect(htmlHudVuelo(datosVuelo(entrada(500)))).toContain('Empuje');
    const vacio = datosVuelo(entrada(0));
    expect(htmlHudVuelo(vacio)).not.toContain('Empuje');
    expect(vacio.empujePeso.valor).toBe(1.64);
  });

  it('el HUD de manejo esconde «Tiempo de empuje» y «Empuje / peso» con 0 Wh y no toca nada con carga', () => {
    const lista = (wh: number) => [cifra('Velocidad', 12, 'km/h'), cifra('Energía', wh, 'Wh', 1), cifra('Tiempo de empuje', 180, 's'), cifra('Empuje / peso', 1.6, '×', 2), cifra('Fluidez', 60, 'FPS')];
    expect(sinCifrasMuertas(lista(0)).map((c) => c.nombre)).toEqual(['Velocidad', 'Energía', 'Fluidez']);
    expect(sinCifrasMuertas(lista(0.01)).map((c) => c.nombre)).toEqual(['Velocidad', 'Energía', 'Fluidez']);
    expect(sinCifrasMuertas(lista(200))).toHaveLength(5);
    // Sin una cifra de energía no hay de dónde saber que está vacía: no se esconde nada.
    expect(sinCifrasMuertas([cifra('Tiempo de empuje', 180, 's')])).toHaveLength(1);
  });
});

describe('inclinación y altitud alcanzada junto a la estimada (D-28)', () => {
  it('la inclinación es una cifra en grados, con su «qué la mueve»; sin lectura sale «—» con motivo', () => {
    const d = datosVuelo(entrada(500));
    expect(d.inclinacion).toMatchObject({ nombre: 'Inclinación', unidad: '°', valor: 12.4, decimales: 0 });
    expect(d.inclinacion.queLaMueve.length).toBeGreaterThan(30);
    const html = htmlHudVuelo(d);
    expect(html).toContain('Inclinación');
    expect(html).toMatch(/>12<\/span> <span class="bl-cifra__unidad">°</);
    const sin = datosVuelo(entrada(500, { telemetria: { altitudM: 5 } }));
    expect(sin.inclinacion.valor).toBeNull();
    expect(sin.inclinacion.motivo).toBeTruthy();
  });

  it('el HUD pone la alcanzada (medida) junto a la estimada «si vuela recto» (≈), cada una con su unidad y su «qué la mueve»', () => {
    const d = datosVuelo(entrada(500, { altitudMaxM: 1498 }));
    expect(d.alcanzada).toMatchObject({ valor: 1498, unidad: 'm', estimada: false });
    expect(d.estimada).toMatchObject({ valor: 18731, unidad: 'm', estimada: true });
    const html = htmlHudVuelo(d);
    expect(html).toContain('Alcanzada');
    expect(html).toContain('Si vuela recto');
    expect(html).toContain('1.498');
    expect(html).toContain('18.731');
    expect(html).toContain('≈');
    expect(html).toContain('Altitud máxima si vuela recto');
    // Sin altitud máxima dada, la alcanzada es la de ahora; nunca menor que ella.
    expect(datosVuelo(entrada(500)).alcanzada.valor).toBe(1200);
    expect(datosVuelo(entrada(500, { altitudMaxM: 100 })).alcanzada.valor).toBe(1200);
  });

  it('sin estimación en la hoja la estimada sale «—» con motivo, no 0', () => {
    const d = datosVuelo(entrada(500, { hoja: { empujePeso: hoja.empujePeso } }));
    expect(d.estimada.valor).toBeNull();
    expect(htmlHudVuelo(d)).toContain('—');
  });

  it('el HUD de manejo no repite la altitud estimada cuando el de vuelo está a la vista', () => {
    const l = [cifra('Altitud', 1, 'm'), cifra('Altitud máxima si vuela recto', 18000, 'm'), cifra('Velocidad', 3, 'km/h')];
    expect(sinRepetirVuelo(l, true).map((c) => c.nombre)).toEqual(['Velocidad']);
    expect(sinRepetirVuelo(l, false)).toHaveLength(3);
  });

  it('el seguidor guarda la altitud más alta: sube con el vuelo y no baja al caer', () => {
    const s = new SeguidorVuelo(hoja);
    const bal = { cargaTotalWh: 500, capacidadTotalWh: 1000 };
    let t = 0;
    // Lecturas de un segundo: una subida de 1.100 m en 1 s (1.100 m/s) todavía es un vuelo real, no un salto.
    for (const alt of [0, 100, 400, 1498, 900, 200]) s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: alt }, bal, (t += 1000));
    expect(s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 50 }, bal, (t += 1000)).alcanzada.valor).toBe(1498);
  });

  it('al reaparecer en el inicio (salto imposible de altitud, o la energía que vuelve a subir) la altitud alcanzada empieza de nuevo', () => {
    const s = new SeguidorVuelo(hoja);
    let t = 0;
    s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 0 }, { cargaTotalWh: 1000, capacidadTotalWh: 1000 }, (t += 100));
    s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 18000 }, { cargaTotalWh: 20, capacidadTotalWh: 1000 }, (t += 100));
    const caida = s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 3 }, { cargaTotalWh: 0, capacidadTotalWh: 1000 }, (t += 100));
    expect(caida.alcanzada.valor).toBe(3);
    // Un lanzamiento corto de 30 m, y R: baterías llenas otra vez.
    s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 30 }, { cargaTotalWh: 900, capacidadTotalWh: 1000 }, (t += 100));
    expect(s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 29 }, { cargaTotalWh: 900, capacidadTotalWh: 1000 }, (t += 100)).alcanzada.valor).toBe(30);
    const reinicio = s.leer({ ...TELEMETRIA_EJEMPLO, altitudM: 0.5 }, { cargaTotalWh: 1000, capacidadTotalWh: 1000 }, (t += 100));
    expect(reinicio.alcanzada.valor).toBe(0.5);
  });
});

describe('la placa del HUD no cambia de tamaño con la velocidad de tres cifras', () => {
  it('el número reserva el ancho de su valor más largo: 99 y 100 km/h reservan lo mismo', () => {
    const v = (n: number) => htmlCifra(cifra('Velocidad', n, 'km/h'), { nombreCorto: true, anchoNumero: anchoNumeroCh(cifra('Velocidad', n, 'km/h')) });
    expect(v(99)).toContain('min-width:3ch');
    expect(v(100)).toContain('min-width:3ch');
    expect(v(244)).toContain('min-width:3ch');
    // Una altitud llega a «18.731»; una velocidad vertical, a «−150,3»; con decimales se suma la coma y los decimales.
    expect(anchoNumeroCh(cifra('Altitud', 18731, 'm'))).toBe(6);
    expect(anchoNumeroCh(cifra('Velocidad vertical', -150.3, 'm/s', 1))).toBe(6);
    expect(anchoNumeroCh(cifra('Energía', 386, 'Wh', 1))).toBe(5);
    expect(htmlCifra(cifra('Velocidad', 5, 'km/h'))).not.toContain('min-width');
  });
});

describe('ícono del tanque', () => {
  it('el tanque y el motor de cilindros tienen su ícono (hoy salen «◆»)', () => {
    expect(ICONOS.tanque).toBeTruthy();
    expect(ICONOS.tanque).not.toBe('◆');
    expect(ICONOS['motor-cilindros']).toBeTruthy();
    expect(ICONOS['motor-cilindros']).not.toBe('◆');
    // Las categorías de siempre siguen igual.
    expect(ICONOS.estructura).toBe('▣');
    expect(ICONOS.rueda).toBe('◎');
    expect(ICONOS.motor).toBe('⚙');
    expect(ICONOS.bateria).toBe('▮');
  });
});
