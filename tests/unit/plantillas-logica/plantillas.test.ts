// BL-MJ-17: las tres plantillas de lógica (crucero, ABS, aleta automática) se leen, pasan al texto y vuelven igual, y en el carro de ejemplo con la física real (Rapier)
// hacen lo que prometen. El arnés `ManejoConLogica` conecta entrada → intérprete → energía → física como la sesión de prueba.
import { beforeAll, describe, expect, it } from 'vitest';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { LogicaVehiculo } from '../../../src/contratos/logica';
import { validarLogica } from '../../../src/contratos/logica';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { bloquesATexto, normalizarTexto, textoABloques } from '../../../src/logica/lenguaje';
import type { IdPlantilla, ValoresPlantilla } from '../../../src/logica/plantillas';
import { acotarAjuste, avisoFaltan, PLANTILLAS_LOGICA, plantillaLogica, piezasDePlantilla, sumarALogica, textoDePlantilla, valoresPorDefecto } from '../../../src/logica/plantillas';
import { carroConAleron, def, ManejoConLogica } from '../logica/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const carro = (): GrafoVehiculo => structuredClone(CARRO_EJEMPLO);
/** Un vehículo para cada plantilla: el carro de ejemplo; el alerón, el carro con su alerón. */
const vehiculoPara = (id: IdPlantilla): GrafoVehiculo => (id === 'aleta' ? carroConAleron() : carro());

function logicaDe(id: IdPlantilla, g: GrafoVehiculo, valores: ValoresPlantilla = {}): { texto: string; logica: LogicaVehiculo } {
  const t = textoDePlantilla(plantillaLogica(id), g, def, valores);
  if (!t.ok) throw new Error(`la plantilla ${id} no se armó: ${JSON.stringify(t)}`);
  return t;
}

describe('las tres plantillas', () => {
  it('son crucero, ABS y alerón, cada una con su línea de qué hace, las piezas que pide y ajustes con unidad', () => {
    expect(PLANTILLAS_LOGICA.map((p) => p.id)).toEqual(['crucero', 'abs', 'aleta']);
    for (const p of PLANTILLAS_LOGICA) {
      expect(p.resumen.length).toBeGreaterThan(20);
      expect(p.piezas.length).toBeGreaterThan(0);
      for (const a of p.ajustes) {
        expect(a.min).toBeLessThan(a.max);
        expect(acotarAjuste(a, a.porDefecto)).toBe(a.porDefecto);
        expect(a.efecto.length).toBeGreaterThan(10);
        if (a.id !== 'tecla') expect(a.unidad).not.toBe('');
      }
    }
    expect(plantillaLogica('crucero').ajustes.find((a) => a.id === 'meta')!.unidad).toBe('km/h');
    expect(plantillaLogica('abs').ajustes.find((a) => a.id === 'umbral')!.unidad).toBe('g');
    expect(plantillaLogica('aleta').ajustes.find((a) => a.id === 'velocidad')!.unidad).toBe('km/h');
  });

  for (const p of PLANTILLAS_LOGICA) {
    it(`${p.id}: se lee, es válida para el intérprete, y texto → bloques → texto y bloques → texto → bloques vuelven igual`, () => {
      const g = vehiculoPara(p.id);
      const { texto, logica } = logicaDe(p.id, g);
      expect(validarLogica(logica, g, def)).toEqual([]);
      // El texto ya está normalizado: leerlo y escribirlo da el mismo texto.
      expect(normalizarTexto(texto, g, def)).toEqual({ ok: true, texto });
      expect(bloquesATexto(logica, g, def)).toBe(texto);
      // Y los bloques: al texto y de vuelta son los mismos bloques.
      const vuelta = textoABloques(bloquesATexto(logica, g, def), g, def);
      expect(vuelta.ok).toBe(true);
      if (vuelta.ok) expect(vuelta.logica).toEqual(logica);
    });

    it(`${p.id}: los valores ajustados entran al texto, acotados a su rango`, () => {
      const g = vehiculoPara(p.id);
      const valores = Object.fromEntries(p.ajustes.map((a) => [a.id, a.max + 1000]));
      const { texto } = logicaDe(p.id, g, valores);
      const def0 = logicaDe(p.id, g).texto;
      expect(texto).not.toBe(def0);
      expect(normalizarTexto(texto, g, def)).toEqual({ ok: true, texto });
    });
  }

  it('el texto de cada una, con los valores por defecto', () => {
    expect(logicaDe('crucero', carro()).texto).toMatchInlineSnapshot(`
      "# Control de crucero: la tecla 7 lo enciende y lo apaga; acelera hasta 40 km/h y suelta al pasarla
      cuando tecla 7: "Motor eléctrico 1" a si velocidad < 40 km/h entonces 1 si no 0
      cuando tecla 7: "Rueda 1" a si velocidad < 40 km/h entonces 1 si no 0
      cuando tecla 7: "Rueda 2" a si velocidad < 40 km/h entonces 1 si no 0
      cuando tecla 7: "Rueda 3" a si velocidad < 40 km/h entonces 1 si no 0
      cuando tecla 7: "Rueda 4" a si velocidad < 40 km/h entonces 1 si no 0"
    `);
    expect(logicaDe('abs', carro()).texto).toMatchInlineSnapshot(`
      "# Frenos antibloqueo (ABS): sostén la tecla 8; frena a fondo y afloja cuando la frenada pasa de 0,6 g
      mientras tecla 8: "Rueda 1" frenar a si aceleración > 0,6 g entonces 0,1 si no 1
      mientras tecla 8: "Rueda 2" frenar a si aceleración > 0,6 g entonces 0,1 si no 1
      mientras tecla 8: "Rueda 3" frenar a si aceleración > 0,6 g entonces 0,1 si no 1
      mientras tecla 8: "Rueda 4" frenar a si aceleración > 0,6 g entonces 0,1 si no 1"
    `);
    expect(logicaDe('aleta', carroConAleron()).texto).toMatchInlineSnapshot(`
      "# Aleta automática: se despliega a 60° al pasar de 80 km/h y se pliega al bajar de 70 km/h
      cuando velocidad > 80 km/h, hasta bajar de 70 km/h: Alerón a 60°"
    `);
  });
});

describe('piezas que pide cada plantilla', () => {
  it('sin motor ni ruedas, el crucero y el ABS dicen cuáles faltan; sin bisagra con motor, la aleta', () => {
    const solo: GrafoVehiculo = {
      ...carro(),
      piezas: carro().piezas.filter((x) => x.tipo === 'bloque'),
      uniones: [],
      cables: [],
    };
    expect(piezasDePlantilla(plantillaLogica('crucero'), solo, def)).toEqual({
      ok: false,
      faltan: ['un motor', 'ruedas'],
    });
    expect(piezasDePlantilla(plantillaLogica('abs'), solo, def)).toEqual({
      ok: false,
      faltan: ['ruedas'],
    });
    expect(piezasDePlantilla(plantillaLogica('aleta'), carro(), def)).toEqual({
      ok: false,
      faltan: ['una bisagra con motor (que mueve la aleta)'],
    });
    expect(avisoFaltan(plantillaLogica('aleta'), carro(), def)).toMatch(/una bisagra con motor/);
    expect(textoDePlantilla(plantillaLogica('aleta'), carro(), def)).toEqual({
      ok: false,
      faltan: ['una bisagra con motor (que mueve la aleta)'],
    });
    expect(avisoFaltan(plantillaLogica('crucero'), carro(), def)).toBeNull();
  });

  it('elige las piezas: el ABS frena las cuatro ruedas y la aleta prefiere la bisagra que tiene una aleta unida, aunque haya otra antes', () => {
    const r = piezasDePlantilla(plantillaLogica('abs'), carro(), def);
    expect(r.ok && r.piezas.ruedas).toEqual(['r1', 'r2', 'r3', 'r4']);
    const g = carroConAleron();
    g.piezas.unshift({
      uid: 'x1',
      tipo: 'bisagra-motor',
      posicion: [0, 2, 0],
      rotacion: [0, 0, 0],
      enGrilla: true,
      nombre: 'Puerta',
    });
    const a = piezasDePlantilla(plantillaLogica('aleta'), g, def);
    expect(a.ok && a.piezas.bisagra).toEqual(['a1']);
  });
});

describe('sumar una plantilla a la lógica del vehículo', () => {
  it('agrega sus bloques al final sin chocar ids y la lógica sigue válida', () => {
    const g = carroConAleron();
    const crucero = logicaDe('crucero', g).logica;
    const aleron = logicaDe('aleta', g).logica;
    const junta = sumarALogica(crucero, aleron);
    expect(new Set(junta.bloques.map((b) => b.id)).size).toBe(junta.bloques.length);
    expect(junta.bloques.length).toBe(crucero.bloques.length + aleron.bloques.length);
    expect(validarLogica(junta, g, def)).toEqual([]);
    expect(bloquesATexto(junta, g, def)).toBe(`${logicaDe('crucero', g).texto}\n\n${logicaDe('aleta', g).texto}`);
    expect(sumarALogica(null, aleron)).toEqual(aleron);
  });
});

describe('en el carro de ejemplo, con la física real', () => {
  it('crucero: con su tecla, acelera solo hasta la meta y la sostiene ±2 km/h sin tocar el acelerador', () => {
    const g = carro();
    g.logica = logicaDe('crucero', g, { meta: 30 }).logica;
    const m = new ManejoConLogica(g);
    m.esperar(30);
    m.cuadro({ pulsar: [7] });
    const v: number[] = [];
    for (let i = 0; i < 60 * 20; i++) {
      m.esperar(1);
      v.push(m.telemetria.velocidadKmh);
    }
    const ultimos = v.slice(-60 * 10);
    const [min, max] = [Math.min(...ultimos), Math.max(...ultimos)];
    console.log(`plantillas · crucero a 30 km/h: últimos 10 s entre ${min.toFixed(2)} y ${max.toFixed(2)} km/h; llegó a 29 km/h a los ${(v.findIndex((x) => x > 29) / 60).toFixed(1)} s`);
    expect(min).toBeGreaterThan(28);
    expect(max).toBeLessThan(32);
    // Al apagarlo (otra pulsación) suelta: el carro pierde velocidad.
    m.cuadro({ pulsar: [7] });
    m.esperar(180);
    expect(m.telemetria.velocidadKmh).toBeLessThan(min - 1);
    m.liberar();
  });

  it('crucero: sin la tecla no hace nada (el carro queda parado)', () => {
    const g = carro();
    g.logica = logicaDe('crucero', g).logica;
    const m = new ManejoConLogica(g);
    m.esperar(300);
    expect(m.telemetria.velocidadKmh).toBeLessThan(1);
    m.liberar();
  });

  /** Frena desde 54 km/h sosteniendo la tecla 8 con la lógica dada; devuelve la frenada más alta, los metros y los segundos hasta parar, y si el freno aflojó. */
  function frenar(logica: LogicaVehiculo, g: GrafoVehiculo) {
    g.logica = logica;
    const m = new ManejoConLogica(g);
    m.esperar(30);
    m.sim.fijarVelocidad([0, 0, 15]);
    let pico = 0;
    let metros = 0;
    let pasos = 0;
    const frenos = new Set<number>();
    while (pasos < 600 && (pasos < 5 || m.telemetria.velocidadKmh > 0.5)) {
      m.esperar(1, { mantener: [8] });
      pasos++;
      // Los primeros pasos, la frenada viene de 0 (el sensor está filtrado): se mira desde que el carro frena.
      pico = Math.max(pico, m.telemetria.aceleracionG);
      metros += m.telemetria.velocidadKmh / 3.6 / 60;
      for (const o of m.ordenes) if (o.tipo === 'frenar') frenos.add(Math.round(o.intensidad * 100));
    }
    m.liberar();
    return { pico, metros, segundos: pasos / 60, frenos };
  }

  it('ABS: la frenada no pasa del umbral (afloja y vuelve a frenar) y el carro igual se detiene; frenar a fondo sí lo pasa', () => {
    const g = carro();
    const abs = frenar(logicaDe('abs', g).logica, carro());
    const fondo = textoABloques(['1', '2', '3', '4'].map((n) => `mientras tecla 8: "Rueda ${n}" frenar a 1`).join('\n'), g, def);
    if (!fondo.ok) throw new Error('freno a fondo');
    const sin = frenar(fondo.logica, carro());
    console.log(
      `plantillas · ABS (umbral 0,6 g) desde 54 km/h: frenada máxima ${abs.pico.toFixed(2)} g, ${abs.metros.toFixed(1)} m en ${abs.segundos.toFixed(2)} s; a fondo ${sin.pico.toFixed(2)} g, ${sin.metros.toFixed(1)} m en ${sin.segundos.toFixed(2)} s`,
    );
    expect(abs.pico).toBeLessThan(0.6 + 0.12);
    expect(sin.pico).toBeGreaterThan(0.9);
    expect(abs.frenos).toEqual(new Set([100, 10]));
    expect(abs.segundos).toBeLessThan(5);
  });

  it('aleta automática: se despliega al pasar la velocidad y se pliega al bajar 10 km/h de ella', () => {
    const g = carroConAleron();
    g.logica = logicaDe('aleta', g, { velocidad: 35, angulo: 60 }).logica;
    const m = new ManejoConLogica(g);
    m.esperar(30);
    let paso = -1;
    for (let i = 0; i < 1800 && paso < 0; i++) {
      m.esperar(1, { acelerar: 1 });
      if (m.telemetria.velocidadKmh > 35) paso = i;
    }
    expect(m.actuador('a1').posicion).toBeLessThan(5);
    m.esperar(120, { acelerar: 1 });
    expect(m.actuador('a1').posicion).toBeGreaterThan(59);
    // Suelta el acelerador: mientras va entre 25 y 35 km/h sigue desplegado; bajo 25 km/h se pliega.
    let entre = 0;
    while (m.telemetria.velocidadKmh > 25.5 && entre < 6000) {
      m.esperar(1);
      entre++;
      if (m.telemetria.velocidadKmh < 34 && m.telemetria.velocidadKmh > 26) expect(m.actuador('a1').objetivo ?? 60).toBeGreaterThan(59);
    }
    m.sim.fijarVelocidad([0, 0, 5]);
    m.esperar(180);
    expect(m.actuador('a1').posicion).toBeLessThan(2);
    m.liberar();
  });
});
