// BL-T3-PANEL · las operaciones puras del panel del motor y del material: cilindros dentro de los rangos del catálogo, choques, vista previa ▲▼.
import { describe, expect, it } from 'vitest';
import { RANGOS_MOTOR } from '../../../src/catalogo';
import { admiteMaterial } from '../../../src/catalogo/materiales';
import {
  ajusteDe,
  cambiarCilindro,
  CAMPOS_CILINDRO,
  cifrasDeUnMotor,
  configuracionDe,
  evaluarMotor,
  filasDeMaterial,
  filasDeMotor,
  fijarNumeroDeCilindros,
  grafoConMaterial,
  grafoConMotor,
  opcionesDeMaterial,
  puedeElegirMaterial,
  rangoDeCampo,
  TEXTOS_CAMPO,
  tipoDeAjuste,
} from '../../../src/editor/motor';
import { esMejorDe } from '../../../src/stats/calculo';
import { def, vehiculoConMotor } from './ayudas';

const motorBase = () => vehiculoConMotor().piezas.find((p) => p.uid === 'm1')!;
const configBase = () => configuracionDe(def('motor-cilindros')!, motorBase());

describe('el número de cilindros', () => {
  it('de 4 a 6: los dos nuevos copian al último y no chocan con ninguno', () => {
    const { config, notas } = fijarNumeroDeCilindros(configBase(), 6);
    expect(config.cilindros).toHaveLength(6);
    expect(notas).toEqual([]);
    expect(evaluarMotor(config).valida).toBe(true);
  });

  it('el máximo es 12 y el mínimo 1; pedir más o menos se recorta y se dice', () => {
    expect(fijarNumeroDeCilindros(configBase(), 12).config.cilindros).toHaveLength(12);
    const de13 = fijarNumeroDeCilindros(configBase(), 13);
    expect(de13.config.cilindros).toHaveLength(RANGOS_MOTOR.cilindros[1]);
    expect(de13.notas[0]).toMatch(/de 1 a 12 cilindros/);
    expect(fijarNumeroDeCilindros(configBase(), 0).config.cilindros).toHaveLength(1);
    expect(evaluarMotor(fijarNumeroDeCilindros(configBase(), 12).config).valida).toBe(true);
  });

  it('quitar saca el último', () => {
    expect(fijarNumeroDeCilindros(configBase(), 2).config.cilindros.map((c) => c.posicionMm)).toEqual([100, 200]);
  });

  it('doce cilindros de 120 mm (los más gordos) caben en el bloque y el motor es válido', () => {
    const gordo = cambiarCilindro(fijarNumeroDeCilindros(configBase(), 1).config, 0, 'diametroMm', 120).config;
    const r = fijarNumeroDeCilindros(gordo, 12);
    expect(r.config.cilindros).toHaveLength(12);
    expect(evaluarMotor(r.config).valida).toBe(true);
  });
});

describe('un número de un cilindro', () => {
  it('cada campo tiene unidad, «qué lo mueve» y rangos del catálogo', () => {
    for (const k of CAMPOS_CILINDRO) {
      expect(TEXTOS_CAMPO[k].unidad.length).toBeGreaterThan(0);
      expect(TEXTOS_CAMPO[k].queLaMueve.length).toBeGreaterThan(30);
    }
    expect(rangoDeCampo('diametroMm')).toMatchObject({ min: 40, max: 120 });
    expect(rangoDeCampo('carreraMm')).toMatchObject({ min: 40, max: 120 });
    expect(rangoDeCampo('anguloBancadaGrados')).toMatchObject({ min: -90, max: 90, paso: 15 });
    expect(rangoDeCampo('posicionMm', { diametroMm: 100 })).toMatchObject({ min: 50, max: 1550 });
  });

  it('un valor fuera de rango se recorta al límite y se avisa; el ángulo va al paso de 15°', () => {
    const grande = cambiarCilindro(configBase(), 0, 'diametroMm', 500);
    expect(grande.config.cilindros[0]!.diametroMm).toBe(120);
    expect(grande.notas[0]).toMatch(/diámetro/);
    expect(cambiarCilindro(configBase(), 1, 'anguloBancadaGrados', 50).config.cilindros[1]!.anguloBancadaGrados).toBe(45);
    expect(cambiarCilindro(configBase(), 1, 'carreraMm', 10).config.cilindros[1]!.carreraMm).toBe(40);
  });

  it('no cambia el motor original (la configuración nueva es otra)', () => {
    const base = configBase();
    cambiarCilindro(base, 0, 'diametroMm', 100);
    expect(base.cilindros[0]!.diametroMm).toBe(80);
  });

  it('dos cilindros que chocan hacen el motor inválido, con el motivo; separarlos lo arregla', () => {
    const choca = cambiarCilindro(configBase(), 1, 'posicionMm', 110).config;
    const ev = evaluarMotor(choca);
    expect(ev.valida).toBe(false);
    expect(ev.motivo).toMatch(/choca/);
    // En V a 90° los dos caben aunque estén en la misma posición.
    let v = cambiarCilindro(choca, 1, 'posicionMm', 100).config;
    v = cambiarCilindro(v, 0, 'anguloBancadaGrados', 45).config;
    v = cambiarCilindro(v, 1, 'anguloBancadaGrados', -45).config;
    expect(evaluarMotor(v).valida).toBe(true);
  });
});

describe('aplicar el motor al grafo (sin tocar el original)', () => {
  it('un motor válido entra a la pieza; el grafo de antes queda igual', () => {
    const g = vehiculoConMotor();
    const r = grafoConMotor(g, def, 'm1', fijarNumeroDeCilindros(configBase(), 6).config);
    expect(r.ok).toBe(true);
    expect(r.grafo.piezas.find((p) => p.uid === 'm1')!.motor!.cilindros).toHaveLength(6);
    expect(g.piezas.find((p) => p.uid === 'm1')!.motor).toBeUndefined();
  });

  it('un motor que choca no se aplica y dice por qué', () => {
    const r = grafoConMotor(vehiculoConMotor(), def, 'm1', cambiarCilindro(configBase(), 1, 'posicionMm', 110).config);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/choca/);
  });

  it('solo un motor de cilindros acepta una configuración de motor', () => {
    const r = grafoConMotor(vehiculoConMotor(), def, 'b1', configBase());
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/no es un motor de cilindros/);
  });

  it('el material de la pieza y el del bloque del motor se guardan juntos', () => {
    const g = vehiculoConMotor({ material: 'acero' });
    const r = grafoConMotor(g, def, 'm1', configBase());
    expect(r.grafo.piezas.find((p) => p.uid === 'm1')!.motor!.material).toBe('acero');
  });
});

describe('el material', () => {
  it('bloque y cono admiten los cuatro; una rueda solo el suyo: no hay nada que elegir', () => {
    expect(opcionesDeMaterial(def('bloque')!).filter((o) => o.permitido).map((o) => o.id)).toEqual(['madera', 'aluminio', 'acero', 'fibra']);
    expect(puedeElegirMaterial(def('bloque')!)).toBe(true);
    expect(puedeElegirMaterial(def('rueda')!)).toBe(false);
    expect(opcionesDeMaterial(def('motor-cilindros')!).filter((o) => o.permitido).map((o) => o.id)).toEqual(['aluminio', 'acero', 'fibra']);
  });

  it('qué muestra el panel: el motor de cilindros, el material, o nada', () => {
    expect(tipoDeAjuste(def('motor-cilindros'))).toBe('motor');
    expect(tipoDeAjuste(def('bloque'))).toBe('material');
    // La rueda tiene radio y ancho que ajustar (D-43): su panel es el de «rueda», y su material sigue ahí también (BL-T4-VISTA).
    expect(tipoDeAjuste(def('rueda'))).toBe('rueda');
    expect(tipoDeAjuste(undefined)).toBe('ninguno');
  });

  it('elegir acero en un bloque: la pieza lleva el material; uno que no admite no se aplica', () => {
    const g = vehiculoConMotor();
    const r = grafoConMaterial(g, def, 'b1', 'acero');
    expect(r.ok).toBe(true);
    expect(r.grafo.piezas.find((p) => p.uid === 'b1')!.material).toBe('acero');
    expect(admiteMaterial(def('motor-cilindros')!, 'madera')).toBe(false);
    const mala = grafoConMaterial(g, def, 'm1', 'madera');
    expect(mala.ok).toBe(false);
    expect(mala.motivo).toMatch(/no admite madera/);
  });

  it('en un motor de cilindros el material se guarda también en el bloque del motor, y «de fábrica» lo devuelve', () => {
    const a = grafoConMaterial(vehiculoConMotor(), def, 'm1', 'acero');
    const motor = a.grafo.piezas.find((p) => p.uid === 'm1')!;
    expect(motor.material).toBe('acero');
    expect(motor.motor!.material).toBe('acero');
    const fab = grafoConMaterial(a.grafo, def, 'm1', null);
    const m2 = fab.grafo.piezas.find((p) => p.uid === 'm1')!;
    expect(m2.material).toBeUndefined();
    expect(m2.motor!.material).toBe('aluminio');
    expect(ajusteDe(fab.grafo, 'm1')).toEqual({ material: null, motor: expect.objectContaining({ material: 'aluminio' }) });
  });
});

describe('la vista previa ▲▼ de antes y después', () => {
  const nuevoMotor = (n: number) => {
    const g = vehiculoConMotor();
    const r = grafoConMotor(g, def, 'm1', fijarNumeroDeCilindros(configBase(), n).config);
    return { antes: g.piezas.find((p) => p.uid === 'm1')!, despues: r.grafo.piezas.find((p) => p.uid === 'm1')! };
  };

  it('seis cifras con unidad y «qué las mueve»: cilindrada, par, potencia, rpm, consumo en L/h y masa', () => {
    const { antes } = nuevoMotor(4);
    const c = cifrasDeUnMotor(def, antes);
    expect(c.map((x) => x.unidad)).toEqual(['cm³', 'N·m', 'kW', 'rpm', 'L/h', 'kg']);
    for (const x of c) {
      expect(x.queLaMueve.length).toBeGreaterThan(20);
      expect(x.valor).not.toBeNull();
    }
  });

  it('con más cilindros suben la cilindrada, el par, la potencia, el consumo y la masa; las rpm no cambian', () => {
    const { antes, despues } = nuevoMotor(6);
    const f = Object.fromEntries(filasDeMotor(def, antes, despues).map((c) => [c.clave, c]));
    for (const k of ['cilindrada', 'parMotor', 'potenciaMotor', 'consumoMotor', 'masaMotor']) expect(f[k]!.sentido).toBe('sube');
    expect(f.rpmMotor!.sentido).toBe('igual');
    // Más par y potencia es mejor (verde); más consumo y más masa, peor (rojo); la cilindrada sola no es ni una cosa ni otra.
    expect(f.parMotor!.esMejor).toBe(true);
    expect(f.consumoMotor!.esMejor).toBe(false);
    expect(f.masaMotor!.esMejor).toBe(false);
    expect(f.cilindrada!.esMejor).toBeNull();
    // Seis cilindros de 1,6 L ÷ 4 = 0,4 L cada uno: +50 % de cilindrada.
    expect(f.cilindrada!.despues.valor! / f.cilindrada!.antes.valor!).toBeCloseTo(1.5, 5);
  });

  it('una carrera más corta sube las rpm y baja el par', () => {
    const g = vehiculoConMotor();
    const corta = grafoConMotor(g, def, 'm1', cambiarCilindro(cambiarCilindro(cambiarCilindro(cambiarCilindro(configBase(), 0, 'carreraMm', 60).config, 1, 'carreraMm', 60).config, 2, 'carreraMm', 60).config, 3, 'carreraMm', 60).config);
    const f = Object.fromEntries(filasDeMotor(def, g.piezas[0]!, corta.grafo.piezas[0]!).map((c) => [c.clave, c]));
    expect(f.rpmMotor!.sentido).toBe('sube');
    expect(f.parMotor!.sentido).toBe('baja');
    expect(esMejorDe(f.parMotor!.sentido, 'sube')).toBe(false);
  });

  it('el material de un bloque: acero sube la masa y lo que aguanta; madera baja las tres', () => {
    const g = vehiculoConMotor();
    const antes = g.piezas.find((p) => p.uid === 'b1')!;
    const acero = grafoConMaterial(g, def, 'b1', 'acero').grafo.piezas.find((p) => p.uid === 'b1')!;
    const f = Object.fromEntries(filasDeMaterial(def, antes, acero).map((c) => [c.clave, c]));
    expect(f.masaPieza!.sentido).toBe('sube');
    expect(f.masaPieza!.esMejor).toBe(false);
    expect(f.parAguanta!.sentido).toBe('sube');
    expect(f.parAguanta!.esMejor).toBe(true);
    expect(f.cargaAguanta!.sentido).toBe('sube');
    // Bloque de 0,5 m: 0,125 m³ × 7 850 kg/m³ = 981,25 kg.
    expect(f.masaPieza!.despues.valor).toBeCloseTo(981.25, 2);
    expect([f.masaPieza!.despues.unidad, f.parAguanta!.despues.unidad, f.cargaAguanta!.despues.unidad]).toEqual(['kg', 'N·m', 'kg']);
    const madera = grafoConMaterial(g, def, 'b1', 'madera').grafo.piezas.find((p) => p.uid === 'b1')!;
    const g2 = Object.fromEntries(filasDeMaterial(def, acero, madera).map((c) => [c.clave, c]));
    expect(g2.masaPieza!.sentido).toBe('baja');
    expect(g2.parAguanta!.sentido).toBe('baja');
  });
});
