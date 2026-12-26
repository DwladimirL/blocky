// BL-T18-KIT (`KitEtapas.md`): lo que dice el panel en cada estado, y que un nombre que llega en un enlace nunca es HTML.
import { describe, expect, it } from 'vitest';
import { grafoVacio, type GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { completarEtapa, ponerPieza } from '../../../src/kits';
import { kitDeFabrica } from '../../../src/primeros-pasos/kits';
import { enPlural, htmlKit, textoPista, vistaDeKit, type OpcionesVista } from '../../../src/ui/kit';
import { abrir, bien, def } from './ayudas';

const motor = kitDeFabrica('kit-motor')!.crear();
const carro = kitDeFabrica('kit-carro')!.crear();
const ver = (ref: GrafoVehiculo, armado: GrafoVehiculo, op: Partial<OpcionesVista> = {}) =>
  vistaDeKit(abrir(ref).avance(armado), ref, armado, def, { faltaMesa: false, alListo: 'girar', sigueDeAntes: false, enMano: null, ...op });
const vacio = () => grafoVacio();
const etapa1 = (ref: GrafoVehiculo) => bien(completarEtapa(abrir(ref).enCurso(vacio(), null), def, 0)).grafo;

describe('el panel del kit', () => {
  it('al abrir dice qué sigue, cuántas van y qué falta', () => {
    const v = ver(motor, vacio());
    expect([v.nombre, v.hechas, v.total, v.etapa, v.etapas]).toEqual(['Motor de un cilindro', 0, 7, 1, 2]);
    expect(v.titulo).toBe('Sigue el bloque de motor');
    expect(v.principal).toEqual({ id: 'poner', texto: 'Poner el bloque de motor', tecla: 'Q' });
    expect(v.filas.map((f) => [f.nombre, f.nota])).toEqual([['Bloque de motor', 'falta'], ['Cigüeñal', 'falta'], ['Biela', 'falta'], ['Pistón de motor', 'falta']]);
    expect(v.completar).toBe(true);
  });

  it('las iguales van en una fila y se tocan en cualquier orden', () => {
    const v = ver(carro, vacio());
    expect(v.filas).toMatchObject([{ nombre: 'Bloque', cuantas: 6, nota: 'faltan 6' }]);
    expect(v.texto).toBe('Toca cualquiera de las 6 siluetas y se pone.');
  });

  it('la etapa siguiente avisa que la anterior quedó lista; terminado, ofrece verlo girar', () => {
    const g = etapa1(motor);
    expect(ver(motor, g).titulo).toBe('Etapa 1 lista. Sigue la culata');
    const fin = bien(completarEtapa(abrir(motor).enCurso(g, null), def, 1)).grafo;
    expect(ver(motor, fin)).toMatchObject({ tono: 'listo', hechas: 7, principal: { id: 'girar' }, filas: [] });
    expect(ver(motor, fin, { alListo: 'probar' }).principal!.id).toBe('probar');
  });

  it('una pieza fuera de lugar se dice en milímetros y su botón la lleva', () => {
    const g = etapa1(carro);
    const kit = abrir(carro);
    const conRueda = bien(ponerPieza(kit.enCurso(g, null), def, kit.avance(g).sigue!.pieza)).grafo;
    const mal: GrafoVehiculo = { ...conRueda, piezas: conRueda.piezas.map((p) => (p.tipo === 'rueda' ? { ...p, posicion: [p.posicion[0], p.posicion[1] + 0.3, p.posicion[2]] } : p)) };
    const v = ver(carro, mal);
    expect(v).toMatchObject({ tono: 'mal', no: 'fuera', principal: { id: 'arreglar' } });
    expect(v.texto).toContain('300 mm');
  });

  it('con la mesa por abrir, el botón la abre; al seguir, dice cuántas iban', () => {
    expect(ver(motor, vacio(), { faltaMesa: true })).toMatchObject({ mesa: 'ida', principal: { id: 'mesa' }, filas: [] });
    expect(ver(motor, etapa1(motor), { sigueDeAntes: true })).toMatchObject({ titulo: 'Sigues donde lo dejaste', texto: 'Van 4 de 7. Ahora toca la culata.' });
  });

  it('el nombre del kit y los de sus etapas salen como texto', () => {
    const ref: GrafoVehiculo = { ...motor, nombre: '<img src=x>', kit: { etapas: motor.kit!.etapas.map((e) => ({ ...e, nombre: `<b>${e.nombre}</b>` })) } };
    const html = htmlKit(ver(ref, vacio()));
    expect(html).not.toMatch(/<img|<b>Lo que gira/);
    expect(html).toContain('&lt;b&gt;Lo que gira');
  });

  it('la pista cuenta lo que falta, y con el teclado dice las teclas', () => {
    expect(textoPista(5, true, false)).toEqual({ texto: 'Faltan 5 en esta etapa · lo de puntos va después', teclas: false });
    expect(textoPista(1, false, true)?.teclas).toBe(true);
  });

  it('una etapa que se reabre ofrece seguir en la próxima sin terminar, y nada si no queda ninguna', () => {
    const armado = (menos: string[]) => ({ ...carro, piezas: carro.piezas.filter((p) => !menos.includes(p.uid)), uniones: carro.uniones.filter((u) => !menos.includes(u.a.pieza) && !menos.includes(u.b.pieza)) });
    expect(ver(carro, armado(['b5', 'r1'])).secundaria).toEqual({ id: 'dejar-asi', texto: 'Dejarlo así y seguir en la etapa 2' });
    const v = ver(carro, armado(['b5']));
    expect([v.atras, v.secundaria]).toEqual([true, null]);
  });

  it('enPlural', () => {
    expect(['rueda', 'bloque', 'motor eléctrico', 'pistón de motor', 'tanque de combustible'].map(enPlural)).toEqual(['ruedas', 'bloques', 'motores eléctricos', 'pistones de motor', 'tanques de combustible']);
  });
});
