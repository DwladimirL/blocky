// F12 (BL-T12-MODO, `ObjetosMundo.md`, `AvisosInteraccion.md`): el dibujo de los objetos sueltos y del empujador, y los textos de sus avisos.
import { Group } from 'three';
import { describe, expect, it } from 'vitest';
import { elementoDeFicha } from '../../../../src/escenarios/editor-escenario';
import { avisoDeEvento, avisoDeObjeto, avisoFpsSueltos, DibujoObjetosMundo, formaDibujo, nombreConNumero, textoPlacaObjeto, TOKENS_OBJETOS } from '../../../../src/render/objetos-mundo';
import { readFileSync } from 'node:fs';
import { eventoApareciaDentro, eventoFpsSueltos } from '../../../../src/fisica/objetos';

const caja = elementoDeFicha('caja', 'c1', [0, 0, 0]);
const caja2 = elementoDeFicha('caja', 'c2', [2, 0, 0]);
const pelota = elementoDeFicha('pelota', 'p1', [4, 0, 0]);
const emp = elementoDeFicha('empujador', 'm1', [0, 0, 4]);
const cinta = elementoDeFicha('cinta', 'k1', [-4, 0, 0]);
const todos = [caja, caja2, pelota, emp, cinta];

describe('cómo se distinguen', () => {
  it('suelto con flejes y sombra; empujador con rayas; cinta con chevrones', () => {
    expect(formaDibujo(caja)).toMatchObject({ malla: 'caja', marca: 'flejes', sombra: true });
    expect(formaDibujo(pelota).malla).toBe('esfera');
    expect(formaDibujo(emp)).toMatchObject({ marca: 'rayas', sombra: false });
    expect(formaDibujo(cinta).marca).toBe('chevrones');
  });
  it('el token --objeto-suelto está en tokens.css con el valor del dibujo', () => {
    const css = readFileSync('src/estilo/tokens.css', 'utf8');
    expect(css).toContain(`${TOKENS_OBJETOS.suelto[0]}: ${TOKENS_OBJETOS.suelto[1]};`);
  });
});

describe('el dibujo', () => {
  it('un grupo por objeto; quitar uno lo saca; las poses mueven y esconden lo que cayó fuera', () => {
    const escena = new Group();
    const d = new DibujoObjetosMundo(escena);
    d.dibujar(todos, 'c1');
    expect(d.cuantos).toBe(5);
    const nombres = d.raiz.children.map((x) => x.name);
    expect(nombres.filter((n) => n === 'bl-suelto')).toHaveLength(3);
    expect(nombres).toContain('bl-cinematico');
    expect(nombres).toContain('bl-recorrido');
    expect(nombres.filter((n) => n === 'bl-sombra')).toHaveLength(3);
    d.dibujar([caja, emp, cinta]);
    expect(d.cuantos).toBe(3);
    d.ponerPoses([{ id: 'm1', tipo: 'cinematico', posicion: [0, 0.5, 6], cuaternion: { x: 0, y: 0, z: 0, w: 1 }, velocidadMs: [0, 0, 0.5], rapidezMs: 0.5 }]);
    const g = d.raiz.children.find((x) => x.userData.idElemento === 'm1')!;
    expect(g.position.z).toBe(6);
    expect(d.raiz.children.find((x) => x.userData.idElemento === 'c1')!.visible).toBe(false);
    expect(d.raiz.children.find((x) => x.userData.idElemento === 'k1')!.visible).toBe(true);
    expect(d.caja().isEmpty()).toBe(false);
    d.quitarTodo();
    expect(d.cuantos).toBe(0);
  });
  it('el fantasma aparece y se va', () => {
    const d = new DibujoObjetosMundo(new Group());
    d.mostrarFantasma(caja);
    expect(d.raiz.children.some((x) => x.name === 'bl-fantasma-objeto')).toBe(true);
    d.mostrarFantasma(null);
    expect(d.raiz.children.some((x) => x.name === 'bl-fantasma-objeto')).toBe(false);
  });
});

describe('textos', () => {
  it('nombre con número y placa del objeto tocado (O2, O3)', () => {
    expect(nombreConNumero('c2', todos)).toBe('La caja 2');
    expect(textoPlacaObjeto(caja, 1.2)).toBe('Caja suelta · 20 kg · 1,2 m/s ▸ · fricción 0,40');
    expect(textoPlacaObjeto(caja)).toContain('— m/s');
    expect(textoPlacaObjeto(emp)).toBe('Empujador · 0,5 m/s ▸ · va y vuelve, A → B 4,0 m');
  });
  it('avisos de la física a banda: cayó fuera (A5) y aparecía dentro (A7) con su cifra', () => {
    const a5 = avisoDeObjeto({ id: 'c2', motivo: 'cayo-fuera', texto: 'c2: cayó fuera del mundo; vuelve al reiniciar la prueba' }, todos);
    expect(a5).toMatchObject({ tipo: 'cayo-fuera', titulo: 'La caja 2 cayó fuera del mundo.', cifra: 'Se quitó de esta prueba y vuelve al reiniciar.' });
    const a7 = avisoDeObjeto({ id: 'c1', motivo: 'subido', texto: 'c1: aparecía dentro de otro; subió 0,4 m' }, todos);
    expect(a7).toMatchObject({ tipo: 'aparecia-dentro', cifra: 'Se subió 0,4 m hasta quedar libre.' });
    expect(avisoDeObjeto({ id: 'c1', motivo: 'no-aparece', texto: '' }, todos).tipo).toBe('aparecia-dentro');
    expect(avisoDeObjeto({ id: 'x', motivo: 'mal-armado', texto: 'x: no aparece (masa no positiva)' }, todos).cifra).toContain('masa no positiva');
  });
  it('los eventos de la física (BL-T12-AVISOS) pasan a la banda tal cual', () => {
    const a = avisoDeEvento(eventoApareciaDentro('c1', 'caja', 1, 0.4));
    expect(a).toMatchObject({ tipo: 'aparecia-dentro', id: 'c1', cifra: 'Se subió 0,4 m hasta quedar libre.' });
    expect(avisoDeEvento(eventoFpsSueltos(42, 40)).clave).toBe('fps-sueltos:');
  });
  it('fluidez baja (A4) solo bajo la meta y con sueltos de sobra', () => {
    expect(avisoFpsSueltos(42, 40)!.titulo).toBe('Fluidez baja: 42 FPS con 40 objetos sueltos.');
    expect(avisoFpsSueltos(60, 40)).toBeNull();
    expect(avisoFpsSueltos(30, 2)).toBeNull();
  });
});
