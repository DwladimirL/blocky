// Nodo `logica-programable` (MAPA.md, D-38): el intérprete de la lógica del jugador.
// Evalúa el grafo de bloques (`LogicaVehiculo`) una vez por paso de física, en orden de dependencia y sin recursión, y convierte sus salidas en órdenes
// para cualquier pieza, mezcladas con las acciones directas del jugador. Solo lee datos: nada de lo que dice la lógica se ejecuta como código.
// No conoce ningún objeto concreto: una salida manda una orden o un actuador a una pieza por su `uid`, sea la que sea.
// El grafo y su lógica nunca se modifican (D-11): el estado de la prueba (modo, teclas alternadas, temporizadores…) vive en esta clase, que es de la sesión de prueba.
import type { Uid } from '../../contratos/comunes';
import type { AccionesEntrada, BotonEntrada } from '../../contratos/entrada';
import { BOTONES_GRUPO } from '../../contratos/entrada';
import type { Telemetria } from '../../contratos/fisica';
import type { BloqueLogica, BuscarDef, EstadoLogica, InternoEstado, LecturaEstado, LogicaVehiculo, MandoEstado, ProblemaLogica, SalidaEstado, UnidadLogica } from '../../contratos/logica';
import { esSalida, leerSensorMarcha, salidasEjecutables, TOLERANCIA_IGUAL, TOPE_BLOQUES_POR_PASO, UNIDAD_DE_SENSOR, unidadLogicaDeActuador } from '../../contratos/logica';
import { normalizarNombre } from '../../contratos/nombres';
import type { OrdenPieza } from '../../contratos/ordenes';
import { MAX_MARCHAS, REVERSA } from '../../contratos/transmision';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { PASO_FISICA_S } from '../../fisica/constantes';
import { TOLERANCIA_GRADOS, TOLERANCIA_M } from '../../fisica/puras';
import { configuracionDeActuador } from '../../stats/mecanismo';
import { conCajaPuesta, problemasDeLogica } from '../lenguaje/marcha';

/** Cuántas veces, como mucho, se vuelve a evaluar un paso para que `llego` no mienta justo cuando la lógica cambia el objetivo de un actuador (ver `avanzar`). */
const PASADAS_MAX = 3;
/** Lugares de estado por bloque (ver `evaluar`): un `llego` usa 1, un temporizador 2, una rampa 4. */
const LUGARES = 4;
const EPS_TIEMPO = 1e-9;

/** Un bloque listo para correr: sus entradas ya traducidas a posiciones de la lista (−1 es una ranura sin conectar o un bloque que no existe). */
interface Compilado {
  b: BloqueLogica;
  ent: number[];
  /** El modo de un `modo-es`, ya sin mayúsculas ni acentos. */
  modoNormal: string;
  /** Un sensor `llego`: la pieza del actuador cuyo «llegó» lee. */
  llegoDe?: Uid;
}

export interface ResultadoLogica {
  /** Las órdenes finales del paso: las directas que ninguna salida activa tapa, más las de las salidas ganadoras (`origen: 'logica'`). */
  ordenes: OrdenPieza[];
  estado: EstadoLogica;
}

/** La lógica de un vehículo corriendo en una prueba. Una por sesión de prueba; la crea el nodo `manejo-vehiculo`. */
export class InterpreteLogica {
  /** Los problemas de `validarLogica` sobre este vehículo: las salidas con un problema (o con un bloque con problema detrás) no corren; las demás sí. */
  readonly problemas: ProblemaLogica[];
  private readonly logica: LogicaVehiculo;
  private readonly bloques: Compilado[];
  private readonly indice = new Map<string, number>();
  /** Posiciones de las salidas que corren, en el orden de `bloques` (su prioridad). */
  private readonly salidas: number[] = [];
  /** Para cada salida que corre, los bloques que necesita en orden de dependencia (ella al final). */
  private readonly planes = new Map<number, number[]>();
  /** Para cada salida que corre, los `id` de los sensores que la alimentan. */
  private readonly sensoresDe = new Map<number, string[]>();
  private readonly piezas = new Map<Uid, PiezaColocada>();
  private readonly invertir = new Map<string, boolean>();

  // — Valores de este paso. Un sí/no es 1 o 0; NaN es «sin dato»: lo que depende de él no se enciende. —
  private val: Float64Array;
  private valorSalida: Float64Array;
  private motivos: (string | undefined)[];
  /** Estado de los bloques con memoria (umbral, temporizador, rampa, cambiar-modo), en `LUGARES` lugares por bloque: `est` es lo que quedó al final del paso anterior y `sig` lo que va saliendo. */
  private est: Float64Array;
  private sig: Float64Array;
  /** Teclas: la alternada y el flanco pendiente de cada bloque `tecla`, y los botones de grupo sostenidos. */
  private alternada: Uint8Array;
  private pendiente: Uint8Array;
  private sostenidos: boolean[] = new Array(BOTONES_GRUPO.length).fill(false);

  // — Estado de la prueba —
  private modoIdx: number;
  private modoSiguientePedido = false;
  private modoPendiente = -1;
  private tiempoS = 0;
  private paso = 0;
  /** El objetivo que se mandó a cada actuador en el paso anterior (lógica o acción directa). */
  private objetivosPrevios = new Map<Uid, number>();
  private ultimo: EstadoLogica;

  constructor(
    logica: LogicaVehiculo,
    private readonly grafo: GrafoVehiculo,
    private readonly def: BuscarDef,
  ) {
    this.logica = logica = conCajaPuesta(logica, grafo, def);
    this.problemas = problemasDeLogica(logica, grafo, def);
    for (const p of grafo.piezas) this.piezas.set(p.uid, p);
    for (const c of grafo.controles) this.invertir.set(`${c.pieza}|${c.accion}`, c.invertir);
    logica.bloques.forEach((b, i) => this.indice.set(b.id, i));
    this.bloques = logica.bloques.map((b) => ({
      b,
      ent: b.entradas.map((e) => this.indice.get(e) ?? -1),
      modoNormal: b.tipo === 'modo-es' ? normalizarNombre(b.parametros.modo) : '',
      llegoDe: b.tipo === 'sensor' && b.parametros.sensor === 'llego' ? b.parametros.pieza : undefined,
    }));
    const n = this.bloques.length;
    this.val = new Float64Array(n);
    this.valorSalida = new Float64Array(n);
    this.motivos = new Array(n).fill(undefined);
    this.est = new Float64Array(n * LUGARES);
    this.sig = new Float64Array(n * LUGARES);
    this.alternada = new Uint8Array(n);
    this.pendiente = new Uint8Array(n);
    for (const s of salidasEjecutables(logica, this.problemas)) {
      const i = this.indice.get(s.id)!;
      this.salidas.push(i);
      this.planes.set(i, this.planDe(i));
    }
    for (const i of this.salidas) {
      this.sensoresDe.set(
        i,
        this.planes.get(i)!.filter((j) => this.bloques[j]!.b.tipo === 'sensor').map((j) => this.bloques[j]!.b.id),
      );
    }
    this.modoIdx = logica.modos.length > 0 ? 0 : -1;
    this.ultimo = this.estadoVacio();
  }

  /** El modo activo, o null si la lógica no tiene modos. */
  get modo(): string | null {
    return this.modoIdx >= 0 ? (this.logica.modos[this.modoIdx] ?? null) : null;
  }

  /** Lo último que publicó el intérprete (el del paso anterior). Solo se lee. */
  get estado(): EstadoLogica {
    return this.ultimo;
  }

  /** Vuelve al principio de la prueba (al reiniciar): primer modo, teclas apagadas, temporizadores y rampas en cero, tiempo en 0. La lógica no cambia. */
  reiniciar(): void {
    this.modoIdx = this.logica.modos.length > 0 ? 0 : -1;
    this.modoSiguientePedido = false;
    this.modoPendiente = -1;
    this.tiempoS = 0;
    this.paso = 0;
    this.est.fill(0);
    this.sig.fill(0);
    this.alternada.fill(0);
    this.pendiente.fill(0);
    this.sostenidos.fill(false);
    this.objetivosPrevios.clear();
    this.ultimo = this.estadoVacio();
  }

  /**
   * Una vez por cuadro de entrada (no por paso de física): los flancos de las teclas pasan una sola vez, como en `MandoActuadores`.
   * Lee los botones `grupo1`…`grupo9` y `modoSiguiente` ya traducidos por `entrada-controles`; nunca una tecla.
   */
  fijarAcciones(acciones: AccionesEntrada): void {
    BOTONES_GRUPO.forEach((boton: BotonEntrada, k) => {
      this.sostenidos[k] = acciones.botones[boton];
    });
    this.bloques.forEach((c, i) => {
      if (c.b.tipo !== 'tecla') return;
      const boton = BOTONES_GRUPO[c.b.parametros.grupo - 1];
      if (boton === undefined || !acciones.pulsados[boton]) return;
      if (c.b.parametros.modo === 'alternada') this.alternada[i] = this.alternada[i] ? 0 : 1;
      else if (c.b.parametros.modo === 'pulsada') this.pendiente[i] = 1;
    });
    if (acciones.pulsados.modoSiguiente && this.logica.modos.length > 0) this.modoSiguientePedido = true;
  }

  /**
   * Un paso de física. `tel` es la telemetría del paso anterior (lo último que midió la física), `directas` las órdenes de las acciones del jugador de este paso
   * y `dt` el paso en s. Devuelve las órdenes finales y el estado para el monitor.
   *
   * Cada bloque se evalúa una vez por paso; con más de `TOPE_BLOQUES_POR_PASO` el paso se corta: **salen las órdenes de las salidas que ya se calcularon completas y ninguna de las demás**
   * (`cortada`). Una salida mantiene la pieza mientras su entrada `cuándo` esté encendida; apagada, la pieza vuelve a la orden directa.
   *
   * Una cosa fina: la telemetría llega con un paso de retraso, así que justo cuando la lógica cambia el objetivo de un actuador, su `llego` todavía dice «sí» (llegó al objetivo de antes).
   * Para que «cuando llegue, sigue con el siguiente» espere de verdad, si en este paso cambia el objetivo de un actuador cuyo `llego` se lee, ese `llego` cuenta como «no» y el paso se evalúa de nuevo
   * (hasta `PASADAS_MAX` veces; el estado de los bloques con memoria solo avanza una vez).
   */
  avanzar(tel: Telemetria, directas: readonly OrdenPieza[] = [], dt: number = PASO_FISICA_S): ResultadoLogica {
    // Un modo pedido con la tecla de modo (o por `cambiar-modo` en el paso anterior) vale desde este paso.
    if (this.modoSiguientePedido) {
      this.modoIdx = (this.modoIdx + 1) % this.logica.modos.length;
      this.modoSiguientePedido = false;
    }
    if (this.modoPendiente >= 0) {
      this.modoIdx = this.modoPendiente;
      this.modoPendiente = -1;
    }
    const sinLlegar = new Set<Uid>();
    const evaluadas: number[] = [];
    const completas = new Set<number>();
    let cortada = false;
    let ganadoras: Ganadora[] = [];
    let activas = new Map<string, number[]>();
    for (let pasada = 0; pasada < PASADAS_MAX; pasada++) {
      this.sig.set(this.est);
      this.modoPendiente = -1;
      if (pasada === 0) {
        const r = this.primeraPasada(tel, dt, sinLlegar, evaluadas, completas);
        cortada = r;
      } else {
        for (const i of evaluadas) this.evaluar(i, tel, dt, sinLlegar);
      }
      ({ ganadoras, activas } = this.ganadoras(completas));
      const cambiados = this.actuadoresCambiados(ganadoras, directas, sinLlegar);
      if (cambiados.length === 0) break;
      const lee = evaluadas.some((i) => {
        const a = this.bloques[i]!.llegoDe;
        return a !== undefined && cambiados.includes(a);
      });
      for (const u of cambiados) sinLlegar.add(u);
      if (!lee) break;
    }
    // Lo que quedó de este paso pasa a ser el estado.
    [this.est, this.sig] = [this.sig, this.est];
    for (const i of evaluadas) if (this.bloques[i]!.b.tipo === 'tecla') this.pendiente[i] = 0;
    this.tiempoS += dt;

    const ordenesLogica = ganadoras.map((g) => this.ordenDe(g, tel));
    const { ordenes, mandos } = this.mezclar(directas, ganadoras, activas, ordenesLogica);
    for (const o of ordenes) if (o.tipo === 'actuador' && o.objetivo !== undefined) this.objetivosPrevios.set(o.pieza, o.objetivo);
    this.ultimo = this.construirEstado(completas, evaluadas, cortada, mandos);
    this.paso++;
    return { ordenes, estado: this.ultimo };
  }

  // — Evaluación —

  /** La primera pasada: recorre las salidas en orden de prioridad, evalúa lo que cada una necesita y se corta al llegar al tope. Devuelve si se cortó. */
  private primeraPasada(tel: Telemetria, dt: number, sinLlegar: ReadonlySet<Uid>, evaluadas: number[], completas: Set<number>): boolean {
    const visto = new Uint8Array(this.bloques.length);
    for (const s of this.salidas) {
      let entera = true;
      for (const i of this.planes.get(s)!) {
        if (visto[i]) continue;
        if (evaluadas.length >= TOPE_BLOQUES_POR_PASO) {
          entera = false;
          break;
        }
        visto[i] = 1;
        evaluadas.push(i);
        this.evaluar(i, tel, dt, sinLlegar);
      }
      if (!entera) return true;
      completas.add(s);
    }
    return false;
  }

  /** Los bloques que necesita la salida `s`, en orden de dependencia (cada bloque después de sus entradas), sin recursión y sin colgarse con un ciclo. */
  private planDe(s: number): number[] {
    const orden: number[] = [];
    const estado = new Uint8Array(this.bloques.length); // 1: en la pila, 2: hecho
    const pila: { i: number; k: number }[] = [{ i: s, k: 0 }];
    estado[s] = 1;
    while (pila.length > 0) {
      const tope = pila[pila.length - 1]!;
      const ent = this.bloques[tope.i]!.ent;
      if (tope.k < ent.length) {
        const j = ent[tope.k++]!;
        if (j >= 0 && estado[j] === 0) {
          estado[j] = 1;
          pila.push({ i: j, k: 0 });
        }
      } else {
        estado[tope.i] = 2;
        orden.push(tope.i);
        pila.pop();
      }
    }
    return orden;
  }

  private evaluar(i: number, tel: Telemetria, dt: number, sinLlegar: ReadonlySet<Uid>): void {
    const { b, ent } = this.bloques[i]!;
    const v = this.val;
    const x = (k: number): number => (k < ent.length && ent[k]! >= 0 ? v[ent[k]!]! : NaN);
    const o = i * LUGARES;
    this.motivos[i] = undefined;
    switch (b.tipo) {
      case 'tecla': {
        const p = b.parametros;
        v[i] = p.modo === 'alternada' ? this.alternada[i]! : p.modo === 'pulsada' ? this.pendiente[i]! : this.sostenidos[p.grupo - 1] ? 1 : 0;
        break;
      }
      case 'modo-es':
        v[i] = this.modoIdx >= 0 && normalizarNombre(this.logica.modos[this.modoIdx]!) === this.bloques[i]!.modoNormal ? 1 : 0;
        break;
      case 'sensor':
        v[i] = this.leerSensor(i, b.parametros.sensor, b.parametros.pieza, tel, sinLlegar);
        break;
      case 'numero':
        v[i] = b.parametros.valor;
        break;
      case 'comparar': {
        const a = x(0);
        const c = x(1);
        if (Number.isNaN(a) || Number.isNaN(c)) {
          v[i] = NaN;
          break;
        }
        const op = b.parametros.operador;
        v[i] = (op === '<' ? a < c : op === '>' ? a > c : op === '<=' ? a <= c : op === '>=' ? a >= c : Math.abs(a - c) <= (b.parametros.tolerancia ?? TOLERANCIA_IGUAL)) ? 1 : 0;
        break;
      }
      case 'umbral': {
        const a = x(0);
        let encendido = this.est[o]! === 1;
        if (!Number.isNaN(a)) {
          const { enciende, apaga } = b.parametros;
          if (enciende >= apaga) {
            if (a > enciende) encendido = true;
            else if (a < apaga) encendido = false;
          } else if (a < enciende) encendido = true;
          else if (a > apaga) encendido = false;
        }
        this.sig[o] = encendido ? 1 : 0;
        v[i] = Number.isNaN(a) ? NaN : encendido ? 1 : 0;
        break;
      }
      case 'y':
      case 'o': {
        // Con `y`, un «no» decide aunque otra entrada no tenga dato; con `o`, un «sí».
        const manda = b.tipo === 'y' ? 0 : 1;
        let sinDato = false;
        let decidido = false;
        for (let k = 0; k < ent.length; k++) {
          if (ent[k]! < 0) continue;
          const a = v[ent[k]!]!;
          if (Number.isNaN(a)) sinDato = true;
          else if (a === manda) decidido = true;
        }
        v[i] = decidido ? manda : sinDato ? NaN : 1 - manda;
        break;
      }
      case 'no': {
        const a = x(0);
        v[i] = Number.isNaN(a) ? NaN : 1 - a;
        break;
      }
      case 'temporizador': {
        const a = x(0);
        let salida = this.est[o]!;
        let espera = this.est[o + 1]!;
        if (!Number.isNaN(a)) {
          if (a === salida) espera = 0;
          else {
            espera += dt;
            if (espera >= (a === 1 ? b.parametros.retardoEncendidoS : b.parametros.retardoApagadoS) - EPS_TIEMPO) {
              salida = a;
              espera = 0;
            }
          }
        }
        this.sig[o] = salida;
        this.sig[o + 1] = espera;
        v[i] = Number.isNaN(a) ? NaN : salida;
        break;
      }
      case 'rampa': {
        const a = x(0);
        let actual = this.est[o]!;
        let objetivo = this.est[o + 1]!;
        let vel = this.est[o + 2]!;
        let iniciada = this.est[o + 3]! === 1;
        if (Number.isNaN(a)) {
          v[i] = iniciada ? actual : NaN;
          break;
        }
        if (!iniciada) {
          actual = objetivo = a;
          vel = 0;
          iniciada = true;
        } else if (a !== objetivo) {
          objetivo = a;
          vel = b.parametros.duracionS <= 0 ? Infinity : Math.abs(objetivo - actual) / b.parametros.duracionS;
        }
        const falta = objetivo - actual;
        const avance = vel * dt;
        actual = Math.abs(falta) <= avance ? objetivo : actual + Math.sign(falta) * avance;
        this.sig[o] = actual;
        this.sig[o + 1] = objetivo;
        this.sig[o + 2] = vel;
        this.sig[o + 3] = 1;
        v[i] = actual;
        break;
      }
      case 'elegir': {
        const cuando = x(0);
        v[i] = Number.isNaN(cuando) ? NaN : cuando === 1 ? x(1) : x(2);
        break;
      }
      case 'mover-actuador':
      case 'mandar-pieza': {
        const cuando = x(0);
        const dinamico = ent.length >= 2 && ent[1]! >= 0;
        if (b.tipo === 'mandar-pieza' && b.parametros.orden === 'marcha') {
          const { marcha } = b.parametros;
          const cual = dinamico ? Math.max(REVERSA, Math.min(MAX_MARCHAS, Math.round(x(1)))) : typeof marcha === 'number' ? marcha : NaN;
          this.valorSalida[i] = cual;
          v[i] = cuando === 1 && (typeof marcha === 'string' || !Number.isNaN(cual)) ? 1 : 0;
          this.sig[o] = v[i]!;
          break;
        }
        const fijo = b.tipo === 'mover-actuador' ? b.parametros.objetivo : b.parametros.intensidad;
        let valor = dinamico ? x(1) : (fijo ?? NaN);
        if (b.tipo === 'mandar-pieza' && !Number.isNaN(valor)) valor = Math.max(b.parametros.orden === 'frenar' ? 0 : -1, Math.min(1, valor));
        this.valorSalida[i] = valor;
        // Manda solo con `cuándo` encendida y con un valor que dar.
        v[i] = cuando === 1 && !Number.isNaN(valor) ? 1 : 0;
        break;
      }
      case 'cambiar-modo': {
        const encendida = x(0) === 1;
        const antes = this.est[o]! === 1;
        this.sig[o] = encendida ? 1 : 0;
        v[i] = encendida ? 1 : 0;
        if (encendida && !antes && this.logica.modos.length > 0) {
          const a = b.parametros.a;
          const destino = a === undefined ? (this.modoIdx + 1) % this.logica.modos.length : this.logica.modos.findIndex((m) => normalizarNombre(m) === normalizarNombre(a));
          if (destino >= 0) this.modoPendiente = destino;
        }
        break;
      }
    }
  }

  /** El valor de un sensor; NaN (y su motivo) si no hay dato. Nunca se lee un sensor sin dato como 0. */
  private leerSensor(i: number, sensor: string, pieza: Uid | undefined, tel: Telemetria, sinLlegar: ReadonlySet<Uid>): number {
    switch (sensor) {
      case 'velocidad':
        return tel.velocidadKmh;
      case 'altitud':
        return tel.altitudM;
      case 'inclinacion':
        return tel.inclinacionGrados;
      case 'aceleracion':
        return tel.aceleracionG;
      case 'tiempo':
        return this.tiempoS;
      case 'rpm':
        if (tel.rpmMotor === undefined) {
          this.motivos[i] = 'el vehículo no tiene motor';
          return NaN;
        }
        return tel.rpmMotor;
      case 'marcha': {
        const l = leerSensorMarcha({ transmisiones: tel.transmisiones?.filter((t) => t.marchas > 0) });
        if (l.valor === null) {
          this.motivos[i] = l.motivo;
          return NaN;
        }
        return l.valor;
      }
      case 'energia':
        if (tel.energiaFraccion === undefined) {
          this.motivos[i] = 'el vehículo no tiene batería ni tanque';
          return NaN;
        }
        return tel.energiaFraccion * 100;
      default: {
        const estado = tel.actuadores?.find((a) => a.uid === pieza);
        if (!estado) {
          this.motivos[i] = 'el actuador no está en la física';
          return NaN;
        }
        if (sensor === 'posicion') return estado.posicion;
        // `llego` con histéresis, como un umbral: la física dice «llegó» a menos de su tolerancia del objetivo y el sensor sigue diciéndolo hasta que se aleja el doble. Así un servo que vibra
        // un poco alrededor de su objetivo no hace parpadear a la regla que espera ese «llegó» (un actuador pesado en el extremo de un brazo lo hace).
        const o = i * LUGARES;
        let llego = false;
        if (!(pieza !== undefined && sinLlegar.has(pieza))) {
          const tolerancia = estado.unidad === 'grados' ? TOLERANCIA_GRADOS : TOLERANCIA_M;
          llego = estado.llego || (this.est[o] === 1 && Math.abs(estado.posicion - estado.objetivo) <= 2 * tolerancia);
        }
        this.sig[o] = llego ? 1 : 0;
        return llego ? 1 : 0;
      }
    }
  }

  // — Quién manda —

  /**
   * De las salidas completas y encendidas, la que manda en cada (pieza, orden): la última de la lista (D-38). `activas` guarda todas las encendidas de cada una, en orden,
   * para decir a quién le ganó.
   */
  private ganadoras(completas: ReadonlySet<number>): { ganadoras: Ganadora[]; activas: Map<string, number[]> } {
    const activas = new Map<string, number[]>();
    for (const s of this.salidas) {
      if (!completas.has(s) || this.val[s] !== 1) continue;
      const b = this.bloques[s]!.b;
      if (b.tipo !== 'mover-actuador' && b.tipo !== 'mandar-pieza') continue;
      if (b.parametros.pieza === undefined) continue;
      const clave = `${b.parametros.pieza}|${b.tipo === 'mover-actuador' ? 'actuador' : b.parametros.orden}`;
      const lista = activas.get(clave);
      if (lista) lista.push(s);
      else activas.set(clave, [s]);
    }
    const ganadoras: Ganadora[] = [];
    for (const [clave, lista] of activas) ganadoras.push({ clave, salida: lista[lista.length - 1]! });
    return { ganadoras, activas };
  }

  /** Los actuadores cuyo objetivo en este paso no es el que se les mandó en el paso anterior (y a los que aún no se les dio por «no llegó»). */
  private actuadoresCambiados(ganadoras: readonly Ganadora[], directas: readonly OrdenPieza[], ya: ReadonlySet<Uid>): Uid[] {
    const cambiados: Uid[] = [];
    const ahora = new Map<Uid, number>();
    for (const o of directas) if (o.tipo === 'actuador' && o.objetivo !== undefined) ahora.set(o.pieza, o.objetivo);
    for (const g of ganadoras) {
      const b = this.bloques[g.salida]!.b;
      if (b.tipo === 'mover-actuador' && b.parametros.pieza !== undefined) ahora.set(b.parametros.pieza, this.valorSalida[g.salida]!);
    }
    for (const [uid, objetivo] of ahora) {
      const antes = this.objetivosPrevios.get(uid);
      if (antes !== undefined && Math.abs(antes - objetivo) > 1e-9 && !ya.has(uid)) cambiados.push(uid);
    }
    return cambiados;
  }

  private ordenDe(g: Ganadora, tel: Telemetria): OrdenPieza {
    const b = this.bloques[g.salida]!.b;
    const valor = this.valorSalida[g.salida]!;
    if (b.tipo === 'mover-actuador') {
      const uid = b.parametros.pieza!;
      const a = this.def(this.piezas.get(uid)?.tipo ?? '')?.actuador;
      let demandaW = 0;
      if (a) {
        const [min, max] = a.recorrido;
        const alcanzable = Math.max(min, Math.min(max, valor));
        const actual = tel.actuadores?.find((e) => e.uid === uid)?.posicion;
        const tolerancia = a.tipo === 'bisagra-motor' ? TOLERANCIA_GRADOS : TOLERANCIA_M;
        demandaW = actual === undefined || Math.abs(alcanzable - actual) > tolerancia ? a.consumoW : 0;
      }
      return { pieza: uid, tipo: 'actuador', intensidad: 1, demandaW, objetivo: valor, origen: 'logica' };
    }
    if (b.tipo !== 'mandar-pieza') throw new Error('una salida ganadora solo puede ser mover-actuador o mandar-pieza');
    const uid = b.parametros.pieza!;
    if (b.parametros.orden === 'marcha') {
      // F19 (D-179): subir y bajar cuentan una vez, al encenderse; mientras sigue encendida la orden sale sin marcha y no pide nada. `sig` guarda lo del paso anterior: ya se cambió con `est`.
      const recien = this.sig[g.salida * LUGARES] !== 1;
      const marcha = typeof b.parametros.marcha === 'string' ? (recien ? b.parametros.marcha : undefined) : valor;
      return { pieza: uid, tipo: 'marcha', intensidad: 0, demandaW: 0, origen: 'logica', ...(marcha === undefined ? {} : { marcha }) };
    }
    const consumo = this.def(this.piezas.get(uid)?.tipo ?? '')?.energia.consumoW ?? 0;
    const orden = b.parametros.orden;
    // Una pieza montada invertida para esta acción (`AsignacionControl.invertir`) también lo está para la lógica: «acelerar» siempre es hacia adelante.
    const signo = orden !== 'frenar' && this.invertir.get(`${uid}|${orden}`) ? -1 : 1;
    const intensidad = signo * valor;
    return { pieza: uid, tipo: orden, intensidad, demandaW: orden === 'acelerar' || orden === 'empujar' ? consumo * Math.abs(intensidad) : 0, origen: 'logica' };
  }

  /** Las órdenes directas que ninguna salida activa tapa, más las de las salidas ganadoras; y quién ganó a quién. */
  private mezclar(directas: readonly OrdenPieza[], ganadoras: readonly Ganadora[], activas: ReadonlyMap<string, number[]>, deLogica: OrdenPieza[]): { ordenes: OrdenPieza[]; mandos: MandoEstado[] } {
    const tapadas = new Set(ganadoras.map((g) => g.clave));
    const ordenes = directas.filter((o) => !tapadas.has(`${o.pieza}|${o.tipo}`));
    ordenes.push(...deLogica);
    const mandos: MandoEstado[] = [];
    ganadoras.forEach((g, k) => {
      const pieza = deLogica[k]!.pieza;
      const ganador = this.bloques[g.salida]!.b.id;
      for (const s of activas.get(g.clave)!) if (s !== g.salida) mandos.push({ pieza, gana: ganador, pierde: this.bloques[s]!.b.id });
      const directa = directas.find((o) => `${o.pieza}|${o.tipo}` === g.clave);
      if (directa && this.jugadorEstabaMandando(directa, deLogica[k]!)) mandos.push({ pieza, gana: ganador, pierde: 'directa' });
    });
    return { ordenes, mandos };
  }

  /** ¿La acción directa pedía algo distinto de lo que manda la regla? Un eje en reposo o un actuador en su reposo no cuentan como «perder». */
  private jugadorEstabaMandando(directa: OrdenPieza, logica: OrdenPieza): boolean {
    if (directa.tipo === 'actuador') {
      const p = this.piezas.get(directa.pieza);
      const a = p && this.def(p.tipo)?.actuador;
      const reposo = p && a ? configuracionDeActuador(p, a).reposo : 0;
      return directa.objetivo !== undefined && Math.abs(directa.objetivo - reposo) > 1e-9 && Math.abs(directa.objetivo - (logica.objetivo ?? 0)) > 1e-9;
    }
    return Math.abs(directa.intensidad) > 1e-9 && Math.abs(directa.intensidad - logica.intensidad) > 1e-9;
  }

  // — Lo que se publica —

  private construirEstado(completas: ReadonlySet<number>, evaluadas: readonly number[], cortada: boolean, mandos: MandoEstado[]): EstadoLogica {
    const salidas: SalidaEstado[] = this.salidas.map((s) => {
      const b = this.bloques[s]!.b;
      const activa = completas.has(s) && this.val[s] === 1;
      const e: SalidaEstado = { bloque: b.id, activa, decididaPor: this.sensoresDe.get(s) ?? [] };
      if (b.tipo === 'mover-actuador' || b.tipo === 'mandar-pieza') {
        if (b.parametros.pieza !== undefined) e.pieza = b.parametros.pieza;
        const valor = this.valorSalida[s]!;
        if (!Number.isNaN(valor)) e.valor = valor;
      }
      return e;
    });
    const lecturas: LecturaEstado[] = [];
    for (const i of evaluadas) {
      const b = this.bloques[i]!.b;
      if (b.tipo !== 'sensor') continue;
      const dato = this.val[i]!;
      const l: LecturaEstado = { bloque: b.id, valor: Number.isNaN(dato) ? null : dato, unidad: this.unidadDe(b) };
      const motivo = this.motivos[i];
      if (motivo !== undefined) l.motivo = motivo;
      lecturas.push(l);
    }
    const internos: InternoEstado[] = [];
    for (const i of evaluadas) {
      const b = this.bloques[i]!.b;
      if (b.tipo !== 'umbral' && b.tipo !== 'temporizador' && b.tipo !== 'rampa') continue;
      // `est` ya es lo que quedó de este paso (se intercambió con `sig` en `avanzar`).
      const o = i * LUGARES;
      const dato = this.val[i]!;
      const n: InternoEstado = { bloque: b.id, tipo: b.tipo, valor: Number.isNaN(dato) ? null : dato, unidad: b.tipo === 'rampa' ? this.unidadSenal(i) : '' };
      if (b.tipo === 'temporizador' && n.valor !== null && this.est[o + 1]! > 0) {
        const retardo = this.est[o]! === 1 ? b.parametros.retardoApagadoS : b.parametros.retardoEncendidoS;
        n.faltaS = Math.max(0, retardo - this.est[o + 1]!);
      }
      if (b.tipo === 'rampa' && this.est[o + 3]! === 1) n.haciaValor = this.est[o + 1]!;
      internos.push(n);
    }
    return { paso: this.paso, modo: this.modo, salidas, lecturas, cortada, bloquesEvaluados: evaluadas.length, mandos, internos };
  }

  /** La unidad del número que sale del bloque `i` (sensor, número, rampa o elegir), siguiendo sus entradas; `''` si no se sabe. */
  private unidadSenal(i: number, hondo = 0): UnidadLogica {
    const c = this.bloques[i];
    if (!c || hondo > 64) return '';
    const b = c.b;
    if (b.tipo === 'sensor') return this.unidadDe(b);
    if (b.tipo === 'numero') return b.parametros.unidad;
    const j = b.tipo === 'rampa' ? c.ent[0] : b.tipo === 'elegir' ? (c.ent[1]! >= 0 ? c.ent[1] : c.ent[2]) : -1;
    return j !== undefined && j >= 0 ? this.unidadSenal(j, hondo + 1) : '';
  }

  private unidadDe(b: Extract<BloqueLogica, { tipo: 'sensor' }>): UnidadLogica {
    const { sensor, pieza } = b.parametros;
    if (sensor === 'llego') return '';
    if (sensor === 'posicion') {
      const a = pieza ? this.def(this.piezas.get(pieza)?.tipo ?? '')?.actuador : undefined;
      return a ? unidadLogicaDeActuador(a.tipo) : '';
    }
    return UNIDAD_DE_SENSOR[sensor];
  }

  private estadoVacio(): EstadoLogica {
    return { paso: 0, modo: this.modo, salidas: [], lecturas: [], cortada: false, bloquesEvaluados: 0, mandos: [], internos: [] };
  }

  /** Las salidas de la lógica que no corren (con su problema): para el monitor. */
  get salidasSinCorrer(): string[] {
    const corren = new Set(this.salidas.map((i) => this.bloques[i]!.b.id));
    return this.logica.bloques.filter((b) => esSalida(b) && !corren.has(b.id)).map((b) => b.id);
  }
}

interface Ganadora {
  /** `pieza|orden` (`actuador` para `mover-actuador`). */
  clave: string;
  /** La posición de la salida que manda. */
  salida: number;
}
