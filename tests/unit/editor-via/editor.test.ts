// F8 (BL-T8-EDITOR-VIA): el editor del modo «Vía» (puro). Arma el óvalo del contrato tramo a tramo, marca el tramo suelto con su cifra,
// gira, encaja, quita y deshace. Las cifras de la vía salen de las constantes del contrato, nunca de un número escrito aquí.
import { describe, expect, it } from 'vitest';
import { OVALO_EJEMPLO, VIA_LIBRE_EJEMPLO } from '../../../src/contratos/ejemplos/rieles';
import { extremosLibres, PENDIENTE_MAX_PCT, RADIO_MIN_M, TOLERANCIA_CONEXION_M, validarVia, type Via } from '../../../src/contratos/rieles';
import { aGrilla, cifrasVia, EditorVia, RADIO_IMAN_M, textoChipFallo, textoHueco, tramoCercano } from '../../../src/rieles/editor-via';

/** Arma el óvalo del ejemplo con el teclado: elegir la forma, ajustarla y Intro, sin puntero (cada tramo sale del fin del anterior). */
function armarOvalo(ed: EditorVia): void {
  ed.elegir('pendiente');
  ed.colocar(); // a: sube 0,5 m en 4 m
  ed.elegir('recto');
  ed.colocar(); // b: 2 m
  ed.elegir('curva');
  ed.colocar(); // c: radio 4 m, 90° a la izquierda
  ed.colocar(); // d
  ed.elegir('recto');
  ed.colocar(); // e
  ed.elegir('pendiente');
  ed.cambiarDesnivel(-1);
  ed.cambiarDesnivel(-1);
  ed.cambiarDesnivel(-1);
  ed.cambiarDesnivel(-1); // 0,5 → 0,25 → −0,25 (sin pasar por 0) → −0,5 → −0,75
  ed.cambiarDesnivel(1); // −0,5
  ed.colocar(); // f: baja 0,5 m
  ed.elegir('curva');
  ed.colocar(); // g
  ed.colocar(); // h
  ed.elegir(null);
}

const poses = (v: Via) => v.tramos.map((t) => ({ forma: t.forma, posicion: t.posicion.map((x) => Math.round(x * 1e6) / 1e6 + 0), rumbo: ((Math.round(t.rumboGrados) % 360) + 360) % 360 }));

describe('modo Vía: armar el óvalo tramo a tramo', () => {
  it('con el teclado da el mismo óvalo del contrato, cerrado y sin fallos', () => {
    const cambios: Via[] = [];
    const ed = new EditorVia(undefined, (v) => cambios.push(v));
    expect(ed.estado).toBe('vacio');
    armarOvalo(ed);
    expect(ed.via.tramos).toHaveLength(OVALO_EJEMPLO.tramos.length);
    expect(poses(ed.via)).toEqual(poses(OVALO_EJEMPLO));
    expect(validarVia(ed.via)).toEqual([]);
    expect(extremosLibres(ed.via)).toEqual([]);
    expect(ed.cerrada).toBe(true);
    expect(ed.estado).toBe('cerrada');
    expect(cambios).toHaveLength(8);
  });

  it('con el puntero: cada toque cerca del extremo libre encaja (imán) y los ids son nuevos', () => {
    const ed = new EditorVia();
    ed.elegir('recto');
    ed.apuntar([0.2, 0, 0.1]);
    expect(ed.pose()!.posicion).toEqual([0, 0, 0]); // la grilla de 0,5 m
    ed.colocar();
    ed.apuntar([0.4, 0, 2.6]); // a 0,72 m del extremo libre (fin, en z = 2)
    const f = ed.fantasma()!;
    expect(f.encaja).toBe(true);
    expect(f.fallos).toEqual([]);
    expect(f.tramo.posicion).toEqual([0, 0, 2]);
    ed.colocar();
    expect(new Set(ed.via.tramos.map((t) => t.id)).size).toBe(2);
    expect(ed.estado).toBe('colocando');
  });
});

describe('modo Vía: el tramo que no guía sale marcado con su cifra', () => {
  it('un tramo suelto lejos del extremo: «no conecta» con el hueco en m, y Encajar lo lleva al extremo', () => {
    const ed = new EditorVia();
    ed.elegir('recto');
    ed.colocar();
    ed.apuntar([0, 0, 2 + RADIO_IMAN_M + 1]); // más allá del imán: suelto en la grilla
    const f = ed.fantasma()!;
    expect(f.encaja).toBe(false);
    expect(f.fallos[0]!.tipo).toBe('no-conecta');
    expect(f.fallos[0]!.cifra!.unidad).toBe('m');
    expect(f.fallos[0]!.cifra!.limite).toBe(TOLERANCIA_CONEXION_M);
    expect(textoChipFallo(f.fallos[0]!)).toMatch(/^No conecta · \d+(,\d+)? m$/);
    expect(textoHueco(f.hueco!)).toMatch(/^queda a [\d,]+ m del extremo libre$/);
    expect(ed.estado).toBe('aviso');
    // Se puede colocar igual (criterio 9): queda marcado y no guía.
    ed.colocar();
    expect(validarVia(ed.via).map((x) => x.tipo)).toContain('no-conecta');
    ed.deshacer();
    expect(ed.encajar()).toBe(true);
    expect(ed.fantasma()!.encaja).toBe(true);
  });

  it('girar 15° en el extremo: «no conecta» con el giro en grados; −15° vuelve a encajar', () => {
    const ed = new EditorVia();
    ed.elegir('recto');
    ed.colocar();
    ed.girar(1);
    const f = ed.fantasma()!;
    expect(f.fallos[0]!.tipo).toBe('no-conecta');
    expect(f.fallos[0]!.cifra!.unidad).toBe('°');
    expect(f.fallos[0]!.cifra!.valor).toBeCloseTo(15, 6);
    ed.girar(-1);
    expect(ed.fantasma()!.encaja).toBe(true);
  });

  it('una curva bajo RADIO_MIN_M y una pendiente sobre PENDIENTE_MAX_PCT salen con su cifra y su límite (leídos del contrato)', () => {
    const ed = new EditorVia();
    ed.elegir('curva');
    while (ed.opciones.radioM >= RADIO_MIN_M) ed.cambiarRadio(-1);
    const c = ed.fantasma()!.fallos.find((x) => x.tipo === 'curva-cerrada')!;
    expect(c.cifra).toEqual({ valor: ed.opciones.radioM, unidad: 'm', limite: RADIO_MIN_M });
    ed.elegir('pendiente');
    while ((ed.opciones.desnivelM / ed.opciones.avancePendienteM) * 100 <= PENDIENTE_MAX_PCT) ed.cambiarDesnivel(1);
    const p = ed.fantasma()!.fallos.find((x) => x.tipo === 'pendiente-excesiva')!;
    expect(p.cifra!.unidad).toBe('%');
    expect(p.cifra!.limite).toBe(PENDIENTE_MAX_PCT);
    expect(textoChipFallo(p)).toMatch(/^Pendiente [\d,]+ %$/);
  });
});

describe('modo Vía: quitar, deshacer y rehacer', () => {
  it('quitar un tramo del óvalo lo abre en 2 extremos; deshacer lo devuelve igual', () => {
    const ed = new EditorVia();
    ed.reemplazar(OVALO_EJEMPLO);
    expect(ed.puedeDeshacer).toBe(false); // cargar no entra al historial
    const antes = structuredClone(ed.via);
    ed.elegir('quitar');
    ed.apuntar([0, 0.5, 5]); // sobre el recto «b»
    expect(ed.marcadoQuitar).toBe('b');
    expect(ed.libresSinTramo('b')).toBe(2);
    expect(ed.quitar()).toBe(true);
    expect(ed.via.tramos).toHaveLength(7);
    expect(ed.libres).toHaveLength(2);
    ed.deshacer();
    expect(ed.via).toEqual(antes);
    ed.rehacer();
    expect(ed.via.tramos).toHaveLength(7);
    // Colocar después de deshacer borra lo que se podía rehacer.
    ed.deshacer();
    ed.elegir('recto');
    ed.apuntar([30, 0, 30]);
    ed.colocar();
    expect(ed.puedeRehacer).toBe(false);
  });

  it('tramoCercano solo toma un tramo cuyo eje pasa cerca', () => {
    expect(tramoCercano(OVALO_EJEMPLO, [0, 0, 5])).toBe('b');
    expect(tramoCercano(OVALO_EJEMPLO, [40, 0, 40])).toBeNull();
  });
});

describe('modo Vía: cifras y generalidad', () => {
  it('las cifras llevan unidad y qué las mueve; sin tramos son «—» con su motivo, nunca 0', () => {
    const vacia = cifrasVia({ id: 'v', nombre: 'v', tramos: [] });
    for (const c of [vacia.largo, vacia.radioMin, vacia.pendienteMax]) {
      expect(c.valor).toBeNull();
      expect(c.motivo).toBeTruthy();
    }
    const ov = cifrasVia(OVALO_EJEMPLO);
    expect(ov.radioMin.valor).toBe(4);
    expect(ov.pendienteMax.valor).toBeCloseTo(12.5, 6);
    expect(ov.tramos.valor).toBe(8);
    for (const c of Object.values(ov)) {
      expect(c.unidad).toBeTruthy();
      expect(c.queLaMueve.length).toBeGreaterThan(10);
    }
  });

  it('la vía libre del contrato (trazo) se carga, se mide y se puede quitar igual que una de tramos fijos', () => {
    const ed = new EditorVia(VIA_LIBRE_EJEMPLO);
    expect(ed.estado).toBe('abierta');
    expect(ed.libres).toHaveLength(2);
    expect(cifrasVia(ed.via).largo.valor).toBeGreaterThan(20);
    // Un recto encaja en el fin del tramo libre (pose que no cae en la grilla).
    ed.elegir('recto');
    const fin = ed.libres.find((e) => e.lado === 'fin')!;
    ed.apuntar(fin.posicion);
    expect(ed.fantasma()!.encaja).toBe(true);
    ed.colocar();
    expect(validarVia(ed.via)).toEqual([]);
    expect(ed.quitar('l1')).toBe(true);
  });

  it('aGrilla lleva un punto a la grilla de 0,5 m en el suelo', () => {
    expect(aGrilla([1.26, 3, -0.74])).toEqual([1.5, 0, -0.5]);
  });

  it('F cambia la forma en orden (recto → curva → pendiente → trazo → recto) y R gira de 15° en 15° sin pasar de ±180°', () => {
    const ed = new EditorVia();
    ed.cambiarForma();
    expect(ed.herramienta).toBe('recto');
    ed.cambiarForma();
    ed.cambiarForma();
    expect(ed.herramienta).toBe('pendiente');
    // Cierre de la tanda 4 de F8: F llega también a «Trazo», como dice el comentario de `TECLAS_VIA`.
    ed.cambiarForma();
    expect(ed.herramienta).toBe('trazo');
    ed.cambiarForma();
    expect(ed.herramienta).toBe('recto');
    for (let i = 0; i < 24; i++) ed.girar(1);
    expect(ed.giroGrados).toBe(0);
  });
});
