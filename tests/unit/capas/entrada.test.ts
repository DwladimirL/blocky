// BL-T7-CAPAS: las teclas de `TECLAS_VISTAS` en `src/entrada/entrada.ts` (G, H, J en taller y prueba; − y + solo en el taller).
import { describe, expect, it } from 'vitest';
import { EstadoEntrada } from '../../../src/entrada/entrada';
import { BOTON_CAPA, CAPAS_VISTA, TECLAS_VISTAS } from '../../../src/contratos/vistas';

const pulsar = (e: EstadoEntrada, codigo: string, ctrl = false) => {
  const usada = e.procesarTecla(codigo, true, { ctrl, shift: false });
  e.procesarTecla(codigo, false);
  const a = e.leer(1);
  // Un cuadro más sin teclas, como en el juego: el botón vuelve a estar suelto para la próxima pulsación.
  e.leer(2);
  return { usada, a };
};

describe('teclas de las capas', () => {
  for (const modo of ['taller', 'manejo'] as const) {
    it(`G, H y J alternan cada capa en ${modo}`, () => {
      const e = new EstadoEntrada();
      e.cambiarPerfil({ modo, vehiculo: 'tierra' });
      for (const c of CAPAS_VISTA) {
        const codigo = TECLAS_VISTAS[BOTON_CAPA[c] as 'alternarCapaEsfuerzo'][0];
        const { usada, a } = pulsar(e, codigo);
        expect(usada).toBe(true);
        expect(a.pulsados[BOTON_CAPA[c]]).toBe(true);
      }
    });
  }

  it('− y + (y los del teclado numérico) mueven el túnel solo en el taller', () => {
    const e = new EstadoEntrada();
    for (const c of [...TECLAS_VISTAS.vientoSubir]) expect(pulsar(e, c).a.pulsados.vientoSubir).toBe(true);
    for (const c of [...TECLAS_VISTAS.vientoBajar]) expect(pulsar(e, c).a.pulsados.vientoBajar).toBe(true);
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    expect(pulsar(e, 'Equal').usada).toBe(false);
    expect(pulsar(e, 'Minus').a.pulsados.vientoBajar).toBe(false);
  });

  it('Ctrl + − / + es el zoom del navegador: no mueve el túnel', () => {
    const e = new EstadoEntrada();
    expect(pulsar(e, 'Equal', true).usada).toBe(false);
    expect(pulsar(e, 'KeyG', true).usada).toBe(false);
  });

  it('una tecla pulsada se suelta al perder el foco: nada queda pulsado', () => {
    const e = new EstadoEntrada();
    e.procesarTecla('KeyH', true);
    e.leer(1);
    e.soltarTodo();
    const a = e.leer(2);
    expect(a.botones.alternarCapaAire).toBe(false);
    expect(a.pulsados.alternarCapaAire).toBe(false);
  });

  it('las teclas nuevas no pisan ninguna de antes', () => {
    // G, H, J, −, + no estaban en uso: el resto de las teclas sigue igual (WASD en manejo, R en el taller).
    const e = new EstadoEntrada();
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('KeyW', true);
    expect(e.leer(1).ejes.acelerar).toBe(1);
  });
});
