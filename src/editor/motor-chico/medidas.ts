// Nodos `piezas-chicas` y `piezas-motor` (F17, D-149, D-151): cambia una medida de una pieza ya puesta sin romper sus uniones. Lo que está unido se corre con ella (la culata
// sube con el bloque, el pistón con la biela), las medidas que comparten dos piezas del mismo cilindro cambian juntas y el lazo del motor se vuelve a cerrar. Si algo dejaría
// de encajar, no cambia nada y dice por qué. Puro: da un grafo nuevo, para un solo paso de Deshacer.
import { Quaternion, Vector3 } from 'three';
import { acotarMedida, esUnionAcople, medidaDe, medidasAjustablesDe, type MedidaAjustable } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { recorridoEnCamisa } from '../../contratos/conectores';
import { CONECTORES_MOTOR, MEDIDAS_MOTOR, NOMBRE_DE_PAPEL, papelDeTipo } from '../../contratos/motor-chico';
import { PUNTO_LIBRE, unionesSinRomper, type GrafoVehiculo, type PiezaColocada, type Union } from '../../contratos/vehiculo';
import { conMedida } from '../../historial/nombres';
import { cajaOrientada, cuaternionDe, puntosEnVehiculo, v3, type BuscarDef } from '../../vehiculo/geometria';
import { grados } from '../../vehiculo/completar-motor';
import { bulonConBiela, conectorEn, marcoDeMotor, poseDeBiela, poseDePiston, tramosDe, type PiezasDelTramo, type PosePieza } from '../../vehiculo/guia-motor';
import { conQueChoca } from '../candidata';
import { conArticulo, nombreCortoDe } from '../conectores/nombres';
import { conectoresPuestos } from '../conectores/puestos';

export type CambioDeMedida =
  | {
      ok: true;
      grafo: GrafoVehiculo;
      /** El nombre del paso en el historial: «Largo 105 mm». */
      nombre: string;
      medida: MedidaAjustable;
      valor: number;
      /** El valor pedido se salía de los límites y se usó el último. */
      recortada: boolean;
      /** Las otras piezas que toman la misma medida. */
      arrastra: Uid[];
    }
  | { ok: false; motivo: string; choca: Uid | null };

const K = CONECTORES_MOTOR;
const IGUAL_M = 1e-3;
const r4 = (x: number) => Math.round(x * 1e4) / 1e4 || 0;
const no = (motivo: string, choca: Uid | null = null): CambioDeMedida => ({ ok: false, motivo, choca });

/** Las piezas del mismo cilindro que llevan la misma medida que `p` y están unidas a él, con `p`. Pura. */
export function comparten(tramos: readonly PiezasDelTramo[], p: PiezaColocada, medida: string): PiezaColocada[] {
  const t = tramos.find((x) => [x.bloque, x.apoyo && x.ciguenal, x.cilindro && x.piston, x.tapado ? x.culata : undefined].some((y) => y && y.uid === p.uid));
  if (!t) return [p];
  const otras = [t.bloque, t.apoyo && t.ciguenal, t.cilindro && t.piston, t.tapado ? t.culata : undefined].filter((x): x is PiezaColocada => !!x);
  const laLleva = (x: PiezaColocada) => MEDIDAS_MOTOR[papelDeTipo(x.tipo)!].some((m) => m.id === medida);
  return laLleva(p) ? otras.filter(laLleva) : [p];
}

/** Cambia `medida` de la pieza `uid` a `valor` (llevado a su paso y a sus límites). No cambia el grafo que recibe. Pura. */
export function cambiarMedida(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, medida: string, valor: number): CambioDeMedida {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const m = medidasAjustablesDe(p && def(p.tipo)).find((x) => x.id === medida);
  if (!p || !m) return no('esa pieza no tiene esa medida');
  const { valor: v, recortada } = acotarMedida(m, valor);
  const nombreDe = (x: Uid) => conArticulo(nombreCortoDe(grafo, def, x));
  const tramos = papelDeTipo(p.tipo) ? tramosDe(grafo, def) : [];
  const conEsa = (x: PiezaColocada): PiezaColocada => {
    const { [medida]: _antes, ...resto } = x.medidas ?? {};
    const medidas = v === m.porDefecto ? resto : { ...resto, [medida]: v };
    const { medidas: _todas, ...sinMedidas } = x;
    return Object.keys(medidas).length ? { ...sinMedidas, medidas } : sinMedidas;
  };
  const cambian = new Map(comparten(tramos, p, medida).filter((x) => x.uid === uid || medidaDe(m, x) !== v).map((x) => [x.uid, conEsa(x)]));
  const paso = { nombre: m.unidad === 'mm' ? conMedida(m.nombre, v, 'mm') : `${m.nombre} ${v}${m.unidad === '°' ? '°' : ''}`, medida: m, valor: v, recortada, arrastra: [...cambian.keys()].filter((x) => x !== uid) };
  if (medidaDe(m, p) === v && cambian.size === 1) return { ok: true, grafo, ...paso };

  const eran = new Map(grafo.piezas.map((x) => [x.uid, x]));
  const uniones = unionesSinRomper(grafo.uniones);
  const vecinas = new Map<Uid, Union[]>();
  for (const u of uniones) for (const x of [u.a.pieza, u.b.pieza]) vecinas.set(x, [...(vecinas.get(x) ?? []), u]);

  // — Cuánto se corre, por la medida, el punto de una pieza donde está esa unión (la pieza quieta) —
  let perdido: string | null = null;
  const corre = (x: Uid, u: Union): Vector3 => {
    const nada = new Vector3();
    const nueva = cambian.get(x);
    if (!nueva) return nada;
    const vieja = eran.get(x)!;
    const d = def(vieja.tipo)!;
    const lado = u.a.pieza === x ? 'a' : 'b';
    const id = u.conector?.[lado]?.id;
    if (id) {
      const [antes, ahora] = [vieja, nueva].map((q) => conectoresPuestos(d, q).pasantes.find((c) => c.id === id));
      if (antes && ahora) return ahora.posicion.clone().sub(antes.posicion);
      if (antes) {
        const otra = u.a.pieza === x ? u.b.pieza : u.a.pieza;
        perdido = `así ${nombreDe(x)} pierde el agujero donde va ${nombreDe(otra)}: quítala antes`;
        return nada;
      }
    }
    const extremo = u[lado];
    if (extremo.punto === PUNTO_LIBRE) {
      const n = extremo.normal && new Vector3(...extremo.normal);
      if (!n) return nada;
      const asoma = (q: PiezaColocada) => {
        const c = cajaOrientada(d, q);
        return c.centro.dot(n) + c.ejes.reduce((s, e, i) => s + Math.abs(e.dot(n)) * c.mitad[i]!, 0);
      };
      return n.multiplyScalar(asoma(nueva) - asoma(vieja));
    }
    const [antes, ahora] = [vieja, nueva].map((q) => puntosEnVehiculo(d, q).find((c) => c.id === extremo.punto));
    if (!antes || !ahora) return nada;
    // De una cara solo cuenta cuánto sube o baja: lo que está encima se queda en su sitio de la cuadrícula.
    const fino = conectorEn(d, vieja, extremo.punto);
    return antes.tipos.includes('fija') || !fino ? antes.normal.clone().multiplyScalar(ahora.posicion.clone().sub(antes.posicion).dot(antes.normal)) : ahora.posicion.clone().sub(antes.posicion);
  };

  // — Lo unido se corre con ella: de una pieza quieta hacia afuera —
  const cerrados = tramos.filter((t) => t.apoyo && t.munequilla && t.ciguenal && t.biela);
  const deLazo = new Set(cerrados.flatMap((t) => [t.munequilla, t.bulon, t.cilindro].flatMap((u) => (u ? [u.uid] : []))));
  const despl = new Map<Uid, Vector3>();
  const llevar = (raiz: Uid, desde: Vector3) => {
    despl.set(raiz, desde);
    const cola = [raiz];
    for (let x = cola.shift(); x !== undefined; x = cola.shift())
      for (const u of vecinas.get(x) ?? []) {
        const otra = u.a.pieza === x ? u.b.pieza : u.a.pieza;
        if (deLazo.has(u.uid) || esUnionAcople(u.tipo) || despl.has(otra)) continue;
        despl.set(otra, despl.get(x)!.clone().add(corre(x, u)).sub(corre(otra, u)));
        cola.push(otra);
      }
  };
  for (const x of cambian.keys()) {
    if (despl.has(x)) continue;
    const t = tramos.find((y) => [y.bloque, y.ciguenal, y.biela, y.piston, y.culata].some((z) => z?.uid === x));
    const centro = t?.bloque.uid ?? x;
    const junto = (vecinas.get(centro) ?? []).filter((u) => !esUnionAcople(u.tipo) && !deLazo.has(u.uid)).map((u) => (u.a.pieza === centro ? u.b.pieza : u.a.pieza));
    const quietas = junto.filter((y) => !cambian.has(y) && (!t || !papelDeTipo(eran.get(y)!.tipo)));
    const deAfuera = quietas.find((y) => eran.get(y)!.conjunto !== eran.get(centro)!.conjunto);
    const raiz = deAfuera ?? quietas[0];
    if (raiz !== undefined) llevar(raiz, new Vector3());
    else if (t && cambian.has(centro)) {
      // Un motor que no está unido a nada crece desde su base: no se hunde en la mesa.
      const base = (q: PiezaColocada) => puntosEnVehiculo(def(q.tipo)!, q).find((c) => c.id === 'base')!.posicion;
      llevar(centro, base(eran.get(centro)!).sub(base(cambian.get(centro)!)));
    } else llevar(centro, new Vector3());
    if (!despl.has(x)) llevar(x, new Vector3());
  }

  // — Las piezas donde quedan —
  const quedan = new Map<Uid, PiezaColocada>();
  const poner = (x: Uid, pose?: PosePieza) => {
    const base = cambian.get(x) ?? eran.get(x)!;
    const d = despl.get(x);
    if (pose) quedan.set(x, { ...base, posicion: v3(pose.posicion).map(r4) as Vec3, rotacion: grados(pose.giro) });
    else if (cambian.has(x) || (d && d.length() > 1e-6)) quedan.set(x, { ...base, posicion: d ? (base.posicion.map((y, i) => r4(y + d.getComponent(i))) as Vec3) : base.posicion });
  };
  const ahi = (x: Uid) => quedan.get(x) ?? eran.get(x)!;
  for (const t of cerrados) for (const x of [t.biela!, t.piston]) if (x && !cambian.has(x.uid)) despl.set(x.uid, despl.get(t.bloque.uid) ?? new Vector3());
  for (const x of new Set([...despl.keys(), ...cambian.keys()])) poner(x);
  for (const t of cerrados) {
    if (![t.bloque, t.ciguenal!, t.biela!, t.piston].some((x) => x && cambian.has(x.uid))) continue;
    const marco = marcoDeMotor(def, ahi(t.bloque.uid), ahi(t.ciguenal!.uid));
    const biela = ahi(t.biela!.uid);
    const bulon = marco && bulonConBiela(marco, medidaDe(MEDIDAS_MOTOR.biela[0]!, biela) / 1000);
    if (!marco?.munequilla || !bulon) return no('con esa medida la biela no llega al cilindro', biela.uid);
    poner(biela.uid, poseDeBiela(def(biela.tipo)!, biela.medidas, marco, marco.munequilla.posicion, bulon)!);
    if (!t.piston) continue;
    const piston = ahi(t.piston.uid);
    if (t.bulon) poner(piston.uid, poseDePiston(def(piston.tipo)!, piston.medidas, marco, bulon)!);
    else if (t.cilindro) {
      despl.set(piston.uid, (despl.get(t.bloque.uid) ?? new Vector3()).clone().add(corre(t.bloque.uid, t.cilindro)));
      poner(piston.uid);
    }
  }
  if (perdido) return no(perdido);

  // — Las uniones van con sus piezas, y las dos puntas tienen que seguir en el mismo sitio —
  const giroDe = (x: Uid) => (quedan.has(x) ? cuaternionDe(ahi(x).rotacion).multiply(cuaternionDe(eran.get(x)!.rotacion).invert()) : new Quaternion());
  const llevarPunto = (x: Uid, u: Union, punto: Vector3) => punto.clone().sub(new Vector3(...eran.get(x)!.posicion)).add(corre(x, u)).applyQuaternion(giroDe(x)).add(new Vector3(...ahi(x).posicion));
  const nuevas: Union[] = [];
  for (const u of grafo.uniones) {
    const [a, b] = [u.a.pieza, u.b.pieza];
    if (u.rota || (!quedan.has(a) && !quedan.has(b))) {
      nuevas.push(u);
      continue;
    }
    if (esUnionAcople(u.tipo)) {
      const aparta = new Vector3(...ahi(a).posicion).sub(new Vector3(...eran.get(a)!.posicion)).distanceTo(new Vector3(...ahi(b).posicion).sub(new Vector3(...eran.get(b)!.posicion)));
      if (cambian.has(a) || cambian.has(b) || aparta > IGUAL_M) return no(`dejaría de engranar con ${nombreDe(cambian.has(a) ? b : a)}: quítalo antes y ponlo después`, cambian.has(a) ? b : a);
      nuevas.push(u);
      continue;
    }
    const donde = u.ancla ? new Vector3(...u.ancla) : new Vector3(...eran.get(a)!.posicion);
    const [pa, pb] = [llevarPunto(a, u, donde), llevarPunto(b, u, donde)];
    const hueco = pb.clone().sub(pa);
    if (u.tipo === 'corredera' && u.eje) hueco.projectOnPlane(new Vector3(...u.eje).applyQuaternion(giroDe(a)).normalize());
    if (hueco.length() > IGUAL_M) return no(`${nombreDe(a)} y ${nombreDe(b)} dejarían de tocarse: suelta una de las dos antes`, cambian.has(a) ? b : a);
    const c = u.conector;
    const macho = (['a', 'b'] as const).find((l) => c?.[l].clase === 'eje' || c?.[l].clase === 'pasador');
    if (macho && cambian.has(u[macho].pieza)) {
      const suyo = conectoresPuestos(def(ahi(u[macho].pieza).tipo)!, ahi(u[macho].pieza)).pasantes.find((x) => x.id === c![macho].id);
      const agujero = macho === 'a' ? pb : pa;
      if (suyo && Math.abs(agujero.clone().sub(suyo.posicion).dot(suyo.eje)) > suyo.largoM / 2 + IGUAL_M) return no(`así queda corto y se sale de ${nombreDe(macho === 'a' ? b : a)}`, macho === 'a' ? b : a);
    }
    const recibe = c && (c.b.clase === 'agujero' || c.b.clase === 'camisa') ? b : a;
    const n: Union = { ...u };
    if (u.ancla) n.ancla = v3(recibe === b ? pb : pa).map(r4) as Vec3;
    if (u.eje) n.eje = v3(new Vector3(...u.eje).applyQuaternion(giroDe(recibe))).map((x) => Math.round(x * 1e6) / 1e6 || 0) as Vec3;
    nuevas.push(n);
  }
  // Los topes del pistón, desde donde quedó y con el cilindro que tiene ahora.
  for (const t of tramos) {
    if (!t.cilindro || !t.piston || ![t.bloque.uid, t.piston.uid].some((x) => quedan.has(x))) continue;
    const u = nuevas.find((x) => x.uid === t.cilindro!.uid)!;
    const [bloque, piston] = [ahi(t.bloque.uid), ahi(t.piston.uid)];
    const [camisa, costado] = [conectorEn(def(bloque.tipo), bloque, K.bloque.cilindro)!, conectorEn(def(piston.tipo), piston, K.piston.costado)!];
    u.ancla = v3(camisa.posicion).map(r4) as Vec3;
    const recorrido = recorridoEnCamisa(camisa.largoM, costado.largoM, costado.posicion.clone().sub(camisa.posicion).dot(camisa.eje), u.b.pieza === piston.uid ? 'b' : 'a');
    if (recorrido) u.recorrido = recorrido;
    else delete u.recorrido;
  }
  const g: GrafoVehiculo = { ...grafo, piezas: grafo.piezas.map((x) => quedan.get(x.uid) ?? x), uniones: nuevas };

  // — Que no se meta en otra pieza que antes no tocaba —
  const juntas = new Map(tramos.flatMap((t) => [t.bloque, t.ciguenal, t.biela, t.piston, t.culata].flatMap((x) => (x ? [[x.uid, t] as const] : []))));
  for (const x of quedan.keys()) {
    const ignorar = new Set<Uid>(juntas.has(x) ? [...juntas].filter(([, t]) => t === juntas.get(x)).map(([y]) => y) : []);
    // Lo que se corrió lo mismo que ella no cambia de sitio respecto de ella.
    if (!cambian.has(x)) for (const y of quedan.keys()) if (!cambian.has(y) && despl.get(x)?.distanceTo(despl.get(y) ?? new Vector3(9, 9, 9)) === 0) ignorar.add(y);
    for (let con = conQueChoca(g, def, ahi(x), ignorar); con; con = conQueChoca(g, def, ahi(x), ignorar)) {
      if (!conQueChoca({ piezas: [eran.get(con)!] }, def, eran.get(x)!)) return no(`no cabe: ${x === uid ? '' : `${nombreDe(x)} `}chocaría con ${nombreDe(con)}`, con);
      ignorar.add(con);
    }
  }
  return { ok: true, grafo: g, ...paso };
}

const enLista = (l: readonly string[]) => {
  const t = l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0]!;
  return `${t[0]!.toUpperCase()}${t.slice(1)}`;
};
const nombresDePapel = (piezas: readonly PiezaColocada[]) => piezas.map((x) => papelDeTipo(x.tipo)).flatMap((x) => (x ? [NOMBRE_DE_PAPEL[x]] : []));

/** «El pistón y la culata cambian con ella. Es un solo Deshacer.»: lo que se dice antes de tocar − o + en una medida que comparten; null si solo cambia ella. Pura. */
export function textoComparte(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid, medida: string): string | null {
  const p = grafo.piezas.find((x) => x.uid === uid);
  const papel = p && papelDeTipo(p.tipo);
  if (!papel) return null;
  const otras = nombresDePapel(comparten(tramosDe(grafo, def), p, medida).filter((x) => x.uid !== uid));
  return otras.length ? `${enLista(otras)} ${otras.length > 1 ? 'cambian' : 'cambia'} con ${NOMBRE_DE_PAPEL[papel].startsWith('la ') ? 'ella' : 'él'}. Es un solo Deshacer.` : null;
}

/** «El pistón y la culata también pasan a 55 mm.»: lo que se dice al cambiar una medida que comparten; null si solo cambió ella. Pura. */
export function textoArrastra(grafo: GrafoVehiculo, c: CambioDeMedida): string | null {
  if (!c.ok || !c.arrastra.length) return null;
  const papeles = nombresDePapel(c.arrastra.map((x) => grafo.piezas.find((p) => p.uid === x)!));
  return `${enLista(papeles)} también ${papeles.length > 1 ? 'pasan' : 'pasa'} a ${c.valor} ${c.medida.unidad}. Es un solo Deshacer.`;
}
