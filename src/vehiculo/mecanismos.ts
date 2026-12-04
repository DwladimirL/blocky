// Nodo `modelo-vehiculo` (D-39): qué piezas van de cada lado de un actuador y dónde quedan en su posición de reposo. Puro: sin física ni DOM.
// El grafo guarda la pieza tal como se armó (el actuador en 0° o en 0 m); `reposo` es un desplazamiento desde esa pose. La física arma los cuerpos con
// las mismas reglas: lo unido por la cara `base` va en un cuerpo, lo unido por la cara móvil en otro.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Uid } from '../contratos/comunes';
import type { ConfiguracionActuador, GrafoVehiculo, PiezaColocada } from '../contratos/vehiculo';
import { configuracionDeActuador } from '../stats/mecanismo';
import { cuaternionDe, type BuscarDef } from './geometria';

/** El punto de unión fijo de todo actuador (la cara que va con el cuerpo de arriba). */
export const PUNTO_BASE = 'base';
/** El punto de unión que se mueve: la salida de la bisagra o la punta del pistón. */
export const PUNTO_MOVIL: Record<'bisagra-motor' | 'piston', string> = { 'bisagra-motor': 'salida', piston: 'punta' };
/**
 * Eje local (en el marco de la pieza) sobre el que gira la bisagra con motor: Y, la línea de la base a la salida, igual que la física (la unión revoluta usa la normal
 * del punto `salida`; src/fisica/simulacion.ts). Ángulo positivo = giro a derechas alrededor de ese eje, como en Rapier. El pistón se mueve a lo largo de su eje Y.
 */
export const EJE_BISAGRA_LOCAL = new Vector3(0, 1, 0);
export const EJE_PISTON_LOCAL = new Vector3(0, 1, 0);

/**
 * Evento del documento con que el dibujo avisa qué vehículo entró o salió de la prueba: los botones en pantalla lo oyen para mostrar solo los grupos que el vehículo usa
 * y el de cámara si hay piezas cámara. `detail`: `{ grupos: number[]; camaras: number }` (`camaras` cuenta las piezas cámara, sin la de persecución; todo en 0 al salir).
 */
export const EVENTO_VEHICULO_EN_MANEJO = 'bl:vehiculo-en-manejo';
export interface DetalleVehiculoEnManejo {
  grupos: number[];
  camaras: number;
  /** F5 (D-38): los modos de la lógica del vehículo, en orden (el primero es el de arranque). Ausente o vacío: sin botón de modo. */
  modos?: string[];
}

/** Evento del documento con que se avisa el modo activo de la lógica al probar (`detail`: `{ modo: string | null }`); lo oye el botón táctil de modo. Lo dispara `Interfaz.mostrarEstadoLogica`. */
export const EVENTO_MODO_LOGICA = 'bl:modo-logica';
export interface DetalleModoLogica {
  modo: string | null;
}

/** Evento del documento con que la interfaz pide resaltar piezas en la prueba (avisos de mecanismo, D-35). `detail`: `{ piezas: { uid: string; nivel: 'amarillo' | 'rojo' }[] }`; lista vacía las apaga. */
export const EVENTO_RESALTAR_PIEZAS = 'bl:resaltar-piezas';
export interface DetalleResaltar {
  piezas: { uid: Uid; nivel: 'amarillo' | 'rojo' }[];
}

/** Evento con que el dibujo dice qué cámara está activa. `detail`: `{ texto: string | null; indice: number; total: number }`; `texto` es null si solo hay la de persecución. */
export const EVENTO_CAMARA_ACTIVA = 'bl:camara-activa';
export interface DetalleCamaraActiva {
  texto: string | null;
  indice: number;
  total: number;
}

export interface LadosActuador {
  /** Piezas que se quedan con la base (sin contar el actuador). */
  base: Set<Uid>;
  /** Piezas que se mueven con el actuador (sin contarlo): lo unido a su cara móvil y lo que cuelga de ahí. */
  movil: Set<Uid>;
  /** true si los dos lados están unidos por otro camino (un anillo): el actuador no puede moverse, queda rígido. */
  cerrado: boolean;
}

/** Piezas unidas (por una unión o por estar soldadas) a las de `inicio` sin pasar por `excluida` (el actuador). */
function alcanzables(grafo: GrafoVehiculo, excluida: Uid, inicio: Uid[]): Set<Uid> {
  const vecinas = new Map<Uid, Set<Uid>>();
  const enlazar = (a: Uid, b: Uid) => {
    if (a === excluida || b === excluida) return;
    if (!vecinas.has(a)) vecinas.set(a, new Set());
    if (!vecinas.has(b)) vecinas.set(b, new Set());
    vecinas.get(a)!.add(b);
    vecinas.get(b)!.add(a);
  };
  for (const u of grafo.uniones) enlazar(u.a.pieza, u.b.pieza);
  // Las soldadas son un solo cuerpo: se alcanzan unas a otras.
  const porSoldadura = new Map<string, Uid[]>();
  for (const p of grafo.piezas) if (p.soldadura) porSoldadura.set(p.soldadura, [...(porSoldadura.get(p.soldadura) ?? []), p.uid]);
  for (const miembros of porSoldadura.values()) for (let i = 1; i < miembros.length; i++) enlazar(miembros[0]!, miembros[i]!);
  const visitadas = new Set<Uid>();
  const pila = inicio.filter((u) => u !== excluida);
  while (pila.length) {
    const u = pila.pop()!;
    if (visitadas.has(u)) continue;
    visitadas.add(u);
    for (const v of vecinas.get(u) ?? []) if (!visitadas.has(v)) pila.push(v);
  }
  return visitadas;
}

/** Los dos lados de un actuador colocado. Si `uid` no es un actuador del grafo, ambos lados salen vacíos. */
export function ladosDeActuador(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): LadosActuador {
  const pieza = grafo.piezas.find((p) => p.uid === uid);
  const a = pieza && def(pieza.tipo)?.actuador;
  if (!pieza || !a) return { base: new Set(), movil: new Set(), cerrado: false };
  const puntoMovil = PUNTO_MOVIL[a.tipo];
  const alPunto = (punto: string): Uid[] =>
    grafo.uniones.flatMap((u) => (u.a.pieza === uid && u.a.punto === punto ? [u.b.pieza] : u.b.pieza === uid && u.b.punto === punto ? [u.a.pieza] : []));
  const base = alcanzables(grafo, uid, alPunto(PUNTO_BASE));
  const movil = alcanzables(grafo, uid, alPunto(puntoMovil));
  const cerrado = [...movil].some((u) => base.has(u));
  return { base, movil, cerrado };
}

/** El actuador mueve algo solo si tiene un lado móvil sin anillo. */
export function mueveAlgo(l: LadosActuador): boolean {
  return !l.cerrado && l.movil.size > 0;
}

/** Los actuadores del grafo con su definición, en el orden de las piezas. */
export function actuadoresDe(grafo: GrafoVehiculo, def: BuscarDef): PiezaColocada[] {
  return grafo.piezas.filter((p) => !!def(p.tipo)?.actuador);
}

/** Los grupos de acción (1 a 9) que algún actuador del vehículo usa, o que una regla de la lógica cita con un bloque `tecla`, de menor a mayor. Un botón táctil por cada uno. */
export function gruposUsados(grafo: GrafoVehiculo, def: BuscarDef): number[] {
  const grupos = new Set<number>();
  for (const b of grafo.logica?.bloques ?? []) if (b.tipo === 'tecla') grupos.add(b.parametros.grupo);
  for (const p of actuadoresDe(grafo, def)) {
    const g = configuracionDeActuador(p, def(p.tipo)!.actuador!).grupo;
    if (g !== null) grupos.add(g);
  }
  return [...grupos].sort((x, y) => x - y);
}

/** Qué actuadores se mueven con un grupo (para decirlo en el panel: «también mueve…»). */
export function actuadoresDelGrupo(grafo: GrafoVehiculo, def: BuscarDef, grupo: number): PiezaColocada[] {
  return actuadoresDe(grafo, def).filter((p) => configuracionDeActuador(p, def(p.tipo)!.actuador!).grupo === grupo);
}

/**
 * La transformación del lado móvil de un actuador con la posición `valor` (grados en la bisagra, m en el pistón), en el marco del vehículo:
 * una vuelta alrededor del pasador de la bisagra, o un desplazamiento a lo largo del eje del pistón.
 */
export function transformacionDeActuador(pieza: PiezaColocada, tipo: 'bisagra-motor' | 'piston', valor: number): Matrix4 {
  const q: Quaternion = cuaternionDe(pieza.rotacion);
  const centro = new Vector3(...pieza.posicion);
  if (tipo === 'bisagra-motor') {
    const eje = EJE_BISAGRA_LOCAL.clone().applyQuaternion(q).normalize();
    const giro = new Quaternion().setFromAxisAngle(eje, (valor * Math.PI) / 180);
    return new Matrix4()
      .makeTranslation(centro.x, centro.y, centro.z)
      .multiply(new Matrix4().makeRotationFromQuaternion(giro))
      .multiply(new Matrix4().makeTranslation(-centro.x, -centro.y, -centro.z));
  }
  const eje = EJE_PISTON_LOCAL.clone().applyQuaternion(q).normalize();
  // La punta del pistón sale por su cara +Y local: un valor positivo la aleja de la base.
  return new Matrix4().makeTranslation(eje.x * valor, eje.y * valor, eje.z * valor);
}

/**
 * Dónde queda cada pieza del lado móvil de un actuador con su posición de reposo (D-39): una matriz que lleva la pieza de su pose del grafo a su pose de reposo.
 * Las piezas que no se mueven no salen. Con actuadores uno dentro del otro, la matriz compone de adentro hacia afuera (el exterior arrastra al interior).
 * `valorDe` da la posición que se dibuja por actuador; por defecto, el reposo de su configuración.
 */
export function posesDeReposo(grafo: GrafoVehiculo, def: BuscarDef, valorDe?: (p: PiezaColocada, c: ConfiguracionActuador) => number): Map<Uid, Matrix4> {
  const lista = actuadoresDe(grafo, def)
    .map((p) => {
      const a = def(p.tipo)!.actuador!;
      return { p, a, lados: ladosDeActuador(grafo, def, p.uid), c: configuracionDeActuador(p, a) };
    })
    .filter((e) => mueveAlgo(e.lados))
    // Los de lado móvil más chico primero: el que contiene a otro lo arrastra después.
    .sort((x, y) => x.lados.movil.size - y.lados.movil.size);
  const poses = new Map<Uid, Matrix4>();
  for (const e of lista) {
    const valor = valorDe ? valorDe(e.p, e.c) : e.c.reposo;
    if (valor === 0) continue;
    const t = transformacionDeActuador(e.p, e.a.tipo, valor);
    for (const u of e.lados.movil) poses.set(u, t.clone().multiply(poses.get(u) ?? new Matrix4()));
  }
  return poses;
}
