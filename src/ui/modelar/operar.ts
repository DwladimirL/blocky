// Nodo `operaciones-cad` (D-198, F23 · BL-T23-OPERAR, `GirarRepetirVaciar.md`): Girar, Repetir y Vaciar en Modelar. Lleva la operación abierta (no va al plano hasta
// aplicarla), la vista previa y los gestos de sus asas; el cálculo es de `src/editor/malla/{girar,repetir,vaciar}.ts` y `src/editor/repetir-piezas.ts`, y lo que se ve,
// de `operar-panel.ts` y `operar-escena.ts`. Lo crea `ModelarF11`. Solo una abierta a la vez; Listo, otra pestaña u otra pieza la aplican en un solo paso de Deshacer, y
// Esc la cancela.
import type { PiezaColocada, GrafoVehiculo } from '../../contratos/vehiculo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { MallaPieza } from '../../contratos/malla';
import type { OperacionPaso } from '../../contratos/pasos';
import type { PuntoCara } from '../../contratos/rasgos';
import { esMoldeable, type AccionSeleccion } from '../../contratos/seleccion';
import { aMalla } from '../../catalogo/malla/nucleo/convertir';
import { contornosDeRasgo, puntoDeCara } from '../../catalogo/malla/rasgos';
import { copiasDe, enCopia } from '../../catalogo/malla/operaciones/repetir';
import { centroDeContorno, caraDePlano, contornoEnPlano } from '../../editor/dibujo/cara';
import type { DibujoVivo } from '../../editor/dibujo/controlador';
import { caraBajoRayo, enVehiculoM, rayoEnPieza, uvDeRayo, type PosePieza, type Rayo } from '../../editor/dibujo/marco';
import {
  MAX_PUNTOS_CON_ASA,
  PASO_VUELTA_GRADOS,
  acotarVuelta,
  empezarGirar,
  enElEje,
  grafoConGiradaNueva,
  moverPuntoPerfil,
  nombrePasoGirar,
  pasoDeGirar,
  piezaGirada,
  sirveDeEje,
  type EjeDeGiro,
  type EstadoGirar,
  type QuedaGirar,
} from '../../editor/malla/girar';
import {
  cabenRasgos,
  cambiarRepetir,
  contornosRepetidos,
  empezarRepetirRasgo,
  nombrePasoRepetir,
  pasoDeRepetir,
  patronDe,
  piezaConRasgoRepetido,
  saltar,
  todasLasCopias,
  type Caben,
  type CambioRepetir,
  type DatosRasgo,
  type EstadoRepetir,
} from '../../editor/malla/repetir';
import { LADOS_PIEZA, carasPorLado, empezarVaciar, nombrePasoVaciar, pasoDeVaciar, piezaVaciada, ponerPared, tocarCara, type EstadoVaciar } from '../../editor/malla/vaciar';
import { avisoRepetirPiezas, cabenPiezas, centroDePiezasMm, copiasQueChocan, empezarRepetirPiezas, repetirPiezas } from '../../editor/repetir-piezas';
import type { ResultadoAccion } from '../../editor/seleccion';
import { nombrePieza } from '../../contratos/nombres';
import { masaKg } from '../../vehiculo/geometria';
import { ladosEnM, rellenoEnM } from '../../render/dibujo-cara';
import type { AnfitrionModelarF11 } from './controlador';
import { AVISO_UNA_VEZ_MALLA } from './operaciones';
import { conPasoDeGiradaNueva, conPasoDeGirar, conPasoDeRepetir, conPasoDeVaciar, juntaria } from './pasos-de-op';
import { PASO_CAMPO, type CampoOperar, type EstadoPanelOperar } from './operar-panel';
import { VistaOperar, trasPintar, type AccionPanel, type AsaOperar, type CopiaOperar, type EjeOperar, type EscenaOperar, type LineaOperar } from './operar-escena';

/** Lo que cabe en un cuadro para la vista previa: si la última costó más, la siguiente espera a soltar y dice «Calculando…» (ms). */
export const TOPE_PREVIA_MS = 8;
/** La vuelta a cada lado del eje de un asa que se ve de canto, en grados por px. */
const GRADOS_POR_PX = 0.5;
const POSE_CERO: PosePieza = { posicion: [0, 0, 0], rotacion: [0, 0, 0] };
const VACIO = 0.5;
/** Por qué no se aplica todavía: la pregunta de juntar los pasos está abierta. */
const MOTIVO_JUNTAR = 'Primero di si se juntan los pasos de la pieza.';

export interface AnfitrionOperar extends AnfitrionModelarF11 {
  /** Pone la pieza ya operada (y su gemela), con su choque, en un paso de Deshacer. */
  ponerOperada(p: PiezaColocada, nombre: string, pasoAMalla: boolean): void;
  /** Las pestañas de Modelar de una pieza. */
  pestanasDe(p: PiezaColocada): EstadoPanelOperar['pestanas'];
  /** ¿Ya se avisó de que esa pieza pasó a malla? */
  mallaAvisada(uid: Uid): boolean;
  /** ¿Se pueden juntar los pasos de esa pieza? false si primero hay que preguntarlo: la pregunta sale sola y `seguir` se llama si la persona dice que sí. */
  puedeJuntar(uid: Uid, seguir: () => void): boolean;
}

type OpGirar = { clase: 'girar'; uid: Uid; e: EstadoGirar; ejes: EjeDeGiro[]; quedas: QuedaGirar[]; bajoMm: number };
type OpRepetirRasgo = { clase: 'repetir'; uid: Uid; e: EstadoRepetir; id: string; datos: DatosRasgo };
type OpRepetirPiezas = { clase: 'repetir'; uid: Uid; e: EstadoRepetir; uids: Uid[]; piezas: PiezaColocada[]; centroMm: Vec3; chocan: Map<number, Uid> };
type OpVaciar = { clase: 'vaciar'; uid: Uid; e: EstadoVaciar; maciza: PiezaColocada; yaHueca: boolean };
type Op = OpGirar | OpRepetirRasgo | OpRepetirPiezas | OpVaciar;
const dePiezas = (o: Op): o is OpRepetirPiezas => o.clase === 'repetir' && 'uids' in o;

/** Lo último que se aplicó, con los parámetros como los pide `src/contratos/pasos.ts`: los guarda la lista de pasos (BL-T23-PASOS). */
export interface OperacionAplicada {
  uid: Uid;
  /** La pieza del dibujo, cuando lo girado quedó en una nueva. */
  desde?: Uid;
  paso: OperacionPaso;
  nombre: string;
  /** El dibujo que se giró o se repitió. */
  dibujo?: string;
}

interface Gesto {
  asa: string;
  antes: Op;
  motivo: { id: string; texto: string } | null;
  x: number;
  y: number;
  /** El ángulo o la distancia donde se tomó, y lo que iba corrido desde ahí. */
  de: number | null;
  corrido: number;
  base: number;
}

const suma = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ahora = () => (typeof performance === 'undefined' ? 0 : performance.now());

/** Por dónde va un punto del perfil al dar `grados` de vuelta (mm, marco de la pieza): el mismo giro que `girarPerfil`. Pura. */
export function puntoGirado(e: Pick<EstadoGirar, 'plano' | 'eje' | 'perfilMm'>, uv: PuntoCara, grados: number): Vec3 {
  const m = marcoDeGiro(e);
  const { radioMm, alturaMm } = enElEje(e.eje, uv);
  const g = (grados * Math.PI) / 180;
  const r = radioMm * m.lado;
  return suma(suma(suma(m.o, m.a, alturaMm), m.e1, r * Math.cos(g)), m.e2, r * Math.sin(g));
}

function marcoDeGiro(e: Pick<EstadoGirar, 'plano' | 'eje' | 'perfilMm'>) {
  const { a: p, b: q } = e.eje;
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const [du, dv] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  const lado = e.perfilMm.some((x) => enElEje(e.eje, x).radioMm < -VACIO) ? -1 : 1;
  const v = cruz(e.plano.normal, e.plano.ejeU);
  const enPieza = (x: number, y: number) => suma([e.plano.ejeU[0] * x, e.plano.ejeU[1] * x, e.plano.ejeU[2] * x], v, y);
  const a = enPieza(du, dv);
  const e1 = enPieza(dv * lado, -du * lado);
  return { o: puntoDeCara(e.plano, p, 0), a, e1, e2: cruz(a, e1), lado };
}

/** A qué distancia de `o`, a lo largo de `d` (unitaria), pasa más cerca el rayo. null si va paralelo. Pura. */
export function avanceEnRecta(r: Rayo, o: Vec3, d: Vec3): number | null {
  const b = punto(d, r.dir);
  const den = punto(r.dir, r.dir) - b * b;
  if (den < 0.02 * punto(r.dir, r.dir)) return null;
  const w: Vec3 = suma(o, r.origen, -1);
  return (b * punto(r.dir, w) - punto(r.dir, r.dir) * punto(d, w)) / den;
}

/** El punto más lejos del eje, y a la mitad de la altura si hay varios: de ahí sale el asa ⟲. Pura. */
function puntaDelPerfil(e: EstadoGirar): PuntoCara {
  const rs = e.perfilMm.map((p) => Math.abs(enElEje(e.eje, p).radioMm));
  const max = Math.max(...rs);
  const lejos = e.perfilMm.filter((_, i) => rs[i]! > max - 1);
  return [(lejos[0]![0] + lejos.at(-1)![0]) / 2, (lejos[0]![1] + lejos.at(-1)![1]) / 2];
}

/** El punto del eje a la misma altura que ese del perfil. Pura. */
function enSuEje(e: EstadoGirar, p: PuntoCara): PuntoCara {
  const { a, b } = e.eje;
  const t = enElEje(e.eje, p).alturaMm / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** El borde de la cara abierta de donde sale el asa de la pared, y hacia dónde entra. Pura. */
export function bordeDePared(e: EstadoVaciar, haciaMm?: Vec3): { bordeMm: Vec3; adentro: Vec3 } | null {
  const c = e.caras[e.abiertas[0] ?? -1];
  const v = c?.contornoMm[0];
  if (!c || !v?.length) return null;
  const largos = v.map((a, i) => Math.hypot(v[(i + 1) % v.length]![0] - a[0], v[(i + 1) % v.length]![1] - a[1]));
  const max = Math.max(...largos);
  let mejor: { bordeMm: Vec3; adentro: Vec3; k: number } | null = null;
  v.forEach((a, i) => {
    if (largos[i]! < max * 0.6) return;
    const b = v[(i + 1) % v.length]!;
    const bordeMm = puntoDeCara(c.plano, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0);
    // El contorno de afuera va antihorario: lo de adentro queda a su izquierda.
    const n: PuntoCara = [-(b[1] - a[1]) / largos[i]!, (b[0] - a[0]) / largos[i]!];
    const adentro = suma(puntoDeCara(c.plano, n, 0), puntoDeCara(c.plano, [0, 0], 0), -1);
    const k = haciaMm ? -Math.hypot(...suma(haciaMm, bordeMm, -1)) : largos[i]!;
    if (!mejor || k > mejor.k + 1e-6) mejor = { bordeMm, adentro, k };
  });
  return mejor;
}

/** La misma pieza a los ojos de la operación: su forma y su sitio, sin contar el choque, que entra después. */
function firma(p: PiezaColocada | undefined): string {
  if (!p) return '';
  const { malla, ...resto } = p;
  if (!malla) return JSON.stringify(resto);
  let h = 0;
  for (const v of malla.vertices) h = (Math.imul(h, 31) + v.id * 7 + v.p[0] * 3 + v.p[1] * 5 + v.p[2] * 11) | 0;
  return `${JSON.stringify(resto)}|${malla.vertices.length}|${malla.caras.length}|${h}`;
}

export class Operar {
  private op: Op | null = null;
  private motivo: { id: string; texto: string } | null = null;
  private previa: { pieza: PiezaColocada; pasoAMalla: boolean } | null = null;
  private pesos: { antes: number | null; despues: number | null } = { antes: null, despues: null };
  private calculando = false;
  /** Falta recalcular: se espera a soltar. */
  private pendiente = false;
  private costoMs = Infinity;
  private costoCabenMs = 0;
  private turno = 0;
  private gesto: Gesto | null = null;
  private firmas = '';
  private grafoVisto: unknown = null;
  private revisando = false;
  private origen: 'dibujar' | 'forma' | 'barra' = 'barra';
  private vista: VistaOperar | null = null;
  private toque: { x: number; y: number; t: number; eje: string | null } | null = null;
  /** Las piezas que se vaciaron en esta sesión: con la misma forma, Vaciar las vuelve a abrir desde la maciza. */
  private readonly huecas = new Map<Uid, { firma: string; maciza: PiezaColocada; e: EstadoVaciar }>();
  ultima: OperacionAplicada | null = null;
  /** Se llama al aplicar, con los parámetros del paso (para la lista de pasos). */
  alAplicar: ((o: OperacionAplicada) => void) | null = null;

  constructor(private readonly h: AnfitrionOperar) {}

  get abierta(): boolean {
    return this.op !== null;
  }
  get clase(): Op['clase'] | null {
    return this.op?.clase ?? null;
  }
  /** ¿La hoja de Modelar es suya? (al repetir piezas enteras, no hay hoja de Modelar). */
  get enModelar(): boolean {
    return !!this.op && !dePiezas(this.op);
  }

  private get grafo(): GrafoVehiculo {
    return this.h.modelo.vista as GrafoVehiculo;
  }
  private pieza(uid: Uid): PiezaColocada | undefined {
    return this.grafo.piezas.find((p) => p.uid === uid);
  }
  private elegida(): PiezaColocada | undefined {
    const s = this.h.sel.seleccion;
    return 'pieza' in s ? this.pieza(s.pieza) : undefined;
  }

  // — Abrir —

  /** «Repetir» en «Más», con una pieza o varias. */
  accionesBarra(): AccionSeleccion[] {
    const s = this.h.sel.seleccion.tipo;
    if (s !== 'pieza' && s !== 'varias' && s !== 'grupo') return [];
    return [{ id: 'repetir', etiqueta: 'Repetir', herramienta: null, disponible: true, lugar: 'mas' } as unknown as AccionSeleccion];
  }

  abrirGirar(d: DibujoVivo, destino: 'esta' | 'nueva'): ResultadoAccion {
    const p = this.elegida();
    if (!p) return this.h.avisarNo('Elige una pieza para girar su dibujo.');
    const def = this.h.def(p.tipo);
    const m = aMalla(p, def);
    const suya = m.ok ? caraDePlano(m.malla, d.plano, d.centroMm) : null;
    const r = empezarGirar(p, d, suya ? contornoEnPlano(suya, d.plano) : [], destino);
    if (!r.ok) return this.h.avisarNo(r.motivo);
    const alturas = r.estado.perfilMm.map((q) => enElEje(r.estado.eje, q).alturaMm);
    // «Solo lo girado» deja la pieza en lo que sale de girar; sumar y quitar parten de la que hay.
    this.abrir({ clase: 'girar', uid: p.uid, e: r.estado, ejes: r.ejes, quedas: ['sola', 'unir', 'restar', 'nueva'], bajoMm: (Math.min(...alturas) + Math.max(...alturas)) / 2 }, 'dibujar');
    return { ok: true };
  }

  abrirRepetirDibujo(d: DibujoVivo): ResultadoAccion {
    const p = this.elegida();
    if (!p) return this.h.avisarNo('Elige una pieza con un dibujo.');
    const r = empezarRepetirRasgo(p, d.id);
    if (!r.ok) return this.h.avisarNo(r.motivo);
    this.abrir({ clase: 'repetir', uid: p.uid, e: r.estado, id: d.id, datos: r.datos }, 'dibujar');
    return { ok: true };
  }

  abrirRepetirPiezas(): ResultadoAccion {
    const uids = [...this.h.sel.piezas];
    if (!uids.length) return this.h.avisarNo('Elige una pieza para repetirla.');
    const r = empezarRepetirPiezas(this.grafo, this.h.def, uids);
    if (!r.ok) return this.h.avisarNo(r.motivo);
    if (this.h.sel.herramienta) this.h.sel.cerrarHerramienta();
    const mias = r.piezas.map((p) => p.uid);
    this.abrir({ clase: 'repetir', uid: mias[0]!, e: r.estado, uids: mias, piezas: r.piezas, centroMm: centroDePiezasMm(this.grafo, this.h.def, r.piezas), chocan: new Map() }, 'barra');
    return { ok: true };
  }

  abrirVaciar(): ResultadoAccion {
    const p = this.elegida();
    if (!p) return this.h.avisarNo('Elige una pieza para vaciarla.');
    const def = this.h.def(p.tipo);
    if (!esMoldeable(p, def)) return this.h.avisarNo('Esta pieza no se moldea.');
    // La que se vació hace un rato se sigue cambiando desde la maciza, en vez de vaciar el hueco.
    const v = this.huecas.get(p.uid);
    if (v && v.firma === firmaForma(p)) {
      this.abrir({ clase: 'vaciar', uid: p.uid, e: v.e, maciza: v.maciza, yaHueca: true }, 'forma');
      return { ok: true };
    }
    const r = empezarVaciar(p, def);
    if (!r.ok) return this.h.avisarNo(`${r.motivo[0]!.toUpperCase()}${r.motivo.slice(1)}`);
    this.abrir({ clase: 'vaciar', uid: p.uid, e: r.estado, maciza: structuredClone(p) as PiezaColocada, yaHueca: false }, 'forma');
    return { ok: true };
  }

  private abrir(op: Op, origen: Operar['origen']): void {
    this.dejar();
    this.op = op;
    this.origen = origen;
    this.motivo = null;
    this.noVale = null;
    this.previa = null;
    this.gesto = null;
    this.costoMs = Infinity;
    this.costoCabenMs = 0;
    this.grafoVisto = this.h.modelo.vista;
    this.firmas = this.firmar(op);
    this.pesos = { antes: this.pesoAntes(op), despues: null };
    if (typeof document !== 'undefined' && this.h.escena.lienzo)
      this.vista ??= new VistaOperar(this.h.escena, {
        accion: (a) => this.accion(a),
        campo: (id, v) => this.escribir(id, v),
        asa: (tipo, id, x, y) => this.moverAsa(tipo, id, x, y),
        tecla: (id, dx, dy) => this.teclaAsa(id, dx, dy),
        saltar: (i) => this.saltarCopia(i),
        dejar: () => this.dejar(),
        cuadro: () => this.cuadro(),
      });
    this.pedir();
    this.h.sincronizarPanel();
    this.vista?.enfocar();
  }

  private firmar(o: Op): string {
    return dePiezas(o) ? o.uids.map((u) => firma(this.pieza(u))).join('|') : firma(this.pieza(o.uid));
  }

  // — Cambiar —

  /** Un botón del panel o de la barra. */
  accion(a: AccionPanel): void {
    const o = this.op;
    if (!o) return;
    switch (a.id) {
      case 'listo':
        return void this.listo();
      case 'cancelar':
        return this.cancelar();
      case 'menos':
      case 'mas':
        return this.sumar(a.campo!, a.id === 'mas' ? 1 : -1);
      case 'vuelta':
        return this.escribir('vuelta', Number(a.dato));
      case 'queda':
        if (o.clase !== 'girar') return;
        o.e = { ...o.e, queda: a.dato as QuedaGirar };
        // Sumar o quitar rehace la pieza entera: otra cuenta.
        this.costoMs = Infinity;
        return this.cambio(null);
      case 'eje':
        if (o.clase === 'girar') return this.elegirEje(o.ejes[(o.ejes.findIndex((x) => x.id === o.e.eje.id) + 1) % o.ejes.length]!.id);
        if (o.clase === 'repetir') this.repartir({ eje: (o.e.eje + 1) % o.e.ejes.length });
        return;
      case 'direccion':
        if (o.clase === 'repetir') this.repartir({ direccion: (o.e.direccion + 1) % o.e.direcciones.length });
        return;
      case 'tipo':
        return this.repartir({ tipo: a.dato as EstadoRepetir['tipo'] });
      case 'cara': {
        if (o.clase !== 'vaciar') return;
        const i = carasPorLado(o.maciza, o.e.caras)[a.dato as (typeof LADOS_PIEZA)[number]['id']];
        if (i !== undefined) this.abrirCara(i);
        return;
      }
      case 'maciza':
        return this.volverAMaciza();
    }
  }

  private valor(id: CampoOperar): number {
    const o = this.op!;
    if (o.clase === 'girar') return o.e.grados;
    if (o.clase === 'vaciar') return o.e.espesorMm;
    return id === 'cantidad' ? o.e.cantidad : id === 'grados' ? o.e.grados : o.e.pasoMm;
  }

  private sumar(id: CampoOperar, signo: number): void {
    const paso = PASO_CAMPO[id];
    const v = this.valor(id);
    // De un número escrito a mano, al múltiplo que sigue.
    const n = signo > 0 ? Math.floor(v / paso) * paso + paso : Math.ceil(v / paso) * paso - paso;
    this.escribir(id, id === 'cantidad' ? v + signo : id === 'pared' ? v + signo : n);
  }

  /** Una medida escrita, o la de ＋, −, las flechas y los botones. */
  escribir(id: CampoOperar, v: number, enGesto = false): void {
    const o = this.op;
    if (!o) return;
    if (!Number.isFinite(v)) return this.pintar();
    if (o.clase === 'girar') {
      o.e = { ...o.e, grados: Math.min(360, Math.max(1, Math.round(v))) };
      return this.cambio(null, enGesto);
    }
    if (o.clase === 'vaciar') {
      const r = ponerPared(o.e, v);
      o.e = r.estado;
      return this.cambio(r.aviso ? { id: 'tope', texto: r.aviso } : null, enGesto);
    }
    this.repartir(id === 'cantidad' ? { cantidad: v } : id === 'grados' ? { grados: v } : { pasoMm: v }, enGesto);
  }

  private caben(o: OpRepetirRasgo | OpRepetirPiezas): Caben {
    return dePiezas(o) ? cabenPiezas(o.piezas, this.h.def) : cabenRasgos(o.datos);
  }

  private repartir(c: CambioRepetir, enGesto = false): void {
    const o = this.op;
    if (o?.clase !== 'repetir') return;
    if (enGesto && this.costoCabenMs > TOPE_PREVIA_MS) {
      o.e = { ...o.e, ...c };
      return this.cambio(null, true);
    }
    const t0 = ahora();
    const r = cambiarRepetir(o.e, c, this.caben(o));
    this.costoCabenMs = ahora() - t0;
    o.e = r.estado;
    this.cambio(r.aviso ?? null, enGesto);
  }

  private elegirEje(id: string): void {
    const o = this.op;
    const eje = o?.clase === 'girar' ? o.ejes.find((x) => x.id === id) : undefined;
    if (!eje || o?.clase !== 'girar') return;
    if (!sirveDeEje(o.e.perfilMm, eje)) return this.fallar('eje', 'El perfil no puede cruzar el eje.');
    o.e = { ...o.e, eje };
    this.cambio(null);
  }

  saltarCopia(i: number): void {
    const o = this.op;
    if (o?.clase !== 'repetir') return;
    if (i === 0) return this.fallar('original', 'El 1 es el original: no se salta.');
    if (dePiezas(o) && o.chocan.has(i)) return this.fallar('choca', `La ${i + 1} no se pone: chocaría con ${nombrePieza(this.grafo, o.chocan.get(i)!, this.h.def)}.`);
    const e = saltar(o.e, i);
    if (e.saltadas.length >= e.cantidad - 1) return this.fallar('todas', 'Deja al menos una copia.');
    o.e = e;
    this.cambio(null);
  }

  private abrirCara(i: number): void {
    const o = this.op;
    if (o?.clase !== 'vaciar') return;
    const r = tocarCara(o.e, i);
    if (!r.ok) return this.fallar(r.id, r.motivo);
    o.e = r.estado;
    this.cambio(r.aviso ? { id: 'tope', texto: r.aviso } : null);
  }

  private fallar(id: string, texto: string): void {
    this.motivo = { id, texto };
    this.pintar();
  }

  private cambio(motivo: { id: string; texto: string } | null, enGesto = false): void {
    this.motivo = motivo;
    this.pedir(enGesto);
    this.pintar();
  }

  // — Vista previa —

  /** Por qué lo que se pide no da una pieza; con esto, «Listo» queda apagado y dice el motivo. */
  private noVale: string | null = null;

  /** Recalcula: ya mismo si cabe en un cuadro; si no, al soltar y después de decir «Calculando…». */
  private pedir(enGesto = false): void {
    this.turno++;
    if (this.costoMs < TOPE_PREVIA_MS) {
      this.calculando = false;
      return this.calcular();
    }
    this.pendiente = true;
    if (enGesto) return;
    const n = this.turno;
    this.calculando = true;
    trasPintar(() => {
      if (n !== this.turno || !this.op) return;
      this.calcular();
      this.pintar();
    });
  }

  private calcular(): void {
    const o = this.op;
    this.pendiente = false;
    this.calculando = false;
    const p = o && this.pieza(o.uid);
    if (!o || !p) return;
    const t0 = ahora();
    if (dePiezas(o)) {
      o.chocan = copiasQueChocan(this.grafo, this.h.def, o.piezas, o.e);
      const una = o.piezas.reduce((s, x) => s + masaKg(this.h.def(x.tipo)!, x), 0);
      this.pesos.despues = una * (o.e.cantidad - o.e.saltadas.length - o.chocan.size);
    } else {
      const r = this.operada(o, p, false);
      this.noVale = r.ok ? null : r.motivo;
      if (r.ok) {
        this.previa = r;
        this.pesos.despues = this.peso(r.pieza);
      } else {
        // Se queda la última forma que sirvió.
        if (o.clase === 'repetir' || !this.motivo) this.motivo = { id: 'otro', texto: r.motivo };
        // Arrastrando no se busca: al soltar.
        if (o.clase === 'repetir') this.gesto ? (this.pendiente = true) : this.buscarCuantas(o, p, r.motivo);
      }
      this.vista?.mostrarPrevia(this.piezaPrevia(o));
    }
    this.costoMs = ahora() - t0;
  }

  /**
   * Las copias no se tocan, pero la pieza no sale (pasa del tope de triángulos, o una rompe el borde): por bisección, cuántas sí. Prueba una cantidad por cuadro, para no trabar la pantalla; un cambio
   * cualquiera la corta. Se queda con esa cantidad, como cuando no caben por sitio.
   */
  private buscarCuantas(o: OpRepetirRasgo, p: PiezaColocada, porQue: string): void {
    const pedidas = o.e.cantidad;
    const n = this.turno;
    const con = (cantidad: number): EstadoRepetir => ({ ...o.e, cantidad, saltadas: o.e.saltadas.filter((i) => i < cantidad) });
    let [si, no] = [1, pedidas];
    let mejor: Extract<ReturnType<typeof piezaConRasgoRepetido>, { ok: true }> | null = null;
    this.calculando = true;
    const probar = () => {
      if (n !== this.turno || this.op !== o) return;
      if (no - si > 1) {
        const m = (si + no) >> 1;
        const e = con(m);
        // Con todas las del tramo saltadas no hay nada que medir: cabe.
        const r = e.saltadas.length >= m - 1 ? null : piezaConRasgoRepetido(p, this.h.def(p.tipo), o.id, e, true);
        if (r && !r.ok) no = m;
        else (si = m), (mejor = r ?? mejor);
        return trasPintar(probar);
      }
      this.calculando = false;
      if (mejor && si >= 2) {
        o.e = con(si);
        this.previa = mejor;
        this.noVale = null;
        this.pesos.despues = this.peso(mejor.pieza);
        this.motivo = { id: 'no-caben', texto: `No caben ${pedidas}: caben ${si}. ${/triángulos/.test(porQue) ? 'Con más, la pieza pasa del tope de triángulos.' : 'Con más, alguna rompe el borde de la cara.'}` };
        this.vista?.mostrarPrevia(this.piezaPrevia(o));
      }
      this.pintar();
    };
    trasPintar(probar);
  }

  /** La que se dibuja en lugar de la de antes; una pieza nueva va al lado, sin tapar la suya. */
  private piezaPrevia(o: Op): PiezaColocada | null {
    if (!this.previa || dePiezas(o)) return null;
    return o.clase === 'girar' && o.e.queda === 'nueva' ? { ...this.previa.pieza, uid: 'operar-nueva' } : this.previa.pieza;
  }

  private operada(o: Exclude<Op, OpRepetirPiezas>, p: PiezaColocada, conChoque: boolean) {
    const def = this.h.def(p.tipo);
    if (o.clase === 'girar') return piezaGirada(p, def, o.e, conChoque);
    if (o.clase === 'vaciar') return piezaVaciada(p, def, o.e, conChoque);
    return piezaConRasgoRepetido(p, def, o.id, o.e, !conChoque);
  }

  private peso(p: PiezaColocada): number | null {
    const d = this.h.def(p.tipo);
    return d ? masaKg(d, p) : null;
  }
  private pesoAntes(o: Op): number | null {
    if (o.clase === 'vaciar') return this.peso(o.maciza);
    const p = this.pieza(o.uid);
    return p && !dePiezas(o) ? this.peso(p) : null;
  }

  // — Terminar —

  /** Aplica en un paso. Si no se puede, dice por qué y no cambia nada. */
  private aplicar(alDejar = false): { ok: true; aviso: string | null } | { ok: false; motivo: string } {
    const o = this.op;
    const p = o && this.pieza(o.uid);
    if (!o || !p) return { ok: false, motivo: 'Esa pieza ya no está.' };
    if (dePiezas(o)) {
      const r = repetirPiezas(this.grafo, this.h.def, o.uids, o.e);
      if (!r.ok) return r;
      const nombre = nombrePasoRepetir(o.e, r.puestas);
      this.terminarOp();
      this.h.modelo.aplicarConNombre(r.grafo, nombre);
      this.anotar({ uid: o.uid, nombre, paso: pasoDeRepetir({ ...o.e, saltadas: [...o.e.saltadas, ...r.noVan.map((x) => x.numero - 1)] }) });
      return { ok: true, aviso: avisoRepetirPiezas(r) };
    }
    if (o.clase === 'girar' && o.e.queda === 'nueva') {
      const r = grafoConGiradaNueva(this.grafo, this.h.def, o.e);
      if (!r.ok) return r;
      const nombre = nombrePasoGirar(o.e);
      const grafo = { ...r.grafo, piezas: r.grafo.piezas.map((q) => (q.uid === r.uid ? conPasoDeGiradaNueva(q, this.h.def(q.tipo), r.paso) : q)) };
      this.terminarOp();
      this.h.modelo.aplicarConNombre(grafo, nombre);
      this.anotar({ uid: r.uid, desde: p.uid, nombre, paso: r.paso, dibujo: o.e.dibujo });
      return { ok: true, aviso: null };
    }
    const r = this.operada(o, p, true);
    if (!r.ok) return r;
    const pieza = this.conPaso(o, p, r.pieza) ?? r.pieza;
    if ((o.clase !== 'girar' || o.e.queda !== 'sola') && juntaria(p, pieza)) {
      // Al irse a otra cosa no hay a quién preguntarle: no se aplica, y se dice.
      if (alDejar) return { ok: false, motivo: 'se juntarían los pasos de la pieza. Ábrelo otra vez y toca Listo.' };
      if (!this.h.puedeJuntar(p.uid, () => void this.listo())) return { ok: false, motivo: MOTIVO_JUNTAR };
    }
    const hecho: OperacionAplicada =
      o.clase === 'girar'
        ? { uid: p.uid, nombre: nombrePasoGirar(o.e), paso: pasoDeGirar(o.e), dibujo: o.e.dibujo }
        : o.clase === 'vaciar'
          ? { uid: p.uid, nombre: nombrePasoVaciar(o.e), paso: pasoDeVaciar(o.e) }
          : { uid: p.uid, nombre: nombrePasoRepetir(o.e, o.e.cantidad - o.e.saltadas.length), paso: pasoDeRepetir(o.e, o.id), dibujo: o.id };
    this.terminarOp();
    this.h.ponerOperada(pieza, hecho.nombre, r.pasoAMalla);
    if (o.clase === 'vaciar') this.huecas.set(p.uid, { firma: firmaForma(this.pieza(p.uid)!), maciza: o.maciza, e: o.e });
    this.anotar(hecho);
    return { ok: true, aviso: null };
  }

  /** La pieza operada con su paso en la lista, o null si el paso no da la misma forma. */
  private conPaso(o: Exclude<Op, OpRepetirPiezas>, p: PiezaColocada, vista: PiezaColocada): PiezaColocada | null {
    const def = this.h.def(p.tipo);
    if (o.clase === 'girar') return conPasoDeGirar(p, def, vista, o.e);
    if (o.clase === 'vaciar') return conPasoDeVaciar(p, def, vista, o.maciza, o.e);
    return conPasoDeRepetir(p, def, vista, o.id, o.e);
  }

  private anotar(o: OperacionAplicada): void {
    this.ultima = o;
    this.alAplicar?.(o);
  }

  /** Deja lo que se veía: la vista previa y las asas se van antes de tocar el grafo. */
  private terminarOp(): void {
    this.op = null;
    this.gesto = null;
    this.toque = null;
    this.previa = null;
    this.motivo = null;
    this.noVale = null;
    this.calculando = false;
    this.pendiente = false;
    this.turno++;
    this.vista?.cerrar();
  }

  /** Listo o Intro: aplica y suelta la herramienta; la pieza queda elegida. */
  listo(): ResultadoAccion {
    if (!this.op) return { ok: false, motivo: 'No hay nada abierto.' };
    if (this.noVale !== null) return { ok: false, motivo: this.noVale };
    const nombre = this.nombre();
    const r = this.aplicar();
    if (!r.ok) {
      this.fallar('otro', r.motivo);
      return { ok: false, motivo: r.motivo };
    }
    if (this.h.sel.herramienta) this.h.sel.cerrarHerramienta();
    this.h.sincronizarPanel();
    this.h.aviso(r.aviso ? `${nombre}. ${r.aviso}` : `${nombre}. Deshacer lo revierte.`);
    return { ok: true };
  }

  private nombre(): string {
    const o = this.op!;
    return o.clase === 'girar' ? nombrePasoGirar(o.e) : o.clase === 'vaciar' ? nombrePasoVaciar(o.e) : nombrePasoRepetir(o.e, o.e.cantidad - o.e.saltadas.length - (dePiezas(o) ? o.chocan.size : 0));
  }

  /** Esc o Cancelar: todo queda como estaba. Lo que salió de «Dibujar» vuelve a «Dibujar». */
  cancelar(): void {
    if (!this.op) return;
    const { origen } = this;
    this.terminarOp();
    this.h.sincronizarPanel();
    if (origen === 'dibujar' && typeof document !== 'undefined') VistaOperar.irAPestana('dibujar');
  }

  /** Otra pestaña, otra pieza u otra herramienta: lo que se veía queda aplicado. */
  dejar(): void {
    if (!this.op) return;
    const nombre = this.nombre();
    const r = this.aplicar(true);
    this.terminarOp();
    this.h.aviso(r.ok ? (r.aviso ?? `${nombre}. Deshacer lo revierte.`) : `No se aplicó «${nombre}»: ${r.motivo}`);
  }

  private volverAMaciza(): void {
    const o = this.op;
    if (o?.clase !== 'vaciar') return;
    const p = this.pieza(o.uid);
    if (!o.yaHueca || !p) return this.cancelar();
    const { malla, rasgos, pasos } = o.maciza;
    const { malla: _m, rasgos: _r, pasos: _p, ...resto } = structuredClone(p) as PiezaColocada;
    this.huecas.delete(o.uid);
    this.terminarOp();
    this.h.ponerOperada({ ...resto, ...(malla ? { malla: structuredClone(malla) } : {}), ...(rasgos ? { rasgos: structuredClone(rasgos) } : {}), ...(pasos ? { pasos: structuredClone(pasos) } : {}) }, 'Volver a maciza', false);
    this.h.sincronizarPanel();
    this.h.aviso('La pieza vuelve a ser maciza. Deshacer lo revierte.');
  }

  // — Asas —

  private rayo(x: number, y: number): Rayo {
    const o = this.op!;
    return rayoEnPieza(dePiezas(o) ? POSE_CERO : this.pieza(o.uid)!, this.h.escena.rayoPantalla(x, y));
  }

  /** Un gesto en un asa: `bajar` la toma, `subir` la suelta y `cancelar` devuelve lo de antes. */
  moverAsa(tipo: 'bajar' | 'mover' | 'subir' | 'cancelar', id: string, x: number, y: number): void {
    const o = this.op;
    if (!o) return;
    if (tipo === 'bajar') {
      this.gesto = { asa: id, antes: { ...o }, motivo: this.motivo, x, y, de: null, corrido: 0, base: o.clase === 'girar' ? o.e.grados : o.clase === 'vaciar' ? o.e.espesorMm : o.e.pasoMm };
      return this.pintar();
    }
    const g = this.gesto;
    if (!g) return;
    if (tipo === 'mover') return this.arrastrar(g, x, y);
    this.gesto = null;
    if (tipo === 'cancelar') {
      this.op = g.antes;
      return this.cambio(g.motivo);
    }
    if (o.clase === 'repetir' && this.costoCabenMs > TOPE_PREVIA_MS) return this.repartir({ pasoMm: o.e.pasoMm });
    if (this.pendiente) this.pedir();
    this.pintar();
  }

  private arrastrar(g: Gesto, x: number, y: number): void {
    const o = this.op!;
    const r = this.rayo(x, y);
    if (o.clase === 'girar' && g.asa === 'vuelta') {
      const v = this.anguloDe(o.e, r);
      const px = x - g.x;
      if (v === null) g.corrido = px * GRADOS_POR_PX;
      else {
        if (g.de !== null) g.corrido += ((((v - g.de) % 360) + 540) % 360) - 180;
        g.de = v;
      }
      const grados = acotarVuelta(g.base + g.corrido);
      // Pasada la vuelta entera se queda ahí, y al volver responde enseguida.
      g.corrido = Math.min(360 - g.base + PASO_VUELTA_GRADOS, Math.max(-g.base, g.corrido));
      if (grados !== o.e.grados) this.escribir('vuelta', grados, true);
      return;
    }
    if (o.clase === 'girar') {
      const i = Number(g.asa.slice('punto-'.length));
      const uv = uvDeRayo(o.e.plano, r);
      if (!uv) return;
      const m = moverPuntoPerfil(o.e, i, uv);
      if (!m.ok) return this.motivo?.texto === m.texto ? undefined : this.fallar(m.id, m.texto);
      if (m.estado.perfilMm[i]![0] === o.e.perfilMm[i]![0] && m.estado.perfilMm[i]![1] === o.e.perfilMm[i]![1]) return;
      o.e = m.estado;
      return this.cambio(null, true);
    }
    const recta = this.recta(o);
    const t = recta && avanceEnRecta(r, recta.o, recta.d);
    if (!recta || t === null) return;
    g.de ??= t;
    const v = Math.round(g.base + (t - g.de) / recta.por);
    if (o.clase === 'vaciar' ? v !== o.e.espesorMm || v > o.e.maximoMm : v !== o.e.pasoMm && v >= 1) this.escribir(o.clase === 'vaciar' ? 'pared' : 'paso', v, true);
  }

  private anguloDe(e: EstadoGirar, r: Rayo): number | null {
    const m = marcoDeGiro(e);
    const den = punto(m.a, r.dir);
    if (Math.abs(den) < 0.12) return null;
    const c = suma(m.o, m.a, enElEje(e.eje, puntaDelPerfil(e)).alturaMm);
    const t = punto(m.a, suma(c, r.origen, -1)) / den;
    const q = suma(suma(r.origen, r.dir, t), c, -1);
    return (Math.atan2(punto(q, m.e2), punto(q, m.e1)) * 180) / Math.PI;
  }

  /** Por dónde corre el asa de la fila o de la pared, y cuánto avanza por cada mm del valor. */
  private recta(o: Exclude<Op, OpGirar>): { o: Vec3; d: Vec3; por: number } | null {
    if (o.clase === 'vaciar') {
      const b = this.borde(o);
      return b && { o: b.bordeMm, d: b.adentro, por: 1 };
    }
    return { o: this.centro(o), d: o.e.direcciones[o.e.direccion]!, por: Math.max(1, o.e.cantidad - 1) };
  }

  private bordeFijo: { clave: string; b: ReturnType<typeof bordeDePared> } | null = null;
  /** El borde que más cerca queda de la vista al abrir la cara; no salta de lado al mover la cámara. */
  private borde(o: OpVaciar): ReturnType<typeof bordeDePared> {
    const clave = `${o.uid}|${o.e.abiertas[0]}`;
    if (this.bordeFijo?.clave !== clave) {
      const r = typeof this.h.escena.rayoPantalla === 'function' ? this.rayo(window.innerWidth / 2, window.innerHeight / 2) : null;
      this.bordeFijo = { clave, b: bordeDePared(o.e, r?.origen) };
    }
    return this.bordeFijo.b;
  }

  /** Las flechas con el foco en un asa: → y ↑ suben. */
  teclaAsa(id: string, dx: number, dy: number): void {
    const o = this.op;
    if (!o) return;
    if (id.startsWith('punto-') && o.clase === 'girar') {
      const i = Number(id.slice('punto-'.length));
      const p = o.e.perfilMm[i]!;
      const m = moverPuntoPerfil(o.e, i, [p[0] + dx, p[1] + dy]);
      if (!m.ok) return this.fallar(m.id, m.texto);
      o.e = m.estado;
      return this.cambio(null);
    }
    const s = dx || dy;
    if (id === 'vuelta') return this.sumar('vuelta', s);
    this.escribir(id === 'pared' ? 'pared' : 'paso', this.valor(id === 'pared' ? 'pared' : 'paso') + s);
  }

  // — Teclado, Esc y el puntero sobre el lienzo —

  teclas(a: AccionesEntrada): boolean {
    const o = this.op;
    if (!o) return false;
    const p = a.pulsados;
    if (p.colocar) return (this.listo(), true);
    const dx = (p.gizmoDerecha ? 1 : 0) - (p.gizmoIzquierda ? 1 : 0);
    const dy = (p.gizmoArriba ? 1 : 0) - (p.gizmoAbajo ? 1 : 0);
    if (!dx && !dy) return false;
    if (o.clase === 'girar') this.sumar('vuelta', dx || dy);
    else if (o.clase === 'vaciar') this.sumar('pared', dx || dy);
    else if (dx) this.sumar('cantidad', dx);
    else this.sumar(o.e.tipo === 'circulo' ? 'grados' : 'paso', dy);
    return true;
  }

  subirNivel(): boolean {
    if (!this.op) return false;
    if (this.gesto) this.vista?.soltarAsa();
    else this.cancelar();
    return true;
  }

  /** El puntero sobre el lienzo: un toque elige el eje o abre una cara; arrastrar mueve la vista. Con algo abierto, un toque no elige otra pieza. */
  puntero(tipo: 'bajar' | 'mover' | 'subir' | 'cancelar', x: number, y: number, principal: boolean): boolean {
    const o = this.op;
    if (!o) return false;
    if (tipo === 'bajar') {
      this.toque = principal ? { x, y, t: ahora(), eje: this.vista?.ejeEn(x, y) ?? null } : null;
      return false;
    }
    if (tipo === 'cancelar') this.toque = null;
    const t = this.toque;
    if (tipo !== 'subir' || !t) return false;
    this.toque = null;
    if (Math.hypot(x - t.x, y - t.y) > 8 || ahora() - t.t > 600) return false;
    // El toque es de aquí: se lo quita a la cámara y a la selección.
    this.vista?.quitarToque();
    if (t.eje) this.elegirEje(t.eje);
    else if (o.clase === 'vaciar') {
      const c = caraBajoRayo(o.e.base, this.rayo(x, y));
      const i = c ? o.e.caras.findIndex((k) => k.caras.includes(c.id)) : -1;
      if (i >= 0) this.abrirCara(i);
      else if (c) this.fallar('forma', 'Esa cara es curva: abre una plana.');
    }
    return true;
  }

  // — Al día —

  /** La llama `sincronizarPanel`. Mira, fuera de este aviso, si lo elegido o la pieza cambiaron. */
  sincronizar(): void {
    if (typeof document !== 'undefined') VistaOperar.ponerEntrada(this.entrada());
    if (!this.op) return;
    // La escena rehízo las piezas: la de antes se vuelve a esconder bajo la vista previa.
    this.vista?.olvidarPrevia();
    if (!this.revisando) {
      this.revisando = true;
      // El choque de una pieza entra deshaciendo y rehaciendo el paso, seguido: se mira cuando ya terminó.
      queueMicrotask(() => {
        this.revisando = false;
        this.revisar();
      });
    }
    this.pintar();
  }

  /** ¿Va el botón Vaciar en Modelar · Forma? */
  private entrada(): boolean {
    if (typeof document === 'undefined' || this.op || this.h.sel.herramienta !== 'modelar') return false;
    const p = this.elegida();
    return !!p && esMoldeable(p, this.h.def(p.tipo));
  }
  private revisar(): void {
    const o = this.op;
    if (!o) return;
    const s = this.h.sel;
    const sigue = dePiezas(o) ? s.herramienta === null && o.uids.every((u) => s.piezas.includes(u)) : s.herramienta === 'modelar' && s.piezas.length === 1 && s.piezas[0] === o.uid;
    if (this.grafoVisto !== this.h.modelo.vista) {
      this.grafoVisto = this.h.modelo.vista;
      if (this.firmar(o) !== this.firmas) {
        // Deshacer u otro cambio en la pieza: lo que se veía ya no parte de ella.
        this.terminarOp();
        return this.h.sincronizarPanel();
      }
      this.pedir();
      this.pintar();
    }
    if (!sigue) {
      this.dejar();
      this.h.sincronizarPanel();
    }
  }

  private cuadro(): void {
    if (this.grafoVisto !== this.h.modelo.vista) this.revisar();
  }

  private pintar(): void {
    if (this.op) this.vista?.pintar(this.estado()!, this.paraEscena()!);
  }

  estado(): EstadoPanelOperar | null {
    const o = this.op;
    const p = o && this.pieza(o.uid);
    if (!o || !p) return null;
    const nombre = dePiezas(o) && o.uids.length > 1 ? `${o.uids.length} piezas` : nombrePieza(this.grafo, o.uid, this.h.def);
    return {
      clase: o.clase,
      nombre,
      pestanas: dePiezas(o) ? [] : this.pestanas(p),
      calculando: this.calculando,
      motivo: this.motivo,
      noVale: this.noVale,
      avisoMalla: this.previa?.pasoAMalla && !this.h.mallaAvisada(o.uid) && !(o.clase === 'girar' && o.e.queda === 'nueva') ? AVISO_UNA_VEZ_MALLA : null,
      pesoKg: this.pesos.despues,
      pesoAntesKg: this.pesos.antes,
      ...(o.clase === 'girar'
        ? { girar: { grados: o.e.grados, diametroMm: Math.round(2 * Math.max(...o.e.perfilMm.map((q) => Math.abs(enElEje(o.e.eje, q).radioMm)))), eje: o.e.eje.nombre, ejes: o.ejes.length, queda: o.e.queda, quedas: o.quedas } }
        : {}),
      ...(o.clase === 'repetir'
        ? {
            repetir: {
              tipo: o.e.tipo,
              cantidad: o.e.cantidad,
              grados: o.e.grados,
              pasoMm: o.e.pasoMm,
              puestas: o.e.cantidad - o.e.saltadas.length - (dePiezas(o) ? o.chocan.size : 0),
              saltadas: o.e.saltadas.length,
              otroEje: o.e.ejes.length > 1,
              otraDireccion: o.e.direcciones.length > 1,
              que: !dePiezas(o) && o.datos.rasgo.hondoMm > 0 ? 'hueco' : 'bulto',
            },
          }
        : {}),
      ...(o.clase === 'vaciar' ? { vaciar: { espesorMm: o.e.espesorMm, maximoMm: o.e.maximoMm, lados: this.ladosDe(o) } } : {}),
    };
  }

  private pestanas(p: PiezaColocada): EstadoPanelOperar['pestanas'] {
    return this.h.pestanasDe(p);
  }

  private ladosDe(o: OpVaciar) {
    const c = carasPorLado(o.maciza, o.e.caras);
    return LADOS_PIEZA.map(({ id, nombre }) => ({ id, nombre, cara: c[id] ?? null, abierta: c[id] !== undefined && o.e.abiertas.includes(c[id]!) }));
  }

  /** El centro de la original, en el marco en que se repite. */
  private centro(o: OpRepetirRasgo | OpRepetirPiezas): Vec3 {
    return dePiezas(o) ? o.centroMm : puntoDeCara(o.datos.rasgo.plano, centroDeContorno([o.datos.contorno]), 0);
  }

  /** Lo que va encima de la escena, en m del vehículo. */
  paraEscena(): EscenaOperar | null {
    const o = this.op;
    const p = o && this.pieza(o.uid);
    if (!o || !p) return null;
    const pose: PosePieza = dePiezas(o) ? POSE_CERO : p;
    const aM = (q: Vec3) => enVehiculoM(pose, q);
    const asas: AsaOperar[] = [];
    const copias: CopiaOperar[] = [];
    const lineas: LineaOperar[] = [];
    const ejes: EjeOperar[] = [];
    const activa = this.gesto?.asa ?? null;
    // Las líneas de una cara vienen en m de la pieza.
    const deCara = (seg: number[]) => {
      const out: number[] = [];
      for (let i = 0; i < seg.length; i += 3) out.push(...aM([seg[i]! * 1000, seg[i + 1]! * 1000, seg[i + 2]! * 1000]));
      return out;
    };
    if (o.clase === 'girar') {
      const e = o.e;
      const vuelta = (g: number) => e.perfilMm.flatMap((q, i) => [...aM(puntoGirado(e, q, g)), ...aM(puntoGirado(e, e.perfilMm[(i + 1) % e.perfilMm.length]!, g))]);
      lineas.push({ color: 'accent', ancho: 3, segM: vuelta(0) });
      if (e.grados < 360) lineas.push({ color: 'herramienta', ancho: 3, segM: vuelta(e.grados) });
      for (const x of o.ejes) {
        const elegido = x.id === e.eje.id;
        if (!elegido && !sirveDeEje(e.perfilMm, x)) continue;
        const largo = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]) || 1;
        // El elegido se asoma por las dos puntas.
        const k = elegido ? Math.max(40, largo * 0.15) / largo : 0;
        const [a, b] = [-k, 1 + k].map((t) => aM(puntoDeCara(e.plano, [x.a[0] + (x.b[0] - x.a[0]) * t, x.a[1] + (x.b[1] - x.a[1]) * t], 0))) as [Vec3, Vec3];
        ejes.push({ id: x.id, nombre: x.nombre, aM: a, bM: b, elegido });
      }
      const punta = puntaDelPerfil(e);
      const fuera = puntoGirado(e, punta, e.grados);
      const alCentro = puntoGirado(e, enSuEje(e, punta), e.grados);
      asas.push({ id: 'vuelta', enM: aM(fuera), hacia: aM(suma(fuera, suma(fuera, alCentro, -1))), nombre: `Vuelta: ${e.grados} grados. Jala, o usa las flechas de a ${PASO_VUELTA_GRADOS}`, etiqueta: `${e.grados}°`, clase: 'principal', icono: 'giro', activa: activa === 'vuelta' });
      if (e.perfilMm.length <= MAX_PUNTOS_CON_ASA)
        e.perfilMm.forEach((q, i) => {
          const { radioMm, alturaMm } = enElEje(e.eje, q);
          const alto = Math.round(alturaMm - o.bajoMm) || 0;
          const texto = `Ø ${Math.round(2 * Math.abs(radioMm))} · alto ${alto < 0 ? '−' : ''}${Math.abs(alto)} mm`;
          asas.push({ id: `punto-${i}`, enM: aM(puntoDeCara(e.plano, q, 0)), nombre: `Punto ${i + 1} del perfil: ${texto}. Flechas: 1 mm`, etiqueta: texto, clase: 'punto', icono: 'punto', activa: activa === `punto-${i}` });
        });
    } else if (o.clase === 'repetir') {
      const c = this.centro(o);
      const todas = todasLasCopias(o.e);
      const chocan = dePiezas(o) ? o.chocan : null;
      todas.forEach((k, i) => copias.push({ i, enM: aM(enCopia(k, c)), estado: i === 0 ? 'original' : o.e.saltadas.includes(i) ? 'saltada' : chocan?.has(i) ? 'choca' : 'puesta' }));
      if (o.e.tipo === 'circulo') {
        const pasos = 64;
        const r = copiasDe({ ...patronDe(o.e), cantidad: pasos } as Parameters<typeof copiasDe>[0]);
        const pts = r.ok ? r.copias.map((k) => aM(enCopia(k, c))) : [];
        const seg: number[] = [];
        for (let i = 0; i + 1 < pts.length; i += 2) seg.push(...pts[i]!, ...pts[i + 1]!);
        lineas.push({ color: 'herramienta', ancho: 2, segM: seg });
      } else {
        lineas.push({ color: 'herramienta', ancho: 2, segM: [...copias[0]!.enM, ...copias.at(-1)!.enM], rayas: true });
        const d = o.e.direcciones[o.e.direccion]!;
        const ultima = enCopia(todas.at(-1)!, c);
        asas.push({ id: 'paso', enM: aM(ultima), hacia: aM(suma(ultima, d, 100)), nombre: `Cada ${o.e.pasoMm} mm. Jala, o usa las flechas de a 1`, etiqueta: `cada ${o.e.pasoMm} mm`, clase: 'principal', icono: 'ancho', activa: activa === 'paso' });
      }
      if (!dePiezas(o)) {
        const plano = o.datos.rasgo.plano;
        contornosRepetidos(o.datos, todas).forEach((v, i) => {
          const saltada = o.e.saltadas.includes(i);
          lineas.push({ color: i === 0 ? 'accent' : saltada ? 'linea' : 'herramienta', ancho: i === 0 ? 3 : 2, segM: deCara(ladosEnM(plano, [v], 2, saltada ? 8 : 0)) });
        });
      }
    } else {
      for (const i of o.e.abiertas) {
        const c = o.e.caras[i]!;
        lineas.push({ color: 'herramienta', ancho: 2, segM: deCara(ladosEnM(c.plano, c.contornoMm, 1)), rellenoM: deCara(rellenoEnM(c.plano, c.contornoMm, 1)) });
      }
      const b = this.borde(o);
      if (b) {
        const en = suma(b.bordeMm, b.adentro, o.e.espesorMm);
        lineas.push({ color: 'accent', ancho: 4, segM: [...aM(b.bordeMm), ...aM(en)] });
        asas.push({ id: 'pared', enM: aM(en), hacia: aM(suma(en, b.adentro, 100)), nombre: `Pared de ${o.e.espesorMm} mm, hasta ${o.e.maximoMm}. Jala, o usa las flechas de a 1`, etiqueta: `Pared ${o.e.espesorMm} mm`, clase: 'principal', icono: 'ancho', activa: activa === 'pared' });
      }
    }
    return {
      asas,
      copias,
      lineas,
      ejes,
      fantasmas: dePiezas(o) ? { uids: o.uids, copias: todasLasCopias(o.e).map((k, i) => ({ giro: k.giro, moverM: k.mover.map((x) => x / 1000) as Vec3, estado: copias[i]!.estado })) } : null,
      previa: this.piezaPrevia(o),
    };
  }

  get mallaPrevia(): MallaPieza | null {
    return this.previa?.pieza.malla ?? null;
  }
}

/** La forma de la pieza, sin su sitio ni su choque. */
function firmaForma(p: PiezaColocada): string {
  return firma({ ...p, posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false, rasgos: undefined } as unknown as PiezaColocada);
}
