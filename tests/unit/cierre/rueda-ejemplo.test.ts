// Cierre T1: la rueda del catálogo de ejemplo declara las mismas stats que la rueda real (rigidez, recorrido, agarre).
import { describe, expect, it } from 'vitest';
import { cargarCatalogo } from '../../../src/catalogo';
import { CARRO_EJEMPLO, CATALOGO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { parametrosDeRueda } from '../../../src/fisica/ruedas';

describe('rueda de ejemplo', () => {
  it('sus stats son rigidez, recorrido y agarre, como la rueda del catálogo base', () => {
    const ejemplo = CATALOGO_EJEMPLO.piezas.find((p) => p.id === 'rueda')!;
    const base = cargarCatalogo().obtener('rueda')!;
    expect(ejemplo.stats.map((s) => s.clave)).toEqual(['rigidez', 'recorrido', 'agarre']);
    expect(ejemplo.stats).toEqual(base.stats);
  });

  it('la física lee de ella los mismos parámetros que de la rueda real', () => {
    const uid = CARRO_EJEMPLO.piezas.find((p) => p.tipo === 'rueda')!.uid;
    const conEjemplo = parametrosDeRueda(cargarCatalogo(CATALOGO_EJEMPLO).obtener, CARRO_EJEMPLO, uid);
    const conBase = parametrosDeRueda(cargarCatalogo().obtener, CARRO_EJEMPLO, uid);
    expect(conEjemplo).toEqual(conBase);
  });
});
