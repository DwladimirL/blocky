// Nodo `piezas-transmision` (F19, `Transmision.md`): el camino de la fuerza de un motor como lo ve el jugador: qué pieza está, cuál falta, cuál no recibe fuerza, cuál va al límite y cuál se
// rompió; una sola cosa por hacer; y lo que llega a las ruedas en cada marcha. Las cifras son las de `estimarTransmision`. Puro: no sabe de pantalla.
import { datosDeMotor } from '../../catalogo/transmision-armada/a-la-medida';
import { papelDeTransmision } from '../../catalogo/transmision-armada/piezas';
import type { Uid } from '../../contratos/comunes';
import {
  avisoDeAngulo,
  avisoDeLargo,
  camposAMano,
  causaDeUso,
  nodosDeGiro,
  ORDEN_DE_PONER,
  PAPELES_TRANSMISION,
  piezaQueLimita,
  REVERSA,
  USO_AVISO,
  type ArbolGiro,
  type PapelTransmision,
  type RoturaTransmision,
  type UsoPieza,
} from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { esCategoriaRueda } from '../../fisica/ruedas';
import type { IdEslabon } from '../../taller-motores/transmision';
import { arbolesDeGiro, estimarTransmision, esUnionDeBridas, type TransmisionEstimada } from '../../transmision';
import { configDeCaja } from '../../transmision/caja-armada';
import { formatear } from '../../ui/cifras';
import type { BuscarDef } from '../../vehiculo/geometria';
import { reparar } from '../../vehiculo/dano';
import { anguloDeCardan, bridaDeCadena, cadenasDe, configDe, type Cadena } from './cadena';
import { deDonde, EL_PAPEL, medidaDe, NOMBRE_PAPEL, textoDeAviso } from './textos-transmision';

/** `ok`: puesta y con fuerza. `falta`: no está. `sin`: puesta, sin fuerza. `avisa`: al 85 % o más de lo que aguanta. `rota`. */
export type EstadoFila = 'ok' | 'falta' | 'sin' | 'avisa' | 'rota';
export interface FilaCamino {
  papel: 'motor' | PapelTransmision | 'ruedas';
  /** La pieza que se elige al tocar la fila; null si falta. */
  uid: Uid | null;
  e: EstadoFila;
  nombre: string;
  detalle: string;
}

export interface FilaMarcha {
  /** «1.ª», «R». */
  nombre: string;
  relacion: number;
  parRuedasNm: number;
  kmh: number;
}

/** Cuánto se le exige a una parte en lo peor, y qué la sube. */
export interface LimiteVisto extends UsoPieza {
  /** «Cardán, al girar». */
  parte: string;
  queSube: string;
}

/** Lo único que hay por hacer. */
export interface AhoraCamino {
  tono: 'falta' | 'mal';
  titulo: string;
  texto: string;
  /** `poner`: la primera que falta. `reparar` y `medida`: la pieza rota. */
  boton: { hace: 'poner' | 'reparar'; texto: string } | null;
  /** Dos o más por poner: «Poner todo lo que falta». */
  todas: boolean;
  /** La pieza rota tiene medidas a mano: se le ofrece «Hacerlo a la medida». */
  aLaMedida: string | null;
  pieza: Uid | null;
}

export interface VistaCamino {
  /** La pieza que lleva la brida del motor; null si hay piezas de transmisión y ningún motor. */
  motor: Uid | null;
  /** Cuál camino es, de cuántos. */
  cual: number;
  de: number;
  /** El motor del camino que sigue; null si hay uno solo. */
  otro: Uid | null;
  filas: FilaCamino[];
  completo: boolean;
  /** Lo primero que falta, o null. */
  falta: PapelTransmision | 'motor' | 'rueda' | null;
  faltan: PapelTransmision[];
  ahora: AhoraCamino | null;
  irrompible: boolean;
  /** Las marchas de la caja, o las de fábrica si no está; sin cifras si el camino no llega. */
  relaciones: { nombre: string; relacion: number }[];
  /** La caja es una armada en la mesa (D-177): `filas` la nombra «Mi caja». Sus piezas, para repararla entera; null con una comprada o sin caja. */
  armada: readonly Uid[] | null;
  /** null con el camino cortado: entonces `sinCifras` dice por qué. */
  marchas: FilaMarcha[] | null;
  limita: LimiteVisto | null;
  sinCifras: string | null;
}

const PARTE: Record<IdEslabon, { papel: PapelTransmision; parte: string; queSube: string }> = {
  embrague: { papel: 'acople', parte: 'Embrague', queSube: 'Aguanta más con más diámetro o más discos.' },
  caja: { papel: 'caja', parte: 'Dientes de la caja', queSube: 'Aguantan más si son más anchos o más grandes.' },
  cardan: { papel: 'cardan', parte: 'Cardán, al torcerse', queSube: 'Aguanta más si es más grueso o de acero.' },
  latigo: { papel: 'cardan', parte: 'Cardán, al girar', queSube: 'Aguanta más vueltas si es más corto, más grueso o de carbono.' },
  diferencial: { papel: 'diferencial', parte: 'Diferencial', queSube: 'Aguanta más con una corona más grande.' },
};

export const nombreDeMarcha = (n: number): string => (n < 0 ? 'R' : `${n}.ª`);
const conMayuscula = (t: string) => t[0]!.toUpperCase() + t.slice(1);
const rotaDe = (papel: PapelTransmision) => (papel === 'caja' ? 'rota' : 'roto');

const PARTE_DE = (u: UsoPieza) => PARTE[u.papel === 'acople' ? 'embrague' : u.papel === 'cardan' && causaDeUso(u) === 'gira' ? 'latigo' : u.papel];

/** Lo más que se le exige a cada pieza de un camino que llega a las ruedas, con el motor a fondo y también en reversa; vacío si no llega. Pura. */
export const usosDe = (e: TransmisionEstimada | null): LimiteVisto[] => (e?.usos ?? []).map((u) => ({ ...u, ...PARTE_DE(u) }));

/** Las marchas con lo que llega a las ruedas a fondo y hasta dónde corre, de la 1.ª a la última y la reversa; null si el camino no llega. Pura. */
export function marchasDe(e: TransmisionEstimada | null): FilaMarcha[] | null {
  const filas = (e?.marchas ?? []).flatMap((m) => (m.parRuedasNm === null || m.velocidadMs === null || !(m.parRuedasNm > 0) ? [] : [{ nombre: nombreDeMarcha(m.marcha), relacion: m.relacion, parRuedasNm: m.parRuedasNm, kmh: m.velocidadMs * 3.6 }]));
  // Vienen con la reversa primero, si la hay: una caja armada puede no tenerla.
  const reversa = filas.filter((f) => f.nombre === nombreDeMarcha(REVERSA));
  return filas.length ? [...filas.filter((f) => !reversa.includes(f)), ...reversa] : null;
}

const arbolDe = (arboles: readonly ArbolGiro[], c: Cadena): ArbolGiro | null => {
  const primera = c.unidas.length ? c.puestas[c.unidas[0]!] : undefined;
  return arboles.find((a) => a.motor === c.motor.pieza || (primera !== undefined && nodosDeGiro(a.raiz).some((n) => n.pieza === primera))) ?? null;
};

/** Las ruedas de un diferencial, por sus semiejes (rotos también). */
function ruedasDe(g: GrafoVehiculo, def: BuscarDef, dif: Uid | undefined): Uid[] {
  if (!dif) return [];
  const tramos = [...g.uniones.filter(esUnionDeBridas), ...(g.giros ?? [])];
  return tramos.flatMap((t) => (t.a.pieza === dif ? [t.b.pieza] : t.b.pieza === dif ? [t.a.pieza] : [])).filter((u) => esCategoriaRueda(def(g.piezas.find((p) => p.uid === u)?.tipo ?? '')?.categoria));
}

const ENTRE: Record<PapelTransmision, string> = {
  acople: 'Va pegado al motor.',
  caja: 'Va detrás del acople.',
  diferencial: 'Va entre las dos ruedas que quieres mover.',
  cardan: 'Va entre la caja y el diferencial.',
};

/**
 * El camino de un motor del vehículo: el de la pieza elegida o, si no toca ninguno, el primero con piezas. null si el vehículo no tiene piezas de transmisión: el panel queda como siempre.
 * `rotas`: lo que dijo la última prueba, para la causa con sus cifras. Pura.
 */
export function vistaDelCamino(g: GrafoVehiculo, def: BuscarDef, elegida: Uid | null = null, rotas: readonly RoturaTransmision[] = []): VistaCamino | null {
  const sueltas = g.piezas.filter((p) => papelDeTransmision(p.tipo));
  if (!sueltas.length) return null;
  const irrompible = g.irrompible === true;
  const cadenas = cadenasDe(g, def);
  const conPiezas = cadenas.filter((c) => Object.keys(c.puestas).length);
  const suya = (c: Cadena) => c.motor.pieza === elegida || !!c.armada?.piezas.includes(elegida!) || Object.values(c.puestas).includes(elegida!);
  const cadena = (elegida && cadenas.find(suya)) || conPiezas[0];
  if (!cadena) {
    const puestas = Object.fromEntries(sueltas.map((p) => [papelDeTransmision(p.tipo)!, p.uid])) as Cadena['puestas'];
    const filas: FilaCamino[] = [
      { papel: 'motor', uid: null, e: 'falta', nombre: 'Motor', detalle: 'falta: de él sale la fuerza' },
      ...PAPELES_TRANSMISION.filter((p) => puestas[p]).map((papel): FilaCamino => ({ papel, uid: puestas[papel]!, e: 'sin', nombre: NOMBRE_PAPEL[papel], detalle: 'sin fuerza' })),
    ];
    const ahora: AhoraCamino = { tono: 'falta', titulo: 'Falta un motor', texto: 'De él sale la fuerza. Ponlo, y el acople va pegado a su brida.', boton: null, todas: false, aLaMedida: null, pieza: null };
    return { motor: null, cual: 1, de: 1, otro: null, filas, completo: false, falta: 'motor', faltan: [], ahora, irrompible, relaciones: [], armada: null, marchas: null, limita: null, sinCifras: 'Sin cifras: falta un motor' };
  }

  const { puestas, unidas, motor, armada } = cadena;
  const arbol = arbolDe(arbolesDeGiro(g, def), cadena);
  const completo = !!arbol && !arbol.falta && arbol.ruedas.length > 0;
  const config = configDe(g, def, motor.pieza, cadena);
  const datos = datosDeMotor(g, def, motor.pieza);
  const usoDe = (papel: PapelTransmision) => usos.filter((u) => u.papel === papel).reduce<LimiteVisto | null>((m, u) => (!m || u.uso > m.uso ? u : m), null);
  const rota = arbol?.falta?.codigo === 'rota' ? arbol.falta.pieza : null;
  // De una rota se dice lo que le puede llegar con el camino entero.
  const entero = rota ? reparar(g, null).grafo : g;
  const estimada = completo || rota ? (arbolesDeGiro(entero, def).map((a) => (a.motor === arbol?.motor ? estimarTransmision(a, entero, def) : null)).find((e) => e) ?? null) : null;
  const usos = usosDe(estimada);
  const papelRota = rota ? (rota === armada?.caja.entrada ? 'caja' : papelDeTransmision(g.piezas.find((p) => p.uid === rota)?.tipo ?? '')) : null;
  // Una caja puede ir directa al diferencial: entonces el cardán no hace falta y no sale.
  const faltan = completo ? [] : ORDEN_DE_PONER.filter((p) => !puestas[p]);
  const conFuerza = new Set(arbol ? nodosDeGiro(arbol.raiz).map((n) => n.pieza) : []);
  const ruedas = completo ? arbol.ruedas : ruedasDe(g, def, puestas.diferencial);
  const marchas = completo ? marchasDe(estimada) : null;

  const filas: FilaCamino[] = [{ papel: 'motor', uid: motor.pieza, e: 'ok', nombre: 'Motor', detalle: datos ? `${formatear(datos.parMaxNm, 0)} N·m` : 'sin fuerza todavía' }];
  let cortado = false;
  for (const papel of PAPELES_TRANSMISION) {
    const uid = puestas[papel];
    const nombre = papel === 'caja' && armada ? 'Mi caja' : NOMBRE_PAPEL[papel];
    if (!uid) {
      if (completo) continue;
      filas.push({ papel, uid: null, e: 'falta', nombre, detalle: cortado ? 'falta' : 'falta: aquí se corta' });
      cortado = true;
    } else if (uid === rota) {
      filas.push({ papel, uid, e: 'rota', nombre, detalle: `${rotaDe(papel)}: aquí se corta` });
      cortado = true;
    } else if (cortado || !conFuerza.has(uid)) {
      filas.push({ papel, uid, e: 'sin', nombre, detalle: cortado ? 'sin fuerza' : 'sin unir: aquí se corta' });
      cortado = true;
    } else {
      const u = usoDe(papel);
      const alLimite = !irrompible && u !== null && u.uso >= USO_AVISO;
      filas.push({ papel, uid, e: alLimite ? 'avisa' : 'ok', nombre, detalle: alLimite ? `al ${formatear(u.uso * 100, 0)} % de lo que aguanta` : (medidaDe(g, def, uid) ?? '') });
    }
  }
  const nombreRuedas = ruedas.length ? `Ruedas ${deDonde(g, def, ruedas)}` : 'Ruedas';
  filas.push({ papel: 'ruedas', uid: ruedas[0] ?? null, e: completo ? 'ok' : g.piezas.some((p) => esCategoriaRueda(def(p.tipo)?.categoria)) ? 'sin' : 'falta', nombre: nombreRuedas, detalle: marchas ? `${formatear(marchas[0]!.parRuedasNm, 0)} N·m en 1.ª` : completo ? '—' : '— N·m' });

  const ahora = completo ? null : queHacer();
  const falta = completo ? null : (faltan[0] ?? (papelRota ? null : arbol?.falta?.codigo === 'falta-rueda' ? 'rueda' : null));
  const relaciones = [...config.marchas.map((relacion, i) => ({ nombre: nombreDeMarcha(i + 1), relacion })), ...(armada && !configDeCaja(armada).reversa ? [] : [{ nombre: 'R', relacion: config.reversa }])];
  const que = papelRota ? `${EL_PAPEL[papelRota]} está ${rotaDe(papelRota)}` : faltan[0] ? `falta ${EL_PAPEL[faltan[0]]}` : 'la fuerza no llega a las ruedas';
  return {
    motor: motor.pieza,
    cual: Math.max(0, conPiezas.indexOf(cadena)) + 1,
    de: Math.max(1, conPiezas.length),
    otro: conPiezas.length > 1 ? conPiezas[(conPiezas.indexOf(cadena) + 1) % conPiezas.length]!.motor.pieza : null,
    filas,
    completo,
    falta,
    faltan,
    ahora,
    irrompible,
    relaciones,
    armada: armada?.piezas ?? null,
    marchas,
    limita: marchas ? (piezaQueLimita(usos) as LimiteVisto | null) : null,
    sinCifras: marchas ? null : completo ? 'Sin cifras: el motor todavía no da fuerza' : `Sin cifras: ${que}`,
  };

  function queHacer(): AhoraCamino {
    const nada = { boton: null, todas: false, aLaMedida: null, pieza: null };
    if (rota && papelRota) {
      const p = g.piezas.find((x) => x.uid === rota)!;
      const medido = rotas.find((r) => r.pieza === rota);
      const u = medido ?? usoDe(papelRota);
      const cifras = u && `${causaDeUso(u) === 'gira' ? (medido ? 'Giró a' : 'Puede girar a') : medido ? 'Le llegaron' : 'Le pueden llegar'} ${formatear(u.llega, 0)} ${u.unidad} y aguanta ${formatear(u.aguanta, 0)}`;
      return {
        tono: 'mal',
        titulo: `${conMayuscula(EL_PAPEL[papelRota])} volvió ${rotaDe(papelRota)}`,
        texto: cifras ? `${cifras}. Las ruedas no reciben fuerza.` : 'Las ruedas no reciben fuerza.',
        boton: { hace: 'reparar', texto: `Reparar ${EL_PAPEL[papelRota]}` },
        todas: false,
        aLaMedida: camposAMano(p.transmision).length ? (papelRota === 'caja' ? 'Hacerla a la medida' : 'Hacerlo a la medida') : null,
        pieza: rota,
      };
    }
    const primera = faltan[0];
    if (primera) {
      const dos = primera === 'diferencial' && faltan.includes('cardan') ? 'Primero el diferencial: el cardán se estira hasta él.' : ENTRE[primera];
      return { ...nada, tono: 'falta', titulo: `Falta ${EL_PAPEL[primera]}`, texto: `${dos} Las ruedas no reciben fuerza.`, boton: { hace: 'poner', texto: `Poner ${EL_PAPEL[primera]}` }, todas: faltan.length > 1 };
    }
    if (arbol?.falta?.codigo === 'falta-rueda') return { ...nada, tono: 'falta', titulo: 'El diferencial no mueve ruedas', texto: 'Llévalo entre dos ruedas en línea: sus dos ejes salen solos.', pieza: puestas.diferencial ?? null };
    // Están todas y alguna no llega: se dice cuál y por qué.
    const suelta = PAPELES_TRANSMISION.find((papel) => puestas[papel] && !conFuerza.has(puestas[papel]!)) ?? 'cardan';
    const [desde, hasta] = [bridaDeCadena(g, def, cadena!, 'caja', 'z-'), bridaDeCadena(g, def, cadena!, 'diferencial', 'z+')];
    if (unidas.includes('caja') && desde && hasta && (suelta === 'cardan' || suelta === 'diferencial')) {
      const largo = avisoDeLargo(desde.posicion.distanceTo(hasta.posicion));
      const angulo = avisoDeAngulo(anguloDeCardan(desde, hasta));
      const aviso = largo ?? angulo;
      const t = aviso && textoDeAviso({ papel: 'cardan', aviso, semiejes: 0, largoM: null, grados: null }, false, (u) => u);
      if (t?.impide) return { ...nada, tono: 'mal', titulo: 'El cardán no llega al diferencial', texto: `${t.texto}.`, pieza: puestas.cardan ?? null };
    }
    return { ...nada, tono: 'falta', titulo: `${conMayuscula(EL_PAPEL[suelta])} está suelt${suelta === 'caja' ? 'a' : 'o'}`, texto: `${ENTRE[suelta]} Muével${suelta === 'caja' ? 'a' : 'o'} hasta que se toquen las bridas.`, pieza: puestas[suelta] ?? null };
  }
}
