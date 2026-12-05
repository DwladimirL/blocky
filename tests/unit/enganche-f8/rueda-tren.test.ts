// BL-T8-ENGANCHE: el «Rueda de tren pasa lo que aguanta: usa el 111 %» del cierre de la tanda 3, en las curvas del óvalo con el tren de 3 cuerpos (4a).
// Causa (medida): no es la guía. La carga de la rueda es solo la de su suspensión; la fuerza de la pestaña no entra en el uso. El uso de una rueda motriz es lo que el
// motor le pide sobre μ × su carga (D-35), y el motor se repartía en partes iguales entre las motrices (el modo tanque, pensado para girar con par distinto a cada lado).
// Sobre el riel no se gira así: en una curva o en un quiebre la rueda con menos carga recibía lo mismo que las otras y pasaba su agarre. Ahora, sobre el riel, el par se
// reparte según la carga (como un eje rígido). Medido antes del arreglo, a fondo entre 8 y 15 km/h en las curvas: mediana 111 %, p90 178 %; a 12 km/h parejos, hasta 158 %.
import { beforeAll, describe, expect, it } from 'vitest';
import { OVALO_EJEMPLO, TREN_ROTULA_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { ResultadoPaso } from '../../../src/fisica/simulacion';
import { escenarioCon, iniciarRapier, Tren } from './ayudas';

beforeAll(async () => {
  await iniciarRapier();
});

const CURVAS = new Set(OVALO_EJEMPLO.tramos.filter((t) => t.forma.tipo === 'curva').map((t) => t.id));
const MOTRICES = TREN_ROTULA_EJEMPLO.controles.filter((c) => c.accion === 'acelerar' && TREN_ROTULA_EJEMPLO.piezas.find((p) => p.uid === c.pieza)?.tipo === 'rueda-tren').map((c) => c.pieza);

/** Velocidad de régimen: el acelerador justo para sostener `kmh` (no a fondo y suelto): lo que hace un maquinista en la curva. */
const regimen = (kmh: number) => (r: ResultadoPaso | undefined) => ({ acelerar: !r ? 1 : Math.max(0, Math.min(1, (kmh - r.telemetria.velocidadKmh) * 0.5)) });

/** El uso más alto de las ruedas de tren motrices mientras todas están en una curva, después de `desdeS` s (ya en régimen). */
function usoEnCurvas(mando: (r: ResultadoPaso | undefined) => { acelerar: number }, segundos: number, desdeS: number) {
  const t = new Tren(TREN_ROTULA_EJEMPLO, escenarioCon(OVALO_EJEMPLO));
  const usos: number[] = [];
  const pasos: ResultadoPaso[] = [];
  t.correr(60 * segundos, mando, (r, i) => {
    if (i < 60 * desdeS) return;
    const g = r.telemetria.ruedasTren!.filter((x) => MOTRICES.includes(x.uid));
    if (!g.every((x) => x.tramo !== null && CURVAS.has(x.tramo))) return;
    usos.push(Math.max(0, ...(r.telemetria.usoCapacidad ?? []).filter((u) => MOTRICES.includes(u.uid)).map((u) => u.uso)));
    pasos.push(r);
  });
  t.liberar();
  return { usos, pasos };
}

describe('la rueda de tren en la curva', () => {
  it('el tren de 3 cuerpos en las curvas del óvalo a su velocidad de régimen (12 y 20 km/h) queda bajo el 100 % de lo que aguanta', () => {
    for (const kmh of [12, 20]) {
      const { usos } = usoEnCurvas(regimen(kmh), 30, 8);
      expect(usos.length).toBeGreaterThan(60);
      expect(Math.max(...usos)).toBeLessThan(1);
    }
  });

  it('la fuerza de la pestaña no cuenta como carga: en la curva las motrices usan lo mismo aunque la guía empuje distinto a cada una', () => {
    const { pasos } = usoEnCurvas((r) => ({ acelerar: !r || r.telemetria.velocidadKmh < 15 ? 1 : 0 }), 30, 2);
    let comparados = 0;
    for (const r of pasos) {
      const usos = (r.telemetria.usoCapacidad ?? []).filter((u) => MOTRICES.includes(u.uid));
      const ruedas = r.ruedas.filter((x) => MOTRICES.includes(x.pieza) && x.enSuelo);
      const enVia = r.telemetria.ruedasTren!.filter((g) => MOTRICES.includes(g.uid)).every((g) => g.enVia);
      if (usos.length !== MOTRICES.length || ruedas.length !== MOTRICES.length || !enVia) continue;
      const laterales = ruedas.map((x) => Math.abs(x.lateralN));
      if (Math.max(...laterales) - Math.min(...laterales) < 300) continue;
      comparados++;
      const u = usos.map((x) => x.uso);
      expect(Math.max(...u) - Math.min(...u)).toBeLessThan(0.02); // BL-T8-CIERRE: el uso publicado es el sostenido (TAU_USO_RIEL_S): cada rueda arrastra su propia historia, a menos de 2 puntos;
    }
    expect(comparados).toBeGreaterThan(30);
  });

  it('a fondo, la curva no sube el uso: el de la curva queda en lo que el motor pide sobre el agarre de toda la locomotora (≤ 105 % de mediana)', () => {
    const { usos } = usoEnCurvas((r) => ({ acelerar: !r || r.telemetria.velocidadKmh < 15 ? 1 : 0 }), 40, 2);
    const a = usos.filter((u) => u > 0.5).sort((x, y) => x - y);
    expect(a.length).toBeGreaterThan(60);
    // Antes del arreglo: 111 %. Lo que queda sobre 100 % no es de la curva: a fondo bajo 21,6 km/h, el motor de ejemplo pide 400 N·m ÷ 0,3 m = 1333 N y el agarre
    // de la locomotora da 0,35 × su peso ≈ 1300 N (lo mismo en la recta y con la locomotora sola).
    expect(a[a.length >> 1]!).toBeLessThan(1.05);
  });
});
