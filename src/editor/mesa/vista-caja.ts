// Nodo `caja-armada` (F19, D-177, `CajaArmada.md`): lo que dicen de una caja que se arma en la mesa su panel, su barra, sus avisos y su kit. Puro: solo palabras y cifras, sin DOM.
import { dientesDeAcople } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import type { Cifra } from '../../contratos/stats';
import { NEUTRO, REVERSA, type CodigoCasiCaja } from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { masaDePiezasKg } from '../../ensambles/guardar';
import { enEje, leerCajaDe, TIPO_BRIDA_CHICA, TIPO_COLLARIN, TIPO_EJE_CHICO, tramoDelCollarin, type DatosDeCaja } from '../../transmision/caja-armada';
import type { BuscarDef } from '../../vehiculo/geometria';
import { arreglarCaja, marchaPuesta, unionDeSuEje } from './caja';

const numero = (n: number, decimales = 2): string => n.toLocaleString('es-ES', { maximumFractionDigits: decimales });
/** «2 : 1», «1,5 : 1». Pura. */
export const relacionEnTexto = (r: number): string => `${numero(r)} : 1`;
/** «1», «N», «R»: el nombre corto de una marcha. Pura. */
export const letraDeMarcha = (m: number): string => (m === NEUTRO ? 'N' : m === REVERSA ? 'R' : String(m));
/** «1.ª», «neutro», «reversa». Pura. */
export const nombreDeMarcha = (m: number): string => (m === NEUTRO ? 'neutro' : m === REVERSA ? 'reversa' : `${m}.ª`);
const mayuscula = (t: string): string => t.replace(/^\p{Ll}/u, (x) => x.toUpperCase());

const dientesDe = (g: GrafoVehiculo, def: BuscarDef, uid: Uid): number | null => {
  const p = g.piezas.find((x) => x.uid === uid);
  const acople = p && def(p.tipo)?.acople;
  return acople?.clase === 'engranaje' ? dientesDeAcople(acople, p) : null;
};

export interface FilaCaja {
  marcha: string;
  /** «2 : 1 · más fuerza». */
  titulo: string;
  /** «collarín contra el de 32». */
  detalle: string;
  puesta: boolean;
}
export type BotonCaja = 'arreglar' | 'llevar' | 'marcha';
export interface VistaCaja {
  estado: 'lista' | 'casi';
  /** «1», «N», «2» o «R»; null si todavía no es una caja. */
  puesta: string | null;
  cabeza: string;
  titulo: string;
  texto: string;
  principal: { id: BotonCaja; texto: string } | null;
  filas: FilaCaja[];
  cifras: Cifra[];
  /** Lo que conviene saber y no impide que funcione. */
  notas: string[];
  /** La que está mal, o el eje al que le falta algo: va con un aro. */
  sobre: Uid | null;
}

/** «2 marchas: 2 : 1 y 1 : 1», «1 marcha: 3 : 1», «2 marchas y reversa: …». Pura. */
export function marchasEnTexto(d: DatosDeCaja): string {
  const van = d.caja.marchas.filter((m) => m.marcha !== REVERSA);
  const r = van.map((m) => relacionEnTexto(m.relacion));
  return `${van.length} ${van.length === 1 ? 'marcha' : 'marchas'}${van.length < d.caja.marchas.length ? ' y reversa' : ''}: ${r.length > 1 ? `${r.slice(0, -1).join(', ')} y ${r.at(-1)}` : (r[0] ?? '')}`;
}

/** Qué da una marcha: la más baja, fuerza; la más alta, velocidad. */
function paraQue(d: DatosDeCaja, relacion: number): string {
  const suyas = d.caja.marchas.filter((m) => m.marcha !== REVERSA).map((m) => m.relacion);
  if (suyas.length > 1 && Math.max(...suyas) - Math.min(...suyas) > 0.01) return relacion === Math.max(...suyas) ? ' · más fuerza' : relacion === Math.min(...suyas) ? ' · más velocidad' : '';
  return relacion > 1.01 ? ' · más fuerza' : relacion < 0.99 ? ' · más velocidad' : ' · igual que entra';
}

const CASI: Record<CodigoCasiCaja, { titulo: string; texto: string; boton: string }> = {
  'engranaje-fijo': { titulo: 'Un engranaje está fijo', texto: 'Tiene que girar suelto para ser una marcha.', boton: 'Que gire suelto' },
  'falta-brida-entrada': { titulo: 'Falta la brida de entrada', texto: 'Sin ella la fuerza no tiene por dónde entrar.', boton: 'Poner la brida' },
  'falta-brida-salida': { titulo: 'Falta la brida de salida', texto: 'Sin ella la fuerza entra y no sale.', boton: 'Poner la brida' },
  'collarin-suelto': { titulo: 'El collarín está suelto', texto: 'Tiene que girar con su eje.', boton: 'Fijarlo al eje' },
  'falta-collarin': { titulo: 'Falta el collarín', texto: 'Es quien cambia la marcha.', boton: 'Poner el collarín' },
  'sin-marchas': { titulo: 'Aún no hay marchas', texto: 'Pon un engranaje suelto junto al collarín, que engrane con uno fijo al otro eje.', boton: '' },
};

/** El panel «Caja de cambios» del conjunto abierto en la mesa; null si no se parece a una caja. Pura. */
export function vistaDeCaja(g: GrafoVehiculo, def: BuscarDef, conjunto: string): VistaCaja | null {
  const l = leerCajaDe(g, def, conjunto);
  if (!l) return null;
  if (l.casi) {
    const { codigo, pieza, arreglo } = l.casi;
    const dice = { ...CASI[codigo] };
    if (codigo === 'engranaje-fijo') {
      const n = dientesDe(g, def, pieza);
      if (n !== null) dice.titulo = `El engranaje de ${n} está fijo`;
      const queda = arreglo && arreglarCaja(g, def, arreglo);
      const seria = queda && leerCajaDe(queda, def, conjunto)?.datos?.caja.marchas.find((m) => m.engranaje === pieza)?.marcha;
      if (seria) dice.texto = `Tiene que girar suelto para ser la ${nombreDeMarcha(seria)}.`;
    }
    // La brida está puesta, pero no gira con su eje: se fija, no se pone otra.
    if (codigo.startsWith('falta-brida') && arreglo?.que === 'fijar') Object.assign(dice, { titulo: 'La brida está suelta', texto: 'Fíjala a su eje para que pase la fuerza.', boton: 'Fijarla al eje' });
    // Sin marchas porque el que mueve al del collarín da vueltas sobre su eje.
    if (codigo === 'sin-marchas' && arreglo) {
      const n = dientesDe(g, def, pieza);
      Object.assign(dice, { titulo: n === null ? 'Un engranaje está suelto' : `El engranaje de ${n} está suelto`, texto: 'Tiene que girar con su eje para mover al del collarín.', boton: 'Fijarlo al eje' });
    }
    return { estado: 'casi', puesta: null, cabeza: 'Casi una caja', titulo: dice.titulo, texto: dice.texto, principal: arreglo ? { id: 'arreglar', texto: dice.boton } : null, filas: [], cifras: [], notas: [], sobre: pieza };
  }
  const d = l.datos!;
  const { marchas } = d.caja;
  const puesta = marchaPuesta(d);
  const fila = (m: (typeof marchas)[number]): FilaCaja => ({
    marcha: letraDeMarcha(m.marcha),
    titulo: `${relacionEnTexto(m.relacion)}${m.marcha === REVERSA ? ' · hacia atrás' : paraQue(d, m.relacion)}`,
    detalle: `collarín contra el de ${dientesDe(g, def, m.engranaje) ?? '—'}`,
    puesta: m.puesta,
  });
  const adelante = marchas.filter((m) => m.marcha !== REVERSA);
  const atras = marchas.find((m) => m.marcha === REVERSA);
  const neutro: FilaCaja = { marcha: 'N', titulo: 'Neutro', detalle: d.sinSitio ? 'no cabe: el collarín siempre agarra' : 'collarín en el centro, no pasa fuerza', puesta: puesta === NEUTRO };
  const filas = [...adelante.slice(0, 1).map(fila), neutro, ...adelante.slice(1).map(fila), atras ? fila(atras) : { marcha: 'R', titulo: '— no tiene reversa', detalle: 'se suma con un engranaje de paso', puesta: false }];
  const pares = marchas.flatMap((m) => (m.aguantaNm === null ? [] : [m.aguantaNm / m.relacion]));
  const aguanta = pares.length ? Math.min(...pares) : null;
  const n = d.piezas.length;
  return {
    estado: 'lista',
    puesta: letraDeMarcha(puesta),
    cabeza: `Caja de ${adelante.length} ${adelante.length === 1 ? 'marcha' : 'marchas'} · ${n} piezas`,
    titulo: 'Es una caja de cambios',
    texto: `${marchasEnTexto(d)}. Llévala al carro: va entre el acople y el cardán.`,
    principal: { id: 'llevar', texto: 'Llevarla al carro' },
    filas,
    cifras: [
      { nombre: 'Aguanta', valor: aguanta, unidad: 'N·m', decimales: 0, estimada: true, queLaMueve: 'Sube con engranajes más anchos y ejes más separados.', ...(aguanta === null ? { motivo: 'no se sabe de qué son sus dientes' } : {}) } as Cifra,
      { nombre: 'Masa', valor: masaDePiezasKg(g.piezas.filter((p) => d.piezas.includes(p.uid)), def), unidad: 'kg', decimales: 1, estimada: false, queLaMueve: 'Sube con cada pieza.' } as Cifra,
    ],
    notas: [
      ...(d.rota ? ['Una de sus uniones está rota: así no pasa fuerza. Repárala.'] : []),
      ...(d.sinSitio ? ['Los dos engranajes están muy juntos para el neutro. Sepáralos 25 mm más.'] : []),
      ...(d.otrosCollarines ? [`Hay ${d.otrosCollarines === 1 ? 'otro collarín' : `otros ${d.otrosCollarines} collarines`}: por ahora solo cuenta el de esta caja.`] : []),
    ],
    sobre: null,
  };
}

/** Lo que se dice al cambiar de marcha: «1.ª: la salida gira a la mitad y con el doble de fuerza». Pura. */
export function alCambiarMarcha(d: DatosDeCaja, marcha: number): string {
  const m = d.caja.marchas.find((x) => x.marcha === marcha);
  if (!m) return 'Neutro: la entrada gira y la salida no.';
  const r = m.relacion;
  const cual = mayuscula(nombreDeMarcha(marcha));
  const atras = marcha === REVERSA ? ', hacia atrás' : '';
  if (Math.abs(r - 1) < 0.01) return `${cual}: la salida gira igual que la entrada${atras}.`;
  if (Math.abs(r - 2) < 0.01) return `${cual}: la salida gira a la mitad${atras} y con el doble de fuerza.`;
  return r > 1 ? `${cual}: la salida gira ${numero(r)} veces más despacio${atras} y con ${numero(r)} veces la fuerza.` : `${cual}: la salida gira ${numero(1 / r)} veces más rápido${atras} y con menos fuerza.`;
}

/** Lo que la barra contextual ofrece de una pieza que va en un eje: fija a él o suelta, y si es el collarín de una caja, sus marchas. */
export interface EnSuEje {
  union: Uid;
  fijo: boolean;
  /** Las marchas del collarín, en el orden en que quedan a lo largo del eje; null si no es el de una caja. */
  collarin: { marcha: number; letra: string; puesta: boolean }[] | null;
  /** Para la placa: qué hace así. */
  dice: string;
}
/** null si no es una pieza chica que va en un solo eje, o si es una viga: el eje le gira adentro. Pura. */
export function enSuEje(g: GrafoVehiculo, def: BuscarDef, uid: Uid): EnSuEje | null {
  const p = g.piezas.find((x) => x.uid === uid);
  const u = p && (p.tipo === TIPO_COLLARIN || p.tipo === TIPO_BRIDA_CHICA || def(p.tipo)?.acople?.clase === 'engranaje') ? unionDeSuEje(g, uid) : null;
  const e = u && enEje(u);
  if (!p || !u || !e) return null;
  const d = leerCajaDe(g, def, p.conjunto ?? null)?.datos ?? null;
  const suEje = d?.ejeEntrada === e.eje ? 'el eje de entrada' : d?.ejeSalida === e.eje ? 'el eje de salida' : 'su eje';
  const base = { union: u.uid, fijo: e.fijo, collarin: null };
  if (d?.caja.collarin === uid && e.fijo) {
    const puesta = marchaPuesta(d);
    const sitios = tramoDelCollarin(g, def, d).sitios.map(({ marcha }) => ({ marcha, letra: letraDeMarcha(marcha), puesta: marcha === puesta }));
    const contra = d.caja.marchas.find((m) => m.puesta);
    return { ...base, collarin: sitios, dice: contra ? `en ${nombreDeMarcha(puesta)}: agarra el de ${dientesDe(g, def, contra.engranaje)}` : 'en el centro: neutro, no pasa fuerza' };
  }
  if (e.fijo) return { ...base, dice: `gira con ${suEje}` };
  return { ...base, dice: p.tipo === TIPO_COLLARIN ? 'suelto: no agarra nada' : d?.caja.marchas.some((m) => m.engranaje === uid) ? 'da vueltas sobre el eje hasta que el collarín lo agarra' : 'da vueltas sobre su eje' };
}

/** Cómo se llama y para qué sirve cada pieza de un vehículo que es una caja: lo que dice su kit al ponerla. null si no es una caja. Pura. */
export function piezasDeCajaEnPalabras(g: GrafoVehiculo, def: BuscarDef): Map<Uid, { nombre: string; frase: string }> | null {
  const d = leerCajaDe(g, def, g.piezas[0]?.conjunto ?? null)?.datos;
  if (!d || d.piezas.length !== g.piezas.length) return null;
  const r = new Map<Uid, { nombre: string; frase: string }>();
  const vigas = g.piezas.filter((p) => ![TIPO_COLLARIN, TIPO_BRIDA_CHICA, TIPO_EJE_CHICO].includes(p.tipo) && dientesDe(g, def, p.uid) === null);
  let fijos = 0;
  for (const p of g.piezas) {
    const n = dientesDe(g, def, p.uid);
    const poner = (nombre: string, frase: string) => void r.set(p.uid, { nombre, frase });
    if (p.uid === d.ejeEntrada) poner('eje de entrada', 'Por aquí entra la fuerza del motor.');
    else if (p.uid === d.ejeSalida) poner('eje de salida', 'Lleva la fuerza hacia las ruedas.');
    else if (p.uid === d.caja.entrada) poner('brida de entrada', 'Se atornilla al acople: por aquí entra la fuerza.');
    else if (p.uid === d.caja.salida) poner('brida de salida', 'Por aquí sale hacia el cardán.');
    else if (p.uid === d.caja.collarin) poner('collarín', 'Es quien cambia la marcha: agarra un engranaje o el otro.');
    else if (n !== null) {
      const m = d.caja.marchas.find((x) => x.engranaje === p.uid);
      const e = enEje(unionDeSuEje(g, p.uid)!)!;
      if (m) {
        const con = g.uniones.flatMap((u) => (u.tipo !== 'engranaje' ? [] : u.a.pieza === p.uid ? [u.b.pieza] : u.b.pieza === p.uid ? [u.a.pieza] : []));
        const directo = con.map((u) => dientesDe(g, def, u)!).find((x) => Math.abs(n / x - m.relacion) < 0.005);
        poner(`engranaje de ${n}`, `Gira suelto. ${directo ? `${n} ÷ ${directo} = ` : ''}${relacionEnTexto(m.relacion)}.`);
      } else if (e.fijo && e.eje === d.ejeEntrada) poner(`engranaje de ${n}`, fijos++ ? 'También fijo al de entrada.' : 'Fijo al eje de entrada: gira siempre con él.');
      else poner(`engranaje de ${n}`, 'Pasa el giro de uno al otro, y lo da vuelta.');
    } else poner('viga', vigas.length > 1 && p === vigas.at(-1) ? 'Sostiene la otra punta de los dos ejes.' : 'Sostiene los dos ejes, a la distancia justa para que engranen.');
  }
  return r;
}
