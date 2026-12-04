// BL-MCP: el taller sin pantalla. Arma y cambia vehículos con las mismas funciones puras del juego (`candidataEnPunto`, `ModeloVehiculo`,
// `textoABloques`, `calcularHojaCarro`, `diagnosticarTaller`): lo que arma aquí se abre igual en el taller. Nada de DOM ni WebGL.
// Cada método devuelve un objeto JSON simple; si algo no se puede, lanza `ErrorTaller` con un motivo en español que dice qué arreglar.
import { Vector3 } from 'three';
import { cargarCatalogo, type Catalogo } from '../../src/catalogo';
import type { ConfiguracionMotorCilindros, DefinicionPieza } from '../../src/contratos/catalogo';
import type { Vec3 } from '../../src/contratos/comunes';
import { validarLogica } from '../../src/contratos/logica';
import { nombresDePiezas } from '../../src/contratos/nombres';
import type { AccionControl, ConfiguracionActuador, ConfiguracionRueda, GrafoVehiculo } from '../../src/contratos/vehiculo';
import { actuadorBienFormado, grafoVacio, materialBienFormado, motorBienFormado, ruedaBienFormada } from '../../src/contratos/vehiculo';
import { diagnosticarTaller } from '../../src/diagnostico/diagnostico';
import { candidataEnPunto, candidataEnSuelo, puntosLibres, tipoUnionPara } from '../../src/editor/candidata';
import { esConsumidor, esFuente } from '../../src/energia/red';
import { bloquesATexto, textoABloques } from '../../src/logica/lenguaje';
import { calcularHojaCarro } from '../../src/stats/carro';
import { masaKg, puntosEnVehiculo, type BuscarDef } from '../../src/vehiculo/geometria';
import { ModeloVehiculo, nuevoUid } from '../../src/vehiculo/modelo';
import { aTexto, leerGrafo } from '../../src/vehiculo/serializacion';

export class ErrorTaller extends Error {}

const ACCIONES: readonly AccionControl[] = ['acelerar', 'girar', 'frenar', 'empujar', 'cabeceo', 'alabeo', 'guinada'];
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const vec = (v: Vector3): Vec3 => [r3(v.x), r3(v.y), r3(v.z)];

export interface OpcionesPoner {
  tipo: string;
  /** Dónde engancharla: la pieza (uid o nombre) y su punto de unión libre. Obligatorio salvo para la primera pieza. */
  en?: { pieza: string; punto: string };
  /** Giro extra sobre la normal del punto, en grados (múltiplos de 15). */
  giro?: number;
  /** Solo la primera pieza: dónde apoyarla en el suelo (x, z) en m y su giro XYZ en grados. */
  suelo?: { x?: number; z?: number; rotacion?: Vec3 };
  nombre?: string;
}

export interface AjustesPieza {
  material?: string | null;
  motor?: ConfiguracionMotorCilindros | null;
  actuador?: ConfiguracionActuador | null;
  rueda?: ConfiguracionRueda | null;
}

/** Varios vehículos en memoria, cada uno con su `ModeloVehiculo` (deshacer incluido). Vive lo que vive el proceso del servidor. */
export class TallerSinPantalla {
  readonly catalogo: Catalogo;
  readonly def: BuscarDef;
  private readonly vehiculos = new Map<string, ModeloVehiculo>();
  private ultimo: string | null = null;

  constructor(catalogo: Catalogo = cargarCatalogo()) {
    this.catalogo = catalogo;
    this.def = catalogo.obtener;
  }

  // — Catálogo —

  listarPiezas() {
    return this.catalogo.datos.piezas.map((d) => ({ tipo: d.id, nombre: d.nombre, categoria: d.categoria, descripcion: d.descripcion }));
  }

  describirPieza(tipo: string) {
    const d = this.definicion(tipo);
    return {
      tipo: d.id,
      nombre: d.nombre,
      categoria: d.categoria,
      descripcion: d.descripcion,
      masa: d.masa,
      collider: d.collider,
      puntosUnion: d.puntosUnion,
      uniones: tipoUnionPara(d.categoria),
      stats: d.stats,
      energia: d.energia,
      accion: d.accion,
      material: d.material,
      materialesPermitidos: d.materialesPermitidos,
      combustible: d.combustible,
      motorCilindros: d.motorCilindros,
      transmision: d.transmision,
      actuador: d.actuador,
      rangosRueda: d.rangosRueda,
    };
  }

  // — Vehículos —

  crearVehiculo(nombre = 'Vehículo sin nombre', id?: string) {
    const clave = id ?? this.idLibre(nombre);
    if (this.vehiculos.has(clave)) throw new ErrorTaller(`Ya hay un vehículo «${clave}». Usa otro id o bórralo antes.`);
    this.vehiculos.set(clave, new ModeloVehiculo(grafoVacio(nombre)));
    this.ultimo = clave;
    return { vehiculo: clave, nombre };
  }

  listarVehiculos() {
    return [...this.vehiculos.entries()].map(([id, m]) => ({ vehiculo: id, nombre: m.vista.nombre, piezas: m.vista.piezas.length, activo: id === this.ultimo }));
  }

  borrarVehiculo(id: string) {
    if (!this.vehiculos.delete(id)) throw new ErrorTaller(`No hay ningún vehículo «${id}».`);
    if (this.ultimo === id) this.ultimo = null;
    return { borrado: id };
  }

  /** El modelo de un vehículo; sin id, el último creado o tocado. */
  modelo(id?: string): ModeloVehiculo {
    const clave = id ?? this.ultimo;
    if (clave === null) throw new ErrorTaller('No hay vehículo: crea uno con crear_vehiculo o abre un plano con importar_plano.');
    const m = this.vehiculos.get(clave);
    if (!m) throw new ErrorTaller(`No hay ningún vehículo «${clave}». Hay: ${[...this.vehiculos.keys()].join(', ') || 'ninguno'}.`);
    this.ultimo = clave;
    return m;
  }

  idActivo(id?: string): string {
    this.modelo(id);
    return (id ?? this.ultimo)!;
  }

  // — Armar —

  ponerPieza(vehiculo: string | undefined, o: OpcionesPoner) {
    const m = this.modelo(vehiculo);
    const g = m.grafo;
    this.definicion(o.tipo);
    let cand;
    if (g.piezas.length === 0) {
      if (o.en) throw new ErrorTaller('El vehículo está vacío: la primera pieza va al suelo (quita «en»).');
      cand = candidataEnSuelo(g, this.def, o.tipo, new Vector3(o.suelo?.x ?? 0, 0, o.suelo?.z ?? 0), o.suelo?.rotacion ?? [0, 0, 0]);
    } else {
      if (!o.en) throw new ErrorTaller('El vehículo ya tiene piezas: di en qué pieza y en qué punto libre engancharla («en»). ver_vehiculo lista los puntos libres.');
      const uid = this.uidDe(g, o.en.pieza);
      const libres = puntosLibres(g, this.def).filter((p) => p.pieza === uid);
      const objetivo = libres.find((p) => p.id === o.en!.punto);
      if (!objetivo) {
        throw new ErrorTaller(`El punto «${o.en.punto}» de ${o.en.pieza} no está libre o no existe. Libres: ${libres.map((p) => p.id).join(', ') || 'ninguno'}.`);
      }
      cand = candidataEnPunto(g, this.def, o.tipo, objetivo, o.giro ?? 0);
    }
    if (!cand) throw new ErrorTaller(`No se pudo colocar «${o.tipo}» ahí: no tiene un punto de unión que sirva.`);
    if (!cand.valida) throw new ErrorTaller(`No se puede colocar: ${cand.motivo ?? 'posición no válida'}.`);
    m.colocar(cand.pieza, cand.uniones, cand.controles);
    if (o.nombre && !m.nombrarPieza(cand.pieza.uid, o.nombre, this.def)) {
      m.deshacer();
      throw new ErrorTaller(`El nombre «${o.nombre}» no vale (vacío, de más de 24 caracteres o ya usado). No se colocó la pieza.`);
    }
    const grafo = m.vista;
    const d = this.def(o.tipo)!;
    return {
      uid: cand.pieza.uid,
      nombre: nombresDePiezas(grafo, this.def).get(cand.pieza.uid),
      posicion: cand.pieza.posicion,
      rotacion: cand.pieza.rotacion,
      uniones: cand.uniones.map((u) => `${u.a.pieza}.${u.a.punto} ↔ ${u.b.pieza}.${u.b.punto} (${u.tipo})`),
      controles: cand.controles.map((c) => c.accion),
      puntosLibres: puntosLibres(grafo as GrafoVehiculo, this.def)
        .filter((p) => p.pieza === cand!.pieza.uid)
        .map((p) => ({ punto: p.id, posicion: vec(p.posicion), normal: vec(p.normal), tipos: p.tipos })),
      pista: esConsumidor(d.id, this.def) ? 'Consume energía: cablea una batería con cablear.' : undefined,
    };
  }

  quitarPieza(vehiculo: string | undefined, pieza: string) {
    const m = this.modelo(vehiculo);
    const uid = this.uidDe(m.vista, pieza);
    m.quitar(uid);
    return { quitada: uid, sueltas: m.sueltas() };
  }

  /** Une dos puntos libres que ya coinciden (por ejemplo, para cerrar un anillo). La pieza nueva ya se une sola a todo lo que toca al ponerla. */
  unirPuntos(vehiculo: string | undefined, a: { pieza: string; punto: string }, b: { pieza: string; punto: string }) {
    const m = this.modelo(vehiculo);
    const g = m.grafo;
    const libres = puntosLibres(g, this.def);
    const pa = libres.find((p) => p.pieza === this.uidDe(g, a.pieza) && p.id === a.punto);
    const pb = libres.find((p) => p.pieza === this.uidDe(g, b.pieza) && p.id === b.punto);
    if (!pa || !pb) throw new ErrorTaller('Los dos puntos tienen que existir y estar libres (ver_vehiculo los lista).');
    const dist = pa.posicion.distanceTo(pb.posicion);
    if (dist > 0.01) throw new ErrorTaller(`Los puntos están a ${r3(dist)} m: solo se unen puntos que coinciden.`);
    if (pa.normal.dot(pb.normal) > -0.99) throw new ErrorTaller('Los puntos no se miran de frente (sus normales no son opuestas).');
    const tipo = pa.tipos.find((t) => pb.tipos.includes(t));
    if (!tipo) throw new ErrorTaller('Los puntos no admiten el mismo tipo de unión.');
    const u = { uid: nuevoUid(g, 'u'), tipo, a: { pieza: pa.pieza, punto: pa.id }, b: { pieza: pb.pieza, punto: pb.id } };
    m.unir(u);
    return { union: u.uid, tipo };
  }

  cablear(vehiculo: string | undefined, desde: string, hasta: string) {
    const m = this.modelo(vehiculo);
    const g = m.vista;
    const a = this.uidDe(g, desde);
    const b = this.uidDe(g, hasta);
    const ta = g.piezas.find((p) => p.uid === a)!.tipo;
    const tb = g.piezas.find((p) => p.uid === b)!.tipo;
    if (!esFuente(ta, this.def)) throw new ErrorTaller(`«${desde}» no es una fuente de energía (batería o generador).`);
    if (!esConsumidor(tb, this.def)) throw new ErrorTaller(`«${hasta}» no consume energía: no hace falta cable.`);
    const c = m.cablear(a, b);
    if (!c) throw new ErrorTaller('Ese cable ya existe.');
    return { cable: c.uid, desde: a, hasta: b };
  }

  asignarControl(vehiculo: string | undefined, pieza: string, accion: AccionControl, invertir = false) {
    if (!ACCIONES.includes(accion)) throw new ErrorTaller(`Acción desconocida. Valen: ${ACCIONES.join(', ')}.`);
    const m = this.modelo(vehiculo);
    const uid = this.uidDe(m.vista, pieza);
    m.asignarControl({ pieza: uid, accion, invertir });
    return { pieza: uid, controles: m.vista.controles.filter((c) => c.pieza === uid).map((c) => ({ accion: c.accion, invertir: c.invertir })) };
  }

  ajustarPieza(vehiculo: string | undefined, pieza: string, cambios: AjustesPieza) {
    const m = this.modelo(vehiculo);
    const uid = this.uidDe(m.vista, pieza);
    const p = m.vista.piezas.find((x) => x.uid === uid)!;
    const d = this.def(p.tipo)!;
    if (cambios.material != null) {
      const permitidos = d.materialesPermitidos ?? (d.material ? [d.material] : []);
      if (!materialBienFormado(cambios.material) || !permitidos.includes(cambios.material)) {
        throw new ErrorTaller(`Material no permitido en ${d.nombre}. Valen: ${permitidos.join(', ') || 'ninguno'}.`);
      }
    }
    if (cambios.motor != null && (!d.motorCilindros || !motorBienFormado(cambios.motor))) throw new ErrorTaller('Solo un motor de cilindros acepta «motor», con cilindros bien armados.');
    if (cambios.actuador != null && (!d.actuador || !actuadorBienFormado(cambios.actuador, d.actuador.recorrido))) {
      throw new ErrorTaller(d.actuador ? `Actuador mal armado: grupo 1–9 o null, modo alternar/mantener, reposo y activo dentro de ${d.actuador.recorrido.join(' a ')}.` : `${d.nombre} no es un actuador.`);
    }
    if (cambios.rueda != null && (!d.rangosRueda || !ruedaBienFormada(cambios.rueda, d.rangosRueda))) {
      throw new ErrorTaller(d.rangosRueda ? `Medida fuera de rango: radio ${d.rangosRueda.radioM.join('–')} m, ancho ${d.rangosRueda.anchoM.join('–')} m.` : `${d.nombre} no tiene medida ajustable.`);
    }
    const cambio = m.ajustarPieza(uid, cambios as Parameters<ModeloVehiculo['ajustarPieza']>[1]);
    return { pieza: uid, cambio, ahora: this.resumenPieza(m.vista as GrafoVehiculo, uid) };
  }

  nombrarPieza(vehiculo: string | undefined, pieza: string, nombre: string | null) {
    const m = this.modelo(vehiculo);
    const uid = this.uidDe(m.vista, pieza);
    if (!m.nombrarPieza(uid, nombre, this.def) && nombre !== null) throw new ErrorTaller(`El nombre «${nombre}» no vale (vacío, de más de 24 caracteres o ya usado).`);
    return { pieza: uid, nombre: nombresDePiezas(m.vista, this.def).get(uid) };
  }

  anclarBanco(vehiculo: string | undefined, pieza: string | null) {
    const m = this.modelo(vehiculo);
    const uid = pieza === null ? null : this.uidDe(m.vista, pieza);
    m.fijarAnclaBanco(uid);
    return { anclaBanco: m.vista.anclaBanco ?? null };
  }

  deshacer(vehiculo?: string) {
    const m = this.modelo(vehiculo);
    if (!m.puedeDeshacer()) throw new ErrorTaller('No hay nada que deshacer.');
    m.deshacer();
    return { piezas: m.vista.piezas.length };
  }

  // — Lógica (F5) —

  fijarLogica(vehiculo: string | undefined, texto: string) {
    const m = this.modelo(vehiculo);
    const g = m.grafo;
    const r = textoABloques(texto, g, this.def);
    if (!r.ok) return { ok: false as const, errores: r.errores };
    m.fijarLogica(r.logica);
    const problemas = validarLogica(r.logica, m.grafo, this.def);
    return { ok: true as const, bloques: r.logica.bloques.length, modos: r.logica.modos, problemas, texto: m.logica ? bloquesATexto(m.logica, m.grafo, this.def) : '' };
  }

  verLogica(vehiculo?: string) {
    const m = this.modelo(vehiculo);
    const l = m.logica;
    if (!l) return { texto: '', bloques: 0, problemas: [] };
    return { texto: bloquesATexto(l, m.grafo, this.def), bloques: l.bloques.length, modos: l.modos, problemas: validarLogica(l, m.grafo, this.def) };
  }

  // — Leer —

  verVehiculo(vehiculo?: string) {
    const m = this.modelo(vehiculo);
    const g = m.grafo;
    const libres = puntosLibres(g, this.def);
    return {
      vehiculo: this.idActivo(vehiculo),
      nombre: g.nombre,
      masaKg: r3(g.piezas.reduce((s, p) => s + (this.def(p.tipo) ? masaKg(this.def(p.tipo)!, p) : 0), 0)),
      piezas: g.piezas.map((p) => ({
        ...this.resumenPieza(g, p.uid),
        puntosLibres: libres.filter((x) => x.pieza === p.uid).map((x) => ({ punto: x.id, posicion: vec(x.posicion), normal: vec(x.normal), tipos: x.tipos })),
      })),
      uniones: g.uniones.map((u) => ({ uid: u.uid, tipo: u.tipo, a: `${u.a.pieza}.${u.a.punto}`, b: `${u.b.pieza}.${u.b.punto}` })),
      cables: g.cables.map((c) => ({ uid: c.uid, desde: c.desde, hasta: c.hasta })),
      controles: g.controles,
      sueltas: m.sueltas(),
      anclaBanco: g.anclaBanco ?? null,
      logica: g.logica ? { modos: g.logica.modos, bloques: g.logica.bloques.length } : null,
    };
  }

  /** La hoja de stats y el diagnóstico del taller (estimados sin simular, D-6): cada cifra con su unidad y qué la mueve; «—» con su motivo. */
  verStats(vehiculo?: string) {
    const g = this.modelo(vehiculo).grafo;
    const hoja = calcularHojaCarro(g, this.def);
    const diag = diagnosticarTaller(g, this.def, hoja);
    return {
      cifras: Object.values(hoja).map((c) => ({
        clave: c.clave,
        nombre: c.nombre,
        valor: c.valor === null ? '—' : Number(c.valor.toFixed(c.decimales)),
        unidad: c.unidad,
        motivo: c.motivo,
        queLaMueve: c.queLaMueve,
        mejorSi: c.mejorSi,
      })),
      diagnostico: { causantes: diag.causantes, marcadas: diag.marcadas, sinCifra: diag.sinCifra },
    };
  }

  // — Planos —

  exportarPlano(vehiculo?: string): string {
    return aTexto(this.modelo(vehiculo).grafo);
  }

  importarPlano(texto: string, id?: string) {
    let datos: unknown;
    try {
      datos = JSON.parse(texto);
    } catch {
      throw new ErrorTaller('El plano no es JSON válido.');
    }
    const r = leerGrafo(datos, (t) => this.def(t) !== undefined);
    if (!r.ok) throw new ErrorTaller(`No se pudo leer el plano: ${r.motivo}`);
    const clave = id ?? this.idLibre(r.grafo.nombre);
    this.vehiculos.set(clave, new ModeloVehiculo(r.grafo));
    this.ultimo = clave;
    return { vehiculo: clave, nombre: r.grafo.nombre, piezas: r.grafo.piezas.length, faltantes: r.faltantes, migrado: r.migrado, soloLectura: r.soloLectura, motivo: r.motivo, camposDescartados: r.camposDescartados };
  }

  // — Ayudas —

  private definicion(tipo: string): DefinicionPieza {
    const d = this.def(tipo);
    if (!d) throw new ErrorTaller(`No hay pieza «${tipo}» en el catálogo. listar_piezas da los tipos.`);
    return d;
  }

  /** Acepta el uid (`b1`) o el nombre de la pieza (`Bloque 1`, sin importar mayúsculas). */
  uidDe(g: Readonly<GrafoVehiculo>, pieza: string): string {
    if (g.piezas.some((p) => p.uid === pieza)) return pieza;
    const buscado = pieza.trim().toLowerCase();
    for (const [uid, nombre] of nombresDePiezas(g as GrafoVehiculo, this.def)) if (nombre.toLowerCase() === buscado) return uid;
    throw new ErrorTaller(`No hay pieza «${pieza}» en el vehículo. Usa su uid o su nombre (ver_vehiculo).`);
  }

  private resumenPieza(g: GrafoVehiculo, uid: string) {
    const p = g.piezas.find((x) => x.uid === uid)!;
    const d = this.def(p.tipo);
    return {
      uid: p.uid,
      nombre: nombresDePiezas(g, this.def).get(p.uid),
      tipo: p.tipo,
      posicion: p.posicion,
      rotacion: p.rotacion,
      masaKg: d ? r3(masaKg(d, p)) : null,
      ...(p.material ? { material: p.material } : {}),
      ...(p.actuador ? { actuador: p.actuador } : {}),
      ...(p.rueda ? { rueda: p.rueda } : {}),
      ...(p.motor ? { motor: p.motor } : {}),
      ...(d ? {} : { faltante: true }),
      puntos: d ? puntosEnVehiculo(d, p).length : 0,
    };
  }

  private idLibre(nombre: string): string {
    const base =
      nombre
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'vehiculo';
    let id = base;
    for (let n = 2; this.vehiculos.has(id); n++) id = `${base}-${n}`;
    return id;
  }
}
