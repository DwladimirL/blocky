// BL-T20-ASPECTO (D-186, D-191, `AspectoEstudio.md`): qué material y qué color lleva cada pieza en el taller y en la prueba, lo elegido, las marcas encima, y que rehacer el taller no deja nada
// sin soltar. Con la escena de verdad sin GPU; lo que se ve lo recorre `tests/e2e/aspecto-f20.cjs`.
import { readFileSync } from 'node:fs';
import { BufferGeometry, Color, Material, type Mesh, type MeshPhysicalMaterial, type MeshStandardMaterial, MeshToonMaterial, ShaderChunk } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ACABADOS_PIEZA, COLORES_PIEZA, type IdColorPieza } from '../../../src/contratos/aspecto';
import type { Uid } from '../../../src/contratos/comunes';
import { CARRO_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { IdMaterial } from '../../../src/contratos/catalogo';
import { bordesDePieza } from '../../../src/render/bordes';
import { Escena, materialDeBorde, materialDePieza } from '../../../src/render/escena';
import { degradado } from '../../../src/render/estudio/ambiente';
import { acabadoDePieza, ACABADOS_ESTUDIO, colorDeFabrica, colorDePaleta, tokenDeColor } from '../../../src/render/estudio/colores';
import { aspectoDe, seccionAspecto } from '../../../src/ui/aspecto';
import { carroChico, def, lienzoFalso } from '../giro-armado/ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

interface Dentro {
  mallas: Map<Uid, Mesh>;
  piezasManejo: Map<Uid, { malla: Mesh }>;
}
const dentro = (e: Escena) => e as unknown as Dentro;
const suMaterial = (e: Escena, uid: Uid) => dentro(e).mallas.get(uid)!.material as MeshPhysicalMaterial;
const hex = (c: Color) => `#${c.getHexString()}`;
const uidDe = (tipo: string, g: GrafoVehiculo = CARRO_EJEMPLO) => g.piezas.find((p) => p.tipo === tipo)!.uid;
/** El carro de ejemplo con eso puesto en su primera pieza de ese tipo. */
function con(tipo: string, puesto: object): GrafoVehiculo {
  const g = structuredClone(CARRO_EJEMPLO);
  Object.assign(g.piezas.find((p) => p.tipo === tipo)!, puesto);
  return g;
}
const probar = (e: Escena, g: GrafoVehiculo) => e.entrarManejo(g, def, () => 0);

describe('un material por acabado y por sitio', () => {
  it('en el taller, cada acabado lleva sus valores; en la prueba, el sombreado de siempre', () => {
    for (const acabado of ACABADOS_PIEZA) {
      const pieza = { ...CARRO_EJEMPLO.piezas[0]!, acabado };
      const pedido = { parte: 'cuerpo' as const, color: new Color('#c63f2e'), pieza, def: def(pieza.tipo) };
      const m = materialDePieza({ ...pedido, donde: 'taller' }) as MeshPhysicalMaterial;
      expect([m.metalness, m.roughness]).toEqual([ACABADOS_ESTUDIO[acabado].metalness, ACABADOS_ESTUDIO[acabado].roughness]);
      expect(m.clearcoat ?? 0).toBe(acabado === 'pintura' ? 0.35 : 0);
      expect(hex(m.color)).toBe('#c63f2e');
      expect(materialDePieza({ ...pedido, donde: 'prueba' })).toBeInstanceOf(MeshToonMaterial);
    }
    expect(materialDeBorde('prueba', new Color()).opacity).toBe(0.55);
    expect(materialDeBorde('taller', new Color()).opacity).toBeGreaterThan(0.55);
  });

  it('de fábrica, lo de su material; el que se le cambie manda', () => {
    const de = (tipo: string, material?: IdMaterial) => [colorDeFabrica(def(tipo), { material }), acabadoDePieza(def(tipo), { material })];
    expect(de('bloque')).toEqual(['arena', 'plastico']);
    expect(de('bloque', 'acero')).toEqual(['acero', 'metal']);
    expect(de('bloque', 'fibra')).toEqual(['negro', 'pintura']);
    expect(de('rueda')).toEqual(['negro', 'goma']);
    expect(de('motor-electrico')).toEqual(['acero', 'metal']);
    expect(de('no-existe')).toEqual([null, 'plastico']);
  });

  it('un color o un acabado mal armados no se dibujan: queda lo de fábrica', () => {
    for (const mal of ['fucsia', '#ff0000', 7, null, {}]) {
      const e = new Escena(lienzoFalso());
      const g = con('rueda', { color: mal, acabado: mal });
      e.construirTaller(g, def, {});
      const m = suMaterial(e, uidDe('rueda'));
      expect([hex(m.color), m.roughness]).toEqual(['#23272b', 0.93]);
      expect(aspectoDe(g, def, [uidDe('rueda')])).toEqual({ acabado: 'goma', color: 'negro' });
    }
  });

  it('las piezas del motor chico conservan el color de su papel, y se les puede poner otro', () => {
    const e = new Escena(lienzoFalso());
    const g = carroChico();
    const bloque = g.piezas.find((p) => p.tipo === 'bloque-motor' || /bloque/.test(p.tipo) && colorDeFabrica(def(p.tipo)) === null)!;
    e.construirTaller(g, def, {});
    expect(hex(suMaterial(e, bloque.uid).color)).toBe('#e07a3f');
    expect(aspectoDe(g, def, [bloque.uid])!.color).toBe('fabrica');
    bloque.color = 'azul';
    e.construirTaller(g, def, {});
    expect(hex(suMaterial(e, bloque.uid).color)).toBe('#3f5f86');
  });

  it('los colores son los de tokens.css, y ninguno se escribe distinto en el código', () => {
    const css = readFileSync('src/estilo/tokens.css', 'utf8');
    for (const id of COLORES_PIEZA) expect(css).toContain(`${tokenDeColor(id)}: ${hex(colorDePaleta(id) as Color)};`);
  });

  it('la luz de relleno del mundo no llega a los materiales de estudio: el sombreador que cambian sigue teniendo ese sitio', () => {
    const m = materialDePieza({ donde: 'taller', parte: 'cuerpo', color: new Color() }) as unknown as MeshStandardMaterial;
    const shader = { fragmentShader: '#include <lights_fragment_begin>', uniforms: {} };
    m.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('irradiance = vec3( 0.0 );');
    expect(ShaderChunk.lights_fragment_begin).toContain('vec3 irradiance =');
  });
});

describe('lo elegido', () => {
  it('va teñido; al probarle un color queda ese color con contorno, y al elegir otra cosa vuelve el tinte', () => {
    const e = new Escena(lienzoFalso());
    const [rueda, motor] = [uidDe('rueda'), uidDe('motor-electrico')];
    const g = con('rueda', { color: 'verde' });
    const contorno = (uid: Uid) => dentro(e).mallas.get(uid)!.children.some((h) => h.userData.contornoElegida);
    e.construirTaller(g, def, { seleccion: [rueda] });
    expect(hex(suMaterial(e, rueda).color)).not.toBe('#3f7d4e');
    expect(contorno(rueda)).toBe(false);
    e.verColorDeLoElegido();
    expect([hex(suMaterial(e, rueda).color), contorno(rueda), contorno(motor)]).toEqual(['#3f7d4e', true, false]);
    e.construirTaller(g, def, { seleccion: [rueda], resaltada: motor });
    expect(contorno(rueda)).toBe(true);
    e.construirTaller(g, def, { seleccion: [motor] });
    expect([hex(suMaterial(e, rueda).color), contorno(motor), e.probandoColor]).toEqual(['#3f7d4e', false, false]);
    expect(hex(suMaterial(e, motor).color)).not.toBe('#7d868e');
  });

  it('una marca encima va mate y con su color; al quitarla vuelve el metal', () => {
    const e = new Escena(lienzoFalso());
    e.construirTaller(CARRO_EJEMPLO, def, {});
    const motor = uidDe('motor-electrico');
    e.marcarDetonacion(new Map([[motor, 'fuerte']]));
    expect(suMaterial(e, motor).metalness).toBe(0);
    e.marcarDetonacion(new Map());
    expect([suMaterial(e, motor).metalness, hex(suMaterial(e, motor).color)]).toEqual([0.88, '#7d868e']);
  });
});

describe('la prueba y el modo Mundo van como siempre', () => {
  it('en la prueba, el color elegido con el sombreado de siempre; sin elegir, el de siempre', () => {
    const e = new Escena(lienzoFalso());
    const g = con('rueda', { color: 'verde', acabado: 'metal' });
    e.construirTaller(g, def, {});
    e.dibujar();
    expect(e.ambienteDelTaller).toBe('estudio');
    probar(e, g);
    e.dibujar();
    expect(e.ambienteDelTaller).toBe('mundo');
    const m = (uid: Uid) => dentro(e).piezasManejo.get(uid)!.malla.material as MeshToonMaterial;
    expect(m(uidDe('rueda'))).toBeInstanceOf(MeshToonMaterial);
    expect(hex(m(uidDe('rueda')).color)).toBe('#3f7d4e');
    expect(hex(m(uidDe('motor-electrico')).color)).toBe('#e07a3f');
    e.salirManejo();
    e.dibujar();
    expect(e.ambienteDelTaller).toBe('estudio');
  });

  it('con el mundo a la vista en el taller, el dibujo de siempre; al cerrarlo vuelve el estudio', () => {
    const e = new Escena(lienzoFalso());
    let mundo = false;
    e.tallerEnElMundo = () => mundo;
    e.construirTaller(CARRO_EJEMPLO, def, {});
    e.dibujar();
    const motor = uidDe('motor-electrico');
    mundo = true;
    e.dibujar();
    expect([e.ambienteDelTaller, dentro(e).mallas.get(motor)!.material instanceof MeshToonMaterial]).toEqual(['mundo', true]);
    mundo = false;
    e.dibujar();
    expect([e.ambienteDelTaller, suMaterial(e, motor).metalness]).toEqual(['estudio', 0.88]);
  });

  it('la calidad baja quita el material de estudio y deja el fondo', () => {
    const e = new Escena(lienzoFalso());
    e.construirTaller(CARRO_EJEMPLO, def, {});
    e.fijarAjusteCalidad('baja');
    e.dibujar();
    expect([e.ambienteDelTaller, dentro(e).mallas.get(uidDe('rueda'))!.material instanceof MeshToonMaterial]).toEqual(['fondo', true]);
  });
});

it('rehacer el taller cien veces suelta todo lo que hace', () => {
  const vivos = new Set<object>();
  const fin = [Material, BufferGeometry].map((Clase) => {
    const suelta = Clase.prototype.dispose;
    Clase.prototype.dispose = function (this: Material & BufferGeometry) {
      vivos.delete(this);
      suelta.call(this);
    };
    return () => (Clase.prototype.dispose = suelta);
  });
  try {
    const e = new Escena(lienzoFalso());
    const rueda = uidDe('rueda');
    const enEscena = () => {
      const s = new Set<object>();
      e.scene.traverse((o) => {
        const m = o as Mesh;
        for (const x of [m.geometry, m.material].flat()) if (x) s.add(x);
      });
      return s;
    };
    e.construirTaller(CARRO_EJEMPLO, def, {});
    const cuantos = enEscena().size;
    for (let i = 0; i < 100; i++) {
      for (const x of enEscena()) vivos.add(x);
      e.construirTaller(CARRO_EJEMPLO, def, { seleccion: i % 2 ? [rueda] : [] });
      if (i % 2) e.verColorDeLoElegido();
    }
    e.construirTaller(CARRO_EJEMPLO, def, {});
    const ahora = enEscena();
    expect(ahora.size).toBe(cuantos);
    expect([...vivos].filter((x) => !ahora.has(x))).toEqual([]);
  } finally {
    for (const f of fin) f();
  }
});

describe('bordes y fondo', () => {
  it('el color no cuenta como otra forma: no se vuelven a sacar los bordes', () => {
    const d = { ...def('bloque')! };
    const p = { ...CARRO_EJEMPLO.piezas.find((x) => x.tipo === 'bloque')! };
    let leidas = 0;
    const g = new BufferGeometry();
    const real = dentro(((e) => (e.construirTaller(CARRO_EJEMPLO, def, {}), e))(new Escena(lienzoFalso()))).mallas.get(p.uid)!.geometry;
    g.copy(real);
    const lee = g.getAttribute.bind(g);
    g.getAttribute = ((n: string) => (leidas++, lee(n))) as typeof g.getAttribute;
    bordesDePieza(d, p, g);
    const una = leidas;
    bordesDePieza(d, { ...p, color: 'rojo' as IdColorPieza, acabado: 'metal' }, g);
    expect(una).toBeGreaterThan(0);
    expect(leidas).toBe(una);
  });

  it('el degradado va de abajo arriba con los dos colores exactos', () => {
    const d = degradado(new Color('#c9d0d7'), new Color('#fbfcfd'), 3);
    expect([...d.slice(0, 4), ...d.slice(8)]).toEqual([201, 208, 215, 255, 251, 252, 253, 255]);
  });
});

describe('la sección «Aspecto»', () => {
  const s = seccionAspecto(def, () => {});
  it('sin nada elegido no sale; con lo mismo dice cuál, y mezclado, «Varios»', () => {
    const grafo = CARRO_EJEMPLO;
    expect(s.estado({ grafo, elegidas: [] })).toEqual({ tipo: 'no-va' });
    const bloques = grafo.piezas.filter((p) => p.tipo === 'bloque').map((p) => p.uid);
    expect(s.estado({ grafo, elegidas: bloques })).toEqual({ tipo: 'lista', resumen: 'Plástico' });
    expect(aspectoDe(grafo, def, [...bloques, uidDe('rueda')])).toEqual({ acabado: 'varios', color: 'varios' });
    expect(s.estado({ grafo, elegidas: [...bloques, uidDe('rueda')] })).toEqual({ tipo: 'lista', resumen: 'Varios' });
  });
});
