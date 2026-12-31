// Nodo `relaciones` (F22): cada relación de posición como ecuaciones que valen 0 cuando se cumple, y cuánto cambian al mover o girar la pieza que se acomoda. Puro.
import { Vector3 } from 'three';
import type { ClaseReferencia, TipoRelacion } from './tipos';
import type { Fila } from './nucleo/minimos';

/** Una referencia mientras se resuelve. `movil`: va con la pieza que se acomoda; si no, está quieta. */
export interface Lado {
  clase: ClaseReferencia;
  punto: Vector3;
  direccion: Vector3 | null;
  movil: boolean;
}

export interface Pedido {
  tipo: TipoRelacion;
  a: Lado;
  b: Lado;
  sentido: 1 | -1;
  /** En `distancia`, lo que pide; en `coincidente`, el radio si es un eje macizo que toca una cara con su costado. En las demás, 0. */
  distanciaM: number;
  anguloGrados: number;
}

const esLinea = (c: ClaseReferencia) => c === 'eje' || c === 'arista';

/** Qué relaciones admiten dos cosas tocadas, con la más natural primero. Vacío si ninguna. */
export function relacionesPosibles(a: ClaseReferencia, b: ClaseReferencia): TipoRelacion[] {
  const [x, y] = [a, b].map((c) => (esLinea(c) ? 'linea' : c));
  if (x === 'punto' && y === 'punto') return ['coincidente', 'distancia'];
  if (x === 'punto' || y === 'punto') return a === 'eje' || b === 'eje' ? ['concentrica', 'distancia'] : ['coincidente', 'distancia'];
  if (x === 'linea' && y === 'linea') return [a === 'eje' || b === 'eje' ? 'concentrica' : 'coincidente', 'paralela', 'distancia', 'angulo'];
  return x === y ? ['coincidente', 'distancia', 'paralela', 'angulo'] : ['coincidente', 'paralela', 'angulo', 'distancia'];
}

const EJES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;
/** Un unitario cualquiera de través a `v`. */
export function deTraves(v: Vector3): Vector3 {
  const e = EJES.reduce((m, x) => (Math.abs(x.dot(v)) < Math.abs(m.dot(v)) ? x : m));
  return v.clone().cross(e).normalize();
}

/**
 * Las filas de una relación. Las seis incógnitas son el avance de la pieza (dividido por `escalaM`) y su giro alrededor de `centro` (en rad); los errores de largo van
 * divididos por `escalaM`.
 */
export function filasDe(p: Pedido, centro: Vector3, escalaM: number): Fila[] {
  const filas: Fila[] = [];
  /** `gpa`, `gda`, `gpb`, `gdb`: cuánto cambia el error con el punto y con la dirección de cada lado. */
  const fila = (r: number, gpa: Vector3 | null, gda: Vector3 | null, gpb: Vector3 | null, gdb: Vector3 | null) => {
    const avance = new Vector3();
    const giro = new Vector3();
    for (const [lado, gp, gd] of [[p.a, gpa, gda], [p.b, gpb, gdb]] as const) {
      if (!lado.movil) continue;
      if (gp) (avance.add(gp), giro.add(lado.punto.clone().sub(centro).cross(gp)));
      if (gd) giro.add(lado.direccion!.clone().cross(gd));
    }
    avance.multiplyScalar(escalaM);
    filas.push({ r, j: [avance.x, avance.y, avance.z, giro.x, giro.y, giro.z] });
  };
  /** Un error de largo. */
  const largo = (r: number, gpa: Vector3 | null, gda: Vector3 | null, gpb: Vector3 | null, gdb: Vector3 | null) => {
    const k = 1 / escalaM;
    fila(r * k, ...([gpa, gda, gpb, gdb].map((g) => (g ? g.clone().multiplyScalar(k) : null)) as [Vector3 | null, Vector3 | null, Vector3 | null, Vector3 | null]));
  };
  const { a, b, sentido } = p;
  const dist = p.distanciaM;
  const [la, lb] = [esLinea(a.clase), esLinea(b.clase)];
  const [ca, cb] = [a.clase === 'cara', b.clase === 'cara'];
  const deCaraALinea = (ca && lb) || (la && cb);

  if (a.direccion && b.direccion) {
    const [da, db] = [a.direccion, b.direccion];
    if (p.tipo === 'angulo') {
      const rad = (p.anguloGrados * Math.PI) / 180;
      const pide = deCaraALinea ? Math.sin(rad) : Math.cos(rad);
      if (Math.abs(Math.abs(pide) - 1) < 1e-9) for (const e of EJES) fila(da.dot(e) - sentido * pide * db.dot(e), null, e, null, e.clone().multiplyScalar(-sentido * pide));
      else fila(da.dot(db) * sentido - pide, null, db.clone().multiplyScalar(sentido), null, da.clone().multiplyScalar(sentido));
    } else if (deCaraALinea) fila(da.dot(db), null, db, null, da);
    else for (const e of EJES) fila(da.dot(e) - sentido * db.dot(e), null, e, null, e.clone().multiplyScalar(-sentido));
  }
  if (p.tipo === 'paralela' || p.tipo === 'angulo') return filas;

  if (ca || cb) {
    // De la cara al punto (o a un punto de la línea o de la otra cara), hacia afuera de la cara.
    const [cara, otro, deB] = cb ? [b, a, true] : [a, b, false];
    const n = cara.direccion!;
    const q = otro.punto.clone().sub(cara.punto);
    const menosN = n.clone().negate();
    if (deB) largo(q.dot(n) - dist, n, null, menosN, q);
    else largo(q.dot(n) - dist, menosN, q, n, null);
    return filas;
  }
  if (la || lb) {
    // De la línea al punto (o a un punto de la otra línea), de través a la línea.
    const [linea, otro, deB] = lb ? [b, a, true] : [a, b, false];
    const d = linea.direccion!;
    const q = otro.punto.clone().sub(linea.punto);
    const c = d.clone().cross(q);
    const enDireccion = (u: Vector3, r: number) => {
      const gq = u.clone().cross(d);
      const gd = q.clone().cross(u);
      const menos = gq.clone().negate();
      if (deB) largo(r, gq, null, menos, gd);
      else largo(r, menos, gd, gq, null);
    };
    if (dist === 0) for (const e of EJES) enDireccion(e, c.dot(e));
    else enDireccion(c.length() > 1e-9 ? c.clone().normalize() : deTraves(d), c.length() - dist);
    return filas;
  }
  const q = a.punto.clone().sub(b.punto);
  if (dist === 0) for (const e of EJES) largo(q.dot(e), e, null, e.clone().negate(), null);
  else {
    const u = q.length() > 1e-9 ? q.clone().normalize() : EJES[1].clone();
    largo(q.length() - dist, u, null, u.clone().negate(), null);
  }
  return filas;
}
