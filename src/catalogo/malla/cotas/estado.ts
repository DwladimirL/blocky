// Nodo `cotas-dibujo` (D-200, F23 · BL-T23-COTAS-LOGICA): cómo está un dibujo, para el panel y para pintar lo que todavía se puede jalar. Puro.
import type { PuntoCara } from '../../../contratos/rasgos';
import { libertadDe, movimientos, repiteA } from './analizar';
import { porGrupos } from './grupos';
import { acomodar, type FallaCota } from './resolver';
import { partesDe, type Dibujo, type Sistema } from './sistema';
import type { ParteDibujo } from './tipos';

export interface EstadoDibujo {
  /** Cuántas medidas quedan libres: 0 si todo tiene la suya. */
  libertad: number;
  /** Las partes que todavía se pueden jalar. Las demás ya están fijas del todo. */
  sueltas: ParteDibujo[];
  /** Las que repiten a otras de antes, con cuáles. No estorban. Las que solo se leen no salen aquí. */
  repetidas: { cota: string; con: string[] }[];
  /** Si el dibujo no cumple sus cotas y no hay cómo (porque cambió la cara, por ejemplo): cuál no cabe y con cuáles choca. */
  falla: FallaCota | null;
}

/** Cómo está un dibujo: qué le falta, qué le sobra y si se contradice. Pura. */
export function estadoDeDibujo(d: Dibujo): EstadoDibujo {
  const out: EstadoDibujo = { libertad: 0, sueltas: [], repetidas: [], falla: null };
  const listo = acomodar(d);
  if (!listo.ok) out.falla = listo;
  const ahora = listo.ok ? { ...d, rasgos: listo.rasgos } : d;
  for (const p of porGrupos(ahora)) {
    const { s } = p;
    const { libres, dirs } = movimientos(p);
    out.libertad += libertadDe(p);
    for (const f of s.formas) for (const parte of partesDe(f.rasgo)) if (seMueve(s, parte, libres, dirs)) out.sueltas.push(parte);
    p.cotas.forEach((c, k) => {
      const con = repiteA(p, s.inicio, k, true);
      if (con) out.repetidas.push({ cota: c.id, con });
    });
  }
  return out;
}

/** ¿Jalar esta parte haría algo? Un punto, si se corre; un lado, si se corre de través; un borde, si cambia su radio. */
function seMueve(s: Sistema, p: ParteDibujo, libres: readonly number[], dirs: readonly (readonly number[])[]): boolean {
  const f = s.porId.get(p.rasgo!)!;
  if (f.trazo && p.parte !== 'centro') {
    const i = p.indice ?? 0;
    // Un punto de un contorno que nadie nombra siempre se puede jalar.
    if ([i, ...(p.parte === 'lado' ? [i + 1] : [])].some((k) => !f.puntos.has(k % f.trazo!.length))) return true;
  }
  const x = s.inicio;
  const donde = (y: readonly number[]): number[] => {
    if (p.parte === 'borde') return [s.radio(p, y)];
    if (p.parte !== 'lado') return s.lugar(p, y);
    const [a, b] = s.lado(p, x);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return s.lado(p, y).map((q: PuntoCara) => (-(q[0] - a[0]) * (b[1] - a[1]) + (q[1] - a[1]) * (b[0] - a[0])) / l);
  };
  const antes = donde(x);
  return dirs.some((d) => {
    const y = [...x];
    libres.forEach((k, i) => (y[k]! += d[i]! * 1e-2));
    return donde(y).some((v, i) => Math.abs(v - antes[i]!) > 1e-6);
  });
}
