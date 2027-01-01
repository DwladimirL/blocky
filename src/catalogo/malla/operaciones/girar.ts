// Nodo `operaciones-malla`: girar un perfil alrededor de un eje (*revolve*). Un contorno cerrado dibujado en un plano y una recta de ese mismo plano dan un
// sólido de vuelta entera (un rin, una polea, un cono) o de una parte de vuelta. Sirve de pieza nueva o para sumarlo o quitarlo de una pieza.
//
// Los radios se agrandan apenas para que el polígono de `lados` lados encierre la misma área que el círculo (como los huecos redondos): el volumen, y con él la
// masa, queda cerca del de la forma redonda (lo que se aparta es el redondeo al mm de cada vértice). El resultado pasa por `mallaDeTriangulos`: mm enteros, cerrado, sin cruces y dentro del tope de triángulos. Puro.
import type { Vec3 } from '../../../contratos/comunes';
import type { MallaPieza, ResultadoOperacion, TipoBooleana, VerticeMm } from '../../../contratos/malla';
import { codigoDeProblema, redondearMm, volumenMallaMm3 } from '../../../contratos/malla';
import type { PlanoCara, PuntoCara } from '../../../contratos/rasgos';
import { CURVO_CHICO_MM, LADOS_CURVO, LADOS_CURVO_CHICO, problemaDeContornoCara } from '../../../contratos/rasgos';
import { radioEquivalente } from '../../parametricas/csg';
import { mallaDeTriangulos } from '../nucleo/convertir';
import { TOPE_CONVEXOS_MALLA, TOPE_TRIANGULOS_MALLA } from '../nucleo/topes';
import { cross, dot, sub } from '../rasgos/cara';
import { ejeVDe, puntoDeCara } from '../rasgos/formas';
import { esConvexo, operarBooleana, trianguloPlano } from './booleanas';
import { juntarConvexos } from './juntar-convexos';

export interface PedidoGirarPerfil {
  /** El plano donde está dibujado el perfil, en el marco de la pieza. */
  plano: PlanoCara;
  /** El perfil cerrado, en mm del plano, sin repetir el primer punto. En cualquier sentido. */
  perfilMm: PuntoCara[];
  /** El eje: un punto suyo y hacia dónde va, los dos en el plano del perfil. El perfil puede apoyarse en él, no cruzarlo. */
  eje: { puntoMm: PuntoCara; direccion: PuntoCara };
  /** Cuánto gira, de 1 a 360 (vuelta entera, por defecto). Positivo por la regla de la mano derecha alrededor del eje. */
  grados?: number;
  /** Lados por vuelta entera. Sin él, los de un contorno curvo, o menos si no caben en el tope de triángulos (y lo avisa). */
  lados?: number;
}

/** Girar un perfil sobre una pieza: sumarlo (`unir`), quitarlo (`restar`) o dejar lo común (`intersecar`). El plano, en el marco de la pieza. */
export interface PedidoGirarEnPieza extends PedidoGirarPerfil {
  tipo: TipoBooleana;
}

export const LADOS_GIRO_MIN = 3;
export const LADOS_GIRO_MAX = 128;
/** Sin `lados`, no se baja de aquí para que quepa: con menos ya no parece redondo. */
const LADOS_AUTO_MIN = 12;
/** Un punto del perfil a menos de esto del eje (mm) está sobre el eje. */
const EN_EL_EJE_MM = 0.5;

export const MOTIVOS_GIRAR = {
  numeros: 'el giro necesita números de mm y grados',
  eje: 'el eje necesita una dirección',
  grados: 'el giro va de 1° a 360°',
  lados: `los lados van de ${LADOS_GIRO_MIN} a ${LADOS_GIRO_MAX}`,
  cruzaEje: 'el perfil cruza el eje: tiene que quedar de un solo lado',
  tocaEnPunto: 'el perfil toca el eje en un solo punto: sepáralo o apóyalo con un lado',
  muchos: 'el perfil tiene demasiados puntos para girarlo',
} as const;

const finitos = (...x: unknown[]) => x.every((n) => typeof n === 'number' && Number.isFinite(n));
const no = (motivo: string): Extract<ResultadoOperacion, { ok: false }> => ({ ok: false, motivo });

interface Giro {
  /** Distancia de cada punto del perfil al eje, en mm (0 si está sobre él). */
  radio: number[];
  entera: boolean;
  lados: number;
  ideal: number;
  pasos: number;
  /** Un punto del eje, en mm. */
  o: Vec3;
  /** Los puntos del perfil después de `paso` pasos, en mm con decimales. */
  anillo: (paso: number) => Vec3[];
  /** Los que se prueban si con este la malla no sale. */
  otros?: Giro[];
}

/** Revisa el pedido y prepara los puntos. */
function prepararGiro(pedido: PedidoGirarPerfil): Giro | Extract<ResultadoOperacion, { ok: false }> {
  const { plano, perfilMm, eje } = pedido;
  const grados = pedido.grados ?? 360;
  const mal = problemaDeContornoCara(perfilMm);
  if (mal) return no(`el perfil ${mal}`);
  if (!finitos(grados, ...eje.puntoMm, ...eje.direccion)) return no(MOTIVOS_GIRAR.numeros);
  if (grados < 1 || grados > 360) return no(MOTIVOS_GIRAR.grados);
  const largo = Math.hypot(...eje.direccion);
  if (largo < 1e-9) return no(MOTIVOS_GIRAR.eje);
  if (pedido.lados !== undefined && !(Number.isInteger(pedido.lados) && pedido.lados >= LADOS_GIRO_MIN && pedido.lados <= LADOS_GIRO_MAX)) return no(MOTIVOS_GIRAR.lados);
  const entera = grados === 360;

  // Cada punto del perfil: a qué altura del eje está y a qué distancia, con el perfil siempre del lado positivo.
  const [du, dv] = [eje.direccion[0] / largo, eje.direccion[1] / largo];
  const altura = perfilMm.map(([u, v]) => (u - eje.puntoMm[0]) * du + (v - eje.puntoMm[1]) * dv);
  let radio = perfilMm.map(([u, v]) => (u - eje.puntoMm[0]) * dv - (v - eje.puntoMm[1]) * du).map((r) => (Math.abs(r) < EN_EL_EJE_MM ? 0 : r));
  if (radio.some((r) => r > 0) && radio.some((r) => r < 0)) return no(MOTIVOS_GIRAR.cruzaEje);
  const lado = radio.some((r) => r < 0) ? -1 : 1;
  radio = radio.map((r) => Math.abs(r));
  const n = radio.length;
  // En una vuelta entera, un punto suelto en el eje junta dos hojas de la superficie en un vértice: no es un sólido.
  if (entera && radio.some((r, i) => r === 0 && radio[(i + 1) % n]! > 0 && radio[(i + n - 1) % n]! > 0)) return no(MOTIVOS_GIRAR.tocaEnPunto);

  const pasosDe = (l: number) => Math.max(1, Math.ceil((l * grados) / 360 - 1e-9));
  const porPaso = radio.reduce((s, r, i) => s + (r > 0 ? 1 : 0) + (radio[(i + 1) % n]! > 0 ? 1 : 0), 0);
  const cuenta = (l: number) => pasosDe(l) * porPaso + (entera ? 0 : 2 * (n - 2));
  const ideal = 2 * Math.max(...radio) < CURVO_CHICO_MM ? LADOS_CURVO_CHICO : LADOS_CURVO;
  let lados = pedido.lados ?? ideal;
  if (pedido.lados === undefined) while (lados > LADOS_AUTO_MIN && cuenta(lados) > TOPE_TRIANGULOS_MALLA) lados--;
  if (cuenta(lados) > TOPE_TRIANGULOS_MALLA) {
    return { ok: false, motivo: `${MOTIVOS_GIRAR.muchos}: ${cuenta(lados)} triángulos, el tope es ${TOPE_TRIANGULOS_MALLA}`, problema: 'tope', codigo: 'no-cabe' };
  }
  const pasos = pasosDe(lados);
  // Por debajo de tres lados por vuelta el factor no tiene sentido; un arco corto en un solo paso cuenta como el lado que es.
  const k = radioEquivalente(1, 360 / (grados / pasos));

  // El eje y las dos direcciones del giro en el marco de la pieza: a × e1 = e2.
  const w = ejeVDe(plano);
  const enPieza = (u: number, v: number): Vec3 => [0, 1, 2].map((i) => plano.ejeU[i]! * u + w[i]! * v) as Vec3;
  const a = enPieza(du, dv);
  const e1 = enPieza(dv * lado, -du * lado);
  const e2 = cross(a, e1);
  const o = puntoDeCara(plano, eje.puntoMm);
  const anilloDe = (radio: readonly number[], altura: readonly number[]) => (paso: number): Vec3[] => {
    const g = entera && paso === pasos ? 0 : (((grados * paso) / pasos) * Math.PI) / 180;
    const [c, s] = [Math.cos(g), Math.sin(g)];
    return radio.map((r, i) => [0, 1, 2].map((e) => o[e]! + a[e]! * altura[i]! + (e1[e]! * c + e2[e]! * s) * r * k) as Vec3);
  };
  const giro = { radio, entera, lados, ideal, pasos, o };
  const tal = { ...giro, anillo: anilloDe(radio, altura) };

  // Al llevar cada vértice al mm entero, un perfil chico engorda o adelgaza (una rosca de 10 mm, hasta un 15 %). Si se aparta de su volumen (*Pappus*: área × lo que recorre su centro), el perfil
  // crece o se achica unas décimas alrededor de su centro hasta dar con uno que redondea bien. Los que ya quedan bien no se tocan.
  const [area, cr, ca] = centroide(radio, altura);
  const pide = (Math.abs(area) * cr * grados * Math.PI) / 180;
  const falla = (g: Giro) => Math.abs(volumenAlMm(g) / pide - 1);
  if (!(pide > 0)) return tal;
  const deEste = falla(tal);
  if (deEste <= DESVIO_SIN_AJUSTE) return tal;
  const sirven: { g: Giro; e: number }[] = [];
  const tam = Math.max(...radio.map((r, i) => Math.hypot(r - cr, altura[i]! - ca)));
  for (const [dr, da] of AJUSTES_MM) {
    const [sr, sa] = [1 + dr / tam, 1 + da / tam];
    // Lo que se apoya en el eje sigue en él, y nada lo cruza.
    const rs = radio.map((r) => (r === 0 ? 0 : cr + (r - cr) * sr));
    if (sr <= 0 || sa <= 0 || rs.some((r, i) => radio[i]! > 0 && r < EN_EL_EJE_MM)) continue;
    const g = { ...giro, radio: rs, anillo: anilloDe(rs, altura.map((h) => ca + (h - ca) * sa)) };
    const e = falla(g);
    if (e < deEste) sirven.push({ g, e });
    if (sirven.filter((x) => x.e <= DESVIO_SIN_AJUSTE).length >= INTENTOS_AJUSTE) break;
  }
  const [primero, ...otros] = [...sirven.sort((x, y) => x.e - y.e).slice(0, INTENTOS_AJUSTE).map((x) => x.g), tal];
  return { ...primero!, otros };
}

/** Hasta aquí el redondeo al mm se deja como está (parte del volumen). */
const DESVIO_SIN_AJUSTE = 0.01;
/** Cuántos perfiles que redondean bien se guardan: en alguno, dos vértices caen juntos y la malla se cruza. */
const INTENTOS_AJUSTE = 3;
/** Cuánto crece o se achica el perfil hacia el eje y a lo largo de él, de lo menos a lo más (mm). */
const AJUSTES_MM = (() => {
  const de = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6];
  return de.flatMap((r) => de.map((a) => [r, a] as const)).slice(1).sort((x, y) => Math.hypot(...x) - Math.hypot(...y));
})();

/** El área con signo de un perfil y su centro (distancia al eje y altura). */
function centroide(radio: readonly number[], altura: readonly number[]): [number, number, number] {
  let [s, x, y] = [0, 0, 0];
  radio.forEach((r, i) => {
    const j = (i + 1) % radio.length;
    const c = r * altura[j]! - radio[j]! * altura[i]!;
    (s += c), (x += c * (r + radio[j]!)), (y += c * (altura[i]! + altura[j]!));
  });
  return s === 0 ? [0, 0, 0] : [s / 2, x / (3 * s), y / (3 * s)];
}

/** Los triángulos de la superficie, con el perfil puesto en cada paso. */
function triangulosDeGiro({ radio, entera, pasos }: Giro, anillos: readonly Vec3[][]): [Vec3, Vec3, Vec3][] {
  const n = radio.length;
  const tris: [Vec3, Vec3, Vec3][] = [];
  for (let p = 0; p < pasos; p++) {
    const [x, y] = [anillos[p]!, anillos[p + 1]!];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (radio[j]! > 0) tris.push([x[i]!, x[j]!, y[j]!]);
      if (radio[i]! > 0) tris.push([x[i]!, y[j]!, y[i]!]);
    }
  }
  if (!entera) {
    for (const t of trianguloPlano(anillos[0]!)) tris.push([t[2]!, t[1]!, t[0]!]);
    for (const t of trianguloPlano(anillos[pasos]!)) tris.push([t[0]!, t[1]!, t[2]!]);
  }
  return tris;
}
const anillosDe = (g: Giro) => Array.from({ length: g.pasos + 1 }, (_, p) => g.anillo(p));
const volumen6 = (tris: readonly (readonly [Vec3, Vec3, Vec3])[], o: Vec3) => tris.reduce((s, [p, q, r]) => s + dot(sub(p, o), cross(sub(q, o), sub(r, o))), 0);

/** El volumen que queda con cada vértice en su mm entero (mm³). */
const volumenAlMm = (g: Giro) => Math.abs(volumen6(triangulosDeGiro(g, anillosDe(g).map((a) => a.map((q) => redondearMm(q) as Vec3))), g.o)) / 6;

function mallaDeGiro(g: Giro) {
  const tris = triangulosDeGiro(g, anillosDe(g));
  // El sentido del perfil y el lado del eje deciden hacia dónde miran las caras: el volumen dice si hay que darles la vuelta.
  return mallaDeTriangulos(volumen6(tris, g.o) < 0 ? tris.map(([p, q, s]) => [s, q, p] as const) : tris, { topeTriangulos: TOPE_TRIANGULOS_MALLA, escala: 1 });
}

/** Gira un perfil alrededor de un eje y devuelve el sólido como malla nueva, en el marco del plano. Pura. */
export function girarPerfil(pedido: PedidoGirarPerfil): ResultadoOperacion {
  const g = prepararGiro(pedido);
  if ('ok' in g) return g;
  const { lados, ideal } = g;
  let r = mallaDeGiro(g);
  for (const otro of r.ok ? [] : (g.otros ?? [])) if ((r = mallaDeGiro(otro)).ok) break;
  if (!r.ok && pedido.perfilMm.some((q) => q.some((x) => !Number.isInteger(x)))) return girarPerfil({ ...pedido, perfilMm: pedido.perfilMm.map(([x, y]): PuntoCara => [Math.round(x), Math.round(y)]) });
  if (!r.ok) {
    const codigo = r.problema ? codigoDeProblema(r.problema) : null;
    return { ...r, ...(codigo ? { codigo } : {}) };
  }
  return { ok: true, malla: r.malla, ...(lados < (pedido.lados ?? ideal) ? { avisos: [`Se hizo con ${lados} lados por vuelta para no pasar el tope de triángulos.`] } : {}) };
}

/** Un polígono plano partido en polígonos convexos: sus triángulos, juntos mientras sigan convexos (*Hertel–Mehlhorn*). */
function enConvexos(ps: readonly Vec3[]): number[][] {
  let partes = trianguloPlano(ps).map((t) => t.map((q) => ps.indexOf(q)));
  for (let cambio = true; cambio; ) {
    cambio = false;
    busca: for (const a of partes)
      for (const b of partes) {
        if (a === b) continue;
        const i = a.findIndex((x, k) => b.some((y, m) => y === a[(k + 1) % a.length] && b[(m + 1) % b.length] === x));
        if (i < 0) continue;
        const j = b.indexOf(a[i]!);
        const junta = [...a.slice(i + 1), ...a.slice(0, i + 1), ...b.slice(j + 1), ...b.slice(0, j)].filter((x, k, l) => l.indexOf(x) === k);
        if (!esConvexo(junta.map((x) => ps[x]!))) continue;
        partes = [...partes.filter((p) => p !== a && p !== b), junta];
        cambio = true;
        break busca;
      }
  }
  return partes;
}

/**
 * Los convexos de un perfil girado, gajo por gajo, para que un anillo o un rin queden huecos en la física. `girada` es la malla que dio `girarPerfil` con el mismo
 * pedido. null si no caben en el tope sin tapar el hueco: entonces, los de siempre (`calcularConvexos`). Pura.
 */
export function convexosDeGiro(pedido: PedidoGirarPerfil, girada: MallaPieza, tope = TOPE_CONVEXOS_MALLA): VerticeMm[][] | null {
  const g = prepararGiro(pedido);
  if ('ok' in g) return null;
  const anillos = Array.from({ length: g.pasos + 1 }, (_, p) => g.anillo(p).map(redondearMm));
  const partes = enConvexos(g.anillo(0)).flatMap((c) => anillos.slice(1).map((y, p) => c.flatMap((i) => [anillos[p]![i]!, y[i]!])));
  return juntarConvexos(partes, tope, volumenMallaMm3(girada));
}

/** Gira un perfil y lo combina con la malla de una pieza. Pura. */
export function girarEnPieza(base: MallaPieza, pedido: PedidoGirarEnPieza): ResultadoOperacion {
  const g = girarPerfil(pedido);
  if (!g.ok) return g;
  const r = operarBooleana(base, { tipo: pedido.tipo, otra: g.malla });
  return r.ok && g.avisos ? { ...r, avisos: [...g.avisos, ...(r.avisos ?? [])] } : r;
}
