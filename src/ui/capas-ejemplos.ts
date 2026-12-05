// Nodo `interfaz-informacion` (F7, BL-T7-CAPAS): los `?ejemplo=` de las capas y un proveedor que sirve los datos de ejemplo del contrato
// (`src/contratos/ejemplos/vistas.ts`) mientras `src/vistas/` (BL-T7-DATOS) no está conectado. No calcula: devuelve los datos de ejemplo tal cual,
// y en el aire escala las fuerzas con v² para que el túnel se pueda probar. El dibujo no sabe de dónde vienen (criterio 9 de F7).
// Nombres propuestos para el `TODO(spec)` de `CapasAnalisis.md` («Cómo se abre»):
//   capas-carro (ES1: eje 95 %, pieza sin dato) · capas-carro-pasado (el mismo eje a 112 %, rojo) · capas-carro-sindato (ES2)
//   capas-avion (AI1, túnel) · capas-avion-recortado (AI3: 6 de 24 líneas) · capas-red (FL1) · capas-red-vacia (FL2)
import type { Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import {
  LINEAS_AIRE_POR_DEFECTO,
  type CalcularAire,
  type CalcularEsfuerzo,
  type CalcularFlujo,
  type CapaAire,
  type CapaFlujo,
  type EsfuerzoPieza,
  type LineaAire,
} from '../contratos/vistas';
import {
  AVION_EJEMPLO,
  CAPA_AIRE_AVION_EJEMPLO,
  CAPA_AIRE_QUIETO_EJEMPLO,
  CAPA_AIRE_RECORTADA_EJEMPLO,
  CAPA_FLUJO_BATERIA_VACIA_EJEMPLO,
  CAPA_FLUJO_EJEMPLO,
  CARRO_ESFUERZO_EJEMPLO,
  ESFUERZO_CARRO_EJEMPLO,
  FUERZAS_AIRE_AVION_EJEMPLO,
  RED_FLUJO_EJEMPLO,
  VELOCIDAD_AVION_KMH,
} from '../contratos/ejemplos/vistas';
import type { CapaVista } from '../contratos/vistas';

/** Lo que entrega cada capa: las tres funciones del contrato (las implementa `src/vistas/`; aquí, el proveedor de ejemplo). */
export interface ProveedorCapas {
  esfuerzo: CalcularEsfuerzo;
  aire: CalcularAire;
  flujo: CalcularFlujo;
}

/** Un `CapaAire` con los campos opcionales que BL-T7-DATOS puede sumar al contrato (se leen solo si están). */
export type CapaAireConExtras = CapaAire & {
  centroMasa?: Vec3 | null;
  porPieza?: { uid: string; sustentacionN?: number; arrastreN?: number }[];
};

/** Un `EsfuerzoPieza` con los campos opcionales que BL-T7-DATOS puede sumar (lo pedido, lo que aguanta y su unidad). */
export type EsfuerzoConExtras = EsfuerzoPieza & { pedido?: number; capacidad?: number; unidad?: string };

const SIN_DATOS = (capa: CapaVista) => `Este ejemplo no trae datos de ${capa === 'esfuerzo' ? 'esfuerzo' : capa === 'aire' ? 'aire' : 'flujo'}.`;

/** Centro de masa del avión de ejemplo (el punto de su arrastre de cuerpo entero, `FUERZAS_AIRE_AVION_EJEMPLO`). */
const CM_AVION: Vec3 = FUERZAS_AIRE_AVION_EJEMPLO.find((f) => f.tipo === undefined)?.punto ?? [0, 0.3, -0.4];

/**
 * Líneas de muestra para ver el dibujo antes de que BL-T7-DATOS conecte las reales: una rejilla de 6 × 4 que va de frente hacia atrás y se tuerce
 * cerca de las alas. No son un cálculo: el contrato no trae líneas en su ejemplo con 24 (`CAPA_AIRE_AVION_EJEMPLO.lineas` está vacía).
 */
function lineasDeMuestra(n: number): LineaAire[] {
  const r: LineaAire[] = [];
  for (let fila = 0; fila < 4 && r.length < n; fila++) {
    for (let col = 0; col < 6 && r.length < n; col++) {
      const x = -1.25 + col * 0.5;
      const y = -0.05 + fila * 0.3;
      const cerca = Math.abs(x) < 1 && Math.abs(y - 0.25) < 0.35;
      const sube = cerca ? 0.22 - Math.abs(y - 0.25) * 0.4 : 0.02;
      const puntos: Vec3[] = [];
      for (let i = 0; i <= 12; i++) {
        const z = 3 - i * 0.5;
        const bump = Math.exp(-((z - 0.4) ** 2) / 0.35) * sube;
        puntos.push([x, y + bump, z]);
      }
      r.push({ puntos, desvio: cerca ? Math.min(1, 0.35 + sube * 2.4) : 0.05 });
    }
  }
  return r;
}

/** Un juego de datos de ejemplo: el vehículo y lo que dice cada capa (las que faltan salen «—» con su motivo). */
interface JuegoEjemplo {
  grafo: () => GrafoVehiculo;
  esfuerzo?: EsfuerzoConExtras[];
  aire?: 'avion' | 'recortado';
  flujo?: CapaFlujo;
}

/** El carro de ejemplo con el eje pasado (rojo): el `TODO(spec)` de `CapasAnalisis.md` (el PR #70 no lo trae; se pide en la entrega). */
const ESFUERZO_PASADO: EsfuerzoConExtras[] = ESFUERZO_CARRO_EJEMPLO.map((e) => (e.uid === 'x1' ? { ...e, uso: 1.12 } : e));
const ESFUERZO_SIN_DATO: EsfuerzoConExtras[] = ESFUERZO_CARRO_EJEMPLO.map((e) => ({ uid: e.uid, uso: null, motivo: 'Sin capacidad que medir en este ejemplo.' }));

export const EJEMPLOS_CAPAS: Record<string, JuegoEjemplo> = {
  'capas-carro': { grafo: () => CARRO_ESFUERZO_EJEMPLO, esfuerzo: ESFUERZO_CARRO_EJEMPLO },
  'capas-carro-pasado': { grafo: () => CARRO_ESFUERZO_EJEMPLO, esfuerzo: ESFUERZO_PASADO },
  'capas-carro-sindato': { grafo: () => CARRO_ESFUERZO_EJEMPLO, esfuerzo: ESFUERZO_SIN_DATO },
  'capas-avion': { grafo: () => AVION_EJEMPLO, aire: 'avion' },
  'capas-avion-recortado': { grafo: () => AVION_EJEMPLO, aire: 'recortado' },
  'capas-red': { grafo: () => RED_FLUJO_EJEMPLO, flujo: CAPA_FLUJO_EJEMPLO },
  'capas-red-vacia': { grafo: () => RED_FLUJO_EJEMPLO, flujo: CAPA_FLUJO_BATERIA_VACIA_EJEMPLO },
};

/** El proveedor de un juego de ejemplo. Las piezas o cables que el juego no nombra salen sin dato, con su motivo. */
export function proveedorDeEjemplo(id: string): ProveedorCapas | null {
  const j = EJEMPLOS_CAPAS[id];
  if (!j) return null;
  return {
    esfuerzo: (grafo) => {
      const por = new Map((j.esfuerzo ?? []).map((e) => [e.uid, e]));
      return grafo.piezas.map((p) => por.get(p.uid) ?? { uid: p.uid, uso: null, motivo: SIN_DATOS('esfuerzo') });
    },
    aire: (_grafo, _def, _estado, kmh, lineasPedidas) => {
      if (!j.aire) return { lineas: [], centroPresion: null, motivo: 'Sin piezas que den fuerza de aire (alas o aletas).', sustentacionN: 0, arrastreN: 0, lineasPedidas, lineasDibujadas: 0 };
      if (!(kmh >= 0.5)) return { ...CAPA_AIRE_QUIETO_EJEMPLO, lineasPedidas } satisfies CapaAire;
      const f = (kmh / VELOCIDAD_AVION_KMH) ** 2;
      const base = j.aire === 'recortado' ? CAPA_AIRE_RECORTADA_EJEMPLO : CAPA_AIRE_AVION_EJEMPLO;
      const lineas = j.aire === 'recortado' ? base.lineas : lineasDeMuestra(Math.min(lineasPedidas, LINEAS_AIRE_POR_DEFECTO));
      const capa: CapaAireConExtras = {
        ...base,
        sustentacionN: base.sustentacionN * f,
        arrastreN: base.arrastreN * f,
        lineas,
        lineasPedidas: j.aire === 'recortado' ? base.lineasPedidas : lineasPedidas,
        lineasDibujadas: lineas.length,
        centroMasa: CM_AVION,
      };
      return capa;
    },
    flujo: (grafo) => {
      const por = new Map((j.flujo?.tramos ?? []).map((t) => [t.cable, t]));
      return {
        tramos: grafo.cables.map((c) => por.get(c.uid) ?? { cable: c.uid, desde: c.desde, hasta: c.hasta, caudal: 0, unidad: 'W' as const, motivo: SIN_DATOS('flujo') }),
      };
    },
  };
}

/** Sin proveedor (antes de que el cierre de la tanda conecte `src/vistas/`): cada capa sale «—» con este motivo, nunca 0. */
export const MOTIVO_SIN_CALCULO = 'El cálculo de esta capa todavía no está conectado.';

export const PROVEEDOR_SIN_CALCULO: ProveedorCapas = {
  esfuerzo: (grafo) => grafo.piezas.map((p) => ({ uid: p.uid, uso: null, motivo: MOTIVO_SIN_CALCULO })),
  aire: (_g, _d, _e, _kmh, lineasPedidas) => ({ lineas: [], centroPresion: null, motivo: MOTIVO_SIN_CALCULO, sustentacionN: 0, arrastreN: 0, lineasPedidas, lineasDibujadas: 0 }),
  flujo: (grafo) => ({ tramos: grafo.cables.map((c) => ({ cable: c.uid, desde: c.desde, hasta: c.hasta, caudal: 0, unidad: 'W' as const, motivo: MOTIVO_SIN_CALCULO })) }),
};
