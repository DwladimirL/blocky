// Ayudas de las pruebas de la repetición (BL-T15-GRABAR): una escena que solo anota cómo quedó, y el tren del peor caso (D-130).
import { Quaternion, Vector3 } from 'three';
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import type { SesionClima } from '../../../src/contratos/clima';
import type { Uid, Vec3 } from '../../../src/contratos/comunes';
import { ESCENARIO_EJEMPLO, LOCOMOTORA_EJEMPLO, OVALO_EJEMPLO, VAGON_EJEMPLO } from '../../../src/contratos/ejemplos';
import type { ElementoMundo, EscenarioMundo } from '../../../src/contratos/mundo';
import type { GrafoVehiculo, PiezaColocada, Union } from '../../../src/contratos/vehiculo';
import type { Escena } from '../../../src/render/escena';
import type { EscenaRepeticion } from '../../../src/manejo/repeticion/reproductor';

export const def = cargarCatalogo(CATALOGO_F13).obtener;

/** La escena de `SesionPrueba` en Node: no hace nada. */
export const escenaMuda = new Proxy({}, { get: () => () => undefined }) as unknown as Escena;

/** Cómo quedó la escena tras lo que le pidió el reproductor. */
export class EscenaAnotada implements EscenaRepeticion {
  abierta: 'prueba' | 'taller' | null = null;
  cerradas = 0;
  relojS = NaN;
  readonly poses = new Map<number, { posicion: Vec3; giro: Quaternion }>();
  readonly cuerpoDe = new Map<Uid, number>();
  readonly abolladas = new Map<Uid, number>();
  readonly helices = new Map<Uid, number>();
  clima: SesionClima | null = null;
  camara: 'libre' | number = 'libre';
  ultimoSalto = false;
  /** Si se pone, `moverCuerpo` falla con esto. */
  romper: string | null = null;
  listaCamaras: Escena['listaCamaras'] = [{ id: 'persecucion', nombre: 'Persecución', campoVisionGrados: 60 }];
  indiceCamara = 0;

  abrirRepeticion(_relojS: number, _v: Vector3, armar: { grafo: GrafoVehiculo; cuerpoDe: (uid: Uid) => number | undefined } | null = null): void {
    this.abierta = armar ? 'taller' : 'prueba';
    if (armar) for (const p of armar.grafo.piezas) this.cuerpoDe.set(p.uid, armar.cuerpoDe(p.uid)!);
  }
  cerrarRepeticion(): void {
    this.abierta = null;
    this.cerradas++;
  }
  fijarTiempoRepeticion(relojS: number): void {
    this.relojS = relojS;
  }
  ponerCamaraRepeticion(cual: 'libre' | number): void {
    this.camara = cual;
  }
  seguirRepeticion(_p: Vector3, _r: Quaternion, _dtS: number, alinear: boolean): void {
    this.ultimoSalto = alinear;
  }
  moverCuerpo(id: number, p: Vector3, r: Quaternion): void {
    if (this.romper) throw new Error(this.romper);
    this.poses.set(id, { posicion: [p.x, p.y, p.z], giro: new Quaternion(r.x, r.y, r.z, r.w) });
  }
  moverPiezaACuerpo(uid: Uid, id: number): void {
    this.cuerpoDe.set(uid, id);
  }
  abollarPieza(uid: Uid, abolladura: number): void {
    this.abolladas.set(uid, abolladura);
  }
  restaurarPieza(uid: Uid): void {
    this.abolladas.delete(uid);
  }
  girarHelice(uid: Uid, angulo: number): void {
    this.helices.set(uid, angulo);
  }
  mostrarMotorCorte(): void {}
  moverMotorCorte(): void {}
  fijarCielo(): void {}
  fijarClimaEscena(s: SesionClima): void {
    this.clima = s;
  }
}

const bloque = (uid: Uid, z: number, material: PiezaColocada['material']): PiezaColocada => ({ uid, tipo: 'bloque', posicion: [0, 0.25, z], rotacion: [0, 0, 0], enGrilla: true, material });
const fija = (uid: Uid, a: Uid, b: Uid): Union => ({ uid, tipo: 'fija', a: { pieza: a, punto: 'z-' }, b: { pieza: b, punto: 'z+' } });

/** Núcleo de acero con dos bloques de madera delante: contra un muro se abolla y se suelta. */
export const TRINEO: GrafoVehiculo = {
  nombre: 'trineo',
  piezas: [bloque('n', 0, 'acero'), bloque('m1', 0.5, 'madera'), bloque('m2', 1, 'madera')],
  uniones: [fija('u1', 'm1', 'n'), fija('u2', 'm2', 'm1')],
  cables: [],
  controles: [],
};
export const PISTA_CON_MURO: EscenarioMundo = {
  ...ESCENARIO_EJEMPLO,
  id: 'choque',
  geometria: [
    { id: 'suelo', tipo: 'suelo', posicion: [0, -0.5, 0], medidas: [200, 1, 200], rotacion: [0, 0, 0], friccion: 0 },
    { id: 'muro', tipo: 'caja', posicion: [0, 1, 6], medidas: [10, 2, 1], rotacion: [0, 0, 0], friccion: 0 },
  ],
};

/** El peor caso de D-130: una locomotora con ocho vagones sobre el óvalo y 200 objetos sueltos (`ELEMENTOS_ESCENARIO_MAX`) junto a la vía. */
export function peorCaso(vagones = 8, sueltos = 200): { escenario: EscenarioMundo; planos: (id: string) => GrafoVehiculo | null } {
  const objetos: ElementoMundo[] = Array.from({ length: sueltos }, (_, i) => ({
    id: `s${i}`,
    tipo: 'suelto',
    posicion: [60 + (i % 20) * 1.2, 0.25 + Math.floor(i / 100) * 0.6, (Math.floor(i / 20) % 5) * 1.2],
    medidas: [0.5, 0.5, 0.5],
    rotacion: [0, 0, 0],
    friccion: 0.6,
    masaKg: 10,
  }));
  const tramos = OVALO_EJEMPLO.tramos;
  const creaciones = [
    { id: 'loco', plano: 'loco', inicio: { tramo: tramos[0]!.id, distanciaM: 2, sentido: 1 as const } },
    ...Array.from({ length: vagones }, (_, i) => ({ id: `v${i}`, plano: 'vagon', inicio: { tramo: tramos[(i + 1) % tramos.length]!.id, distanciaM: 1 + Math.floor((i + 1) / tramos.length) * 2, sentido: 1 as const } })),
  ];
  return {
    escenario: {
      ...ESCENARIO_EJEMPLO,
      geometria: [...ESCENARIO_EJEMPLO.geometria, ...objetos],
      via: OVALO_EJEMPLO,
      convoy: {
        creaciones,
        enganches: creaciones.slice(1).map((c, i) => ({ id: `g${i}`, a: { creacion: creaciones[i]!.id, lado: 'atras' as const }, b: { creacion: c.id, lado: 'delante' as const }, fuerzaMaxN: 500_000 })),
      },
    },
    planos: (id) => (id === 'loco' ? LOCOMOTORA_EJEMPLO : id === 'vagon' ? VAGON_EJEMPLO : null),
  };
}
