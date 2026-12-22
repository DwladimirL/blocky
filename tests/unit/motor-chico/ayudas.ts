// Ayudas de BL-T17-MOTOR (D-151, D-152): motores chicos con las piezas de verdad, armados de dos maneras que no se conocen entre sí: escritos a mano con sus medidas, y con el
// encaje, como el jugador.
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { MedidasPieza } from '../../../src/contratos/catalogo';
import type { Vec3 } from '../../../src/contratos/comunes';
import { PIEZAS_MOTOR_CHICO_EJEMPLO } from '../../../src/contratos/ejemplos';
import { TIPO_DE_PAPEL, type PapelMotor } from '../../../src/contratos/motor-chico';
import { grafoVacio, type GrafoVehiculo, type PiezaColocada, type Union } from '../../../src/contratos/vehiculo';
import { grafoCon, type ExtrasPieza } from '../../../src/editor/candidata';
import { ManoEncaje, type ResultadoMano } from '../../../src/editor/conectores/mano';
import { conectorEn } from '../../../src/vehiculo/guia-motor';
import { dedo } from '../encaje-f16/ayudas';

export const catalogo = cargarCatalogo(CATALOGO_F13);
export const def = catalogo.obtener;
const deEjemplo = new Map(PIEZAS_MOTOR_CHICO_EJEMPLO.map((d) => [d.id, d]));
/** El catálogo con las piezas de prueba del contrato en lugar de las del juego: con ellas se leen sus ejemplos. */
export const defEjemplo: typeof def = (tipo) => deEjemplo.get(tipo) ?? def(tipo);

export interface MedidasMotor {
  carrera?: number;
  largo?: number;
  alto?: number;
  diametro?: number;
  /** El del pistón, si no es el del cilindro. */
  diametroPiston?: number;
  angulo?: number;
}
export const UIDS = { chasis: 'b1', tanque: 't1', bloque: 'm1', ciguenal: 'c1', biela: 'd1', piston: 'p1', culata: 'k1', volante: 'v1' } as const;

/**
 * El motor de un cilindro escrito a mano, sin pasar por el encaje ni por la guía: chasis de 0,5 m, el eje a 0,58 m y el pistón hacia arriba. Las cifras (80 mm bajo el eje,
 * cilindro desde 40 mm, pistón de 40) se escriben aquí otra vez a propósito.
 */
export function motorAMano(op: MedidasMotor = {}): GrafoVehiculo {
  const { carrera = 50, largo = 100, alto = 150, diametro = 50, diametroPiston = diametro, angulo = 0 } = op;
  const [r, L, H, a] = [carrera / 2000, largo / 1000, alto / 1000, (angulo * Math.PI) / 180];
  const eje = 0.58;
  const [my, mz] = [r * Math.cos(a), r * Math.sin(a)];
  const bulon = my + Math.sqrt(L * L - mz * mz);
  const red = (v: Vec3) => v.map((x) => Math.round(x * 1e4) / 1e4 || 0) as Vec3;
  const una = (uid: string, papel: PapelMotor, posicion: Vec3, medidas: MedidasPieza, rotacion: Vec3 = [0, 0, 0]): PiezaColocada => ({ uid, tipo: TIPO_DE_PAPEL[papel], posicion: red(posicion), rotacion, enGrilla: false, medidas });
  const inclina = (Math.atan2(-mz, bulon - my) * 180) / Math.PI;
  const piezas: PiezaColocada[] = [
    { uid: UIDS.chasis, tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true },
    una(UIDS.bloque, 'bloque', [0, eje + (H - 0.08) / 2, 0], { alto, diametro }),
    una(UIDS.ciguenal, 'ciguenal', [0, eje, 0], { carrera, angulo }),
    una(UIDS.biela, 'biela', [0, eje + (my + bulon) / 2, mz / 2], { largo }, [Math.round(inclina * 1000) / 1000 || 0, 0, 0]),
    una(UIDS.piston, 'piston', [0, eje + bulon, 0], { diametro: diametroPiston }),
    una(UIDS.culata, 'culata', [0, eje + H + 0.02, 0], { diametro }),
    { uid: UIDS.tanque, tipo: 'tanque-combustible', posicion: [0, 0.25, -0.5], rotacion: [0, 0, 0], enGrilla: true },
  ];
  const union = (uid: string, tipo: Union['tipo'], x: [string, string], y: [string, string], mas: Partial<Union> = {}): Union => ({ uid, tipo, a: { pieza: x[0], punto: x[1] }, b: { pieza: y[0], punto: y[1] }, ...mas });
  const gira = (y: number, z: number) => ({ ancla: red([0, y, z]), eje: [1, 0, 0] as Vec3 });
  // Los topes de la corredera: del pistón a la boca de abajo y a la de arriba.
  const topes: [number, number] = [Math.min(0, 0.06 - bulon), Math.max(0, H - 0.02 - bulon)];
  return {
    ...grafoVacio(),
    nombre: 'Motor a mano',
    piezas,
    uniones: [
      union('u1', 'fija', [UIDS.chasis, 'y+'], [UIDS.bloque, 'base']),
      union('u2', 'bisagra', [UIDS.bloque, 'apoyo'], [UIDS.ciguenal, 'munon'], gira(eje, 0)),
      union('u3', 'bisagra', [UIDS.ciguenal, 'munequilla'], [UIDS.biela, 'pie'], gira(eje + my, mz)),
      union('u4', 'bisagra', [UIDS.biela, 'cabeza'], [UIDS.piston, 'bulon'], gira(eje + bulon, 0)),
      union('u5', 'corredera', [UIDS.bloque, 'cilindro'], [UIDS.piston, 'costado'], { ancla: red([0, eje + (H + 0.04) / 2, 0]), eje: [0, 1, 0], recorrido: topes }),
      union('u6', 'fija', [UIDS.bloque, 'tapa'], [UIDS.culata, 'base']),
      union('u7', 'fija', [UIDS.chasis, 'z-'], [UIDS.tanque, 'z+']),
    ],
    cables: [{ uid: 'e1', desde: UIDS.tanque, hasta: UIDS.bloque }],
    controles: [{ pieza: UIDS.bloque, accion: 'acelerar', invertir: false }],
    anclaBanco: UIDS.chasis,
  };
}

/** `g` con un volante en la punta 2 de su cigüeñal. */
export function conVolante(g: GrafoVehiculo, diametro = 150): GrafoVehiculo {
  const c = g.piezas.find((p) => p.tipo === TIPO_DE_PAPEL.ciguenal)!;
  return {
    ...g,
    piezas: [...g.piezas, { uid: UIDS.volante, tipo: TIPO_DE_PAPEL.volante, posicion: [c.posicion[0] + 0.0625, c.posicion[1], c.posicion[2]], rotacion: [0, 0, 0], enGrilla: false, medidas: { diametro } }],
    uniones: [...g.uniones, { uid: 'uv', tipo: 'fija', a: { pieza: c.uid, punto: 'punta-2' }, b: { pieza: UIDS.volante, punto: 'cubo' } }],
  };
}

/** El grafo sin esas piezas ni lo que las toca. */
export function sin(g: GrafoVehiculo, ...uids: string[]): GrafoVehiculo {
  const queda = (...x: string[]) => x.every((u) => !uids.includes(u));
  return {
    ...g,
    piezas: g.piezas.filter((p) => queda(p.uid)),
    uniones: g.uniones.filter((u) => queda(u.a.pieza, u.b.pieza)),
    cables: g.cables.filter((c) => queda(c.desde, c.hasta)),
    controles: g.controles.filter((c) => queda(c.pieza)),
  };
}

/** `b` junto a `a`, corrido y con otros uids. */
export function junto(a: GrafoVehiculo, b: GrafoVehiculo, prefijo: string, d: Vec3): GrafoVehiculo {
  const mover = (v: Vec3) => v.map((x, i) => Math.round((x + d[i]!) * 1e6) / 1e6) as Vec3;
  const u = (x: string) => prefijo + x;
  return {
    ...a,
    piezas: [...a.piezas, ...b.piezas.map((p) => ({ ...p, uid: u(p.uid), posicion: mover(p.posicion) }))],
    uniones: [...a.uniones, ...b.uniones.map((x) => ({ ...x, uid: u(x.uid), a: { ...x.a, pieza: u(x.a.pieza) }, b: { ...x.b, pieza: u(x.b.pieza) }, ...(x.ancla ? { ancla: mover(x.ancla) } : {}) }))],
    cables: [...a.cables, ...b.cables.map((c) => ({ uid: u(c.uid), desde: u(c.desde), hasta: u(c.hasta) }))],
    controles: [...a.controles, ...b.controles.map((c) => ({ ...c, pieza: u(c.pieza) }))],
  };
}

/** Un taller sin pantalla: la pieza en la mano, el dedo y soltar. Quien lo usa engancha antes `fijarCerrarLazo`. */
export class Taller {
  readonly mano: ManoEncaje;
  constructor(public grafo: GrafoVehiculo) {
    this.mano = new ManoEncaje(() => this.grafo, def);
  }
  pieza(papel: PapelMotor): PiezaColocada {
    return this.grafo.piezas.filter((p) => p.tipo === TIPO_DE_PAPEL[papel]).at(-1)!;
  }
  /** Dónde está ahora un conector de la última pieza de ese papel. */
  donde(papel: PapelMotor, conector: string): Vec3 {
    const p = this.pieza(papel);
    return conectorEn(def(p.tipo), p, conector)!.posicion.toArray();
  }
  apuntar(papel: PapelMotor, punto: Vec3, desde: Vec3, medidas?: MedidasPieza): ResultadoMano {
    this.mano.tomar(TIPO_DE_PAPEL[papel], medidas ? ({ medidas } as ExtrasPieza) : undefined);
    return this.mano.apuntar(dedo(punto, desde));
  }
  soltar(): PiezaColocada {
    const c = this.mano.resultado?.candidata;
    if (!c?.valida) throw new Error(`no se puede soltar: ${c?.motivo ?? 'nada en la mano'}`);
    this.grafo = grafoCon(this.grafo, c);
    return this.grafo.piezas.at(-1)!;
  }
  poner(papel: PapelMotor, punto: Vec3, desde: Vec3, medidas?: MedidasPieza): PiezaColocada {
    this.apuntar(papel, punto, desde, medidas);
    return this.soltar();
  }
}

export const CHASIS: PiezaColocada = { uid: 'b1', tipo: 'bloque', posicion: [0, 0.25, 0], rotacion: [0, 0, 0], enGrilla: true };
/** Desde dónde mira la cámara: el costado del bloque, arriba y tres cuartos. */
export const COSTADO: Vec3 = [1, 0.15, 0.2];
export const ARRIBA: Vec3 = [0.15, 1, 0.25];

/** El motor armado solo con el encaje, en ese orden: cada pieza se suelta apuntando al conector que le toca. */
export function armar(orden: readonly PapelMotor[], medidas: Partial<Record<PapelMotor, MedidasPieza>> = {}): Taller {
  const t = new Taller({ ...grafoVacio(), piezas: [CHASIS] });
  for (const papel of orden) {
    const m = medidas[papel];
    if (papel === 'bloque') t.poner(papel, [0, 0.5, 0], ARRIBA, m);
    else if (papel === 'ciguenal') t.poner(papel, t.donde('bloque', 'apoyo'), COSTADO, m);
    else if (papel === 'biela') t.poner(papel, t.donde('ciguenal', 'munequilla'), COSTADO, m);
    else if (papel === 'piston') t.poner(papel, t.donde('bloque', 'tapa'), ARRIBA, m);
    else if (papel === 'volante') t.poner(papel, t.donde('ciguenal', 'punta-2'), COSTADO, m);
    else t.poner(papel, t.donde('bloque', 'tapa'), ARRIBA, m);
  }
  return t;
}

/** `g` con un tanque en el piso, cableado al bloque del motor. */
export function conTanque(g: GrafoVehiculo): GrafoVehiculo {
  const bloques = g.piezas.filter((p) => p.tipo === TIPO_DE_PAPEL.bloque);
  return {
    ...g,
    piezas: [...g.piezas, { uid: 'tq', tipo: 'tanque-combustible', posicion: [0, 0.25, -0.5], rotacion: [0, 0, 0], enGrilla: true }],
    uniones: [...g.uniones, { uid: 'utq', tipo: 'fija', a: { pieza: 'b1', punto: 'z-' }, b: { pieza: 'tq', punto: 'z+' } }],
    cables: [...g.cables, ...bloques.map((p) => ({ uid: `cab-${p.uid}`, desde: 'tq', hasta: p.uid }))],
    anclaBanco: 'b1',
  };
}
