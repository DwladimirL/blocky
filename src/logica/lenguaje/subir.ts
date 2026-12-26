// De los bloques al árbol del texto. Cada salida es una regla; lo que la alimenta se despliega como árbol, así que un bloque compartido por varias reglas se repite en cada una (D-38).
// Lo que no se puede decir (una ranura vacía, una pieza que ya no está, un ciclo) sale como «???»: el texto resultante no se traduce de vuelta hasta que se complete.
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { BloqueLogica, BuscarDef, LogicaVehiculo, UnidadLogica } from '../../contratos/logica';
import { esSalida, ordenesQueAcepta, unidadLogicaDeActuador, UNIDAD_DE_SENSOR } from '../../contratos/logica';
import { nombresDePiezas } from '../../contratos/nombres';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { cajasDeCambios } from './marcha';
import type { Accion, Cond, Nom, ReglaAst, Val } from './ast';

/** Lo más que se despliega de una regla: una lógica con muchos bloques compartidos puede crecer sin freno al repetirlos. Pasado esto, el resto sale «???». */
const PRESUPUESTO_NODOS = 4000;

const num = (valor: number, unidad: UnidadLogica): Val => ({ k: 'num', valor, unidad });

/** Separa un comentario en líneas sin blancos al final; los vacíos del final se quitan. */
export function lineasDeNota(nota: string | undefined): string[] {
  if (!nota) return [];
  const l = nota.split(/\r\n|\r|\n/).map((x) => x.replace(/\s+$/, ''));
  while (l.length && l[l.length - 1] === '') l.pop();
  while (l.length && l[0] === '') l.shift();
  return l;
}

export function subirLogica(logica: LogicaVehiculo, grafo: GrafoVehiculo, def?: BuscarDef): ReglaAst[] {
  const buscar: BuscarDef = def ?? (() => undefined);
  const nombres = nombresDePiezas(grafo, buscar);
  const piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
  const porId = new Map<string, BloqueLogica>();
  for (const b of logica.bloques) if (!porId.has(b.id)) porId.set(b.id, b);

  const nombreDe = (uid: string | undefined): Nom => (uid === undefined || uid === '' ? { texto: '???', falta: true } : { texto: nombres.get(uid) ?? uid });
  /** La unidad de un actuador; sin catálogo se deduce del tipo de pieza (el pistón va en m). */
  const unidadActuador = (uid: string | undefined): UnidadLogica => {
    const p = uid !== undefined ? piezas.get(uid) : undefined;
    const d = p ? buscar(p.tipo) : undefined;
    if (d?.actuador) return unidadLogicaDeActuador(d.actuador.tipo);
    return p?.tipo === 'piston' ? 'm' : '°';
  };

  const reglas: ReglaAst[] = [];
  for (const salida of logica.bloques) {
    if (!esSalida(salida)) continue;
    let presupuesto = PRESUPUESTO_NODOS;
    const camino = new Set<string>();
    const notas: string[] = [];
    const notados = new Set<string>();
    const anotar = (b: BloqueLogica): void => {
      if (b.nota && !notados.has(b.id)) {
        notados.add(b.id);
        notas.push(...lineasDeNota(b.nota));
      }
    };
    const entrada = (b: BloqueLogica, i: number): BloqueLogica | undefined => {
      const id = b.entradas[i];
      return id ? porId.get(id) : undefined;
    };

    const cond = (b: BloqueLogica | undefined): Cond => {
      if (!b || camino.has(b.id) || --presupuesto < 0) return { k: 'falta' };
      anotar(b);
      camino.add(b.id);
      try {
        switch (b.tipo) {
          case 'tecla':
            return { k: 'tecla', n: b.parametros.grupo, modo: b.parametros.modo };
          case 'modo-es':
            return { k: 'modo', nombre: { texto: b.parametros.modo } };
          case 'sensor':
            return b.parametros.sensor === 'llego' ? { k: 'llego', pieza: nombreDe(b.parametros.pieza) } : { k: 'falta' };
          case 'comparar': {
            const izq = valor(entrada(b, 0));
            const c: Cond = { k: 'cmp', op: b.parametros.operador, izq, der: valor(entrada(b, 1)) };
            if (b.parametros.tolerancia !== undefined) c.tol = num(b.parametros.tolerancia, unidadDe(izq));
            return c;
          }
          case 'umbral': {
            const val = valor(entrada(b, 0));
            const u = unidadDe(val);
            return { k: 'umbral', val, dir: b.parametros.enciende < b.parametros.apaga ? 'subir' : 'bajar', enciende: num(b.parametros.enciende, u), apaga: num(b.parametros.apaga, u) };
          }
          case 'y':
          case 'o': {
            const n = Math.max(b.entradas.length, 2);
            return { k: b.tipo, items: Array.from({ length: n }, (_, i) => cond(entrada(b, i))) };
          }
          case 'no':
            return { k: 'no', item: cond(entrada(b, 0)) };
          case 'temporizador': {
            const c: Cond = { k: 'tempo', item: cond(entrada(b, 0)) };
            if (b.parametros.retardoEncendidoS > 0 || b.parametros.retardoApagadoS === 0) c.enc = num(b.parametros.retardoEncendidoS, 's');
            if (b.parametros.retardoApagadoS > 0) c.ap = num(b.parametros.retardoApagadoS, 's');
            return c;
          }
          default:
            return { k: 'falta' };
        }
      } finally {
        camino.delete(b.id);
      }
    };

    const unidadDe = (v: Val): UnidadLogica => {
      switch (v.k) {
        case 'num':
          return v.unidad ?? '';
        case 'sensor':
          return v.u ?? '';
        case 'rampa':
          return unidadDe(v.item);
        case 'elegir':
          return unidadDe(v.entonces);
        default:
          return '';
      }
    };

    const valor = (b: BloqueLogica | undefined): Val => {
      if (!b || camino.has(b.id) || --presupuesto < 0) return { k: 'falta' };
      anotar(b);
      camino.add(b.id);
      try {
        switch (b.tipo) {
          case 'numero':
            return num(b.parametros.valor, b.parametros.unidad);
          case 'sensor':
            if (b.parametros.sensor === 'llego') return { k: 'falta' };
            if (b.parametros.sensor === 'posicion') return { k: 'sensor', sensor: 'posicion', pieza: nombreDe(b.parametros.pieza), u: unidadActuador(b.parametros.pieza) };
            return { k: 'sensor', sensor: b.parametros.sensor, u: UNIDAD_DE_SENSOR[b.parametros.sensor] };
          case 'rampa':
            return { k: 'rampa', item: valor(entrada(b, 0)), dur: num(b.parametros.duracionS, 's') };
          case 'elegir':
            return { k: 'elegir', cuando: cond(entrada(b, 0)), entonces: valor(entrada(b, 1)), siNo: valor(entrada(b, 2)) };
          default:
            return { k: 'falta' };
        }
      } finally {
        camino.delete(b.id);
      }
    };

    camino.add(salida.id);
    let accion: Accion;
    let cuando: Cond;
    switch (salida.tipo) {
      case 'cambiar-modo':
        cuando = cond(entrada(salida, 0));
        accion = salida.parametros.a !== undefined ? { k: 'modo', a: { texto: salida.parametros.a } } : { k: 'modo' };
        break;
      case 'mover-actuador': {
        cuando = cond(entrada(salida, 0));
        const dinamico = entrada(salida, 1);
        const v: Val = dinamico ? valor(dinamico) : salida.parametros.objetivo !== undefined ? num(salida.parametros.objetivo, unidadActuador(salida.parametros.pieza)) : { k: 'falta' };
        accion = { k: 'pieza', pieza: nombreDe(salida.parametros.pieza), valor: v };
        break;
      }
      default: {
        // mandar-pieza (las salidas son los tres tipos; `esSalida` ya dejó fuera el resto)
        const s = salida as Extract<BloqueLogica, { tipo: 'mandar-pieza' }>;
        cuando = cond(entrada(s, 0));
        const dinamico = entrada(s, 1);
        const v: Val = dinamico ? valor(dinamico) : s.parametros.intensidad !== undefined ? num(s.parametros.intensidad, '') : { k: 'falta' };
        if (s.parametros.orden === 'marcha') {
          const { marcha, pieza } = s.parametros;
          const pedido = dinamico ? valor(dinamico) : typeof marcha === 'number' ? num(marcha, '') : (marcha ?? { k: 'falta' as const });
          accion = { k: 'marcha', pedido, ...(pieza === undefined || pieza === cajasDeCambios(grafo, buscar)[0]?.uid ? {} : { pieza: nombreDe(pieza) }) };
          break;
        }
        const p = s.parametros.pieza !== undefined ? piezas.get(s.parametros.pieza) : undefined;
        const d: DefinicionPieza | undefined = p ? buscar(p.tipo) : undefined;
        // El verbo se omite solo si se sabe que es la primera orden que acepta la pieza (hace falta el catálogo).
        const omitir = !!d && !d.actuador && ordenesQueAcepta(d)[0] === s.parametros.orden;
        const orden = s.parametros.orden;
        accion = omitir || orden === 'actuador' ? { k: 'pieza', pieza: nombreDe(s.parametros.pieza), valor: v } : { k: 'pieza', pieza: nombreDe(s.parametros.pieza), orden, valor: v };
        break;
      }
    }
    camino.delete(salida.id);
    notas.push(...lineasDeNota(salida.nota));
    reglas.push({ cond: cuando, accion, notas });
  }
  return reglas;
}
