// F19 (BL-T19-PIEZAS, `Transmision.md` «Ajustar», D-174): qué se ajusta en cada pieza, qué sale solo y qué pasa con lo puesto a mano cuando cambia el motor. También los dos cambios
// aditivos de `src/contratos/seleccion.ts`: «Ajustar» y «Reparar» en la barra de una pieza de la transmisión.
import { describe, expect, it } from 'vitest';
import type { ConfiguracionMotorCilindros } from '../../../src/contratos/catalogo';
import type { PapelTransmision } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { accionesPara, hayDanoEn, tieneAjuste } from '../../../src/contratos/seleccion';
import { ajusteDeTransmision, configTrasCambio, textoDeLargos, type CambioTransmision } from '../../../src/editor/conectores/ajustes-transmision';
import { htmlAjusteTransmision } from '../../../src/ui/panel-transmision';
import { reparar } from '../../../src/vehiculo/dano';
import { chasisDeEscalera } from '../../../src/catalogo/transmision-armada/ejemplo';
import { completo, def, llega, modeloCon, pieza } from './ayudas';

const TIPO: Record<PapelTransmision, string> = { acople: 'acople', caja: 'caja-marchas', cardan: 'cardan', diferencial: 'diferencial' };
const de = (g: GrafoVehiculo, papel: PapelTransmision) => ajusteDeTransmision(g, def, pieza(g, TIPO[papel]).uid)!;
/** El vehículo con ese cambio hecho en la hoja, como lo aplica el taller. */
const con = (g: GrafoVehiculo, papel: PapelTransmision, cambio: CambioTransmision): GrafoVehiculo => {
  const m = modeloCon(g);
  const a = de(g, papel);
  const config = configTrasCambio(a, cambio);
  m.aplicarConNombre({ ...m.grafo, piezas: m.grafo.piezas.map(({ transmision, ...p }) => (p.uid === a.uid ? { ...p, ...(config ? { transmision: config } : {}) } : { ...p, ...(transmision ? { transmision } : {}) })) }, 'x');
  return m.grafo;
};
/** El mismo motor con los cilindros más largos: más par, sin crecer. */
const masLargos = (m: ConfiguracionMotorCilindros): ConfiguracionMotorCilindros => ({ ...m, cilindros: m.cilindros.map((c) => ({ ...c, carreraMm: c.carreraMm * 1.4 })) });
const medida = (g: GrafoVehiculo, papel: PapelTransmision, campo: string) => de(g, papel).medidas.find((m) => m.campo === campo)!.valor;

describe('ajustar', () => {
  it('de fábrica todo sale solo: el grafo no guarda ninguna medida', () => {
    const g = completo();
    for (const papel of Object.keys(TIPO) as PapelTransmision[]) expect([papel, de(g, papel).aMano, de(g, papel).conMotor, pieza(g, TIPO[papel]).transmision]).toEqual([papel, false, true, undefined]);
  });

  it('un motor con más fuerza agranda lo que va a la medida, en el mismo paso de Deshacer; lo puesto a mano no se mueve', () => {
    const base = con(completo(), 'cardan', { que: 'a-mano' });
    const m = modeloCon(base);
    const antes = m.grafo;
    const motor = pieza(antes, 'motor-cilindros');
    m.aplicarConNombre({ ...antes, piezas: antes.piezas.map((p) => (p.uid === motor.uid ? { ...p, motor: masLargos(p.motor ?? def(p.tipo)!.motorCilindros!) } : p)) }, 'Carrera');
    expect(medida(m.grafo, 'diferencial', 'coronaMm')).toBeGreaterThan(medida(antes, 'diferencial', 'coronaMm'));
    expect(medida(m.grafo, 'cardan', 'cardanDiametroMm')).toBe(medida(antes, 'cardan', 'cardanDiametroMm'));
    m.deshacer();
    expect(m.grafo).toEqual(antes);
  });

  it('a mano: deja de seguir al motor, avisa si pasa del 85 % y se puede volver', () => {
    const g = completo();
    const aMano = con(g, 'cardan', { que: 'a-mano' });
    expect([de(aMano, 'cardan').aMano, de(aMano, 'cardan').avisos]).toEqual([true, []]);
    const flaco = con(aMano, 'cardan', { que: 'medida', campo: 'cardanDiametroMm', valor: 30 });
    expect(de(flaco, 'cardan').avisos[0]).toMatch(/^Cardán, al (torcerse|girar): al \d+ %\. Le llegan [\d.]+ (N·m|rpm) y aguanta [\d.]+\. Aguanta/);
    expect(htmlAjusteTransmision(de(flaco, 'cardan'), 0)).toContain('Cambiada a mano · Ya no sigue al motor');
    expect(con(flaco, 'cardan', { que: 'a-la-medida' })).toEqual(g);
  });

  it('con menos marchas la caja se acorta, el cardán se estira solo y se dice con sus medidas', () => {
    const g = completo();
    const h = con(g, 'caja', { que: 'marchas', cuantas: 3 });
    expect(llega(h)).toBe(true);
    expect(textoDeLargos(g, h, def)).toMatch(/^La caja pasa de [\d,]+ a [\d,]+ m y el cardán, de [\d,]+ a [\d,]+ m\.$/);
    // Volver a las de fábrica no deja nada guardado.
    expect(pieza(con(h, 'caja', { que: 'marchas', cuantas: 5 }), 'caja-marchas').transmision).toBeUndefined();
  });

  it('una marcha y la reversa cambian por separado, sin salirse de su rango', () => {
    const g = completo();
    expect(configTrasCambio(de(g, 'caja'), { que: 'marcha', marcha: 0, relacion: 4 })!.marchas![0]).toBe(4);
    expect(configTrasCambio(de(g, 'caja'), { que: 'marcha', marcha: 5, relacion: 4 })).toEqual({ reversa: 4 });
    expect(configTrasCambio(de(g, 'caja'), { que: 'marcha', marcha: 0, relacion: 900 })!.marchas![0]).toBeLessThan(20);
    expect(configTrasCambio(de(g, 'caja'), { que: 'marchas', cuantas: 0 })!.marchas).toHaveLength(1);
  });

  it('el convertidor dice cuánto multiplica al arrancar; el embrague, no', () => {
    const g = completo();
    expect(htmlAjusteTransmision(de(g, 'acople'), 0)).not.toContain('data-al-arrancar');
    const c = con(g, 'acople', { que: 'opcion', campo: 'acople', valor: 'convertidor' });
    expect(de(c, 'acople').alArrancar).toBeCloseTo(2.2, 1);
    expect(htmlAjusteTransmision(de(c, 'acople'), 0)).toContain('× 2,2');
  });

  it('los km/h de cada marcha salen solo con el camino completo', () => {
    const g = completo();
    expect(de(g, 'caja').marchas.every((m) => m.kmh! > 0)).toBe(true);
    const m = modeloCon(g);
    m.quitar(pieza(g, 'cardan').uid);
    expect(de(m.grafo, 'caja').marchas.map((x) => x.kmh)).toEqual(Array(6).fill(null));
  });
});

describe('src/contratos/seleccion.ts', () => {
  const barra = (g: GrafoVehiculo, uid: string) => accionesPara({ tipo: 'pieza', pieza: uid }, g, def).map((a) => a.id);

  it('tieneAjuste: las cuatro piezas se ajustan; un bloque sigue sin nada que ajustar', () => {
    expect(Object.values(TIPO).map((t) => tieneAjuste(def(t)))).toEqual([true, true, true, true]);
    expect(tieneAjuste(def('bloque'))).toBe(false);
    const g = completo();
    expect(barra(g, pieza(g, 'cardan').uid)).toContain('ajustar');
  });

  it('hayDanoEn: un giro roto cuenta como daño de sus dos piezas y de ninguna otra, y Reparar lo quita', () => {
    const g = completo();
    const [dif, cardan] = [pieza(g, 'diferencial').uid, pieza(g, 'cardan').uid];
    const roto = { ...g, giros: g.giros!.map((x) => ([x.a.pieza, x.b.pieza].includes(cardan) ? { ...x, rota: true as const } : x)) };
    expect([dif, cardan, 'm1', 'r3'].map((u) => hayDanoEn(roto, [u]))).toEqual([true, true, false, false]);
    expect(hayDanoEn(g, [dif, cardan])).toBe(false);
    expect(hayDanoEn({ piezas: g.piezas, uniones: g.uniones }, [dif])).toBe(false);
    expect([barra(roto, cardan)[0], barra(g, cardan).includes('reparar')]).toEqual(['reparar', false]);
    expect(reparar(roto, [cardan]).grafo).toEqual(g);
    expect(chasisDeEscalera().giros).toBeUndefined();
  });
});
