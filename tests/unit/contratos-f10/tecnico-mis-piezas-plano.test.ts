// F10 · BL-T10-CONTRATOS: modo técnico (D-91), «Mis piezas» (D-94), el plano con los campos nuevos, la superficie bajo el puntero, el reflejo por tipo de pieza
// y los botones de entrada de F10.
import { describe, expect, it } from 'vitest';
import { BOTONES, BOTONES_F10, botonesSueltos } from '../../../src/contratos/entrada';
import { reflejoPorDefecto } from '../../../src/contratos/catalogo';
import type { ResumenEnsamble } from '../../../src/contratos/ensambles';
import {
  CAMPO_CLASE_DESCARTADA,
  CATEGORIA_MIS_PIEZAS,
  ensambleDeIdCatalogo,
  idCatalogoMiPieza,
  leerEnsamble,
  miPiezaDesde,
  misPiezas,
  resumenEnsamble,
} from '../../../src/contratos/ensambles';
import { leerVehiculoDePlano } from '../../../src/contratos/planos';
import {
  acotarValoresTecnicos,
  ESCALA_TECNICO_MAX_PCT,
  grafoATecnico,
  leerNumeroTecnico,
  normalizarGiroDecimas,
  POSICION_TECNICO_MAX_MM,
  superficieBienFormada,
  TAMANO_TECNICO_MIN_MM,
  TECLAS_F10,
  tecnicoAGrafo,
  TOQUE_LARGO_MS,
} from '../../../src/contratos/seleccion';
import {
  CARRO_F10_EJEMPLO,
  ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO,
  FOCO_EN_RAMPA_F10,
  MI_PIEZA_MOTOR_Y_CAJA_F10,
  PLANO_EJEMPLO,
  PLANO_F10_EJEMPLO,
  VALORES_TECNICOS_FOCO_F10,
  VALORES_TECNICOS_FUERA_F10,
} from '../../../src/contratos/ejemplos';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';

describe('modo técnico (D-91)', () => {
  it('lee números con coma o punto y los redondea; lo que no es número no cambia nada', () => {
    expect(leerNumeroTecnico('12,6')).toBe(13);
    expect(leerNumeroTecnico(' -0.4 ')).toBe(0);
    expect(Object.is(leerNumeroTecnico('-0,4'), 0)).toBe(true);
    expect(leerNumeroTecnico('')).toBeNull();
    expect(leerNumeroTecnico('abc')).toBeNull();
  });

  it('el giro va a (−180,0°, 180,0°]', () => {
    expect([3700, 1800, -1800, 1801, -3600, 0].map(normalizarGiroDecimas)).toEqual([100, 1800, 1800, -1799, 0, 0]);
  });

  it('acota y dice qué cambió', () => {
    const { valores, cambiados } = acotarValoresTecnicos(VALORES_TECNICOS_FUERA_F10);
    expect(valores).toEqual({ posicionMm: [POSICION_TECNICO_MAX_MM, 0, -3], giroDecimas: [100, 1800, 0], tamanoMm: [TAMANO_TECNICO_MIN_MM, 500, 500] });
    expect(cambiados).toEqual(['posicionMm', 'giroDecimas', 'tamanoMm']);
    expect(acotarValoresTecnicos(VALORES_TECNICOS_FOCO_F10)).toEqual({ valores: VALORES_TECNICOS_FOCO_F10, cambiados: [] });
    expect(acotarValoresTecnicos(VALORES_TECNICOS_FOCO_F10, { tamanoMm: [300, 1000] }).valores.tamanoMm).toEqual([300, 300, 300]);
    const escala = acotarValoresTecnicos({ posicionMm: [0, 0, 0], giroDecimas: [0, 0, 0], escalaPct: 250.4 });
    expect([escala.valores.escalaPct, escala.cambiados]).toEqual([ESCALA_TECNICO_MAX_PCT, ['escalaPct']]);
  });

  it('convierte a metros y grados del grafo y vuelve', () => {
    expect(tecnicoAGrafo(VALORES_TECNICOS_FOCO_F10)).toEqual({ posicion: [0.25, 0.516, 0.546], rotacion: [21.8, 0, 0], tamanoM: [0.25, 0.25, 0.25] });
    expect(tecnicoAGrafo({ posicionMm: [1, 2, 3], giroDecimas: [0, 0, 0], escalaPct: 150 }).factorEscala).toBe(1.5);
    expect(grafoATecnico({ posicion: FOCO_EN_RAMPA_F10.posicion, rotacion: FOCO_EN_RAMPA_F10.rotacion, tamanoM: [0.25, 0.25, 0.25] })).toEqual(VALORES_TECNICOS_FOCO_F10);
    expect(grafoATecnico(tecnicoAGrafo(VALORES_TECNICOS_FOCO_F10))).toEqual(VALORES_TECNICOS_FOCO_F10);
  });
});

describe('«Mis piezas» (D-94)', () => {
  it('lee del ensamble guardado nombre, miniatura, cuenta y masa, sin almacén nuevo', () => {
    const r = resumenEnsamble(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO);
    expect(MI_PIEZA_MOTOR_Y_CAJA_F10).toEqual({
      idCatalogo: idCatalogoMiPieza(r.id),
      ensamble: r.id,
      nombre: r.nombre,
      miniatura: r.miniatura,
      cuentaPiezas: r.piezas,
      masaKg: r.masaKg,
      clase: 'ensamble',
      etiqueta: 'Ensamble',
    });
    expect(CATEGORIA_MIS_PIEZAS).toBe('Mis piezas');
  });

  it('distingue la pieza mía del ensamble, y la clase viaja al leer', () => {
    const mia = { ...ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO, clase: 'pieza' as const };
    expect(miPiezaDesde(mia)).toMatchObject({ clase: 'pieza', etiqueta: 'Mía' });
    const leido = leerEnsamble(JSON.parse(JSON.stringify(mia)), () => true);
    expect(leido.ok && leido.ensamble.clase).toBe('pieza');
    const malo = leerEnsamble({ ...JSON.parse(JSON.stringify(mia)), clase: 'otra' }, () => true);
    expect(malo.ok && [malo.ensamble.clase, malo.camposDescartados.includes(CAMPO_CLASE_DESCARTADA)]).toEqual([undefined, true]);
    const antes = leerEnsamble(JSON.parse(JSON.stringify(ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO)), () => true);
    expect(antes.ok && antes.ensamble.clase).toBeUndefined();
  });

  it('el id de catálogo va y vuelve y no se confunde con un tipo', () => {
    expect(ensambleDeIdCatalogo(idCatalogoMiPieza('abc'))).toBe('abc');
    expect(ensambleDeIdCatalogo('bloque')).toBeNull();
    expect(ensambleDeIdCatalogo('ensamble:')).toBeNull();
  });

  it('la lista va de la más reciente a la más vieja, y a igual fecha por nombre', () => {
    const b: ResumenEnsamble[] = [
      { id: 'a', nombre: 'Zeta', actualizado: '2026-12-01T00:00:00Z', miniatura: null, piezas: 2, masaKg: 3 },
      { id: 'b', nombre: 'Ala', actualizado: '2026-12-05T00:00:00Z', miniatura: null, piezas: 1, masaKg: 1, clase: 'pieza' },
      { id: 'c', nombre: 'Beta', actualizado: '2026-12-01T00:00:00Z', miniatura: null, piezas: 4, masaKg: 9 },
    ];
    expect(misPiezas(b).map((m) => m.ensamble)).toEqual(['b', 'c', 'a']);
  });
});

describe('plano con lo de F10', () => {
  it('hace ida y vuelta sin descartar nada', () => {
    const r = leerVehiculoDePlano(PLANO_F10_EJEMPLO, () => true);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grafo).toEqual(CARRO_F10_EJEMPLO);
    expect([r.camposDescartados, r.unionesDescartadas, r.soloLectura, r.migrado]).toEqual([undefined, undefined, false, false]);
    const otra = leerGrafo(aTexto(r.grafo), () => true);
    expect(otra.ok && otra.grafo).toEqual(CARRO_F10_EJEMPLO);
  });

  it('un plano de F9 carga igual', () => {
    const r = leerVehiculoDePlano(PLANO_EJEMPLO, () => true);
    expect(r.ok && r.grafo).toEqual(PLANO_EJEMPLO.vehiculo.grafo);
    expect(r.ok && [r.camposDescartados, r.unionesDescartadas]).toEqual([undefined, undefined]);
  });
});

describe('superficie bajo el puntero, reflejo por tipo y entrada de F10', () => {
  it('superficieBienFormada', () => {
    expect(superficieBienFormada({ pieza: 'b1', punto: [0.25, 0.4, 0.5], normal: [0, 1, 0], aproximada: false })).toBe(true);
    expect(superficieBienFormada({ pieza: '', punto: [0, 0, 0], normal: [0, 1, 0], aproximada: false })).toBe(false);
    expect(superficieBienFormada({ pieza: 'b1', punto: [0, 0, 0], normal: [0, 2, 0], aproximada: false })).toBe(false);
    expect(superficieBienFormada({ pieza: 'b1', punto: [0, 0, 0], normal: [0, 1, 0] })).toBe(false);
  });

  it('reflejo por categoría, y el de la definición manda', () => {
    expect(['rueda', 'motor', 'propulsor', 'mecanismo', 'rueda-tren'].map((c) => reflejoPorDefecto({ categoria: c as never }))).toEqual(['giro', 'giro', 'giro', 'giro', 'giro']);
    expect(reflejoPorDefecto({ categoria: 'ala' })).toBe('lado');
    expect(reflejoPorDefecto({ categoria: 'estructura' })).toBe('forma');
    expect(reflejoPorDefecto({ categoria: 'estructura', reflejo: 'lado' })).toBe('lado');
  });

  it('los botones de F10 están en BOTONES, juntos después de duplicar, sin mover los de antes, con su tecla propuesta', () => {
    const i = BOTONES.indexOf('espejo');
    expect(BOTONES[i - 1]).toBe('duplicar');
    expect(BOTONES[i + BOTONES_F10.length]).toBe('frenteIzquierda');
    expect(BOTONES.slice(i, i + BOTONES_F10.length)).toEqual([...BOTONES_F10]);
    expect(BOTONES.slice(-6)).toEqual(['viaColocarTramo', 'viaGirar', 'viaQuitar', 'viaCambiarForma', 'viaAnadirPunto', 'modoVia']);
    expect(Object.keys(TECLAS_F10).sort()).toEqual([...BOTONES_F10].sort());
    for (const b of BOTONES_F10) expect(botonesSueltos()[b]).toBe(false);
    expect(TOQUE_LARGO_MS).toBe(400);
  });
});
