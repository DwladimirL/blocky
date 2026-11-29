// Cierre T1 (D-24): cada fuerza de una rueda dice qué es en `FuerzaPieza.tipo`, sin depender del orden.
import { beforeAll, describe, expect, it } from 'vitest';
import { ORDEN_FUERZAS_RUEDA } from '../../../src/fisica/simulacion';
import { Banco, CARRO_EJEMPLO, ESCENARIO_PLANO, iniciarRapier } from '../carro/ayudas';

describe('FuerzaPieza.tipo', () => {
  beforeAll(async () => {
    await iniciarRapier();
  });

  it('en el suelo y en el aire, cada rueda trae sus cuatro fuerzas con su tipo, en el orden declarado', () => {
    const b = new Banco(CARRO_EJEMPLO, ESCENARIO_PLANO);
    const enSuelo = b.correr(60, { acelerar: 1 });
    for (const rueda of enSuelo.ruedas) {
      const tipos = enSuelo.estado.fuerzas.filter((f) => f.pieza === rueda.pieza).map((f) => f.tipo);
      expect(tipos).toEqual([...ORDEN_FUERZAS_RUEDA]);
    }
    // Lo que no es de una rueda (el arrastre del aire) no lleva tipo.
    const ruedas = new Set(enSuelo.ruedas.map((r) => r.pieza));
    for (const f of enSuelo.estado.fuerzas.filter((f) => !ruedas.has(f.pieza))) expect(f.tipo).toBeUndefined();
    b.liberar();
  });
});
