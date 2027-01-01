// Nodo `dibujo-motor` (F24, D-209): el molde de un motor propio. Toma el motor suelto del taller de motores (unas cien mallas) y lo deja en pocas: lo quieto en una, el bloque en otra, lo que
// se mueve y se repite (pistones, bielas, válvulas) en instancias y lo que se mueve y es único (cigüeñal, rotores, poleas) en una malla con un hueso rígido por pieza. Dos piezas con el mismo
// motor comparten el molde: las formas están una vez en la tarjeta de video.
//
// No sabe nada de cilindros ni de levas: pone el motor en varios ángulos y mira qué mallas van siempre juntas. Así una forma rara nueva del taller de motores sale bien sin tocar esto.
import { Box3, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix3, Matrix4, type Mesh, type MeshStandardMaterial, type Object3D, Sphere, type TubeGeometry, Vector3 } from 'three';
import type { MotorDibujado } from '../../taller-motores/armado';
import { Aliviada } from './aliviar';

/** Lo que puede gastar un motor en un cuadro, al manejar (D-209). */
export const LLAMADAS_MAX = 12;
export const TRIANGULOS_MAX = 35_000;
/** Fuera de las instancias: lo quieto, el bloque y su sombra, lo único que se mueve, los resortes y el humo de uno roto. */
const LLAMADAS_FIJAS = 6;
/** Con menos copias que estas no vale una llamada propia: va con los huesos. */
const COPIAS_MIN = 3;
/** Desde qué `metalness` el taller de motores aclara un color hacia el blanco, y cuánto (`ArmadoMotor.mat`). */
const METAL_PULIDO = 0.8;
const ACLARA = 0.3;
/** El humo de uno roto y la sombra del bloque también cuentan. */
const TRIANGULOS_DE_HUMO = 14 * 80;
/** Cuánto detalle se quita, en mm de error a tamaño real, hasta que cabe. */
const ERRORES_MM = [0.02, 0.1, 0.2, 0.4, 0.7, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 12] as const;
/**
 * Ángulos y vueltas en que se mira qué se mueve con qué: una vuelta entera del ciclo (720°) de a 30° y pico, para que toda válvula se vea abierta alguna vez, y otras con más y menos vueltas,
 * que con levas variables las cambian.
 */
const MIRADAS: readonly (readonly [number, number])[] = [...Array.from({ length: 24 }, (_, i) => [i * 31 + 7, 3000] as const), [211, 0], [489, 900], [1033, 6500], [95, 9000]];

/** Una pieza que se mueve entera. `guia`: la malla del motor suelto que dice dónde va. */
export interface Cuerpo {
  readonly guia: Object3D;
  /** Su caja en el marco del molde, con el motor a 0°. */
  readonly caja: Box3;
}

/** Muchas copias de lo mismo. La forma está en el marco de la guía. */
export interface Copias {
  readonly geometria: BufferGeometry;
  readonly cuerpos: readonly Cuerpo[];
}

/** El bloque y lo que se ve a través de él. Sin `guia`, quieto. */
export interface Bloque {
  readonly geometria: BufferGeometry;
  readonly guia: Object3D | null;
  /** Lleva de la pose del momento a la de 0°, en que está la forma. */
  readonly deCero: Matrix4;
}

export interface Molde {
  readonly quieto: BufferGeometry | null;
  readonly bloques: readonly Bloque[];
  readonly copias: readonly Copias[];
  readonly huesos: { readonly geometria: BufferGeometry; readonly cuerpos: readonly Cuerpo[]; readonly deCero: readonly Matrix4[] } | null;
  readonly resortes: { readonly geometria: BufferGeometry; readonly malla: InstancedMesh } | null;
  /** La caja de todo, en el marco del molde, con el motor a 0°. */
  readonly caja: Box3;
  readonly esfera: Sphere;
  /** Llamadas y triángulos en un cuadro, con la sombra del bloque y el humo (lo más que llega a gastar). */
  readonly llamadas: number;
  readonly triangulos: number;
  /** Los triángulos del motor suelto, y cuánto se alejó la forma para caber, en mm; 0: con todo su detalle. */
  readonly triangulosDeAntes: number;
  readonly errorMm: number;
  /** Pone las guías como van a esos grados. */
  posar(grados: number, rpm: number): void;
  liberar(): void;
}

const contar = (g: BufferGeometry): number => Math.floor((g.getIndex()?.count ?? g.getAttribute('position').count) / 3);

/** Una huella de la forma: dos mallas con la misma son copias. */
function huella(g: BufferGeometry): string {
  const p = g.getAttribute('position');
  let h = 2166136261;
  for (let i = 0; i < p.count; i++) for (const x of [p.getX(i), p.getY(i), p.getZ(i)]) h = Math.imul(h ^ Math.round(x * 2e4), 16777619);
  return `${p.count}:${contar(g)}:${h >>> 0}`;
}

const iguales = (a: Matrix4, b: Matrix4, tol = 2e-5): boolean => a.elements.every((x, i) => Math.abs(x - b.elements[i]!) < tol);
const redonda = (m: Matrix4): string => m.elements.map((x) => Math.round(x * 2000) || 0).join();

/** Una malla del motor suelto, con dónde está a 0°. */
interface Suelta {
  o: Mesh;
  cero: Matrix4;
  color: string;
  forma: string;
  vidrio: boolean;
  /** Cuánto se corre desde 0° en cada mirada. */
  corre: Matrix4[];
}

/** Una malla puesta en el marco de la forma que se está armando. */
interface Puesta {
  s: Suelta;
  matriz: Matrix4;
  hueso: number;
}

/**
 * Un resorte con cuatro veces menos triángulos: en vez de un tubo enroscado, una cinta con el mismo radio, el mismo paso y el mismo grueso. null si no es un tubo simple (los dobles y los de aire).
 * Los resortes son lo que más gasta: 320 triángulos cada uno, y un motor grande lleva cerca de cien.
 */
export function resorteDeCinta(g: BufferGeometry): BufferGeometry | null {
  const { path, tubularSegments: n, radius } = ((g as Partial<TubeGeometry>).parameters ?? {}) as Partial<TubeGeometry['parameters']>;
  if (!path || !n || !radius) return null;
  const [pos, nor, ind]: number[][] = [[], [], []];
  for (let i = 0; i <= n; i++) {
    const p = path.getPointAt(i / n);
    const l = Math.hypot(p.x, p.z) || 1;
    for (const s of [-1, 1]) {
      pos!.push(p.x, p.y + s * radius, p.z);
      nor!.push(p.x / l, 0, p.z / l);
    }
    if (i < n) ind!.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  }
  const r = new BufferGeometry();
  r.setAttribute('position', new BufferAttribute(new Float32Array(pos!), 3));
  r.setAttribute('normal', new BufferAttribute(new Float32Array(nor!), 3));
  return r.setIndex(ind!);
}

const BLANCO = new Color(1, 1, 1);
/** El color de una malla. El taller de motores aclara el de los metales pulidos para que su reflejo se vea; aquí no hay reflejos de metal y va el de siempre. */
function colorDe(m: MeshStandardMaterial): Color {
  const c = m.color.clone();
  return m.metalness > METAL_PULIDO ? c.lerp(BLANCO, -ACLARA / (1 - ACLARA)) : c;
}

/** Junta mallas en una sola forma, con su color por vértice y, si van con huesos, a cuál sigue cada vértice. */
function fundir(partes: readonly Puesta[], formaDe: (s: Suelta) => BufferGeometry, conHuesos = false): BufferGeometry {
  const formas = partes.map((p) => formaDe(p.s));
  const vertices = formas.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const indices = formas.reduce((n, g) => n + contar(g) * 3, 0);
  const [pos, nor, col] = [new Float32Array(vertices * 3), new Float32Array(vertices * 3), new Float32Array(vertices * 3)];
  const hueso = conHuesos ? new Uint16Array(vertices * 4) : null;
  const peso = conHuesos ? new Uint8Array(vertices * 4) : null;
  const ind = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const v = new Vector3();
  const deNormal = new Matrix3();
  let [o, k] = [0, 0];
  partes.forEach(({ s, matriz, hueso: cual }, q) => {
    const g = formas[q]!;
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const color = colorDe(s.o.material as MeshStandardMaterial);
    deNormal.getNormalMatrix(matriz);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matriz).toArray(pos, (o + i) * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(deNormal).normalize().toArray(nor, (o + i) * 3);
      color.toArray(col, (o + i) * 3);
      if (hueso) {
        hueso[(o + i) * 4] = cual;
        peso![(o + i) * 4] = 255;
      }
    }
    const indice = g.getIndex();
    // Una malla reflejada se recorre al revés, para que sus caras sigan mirando afuera.
    const reves = matriz.determinant() < 0;
    for (let i = 0, t = contar(g) * 3; i < t; i++) {
      const j = reves ? i - (i % 3) + (2 - (i % 3)) : i;
      ind[k++] = o + (indice ? indice.getX(j) : j);
    }
    o += p.count;
  });
  const r = new BufferGeometry();
  r.setAttribute('position', new BufferAttribute(pos, 3));
  r.setAttribute('normal', new BufferAttribute(nor, 3));
  r.setAttribute('color', new BufferAttribute(col, 3));
  if (hueso) {
    r.setAttribute('skinIndex', new BufferAttribute(hueso, 4));
    r.setAttribute('skinWeight', new BufferAttribute(peso!, 4, true));
  }
  r.setIndex(new BufferAttribute(ind, 1));
  return r;
}

const SIN_FORMA = new BufferGeometry();

/** ¿Se dibuja? Las cámaras del rotor solo existen mientras el taller de motores las pinta, y el fuego va apagado. */
function seVe(o: Object3D): boolean {
  for (let x: Object3D | null = o; x; x = x.parent) if (!x.visible) return false;
  const m = o as Mesh;
  const p = m.geometry.getAttribute('position');
  if (!p || p.count === 0) return false;
  m.geometry.computeBoundingSphere();
  return m.geometry.boundingSphere!.radius > 0;
}

/**
 * Arma el molde de a pasos: entre uno y otro, quien lo pide puede soltar el hilo. `dibujar`: el motor suelto del taller de motores, abierto (así se sabe qué es el bloque).
 * El primer paso (armar el motor suelto) no se puede partir.
 */
export function* armarMolde(dibujar: () => MotorDibujado): Generator<void, Molde> {
  const motor = dibujar();
  yield;
  let listo = false;
  try {
    const raiz = motor.grupo;
    const posar = (grados: number, rpm: number): void => {
      motor.poner(grados, rpm);
      raiz.updateMatrixWorld(true);
    };
    posar(0, 0);
    const sueltas: Suelta[] = [];
    let malla: InstancedMesh | null = null;
    raiz.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !seVe(m)) return;
      if (m instanceof InstancedMesh) return void (malla = m);
      const material = m.material as MeshStandardMaterial;
      sueltas.push({ o: m, cero: m.matrixWorld.clone(), color: material.color.getHexString(), forma: huella(m.geometry), vidrio: material.opacity < 1, corre: [] });
    });
    const resorte = malla as InstancedMesh | null;
    const invertidas = sueltas.map((s) => s.cero.clone().invert());
    for (const [grados, rpm] of MIRADAS) {
      posar(grados, rpm);
      sueltas.forEach((s, i) => s.corre.push(s.o.matrixWorld.clone().multiply(invertidas[i]!)));
    }
    posar(0, 0);
    yield;

    // — Lo que va siempre junto —
    const quieta = new Matrix4();
    const grupos: { corre: Matrix4[]; son: Suelta[]; vidrio: boolean }[] = [];
    for (const s of sueltas) {
      const g = grupos.find((x) => x.vidrio === s.vidrio && x.corre.every((m, i) => iguales(m, s.corre[i]!)));
      if (g) g.son.push(s);
      else grupos.push({ corre: s.corre, son: [s], vidrio: s.vidrio });
    }
    const esQuieto = (g: (typeof grupos)[number]): boolean => g.corre.every((m) => iguales(m, quieta));
    const clases = new Map<string, Suelta[][]>();
    for (const g of grupos) {
      if (g.vidrio || esQuieto(g)) continue;
      const aLaPrimera = g.son[0]!.cero.clone().invert();
      const clave = [Math.sign(g.son[0]!.cero.determinant()), ...g.son.map((s) => `${s.forma}/${s.color}/${redonda(aLaPrimera.clone().multiply(s.cero))}`)].join('|');
      const l = clases.get(clave);
      if (l) l.push(g.son);
      else clases.set(clave, [g.son]);
    }
    // Las que más triángulos ahorran de repetir van en instancias; lo que no cabe en las llamadas, con los huesos.
    const pesoDe = (l: Suelta[][]): number => (l.length - 1) * l[0]!.reduce((n, s) => n + contar(s.o.geometry), 0);
    const ordenadas = [...clases.values()].sort((a, b) => pesoDe(b) - pesoDe(a));
    const repetidas = ordenadas.filter((l) => l.length >= COPIAS_MIN).slice(0, LLAMADAS_MAX - LLAMADAS_FIJAS);
    const unicas = ordenadas.filter((l) => !repetidas.includes(l)).flat();

    // — Cuánto detalle —
    const veces = new Map<string, { g: BufferGeometry; n: number; escala: number }>();
    for (const s of sueltas) {
      const x = veces.get(s.forma);
      const escala = s.cero.getMaxScaleOnAxis();
      // El bloque se dibuja otra vez para su sombra.
      if (x) x.n += s.vidrio ? 2 : 1;
      else veces.set(s.forma, { g: s.o.geometry, n: s.vidrio ? 2 : 1, escala });
    }
    if (resorte) veces.set('resorte', { g: resorte.geometry, n: resorte.count, escala: raiz.children[0]?.getWorldScale(new Vector3()).x ?? 1 });
    const gasta = (cuantos: (k: string, g: BufferGeometry) => number): number => [...veces].reduce((n, [k, x]) => n + x.n * cuantos(k, x.g), TRIANGULOS_DE_HUMO);
    const triangulosDeAntes = sueltas.reduce((n, s) => n + contar(s.o.geometry), resorte ? resorte.count * contar(resorte.geometry) : 0);
    const aliviadas = new Map<string, Aliviada>();
    let triangulos = gasta((_, g) => contar(g));
    let errorMm = 0;
    if (triangulos > TRIANGULOS_MAX) {
      const r = veces.get('resorte');
      const cinta = r && resorteDeCinta(r.g);
      if (cinta) {
        r.g = cinta;
        triangulos = gasta((_, g) => contar(g));
      }
    }
    if (triangulos > TRIANGULOS_MAX) {
      for (const [k, x] of veces) {
        aliviadas.set(k, new Aliviada(x.g));
        yield;
      }
      for (errorMm of ERRORES_MM) {
        for (const [k, a] of aliviadas) {
          a.hasta(errorMm / 1000 / veces.get(k)!.escala);
          yield;
        }
        triangulos = gasta((k) => aliviadas.get(k)!.triangulos);
        if (triangulos <= TRIANGULOS_MAX) break;
      }
    }
    const formas = new Map([...veces].map(([k, x]) => [k, aliviadas.get(k)?.geometria() ?? x.g]));
    const formaDe = (s: Suelta): BufferGeometry => formas.get(s.forma)!;
    yield;

    // — Fundir —
    const enSuSitio = (son: readonly Suelta[], hueso = 0): Puesta[] => son.map((s) => ({ s, matriz: s.cero, hueso }));
    const cajaDe = (son: readonly Suelta[]): Box3 =>
      son.reduce((c, s) => {
        if (!s.o.geometry.boundingBox) s.o.geometry.computeBoundingBox();
        return c.union(s.o.geometry.boundingBox!.clone().applyMatrix4(s.cero));
      }, new Box3());
    const cuerpo = (son: readonly Suelta[]): Cuerpo => ({ guia: son[0]!.o, caja: cajaDe(son) });
    const deQuieto = grupos.filter((g) => !g.vidrio && esQuieto(g)).flatMap((g) => g.son);
    const quieto = deQuieto.length ? fundir(enSuSitio(deQuieto), formaDe) : null;
    yield;
    const bloques = grupos.filter((g) => g.vidrio).map((g): Bloque => ({ geometria: fundir(enSuSitio(g.son), formaDe), guia: esQuieto(g) ? null : g.son[0]!.o, deCero: g.son[0]!.cero.clone().invert() }));
    const copias: Copias[] = [];
    for (const l of repetidas) {
      const aLaPrimera = l[0]![0]!.cero.clone().invert();
      copias.push({ geometria: fundir(l[0]!.map((s) => ({ s, matriz: aLaPrimera.clone().multiply(s.cero), hueso: 0 })), formaDe), cuerpos: l.map(cuerpo) });
      yield;
    }
    const huesos = unicas.length
      ? { geometria: fundir(unicas.flatMap((son, i) => enSuSitio(son, i)), formaDe, true), cuerpos: unicas.map(cuerpo), deCero: unicas.map((son) => son[0]!.cero.clone().invert()) }
      : null;
    let resortes: Molde['resortes'] = null;
    if (resorte) {
      const g = formas.get('resorte')!;
      const s = { o: resorte, forma: 'resorte' } as unknown as Suelta;
      resortes = { geometria: fundir([{ s, matriz: new Matrix4(), hueso: 0 }], () => g), malla: resorte };
    }
    const caja = cajaDe(sueltas);
    const esfera = caja.getBoundingSphere(new Sphere());
    const geometrias = [quieto, ...bloques.map((b) => b.geometria), ...copias.map((c) => c.geometria), huesos?.geometria, resortes?.geometria].filter((g) => !!g) as BufferGeometry[];
    // Lo que se mueve no sale de la caja del motor: nadie tiene que medirlo vértice por vértice.
    for (const g of geometrias) {
      g.boundingBox = caja.clone();
      g.boundingSphere = esfera.clone();
    }

    // El motor suelto se queda solo con sus guías: sus formas ya no hacen falta.
    const guias = new Set<Object3D>([...bloques.flatMap((b) => b.guia ?? []), ...copias.flatMap((c) => c.cuerpos.map((x) => x.guia)), ...(huesos?.cuerpos.map((x) => x.guia) ?? [])]);
    for (const { o } of sueltas) {
      o.geometry.dispose();
      o.geometry = SIN_FORMA;
      if (!guias.has(o) && !o.children.length) o.removeFromParent();
    }
    if (resorte) {
      resorte.geometry.dispose();
      resorte.geometry = SIN_FORMA;
    }
    for (const a of formas.values()) a.dispose();
    listo = true;
    return {
      quieto,
      bloques,
      copias,
      huesos,
      resortes,
      caja,
      esfera,
      llamadas: (quieto ? 1 : 0) + bloques.length * 2 + copias.length + (huesos ? 1 : 0) + (resortes ? 1 : 0) + 1,
      triangulos,
      triangulosDeAntes,
      errorMm,
      posar,
      liberar: () => {
        motor.liberar();
        for (const g of geometrias) g.dispose();
      },
    };
  } finally {
    // Si falló o se dejó a medias, no queda nada.
    if (!listo) motor.liberar();
  }
}
