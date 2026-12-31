// BL-T6-T2-CIERRE: la cola del integrador de la tanda 2 de F6, un punto por prueba (los de pantalla, en tests/e2e/cierre-f6-t2.cjs).
import { readdirSync, readFileSync } from 'node:fs';
import { Color, LineDashedMaterial } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { calcularMotorCilindros } from '../../../src/catalogo/motor';
import type { GrafoVehiculo, PiezaColocada } from '../../../src/contratos/vehiculo';
import { MOTOR_4_CON_MECANICA_EJEMPLO } from '../../../src/contratos/ejemplos/motor';
import { primerReloj } from '../../../src/editor/ejemplos-mecanismos';
import { configuracionDeMotor, repartirCombustible } from '../../../src/energia/combustible';
import { puedeManejarse } from '../../../src/manejo/ordenes';
import { BANCO } from '../../../src/mundo/escenarios';
import { bordeHueco, geometriaHueco, signoHueco } from '../../../src/render/hueco-faltante';
import { def, iniciarRapier, Mesa } from '../actuadores/ayudas';
import { fuenteDe } from '../partir/fuente';
import { simulacionArmaEscapes } from '../reloj/ayudas';

const leer = (ruta: string) => readFileSync(new URL(`../../../${ruta}`, import.meta.url), 'utf8');

describe('1 · parche del reloj (BL-T6-RELOJ/cierre.patch)', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('la simulación arma los escapes por su cuenta (el enganche de las pruebas de reloj ya sobra)', () => {
    expect(simulacionArmaEscapes()).toBe(true);
  });

  it('«Probar» deja probar «Mi primer reloj» en el banco: no dice «sin motor ni control»', () => {
    expect(puedeManejarse(primerReloj(def), def, BANCO)).toEqual({ ok: true });
  });

  it('en el banco, `escapesBanco` llega a la telemetría con período > 0', () => {
    const m = new Mesa(primerReloj(def), BANCO);
    m.correr(30);
    const e = m.ultimo.telemetria.escapesBanco;
    expect(e?.length).toBe(1);
    expect(e![0]!.periodoS).toBeGreaterThan(0);
  });
});

describe('3 · combustible: `configuracionDeMotor` lee `PiezaColocada.motor`', () => {
  const grafo = (motor?: PiezaColocada['motor']): GrafoVehiculo => ({
    nombre: 'banco',
    piezas: [
      { uid: 'm1', tipo: 'motor-cilindros', posicion: [0, 0.5, 0], rotacion: [0, 0, 0], enGrilla: true, ...(motor ? { motor } : {}) },
      { uid: 't1', tipo: 'tanque-combustible', posicion: [0, 0.5, 1], rotacion: [0, 0, 0], enGrilla: true },
    ],
    uniones: [],
    cables: [{ uid: 'c1', desde: 't1', hasta: 'm1' }],
    controles: [],
  });
  // Un 8 en línea con la mecánica de referencia, guardado en la pieza (el de fábrica tiene 4).
  const deLaPieza = { ...MOTOR_4_CON_MECANICA_EJEMPLO, cilindros: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ posicionMm: 100 + i * 100, anguloBancadaGrados: 0, diametroMm: 80, carreraMm: 80 })) };

  it('con el grafo, la configuración guardada en la pieza (con su mecánica); sin él, la de la definición como antes', () => {
    const g = grafo(deLaPieza);
    expect(configuracionDeMotor('motor-cilindros', def, undefined, 'm1', g)).toBe(deLaPieza);
    expect(configuracionDeMotor('motor-cilindros', def, undefined, 'm1')).toBe(def('motor-cilindros')!.motorCilindros);
  });

  it('la que se pasa por uid sigue mandando sobre la de la pieza', () => {
    const otra = MOTOR_4_CON_MECANICA_EJEMPLO;
    expect(configuracionDeMotor('motor-cilindros', def, { m1: otra }, 'm1', grafo(deLaPieza))).toBe(otra);
  });

  it('el reparto de combustible gasta lo del motor de la pieza (8 cilindros gastan más que el de fábrica)', () => {
    const gasto = (g: GrafoVehiculo) => 50 - repartirCombustible(g, def, { t1: 50 }, 10, { cargas: { m1: 1 } }).litros.t1!;
    const deFabrica = gasto(grafo());
    const conPieza = gasto(grafo(deLaPieza));
    expect(conPieza).toBeGreaterThan(deFabrica);
    expect(calcularMotorCilindros(deLaPieza).cilindros.length).toBe(8);
  });
});

describe('2 · hueco «?» de la pieza faltante (render-escena, EM4)', () => {
  it('borde `warn` discontinuo, con sus distancias calculadas', () => {
    const warn = new Color('#7d5300');
    const b = bordeHueco(geometriaHueco(), warn);
    const mat = b.material as LineDashedMaterial;
    expect(mat).toBeInstanceOf(LineDashedMaterial);
    expect(mat.color.getHexString()).toBe('7d5300');
    expect(mat.dashSize).toBeGreaterThan(0);
    expect(b.geometry.getAttribute('lineDistance')).toBeDefined();
  });

  it('sin documento (Node) no hay letrero «?», y no se rompe', () => {
    expect(signoHueco(new Color('#7d5300'), 0.5)).toBeNull();
  });

  it('la escena pinta el faltante con `--warn-tint` y su borde con `--warn` (no en magenta)', () => {
    const escena = fuenteDe('src/render/escena.ts');
    expect(escena).toContain("token('--warn-tint'");
    expect(escena).toContain("token('--warn'");
    expect(escena).not.toContain("'#ff00aa'");
  });
});

describe('4 · tokens de BL-P4', () => {
  const css = leer('src/estilo/tokens.css');
  it('los tres colores de la curva en claro, oscuro y oscuro del sistema, y las dos medidas', () => {
    for (const [nombre, claro, oscuro] of [
      ['--curva-par', '#8f3a0c', '#ffa66e'],
      ['--curva-potencia', '#0b6670', '#6fd3dc'],
      ['--curva-antes', '#6e7883', '#7b8894'],
    ] as const) {
      expect(css.split(`${nombre}: ${claro};`).length - 1).toBe(1);
      expect(css.split(`${nombre}: ${oscuro};`).length - 1).toBe(2);
    }
    expect(css).toContain('--curva-h: 104px;');
    expect(css).toContain('--curva-h-amplio: 148px;');
  });
});

describe('5 · comentarios de contrato', () => {
  it('`curva` dice que sale solo con `mecanica` y nombra `parACurvaNm`', () => {
    const c = leer('src/contratos/catalogo.ts');
    expect(c).toContain('solo con `mecanica`; sin ella, el par por rpm lo da `parACurvaNm`');
    expect(c).not.toContain('con y sin `mecanica`');
  });
  it('`rotacion` dice pasos de 15° al colocar y libre de 1 a 90° al mover un grupo (D-49)', () => {
    expect(leer('src/contratos/vehiculo.ts')).toContain('al colocar, pasos de 15° (D-21, angle snapping); al mover un grupo, libre de 1 a 90° (D-49)');
  });
});

describe('6 · CLAUDE.md', () => {
  const md = leer('CLAUDE.md');
  it('la regla de rotaciones de D-49', () => {
    expect(md).toContain('al colocar, pasos de 15°; al mover un grupo, libre de 1 a 90° (D-49)');
    expect(md).not.toContain('Rotaciones en grados, en pasos de 15°.');
  });
  it('las carpetas nuevas y que `mecanismos` no tiene carpeta (D-59)', () => {
    for (const c of ['`src/logica` (logica-programable)', '`src/diagnostico` (diagnostico-fallas)', '`src/ensambles` (ensambles)', '`tools/mcp` (servidor MCP)']) expect(md).toContain(c);
    expect(md).toMatch(/`mecanismos` no tiene carpeta propia \(D-59\)/);
  });
});

describe('criterio 10 · generalidad', () => {
  // «biela» es también la pieza del motor (largo de biela, `relacionBiela`): lo que no puede aparecer es el ejemplo «Mi primera biela» ni el reloj de ejemplo.
  const PROHIBIDO = [/reloj/i, /primer[ao]/i, /bielaManivela/, /ID_EJEMPLO/, /ejemplos-mecanismos/];
  it('ni el reloj ni la biela de ejemplo salen en src/ensambles, src/catalogo/motor ni src/fisica/acoples.ts fuera de comentarios y textos', () => {
    const archivos = [
      ...readdirSync('src/ensambles', { withFileTypes: true }).map((f) => `src/ensambles/${f.name}`),
      ...readdirSync('src/catalogo/motor', { withFileTypes: true }).map((f) => `src/catalogo/motor/${f.name}`),
      'src/fisica/acoples.ts',
    ].filter((f) => f.endsWith('.ts'));
    const hallados: string[] = [];
    for (const f of archivos) {
      const texto = leer(f);
      // Las importaciones sí se miran (traer el ejemplo sería tratarlo aparte); fuera de ellas, se quitan comentarios y textos entre comillas.
      const importaciones = texto.match(/^import .*$/gm) ?? [];
      const codigo = texto
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
      for (const r of PROHIBIDO) if (r.test(codigo) || importaciones.some((l) => r.test(l))) hallados.push(`${f}: ${r}`);
    }
    expect(hallados).toEqual([]);
  });
});
