// Un carro de una sola dirección para probar la transmisión sin la física: le pasa a `TransmisionArmada` lo que vería cada rueda y suma sus fuerzas.
import { cargarCatalogo, CATALOGO_F13 } from '../../../src/catalogo';
import { carroConTransmision, PIEZAS_TRANSMISION_EJEMPLO, UIDS_TRANSMISION } from '../../../src/contratos/ejemplos/transmision';
import type { ConfigTransmision, MotorDeTransmision, PasoTransmision } from '../../../src/contratos/transmision';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { arbolesDeGiro, crearConductor, crearTransmision, motorDeTransmision, type TransmisionArmada } from '../../../src/transmision';
import { convertidor } from '../../../src/taller-motores/transmision';

export const def = cargarCatalogo({ ...CATALOGO_F13, piezas: [...CATALOGO_F13.piezas.filter((d) => !d.piezaTransmision), ...PIEZAS_TRANSMISION_EJEMPLO] }).obtener;
export const DT = 1 / 60;
export const U = UIDS_TRANSMISION;
export { convertidor };

export type Ajustes = Partial<Record<'acople' | 'caja' | 'cardan' | 'diferencial', ConfigTransmision>>;

/** El motor de gasolina del catálogo en lugar del eléctrico de prueba, con la misma brida: el ejemplo del contrato solo trae el eléctrico. */
export const MOTOR_GASOLINA: MotorDeTransmision = (() => {
  const d = CATALOGO_F13.piezas.find((p) => p.categoria === 'motor-cilindros')!;
  const g: GrafoVehiculo = { nombre: 'm', piezas: [{ uid: 'm', tipo: d.id, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false }], uniones: [], cables: [], controles: [] };
  return motorDeTransmision(g, def, 'm');
})();

export function transmisionDe(grafo: GrafoVehiculo, motor?: MotorDeTransmision): TransmisionArmada {
  return crearTransmision(arbolesDeGiro(grafo, def)[0]!, grafo, def, (uid) => motor ?? motorDeTransmision(grafo, def, uid))!;
}

export interface CarroRecto {
  masaKg?: number;
  radioM?: number;
  mu?: number;
  /** La cuesta, en grados. */
  cuesta?: number;
  /** Cuánto más rápido pasa el suelo bajo la primera rueda y más lento bajo la segunda, como en una curva. */
  curva?: number;
  /** Lo que carga cada rueda, como parte de lo suyo; 0 si se soltó. */
  carga?: [number, number];
}

/** Maneja `segundos` y devuelve cómo quedó. `mando` y `freno` según el tiempo; sin `marcha`, la elige el conductor de fábrica. */
export function manejar(
  t: TransmisionArmada,
  segundos: number,
  o: CarroRecto & { mando?: (s: number) => number; freno?: (s: number) => number; marcha?: (s: number) => number; velMs?: number; cada?: (p: PasoTransmision, velMs: number, s: number) => void } = {},
): { velMs: number; paso: PasoTransmision } {
  const { masaKg = 700, radioM = 0.3, mu = 1, cuesta = 0, curva = 0, carga = [1, 1] } = o;
  const g = 9.81;
  const conductor = crearConductor();
  let v = o.velMs ?? 0;
  let paso!: PasoTransmision;
  for (let i = 0; i < Math.round(segundos / DT); i++) {
    const s = i * DT;
    const m = conductor.decidir({ dtS: DT, mando: o.mando?.(s) ?? 1, avanceMs: v, puesta: t.marchaPuesta, cambiando: t.cambiando, marchas: t.marchas.length, rpmCorte: t.giro.motor.rpmCorte, ralentiRpm: t.giro.motor.ralentiRpm, rpmEn: (x) => t.rpmRodando(x) });
    const freno = Math.max(o.freno?.(s) ?? 0, o.marcha ? 0 : m.freno);
    paso = t.paso({
      dtS: DT,
      gas: o.marcha ? Math.abs(o.mando?.(s) ?? 1) : m.gas,
      marcha: o.marcha ? { modo: 'manual', pedida: o.marcha(s) } : m.marcha,
      ruedas: t.arbol.ruedas.map((pieza, k) => ({ pieza, sueloMs: v * (1 + (k % 2 ? -curva : curva)), radioM, inerciaKgM2: 0.9, cargaN: ((masaKg * g) / 4) * carga[k % 2]!, agarreMu: mu, frenoNm: 700 * freno })),
    });
    const empuja = paso.ruedas.reduce((x, r) => x + r.parNm / radioM, 0);
    const resiste = Math.sign(v) * Math.min(1, Math.abs(v)) * masaKg * g * 0.015 + 0.42 * v * Math.abs(v) + masaKg * g * Math.sin((cuesta * Math.PI) / 180);
    v += ((empuja - resiste) / masaKg) * DT;
    o.cada?.(paso, v, s);
  }
  return { velMs: v, paso };
}

export const carro = (a: Ajustes = {}): GrafoVehiculo => carroConTransmision(a);

/** El carro de ejemplo con chasis que pesa como uno de verdad: con el de fábrica, de 600 kg/m³, es tan liviano que se mece. */
export function carroPesado(a: Ajustes = {}): GrafoVehiculo {
  const g = carro(a);
  return { ...g, piezas: g.piezas.map((p) => (p.tipo === 'bloque' ? { ...p, parametros: { ...p.parametros!, densidadKgM3: 2000 } } : p)) };
}
