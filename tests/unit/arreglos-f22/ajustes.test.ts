// BL-T22-AJUSTES (F22, criterio 2): lo que faltaba para armar el motor empezando por cualquier pieza. El barrido entero está en `barrido-*.test.ts`; aquí, un caso de cada ajuste.
import { describe, expect, it } from 'vitest';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { acomodar, comoEsta, nombreDeReferencia, quienSeMueve, tocables, unidaEnPalabras, unirAqui } from '../../../src/editor/relacionar';
import { unirDesdeLaGuia, vistaDeGuia } from '../../../src/editor/motor-chico/vista-guia';
import { diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { rayo } from '../relacionar/ayudas';
import { armarCaso, PAREJAS, POSTURAS, queTieneMal, TODOS_LOS_LADOS } from './barrido';
import { armar, def, eje, motorSuelto, type Paso } from './ayudas';

const alReves = ([a, ca, b, cb]: Paso): Paso => [b, cb, a, ca];
/** Tocar una cosa y la otra, como en la app: ella decide cuál se mueve. */
const pedir = (g: GrafoVehiculo, [a, ca, b, cb]: Paso) => {
  const q = quienSeMueve(g, def, eje(g, a, ca).ref, eje(g, b, cb).ref);
  if (!q.ok) throw new Error(q.motivo);
  return acomodar(g, def, { tipo: 'concentrica', a: q.a, b: q.b });
};
const tocando = (g: GrafoVehiculo, ...pasos: Paso[]): GrafoVehiculo =>
  pasos.reduce((x, p) => {
    const r = pedir(x, p);
    if (!r.ok) throw new Error(r.motivo);
    return r.grafo;
  }, g);
const { C, B, P, V } = PAREJAS as Record<'C' | 'B' | 'P' | 'V', Paso>;
const quitarle = (g: GrafoVehiculo, uid: Uid, corre: Vec3): GrafoVehiculo => ({ ...g, piezas: g.piezas.map((p) => (p.uid === uid ? { ...p, posicion: p.posicion.map((x, i) => x + corre[i]!) as Vec3 } : p)) });
const guia = (g: GrafoVehiculo) => vistaDeGuia(g, def, diagnosticarConCompletar(g, def, { cerca: 'm1' })!, { donde: 'mesa', hayVehiculo: false });

describe('A1 · empezando por dos piezas sueltas', () => {
  it('biela con cigüeñal, y después el cigüeñal al bloque: la biela va con él', () => {
    const g = tocando(motorSuelto(POSTURAS.giradas!), B, C, V, P);
    expect(queTieneMal(g)).toEqual([]);
  });
  it('pistón con biela, tocado de un lado o del otro, termina igual', () => {
    for (const v of [V, alReves(V)]) expect(queTieneMal(tocando(motorSuelto(POSTURAS.giradas!), v, C, B, P))).toEqual([]);
  });
  it('tocando el bloque primero en cada pareja, o en ninguna', () => {
    for (const lados of TODOS_LOS_LADOS) expect(armarCaso('BCVP', 'revueltas', lados)).toMatchObject({ resultado: 'bien' });
  });
  it('con la biela unida e inclinada, y sin la relación que la sujeta, no se puede: dice cuál suelta y no mueve nada', () => {
    let g = tocando(motorSuelto(POSTURAS.revueltas!), C, B);
    const u = unirAqui(g, def, 'm2');
    if (!u.ok) throw new Error(u.motivo);
    g = tocando({ ...u.grafo, relaciones: [] }, P);
    const antes = structuredClone(g);
    const r = pedir(g, V);
    expect(r).toMatchObject({ ok: false, motivo: expect.stringMatching(/Biela ya está unida.*Suelta esa pieza y prueba otra vez\.$/) });
    expect(g).toEqual(antes);
  });
});

describe('A2 · la pareja propia sale antes', () => {
  const nombres = (g: GrafoVehiculo, con: [Uid, string], uid: Uid, conector: string, corre: number) => {
    const m = eje(g, uid, conector).punto;
    // Desde arriba y al frente, como mira la cámara en un iPad vertical, y con el imán del dedo.
    return tocables(g, def, rayo([m.x + 0.35, m.y + 0.52 + corre, m.z + 0.75], [m.x, m.y + corre, m.z]), { conRedondo: eje(g, ...con), imanM: 0.02 }).map((t) => nombreDeReferencia(g, def, t.ref, t.hueco));
  };
  const con = armar(motorSuelto(POSTURAS.giradas!), [C]);
  it('el agujero de la biela con el centro del cigüeñal: «Muñequilla», y «Eje» en «Lo de atrás»', () => {
    const n = nombres(con, ['m3', 'pie'], 'm2', 'munon', 0);
    expect(n[0]).toMatch(/^Muñequilla/);
    expect(n.some((x) => /^Eje · Cigüeñal/.test(x))).toBe(true);
  });
  it('el apoyo del bloque con el mismo centro: «Eje», y la muñequilla detrás', () => {
    const n = nombres(motorSuelto(POSTURAS.giradas!), ['m1', 'apoyo'], 'm2', 'munon', 0);
    expect(n[0]).toMatch(/^Eje · Cigüeñal/);
    expect(n.some((x) => /^Muñequilla/.test(x))).toBe(true);
  });
  it('el agujero de arriba de la biela con el pistón: «Bulón»', () => expect(nombres(motorSuelto(POSTURAS.giradas!), ['m3', 'cabeza'], 'm4', 'bulon', 0)[0]).toMatch(/^Bulón/));
});

describe('A3 · el texto dice la verdad', () => {
  const armado = tocando(motorSuelto(POSTURAS.rectas!), C, B, P, V);
  it('dos piezas sueltas que ya van juntas no están «Fija»', () => {
    const g = tocando(motorSuelto(POSTURAS.rectas!), B);
    expect(comoEsta(g, def, 'm3')).toEqual({ nivel: 'falta', texto: 'Va con Cigüeñal, pero todavía nada las sostiene' });
  });
  it('en su sitio y sin unir: ni «Armada» ni «Fija», que el motor da la vuelta', () => {
    for (const u of ['m2', 'm3', 'm4']) expect(comoEsta(armado, def, u).texto).not.toMatch(/Armada|Fija/);
  });
  it('con una relación que no se cumple, lo dice', () => {
    const g = quitarle(armado, 'm4', [0.3, 0, 0]);
    expect(comoEsta(g, def, 'm4')).toEqual({ nivel: 'falta', texto: 'Fuera de su sitio: no cumple «Mismo eje · Bloque de motor»' });
  });
  it('«Unir aquí» nombra la que quedó fuera y por qué, y la que sí se unió no dice «Armada»', () => {
    const u = unirAqui(quitarle(armado, 'm4', [0.3, 0, 0]), def, 'm2');
    if (!u.ok) throw new Error(u.motivo);
    const dicho = unidaEnPalabras(u.grafo, def, u.piezas, u.fuera);
    expect(dicho).toMatch(/Biela: unida, gira\./);
    expect(dicho).toMatch(/Pistón de motor: sin unir a Bloque de motor, no cumple «Mismo eje · Bloque de motor»\./);
    expect(dicho).toMatch(/Pistón de motor: sin unir a Biela, está corrida 300 mm a lo largo de su eje\./);
    expect(comoEsta(u.grafo, def, 'm3')).toEqual({ nivel: 'falta', texto: 'Unida, pero no con Pistón de motor' });
  });
  it('pedido desde el bloque, no dice que el bloque se desliza', () => {
    const u = unirAqui(armado, def, 'm1');
    if (!u.ok) throw new Error(u.motivo);
    expect(u.piezas.map((p) => p.uid).sort()).toEqual(['m2', 'm3', 'm4']);
  });
  it('todo unido, sí: «Armada»', () => {
    const u = unirAqui(armado, def, 'm4');
    if (!u.ok) throw new Error(u.motivo);
    expect(u.fuera).toEqual([]);
    for (const x of ['m2', 'm3', 'm4']) expect(comoEsta(u.grafo, def, x)).toEqual({ nivel: 'bien', texto: 'Armada: se mueve con lo que la sostiene' });
  });
});

describe('A4 · la guía no manda a romper lo que está bien', () => {
  it.each(Object.keys(POSTURAS))('motor bien puesto y sin unir (%s): «Unir aquí», y lo une sin mover nada', (postura) => {
    const g = tocando(motorSuelto(POSTURAS[postura]!), C, B, P, V);
    expect(guia(g)).toMatchObject({ principal: { id: 'unir-aqui', texto: 'Unir aquí' }, sobre: null });
    const u = unirDesdeLaGuia(g, def, diagnosticarMotor(g, def, { cerca: 'm1' })!.faltas[0]!)!;
    expect(u.grafo.piezas.map((p) => [p.uid, p.posicion, p.rotacion])).toEqual(g.piezas.map((p) => [p.uid, p.posicion, p.rotacion]));
    expect(u.grafo.uniones).toHaveLength(4);
    expect(guia(u.grafo).codigo).toBe('falta-culata');
  });
  it('dos piezas que se tocan por otro lado no están en su sitio', () => {
    expect(guia(tocando(motorSuelto(POSTURAS.rectas!), B)).principal?.texto).toBe('Juntarlos');
  });
  it('con la biela suelta e inclinada, une el cigüeñal y deja la biela para juntarla derecha', () => {
    const g = tocando(motorSuelto(POSTURAS.rectas!), C, B);
    const u = unirDesdeLaGuia(g, def, diagnosticarMotor(g, def, { cerca: 'm1' })!.faltas[0]!)!;
    expect(u.grafo.uniones).toHaveLength(1);
  });
  it('con la biela unida e inclinada, habla de ella y no ofrece quitar el pistón', () => {
    let g = tocando(motorSuelto(POSTURAS.revueltas!), C, B);
    const u = unirAqui(g, def, 'm2');
    if (!u.ok) throw new Error(u.motivo);
    const b = u.grafo.piezas.find((p) => p.uid === 'm1')!;
    g = tocando({ ...u.grafo, piezas: [...u.grafo.piezas, { uid: 'm5', tipo: 'motor-culata', posicion: [b.posicion[0], b.posicion[1] + 0.6, b.posicion[2]], rotacion: b.rotacion, enGrilla: false }] }, P);
    const v = guia(g);
    expect(v.texto).toMatch(/La Biela ya está unida y quedó inclinada.*enderézala, o suéltala/);
    expect(v).toMatchObject({ principal: { id: 'estorbo', texto: 'Elegir la Biela' }, sobre: 'm3' });
  });
});
