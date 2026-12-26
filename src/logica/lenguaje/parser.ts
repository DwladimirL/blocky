// Lee una línea del lenguaje y arma su árbol. A mano, de arriba abajo, sin ejecutar nada. Cada error dice la columna y qué se esperaba.
//
//   línea     := «modos:» nombre (, nombre)*  |  [«cuando»] condición (, cláusula)* «:» acción
//   condición := disyunción;  disyunción := conjunción («o» conjunción)*;  conjunción := negación («y» negación)*;  negación := «no» negación | primario
//   primario  := «(» condición (, cláusula)* «)» | «tecla» N [«pulsada»] | «mientras tecla» N | «modo» nombre | pieza «llegó» | valor op valor [«±» valor] [, «hasta bajar|subir de» valor]
//   cláusula  := «después de» tiempo [, «apagar tras» tiempo] | «apagar tras» tiempo
//   valor     := «si» condición «entonces» término «si no» término | término;  término := base («en» tiempo)*
//   base      := número [unidad] | «R» | «N» | sensor | «posición de» pieza | «(» valor «)»
//   acción    := «modo siguiente» | «modo» nombre | pieza [orden] «a» valor | [pieza] «marcha» («sube» | «baja» | «a» valor)
import type { ModoTecla, OperadorComparar, SensorLogica, UnidadLogica } from '../../contratos/logica';
import { MAX_ENTRADAS_BLOQUE, PALABRAS_MARCHA } from '../../contratos/logica';
import { leerMarcha } from '../../contratos/transmision';
import type { Accion, Cond, Nom, Pos, ReglaAst, Val } from './ast';
import { masParecido } from './distancia';
import type { Tok } from './lexico';
import { LISTA_UNIDADES, ORDEN_POR_PALABRA, PALABRA_DE_SENSOR, SENSOR_POR_PALABRA, UNIDAD_POR_PALABRA, esReservada } from './palabras';

/** Un error de una línea: se lanza dentro del analizador y se recoge por línea (nunca llega al jugador como excepción). */
export class ErrorLinea {
  constructor(
    public columna: number,
    public mensaje: string,
    public sugerencia?: string,
    /** El lugar (índice de token) donde falló; el analizador lo usa para quedarse con el error que llegó más lejos. */
    public idx = 0,
    /** Cuántos caracteres señalar desde `columna` y qué poner en su lugar si el jugador acepta la sugerencia (`ErrorTexto.largo` y `.reemplazo`). */
    public cambio?: { largo?: number; reemplazo?: string },
  ) {}
}

export interface LineaModos {
  tipo: 'modos';
  nombres: Nom[];
  columna: number;
}
export interface LineaRegla {
  tipo: 'regla';
  regla: Omit<ReglaAst, 'notas'>;
}

const OPERADORES = new Set(['>', '<', '>=', '<=', '=']);
const PALABRAS_SENSOR = Object.keys(SENSOR_POR_PALABRA).map((k) => PALABRA_DE_SENSOR[SENSOR_POR_PALABRA[k] as keyof typeof PALABRA_DE_SENSOR]);

export function parsearLinea(toks: Tok[], linea: number): LineaModos | LineaRegla {
  return new Analizador(toks, linea).leer();
}

class Analizador {
  i = 0;
  constructor(
    private toks: Tok[],
    private linea: number,
  ) {}

  // — Utilidades —
  private t(k = 0): Tok {
    return this.toks[Math.min(this.i + k, this.toks.length - 1)] as Tok;
  }
  private pos(t: Tok): Pos {
    return { linea: this.linea, columna: t.columna };
  }
  private esPal(t: Tok, n: string): boolean {
    return t.tipo === 'pal' && t.n === n;
  }
  private esSim(t: Tok, s: string): boolean {
    return t.tipo === 'sim' && t.n === s;
  }
  private dice(t: Tok): string {
    return t.tipo === 'fin' ? 'el final de la línea' : `«${t.crudo}»`;
  }
  private falla(t: Tok, mensaje: string, sugerencia?: string, cambio?: { largo?: number; reemplazo?: string }): never {
    throw new ErrorLinea(t.columna, mensaje, sugerencia, t.idx, cambio);
  }
  private esperaPal(n: string, texto: string, sugerencia?: string): Tok {
    const t = this.t();
    if (!this.esPal(t, n)) this.falla(t, texto, sugerencia);
    this.i++;
    return t;
  }
  private esperaSim(s: string, texto: string, sugerencia?: string): Tok {
    const t = this.t();
    if (!this.esSim(t, s)) this.falla(t, texto, sugerencia);
    this.i++;
    return t;
  }
  private revisaFalta(t: Tok): void {
    if (t.tipo === 'falta') this.falla(t, 'Falta completar esto: aquí va lo que el editor de bloques no pudo escribir.', 'Escribe la pieza, la condición o el valor que falta.');
  }

  /**
   * Palabras sueltas que, juntas, parecen un nombre con espacios sin comillas: las que siguen desde aquí (con `primera`, la palabra anterior ya leída, basta con una más;
   * sin ella, hacen falta dos). Devuelve el nombre para sugerirlo entre comillas, o undefined.
   */
  private pistaComillas(primera?: Tok): string | undefined {
    return this.pistaComillasHasta(primera)?.texto;
  }

  /** Lo mismo que `pistaComillas`, con la columna justo después de la última palabra (para reemplazar el trozo por el nombre entre comillas). */
  private pistaComillasHasta(primera?: Tok): { texto: string; fin: number } | undefined {
    const partes: string[] = primera ? [primera.crudo] : [];
    let fin = primera?.fin ?? 0;
    for (let k = 0; k < 5; k++) {
      const t = this.t(k);
      if (t.tipo !== 'pal' || esReservada(t.n)) break;
      partes.push(t.texto);
      fin = t.fin;
    }
    return partes.length > 1 ? { texto: partes.join(' '), fin } : undefined;
  }

  // — Línea —
  leer(): LineaModos | LineaRegla {
    const t0 = this.t();
    if (this.esPal(t0, 'modos') && this.esSim(this.t(1), ':')) {
      this.i += 2;
      return this.modos(t0);
    }
    let cabeza: Tok | undefined;
    if (this.esPal(t0, 'cuando')) {
      cabeza = t0;
      this.i++;
    } else if (!this.esPal(t0, 'mientras')) {
      this.falla(t0, `Una línea empieza con «cuando» (una regla) o con «modos:»; aquí hay ${this.dice(t0)}.`, 'Por ejemplo: cuando tecla 2: aleta a 30°');
    }
    const cond = this.condicionCompleta();
    const dosPuntos = this.t();
    if (!this.esSim(dosPuntos, ':')) {
      this.falla(dosPuntos, dosPuntos.tipo === 'fin' ? 'Falta «:» y después la acción de la regla.' : `Después de la condición va «:»; aquí hay ${this.dice(dosPuntos)}.`, 'Por ejemplo: cuando tecla 2: aleta a 30°');
    }
    this.i++;
    const accion = this.accion();
    const resto = this.t();
    if (resto.tipo !== 'fin') {
      this.falla(resto, `Sobra ${this.dice(resto)}: la regla termina con la acción.`, this.esSim(resto, ',') || this.esPal(resto, 'y') ? 'Una regla por línea: pon la otra acción en una línea nueva con su propia condición.' : undefined);
    }
    return { tipo: 'regla', regla: { cond, accion, pos: this.pos(cabeza ?? t0) } };
  }

  private modos(inicio: Tok): LineaModos {
    const nombres: Nom[] = [];
    if (this.t().tipo === 'fin') this.falla(this.t(), 'Después de «modos:» van los nombres de los modos, separados por comas.', 'Por ejemplo: modos: normal, sport');
    for (;;) {
      nombres.push(this.nombre('modo'));
      const t = this.t();
      if (this.esSim(t, ',')) {
        this.i++;
        continue;
      }
      if (t.tipo === 'fin') break;
      const junto = t.tipo === 'pal' && !esReservada(t.n) ? this.pistaComillas(this.toks[this.i - 1] as Tok) : undefined;
      this.falla(t, `Entre un modo y otro va una coma; aquí hay ${this.dice(t)}.`, junto ? `Si el nombre lleva espacios, va entre comillas: "${junto}".` : undefined);
    }
    return { tipo: 'modos', nombres, columna: inicio.columna };
  }

  // — Nombres —
  private nombre(que: 'pieza' | 'modo'): Nom {
    const t = this.t();
    this.revisaFalta(t);
    if (t.tipo === 'str') {
      this.i++;
      return { texto: t.texto, pos: this.pos(t) };
    }
    if (t.tipo === 'pal' && !esReservada(t.n)) {
      this.i++;
      return { texto: t.texto, pos: this.pos(t) };
    }
    if (t.tipo === 'pal') this.falla(t, `«${t.crudo}» es una palabra del lenguaje; si es el nombre de ${que === 'pieza' ? 'una pieza' : 'un modo'}, va entre comillas.`, `Escríbelo así: "${t.crudo}"`);
    this.falla(t, `Aquí va el nombre ${que === 'pieza' ? 'de una pieza' : 'de un modo'}; se encontró ${this.dice(t)}.`, 'Si lleva espacios, va entre comillas: "brazo largo".');
  }

  // — Condiciones —
  private condicionCompleta(): Cond {
    let c = this.condicion();
    for (;;) {
      const coma = this.t();
      if (!this.esSim(coma, ',')) return c;
      const sig = this.t(1);
      if (this.esPal(sig, 'despues') || this.esPal(sig, 'apagar')) {
        this.i++;
        c = this.clausula(c);
        continue;
      }
      if (this.esPal(sig, 'hasta')) {
        this.falla(sig, '«hasta» va justo después de una comparación con > o <.', 'Por ejemplo: velocidad > 200 km/h, hasta bajar de 190 km/h');
      }
      this.falla(coma, 'Después de la coma va «después de N s» o «apagar tras N s».', 'Por ejemplo: cuando tecla 5, después de 1 s: aleta a 30°');
    }
  }

  private clausula(item: Cond): Cond {
    const ini = this.t();
    let enc: Val | undefined;
    let ap: Val | undefined;
    if (this.esPal(ini, 'despues')) {
      this.i++;
      this.esperaPal('de', 'Después de «después» va «de» y un tiempo: «después de 1 s».');
      enc = this.duracion('después de');
      if (this.esSim(this.t(), ',') && this.esPal(this.t(1), 'apagar')) {
        this.i += 2;
        this.esperaPal('tras', 'Después de «apagar» va «tras» y un tiempo: «apagar tras 2 s».');
        ap = this.duracion('apagar tras');
      }
    } else {
      this.i++;
      this.esperaPal('tras', 'Después de «apagar» va «tras» y un tiempo: «apagar tras 2 s».');
      ap = this.duracion('apagar tras');
    }
    const c: Cond = { k: 'tempo', item, pos: this.pos(ini) };
    if (enc) c.enc = enc;
    if (ap) c.ap = ap;
    return c;
  }

  /** Un tiempo con su unidad: «1 s». */
  private duracion(despuesDe: string): Val {
    const t = this.t();
    this.revisaFalta(t);
    if (t.tipo !== 'num') this.falla(t, `Después de «${despuesDe}» va un tiempo con su unidad, por ejemplo «1 s».`);
    this.i++;
    const u = this.unidad();
    if (u === null) this.falla({ ...t, columna: t.fin } as Tok, 'Falta la unidad: ¿s?', 'El tiempo va en segundos: ' + t.crudo + ' s', { largo: 0, reemplazo: ' s' });
    if (u !== 's') this.falla(this.toks[this.i - 1] as Tok, `El tiempo va en s (segundos), no en ${u}.`);
    if (t.valor < 0) this.falla(t, 'El tiempo no puede ser negativo.');
    return { k: 'num', valor: t.valor, unidad: 's', pos: this.pos(t), fin: { linea: this.linea, columna: t.fin } };
  }

  private condicion(): Cond {
    const items = [this.conjuncion()];
    while (this.esPal(this.t(), 'o')) {
      this.i++;
      items.push(this.conjuncion());
      if (items.length > MAX_ENTRADAS_BLOQUE) this.falla(this.toks[this.i - 1] as Tok, `Hay demasiadas condiciones unidas con «o» (a lo más ${MAX_ENTRADAS_BLOQUE}).`, 'Agrúpalas con paréntesis o divide la regla.');
    }
    return items.length === 1 ? (items[0] as Cond) : { k: 'o', items };
  }

  private conjuncion(): Cond {
    const items = [this.negacion()];
    while (this.esPal(this.t(), 'y')) {
      this.i++;
      items.push(this.negacion());
      if (items.length > MAX_ENTRADAS_BLOQUE) this.falla(this.toks[this.i - 1] as Tok, `Hay demasiadas condiciones unidas con «y» (a lo más ${MAX_ENTRADAS_BLOQUE}).`, 'Agrúpalas con paréntesis o divide la regla.');
    }
    return items.length === 1 ? (items[0] as Cond) : { k: 'y', items };
  }

  private negacion(): Cond {
    const t = this.t();
    if (this.esPal(t, 'no')) {
      this.i++;
      return { k: 'no', item: this.negacion(), pos: this.pos(t) };
    }
    return this.primario();
  }

  private primario(): Cond {
    const t = this.t();
    this.revisaFalta(t);
    if (this.esSim(t, '(')) return this.agrupado();
    if (this.esPal(t, 'tecla')) {
      this.i++;
      const n = this.numeroTecla();
      let modo: ModoTecla = 'alternada';
      if (this.esPal(this.t(), 'pulsada')) {
        this.i++;
        modo = 'pulsada';
      }
      return { k: 'tecla', n, modo, pos: this.pos(t) };
    }
    if (this.esPal(t, 'mientras')) {
      this.i++;
      this.esperaPal('tecla', 'Después de «mientras» va «tecla» y su número: «mientras tecla 4».');
      return { k: 'tecla', n: this.numeroTecla(), modo: 'mantenida', pos: this.pos(t) };
    }
    if (this.esPal(t, 'modo')) {
      this.i++;
      return { k: 'modo', nombre: this.nombre('modo'), pos: this.pos(t) };
    }
    const empiezaValor = t.tipo === 'num' || (t.tipo === 'pal' && (t.n in SENSOR_POR_PALABRA || t.n === 'posicion' || t.n === 'si'));
    if (empiezaValor) return this.comparacion();
    if (t.tipo === 'str' || (t.tipo === 'pal' && !esReservada(t.n))) {
      if (this.esPal(this.t(1), 'llego')) {
        this.i += 2;
        return { k: 'llego', pieza: { texto: t.texto, pos: this.pos(t) }, pos: this.pos(t) };
      }
      const junto = t.tipo === 'pal' ? this.pistaComillasHasta() : undefined;
      if (junto) this.falla(t, `Los nombres con espacios van entre comillas: "${junto.texto}".`, `Por ejemplo: "${junto.texto}" llegó`, { largo: junto.fin - t.columna, reemplazo: `"${junto.texto}"` });
      const p = t.tipo === 'pal' ? masParecido(t.texto, [...PALABRAS_SENSOR, 'tecla', 'modo']) : undefined;
      this.falla(
        t,
        t.tipo === 'str' ? `Después de ${this.dice(t)} va «llegó» (la pieza llegó a su objetivo).` : `«${t.crudo}» no es una palabra de condición. Si es una pieza, escribe «${t.crudo} llegó».`,
        p ? `¿Quisiste decir «${p}»?` : 'Las condiciones son: tecla N, mientras tecla N, modo X, pieza llegó, y comparaciones como velocidad > 200 km/h.',
        p ? { largo: t.fin - t.columna, reemplazo: p } : undefined,
      );
    }
    this.falla(t, `Aquí va una condición; se encontró ${this.dice(t)}.`, 'Las condiciones son: tecla N, mientras tecla N, modo X, pieza llegó, y comparaciones como velocidad > 200 km/h.');
  }

  private numeroTecla(): number {
    const t = this.t();
    this.revisaFalta(t);
    if (t.tipo !== 'num' || !Number.isInteger(t.valor)) this.falla(t, 'Después de «tecla» va el número de la tecla, de 1 a 9.', 'Por ejemplo: tecla 2');
    if (t.valor < 1 || t.valor > 9) this.falla(t, `Las teclas van de 1 a 9; «${t.crudo}» no existe.`);
    this.i++;
    return t.valor;
  }

  /** «( … )»: un grupo de condiciones, o (si falla) una comparación que empieza con un valor entre paréntesis. */
  private agrupado(): Cond {
    const inicio = this.i;
    try {
      this.i++;
      const c = this.condicionCompleta();
      this.esperaSim(')', `Falta cerrar el paréntesis; aquí hay ${this.dice(this.t())}.`);
      return c;
    } catch (e1) {
      if (!(e1 instanceof ErrorLinea)) throw e1;
      this.i = inicio;
      try {
        return this.comparacion();
      } catch (e2) {
        if (!(e2 instanceof ErrorLinea)) throw e2;
        throw e2.idx > e1.idx ? e2 : e1;
      }
    }
  }

  private comparacion(): Cond {
    const ini = this.t();
    const izq = this.valor('la comparación');
    const opTok = this.t();
    if (opTok.tipo !== 'sim' || !OPERADORES.has(opTok.n)) {
      this.revisaFalta(opTok);
      this.falla(opTok, `Después de ${this.queEs(izq, ini)} va una comparación: >, <, >=, <= o =; aquí hay ${this.dice(opTok)}.`, 'Por ejemplo: velocidad > 200 km/h');
    }
    this.i++;
    const op = opTok.n as OperadorComparar;
    const der = this.valor(`«${opTok.crudo}»`);
    let tol: Val | undefined;
    if (this.esSim(this.t(), '±')) {
      const mas = this.t();
      if (op !== '=') this.falla(mas, '«±» solo va con «=»: «velocidad = 100 km/h ± 2 km/h».');
      this.i++;
      tol = this.valor('«±»');
    }
    if (this.esSim(this.t(), ',') && this.esPal(this.t(1), 'hasta')) {
      const hasta = this.t(1);
      if (op !== '>' && op !== '<') this.falla(hasta, '«hasta» solo va con > o <: «velocidad > 200 km/h, hasta bajar de 190 km/h».');
      this.i += 2;
      const dir = op === '>' ? 'bajar' : 'subir';
      const verbo = this.t();
      if (!this.esPal(verbo, dir)) this.falla(verbo, `Con «${op}» va «hasta ${dir} de»: «${op === '>' ? 'velocidad > 200 km/h, hasta bajar de 190 km/h' : 'energía < 15 %, hasta subir de 25 %'}».`);
      this.i++;
      this.esperaPal('de', `Después de «${dir}» va «de» y el valor: «hasta ${dir} de 190 km/h».`);
      const apaga = this.valor(`«hasta ${dir} de»`);
      if (der.k !== 'num') this.falla(opTok, `Con «hasta», lo que se compara con ${this.queEs(izq, ini)} es un número fijo con su unidad.`);
      if (apaga.k !== 'num') this.falla(this.toks[this.i - 1] as Tok, '«hasta bajar de» y «hasta subir de» llevan un número fijo con su unidad.');
      return { k: 'umbral', val: izq, dir, enciende: der, apaga, pos: this.pos(ini) };
    }
    const c: Cond = { k: 'cmp', op, izq, der, pos: this.pos(ini) };
    if (tol) c.tol = tol;
    return c;
  }

  private queEs(v: Val, ini: Tok): string {
    return v.k === 'sensor' || v.k === 'num' ? `«${ini.crudo}»` : 'ese valor';
  }

  // — Valores —
  /** `despuesDe`: qué va antes, para el mensaje «después de «a» va un valor». */
  private valor(despuesDe: string): Val {
    const t = this.t();
    if (this.esPal(t, 'si')) {
      this.i++;
      const cuando = this.condicion();
      this.esperaPal('entonces', `Después de la condición de «si» va «entonces» y el valor: «si modo sport entonces 1 si no 0».`);
      const entonces = this.termino('«entonces»');
      this.esperaPal('si', 'Después del valor de «entonces» va «si no» y el otro valor.');
      this.esperaPal('no', 'Después de «si» va «no»: «si no» y el otro valor.');
      const siNo = this.termino('«si no»');
      return { k: 'elegir', cuando, entonces, siNo, pos: this.pos(t) };
    }
    return this.termino(despuesDe);
  }

  private termino(despuesDe: string): Val {
    let v = this.base(despuesDe);
    while (this.esPal(this.t(), 'en')) {
      const en = this.t();
      this.i++;
      v = { k: 'rampa', item: v, dur: this.duracion('en'), pos: this.pos(en) };
    }
    return v;
  }

  private base(despuesDe: string): Val {
    const t = this.t();
    this.revisaFalta(t);
    if (t.tipo === 'num') {
      this.i++;
      const unidad = this.unidad();
      return { k: 'num', valor: t.valor, unidad, pos: this.pos(t), fin: { linea: this.linea, columna: t.fin } };
    }
    if (t.tipo === 'pal' && t.n in SENSOR_POR_PALABRA) {
      this.i++;
      return { k: 'sensor', sensor: SENSOR_POR_PALABRA[t.n] as Exclude<SensorLogica, 'llego' | 'posicion'>, pos: this.pos(t) };
    }
    if (this.esPal(t, 'posicion')) {
      this.i++;
      this.esperaPal('de', 'Después de «posición» va «de» y el nombre de la pieza: «posición de codo».');
      return { k: 'sensor', sensor: 'posicion', pieza: this.nombre('pieza'), pos: this.pos(t) };
    }
    if (this.esSim(t, '(')) {
      this.i++;
      const v = this.valor(despuesDe);
      this.esperaSim(')', `Falta cerrar el paréntesis; aquí hay ${this.dice(this.t())}.`);
      return v;
    }
    const marcha = t.tipo === 'pal' ? leerMarcha(t.n) : null;
    if (marcha !== null) {
      this.i++;
      return { k: 'num', valor: marcha, unidad: '', pos: this.pos(t), fin: { linea: this.linea, columna: t.fin } };
    }
    const p = t.tipo === 'pal' ? masParecido(t.texto, PALABRAS_SENSOR) : undefined;
    const esNombre = t.tipo === 'str' || (t.tipo === 'pal' && !esReservada(t.n));
    this.falla(
      t,
      `Después de ${despuesDe} va un valor: un número con su unidad (45°, 200 km/h), un sensor (velocidad, energía…) o «posición de» una pieza; se encontró ${this.dice(t)}.`,
      p ? `¿Quisiste decir «${p}»?` : esNombre ? `Si quieres la posición de la pieza, escribe «posición de ${t.tipo === 'str' ? t.crudo : t.texto}».` : undefined,
      p ? { largo: t.fin - t.columna, reemplazo: p } : undefined,
    );
  }

  /** La unidad que sigue a un número, si la hay; una palabra suelta que no es unidad ni del lenguaje es un error. */
  private unidad(): UnidadLogica | null {
    const t = this.t();
    if (this.esSim(t, '°') || this.esSim(t, '%')) {
      this.i++;
      return t.n as UnidadLogica;
    }
    if (t.tipo === 'pal') {
      const u = UNIDAD_POR_PALABRA[t.n];
      if (u !== undefined) {
        this.i++;
        return u;
      }
      if (!esReservada(t.n)) {
        const m = unidadParecida(t.n);
        this.falla(t, `«${t.crudo}» no es una unidad. Las unidades son ${LISTA_UNIDADES}.`, masParecidoUnidad(t.n), m ? { largo: t.fin - t.columna, reemplazo: m } : undefined);
      }
    }
    return null;
  }

  // — Acciones —
  private accion(): Accion {
    const t = this.t();
    this.revisaFalta(t);
    if (this.esPal(t, 'modo')) {
      this.i++;
      const sig = this.t();
      if (this.esPal(sig, 'siguiente')) {
        this.i++;
        return { k: 'modo', pos: this.pos(t) };
      }
      if (sig.tipo === 'fin') this.falla(sig, 'Después de «modo» va «siguiente» o el nombre de un modo.', 'Por ejemplo: modo siguiente');
      return { k: 'modo', a: this.nombre('modo'), pos: this.pos(t) };
    }
    if (this.esPal(t, PALABRAS_MARCHA.nombre)) return this.marcha(t);
    if (t.tipo === 'pal' && t.n in ORDEN_POR_PALABRA) {
      this.falla(t, `El verbo «${t.crudo}» va después de la pieza: «motor ${t.crudo} a 1».`);
    }
    if (!(t.tipo === 'str' || (t.tipo === 'pal' && !esReservada(t.n)))) {
      this.falla(t, `Después de «:» va la acción: una pieza y su valor («aleta a 30°») o «modo siguiente»; se encontró ${this.dice(t)}.`, t.tipo === 'pal' && !esReservada(t.n) ? undefined : 'Si el nombre de la pieza es una palabra del lenguaje, va entre comillas.');
    }
    const pieza = this.nombre('pieza');
    if (this.esPal(this.t(), PALABRAS_MARCHA.nombre)) return { ...this.marcha(t), pieza };
    let orden: Exclude<keyof typeof ORDEN_POR_PALABRA, never> | undefined;
    const v = this.t();
    if (v.tipo === 'pal' && v.n in ORDEN_POR_PALABRA) {
      orden = ORDEN_POR_PALABRA[v.n as keyof typeof ORDEN_POR_PALABRA];
      this.i++;
    }
    const a = this.t();
    if (!this.esPal(a, 'a')) {
      const junto = !orden && t.tipo === 'pal' ? this.pistaComillas(this.toks[this.i - 1] as Tok) : undefined;
      this.falla(a, junto ? `Los nombres con espacios van entre comillas: "${junto}".` : `Después de «${pieza.texto}»${orden ? ` ${orden}` : ''} va «a» y el valor: «${pieza.texto} a 30°».`, junto ? `Por ejemplo: "${junto}" a 90°` : undefined);
    }
    this.i++;
    const valor = this.valor('«a»');
    return orden ? { k: 'pieza', pieza, orden, valor, pos: this.pos(t) } : { k: 'pieza', pieza, valor, pos: this.pos(t) };
  }

  /** «marcha sube», «marcha baja» o «marcha a 4». `inicio`: donde empieza la acción. */
  private marcha(inicio: Tok): Extract<Accion, { k: 'marcha' }> {
    this.i++;
    const t = this.t();
    const pedido = this.esPal(t, PALABRAS_MARCHA.subir) ? 'subir' : this.esPal(t, PALABRAS_MARCHA.bajar) ? 'bajar' : null;
    if (!pedido && !this.esPal(t, PALABRAS_MARCHA.poner)) this.falla(t, `Después de «marcha» va «sube», «baja» o «a» y cuál; aquí hay ${this.dice(t)}.`, 'Por ejemplo: marcha sube, o marcha a 4');
    this.i++;
    return { k: 'marcha', pedido: pedido ?? this.valor('«a»'), pos: this.pos(inicio) };
  }
}

function unidadParecida(n: string): string | undefined {
  return masParecido(n, ['km/h', 'm', 'g', 'rpm', 's', 'grados']);
}

function masParecidoUnidad(n: string): string | undefined {
  const m = unidadParecida(n);
  return m ? `¿Quisiste decir «${m}»?` : undefined;
}
