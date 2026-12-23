// BL-T17-GUIA (D-149, D-151): cambiar una medida de una pieza puesta no rompe sus uniones, las que comparten medida cambian juntas y, si algo dejaría de encajar, no cambia nada.
import { beforeAll, expect, it } from 'vitest';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import { fijarCerrarLazo } from '../../../src/editor/conectores/candidatas';
import { cerrarLazoDeMotor } from '../../../src/editor/motor-chico/cerrar-lazo';
import { cambiarMedida, textoArrastra } from '../../../src/editor/motor-chico/medidas';
import { conectorEn, diagnosticarMotor, tramoDe } from '../../../src/vehiculo/guia-motor';
import { ModeloVehiculo } from '../../../src/vehiculo/modelo';
import { leerGrafo, serializarGrafo } from '../../../src/vehiculo/serializacion';
import { conMotorMontado, conMotorSuelto, ORDEN } from '../mesa/ayudas';
import { armar, conTanque, conVolante, def, motorAMano, sin, UIDS } from '../motor-chico/ayudas';

beforeAll(() => fijarCerrarLazo(cerrarLazoDeMotor));

const de = (g: GrafoVehiculo, uid: string) => g.piezas.find((p) => p.uid === uid)!;
const donde = (g: GrafoVehiculo, p: PiezaColocada, c: string) => conectorEn(def(p.tipo), de(g, p.uid), c)!.posicion;
/** Las cuatro uniones que se mueven, con sus dos conectores en el mismo sitio. */
function lazoCerrado(g: GrafoVehiculo, bloque: string) {
  const t = tramoDe(g, def, bloque)!;
  expect(donde(g, t.bloque, 'apoyo').distanceTo(donde(g, t.ciguenal!, 'munon'))).toBeLessThan(1e-3);
  expect(donde(g, t.ciguenal!, 'munequilla').distanceTo(donde(g, t.biela!, 'pie'))).toBeLessThan(1e-3);
  expect(donde(g, t.biela!, 'cabeza').distanceTo(donde(g, t.piston!, 'bulon'))).toBeLessThan(1e-3);
  expect(donde(g, t.bloque, 'tapa').distanceTo(donde(g, t.culata!, 'base'))).toBeLessThan(1e-3);
  for (const [u, p, c] of [[t.apoyo, t.bloque, 'apoyo'], [t.munequilla, t.biela, 'pie'], [t.bulon, t.biela, 'cabeza'], [t.cilindro, t.bloque, 'cilindro']] as const)
    expect(donde(g, p!, c).distanceTo({ x: u!.ancla![0], y: u!.ancla![1], z: u!.ancla![2] } as never)).toBeLessThan(1e-3);
}
const bien = (g: GrafoVehiculo, uid: string, medida: string, valor: number): GrafoVehiculo => {
  const r = cambiarMedida(g, def, uid, medida, valor);
  if (!r.ok) throw new Error(r.motivo);
  expect(r.grafo.uniones.map((u: Union) => u.uid)).toEqual(g.uniones.map((u) => u.uid));
  return r.grafo;
};
const armado = () => conTanque(armar(ORDEN).grafo);
const uidDe = (g: GrafoVehiculo, papel: string) => g.piezas.find((p) => p.tipo === `motor-${papel}`)!.uid;

it('cada medida del motor cambia, sigue unido y sigue dando la vuelta con las que sirven', () => {
  const g = armado();
  const casos: [string, string, number][] = [['biela', 'largo', 95], ['bloque', 'alto', 170], ['ciguenal', 'carrera', 45], ['ciguenal', 'angulo', 90], ['bloque', 'diametro', 60], ['culata', 'tramo', 125], ['piston', 'diametro', 40]];
  for (const [papel, medida, valor] of casos) {
    const n = bien(g, uidDe(g, papel), medida, valor);
    expect(de(n, uidDe(g, papel)).medidas?.[medida], `${papel} ${medida}`).toBe(valor);
    lazoCerrado(n, uidDe(g, 'bloque'));
    expect(diagnosticarMotor(n, def)!.faltas.map((f) => f.codigo), `${papel} ${medida}`).toEqual([]);
    // Se guarda y se vuelve a abrir igual.
    expect(leerGrafo(serializarGrafo(n), (t) => !!def(t))).toMatchObject({ ok: true });
    // El chasis donde está montado no se movió.
    expect(de(n, 'b1')).toEqual(de(g, 'b1'));
  }
});

it('también con el motor escrito a mano, sin conectores anotados en sus uniones, y con volante', () => {
  const g = conVolante(motorAMano());
  const n = bien(bien(g, UIDS.biela, 'largo', 105), UIDS.bloque, 'tramo', 125);
  lazoCerrado(n, UIDS.bloque);
  // El volante sigue en la punta del cigüeñal.
  expect(donde(n, de(n, UIDS.ciguenal), 'punta-2').distanceTo(donde(n, de(n, UIDS.volante), 'cubo'))).toBeLessThan(1e-3);
  expect(diagnosticarMotor(n, def)!.listo).toBe(true);
});

it('el diámetro lo comparten bloque, pistón y culata: cambian juntos y se dice antes', () => {
  const g = armado();
  const r = cambiarMedida(g, def, uidDe(g, 'bloque'), 'diametro', 55);
  if (!r.ok) throw new Error(r.motivo);
  expect(textoArrastra(g, r)).toBe('El pistón y la culata también pasan a 55 mm. Es un solo Deshacer.');
  for (const papel of ['bloque', 'piston', 'culata']) expect(de(r.grafo, uidDe(g, papel)).medidas).toEqual({ diametro: 55 });
  // Al volver a la de fábrica, el plano queda como si nunca se hubiera tocado.
  const atras = cambiarMedida(r.grafo, def, uidDe(g, 'piston'), 'diametro', 50);
  expect(atras.ok && atras.grafo.piezas).toEqual(g.piezas);
  expect(textoArrastra(g, cambiarMedida(g, def, uidDe(g, 'biela'), 'largo', 95))).toBeNull();
});

it('todo entra en un solo Deshacer', () => {
  const m = new ModeloVehiculo(armado());
  const antes = structuredClone(m.grafo);
  const r = cambiarMedida(m.grafo, def, uidDe(antes, 'bloque'), 'alto', 200);
  if (!r.ok) throw new Error(r.motivo);
  expect(m.aplicarConNombre(r.grafo, r.nombre)).toBe(true);
  expect(r.nombre).toBe('Alto 200 mm');
  m.deshacer();
  expect(m.grafo).toEqual(antes);
});

it('un motor suelto crece desde su base, no se hunde', () => {
  const g = conMotorSuelto();
  const base = (x: GrafoVehiculo) => de(x, uidDe(g, 'bloque')).posicion[1] - (((de(x, uidDe(g, 'bloque')).medidas?.alto ?? 150) + 80) / 2000);
  expect(base(bien(g, uidDe(g, 'bloque'), 'alto', 250))).toBeCloseTo(base(g), 4);
  const montado = conMotorMontado();
  expect(de(bien(montado, uidDe(montado, 'bloque'), 'alto', 250), 'b1')).toEqual(de(montado, 'b1'));
});

it('pasa de los límites sin romper nada: se queda en el último y lo dice', () => {
  const g = armado();
  const r = cambiarMedida(g, def, uidDe(g, 'biela'), 'largo', 900);
  expect(r.ok && [r.valor, r.recortada]).toEqual([260, true]);
  expect(cambiarMedida(g, def, uidDe(g, 'biela'), 'nada', 3).ok).toBe(false);
});

it('si algo dejaría de encajar, no cambia y dice con quién', () => {
  const g = armado();
  const viga: PiezaColocada = { uid: 'v1', tipo: 'viga-chica', posicion: [0, 0.025, 0], rotacion: [0, 0, 0], enGrilla: false };
  const eje: PiezaColocada = { uid: 'e1', tipo: 'eje-chico', posicion: [-0.075, 0.025, 0], rotacion: [0, 90, 0], enGrilla: false };
  const conEje = { ...sin(g, ...g.piezas.map((p) => p.uid)), piezas: [viga, eje], uniones: [] as Union[], anclaBanco: undefined } as GrafoVehiculo;
  // El eje en el último agujero de la viga: más corta, lo pierde.
  const enAgujero = (i: number): GrafoVehiculo => ({ ...conEje, uniones: [{ uid: 'u1', tipo: 'fija', a: { pieza: 'v1', punto: 'z+' }, b: { pieza: 'e1', punto: 'x+' }, conector: { a: { id: `agujero-${i}`, clase: 'agujero' }, b: { id: 'eje', clase: 'eje' } } }] });
  const r = cambiarMedida(enAgujero(3), def, 'v1', 'largo', 100);
  expect(r).toMatchObject({ ok: false, motivo: 'así la Viga chica pierde el agujero donde va el Eje chico: quítala antes' });
  // En uno que queda, la viga se corre y el eje sigue donde está.
  const s = cambiarMedida(enAgujero(0), def, 'v1', 'largo', 100);
  expect(s.ok && de(s.grafo, 'e1').posicion).toEqual(eje.posicion);
  expect(s.ok && de(s.grafo, 'v1').posicion[0]).toBeCloseTo(-0.05, 4);
});
