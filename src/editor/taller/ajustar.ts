// Taller (editor-construccion), capa `ajustar`: el panel de Ajustar: motor, material, mecanismo, rueda, cilindro y escape, y lógica.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { esParametrica, parametrosEfectivos, parametrosPorDefecto, rangosDe } from '../../catalogo/parametricas/forma';
import type { GomaRueda, GrafoVehiculo, PiezaColocada, SentidoHelice } from '../../contratos/vehiculo';
import { colliderEscalado, medidasLocales, masaKg, volumenM3 } from '../../vehiculo/geometria';
import { estaSoldada, evaluarSoldadura, miembrosDe, resumenDe } from '../../vehiculo/soldadura';
import type { EstadoPanel } from '../../ui/panel-forma';
import type { EstadoPanelMotor, MaterialElegido } from '../../ui/panel-motor';
import { material as materialDe } from '../../catalogo/materiales';

/** F12 (`Materiales.md` «Con lo que toca»): el suelo de los terrenos de prueba (`src/mundo/escenarios.ts`: fricción 1, sin rebote). */
const SUELO_DE_PRUEBA = { nombre: 'el suelo', friccion: 1, rebote: 0 } as const;
import type { BarraMecanica, CambioConfig, CampoCilindro } from '../motor';
import { BARRAS_MECANICA, cambiarMecanica, datosPorDentro, detonacionesDeGrafo, rangoDeBarra, tieneTanqueCableado } from '../motor';
import { cambiarRueda, esRuedaAjustable, filasDeRueda, medidaActualDeRueda, mismaMedida, rangoDeRueda, type CampoRueda, conGoma, grafoConRueda } from '../rueda';
import { cambiarAjustePieza, filasAjustePieza, filasDeAjustePieza, grafoConPieza, marchaDePieza, tipoDeAjustePieza, type CampoAjustePieza } from '../ajuste-pieza';
import { ajusteDe, cambiarCilindro, configuracionDe, evaluarMotor, filasDeMaterial, filasDeMotor, fijarNumeroDeCilindros, grafoConMaterial, grafoConMotor, opcionesDeMaterial, puedeElegirMaterial, tipoDeAjuste } from '../motor';
import { cambiarActuador, decimalesDeActuador, filasDeActuador, grafoConActuador, mismaConfiguracion, pasoDeActuador, rpmMaxDeActuador, tambienMueve, unidadPosicion, type CambioActuador, type CampoPosicion } from '../actuador';
import { configuracionDeActuador } from '../../stats/mecanismo';
import { nombrePieza } from '../../contratos/nombres';
import { avisoDeActuador } from '../carga-actuador';
import { reconocerMecanismos } from '../../vehiculo/reconocer-mecanismos';
import type { PestanaConectar, PestanaModelar } from '../../contratos/seleccion';
import { TallerModelarConectar } from './modelar-conectar';
import type { HelicePieza } from '../../contratos/catalogo';
import type { Uid } from '../../contratos/comunes';
import type { BuscarDef } from '../../vehiculo/geometria';
import { clonarGrafo, nuevoUid } from '../../vehiculo/modelo';
import { conMedida } from '../../historial/nombres';
import type { DefinicionPieza } from '../../contratos/catalogo';
import { acotarHelice, heliceDePieza, sentidoDeHelice } from '../../catalogo/helice';
import { estadoHojaHelice, motoresDeHelice, motorMasCercano, PanelHelice, type CampoHelice } from '../../ui/panel-helice';
import { papelDeTransmision } from '../../catalogo/transmision-armada/piezas';
import { ajusteDeTransmision, configTrasCambio, nombreDeCambio, textoDeLargos, type CambioTransmision } from '../conectores/ajustes-transmision';
import { PanelAjusteTransmision } from '../../ui/panel-transmision';
import type { DanoDePrueba } from '../../contratos/dano';
import { danoDePruebaBienFormado } from '../../contratos/dano';
import { danoEnGrafo, grafoConDano, textoReparado } from '../../vehiculo/dano';
import { alCambiarDano, EVENTO_DANO_DE_PRUEBA, EVENTO_DESHACER_REPARAR, EVENTO_REPARAR, mostrarReparado, ponerElegidasConDano, restaurarPlacaDano, type DetalleReparar } from '../../ui/resumen-dano';

/**
 * BL-VR-16 (pedido de BL-T13-CIERRE-A): une la hélice `uid` con una bisagra al Motor eléctrico más cercano (su `eje` con la `base` del motor), como la traen los
 * planos de prueba: así recibe el par del motor, como una rueda. La pieza no se mueve. Si ya hay un motor unido a ella, o no hay ninguno, lo dice. Pura.
 */
export function unirHeliceAlMotor(grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): { ok: true; grafo: GrafoVehiculo; motor: Uid } | { ok: false; motivo: string } {
  const p = grafo.piezas.find((x) => x.uid === uid);
  if (!p || !heliceDePieza(p, def(p.tipo))) return { ok: false, motivo: 'elige una hélice' };
  if (motoresDeHelice(grafo, def, uid).length) return { ok: false, motivo: 'ya está unida a un motor' };
  const motor = motorMasCercano(grafo, def, uid);
  if (!motor) return { ok: false, motivo: 'no hay ningún Motor eléctrico en el vehículo: pon uno' };
  const dm = def(grafo.piezas.find((x) => x.uid === motor)!.tipo)!;
  const puntoMotor = dm.puntosUnion.find((x) => x.id === 'base') ?? dm.puntosUnion[0];
  if (!puntoMotor) return { ok: false, motivo: `${dm.nombre} no tiene dónde unirse` };
  const g = clonarGrafo(grafo);
  g.uniones.push({ uid: nuevoUid(g, 'u'), tipo: 'bisagra', a: { pieza: uid, punto: 'eje' }, b: { pieza: motor, punto: puntoMotor.id } });
  return { ok: true, grafo: g, motor };
}

/** BL-VR-18 (pedido al cierre): el nombre del paso al cambiar la hélice, con su medida: «Diámetro de la hélice 0,3 m», «Paso de la hélice 0,2 m». Pura. */
export function nombrePasoHelice(campo: CampoHelice, valorM: number): string {
  return conMedida(campo === 'diametroM' ? 'Diámetro de la hélice' : 'Paso de la hélice', valorM, 'm');
}

/** BL-VR-18: el nombre del paso al ajustar el escape o la cinta, con la medida nueva («Largo del péndulo 0,25 m», «Velocidad 1,5 m/s»). Pura. */
export function nombrePasoAjuste(d: DefinicionPieza, p: PiezaColocada, campo: CampoAjustePieza): string {
  const f = filasAjustePieza(d, p).find((x) => x.campo === campo);
  if (!f) return 'Ajustar pieza';
  return f.unidad === 'dientes' ? `${f.nombre} ${f.valor}` : conMedida(f.nombre, f.valor, f.unidad);
}

/** La hoja de la hélice de cada taller y lo que se arrastra (fuera de la clase: los campos de una capa se pisan si el constructor de la base ya sincroniza). */
/** F19: la sección de la transmisión de cada taller, por lo mismo. */
const PANELES_TRANSMISION = new WeakMap<object, PanelAjusteTransmision>();
const PANELES_HELICE = new WeakMap<object, { panel: PanelHelice; previa: HelicePieza | null; recorte: string | null }>();

export abstract class TallerAjustar extends TallerModelarConectar {
  constructor(...args: ConstructorParameters<typeof TallerModelarConectar>) {
    super(...args);
    // F13 (D-121, BL-T13-REPARAR): el daño de la prueba entra al grafo y «Reparar» lo quita, los dos como pasos del historial. Los eventos los manda la placa
    // del daño (`src/ui/resumen-dano.ts`), que solo sale con `?f13`: sin la bandera ningún evento llega y el taller no cambia.
    if (typeof window !== 'undefined') {
      window.addEventListener(EVENTO_DANO_DE_PRUEBA, (e) => this.recibirDano((e as CustomEvent<DanoDePrueba>).detail));
      window.addEventListener(EVENTO_REPARAR, (e) => this.repararDano((e as CustomEvent<DetalleReparar>).detail?.piezas ?? null));
      window.addEventListener(EVENTO_DESHACER_REPARAR, () => this.deshacerReparar());
    }
  }

  /** F13 (D-121): escribe el daño de la prueba que terminó en el grafo, como el paso «Daño de la prueba». Un daño mal armado se ignora. */
  recibirDano(dano: DanoDePrueba): boolean {
    if (!dano || !danoDePruebaBienFormado(dano).ok) return false;
    return this.modelo.aplicarDanoDePrueba(dano);
  }

  /** F13 (D-121, DA3–DA5): «Reparar» estas piezas (null = todo) como un paso del historial; la placa pasa a «Reparado: …» con «Deshacer». */
  repararDano(piezas: Uid[] | null): boolean {
    const r = this.modelo.reparar(piezas);
    if (!r) return false;
    const d = danoEnGrafo(this.modelo.grafo);
    mostrarReparado(textoReparado(r), piezas, grafoConDano(this.modelo.grafo), d.abolladas.length + d.rotas.length + (d.motores?.length ?? 0));
    return true;
  }

  /** «Deshacer» de la placa «Reparado»: deshace el último paso (el de reparar) y la placa vuelve a contar el daño. */
  private deshacerReparar(): void {
    this.modelo.deshacer();
    restaurarPlacaDano();
  }

  /** Las piezas elegidas que tienen daño (abolladas o tocadas por una unión rota): «Reparar lo elegido» en la placa. */
  protected elegidasConDano(): Uid[] {
    const g = this.modelo.grafo;
    const rotas = new Set(g.uniones.filter((u) => u.rota === true).flatMap((u) => [u.a.pieza, u.b.pieza]));
    return this.seleccion.filter((uid) => rotas.has(uid) || g.piezas.some((p) => p.uid === uid && (p.dano !== undefined || p.motorPropioRoto !== undefined)));
  }

  protected override alCambiarSeleccion(): void {
    super.alCambiarSeleccion();
    ponerElegidasConDano(this.elegidasConDano());
  }

  /** Lleva al panel lo que hay que mostrar con la herramienta y la elección de ahora. */
  protected sincronizarPanel(): void {
    ponerElegidasConDano(this.elegidasConDano());
    const dano = danoEnGrafo(this.modelo.grafo);
    alCambiarDano({ rotas: dano.rotas.length, abolladas: dano.abolladas.length, motores: dano.motores?.length ?? 0 });
    const h = this.herramienta?.tipo;
    const estado: EstadoPanel = { herramienta: h === 'pieza' || h === 'forma' || h === 'soldar' ? h : null, libre: this.libre, pasoLibreM: this.pasoLibreM, eje: this.eje, giro: null, forma: null, soldar: null, encaje: this.libre ? null : this.modoEncaje };
    const g = this.modelo.vista as GrafoVehiculo;
    if (h === 'pieza') {
      estado.giro = [...this.giroCandidata];
      // BL-T10-CIERRE (BL-F10-VIVO 4 y 7): «⇋ Espejo» en la hoja de colocar; al pegar una pieza, la hoja dice «Pegar · Aleta · Toca dónde va».
      estado.espejo = this.espejo;
      const copia = this.herramienta?.tipo === 'pieza' ? this.herramienta.copia : undefined;
      if (copia) estado.pegando = copia.nombre;
    }
    if (h === 'forma') {
      const e = this.piezaElegida();
      if (e) {
        estado.giro = [...e.p.rotacion];
        const d = e.d;
        const soldada = estaSoldada(g, e.p.uid);
        const rangos = rangosDe(d);
        if (d && rangos && !soldada) {
          const par = parametrosEfectivos(d, e.p.parametros);
          estado.forma = {
            nombre: d.nombre,
            ajustable: true,
            parametros: par,
            rangos,
            medidas: medidasLocales(colliderEscalado(d, e.p)),
            masaKg: masaKg(d, e.p),
            volumenM3: volumenM3(d, e.p),
          };
        } else if (d) {
          estado.forma = {
            nombre: d.nombre,
            ajustable: false,
            motivo: soldada ? 'Está soldada: ajusta su forma antes de soldar, o sepárala.' : `${d.nombre} no tiene forma ajustable: solo las piezas de estructura.`,
            parametros: parametrosPorDefecto(d),
            rangos: rangos ?? { escala: [1, 1], densidadKgM3: [1, 1], ahusado: [0, 0] },
            medidas: [0, 0, 0],
            masaKg: masaKg(d, e.p),
            volumenM3: volumenM3(d, e.p),
          };
        }
      }
    }
    if (h === 'soldar') {
      const ev = evaluarSoldadura(g, this.def, this.seleccion);
      const todas = new Set(this.seleccion.flatMap((u) => miembrosDe(g, u)));
      const resumen = resumenDe(g, this.def, [...todas]);
      estado.soldar = {
        elegidas: this.seleccion.length,
        piezas: todas.size,
        puede: ev.ok,
        yaSoldada: this.seleccion.some((u) => estaSoldada(g, u)),
        masaKg: resumen.masaKg,
        ...(!ev.ok && this.seleccion.length >= 2 ? { motivo: ev.motivo } : {}),
      };
    }
    // F9 (cierre de la tanda 3): la hoja muestra solo las pestañas que aplican a lo elegido, y Material pasa de Ajustar a Modelar · Forma.
    // F11 (BL-T11-HOJAS): con una pieza moldeable, las 4 pestañas de BL-P9 (Forma · Malla · Pincel · Caja); Malla, Pincel y Caja tapan Forma y Puntos.
    const pestanasModelar = this.pestanasHojaModelar();
    const hojaF11 = this.sincronizarModelarF11();
    if (hojaF11) estado.herramienta = null;
    estado.pestanasModelar = pestanasModelar;
    estado.pestanasConectar = this.sel.pestanas('conectar') as PestanaConectar[];
    if (estado.forma) {
      const e = this.piezaElegida();
      if (e?.d && puedeElegirMaterial(e.d)) {
        const opciones = opcionesDeMaterial(e.d).filter((o) => o.permitido).map((o) => {
          const m = materialDe(o.id);
          return this.materialConContacto
            ? { id: o.id as string, nombre: o.nombre, densidadKgM3: o.densidadKgM3, friccion: m?.friccion ?? null, rebote: m?.rebote ?? null }
            : { id: o.id as string, nombre: o.nombre };
        });
        estado.forma.material = { actual: e.p.material ?? e.d.material ?? opciones[0]?.id ?? '', opciones, ...(this.materialConContacto ? { contacto: { suelo: SUELO_DE_PRUEBA } } : {}) };
      }
    }
    this.panel.actualizar(estado);
    this.panelUnir.fijarPestanas(this.sel.pestanas('conectar') as PestanaConectar[]);
    this.panelEsc.actualizar(h === 'esculpir' && !hojaF11 ? { ...this.estadoEsculpir(), pestanasModelar } : null);
    this.panelUnir.actualizar(h === 'unir' ? this.estadoUnir() : null, h === 'unir' ? reconocerMecanismos(this.modelo.grafo, this.def) : []);
    this.panelBoceto.actualizar(h === 'boceto' ? this.estadoBoceto() : null);
    this.panelMotor.actualizar(this.estadoAjustar());
    // F6 (D-35): los motores que detonan se ven en amarillo o en rojo en la escena, también mientras se arrastra una barra.
    const elegida = this.piezaElegida();
    const previaDet = this.previaMecanica && elegida ? { uid: elegida.p.uid, config: this.previaMecanica.config } : null;
    this.escena.marcarDetonacion(detonacionesDeGrafo(this.modelo.grafo, this.def, previaDet));
    const sel = this.piezaElegida();
    this.piezaVista = h === 'ajustar' && sel ? structuredClone(sel.p) : null;
    this.sincronizarHelice();
    this.sincronizarTransmision();
    this.refrescarControles();
  }

  // ——— Ajustar · Transmisión (F19, D-174, `Transmision.md`) ———

  /** La sección del acople, la caja, el cardán o el diferencial, con Ajustar abierto sobre uno; si no, escondida. */
  protected sincronizarTransmision(): void {
    const e = this.piezaElegida();
    const abierta = this.herramienta?.tipo === 'ajustar' && !!e && papelDeTransmision(e.p.tipo) !== null;
    let panel = PANELES_TRANSMISION.get(this);
    if (!abierta) return panel?.actualizar(null);
    if (!panel) {
      if (typeof document === 'undefined') return;
      panel = new PanelAjusteTransmision(this.escena.lienzo.parentElement ?? document.body, (c) => this.ajustarTransmision(c));
      PANELES_TRANSMISION.set(this, panel);
    }
    panel.actualizar(ajusteDeTransmision(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid));
  }

  /** Un cambio de la hoja, en un paso de Deshacer; pulsar − o + varias veces seguidas cuenta como uno. Lo que se corre con él (una caja más corta, el cardán que se estira) va en el mismo paso y se dice. */
  protected ajustarTransmision(cambio: CambioTransmision): void {
    const e = this.piezaElegida();
    const antes = this.modelo.vista as GrafoVehiculo;
    const a = e && ajusteDeTransmision(antes, this.def, e.p.uid);
    if (!e || !a) return;
    const config = configTrasCambio(a, cambio);
    if (JSON.stringify(config ?? {}) === JSON.stringify(a.propia)) return;
    const { transmision: _antes, ...pieza } = structuredClone(e.p);
    const cual = 'campo' in cambio ? cambio.campo : cambio.que === 'marcha' ? String(cambio.marcha) : '';
    const seguidos = cambio.que === 'numero' || cambio.que === 'medida' || cambio.que === 'marcha';
    if (!this.modelo.aplicarConNombre(grafoConPieza(this.modelo.grafo, config ? { ...pieza, transmision: config } : pieza), nombreDeCambio(a, cambio), seguidos ? { grupo: `transmision:${e.p.uid}:${cambio.que}:${cual}` } : undefined)) return;
    const largos = textoDeLargos(antes, this.modelo.vista as GrafoVehiculo, this.def);
    if (largos) this.oyentes.alAviso(largos);
  }

  // ——— Ajustar · Hélice (F13, BL-VR-16, `Helice.md` HE3 y HE4) ———

  private datosHelice(): { panel: PanelHelice; previa: HelicePieza | null; recorte: string | null } | null {
    let d = PANELES_HELICE.get(this);
    if (!d) {
      if (typeof document === 'undefined') return null;
      const raiz = this.escena.lienzo.parentElement ?? document.body;
      const panel = new PanelHelice(
        raiz,
        { previsualizar: (k, v) => this.previsualizarHelice(k, v), aplicar: (k, v) => this.aplicarHelice(k, v), unirAlMotor: () => this.unirHeliceElegida(), sentido: (x) => this.aplicarSentidoHelice(x) },
        (uid) => {
          const p = this.modelo.vista.piezas.find((x) => x.uid === uid);
          return p ? this.escena.aPantalla(p.posicion) : null;
        },
      );
      d = { panel, previa: null, recorte: null };
      PANELES_HELICE.set(this, d);
    }
    return d;
  }

  /** La hoja de la hélice con Ajustar abierto sobre una hélice; si no, escondida. */
  protected sincronizarHelice(): void {
    const e = this.piezaElegida();
    const abierta = this.herramienta?.tipo === 'ajustar' && !!e?.d && !!heliceDePieza(e.p, e.d);
    const d = abierta || PANELES_HELICE.has(this) ? this.datosHelice() : null;
    if (!d) return;
    if (!abierta || !e) {
      d.previa = null;
      d.recorte = null;
      d.panel.actualizar(null);
      return;
    }
    if (d.previa && !this.modelo.grafo.piezas.some((x) => x.uid === e.p.uid)) d.previa = null;
    d.panel.actualizar(estadoHojaHelice(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid, d.previa, d.recorte));
  }

  /** Mientras se arrastra una barra: el empuje con el valor nuevo y el de antes, sin aplicar. */
  protected previsualizarHelice(campo: CampoHelice, valor: number): void {
    const e = this.piezaElegida();
    const d = this.datosHelice();
    const h = e ? heliceDePieza(e.p, e.d) : undefined;
    if (!e || !d || !h) return;
    d.previa = acotarHelice({ ...(d.previa ?? h), [campo]: valor }, h).helice;
    this.sincronizarHelice();
  }

  /** Aplica el diámetro o el paso como UN paso de deshacer. Fuera de rango se recorta y se avisa. */
  protected aplicarHelice(campo: CampoHelice, valor: number): void {
    const e = this.piezaElegida();
    const d = this.datosHelice();
    const h = e ? heliceDePieza(e.p, e.d) : undefined;
    if (!e || !d || !h) return;
    const r = acotarHelice({ ...(d.previa ?? h), [campo]: valor }, h);
    d.previa = null;
    d.recorte = r.recortada;
    if (r.recortada) this.oyentes.alAviso(r.recortada);
    if (r.helice.diametroM === h.diametroM && r.helice.pasoM === h.pasoM) return this.sincronizarHelice();
    const cambio: CampoHelice = r.helice.diametroM !== h.diametroM ? 'diametroM' : 'pasoM';
    this.modelo.aplicarConNombre(grafoConPieza(this.modelo.grafo, { ...structuredClone(e.p), helice: r.helice }), nombrePasoHelice(cambio, r.helice[cambio]));
  }

  /** BL-T13-ARREGLOS (resto de BL-VR-16): el sentido de giro de la hélice elegida, en un paso de deshacer («Sentido de la hélice»). */
  protected aplicarSentidoHelice(sentido: SentidoHelice): void {
    const e = this.piezaElegida();
    const h = e ? heliceDePieza(e.p, e.d) : undefined;
    if (!e || !h || sentidoDeHelice(e.p) === sentido) return;
    this.modelo.aplicarConNombre(grafoConPieza(this.modelo.grafo, { ...structuredClone(e.p), helice: { ...h, sentido } }), 'Sentido de la hélice');
  }

  /** «Unir al motor» (HE4): la bisagra con el Motor eléctrico más cercano, en un paso de deshacer. */
  protected unirHeliceElegida(): void {
    const e = this.piezaElegida();
    if (!e) return;
    const r = unirHeliceAlMotor(this.modelo.grafo, this.def, e.p.uid);
    if (!r.ok) return this.oyentes.alAviso(`No se puede unir: ${r.motivo}.`);
    this.modelo.aplicarConNombre(r.grafo, 'Unir hélice al motor');
    const nombre = this.def(r.grafo.piezas.find((x) => x.uid === r.motor)!.tipo)?.nombre ?? 'motor';
    this.oyentes.alAviso(`Hélice unida al ${nombre} con una bisagra: gira con él, como una rueda.`);
  }

  // ——— Ajustar: motor de cilindros y material (D-31, D-32, D-33) ———

  protected reiniciarAjustar(): void {
    this.cilindroSel = 0;
    this.previaMotor = null;
    this.materialMirado = null;
    this.materialPendiente = null;
    this.previaActuador = null;
    this.previaRueda = null;
    this.previaAjuste = null;
    this.avisoAjuste = null;
    this.piezaVista = null;
    this.filasUltimas = null;
  }

  /** Guarda qué le cambió a la pieza elegida con lo último que pasó en el modelo (aplicar, deshacer o rehacer): son las filas ▲▼ de «Último cambio». */
  protected registrarCambioAjuste(): void {
    if (this.herramienta?.tipo !== 'ajustar') return;
    const e = this.piezaElegida();
    const antes = this.piezaVista;
    if (!e?.d || !antes || antes.uid !== e.p.uid) {
      this.filasUltimas = null;
      return;
    }
    if (JSON.stringify(antes) === JSON.stringify(e.p)) return;
    this.previaMotor = null;
    this.previaActuador = null;
    this.previaRueda = null;
    this.previaAjuste = null;
    this.materialMirado = null;
    this.materialPendiente = null;
    const tipoCambio = tipoDeAjuste(e.d);
    this.filasUltimas =
      tipoCambio === 'motor'
        ? filasDeMotor(this.def, antes, e.p)
        : tipoCambio === 'actuador'
          ? filasDeActuador(e.d, antes, e.p)
          : tipoCambio === 'rueda'
            ? filasDeRueda(this.modelo.grafo, this.def, e.p.uid, medidaActualDeRueda(e.d, antes), medidaActualDeRueda(e.d, e.p))
            : tipoCambio === 'cilindro' || tipoCambio === 'escape' || tipoCambio === 'cinta'
              ? filasDeAjustePieza(this.modelo.grafo, this.def, antes, e.p)
              : filasDeMaterial(this.def, antes, e.p);
  }

  /** La pieza elegida con la configuración de motor o el material que se está mirando, sin aplicar. */
  protected piezaConPrevia(): PiezaColocada | null {
    const e = this.piezaElegida();
    if (!e?.d) return null;
    const mirado = this.materialPendiente ?? this.materialMirado;
    const g = this.modelo.grafo;
    if (this.previaRueda) return { ...structuredClone(e.p), rueda: { ...this.previaRueda } };
    if (this.previaAjuste && this.previaAjuste.uid === e.p.uid) return structuredClone(this.previaAjuste);
    if (this.previaActuador) {
      const r = grafoConActuador(g, this.def, e.p.uid, this.previaActuador);
      return r?.piezas.find((p) => p.uid === e.p.uid) ?? null;
    }
    if (this.previaMotor) {
      const r = grafoConMotor(g, this.def, e.p.uid, this.previaMotor.config);
      return r.grafo.piezas.find((p) => p.uid === e.p.uid) ?? null;
    }
    if (mirado) {
      const r = grafoConMaterial(g, this.def, e.p.uid, mirado === 'fabrica' ? null : mirado);
      return r.ok ? (r.grafo.piezas.find((p) => p.uid === e.p.uid) ?? null) : null;
    }
    return null;
  }

  protected estadoAjustar(): EstadoPanelMotor {
    const vacio: EstadoPanelMotor = { abierto: this.herramienta?.tipo === 'ajustar', pieza: null, filas: [], etiquetaVista: 'Ahora', material: null, motor: null, actuador: null, banco: null };
    const e = this.piezaElegida();
    if (!vacio.abierto || !e?.d) return vacio;
    const d = e.d;
    // F19: una pieza de la transmisión no elige material ni va al banco: todo lo suyo está en su sección.
    const deTransmision = d.piezaTransmision !== undefined;
    const tipo = deTransmision ? 'ninguno' : tipoDeAjuste(d);
    const previa = this.piezaConPrevia();
    const hayPrevia = previa !== null && JSON.stringify(previa) !== JSON.stringify(e.p);
    const filasDe = (a: PiezaColocada, b: PiezaColocada) =>
      tipo === 'motor'
        ? filasDeMotor(this.def, a, b)
        : tipo === 'actuador'
          ? filasDeActuador(d, a, b)
          : tipo === 'rueda'
            ? filasDeRueda(this.modelo.grafo, this.def, a.uid, medidaActualDeRueda(d, a), medidaActualDeRueda(d, b))
            : tipo === 'cilindro' || tipo === 'escape' || tipo === 'cinta'
              ? filasDeAjustePieza(this.modelo.grafo, this.def, a, b)
              : filasDeMaterial(this.def, a, b);
    const g = this.modelo.vista;
    const ancla = g.anclaBanco ? g.piezas.find((x) => x.uid === g.anclaBanco) : undefined;
    const estado: EstadoPanelMotor = {
      ...vacio,
      pieza: {
        nombre: d.nombre,
        tipo,
        nombreDePieza: {
          uid: e.p.uid,
          actual: nombrePieza(this.modelo.vista as GrafoVehiculo, e.p.uid, this.def),
          propio: e.p.nombre !== undefined,
          sub: tipo === 'actuador' && d.actuador ? `${d.nombre} · ${configuracionDeActuador(e.p, d.actuador).grupo === null ? 'sin tecla' : `tecla ${configuracionDeActuador(e.p, d.actuador).grupo}`}` : d.nombre,
        },
        ...(tipo === 'ninguno' ? { motivo: deTransmision ? 'Arriba, lo que eliges tú. Abajo, las medidas, que salen solas del motor.' : `${d.nombre} no tiene material, motor ni mecanismo que ajustar.` } : {}),
      },
      aviso: tipo === 'actuador' ? avisoDeActuador(this.modelo.vista as GrafoVehiculo, this.def, e.p.uid) : null,
      banco: deTransmision ? null : { anclada: g.anclaBanco === e.p.uid, otra: ancla && ancla.uid !== e.p.uid ? (this.def(ancla.tipo)?.nombre ?? null) : null },
      filas: tipo === 'ninguno' ? [] : hayPrevia ? filasDe(e.p, previa!) : (this.filasUltimas ?? filasDe(e.p, e.p)),
      etiquetaVista: hayPrevia ? 'Vista previa · antes de aplicar' : this.filasUltimas ? 'Último cambio' : 'Ahora',
    };
    if (tipo === 'motor') {
      const config = this.previaMotor?.config ?? configuracionDe(d, e.p);
      const ev = evaluarMotor(config);
      this.cilindroSel = Math.min(this.cilindroSel, Math.max(0, config.cilindros.length - 1));
      estado.motor = { cilindros: config.cilindros, elegido: this.cilindroSel, valida: ev.valida, ...(ev.motivo ? { motivo: ev.motivo } : {}), notas: [...(this.previaMotor?.notas ?? []), ...ev.notas] };
      // F6: «Por dentro» (curva, cifras, detonación y barras), con la de antes mientras se arrastra una barra.
      estado.pestanaMotor = this.pestanaMotor;
      if (this.pestanaMotor === 'por-dentro') {
        const aplicada = configuracionDe(d, e.p);
        const actual = this.previaMecanica?.config ?? aplicada;
        const datos = datosPorDentro(actual, { antes: this.previaMecanica ? aplicada : null, sinCombustible: !tieneTanqueCableado(this.modelo.grafo, this.def, e.p.uid) });
        const nivel = datos.detonacion.nivel;
        estado.porDentro = {
          datos,
          rangos: Object.fromEntries(BARRAS_MECANICA.map((b) => [b, rangoDeBarra(b, actual)])) as Record<BarraMecanica, ReturnType<typeof rangoDeBarra>>,
          previa: this.previaMecanica !== null,
          recortado: this.previaMecanica?.recortado ?? this.recorteMecanica ?? this.recortesAlCargar.get(e.p.uid) ?? null,
          colorEscena: nivel === 'fuerte' ? 'En rojo en la escena: detona fuerte.' : nivel === 'leve' ? 'En amarillo en la escena: detona un poco.' : 'Con su color de siempre en la escena.',
        };
      }
    }
    if (tipo === 'actuador' && d.actuador) {
      const config = this.previaActuador ?? configuracionDeActuador(e.p, d.actuador);
      estado.actuador = {
        unidad: unidadPosicion(d.actuador),
        recorrido: [...d.actuador.recorrido],
        paso: pasoDeActuador(d.actuador),
        decimales: decimalesDeActuador(d.actuador),
        grupo: config.grupo,
        modo: config.modo,
        reposo: config.reposo,
        activo: config.activo,
        tambienMueve: tambienMueve(this.modelo.vista as GrafoVehiculo, this.def, e.p, config),
        notas: [],
        // BL-MEC: la bisagra con motor puede girar sin tope (para una manivela).
        ...(rpmMaxDeActuador(d.actuador) > 0 ? { giro: { rpm: config.giro?.rpm ?? null, rpmMax: rpmMaxDeActuador(d.actuador) } } : {}),
      };
    }
    if (tipo === 'rueda' && esRuedaAjustable(d)) {
      const m = this.previaRueda ?? medidaActualDeRueda(d, e.p);
      const llantaPct = this.previaRueda?.llantaPct ?? medidaActualDeRueda(d, e.p).llantaPct;
      const todas = this.modelo.grafo.piezas.flatMap((p) => { const dp = this.def(p.tipo); return esRuedaAjustable(dp) ? [medidaActualDeRueda(dp, p).goma ?? 'serie'] : []; });
      const goma = m.goma ?? 'serie';
      estado.rueda = { goma, otrasConOtraGoma: todas.filter((g) => g !== goma).length, radioM: m.radioM, anchoM: m.anchoM, llantaPct, radio: rangoDeRueda(d, 'radioM'), ancho: rangoDeRueda(d, 'anchoM'), llanta: rangoDeRueda(d, 'llantaPct') };
    }
    if (tipo === 'cilindro' || tipo === 'escape' || tipo === 'cinta') {
      const marcha = tipo === 'escape' ? marchaDePieza(d, this.previaAjuste?.uid === e.p.uid ? this.previaAjuste : e.p) : null;
      estado.ajustes = {
        ...(marcha ? { marcha } : {}),
        filas: filasAjustePieza(d, this.previaAjuste?.uid === e.p.uid ? this.previaAjuste : e.p),
        aviso: this.avisoAjuste,
        nota:
          tipo === 'cilindro'
            ? 'La carrera y la biela las da la manivela y la biela que uniste; aquí se ajusta el cilindro. Pruébalo en el banco.'
            : tipo === 'cinta'
              ? 'Lo que se apoya en la cinta va hacia la velocidad de la lona; llega si la fricción alcanza. Negativa corre al revés (atrás).'
              : 'El escape avanza un diente por período del péndulo. Pruébalo en el banco: ahí se ve el período en s.',
      };
    }
    if (tipo === 'material' || tipo === 'motor' || tipo === 'rueda' || tipo === 'cilindro' || tipo === 'escape') {
      const opciones = opcionesDeMaterial(d);
      const puedeElegir = puedeElegirMaterial(d);
      const deFabrica = d.material ? (materialDe(d.material)?.nombre ?? d.material) : '—';
      const pendiente = this.materialPendiente ?? this.materialMirado;
      const nota = !puedeElegir
        ? `Esta pieza viene en ${deFabrica.toLowerCase()} y no admite otro material.`
        : esParametrica(d) && e.p.material
          ? 'Con material elegido, la masa usa la densidad del material: el deslizador de densidad de «Forma» no cuenta.'
          : undefined;
      estado.material = { elegido: e.p.material ?? 'fabrica', pendiente, opciones, deFabrica, puedeElegir, ...(nota ? { nota } : {}) };
    }
    return estado;
  }

  // ——— Ajustar: mecanismos (D-39) y banco (D-44) ———

  /** Mientras se arrastra un deslizador de reposo o activo: se ve el antes y después y el mecanismo, sin aplicar. */
  protected previsualizarPosicion(campo: CampoPosicion, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d?.actuador) return;
    this.previaActuador = cambiarActuador(e.d, e.p, { [campo]: valor }).config;
    this.sincronizarPanel();
  }

  /** Aplica un cambio de grupo, modo, reposo o activo como UN paso de deshacer. Un valor fuera del recorrido se recorta y se avisa. */
  protected aplicarActuador(cambio: CambioActuador): void {
    const e = this.piezaElegida();
    this.previaActuador = null;
    if (!e?.d?.actuador) return this.sincronizarPanel();
    const r = cambiarActuador(e.d, e.p, cambio);
    for (const n of r.notas) this.oyentes.alAviso(n);
    if (!mismaConfiguracion(configuracionDeActuador(e.p, e.d.actuador), r.config) || !e.p.actuador) {
      if (!this.modelo.fijarActuador(e.p.uid, r.config)) this.sincronizarPanel();
    } else this.sincronizarPanel();
  }

  // ——— Ajustar: radio y ancho de la rueda (D-43) ———

  /** Mientras se arrastra un deslizador de radio o de ancho: se ven las cifras de antes y después, sin aplicar. */
  protected previsualizarRueda(campo: CampoRueda, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || !esRuedaAjustable(e.d)) return;
    this.previaRueda = cambiarRueda(e.d, e.p, campo, valor).config;
    this.sincronizarPanel();
  }

  /** Aplica el radio o el ancho como UN paso de deshacer. Un valor fuera de rango se recorta y se avisa en el panel. */
  protected aplicarRueda(campo: CampoRueda, valor: number): void {
    const e = this.piezaElegida();
    const base = this.previaRueda;
    this.previaRueda = null;
    if (!e?.d || !esRuedaAjustable(e.d)) return this.sincronizarPanel();
    // Si el deslizador ya movió el otro campo en la vista previa, se parte de ahí: no se pierde.
    const pieza = base ? { ...e.p, rueda: base } : e.p;
    const r = cambiarRueda(e.d, pieza, campo, valor);
    if (r.aviso) this.oyentes.alAviso(r.aviso);
    if (mismaMedida(r.config, medidaActualDeRueda(e.d, e.p))) return this.sincronizarPanel();
    if (!this.modelo.fijarRueda(e.p.uid, r.config)) this.sincronizarPanel();
  }

  /** F24, H12: la goma de la rueda elegida o, con `todas`, de todas las ruedas del vehículo. UN paso de deshacer. */
  protected ponerGoma(goma: GomaRueda, todas: boolean): void {
    const e = this.piezaElegida();
    this.previaRueda = null;
    if (!e?.d || !esRuedaAjustable(e.d)) return this.sincronizarPanel();
    let g = this.modelo.grafo;
    for (const p of this.modelo.grafo.piezas) {
      const d = this.def(p.tipo);
      if (!esRuedaAjustable(d) || (!todas && p.uid !== e.p.uid)) continue;
      const antes = medidaActualDeRueda(d, p);
      if ((antes.goma ?? 'serie') !== goma) g = grafoConRueda(g, p.uid, conGoma(antes, goma));
    }
    if (g === this.modelo.grafo || !this.modelo.aplicarConNombre(g, goma === 'deportiva' ? 'Llanta deportiva' : 'Llanta de serie')) this.sincronizarPanel();
  }

  /** F6: mientras se arrastra un deslizador del cilindro o del escape: las cifras de antes y después, sin aplicar. */
  protected previsualizarAjuste(campo: CampoAjustePieza, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || !tipoDeAjustePieza(e.d)) return;
    const base = this.previaAjuste?.uid === e.p.uid ? this.previaAjuste : e.p;
    this.previaAjuste = cambiarAjustePieza(e.d, base, campo, valor).pieza;
    this.sincronizarPanel();
  }

  /** F6: aplica un valor del cilindro (por `fijarMotor`) o del escape como UN paso de deshacer. Fuera de rango se recorta y se avisa. */
  protected aplicarAjuste(campo: CampoAjustePieza, valor: number): void {
    const e = this.piezaElegida();
    const base = this.previaAjuste?.uid === e?.p.uid ? this.previaAjuste : null;
    this.previaAjuste = null;
    if (!e?.d) return this.sincronizarPanel();
    const tipo = tipoDeAjustePieza(e.d);
    if (!tipo) return this.sincronizarPanel();
    const r = cambiarAjustePieza(e.d, base ?? e.p, campo, valor);
    this.avisoAjuste = r.aviso ?? null;
    if (r.aviso) this.oyentes.alAviso(r.aviso);
    if (tipo === 'cilindro') {
      if (!r.pieza.motor || !this.modelo.fijarMotor(e.p.uid, r.pieza.motor)) this.sincronizarPanel();
      return;
    }
    if (tipo === 'cinta' ? JSON.stringify(r.pieza.cinta) === JSON.stringify(e.p.cinta) : JSON.stringify(r.pieza.escape) === JSON.stringify(e.p.escape)) return this.sincronizarPanel();
    this.modelo.aplicarConNombre(grafoConPieza(this.modelo.grafo, r.pieza), nombrePasoAjuste(e.d, r.pieza, campo));
  }

  /** Ancla la pieza elegida a la mesa del banco de pruebas, o la suelta. Un solo paso de deshacer; reemplaza a la que estuviera anclada. */
  protected anclarAlBanco(si: boolean): void {
    const e = this.piezaElegida();
    if (!e?.d) return;
    if (!this.modelo.fijarAnclaBanco(si ? e.p.uid : null)) return this.sincronizarPanel();
    this.oyentes.alAviso(si ? `${e.d.nombre} anclada a la mesa del banco.` : `${e.d.nombre} ya no está anclada al banco.`);
  }

  protected previsualizarCampoMotor(i: number, campo: CampoCilindro, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    this.previaMotor = cambiarCilindro(configuracionDe(e.d, e.p), i, campo, valor);
    this.sincronizarPanel();
  }

  protected aplicarConfigMotor(c: CambioConfig): void {
    const e = this.piezaElegida();
    this.previaMotor = null;
    if (!e?.d) return this.sincronizarPanel();
    const r = grafoConMotor(this.modelo.grafo, this.def, e.p.uid, c.config);
    for (const n of c.notas) this.oyentes.alAviso(n);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      return this.sincronizarPanel();
    }
    const a = ajusteDe(r.grafo, e.p.uid);
    if (!a || !this.modelo.fijarMotor(e.p.uid, a.motor)) this.sincronizarPanel();
  }

  /** F6: mientras se arrastra una barra de «Por dentro»: la curva de antes y la de ahora, sin aplicar. */
  protected previsualizarMecanica(barra: BarraMecanica, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    this.previaMecanica = cambiarMecanica(configuracionDe(e.d, e.p), barra, valor);
    this.sincronizarPanel();
  }

  /** F6: aplica una barra de «Por dentro» como UN paso de deshacer (por `ModeloVehiculo.fijarMotor`). Un valor fuera de rango se recorta y se avisa. */
  protected aplicarMecanica(barra: BarraMecanica, valor: number): void {
    const e = this.piezaElegida();
    this.previaMecanica = null;
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return this.sincronizarPanel();
    const c = cambiarMecanica(configuracionDe(e.d, e.p), barra, valor);
    this.recorteMecanica = c.recortado ?? null;
    this.recortesAlCargar.delete(e.p.uid);
    if (JSON.stringify(c.config.mecanica) === JSON.stringify(configuracionDe(e.d, e.p).mecanica)) {
      if (c.recortado) this.oyentes.alAviso(c.recortado);
      return this.sincronizarPanel();
    }
    this.aplicarConfigMotor(c);
  }

  protected aplicarCampoMotor(i: number, campo: CampoCilindro, valor: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    this.aplicarConfigMotor(cambiarCilindro(configuracionDe(e.d, e.p), i, campo, valor));
  }

  protected fijarCilindros(n: number): void {
    const e = this.piezaElegida();
    if (!e?.d || tipoDeAjuste(e.d) !== 'motor') return;
    const c = fijarNumeroDeCilindros(configuracionDe(e.d, e.p), n);
    if (c.config.cilindros.length === configuracionDe(e.d, e.p).cilindros.length) {
      for (const nota of c.notas) this.oyentes.alAviso(nota);
      return this.sincronizarPanel();
    }
    // El cilindro nuevo queda elegido; al quitar, el último que queda.
    this.cilindroSel = n > configuracionDe(e.d, e.p).cilindros.length ? c.config.cilindros.length - 1 : Math.min(this.cilindroSel, c.config.cilindros.length - 1);
    this.aplicarConfigMotor(c);
  }

  /** Con el ratón o el teclado se aplica de una vez; con un dedo, el primer toque muestra la vista previa y el segundo (o «Aplicar») la aplica. */
  protected elegirMaterial(m: MaterialElegido, confirmar: boolean): void {
    if (!confirmar && this.materialPendiente !== m) {
      this.materialPendiente = m;
      return this.sincronizarPanel();
    }
    this.aplicarMaterial(m);
  }

  protected aplicarMaterial(m: MaterialElegido): void {
    const e = this.piezaElegida();
    this.materialPendiente = null;
    this.materialMirado = null;
    if (!e?.d) return this.sincronizarPanel();
    const r = grafoConMaterial(this.modelo.grafo, this.def, e.p.uid, m === 'fabrica' ? null : m);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      return this.sincronizarPanel();
    }
    const a = ajusteDe(r.grafo, e.p.uid);
    if (!a) return this.sincronizarPanel();
    const cambio: { material: typeof a.material; motor?: typeof a.motor } = { material: a.material };
    if (a.motor || e.p.motor) cambio.motor = a.motor;
    if (this.modelo.ajustarPieza(e.p.uid, cambio)) this.oyentes.alAviso(`${e.d.nombre}: material ${m === 'fabrica' ? 'de fábrica' : (materialDe(m)?.nombre.toLowerCase() ?? m)}.`);
    else this.sincronizarPanel();
  }
}
