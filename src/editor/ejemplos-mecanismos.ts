// Nodo `editor-construccion` (BL-MEC parte 3): el ejemplo guiado «Mi primera biela». Una biela-manivela armada con piezas sueltas (bloques, una bisagra con motor
// en giro continuo y tres uniones hechas con «Unir»), lista para probar en el banco. Es el mismo armado que usan las pruebas de los mecanismos.
// Marco del vehículo: la manivela gira sobre X; el pistón sube y baja a lo largo de Y. Se arma en el punto muerto superior (θ = 0).
import type { GrafoVehiculo, PiezaColocada, Union } from '../contratos/vehiculo';
import type { BuscarDef } from '../vehiculo/geometria';
import { unir } from './unir';

export const ID_EJEMPLO_BIELA = 'primera-biela';

/** Altura del eje de la manivela: sobre un segundo bloque, para que la manivela gire sin tocar la mesa del banco. */
export const EJE_Y = 0.75;
const fija = (uid: string, a: string, pa: string, b: string, pb: string): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: pa }, b: { pieza: b, punto: pb } });

/** El grafo: bancada `b1` (ancla del banco) y `b2` encima con batería, bisagra `m1` en giro continuo, manivela `c1`, biela `d1` y pistón `p1` en su guía (corredera sobre `b1`). */
export function bielaManivela(def: BuscarDef, op: { radioM?: number; largoBielaM?: number; rpm?: number; recorrido?: [number, number]; conViga?: boolean } = {}): GrafoVehiculo {
  const r = op.radioM ?? 0.2;
  const L = op.largoBielaM ?? 0.7;
  const pms = EJE_Y + r + L;
  const piezas: PiezaColocada[] = [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'b2', tipo: 'bloque', nombre: 'Bancada', posicion: [0, EJE_Y, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'e1', tipo: 'bateria', posicion: [0, EJE_Y + 0.375, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'm1', tipo: 'bisagra-motor', posicion: [0.375, EJE_Y, 0], rotacion: [0, 0, -90], enGrilla: true, actuador: { grupo: 1, modo: 'alternar', reposo: 0, activo: 90, giro: { rpm: op.rpm ?? 15 } } },
    { uid: 'c1', tipo: 'bloque', nombre: 'Manivela', posicion: [0.75, EJE_Y, 0], rotacion: [0, 0, 0], enGrilla: true },
    // La biela y el pistón: bloques sueltos al lado de la manivela; los unen las bisagras y la corredera, no la cara que tocan.
    { uid: 'd1', tipo: 'bloque', nombre: 'Biela', posicion: [1.25, EJE_Y + r + L / 2, 0], rotacion: [0, 0, 0], enGrilla: false },
    { uid: 'p1', tipo: 'bloque', nombre: 'Pistón', posicion: [0.75, pms + 0.25, 0], rotacion: [0, 0, 0], enGrilla: false },
  ];
  let g: GrafoVehiculo = {
    nombre: 'Mi primera biela',
    piezas,
    uniones: [fija('u0', 'b1', 'y+', 'b2', 'y-'), fija('u1', 'b2', 'x+', 'm1', 'base'), fija('u2', 'm1', 'salida', 'c1', 'x-'), fija('u3', 'b2', 'y+', 'e1', 'base')],
    cables: [{ uid: 'k1', desde: 'e1', hasta: 'm1' }],
    controles: [],
    anclaBanco: 'b1',
  };
  // Una viga con agujeros pegada a la bancada, solo para verla en las capturas (no es parte del lazo).
  if (op.conViga) {
    g.piezas.push({ uid: 'v1', tipo: 'viga', posicion: [0, EJE_Y, -0.3], rotacion: [0, 0, 0], enGrilla: false });
    g.uniones.push(fija('u4', 'b2', 'z-', 'v1', 'z+'));
  }
  const paso = (a: string, b: string, o: Parameters<typeof unir>[4]) => {
    const res = unir(g, def, a, b, o);
    if (!res.ok) throw new Error(res.motivo);
    g = res.grafo;
  };
  // Pasador de la manivela (a r del eje), bulón del pistón (a L del pasador) y la guía del pistón sobre la bancada.
  paso('c1', 'd1', { tipo: 'bisagra', ancla: [1, EJE_Y + r, 0], eje: 'x' });
  paso('d1', 'p1', { tipo: 'bisagra', ancla: [1, pms, 0], eje: 'x' });
  paso('b2', 'p1', { tipo: 'corredera', ancla: [1, pms, 0], eje: 'y', recorrido: op.recorrido ?? [-(2 * r + 0.05), 0.05] });
  return g;
}

/** Desplazamiento teórico del pistón desde el punto muerto superior, en m (negativo = baja), con la manivela a θ rad: r·cos θ + √(L² − r²·sin² θ) − (r + L). */
export function desplazamientoTeorico(r: number, L: number, theta: number): number {
  const s = Math.sin(theta);
  return r * Math.cos(theta) + Math.sqrt(L * L - r * r * s * s) - (r + L);
}

// — «Mi primer reloj» (F6, D-64): un escape y engranajes de BL-MEC con segundero, minutero y horario. —
// El escape (rueda de 30 dientes, péndulo de 0,994 m: 2 s por diente) da una vuelta por minuto: su eje lleva el segundero. De ahí al minutero, 60:1
// (40/8 · 24/8 · 16/8 · 16/8) y del minutero al horario, 12:1 (24/8 · 16/8 · 16/8 · 16/16, la última de paso para que el horario gire como los otros dos).
// Todo va del lado −Z de la viga, el que mira la cámara del taller: desde ahí, las tres manecillas giran como las de un reloj.

export const ID_EJEMPLO_RELOJ = 'primer-reloj';

/** Altura de la viga y de los ejes del reloj, en m. */
export const RELOJ_Y = 1.1;

/** Un eje del reloj: dónde está (x, en m), los engranajes que lleva (el de atrás gira con el anterior, el de adelante mueve al siguiente) y su manecilla. */
interface EjeReloj {
  id: string;
  x: number;
  /** Dientes del engranaje movido, en el plano `plano`; 0 si es el escape. */
  movido: number;
  /** Dientes del engranaje que mueve al siguiente, un plano más adelante; 0 si no lleva. */
  mueve: number;
  plano: number;
  manecilla?: { uid: string; nombre: string; largoM: number };
}

/** Los ejes, de atrás para adelante. Cada par engranado está en su plano; G mueve a H en su mismo plano (16 con 16). */
const EJES_RELOJ: EjeReloj[] = [
  { id: 'esc', x: 0, movido: 0, mueve: 0, plano: 0, manecilla: { uid: 's1', nombre: 'Segundero', largoM: 0.4 } },
  { id: 'a', x: 0.6, movido: 40, mueve: 8, plano: 0 },
  { id: 'b', x: 1.0, movido: 24, mueve: 8, plano: 1 },
  { id: 'c', x: 1.3, movido: 16, mueve: 8, plano: 2 },
  { id: 'm', x: 1.6, movido: 16, mueve: 8, plano: 3, manecilla: { uid: 's2', nombre: 'Minutero', largoM: 0.25 } },
  { id: 'd', x: 2.0, movido: 24, mueve: 8, plano: 4 },
  { id: 'f', x: 2.3, movido: 16, mueve: 8, plano: 5 },
  { id: 'g', x: 2.6, movido: 16, mueve: 0, plano: 6 },
  { id: 'h', x: 3.0, movido: 16, mueve: 0, plano: 6, manecilla: { uid: 's3', nombre: 'Horario', largoM: 0.2 } },
];

/** El plano k, en z (m): 0,1 m (el espesor de un engranaje) cada uno, hacia −Z desde la cara de la viga. */
const zPlano = (k: number) => -(0.15 + 0.1 * k);

/**
 * El grafo de «Mi primer reloj»: bancada `b1` (ancla del banco) y `b2`, viga `v1` de 3,6 m, el escape `x1` y los engranajes de cada eje girando en la viga
 * (Unir → Bisagra), engranados entre sí (Unir → Engranaje), y las tres manecillas. `escape` ajusta el escape de la pieza (por defecto, el de fábrica).
 */
export function primerReloj(def: BuscarDef, op: { escape?: { largoPenduloM: number; dientes: number } } = {}): GrafoVehiculo {
  const piezas: PiezaColocada[] = [
    { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'b2', tipo: 'bloque', nombre: 'Bancada', posicion: [0, 0.75, 0], rotacion: [0, 0, 0], enGrilla: true },
    { uid: 'v1', tipo: 'viga', posicion: [1.5, RELOJ_Y, 0], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [3.6, 1, 1], ahusado: 0, densidadKgM3: 600 } },
  ];
  const uniones: Union[] = [fija('u0', 'b1', 'y+', 'b2', 'y-'), fija('u1', 'b2', 'y+', 'v1', 'y-')];
  /** El engranaje de cada eje que gira en la viga (el movido, o el escape) y el que mueve al siguiente. */
  const movidoDe = new Map<string, string>();
  const mueveDe = new Map<string, string>();
  for (const e of EJES_RELOJ) {
    const z0 = zPlano(e.plano);
    const uid0 = e.movido === 0 ? 'x1' : `g-${e.id}`;
    piezas.push({
      uid: uid0,
      tipo: e.movido === 0 ? 'escape' : `engranaje-${e.movido}`,
      ...(e.movido === 0 ? { nombre: 'Escape' } : {}),
      posicion: [e.x, RELOJ_Y, z0],
      rotacion: [0, 0, 0],
      enGrilla: false,
      ...(e.movido === 0 && op.escape ? { escape: { ...op.escape } } : {}),
    });
    movidoDe.set(e.id, uid0);
    let frente = uid0;
    let zFrente = z0;
    // El escape mueve con su propio engranaje de 8; los demás llevan uno más adelante, pegado al movido.
    if (e.movido === 0) mueveDe.set(e.id, uid0);
    else if (e.mueve > 0) {
      const uid1 = `p-${e.id}`;
      zFrente = zPlano(e.plano + 1);
      piezas.push({ uid: uid1, tipo: `engranaje-${e.mueve}`, posicion: [e.x, RELOJ_Y, zFrente], rotacion: [0, 0, 0], enGrilla: false });
      uniones.push(fija(`uf-${e.id}`, uid0, 'z-', uid1, 'z+'));
      mueveDe.set(e.id, uid1);
      frente = uid1;
    } else mueveDe.set(e.id, uid0);
    if (e.manecilla) {
      const { uid, nombre, largoM } = e.manecilla;
      // Una tablilla de madera que apunta a las 12, pegada a la cara de adelante del último engranaje de su eje.
      const z = zFrente - 0.05 - 0.02;
      piezas.push({ uid, tipo: 'bloque', nombre, posicion: [e.x, RELOJ_Y + largoM / 2, z], rotacion: [0, 0, 0], enGrilla: false, parametros: { escala: [0.1, largoM / 0.5, 0.08], ahusado: 0, densidadKgM3: 300 } });
      uniones.push(fija(`um-${e.id}`, frente, 'z-', uid, 'z+'));
    }
  }
  let g: GrafoVehiculo = { nombre: 'Mi primer reloj', piezas, uniones, cables: [], controles: [], anclaBanco: 'b1' };
  const paso = (a: string, b: string, o: Parameters<typeof unir>[4]) => {
    const res = unir(g, def, a, b, o);
    if (!res.ok) throw new Error(`${a}–${b}: ${res.motivo}`);
    g = res.grafo;
  };
  // Cada eje gira en la viga.
  for (const e of EJES_RELOJ) paso('v1', movidoDe.get(e.id)!, { tipo: 'bisagra', ancla: [e.x, RELOJ_Y, zPlano(e.plano)], eje: 'z' });
  // Cada eje mueve al siguiente.
  for (let i = 0; i + 1 < EJES_RELOJ.length; i++) paso(mueveDe.get(EJES_RELOJ[i]!.id)!, movidoDe.get(EJES_RELOJ[i + 1]!.id)!, { tipo: 'engranaje' });
  return g;
}

/** Las vueltas de cada manecilla por vuelta del segundero: el minutero 1/60, el horario 1/720 (60 · 12). */
export const RELACION_MANECILLAS = { minutero: 1 / 60, horario: 1 / 720 } as const;
