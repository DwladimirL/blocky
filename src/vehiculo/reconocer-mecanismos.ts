// Nodo `modelo-vehiculo` (BL-MEC parte 3): reconoce los mecanismos que se armaron con piezas sueltas y da sus cifras antes de probarlos.
// - Biela-manivela: una manivela que gira sobre la bancada, una biela y un pistón que desliza en su guía. Da la carrera, λ = r/L, el desfase y avisa si el lazo no
//   da la vuelta (biela corta) o si el recorrido de la corredera corta la carrera.
// - Trenes de engranajes y correas: a cuántas rpm gira cada eje movido por un motor en giro continuo.
// - Levas: la carrera de su seguidor.
// Puro: sin física. Lee la geometría tal como se armó (las uniones con su ancla y su eje).
import { Vector3 } from 'three';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { relacionAcople } from './acoples';
import { cuaternionDe, puntosEnVehiculo, type BuscarDef } from './geometria';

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
}

export interface CifraMecanismo {
  nombre: string;
  valor: string;
  unidad: string;
  /** Qué la sube o la baja (regla de las cifras). */
  queLaMueve: string;
}

export interface MecanismoReconocido {
  tipo: 'biela-manivela' | 'tren' | 'leva';
  titulo: string;
  piezas: Uid[];
  cifras: CifraMecanismo[];
  /** Lo que impide que funcione o lo que lo frena, en una frase cada uno. */
  avisos: string[];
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
    juntas.push({ a, b, ancla, eje, desliza: u.tipo === 'corredera', ...(u.recorrido ? { recorrido: [...u.recorrido] as [number, number] } : {}) });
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

function bielasManivela(grafo: GrafoVehiculo, def: BuscarDef, cuerpos: Uid[][], juntas: Junta[]): MecanismoReconocido[] {
  const r: MecanismoReconocido[] = [];
  const nombre = (c: number) => {
    const p = grafo.piezas.find((x) => x.uid === cuerpos[c]![0]);
    return p ? (p.nombre ?? def(p.tipo)?.nombre ?? p.tipo) : '—';
  };
  const giros = juntas.filter((j) => !j.desliza);
  for (const guia of juntas.filter((j) => j.desliza)) {
    for (const [bancada, piston, ladoPiston] of [[guia.a, guia.b, 1], [guia.b, guia.a, -1]] as const) {
      // La bancada es el cuerpo más grande de los dos (con la misma cantidad de piezas, el lado `a` de la corredera): así no se cuenta el mismo lazo al revés.
      const nb = cuerpos[bancada]!.length;
      const np = cuerpos[piston]!.length;
      if (nb < np || (nb === np && ladoPiston < 0)) continue;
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

/** Todos los mecanismos reconocidos en el vehículo, en el orden biela-manivela, levas, trenes. */
export function reconocerMecanismos(grafo: GrafoVehiculo, def: BuscarDef): MecanismoReconocido[] {
  const { cuerpos, deLaPieza } = cuerposDelGrafo(grafo, def);
  const juntas = juntasDelGrafo(grafo, def, deLaPieza);
  return [...bielasManivela(grafo, def, cuerpos, juntas), ...levas(grafo, def), ...trenes(grafo, def, cuerpos, deLaPieza, juntas)];
}
