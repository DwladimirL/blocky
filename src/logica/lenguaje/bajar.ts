// Del árbol del texto a los bloques (D-38: los bloques son la forma canónica). Aquí se resuelven los nombres de pieza y de modo, se comprueban las unidades
// y los recorridos, y cada regla se vuelve su cadena de bloques (los bloques se repiten por regla: no se comparten).
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import type { BloqueLogica, BuscarDef, UnidadLogica } from '../../contratos/logica';
import { LARGO_MAX_NOTA, MAX_TIEMPO_S, ordenesQueAcepta, unidadLogicaDeActuador, UNIDAD_DE_SENSOR } from '../../contratos/logica';
import { nombresDePiezas, normalizarNombre } from '../../contratos/nombres';
import type { TipoOrden } from '../../contratos/ordenes';
import { marchaValida, MAX_MARCHAS } from '../../contratos/transmision';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import type { Accion, Cond, Nom, Pos, ReglaAst, Val } from './ast';
import { cajasDeCambios } from './marcha';
import { masParecido } from './distancia';
import { nombreATexto, valorConUnidad } from './imprimir';
import { sinAcentos } from './palabras';
import { lineasDeNota } from './subir';

/** Un error al bajar una regla: dónde y qué. */
export class ErrorBajar {
  constructor(
    public pos: Pos,
    public mensaje: string,
    public sugerencia?: string,
    /** Cuántos caracteres señalar desde `pos` y qué poner en su lugar si el jugador acepta la sugerencia (`ErrorTexto.largo` y `.reemplazo`). */
    public cambio?: { largo?: number; reemplazo?: string },
  ) {}
}

/** Lo que se inserta justo después de un número para darle su unidad, como lo escribe el texto normalizado: «°» pegado, las demás con un espacio («200» → «200 km/h»). */
export const unidadQueFalta = (u: UnidadLogica): string => (u === '°' ? u : ` ${u}`);

/** El resultado de bajar un valor: un número escrito sin bloque todavía (`lit`) o el bloque que lo da. */
interface VR {
  id?: string;
  lit?: { valor: number; unidad: UnidadLogica | null; fin: Pos };
  /** La unidad que trae; null si es un número escrito sin unidad. */
  unidad: UnidadLogica | null;
  pos: Pos;
}

const textoUnidad = (u: UnidadLogica): string => (u === '' ? 'sin unidad' : u);
const ejemploDeUnidad = (u: UnidadLogica, valor = 1): string => valorConUnidad(valor, u);

export class Bajador {
  bloques: BloqueLogica[] = [];
  /** El lugar del texto de cada bloque (la regla que lo creó): sirve para ponerle línea al problema que encuentre `validarLogica`. */
  lugares = new Map<string, Pos>();
  private n = 0;
  private porNombre = new Map<string, Uid>();
  private porNombreSinTilde = new Map<string, Uid[]>();
  private nombres: Map<Uid, string>;
  private piezas: Map<Uid, { tipo: string }>;
  private aqui: Pos = { linea: 1, columna: 1 };

  constructor(
    private grafo: GrafoVehiculo,
    private def: BuscarDef,
    private modos: string[],
  ) {
    this.nombres = nombresDePiezas(grafo, def);
    this.piezas = new Map(grafo.piezas.map((p) => [p.uid, p]));
    for (const [uid, nombre] of this.nombres) {
      this.porNombre.set(normalizarNombre(nombre), uid);
      const k = sinAcentos(normalizarNombre(nombre));
      this.porNombreSinTilde.set(k, [...(this.porNombreSinTilde.get(k) ?? []), uid]);
    }
  }

  // — Nombres —
  private error(pos: Pos | undefined, mensaje: string, sugerencia?: string, cambio?: ErrorBajar['cambio']): never {
    throw new ErrorBajar(pos ?? this.aqui, mensaje, sugerencia, cambio);
  }

  private pieza(nom: Nom): { uid: Uid; nombre: string; d: DefinicionPieza | undefined } {
    const n = normalizarNombre(nom.texto);
    let uid = this.porNombre.get(n);
    if (uid === undefined) {
      const l = this.porNombreSinTilde.get(sinAcentos(n));
      if (l && l.length === 1) uid = l[0];
    }
    if (uid === undefined) {
      const todos = [...this.nombres.values()];
      const p = masParecido(nom.texto, todos);
      this.error(
        nom.pos,
        `No hay ninguna pieza llamada «${nom.texto}».`,
        p
          ? `¿Quisiste decir «${p}»?`
          : todos.length === 0
            ? 'Este vehículo no tiene piezas.'
            : `Las piezas de este vehículo son: ${todos.slice(0, 6).map((x) => `«${x}»`).join(', ')}${todos.length > 6 ? '…' : ''}.`,
        p ? { reemplazo: nombreATexto(p) } : undefined,
      );
    }
    const pieza = this.piezas.get(uid);
    return { uid, nombre: this.nombres.get(uid) ?? uid, d: pieza ? this.def(pieza.tipo) : undefined };
  }

  private actuador(nom: Nom, para: string): { uid: Uid; nombre: string; d: DefinicionPieza; unidad: UnidadLogica } {
    const r = this.pieza(nom);
    if (!r.d?.actuador) {
      this.error(nom.pos, `«${r.nombre}» no es un actuador: ${para}`, 'Solo una bisagra con motor o un pistón tiene posición y se mueve a un objetivo.');
    }
    return { uid: r.uid, nombre: r.nombre, d: r.d, unidad: unidadLogicaDeActuador(r.d.actuador.tipo) };
  }

  private modo(nom: Nom): string {
    const n = normalizarNombre(nom.texto);
    const hallado = this.modos.find((m) => normalizarNombre(m) === n) ?? this.modos.find((m) => sinAcentos(normalizarNombre(m)) === sinAcentos(n));
    if (hallado === undefined) {
      const p = masParecido(nom.texto, this.modos);
      this.error(
        nom.pos,
        this.modos.length === 0 ? `No hay un modo llamado «${nom.texto}»: esta lógica no tiene modos.` : `No hay un modo llamado «${nom.texto}».`,
        p ? `¿Quisiste decir «${p}»?` : this.modos.length === 0 ? 'Escribe al principio una línea con los modos, por ejemplo: modos: normal, sport' : `Los modos son: ${this.modos.map((x) => `«${x}»`).join(', ')}.`,
        p ? { reemplazo: nombreATexto(p) } : undefined,
      );
    }
    return hallado;
  }

  // — Bloques —
  private crear<B extends BloqueLogica>(tipo: B['tipo'], parametros: B['parametros'], entradas: string[] = []): string {
    const id = `b${++this.n}`;
    this.bloques.push({ id, tipo, parametros, entradas } as unknown as BloqueLogica);
    this.lugares.set(id, this.aqui);
    return id;
  }

  // — Números y unidades —
  private unidadDe(v: VR): UnidadLogica | null {
    return v.unidad;
  }

  /** Vuelve bloque un número escrito y comprueba que su unidad sea la `esperada` (null: la que traiga). */
  private materializar(v: VR, esperada: UnidadLogica | null): string {
    if (v.id !== undefined) return v.id;
    const l = v.lit as NonNullable<VR['lit']>;
    let u = l.unidad;
    if (u === null) {
      if (esperada !== null && esperada !== '') this.error(l.fin, `Falta la unidad: ¿${esperada}?`, `Escribe el valor con su unidad, por ejemplo ${ejemploDeUnidad(esperada, l.valor)}.`, { largo: 0, reemplazo: unidadQueFalta(esperada) });
      u = '';
    }
    return this.crear('numero', { valor: l.valor, unidad: u });
  }

  /** Dos valores que se comparan o se eligen entre sí: tienen que estar en la misma unidad. */
  private unificar(a: VR, b: VR, quien: string): [string, string, UnidadLogica] {
    const ua = this.unidadDe(a);
    const ub = this.unidadDe(b);
    if (ua !== null && ub !== null && ua !== ub) {
      this.error(b.pos, `${quien} ${textoUnidad(ua)} con ${textoUnidad(ub)}: las dos partes tienen que estar en la misma unidad.`, ub === '' ? `Escribe la unidad del número: ${ejemploDeUnidad(ua)}.` : undefined);
    }
    const comun = ua ?? ub;
    const ia = this.materializar(a, comun);
    const ib = this.materializar(b, comun);
    return [ia, ib, comun ?? ''];
  }

  /** Un número fijo (los límites de un umbral, la tolerancia): su valor en la unidad que se pide. */
  private fijo(v: Val, unidad: UnidadLogica, que: string): number {
    if (v.k !== 'num') this.error(v.pos, `${que} lleva un número fijo con su unidad.`);
    if (v.unidad === null) {
      if (unidad !== '') this.error(v.fin, `Falta la unidad: ¿${unidad}?`, `Escribe el valor con su unidad, por ejemplo ${ejemploDeUnidad(unidad, v.valor)}.`, { largo: 0, reemplazo: unidadQueFalta(unidad) });
    } else if (v.unidad !== unidad) {
      this.error(v.pos, `${que} está en ${textoUnidad(v.unidad)} pero lo que se mide va en ${textoUnidad(unidad)}.`, `Escríbelo en ${textoUnidad(unidad)}: ${ejemploDeUnidad(unidad, v.valor)}.`);
    }
    return v.valor;
  }

  // — Condiciones —
  private cond(c: Cond): string {
    switch (c.k) {
      case 'tecla':
        return this.crear('tecla', { grupo: c.n, modo: c.modo });
      case 'modo':
        return this.crear('modo-es', { modo: this.modo(c.nombre) });
      case 'llego': {
        const a = this.actuador(c.pieza, 'solo un actuador «llega» a su objetivo.');
        return this.crear('sensor', { sensor: 'llego', pieza: a.uid });
      }
      case 'cmp': {
        const izq = this.val(c.izq);
        const der = this.val(c.der);
        const [a, b, u] = this.unificar(izq, der, 'Se compara');
        const parametros: { operador: typeof c.op; tolerancia?: number } = { operador: c.op };
        if (c.tol) {
          const t = this.fijo(c.tol, u, 'El margen');
          if (t < 0) this.error(c.tol.pos, 'El margen no puede ser negativo.');
          parametros.tolerancia = t;
        }
        return this.crear('comparar', parametros, [a, b]);
      }
      case 'umbral': {
        const v = this.val(c.val);
        const id = this.materializar(v, null);
        const u = this.unidadDe(v) ?? '';
        const enciende = this.fijo(c.enciende, u, 'El valor de encender');
        const apaga = this.fijo(c.apaga, u, 'El valor de apagar');
        if (c.dir === 'bajar' && apaga > enciende) {
          this.error(c.apaga.pos, `Para apagarse al bajar, el valor de «hasta bajar de» (${apaga}) tiene que ser menor o igual que el de encender (${enciende}).`, 'Si quieres encender por debajo de un valor, usa «<»: energía < 15 %, hasta subir de 25 %');
        }
        if (c.dir === 'subir' && apaga <= enciende) {
          this.error(c.apaga.pos, `Para apagarse al subir, el valor de «hasta subir de» (${apaga}) tiene que ser mayor que el de encender (${enciende}).`, 'Si quieres encender por encima de un valor, usa «>»: velocidad > 200 km/h, hasta bajar de 190 km/h');
        }
        return this.crear('umbral', { enciende, apaga }, [id]);
      }
      case 'y':
      case 'o':
        return this.crear(c.k, {}, c.items.map((i) => this.cond(i)));
      case 'no':
        return this.crear('no', {}, [this.cond(c.item)]);
      case 'tempo': {
        const id = this.cond(c.item);
        const seg = (v: Val | undefined, que: string): number => {
          if (!v) return 0;
          const s = this.fijo(v, 's', que);
          if (s > MAX_TIEMPO_S) this.error(v.pos, `${que} pasa de ${MAX_TIEMPO_S} s (una hora).`);
          return s;
        };
        return this.crear('temporizador', { retardoEncendidoS: seg(c.enc, 'La espera'), retardoApagadoS: seg(c.ap, 'La espera para apagar') }, [id]);
      }
      case 'falta':
        return this.error(c.pos, 'Falta completar esta condición.');
    }
  }

  // — Valores —
  private val(v: Val): VR {
    const pos = v.pos ?? this.aqui;
    switch (v.k) {
      case 'num':
        return { lit: { valor: v.valor, unidad: v.unidad, fin: v.fin ?? pos }, unidad: v.unidad, pos };
      case 'sensor': {
        if (v.sensor === 'posicion') {
          const a = this.actuador(v.pieza as Nom, 'solo un actuador tiene posición.');
          return { id: this.crear('sensor', { sensor: 'posicion', pieza: a.uid }), unidad: a.unidad, pos };
        }
        return { id: this.crear('sensor', { sensor: v.sensor }), unidad: UNIDAD_DE_SENSOR[v.sensor], pos };
      }
      case 'rampa': {
        const item = this.val(v.item);
        const id = this.materializar(item, null);
        const d = this.fijo(v.dur, 's', 'El tiempo');
        if (d > MAX_TIEMPO_S) this.error(v.dur.pos, `El tiempo pasa de ${MAX_TIEMPO_S} s (una hora).`);
        return { id: this.crear('rampa', { duracionS: d }, [id]), unidad: this.unidadDe(item), pos };
      }
      case 'elegir': {
        const cuando = this.cond(v.cuando);
        const a = this.val(v.entonces);
        const b = this.val(v.siNo);
        const [ia, ib, u] = this.unificar(a, b, 'Las dos opciones comparan');
        return { id: this.crear('elegir', {}, [cuando, ia, ib]), unidad: u, pos };
      }
      case 'falta':
        return this.error(v.pos, 'Falta completar este valor.');
    }
  }

  // — Reglas —
  /** Baja una regla a sus bloques y devuelve el `id` de la salida. */
  regla(r: ReglaAst, linea: number): string {
    this.aqui = r.pos ?? { linea, columna: 1 };
    const nota = lineasDeNota(r.notas.join('\n')).join('\n');
    if (nota.length > LARGO_MAX_NOTA) this.error({ linea, columna: 1 }, `Los comentarios de esta regla pasan de ${LARGO_MAX_NOTA} caracteres (tienen ${nota.length}).`, 'Acórtalos o quita algunos.');
    const cuando = this.cond(r.cond);
    const a: Accion = r.accion;
    let id: string;
    if (a.k === 'modo') {
      const parametros: { a?: string } = {};
      if (a.a) parametros.a = this.modo(a.a);
      else if (this.modos.length === 0) this.error(a.pos, 'No hay modos a los que pasar: esta lógica no tiene modos.', 'Escribe al principio una línea con los modos, por ejemplo: modos: normal, sport');
      id = this.crear('cambiar-modo', parametros, [cuando]);
    } else if (a.k === 'marcha') {
      const caja = a.pieza ? this.pieza(a.pieza) : null;
      if (caja && !this.esCaja(caja.uid, caja.d)) this.error(a.pieza!.pos, `«${caja.nombre}» no tiene marchas: solo una caja de cambios.`);
      // Sin caja en el vehículo la regla se guarda igual, y no hace nada hasta que haya una.
      const uid = caja?.uid ?? cajasDeCambios(this.grafo, this.def)[0]?.uid;
      id = typeof a.pedido === 'string' ? this.crear('mandar-pieza', { ...(uid ? { pieza: uid } : {}), orden: 'marcha', marcha: a.pedido }, [cuando]) : this.ponerMarcha(cuando, uid, a.pedido);
    } else {
      const p = this.pieza(a.pieza);
      if (p.d?.actuador) {
        if (a.orden) this.error(a.pieza.pos, `«${p.nombre}» es un actuador: se mueve con «${p.nombre} a <valor>», sin verbo.`);
        id = this.moverActuador(cuando, p, a.valor);
      } else {
        id = this.mandarPieza(cuando, p, a.orden, a.valor, a.pieza.pos);
      }
    }
    if (nota !== '') {
      const b = this.bloques.find((x) => x.id === id) as BloqueLogica;
      b.nota = nota;
    }
    return id;
  }

  private moverActuador(cuando: string, p: { uid: Uid; nombre: string; d: DefinicionPieza | undefined }, valor: Val): string {
    const a = (p.d as DefinicionPieza).actuador as NonNullable<DefinicionPieza['actuador']>;
    const unidad = unidadLogicaDeActuador(a.tipo);
    const v = this.val(valor);
    if (v.lit) {
      const l = v.lit;
      if (l.unidad === null) this.error(l.fin, `Falta la unidad: ¿${unidad}?`, `«${p.nombre}» se mueve en ${unidad}: «${nombreATexto(p.nombre)} a ${ejemploDeUnidad(unidad, l.valor)}»`, { largo: 0, reemplazo: unidadQueFalta(unidad) });
      if (l.unidad !== unidad) {
        this.error(
          v.pos,
          `«${p.nombre}» ${a.tipo === 'piston' ? 'es un pistón y se mueve en m' : 'es una bisagra con motor y se mueve en grados (°)'}, no en ${textoUnidad(l.unidad)}.`,
          `Escribe el objetivo en ${unidad}: ${nombreATexto(p.nombre)} a ${ejemploDeUnidad(unidad, l.valor)}`,
        );
      }
      const [mn, mx] = a.recorrido;
      if (l.valor < mn || l.valor > mx) this.error(v.pos, `El objetivo ${valorConUnidad(l.valor, unidad)} queda fuera del recorrido de «${p.nombre}» (de ${valorConUnidad(mn, unidad)} a ${valorConUnidad(mx, unidad)}).`);
      return this.crear('mover-actuador', { pieza: p.uid, objetivo: l.valor }, [cuando]);
    }
    if (v.unidad !== unidad) {
      this.error(v.pos, `«${p.nombre}» se mueve en ${unidad} y este valor está en ${textoUnidad(v.unidad ?? '')}.`, `Usa un valor en ${unidad}.`);
    }
    return this.crear('mover-actuador', { pieza: p.uid }, [cuando, v.id as string]);
  }

  /** Una comprada, o la armada en la mesa, por su brida de entrada. */
  private esCaja(uid: Uid, d: DefinicionPieza | undefined): boolean {
    return d?.piezaTransmision?.papel === 'caja' || cajasDeCambios(this.grafo, this.def).some((c) => c.uid === uid);
  }

  private ponerMarcha(cuando: string, uid: Uid | undefined, valor: Val): string {
    const v = this.val(valor);
    if (v.unidad !== '' && v.unidad !== null) this.error(v.pos, `Una marcha es R, N o un número sin unidad, no ${textoUnidad(v.unidad)}.`, 'Por ejemplo: marcha a 4');
    const parametros = { ...(uid ? { pieza: uid } : {}), orden: 'marcha' as const };
    if (!v.lit) return this.crear('mandar-pieza', parametros, [cuando, v.id as string]);
    if (!marchaValida(v.lit.valor)) this.error(v.pos, `Las marchas son R, N y de 1 a ${MAX_MARCHAS}.`, 'Por ejemplo: marcha a 4');
    return this.crear('mandar-pieza', { ...parametros, marcha: v.lit.valor }, [cuando]);
  }

  private mandarPieza(cuando: string, p: { uid: Uid; nombre: string; d: DefinicionPieza | undefined }, ordenEscrita: Exclude<TipoOrden, 'actuador'> | undefined, valor: Val, posPieza: Pos | undefined): string {
    const aceptadas = p.d ? ordenesQueAcepta(p.d) : [];
    if (aceptadas.length === 0) this.error(posPieza, `«${p.nombre}» no recibe órdenes: solo una pieza que se mueve, gira o empuja las recibe.`, 'Un actuador se mueve con «nombre a 30°»; un motor, una rueda o un propulsor, con «nombre a 1».');
    const orden = ordenEscrita ?? (aceptadas[0] as TipoOrden);
    if (!aceptadas.includes(orden)) this.error(posPieza, `«${p.nombre}» no recibe la orden «${orden}»; acepta: ${aceptadas.join(', ')}.`);
    if (orden === 'marcha') return this.ponerMarcha(cuando, p.uid, valor);
    const v = this.val(valor);
    if (v.lit) {
      const l = v.lit;
      if (l.unidad !== null && l.unidad !== '') this.error(v.pos, `La intensidad es un número sin unidad (de ${orden === 'frenar' ? '0' : '−1'} a 1), no ${textoUnidad(l.unidad)}.`);
      const min = orden === 'frenar' ? 0 : -1;
      if (l.valor < min || l.valor > 1) this.error(v.pos, `La intensidad de «${orden}» va de ${orden === 'frenar' ? '0' : '−1'} a 1; ${String(l.valor).replace('.', ',')} se pasa.`);
      return this.crear('mandar-pieza', { pieza: p.uid, orden, intensidad: l.valor }, [cuando]);
    }
    if (v.unidad !== '' && v.unidad !== null) this.error(v.pos, `La intensidad es un número sin unidad y este valor está en ${textoUnidad(v.unidad)}.`);
    return this.crear('mandar-pieza', { pieza: p.uid, orden }, [cuando, v.id as string]);
  }
}

