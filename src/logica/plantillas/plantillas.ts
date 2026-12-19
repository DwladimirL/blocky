// Plantillas de lógica listas para usar (F5, BL-MJ-17): control de crucero, frenos antibloqueo (ABS) sencillos y aleta automática por velocidad (la aleta sobre una bisagra con motor).
// Ninguna regla del intérprete sabe de estas plantillas (D-38): son texto del lenguaje con las piezas del jugador.
// Cada plantilla se escribe con el lenguaje de F5 (`../lenguaje`) usando las piezas del vehículo del jugador (por su nombre, o «<tipo> <n>»), nunca un objeto fijo,
// y pasa por `textoABloques` y `validarLogica` como cualquier texto: el intérprete no sabe que vino de una plantilla. Puro: sin pantalla ni física; se prueba en Node.
import type { Uid } from '../../contratos/comunes';
import type { BloqueLogica, BuscarDef, LogicaVehiculo, ResultadoTexto, UnidadLogica } from '../../contratos/logica';
import { LARGO_MAX_ID_BLOQUE, ordenesQueAcepta } from '../../contratos/logica';
import { nombresDePiezas } from '../../contratos/nombres';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { bloquesATexto, nombreATexto, numeroATexto, textoABloques } from '../lenguaje';

/** Un número con su unidad como lo escribe el lenguaje («40 km/h», «60°», «0,5 g»). */
const cifra = (n: number, u: UnidadLogica): string => numeroATexto(n) + (u === '' ? '' : u === '°' ? '°' : ` ${u}`);

export type IdPlantilla = 'crucero' | 'abs' | 'aleta';

/** Un valor que el jugador ajusta antes de usar la plantilla (y después, en el texto o con botones). Siempre con unidad y con lo que cambia al subirlo. */
export interface AjustePlantilla {
  id: string;
  nombre: string;
  /** Unidad del valor; `''` para la tecla (un número de grupo, del 1 al 9). */
  unidad: UnidadLogica;
  min: number;
  max: number;
  paso: number;
  porDefecto: number;
  /** Qué pasa al subirlo o bajarlo, en una frase para el jugador. */
  efecto: string;
}

/** Una clase de pieza que la plantilla necesita. `cuantas`: `'una'` usa la primera que sirve; `'todas'` escribe una regla por cada una. */
export interface PiezaPedida {
  id: string;
  /** Cómo se la nombra al jugador cuando falta: «un motor», «ruedas»… */
  nombre: string;
  cuantas: 'una' | 'todas';
}

export interface PlantillaLogica {
  id: IdPlantilla;
  titulo: string;
  /** Una línea de qué hace. */
  resumen: string;
  piezas: PiezaPedida[];
  ajustes: AjustePlantilla[];
}

export type ValoresPlantilla = Record<string, number>;

const TECLA = (porDefecto: number, efecto: string): AjustePlantilla => ({
  id: 'tecla',
  nombre: 'Tecla',
  unidad: '',
  min: 1,
  max: 9,
  paso: 1,
  porDefecto,
  efecto,
});

export const PLANTILLAS_LOGICA: readonly PlantillaLogica[] = [
  {
    id: 'crucero',
    titulo: 'Control de crucero',
    resumen: 'Con su tecla encendida, el motor acelera solo hasta la velocidad meta y suelta al pasarla: sostiene la velocidad sin que aceleres.',
    piezas: [
      { id: 'motor', nombre: 'un motor', cuantas: 'todas' },
      { id: 'ruedas', nombre: 'ruedas', cuantas: 'todas' },
    ],
    ajustes: [
      {
        id: 'meta',
        nombre: 'Velocidad meta',
        unidad: 'km/h',
        min: 5,
        max: 300,
        paso: 5,
        porDefecto: 40,
        efecto: 'Más alta, el vehículo va más rápido y gasta más energía; más baja, va más lento.',
      },
      TECLA(7, 'La tecla que enciende y apaga el crucero (cada pulsación lo alterna).'),
    ],
  },
  {
    id: 'abs',
    titulo: 'Frenos antibloqueo (ABS)',
    resumen: 'Mientras sostienes su tecla, frena todas las ruedas a fondo y las afloja cada vez que la frenada pasa del umbral, para que no deslicen.',
    piezas: [{ id: 'ruedas', nombre: 'ruedas', cuantas: 'todas' }],
    ajustes: [
      {
        id: 'umbral',
        nombre: 'Umbral de deslizamiento',
        unidad: 'g',
        min: 0.1,
        max: 2,
        paso: 0.05,
        porDefecto: 0.6,
        efecto: 'La frenada (en g) desde la que el neumático empieza a deslizar: más alto, frena más fuerte y llega al tope de agarre; más bajo, frena más suave y tarda más en parar.',
      },
      {
        id: 'suelta',
        nombre: 'Freno al aflojar',
        unidad: '%',
        min: 0,
        max: 90,
        paso: 5,
        porDefecto: 10,
        efecto: 'Cuánto freno queda al aflojar: más alto, frena más pero puede seguir deslizando; más bajo, la rueda vuelve a girar antes.',
      },
      TECLA(8, 'La tecla que se sostiene para frenar con ABS.'),
    ],
  },
  {
    id: 'aleta',
    titulo: 'Aleta automática por velocidad',
    resumen: 'La aleta se despliega sola al pasar una velocidad y se pliega al bajar 10 km/h de ella (sin parpadear en el límite).',
    piezas: [
      {
        id: 'bisagra',
        nombre: 'una bisagra con motor (que mueve la aleta)',
        cuantas: 'una',
      },
    ],
    ajustes: [
      {
        id: 'velocidad',
        nombre: 'Velocidad de despliegue',
        unidad: 'km/h',
        min: 15,
        max: 300,
        paso: 5,
        porDefecto: 80,
        efecto: 'Más alta, la aleta se despliega más tarde; más baja, agarra y frena con el aire desde antes.',
      },
      {
        id: 'angulo',
        nombre: 'Ángulo desplegado',
        unidad: '°',
        min: -90,
        max: 90,
        paso: 5,
        porDefecto: 60,
        efecto: 'Más ángulo, más agarre y más arrastre; menos, menos arrastre.',
      },
    ],
  },
];

/** Cuánto baja la velocidad, desde la de despliegue, para que la aleta se pliegue (histéresis). */
export const HISTERESIS_ALETA_KMH = 10;

export function plantillaLogica(id: IdPlantilla): PlantillaLogica {
  return PLANTILLAS_LOGICA.find((p) => p.id === id)!;
}

/** Los valores por defecto de una plantilla. */
export function valoresPorDefecto(p: PlantillaLogica): ValoresPlantilla {
  return Object.fromEntries(p.ajustes.map((a) => [a.id, a.porDefecto]));
}

/** Un valor dentro de su rango y en su paso. */
export function acotarAjuste(a: AjustePlantilla, valor: number): number {
  if (!Number.isFinite(valor)) return a.porDefecto;
  const v = Math.min(a.max, Math.max(a.min, valor));
  const enPaso = a.min + Math.round((v - a.min) / a.paso) * a.paso;
  return Math.round(Math.min(a.max, enPaso) * 10000) / 10000;
}

// — Qué piezas del vehículo usa cada plantilla —

const esMotor = (d: ReturnType<BuscarDef>): boolean => !!d && d.categoria !== 'rueda' && d.categoria !== 'rueda-tren' && ordenesQueAcepta(d).includes('acelerar');
const esRueda = (d: ReturnType<BuscarDef>): boolean => !!d && ordenesQueAcepta(d).includes('frenar');
const esBisagraMotor = (d: ReturnType<BuscarDef>): boolean => d?.actuador?.tipo === 'bisagra-motor';

/** Las piezas que sirven para cada pieza pedida, en el orden del vehículo. Para la aleta va primero la bisagra que tiene una aleta unida (por la forma del vehículo, no por su nombre). */
function candidatas(p: PlantillaLogica, grafo: GrafoVehiculo, def: BuscarDef): Record<string, PiezaColocada[]> {
  const de = (f: (d: ReturnType<BuscarDef>) => boolean) => grafo.piezas.filter((x) => f(def(x.tipo)));
  switch (p.id) {
    case 'crucero':
      // El motor da el par y cada rueda lo multiplica por su mando de acelerar: sin mandar también a las ruedas, el motor gira en vacío.
      return {
        motor: de(esMotor),
        ruedas: de((d) => esRueda(d) && ordenesQueAcepta(d!).includes('acelerar')),
      };
    case 'abs':
      return { ruedas: de(esRueda) };
    case 'aleta': {
      const bisagras = de(esBisagraMotor);
      const conAleta = bisagras.filter((b) =>
        grafo.uniones.some((u) => {
          const otra = u.a.pieza === b.uid ? u.b.pieza : u.b.pieza === b.uid ? u.a.pieza : null;
          return otra !== null && grafo.piezas.find((x) => x.uid === otra)?.tipo === 'aleta';
        }),
      );
      return { bisagra: [...conAleta, ...bisagras.filter((x) => !conAleta.includes(x))] };
    }
  }
}

export type PiezasPlantilla = { ok: true; piezas: Record<string, Uid[]> } | { ok: false; faltan: string[] };

/** Las piezas de este vehículo que usará la plantilla, o qué le falta (por su nombre para el jugador: «un motor», «ruedas»…). */
export function piezasDePlantilla(p: PlantillaLogica, grafo: GrafoVehiculo, def: BuscarDef): PiezasPlantilla {
  const c = candidatas(p, grafo, def);
  const faltan = p.piezas.filter((x) => (c[x.id] ?? []).length === 0).map((x) => x.nombre);
  if (faltan.length) return { ok: false, faltan };
  const piezas: Record<string, Uid[]> = {};
  for (const x of p.piezas) piezas[x.id] = (x.cuantas === 'una' ? c[x.id]!.slice(0, 1) : c[x.id]!).map((y) => y.uid);
  return { ok: true, piezas };
}

/** La frase «Faltan: …» para el jugador, o null si el vehículo tiene todo. */
export function avisoFaltan(p: PlantillaLogica, grafo: GrafoVehiculo, def: BuscarDef): string | null {
  const r = piezasDePlantilla(p, grafo, def);
  if (r.ok) return null;
  return `Le falta ${r.faltan.join(' y ')} a tu vehículo: agrégalo en el taller y vuelve a elegir «${p.titulo}».`;
}

// — El texto de cada plantilla —

export type TextoPlantilla = { ok: true; texto: string; logica: LogicaVehiculo } | { ok: false; faltan: string[] } | { ok: false; faltan: []; errores: string[] };

/**
 * El texto (normalizado) y los bloques de una plantilla con las piezas de este vehículo y los valores dados (los que falten, por defecto; todos acotados a su rango).
 * El texto ya está en su forma normalizada: `bloquesATexto(logica)` lo devuelve igual. Sin las piezas que pide, `faltan` dice cuáles.
 */
export function textoDePlantilla(p: PlantillaLogica, grafo: GrafoVehiculo, def: BuscarDef, valores: ValoresPlantilla = {}): TextoPlantilla {
  const r = piezasDePlantilla(p, grafo, def);
  if (!r.ok) return r;
  const v: ValoresPlantilla = {};
  for (const a of p.ajustes) v[a.id] = acotarAjuste(a, valores[a.id] ?? a.porDefecto);
  const nombres = nombresDePiezas(grafo, def);
  const n = (uid: Uid) => nombreATexto(nombres.get(uid) ?? uid);
  const lineas: string[] = [];
  switch (p.id) {
    case 'crucero': {
      const meta = cifra(v.meta!, 'km/h');
      lineas.push(`# Control de crucero: la tecla ${v.tecla} lo enciende y lo apaga; acelera hasta ${meta} y suelta al pasarla`);
      for (const uid of r.piezas.motor!) lineas.push(`cuando tecla ${v.tecla}: ${n(uid)} acelerar a si velocidad < ${meta} entonces 1 si no 0`);
      for (const uid of r.piezas.ruedas!) lineas.push(`cuando tecla ${v.tecla}: ${n(uid)} acelerar a si velocidad < ${meta} entonces 1 si no 0`);
      break;
    }
    case 'abs': {
      const umbral = cifra(v.umbral!, 'g');
      const suelta = cifra(v.suelta! / 100, '');
      lineas.push(`# Frenos antibloqueo (ABS): sostén la tecla ${v.tecla}; frena a fondo y afloja cuando la frenada pasa de ${umbral}`);
      for (const uid of r.piezas.ruedas!) lineas.push(`mientras tecla ${v.tecla}: ${n(uid)} frenar a si aceleración > ${umbral} entonces ${suelta} si no 1`);
      break;
    }
    case 'aleta': {
      const uid = r.piezas.bisagra![0]!;
      const pieza = grafo.piezas.find((x) => x.uid === uid)!;
      const [lo, hi] = def(pieza.tipo)!.actuador!.recorrido;
      const angulo = Math.min(hi, Math.max(lo, v.angulo!));
      const sube = v.velocidad!;
      const baja = Math.max(0, sube - HISTERESIS_ALETA_KMH);
      lineas.push(`# Aleta automática: se despliega a ${cifra(angulo, '°')} al pasar de ${cifra(sube, 'km/h')} y se pliega al bajar de ${cifra(baja, 'km/h')}`);
      lineas.push(`cuando velocidad > ${cifra(sube, 'km/h')}, hasta bajar de ${cifra(baja, 'km/h')}: ${n(uid)} a ${cifra(angulo, '°')}`);
      break;
    }
  }
  const leido: ResultadoTexto = textoABloques(lineas.join('\n'), grafo, def);
  if (!leido.ok)
    return {
      ok: false,
      faltan: [],
      errores: leido.errores.map((e) => `${e.linea}:${e.columna} ${e.mensaje}`),
    };
  return {
    ok: true,
    texto: bloquesATexto(leido.logica, grafo, def),
    logica: leido.logica,
  };
}

// — Sumar una plantilla a la lógica que ya tiene el vehículo —

/**
 * La lógica `actual` con los bloques de `nueva` agregados al final (sus reglas quedan debajo: mandan sobre las de arriba si piden lo mismo). Los ids de `nueva`
 * que choquen con los de `actual` se renombran (`<prefijo>1`, `<prefijo>2`…) y sus entradas se cambian igual. Los modos son los de `actual` (las plantillas no traen modos).
 */
export function sumarALogica(actual: LogicaVehiculo | null | undefined, nueva: LogicaVehiculo, prefijo = 'pl'): LogicaVehiculo {
  const base = actual ?? { modos: [], bloques: [] };
  const usados = new Set(base.bloques.map((b) => b.id));
  const cambio = new Map<string, string>();
  let k = 1;
  for (const b of nueva.bloques) {
    let id = b.id;
    if (usados.has(id)) {
      do id = `${prefijo}${k++}`.slice(0, LARGO_MAX_ID_BLOQUE);
      while (usados.has(id) || nueva.bloques.some((x) => x.id === id));
    }
    usados.add(id);
    cambio.set(b.id, id);
  }
  const agregados = nueva.bloques.map(
    (b) =>
      ({
        ...structuredClone(b),
        id: cambio.get(b.id)!,
        entradas: b.entradas.map((e) => (e === '' ? '' : (cambio.get(e) ?? e))),
      }) as BloqueLogica,
  );
  return {
    ...structuredClone(base),
    modos: [...base.modos],
    bloques: [...structuredClone(base.bloques), ...agregados],
  };
}
