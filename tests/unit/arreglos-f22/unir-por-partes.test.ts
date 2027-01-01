// BL-VR-53 (puerta de F22, B1): unir el cigüeñal desde la guía en cuanto se pone y lo demás al final. La unión que cierra el lazo se perdía, y todo decía «Armada».
import { describe, expect, it } from 'vitest';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { unirDesdeLaGuia, vistaDeGuia } from '../../../src/editor/motor-chico/vista-guia';
import { acomodar, comoEsta, quienSeMueve, sinUnirConLoSuyo, unirAqui } from '../../../src/editor/relacionar';
import { diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { diagnosticarMotor } from '../../../src/vehiculo/guia-motor';
import { KITS_DE_FABRICA } from '../../../src/primeros-pasos/kits';
import { ORDENES_24, PAREJAS, POSTURAS } from './barrido';
import { def, eje, motorSuelto } from './ayudas';

const parejas = (g: GrafoVehiculo) => g.uniones.map((u) => [u.a.pieza, u.b.pieza].sort().join('-')).sort();
const DEL_MOTOR = ['m1-m2', 'm1-m4', 'm2-m3', 'm3-m4'];
const unirDeLaGuia = (g: GrafoVehiculo) => {
  const f = diagnosticarMotor(g, def, { cerca: 'm1' })?.faltas[0];
  return f ? unirDesdeLaGuia(g, def, f) : null;
};

/** Pone las cuatro parejas en ese orden y une el cigüeñal al ponerlo. Un texto: el «No se puede» que salió. */
function porPartes(orden: string, postura: string): GrafoVehiculo | string {
  let g = motorSuelto(POSTURAS[postura]!);
  for (const k of orden) {
    const [a, ca, b, cb] = PAREJAS[k]!;
    const q = quienSeMueve(g, def, eje(g, a, ca).ref, eje(g, b, cb).ref);
    if (!q.ok) return q.motivo;
    const r = acomodar(g, def, { tipo: 'concentrica', a: q.a, b: q.b });
    if (!r.ok) return r.motivo;
    g = r.grafo;
    if (k === 'C') g = unirDeLaGuia(g)?.grafo ?? g;
  }
  return g;
}

describe('unir por partes', () => {
  it.each(['rectas', 'giradas', 'revueltas', 'torcidas'])('24 órdenes desde el cigüeñal, la biela o el pistón (%s): las cuatro uniones, o por qué no', (postura) => {
    const mal: string[] = [];
    let bien = 0;
    for (const orden of ORDENES_24) {
      const g = porPartes(orden, postura);
      if (typeof g === 'string') {
        // Con algo ya unido, la que falta no llega: lo dice y no mueve nada.
        if (!/ya está unida|ya están armadas/.test(g)) mal.push(`${orden}: ${g}`);
        continue;
      }
      for (const desde of ['m2', 'm3', 'm4']) {
        const faltan = ['m2', 'm3', 'm4'].some((u) => sinUnirConLoSuyo(g, def, u).length);
        const r = faltan ? unirAqui(g, def, desde) : null;
        const fin = r?.ok ? r.grafo : g;
        const dicen = ['m2', 'm3', 'm4'].filter((u) => !/^Armada/.test(comoEsta(fin, def, u).texto) || sinUnirConLoSuyo(fin, def, u).length);
        if (parejas(fin).join() !== DEL_MOTOR.join() || dicen.length || (r?.ok && r.fuera.length)) mal.push(`${orden} desde ${desde}: ${parejas(fin).join(' ')} · ${dicen.join()} ${r && !r.ok ? r.motivo : ''}`);
        else bien++;
      }
    }
    expect(mal).toEqual([]);
    expect(bien).toBe(66);
  });

  // Un motor guardado antes del arreglo: tres uniones, y ninguna pieza lo decía.
  const entero = () => {
    const g = porPartes('CBPV', 'giradas') as GrafoVehiculo;
    const r = unirAqui(g, def, 'm4');
    if (!r.ok) throw new Error(r.motivo);
    return r.grafo;
  };
  const sin = (g: GrafoVehiculo, par: string): GrafoVehiculo => ({ ...g, uniones: g.uniones.filter((u) => [u.a.pieza, u.b.pieza].sort().join('-') !== par) });
  it.each(['m2-m3', 'm3-m4', 'm1-m4'])('sin la unión %s: sus dos piezas lo dicen, y el panel y la guía la ponen sin mover nada', (par) => {
    const g = sin(entero(), par);
    expect(parejas(g)).toHaveLength(3);
    const [a, b] = par.split('-') as [string, string];
    for (const [u, con] of [[a, b], [b, a]] as const) expect([sinUnirConLoSuyo(g, def, u), comoEsta(g, def, u).nivel]).toEqual([[con], 'falta']);
    const r = unirAqui(g, def, b);
    if (!r.ok) throw new Error(r.motivo);
    expect([parejas(r.grafo), r.fuera, r.grafo.piezas]).toEqual([DEL_MOTOR, [], g.piezas]);
    // Con la culata puesta la guía ya habla de eso; sin relaciones guardadas, también.
    const kit = KITS_DE_FABRICA.find((k) => k.id === 'kit-motor')!.crear();
    const culata = kit.piezas.find((p) => p.tipo === 'motor-culata')!;
    const { conjunto: _, ...suelta } = culata;
    const suyas = kit.uniones.filter((u) => [u.a.pieza, u.b.pieza].sort().join() === ['m1', culata.uid].sort().join()).map((u, i) => ({ ...u, uid: `uc${i}` }));
    const conCulata = { ...g, piezas: [...g.piezas, suelta], uniones: [...g.uniones, ...suyas] };
    for (const x of [conCulata, { ...conCulata, relaciones: [] }]) {
      expect(vistaDeGuia(x, def, diagnosticarConCompletar(x, def, { cerca: 'm1' })!, { donde: 'mesa', hayVehiculo: false }).principal).toMatchObject({ texto: 'Unir aquí' });
      const u = unirDeLaGuia(x);
      expect(u && parejas(u.grafo).filter((y) => !y.includes(culata.uid))).toEqual(DEL_MOTOR);
    }
  });
  it('con el cigüeñal unido y lo demás solo puesto, el pistón no está «Fijo»: el cigüeñal gira', () => {
    const g = porPartes('CPVB', 'giradas') as GrafoVehiculo;
    expect(comoEsta(g, def, 'm4')).toEqual({ nivel: 'bien', texto: 'En su sitio: se mueve con Bloque de motor y Biela' });
    expect(comoEsta(g, def, 'm3').nivel).toBe('falta');
  });
  it('dos caras pegadas dentro de algo que ya va junto no piden otra unión: trabaría el mecanismo', () => {
    const g = entero();
    const cara = (pieza: string) => ({ pieza, clase: 'cara' as const, puntoMm: [0, 0, 0] as [number, number, number], direccion: [0, 1, 0] as [number, number, number] });
    const con = { ...g, relaciones: [...g.relaciones!, { id: 'rel9', tipo: 'coincidente' as const, a: cara('m4'), b: cara('m1'), sentido: 1 as const }] };
    expect(sinUnirConLoSuyo(con, def, 'm4')).toEqual([]);
  });
});
