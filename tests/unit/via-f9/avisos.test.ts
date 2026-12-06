// BL-T9-VIA (criterio 5 de F9): los avisos de la vía (`AvisoVia`) salen en la interfaz con texto corto y su motivo: qué pasó, qué lo provocó y qué hacer.
// Salen por el aviso flotante de siempre (`ui.aviso`, `.bl-aviso` de src/ui/estilos.css, con los tokens; `TrenEnVia.md` D17), no por un componente nuevo.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { AvisoVia } from '../../../src/contratos/rieles';
import { ANCHO_VIA_M, TOLERANCIA_ANCHO_M } from '../../../src/contratos/rieles';
import type { Escena } from '../../../src/render/escena';
import { QUE_HACER_ENGANCHE, SesionPrueba, TEXTO_AVISO_VIA, TEXTO_TRAMO_SIN_GUIA } from '../../../src/manejo/prueba';
import { def, encadenar, escenarioCon, iniciarRapier } from '../via-f8/ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;
const coma = (x: number) => x.toFixed(2).replace('.', ',');

function correrSesion(via: Parameters<typeof escenarioCon>[0], segundos: number) {
  const textos: string[] = [];
  const s = new SesionPrueba(structuredClone(LOCOMOTORA_EJEMPLO), def, { ...escenarioCon(via), via: undefined }, escenaMuda, (t) => textos.push(t), { via });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  s.fijarAcciones(a);
  for (let i = 0; i < 60 * segundos; i++) s.avanzar(1 / 60);
  s.salir();
  return textos;
}

describe('los textos de los avisos de la vía', () => {
  it('hay uno por cada `AvisoVia`, corto (≤ 200 caracteres), con su motivo y qué hacer', () => {
    const tipos: AvisoVia[] = ['fin-de-via', 'fuera-de-via', 'enganche-suelto'];
    expect(Object.keys(TEXTO_AVISO_VIA).sort()).toEqual([...tipos].sort());
    for (const t of tipos) {
      const texto = TEXTO_AVISO_VIA[t];
      expect(texto.length).toBeLessThanOrEqual(200);
      // Qué pasó (antes de los dos puntos) y por qué / qué hacer después.
      expect(texto).toMatch(/^[^:]+: .+\. .+\.$/);
    }
    expect(TEXTO_AVISO_VIA['fin-de-via']).toMatch(/frenó solo antes del final/);
    expect(TEXTO_AVISO_VIA['fin-de-via']).toMatch(/alarga o cierra la vía/);
    // Las cifras del motivo salen del contrato.
    expect(TEXTO_AVISO_VIA['fuera-de-via']).toContain(`${coma(TOLERANCIA_ANCHO_M)} m`);
    expect(TEXTO_AVISO_VIA['fuera-de-via']).toContain(`${coma(ANCHO_VIA_M)} m`);
    expect(TEXTO_AVISO_VIA['fuera-de-via']).toMatch(/Reinicia/);
    expect(TEXTO_AVISO_VIA['enganche-suelto']).toContain(QUE_HACER_ENGANCHE);
    expect(TEXTO_TRAMO_SIN_GUIA).toMatch(/^El tramo siguiente no guía: .+ para ver su motivo y arreglarlo\.$/);
  });

  it('al llegar al final de una vía, la prueba lo dice una vez con el texto nuevo', () => {
    const textos = correrSesion(encadenar('recta', [{ tipo: 'recto', largoM: 16 }]), 8);
    expect(textos.filter((t) => t === TEXTO_AVISO_VIA['fin-de-via'])).toHaveLength(1);
  });

  it('a fondo en el óvalo el tren descarrila en la curva (física esperada de F8) y la prueba lo dice con su motivo', () => {
    const textos = correrSesion(OVALO_EJEMPLO, 20);
    expect(textos).toContain(TEXTO_AVISO_VIA['fuera-de-via']);
  });

  it('el aviso flotante usa los tokens: sin colores escritos a mano en la hoja de la vía ni en la del convoy', () => {
    for (const f of ['src/ui/via.css', 'src/ui/convoy.css']) expect(readFileSync(f, 'utf8')).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(readFileSync('src/ui/estilos.css', 'utf8')).toMatch(/\.bl-aviso \{[^}]*var\(--bl-color-texto\)[^}]*\}/);
  });
});
