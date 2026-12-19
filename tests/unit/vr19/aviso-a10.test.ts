// BL-VR-19 · punto 4 (`Dano.md` DA8, `AvisosInteraccion.md` A10): al empezar una prueba con una unión rota sin reparar, banda `warn` «Brazo va suelto: su
// unión está rota.» con su «Qué hacer»; y A9 vuelve a decir «Repárala».
import { beforeAll, describe, expect, it } from 'vitest';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { CARRO_EJEMPLO, ESCENARIO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { avisoSeSolto, avisoUnionRota, QUE_HACER_A9, SesionPrueba } from '../../../src/manejo/prueba';
import type { Escena } from '../../../src/render/escena';

const def = cargarCatalogo(CATALOGO_F13).obtener;
const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;
const conRota = (): GrafoVehiculo => {
  const g = structuredClone(CARRO_EJEMPLO);
  g.uniones.find((u) => u.uid === 'u8')!.rota = true;
  g.piezas.find((p) => p.uid === 'r1')!.nombre = 'Brazo';
  return g;
};

beforeAll(async () => {
  await iniciarRapier();
});

describe('A10 (pura)', () => {
  it('banda warn con data-tipo union-rota, su cifra y qué hacer', () => {
    expect(avisoUnionRota('u8', 'Brazo')).toEqual({
      tipo: 'union-rota',
      tono: 'warn',
      clave: 'union-rota:u8',
      id: 'u8',
      titulo: 'Brazo va suelto: su unión está rota.',
      cifra: 'Se rompió en la prueba anterior y aún no la reparas.',
      queHacer: 'Vuelve al taller y toca «Reparar» en la placa del daño, o elige la pieza y toca «Reparar» en la barra.',
    });
  });
  it('A9 vuelve a decir «Repárala»', () => {
    expect(QUE_HACER_A9).toContain('Repárala');
    expect(avisoSeSolto('r1', 'Brazo', 5200, 4500).queHacer).toBe(QUE_HACER_A9);
  });
});

describe('A10 al empezar la prueba', () => {
  it('con ?f13 y una unión rota: una banda por unión, con el nombre de la pieza suelta', () => {
    const s = new SesionPrueba(conRota(), def, ESCENARIO_EJEMPLO, escenaMuda, () => {}, { f13: true });
    const a = s.avisosAlEmpezar().filter((x) => (x.tipo as string) === 'union-rota');
    s.salir();
    expect(a.map((x) => x.titulo)).toEqual(['Brazo va suelto: su unión está rota.']);
    expect(a[0]!.tono).toBe('warn');
  });
  it('sin unión rota, o sin ?f13, no sale', () => {
    const s1 = new SesionPrueba(structuredClone(CARRO_EJEMPLO), def, ESCENARIO_EJEMPLO, escenaMuda, () => {}, { f13: true });
    expect(s1.avisosAlEmpezar().some((x) => (x.tipo as string) === 'union-rota')).toBe(false);
    s1.salir();
    const s2 = new SesionPrueba(conRota(), def, ESCENARIO_EJEMPLO, escenaMuda, () => {});
    expect(s2.avisosAlEmpezar()).toEqual([]);
    s2.salir();
  });
});
