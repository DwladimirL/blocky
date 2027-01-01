// Nodo `dibujo-motor` (F24, D-209): la misma forma con menos triángulos. Quita vértices de a uno, del que menos se nota al que más (colapso de aristas con cuádricas de error), y para al pasar
// de un error en la medida de la malla: así un motor grande baja de detalle sin perder la silueta. Los vértices que quedan están donde estaban.
import { BufferAttribute, BufferGeometry } from 'three';

/** Entre dos caras más dobladas que esto hay una arista viva; menos, es una curva y se ve lisa. */
const COSENO_ARISTA = Math.cos((40 * Math.PI) / 180);
/** Una cara no puede voltearse más que esto al quitarle un vértice. */
const COSENO_VOLTEO = 0.25;

/** Montón de mínimos con (costo, arista); las entradas viejas se descartan al salir. */
class Monton {
  private c: number[] = [];
  private d: [number, number, number, number][] = [];
  get vacio(): boolean {
    return this.c.length === 0;
  }
  get primero(): number {
    return this.c[0]!;
  }
  poner(costo: number, dato: [number, number, number, number]): void {
    const { c, d } = this;
    let i = c.length;
    c.push(costo);
    d.push(dato);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p]! <= costo) break;
      c[i] = c[p]!;
      d[i] = d[p]!;
      i = p;
    }
    c[i] = costo;
    d[i] = dato;
  }
  sacar(): [number, number, number, number] {
    const { c, d } = this;
    const sale = d[0]!;
    const costo = c.pop()!;
    const dato = d.pop()!;
    const n = c.length;
    if (n === 0) return sale;
    let i = 0;
    for (;;) {
      let h = 2 * i + 1;
      if (h >= n) break;
      if (h + 1 < n && c[h + 1]! < c[h]!) h++;
      if (c[h]! >= costo) break;
      c[i] = c[h]!;
      d[i] = d[h]!;
      i = h;
    }
    c[i] = costo;
    d[i] = dato;
    return sale;
  }
}

/** Una malla que se va aliviando. Pedirle un error mayor sigue desde donde iba. */
export class Aliviada {
  private readonly p: number[] = [];
  private readonly caras: number[] = [];
  private readonly viva: boolean[] = [];
  private readonly deVertice: Set<number>[] = [];
  private readonly q: Float64Array;
  private readonly version: number[];
  private readonly monton = new Monton();
  /** Cuántos triángulos quedan. */
  triangulos = 0;

  constructor(g: BufferGeometry) {
    const pos = g.getAttribute('position');
    const ind = g.getIndex();
    if (!g.boundingSphere) g.computeBoundingSphere();
    const paso = Math.max(1e-9, g.boundingSphere!.radius * 1e-5);
    const sitio = new Map<string, number>();
    const de = Array.from({ length: pos.count }, (_, i) => {
      const k = `${Math.round(pos.getX(i) / paso)},${Math.round(pos.getY(i) / paso)},${Math.round(pos.getZ(i) / paso)}`;
      let v = sitio.get(k);
      if (v === undefined) {
        sitio.set(k, (v = this.p.length / 3));
        this.p.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
      return v;
    });
    const n = ind ? ind.count : pos.count;
    const total = this.p.length / 3;
    for (let v = 0; v < total; v++) this.deVertice.push(new Set());
    this.q = new Float64Array(total * 10);
    this.version = new Array<number>(total).fill(0);
    const aristas = new Map<number, number[]>();
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [0, 1, 2].map((k) => de[ind ? ind.getX(i + k) : i + k]!) as [number, number, number];
      if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue;
      const normal = this.normal(...t);
      if (!normal) continue;
      const f = this.caras.length / 3;
      this.caras.push(...t);
      this.viva.push(true);
      this.triangulos++;
      const d = -(normal[0] * this.p[t[0] * 3]! + normal[1] * this.p[t[0] * 3 + 1]! + normal[2] * this.p[t[0] * 3 + 2]!);
      for (const v of t) {
        this.deVertice[v]!.add(f);
        this.plano(v, normal, d);
      }
      for (let k = 0; k < 3; k++) {
        const [a, b] = [t[k]!, t[(k + 1) % 3]!];
        const clave = Math.min(a, b) * total + Math.max(a, b);
        const l = aristas.get(clave);
        if (l) l.push(f);
        else aristas.set(clave, [f]);
      }
    }
    // Una orilla abierta (la boca de un tubo) se cuida con un plano a través de ella: no se encoge.
    for (const [clave, fs] of aristas) {
      if (fs.length !== 1) continue;
      const [a, b] = [Math.floor(clave / total), clave % total];
      const f = fs[0]! * 3;
      const m = this.normal(this.caras[f]!, this.caras[f + 1]!, this.caras[f + 2]!)!;
      const e = [0, 1, 2].map((k) => this.p[b * 3 + k]! - this.p[a * 3 + k]!) as [number, number, number];
      const c = [m[1] * e[2] - m[2] * e[1], m[2] * e[0] - m[0] * e[2], m[0] * e[1] - m[1] * e[0]] as [number, number, number];
      const l = Math.hypot(...c) || 1;
      const u = c.map((x) => x / l) as [number, number, number];
      const d = -(u[0] * this.p[a * 3]! + u[1] * this.p[a * 3 + 1]! + u[2] * this.p[a * 3 + 2]!);
      this.plano(a, u, d);
      this.plano(b, u, d);
    }
    for (const clave of aristas.keys()) this.ofrecer(Math.floor(clave / total), clave % total);
  }

  private normal(a: number, b: number, c: number): [number, number, number] | null {
    const p = this.p;
    const [ux, uy, uz] = [p[b * 3]! - p[a * 3]!, p[b * 3 + 1]! - p[a * 3 + 1]!, p[b * 3 + 2]! - p[a * 3 + 2]!];
    const [vx, vy, vz] = [p[c * 3]! - p[a * 3]!, p[c * 3 + 1]! - p[a * 3 + 1]!, p[c * 3 + 2]! - p[a * 3 + 2]!];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.sqrt(x * x + y * y + z * z);
    return l > 1e-14 ? [x / l, y / l, z / l] : null;
  }

  private plano(v: number, [a, b, c]: [number, number, number], d: number): void {
    const q = this.q;
    const o = v * 10;
    [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].forEach((x, i) => (q[o + i]! += x));
  }

  /** El error, en distancia al cuadrado, de llevar lo de `a` a donde está `b`. */
  private error(a: number, b: number): number {
    const q = this.q;
    const o = a * 10;
    const [x, y, z] = [this.p[b * 3]!, this.p[b * 3 + 1]!, this.p[b * 3 + 2]!];
    return Math.max(0, q[o]! * x * x + 2 * q[o + 1]! * x * y + 2 * q[o + 2]! * x * z + 2 * q[o + 3]! * x + q[o + 4]! * y * y + 2 * q[o + 5]! * y * z + 2 * q[o + 6]! * y + q[o + 7]! * z * z + 2 * q[o + 8]! * z + q[o + 9]!);
  }

  private ofrecer(a: number, b: number): void {
    const [ab, ba] = [this.error(a, b), this.error(b, a)];
    if (ab <= ba) this.monton.poner(ab, [a, b, this.version[a]!, this.version[b]!]);
    else this.monton.poner(ba, [b, a, this.version[b]!, this.version[a]!]);
  }

  private vecinos(v: number): Set<number> {
    const r = new Set<number>();
    for (const f of this.deVertice[v]!) for (let k = 0; k < 3; k++) r.add(this.caras[f * 3 + k]!);
    r.delete(v);
    return r;
  }

  /** ¿Se puede llevar `a` a `b` sin voltear una cara ni pegar dos partes? */
  private cabe(a: number, b: number): boolean {
    const vb = this.vecinos(b);
    let comunes = 0;
    for (const v of this.vecinos(a)) if (vb.has(v)) comunes++;
    let juntas = 0;
    for (const f of this.deVertice[a]!) {
      const t = [this.caras[f * 3]!, this.caras[f * 3 + 1]!, this.caras[f * 3 + 2]!] as [number, number, number];
      if (t.includes(b)) {
        juntas++;
        continue;
      }
      const antes = this.normal(...t);
      const luego = this.normal(...(t.map((v) => (v === a ? b : v)) as [number, number, number]));
      if (!luego || (antes && antes[0] * luego[0] + antes[1] * luego[1] + antes[2] * luego[2] < COSENO_VOLTEO)) return false;
    }
    return juntas > 0 && comunes === juntas;
  }

  /** Quita detalle hasta que lo siguiente se notaría más que `error` (en la medida de la malla). Con 0 solo junta lo plano. */
  hasta(error: number): this {
    const tope = error * error + 1e-16;
    const { monton } = this;
    while (!monton.vacio && monton.primero <= tope) {
      const [a, b, va, vb] = monton.sacar();
      if (this.version[a] !== va || this.version[b] !== vb) continue;
      if (!this.cabe(a, b)) continue;
      for (const f of this.deVertice[a]!) {
        const t = [0, 1, 2].map((k) => this.caras[f * 3 + k]!);
        if (t.includes(b)) {
          this.viva[f] = false;
          this.triangulos--;
          for (const v of t) if (v !== a) this.deVertice[v]!.delete(f);
        } else {
          for (let k = 0; k < 3; k++) if (this.caras[f * 3 + k] === a) this.caras[f * 3 + k] = b;
          this.deVertice[b]!.add(f);
        }
      }
      this.deVertice[a]!.clear();
      for (let i = 0; i < 10; i++) this.q[b * 10 + i]! += this.q[a * 10 + i]!;
      this.version[a]!++;
      this.version[b]!++;
      for (const v of this.vecinos(b)) this.ofrecer(b, v);
    }
    return this;
  }

  /** La malla como va quedando, con índice y normales: lisa en las curvas y con sus aristas vivas. */
  geometria(): BufferGeometry {
    const normales = new Map<number, [number, number, number]>();
    for (let f = 0; f < this.viva.length; f++) if (this.viva[f]) normales.set(f, this.normal(this.caras[f * 3]!, this.caras[f * 3 + 1]!, this.caras[f * 3 + 2]!) ?? [0, 1, 0]);
    const [pos, nor, ind]: number[][] = [[], [], []];
    const puestos = new Map<string, number>();
    for (const [f, n] of normales) {
      for (let k = 0; k < 3; k++) {
        const v = this.caras[f * 3 + k]!;
        const s = [0, 0, 0];
        for (const o of this.deVertice[v]!) {
          const m = normales.get(o)!;
          if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] >= COSENO_ARISTA) for (let i = 0; i < 3; i++) s[i]! += m[i]!;
        }
        const l = Math.hypot(...s) || 1;
        const clave = `${v}:${s.map((x) => Math.round((x / l) * 200)).join()}`;
        let i = puestos.get(clave);
        if (i === undefined) {
          puestos.set(clave, (i = pos!.length / 3));
          pos!.push(this.p[v * 3]!, this.p[v * 3 + 1]!, this.p[v * 3 + 2]!);
          nor!.push(s[0]! / l, s[1]! / l, s[2]! / l);
        }
        ind!.push(i);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos!), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor!), 3));
    g.setIndex(ind!);
    return g;
  }
}
