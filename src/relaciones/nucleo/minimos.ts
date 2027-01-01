// Nodo `relaciones` (F22) · núcleo numérico: mínimos cuadrados amortiguados sobre ecuaciones no lineales. No sabe de piezas, de uniones ni de Three.js: lo usan las relaciones
// de posición (`resolver.ts`) y el arrastre (`arrastre.ts`), y sirve igual para un dibujo con cotas en 2D. Puro.
//
// Cada ecuación vale 0 cuando se cumple. Quien llama da su error (`r`) y cuánto cambia con cada incógnita (`j`), todo en unidades parecidas (dividir los largos por el tamaño del
// problema): el rango se decide comparando tamaños.

/** Una ecuación linealizada: `r` es su error y `j[k]`, cuánto cambia ese error por unidad de la incógnita k. */
export interface Fila {
  r: number;
  j: number[];
}

/** Valor singular por debajo del cual una dirección cuenta como libre, relativo al mayor. */
export const CORTE_RANGO = 1e-3;

/** Los valores y vectores propios de una matriz simétrica, de mayor a menor (Jacobi). `vectores[i]` va con `valores[i]`. */
export function autovectores(simetrica: readonly (readonly number[])[]): { valores: number[]; vectores: number[][] } {
  const n = simetrica.length;
  const a = simetrica.map((f) => [...f]);
  const v: number[][] = a.map((_, i) => a.map((_, k) => (i === k ? 1 : 0)));
  let escala = 0;
  for (const f of a) for (const x of f) escala = Math.max(escala, Math.abs(x));
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    let fuera = 0;
    for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) fuera = Math.max(fuera, Math.abs(a[i]![k]!));
    if (fuera <= escala * 1e-15) break;
    for (let i = 0; i < n; i++) {
      for (let k = i + 1; k < n; k++) {
        const x = a[i]![k]!;
        if (Math.abs(x) <= escala * 1e-17) continue;
        const theta = (a[k]![k]! - a[i]![i]!) / (2 * x);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let m = 0; m < n; m++) {
          const [p, q] = [a[m]![i]!, a[m]![k]!];
          a[m]![i] = c * p - s * q;
          a[m]![k] = s * p + c * q;
        }
        for (let m = 0; m < n; m++) {
          const [p, q] = [a[i]![m]!, a[k]![m]!];
          a[i]![m] = c * p - s * q;
          a[k]![m] = s * p + c * q;
        }
        for (let m = 0; m < n; m++) {
          const [p, q] = [v[m]![i]!, v[m]![k]!];
          v[m]![i] = c * p - s * q;
          v[m]![k] = s * p + c * q;
        }
      }
    }
  }
  const orden = a.map((_, i) => i).sort((x, y) => a[y]![y]! - a[x]![x]!);
  return { valores: orden.map((i) => a[i]![i]!), vectores: orden.map((i) => v.map((f) => f[i]!)) };
}

/** JᵀJ de las filas, de n × n. */
function normal(filas: readonly Fila[], n: number): number[][] {
  const m = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (const { j } of filas) {
    for (let i = 0; i < n; i++) {
      const x = j[i]!;
      if (x === 0) continue;
      const fila = m[i]!;
      for (let k = i; k < n; k++) fila[k]! += x * j[k]!;
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) m[i]![k] = m[k]![i]!;
  return m;
}

const contraError = (filas: readonly Fila[], n: number): number[] => {
  const b = new Array<number>(n).fill(0);
  for (const { r, j } of filas) for (let i = 0; i < n; i++) b[i]! -= j[i]! * r;
  return b;
};

/** El error de unas filas: la raíz de la suma de sus cuadrados. */
export const errorDe = (filas: readonly Fila[]): number => Math.sqrt(filas.reduce((s, f) => s + f.r * f.r, 0));

/** Cuántas ecuaciones cuentan de verdad y las direcciones (unitarias, perpendiculares entre sí) en que las incógnitas se mueven sin romper ninguna. `minimo`: tamaño por debajo del cual todo cuenta como libre. */
export function rangoYLibres(filas: readonly Fila[], n: number, corte = CORTE_RANGO, minimo = 1e-9): { rango: number; libres: number[][] } {
  if (n === 0) return { rango: 0, libres: [] };
  const { valores, vectores } = autovectores(normal(filas, n));
  const desde = Math.max(minimo * minimo, valores[0]! * corte * corte);
  const rango = valores.filter((x) => x > desde).length;
  return { rango, libres: vectores.slice(rango) };
}

/** El cambio más chico de las incógnitas que lleva las ecuaciones linealizadas lo más cerca de 0 (seudoinversa). Aguanta ecuaciones repetidas. */
export function pasoMinimo(filas: readonly Fila[], n: number, corte = CORTE_RANGO): number[] {
  const { valores, vectores } = autovectores(normal(filas, n));
  const b = contraError(filas, n);
  const x = new Array<number>(n).fill(0);
  const desde = Math.max(1e-18, (valores[0] ?? 0) * corte * corte);
  valores.forEach((l, i) => {
    if (l <= desde) return;
    const u = vectores[i]!;
    const k = u.reduce((s, y, m) => s + y * b[m]!, 0) / l;
    for (let m = 0; m < n; m++) x[m]! += k * u[m]!;
  });
  return x;
}

/** Como `pasoMinimo`, pero amortiguado (Cholesky): más rápido con muchas incógnitas, y no da saltos cerca de un punto muerto. `amortiguacion` se suma a la diagonal. */
export function pasoAmortiguado(filas: readonly Fila[], n: number, amortiguacion: number): number[] {
  const l = normal(filas, n);
  const x = contraError(filas, n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k <= i; k++) {
      let s = l[i]![k]! + (i === k ? amortiguacion : 0);
      for (let m = 0; m < k; m++) s -= l[i]![m]! * l[k]![m]!;
      l[i]![k] = i === k ? Math.sqrt(Math.max(s, amortiguacion * 1e-3, 1e-300)) : s / l[k]![k]!;
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) x[i]! -= l[i]![k]! * x[k]!;
    x[i]! /= l[i]![i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) x[i]! -= l[k]![i]! * x[k]!;
    x[i]! /= l[i]![i]!;
  }
  return x;
}

export interface OpcionesMinimos {
  /** Con un error total de esto o menos, está resuelto. */
  tolerancia: number;
  iteraciones?: number;
  /** Lo más que cambia una incógnita en un paso: igual para todas, o una lista con el de cada una (`Infinity`, sin tope). */
  pasoMax?: number | readonly number[];
  /** Con esto, cada paso sale de `pasoAmortiguado` (relativo a la diagonal): con muchas incógnitas es varias veces más rápido. */
  amortiguacion?: number;
  /** Deja de buscar si en seis pasos el error no bajó ni la décima parte: ahí no hay solución. Hasta en un punto muerto, uno que sí llega lo baja a la mitad en cada paso. */
  rendirse?: boolean;
}

/**
 * Busca el estado, cerca de `inicio`, que cumple todas las ecuaciones (Gauss–Newton con paso mínimo y recorte). El estado puede ser cualquier cosa (una pose, una lista de puntos):
 * `sumar` le aplica un cambio de las `n` incógnitas sin modificar el que recibe. Si no se cumplen todas, devuelve lo más cerca que llegó con `ok: false`.
 */
export function resolverMinimos<E>(inicio: E, n: number, ecuaciones: (e: E) => Fila[], sumar: (e: E, cambio: readonly number[]) => E, op: OpcionesMinimos): { ok: boolean; estado: E; error: number } {
  let estado = inicio;
  let filas = ecuaciones(estado);
  let error = errorDe(filas);
  let deAntes = Infinity;
  for (let i = 0; i < (op.iteraciones ?? 60) && error > op.tolerancia; i++) {
    if (op.rendirse && i % 6 === 0) {
      if (error > 0.9 * deAntes) break;
      deAntes = error;
    }
    const paso = op.amortiguacion === undefined ? pasoMinimo(filas, n) : pasoAmortiguado(filas, n, op.amortiguacion);
    if (!paso.some((x) => Math.abs(x) > 1e-14)) break;
    const tope = op.pasoMax ?? 0.5;
    let k = paso.reduce((m, x, i) => Math.min(m, (typeof tope === 'number' ? tope : tope[i]!) / Math.max(Math.abs(x), 1e-300)), 1);
    let mejoro = false;
    for (let intento = 0; intento < 12 && !mejoro; intento++, k /= 2) {
      const e2 = sumar(estado, paso.map((x) => x * k));
      const f2 = ecuaciones(e2);
      const error2 = errorDe(f2);
      if (error2 < error * (1 - 1e-6 * k)) [estado, filas, error, mejoro] = [e2, f2, error2, true];
    }
    if (!mejoro) break;
  }
  return { ok: error <= op.tolerancia, estado, error };
}
