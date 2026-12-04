// BL-T5-TEXTO · aplicar (solo sin errores, con deshacer, por ModeloVehiculo) e ida y vuelta Botones ⇄ Texto (criterio 6 de F5) para las tres lógicas de ejemplo.
import { describe, expect, it } from 'vitest';
import { EJEMPLOS_LOGICA } from '../../../src/contratos/ejemplos';
import { bloquesATexto, normalizarTexto } from '../../../src/logica/lenguaje';
import { aplicarTexto } from '../../../src/editor/logica/texto';
import { listarReglas } from '../../../src/editor/logica/regla';
import { arboles, def, modeloCon, VEHICULO_CON_ALETA_EJEMPLO } from './ayuda';

/** Lo que muestra el modo Botones, sin los `id` de los bloques. */
const vistaBotones = (l: Parameters<typeof listarReglas>[0]) => listarReglas(l).map(({ sencilla, bloques }) => ({ sencilla, bloques }));

describe('Aplicar', () => {
  it('sin errores guarda la lógica como un paso de deshacer y devuelve el texto normalizado', () => {
    const m = modeloCon(VEHICULO_CON_ALETA_EJEMPLO);
    const r = aplicarTexto(m, 'cuando Tecla 2: aleta a 30 grados', def);
    expect(r).toEqual({ ok: true, cambio: true, texto: 'cuando tecla 2: Aleta a 30°' });
    expect(m.logica?.bloques.map((b) => b.tipo)).toEqual(['tecla', 'mover-actuador']);
    m.deshacer();
    expect(m.logica).toBeNull();
  });
  it('con errores no cambia la lógica que corre ni deja paso de deshacer', () => {
    const m = modeloCon({ ...VEHICULO_CON_ALETA_EJEMPLO, logica: EJEMPLOS_LOGICA[0]!.logica });
    const antes = JSON.stringify(m.logica);
    const r = aplicarTexto(m, 'cuando tecla 2: Alta a 30°\ncuando velocidad > 200: Aleta a 70°', def);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toHaveLength(2);
    expect(JSON.stringify(m.logica)).toBe(antes);
    expect(m.puedeDeshacer()).toBe(false);
  });
  it('un nombre de pieza que no existe nunca crea una pieza (criterio 7)', () => {
    const m = modeloCon(VEHICULO_CON_ALETA_EJEMPLO);
    aplicarTexto(m, 'cuando tecla 2: Ala a 30°', def);
    expect(m.vista.piezas.length).toBe(VEHICULO_CON_ALETA_EJEMPLO.piezas.length);
    expect(m.logica).toBeNull();
  });
  it('un texto con «???» no se aplica', () => {
    const m = modeloCon(VEHICULO_CON_ALETA_EJEMPLO);
    expect(aplicarTexto(m, 'cuando tecla 2: ??? a 30°', def)).toMatchObject({ ok: false, huecos: true });
    expect(m.logica).toBeNull();
  });
  it('un texto vacío quita la lógica', () => {
    const m = modeloCon({ ...VEHICULO_CON_ALETA_EJEMPLO, logica: EJEMPLOS_LOGICA[0]!.logica });
    expect(aplicarTexto(m, '', def)).toEqual({ ok: true, cambio: true, texto: '' });
    expect(m.vista.logica).toBeUndefined();
  });
  it('aplicar no toca el vehículo: solo su lógica (D-11: probar trabaja sobre una copia)', () => {
    const m = modeloCon(VEHICULO_CON_ALETA_EJEMPLO);
    const { logica: _l, ...antes } = structuredClone(m.vista);
    aplicarTexto(m, 'cuando tecla 2: Aleta a 30°', def);
    const { logica: _l2, ...despues } = structuredClone(m.vista);
    expect(despues).toEqual(antes);
  });
});

describe('ida y vuelta en pantalla (criterio 6)', () => {
  for (const { id, grafo, logica } of EJEMPLOS_LOGICA) {
    it(`${id}: Botones → Texto → Botones da los mismos bloques (salvo id)`, () => {
      const m = modeloCon({ ...grafo, logica });
      const texto = bloquesATexto(m.logica!, m.vista, def); // al pasar a Texto
      const r = aplicarTexto(m, texto, def); // al volver a Botones (aplica primero)
      expect(r.ok).toBe(true);
      expect(arboles(m.logica!)).toEqual(arboles(logica));
      expect(vistaBotones(m.logica)).toEqual(vistaBotones(logica).map((x) => x));
    });
    it(`${id}: Texto → Botones → Texto da el mismo texto normalizado`, () => {
      const escrito = bloquesATexto(logica, grafo, def).replace(/°/g, ' grados').replace(/energía/g, 'Energia');
      const normal = normalizarTexto(escrito, grafo, def);
      if (!normal.ok) throw new Error(JSON.stringify(normal.errores));
      const m = modeloCon(grafo);
      const r = aplicarTexto(m, escrito, def); // Aplicar y pasar a Botones
      expect(r.ok).toBe(true);
      expect(listarReglas(m.logica).length).toBeGreaterThan(0); // lo que muestran los botones
      expect(bloquesATexto(m.logica!, m.vista, def)).toBe(normal.texto); // y de vuelta a Texto
    });
  }
  it('las reglas que el modo Botones no sabe leer salen como «regla avanzada» (sin forma sencilla) y se conservan', () => {
    const { grafo, logica } = EJEMPLOS_LOGICA.find((e) => e.id === 'modos-y-ordenes')!;
    const m = modeloCon(grafo);
    aplicarTexto(m, bloquesATexto(logica, grafo, def), def);
    const avanzadas = listarReglas(m.logica).filter((r) => r.sencilla === null);
    expect(avanzadas.length).toBeGreaterThan(0);
    expect(arboles(m.logica!)).toEqual(arboles(logica));
  });
});
