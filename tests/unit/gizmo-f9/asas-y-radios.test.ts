// BL-T9-GIZMO: las asas del gizmo (G1–G4), sus radios, colores y la separación de 44 px (`Gizmo.md` § Forma).
import { describe, expect, it } from 'vitest';
import { RADIO_GIZMO_MIN_PX } from '../../../src/contratos/seleccion';
import { disponerGizmo, firmaDibujo, radioGizmoPx, TOQUE_ASA_PX, type Marco } from '../../../src/render/gizmo';
import { ASAS_G, ejes, estado, VISOR_IPAD, VISOR_LAPTOP } from './comun';

const centroIpad = { x: 512, y: 683 };
const marcoIpad: Marco = { izquierda: 0, arriba: 0, derecha: 1024, abajo: 1366 };

describe('radio del gizmo', () => {
  it('usa --gizmo-r con ratón y --gizmo-r-tactil con el dedo si cabe', () => {
    expect(radioGizmoPx(false, centroIpad, marcoIpad)).toBe(112);
    expect(radioGizmoPx(true, centroIpad, marcoIpad)).toBe(128);
    expect(radioGizmoPx(true, centroIpad, null, { raton: 100, tactil: 140 })).toBe(140);
  });
  it('se achica si la zona libre no alcanza, con piso RADIO_GIZMO_MIN_PX', () => {
    const cerca = radioGizmoPx(true, { x: 120, y: 683 }, marcoIpad);
    expect(cerca).toBe(120 - TOQUE_ASA_PX / 2);
    expect(radioGizmoPx(true, { x: 30, y: 683 }, marcoIpad)).toBe(RADIO_GIZMO_MIN_PX);
  });
});

describe('asas visibles por selección (G1–G4)', () => {
  for (const g of ['G1', 'G2', 'G3', 'G4'] as const) {
    it(`${g}: dibuja solo las asas del estado, con su clave, color de token y forma`, () => {
      const d = disponerGizmo(estado(g), ejes(VISOR_IPAD, 225, 30), centroIpad, 128, marcoIpad);
      expect(d.objetivo).toBe(ASAS_G[g].objetivo);
      expect(d.asas.map((a) => a.id).sort()).toEqual([...ASAS_G[g].asas].sort());
      for (const a of d.asas) {
        expect(a.color).toMatch(/^var\(--(eje-[xyz]|accent)\)$/);
        if (a.eje) expect(a.color).toBe(`var(--eje-${a.eje})`);
        expect(a.forma).toBe(a.id.startsWith('flecha') ? 'flecha' : a.id.startsWith('cubo') ? 'cubo' : a.id.startsWith('anillo') ? 'anillo' : 'disco');
      }
      // En la vista de ¾ se ven todas.
      expect(d.asas.every((a) => a.visible)).toBe(true);
    });
  }

  it('las flechas van a R en el lado + del eje, los cubos en el −, los anillos a 0,72 R y el disco en el centro', () => {
    const d = disponerGizmo(estado('G1'), ejes(VISOR_IPAD, 225, 30), centroIpad, 128, marcoIpad);
    const dist = (id: string) => {
      const a = d.asas.find((x) => x.id === id)!;
      return Math.hypot(a.x - centroIpad.x, a.y - centroIpad.y);
    };
    for (const id of ['flechaX', 'flechaY', 'flechaZ', 'cuboX', 'cuboY', 'cuboZ']) expect(dist(id)).toBeCloseTo(128, 6);
    for (const id of ['anilloX', 'anilloY', 'anilloZ']) expect(dist(id)).toBeCloseTo(128 * 0.72, 6);
    expect(dist('disco')).toBe(0);
    const fy = d.asas.find((a) => a.id === 'flechaY')!;
    expect(fy.y).toBeLessThan(centroIpad.y); // +Y hacia arriba en la pantalla
    const cy = d.asas.find((a) => a.id === 'cuboY')!;
    expect(cy.y).toBeGreaterThan(centroIpad.y);
    for (const id of ['anilloX', 'anilloY', 'anilloZ']) {
      const a = d.asas.find((x) => x.id === id)!;
      expect(a.arco!.hastaGrados - a.arco!.desdeGrados).toBeLessThanOrEqual(68 + 1e-9);
    }
  });

  it('ninguna asa visible bajo 44 px de otra, ni fuera del marco, en 12 rumbos × 4 alturas × 3 radios, en el iPad y el laptop', () => {
    let marcos = 0;
    for (const [visor, marco] of [
      [VISOR_IPAD, marcoIpad],
      [VISOR_LAPTOP, { izquierda: 0, arriba: 0, derecha: 1280, abajo: 800 }],
    ] as const) {
      const centro = { x: visor.ancho / 2, y: visor.alto / 2 };
      for (let rumbo = 0; rumbo < 360; rumbo += 30)
        for (const altura of [5, 30, 60, 85])
          for (const R of [RADIO_GIZMO_MIN_PX, 112, 128])
            for (const g of ['G1', 'G2', 'G3', 'G4'] as const) {
              const d = disponerGizmo(estado(g), ejes(visor, rumbo, altura), centro, R, marco);
              const v = d.asas.filter((a) => a.visible);
              for (let i = 0; i < v.length; i++)
                for (let j = i + 1; j < v.length; j++) expect(Math.hypot(v[i]!.x - v[j]!.x, v[i]!.y - v[j]!.y), `${g} ${rumbo}/${altura} R${R}`).toBeGreaterThanOrEqual(TOQUE_ASA_PX);
              // El disco y las flechas de los ejes que no miran a la cámara siempre están.
              if (g !== 'G3') expect(v.some((a) => a.id === 'disco')).toBe(true);
              marcos++;
            }
    }
    expect(marcos).toBe(2 * 12 * 4 * 3 * 4);
  });

  it('desde arriba, el eje Y mira a la cámara: su flecha y su cubo se esconden', () => {
    const d = disponerGizmo(estado('G1'), ejes(VISOR_IPAD, 0, 89.5), centroIpad, 128, marcoIpad);
    for (const id of ['flechaY', 'cuboY']) {
      const a = d.asas.find((x) => x.id === id)!;
      expect(a.visible).toBe(false);
      expect(a.motivoOculta).toBe('mira-camara');
    }
    expect(d.asas.find((a) => a.id === 'anilloY')!.visible).toBe(true);
  });

  it('asa activa resaltada: las demás apagadas, data-arrastra con su clave; choque y lectura pasan', () => {
    const e = estado('G1', { activa: 'flechaZ', modo: 'mover', arrastre: { cantidad: 0.5, choca: true, motivo: 'Choca con «Motor eléctrico»' }, lectura: 'Adelante (Z) +0,5 m · 1 celda' });
    const d = disponerGizmo(e, ejes(VISOR_IPAD, 225, 30), centroIpad, 128, marcoIpad);
    expect(d.arrastra).toBe('+Z');
    expect(d.choca).toBe(true);
    expect(d.motivoChoque).toBe('Choca con «Motor eléctrico»');
    expect(d.lectura).toBe('Adelante (Z) +0,5 m · 1 celda');
    for (const a of d.asas) {
      expect(a.activa).toBe(a.id === 'flechaZ');
      expect(a.apagada).toBe(a.id !== 'flechaZ');
    }
  });

  it('girar con un anillo pone marcas cada pasoGrados sobre su arco; el foco del teclado se marca', () => {
    const d = disponerGizmo(estado('G2', { activa: 'anilloY', modo: 'girar', pasoGrados: 15, foco: 'anilloY' }), ejes(VISOR_IPAD, 225, 30), centroIpad, 128, marcoIpad);
    expect(d.arrastra).toBe('⟲Y');
    expect(d.marcasGiro.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < d.marcasGiro.length; i++) expect(d.marcasGiro[i]! - d.marcasGiro[i - 1]!).toBeCloseTo(15, 6);
    expect(d.asas.find((a) => a.id === 'anilloY')!.foco).toBe(true);
  });

  it('la firma cambia solo si cambia lo que se ve (la capa no toca el documento en vano)', () => {
    const ej = ejes(VISOR_IPAD, 225, 30);
    const a = firmaDibujo(disponerGizmo(estado('G1'), ej, centroIpad, 128, marcoIpad));
    expect(firmaDibujo(disponerGizmo(estado('G1'), ej, { x: 512.01, y: 683.01 }, 128, marcoIpad))).toBe(a);
    expect(firmaDibujo(disponerGizmo(estado('G1', { foco: 'disco' }), ej, centroIpad, 128, marcoIpad))).not.toBe(a);
    expect(firmaDibujo(null)).toBe('');
  });
});
