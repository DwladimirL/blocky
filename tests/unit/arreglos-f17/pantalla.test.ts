// BL-T17-ARREGLOS, H3, H4, H5, H8, H11 y H14: el carro que no anda dice por qué, la placa no tapa «Colocar», la marca de unión rota no tapa el motor y los avisos no mienten.
import { readFileSync } from 'node:fs';
import { Vector3, type PerspectiveCamera, type Sprite } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import type { VistaMano } from '../../../src/editor/conectores/taller-mano';
import { calcularFaltaFuerza, datosCuesta, DetectorFaltaFuerza, type LecturaFaltaFuerza } from '../../../src/diagnostico/falta-fuerza';
import { diagnosticarTaller } from '../../../src/diagnostico/diagnostico';
import { Escena } from '../../../src/render/escena';
import { calcularHoja, MOTIVO_POTENCIA_ARMADO } from '../../../src/stats/calculo';
import { textoPlaca } from '../../../src/ui/mano-encaje';
import { lugarDePlaca } from '../../../src/ui/primeros-pasos';
import { textoDanoQueQueda } from '../../../src/ui/resumen-dano';
import { carroChico, carroConCamino, chicoEnLinea, def, lienzoFalso } from '../giro-armado/ayudas';
import { enMesa, verGuia } from './ayudas';

vi.mock('three', async (original) => {
  const { RendererFalso } = await import('../giro-armado/renderer-falso');
  return { ...(await original<typeof import('three')>()), WebGLRenderer: RendererFalso };
});

describe('H3: «Falta fuerza» con el motor por cable', () => {
  const datos = (g: GrafoVehiculo) => datosCuesta(g, def, calcularHoja(g, def));
  const aFondo = (ahoraMs: number, mas: Partial<LecturaFaltaFuerza> = {}): LecturaFaltaFuerza => ({ acelerador: 1, inclinacionGrados: 0, velocidadKmh: 1, velocidadVerticalMs: 0, ahoraMs, ...mas });
  const g = carroChico();

  it('la hoja lo dice con las dos cifras, qué hacer y el motor señalado', () => {
    const d = diagnosticarTaller(g, def, calcularHoja(g, def));
    expect(d.causantes[0]!.motivo).toMatch(/^.*Falta fuerza: necesitas \d+ N·m, tienes \d+ N·m en las ruedas\. .*más cilindros o más diámetro.*ejes y una caja/);
    expect(d.marcadas.some((m) => m.uid === 'am1')).toBe(true);
  });
  it('al probar en llano, a 1 km/h y a fondo más de 1 s, sale con sus cifras; al soltar, se va', () => {
    const detector = new DetectorFaltaFuerza(datos(g));
    expect(detector.leer(aFondo(0))).toBeNull();
    const a = detector.leer(aFondo(1500))!;
    expect(a.deficit!.pedido).toBeGreaterThan(a.deficit!.disponible);
    expect(a.deficit!.disponible).toBeCloseTo(calcularHoja(g, def).parRueda.valor!, 6);
    expect(detector.leer(aFondo(1600, { acelerador: 0 }))).toBeNull();
  });
  it('andando no sale, y con motor de sobra tampoco', () => {
    const detector = new DetectorFaltaFuerza(datos(g));
    detector.leer(aFondo(0));
    expect(detector.leer(aFondo(1500, { velocidadKmh: 5 }))).toBeNull();
    expect(calcularFaltaFuerza(datos(carroChico(chicoEnLinea(4, 180))), 0).tipo).toBe('alcanza');
  });
  it('con ejes en llano, como antes: nada', () => {
    const d = datos(carroConCamino());
    expect(d.porCable).toBeUndefined();
    const detector = new DetectorFaltaFuerza(d);
    detector.leer(aFondo(0));
    expect(detector.leer(aFondo(1500))).toBeNull();
  });
});

describe('H4: la placa de los primeros pasos', () => {
  const placa: [number, number] = [320, 190];
  const caja = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });
  const toca = (a: ReturnType<typeof caja>, b: ReturnType<typeof caja>) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  it.each([[1024, 1366], [834, 1194], [1366, 1024], [1280, 800], [430, 932]])('en %i × %i no pisa la barra de la mano, esté donde esté el botón de la paleta', (w, h) => {
    const ancho = Math.min(720, w - 16);
    const mano = caja((w - ancho) / 2, h - 96 - 130, ancho, 120);
    for (let x = 8; x < w - 88; x += 40) {
      const control = caja(x, h - 90, 80, 80);
      const [left, top] = lugarDePlaca({ ventana: [w, h], placa, control, bajoBarra: 56, mano, tapables: [mano] });
      expect(toca(caja(left, top, ...placa), mano), `botón en ${x}`).toBe(false);
      expect(toca(caja(left, top, ...placa), control)).toBe(false);
    }
  });
});

describe('H5: la marca de unión rota', () => {
  /** El lado del disco en el mundo, visto desde `lejosM`. */
  const lado = (g: GrafoVehiculo, union: string, lejosM: number): number => {
    const e = new Escena(lienzoFalso());
    // En Node no hay lienzo donde pintar la ✕.
    (e as unknown as { texturaUnionRota: () => null }).texturaUnionRota = () => null;
    e.construirTaller({ ...g, uniones: g.uniones.map((u) => (u.uid === union ? { ...u, rota: true } : u)) }, def);
    let s: Sprite | null = null;
    e.scene.traverse((o) => o.name === 'bl-union-rota' && (s = o as Sprite));
    const disco = s! as Sprite;
    disco.updateWorldMatrix(true, false);
    const camara = e.camaraActual as PerspectiveCamera;
    camara.position.setFromMatrixPosition(disco.matrixWorld).add(new Vector3(0, 0, lejosM));
    disco.onBeforeRender(null as never, null as never, camara, null as never, null as never, null as never);
    return new Vector3().setFromMatrixScale(disco.matrixWorld).x;
  };
  it('en un motor de un palmo es más chica que el pistón', () => {
    for (const u of ['u3', 'u4']) expect(lado(enMesa(), u, 0.6), u).toBeLessThan(0.05);
  });
  it('entre dos bloques de 0,5 m mide lo de siempre', () => {
    const g = carroChico();
    const tipo = (uid: string) => g.piezas.find((p) => p.uid === uid)!.tipo;
    const u = g.uniones.find((x) => tipo(x.a.pieza) === 'bloque' && tipo(x.b.pieza) === 'bloque')!;
    expect(lado(g, u.uid, 6)).toBeCloseTo(0.22, 3);
  });
});

describe('H8: la placa del daño', () => {
  const texto = 'Daño de la prueba · 2 uniones rotas';
  it('baja su cuenta al juntar una, se va con la última y vuelve al deshacer', () => {
    expect(textoDanoQueQueda({ rotas: 1, abolladas: 0 }, 2, texto)).toBe('Daño de la prueba · 1 unión rota');
    expect(textoDanoQueQueda({ rotas: 0, abolladas: 0 }, 2, texto)).toBeNull();
    expect(textoDanoQueQueda({ rotas: 2, abolladas: 0 }, 2, texto)).toBe(texto);
  });
});

it('H11: el campo del nombre mide lo que un dedo', () => expect(readFileSync(new URL('../../../src/ui/mesa.css', import.meta.url), 'utf8')).toMatch(/\.bl-mesa-nombre input \{[^}]*min-height: var\(--touch-min\)/));

describe('H14: textos', () => {
  const mano = (nombre: string, tipo: string, noEncaja: unknown = null) => ({ tipo, nombre, encaje: { estado: noEncaja ? 'conector' : 'lejos', candidatos: [], elegido: null, union: null, noEncaja }, chica: true, valida: false, suelto: false, luces: [] }) as unknown as VistaMano;
  const op = { enVivo: true, hayPiezas: true, forma: 'recibe', nombreDe: () => '' } as const;
  it('la biela sin cigüeñal, y cualquiera sin bloque, dice qué va antes', () => {
    expect(textoPlaca(mano('Biela', 'motor-biela'), { ...op, antes: 'el Cigüeñal' }).texto).toBe('Biela · primero va el Cigüeñal: tócalo en la lista');
    expect(textoPlaca(mano('Biela', 'motor-biela', { encaja: false, codigo: 'dos-agujeros', motivo: '' }), { ...op, antes: 'el Bloque' }).texto).toContain('primero va el Bloque');
    expect(textoPlaca(mano('Biela', 'motor-biela'), op).texto).toContain('Eje chico');
  });
  it('una pieza puesta y sin unir no «falta»', () => {
    const g = enMesa();
    const { vista } = verGuia({ grafo: { ...g, uniones: g.uniones.filter((u) => !['u2', 'u4', 'u5'].includes(u.uid)) } });
    expect(vista.lista.find((c) => c.nombre === 'Pistón')!.estado).toBe('suelta');
  });
  it('la «Potencia» eléctrica manda a la del motor armado', () => {
    expect(calcularHoja(carroChico(), def).potencia).toMatchObject({ valor: null, motivo: MOTIVO_POTENCIA_ARMADO });
    expect(MOTIVO_POTENCIA_ARMADO).toContain('Potencia del motor');
  });
});
