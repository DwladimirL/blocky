// Nodo `piezas-transmision` (F19, D-174, `Transmision.md`): el dibujo de la transmisión armada. `geometriaDeTransmision` da la forma de cada pieza, en una sola malla; `DibujoTransmision`
// dibuja lo que no es una pieza: los semiejes, la pieza elegida o en la mano vista a través de la estructura, la silueta de lo que falta, las dos mitades de una rota y lo que gira en la
// prueba. `Escena.transmision` lo tiene en la escena, en el marco del vehículo, y le avisa de cada momento. Los colores salen de los tokens.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshToonMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRANSMISION_DE_FABRICA } from '../catalogo/transmision-armada/piezas';
import type { DefinicionPieza } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { PapelTransmision, TelemetriaTransmision } from '../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { bridasPuestas } from '../editor/conectores/cadena';
import { arbolesDeGiro, esUnionDeBridas } from '../transmision';
import { enEje, TIPO_BRIDA_CHICA, TIPO_COLLARIN, TIPO_EJE_CHICO } from '../transmision/caja-armada';
import { girosDeCaja } from '../editor/mesa/caja';
import { colliderEscalado, cuaternionDe, type BuscarDef } from '../vehiculo/geometria';
import { Silueta, type PiezaSilueta } from './silueta';

const token = (nombre: string, si: string): Color => new Color((typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()) || si);

/** Con qué color de `Escena.colores` va cada pieza: el hierro del diferencial y el cardán, la caja como un motor y el acople como un mecanismo. */
export const COLOR_DE_TRANSMISION: Record<PapelTransmision, 'riel' | 'motor' | 'mecanismo' | 'rueda'> = { acople: 'mecanismo', caja: 'motor', cardan: 'riel', diferencial: 'riel' };

// — Las formas —

const LADOS = 20;
const RADIO_BRIDA_M = 0.06;

/** Un cilindro (o un cono) a lo largo del giro, de `z0` a `z1`. */
function tubo(z0: number, z1: number, r0: number, r1: number = r0, lados = LADOS): BufferGeometry {
  return new CylinderGeometry(r1, r0, z1 - z0, lados).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
}
const caja = (x: number, y: number, z: number, en: readonly [number, number, number] = [0, 0, 0]): BufferGeometry => new BoxGeometry(x, y, z).translate(...en);

/** Una brida con sus cuatro tornillos, hacia afuera en `z`. */
function brida(z: number, hacia: 1 | -1): BufferGeometry[] {
  const de = (a: number, b: number, r: number) => tubo(Math.min(z + a * hacia, z + b * hacia), Math.max(z + a * hacia, z + b * hacia), r, r, 16);
  return [de(-0.02, 0, RADIO_BRIDA_M), ...[0, 1, 2, 3].map((i) => caja(0.016, 0.016, 0.012, [Math.cos((i + 0.5) * (Math.PI / 2)) * 0.043, Math.sin((i + 0.5) * (Math.PI / 2)) * 0.043, z - 0.026 * hacia]))];
}

function partesDe(papel: PapelTransmision, p: PiezaColocada, x: number, y: number, z: number): BufferGeometry[] {
  const r = Math.min(x, y) / 2;
  const [frente, atras] = [z / 2, -z / 2];
  switch (papel) {
    case 'acople': {
      // La campana: ancha del lado del motor y angosta hacia la caja. El convertidor es una rosca con aletas; el embrague, un disco con su plato.
      const dentro = (p.transmision?.acople ?? TRANSMISION_DE_FABRICA.acople) === 'convertidor'
        ? [new TorusGeometry(r * 0.66, z * 0.22, 10, LADOS).translate(0, 0, frente - z * 0.3), ...Array.from({ length: 8 }, (_, i) => caja(0.018, r * 0.5, z * 0.3, [0, r * 0.72, frente - z * 0.3]).rotateZ((i * Math.PI) / 4))]
        : [tubo(frente - z * 0.34, frente - z * 0.1, r * 0.98), tubo(frente - z * 0.44, frente - z * 0.38, r * 0.86)];
      return [...dentro, tubo(atras + 0.02, frente - z * 0.42, r * 0.34, r * 0.8), tubo(frente - z * 0.1, frente - 0.02, r * 0.3), ...brida(frente, 1), ...brida(atras, -1)];
    }
    case 'caja': {
      // El cuerpo, con una costilla por marcha y su tapa arriba.
      const marchas = p.transmision?.marchas?.length ?? TRANSMISION_DE_FABRICA.marchas.length;
      const [desde, hasta] = [atras + 0.07, frente - 0.1];
      const costillas = Array.from({ length: marchas + 1 }, (_, i) => caja(r * 1.5, r * 1.52, 0.016, [0, -r * 0.08, desde + ((i + 0.5) * (hasta - desde)) / (marchas + 1)]));
      return [caja(r * 1.36, r * 1.4, hasta - desde, [0, -r * 0.08, (desde + hasta) / 2]), ...costillas, caja(r * 0.7, r * 0.24, (hasta - desde) * 0.6, [0, r * 0.72, (desde + hasta) / 2]), tubo(hasta, frente - 0.02, r * 0.62, r * 0.9), tubo(atras + 0.02, desde, r * 0.24, r * 0.44), ...brida(frente, 1), ...brida(atras, -1)];
    }
    case 'cardan': {
      // El tubo del grueso de fábrica, o el puesto a mano, con una horquilla y su cruceta en cada punta.
      const rt = Math.min(r * 0.92, Math.max(0.022, (p.transmision?.cardanDiametroMm ?? TRANSMISION_DE_FABRICA.cardanDiametroMm) / 2000));
      const junta = (z0: number, s: 1 | -1): BufferGeometry[] => [
        caja(0.018, 0.05, 0.05, [0.036, 0, z0 - 0.045 * s]),
        caja(0.018, 0.05, 0.05, [-0.036, 0, z0 - 0.045 * s]),
        new CylinderGeometry(0.012, 0.012, 0.1, 10).rotateZ(Math.PI / 2).translate(0, 0, z0 - 0.058 * s),
        new CylinderGeometry(0.012, 0.012, 0.08, 10).translate(0, 0, z0 - 0.058 * s),
        tubo(Math.min(z0 - 0.09 * s, z0 - 0.07 * s), Math.max(z0 - 0.09 * s, z0 - 0.07 * s), 0.045),
        ...brida(z0, s),
      ];
      return [tubo(atras + 0.08, frente - 0.08, rt), ...junta(frente, 1), ...junta(atras, -1)];
    }
    case 'diferencial':
      // La calabaza, con su nariz hacia el cardán, la tapa de la corona atrás y una trompeta a cada lado.
      return [
        new SphereGeometry(r * 0.78, LADOS, 12).scale(0.86, 1, 0.9),
        tubo(r * 0.4, frente - 0.02, r * 0.52, r * 0.26),
        tubo(-r * 0.86, -r * 0.6, r * 0.5, r * 0.62),
        ...brida(frente, 1),
        ...([1, -1] as const).flatMap((s) => [tubo(r * 0.4, r - 0.02, r * 0.4, r * 0.24), ...brida(r, 1)].map((g) => g.rotateY((s * Math.PI) / 2))),
      ];
  }
}

const juntas = (partes: readonly BufferGeometry[]): BufferGeometry => {
  const sueltas = partes.map((g) => {
    const s = g.index ? g.toNonIndexed() : g;
    s.deleteAttribute('uv');
    return s;
  });
  const r = mergeGeometries(sueltas)!;
  for (const g of [...partes, ...sueltas]) g.dispose();
  return r;
};

/** La forma de las dos piezas que hacen una caja armada (F19, D-177), en su marco; null si es otra. El collarín lleva sus garras a los dos lados y la ranura de la horquilla; la brida, sus tornillos hacia afuera. Pura. */
export function geometriaDeCajaArmada(tipo: string): BufferGeometry | null {
  const alrededor = (n: number, f: (i: number) => BufferGeometry) => Array.from({ length: n }, (_, i) => f(i).rotateZ((2 * Math.PI * i) / n));
  if (tipo === TIPO_COLLARIN) {
    const garras = (s: 1 | -1) => alrededor(6, () => caja(0.009, 0.009, 0.0045, [0.0195, 0, s * 0.01025]));
    return juntas([tubo(-0.008, -0.004, 0.025), tubo(-0.004, 0.004, 0.0185), tubo(0.004, 0.008, 0.025), ...garras(1), ...garras(-1)]);
  }
  if (tipo === TIPO_BRIDA_CHICA) return juntas([tubo(-0.0125, 0.002, 0.016), tubo(0.002, 0.009, 0.03, 0.03, 28), ...alrededor(4, () => tubo(0.009, 0.0125, 0.004, 0.004, 6).translate(0.022, 0, 0))]);
  return null;
}

/** La forma de una pieza de la transmisión en su marco, dentro de su caja de choque; null si la definición no lo es. Una sola malla, así que no suma llamadas de dibujo. Pura. */
export function geometriaDeTransmision(def: DefinicionPieza | undefined, p: PiezaColocada): BufferGeometry | null {
  const papel = def?.piezaTransmision?.papel;
  if (!def || !papel) return def ? geometriaDeCajaArmada(def.id) : null;
  const c = colliderEscalado(def, p);
  return c.tipo === 'caja' ? juntas(partesDe(papel, p, ...c.medidas)) : null;
}

/** Cuánto se separan y se tuercen las dos mitades de una pieza rota. */
const MITAD = { separaM: 0.035, giro: 0.14 } as const;

/** Las dos mitades de una forma cortada por el medio de su eje Z, separadas y torcidas. Cada `paso` vértices son un triángulo (3) o un tramo de línea (2). Pura. */
export function partida(puntos: ArrayLike<number>, paso: 2 | 3): Float32Array {
  const r: number[] = [];
  const v = new Vector3();
  const eje = new Vector3(1, 0, 0);
  for (const lado of [1, -1]) {
    for (let i = 0; i + paso * 3 <= puntos.length; i += paso * 3) {
      const queda: number[][] = [];
      for (let k = 0; k < paso; k++) {
        const de = (n: number) => [0, 1, 2].map((j) => puntos[i + n * 3 + j]!);
        const [a, b] = [de(k), de((k + 1) % paso)];
        const [da, db] = [a[2]! * lado, b[2]! * lado];
        if (da >= 0) queda.push(a);
        if (paso === 2 && k === 1) break;
        if (da >= 0 !== db >= 0) queda.push(a.map((x, j) => x + ((b[j]! - x) * da) / (da - db)));
      }
      const tramos = paso === 2 ? (queda.length === 2 ? [queda] : []) : queda.slice(2).map((_, n) => [queda[0]!, queda[n + 1]!, queda[n + 2]!]);
      for (const q of tramos.flat()) r.push(...v.set(q[0]!, q[1]!, q[2]!).applyAxisAngle(eje, lado * MITAD.giro).add(new Vector3(0, 0, lado * MITAD.separaM)));
    }
  }
  return new Float32Array(r);
}

// — Lo que no es una pieza —

interface Semieje {
  de: Vector3;
  a: Vector3;
}

/** Los semiejes: de cada brida del diferencial a su rueda. También uno roto, que sigue ahí. */
function semiejesDe(grafo: GrafoVehiculo, def: BuscarDef, dif: Uid | null = null): Semieje[] {
  const pieza = new Map(grafo.piezas.map((p) => [p.uid, p]));
  return [...(grafo.giros ?? []), ...grafo.uniones.filter(esUnionDeBridas).map((u) => ({ a: { pieza: u.a.pieza, brida: u.conector!.a.id }, b: { pieza: u.b.pieza, brida: u.conector!.b.id } }))].flatMap((g) => {
    const papel = (u: Uid) => def(pieza.get(u)?.tipo ?? '')?.piezaTransmision?.papel;
    const [d, r] = papel(g.a.pieza) === 'diferencial' ? [g.a, g.b] : [g.b, g.a];
    const [pd, pr] = [pieza.get(d.pieza), pieza.get(r.pieza)];
    if (!pd || !pr || papel(d.pieza) !== 'diferencial' || papel(r.pieza) || (dif !== null && dif !== d.pieza)) return [];
    const de = bridasPuestas(def, pd).find((b) => b.brida === d.brida)?.posicion;
    return de ? [{ de, a: new Vector3(...pr.posicion) }] : [];
  });
}

/** Una barra de `de` a `a`, con una cruceta donde empieza. */
function barra(de: Vector3, a: Vector3, radioM: number): BufferGeometry {
  const largo = de.distanceTo(a);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), a.clone().sub(de).normalize());
  return juntas([tubo(0, largo, radioM, radioM, 10), caja(0.07, 0.03, 0.03, [0, 0, 0.02]), caja(0.03, 0.07, 0.03, [0, 0, 0.02])]).applyQuaternion(q).translate(de.x, de.y, de.z);
}

/** Lo que gira en la prueba: con una raya clara, porque un tubo liso que gira se ve quieto. */
interface Gira {
  malla: Mesh;
  eje: Vector3;
  base: Quaternion;
  /** Vueltas suyas por cada una del cardán. */
  porCardan: number;
  motor: Uid;
}
const RADIO_SEMIEJE_M = 0.022;
/** Lo más que avanza en un cuadro, en rad: más rápido, parecería girar al revés. */
const TOPE_GIRO_RAD = 0.9;

function conRaya(g: BufferGeometry, base: Color, raya: Color): BufferGeometry {
  const pos = g.getAttribute('position');
  const color = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 3) {
    // Por triángulo: dos franjas a lo largo, enfrentadas.
    const [x, y] = [0, 1].map((k) => (pos.getComponent(i, k) + pos.getComponent(i + 1, k) + pos.getComponent(i + 2, k)) / 3) as [number, number];
    const c = Math.abs(Math.atan2(y, x)) < 0.4 ? raya : base;
    for (let k = 0; k < 3; k++) c.toArray(color, (i + k) * 3);
  }
  return g.setAttribute('color', new BufferAttribute(color, 3));
}

/** A qué velocidad gira la entrada de una caja en la mesa, en grados por segundo: despacio, para contar vueltas. */
const GRADOS_POR_S = 45;

interface GiraEnMesa {
  uid: Uid;
  grados: number;
  eje: Vector3;
  punto: Vector3;
}
interface TinteDeCaja {
  color: 'fijo' | 'suelto' | 'collarin' | 'eje';
  centro: 'cuna' | 'aro' | null;
}
/** Qué color y qué centro lleva cada pieza chica de una caja que se arma: la de un conjunto con un collarín, una brida o un engranaje fijo a su eje. Las demás se quedan como siempre. Pura. */
export function tintesDeCaja(grafo: GrafoVehiculo): Map<Uid, TinteDeCaja> {
  const r = new Map<Uid, TinteDeCaja>();
  const fijas = new Set(grafo.uniones.flatMap((u) => (u.conector?.fijoAlEje ? [enEje(u)?.pieza] : [])));
  const conCaja = new Set(grafo.piezas.flatMap((p) => (p.tipo === TIPO_COLLARIN || p.tipo === TIPO_BRIDA_CHICA || fijas.has(p.uid) ? [p.conjunto] : [])));
  if (!conCaja.size) return r;
  const enUnEje = new Set(grafo.uniones.map((u) => enEje(u)?.pieza));
  for (const p of grafo.piezas) {
    if (!conCaja.has(p.conjunto)) continue;
    if (p.tipo === TIPO_COLLARIN) r.set(p.uid, { color: 'collarin', centro: null });
    else if (p.tipo === TIPO_BRIDA_CHICA || p.tipo === TIPO_EJE_CHICO) r.set(p.uid, { color: 'eje', centro: null });
    else if (p.tipo === 'engranaje-chico' && enUnEje.has(p.uid)) r.set(p.uid, fijas.has(p.uid) ? { color: 'fijo', centro: 'cuna' } : { color: 'suelto', centro: 'aro' });
  }
  return r;
}

/** Los vértices que iban de un color pasan a otro: el aro de los agujeros es del color de su pieza. */
function repintarVertices(g: BufferGeometry, de: Color, a: Color): void {
  const c = g.getAttribute('color') as BufferAttribute | undefined;
  if (!c) return;
  for (let i = 0; i < c.count; i++) if (Math.abs(c.getX(i) - de.r) + Math.abs(c.getY(i) - de.g) + Math.abs(c.getZ(i) - de.b) < 1e-3) c.setXYZ(i, a.r, a.g, a.b);
  c.needsUpdate = true;
}

export class DibujoTransmision {
  /** Lo que está en la escena. No se toca con el rayo de las piezas, que solo mira el vehículo. */
  readonly grupo = new Group();
  /** Lo que falta en el camino: la que sigue, rellena; las demás, con puntos. */
  readonly silueta = new Silueta();
  /** Lo que se rompió en la última prueba, con sus cifras. */
  rotas: TelemetriaTransmision['rotas'] = [];
  private readonly semiejes = new Mesh(new BufferGeometry(), new MeshToonMaterial());
  /** La pieza elegida o en la mano, a través de lo que la tapa. */
  private readonly atraves = new Group();
  private partidas: Uid[] = [];
  private giran: Gira[] = [];
  private rpm = new Map<Uid, number>();
  /** De qué color va cada pieza de una caja que se arma, y qué lleva en el centro: por pintar en cuanto el taller ponga las mallas. */
  private porPintar = new Map<Uid, TinteDeCaja>();
  /** Lo que gira de las cajas de la mesa por cada grado de su entrada, y las mallas de cada una con la pose en que se armaron. */
  private enMesa: GiraEnMesa[] = [];
  private mallasDeMesa: { m: Object3D; posicion: Vector3; giro: Quaternion; de: GiraEnMesa }[] | null = null;
  private entradaGrados = 0;
  /** La mesa está abierta y nadie lleva una pieza en la mano: las cajas reconocidas giran despacio. */
  girarEnMesa = false;

  constructor() {
    this.grupo.name = 'bl-transmision';
    this.semiejes.visible = false;
    this.grupo.add(this.semiejes, this.atraves, this.silueta.grupo);
  }

  /** El taller volvió a armar el vehículo con este grafo (entero, también con la mesa abierta). */
  enTaller(grafo: GrafoVehiculo, def: BuscarDef): void {
    this.porPintar = tintesDeCaja(grafo);
    this.mallasDeMesa = null;
    this.enMesa = [...girosDeCaja(grafo, def, 1)].map(([uid, g]) => ({ uid, grados: g.grados, eje: new Vector3(...g.eje), punto: new Vector3(...g.punto) }));
    this.semiejes.geometry.dispose();
    const ejes = grafo.piezas.some((p) => def(p.tipo)?.piezaTransmision?.papel === 'diferencial') ? semiejesDe(grafo, def) : [];
    this.semiejes.visible = ejes.length > 0;
    this.semiejes.geometry = ejes.length ? juntas(ejes.map((e) => barra(e.de, e.a, RADIO_SEMIEJE_M))) : new BufferGeometry();
    if (ejes.length) (this.semiejes.material as MeshToonMaterial).color.copy(token('--riel', '#9aa3ab'));
    this.partidas = ejes.length || grafo.giros?.length || grafo.uniones.some(esUnionDeBridas) ? arbolesDeGiro(grafo, def).flatMap((a) => (a.falta?.codigo === 'rota' ? [a.falta.pieza] : [])) : [];
  }

  /** Estas piezas se ven también a través de lo que las tapa: la elegida, la de la mano o todo el camino. Vacío: ninguna. */
  verAtraves(grafo: GrafoVehiculo, piezas: readonly Uid[], def: BuscarDef): void {
    vaciar(this.atraves);
    const formas = grafo.piezas
      .filter((p) => piezas.includes(p.uid))
      .flatMap((p) => {
        const g = geometriaDeTransmision(def(p.tipo), p)?.applyQuaternion(cuaternionDe(p.rotacion)).translate(...p.posicion);
        const ejes = def(p.tipo)?.piezaTransmision?.papel === 'diferencial' ? semiejesDe(grafo, def, p.uid).map((e) => barra(e.de, e.a, RADIO_SEMIEJE_M)) : [];
        return g ? [g, ...ejes] : [];
      });
    if (!formas.length) return;
    const g = mergeGeometries(formas)!;
    for (const f of formas) f.dispose();
    const relleno = new Mesh(g, new MeshBasicMaterial({ color: token('--accent', '#f2b705'), transparent: true, opacity: 0.22, depthTest: false, depthWrite: false, side: DoubleSide }));
    const lineas = new LineSegments(new EdgesGeometry(g, 30), new LineBasicMaterial({ color: token('--world-outline', '#1a2026'), transparent: true, opacity: 0.75, depthTest: false }));
    relleno.renderOrder = 6;
    lineas.renderOrder = 7;
    this.atraves.add(relleno, lineas);
  }

  /** La silueta de lo que falta: la que sigue, y las que vienen después. */
  faltan(sigue: readonly PiezaSilueta[], despues: readonly PiezaSilueta[]): void {
    // Cada una puede cambiar de tamaño de una vez a otra: no valen las formas guardadas.
    this.silueta.quitar();
    if (sigue.length || despues.length) this.silueta.dibujar(sigue, despues);
  }

  /** Empieza una prueba, o reaparece el vehículo: `cuerpoDe` da el objeto que se mueve con el cuerpo de esa pieza, o null si no está. */
  enManejo(grafo: GrafoVehiculo, def: BuscarDef, cuerpoDe: (uid: Uid) => Object3D | null): void {
    this.soltarGiros();
    this.rotas = [];
    this.grupo.visible = false;
    if (!grafo.piezas.some((p) => def(p.tipo)?.piezaTransmision)) return;
    const [base, raya] = [token('--riel', '#9aa3ab'), token('--piece-structure', '#d8cfc0')];
    const poner = (en: Object3D, g: BufferGeometry, donde: Vector3, eje: Vector3, porCardan: number, motor: Uid) => {
      const malla = new Mesh(conRaya(g, base, raya), new MeshToonMaterial({ vertexColors: true }));
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), eje);
      malla.position.copy(donde);
      malla.quaternion.copy(q);
      en.add(malla);
      this.giran.push({ malla, eje: new Vector3(0, 0, 1), base: q, porCardan, motor });
    };
    for (const a of arbolesDeGiro(grafo, def)) {
      if (a.falta) continue;
      const enArbol = new Set<Uid>();
      const baja = (n: typeof a.raiz): void => (enArbol.add(n.pieza), n.salidas.forEach(baja));
      baja(a.raiz);
      for (const p of grafo.piezas) {
        const papel = def(p.tipo)?.piezaTransmision?.papel;
        const cuerpo = papel && enArbol.has(p.uid) ? cuerpoDe(p.uid) : null;
        if (!cuerpo) continue;
        if (papel === 'cardan') {
          // Apenas más grande que la pieza, que va quieta debajo.
          const g = geometriaDeTransmision(def(p.tipo), p)!.scale(1.02, 1.02, 1);
          poner(cuerpo, g, new Vector3(...p.posicion), new Vector3(0, 0, 1).applyQuaternion(cuaternionDe(p.rotacion)), 1, a.motor);
        } else if (papel === 'diferencial') {
          const relacion = p.transmision?.relacionFinal ?? TRANSMISION_DE_FABRICA.relacionFinal;
          for (const e of semiejesDe(grafo, def, p.uid)) poner(cuerpo, barra(new Vector3(), new Vector3(0, 0, e.de.distanceTo(e.a)), RADIO_SEMIEJE_M), e.de, e.a.clone().sub(e.de).normalize(), 1 / relacion, a.motor);
        }
      }
    }
  }

  /** Terminó la prueba: el taller vuelve como estaba. */
  alTaller(): void {
    this.soltarGiros();
    this.grupo.visible = true;
  }

  private soltarGiros(): void {
    for (const { malla } of this.giran) {
      malla.removeFromParent();
      malla.geometry.dispose();
      (malla.material as Material).dispose();
    }
    this.giran = [];
    this.rpm.clear();
  }

  /** Lo que dice la física de cada transmisión (`Telemetria.transmisiones`): con sus vueltas gira el dibujo. */
  poner(transmisiones: readonly TelemetriaTransmision[]): void {
    for (const t of transmisiones) this.rpm.set(t.motor, t.falta ? 0 : (t.rpmCardan ?? 0));
    const rotas = transmisiones.flatMap((t) => t.rotas);
    if (rotas.length) this.rotas = rotas;
  }

  /** Antes de dibujar cada cuadro. `pasaronS`: el tiempo desde el anterior, en s. */
  cuadro(pasaronS: number): void {
    if (this.partidas.length) this.partirRotas();
    if (this.porPintar.size) this.pintarCajas();
    this.girarCajas(pasaronS);
    for (const g of this.giran) {
      const rad = ((this.rpm.get(g.motor) ?? 0) * g.porCardan * Math.PI * pasaronS) / 30;
      if (rad) g.malla.rotateZ(Math.sign(rad) * Math.min(Math.abs(rad), TOPE_GIRO_RAD));
    }
  }

  /** Las mallas de las piezas que acaba de armar el taller, con sus bordes, que van justo detrás de cada una. */
  private *mallas(): Generator<{ m: Mesh; uid: Uid; bordes: LineSegments | null }> {
    for (const raiz of this.grupo.parent?.children ?? []) {
      if (raiz === this.grupo || !(raiz instanceof Group) || !raiz.visible) continue;
      for (const [i, m] of raiz.children.entries()) {
        const uid = m.userData.uid as Uid | undefined;
        const detras = raiz.children[i + 1];
        if (m instanceof Mesh && uid !== undefined) yield { m, uid, bordes: detras instanceof LineSegments ? detras : null };
      }
    }
  }

  /** Lo fijo a su eje va de un color y con una cuña cuadrada; lo que gira suelto, de otro y con un aro redondo (`CajaArmada.md`). */
  private pintarCajas(): void {
    const colores = { fijo: token('--piece-motor', '#e06f2a'), suelto: token('--piece-mechanism', '#5b4fc4'), collarin: token('--accent', '#f2b705'), eje: token('--riel', '#9aa3ab') };
    const natural = token('--piece-structure', '#d8cfc0');
    for (const { m, uid } of this.mallas()) {
      const t = this.porPintar.get(uid);
      if (!t) continue;
      const mat = m.material as MeshToonMaterial;
      const era = mat.color.clone();
      // Elegida o marcada, sigue viéndose la marca.
      const marcada = Math.abs(era.r - natural.r) + Math.abs(era.g - natural.g) + Math.abs(era.b - natural.b) > 0.01;
      mat.color.copy(marcada ? era.clone().lerp(colores[t.color], 0.35) : colores[t.color]);
      m.userData.colorBase = mat.color.clone();
      for (const h of m.children) if (h.userData.esAgujero && h instanceof Mesh) repintarVertices(h.geometry as BufferGeometry, era, mat.color);
      if (!t.centro) continue;
      m.geometry.computeBoundingBox();
      const z = m.geometry.boundingBox!.max.z + 0.004;
      const forma = t.centro === 'cuna' ? new BoxGeometry(0.036, 0.036, 2 * z) : new CylinderGeometry(0.0205, 0.0205, 2 * z, 24).rotateX(Math.PI / 2);
      const centro = new Mesh(forma, new MeshToonMaterial({ color: t.centro === 'cuna' ? colores.eje : mat.color }));
      centro.add(new LineSegments(new EdgesGeometry(forma, 30), new LineBasicMaterial({ color: token('--world-outline', '#1a2026') })));
      // No se toca: se toca su pieza.
      for (const x of [centro, ...centro.children]) x.raycast = () => {};
      m.add(centro);
    }
    this.porPintar = new Map();
  }

  /** Las cajas de la mesa giran despacio, cada pieza lo suyo: en neutro la salida se queda quieta. Quien pidió menos movimiento las ve quietas. */
  private girarCajas(pasaronS: number): void {
    if (!this.enMesa.length) return;
    const gira = this.girarEnMesa && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!gira && !this.entradaGrados) return;
    if (!this.mallasDeMesa) {
      const de = new Map(this.enMesa.map((x) => [x.uid, x]));
      this.mallasDeMesa = [...this.mallas()].flatMap(({ m, uid, bordes }) => {
        const suyo = de.get(uid);
        return suyo ? [m, ...(bordes ? [bordes] : [])].map((x) => ({ m: x, posicion: x.position.clone(), giro: x.quaternion.clone(), de: suyo })) : [];
      });
    }
    this.entradaGrados = gira ? (this.entradaGrados + GRADOS_POR_S * Math.min(pasaronS, 0.1)) % 36000 : 0;
    const q = new Quaternion();
    for (const { m, posicion, giro, de } of this.mallasDeMesa) {
      q.setFromAxisAngle(de.eje, (this.entradaGrados * de.grados * Math.PI) / 180);
      m.quaternion.copy(q).multiply(giro);
      m.position.copy(posicion).sub(de.punto).applyQuaternion(q).add(de.punto);
    }
  }

  /** Una pieza rota se ve en dos mitades: se cambia la forma de la malla que acaba de armar el taller, y la de sus bordes, que va justo detrás de ella. */
  private partirRotas(): void {
    const rotas = new Set(this.partidas);
    this.partidas = [];
    for (const raiz of this.grupo.parent?.children ?? []) {
      if (raiz === this.grupo || !(raiz instanceof Group)) continue;
      raiz.children.forEach((m, i) => {
        if (!(m instanceof Mesh) || !rotas.has(m.userData.uid as Uid)) return;
        cambiar(m.geometry as BufferGeometry, 3);
        const bordes = raiz.children[i + 1];
        if (bordes instanceof LineSegments) cambiar(bordes.geometry as BufferGeometry, 2);
      });
    }
  }

  /** Cuántas llamadas de dibujo suma ahora. */
  get llamadas(): number {
    return this.giran.length + (this.grupo.visible ? (this.semiejes.visible ? 1 : 0) + this.atraves.children.length + this.silueta.costo.llamadas : 0);
  }
}

function cambiar(g: BufferGeometry, paso: 2 | 3): void {
  const suelta = g.index ? g.toNonIndexed() : g;
  g.setIndex(null);
  for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a);
  g.setAttribute('position', new BufferAttribute(partida(suelta.getAttribute('position').array, paso), 3));
  if (paso === 3) g.computeVertexNormals();
  g.computeBoundingSphere();
}

function vaciar(g: Group): void {
  for (const h of [...g.children]) {
    g.remove(h);
    if (h instanceof Mesh || h instanceof LineSegments) {
      (h.geometry as BufferGeometry).dispose();
      (h.material as Material).dispose();
    }
  }
}
