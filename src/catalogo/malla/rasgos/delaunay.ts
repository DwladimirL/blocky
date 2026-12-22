// Nodo `rasgos-pieza` (D-142, F16 · BL-T16-RASGOS): triangulación de Delaunay con aristas obligadas (*constrained Delaunay triangulation*). Los puntos van
// en una retícula de enteros, así que la orientación de tres puntos es exacta y la topología nunca depende de un redondeo; la prueba del círculo solo
// decide la calidad de los triángulos. Entrada: puntos distintos y aristas que solo se tocan en sus puntas (lo garantiza `arreglo.ts`). Puro.

export interface Triangulacion {
  /** Tres índices por triángulo, antihorarios. Incluye los que tocan los tres puntos de afuera (índice ≥ `n`). */
  v: number[];
  /** El triángulo del otro lado del lado `i` (de `v[i]` a `v[i+1]`), o −1. */
  vecino: number[];
  /** Cuántos puntos de entrada. */
  n: number;
}

/** Triangula los puntos (`xs`, `ys`, enteros) con las aristas `aristas` (pares de índices) presentes. null si una arista no se pudo poner. Pura. */
export function triangularConAristas(xs: readonly number[], ys: readonly number[], aristas: readonly (readonly [number, number])[]): Triangulacion | null {
  const n = xs.length;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    x0 = Math.min(x0, xs[i]!);
    y0 = Math.min(y0, ys[i]!);
    x1 = Math.max(x1, xs[i]!);
    y1 = Math.max(y1, ys[i]!);
  }
  const lado = Math.ceil(Math.max(x1 - x0, y1 - y0, 1)) * 8;
  const X = [...xs, Math.round(x0) - lado, Math.round(x1) + lado, Math.round((x0 + x1) / 2)];
  const Y = [...ys, Math.round(y0) - lado, Math.round(y0) - lado, Math.round(y1) + lado];
  const v: number[] = [n, n + 1, n + 2];
  const vecino: number[] = [-1, -1, -1];
  /** Un triángulo cualquiera de cada punto. */
  const deVertice = new Int32Array(n + 3);
  const orient = (a: number, b: number, c: number) => (X[b]! - X[a]!) * (Y[c]! - Y[a]!) - (Y[b]! - Y[a]!) * (X[c]! - X[a]!);
  const enCirculo = (a: number, b: number, c: number, d: number): boolean => {
    const ax = X[a]! - X[d]!;
    const ay = Y[a]! - Y[d]!;
    const bx = X[b]! - X[d]!;
    const by = Y[b]! - Y[d]!;
    const cx = X[c]! - X[d]!;
    const cy = Y[c]! - Y[d]!;
    const p = (ax * ax + ay * ay) * (bx * cy - cx * by);
    const q = (bx * bx + by * by) * (ax * cy - cx * ay);
    const r = (cx * cx + cy * cy) * (ax * by - bx * ay);
    return p - q + r > 1e-11 * (Math.abs(p) + Math.abs(q) + Math.abs(r));
  };
  const poner = (t: number, a: number, b: number, c: number, na: number, nb: number, nc: number) => {
    const k = 3 * t;
    v[k] = a;
    v[k + 1] = b;
    v[k + 2] = c;
    vecino[k] = na;
    vecino[k + 1] = nb;
    vecino[k + 2] = nc;
    deVertice[a] = deVertice[b] = deVertice[c] = t;
  };
  const cambiarVecino = (t: number, viejo: number, nuevo: number) => {
    if (t < 0) return;
    const k = 3 * t;
    for (let i = 0; i < 3; i++)
      if (vecino[k + i] === viejo) {
        vecino[k + i] = nuevo;
        return;
      }
  };
  /** Da vuelta el lado `i` del triángulo `t` (los dos triángulos forman un cuadrilátero estrictamente convexo). Devuelve el otro triángulo. */
  const voltear = (t: number, i: number): number => {
    const o = vecino[3 * t + i]!;
    const a = v[3 * t + i]!;
    const b = v[3 * t + ((i + 1) % 3)]!;
    const c = v[3 * t + ((i + 2) % 3)]!;
    const nbc = vecino[3 * t + ((i + 1) % 3)]!;
    const nca = vecino[3 * t + ((i + 2) % 3)]!;
    let j = 0;
    while (v[3 * o + j] !== b) j++;
    const d = v[3 * o + ((j + 2) % 3)]!;
    const nad = vecino[3 * o + ((j + 1) % 3)]!;
    const ndb = vecino[3 * o + ((j + 2) % 3)]!;
    poner(t, c, a, d, nca, nad, o);
    poner(o, d, b, c, ndb, nbc, t);
    cambiarVecino(nad, o, t);
    cambiarVecino(nbc, t, o);
    return o;
  };
  const opuesto = (o: number, t: number): number => {
    for (let j = 0; j < 3; j++) if (vecino[3 * o + j] === t) return v[3 * o + ((j + 2) % 3)]!;
    return -1;
  };
  const obligadas = new Set<number>();
  const clave = (a: number, b: number) => (a < b ? a * (n + 3) + b : b * (n + 3) + a);

  // 1. Puntos, uno por uno, con vueltas de Lawson.
  let actual = 0;
  const pila: [number, number][] = [];
  const legalizar = () => {
    while (pila.length) {
      const [p, t] = pila.pop()!;
      // El lado de enfrente a `p`.
      let k = 0;
      while (k < 3 && v[3 * t + k] !== p) k++;
      if (k === 3) continue;
      const i = (k + 1) % 3;
      const o = vecino[3 * t + i]!;
      if (o < 0) continue;
      const a = v[3 * t + i]!;
      const b = v[3 * t + ((i + 1) % 3)]!;
      const d = opuesto(o, t);
      if (obligadas.has(clave(a, b)) || !enCirculo(p, a, b, d) || orient(p, a, d) <= 0 || orient(p, d, b) <= 0) continue;
      const otro = voltear(t, i);
      pila.push([p, t], [p, otro]);
    }
  };
  for (let p = 0; p < n; p++) {
    let t = actual;
    let en = -1;
    for (let pasos = 0; pasos < v.length + 8; pasos++) {
      let salto = -1;
      en = -1;
      for (let i = 0; i < 3; i++) {
        const o = orient(v[3 * t + i]!, v[3 * t + ((i + 1) % 3)]!, p);
        if (o < 0) {
          salto = vecino[3 * t + i]!;
          break;
        }
        if (o === 0) en = i;
      }
      if (salto < 0) break;
      t = salto;
    }
    const m = v.length / 3;
    if (en < 0) {
      const [a, b, c] = [v[3 * t]!, v[3 * t + 1]!, v[3 * t + 2]!];
      const [na, nb, nc] = [vecino[3 * t]!, vecino[3 * t + 1]!, vecino[3 * t + 2]!];
      poner(t, a, b, p, na, m, m + 1);
      poner(m, b, c, p, nb, m + 1, t);
      poner(m + 1, c, a, p, nc, t, m);
      cambiarVecino(nb, t, m);
      cambiarVecino(nc, t, m + 1);
      pila.push([p, t], [p, m], [p, m + 1]);
    } else {
      const o = vecino[3 * t + en]!;
      const a = v[3 * t + en]!;
      const b = v[3 * t + ((en + 1) % 3)]!;
      const c = v[3 * t + ((en + 2) % 3)]!;
      const nbc = vecino[3 * t + ((en + 1) % 3)]!;
      const nca = vecino[3 * t + ((en + 2) % 3)]!;
      let j = 0;
      while (v[3 * o + j] !== b) j++;
      const d = v[3 * o + ((j + 2) % 3)]!;
      const nad = vecino[3 * o + ((j + 1) % 3)]!;
      const ndb = vecino[3 * o + ((j + 2) % 3)]!;
      poner(t, c, a, p, nca, m, m + 1);
      poner(m, a, d, p, nad, o, t);
      poner(o, d, b, p, ndb, m + 1, m);
      poner(m + 1, b, c, p, nbc, t, o);
      cambiarVecino(nad, o, m);
      cambiarVecino(nbc, t, m + 1);
      pila.push([p, t], [p, m], [p, o], [p, m + 1]);
    }
    legalizar();
    actual = deVertice[p]!;
  }

  /** El triángulo y el lado de la arista a → b, o null. Gira alrededor de `a`, que nunca es un punto de afuera. */
  const buscarArista = (a: number, b: number): [number, number] | null => {
    const inicio = deVertice[a]!;
    let t = inicio;
    do {
      let i = 0;
      while (v[3 * t + i] !== a) i++;
      if (v[3 * t + ((i + 1) % 3)] === b) return [t, i];
      t = vecino[3 * t + ((i + 2) % 3)]!;
    } while (t !== inicio && t >= 0);
    return null;
  };

  // 2. Aristas obligadas: se dan vuelta las que la cruzan (Sloan).
  for (const [a, b] of aristas) {
    if (a === b) continue;
    if (!buscarArista(a, b)) {
      // El primer triángulo alrededor de `a` por donde sale el segmento.
      const inicio = deVertice[a]!;
      let t = inicio;
      let hallado = false;
      let r = -1;
      let l = -1;
      do {
        let i = 0;
        while (v[3 * t + i] !== a) i++;
        r = v[3 * t + ((i + 1) % 3)]!;
        l = v[3 * t + ((i + 2) % 3)]!;
        if (orient(a, b, r) < 0 && orient(a, b, l) > 0) {
          hallado = true;
          break;
        }
        t = vecino[3 * t + ((i + 2) % 3)]!;
      } while (t !== inicio && t >= 0);
      if (!hallado) return null;
      const cruzan: [number, number][] = [];
      for (;;) {
        cruzan.push([r, l]);
        const [e, i] = buscarArista(r < n ? r : l, r < n ? l : r) ?? [-1, -1];
        if (e < 0) return null;
        // El triángulo del lado de `b`: el que tiene l → r.
        const lr = r < n ? vecino[3 * e + i]! : e;
        let k = 0;
        while (v[3 * lr + k] === r || v[3 * lr + k] === l) k++;
        const q = v[3 * lr + k]!;
        if (q === b) break;
        const o = orient(a, b, q);
        if (o === 0) return null;
        if (o < 0) r = q;
        else l = q;
      }
      let guarda = cruzan.length * cruzan.length + 64;
      const nuevas: [number, number][] = [];
      while (cruzan.length) {
        if (guarda-- < 0) return null;
        const [p, q] = cruzan.shift()!;
        const [e, i] = buscarArista(p < n ? p : q, p < n ? q : p) ?? [-1, -1];
        if (e < 0) return null;
        const o = vecino[3 * e + i]!;
        const pa = v[3 * e + i]!;
        const pb = v[3 * e + ((i + 1) % 3)]!;
        const c = v[3 * e + ((i + 2) % 3)]!;
        const d = opuesto(o, e);
        if (orient(c, pa, d) <= 0 || orient(d, pb, c) <= 0) {
          cruzan.push([p, q]);
          continue;
        }
        voltear(e, i);
        const [oc, od] = [orient(a, b, c), orient(a, b, d)];
        if (c !== a && c !== b && d !== a && d !== b && ((oc < 0 && od > 0) || (oc > 0 && od < 0))) cruzan.push([c, d]);
        else nuevas.push([c, d]);
      }
      obligadas.add(clave(a, b));
      // Delaunay otra vez en lo que se tocó.
      for (let vuelta = 0; vuelta < 8; vuelta++) {
        let cambio = false;
        for (const par of nuevas) {
          const [p, q] = par;
          if (obligadas.has(clave(p, q))) continue;
          const f = buscarArista(p < n ? p : q, p < n ? q : p);
          if (!f) continue;
          const [e, i] = f;
          const o = vecino[3 * e + i]!;
          if (o < 0) continue;
          const pa = v[3 * e + i]!;
          const pb = v[3 * e + ((i + 1) % 3)]!;
          const c = v[3 * e + ((i + 2) % 3)]!;
          const d = opuesto(o, e);
          if (!enCirculo(pa, pb, c, d) || orient(c, pa, d) <= 0 || orient(d, pb, c) <= 0) continue;
          voltear(e, i);
          par[0] = c;
          par[1] = d;
          cambio = true;
        }
        if (!cambio) break;
      }
    }
    obligadas.add(clave(a, b));
  }
  return { v, vecino, n };
}
