// Nodo `modelo-vehiculo` (BL-MEC parte 3): reconoce los mecanismos que se armaron con piezas sueltas y da sus cifras antes de probarlos.
// - Biela-manivela: una manivela que gira sobre la bancada, una biela y un pistón que desliza en su guía. Da la carrera, λ = r/L, el desfase y avisa si el lazo no
//   da la vuelta (biela corta) o si el recorrido de la corredera corta la carrera.
// - Trenes de engranajes y correas: a cuántas rpm gira cada eje movido por un motor en giro continuo.
// - Levas: la carrera de su seguidor.
// - Motor armado a mano (F6 tanda 3, D-63): una biela-manivela cuya guía es la corredera de un cilindro de combustión pegado a la bancada. Da su motor paramétrico
//   equivalente (`MotorArmado.configuracion`) y sus cifras con las mismas fórmulas (`mecanica-motor`). Varios cilindros sobre la misma manivela son un solo motor.
// Puro: sin física. Lee la geometría tal como se armó (las uniones con su ancla y su eje).
import { Vector3 } from 'three';
import { ajusteDeCilindro, cifrasMotorArmado, configuracionEquivalente, esCilindroCombustion, tanquesCableados } from '../catalogo/motor/armado';
import type { CilindroArmado, DefinicionPieza, MotorArmado } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import { CONECTORES_MOTOR, papelDeTipo, TIPO_DE_PAPEL } from '../contratos/motor-chico';
import { unionesSinRomper, type GrafoVehiculo, type PiezaColocada, type Union } from '../contratos/vehiculo';
import { relacionAcople } from './acoples';
import { cuaternionDe, defAjustada, puntosEnVehiculo, type BuscarDef } from './geometria';

/** Una junta que gira o desliza entre dos cuerpos (índices de `cuerpos`). */
interface Junta {
  a: number;
  b: number;
  ancla: Vector3;
  eje: Vector3;
  desliza: boolean;
  /** Solo corredera: su recorrido (lo que b desliza respecto de a), en m. */
  recorrido?: [number, number];
  /** La pieza que gira por sí misma (bisagra con motor). */
  motor?: Uid;
  rpm?: number;
  /** Solo las uniones del grafo: las dos piezas que une (a, b). */
  piezas?: [Uid, Uid];
}

/** Lo medido de una biela-manivela, antes de volverse cifras: con esto se reconoce además si es un cilindro de un motor armado. */
interface BielaMedida {
  bancada: number;
  manivela: number;
  biela: number;
  piston: number;
  guia: Junta;
  eje0: Junta;
  pasador: Junta;
  /** Eje del cigüeñal (unitario) y dirección de la guía del eje hacia el pistón, en el marco del vehículo. */
  n: Vector3;
  haciaPiston: Vector3;
  radio: number;
  L: number;
  e: number;
  carreraM: number;
  daLaVuelta: boolean;
}

export interface CifraMecanismo {
  nombre: string;
  valor: string;
  unidad: string;
  /** Qué la sube o la baja (regla de las cifras). */
  queLaMueve: string;
}

export interface MecanismoReconocido {
  tipo: 'biela-manivela' | 'tren' | 'leva' | 'motor-armado';
  titulo: string;
  piezas: Uid[];
  cifras: CifraMecanismo[];
  /** Lo que impide que funcione o lo que lo frena, en una frase cada uno. */
  avisos: string[];
  /** Solo `motor-armado` (F6, D-63): el motor reconocido, con su configuración paramétrica equivalente. */
  motor?: MotorArmado;
}

const fmt = (x: number, dec = 2) => (Math.round(x * 10 ** dec) / 10 ** dec).toLocaleString('es', { maximumFractionDigits: dec, minimumFractionDigits: 0 });

/** Agrupa las piezas en cuerpos como la física: uniones fijas y soldadura juntan; la cara móvil de un actuador separa. */
export function cuerposDelGrafo(grafo: GrafoVehiculo, def: BuscarDef): { cuerpos: Uid[][]; deLaPieza: Map<Uid, number> } {
  const padre = new Map<Uid, Uid>(grafo.piezas.map((p) => [p.uid, p.uid]));
  const raiz = (x: Uid): Uid => {
    while (padre.get(x) !== x) x = padre.get(x)!;
    return x;
  };
  const movil = (uid: Uid, punto: string) => !!def(grafo.piezas.find((p) => p.uid === uid)?.tipo ?? '')?.actuador && punto !== 'base';
  for (const u of grafo.uniones) {
    if (u.tipo !== 'fija' || !padre.has(u.a.pieza) || !padre.has(u.b.pieza)) continue;
    if (movil(u.a.pieza, u.a.punto) || movil(u.b.pieza, u.b.punto)) continue;
    // Dos bridas se pasan el giro, no hacen un solo cuerpo (D-173): si no, el cigüeñal quedaría soldado a la caja y al chasis que la sostiene. La condición es la de `esUnionDeBridas`, que no se importa porque `transmision` ya lee de aquí.
    if (u.conector?.a.clase === 'brida' && u.conector.b.clase === 'brida') continue;
    padre.set(raiz(u.a.pieza), raiz(u.b.pieza));
  }
  const soldadas = new Map<string, Uid>();
  for (const p of grafo.piezas) {
    if (!p.soldadura) continue;
    const primera = soldadas.get(p.soldadura);
    if (primera === undefined) soldadas.set(p.soldadura, p.uid);
    else padre.set(raiz(p.uid), raiz(primera));
  }
  const porRaiz = new Map<Uid, number>();
  const cuerpos: Uid[][] = [];
  const deLaPieza = new Map<Uid, number>();
  for (const p of grafo.piezas) {
    const r = raiz(p.uid);
    let i = porRaiz.get(r);
    if (i === undefined) {
      i = cuerpos.length;
      porRaiz.set(r, i);
      cuerpos.push([]);
    }
    cuerpos[i]!.push(p.uid);
    deLaPieza.set(p.uid, i);
  }
  return { cuerpos, deLaPieza };
}

function juntasDelGrafo(grafo: GrafoVehiculo, def: BuscarDef, deLaPieza: Map<Uid, number>): Junta[] {
  const juntas: Junta[] = [];
  for (const u of grafo.uniones) {
    if (u.tipo === 'fija' || u.tipo === 'rotula' || esUnionAcople(u.tipo)) continue;
    // Una bisagra sin ancla es la de una rueda: no es parte de un mecanismo armado.
    if (u.tipo === 'bisagra' && !u.ancla) continue;
    const a = deLaPieza.get(u.a.pieza);
    const b = deLaPieza.get(u.b.pieza);
    if (a === undefined || b === undefined || a === b) continue;
    const pa = grafo.piezas.find((p) => p.uid === u.a.pieza)!;
    const da = def(pa.tipo);
    const punto = da ? puntosEnVehiculo(da, pa).find((x) => x.id === u.a.punto) : undefined;
    const ancla = u.ancla ? new Vector3(...u.ancla) : punto?.posicion;
    const eje = u.eje ? new Vector3(...u.eje).normalize() : punto?.normal;
    if (!ancla || !eje) continue;
    juntas.push({ a, b, ancla, eje, desliza: u.tipo === 'corredera', piezas: [u.a.pieza, u.b.pieza], ...(u.recorrido ? { recorrido: [...u.recorrido] as [number, number] } : {}) });
  }
  for (const p of grafo.piezas) {
    const a = def(p.tipo)?.actuador;
    if (!a) continue;
    const u = grafo.uniones.find((x) => x.tipo === 'fija' && ((x.a.pieza === p.uid && x.a.punto !== 'base') || (x.b.pieza === p.uid && x.b.punto !== 'base')));
    if (!u) continue;
    const colgada = u.a.pieza === p.uid ? u.b.pieza : u.a.pieza;
    const base = deLaPieza.get(p.uid);
    const hijo = deLaPieza.get(colgada);
    if (base === undefined || hijo === undefined || base === hijo) continue;
    const eje = new Vector3(0, 1, 0).applyQuaternion(cuaternionDe(p.rotacion)).normalize();
    const desliza = a.tipo === 'piston';
    juntas.push({
      a: base,
      b: hijo,
      ancla: new Vector3(...p.posicion),
      eje,
      desliza,
      ...(desliza ? { recorrido: [a.recorrido[0] - (p.actuador?.reposo ?? 0), a.recorrido[1] - (p.actuador?.reposo ?? 0)] as [number, number] } : {}),
      ...(a.tipo === 'bisagra-motor' ? { motor: p.uid, ...(p.actuador?.giro ? { rpm: p.actuador.giro.rpm } : {}) } : {}),
    });
  }
  return juntas;
}

/** Distancia de un punto a la recta (ancla, eje). */
function distanciaAEje(p: Vector3, ancla: Vector3, eje: Vector3): number {
  const d = p.clone().sub(ancla);
  return d.addScaledVector(eje, -d.dot(eje)).length();
}

/**
 * Las cifras de una biela-manivela, con la manivela girando θ sobre O en el plano de través al eje: el pistón está en x(θ) = r·cos θ + √(L² − (e − r·sen θ)²)
 * a lo largo de su guía. Sin desfase (e = 0), la carrera es 2·r. Si L < r + |e|, la raíz se vuelve imaginaria en algún θ: la manivela no da la vuelta.
 */
export function cifrasBielaManivela(r: number, L: number, e: number): { carreraM: number; xMin: number; xMax: number; daLaVuelta: boolean } {
  let xMin = Infinity;
  let xMax = -Infinity;
  let daLaVuelta = true;
  for (let i = 0; i < 720; i++) {
    const t = (i / 720) * 2 * Math.PI;
    const q = L * L - (e - r * Math.sin(t)) ** 2;
    if (q < 0) {
      daLaVuelta = false;
      continue;
    }
    const x = r * Math.cos(t) + Math.sqrt(q);
    xMin = Math.min(xMin, x);
    xMax = Math.max(xMax, x);
  }
  return { carreraM: xMax - xMin, xMin, xMax, daLaVuelta };
}

function bielasManivela(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Uid[][], juntas: Junta[], medidas: BielaMedida[] = []): MecanismoReconocido[] {
  const r: MecanismoReconocido[] = [];
  const nombre = (c: number) => {
    const p = grafo.piezas.find((x) => x.uid === cuerpos[c]![0]);
    return p ? (p.nombre ?? def(p.tipo)?.nombre ?? p.tipo) : '—';
  };
  const bloques = new Set(grafo.piezas.filter((p) => p.tipo === TIPO_DE_PAPEL.bloque).map((p) => p.uid));
  const llevaBloque = (c: number) => bloques.size > 0 && cuerpos[c]!.some((uid) => bloques.has(uid));
  const giros = juntas.filter((j) => !j.desliza);
  for (const guia of juntas.filter((j) => j.desliza)) {
    for (const [bancada, piston, ladoPiston] of [[guia.a, guia.b, 1], [guia.b, guia.a, -1]] as const) {
      // La bancada es el cuerpo más grande de los dos (con la misma cantidad de piezas, el lado `a` de la corredera): así no se cuenta el mismo lazo al revés.
      const nb = cuerpos[bancada]!.length;
      const np = cuerpos[piston]!.length;
      // F17 (D-151): si uno de los dos lleva el bloque de motor, la bancada es ese, aunque pesen lo mismo o el pistón haya entrado primero.
      const [conBloque, otroConBloque] = [llevaBloque(bancada), llevaBloque(piston)];
      if (conBloque !== otroConBloque ? otroConBloque : nb < np || (nb === np && ladoPiston < 0)) continue;
      // El bulón del pistón: una bisagra del pistón a la biela.
      for (const bulon of giros.filter((j) => j.a === piston || j.b === piston)) {
        const biela = bulon.a === piston ? bulon.b : bulon.a;
        if (biela === bancada) continue;
        for (const pasador of giros.filter((j) => j !== bulon && (j.a === biela || j.b === biela))) {
          const manivela = pasador.a === biela ? pasador.b : pasador.a;
          if (manivela === bancada || manivela === piston) continue;
          const eje0 = giros.find((j) => j !== pasador && j !== bulon && ((j.a === manivela && j.b === bancada) || (j.b === manivela && j.a === bancada)));
          if (!eje0) continue;
          const n = eje0.eje.clone().normalize();
          if (Math.abs(n.dot(pasador.eje)) < 0.99 || Math.abs(n.dot(bulon.eje)) < 0.99 || Math.abs(n.dot(guia.eje)) > 0.1) continue;
          // En el plano de través: u a lo largo de la guía, w de través.
          const u = guia.eje.clone().addScaledVector(n, -guia.eje.dot(n)).normalize();
          const w = n.clone().cross(u);
          const O = eje0.ancla;
          const radio = distanciaAEje(pasador.ancla, O, n);
          const rel = (p: Vector3) => p.clone().sub(O);
          const L = Math.hypot(rel(bulon.ancla).sub(rel(pasador.ancla)).dot(u), rel(bulon.ancla).sub(rel(pasador.ancla)).dot(w));
          const e = rel(bulon.ancla).dot(w);
          if (!(radio > 1e-3 && L > 1e-3)) continue;
          const c = cifrasBielaManivela(radio, L, e);
          const x0 = rel(bulon.ancla).dot(u);
          medidas.push({ bancada, manivela, biela, piston, guia, eje0, pasador, n, haciaPiston: u.clone().multiplyScalar(x0 < 0 ? -1 : 1), radio, L, e, carreraM: c.carreraM, daLaVuelta: c.daLaVuelta });
          const avisos: string[] = [];
          if (!c.daLaVuelta) {
            avisos.push(`Lazo imposible para dar la vuelta: la biela (${fmt(L)} m) es más corta que la manivela más el desfase (${fmt(radio + Math.abs(e))} m). Alarga la biela o acorta la manivela: la manivela se traba.`);
          }
          // Lo que necesita deslizar el pistón desde como se armó, en la coordenada de la corredera (b respecto de a).
          const signo = Math.sign(guia.eje.dot(u)) * ladoPiston;
          const necesita = [(c.xMin - x0) * signo, (c.xMax - x0) * signo].sort((p, q) => p - q) as [number, number];
          const tope = guia.recorrido;
          if (c.daLaVuelta && tope && (necesita[0] < tope[0] - 0.005 || necesita[1] > tope[1] + 0.005)) {
            avisos.push(`El tope corta la carrera: el pistón necesita deslizar de ${fmt(necesita[0])} a ${fmt(necesita[1])} m y su corredera deja de ${fmt(tope[0])} a ${fmt(tope[1])} m. Ajusta el recorrido con Unir.`);
          }
          const piezas = [...new Set([...cuerpos[manivela]!, ...cuerpos[biela]!, ...cuerpos[piston]!])];
          r.push({
            tipo: 'biela-manivela',
            titulo: `Biela-manivela (manivela: ${nombre(manivela)} · biela: ${nombre(biela)} · pistón: ${nombre(piston)})`,
            piezas,
            cifras: [
              { nombre: 'Carrera', valor: c.daLaVuelta ? fmt(c.carreraM, 3) : '—', unidad: 'm', queLaMueve: c.daLaVuelta ? 'Sube con una manivela más larga (el pasador más lejos del eje); es 2 × manivela si la guía pasa por el eje.' : 'no se puede calcular: la manivela no da la vuelta' },
              { nombre: 'Manivela', valor: fmt(radio, 3), unidad: 'm', queLaMueve: 'Distancia del eje al pasador: sube al poner el pasador más lejos del eje.' },
              { nombre: 'Biela', valor: fmt(L, 3), unidad: 'm', queLaMueve: 'Distancia del pasador al bulón del pistón: sube con una biela más larga.' },
              { nombre: 'λ (manivela ÷ biela)', valor: fmt(radio / L, 2), unidad: '×', queLaMueve: 'Sube con una manivela más larga o una biela más corta; más alta, el pistón acelera más brusco cerca de arriba. En motores reales va de 0,25 a 0,35.' },
              ...(Math.abs(e) > 0.005 ? [{ nombre: 'Desfase de la guía', valor: fmt(Math.abs(e), 3), unidad: 'm', queLaMueve: 'Distancia del eje de la manivela a la línea de la guía: con desfase, la carrera crece un poco y la subida y la bajada duran distinto.' }] : []),
            ],
            avisos,
          });
        }
      }
    }
  }
  return r;
}

/** Ejes movidos por un motor en giro continuo a través de engranajes y correas: a cuántas rpm gira cada uno. */
function trenes(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Uid[][], deLaPieza: Map<Uid, number>, juntas: Junta[]): MecanismoReconocido[] {
  const r: MecanismoReconocido[] = [];
  const acoples = grafo.uniones
    .filter((u) => u.tipo === 'engranaje' || u.tipo === 'correa')
    .map((u) => ({ u, rel: relacionAcople(grafo, def, u.a.pieza, u.b.pieza, u.tipo as 'engranaje' | 'correa') }))
    .filter((x) => x.rel.ok && !x.rel.deslizaA && !x.rel.deslizaB);
  if (acoples.length === 0) return r;
  for (const motor of juntas.filter((j) => j.motor && j.rpm)) {
    // rpm (con signo, sobre el eje propio de cada engranaje) de cada cuerpo alcanzado.
    const rpm = new Map<number, number>([[motor.b, motor.rpm!]]);
    let cambio = true;
    while (cambio) {
      cambio = false;
      for (const { u, rel } of acoples) {
        if (!rel.ok) continue;
        const ca = deLaPieza.get(u.a.pieza)!;
        const cb = deLaPieza.get(u.b.pieza)!;
        if (rpm.has(ca) && !rpm.has(cb)) rpm.set(cb, rpm.get(ca)! * rel.relacion), (cambio = true);
        else if (rpm.has(cb) && !rpm.has(ca)) rpm.set(ca, rpm.get(cb)! / rel.relacion), (cambio = true);
      }
    }
    if (rpm.size < 2) continue;
    const nombreMotor = def(grafo.piezas.find((p) => p.uid === motor.motor)!.tipo)?.nombre ?? 'Motor';
    const cifras: CifraMecanismo[] = [...rpm.entries()].map(([c, v]) => {
      const p = grafo.piezas.find((x) => cuerpos[c]!.includes(x.uid) && def(x.tipo)?.acople) ?? grafo.piezas.find((x) => x.uid === cuerpos[c]![0])!;
      const nombre = p.nombre ?? def(p.tipo)?.nombre ?? p.tipo;
      return {
        nombre: c === motor.b ? `${nombre} (en el motor)` : nombre,
        valor: fmt(Math.abs(v), Math.abs(v) < 1 ? 3 : 1),
        unidad: 'rpm',
        queLaMueve: 'Sube con más rpm en el motor o engranajes que multiplican (uno grande moviendo a uno chico); baja con engranajes que reducen.',
      };
    });
    r.push({ tipo: 'tren', titulo: `Tren de engranajes desde ${nombreMotor} (${fmt(motor.rpm!, 0)} rpm)`, piezas: [...rpm.keys()].flatMap((c) => cuerpos[c]!), cifras, avisos: [] });
  }
  return r;
}

function levas(grafo: GrafoVehiculo, def: BuscarDef): MecanismoReconocido[] {
  return grafo.uniones
    .filter((u) => u.tipo === 'leva')
    .flatMap((u) => {
      const rel = relacionAcople(grafo, def, u.a.pieza, u.b.pieza, 'leva');
      const dl = def(grafo.piezas.find((p) => p.uid === u.a.pieza)?.tipo ?? '');
      const ds = def(grafo.piezas.find((p) => p.uid === u.b.pieza)?.tipo ?? '');
      if (!dl || !ds) return [];
      const e = dl.acople?.excentricidadM ?? 0;
      return [
        {
          tipo: 'leva' as const,
          titulo: `Leva: ${dl.nombre} → ${ds.nombre}`,
          piezas: [u.a.pieza, u.b.pieza],
          cifras: [{ nombre: 'Carrera del seguidor', valor: rel.ok ? fmt(2 * e, 3) : '—', unidad: 'm', queLaMueve: rel.ok ? 'Es 2 × excentricidad de la leva: sube con una leva más corrida de su eje.' : `no se puede calcular: ${rel.ok ? '' : rel.motivo}` }],
          avisos: rel.ok ? [] : [`La leva no empuja: ${rel.motivo}.`],
        },
      ];
    });
}

const aVec3 = (v: Vector3): Vec3 => [v.x, v.y, v.z];
const EJE_LOCAL: Record<'x' | 'y' | 'z', Vector3> = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

// — La culata de un bloque de motor (F17, D-151) —

export interface ConectorPuesto {
  posicion: Vector3;
  eje: Vector3;
  radioM: number;
  largoM: number;
}

/** Un conector de una pieza puesta, con sus medidas elegidas, en el marco del vehículo; null si la pieza no lo tiene. Pura. */
export function conectorEn(d: DefinicionPieza | undefined, p: PiezaColocada, id: string): ConectorPuesto | null {
  const c = d && defAjustada(d, p).conectores?.find((x) => x.id === id);
  if (!c) return null;
  const q = cuaternionDe(p.rotacion);
  const s = p.espejada ? -1 : 1;
  const girar = (v: Vec3) => new Vector3(s * v[0], v[1], v[2]).applyQuaternion(q);
  return { posicion: girar(c.posicion).add(new Vector3(...p.posicion)), eje: girar(c.eje).normalize(), radioM: c.radioM, largoM: c.largoM };
}

/** Cuánto puede quedar corrida la culata de la tapa del bloque y cubrirla igual, en m. */
const EN_LA_TAPA_M = 0.005;

/** La culata que cubre el cilindro de ese bloque: la que está en su mismo cuerpo con la base en la tapa. Una fija a un costado no lo cubre. Pura. */
export function culataEnTapa(piezas: readonly PiezaColocada[], def: BuscarDef, deLaPieza: ReadonlyMap<Uid, number>, bloque: PiezaColocada): PiezaColocada | undefined {
  const tapa = conectorEn(def(bloque.tipo), bloque, CONECTORES_MOTOR.bloque.tapa);
  if (!tapa) return undefined;
  return piezas.find((k) => {
    if (papelDeTipo(k.tipo) !== 'culata' || deLaPieza.get(k.uid) !== deLaPieza.get(bloque.uid)) return false;
    const base = conectorEn(def(k.tipo), k, CONECTORES_MOTOR.culata.base);
    return !!base && base.posicion.distanceTo(tapa.posicion) < EN_LA_TAPA_M;
  });
}

/** Los bloques de motor sin su culata en la tapa: ese motor no gira ni empuja (D-151). Una unión rota no la sujeta. Pura. */
export function bloquesSinTapa(entrada: GrafoVehiculo, def: BuscarDef): Uid[] {
  const bloques = entrada.piezas.filter((p) => papelDeTipo(p.tipo) === 'bloque');
  if (!bloques.length) return [];
  const { deLaPieza } = cuerposDelGrafo({ ...entrada, uniones: unionesSinRomper(entrada.uniones) }, def);
  return bloques.filter((b) => !culataEnTapa(entrada.piezas, def, deLaPieza, b)).map((b) => b.uid);
}

/** El cilindro de combustión que hace de guía de esta biela-manivela: una pieza cilindro en la bancada, unida al pistón por la corredera, con su eje a lo largo de ella. */
function cilindroDeLaGuia(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Uid[][], b: BielaMedida): Uid | undefined {
  for (const uid of b.guia.piezas ?? []) {
    if (!cuerpos[b.bancada]!.includes(uid)) continue;
    const p = grafo.piezas.find((x) => x.uid === uid)!;
    const d = def(p.tipo);
    if (!esCilindroCombustion(d)) continue;
    const eje = EJE_LOCAL[d.cilindro.ejeLocal].clone().applyQuaternion(cuaternionDe(p.rotacion));
    if (Math.abs(eje.dot(b.guia.eje)) > 0.99) return uid;
  }
  return undefined;
}

/**
 * Los motores armados a mano: cada biela-manivela que da la vuelta y cuya guía es un cilindro de combustión, juntas por cigüeñal (la misma manivela en la misma bancada).
 * Un cilindro solo cuenta una vez (el primer lazo que lo usa).
 */
function motoresDeLasBielas(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Uid[][], medidas: BielaMedida[]): { motor: MotorArmado; avisos: string[] }[] {
  const porCiguenal = new Map<string, { b: BielaMedida; cilindro: Uid }[]>();
  const usados = new Set<Uid>();
  for (const b of medidas) {
    if (!b.daLaVuelta) continue;
    const cilindro = cilindroDeLaGuia(grafo, def, cuerpos, b);
    if (!cilindro || usados.has(cilindro)) continue;
    usados.add(cilindro);
    const clave = `${b.bancada}:${b.manivela}`;
    porCiguenal.set(clave, [...(porCiguenal.get(clave) ?? []), { b, cilindro }]);
  }
  const r: { motor: MotorArmado; avisos: string[] }[] = [];
  const deLaPieza = new Map(cuerpos.flatMap((c, i) => c.map((uid) => [uid, i] as const)));
  const destapado = (uid: Uid) => {
    const p = grafo.piezas.find((x) => x.uid === uid)!;
    return papelDeTipo(p.tipo) === 'bloque' && !culataEnTapa(grafo.piezas, def, deLaPieza, p);
  };
  for (const lista of porCiguenal.values()) {
    // F17 (D-151): con un tramo sin culata el motor entero no gira, igual que en la guía, que hasta taparlo no dice «Listo». La hoja dice por qué (`bloquesSinTapa`).
    if (lista.some((x) => destapado(x.cilindro))) continue;
    const primero = lista[0]!.b;
    const n = primero.n;
    const O = primero.eje0.ancla;
    const brazo = (b: BielaMedida) => b.pasador.ancla.clone().sub(O).addScaledVector(n, -b.pasador.ancla.clone().sub(O).dot(n));
    const ref = brazo(primero);
    const avisos: string[] = [];
    const ajustes = lista.map(({ cilindro }) => {
      const p = grafo.piezas.find((x) => x.uid === cilindro)!;
      return ajusteDeCilindro(def(p.tipo)!, p);
    });
    const cilindros: CilindroArmado[] = lista.map(({ b, cilindro }) => {
      const v = brazo(b);
      const ang = (Math.atan2(n.dot(ref.clone().cross(v)), ref.dot(v)) * 180) / Math.PI;
      return {
        cilindro,
        piston: [...cuerpos[b.piston]!],
        biela: [...cuerpos[b.biela]!],
        carreraMm: Math.round(b.carreraM * 1e4) / 10,
        largoBielaMm: Math.round(b.L * 1e4) / 10,
        lambda: b.radio / b.L,
        desfaseMm: Math.abs(b.e) * 1000,
        anguloPasadorGrados: ((ang % 360) + 360) % 360,
        guia: aVec3(b.haciaPiston),
        pasador: aVec3(b.pasador.ancla),
      };
    });
    const m0 = ajustes[0]!.mecanica;
    if (ajustes.some((a) => a.mecanica.compresion !== m0.compresion || a.mecanica.mezcla !== m0.mezcla || a.mecanica.avanceGrados !== m0.avanceGrados)) {
      avisos.push('Los cilindros de un motor comparten compresión, mezcla y avance: se usan los del cilindro 1. Ajusta los demás igual.');
    }
    if (cilindros.some((c) => Math.abs(c.largoBielaMm - cilindros[0]!.largoBielaMm) > 1)) {
      avisos.push(`Las bielas no miden lo mismo: el motor se calcula con la del cilindro 1 (${fmt(cilindros[0]!.largoBielaMm / 1000, 3)} m).`);
    }
    const configuracion = configuracionEquivalente(
      cilindros.map((c, i) => ({ diametroMm: ajustes[i]!.diametroMm, carreraMm: c.carreraMm, largoBielaMm: c.largoBielaMm })),
      ajustes[0]!,
    );
    const motor: MotorArmado = {
      ciguenal: [...cuerpos[primero.manivela]!],
      bancada: [...cuerpos[primero.bancada]!],
      eje: aVec3(n),
      ancla: aVec3(O),
      cilindros,
      configuracion,
    };
    const sinTanque = cilindros.filter((c) => tanquesCableados(grafo, (t) => (def(t)?.combustible?.capacidadL ?? 0) > 0, c.cilindro).length === 0);
    if (sinTanque.length > 0) avisos.push('Sin tanque cableado al cilindro: no tiene combustible y no arranca. Pon un tanque y únelo con un cable.');
    r.push({ motor, avisos });
  }
  return r;
}

function mecanismoDeMotor(grafo: GrafoVehiculo, def: BuscarDef, motor: MotorArmado, avisosArmado: string[]): MecanismoReconocido {
  const res = cifrasMotorArmado(motor);
  const n = motor.cilindros.length;
  const nombreCil = (uid: Uid) => {
    const p = grafo.piezas.find((x) => x.uid === uid);
    return p ? (p.nombre ?? def(p.tipo)?.nombre ?? p.tipo) : '—';
  };
  const sinPar = res.cilindros.length === 0;
  const motivo = `no se puede calcular: ${res.motivoSinPar ?? 'el motor no da par'}`;
  const cifra = (nombre: string, valor: number, dec: number, unidad: string, queLaMueve: string) => ({ nombre, valor: sinPar ? '—' : fmt(valor, dec), unidad, queLaMueve: sinPar ? motivo : queLaMueve });
  return {
    tipo: 'motor-armado',
    titulo: `Motor armado de ${n} cilindro${n === 1 ? '' : 's'} (${motor.cilindros.map((c) => nombreCil(c.cilindro)).join(' · ')})`,
    piezas: [...new Set([...motor.ciguenal, ...motor.cilindros.flatMap((c) => [c.cilindro, ...c.piston, ...c.biela])])],
    cifras: [
      cifra('Cilindrada', res.cilindradaCm3, 0, 'cm³', 'Sube con más diámetro en el cilindro o una manivela más larga (más carrera), y con más cilindros en el mismo cigüeñal.'),
      cifra('Par máximo', res.parMaxNm, 1, 'N·m', 'Sube con más cilindrada, más compresión, la mezcla un poco rica y el avance cerca de 25°; baja si detona.'),
      cifra('Potencia', res.potenciaKW, 1, 'kW', 'Par por giro: sube con más par y con una carrera más corta (el motor gira más rápido).'),
      cifra('Giro máximo', res.rpmMax, 0, 'rpm', 'Baja con una carrera más larga (el pistón corre más por vuelta) y con una biela más larga.'),
      cifra('Consumo a pleno', res.consumoLh, 2, 'L/h', 'Sube con más cilindrada y con mezcla rica (λ menor que 1).'),
    ],
    avisos: [...avisosArmado, ...res.avisos.map((a) => a.mensaje)],
    motor,
  };
}

/** Lo reconocido de cada grafo, para no repetirlo dentro de una hoja ni en cada paso de la prueba (D-154). Las uniones y piezas contadas delatan un grafo a medio armar. */
const RECONOCIDOS = new WeakMap<GrafoVehiculo, { def: BuscarDef; piezas: PiezaColocada[]; uniones: Union[]; cuantas: string; motores: MotorArmado[] }>();

/**
 * Los motores armados a mano del vehículo (D-63), con su configuración paramétrica equivalente. Puro: lo usan las cifras, el combustible, el diagnóstico, la física
 * del banco y el vehículo. Guarda el resultado por grafo (D-154): un grafo no se modifica en sitio (`ModeloVehiculo` da uno nuevo por cambio). Solo lectura.
 */
export function motoresArmados(grafo: GrafoVehiculo, def: BuscarDef): MotorArmado[] {
  const cuantas = `${grafo.piezas.length}:${grafo.uniones.length}`;
  const guardado = RECONOCIDOS.get(grafo);
  if (guardado && guardado.def === def && guardado.piezas === grafo.piezas && guardado.uniones === grafo.uniones && guardado.cuantas === cuantas) return guardado.motores;
  const motores = reconocerMotores(grafo, def);
  RECONOCIDOS.set(grafo, { def, piezas: grafo.piezas, uniones: grafo.uniones, cuantas, motores });
  return motores;
}

function reconocerMotores(grafo: GrafoVehiculo, def: BuscarDef): MotorArmado[] {
  // Sin una pieza cilindro no hay motor armado: es lo de casi todos los vehículos.
  if (!grafo.piezas.some((p) => esCilindroCombustion(def(p.tipo)))) return [];
  const { cuerpos, deLaPieza } = cuerposDelGrafo(grafo, def);
  const medidas: BielaMedida[] = [];
  bielasManivela(grafo, def, cuerpos, juntasDelGrafo(grafo, def, deLaPieza), medidas);
  return motoresDeLasBielas(grafo, def, cuerpos, medidas).map((m) => m.motor);
}

/** Todos los mecanismos reconocidos en el vehículo, en el orden biela-manivela, motores armados, levas, trenes. */
export function reconocerMecanismos(grafo: GrafoVehiculo, def: BuscarDef): MecanismoReconocido[] {
  const { cuerpos, deLaPieza } = cuerposDelGrafo(grafo, def);
  const juntas = juntasDelGrafo(grafo, def, deLaPieza);
  const medidas: BielaMedida[] = [];
  const bielas = bielasManivela(grafo, def, cuerpos, juntas, medidas);
  const motores = motoresDeLasBielas(grafo, def, cuerpos, medidas).map(({ motor, avisos }) => mecanismoDeMotor(grafo, def, motor, avisos));
  return [...bielas, ...motores, ...levas(grafo, def), ...trenes(grafo, def, cuerpos, deLaPieza, juntas)];
}
