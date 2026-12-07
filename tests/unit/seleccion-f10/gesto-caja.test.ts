// F10 · BL-T10-SELECCION: el gesto de la caja y del menú del vacío (`GestoCaja` de `src/ui/caja-seleccion.ts`, `Seleccion.md` v3 S12 y S14), puro:
// con ratón Mayús + arrastrar en vacío; con el dedo mantener `TOQUE_LARGO_MS` y arrastrar, o soltar quieto (menú); un dedo que se mueve antes orbita;
// un segundo dedo o perder el foco cortan sin dejar nada a medias. Más «lo que toca» en pantalla y el HTML del menú.
import { describe, expect, it } from 'vitest';
import { envolvente, GestoCaja, htmlMenuVacio, siluetaTocaRect, textoPlacaCaja, type Bajada, type EventoGestoCaja } from '../../../src/ui/caja-seleccion';

const gesto = () => {
  const ev: EventoGestoCaja[] = [];
  return { g: new GestoCaja((e) => ev.push(e)), ev };
};
const bajada = (o: Partial<Bajada> = {}): Bajada => ({ id: 1, x: 100, y: 100, tipo: 'mouse', boton: 0, shift: false, vacio: true, armada: false, ...o });

describe('caja con ratón', () => {
  it('Mayús + arrastrar en vacío: se queda con el puntero, avisa la caja y al soltar la da final con sumar', () => {
    const { g, ev } = gesto();
    expect(g.bajar(bajada({ shift: true }))).toBe(true);
    expect(g.bloqueaCamara).toBe(true);
    expect(g.mover(1, 160, 140)).toBe(true);
    expect(g.subir(1, 180, 150, 'mouse')).toBe(true);
    const final = ev.find((e) => e.tipo === 'caja' && e.final);
    expect(final).toEqual({ tipo: 'caja', rect: { desde: [100, 100], hasta: [180, 150] }, final: true, sumar: true, fuente: 'mouse' });
    expect(ev[ev.length - 1]).toEqual({ tipo: 'fin' });
    expect(g.fase).toBe('libre');
  });

  it('sin Mayús, sobre una pieza o sobre un asa del gizmo no hay caja: la cámara y el taller se quedan el puntero', () => {
    const { g, ev } = gesto();
    expect(g.bajar(bajada())).toBe(false);
    expect(g.bajar(bajada({ shift: true, vacio: false }))).toBe(false);
    expect(g.bajar(bajada({ shift: true, asa: true, vacio: false }))).toBe(false);
    expect(ev).toEqual([]);
  });

  it('«Por caja» armado: el próximo arrastre es caja aunque empiece sobre una pieza', () => {
    const { g } = gesto();
    expect(g.bajar(bajada({ armada: true, vacio: false }))).toBe(true);
    expect(g.fase).toBe('caja');
  });

  it('clic derecho quieto en vacío abre el menú; si arrastra, la cámara se desplaza y no hay menú', () => {
    const a = gesto();
    expect(a.g.bajar(bajada({ boton: 2 }))).toBe(false);
    a.g.subir(1, 102, 101, 'mouse');
    expect(a.ev).toEqual([{ tipo: 'menu', x: 100, y: 100, fuente: 'mouse' }]);
    const b = gesto();
    b.g.bajar(bajada({ boton: 2 }));
    b.g.mover(1, 160, 100);
    b.g.subir(1, 160, 100, 'mouse');
    expect(b.ev).toEqual([]);
  });
});

describe('caja y menú con el dedo', () => {
  const dedo = (o: Partial<Bajada> = {}) => bajada({ tipo: 'touch', ...o });

  it('un dedo que se mueve antes de 0,4 s orbita (no hay caja ni menú)', () => {
    const { g, ev } = gesto();
    expect(g.bajar(dedo())).toBe(false);
    expect(g.mover(1, 130, 100)).toBe(false);
    g.mantener(1);
    expect(g.subir(1, 130, 100)).toBe(false);
    expect(ev).toEqual([]);
  });

  it('mantener quieto y soltar: aro y menú del vacío; mantener y arrastrar: caja', () => {
    const a = gesto();
    a.g.bajar(dedo());
    a.g.mantener(1);
    expect(a.g.bloqueaCamara).toBe(true);
    expect(a.g.subir(1, 101, 100)).toBe(true);
    expect(a.ev).toEqual([{ tipo: 'mantenido', x: 100, y: 100 }, { tipo: 'menu', x: 100, y: 100, fuente: 'touch' }, { tipo: 'fin' }]);
    const b = gesto();
    b.g.bajar(dedo());
    b.g.mantener(1);
    expect(b.g.mover(1, 104, 103)).toBe(true);
    expect(b.g.fase).toBe('mantenido');
    expect(b.g.mover(1, 200, 180)).toBe(true);
    expect(b.g.fase).toBe('caja');
    b.g.subir(1, 210, 190);
    expect(b.ev.find((e) => e.tipo === 'caja' && e.final)).toMatchObject({ rect: { desde: [100, 100], hasta: [210, 190] }, sumar: false, fuente: 'touch' });
  });

  it('con «Por caja» armado el dedo dibuja la caja enseguida; sobre una pieza sin armar, nada', () => {
    const a = gesto();
    expect(a.g.bajar(dedo({ armada: true }))).toBe(true);
    const b = gesto();
    expect(b.g.bajar(dedo({ vacio: false }))).toBe(false);
    b.g.mantener(1);
    expect(b.ev).toEqual([]);
  });

  it('un segundo dedo o perder el foco cortan: la caja se va y la cámara vuelve', () => {
    const a = gesto();
    a.g.bajar(dedo({ armada: true }));
    a.g.mover(1, 150, 150);
    expect(a.g.bajar(dedo({ id: 2 }))).toBe(false);
    expect(a.g.fase).toBe('libre');
    expect(a.ev[a.ev.length - 1]).toEqual({ tipo: 'fin' });
    expect(a.ev.some((e) => e.tipo === 'caja' && e.final)).toBe(false);
    const b = gesto();
    b.g.bajar(dedo());
    b.g.mantener(1);
    b.g.cancelar();
    expect(b.ev[b.ev.length - 1]).toEqual({ tipo: 'fin' });
    expect(b.g.bloqueaCamara).toBe(false);
  });
});

describe('lo que toca en pantalla y el menú', () => {
  it('la silueta (envolvente de las esquinas) se cruza con la caja: bordes incluidos, y no basta con el rectángulo que la encierra', () => {
    const rombo: [number, number][] = [[50, 0], [100, 50], [50, 100], [0, 50]];
    expect(envolvente(rombo)).toHaveLength(4);
    expect(siluetaTocaRect(rombo, { desde: [40, 40], hasta: [60, 60] })).toBe(true);
    expect(siluetaTocaRect(rombo, { desde: [100, 50], hasta: [120, 70] })).toBe(true);
    // Dentro del rectángulo que encierra al rombo, pero fuera del rombo (su esquina de arriba a la izquierda).
    expect(siluetaTocaRect(rombo, { desde: [0, 0], hasta: [15, 15] })).toBe(false);
    expect(siluetaTocaRect(rombo, { desde: [200, 200], hasta: [300, 300] })).toBe(false);
  });

  it('el menú del vacío: Elegir todo · Elegir por caja · Pegar (solo con algo copiado); teclas solo sin dedo; sin piezas, apagado', () => {
    const con = htmlMenuVacio({ copia: '2 piezas', conTeclas: true, hayPiezas: true });
    expect(con.match(/data-fila="(\w+)"/g)).toEqual(['data-fila="elegirTodo"', 'data-fila="elegirCaja"', 'data-fila="pegar"']);
    expect(con).toContain('Pegar «2 piezas»');
    expect(con).toContain('<kbd');
    const sin = htmlMenuVacio({ copia: null, conTeclas: false, hayPiezas: false });
    expect(sin).not.toContain('pegar');
    expect(sin).not.toContain('<kbd');
    expect(sin.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(textoPlacaCaja(1)).toBe('Caja · 1 pieza');
    expect(textoPlacaCaja(3)).toBe('Caja · 3 piezas');
  });
});
