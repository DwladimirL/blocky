// BL-T6-RELOJ · «Mi primer reloj» en el banco (criterio 7 de F6): escape + engranajes de BL-MEC, segundero, minutero (60:1) y horario (12:1).
// 600 s en 10 minutos simulados con error menor que 0,1 % y la relación de las tres manecillas exacta; con demasiada carga, se para sin romperse.
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { periodoPenduloS } from '../../../src/contratos/catalogo';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { ID_EJEMPLO_RELOJ, primerReloj, RELACION_MANECILLAS, RELOJ_Y } from '../../../src/editor/ejemplos-mecanismos';
import { BANCO } from '../../../src/mundo/escenarios';
import { relacionAcople } from '../../../src/vehiculo/acoples';
import { def, fija, iniciarRapier, Mesa } from '../actuadores/ayudas';
import { engancharEscapes, escapesBanco, estadosEscapes, simulacionArmaEscapes } from './ayudas';

const PASOS_POR_S = 60;
const vueltas = (rad: number) => rad / (2 * Math.PI);

beforeAll(async () => {
  await iniciarRapier();
  engancharEscapes();
  console.log(`[BL-T6-RELOJ] la simulación ${simulacionArmaEscapes() ? 'ya arma' : 'todavía no arma'} los escapes (sin el cambio del cierre, los arma el enganche de las pruebas).`);
});

/** El acople cuyo lado b es la pieza `uid`. */
const acopleHacia = (g: GrafoVehiculo, uid: string) => g.uniones.find((u) => u.tipo === 'engranaje' && u.b.pieza === uid)!.uid;

describe('«Mi primer reloj» armado (puro)', () => {
  const g = primerReloj(def);

  it('es un dato: escape, engranajes de BL-MEC y tres manecillas, unidos con Unir; se abre con ?ejemplo=primer-reloj', () => {
    expect(ID_EJEMPLO_RELOJ).toBe('primer-reloj');
    expect(g.nombre).toBe('Mi primer reloj');
    expect(g.anclaBanco).toBe('b1');
    expect(g.piezas.filter((p) => p.tipo === 'escape')).toHaveLength(1);
    expect(g.piezas.filter((p) => p.tipo.startsWith('engranaje-')).map((p) => p.tipo).sort()).toEqual(
      ['engranaje-16', 'engranaje-16', 'engranaje-16', 'engranaje-16', 'engranaje-16', 'engranaje-24', 'engranaje-24', 'engranaje-40', 'engranaje-8', 'engranaje-8', 'engranaje-8', 'engranaje-8', 'engranaje-8', 'engranaje-8'].sort(),
    );
    expect(['s1', 's2', 's3'].map((u) => g.piezas.find((p) => p.uid === u)!.nombre)).toEqual(['Segundero', 'Minutero', 'Horario']);
    expect(g.uniones.filter((u) => u.tipo === 'engranaje')).toHaveLength(8);
    expect(g.uniones.filter((u) => u.tipo === 'bisagra')).toHaveLength(9);
    for (const p of g.piezas) expect(def(p.tipo), p.tipo).toBeDefined();
  });

  it('cada par engrana; del segundero al minutero, 60:1, y del minutero al horario, 12:1, los tres en el mismo sentido', () => {
    let total = 1;
    const producto: number[] = [];
    for (const u of g.uniones.filter((x) => x.tipo === 'engranaje')) {
      const r = relacionAcople(g, def, u.a.pieza, u.b.pieza, 'engranaje');
      expect(r.ok, u.uid).toBe(true);
      if (r.ok) total *= r.relacion;
      producto.push(total);
    }
    // 4 pares hasta el minutero, 4 más hasta el horario: los signos se cancelan.
    expect(producto[3]).toBeCloseTo(RELACION_MANECILLAS.minutero, 12);
    expect(producto[7]).toBeCloseTo(RELACION_MANECILLAS.horario, 12);
    expect(RELACION_MANECILLAS.horario / RELACION_MANECILLAS.minutero).toBeCloseTo(1 / 12, 12);
  });

  it('el escape se ajusta por pieza: `escape` pasa a la pieza colocada', () => {
    const otro = primerReloj(def, { escape: { largoPenduloM: 0.25, dientes: 60 } });
    expect(otro.piezas.find((p) => p.tipo === 'escape')!.escape).toEqual({ largoPenduloM: 0.25, dientes: 60 });
    expect(g.piezas.find((p) => p.tipo === 'escape')!.escape).toBeUndefined();
  });
});

describe('«Mi primer reloj» en el banco', () => {
  it('10 minutos simulados: marca 600 s con error < 0,1 % y las tres manecillas guardan su relación exacta', () => {
    const g = primerReloj(def);
    const m = new Mesa(g, BANCO);
    const T = periodoPenduloS(0.994);
    let mitad = { seg: 0, min: 0, hor: 0 };
    const leer = () => {
      const es = m.sim.estadosAcoples();
      const por = new Map(es.map((e) => [e.uid, e]));
      return { seg: vueltas(estadosEscapes(m)[0]!.pos), min: vueltas(por.get(acopleHacia(g, 'g-m'))!.posB), hor: vueltas(por.get(acopleHacia(g, 'g-h'))!.posB) };
    };
    const t0 = performance.now();
    m.correr(300 * PASOS_POR_S);
    mitad = leer();
    m.correr(300 * PASOS_POR_S);
    const ms = performance.now() - t0;
    const fin = leer();
    // El segundero da una vuelta por minuto: lo que marca, en s.
    const marcaS = fin.seg * 60;
    const errorPct = (Math.abs(marcaS - 600) / 600) * 100;
    // Contra el segundero: el minutero va 60 veces más lento y el horario 720; el desfase, en grados de cada manecilla.
    const desfaseMin = (fin.min - fin.seg * RELACION_MANECILLAS.minutero) * 360;
    const desfaseHor = (fin.hor - fin.seg * RELACION_MANECILLAS.horario) * 360;
    const desfaseMinMitad = (mitad.min - mitad.seg * RELACION_MANECILLAS.minutero) * 360;
    console.log(
      `[BL-T6-RELOJ] primer reloj, 600 s: marca ${marcaS.toFixed(3)} s (error ${errorPct.toFixed(4)} %, T ${T.toFixed(5)} s), segundero ${fin.seg.toFixed(5)} v, minutero ${fin.min.toFixed(6)} v, horario ${fin.hor.toFixed(7)} v; ` +
        `desfase minutero ${desfaseMin.toFixed(4)}° (a los 300 s ${desfaseMinMitad.toFixed(4)}°), horario ${desfaseHor.toFixed(4)}°; ${(ms / (600 * PASOS_POR_S)).toFixed(3)} ms/paso`,
    );
    expect(errorPct).toBeLessThan(0.1);
    expect(fin.min).toBeGreaterThan(0.16);
    expect(Math.abs(desfaseMin)).toBeLessThan(0.1);
    expect(Math.abs(desfaseHor)).toBeLessThan(0.1);
    // El desfase no se acumula: solo cambia con el peso de la manecilla según hacia dónde apunta (centésimas de grado).
    expect(Math.abs(desfaseMin - desfaseMinMitad)).toBeLessThan(0.05);
    for (const e of m.sim.estadosAcoples()) expect(Math.abs(e.error), e.uid).toBeLessThan(1e-3);
    // Lo que verá el banco: período en s y dientes avanzados (2 s por diente: 300 en 600 s, menos el que está por caer).
    const [b] = escapesBanco(m);
    expect(b!.uid).toBe('x1');
    expect(b!.periodoS).toBeCloseTo(T, 5);
    expect(b!.dientesAvanzados).toBe(299);
    expect(m.avisos.filter((a) => a.startsWith('reaparicion'))).toEqual([]);
    m.liberar();
  }, 120_000);

  it('con un péndulo de 0,25 m (1,003 s) el reloj va el doble de rápido: el período sale del péndulo', () => {
    const m = new Mesa(primerReloj(def, { escape: { largoPenduloM: 0.25, dientes: 30 } }), BANCO);
    m.correr(60 * PASOS_POR_S);
    const seg = vueltas(estadosEscapes(m)[0]!.pos);
    expect(seg).toBeCloseTo(60 / (30 * periodoPenduloS(0.25)), 2);
    expect(escapesBanco(m)[0]!.periodoS).toBeCloseTo(periodoPenduloS(0.25), 5);
    m.liberar();
  });

  it('con una carga mayor que la que sostiene el escape, el reloj se para y no se rompe', () => {
    const g = primerReloj(def);
    // Una pesa de acero de 64 kg en el eje del segundero, a 0,3 m del eje hacia +X: girar adelante la sube (≈ 190 N·m contra los 20 del escape).
    g.piezas.push({ uid: 'w1', tipo: 'bloque', posicion: [0.3, RELOJ_Y, -0.32], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.4, 0.4, 0.4], ahusado: 0, densidadKgM3: 8000 } });
    g.uniones.push(fija('uw', 's1', 'z-', 'w1', 'z+'));
    const m = new Mesa(g, BANCO);
    m.correr(5 * PASOS_POR_S);
    const antes = estadosEscapes(m)[0]!.pos;
    m.correr(60 * PASOS_POR_S);
    const e = estadosEscapes(m)[0]!;
    console.log(`[BL-T6-RELOJ] reloj con pesa de 64 kg: en 60 s el segundero se movió ${(((e.pos - antes) * 180) / Math.PI).toFixed(3)}° (libre serían 360°), parado ${e.parado}`);
    expect(e.parado).toBe(true);
    expect(Math.abs(e.pos - antes)).toBeLessThan((2 * Math.PI) / 30);
    expect(Number.isFinite(e.pos)).toBe(true);
    expect(m.avisos.filter((a) => a.startsWith('reaparicion'))).toEqual([]);
    expect(escapesBanco(m)[0]!.dientesAvanzados).toBeLessThan(3);
    m.liberar();
  });
});

describe('generalidad (criterio 10): nada trata «reloj» como caso especial', () => {
  /** El código sin comentarios ni textos: ahí no debe decir «reloj». */
  const codigo = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
  const archivos = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? archivos(`${dir}/${f.name}`) : f.name.endsWith('.ts') ? [`${dir}/${f.name}`] : []));

  it('en la física, el modelo y el catálogo, «reloj» sale solo en comentarios y textos; el ejemplo vive en ejemplos-mecanismos.ts', () => {
    const con = ['fisica', 'vehiculo', 'catalogo'].flatMap((d) => archivos(`src/${d}`)).filter((f) => /reloj/i.test(codigo(readFileSync(f, 'utf8'))));
    expect(con).toEqual([]);
  });
});
