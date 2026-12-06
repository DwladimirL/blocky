// El aviso «Falta fuerza» en el HUD (D-36): el texto con las dos cifras en N·m, el HTML junto a los avisos de `crearSeguidorAvisos`,
// y el seguidor que lo calcula con el acelerador que le llega como dato.
import { describe, expect, it } from 'vitest';
import { QUE_MUEVE_FALTA_FUERZA, type AvisoFaltaFuerza } from '../../../src/diagnostico/falta-fuerza';
import { camionDeReferencia } from '../../../src/mundo/camion-referencia';
import { crearSeguidorAvisos, crearSeguidorVuelo, htmlAvisosCapacidad, htmlHudVuelo, textoFaltaFuerza } from '../../../src/ui/hud-vuelo';
import { def } from '../tren/ayudas';

const AVISO: AvisoFaltaFuerza = { tipo: 'falta-fuerza', titulo: 'Falta fuerza', deficit: { recurso: 'par', pedido: 1849.2, disponible: 1200.7, unidad: 'N·m' }, queLoMueve: QUE_MUEVE_FALTA_FUERZA };

describe('texto y HTML', () => {
  it('«Falta fuerza: necesitas 1.850 N·m, tienes 1.201 N·m»: la pedida hacia arriba (con ella sube) y la disponible como en el panel', () => {
    expect(textoFaltaFuerza(AVISO)).toBe('Falta fuerza: necesitas 1.850 N·m, tienes 1.201 N·m');
  });

  it('sin cifra: «—» con su motivo', () => {
    expect(textoFaltaFuerza({ ...AVISO, deficit: null, motivo: 'sin pendiente medible' })).toBe('Falta fuerza: — (sin pendiente medible)');
    // BL-T9-CIERRE (respuesta 1a de la revisión de F9): a medio acelerador dice con cuánto y si a fondo sube.
    expect(textoFaltaFuerza({ ...AVISO, deficit: { ...AVISO.deficit!, disponible: 600.4 }, acelerador: 0.5, aFondoSube: true, disponibleAFondo: 1900 })).toBe('Falta fuerza: necesitas 1.850 N·m, tienes 600 N·m con el acelerador al 50 %; a fondo sí sube');
    expect(textoFaltaFuerza({ ...AVISO, deficit: { ...AVISO.deficit!, disponible: 600.4 }, acelerador: 0.5, aFondoSube: false, disponibleAFondo: 1200.8 })).toBe('Falta fuerza: necesitas 1.850 N·m, tienes 600 N·m con el acelerador al 50 %; a fondo tampoco (1.201 N·m)');
  });

  it('va primero entre los avisos, con la clase de alerta (colores de los tokens), sus cifras y qué lo mueve', () => {
    const html = htmlAvisosCapacidad([], [{ tipo: 'sin-camino', titulo: 'Motor sin camino a las ruedas', motores: 1, queLoMueve: 'x' }], AVISO);
    expect(html).toContain('data-prueba="aviso-falta-fuerza"');
    expect(html).toContain('class="bl-alerta bl-alerta--falta-fuerza"');
    expect(html).toContain('data-pedido-nm="1850"');
    expect(html).toContain('data-disponible-nm="1201"');
    expect(html).toContain('data-mueve="Sube con la pendiente');
    expect(html.indexOf('aviso-falta-fuerza')).toBeLessThan(html.indexOf('aviso-tren'));
    expect(htmlAvisosCapacidad([], [], null)).toBe('');
  });
});

describe('seguidor de la prueba', () => {
  /** Lecturas cada 100 ms del camión detenido en la cuesta de 14° (inclinación medida 13,7°), con el acelerador dado. */
  const correr = (acelerador: number | undefined, motores: 1 | 2 = 1, ms = 1500) => {
    const s = crearSeguidorVuelo(camionDeReferencia({ motores }), def) ?? crearSeguidorAvisos(camionDeReferencia({ motores }), def);
    let ultimo = s.leer({ altitudM: 3.5, inclinacionGrados: 13.7, velocidadKmh: 0.5 }, { cargaTotalWh: 0, capacidadTotalWh: 0 }, 0, acelerador);
    for (let t = 100; t <= ms; t += 100) ultimo = s.leer({ altitudM: 3.5, inclinacionGrados: 13.7, velocidadKmh: 0.5 }, { cargaTotalWh: 0, capacidadTotalWh: 0 }, t, acelerador);
    return ultimo;
  };

  it('con un motor y el acelerador a fondo sale el aviso con 822 y 531 N·m, en el HUD del camión', () => {
    const d = correr(1);
    expect(d.faltaFuerza).not.toBeNull();
    expect(textoFaltaFuerza(d.faltaFuerza!)).toBe('Falta fuerza: necesitas 822 N·m, tienes 531 N·m');
    expect(htmlHudVuelo(d)).toContain('aviso-falta-fuerza');
  });

  it('sin acelerador (o sin el dato) no sale; con dos motores tampoco', () => {
    expect(correr(0).faltaFuerza).toBeNull();
    expect(correr(undefined).faltaFuerza).toBeNull();
    expect(correr(1, 2).faltaFuerza).toBeNull();
  });
});
