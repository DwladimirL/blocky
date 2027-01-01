// Nodo `piezas-transmision` (F19, `Transmision.md`): lo que se dice de una pieza de la transmisión en la mano y al unirla, en palabras del jugador y con sus cifras. Puro.
import { papelDeTransmision, TIPO_DE_TRANSMISION } from '../../catalogo/transmision-armada/piezas';
import type { Uid } from '../../contratos/comunes';
import { ANGULO_CARDAN_GRADOS, LARGO_CARDAN_M, REVERSA, type PapelTransmision } from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { esCategoriaRueda } from '../../fisica/ruedas';
import { arbolesDeGiro, cajasArmadas, type DatosDeCaja } from '../../transmision';
import type { BuscarDef } from '../../vehiculo/geometria';
import { cadenasDe, configDe, parejasDeBridas } from './cadena';
import { conArticulo, nombreCortoDe } from './nombres';
import type { EnManoTransmision } from './sitios-transmision';

/** Un número con coma y sin ceros de más: 0,51 · 240 · 1. */
export const numero = (x: number, decimales = 2): string => (Math.round(x * 10 ** decimales) / 10 ** decimales).toLocaleString('es', { maximumFractionDigits: decimales, useGrouping: false }).replace('.', ',');

export const EL_PAPEL: Record<PapelTransmision, string> = { acople: 'el acople', caja: 'la caja', cardan: 'el cardán', diferencial: 'el diferencial' };
export const NOMBRE_PAPEL: Record<PapelTransmision, string> = { acople: 'Acople', caja: 'Caja', cardan: 'Cardán', diferencial: 'Diferencial' };

/** «de atrás», «de adelante» o «del medio»: dónde caen esas ruedas entre todas las del carro. */
export function deDonde(g: GrafoVehiculo, def: BuscarDef, ruedas: readonly Uid[]): string {
  const z = (uid: Uid) => g.piezas.find((p) => p.uid === uid)!.posicion[2];
  const todas = g.piezas.filter((p) => esCategoriaRueda(def(p.tipo)?.categoria)).map((p) => p.posicion[2]);
  const media = ruedas.reduce((s, u) => s + z(u), 0) / Math.max(1, ruedas.length);
  const [min, max] = [Math.min(...todas), Math.max(...todas)];
  if (max - min < 0.1) return 'del medio';
  return media < min + (max - min) * 0.34 ? 'de atrás' : media > max - (max - min) * 0.34 ? 'de adelante' : 'del medio';
}

/** Una caja armada en una línea: «2 marchas, sin reversa». Pura. */
export function comoEsLaCaja(d: DatosDeCaja): string {
  const n = d.caja.marchas.filter((m) => m.marcha !== REVERSA).length;
  return `${n} ${n === 1 ? 'marcha' : 'marchas'}, ${n < d.caja.marchas.length ? 'con' : 'sin'} reversa`;
}

/** La medida que le toca a una pieza puesta: «240 mm, 1 disco», «dientes de 24 mm», «0,51 m de largo», «corona de 200 mm». Pura. */
export function medidaDe(g: GrafoVehiculo, def: BuscarDef, uid: Uid): string | null {
  const p = g.piezas.find((x) => x.uid === uid);
  const armada = cajasArmadas(g, def).find((c) => c.caja.entrada === uid);
  if (armada) return `Mi caja · ${comoEsLaCaja(armada)}`;
  const papel = p && papelDeTransmision(p.tipo);
  if (!papel) return null;
  const cadena = cadenasDe(g, def).find((c) => c.puestas[papel] === uid);
  const c = configDe(g, def, cadena?.motor.pieza ?? null, cadena ?? { puestas: { [papel]: uid } });
  if (papel === 'acople') return c.acople === 'convertidor' ? `${numero(c.convertidorDiametroMm, 0)} mm` : `${numero(c.embragueDiametroMm, 0)} mm, ${c.embragueDiscos} ${c.embragueDiscos === 1 ? 'disco' : 'discos'}`;
  if (papel === 'caja') return `dientes de ${numero(c.engraneAnchoMm, 0)} mm`;
  if (papel === 'diferencial') return `corona de ${numero(c.coronaMm, 0)} mm`;
  return `${numero(c.cardanLargoM)} m de largo`;
}

export type MotivoTransmision = 'sin-ruedas' | 'angulo-avisa' | 'angulo-no' | 'largo' | 'brida' | 'ciclo' | 'espacio';
export interface TextoTransmision {
  texto: string;
  motivo: MotivoTransmision | null;
  /** ¿Impide ponerla? */
  impide: boolean;
}

/** El aviso de la pieza en la mano, con su cifra y qué hacer. `valida`: si se puede poner donde está. Pura. */
export function textoDeAviso(m: EnManoTransmision, valida: boolean, nombreDe: (uid: Uid) => string): TextoTransmision | null {
  const a = m.aviso;
  if (!a) return null;
  switch (a.codigo) {
    case 'sin-ruedas': {
      const lleva = a.faltaM === null || Math.abs(a.faltaM) < 0.05 ? 'ponlo entre dos ruedas que se miren' : `llévalo ${numero(Math.abs(a.faltaM), 1)} m hacia ${a.faltaM < 0 ? 'atrás' : 'adelante'}`;
      return { texto: `No hay ruedas en línea aquí · ${lleva}`, motivo: 'sin-ruedas', impide: false };
    }
    case 'angulo': {
      const no = a.grados > ANGULO_CARDAN_GRADOS.max;
      const g = numero(a.grados, 0);
      return no
        ? { texto: `${g}°: el tope es ${ANGULO_CARDAN_GRADOS.max}°. Baja la caja o aleja el diferencial`, motivo: 'angulo-no', impide: true }
        : { texto: `${g}° de inclinación: sirve, pero tiembla más. Mejor menos de ${ANGULO_CARDAN_GRADOS.aviso}°`, motivo: 'angulo-avisa', impide: false };
    }
    case 'largo': {
      const corto = a.largoM < LARGO_CARDAN_M.min;
      const texto = corto ? `Hay ${numero(a.largoM)} m entre la caja y el diferencial, y el cardán mide ${numero(LARGO_CARDAN_M.min)} m o más: aléjalos` : `Hay ${numero(a.largoM)} m entre la caja y el diferencial, y el cardán llega a ${LARGO_CARDAN_M.max} m: acércalos`;
      return { texto, motivo: 'largo', impide: true };
    }
    case 'brida': {
      return { texto: `Su brida no entra en ${conArticulo(`«${nombreDe(a.pieza)}»`).replace(/^el «/, /a\b/.test(nombreDe(a.pieza).split(' ')[0]!) ? 'la «' : 'el «')}, que es una pieza simple. Usa la Caja de cambios`, motivo: 'brida', impide: true };
    }
    case 'ciclo': {
      const [mueve, movida] = a.piezas;
      return { texto: `La fuerza daría vueltas en círculo: ${conArticulo(nombreDe(mueve))} ya mueve este ${nombreDe(movida)}`, motivo: 'ciclo', impide: true };
    }
    case 'espacio': {
      return { texto: `Falta${a.faltaM >= 1.995 ? 'n' : ''} ${numero(Math.ceil(a.faltaM * 20 - 1e-6) / 20)} m entre el motor y las ruedas de ${a.ruedas}: ${a.mover} el motor`, motivo: 'espacio', impide: !valida };
    }
  }
}

/** Qué hace falta antes de esta pieza, cuando no tiene ni un sitio; null si nada. Pura. */
export function vaAntesDe(g: GrafoVehiculo, def: BuscarDef, papel: PapelTransmision): string | null {
  const cadenas = cadenasDe(g, def);
  if (papel === 'diferencial') return 'pide dos ruedas en línea, una a cada lado';
  if (!cadenas.length) return 'primero va un motor: de él sale la fuerza';
  if (papel === 'acople') return 'el motor ya tiene el suyo';
  if (papel === 'caja') return cadenas.some((c) => c.puestas.acople) ? 'el acople ya tiene la suya' : 'primero va el Acople: une el motor con la caja';
  return 'primero va la Caja de cambios: el cardán sale de ella';
}

/** Lo que dice la barra de una pieza en su sitio, o por qué no se puede. `tocar`: la guía ya la puso ahí. Pura. */
export function textoDeSitio(m: EnManoTransmision, nombre: string, aDonde: string): string {
  if (m.papel === 'diferencial') return `${nombre} · ${aDonde}${m.semiejes === 2 ? ' · sus dos ejes salen solos' : ''}`;
  if (m.papel === 'cardan') return m.largoM === null ? `${nombre} · primero el Diferencial: el cardán se estira hasta él` : `${nombre} · de la caja al diferencial · ${numero(m.largoM)} m${m.grados !== null && m.grados >= 1 ? `, ${numero(m.grados, 0)}°` : ''}`;
  return `${nombre} · ${aDonde}${m.medida ? ` · a la medida: ${m.medida}` : ''}`;
}

/** Lo que se dice al quedar unida una pieza: «Acople unido al motor · a la medida: 240 mm, 1 disco». Pura. */
export function textoAlUnir(g: GrafoVehiculo, def: BuscarDef, uid: Uid): string | null {
  const p = g.piezas.find((x) => x.uid === uid);
  const papel = p && papelDeTransmision(p.tipo);
  if (!papel) return null;
  const parejas = parejasDeBridas(g);
  const con = (brida: string) => parejas.get(`${uid}/${brida}`)?.pieza;
  const medida = medidaDe(g, def, uid);
  const completo = arbolesDeGiro(g, def).some((a) => !a.falta && a.ruedas.length > 0);
  const fin = completo ? ' · Camino completo' : '';
  if (papel === 'acople' && con('z+')) return `Acople unido al motor · a la medida: ${medida}${fin}`;
  if (papel === 'caja' && con('z+')) return `Caja unida ${papelDeTransmision(g.piezas.find((x) => x.uid === con('z+'))!.tipo) === 'acople' ? 'al acople' : `a ${conArticulo(nombreCortoDe(g, def, con('z+')!))}`} · ${medida}${fin}`;
  if (papel === 'diferencial') {
    const ruedas = [con('x+'), con('x-')].filter((u): u is Uid => u !== undefined);
    return ruedas.length === 2 ? `Diferencial entre las ruedas ${deDonde(g, def, ruedas)}${fin}` : ruedas.length ? 'Diferencial con un solo eje: le falta una rueda en línea del otro lado' : 'Diferencial puesto, sin ejes: no tiene ruedas en línea';
  }
  if (papel === 'cardan' && con('z+')) return con('z-') ? `${completo ? 'Camino completo' : 'Cardán unido'} · cardán de ${numero(configLargo(g, def, uid))} m` : 'Cardán unido a la caja · primero el Diferencial: se estira hasta él';
  return null;
}

function configLargo(g: GrafoVehiculo, def: BuscarDef, uid: Uid): number {
  const cadena = cadenasDe(g, def).find((c) => c.puestas.cardan === uid);
  return configDe(g, def, cadena?.motor.pieza ?? null, cadena ?? { puestas: { cardan: uid } }).cardanLargoM;
}

export const tipoDePapel = (papel: PapelTransmision): string => TIPO_DE_TRANSMISION[papel];
