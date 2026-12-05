// BL-T6-CIERRE (BL-F6-VIVO hallazgo 1): el motivo común del HUD se dice una vez, y con el reloj solo el banco no dice «sin ejes que medir».
import { describe, expect, it } from 'vitest';
import { cifrasBancoHUD, MOTIVO_BANCO_QUIETO } from '../../../src/manejo/cifras-hud';
import { htmlMotivoComun, motivosComunes } from '../../../src/ui/cifras';
import { infoActuadores, SeguidorMecanismos, textoDeAvisosFisica } from '../../../src/ui/hud-mecanismos';
import { def, puerta } from '../taller-mec/ayudas';

describe('motivo común del HUD', () => {
  it('con el banco quieto, Giro, Par y Potencia siguen en «—» y el motivo sale una vez, con sus nombres', () => {
    const { cifras, lineas } = motivosComunes(cifrasBancoHUD([]));
    expect(cifras.map((c) => c.valor)).toEqual([null, null, null]);
    expect(cifras.every((c) => c.motivo === undefined)).toBe(true);
    expect(lineas).toEqual([{ nombres: ['Giro máx.', 'Par máx.', 'Potencia'], motivo: MOTIVO_BANCO_QUIETO }]);
    expect(htmlMotivoComun(lineas[0]!)).toContain(`— Giro máx., Par máx. y Potencia: ${MOTIVO_BANCO_QUIETO}`);
  });

  it('un motivo que tiene una sola cifra se queda en ella; con valores no hay línea', () => {
    const una = motivosComunes([{ nombre: 'Combustible', valor: null, unidad: 'L', estimada: false, decimales: 1, queLaMueve: 'x', motivo: 'sin tanque' }]);
    expect(una.lineas).toEqual([]);
    expect(una.cifras[0]!.motivo).toBe('sin tanque');
    expect(motivosComunes(cifrasBancoHUD([{ rpm: 300, parNm: 10, potenciaKW: 0.3 }])).lineas).toEqual([]);
  });
});

describe('banco con el reloj solo', () => {
  const g = puerta();
  const s = new SeguidorMecanismos(infoActuadores(g, def), new Map(g.piezas.map((p) => [p.uid, def(p.tipo)!.nombre])), textoDeAvisosFisica(g, def));
  it('con un escape y sin ejes no hay tabla de ejes («sin ejes que medir» contradecía al reloj que marcha)', () => {
    expect(s.leer({ ejesBanco: [], escapesBanco: [{ uid: 'e1', periodoS: 2, dientesAvanzados: 0 }] }, 0).banco).toBeNull();
    expect(s.leer({ ejesBanco: [] }, 0).banco).toEqual([]);
  });
});
