// F16 · BL-T16-DIBUJAR: el contorno sin hondo no toca la pieza; los dibujos van con el espejo, copiar, los grupos, «Mis piezas» y los planos; esculpir encima los
// funde y Deshacer los devuelve (D-143).
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/contratos/comunes';
import type { MallaPieza } from '../../../src/contratos/malla';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { cargarCatalogo } from '../../../src/catalogo';
import { motivoRasgosDescartados } from '../../../src/contratos/vehiculo';
import { copiarGrupo, copiarPieza, pegarGrupo } from '../../../src/editor/copiar';
import { dibujosDe, sinDibujosFundidos } from '../../../src/editor/dibujo/cambio';
import { enVehiculoM } from '../../../src/editor/dibujo/marco';
import { aplicarEspejo, duplicarVolteado } from '../../../src/editor/simetria';
import { guardarComoPieza } from '../../../src/ensambles/guardar';
import { crearEnlace, leerEnlace, planoDelFragmento } from '../../../src/planos/enlace';
import { aTexto, leerGrafo } from '../../../src/vehiculo/serializacion';
import { rasgosVigentes } from '../../../src/catalogo/malla/rasgos';
import { def, grafoDe, montar, pieza } from './ayuda';

const FRENTE: Vec3 = [0, 0, 1];
const existe = (t: string) => cargarCatalogo().obtener(t) !== undefined;

function conHoyo(g = grafoDe(pieza('a')), camara?: Vec3) {
  const t = montar(g, camara);
  t.abrir('a');
  const c = t.cara('a', FRENTE);
  t.arrastrar(c.px([50, 25]), c.px([125, 25]));
  return { t, c };
}

describe('solo el contorno', () => {
  it('no cambia el grafo, ni el historial, ni lo que se guarda', () => {
    const g = grafoDe(pieza('a'));
    const antes = aTexto(g);
    const { t } = conHoyo(g);
    expect(t.d.estado()!.etapa).toBe('contorno');
    expect(aTexto(t.modelo.grafo)).toBe(antes);
    expect(t.pasos()).toBe(0);
    expect(t.d.hayContornoParaDeshacer).toBe(true);
  });
  it('se queda en su cara al cerrar, un toque lo retoma, y Deshacer o borrar lo quitan', () => {
    const { t, c } = conHoyo();
    t.d.terminar();
    t.sel.elegir({ tipo: 'nada' });
    expect(t.d.escenaDibujo().contornos[0]?.contornos).toHaveLength(1);
    t.tocar(c.px([50, 25]));
    expect(t.d.abierta).toBe(true);
    expect(t.d.estado()!.nombre).toBe('Círculo 1');
    expect(t.d.deshacerContorno()).toBe(true);
    expect(t.d.escenaDibujo().contornos).toHaveLength(0);
    expect(t.d.deshacerContorno()).toBe(false);
  });
  it('deshacer su primer hondo lo deja otra vez como contorno', () => {
    const { t } = conHoyo();
    t.d.ponerHondo(30);
    t.modelo.deshacer();
    expect(t.p('a').malla).toBeUndefined();
    expect(t.d.escenaDibujo().contornos.flatMap((x) => x.contornos).length + (t.d.estado()?.dibujo ? 1 : 0)).toBe(1);
    t.modelo.rehacer();
    expect(dibujosDe(t.p('a'))).toHaveLength(1);
    expect(t.d.escenaDibujo().contornos).toHaveLength(0);
  });
});

describe('volver a cambiar', () => {
  it('cada cambio es un paso con su nombre, y deshacerlos todos devuelve la pieza', () => {
    const { t } = conHoyo();
    const antes = JSON.stringify(t.p('a'));
    t.d.ponerHondo(50);
    t.d.campo('ancho', 100);
    t.d.campo('giro', 30);
    t.d.levantar();
    t.d.borrar();
    expect(dibujosDe(t.p('a'))).toHaveLength(0);
    expect(t.modelo.historial.siguienteDeshacer).toBe('Borrar Círculo 1');
    for (let i = 0; i < 5; i++) t.modelo.deshacer();
    expect(JSON.stringify(t.p('a'))).toBe(antes);
    expect(t.pasos()).toBe(0);
  });
  it('tocar un dibujo hecho lo elige con sus asas', () => {
    const { t, c } = conHoyo();
    t.d.ponerHondo(40);
    t.d.terminar();
    t.tocar(c.px([50, 25], -40));
    expect(t.d.estado()).toMatchObject({ nombre: 'Círculo 1', asas: ['mover', 'hondo', 'ancho', 'giro'] });
  });
});

describe('con lo demás del taller', () => {
  it('espejo: la gemela lleva el mismo dibujo, vigente', () => {
    const { t } = conHoyo(grafoDe(pieza('a', 'bloque', [1, 0.25, 0], { gemela: 'b' }), pieza('b', 'bloque', [-1, 0.25, 0], { gemela: 'a', espejada: true })), [2, 1, 1.6]);
    t.modelo.ponerFiltro((antes, despues) => {
      const r = aplicarEspejo(antes as GrafoVehiculo, despues as GrafoVehiculo, def);
      return r.ok ? { ok: true, grafo: r.grafo } : { ok: false, motivo: r.motivo ?? '' };
    });
    t.d.ponerHondo(50);
    expect(dibujosDe(t.p('b'))).toEqual(dibujosDe(t.p('a')));
    expect(rasgosVigentes(t.p('b'))).not.toBeNull();
    expect(t.d.estado()!.conGemela).toBe(true);
    t.modelo.deshacer();
    expect(dibujosDe(t.p('b'))).toHaveLength(0);
  });
  it('duplicar volteado, copiar y pegar', () => {
    const { t } = conHoyo(grafoDe(pieza('a', 'bloque', [1, 0.25, 0])), [2, 1, 1.6]);
    t.d.ponerHondo(50);
    const v = duplicarVolteado(t.modelo.grafo, def, ['a']);
    expect(v.grafo.piezas.map((p) => dibujosDe(p).length)).toEqual([1, 1]);
    const uno = copiarPieza(t.modelo.grafo, def, 'a');
    expect(uno.ok && dibujosDe(uno.copia.extras as never)).toHaveLength(1);
    const grupo = copiarGrupo(t.modelo.grafo, def, ['a']);
    if (!grupo.ok) throw new Error(grupo.motivo);
    const r = pegarGrupo(t.modelo.grafo, def, grupo.copia, { punto: [-2, 0, 0], normal: [0, 1, 0] } as never);
    expect(r.grafo?.piezas.every((p) => rasgosVigentes(p) !== null)).toBe(true);
  });
  it('«Mis piezas» guarda los dibujos', () => {
    const { t } = conHoyo();
    t.d.ponerHondo(50);
    const r = guardarComoPieza(t.modelo.grafo, def, ['a'], 'Tapa');
    if (!r.ok) throw new Error('no guardó');
    expect(dibujosDe(r.ensamble.contenido.grafo.piezas[0])).toHaveLength(1);
  });
  it('un plano y un enlace los traen de vuelta iguales; una receta rota se avisa', async () => {
    const { t } = conHoyo();
    t.d.ponerHondo(50);
    const l = leerGrafo(aTexto(t.modelo.grafo), existe);
    if (!l.ok) throw new Error(l.motivo);
    expect(l.grafo).toEqual(t.modelo.grafo);
    const e = await crearEnlace(t.modelo.grafo, 'https://ejemplo.test/', existe);
    if (!e.ok) throw new Error(e.motivo);
    const de = await leerEnlace(planoDelFragmento(new URL(e.enlace).hash)!, existe);
    expect(de.ok && de.lectura.grafo).toEqual(t.modelo.grafo);
    const roto = JSON.parse(aTexto(t.modelo.grafo));
    roto.grafo.piezas[0].rasgos.lista[0].hondoMm = 'mucho';
    const r = leerGrafo(roto, existe);
    if (!r.ok) throw new Error(r.motivo);
    expect(motivoRasgosDescartados(r)).not.toBe('');
    expect(r.grafo.piezas[0]!.malla).toBeDefined();
  });
  it('esculpir encima los funde con aviso, y Deshacer los devuelve', () => {
    const { t } = conHoyo();
    t.d.ponerHondo(50);
    let aviso = '';
    t.d.alFundir = (x) => (aviso = x);
    const g = t.modelo.grafo;
    const m = g.piezas[0]!.malla as MallaPieza;
    const [v] = m.vertices;
    g.piezas[0]!.malla = { ...m, vertices: [{ ...v!, p: [v!.p[0] - 40, v!.p[1], v!.p[2]] }, ...m.vertices.slice(1)] };
    const s = sinDibujosFundidos(g);
    expect(s.piezas[0]!.rasgos).toBeUndefined();
    t.modelo.aplicarConNombre(s, 'Empujar');
    expect(aviso).toContain('Tu dibujo se unió a la forma');
    expect(dibujosDe(t.p('a'))).toHaveLength(0);
    t.modelo.deshacer();
    expect(dibujosDe(t.p('a'))).toHaveLength(1);
  });
  it('con destino «Pieza nueva» sale otra pieza unida a la cara', () => {
    const { t } = conHoyo();
    t.d.ponerDestino('nueva');
    t.d.ponerHondo(80);
    const g = t.modelo.grafo;
    expect(g.piezas).toHaveLength(2);
    expect(g.uniones).toHaveLength(1);
    expect(g.piezas[0]!.malla).toBeUndefined();
    // Apoyada en la cara y con ese alto, donde se dibujó.
    const vs = g.piezas[1]!.malla!.vertices.map((v) => enVehiculoM(g.piezas[1]!, v.p));
    expect(Math.min(...vs.map((v) => v[2]))).toBeCloseTo(0.25, 2);
    expect(Math.max(...vs.map((v) => v[2]))).toBeCloseTo(0.33, 2);
    const caja = [0, 1].map((k) => (Math.min(...vs.map((v) => v[k]!)) + Math.max(...vs.map((v) => v[k]!))) / 2);
    const c = t.escena.aPantalla([caja[0]!, caja[1]!, 0.25]);
    const e = t.px('a', [50, 25, 250]);
    expect(Math.hypot(c.x - e.x, c.y - e.y)).toBeLessThan(3);
    expect(t.modelo.historial.siguienteDeshacer).toBe('Dibujar pieza nueva 80 mm');
    t.modelo.deshacer();
    expect(t.modelo.vista.piezas).toHaveLength(1);
  });
});
