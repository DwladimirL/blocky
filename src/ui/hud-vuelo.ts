// Nodo `interfaz-informacion`: el HUD de vuelo (altitud, velocidad vertical, empuje/peso y energía restante).
// Solo sale cuando el vehículo tiene un propulsor; el HUD del carro no cambia. Puro (sin DOM) para probarlo en Node.
// Toda cifra lleva unidad y dice qué la sube o la baja (RD-10); lo que no se puede calcular sale «—» con su motivo.
import type { BalanceEnergia } from '../contratos/energia';
import type { Telemetria } from '../contratos/fisica';
import type { Cifra, HojaStats } from '../contratos/stats';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { calcularHojaCarro } from '../stats/carro';
import type { BuscarDef } from '../vehiculo/geometria';
import { escapar, formatear, htmlCifra, nombreCorto } from './cifras';

/** Bajo esta fracción de energía el medidor pasa a color de aviso (umbral provisional, TODO(spec) en el contrato de HUD). */
export const UMBRAL_ENERGIA_BAJA = 0.1;

/** ¿El vehículo tiene al menos un propulsor? Con uno, la prueba muestra el HUD de vuelo y la cámara de seguimiento de vuelo. */
export function tienePropulsor(grafo: GrafoVehiculo, def: BuscarDef): boolean {
  return grafo.piezas.some((p) => def(p.tipo)?.categoria === 'propulsor');
}

/**
 * Velocidad vertical en m/s, a partir de la altitud de la telemetría (el contrato `fisica` no la trae):
 * variación de altitud entre dos lecturas, suavizada para que la cifra no tiemble. Un salto imposible
 * (el vehículo reapareció en el inicio) reinicia la medida en 0.
 */
export class SeguidorVertical {
  private altitudM: number | null = null;
  private tMs = 0;
  velocidadMs = 0;

  constructor(
    private readonly constanteS = 0.35,
    private readonly maxMs = 2000,
  ) {}

  actualizar(altitudM: number, ahoraMs: number): number {
    if (this.altitudM === null || ahoraMs <= this.tMs) {
      this.altitudM = altitudM;
      this.tMs = ahoraMs;
      return this.velocidadMs;
    }
    const dt = (ahoraMs - this.tMs) / 1000;
    const v = (altitudM - this.altitudM) / dt;
    this.altitudM = altitudM;
    this.tMs = ahoraMs;
    if (!Number.isFinite(v) || Math.abs(v) > this.maxMs) {
      this.velocidadMs = 0;
      return 0;
    }
    const k = 1 - Math.exp(-dt / this.constanteS);
    this.velocidadMs += (v - this.velocidadMs) * k;
    return this.velocidadMs;
  }
}

/** Las cifras que el HUD de vuelo ya muestra (con más detalle): el HUD de manejo no las repite cuando el de vuelo está a la vista. */
export const CIFRAS_DEL_VUELO = ['Altitud', 'Energía'];

export function sinRepetirVuelo(cifras: Cifra[], vueloVisible: boolean): Cifra[] {
  return vueloVisible ? cifras.filter((c) => !CIFRAS_DEL_VUELO.includes(c.nombre)) : cifras;
}

export interface DatosVuelo {
  altitud: Cifra;
  velocidadVertical: Cifra;
  empujePeso: Cifra;
  energia: {
    cifra: Cifra;
    /** De 0 a 1, o null si el vehículo no tiene capacidad de batería. */
    fraccion: number | null;
    baja: boolean;
  };
}

export interface EntradaVuelo {
  telemetria: Pick<Telemetria, 'altitudM'>;
  velocidadVerticalMs: number;
  balance: Pick<BalanceEnergia, 'cargaTotalWh' | 'capacidadTotalWh'>;
  hoja: Pick<HojaStats, 'empujePeso'>;
}

/** Las cifras del HUD de vuelo para un instante. */
export function datosVuelo(e: EntradaVuelo): DatosVuelo {
  const capacidad = e.balance.capacidadTotalWh;
  const fraccion = capacidad > 0 ? Math.max(0, Math.min(1, e.balance.cargaTotalWh / capacidad)) : null;
  const ep = e.hoja.empujePeso;
  // -0,0 m/s no se muestra: un temblor de menos de 0,05 m/s es 0.
  const vv = Math.abs(e.velocidadVerticalMs) < 0.05 ? 0 : e.velocidadVerticalMs;
  return {
    altitud: {
      nombre: 'Altitud',
      valor: e.telemetria.altitudM,
      unidad: 'm',
      estimada: false,
      decimales: 0,
      queLaMueve: 'Sube mientras el empuje supera al peso; baja si el empuje cae o se acaba la energía.',
    },
    velocidadVertical: {
      nombre: 'Velocidad vertical',
      valor: vv,
      unidad: 'm/s',
      estimada: false,
      decimales: 1,
      queLaMueve: 'Sube con más empuje que peso; es negativa cuando el vehículo cae y se frena con el arrastre del aire.',
    },
    empujePeso: {
      nombre: 'Empuje / peso',
      valor: ep.valor,
      unidad: ep.unidad,
      estimada: true,
      decimales: ep.decimales,
      queLaMueve: ep.queLaMueve,
      ...(ep.valor === null ? { motivo: ep.motivo ?? 'no hay empuje' } : {}),
    },
    energia: {
      cifra: {
        nombre: 'Energía restante',
        valor: capacidad > 0 ? e.balance.cargaTotalWh : null,
        unidad: 'Wh',
        estimada: false,
        decimales: 0,
        queLaMueve: 'Baja con el empuje que gasta cada propulsor; sube con baterías de más capacidad.',
        ...(capacidad > 0 ? {} : { motivo: 'no hay baterías' }),
      },
      fraccion,
      baja: fraccion !== null && fraccion <= UMBRAL_ENERGIA_BAJA,
    },
  };
}

/** Sigue una prueba: guarda la hoja del vehículo (empuje/peso no cambia al volar) y la velocidad vertical. */
export class SeguidorVuelo {
  private readonly vertical = new SeguidorVertical();

  constructor(private readonly hoja: Pick<HojaStats, 'empujePeso'>) {}

  leer(telemetria: Pick<Telemetria, 'altitudM'>, balance: Pick<BalanceEnergia, 'cargaTotalWh' | 'capacidadTotalWh'>, ahoraMs: number): DatosVuelo {
    const v = this.vertical.actualizar(telemetria.altitudM, ahoraMs);
    return datosVuelo({ telemetria, velocidadVerticalMs: v, balance, hoja: this.hoja });
  }
}

/** El seguidor de la prueba, o null si el vehículo no tiene propulsor (entonces no hay HUD de vuelo). */
export function crearSeguidorVuelo(grafo: GrafoVehiculo, def: BuscarDef): SeguidorVuelo | null {
  if (!tienePropulsor(grafo, def)) return null;
  return new SeguidorVuelo(calcularHojaCarro(grafo, def));
}

/** El HTML del HUD de vuelo: tres cifras y la barra de energía. */
export function htmlHudVuelo(d: DatosVuelo): string {
  const cifra = (c: Cifra) => htmlCifra(c, { conDetalle: false, clase: 'bl-hud__cifra', nombreCorto: true });
  const e = d.energia;
  const pct = e.fraccion === null ? null : Math.round(e.fraccion * 100);
  const valor = e.cifra.valor === null ? '—' : `${formatear(e.cifra.valor, 0)} <span class="bl-cifra__unidad">Wh</span> · ${pct} <span class="bl-cifra__unidad">%</span>`;
  const motivo = e.cifra.valor === null && e.cifra.motivo ? `<span class="bl-cifra__motivo">${escapar(e.cifra.motivo)}</span>` : '';
  return `<div class="bl-vuelo__cifras">${cifra(d.altitud)}${cifra(d.velocidadVertical)}${cifra(d.empujePeso)}</div>
    <div class="bl-vuelo__energia${e.baja ? ' bl-vuelo__energia--baja' : ''}" data-prueba="energia-vuelo" data-mueve="${escapar(e.cifra.queLaMueve)}" title="${escapar(e.cifra.nombre + '. ' + e.cifra.queLaMueve)}">
      <span class="bl-cifra__nombre bl-cifra__nombre--largo">${escapar(e.cifra.nombre)}</span><span class="bl-cifra__nombre bl-cifra__nombre--corto" aria-hidden="true">${escapar(nombreCorto(e.cifra.nombre))}</span>
      <span class="bl-vuelo__medidor" role="meter" aria-label="${escapar(e.cifra.nombre)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct ?? 0}"><span class="bl-vuelo__relleno" style="width:${pct ?? 0}%"></span></span>
      <span class="bl-cifra__valor">${valor}</span>
      ${motivo}
    </div>`;
}
