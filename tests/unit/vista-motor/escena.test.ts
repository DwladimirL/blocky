// BL-T17-VISTA con la escena de verdad sin GPU: cada vista en cada distancia, el botón, el banco, varios motores, lo que cuesta dibujar (D-155) y lo que se libera.
import { BufferGeometry, Material, Vector3, type Mesh, type Object3D } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { accionesVacias } from '../../../src/contratos/entrada';
import { primerMotor } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { iniciarRapier } from '../../../src/fisica/simulacion';
import { SesionPrueba } from '../../../src/manejo/prueba';
import { BANCO, SUELO_CON_RAMPA } from '../../../src/mundo/escenarios';
import { Escena, ID_CAMARA_MOTOR } from '../../../src/render/escena';
import { carroChico, carroGrande, conEngranaje, costoDeDibujo, def, golpear, interior, lienzoFalso } from '../giro-armado/ayudas';
import { conMotor, PASO_S } from '../hoja-armado/ayudas';
import { conVolante, motorAMano } from '../motor-chico/ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

beforeAll(async () => {
  await iniciarRapier();
});

function probar(g: GrafoVehiculo, escenario = SUELO_CON_RAMPA): { s: SesionPrueba; e: Escena } {
  const e = new Escena(lienzoFalso());
  e.sinTransiciones = true;
  const s = new SesionPrueba(g, def, escenario, e, () => {}, { f12: true, f13: true });
  const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
  a.ejes.acelerar = 1;
  s.fijarAcciones(a);
  avanzar(s, e, 5);
  return { s, e };
}
const avanzar = (s: SesionPrueba, e: Escena, pasos: number) => {
  for (let i = 0; i < pasos; i++) {
    s.avanzar(PASO_S);
    s.dibujar(1, PASO_S);
    e.dibujar();
  }
};
const vistas = (e: Escena) => e.vistasDeMotores.map((m) => m.vista);
/** Pasa a la cámara «Motor». Falso si no está en el ciclo. */
function aLaCamaraMotor(e: Escena): boolean {
  const i = e.listaCamaras.findIndex((c) => c.id === ID_CAMARA_MOTOR);
  for (let k = 0; k < i; k++) e.siguienteCamara();
  return i >= 0;
}

describe('cada vista en su distancia', () => {
  it('de lejos, cerrado; con la cámara «Motor», transparente; con «Ver por dentro», en corte y también de lejos', () => {
    const { s, e } = probar(carroChico(conVolante(motorAMano())));
    expect(vistas(e)).toEqual(['cerrado']);
    expect(e.vistasDeMotores[0]).toMatchObject({ chico: true });
    expect(aLaCamaraMotor(e)).toBe(true);
    avanzar(s, e, 2);
    expect(vistas(e)).toEqual(['transparente']);
    expect(e.vistasDeMotores[0]!.fraccion).toBeGreaterThan(0.2);
    e.verPorDentro = true;
    avanzar(s, e, 1);
    expect(vistas(e)).toEqual(['corte']);
    e.siguienteCamara();
    avanzar(s, e, 2);
    expect(e.vistasDeMotores[0]!.fraccion).toBeLessThan(0.2);
    expect(vistas(e)).toEqual(['corte']);
    e.verPorDentro = false;
    avanzar(s, e, 1);
    expect(vistas(e)).toEqual(['cerrado']);
    // Reiniciar (R) no lo apaga; salir de la prueba, sí.
    e.verPorDentro = true;
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.pulsados.reiniciar = true;
    s.fijarAcciones(a);
    avanzar(s, e, 1);
    expect(vistas(e)).toEqual(['corte']);
    s.salir();
    expect(e.verPorDentro).toBe(false);
    expect(e.vistasDeMotores).toEqual([]);
  });

  it('el cambio tarda 200 ms, o nada con `sinTransiciones`', () => {
    const { s, e } = probar(carroChico());
    e.sinTransiciones = false;
    // El reloj de la escena, a un cuadro de 1/60 s por dibujo.
    let ahora = performance.now();
    const reloj = vi.spyOn(performance, 'now').mockImplementation(() => ahora);
    const paredes = () => {
      let opacidad = 1;
      interior(e).grupoManejo.traverse((o) => {
        const m = (o as Mesh).material as Material | undefined;
        if (o.name === 'motor-por-dentro' && o.visible && m?.transparent && (o as Mesh).isMesh) opacidad = m.opacity;
      });
      return opacidad;
    };
    aLaCamaraMotor(e);
    const curva: number[] = [];
    for (let i = 0; i < 16; i++) {
      ahora += 1000 / 60;
      avanzar(s, e, 1);
      curva.push(paredes());
    }
    expect(curva[3]).toBeGreaterThan(0.3);
    expect(curva[3]).toBeLessThan(1);
    expect(curva.at(-1)).toBeCloseTo(0.22, 5);
    for (let i = 1; i < curva.length; i++) expect(curva[i]!).toBeLessThanOrEqual(curva[i - 1]! + 1e-9);
    reloj.mockRestore();
    s.salir();
  });

  it('en el banco va siempre en corte, sin botón ni distancia', () => {
    for (const g of [conVolante(motorAMano()), conEngranaje(motorAMano())]) {
      const { s, e } = probar(g, BANCO);
      expect(vistas(e)).toEqual(['corte']);
      s.salir();
      expect(e.motoresEnCorte).toBe(false);
    }
  });

  it('varios motores: cada uno decide el suyo y «Ver por dentro» los abre a todos', () => {
    const g = conMotor(carroChico(), motorAMano({ angulo: 90 }), 'z', [0, 3.5, 0]);
    const { s, e } = probar(g);
    expect(vistas(e)).toEqual(['cerrado', 'cerrado']);
    aLaCamaraMotor(e);
    avanzar(s, e, 2);
    expect([...vistas(e)].sort()).toEqual(['cerrado', 'transparente']);
    e.verPorDentro = true;
    avanzar(s, e, 1);
    expect(vistas(e)).toEqual(['corte', 'corte']);
    s.salir();
  });

  it('«Mi primer motor», con piezas de siempre, también se abre de cerca, pero sin botón', () => {
    const { s, e } = probar(conMotor(carroGrande(false), primerMotor()));
    expect(e.vistasDeMotores).toMatchObject([{ chico: false, vista: 'cerrado' }]);
    aLaCamaraMotor(e);
    avanzar(s, e, 2);
    expect(vistas(e)).toEqual(['transparente']);
    s.salir();
  });

  it('sin motor de cilindros no hay cámara «Motor»', () => {
    const { s, e } = probar(carroGrande(false));
    expect(aLaCamaraMotor(e)).toBe(false);
    expect(e.vistasDeMotores).toEqual([]);
    s.salir();
  });
});

describe('lo que cuesta (D-155)', () => {
  it('con un motor de 42 piezas en un vehículo de 100: hasta 30 llamadas y 12 000 triángulos más que sin él, en las tres vistas', () => {
    const base = (() => {
      const { s, e } = probar(carroGrande(false));
      const c = costoDeDibujo(e);
      s.salir();
      return c;
    })();
    const { s, e } = probar(carroGrande());
    const cifras: Record<string, { llamadas: number; triangulos: number }> = {};
    cifras[vistas(e)[0]!] = costoDeDibujo(e);
    aLaCamaraMotor(e);
    avanzar(s, e, 2);
    cifras[vistas(e)[0]!] = costoDeDibujo(e);
    e.verPorDentro = true;
    avanzar(s, e, 1);
    cifras[vistas(e)[0]!] = costoDeDibujo(e);
    console.info('[BL-T17-VISTA] sin motor', base, '· con motor', cifras);
    expect(Object.keys(cifras).sort()).toEqual(['cerrado', 'corte', 'transparente']);
    for (const [vista, c] of Object.entries(cifras)) {
      expect(c.llamadas - base.llamadas, vista).toBeLessThanOrEqual(30);
      expect(c.triangulos - base.triangulos, vista).toBeLessThanOrEqual(12_000);
    }
    s.salir();
  });

  it('cambiar de vista y girar no crea geometrías ni materiales; al salir se liberan todos', () => {
    const { s, e } = probar(carroChico(conVolante(motorAMano())));
    const recursos = () => {
      const r = new Set<BufferGeometry | Material>();
      interior(e).grupoManejo.traverse((o: Object3D) => {
        const m = o as Mesh;
        if (m.geometry) r.add(m.geometry);
        for (const x of [m.material].flat()) if (x) r.add(x);
      });
      return r;
    };
    const antes = recursos();
    const libres = new Set<unknown>();
    for (const r of antes) (r as BufferGeometry).addEventListener('dispose', () => libres.add(r));
    aLaCamaraMotor(e);
    avanzar(s, e, 5);
    e.verPorDentro = true;
    avanzar(s, e, 20);
    e.verPorDentro = false;
    avanzar(s, e, 5);
    const despues = recursos();
    expect(despues.size).toBe(antes.size);
    for (const r of despues) expect(antes.has(r)).toBe(true);
    s.salir();
    const quedan = [...antes].filter((r) => !libres.has(r));
    expect(quedan.map((r) => (r as Mesh['geometry']).type)).toEqual([]);
  });
});

describe('los avisos en la sesión', () => {
  const quieta = (g: GrafoVehiculo, escenario = SUELO_CON_RAMPA) => {
    const { s, e } = probar(g, escenario);
    return { s, e };
  };
  it('una biela suelta: el motor se para, la pieza queda marcada, la cifra es 0 rpm y R la devuelve', () => {
    const g = carroChico();
    const { s, e } = quieta(g);
    avanzar(s, e, 60);
    expect(s.cifrasHUD(60).slice(0, 3).map((c) => c.nombre)).toEqual(['Velocidad', 'Motor', 'Combustible']);
    expect(s.cifrasHUD(60)[1]!.valor).toBeGreaterThan(0);
    expect(s.avisoMotor(true)).toBeNull();
    const antes = JSON.stringify(g);
    golpear(s, 'ad1');
    avanzar(s, e, 3);
    expect(s.avisoMotor(true)).toMatchObject({ aviso: 'motor-suelto', titulo: 'Se soltó la biela.' });
    expect(s.cifrasHUD(60)[1]).toMatchObject({ nombre: 'Motor', valor: 0 });
    const a = accionesVacias({ modo: 'manejo', vehiculo: 'tierra' });
    a.pulsados.reiniciar = true;
    s.fijarAcciones(a);
    avanzar(s, e, 1);
    expect(s.avisoMotor(false)).toBeNull();
    s.salir();
    expect(JSON.stringify(g)).toBe(antes);
  });

  it('sin tanque, con el tanque sin cable y en el banco', () => {
    const sinCable = { ...carroChico(), cables: [] };
    const a = quieta(sinCable);
    expect(a.s.avisoMotor(true)).toMatchObject({ aviso: 'sin-combustible', titulo: 'El tanque no tiene cable.' });
    a.s.salir();
    const sinTanque = { ...sinCable, piezas: sinCable.piezas.filter((p) => p.uid !== 'at1'), uniones: sinCable.uniones.filter((u) => u.a.pieza !== 'at1' && u.b.pieza !== 'at1') };
    const b = quieta(sinTanque);
    expect(b.s.avisoMotor(true)).toMatchObject({ aviso: 'sin-combustible', titulo: 'Falta el tanque.' });
    b.s.salir();
    const c = quieta(motorAMano(), BANCO);
    expect(c.s.avisoMotor(true)).toBeNull();
    c.s.salir();
  });
});

describe('el taller con la mesa abierta', () => {
  it('el motor chico va en corte y se tocan las piezas de adentro, sin rehacer el taller', () => {
    const e = new Escena(lienzoFalso());
    const g = conVolante(motorAMano());
    e.construirTaller(g, def);
    const mallas = (e as unknown as { mallas: Map<string, Mesh> }).mallas;
    const antes = new Map(mallas);
    const geometrias = new Map([...mallas].map(([u, m]) => [u, m.geometry]));
    const tocar = (uid: string) => {
      // Un rayo desde la cámara al centro de la pieza.
      const camara = (e as unknown as { camaraTaller: { position: Vector3; lookAt(v: Vector3): void; updateMatrixWorld(): void } }).camaraTaller;
      camara.position.set(1.2, 0.75, 0.05);
      const c = new Vector3(...g.piezas.find((p) => p.uid === uid)!.posicion);
      camara.lookAt(c);
      camara.updateMatrixWorld();
      e.scene.updateMatrixWorld(true);
      return e.piezaBajo(640, 400);
    };
    e.dibujar();
    expect(tocar('p1')).toBe('m1');
    e.fijarCorteTaller(true);
    e.dibujar();
    expect([...mallas].every(([u, m]) => antes.get(u) === m)).toBe(true);
    expect(['p1', 'd1'].map(tocar)).toEqual(['p1', 'd1']);
    e.fijarCorteTaller(false);
    e.dibujar();
    expect(tocar('p1')).toBe('m1');
    for (const [u, m] of mallas) {
      expect(m.geometry).toBe(geometrias.get(u));
      expect(m.layers.mask).toBe(1);
    }
  });
});
