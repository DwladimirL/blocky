// BL-VR-51 · N1 y N3 de la puerta de F19: con una sola rueda motriz a un lado no se promete velocidad, y los avisos de un convoy no enseñan códigos.
import { beforeAll, describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { diagnosticarPrueba } from '../../../src/diagnostico/diagnostico';
import { vistaDelCamino } from '../../../src/editor/conectores/camino';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { calcularHoja } from '../../../src/stats/calculo';
import { cifrasTransmision } from '../../../src/stats/transmision';
import { arbolesDeGiro, MOTIVO_TIRA_DE_UN_LADO, tiraDeUnLado } from '../../../src/transmision';
import { htmlMarchas } from '../../../src/ui/panel-transmision';
import { carroCompleto, def, DT, probar, RECTA, sin, uidDe } from './ayudas';

beforeAll(iniciarRapier);

describe('N1 · al diferencial le falta una rueda', () => {
  it.each(['r3', 'r4'])('sin %s lo dicen el camino, la hoja y las marchas; el par sigue', (rueda) => {
    const g = sin(carroCompleto(), rueda);
    const v = vistaDelCamino(g, def)!;
    expect(v.filas.at(-1)).toMatchObject({ papel: 'ruedas', e: 'falta', uid: uidDe(g, 'diferencial'), detalle: 'al diferencial le falta una rueda' });
    expect(calcularHoja(g, def).velocidadMax).toMatchObject({ valor: null, motivo: MOTIVO_TIRA_DE_UN_LADO });
    const marcha = cifrasTransmision(g, def)[0]!.hoja.marchas.find((m) => m.marcha === 1)!;
    expect(marcha.parRuedas.valor).toBeGreaterThan(0);
    expect(marcha.velocidad).toMatchObject({ valor: null, motivo: MOTIVO_TIRA_DE_UN_LADO });
    expect(htmlMarchas(v)).toContain(MOTIVO_TIRA_DE_UN_LADO);
    expect(htmlMarchas(v)).not.toContain('km/h');
  });

  it('es verdad: ni enderezando a fondo corre derecho', () => {
    const s = probar(sin(carroCompleto(), 'r3'), RECTA);
    let giro = 0;
    for (let i = 0; i < 20 / DT; i++) {
      const c = s.estadoFisico?.cuerpos[0];
      if (c) giro = Math.atan2(2 * (c.rotacion[0] * c.rotacion[2] + c.rotacion[3] * c.rotacion[1]), 1 - 2 * (c.rotacion[0] ** 2 + c.rotacion[1] ** 2));
      const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
      a.ejes.acelerar = 1;
      a.ejes.girar = Math.max(-1, Math.min(1, 4 * giro));
      s.fijarAcciones(a);
      s.avanzar(DT);
    }
    expect(Math.abs(giro)).toBeGreaterThan(0.5);
  });

  it('con las dos ruedas, o con una sola en el medio, no cambia nada', () => {
    const entero = carroCompleto();
    expect(tiraDeUnLado(arbolesDeGiro(entero, def)[0]!, entero, def)).toBeNull();
    expect(calcularHoja(entero, def).velocidadMax.valor).toBeCloseTo(176.46, 1);
    const g = sin(entero, 'r3');
    const alMedio: GrafoVehiculo = { ...g, piezas: g.piezas.map((p) => (p.uid === 'r4' ? { ...p, posicion: [0, p.posicion[1], p.posicion[2]] } : p)) };
    const arbol = arbolesDeGiro(g, def)[0]!;
    expect(tiraDeUnLado(arbol, g, def)).toBe(uidDe(g, 'diferencial'));
    expect(tiraDeUnLado(arbol, alMedio, def)).toBeNull();
  });
});

describe('N3 · los avisos de un convoy nombran la pieza del vagón', () => {
  it('nunca con el código de su creación', () => {
    const g = carroCompleto();
    const id = '648273cf-0000-4000-8000-000000000000';
    const vagon = g.piezas.filter((p) => p.uid === 'r4').map((p) => ({ ...p, uid: `${id}/r4` }));
    const avisa = (unido: GrafoVehiculo) =>
      diagnosticarPrueba({
        grafo: g,
        unido,
        def,
        hoja: calcularHoja(g, def),
        acelerador: 1,
        tiempoMs: 0,
        telemetria: { velocidadKmh: 0, altitudM: 0, aceleracionG: 0, inclinacionGrados: 0, tiempoPasoMs: 0, usoCapacidad: [{ uid: `${id}/r4`, uso: 2 }], limites: [{ uid: `${id}/r4`, tipo: 'rueda-patina', pedidoNm: 200, capacidadNm: 100 }] },
      }).marcadas.find((m) => m.uid === `${id}/r4`)!.motivo;
    const tipo = def(vagon[0]!.tipo)!.nombre;
    expect(avisa({ ...g, piezas: [...g.piezas, ...vagon] })).toContain(`${tipo} de otra creación patina`);
    expect(avisa(g)).toContain('Una pieza de otra creación patina');
  });
});
