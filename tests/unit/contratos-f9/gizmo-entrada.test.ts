// F9 (BL-T9-CONTRATOS): estado del gizmo (`Gizmo.md` G1–G4), los botones nuevos de entrada, los tokens de BL-P7 y que un plano de F8 carga igual.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ASAS_GIZMO,
  asaVecina,
  asasDelGizmo,
  BOTONES_TALLER_F9,
  ejesDeTeclado,
  gizmoEnReposo,
  MOVIMIENTO_DE_BOTON,
  PASO_GIRO_GRADOS,
  PASO_GIZMO_M,
  TECLAS_TALLER_F9,
} from '../../../src/contratos/seleccion';
import { accionesVacias, BOTONES, botonesSueltos } from '../../../src/contratos/entrada';
import { TECLAS_VIA } from '../../../src/contratos/rieles';
import { TECLAS_VISTAS } from '../../../src/contratos/vistas';
import { CELDA_M, VERSION_GRAFO } from '../../../src/contratos/vehiculo';
import {
  CARRO_ESFUERZO_EJEMPLO,
  LOCOMOTORA_EJEMPLO,
  SELECCION_BIELA_BISAGRA,
  SELECCION_BIELA_BLOQUE,
  SELECCION_BIELA_PUNTO,
  SELECCION_CARRO_GRUPO,
  SELECCION_CARRO_TRES,
  SELECCION_NADA,
} from '../../../src/contratos/ejemplos';
import { bielaManivela } from '../../../src/editor/ejemplos-mecanismos';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { def } from '../actuadores/ayudas';

const BIELA = bielaManivela(def);

describe('gizmo: asas para cada selección (G1–G4)', () => {
  it('sin selección no hay gizmo', () => {
    expect(asasDelGizmo(SELECCION_NADA, BIELA, def)).toBeNull();
    expect(gizmoEnReposo(SELECCION_NADA, BIELA, def, { posicion: [0, 0, 0], orientacionGrados: [0, 0, 0] })).toBeNull();
  });

  it('G1 un bloque: flechas, cubos, anillos y disco; G1 una bisagra con motor: sin cubos, con su motivo', () => {
    expect(asasDelGizmo(SELECCION_BIELA_BLOQUE, BIELA, def)!.asas).toHaveLength(10);
    const b = asasDelGizmo(SELECCION_BIELA_BISAGRA, BIELA, def)!;
    expect(b.asas).toEqual(['flechaX', 'flechaY', 'flechaZ', 'anilloX', 'anilloY', 'anilloZ', 'disco']);
    expect(b.motivoSinEstirar).toMatch(/no se estira/);
  });

  it('una pieza soldada no se estira', () => {
    const g = structuredClone(BIELA);
    for (const p of g.piezas) if (p.uid === 'b1' || p.uid === 'b2') p.soldadura = 's1';
    expect(asasDelGizmo({ tipo: 'pieza', pieza: 'b1' }, g, def)!.motivoSinEstirar).toMatch(/soldada/);
  });

  it('G2 lo unido y varias: sin cubos; G3 colocar: solo anillos; G4 punto: flechas y disco', () => {
    expect(asasDelGizmo(SELECCION_CARRO_GRUPO, CARRO_ESFUERZO_EJEMPLO, def)).toEqual({ objetivo: 'grupo', asas: ['flechaX', 'flechaY', 'flechaZ', 'anilloX', 'anilloY', 'anilloZ', 'disco'] });
    expect(asasDelGizmo(SELECCION_CARRO_TRES, CARRO_ESFUERZO_EJEMPLO, def)!.objetivo).toBe('grupo');
    expect(asasDelGizmo(SELECCION_NADA, BIELA, def, true)).toEqual({ objetivo: 'colocar', asas: ['anilloX', 'anilloY', 'anilloZ'] });
    expect(asasDelGizmo(SELECCION_BIELA_PUNTO, BIELA, def)).toEqual({ objetivo: 'punto', asas: ['flechaX', 'flechaY', 'flechaZ', 'disco'] });
  });

  it('el estado en reposo trae los pasos de D-49: 0,5 m y 15° en pieza; el paso del grupo, con el giro entre 1 y 90°', () => {
    const piv = { posicion: [0.75, 0.75, 0] as [number, number, number], orientacionGrados: [0, 0, 0] as [number, number, number] };
    const e = gizmoEnReposo(SELECCION_BIELA_BLOQUE, BIELA, def, piv)!;
    expect(e).toMatchObject({ objetivo: 'pieza', activa: null, modo: null, foco: null, arrastre: null, lectura: null, pasoM: 0.5, pasoGrados: 15 });
    expect(PASO_GIZMO_M).toBe(CELDA_M);
    expect(PASO_GIRO_GRADOS).toBe(15);
    expect(gizmoEnReposo(SELECCION_CARRO_GRUPO, CARRO_ESFUERZO_EJEMPLO, def, piv, { pasoGrupoM: 0.1, pasoGiroGrupoGrados: 200 })).toMatchObject({ pasoM: 0.1, pasoGrados: 90 });
    expect(gizmoEnReposo(SELECCION_BIELA_PUNTO, BIELA, def, piv)!.pasoM).toBe(0.125);
  });

  it('cada asa tiene su clave de data-k y su etiqueta; Tab recorre las visibles en orden y da la vuelta', () => {
    expect(ASAS_GIZMO.map((a) => a.clave)).toEqual(['+X', '+Y', '+Z', '−X', '−Y', '−Z', '⟲X', '⟲Y', '⟲Z', 'centro']);
    expect(ASAS_GIZMO.find((a) => a.id === 'cuboZ')).toMatchObject({ modo: 'estirar', eje: 'z', signo: -1, etiqueta: 'Estirar en Z' });
    const asas = asasDelGizmo(SELECCION_BIELA_PUNTO, BIELA, def)!.asas;
    expect(asaVecina(asas, null, 1)).toBe('flechaX');
    expect(asaVecina(asas, null, -1)).toBe('disco');
    expect(asaVecina(asas, 'disco', 1)).toBe('flechaX');
    expect(asaVecina(asas, 'flechaY', -1)).toBe('flechaX');
    expect(asaVecina([], null, 1)).toBeNull();
  });

  it('las flechas van al eje del mundo más parecido: cámara de ¾ (Gizmo.md: +Z a la derecha, +Y arriba, +X al fondo)', () => {
    const t = ejesDeTeclado({ x: { pantalla: [30, 40], profundidad: 0.8 }, y: { pantalla: [0, 100], profundidad: 0 }, z: { pantalla: [90, -20], profundidad: -0.3 } });
    expect(t).toEqual({ derecha: { eje: 'z', signo: 1 }, arriba: { eje: 'y', signo: 1 }, lejos: { eje: 'x', signo: 1 } });
    // Vista de frente mirando hacia −Z: la X del vehículo queda a la izquierda de la pantalla.
    const f = ejesDeTeclado({ x: { pantalla: [-100, 0], profundidad: 0 }, y: { pantalla: [0, 100], profundidad: 0 }, z: { pantalla: [0, 0], profundidad: -1 } });
    expect(f).toEqual({ derecha: { eje: 'x', signo: -1 }, arriba: { eje: 'y', signo: 1 }, lejos: { eje: 'z', signo: -1 } });
    expect(MOVIMIENTO_DE_BOTON.gizmoEncogerFondo).toEqual({ modo: 'estirar', direccion: 'lejos', signo: -1 });
  });
});

describe('entrada: botones del taller unificado (aditivo)', () => {
  it('están en BOTONES, después de modoSiguiente, sin mover ni quitar ninguno de antes', () => {
    for (const b of BOTONES_TALLER_F9) expect(BOTONES).toContain(b);
    const i = BOTONES.indexOf('modoSiguiente');
    expect(BOTONES.slice(i + 1, i + 1 + BOTONES_TALLER_F9.length)).toEqual([...BOTONES_TALLER_F9]);
    expect(BOTONES[i + 1 + BOTONES_TALLER_F9.length]).toBe('enfocar');
    expect(BOTONES.slice(-6)).toEqual(['viaColocarTramo', 'viaGirar', 'viaQuitar', 'viaCambiarForma', 'viaAnadirPunto', 'modoVia']);
    expect(new Set(BOTONES).size).toBe(BOTONES.length);
    expect(Object.keys(botonesSueltos())).toHaveLength(BOTONES.length);
    const a = accionesVacias({ modo: 'taller', vehiculo: 'tierra' });
    for (const b of BOTONES_TALLER_F9) expect([a.botones[b], a.pulsados[b]]).toEqual([false, false]);
  });

  it('cada botón tiene teclas propuestas, sin repetir entre ellos ni con las de las capas y la vía', () => {
    expect(Object.keys(TECLAS_TALLER_F9).sort()).toEqual([...BOTONES_TALLER_F9].sort());
    const propias = Object.values(TECLAS_TALLER_F9).flat();
    expect(new Set(propias).size).toBe(propias.length);
    const otras = new Set<string>([...Object.values(TECLAS_VIA).flat(), ...Object.values(TECLAS_VISTAS).flat()]);
    for (const t of propias) expect(otras.has(t)).toBe(false);
    expect(TECLAS_TALLER_F9.subirNivel).toEqual(['Escape']);
    expect(TECLAS_TALLER_F9.rotarInverso).toEqual(['Shift+KeyR']);
  });
});

describe('tokens de BL-P7', () => {
  const css = readFileSync('src/estilo/tokens.css', 'utf8');
  const diseno: Record<string, string> = { '--eje-x': '#b8332a', '--eje-y': '#7cc452', '--eje-z': '#1f55b8', '--gizmo-r': '112px', '--gizmo-r-tactil': '128px', '--barra-ctx': '60px' };

  it('están una vez cada uno, con el valor del diseño', () => {
    for (const [k, v] of Object.entries(diseno)) {
      const m = [...css.matchAll(new RegExp(`${k}:\\s*([^;]+);`, 'g'))];
      expect(m.map((x) => x[1]!.trim()), k).toEqual([v]);
    }
  });

  it('los colores de los ejes van en el bloque claro (:root) y el oscuro no los cambia', () => {
    const claro = css.slice(css.indexOf(':root, [data-theme="light"]'), css.indexOf('[data-theme="dark"]'));
    for (const k of ['--eje-x', '--eje-y', '--eje-z']) expect(claro).toContain(k);
  });
});

describe('un plano de F8 carga igual', () => {
  it('la locomotora se guarda y se lee idéntica, sin campo de selección, y VERSION_GRAFO sigue en 1', () => {
    expect(VERSION_GRAFO).toBe(1);
    const texto = JSON.stringify(serializarGrafo(LOCOMOTORA_EJEMPLO));
    const r = leerGrafo(JSON.parse(texto), (t) => !!def(t));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migrado).toBe(false);
    expect(JSON.stringify(serializarGrafo(r.grafo))).toBe(texto);
    expect(texto).not.toMatch(/seleccion/i);
  });
});
