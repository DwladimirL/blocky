// BL-VR-4 · vistas exactas del taller y encuadre (render-escena, puro).
import { describe, expect, it } from 'vitest';
import { Box3, OrthographicCamera, Vector3 } from 'three';
import { distanciaParaEncuadrar, medioAltoOrtografico, pasoTransicion, posicionRejilla, radioDe, VISTAS, vistaPorId } from '../../../src/render/vistas-taller';

/** Hacia dónde apunta en el mundo la derecha y lo de arriba de la pantalla, con la cámara puesta como la pone la escena. */
function ejesPantalla(id: Parameters<typeof vistaPorId>[0]) {
  const c = new OrthographicCamera(-1, 1, 1, -1, -100, 100);
  c.position.copy(vistaPorId(id).direccion).multiplyScalar(30);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  const derecha = new Vector3(1, 0, 0).applyQuaternion(c.quaternion);
  const arriba = new Vector3(0, 1, 0).applyQuaternion(c.quaternion);
  const mira = new Vector3(0, 0, -1).applyQuaternion(c.quaternion);
  return { derecha, arriba, mira };
}

const cerca = (v: Vector3, x: number, y: number, z: number) => expect(v.distanceTo(new Vector3(x, y, z))).toBeLessThan(0.01);

describe('vistas exactas', () => {
  it('son seis, con teclas 1 a 6 y nombres distintos', () => {
    expect(VISTAS.map((v) => v.tecla)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(new Set(VISTAS.map((v) => v.nombre)).size).toBe(6);
  });

  it('frente: mira hacia −Z (desde adelante); la izquierda del vehículo (+X) sale a la derecha de la pantalla', () => {
    const e = ejesPantalla('frente');
    cerca(e.mira, 0, 0, -1);
    cerca(e.derecha, 1, 0, 0);
    cerca(e.arriba, 0, 1, 0);
  });

  it('atrás: mira hacia +Z; la derecha del vehículo (−X) sale a la derecha', () => {
    const e = ejesPantalla('atras');
    cerca(e.mira, 0, 0, 1);
    cerca(e.derecha, -1, 0, 0);
  });

  it('izquierda: mira el lado izquierdo (desde +X); el frente (+Z) sale a la izquierda de la pantalla', () => {
    const e = ejesPantalla('izquierda');
    cerca(e.mira, -1, 0, 0);
    cerca(e.derecha, 0, 0, -1);
  });

  it('derecha: mira el lado derecho (desde −X); el frente sale a la derecha', () => {
    const e = ejesPantalla('derecha');
    cerca(e.mira, 1, 0, 0);
    cerca(e.derecha, 0, 0, 1);
  });

  it('arriba: mira hacia abajo, con el frente (+Z) arriba en la pantalla', () => {
    const e = ejesPantalla('arriba');
    cerca(e.mira, 0, -1, 0);
    cerca(e.arriba, 0, 0, 1);
    cerca(e.derecha, -1, 0, 0);
  });

  it('abajo: mira hacia arriba, también con el frente arriba en la pantalla', () => {
    const e = ejesPantalla('abajo');
    cerca(e.mira, 0, 1, 0);
    cerca(e.arriba, 0, 0, 1);
    cerca(e.derecha, 1, 0, 0);
  });
});

describe('encuadre', () => {
  const caja = new Box3(new Vector3(-1, 0, -2), new Vector3(1, 1, 2));

  it('la distancia deja la esfera entera en el lado más angosto, con aire', () => {
    const r = radioDe(caja);
    const d = distanciaParaEncuadrar(r, 50, 16 / 9);
    expect(d).toBeGreaterThan(r / Math.sin((25 * Math.PI) / 180));
    // En vertical (teléfono) manda el ancho: hace falta más distancia.
    expect(distanciaParaEncuadrar(r, 50, 390 / 844)).toBeGreaterThan(d);
  });

  it('una pieza chica no queda pegada a la lente (radio mínimo 0,25 m)', () => {
    expect(radioDe(new Box3(new Vector3(0, 0, 0), new Vector3(0.05, 0.05, 0.05)))).toBe(0.25);
  });

  it('la ortográfica de costado mide el largo (Z) y el alto; la de frente, el ancho (X) y el alto', () => {
    const lado = medioAltoOrtografico(caja, vistaPorId('izquierda'), 1);
    const frente = medioAltoOrtografico(caja, vistaPorId('frente'), 1);
    expect(lado).toBeCloseTo((4 / 2) * 1.25, 5);
    expect(frente).toBeCloseTo((2 / 2) * 1.25, 5);
  });

  it('la rejilla de la vista va detrás del vehículo; arriba y abajo usan la del suelo', () => {
    expect(posicionRejilla(caja, vistaPorId('frente'))!.z).toBeLessThan(caja.min.z);
    expect(posicionRejilla(caja, vistaPorId('atras'))!.z).toBeGreaterThan(caja.max.z);
    expect(posicionRejilla(caja, vistaPorId('izquierda'))!.x).toBeLessThan(caja.min.x);
    expect(posicionRejilla(caja, vistaPorId('arriba'))).toBeNull();
  });

  it('el viaje de la cámara empieza y termina quieto', () => {
    expect(pasoTransicion(0, 280)).toBe(0);
    expect(pasoTransicion(140, 280)).toBeCloseTo(0.5, 5);
    expect(pasoTransicion(400, 280)).toBe(1);
  });
});

describe('teclas del taller (BL-VR-4)', async () => {
  const { EstadoEntrada } = await import('../../../src/entrada/entrada');
  const pulsado = (codigo: string, ctrl = false) => {
    const e = new EstadoEntrada();
    e.alPulsarBoton = null;
    const usada = e.procesarTecla(codigo, true, { ctrl, shift: false });
    const a = e.leer(1);
    return { usada, pulsados: Object.entries(a.pulsados).filter(([, v]) => v).map(([k]) => k) };
  };

  it('1 a 6 son las vistas exactas; 0 y el 5 del teclado numérico, la vista libre', () => {
    expect(pulsado('Digit1').pulsados).toEqual(['vistaFrente']);
    expect(pulsado('Digit2').pulsados).toEqual(['vistaAtras']);
    expect(pulsado('Digit3').pulsados).toEqual(['vistaIzquierda']);
    expect(pulsado('Digit4').pulsados).toEqual(['vistaDerecha']);
    expect(pulsado('Digit5').pulsados).toEqual(['vistaArriba']);
    expect(pulsado('Digit6').pulsados).toEqual(['vistaAbajo']);
    expect(pulsado('Numpad1').pulsados).toEqual(['vistaFrente']);
    expect(pulsado('Digit0').pulsados).toEqual(['vistaLibre']);
    expect(pulsado('Numpad5').pulsados).toEqual(['vistaLibre']);
  });

  it('F enfoca e Inicio encuadra todo', () => {
    expect(pulsado('KeyF').pulsados).toEqual(['enfocar']);
    expect(pulsado('Home').pulsados).toEqual(['verTodo']);
  });

  it('Ctrl+C, Ctrl+V y Ctrl+D copian, pegan y duplican', () => {
    expect(pulsado('KeyC', true).pulsados).toEqual(['copiar']);
    expect(pulsado('KeyV', true).pulsados).toEqual(['pegar']);
    expect(pulsado('KeyD', true).pulsados).toEqual(['duplicar']);
  });

  it('Ctrl+1 es del navegador (cambiar de pestaña), no una vista; D sin Ctrl sigue girando la cámara', () => {
    expect(pulsado('Digit1', true)).toEqual({ usada: false, pulsados: [] });
    const e = new EstadoEntrada();
    e.procesarTecla('KeyD', true);
    expect(e.leer(1).ejes.camaraX).toBe(1);
  });

  it('en manejo, 1 a 6 siguen siendo los grupos de acción', () => {
    const e = new EstadoEntrada();
    e.alPulsarBoton = null;
    e.cambiarPerfil({ modo: 'manejo', vehiculo: 'tierra' });
    e.procesarTecla('Digit1', true);
    expect(e.leer(1).pulsados.grupo1).toBe(true);
  });
});
