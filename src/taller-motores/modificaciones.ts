// Taller de motores (F21) · modificaciones de un toque: cada una cambia dos o tres piezas a la vez, con nombre de lo que se busca y no de la medida. Puro.
import { COMBUSTIBLES, DE_FABRICA, INTERNOS, RANGOS, admiteAntilag, admiteDescanso, despiertos, cilindrosPosibles, esGiratoria, esRotativo, llevaCompresor, llevaTurbo, llevaValvulas, normalizar, type ClaveNumero, type Combustible, type ConfigMotor, type Internos } from './modelo';
import { calcular, HP_POR_KW } from './calculo';
import { anguloIdealX, encendidos, ordenesPosibles, type OrdenPosible } from './encendido';
import type { Texto } from './fichas';
import { aLaMedida } from './transmision';
import { rpmSuelta } from './giratoria';
import { sinLevas } from './valvulas';

export interface Modificacion {
  id: string;
  nombre: Texto;
  dice: Texto;
  /** Lo que cambia, o `null` si a este motor ya no se le puede hacer. */
  hace(c: ConfigMotor): Partial<ConfigMotor> | null;
}

const suma = (c: ConfigMotor, k: ClaveNumero, cuanto: number): Partial<ConfigMotor> | null => {
  const v = Math.min(RANGOS[k].max, Math.max(RANGOS[k].min, Math.round((c[k] + cuanto) * 100) / 100));
  return v === c[k] ? null : { [k]: v };
};
const siguiente = <T>(l: readonly T[], v: T): T | null => l[l.indexOf(v) + 1] ?? null;
const GASOLINAS: readonly Combustible[] = ['regular', 'premium', 'carrera', 'metanol', 'nitro'];

export const MODIFICACIONES: readonly Modificacion[] = [
  { id: 'pistones', nombre: (c) => (esRotativo(c) ? 'Rotores más grandes' : 'Pistones más grandes'), dice: '6 mm más de diámetro', hace: (c) => suma(c, 'diametroMm', 6) },
  { id: 'carrera', nombre: (c) => (esRotativo(c) ? 'Rotores más anchos' : 'Más carrera'), dice: (c) => (esRotativo(c) ? '6 mm más de ancho' : '6 mm más de recorrido: fuerza abajo'), hace: (c) => suma(c, 'carreraMm', 6) },
  {
    id: 'cilindros',
    nombre: (c) => (esRotativo(c) ? 'Más rotores' : 'Más cilindros'),
    dice: 'el siguiente motor más grande de su forma',
    hace: (c) => {
      const n = siguiente(cilindrosPosibles(c.disposicion, c.ciclo), c.cilindros);
      return n ? { cilindros: n } : null;
    },
  },
  {
    id: 'gemelo',
    nombre: 'Ponerle un gemelo',
    dice: (c) => (c.disposicion === 'linea' ? 'otro pistón enfrente de cada uno, sin culata: explota en cada vuelta' : c.disposicion === 'opuestos' ? 'otras dos filas: las tres cierran un triángulo, con un cigüeñal en cada esquina' : c.disposicion === 'boxer' ? 'otro bóxer debajo, unido por engranes: queda en H' : 'otra V boca abajo en el mismo cigüeñal: queda en X'),
    hace: gemelo,
  },
  {
    id: 'gira-entera',
    nombre: 'Que gire entera',
    dice: 'el cigüeñal se atornilla y los cilindros dan vueltas, como en los primeros aviones',
    // Cerca de donde los cilindros se soltarían, y no más: batir el aire se come la fuerza muy pronto.
    hace: (c) => (c.disposicion === 'radial' && !c.giraEntera ? { giraEntera: true, aspiracion: 'natural', rpmCorte: Math.max(RANGOS.rpmCorte.min, Math.min(c.rpmCorte, Math.floor((rpmSuelta(c) * 0.8) / 100) * 100)) } : null),
  },
  { id: 'a-la-par', nombre: 'Explotar a la par', dice: 'los dos cigüeñales a la vez: la mitad de golpes y el doble de fuertes', hace: (c) => (c.disposicion === 'h' && c.ciguenal === 'normal' ? { ciguenal: 'cruzado', orden: [] } : null) },
  { id: 'vueltas', nombre: 'Que gire más', dice: '1000 rpm más antes del corte', hace: (c) => suma(c, 'rpmCorte', 1000) },
  {
    id: 'piezas',
    nombre: 'Piezas más fuertes',
    dice: (c) => (esRotativo(c) ? 'rotores y sellos del nivel siguiente' : 'pistones y bielas del nivel siguiente'),
    hace: (c) => {
      const p = siguiente(Object.keys(INTERNOS) as Internos[], c.internos);
      return p && { internos: p };
    },
  },
  {
    id: 'levas',
    nombre: (c) => (llevaValvulas(c) ? 'Levas bravas' : 'Puertos más grandes'),
    dice: (c) => (llevaValvulas(c) ? 'abren más y por más tiempo: ralentí cojo' : 'más fuerza arriba y menos abajo'),
    hace: (c) => (c.levaDuracionGrados >= 325 || (llevaValvulas(c) && sinLevas(c)) ? null : { ...suma(c, 'levaDuracionGrados', 14), ...(llevaValvulas(c) && suma(c, 'levaAlzadaMm', 1)), ...suma(c, 'levaSeparacionGrados', -2) }),
  },
  { id: 'leva-doble', nombre: 'Leva doble', dice: 'mansa abajo; arriba entra otra más brava', hace: (c) => (llevaValvulas(c) && !c.levaDoble && !sinLevas(c) ? conDobleLeva(c) : null) },
  { id: 'leva-variable', nombre: 'Levas variables', dice: 'se adelantan y se atrasan solas: más fuerza abajo', hace: (c) => (llevaValvulas(c) && !sinLevas(c) && c.levaVariable !== 'ambas' ? { levaVariable: 'ambas' } : null) },
  { id: 'valvulas', nombre: 'Válvulas más grandes', dice: 'más aire arriba y menos fuerza abajo', hace: (c) => (llevaValvulas(c) ? suma(c, 'valvulaPct', 6) : null) },
  { id: 'resortes', nombre: 'Válvulas de carreras', dice: 'de titanio y con resortes de aire: no flotan', hace: (c) => (llevaValvulas(c) && !sinLevas(c) && !(c.valvulaMaterial === 'titanio' && c.resortes === 'aire') ? { valvulaMaterial: 'titanio', resortes: 'aire' } : null) },
  { id: 'sin-levas', nombre: 'Quitarle las levas', dice: 'cada válvula abre sola, cuando la computadora quiere', hace: (c) => (llevaValvulas(c) && !sinLevas(c) ? { mando: 'sueltas', levaDoble: false, levaVariable: 'fija', resortes: 'medida' } : null) },
  { id: 'varillas', nombre: 'A la antigua', dice: 'una leva en el bloque, varillas y dos válvulas: menos fuerza y mucho tic tic', hace: (c) => (llevaValvulas(c) && c.mando !== 'varillas' ? { mando: 'varillas', valvulas: 2 } : null) },
  {
    id: 'orden',
    nombre: 'Otro orden de encendido',
    dice: (c) => {
      const o = otroOrden(c);
      return o ? `${o.nombre.toLowerCase()}: ${minuscula(o.nota)}` : 'los golpes salen en otro orden';
    },
    hace: (c) => {
      const o = otroOrden(c);
      return o && { orden: o.orden };
    },
  },
  {
    id: 'desconectar',
    nombre: (c) => (esRotativo(c) ? 'Desconectar un rotor' : 'Desconectar un cilindro'),
    dice: 'uno menos que quema: cojea y pierde fuerza',
    // Cae el último de los que quedan en el orden en que encienden.
    hace: (c) => (despiertos(c) < 2 ? null : { duermen: [...c.duermen, encendidos(c).filter((e) => e.duerme !== 'siempre').at(-1)!.numero] }),
  },
  { id: 'descansa', nombre: 'Que descanse la mitad', dice: 'con poco gas: gasta menos y cambia de voz', hace: (c) => (admiteDescanso(c) && !c.descansa ? { descansa: true } : null) },
  {
    id: 'gasolina',
    nombre: 'Mejor combustible',
    dice: 'el siguiente más bravo',
    hace: (c) => {
      const f = c.combustible === 'e85' ? 'metanol' : siguiente(GASOLINAS, c.combustible);
      return c.combustible !== 'diesel' && f ? { combustible: f } : null;
    },
  },
  { id: 'escape', nombre: 'Escape libre', dice: 'sin silenciador y tubo más ancho', hace: (c) => (c.silenciador === 0 || esGiratoria(c) ? null : { silenciador: 0, ...suma(c, 'escapeDiametroMm', 10) }) },
  { id: 'borboteo', nombre: 'Que borbotee', dice: 'tubos de largos distintos', hace: (c) => (c.tubosParejos && !esGiratoria(c) ? { tubosParejos: false } : null) },
  { id: 'trompetas', nombre: 'Trompetas', dice: (c) => (esGiratoria(c) ? 'una boca de aire en la punta del cigüeñal hueco' : 'una boca de aire por cilindro'), hace: (c) => (c.toma === 'trompetas' ? null : { toma: 'trompetas' }) },
  {
    id: 'turbo',
    nombre: 'Un turbo más',
    dice: (c) => (c.aspiracion === 'compresor' ? 'el compresor empuja abajo y el turbo, arriba' : 'silba, sopla y empuja'),
    hace: (c) => (esGiratoria(c) ? null : llevaTurbo(c) ? suma(c, 'turbos', 1) : c.aspiracion === 'compresor' ? { aspiracion: 'doble', turbos: 1 } : { aspiracion: 'turbo', turbos: 1, presionBar: 0.8 }),
  },
  {
    id: 'compresor',
    nombre: 'Compresor',
    dice: (c) => (llevaTurbo(c) ? 'empuja abajo mientras el turbo despierta' : 'aúlla y empuja desde abajo'),
    hace: (c) => (llevaCompresor(c) || esGiratoria(c) ? null : c.aspiracion === 'turbo' ? { aspiracion: 'doble' } : { aspiracion: 'compresor', presionBar: 0.7 }),
  },
  { id: 'antilag', nombre: 'Anti-lag', dice: 'el turbo no se duerme al soltar: truena y echa fuego', hace: (c) => (admiteAntilag(c) && !c.antilag ? { antilag: true } : null) },
  { id: 'presion', nombre: 'Más presión', dice: '0,3 bar más de aire', hace: (c) => (c.aspiracion === 'natural' ? null : suma(c, 'presionBar', 0.3)) },
  { id: 'nitroso', nombre: 'Óxido nitroso', dice: '150 hp más mientras aprietas su botón', hace: (c) => suma(c, 'nitrosoHp', 150) },
  {
    id: 'electrico',
    nombre: (c) => (c.electricoKw > 0 ? 'Más motor eléctrico' : 'Motor eléctrico'),
    dice: (c) => (c.electricoKw > 0 ? 'otros 50 kW, con más batería' : 'empuja desde abajo y se recarga al frenar'),
    hace: (c) => {
      const tiene = c.electricoKw > 0;
      if (c.electricoKw >= RANGOS.electricoKw.max) return null;
      return { electricoKw: Math.min(RANGOS.electricoKw.max, c.electricoKw + 50), electricoNm: Math.min(RANGOS.electricoNm.max, tiene ? c.electricoNm + 100 : 160), bateriaKwh: tiene ? Math.min(RANGOS.bateriaKwh.max, Math.round((c.bateriaKwh + 0.8) * 10) / 10) : 1 };
    },
  },
  { id: 'volante', nombre: 'Volante ligero', dice: 'sube y baja de vueltas al instante', hace: (c) => (esGiratoria(c) ? null : suma(c, 'volanteKg', -c.volanteKg * 0.35)) },
  { id: 'peso', nombre: 'Aligerar el carro', dice: '15 % menos de peso', hace: (c) => suma(c, 'masaCarroKg', -Math.round(c.masaCarroKg * 0.015) * 10) },
  { id: 'llantas', nombre: 'Mejores llantas', dice: 'más agarre para salir sin patinar', hace: (c) => suma(c, 'agarre', 0.4) },
  { id: 'medida', nombre: 'Transmisión a la medida', dice: 'embrague, engranes, cardán y diferencial que aguanten este motor', hace: (c) => transmisionALaMedida(c) },
  { id: 'lanzada', nombre: 'Salida lanzada', dice: 'espera alto de vueltas y suelta de golpe', hace: (c) => (c.salidaLanzada ? null : { salidaLanzada: true }) },
  { id: 'convertidor', nombre: 'Convertidor de par', dice: 'aceite en vez de embrague: multiplica la fuerza al salir', hace: (c) => (c.acople === 'convertidor' ? null : { acople: 'convertidor' }) },
  { id: 'engranes', nombre: 'Engranes rectos', dice: 'caja de carreras: aúlla y cambia en seco', hace: (c) => (c.engranes === 'rectos' ? null : { engranes: 'rectos', cambioMs: Math.min(c.cambioMs, 60) }) },
];

const minuscula = (s: string) => s[0]!.toLowerCase() + s.slice(1).replace(/\.$/, '');
/** El doble de motor con las mismas medidas: la V se vuelve X; el bóxer, H; y a cada cilindro de uno en línea le sale otro pistón enfrente. */
function gemelo(c: ConfigMotor): Partial<ConfigMotor> | null {
  const nuevo: Partial<ConfigMotor> = { ciguenal: 'normal', orden: [], duermen: [] };
  if (c.disposicion === 'linea') return { ...nuevo, disposicion: 'opuestos' };
  if (c.disposicion === 'opuestos') return cilindrosPosibles('triangulo').includes(3 * c.cilindros) ? { ...nuevo, disposicion: 'triangulo', cilindros: 3 * c.cilindros } : null;
  const disposicion = c.disposicion === 'v' ? 'x' : c.disposicion === 'boxer' ? 'h' : null;
  const cilindros = 2 * c.cilindros;
  if (!disposicion || !cilindrosPosibles(disposicion).includes(cilindros)) return null;
  return { ...nuevo, ciclo: 'cuatro', disposicion, cilindros, ...(disposicion === 'x' && { anguloV: anguloIdealX(cilindros, c.anguloV) }) };
}

/** El orden con nombre que sigue al que lleva; tras el último, el de fábrica. `null` si no se puede ordenar. */
function otroOrden(c: ConfigMotor): OrdenPosible | null {
  const l = ordenesPosibles(c);
  if (l.length < 2) return null;
  const va = l.findIndex((o) => o.orden.join() === c.orden.join());
  return l[(va + 1) % l.length]!;
}

/** Dos levas donde había una: la mansa, más corta que la de antes, para abajo; la brava, la que más potencia dé, entra donde ya empuja más que la mansa. */
function conDobleLeva(c: ConfigMotor): Partial<ConfigMotor> {
  const mansa = { levaDuracionGrados: Math.max(RANGOS.levaDuracionGrados.min, c.levaDuracionGrados - 12), levaAlzadaMm: Math.round(c.levaAlzadaMm * 9.4) / 10 };
  const abajo = calcular(normalizar({ ...c, ...mansa })).curva;
  let mejor: { kW: number; cambio: Partial<ConfigMotor> } | null = null;
  for (const mas of [8, 16, 26, 38]) {
    const brava = { levaDoble: true, levaAltaGrados: Math.min(RANGOS.levaAltaGrados.max, c.levaDuracionGrados + mas), levaAltaMm: Math.round(Math.min(RANGOS.levaAltaMm.max, c.levaAlzadaMm * (1 + mas / 100)) * 10) / 10 };
    const arriba = calcular(normalizar({ ...c, ...mansa, ...brava, levaCambioRpm: RANGOS.levaCambioRpm.min })).curva;
    const cruce = abajo.find((p, i) => p.rpm > c.rpmCorte * 0.35 && arriba[i]!.parNm > p.parNm)?.rpm;
    const cambio = { ...mansa, ...brava, levaCambioRpm: Math.round(Math.min(c.rpmCorte * 0.88, cruce ?? c.rpmCorte) / 100) * 100 };
    const kW = calcular(normalizar({ ...c, ...cambio })).potenciaKW;
    if (!mejor || kW > mejor.kW) mejor = { kW, cambio };
  }
  return mejor!.cambio;
}

/** Par más alto que puede salir de este motor, con todo el óxido nitroso y la ayuda eléctrica. */
export function parTopeNm(c: ConfigMotor): number {
  const r = calcular(c);
  return (r.juntos?.parMaxNm ?? r.parMaxNm) + ((c.nitrosoHp / HP_POR_KW) * 30000) / Math.PI / Math.max(1000, r.rpmParMax);
}
/** Solo las medidas que cambian para que la transmisión aguante; `null` si ya está a la medida. */
export function transmisionALaMedida(c: ConfigMotor): Partial<ConfigMotor> | null {
  const b = aLaMedida(c, parTopeNm(c), c.rpmCorte);
  return JSON.stringify(b) === JSON.stringify(c) ? null : b;
}

/** Caballos que gana o pierde el motor con una modificación, y si con ella pasa a romperse. El óxido nitroso cuenta aparte: solo suma mientras se aprieta. */
export function efecto(c: ConfigMotor, m: Modificacion): { hp: number; peligro: boolean } | null {
  const cambio = m.hace(c);
  if (!cambio) return null;
  const a = calcular(c);
  const b = calcular(normalizar({ ...c, ...cambio }));
  const grave = (r: typeof a) => r.avisos.filter((x) => x.nivel === 'peligro').length;
  return { hp: ((b.juntos?.potenciaKW ?? b.potenciaKW) - (a.juntos?.potenciaKW ?? a.potenciaKW)) * HP_POR_KW, peligro: grave(b) > grave(a) };
}

/** Un motor inventado que siempre enciende. `azar` da números de 0 a 1. */
export function motorAlAzar(azar: () => number = Math.random): ConfigMotor {
  const uno = <T>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(azar() * l.length))]!;
  const entre = (a: number, b: number) => a + (b - a) * azar();
  for (let i = 0; i < 40; i++) {
    const disposicion = uno(['linea', 'v', 'v', 'w', 'x', 'h', 'boxer', 'radial', 'opuestos', 'triangulo', 'rotativo'] as const);
    const ciclo = uno(['cuatro', 'cuatro', 'cuatro', 'dos'] as const);
    const rotor = disposicion === 'rotativo';
    const carreraMm = Math.round(entre(35, 190));
    const internos = uno(Object.keys(INTERNOS) as Internos[]);
    const c = normalizar({
      ...DE_FABRICA[0]!.config,
      nombre: `Invento ${Math.floor(entre(100, 999))}`,
      disposicion,
      ciclo,
      cilindros: uno(cilindrosPosibles(disposicion, ciclo)),
      anguloV: uno([30, 45, 60, 72, 90, 120]),
      ciguenal: uno(['normal', 'normal', 'cruzado', 'juntos']),
      diametroMm: Math.round(rotor ? entre(150, 250) : entre(50, 210)),
      carreraMm,
      giraEntera: azar() > 0.6,
      internos,
      compresion: Math.round(entre(8, 12) * 10) / 10,
      // Casi siempre dentro de lo que aguantan sus piezas; a veces, un poco de más.
      rpmCorte: rotor ? Math.round(entre(80, 115)) * 100 : Math.round((INTERNOS[internos].pistonMs * 300) / carreraMm * entre(0.7, 1.05)) * 100,
      levaDuracionGrados: Math.round(entre(225, 315)),
      levaDoble: azar() > 0.8,
      combustible: uno((Object.keys(COMBUSTIBLES) as Combustible[]).filter((x) => x !== 'diesel')),
      toma: uno(['serie', 'deportivo', 'trompetas']),
      aspiracion: uno(['natural', 'natural', 'turbo', 'compresor', 'doble']),
      compresorTipo: uno(['lobulos', 'tornillo', 'centrifugo']),
      antilag: azar() > 0.7,
      presionBar: Math.round(entre(0.4, 2) * 10) / 10,
      turbos: uno([1, 1, 2, 4]),
      turboTamano: Math.round(entre(10, 70)),
      nitrosoHp: uno([0, 0, 100, 300]),
      escapeDiametroMm: Math.round(entre(45, 160)),
      escapeLargoM: Math.round(entre(0.5, 4) * 10) / 10,
      silenciador: uno([0, 0, 20, 50]),
      tubosParejos: azar() > 0.35,
      cruce: uno(['separados', 'h', 'x', 'junto']),
      petardeo: uno([20, 60, 100]),
      engranes: uno(['helicoidales', 'rectos']),
      cambioMs: uno([50, 100, 250]),
      acople: uno(['embrague', 'embrague', 'convertidor']),
      descansa: azar() > 0.8,
      ...(azar() > 0.75 && { electricoKw: uno([50, 100, 200, 300]), electricoNm: uno([150, 250, 400]), bateriaKwh: uno([1, 2, 5]), ayuda: uno(['rellena', 'empuja'] as const) }),
      ...(azar() > 0.6 && { mando: uno(['varillas', 'sueltas', 'cabeza'] as const), levaVariable: uno(['fija', 'ambas'] as const), resortes: uno(['medida', 'medida', 'aire', 'sin'] as const) }),
    });
    const ordenes = ordenesPosibles(c);
    if (ordenes.length && azar() > 0.7) c.orden = uno(ordenes).orden;
    if (calcular(c).enciende) return { ...c, ...transmisionALaMedida(c), nombreCaja: 'La de este invento' };
  }
  return DE_FABRICA[0]!.config;
}
