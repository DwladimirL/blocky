// F17 · BL-T17-CONTRATOS (D-149, D-151, D-153): la pareja del pistón y el cilindro, las medidas ajustables y los engranajes de otro módulo.
import { describe, expect, it } from 'vitest';
import { CATALOGO_BASE, CATALOGO_CON_CINTA, CATALOGO_F13, medidasDeTipo, PIEZAS_F17 } from '../../../src/catalogo';
import {
  acotarMedida,
  definicionConMedidas,
  DIENTES_ENGRANAJE_CHICO,
  erroresDeMedidas,
  erroresDePieza,
  medidaDe,
  medidaPrincipal,
  medidasAjustablesDe,
  medidasDe,
  MODULO_ENGRANAJE_CHICO_M,
  pasoDeMedida,
  problemaDeMedida,
  radioAcopleM,
  type DefinicionPieza,
  type MedidaAjustable,
} from '../../../src/contratos/catalogo';
import { parejaDeConectores, parejaUnidaBienFormada, recorridoEnCamisa } from '../../../src/contratos/conectores';

const LARGO: MedidaAjustable = { id: 'largo', nombre: 'Largo', unidad: 'mm', porDefecto: 100, min: 50, max: 400, paso: 25, queCambia: 'Más larga pesa más.' };
const de8 = CATALOGO_BASE.piezas.find((p) => p.id === 'engranaje-8')!;
const chico: DefinicionPieza = { ...de8, id: 'engranaje-chico', acople: { clase: 'engranaje', dientes: 8, parMaxNm: 20, moduloM: MODULO_ENGRANAJE_CHICO_M, dientesAjustables: DIENTES_ENGRANAJE_CHICO } };

describe('el pistón en su cilindro (D-151)', () => {
  const embolo = { clase: 'embolo', radioM: 0.025 } as const;
  const camisa = { clase: 'camisa', radioM: 0.025 } as const;
  it('desliza, y el eje sale siempre del cilindro', () => {
    expect(parejaDeConectores(embolo, camisa)).toEqual({ encaja: true, union: 'corredera', deslizaEn: 'puesta' });
    expect(parejaDeConectores(camisa, embolo)).toEqual({ encaja: true, union: 'corredera', deslizaEn: 'mano' });
  });
  it('uno más ancho no entra, y dice los dos diámetros', () => {
    for (const [a, b] of [[{ ...embolo, radioM: 0.03 }, camisa], [camisa, { ...embolo, radioM: 0.03 }]] as const) {
      expect(parejaDeConectores(a, b)).toEqual({ encaja: false, codigo: 'muy-grueso', motivo: 'el pistón es más ancho que el cilindro', medidasMm: [60, 50] });
    }
  });
  it('la unión recuerda la pareja solo si es una corredera', () => {
    const conector = { a: { id: 'cilindro', clase: 'camisa' }, b: { id: 'costado', clase: 'embolo' } };
    const union = (tipo: 'corredera' | 'bisagra') => ({ tipo, a: { pieza: 'm1', punto: 'cilindro' }, b: { pieza: 'p1', punto: 'costado' } });
    expect(parejaUnidaBienFormada(conector, union('corredera'))).toBe(true);
    expect(parejaUnidaBienFormada(conector, union('bisagra'))).toBe(false);
  });
  it('el recorrido deja al pistón dentro del cilindro, visto desde cualquiera de los dos', () => {
    // Cilindro de 100 mm y pistón de 40: 30 mm libres a cada lado; el pistón está 25 mm arriba del centro.
    expect(recorridoEnCamisa(0.1, 0.04, 0.025, 'b')).toEqual([-0.055, 0.005]);
    expect(recorridoEnCamisa(0.1, 0.04, 0.025, 'a')).toEqual([-0.005, 0.055]);
    expect(recorridoEnCamisa(0.1, 0.04, 0.05, 'b')).toEqual([-0.08, 0]);
    expect(recorridoEnCamisa(0.04, 0.04, 0, 'b')).toBeNull();
    for (const malo of [NaN, 0, -1]) expect(recorridoEnCamisa(malo, 0.04, 0, 'b')).toBeNull();
    expect(recorridoEnCamisa(0.1, 0.04, NaN, 'b')).toBeNull();
  });
});

describe('medidas ajustables (D-149)', () => {
  it('la elegida si vale; si no, la de fábrica', () => {
    expect(medidaDe(LARGO, { medidas: { largo: 200 } })).toBe(200);
    for (const largo of [NaN, Infinity, 25, 425, 60, '200' as unknown as number]) {
      expect(medidaDe(LARGO, { medidas: { largo } })).toBe(100);
      expect(problemaDeMedida(LARGO, largo)).toContain('«Largo»');
    }
    expect(medidaDe(LARGO, undefined)).toBe(100);
    expect(medidaDe({ ...LARGO, id: 'constructor' }, { medidas: {} })).toBe(100);
  });
  it('− y + van de paso en paso y se paran en el límite', () => {
    expect(pasoDeMedida(LARGO, undefined, 1)).toEqual({ valor: 125, recortada: false });
    expect(pasoDeMedida(LARGO, { medidas: { largo: 400 } }, 1)).toEqual({ valor: 400, recortada: true });
    expect(pasoDeMedida(LARGO, { medidas: { largo: 50 } }, -1)).toEqual({ valor: 50, recortada: true });
    expect(acotarMedida(LARGO, 137)).toEqual({ valor: 125, recortada: false });
  });
  it('una definición con medidas da su forma; una sin ellas es la misma', () => {
    const d: DefinicionPieza = { ...de8, medidas: [LARGO], segunMedidas: (m) => ({ masa: { modo: 'fija', kg: m.largo! / 100 } }) };
    expect(definicionConMedidas(d, { medidas: { largo: 300 } }).masa).toEqual({ modo: 'fija', kg: 3 });
    expect(definicionConMedidas(d, { medidas: { largo: 9999 } }).masa).toEqual({ modo: 'fija', kg: 1 });
    expect(definicionConMedidas(de8, { medidas: { largo: 300 } })).toBe(de8);
    expect(medidaPrincipal({ medidas: [LARGO, { ...LARGO, id: 'ancho', principal: true }] })?.id).toBe('ancho');
  });
  it('una definición mal hecha no entra al catálogo', () => {
    expect(erroresDeMedidas([LARGO])).toEqual([]);
    const rotas: Partial<MedidaAjustable>[] = [{ id: 'mi largo' }, { id: '__proto__' }, { nombre: '' }, { queCambia: ' ' }, { min: 500 }, { paso: 0 }, { paso: 30 }, { porDefecto: 60 }, { unidad: 'm' as never }];
    for (const r of rotas) expect(erroresDeMedidas([{ ...LARGO, ...r }]), JSON.stringify(r)).toHaveLength(1);
    expect(erroresDeMedidas([LARGO, LARGO])).toEqual(['la medida «largo» está repetida']);
    expect(erroresDePieza({ ...de8, segunMedidas: () => ({}) })).toHaveLength(1);
  });
});

describe('engranajes (D-153)', () => {
  it('los de hoy miden lo mismo, con y sin la pieza', () => {
    const radios = { 'engranaje-8': 0.1, 'engranaje-16': 0.2, 'engranaje-24': 0.3, 'engranaje-40': 0.5 };
    for (const [id, radio] of Object.entries(radios)) {
      const a = CATALOGO_BASE.piezas.find((p) => p.id === id)!.acople;
      expect(radioAcopleM(a), id).toBeCloseTo(radio, 12);
      expect(radioAcopleM(a, { medidas: { dientes: 40 } }), id).toBeCloseTo(radio, 12);
    }
  });
  it('uno chico mide según sus dientes: de 50 a 250 mm de diámetro', () => {
    expect(erroresDePieza(chico)).toEqual([]);
    expect(radioAcopleM(chico.acople)).toBeCloseTo(0.025, 12);
    expect(radioAcopleM(chico.acople, { medidas: { dientes: 40 } })).toBeCloseTo(0.125, 12);
    expect(radioAcopleM(chico.acople, { medidas: { dientes: 41 } })).toBeCloseTo(0.025, 12);
    expect(medidasDe(chico, { medidas: { dientes: 24 } })).toEqual({ dientes: 24 });
    expect(medidasAjustablesDe(chico)).toMatchObject([{ id: 'dientes', unidad: 'dientes', min: 8, max: 40, paso: 4, porDefecto: 8 }]);
  });
  it('módulo o dientes que no valen no entran al catálogo', () => {
    const con = (a: object) => erroresDePieza({ ...chico, acople: { ...chico.acople!, ...a } });
    expect(con({ moduloM: 0 })).toHaveLength(1);
    expect(con({ dientesAjustables: { min: 8.5, max: 40.5, paso: 4 }, dientes: 8 })).not.toEqual([]);
    expect(con({ clase: 'polea', radioM: 0.1 })).toEqual(['solo un engranaje lleva módulo o dientes ajustables']);
  });
});

describe('el catálogo de hoy', () => {
  it('las piezas de F17 van al final, después de las de siempre, que siguen iguales', () => {
    const deF17 = new Set(PIEZAS_F17.map((p) => p.id));
    for (const c of [CATALOGO_CON_CINTA, CATALOGO_F13]) expect(c.piezas.slice(c.piezas.length - deF17.size).every((p) => deF17.has(p.id))).toBe(true);
    for (const p of CATALOGO_F13.piezas) if (!deF17.has(p.id)) expect([p.medidas, p.segunMedidas, p.acople?.moduloM, p.acople?.dientesAjustables]).toEqual([undefined, undefined, undefined, undefined]);
    expect(medidasDeTipo('bloque')).toEqual([]);
    expect(medidasDeTipo('no-existe')).toBeUndefined();
  });
});
