// Nodo `piezas-transmision` (F19, D-174, `Transmision.md` «Ajustar»): lo que se ajusta en cada pieza de la transmisión. Arriba, lo que elige el jugador; aparte, las medidas que salen solas
// a la medida del motor, o a mano si las cambió. Aquí se calcula lo que se ve y la configuración que queda tras cada cambio; el grafo lo escribe el taller. Puro.
import { datosDeMotor, largoDeCardanM } from '../../catalogo/transmision-armada/a-la-medida';
import { papelDeTransmision, TRANSMISION_DE_FABRICA, type ConfigConLargo } from '../../catalogo/transmision-armada/piezas';
import type { Uid } from '../../contratos/comunes';
import {
  CAMPOS_A_LA_MEDIDA,
  camposAMano,
  configALaMedida,
  nodosDeGiro,
  MAX_MARCHAS,
  RANGO_MARCHA_TRANSMISION,
  RANGOS_CONFIG_TRANSMISION,
  USO_AVISO,
  type CampoALaMedida,
  type CampoTransmision,
  type ConfigTransmision,
  type PapelTransmision,
  type RangoTransmision,
} from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { convertidor, MATERIALES_CARDAN } from '../../taller-motores/transmision';
import { formatear } from '../../ui/cifras';
import type { BuscarDef } from '../../vehiculo/geometria';
import { anguloDeCardan, bridaDeCadena, cadenasDe, configDe } from './cadena';
import { marchasDe, nombreDeMarcha, usosDe } from './camino';
import { alcancesDelVehiculo, arbolesDeGiro, estimarTransmision } from '../../transmision';
import { numero } from './textos-transmision';

export interface OpcionAjuste {
  valor: string;
  nombre: string;
  frase: string;
}
export interface MedidaAjuste {
  campo: CampoALaMedida;
  nombre: string;
  valor: number;
  unidad: string;
  rango: RangoTransmision;
}
export interface AjusteTransmision {
  uid: Uid;
  papel: PapelTransmision;
  /** Lo que la pieza tiene ahora, entero. */
  config: ConfigConLargo;
  /** Lo que se guardó en ella. */
  propia: ConfigTransmision;
  aMano: boolean;
  /** ¿Cuelga de un motor? Sin él, sus medidas son las de fábrica. */
  conMotor: boolean;
  medidas: MedidaAjuste[];
  /** Lo que sale solo aunque lo demás esté a mano: el largo y el ángulo del cardán, el largo de la caja. */
  siempreSolas: string | null;
  /** En la caja: cada marcha y la reversa. `kmh` null con el camino cortado. */
  marchas: { nombre: string; relacion: number; kmh: number | null }[];
  /** Con convertidor: cuánto multiplica la fuerza al arrancar. */
  alArrancar: number | null;
  /** Una medida a mano que va al límite. */
  avisos: string[];
}

export const OPCIONES_TRANSMISION = {
  acople: [
    { valor: 'embrague', nombre: 'Embrague', frase: 'Un disco que se frota. Pasa toda la fuerza y al arrancar patina un poco.' },
    { valor: 'convertidor', nombre: 'Convertidor', frase: 'Aceite que empuja. Arranca suave y con más fuerza; rodando pierde algo.' },
  ],
  engranes: [
    { valor: 'helicoidales', nombre: 'Inclinados', frase: 'Callados. Pierden un poco más de fuerza.' },
    { valor: 'rectos', nombre: 'Rectos', frase: 'Silban. Aguantan más y pierden menos.' },
  ],
  cardanMaterial: Object.entries(MATERIALES_CARDAN).map(([valor, m]) => ({ valor, nombre: m.nombre === 'Fibra de carbono' ? 'Carbono' : m.nombre, frase: m.nota })),
  diferencial: [
    { valor: 'abierto', nombre: 'Abierto', frase: 'Cada rueda va a su paso. Si una patina, se lleva la fuerza.' },
    { valor: 'autoblocante', nombre: 'Autoblocante', frase: 'Si una patina, pasa parte de la fuerza a la otra.' },
    { valor: 'bloqueado', nombre: 'Bloqueado', frase: 'Las dos giran igual. Tira en barro; en curva arrastra.' },
  ],
} as const satisfies Partial<Record<CampoTransmision, readonly OpcionAjuste[]>>;
export type CampoOpcion = keyof typeof OPCIONES_TRANSMISION;

/** Los números que elige el jugador, con su paso de los botones − y +. */
export const NUMEROS_TRANSMISION = {
  cambioMs: { nombre: 'Tiempo de cambio', unidad: 'ms', salto: 50, queLaMueve: 'Menos tiempo, menos corte de fuerza al cambiar.' },
  relacionFinal: { nombre: 'Relación final', unidad: '×', salto: 0.1, queLaMueve: 'Más alta empuja más y corre menos.' },
} as const;
export type CampoNumero = keyof typeof NUMEROS_TRANSMISION;
/** El salto de una marcha con − y +. */
export const SALTO_MARCHA = 0.05;

const MEDIDA: Record<CampoALaMedida, { nombre: string; unidad: string }> = {
  embragueDiametroMm: { nombre: 'Diámetro', unidad: 'mm' },
  embragueDiscos: { nombre: 'Discos', unidad: 'discos' },
  convertidorDiametroMm: { nombre: 'Diámetro', unidad: 'mm' },
  engraneTamanoMm: { nombre: 'Tamaño de los dientes', unidad: 'mm' },
  engraneAnchoMm: { nombre: 'Ancho de los dientes', unidad: 'mm' },
  cardanDiametroMm: { nombre: 'Grueso', unidad: 'mm' },
  cardanParedMm: { nombre: 'Pared', unidad: 'mm' },
  coronaMm: { nombre: 'Corona', unidad: 'mm' },
};
const MEDIDAS_DE: Record<PapelTransmision, readonly CampoALaMedida[]> = {
  acople: ['embragueDiametroMm', 'embragueDiscos'],
  caja: ['engraneAnchoMm', 'engraneTamanoMm'],
  cardan: ['cardanDiametroMm', 'cardanParedMm'],
  diferencial: ['coronaMm'],
};
/** Las medidas que cuentan en una pieza: en un acople, las del embrague o la del convertidor, según cuál sea. */
const medidasDe = (papel: PapelTransmision, c: ConfigTransmision): readonly CampoALaMedida[] => (papel === 'acople' && c.acople === 'convertidor' ? ['convertidorDiametroMm'] : MEDIDAS_DE[papel]);

const aRango = (x: number, r: RangoTransmision): number => Math.round(Math.min(r.max, Math.max(r.min, Math.round(x / r.paso) * r.paso)) * 1000) / 1000;

/** Lo que se ve al ajustar una pieza de la transmisión; null si no lo es. Pura. */
export function ajusteDeTransmision(g: GrafoVehiculo, def: BuscarDef, uid: Uid): AjusteTransmision | null {
  const p = g.piezas.find((x) => x.uid === uid);
  const papel = p && papelDeTransmision(p.tipo);
  if (!papel) return null;
  const cadena = cadenasDe(g, def).find((c) => c.puestas[papel] === uid) ?? null;
  const puestas = cadena?.puestas ?? { [papel]: uid };
  const config = configDe(g, def, cadena?.motor.pieza ?? null, { ...cadena, puestas });
  const datos = cadena && datosDeMotor(g, def, cadena.motor.pieza);
  const propia = p.transmision ?? {};
  const cuentan = medidasDe(papel, config);
  const aMano = camposAMano(propia).some((c) => cuentan.includes(c));
  const arbol = cadena && arbolesDeGiro(g, def).find((a) => !a.falta && nodosDeGiro(a.raiz).some((n) => n.pieza === uid));
  const estimada = arbol ? estimarTransmision(arbol, g, def) : null;
  const avisos = aMano && estimada ? usosDe(estimada).filter((u) => u.pieza === uid && u.uso >= USO_AVISO).map((u) => `${u.parte}: al ${formatear(u.uso * 100, 0)} %. Le llegan ${formatear(u.llega, 0)} ${u.unidad} y aguanta ${formatear(u.aguanta, 0)}. ${u.queSube}`) : [];

  let marchas: AjusteTransmision['marchas'] = [];
  if (papel === 'caja') {
    const conCifras = marchasDe(estimada, arbol ? alcancesDelVehiculo(g, def).get(arbol.motor) : undefined);
    marchas = [...config.marchas, config.reversa].map((relacion, i) => ({ nombre: nombreDeMarcha(i < config.marchas.length ? i + 1 : -1), relacion, kmh: conCifras?.[i]!.kmh ?? null }));
  }

  let siempreSolas: string | null = null;
  if (papel === 'cardan') {
    const de = (otra: PapelTransmision, brida: 'z+' | 'z-') => (cadena?.unidas.includes(otra) ? bridaDeCadena(g, def, cadena, otra, brida) : null);
    const [desde, hasta] = [de('caja', 'z-'), de('diferencial', 'z+')];
    const grados = desde && hasta ? `, ${numero(anguloDeCardan(desde, hasta), 0)}°` : '';
    siempreSolas = `Su largo y su ángulo salen solos: ${numero(largoDeCardanM(def, p))} m${grados}.`;
  } else if (papel === 'caja') siempreSolas = `Mide ${numero(largoDeCardanM(def, p))} m de largo: con más marchas, crece.`;

  const parado = config.acople === 'convertidor' ? convertidor(config.convertidorDiametroMm, 1000, 0) : null;
  return {
    uid,
    papel,
    config,
    propia,
    aMano,
    conMotor: datos !== null,
    medidas: cuentan.map((campo) => ({ campo, ...MEDIDA[campo], valor: config[campo], rango: RANGOS_CONFIG_TRANSMISION[campo] })),
    siempreSolas,
    marchas,
    alArrancar: papel === 'acople' && parado ? parado.parTurbinaNm / parado.parBombaNm : null,
    avisos,
  };
}

/** Un cambio pedido en la hoja. */
export type CambioTransmision =
  | { que: 'opcion'; campo: CampoOpcion; valor: string }
  | { que: 'bloqueo'; si: boolean }
  | { que: 'numero'; campo: CampoNumero; valor: number }
  | { que: 'medida'; campo: CampoALaMedida; valor: number }
  /** `marcha`: su lugar en la lista, con la reversa al final. */
  | { que: 'marcha'; marcha: number; relacion: number }
  | { que: 'marchas'; cuantas: number }
  | { que: 'a-mano' }
  | { que: 'a-la-medida' };

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** La configuración que queda en la pieza tras un cambio: solo lo que se aparta de fábrica o de la medida del motor; null si nada. Pura. */
export function configTrasCambio(a: AjusteTransmision, cambio: CambioTransmision): ConfigTransmision | null {
  const c: ConfigTransmision = structuredClone(a.propia);
  switch (cambio.que) {
    case 'opcion':
      Object.assign(c, { [cambio.campo]: cambio.valor });
      break;
    case 'bloqueo':
      c.convertidorBloqueo = cambio.si;
      break;
    case 'numero':
      c[cambio.campo] = aRango(cambio.valor, RANGOS_CONFIG_TRANSMISION[cambio.campo]);
      break;
    case 'medida':
      c[cambio.campo] = aRango(cambio.valor, RANGOS_CONFIG_TRANSMISION[cambio.campo]);
      break;
    case 'marcha': {
      const relacion = aRango(cambio.relacion, RANGO_MARCHA_TRANSMISION);
      if (cambio.marcha >= a.config.marchas.length) c.reversa = relacion;
      else c.marchas = a.config.marchas.map((x, i) => (i === cambio.marcha ? relacion : x));
      break;
    }
    case 'marchas': {
      const marchas = [...a.config.marchas];
      const cuantas = Math.min(MAX_MARCHAS, Math.max(1, Math.round(cambio.cuantas)));
      // La nueva sigue la escalera: la de fábrica de ese lugar si es más larga que la última, o un poco más larga.
      while (marchas.length < cuantas) {
        const ultima = marchas.at(-1)!;
        const deFabrica = TRANSMISION_DE_FABRICA.marchas[marchas.length];
        marchas.push(deFabrica !== undefined && deFabrica < ultima ? deFabrica : aRango(ultima * 0.82, RANGO_MARCHA_TRANSMISION));
      }
      c.marchas = marchas.slice(0, cuantas);
      break;
    }
    case 'a-mano':
      for (const m of a.medidas) c[m.campo] = m.valor;
      break;
    case 'a-la-medida':
      return configALaMedida(a.propia);
  }
  // Lo que elige el jugador y quedó igual que de fábrica no se guarda. Una medida a mano sí, aunque coincida: ya no sigue al motor.
  for (const k of Object.keys(c) as CampoTransmision[]) if (!(CAMPOS_A_LA_MEDIDA as readonly string[]).includes(k) && igual(c[k], TRANSMISION_DE_FABRICA[k])) delete c[k];
  return Object.keys(c).length ? c : null;
}

/** El nombre del paso de Deshacer. Pura. */
export function nombreDeCambio(a: AjusteTransmision, cambio: CambioTransmision): string {
  switch (cambio.que) {
    case 'opcion':
      return `${(OPCIONES_TRANSMISION[cambio.campo] as readonly OpcionAjuste[]).find((o) => o.valor === cambio.valor)?.nombre ?? 'Ajustar la transmisión'}`;
    case 'bloqueo':
      return cambio.si ? 'Con bloqueo' : 'Sin bloqueo';
    case 'numero':
      return NUMEROS_TRANSMISION[cambio.campo].nombre;
    case 'medida':
      return `${MEDIDA[cambio.campo].nombre} a mano`;
    case 'marcha':
      return `Relación de ${cambio.marcha >= a.config.marchas.length ? 'la reversa' : nombreDeMarcha(cambio.marcha + 1)}`;
    case 'marchas':
      return `Caja de ${cambio.cuantas} ${cambio.cuantas === 1 ? 'marcha' : 'marchas'}`;
    case 'a-mano':
      return 'Medidas a mano';
    case 'a-la-medida':
      return 'A la medida';
  }
}

/** Lo que se corrió solo tras un ajuste: «La caja pasa de 0,75 a 0,5 m y el cardán, de 0,51 a 0,76 m». null si nada cambió de largo. Pura. */
export function textoDeLargos(antes: GrafoVehiculo, despues: GrafoVehiculo, def: BuscarDef): string | null {
  const cambios = despues.piezas.flatMap((p) => {
    const papel = papelDeTransmision(p.tipo);
    const q = antes.piezas.find((x) => x.uid === p.uid);
    if (!q || (papel !== 'caja' && papel !== 'cardan')) return [];
    const [a, b] = [largoDeCardanM(def, q), largoDeCardanM(def, p)];
    return Math.abs(a - b) < 0.005 ? [] : [{ papel, de: a, a: b }];
  });
  const caja = cambios.find((c) => c.papel === 'caja');
  const cardan = cambios.find((c) => c.papel === 'cardan');
  if (!caja) return null;
  return `La caja pasa de ${numero(caja.de)} a ${numero(caja.a)} m${cardan ? ` y el cardán, de ${numero(cardan.de)} a ${numero(cardan.a)} m` : ''}.`;
}
