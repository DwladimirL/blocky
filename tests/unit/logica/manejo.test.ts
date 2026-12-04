// BL-T5-LOGICA en `manejo-vehiculo`: la sesión de prueba con lógica (sin pantalla: la escena es un doble que no hace nada), y que los reparto de órdenes por pieza no se separen.
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { ordenesQueAcepta } from '../../../src/contratos/logica';
import { LOGICA_DOS_MODOS_EJEMPLO, VEHICULO_CON_ALETA_EJEMPLO } from '../../../src/contratos/ejemplos';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { controlesPorDefecto } from '../../../src/manejo/ordenes';
import { SesionPrueba } from '../../../src/manejo/prueba';
import type { Escena } from '../../../src/render/escena';
import { catalogo, def, suelo } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;

describe('la sesión de prueba con lógica', () => {
  it('publica el estado de la lógica, llena los sensores nuevos y deja el grafo igual al salir (D-11)', () => {
    const g = structuredClone({ ...VEHICULO_CON_ALETA_EJEMPLO, logica: LOGICA_DOS_MODOS_EJEMPLO });
    const antes = JSON.stringify(g);
    const s = new SesionPrueba(g, def, suelo(), escenaMuda, () => undefined);
    expect(s.logica).not.toBeNull();
    expect(s.estadoLogica).toBeNull();
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    for (let i = 0; i < 120; i++) s.avanzar(1 / 60);
    expect(s.estadoLogica!.modo).toBe('normal');
    expect(s.estadoLogica!.salidas.map((x) => x.bloque)).toEqual(['abre', 'frena']);
    expect(s.telemetria.rpmMotor).toBeGreaterThan(0);
    expect(s.telemetria.energiaFraccion).toBeLessThan(1);
    expect(s.telemetria.energiaFraccion).toBeGreaterThan(0.5);
    // El modo siguiente (sport) despliega la aleta a 30° con la regla de modo.
    const m = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 1);
    m.pulsados.modoSiguiente = true;
    m.botones.modoSiguiente = true;
    s.fijarAcciones(m);
    for (let i = 0; i < 90; i++) s.avanzar(1 / 60);
    expect(s.estadoLogica!.modo).toBe('sport');
    expect(s.telemetria.actuadores!.find((x) => x.uid === 'a1')!.objetivo).toBeCloseTo(30, 6);
    // Reiniciar la prueba vuelve al primer modo.
    const r = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' }, 2);
    r.pulsados.reiniciar = true;
    s.fijarAcciones(r);
    expect(s.logica!.modo).toBe('normal');
    s.salir();
    expect(JSON.stringify(g)).toBe(antes);
  });

  it('sin lógica (o con una vacía) no hay intérprete y todo sigue como en F4', () => {
    const sin = new SesionPrueba(structuredClone(VEHICULO_CON_ALETA_EJEMPLO), def, suelo(), escenaMuda, () => undefined);
    expect(sin.logica).toBeNull();
    const vacia = new SesionPrueba(structuredClone({ ...VEHICULO_CON_ALETA_EJEMPLO, logica: { modos: [], bloques: [] } }), def, suelo(), escenaMuda, () => undefined);
    expect(vacia.logica).toBeNull();
    sin.salir();
    vacia.salir();
  });
});

describe('qué órdenes acepta cada pieza', () => {
  it('`ordenesQueAcepta` (contrato) y `controlesPorDefecto` (manejo) dan lo mismo para toda categoría del catálogo, salvo `actuador`, que va por `mover-actuador`', () => {
    for (const d of catalogo.porId.values()) {
      const delContrato = ordenesQueAcepta(d).filter((o) => o !== 'actuador');
      expect(delContrato, d.id).toEqual(controlesPorDefecto(d.categoria));
    }
  });
});
