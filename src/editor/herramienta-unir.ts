// Nodo `editor-construccion` (BL-MEC): el estado de la herramienta «Unir» del taller. Primer toque: la pieza `a` y dónde va el giro (el agujero más cercano si
// la pieza tiene agujeros, o el punto tocado). Segundo toque: la pieza `b`. Después se elige el tipo (bisagra, corredera, rótula o fija), el eje y, en la corredera,
// su recorrido; «Unir» lo aplica con `unir` (un solo paso de deshacer). El ancla no depende de los puntos de fábrica: sirve igual en una pieza modelada a mano.
// Puro: sin DOM ni escena (el taller le pasa el impacto del toque).
import { Vector3 } from 'three';
import type { TipoUnion } from '../contratos/catalogo';
import { esUnionAcople } from '../contratos/catalogo';
import type { Uid, Vec3 } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { nombrePieza } from '../contratos/vehiculo';
import { esBisagraDeRueda } from '../fisica/ruedas';
import { agujeroCercano } from '../vehiculo/agujeros';
import type { BuscarDef } from '../vehiculo/geometria';
import { acotarRecorrido, desunir, NOMBRE_UNION, ejeMasCercano, PASO_ANCLA_M, PASO_RECORRIDO_M, RECORRIDO_INICIAL_M, unionEntre, unir, type EjeVehiculo, type ResultadoUnir } from './unir';

export interface ToqueUnir {
  pieza: Uid;
  punto: Vector3;
  normal: Vector3;
}

export interface EstadoHerramientaUnir {
  paso: 'elegir-a' | 'elegir-b' | 'listo';
  nombreA: string | null;
  nombreB: string | null;
  /** Dónde va el giro, en m en el marco del vehículo, y si quedó pegado a un agujero. */
  ancla: Vec3 | null;
  enAgujero: boolean;
  tipo: TipoUnion;
  eje: EjeVehiculo;
  recorrido: [number, number];
  /** El tipo de la unión que ya junta a `a` y `b`, si hay (Unir la cambia). */
  existente: TipoUnion | null;
  /** Una línea con lo que pasa ahora o por qué no se puede. */
  ayuda: string;
  puede: boolean;
}

const NOMBRE_TIPO = NOMBRE_UNION;
const redondear = (x: number, paso: number) => Math.round(Math.round(x / paso) * paso * 10000) / 10000;

export class HerramientaUnir {
  private a: { uid: Uid; ancla: Vec3; eje: EjeVehiculo; agujero: boolean } | null = null;
  /** ¿Ya se tocó la base (donde va el giro)? */
  get tieneBase(): boolean {
    return this.a !== null;
  }
  private b: Uid | null = null;
  tipo: TipoUnion = 'bisagra';
  private eje: EjeVehiculo | null = null;
  private recorrido: [number, number] = [...RECORRIDO_INICIAL_M];

  /** Las piezas elegidas, para teñirlas en la escena. */
  get elegidas(): Uid[] {
    return [this.a?.uid, this.b ?? undefined].filter((x): x is Uid => !!x);
  }

  reiniciar(): void {
    this.a = null;
    this.b = null;
    this.eje = null;
    this.tipo = 'bisagra';
    this.recorrido = [...RECORRIDO_INICIAL_M];
  }

  /** Un toque en la escena (null = en el vacío: empieza de nuevo). Tocar otra vez la pieza `a` mueve el giro a ese punto. */
  tocar(grafo: GrafoVehiculo, def: BuscarDef, toque: ToqueUnir | null): void {
    if (!toque) return this.reiniciar();
    const p = grafo.piezas.find((x) => x.uid === toque.pieza);
    const d = p && def(p.tipo);
    if (!p || !d) return;
    const agujero = agujeroCercano(d, p, toque.punto);
    const elegirA = () =>
      (this.a = agujero
        ? { uid: p.uid, ancla: agujero.posicion.toArray().map((x) => redondear(x, 0.0001)) as Vec3, eje: ejeMasCercano(agujero.eje), agujero: true }
        : { uid: p.uid, ancla: toque.punto.toArray().map((x) => redondear(x, PASO_ANCLA_M)) as Vec3, eje: ejeMasCercano(toque.normal), agujero: false });
    // Primera pieza, o la misma otra vez (mueve el giro y conserva la segunda).
    if (!this.a || toque.pieza === this.a.uid) return void elegirA();
    // Con las dos ya elegidas, tocar una tercera empieza de nuevo desde ella.
    if (this.b !== null && toque.pieza !== this.b) {
      this.reiniciar();
      return void elegirA();
    }
    this.b = p.uid;
    // Si el giro no quedó en un agujero de `a` y se tocó un agujero de `b`, el giro va a ese agujero (un eje pasado por el agujero de la segunda pieza).
    if (!this.a.agujero && agujero) this.a = { ...this.a, ancla: agujero.posicion.toArray().map((x) => redondear(x, 0.0001)) as Vec3, eje: ejeMasCercano(agujero.eje), agujero: true };
    const previa = unionEntre(grafo, this.a.uid, this.b);
    // BL-MEC parte 2: dos piezas con acople se acoplan (engranaje, o correa si una es polea) en vez de unirse por un punto.
    const acopleA = def(grafo.piezas.find((x) => x.uid === this.a!.uid)?.tipo ?? '')?.acople;
    const acopleB = d.acople;
    if (acopleA?.clase === 'leva' && (!previa || previa.tipo === 'fija')) this.tipo = 'leva';
    else if (acopleA && acopleB && (!previa || previa.tipo === 'fija')) this.tipo = acopleA.clase === 'polea' || acopleB.clase === 'polea' ? 'correa' : 'engranaje';
    if (previa && previa.tipo !== 'fija') {
      // Ya estaban unidas con movimiento: se parte de esa unión (su giro, su eje y su recorrido), no del punto tocado.
      if (previa.ancla) this.a = { ...this.a, ancla: [...previa.ancla], agujero: false };
      this.tipo = previa.tipo;
      if (previa.eje) this.eje = ejeMasCercano(previa.eje);
      if (previa.recorrido) this.recorrido = [...previa.recorrido];
    }
  }

  fijarTipo(tipo: TipoUnion): void {
    this.tipo = tipo;
  }

  fijarEje(eje: EjeVehiculo): void {
    this.eje = eje;
  }

  /** Mueve un extremo del recorrido un paso (0,05 m). */
  empujarRecorrido(extremo: 0 | 1, sentido: 1 | -1): void {
    const r: [number, number] = [...this.recorrido];
    r[extremo] = r[extremo] + sentido * PASO_RECORRIDO_M;
    this.recorrido = acotarRecorrido(r).recorrido;
  }

  estado(grafo: GrafoVehiculo, def: BuscarDef): EstadoHerramientaUnir {
    const nombre = (uid: Uid | undefined | null) => (uid ? nombrePieza(grafo, uid, def) : null);
    const eje = this.eje ?? this.a?.eje ?? 'x';
    const previa = this.a && this.b ? unionEntre(grafo, this.a.uid, this.b) : undefined;
    const base = { nombreA: nombre(this.a?.uid), nombreB: nombre(this.b), ancla: this.a?.ancla ?? null, enAgujero: this.a?.agujero ?? false, tipo: this.tipo, eje, recorrido: [...this.recorrido] as [number, number], existente: previa?.tipo ?? null };
    if (!this.a) return { ...base, paso: 'elegir-a', ayuda: 'Toca la primera pieza donde va el giro (si tiene agujeros, se pega al más cercano).', puede: false };
    if (!this.b) return { ...base, paso: 'elegir-b', ayuda: `Ahora toca la pieza que se mueve respecto de ${base.nombreA}.`, puede: false };
    const r = this.probar(grafo, def);
    const accion = !previa ? `Une con ${NOMBRE_TIPO[this.tipo]}.` : previa.tipo === this.tipo ? `Ya están unidas con ${NOMBRE_TIPO[this.tipo]}.` : `Cambia la unión ${NOMBRE_TIPO[previa.tipo]} por ${NOMBRE_TIPO[this.tipo]}.`;
    const extra = r.ok && esUnionAcople(this.tipo) ? ` ${r.notas.join(' ')}` : '';
    // BL-VR-7: la bisagra de una rueda gira como rueda también al probar el vehículo; los demás mecanismos, solo en el banco o con «Mecanismos en vivo».
    const dondeSeMueve = r.ok && esBisagraDeRueda(r.union, r.grafo, def) ? 'Gira como rueda también al probar el vehículo.' : 'Se mueve en el banco; en el vehículo, solo con «Mecanismos en vivo».';
    return { ...base, paso: 'listo', ayuda: r.ok ? `${accion}${extra} ${dondeSeMueve}` : `No se puede: ${r.motivo}.`, puede: r.ok };
  }

  private probar(grafo: GrafoVehiculo, def: BuscarDef): ResultadoUnir {
    if (!this.a || !this.b) return { ok: false, motivo: 'faltan piezas por elegir' };
    return unir(grafo, def, this.a.uid, this.b, { tipo: this.tipo, ancla: this.a.ancla, eje: this.eje ?? this.a.eje, recorrido: this.recorrido });
  }

  /** El grafo con la unión hecha (o cambiada), para que el taller lo aplique. Después la herramienta queda lista para otra unión. */
  confirmar(grafo: GrafoVehiculo, def: BuscarDef): ResultadoUnir {
    const r = this.probar(grafo, def);
    if (r.ok) this.reiniciar();
    return r;
  }

  /** El grafo sin la unión entre `a` y `b`. */
  quitar(grafo: GrafoVehiculo): ReturnType<typeof desunir> {
    if (!this.a || !this.b) return { ok: false, motivo: 'elige las dos piezas' };
    const r = desunir(grafo, this.a.uid, this.b);
    if (r.ok) this.reiniciar();
    return r;
  }
}
