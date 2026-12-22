// Nodo `operaciones-malla` (D-95, F11 · BL-T11-OPS-A): la familia de las booleanas sobre `MallaPieza` — unir, restar e intersecar (criterio 13) — y lo que
// comparten con extruir y el boceto: pasar una malla a sólido del CSG y de vuelta, prismas para restar o sumar y la conservación de ids (D-101).
//
// Camino de una booleana: malla (mm enteros) → triángulos en m → `Poligono[]` del CSG propio (`csg.ts`, BSP, BL-T11-CSG) → `booleana` revisada (cerrado,
// sin cruces, un cuerpo) → triángulos → `mallaDeTriangulos` (redondeo al mm, uniones en T, fusión de coplanares) → `conservarIds` (lo que no cambió de
// lugar conserva su id; lo nuevo toma ids desde `siguienteId`). Si el resultado no sirve, el motivo del contrato (`MOTIVO_PARTE_EN_DOS`, …) con su código
// de vista previa; la malla de entrada no cambia nunca. Puro (sin three ni Rapier): se prueba en Node.
import type { Vec3 } from '../../../contratos/comunes';
import type {
  CaraMalla,
  CodigoNoAplica,
  IdCara,
  IdVertice,
  MallaPieza,
  OperacionBooleana,
  PedidoBooleana,
  ResultadoOperacion,
  TipoBooleana,
  VerticeMalla,
  VerticeMm,
} from '../../../contratos/malla';
import { MM_POR_M, codigoDeProblema, volumenMallaMm3 } from '../../../contratos/malla';
import { areaPoligono, booleana, poligono, triangulos, type Poligono } from '../../parametricas/csg';
import { orejas, type P2 } from '../../parametricas/triangular';
import { mallaDeTriangulos, type ResultadoTriangulos } from '../nucleo/convertir';

// — Malla ↔ sólido del CSG —

/**
 * La malla como sólido del CSG, en m: cada cara convexa entera y las no convexas en triángulos (el CSG pide polígonos convexos). Una cara convexa no se parte
 * en triángulos para que el corte no deje vértices sobre una diagonal que, al redondear al mm, quedarían sueltos. Pura.
 */
export function mallaAPoligonos(m: Pick<MallaPieza, 'vertices' | 'caras'>): Poligono[] {
  const k = 1 / MM_POR_M;
  const pos = new Map(m.vertices.map((v) => [v.id, v.p as Vec3]));
  const enM = (p: Vec3): Vec3 => [p[0] * k, p[1] * k, p[2] * k];
  const out: Poligono[] = [];
  for (const c of m.caras) {
    const ps = c.v.map((i) => pos.get(i)!);
    for (const tri of esConvexo(ps) && !estaTorcida(ps) ? [ps] : trianguloPlano(ps)) {
      const pol = poligono(tri.map(enM));
      if (pol) out.push(pol);
    }
  }
  return out;
}

/** Cuánto (mm) puede salirse un vértice del plano de su cara sin partirla: bajo la tolerancia del CSG (`EPS`, 0,01 mm). */
const TORCIDA_MM = 0.005;

/** ¿Algún vértice de la cara se sale de su plano? Pasa en las inclinadas: el redondeo al mm entero los corre hasta medio mm. */
function estaTorcida(ps: readonly Vec3[]): boolean {
  if (ps.length === 3) return false;
  const n = normalPoligono(ps);
  return !!n && ps.some((p) => Math.abs(dot(n, sub(p, ps[0]!))) > TORCIDA_MM);
}

/**
 * Lleva los ids de `antes` a `nueva` (D-101): un vértice en el mismo milímetro que uno de antes conserva su id; una cara con exactamente los mismos
 * vértices (por id, en cualquier giro del orden) conserva el suyo; lo demás toma ids nuevos desde `antes.siguienteId`, en el orden de `nueva`. Así una
 * selección de vértices o caras que no cambiaron sigue valiendo y un id quitado no vuelve con otro significado. Pura.
 */
export function conservarIds(antes: Pick<MallaPieza, 'vertices' | 'caras' | 'siguienteId'>, nueva: MallaPieza): MallaPieza {
  const clave = (p: readonly number[]) => `${p[0]},${p[1]},${p[2]}`;
  const viejoPorLugar = new Map(antes.vertices.map((v) => [clave(v.p), v.id]));
  let siguiente = antes.siguienteId;
  const idV = new Map<IdVertice, IdVertice>();
  const vertices: VerticeMalla[] = nueva.vertices.map((v) => {
    const id = viejoPorLugar.get(clave(v.p)) ?? siguiente++;
    idV.set(v.id, id);
    return { id, p: [...v.p] as VerticeMm };
  });
  // Una cara de antes sigue siendo «la misma» en la cara nueva que contiene todos sus vértices (por id) y mira hacia el mismo lado: el CSG puede sumarle
  // vértices en sus lados (uniones en T con un corte vecino) sin cambiarla. Si se partió, ninguna mitad los tiene todos y la cara pierde su id.
  const pos = new Map(vertices.map((v) => [v.id, v.p as Vec3]));
  const posAntes = new Map(antes.vertices.map((v) => [v.id, v.p as Vec3]));
  const nuevasV = nueva.caras.map((c) => c.v.map((i) => idV.get(i)!));
  const carasDeVertice = new Map<IdVertice, number[]>();
  nuevasV.forEach((v, k) => v.forEach((i) => carasDeVertice.set(i, [...(carasDeVertice.get(i) ?? []), k])));
  const idDeNueva = new Map<number, IdCara>();
  for (const vieja of antes.caras) {
    const nv = normalPoligono(vieja.v.map((i) => posAntes.get(i)!));
    let candidatas = carasDeVertice.get(vieja.v[0]!) ?? [];
    for (const i of vieja.v.slice(1)) {
      const deI = new Set(carasDeVertice.get(i) ?? []);
      candidatas = candidatas.filter((k) => deI.has(k));
    }
    const mejor = candidatas
      .filter((k) => !idDeNueva.has(k))
      .filter((k) => {
        const n = normalPoligono(nuevasV[k]!.map((i) => pos.get(i)!));
        return !!nv && !!n && dot(nv, n) > 0.999;
      })
      .sort((x, y) => nuevasV[x]!.length - nuevasV[y]!.length)[0];
    if (mejor !== undefined) idDeNueva.set(mejor, vieja.id);
  }
  const caras: CaraMalla[] = nuevasV.map((v, k) => ({ id: idDeNueva.get(k) ?? siguiente++, v }));
  return { version: nueva.version, vertices, caras, siguienteId: siguiente };
}

/** Lo que es nuevo en `despues` respecto de `antes` (para `ResultadoOperacion.nuevas`): ids que antes no existían. Pura. */
export function idsNuevos(
  antes: Pick<MallaPieza, 'vertices' | 'caras'>,
  despues: Pick<MallaPieza, 'vertices' | 'caras'>,
): { vertices: IdVertice[]; caras: IdCara[] } {
  const va = new Set(antes.vertices.map((v) => v.id));
  const ca = new Set(antes.caras.map((c) => c.id));
  return { vertices: despues.vertices.filter((v) => !va.has(v.id)).map((v) => v.id), caras: despues.caras.filter((c) => !ca.has(c.id)).map((c) => c.id) };
}

/**
 * La booleana `tipo` entre la malla `base` y un sólido del CSG ya en el marco de la base (en m): la usan Combinar, el hueco que atraviesa y el boceto.
 * Devuelve la malla nueva con los ids conservados, o el motivo con su código. Pura.
 */
export function booleanaConSolido(base: MallaPieza, tipo: TipoBooleana, otra: Poligono[], semillasMm: readonly Vec3[] = []): ResultadoOperacion {
  if (otra.length === 0) return { ok: false, motivo: MOTIVOS_OPS_BOOLEANAS.herramientaVacia, codigo: 'se-cruza' };
  return intentoConSolido(base, tipo, mallaAPoligonos(base), otra, semillasMm);
}

/** Cuántos órdenes de cortes prueba Combinar antes de rendirse. Solo Combinar: es un toque; el hueco y el dibujo se rehacen mientras se arrastra. */
const ORDENES_CSG = 6;
/** Las fallas del cálculo, no de la forma: con otro orden de cortes el mismo pedido puede salir. */
const REINTENTA: ReadonlySet<CodigoNoAplica> = new Set(['malla-abierta', 'caras-cruzadas']);

/**
 * Los mismos polígonos en otro orden (la vuelta 0, como vienen). El árbol del CSG toma sus planos en el orden de la lista: la forma pedida es la misma, pero los
 * cortes caen en otros lugares y no se repite la astilla que dejó el resultado abierto. Repetible: el orden solo depende de la vuelta. Pura.
 */
function enOrden(ps: readonly Poligono[], vuelta: number): Poligono[] {
  const r = [...ps];
  if (vuelta === 0) return r;
  let s = vuelta * 7919;
  for (let i = r.length - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647;
    const j = s % (i + 1);
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

/** Hasta aquí la diferencia de volumen es la del redondeo al mm entero (en caras inclinadas de 500 mm se midió menos de 0,1 mm por cara). */
const CORRIDA_BUENA_MM = 0.1;
/** Más que esto ya no es redondeo: falta o sobra un trozo de la pieza. */
const CORRIDA_MAX_MM = 0.25;

/** Un intento de `booleanaConSolido` con los polígonos en el orden dado. Pura. */
function intentoConSolido(base: MallaPieza, tipo: TipoBooleana, propios: Poligono[], otra: Poligono[], semillasMm: readonly Vec3[]): ResultadoOperacion {
  const r = booleana(tipo, propios, otra);
  if (!r.ok) return { ok: false, motivo: r.motivo, ...(r.codigo ? { codigo: r.codigo } : {}) };
  // BL-T11-NUCLEO2: el núcleo ya resuelve las uniones en T en decimales; `sinAstillas` (que redondea al mm antes) queda para lo que el núcleo no acepta.
  // BL-VR-26: ni para lo que acepta deformado. Al cerrar las astillas, el núcleo podía dar una malla válida con hasta 4 % menos de volumen que el corte.
  const areaMm2 = r.poligonos.reduce((s, p) => s + areaPoligono(p), 0) * MM_POR_M ** 2;
  /** Cuánto se movieron en promedio las caras al pasar a malla, en mm; infinito si no hay malla. */
  const corridaMm = (x: ResultadoTriangulos) => (x.ok ? Math.abs(volumenMallaMm3(x.malla) - r.volumen * MM_POR_M ** 3) / areaMm2 : Infinity);
  let m = mallaDeTriangulos(triangulos(r.poligonos));
  if (corridaMm(m) > CORRIDA_BUENA_MM) {
    const otroCamino = mallaDeTriangulos(sinAstillas(triangulos(r.poligonos), [...base.vertices.map((v) => v.p as Vec3), ...semillasMm]));
    if (!m.ok || corridaMm(otroCamino) < corridaMm(m)) m = otroCamino;
  }
  if (!m.ok) {
    const codigo = m.problema ? codigoDeProblema(m.problema) : null;
    return { ok: false, motivo: m.motivo, ...(m.problema ? { problema: m.problema } : {}), ...(codigo ? { codigo } : {}) };
  }
  if (corridaMm(m) > CORRIDA_MAX_MM) return { ok: false, motivo: MOTIVOS_OPS_BOOLEANAS.deformada, codigo: 'malla-abierta' };
  const malla = conservarIds(base, m.malla);
  return { ok: true, malla, nuevas: idsNuevos(base, malla) };
}

/** A qué distancia (mm) de una arista un vértice cuenta como «sobre ella»: la del arreglo de uniones en T del núcleo (`convertir.ts`). */
export const ASTILLA_MM = 0.9;
/** Vértices del CSG a menos de esto (mm) se sueldan en uno antes de pasar a malla: el ruido de redondear al mm en cortes inclinados. */
export const SOLDAR_CORTE_MM = 1.5;
/** Vueltas máximas del arreglo de uniones en T (cada vuelta parte las aristas que tienen vértices encima). */
const VUELTAS_UNIONES_T = 24;
/** Hasta qué distancia (mm) el vértice de una astilla se colapsa en la punta más cercana de su arista en vez de partirla. */
export const COLAPSAR_MM = 4;
/** … o a una fracción del largo de la arista (casi en línea con ella), hasta `COLAPSAR_MAX_MM`. */
export const COLAPSAR_RELATIVO = 0.25;
export const COLAPSAR_MAX_MM = 20;

/**
 * Limpia la sopa de triángulos que deja el CSG antes de pasarla a `mallaDeTriangulos` (en m; devuelve triángulos en m con vértices en mm enteros):
 * 1. redondea al mm y suelda los vértices a menos de `SOLDAR_CORTE_MM` (*vertex clustering*), con prioridad para los de las mallas de entrada (`semillasMm`);
 * 2. arregla las uniones en T con la misma regla que el núcleo pero sin sus trampas (*T-junction resolution*): un vértice a `ASTILLA_MM` o menos de una
 *    arista que no es suya parte esa arista en todos los triángulos que la tienen (se retriangulan en abanico desde su vértice de enfrente), y un
 *    triángulo cuyo propio vértice cae sobre su arista de enfrente (una astilla) se quita: sus vecinos cierran el hueco. Se repite hasta que no queda
 *    ninguno. Así el arreglo del núcleo ya no encuentra nada que meter en una cara (cuando lo hace con una astilla, mete el vértice en su propia arista o
 *    en las dos de una esquina y la cara sale con un vértice repetido: «la forma no es una malla de caras válida»).
 * Pura.
 */
export function sinAstillas(tris: readonly (readonly Vec3[])[], semillasMm: readonly Vec3[] = []): [Vec3, Vec3, Vec3][] {
  // 1. Soldadura.
  const celda = SOLDAR_CORTE_MM;
  const celdas = new Map<string, number[]>();
  const pos: Vec3[] = [];
  const soldar = (q: Vec3): number => {
    const c = q.map((x) => Math.floor(x / celda));
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const r of celdas.get(`${c[0]! + i},${c[1]! + j},${c[2]! + k}`) ?? []) {
            const d = sub(pos[r]!, q);
            if (dot(d, d) <= celda * celda) return r;
          }
    const clave = c.join(',');
    celdas.set(clave, [...(celdas.get(clave) ?? []), pos.length]);
    pos.push(q);
    return pos.length - 1;
  };
  const aMm = (p: Vec3): Vec3 => [Math.round(p[0] * MM_POR_M) || 0, Math.round(p[1] * MM_POR_M) || 0, Math.round(p[2] * MM_POR_M) || 0];
  for (const p of semillasMm) soldar([p[0], p[1], p[2]]);
  let caras: number[][] = [];
  for (const t of tris) {
    const c = t.map((p) => soldar(aMm(p as Vec3)));
    if (new Set(c).size === 3) caras.push(c);
  }

  // 2. Uniones en T.
  const tol2 = ASTILLA_MM * ASTILLA_MM;
  for (let vuelta = 0; vuelta < VUELTAS_UNIONES_T; vuelta++) {
    const usados = [...new Set(caras.flat())].sort((a, b) => pos[a]![0] - pos[b]![0]);
    const xs = usados.map((i) => pos[i]![0]);
    const desde = (x: number) => {
      let lo = 0;
      let hi = xs.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (xs[m]! < x) lo = m + 1;
        else hi = m;
      }
      return lo;
    };
    const cortes = new Map<string, number[]>();
    const sobre = (a: number, b: number): number[] => {
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      const hecho = cortes.get(k);
      if (hecho) return a < b ? hecho : [...hecho].reverse();
      const [p, q] = a < b ? [a, b] : [b, a];
      const pa = pos[p]!;
      const d = sub(pos[q]!, pa);
      const l2 = dot(d, d);
      const r: { i: number; t: number }[] = [];
      for (let j = desde(Math.min(pa[0], pos[q]![0]) - ASTILLA_MM); j < usados.length && xs[j]! <= Math.max(pa[0], pos[q]![0]) + ASTILLA_MM; j++) {
        const i = usados[j]!;
        if (i === p || i === q) continue;
        const ap = sub(pos[i]!, pa);
        const t = dot(ap, d) / l2;
        if (t <= 1e-9 || t >= 1 - 1e-9) continue;
        const c = cross(ap, d);
        if (dot(c, c) / l2 > tol2) continue;
        r.push({ i, t });
      }
      const lista = r.sort((x, y) => x.t - y.t).map((x) => x.i);
      cortes.set(k, lista);
      return a < b ? lista : [...lista].reverse();
    };
    // Primero las astillas cortas: su vértice de enfrente se colapsa en la punta más cercana de la arista (*edge collapse*) si está a `COLAPSAR_MM` o
    // menos; así una cadena de puntos casi en línea (un corte inclinado redondeado al mm) se vuelve un solo lado en vez de partirse una y otra vez.
    const destino = new Map<number, number>();
    for (const c of caras)
      for (let k = 0; k < 3; k++) {
        const a = c[k]!;
        const b = c[(k + 1) % 3]!;
        const v = c[(k + 2) % 3]!;
        if (!sobre(a, b).includes(v) || destino.has(v)) continue;
        const da = Math.hypot(...sub(pos[v]!, pos[a]!));
        const db = Math.hypot(...sub(pos[v]!, pos[b]!));
        const [cerca, d] = da <= db ? [a, da] : [b, db];
        const largo = Math.hypot(...sub(pos[a]!, pos[b]!));
        if (d <= Math.max(COLAPSAR_MM, Math.min(COLAPSAR_MAX_MM, largo * COLAPSAR_RELATIVO)) && !destino.has(cerca) && ![...destino.values()].includes(v))
          destino.set(v, cerca);
      }
    if (destino.size > 0) {
      caras = caras.map((c) => c.map((i) => destino.get(i) ?? i)).filter((c) => new Set(c).size === 3);
      continue;
    }
    let cambio = false;
    const nuevas: number[][] = [];
    for (const c of caras) {
      const partes = [0, 1, 2].map((k) => sobre(c[k]!, c[(k + 1) % 3]!));
      if (partes.every((x) => x.length === 0)) {
        nuevas.push(c);
        continue;
      }
      cambio = true;
      // Astilla: un vértice del triángulo cae sobre su arista de enfrente. Se quita; los vecinos parten sus aristas y cierran el hueco.
      if (partes.some((x, k) => x.includes(c[(k + 2) % 3]!))) continue;
      // El polígono con los vértices sobre sus lados, en abanico desde una esquina sin cortes en sus dos lados si la hay.
      let poli: number[] = [];
      for (let k = 0; k < 3; k++) poli.push(c[k]!, ...partes[k]!);
      // Un vértice junto a una esquina cae sobre los dos lados de la esquina: el polígono queda «x, esquina, x» (una púa). Se quita la púa: la esquina
      // queda entre las dos vecinas, que se emparejan entre ellas por la arista x–esquina.
      poli = sinPuas(poli);
      if (poli.length < 3 || new Set(poli).size !== poli.length) continue;
      const esquina = [0, 1, 2].find((k) => partes[k]!.length === 0 && partes[(k + 2) % 3]!.length === 0 && poli.includes(c[k]!));
      if (esquina !== undefined) {
        const inicio = poli.indexOf(c[esquina]!);
        const rot = [...poli.slice(inicio), ...poli.slice(0, inicio)];
        for (let k = 1; k + 1 < rot.length; k++) nuevas.push([rot[0]!, rot[k]!, rot[k + 1]!]);
      } else {
        for (const t of trianguloPlano(poli.map((i) => pos[i]!))) nuevas.push(t.map((p) => poli.find((i) => pos[i] === p)!));
      }
    }
    caras = nuevas;
    if (!cambio) break;
  }
  return caras.map((c) => c.map((i) => [pos[i]![0] / MM_POR_M, pos[i]![1] / MM_POR_M, pos[i]![2] / MM_POR_M] as Vec3) as [Vec3, Vec3, Vec3]);
}

/** Quita las púas «x, y, x» de un polígono cerrado (y se va con su vuelta). Pura. */
export function sinPuas(poli: readonly number[]): number[] {
  let p = [...poli];
  for (let cambio = true; cambio && p.length >= 3; ) {
    cambio = false;
    for (let i = 0; i < p.length; i++) {
      const n = p.length;
      if (p[i] === p[(i + 2) % n]) {
        // Quita y (i + 1) y la segunda x (i + 2).
        const quitar = new Set([(i + 1) % n, (i + 2) % n]);
        p = p.filter((_, k) => !quitar.has(k));
        cambio = true;
        break;
      }
    }
  }
  return p;
}

export const MOTIVOS_OPS_BOOLEANAS = {
  herramientaVacia: 'la otra pieza no tiene forma para combinar',
  deformada: 'la pieza saldría deformada: muévela un poco e intenta otra vez',
  tipo: 'esa combinación no existe: unir, restar o intersecar',
} as const;

/**
 * `OperacionBooleana` del contrato (criterio 13): unir, restar o intersecar la `otra` malla (ya en el marco de la base, mm enteros) con la base. Si el
 * resultado no sirve, no se aplica y dice por qué: «la resta parte la pieza en dos» (`parte-en-dos`), las piezas no se tocan (`se-cruza`), la intersección
 * queda vacía (`no-cabe`), el resultado queda abierto o se cruza. Pura.
 */
export const operarBooleana: OperacionBooleana = (base: MallaPieza, pedido: PedidoBooleana): ResultadoOperacion => {
  if (pedido.tipo !== 'unir' && pedido.tipo !== 'restar' && pedido.tipo !== 'intersecar') return { ok: false, motivo: MOTIVOS_OPS_BOOLEANAS.tipo };
  const propios = mallaAPoligonos(base);
  const otra = mallaAPoligonos(pedido.otra);
  if (otra.length === 0) return { ok: false, motivo: MOTIVOS_OPS_BOOLEANAS.herramientaVacia, codigo: 'se-cruza' };
  const semillas = pedido.otra.vertices.map((v) => v.p as Vec3);
  const primero = intentoConSolido(base, pedido.tipo, propios, otra, semillas);
  let r = primero;
  for (let vuelta = 1; vuelta < ORDENES_CSG && !r.ok && r.codigo && REINTENTA.has(r.codigo); vuelta++) {
    r = intentoConSolido(base, pedido.tipo, enOrden(propios, vuelta), enOrden(otra, vuelta), semillas);
  }
  // Sin ninguno que sirva, el motivo es el del primer intento; una falla de la forma (la parte en dos, no se tocan) sí se dice como salió.
  return r.ok || (r.codigo && !REINTENTA.has(r.codigo)) ? r : primero;
};

// — Prismas —

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Un prisma recto como sólido del CSG, en m: el contorno `contornoMm` (plano, 3 o más puntos, en mm, convexo o no, sin cruces) barrido por `vectorMm`.
 * El contorno puede venir en cualquier sentido: se ordena para que el sólido mire hacia afuera. Las tapas se triangulan por orejas. Vacío si el contorno no
 * tiene área o el vector no sale de su plano. Pura.
 */
export function prismaPoligonos(contornoMm: readonly Vec3[], vectorMm: Vec3): Poligono[] {
  if (contornoMm.length < 3) return [];
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < contornoMm.length; i++) {
    const a = contornoMm[i]!;
    const b = contornoMm[(i + 1) % contornoMm.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const altura = dot(n, vectorMm);
  if (Math.hypot(...n) < 1e-9 || Math.abs(altura) < 1e-9) return [];
  // Abajo: el contorno con su normal contra el vector (mira hacia afuera del prisma por abajo).
  const abajo = altura > 0 ? [...contornoMm].reverse() : [...contornoMm];
  const arriba = abajo.map((p) => [p[0] + vectorMm[0], p[1] + vectorMm[1], p[2] + vectorMm[2]] as Vec3).reverse();
  const k = 1 / MM_POR_M;
  const enM = (p: Vec3): Vec3 => [p[0] * k, p[1] * k, p[2] * k];
  const out: Poligono[] = [];
  const tapa = (ps: Vec3[]) => {
    for (const tri of esConvexo(ps) ? [ps] : trianguloPlano(ps)) {
      const pol = poligono(tri.map(enM));
      if (pol) out.push(pol);
    }
  };
  tapa(abajo);
  tapa(arriba);
  // Lados: el lado de abajo i→i+1 recorrido al revés por la pared (para que la arista sea compartida en sentidos opuestos).
  const N = abajo.length;
  for (let i = 0; i < N; i++) {
    const a = abajo[i]!;
    const b = abajo[(i + 1) % N]!;
    const a2: Vec3 = [a[0] + vectorMm[0], a[1] + vectorMm[1], a[2] + vectorMm[2]];
    const b2: Vec3 = [b[0] + vectorMm[0], b[1] + vectorMm[1], b[2] + vectorMm[2]];
    // Una pared es un paralelogramo plano y convexo: va entera (un triángulo cruzado dejaría vértices sueltos al redondear al mm).
    const pol = poligono([b, a, a2, b2].map(enM));
    if (pol) out.push(pol);
  }
  return out;
}

/** ¿Es convexo el polígono plano (todos los giros hacia el mismo lado de su normal)? Pura. */
export function esConvexo(ps: readonly Vec3[]): boolean {
  const n = normalPoligono(ps);
  if (!n) return false;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    const c = ps[(i + 2) % ps.length]!;
    if (dot(cross(sub(b, a), sub(c, b)), n) < -1e-9) return false;
  }
  return true;
}

/** Triángulos de un polígono plano (orejas sobre el plano de su eje dominante; abanico si no se puede), con el frente del polígono. Pura. */
export function trianguloPlano(ps: readonly Vec3[]): Vec3[][] {
  if (ps.length === 3) return [[...ps]];
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
  const [u, w] = ax === 0 ? [1, 2] : ax === 1 ? [2, 0] : [0, 1];
  const signo = n[ax]! >= 0 ? 1 : -1;
  const pts: P2[] = ps.map((p) => [p[u]!, p[w]! * signo]);
  const tris = orejas(
    pts,
    ps.map((_, i) => i),
  );
  if (tris) return tris.map((t) => [ps[t[0]]!, ps[t[1]]!, ps[t[2]]!]);
  const out: Vec3[][] = [];
  for (let i = 1; i + 1 < ps.length; i++) out.push([ps[0]!, ps[i]!, ps[i + 1]!]);
  return out;
}

/** La normal unitaria (Newell) de un polígono, o null si no tiene área. Pura. */
export function normalPoligono(ps: readonly Vec3[]): Vec3 | null {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!;
    const b = ps[(i + 1) % ps.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(...n);
  return l < 1e-9 ? null : [n[0] / l, n[1] / l, n[2] / l];
}

/** ¿Se cruzan dos lados de un contorno 2D (sin contar los vecinos)? Pura. */
export function contornoSeCruza(pts: readonly P2[]): boolean {
  const N = pts.length;
  const orient = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < N; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % N]!;
    for (let j = i + 1; j < N; j++) {
      if (j === i || (j + 1) % N === i || (i + 1) % N === j) continue;
      const c = pts[j]!;
      const d = pts[(j + 1) % N]!;
      const o1 = orient(a, b, c);
      const o2 = orient(a, b, d);
      const o3 = orient(c, d, a);
      const o4 = orient(c, d, b);
      if (o1 * o2 < 0 && o3 * o4 < 0) return true;
      // Toques en un punto (colineales que se solapan o un vértice sobre otro lado) también rompen el contorno.
      const sobre = (p: P2, q: P2, r: P2) =>
        Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
      if ((o1 === 0 && sobre(a, b, c)) || (o2 === 0 && sobre(a, b, d)) || (o3 === 0 && sobre(c, d, a)) || (o4 === 0 && sobre(c, d, b))) return true;
    }
  }
  return false;
}

export { cross as productoCruz, dot as productoPunto, sub as restaVec };
