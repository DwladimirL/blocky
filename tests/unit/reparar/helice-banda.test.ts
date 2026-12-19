// BL-T13-REPARAR (extra de BL-F13-VIVO pasada 2): el aviso A11 «La hélice no empuja: está fuera del agua» se va de la banda cuando la hélice vuelve a empujar.
// Un barco con hélice cae al Lago desde 3 m sobre el agua con el motor a fondo: en el aire avisa A11; ya a flote, la hélice empuja y la prueba lo retira.
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { accionesVacias } from '../../../src/contratos/entrada';
import { BARCO_MADERA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { avisoHeliceFuera, heliceEmpujaDeNuevo, SesionPrueba } from '../../../src/manejo/prueba';
import { LAGO } from '../../../src/mundo/escenarios';
import type { Escena } from '../../../src/render/escena';
import type { AvisoBandaF13 } from '../../../src/ui/modo-escenario';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;
const pieza = (uid: string, tipo: string, posicion: [number, number, number]): PiezaColocada => ({ uid, tipo, posicion, rotacion: [0, 0, 0], enGrilla: false });
const union = (uid: string, tipo: Union['tipo'], a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo, a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });
const BARCO_HELICE: GrafoVehiculo = {
  ...BARCO_MADERA_EJEMPLO,
  nombre: 'Barco con hélice',
  piezas: [...BARCO_MADERA_EJEMPLO.piezas, pieza('m1', 'motor-electrico', [0.25, 0.65, -0.75]), pieza('e1', 'bateria', [-0.25, 0.625, -0.75]), pieza('h1', 'helice', [0, 0.12, -1.1])],
  uniones: [...BARCO_MADERA_EJEMPLO.uniones, union('f1', 'fija', 'c7', 'y+', 'm1', 'base'), union('f2', 'fija', 'c8', 'y+', 'e1', 'base'), union('f3', 'bisagra', 'h1', 'eje', 'm1', 'base')],
  cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
  controles: [{ pieza: 'm1', accion: 'acelerar', invertir: false }],
};

beforeAll(async () => {
  await iniciarRapier();
});

describe('heliceEmpujaDeNuevo (pura)', () => {
  it('sí con empuje y sin motivo; no fuera del agua o sin empuje', () => {
    expect(heliceEmpujaDeNuevo([{ empujeN: 975 }])).toBe(true);
    expect(heliceEmpujaDeNuevo([{ empujeN: 0, motivo: 'la hélice no está en el agua' }])).toBe(false);
    expect(heliceEmpujaDeNuevo([{ empujeN: 0 }])).toBe(false);
    expect(heliceEmpujaDeNuevo([])).toBe(false);
    expect(heliceEmpujaDeNuevo([{ empujeN: 0, motivo: 'x' }, { empujeN: -40 }])).toBe(true);
  });
});

describe('A11 se retira cuando la hélice vuelve a empujar', () => {
  it('cae al Lago con el motor a fondo: avisa en el aire y lo quita a flote', () => {
    const nivel = LAGO.geometria.find((g) => g.tipo === 'agua')!.agua!.nivelM;
    const escenario = { ...LAGO, apariciones: [{ id: 'alto', posicion: [0, nivel + 3, 20] as [number, number, number], rumboGrados: 0 }] };
    const avisos: AvisoBandaF13[] = [];
    const retirados: string[] = [];
    const s = new SesionPrueba(structuredClone(BARCO_HELICE), def, escenario, escenaMuda, () => {}, {
      f13: true,
      avisarBanda: (a) => avisos.push(a),
      retirarBanda: (c) => retirados.push(c),
    });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    let empuje = 0;
    for (let i = 0; i < 60 * 6; i++) {
      s.avanzar(1 / 60);
      empuje = Math.max(empuje, s.sim.estadosHelices()[0]?.empujeN ?? 0);
    }
    s.salir();
    console.info(`[BL-T13-REPARAR] A11 avisado ${avisos.filter((x) => x.tipo === 'helice-fuera-del-agua').length} vez, retirado ${retirados.length} vez; empuje máx ${empuje.toFixed(0)} N`);
    expect(avisos.some((x) => x.tipo === 'helice-fuera-del-agua')).toBe(true);
    expect(empuje).toBeGreaterThan(50);
    expect(retirados).toContain(avisoHeliceFuera().clave);
  });

  it('sin `retirarBanda` (pruebas viejas) no falla', () => {
    const s = new SesionPrueba(structuredClone(BARCO_HELICE), def, LAGO, escenaMuda, () => {}, { f13: true, avisarBanda: () => {} });
    for (let i = 0; i < 30; i++) s.avanzar(1 / 60);
    s.salir();
  });
});
