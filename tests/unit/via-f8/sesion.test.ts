// BL-T8-VIA en `manejo-vehiculo`: la sesión de prueba copia la vía a su escenario (D-11: la vía guardada no cambia), pone el tren sobre ella,
// dice en texto el fin de la vía (o el tramo que no guía) y muestra las cifras del tren en el HUD con su unidad.
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { RADIO_MIN_M } from '../../../src/contratos/rieles';
import type { Escena } from '../../../src/render/escena';
import { SesionPrueba, TEXTO_TRAMO_SIN_GUIA } from '../../../src/manejo/prueba';
import { def, encadenar, escenarioCon, iniciarRapier } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;

function sesion(via = OVALO_EJEMPLO) {
  const textos: string[] = [];
  const sinVia = { ...escenarioCon(via), via: undefined };
  const s = new SesionPrueba(structuredClone(LOCOMOTORA_EJEMPLO), def, sinVia, escenaMuda, (t) => textos.push(t), { via });
  return { s, textos };
}

describe('la sesión de prueba con vía', () => {
  it('copia la vía y deja la guardada igual; el tren arranca en la vía y el HUD muestra tracción y pendiente con unidad', () => {
    const via = structuredClone(OVALO_EJEMPLO);
    const antes = JSON.stringify(via);
    const { s } = sesion(via);
    expect(s.mecanismosQuedanRigidos).toBe(false);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    for (let i = 0; i < 120; i++) s.avanzar(1 / 60);
    expect(s.enVia).toBe(true);
    const hud = s.cifrasHUD(60);
    const unidad = (n: string) => hud.find((c) => c.nombre === n)?.unidad;
    expect(unidad('Tracción')).toBe('N');
    expect(unidad('Pendiente')).toBe('%');
    expect(JSON.stringify(via)).toBe(antes);
    s.salir();
  });

  it('al final de la vía lo dice una vez', () => {
    const via = encadenar('recta', [{ tipo: 'recto', largoM: 16 }]);
    const { s, textos } = sesion(via);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    for (let i = 0; i < 60 * 8; i++) s.avanzar(1 / 60);
    expect(textos.filter((t) => /^Fin de la vía/.test(t))).toHaveLength(1);
    s.salir();
  });

  it('antes de un tramo que no guía lo dice con su propio texto, no como fin de la vía', () => {
    const via = encadenar('cerrada', [{ tipo: 'recto', largoM: 14 }, { tipo: 'curva', radioM: RADIO_MIN_M / 2, anguloGrados: 90 }]);
    const { s, textos } = sesion(via);
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.ejes.acelerar = 1;
    s.fijarAcciones(a);
    for (let i = 0; i < 60 * 8; i++) s.avanzar(1 / 60);
    expect(textos).toContain(TEXTO_TRAMO_SIN_GUIA);
    expect(textos.some((t) => /^Fin de la vía/.test(t))).toBe(false);
    s.salir();
  });
});
