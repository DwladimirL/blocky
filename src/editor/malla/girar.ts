// Nodo `operaciones-cad` (D-198, F23 · BL-T23-OPERAR): girar un perfil dibujado en una cara (*revolve*), del lado del editor. Lleva el perfil, el eje y la vuelta que se
// están eligiendo, propone los ejes posibles y da la pieza que sale, con el choque hueco. La geometría es de `src/catalogo/malla/operaciones/girar.ts`. No toca el
// grafo ni sabe de la pantalla. Puro.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { MallaPieza, ResultadoOperacion, TipoBooleana } from '../../contratos/malla';
import { MM_POR_M, MOTIVOS_MALLA, cajaDeMalla } from '../../contratos/malla';
import type { OperacionPaso } from '../../contratos/pasos';
import type { PlanoCara, PuntoCara, Rasgo } from '../../contratos/rasgos';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../contratos/vehiculo';
import { PUNTO_LIBRE } from '../../contratos/vehiculo';
import { MOTIVOS_GIRAR, convexosDeGiro, girarEnPieza, girarPerfil, type PedidoGirarPerfil } from '../../catalogo/malla/operaciones/girar';
import { borrarRasgo, contornosDeRasgo, puntoDeCara } from '../../catalogo/malla/rasgos';
import { conMedida } from '../../historial/nombres';
import type { BuscarDef } from '../../vehiculo/geometria';
import { nuevoUid } from '../../vehiculo/modelo';
import { chocaConAlguna } from '../candidata';
import { dibujosDe, piezaConDibujos } from '../dibujo/cambio';
import { direccionEnVehiculo, enVehiculoM } from '../dibujo/marco';
import { TIPO_PIEZA_NUEVA } from '../dibujo/pieza-nueva';
import { moldearPieza } from './index';

/** El asa ⟲ gira de a esto, en grados. */
export const PASO_VUELTA_GRADOS = 5;
/** Con más puntos que estos (un círculo, un trazo a mano) el perfil no saca asas: se cambia en «Dibujar». */
export const MAX_PUNTOS_CON_ASA = 16;
/** Un lado más corto que esta parte del contorno es una faceta de una curva: no sirve de eje. */
const LADO_DE_EJE = 0.08;
const EN_EL_EJE_MM = 0.5;

/**
 * Qué queda al girar: `sola`, la pieza pasa a ser lo girado (el paso va sin `como`); `unir` o `restar`, se suma o se quita de la pieza; `nueva`, otra pieza unida a la cara.
 */
export type QuedaGirar = 'sola' | 'unir' | 'restar' | 'nueva';

export interface EjeDeGiro {
  id: string;
  nombre: string;
  /** Los dos extremos de lo que se dibuja y se toca, en mm del plano. */
  a: PuntoCara;
  b: PuntoCara;
}

export interface EstadoGirar {
  uid: Uid;
  /** El dibujo del que sale el perfil. */
  dibujo: string;
  plano: PlanoCara;
  perfilMm: PuntoCara[];
  eje: EjeDeGiro;
  grados: number;
  queda: QuedaGirar;
}

const largo = (a: PuntoCara, b: PuntoCara) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** A qué distancia del eje queda un punto (con signo) y a qué altura a lo largo de él, en mm. Pura. */
export function enElEje(eje: Pick<EjeDeGiro, 'a' | 'b'>, p: PuntoCara): { radioMm: number; alturaMm: number } {
  const l = largo(eje.a, eje.b) || 1;
  const [du, dv] = [(eje.b[0] - eje.a[0]) / l, (eje.b[1] - eje.a[1]) / l];
  const [x, y] = [p[0] - eje.a[0], p[1] - eje.a[1]];
  return { radioMm: x * dv - y * du, alturaMm: x * du + y * dv };
}

/** ¿Puede ese perfil dar una vuelta entera alrededor de ese eje? Todo de un lado, y si lo toca, con un lado y no con una punta. Pura. */
export function sirveDeEje(perfil: readonly PuntoCara[], eje: Pick<EjeDeGiro, 'a' | 'b'>): boolean {
  const r = perfil.map((p) => enElEje(eje, p).radioMm).map((x) => (Math.abs(x) < EN_EL_EJE_MM ? 0 : x));
  if (r.some((x) => x > 0) && r.some((x) => x < 0)) return false;
  const n = r.length;
  return !r.some((x, i) => x === 0 && r[(i + 1) % n] !== 0 && r[(i + n - 1) % n] !== 0);
}

const lados = (v: readonly PuntoCara[]) => v.map((a, i): [PuntoCara, PuntoCara] => [a, v[(i + 1) % v.length]!]);

/**
 * Los ejes que se ofrecen, el de partida primero: los lados rectos del dibujo (delante, el que da al centro de la cara), los de la cara y las dos líneas del medio
 * de la cara. Solo los que dejan todo el perfil de un lado. `cara`: su contorno en los ejes del plano del dibujo. Pura.
 */
export function ejesDeGiro(perfil: readonly PuntoCara[], cara: readonly (readonly PuntoCara[])[] = []): EjeDeGiro[] {
  const rectos = (v: readonly PuntoCara[]) => {
    const total = lados(v).reduce((s, [a, b]) => s + largo(a, b), 0);
    return lados(v).filter(([a, b]) => largo(a, b) >= total * LADO_DE_EJE);
  };
  const afuera = cara[0] ?? [];
  const xs = afuera.map((p) => p[0]);
  const ys = afuera.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const centro: PuntoCara = xs.length ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0];
  const pc = perfil.reduce((s, p): PuntoCara => [s[0] + p[0] / perfil.length, s[1] + p[1] / perfil.length], [0, 0] as PuntoCara);
  // El lado que da al centro de la cara: el dibujo gira alrededor de él hacia afuera. Con el dibujo en el centro, el lado más largo.
  const haciaCentro = ([a, b]: [PuntoCara, PuntoCara]) => {
    const m: PuntoCara = [(a[0] + b[0]) / 2 - pc[0], (a[1] + b[1]) / 2 - pc[1]];
    const d = largo(pc, centro);
    return d < 1 ? 0 : (m[0] * (centro[0] - pc[0]) + m[1] * (centro[1] - pc[1])) / (d * (Math.hypot(...m) || 1));
  };
  const suyos = rectos(perfil)
    .map((l, i) => ({ l, id: `dibujo-${i}`, nombre: `Lado ${i + 1} del dibujo` }))
    .sort((p, q) => Math.round(50 * (haciaCentro(q.l) - haciaCentro(p.l))) || largo(...q.l) - largo(...p.l));
  const deLaCara = [
    ...(xs.length
      ? [
          { l: [[centro[0], y0], [centro[0], y1]] as [PuntoCara, PuntoCara], id: 'medio-v', nombre: 'Medio de la cara, a lo alto' },
          { l: [[x0, centro[1]], [x1, centro[1]]] as [PuntoCara, PuntoCara], id: 'medio-u', nombre: 'Medio de la cara, a lo ancho' },
        ]
      : []),
    ...rectos(afuera).map((l, i) => ({ l, id: `cara-${i}`, nombre: `Borde ${i + 1} de la cara` })),
  ].sort((p, q) => Math.abs(enElEje({ a: p.l[0], b: p.l[1] }, pc).radioMm) - Math.abs(enElEje({ a: q.l[0], b: q.l[1] }, pc).radioMm));
  const out: EjeDeGiro[] = [];
  for (const { l, id, nombre } of [...suyos, ...deLaCara]) {
    const e = { id, nombre, a: l[0], b: l[1] };
    if (!sirveDeEje(perfil, e)) continue;
    // Un borde de la cara sobre un lado del dibujo es el mismo eje.
    if (out.some((x) => Math.abs(enElEje(x, e.a).radioMm) < 1 && Math.abs(enElEje(x, e.b).radioMm) < 1)) continue;
    out.push(e);
  }
  return out;
}

/** ¿La pieza está como salió de fábrica? Entonces solo servía de hoja para dibujar, y girar la reemplaza. Pura. */
const deFabrica = (p: PiezaColocada) => !p.malla && !p.rasgos && !p.pasos && !p.esculpido;

const aCentesima = (x: number) => Math.round(x * 100) / 100 || 0;

/** Empieza a girar un dibujo de la pieza, o dice por qué no se puede. `cara`: el contorno de su cara en el plano del dibujo. Pura. */
export function empezarGirar(
  p: PiezaColocada,
  dibujo: Pick<Rasgo, 'id' | 'plano' | 'centroMm' | 'giroGrados' | 'forma'>,
  cara: readonly (readonly PuntoCara[])[] = [],
  destino: 'esta' | 'nueva' = 'esta',
): { ok: true; estado: EstadoGirar; ejes: EjeDeGiro[] } | { ok: false; motivo: string } {
  const vueltas = contornosDeRasgo(dibujo);
  if (vueltas.length !== 1) return { ok: false, motivo: 'Para girar hace falta un dibujo de una sola línea cerrada, sin agujeros.' };
  // A la centésima y no al mm: un círculo de 10 mm redondeado al mm ya es un 12 % más grande. La malla se redondea una sola vez, al final.
  const perfilMm = vueltas[0]!.map(([x, y]): PuntoCara => [aCentesima(x), aCentesima(y)]).filter((q, i, v) => q[0] !== v[(i + 1) % v.length]![0] || q[1] !== v[(i + 1) % v.length]![1]);
  if (perfilMm.length < 3) return { ok: false, motivo: 'El dibujo es demasiado chico para girarlo.' };
  const ejes = ejesDeGiro(perfilMm, cara);
  if (!ejes.length) return { ok: false, motivo: 'No hay ningún borde que deje el dibujo de un solo lado: muévelo hacia un borde de la cara.' };
  const queda: QuedaGirar = destino === 'nueva' ? 'nueva' : deFabrica(p) ? 'sola' : 'unir';
  return { ok: true, ejes, estado: { uid: p.uid, dibujo: dibujo.id, plano: dibujo.plano, perfilMm, eje: ejes[0]!, grados: 250, queda } };
}

/** La vuelta en pasos de 5°, de 5 a 360: pasada la vuelta entera se queda en 360. Pura. */
export const acotarVuelta = (g: number) => Math.min(360, Math.max(PASO_VUELTA_GRADOS, Math.round(g / PASO_VUELTA_GRADOS) * PASO_VUELTA_GRADOS));

export function pedidoDeGirar(e: Pick<EstadoGirar, 'plano' | 'perfilMm' | 'eje' | 'grados'>): PedidoGirarPerfil {
  const l = largo(e.eje.a, e.eje.b) || 1;
  return { plano: e.plano, perfilMm: e.perfilMm, eje: { puntoMm: e.eje.a, direccion: [(e.eje.b[0] - e.eje.a[0]) / l, (e.eje.b[1] - e.eje.a[1]) / l] }, grados: e.grados };
}

/** Los parámetros del paso, como los pide `src/contratos/pasos.ts`. Pura. */
export function pasoDeGirar(e: EstadoGirar): Extract<OperacionPaso, { tipo: 'girar' }> {
  const { plano, perfilMm, eje } = pedidoDeGirar(e);
  const como: TipoBooleana | null = e.queda === 'unir' || e.queda === 'restar' ? e.queda : null;
  return structuredClone({ tipo: 'girar' as const, plano, perfilMm, eje, ...(e.grados < 360 ? { grados: e.grados } : {}), ...(como ? { como } : {}) });
}

export type MotivoGirar = 'eje' | 'cruza' | 'otro';
/** El motivo de la geometría, dicho para la pantalla. Pura. */
export function textoMotivoGirar(motivo: string): { id: MotivoGirar; texto: string } {
  if (motivo === MOTIVOS_GIRAR.cruzaEje) return { id: 'eje', texto: 'El perfil no puede cruzar el eje.' };
  if (motivo === MOTIVOS_GIRAR.tocaEnPunto) return { id: 'eje', texto: 'El perfil toca el eje con una sola punta: sepáralo, o apóyalo con un lado.' };
  if (/^el perfil .*cruza/.test(motivo)) return { id: 'cruza', texto: 'El perfil no puede cruzarse consigo mismo.' };
  return { id: 'otro', texto: `${motivo[0]!.toUpperCase()}${motivo.slice(1)}.` };
}

/** Un punto del perfil llevado a otro lugar, de a 1 mm. No cambia nada si el perfil cruzaría el eje o a sí mismo: dice cuál. Pura. */
export function moverPuntoPerfil(e: EstadoGirar, i: number, uv: PuntoCara): { ok: true; estado: EstadoGirar } | { ok: false; id: MotivoGirar; texto: string } {
  if (!e.perfilMm[i]) return { ok: true, estado: e };
  const perfilMm = e.perfilMm.map((p, k): PuntoCara => (k === i ? [Math.round(uv[0]) || 0, Math.round(uv[1]) || 0] : p));
  const rs = perfilMm.map((q) => enElEje(e.eje, q).radioMm);
  if (rs.some((x) => x > EN_EL_EJE_MM) && rs.some((x) => x < -EN_EL_EJE_MM)) return { ok: false, ...textoMotivoGirar(MOTIVOS_GIRAR.cruzaEje) };
  // El giro más barato dice lo mismo que el entero: si el perfil sirve, y por qué no.
  const r = girarPerfil({ ...pedidoDeGirar({ ...e, perfilMm }), lados: 3 });
  if (!r.ok) {
    const m = textoMotivoGirar(r.motivo);
    if (m.id !== 'otro') return { ok: false, ...m };
  }
  return { ok: true, estado: { ...e, perfilMm } };
}

export interface PiezaOperada {
  ok: true;
  pieza: PiezaColocada;
  /** La pieza de fábrica pasó a tener forma propia. */
  pasoAMalla: boolean;
  avisos: string[];
}
export type ResultadoPiezaOperada = PiezaOperada | { ok: false; motivo: string };

/** La malla con esos convexos ya puestos; sin ellos, la física los calcula como siempre. Pura. */
export function conConvexosPuestos(m: MallaPieza, convexos: MallaPieza['convexos'] | null): MallaPieza {
  if (!convexos?.length) return m;
  const { choqueAproximado: _a, ...resto } = m;
  return { ...resto, convexos };
}

/** Lo que sale de girar, sobre la pieza. Con `conChoque`, además su choque hueco (al aplicar). Con `queda: 'nueva'`, el sólido solo, en el marco de la pieza. Pura. */
export function piezaGirada(p: PiezaColocada, def: DefinicionPieza | undefined, e: EstadoGirar, conChoque = false): ResultadoPiezaOperada {
  const pedido = pedidoDeGirar(e);
  let base = p;
  if ((e.queda === 'unir' || e.queda === 'restar') && dibujosDe(p).some((r) => r.id === e.dibujo)) {
    // El dibujo ya tenía hondo: ahora es el perfil, y su hueco o su bulto se va.
    const r = piezaConDibujos(p, def, borrarRasgo(dibujosDe(p), e.dibujo));
    if (!r.ok) return { ok: false, motivo: r.motivo };
    base = r.pieza;
  }
  const { queda } = e;
  const gira = (con: PedidoGirarPerfil) => moldearPieza(base, def, (m): ResultadoOperacion => (queda === 'unir' || queda === 'restar' ? girarEnPieza(m, { ...con, tipo: queda }) : girarPerfil(con)));
  const r = gira(pedido);
  if (!r.ok) {
    if (r.motivo !== MOTIVOS_MALLA.cruzada) return { ok: false, motivo: textoMotivoGirar(r.motivo).texto };
    // Al redondear al mm, una vuelta justa puede cruzarse y la de al lado no: se dice cuál sale.
    const cerca = Array.from({ length: 18 }, (_, i) => e.grados + PASO_VUELTA_GRADOS * (i % 2 ? -1 : 1) * (1 + (i >> 1))).find((g) => g >= PASO_VUELTA_GRADOS && g <= 360 && gira({ ...pedido, grados: g }).ok);
    return { ok: false, motivo: `Con esa vuelta la forma se cruza consigo misma: ${cerca ? `prueba con ${cerca}°` : 'aleja el dibujo del eje'}.` };
  }
  if (conChoque && (queda === 'sola' || queda === 'nueva')) r.pieza.malla = conConvexosPuestos(r.pieza.malla!, convexosDeGiro(pedido, r.pieza.malla!));
  return { ok: true, pieza: r.pieza, pasoAMalla: r.pasoAMalla, avisos: r.avisos };
}

/** Lo girado como pieza aparte, unida fija a la cara del dibujo (`queda: 'nueva'`). Pura. */
export function grafoConGiradaNueva(g: GrafoVehiculo, def: BuscarDef, e: EstadoGirar): { ok: true; grafo: GrafoVehiculo; uid: Uid; /** El paso, en el marco de la pieza nueva. */ paso: ReturnType<typeof pasoDeGirar> } | { ok: false; motivo: string } {
  const p = g.piezas.find((x) => x.uid === e.uid);
  const d = def(TIPO_PIEZA_NUEVA);
  if (!p || !d || d.masa.modo !== 'parametrica') return { ok: false, motivo: 'Esa pieza ya no está.' };
  const r = piezaGirada(p, def(p.tipo), { ...e, queda: 'nueva' }, true);
  if (!r.ok) return r;
  const m = r.pieza.malla!;
  const caja = cajaDeMalla(m)!;
  const c = [0, 1, 2].map((k) => Math.round((caja.min[k]! + caja.max[k]!) / 2)) as Vec3;
  const correr = (q: readonly number[]) => [q[0]! - c[0], q[1]! - c[1], q[2]! - c[2]] as [number, number, number];
  const malla: MallaPieza = { ...m, vertices: m.vertices.map((v) => ({ id: v.id, p: correr(v.p) })), ...(m.convexos ? { convexos: m.convexos.map((x) => x.map(correr)) } : {}) };
  const lado = d.collider.tipo === 'caja' ? d.collider.medidas : ([0.5, 0.5, 0.5] as Vec3);
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
  const n = structuredClone(g);
  const uid = nuevoUid(n, 'b');
  const pieza: PiezaColocada = {
    uid,
    tipo: TIPO_PIEZA_NUEVA,
    posicion: enVehiculoM(p, c).map(r4) as Vec3,
    rotacion: [...p.rotacion],
    ...(p.espejada ? { espejada: true as const } : {}),
    enGrilla: false,
    parametros: { escala: [0, 1, 2].map((k) => r4((caja.max[k]! - caja.min[k]!) / MM_POR_M / lado[k]!)) as Vec3, ahusado: 0, densidadKgM3: d.masa.densidadKgM3 },
    malla,
  };
  if (chocaConAlguna(n, def, pieza, new Set([p.uid]))) return { ok: false, motivo: 'La pieza nueva quedaría dentro de otra.' };
  n.piezas.push(pieza);
  const union: Union = {
    uid: nuevoUid(n, 'u'),
    tipo: 'fija',
    a: { pieza: p.uid, punto: PUNTO_LIBRE, normal: direccionEnVehiculo(p, e.plano.normal).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3 },
    b: { pieza: uid, punto: PUNTO_LIBRE },
    ancla: enVehiculoM(p, puntoDeCara(e.plano, e.perfilMm[0]!, 0)).map(r4) as Vec3,
  };
  n.uniones.push(union);
  return { ok: true, grafo: n, uid, paso: pasoDeGirar({ ...e, plano: { ...e.plano, origenMm: correr(e.plano.origenMm) } }) };
}

/** «Girar perfil 250°»: el nombre del paso. Pura. */
export const nombrePasoGirar = (e: Pick<EstadoGirar, 'grados'>) => (e.grados >= 360 ? 'Girar perfil, vuelta completa' : conMedida('Girar perfil', e.grados, '°').replace(' °', '°'));
