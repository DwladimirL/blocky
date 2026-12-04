// BL-T4-ACTUADORES · órdenes: grupoN → orden `actuador` (alternar / mantener), consumo por la red de energía, textos de aviso con cifras y unidad,
// y ningún sistema fuera de `src/entrada/` lee teclas.
import { beforeAll, describe, expect, it } from 'vitest';
import { textoAvisoActuador } from '../../../src/manejo/avisos-actuador';
import { carroCon, carroConBrazo, def, fija, iniciarRapier, Manejo, Mesa } from './ayudas';

const conGrupo = (grupo: number | null, modo: 'alternar' | 'mantener') => {
  const g = carroConBrazo({ activo: 60 });
  const a = g.piezas.find((p) => p.uid === 'a1')!;
  a.actuador = grupo === null ? { grupo: null, modo, reposo: 0, activo: 60 } : { grupo, modo, reposo: 0, activo: 60 };
  return g;
};

describe('órdenes de actuador', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('alternar: cada pulsación del grupo cambia entre reposo y activo; mantener el botón apretado no repite el cambio', () => {
    const m = new Manejo(conGrupo(1, 'alternar'));
    m.esperar(30);
    m.cuadro({ pulsar: [1] }, 1);
    m.cuadro({ mantener: [1] }, 120); // sigue apretado: no es una pulsación nueva
    expect(m.actuador('a1').objetivo).toBeCloseTo(60, 6);
    expect(m.actuador('a1').posicion).toBeGreaterThan(59);
    m.cuadro({ pulsar: [1] }, 1);
    m.esperar(150);
    expect(m.actuador('a1').objetivo).toBeCloseTo(0, 6);
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    m.liberar();
  });

  it('mantener: va a activo mientras se sostiene el botón y vuelve a reposo al soltarlo', () => {
    const m = new Manejo(conGrupo(2, 'mantener'));
    m.esperar(30);
    m.cuadro({ mantener: [1] }, 120); // otro grupo: no mueve este actuador
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    m.cuadro({ mantener: [2] }, 150);
    expect(m.actuador('a1').posicion).toBeGreaterThan(59);
    m.esperar(150);
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    m.liberar();
  });

  it('un actuador sin grupo se queda en reposo aunque se pulse cualquier botón', () => {
    const m = new Manejo(conGrupo(null, 'alternar'));
    m.cuadro({ pulsar: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, 120);
    expect(Math.abs(m.actuador('a1').posicion)).toBeLessThan(1);
    m.liberar();
  });

  it('gasta energía por el cable solo mientras se mueve: la batería baja al abrirse y deja de bajar al llegar', () => {
    const m = new Manejo(conGrupo(1, 'alternar'));
    m.esperar(30);
    // Potencia media (W) que sale de la batería en `cuadros` cuadros de un paso (1/60 s cada uno).
    const potencia = (cuadros: number): number => {
      const antes = m.cargaWh('e1');
      m.esperar(cuadros);
      return ((antes - m.cargaWh('e1')) * 3600) / (cuadros / 60);
    };
    m.esperar(120); // la bisagra se asienta bajo el peso
    const reposo = potencia(120);
    expect(reposo).toBeLessThan(1); // quieta en su sitio no gasta
    m.cuadro({ pulsar: [1] }, 1);
    const moviendo = potencia(30);
    expect(moviendo).toBeGreaterThan(30); // mientras se mueve gasta sus 40 W
    expect(moviendo).toBeLessThan(50);
    m.esperar(150);
    expect(potencia(120)).toBeLessThan(1); // llegó y sostiene sin gastar
    m.liberar();
  });

  it('las órdenes salen con tipo actuador, objetivo y demandaW = consumo de la pieza mientras se mueve', async () => {
    const { MandoActuadores } = await import('../../../src/manejo/actuadores');
    const { accionesVacias, BOTONES_GRUPO } = await import('../../../src/contratos/entrada');
    const g = conGrupo(1, 'alternar');
    const mando = new MandoActuadores();
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 0);
    mando.procesar(a, g, def);
    let o = mando.ordenes(g, def).find((x) => x.pieza === 'a1')!;
    expect(o).toMatchObject({ tipo: 'actuador', objetivo: 0, demandaW: 0, intensidad: 0 });
    a.pulsados[BOTONES_GRUPO[0]!] = true;
    a.botones[BOTONES_GRUPO[0]!] = true;
    mando.procesar(a, g, def);
    o = mando.ordenes(g, def).find((x) => x.pieza === 'a1')!;
    expect(o).toMatchObject({ tipo: 'actuador', objetivo: 60, demandaW: 40, intensidad: 1 });
  });

  it('el aviso de falta de fuerza sale con lo que pide y lo que tiene, cada cifra con su unidad (D-35, D-36)', () => {
    const g = carroConBrazo({ material: 'madera' });
    const m = new Mesa(g);
    m.correr(60);
    m.correr(180, { a1: 60 });
    const aviso = m.avisosActuador.find((x) => x.aviso === 'actuador-sin-fuerza')!;
    const texto = textoAvisoActuador(aviso, g, def, m.ultimo.telemetria.actuadores);
    expect(texto).toMatch(/Falta fuerza en Bisagra con motor: necesitas \d+ N·m, tienes 200 N·m\./);
    const pedido = Number(/necesitas (\d+) N·m/.exec(texto)![1]);
    expect(pedido).toBeGreaterThan(200);
    m.liberar();
  });

  it('los textos de recorte y de energía nombran la pieza y dan el recorrido con unidad', () => {
    const g = carroConBrazo();
    const m = new Mesa(g);
    m.correr(60);
    m.correr(30, { a1: 150 });
    const rec = m.avisosActuador.find((x) => x.aviso === 'objetivo-recortado')!;
    expect(textoAvisoActuador(rec, g, def, m.ultimo.telemetria.actuadores)).toBe('Bisagra con motor: el objetivo está fuera de su recorrido (de -90° a 90°); va hasta el límite.');
    m.liberar();
    const g2 = carroConBrazo({ conCable: false });
    const m2 = new Mesa(g2);
    m2.correr(60);
    m2.correr(30, { a1: 30 });
    const sin = m2.avisosActuador.find((x) => x.aviso === 'actuador-sin-energia')!;
    expect(textoAvisoActuador(sin, g2, def, m2.ultimo.telemetria.actuadores)).toContain('no recibe energía');
    m2.liberar();
  });

  it('pistón: el texto de falta de fuerza usa N, el recorrido usa m', () => {
    const g = carroCon(
      [
        { uid: 'p1', tipo: 'piston', posicion: [-0.25, 0.75, -0.5], rotacion: [0, 0, 0], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 0.5 } },
        { uid: 'c1', tipo: 'bloque', posicion: [-0.25, 1.25, -0.5], rotacion: [0, 0, 0], enGrilla: true, parametros: { escala: [1, 1, 1], ahusado: 0, densidadKgM3: 3000 } },
      ],
      [fija('up1', 'b6', 'y+', 'p1', 'base'), fija('up2', 'p1', 'punta', 'c1', 'y-')],
      [{ uid: 'cb1', desde: 'e1', hasta: 'p1' }],
    );
    const m = new Mesa(g);
    m.correr(60);
    m.correr(180, { p1: 0.5 });
    const aviso = m.avisosActuador.find((x) => x.aviso === 'actuador-sin-fuerza');
    expect(aviso).toBeDefined();
    expect(textoAvisoActuador(aviso!, g, def, m.ultimo.telemetria.actuadores)).toMatch(/necesitas \d+ N, tienes 2000 N/);
    m.liberar();
  });
});

const FUENTES = import.meta.glob('../../../src/{fisica,manejo,mundo,energia,stats}/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('entrada', () => {
  it('ningún sistema fuera de src/entrada/ lee teclas ni eventos de teclado', () => {
    const archivos = Object.entries(FUENTES);
    expect(archivos.length).toBeGreaterThan(10);
    const malos = archivos.filter(([, texto]) => /keydown|keyup|KeyboardEvent|event\.key|\.code\s*===|addEventListener\(\s*['"]key/.test(texto)).map(([ruta]) => ruta);
    expect(malos).toEqual([]);
  });
});
