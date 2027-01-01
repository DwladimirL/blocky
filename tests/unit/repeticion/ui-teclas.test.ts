// BL-T15-REPETICION (D-132): cada tecla da su orden, ninguna llega al vehículo con la repetición abierta, y lo grabado se suelta cuando ya no vale.
import { describe, expect, it } from 'vitest';
import { GuardaRepeticion } from '../../../src/arranque/repeticion';
import { ordenDeBoton } from '../../../src/perezoso/repeticion';
import { BOTONES, BOTONES_REPETICION, EJES, type BotonEntrada } from '../../../src/contratos/entrada';
import { ordenRepeticionBienFormada, SIN_PRUEBA_QUE_REPETIR, type EstadoRepeticion } from '../../../src/contratos/repeticion';
import { hojaDeAtajos } from '../../../src/entrada/atajos';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import type { Grabacion } from '../../../src/manejo/repeticion/grabadora';

const estado = (x: Partial<EstadoRepeticion> = {}): EstadoRepeticion => ({
  disponible: { ok: true }, fallo: null, abiertaDesde: 'prueba', duracionS: 10, muestrasPorSegundo: 60, instanteS: 5, velocidad: 1, enMarcha: true, alFinal: false,
  camara: { tipo: 'persecucion' }, camaras: [{ tipo: 'libre' }, { tipo: 'persecucion' }], marcas: [], lectura: null, ...x,
});

function abierta(): EstadoEntrada {
  const e = new EstadoEntrada();
  e.perfil = { modo: 'manejo', vehiculo: 'tierra' };
  e.fijarRepeticion(true);
  return e;
}
/** Los botones pulsados al apretar una tecla con la repetición abierta. */
function pulsa(codigo: string, mod = { ctrl: false, shift: false }): BotonEntrada[] {
  const e = abierta();
  e.procesarTecla(codigo, true, mod);
  const a = e.leer(0);
  return BOTONES.filter((b) => a.pulsados[b]);
}
const ordenes = (codigo: string, e: EstadoRepeticion, shift = false) => pulsa(codigo, { ctrl: false, shift }).map((b) => ordenDeBoton(b, e)).filter((o) => o !== null);

describe('repetición: cada tecla da su orden', () => {
  it.each([
    ['Space', false, { orden: 'pausar' }],
    ['ArrowLeft', false, { orden: 'saltar', segundos: -0.5 }],
    ['ArrowRight', false, { orden: 'saltar', segundos: 0.5 }],
    ['ArrowLeft', true, { orden: 'saltar-muestras', muestras: -1 }],
    ['ArrowRight', true, { orden: 'saltar-muestras', muestras: 1 }],
    ['ArrowDown', false, { orden: 'velocidad', velocidad: 0.5 }],
    ['KeyC', false, { orden: 'camara', camara: { tipo: 'libre' } }],
    ['Escape', false, { orden: 'cerrar' }],
  ] as const)('%s (Mayús: %s)', (codigo, shift, orden) => {
    const r = ordenes(codigo, estado(), shift);
    expect(r).toEqual([orden]);
    expect(ordenRepeticionBienFormada(r[0]).ok).toBe(true);
  });

  it('Espacio reproduce si está en pausa; ↑ y ↓ se quedan en los extremos', () => {
    expect(ordenes('Space', estado({ enMarcha: false }))).toEqual([{ orden: 'reproducir' }]);
    expect(ordenes('ArrowUp', estado())).toEqual([]);
    expect(ordenes('ArrowUp', estado({ velocidad: 0.25 }))).toEqual([{ orden: 'velocidad', velocidad: 0.5 }]);
    expect(ordenes('ArrowDown', estado({ velocidad: 0.25 }))).toEqual([]);
  });

  it('+ y − se mantienen, y W A S D giran la cámara', () => {
    const e = abierta();
    e.procesarTecla('Equal', true, { ctrl: false, shift: true });
    e.procesarTecla('KeyD', true);
    e.leer(0);
    let a = e.leer(1);
    expect([a.botones.repeticionAcercar, a.ejes.camaraX]).toEqual([true, 1]);
    e.procesarTecla('Equal', false);
    e.procesarTecla('KeyD', false);
    a = e.leer(2);
    expect([a.botones.repeticionAcercar, a.ejes.camaraX]).toEqual([false, 0]);
  });

  it('mantener una flecha repite el salto; mantener Espacio no', () => {
    const e = abierta();
    e.procesarTecla('ArrowLeft', true, { ctrl: false, shift: false }, true);
    e.procesarTecla('Space', true, { ctrl: false, shift: false }, true);
    const a = e.leer(0);
    expect([a.pulsados.repeticionAtras, a.pulsados.repeticionMarcha]).toEqual([true, false]);
  });
});

describe('repetición: el vehículo no se entera', () => {
  it('ninguna tecla del manejo mueve un eje del vehículo ni pulsa sus botones', () => {
    const propios = new Set<BotonEntrada>([...BOTONES_REPETICION, 'camaraSiguiente', 'subirNivel', 'ayudaTeclas', 'silencio']);
    for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyN', 'KeyP', 'KeyV', 'Space', 'ShiftLeft', 'ArrowUp', 'ArrowDown', 'Digit1']) {
      const e = abierta();
      e.procesarTecla(c, true);
      const a = e.leer(0);
      for (const eje of EJES) if (eje !== 'camaraX' && eje !== 'camaraY') expect(a.ejes[eje], `${c} · ${eje}`).toBe(0);
      expect(BOTONES.filter((b) => a.pulsados[b] && !propios.has(b)), c).toEqual([]);
    }
  });

  it('abrir y cerrar sueltan lo apretado: los ejes vuelven a 0', () => {
    const e = new EstadoEntrada();
    e.perfil = { modo: 'manejo', vehiculo: 'tierra' };
    e.procesarTecla('KeyW', true);
    expect(e.leer(0).ejes.acelerar).toBe(1);
    e.fijarRepeticion(true);
    expect(EJES.every((x) => e.leer(1).ejes[x] === 0)).toBe(true);
    e.procesarTecla('KeyD', true);
    e.fijarRepeticion(false);
    expect(EJES.every((x) => e.leer(2).ejes[x] === 0)).toBe(true);
  });

  it('Mayús + P abre en la prueba y en el taller; la P sola sigue siendo la de antes', () => {
    for (const modo of ['taller', 'manejo'] as const) {
      const e = new EstadoEntrada();
      e.perfil = { modo, vehiculo: 'tierra' };
      e.procesarTecla('KeyP', true, { ctrl: false, shift: true });
      expect(e.leer(0).pulsados.repeticion, modo).toBe(true);
      e.procesarTecla('KeyP', false);
      e.procesarTecla('KeyP', true);
      expect(e.leer(1).pulsados.repeticion, modo).toBe(false);
    }
  });

  it('Espacio sigue la prueba solo si está en pausa; si no, es lo de siempre', () => {
    const e = new EstadoEntrada();
    e.perfil = { modo: 'manejo', vehiculo: 'tierra' };
    e.procesarTecla('Space', true);
    expect(e.leer(0).pulsados.seguirPrueba).toBe(false);
    e.procesarTecla('Space', false);
    e.fijarPausa(true);
    e.procesarTecla('Space', true);
    expect(e.leer(1).pulsados.seguirPrueba).toBe(true);
  });

  it('la hoja «?» lista sus teclas', () => {
    const filas = hojaDeAtajos('repeticion').flatMap((g) => g.filas);
    expect(filas.length).toBeGreaterThanOrEqual(12);
    expect(JSON.stringify(hojaDeAtajos('prueba'))).toContain('Ver la repetición');
    expect(JSON.stringify(hojaDeAtajos('taller'))).toContain('Ver la repetición');
  });
});

describe('repetición: cuándo se suelta lo grabado', () => {
  const grabacion = { disponible: { ok: true } } as Grabacion;

  it('sin probar no hay nada que ver', () => {
    const g = new GuardaRepeticion();
    expect(g.disponible).toBe(SIN_PRUEBA_QUE_REPETIR);
    g.soltar('abrir Mundo');
    expect(g.disponible).toBe(SIN_PRUEBA_QUE_REPETIR);
  });

  it('al volver al taller se guarda; otra prueba la reemplaza', () => {
    const g = new GuardaRepeticion();
    g.guardar(grabacion);
    expect([g.grabacion, g.disponible]).toEqual([grabacion, { ok: true }]);
    g.olvidar();
    expect([g.grabacion, g.disponible]).toEqual([null, SIN_PRUEBA_QUE_REPETIR]);
  });

  it.each(['cambiar el terreno', 'abrir Vía', 'abrir Mundo'])('al %s se suelta y lo dice', (causa) => {
    const g = new GuardaRepeticion();
    g.guardar(grabacion);
    g.soltar(causa);
    expect(g.grabacion).toBeNull();
    expect(g.disponible).toMatchObject({ ok: false, motivo: 'caducada', texto: `Ya no está: se borró al ${causa}. Prueba de nuevo.` });
    // Otra causa después no cambia el motivo.
    g.soltar('abrir Vía');
    expect(g.disponible).toMatchObject({ texto: `Ya no está: se borró al ${causa}. Prueba de nuevo.` });
  });
});
