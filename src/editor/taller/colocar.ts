// Taller (editor-construccion), capa `colocar`: puntero, candidata, encaje a la superficie, aplicar y el teclado del taller (`procesar`), giros de la candidata.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import { Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { EncajeEnMano, GuiaEncaje } from '../../contratos/conectores';
import { GIRO_MANO_GRADOS } from '../../contratos/conectores';
import type { SuperficieBajoPuntero } from '../../contratos/seleccion';
import type { DiferenciaStats } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { PUNTO_LIBRE } from '../../contratos/vehiculo';
import { esConsumidor, esFuente } from '../../energia/red';
import { diferenciaGrafos } from '../../stats/calculo';
import type { PuntoEnVehiculo } from '../../vehiculo/geometria';
import type { Candidata } from '../candidata';
import { candidataEnPunto, candidataEnSuelo, grafoCon, grafoConCable, puntoBajo, puntosLibres } from '../candidata';
import type { LuzConector, PunteroMano, ResultadoMano } from '../conectores/mano';
import { grafoConMano, type CandidataMano } from '../conectores/candidatas';
import { ManoEncaje } from '../conectores/mano';
import { nombreCortoDe, nombreCortoDeTipo } from '../conectores/nombres';
import { conectoresPuestos, type CaraPuesta } from '../conectores/puestos';
import type { CandidataEncaje, ModoEncaje } from '../encaje-superficie';
import { deslizarSobreCara, encajar, superficieBajoRayo, superficieDePunto } from '../encaje-superficie';
import { fantasmaGemelo } from '../simetria';
import type { EjeGiro } from '../giro';
import { EJES_GIRO, girarPieza, sumarGiro } from '../giro';
import { candidataLibre } from '../libre';
import { sinSitioParaMotores } from '../motor-propio';
import { configuracionInicial } from '../actuador';
import { nombrePieza } from '../../contratos/nombres';
import { BOTONES_VISTA } from '../../contratos/entrada';
import { normalizarGrados } from '../../vehiculo/geometria';
import { ACCION_DE_EJE, VISTA_DE_BOTON, MOVIMIENTO_TOQUE_PX, DURACION_TOQUE_MS, eleccionTrasColocar, extrasDeHoja } from './tipos';
import type { HojaDeAntes, VistaPrevia } from './tipos';
import { TallerMano } from '../conectores/taller-mano';

/** F16: la pantalla de la mano y lo que muestra (los exporta la capa de la mano). */
export type { PantallaMano, VistaMano } from '../conectores/taller-mano';

export abstract class TallerColocar extends TallerMano {
  // ——— Puntero ———

  protected alBajar(e: PointerEvent): void {
    this.punteros.add(e.pointerId);
    // Un dedo que arrastra un asa del gizmo no es un toque (la escena empieza el arrastre antes).
    if (this.gizmo.arrastrando) return void (this.abajo = null);
    this.ultimoTipoPuntero = e.pointerType;
    this.abajo = this.punteros.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  }

  protected alMover(e: PointerEvent): void {
    this.ultimoTipoPuntero = e.pointerType;
    if (e.pointerType === 'mouse') this.ultimoCursor = { x: e.clientX, y: e.clientY };
    if (!this.activo || e.pointerType !== 'mouse' || this.punteros.size > 0) return;
    // F17: la pieza que puso la guía espera en su lugar; no sigue al ratón hasta que se arrastre o se haga clic en otro lado.
    if (this.guiada) return;
    if (this.cursorQuieto && Math.hypot(e.clientX - this.cursorQuieto.x, e.clientY - this.cursorQuieto.y) <= MOVIMIENTO_TOQUE_PX) return;
    this.cursorQuieto = null;
    if (this.montando) return this.apuntarMontaje(e.clientX, e.clientY);
    this.apuntar(e.clientX, e.clientY);
  }

  protected alSubir(e: PointerEvent): void {
    this.punteros.delete(e.pointerId);
    const a = this.abajo;
    this.abajo = null;
    if (!this.activo || !a || a.id !== e.pointerId) return;
    const movido = Math.hypot(e.clientX - a.x, e.clientY - a.y);
    const duro = performance.now() - a.t;
    // Si fue arrastre (girar la cámara) o fue largo, es ambiguo: no se coloca nada.
    if (movido > MOVIMIENTO_TOQUE_PX || duro > DURACION_TOQUE_MS) return;
    // El editor de lógica pidió una pieza (la salida de una regla): este toque es suyo y no cambia el vehículo.
    if (this.pedidoPieza) {
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      this.pedidoPieza(imp?.pieza ?? null);
      return;
    }
    // F6: montar un ensamble (un clic monta si encaja; un toque muestra dónde y se monta con «Montar») y «+ Punto» al guardarlo.
    if (this.montando) {
      this.apuntarMontaje(e.clientX, e.clientY);
      if (e.pointerType === 'mouse') this.montarEnsambleAhora();
      return;
    }
    if (this.guardando?.eligiendoPunto) return this.tocarPuntoEnsamble(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'boceto') return this.tocarBoceto(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'unir') {
      // BL-MEC: elegir las piezas y el giro no cambia el vehículo; se aplica con «Unir» o Enter.
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      // F9: Conectar abierto desde una pieza elegida (sin base todavía): tocar otra pieza las une como en «Unir» de la barra, con la elegida de base.
      const s = this.sel.seleccion;
      if (imp && !this.unirH.tieneBase && s.tipo === 'pieza' && imp.pieza !== s.pieza) {
        // BL-T9-CIERRE (BL-F9-VIVO 5): con una B que ya está unida a la A no se suelta nada: se dice por qué y la A sigue elegida con Conectar abierto.
        const g = this.modelo.grafo;
        const ya = g.uniones.find((u) => (u.a.pieza === s.pieza && u.b.pieza === imp.pieza) || (u.a.pieza === imp.pieza && u.b.pieza === s.pieza));
        if (ya) {
          this.oyentes.alAviso(`${nombrePieza(g, s.pieza, this.def)} y ${nombrePieza(g, imp.pieza, this.def)} ya están unidas: toca otra pieza para unirla a ${nombrePieza(g, s.pieza, this.def)}.`);
          this.sincronizarUnir();
          return;
        }
        this.sel.elegir({ tipo: 'varias', piezas: [s.pieza, imp.pieza] });
        const r = this.aplicarAccion('unir');
        if (!r.ok) {
          // No se pudo preparar la unión (el motivo ya se avisó): vuelve la A sola con Conectar abierto.
          this.sel.elegir({ tipo: 'pieza', pieza: s.pieza });
          this.sel.abrirHerramienta('conectar', 'unir');
        }
        this.sincronizarUnir();
        return;
      }
      this.unirH.tocar(this.modelo.grafo, this.def, imp);
      this.sincronizarUnir();
      return;
    }
    if (this.herramienta?.tipo === 'forma' || this.herramienta?.tipo === 'soldar' || this.herramienta?.tipo === 'esculpir' || this.herramienta?.tipo === 'ajustar') {
      // Elegir piezas no cambia el vehículo: se aplica con el primer toque o clic, también en táctil.
      this.tocarSeleccion(e.clientX, e.clientY);
      return;
    }
    if (!this.herramienta) {
      // F9: sin herramienta, un toque corto elige la pieza (Mayús + clic o «Elegir más» la suman); en el suelo vacío suelta la selección.
      const imp = this.escena.raycastPiezas(e.clientX, e.clientY);
      this.sel.tocarPieza(imp?.pieza ?? null, { sumar: e.shiftKey });
      if (imp) this.escena.enfocar(this.cajaDe(this.seleccion), false);
      return;
    }
    if (this.guiada) {
      // F17: un clic o un toque en ella (o en el motor) la deja ahí; en otro lado, se va a donde se tocó y espera.
      if (this.tocaLaGuiada(e.clientX, e.clientY)) this.aplicar(e.pointerType === 'mouse' ? 'raton' : 'toque');
      else this.apuntar(e.clientX, e.clientY);
      return;
    }
    if (e.pointerType === 'mouse') {
      // Un clic sin mover el ratón después de elegir con el teclado pone la pieza donde se ve.
      if (!this.cursorQuieto || !this.candidata) this.apuntar(e.clientX, e.clientY);
      this.aplicar('raton');
      return;
    }
    // Táctil: un toque muestra la candidata y su vista previa; se confirma con «Colocar» o tocando lo mismo otra vez.
    // Elegir la fuente de un cable no cambia el vehículo: se aplica con el primer toque.
    const antes = this.claveCandidata();
    this.apuntar(e.clientX, e.clientY);
    if (this.herramienta?.tipo === 'cable' && !this.origenCable && this.destinoCable) return this.aplicar('toque');
    if (antes !== null && antes === this.claveCandidata()) this.aplicar('toque');
  }

  protected claveCandidata(): string | null {
    if (this.candidata) return `${this.candidata.pieza.tipo}@${this.candidata.pieza.posicion.join(',')}`;
    if (this.destinoCable) return `cable@${this.destinoCable}`;
    return null;
  }

  /** Calcula la candidata en ese punto de la pantalla y su vista previa. */
  apuntar(x: number, y: number): void {
    const h = this.herramienta;
    if (!h) return;
    if (this.conEncaje) return this.mostrarMano(this.mano!.apuntar(this.punteroEn(x, y)));
    const g = this.modelo.grafo;
    const imp = this.escena.raycastPiezas(x, y);
    if (h.tipo === 'cable') {
      this.fijarDestinoCable(imp?.pieza ?? null);
      return;
    }
    if (h.tipo !== 'pieza') return;
    let c: Candidata | null = null;
    if (this.libre) {
      // F18 (D-165): sin nada debajo, el suelo: ahí queda suelta.
      const suelo = imp || (this.mesa && g.piezas.length > 0) ? null : this.escena.raycastSuelo(x, y);
      this.ultimoApunte = { impacto: imp ? { pieza: imp.pieza, punto: imp.punto, normal: imp.normal } : null, suelo };
      c = this.candidataLibreAhora(h.id);
    } else if (imp) {
      if (this.encajeActivo()) {
        // F10 (D-90): la cara real bajo el puntero (malla esculpida o cortada, no la caja).
        const sup = superficieBajoRayo(g, this.def, this.escena.rayoPantalla(x, y));
        this.superficie = sup;
        c = sup ? encajar(g, this.def, h.id, sup, this.giroNormal, extrasDeHoja(h)) : null;
      }
      const p = c ? null : puntoBajo(g, this.def, imp.pieza, imp.punto, imp.normal);
      if (p) {
        const libres = puntosLibres(g, this.def);
        this.indicePunto = libres.findIndex((q) => q.pieza === p.pieza && q.id === p.id);
        c = candidataEnPunto(g, this.def, h.id, p, this.giroCandidata, extrasDeHoja(h));
      }
    } else {
      const s = this.escena.raycastSuelo(x, y);
      this.ultimoApunte = { impacto: null, suelo: s };
      if (s) c = candidataEnSuelo(g, this.def, h.id, s, this.giroCandidata, extrasDeHoja(h));
    }
    this.fijarCandidata(c);
  }

  protected candidataLibreAhora(tipo: string): Candidata | null {
    const a = this.ultimoApunte;
    if (!a) return null;
    return candidataLibre(this.modelo.grafo, this.def, tipo, this.giroCandidata, a.impacto, a.suelo, this.extrasCopia(), { pasoM: this.pasoLibreM });
  }

  protected fijarCandidata(c: Candidata | null): void {
    this.candidata = c;
    this.destinoCable = null;
    if (!c) {
      this.escena.mostrarFantasma(null, undefined, false);
      this.escena.mostrarGemela(null, undefined, false);
      this.escena.mostrarApoyo(null);
      this.oyentes.alVistaPrevia(null);
      this.publicarMano();
      this.refrescar();
      return;
    }
    this.escena.mostrarFantasma(c.pieza, this.def(c.pieza.tipo), c.valida);
    // La lectura sin copia: aquí no se cambia el grafo, y copiarlo en cada movimiento del dedo costaría más que el encaje.
    const g = this.modelo.vista as GrafoVehiculo;
    // F10 (D-92, `Simetria.md` SM3): con el espejo, el fantasma gemelo del otro lado (nada si la pieza cruza X = 0).
    // F17: ahí va también el pistón que la biela corre por su cilindro (en la mesa no hay espejo).
    const corrida = (c as CandidataMano).mueve?.piezas[0];
    if (corrida) this.escena.mostrarGemela(corrida, this.def(corrida.tipo), c.valida);
    else this.escena.mostrarGemela(this.espejo ? fantasmaGemelo(g, this.def, c.pieza) : null, this.def(c.pieza.tipo), c.valida);
    // F10 (D-90, `EncajeSuperficie.md` ES2): el disco de apoyo y la normal de la cara donde se apoya.
    const apoyo = (c as CandidataEncaje).encaje?.superficie;
    this.escena.mostrarApoyo(apoyo ? { punto: apoyo.punto, normal: apoyo.normal } : null);
    if (this.conMano) {
      // F16: la barra de la mano dice qué va a pasar; la tarjeta de antes no sale.
      this.oyentes.alVistaPrevia(null);
      this.publicarMano();
      this.refrescar();
      return;
    }
    const v: VistaPrevia = {
      titulo: `${this.herramienta?.tipo === 'pieza' && this.herramienta.copia ? 'Pegar' : 'Colocar'} ${this.def(c.pieza.tipo)?.nombre ?? c.pieza.tipo}`,
      diferencia: diferenciaGrafos(g, grafoCon(g, c), this.def),
      valida: c.valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (c.motivo) v.motivo = c.motivo;
    const nota = this.notaDe(c);
    if (nota) v.nota = nota;
    if ((c as CandidataEncaje).encaje) v.ayuda = 'Sigue la cara · Flechas: desliza 0,125 m · R gira 15° sobre la normal · Alt: grilla · Intro coloca · Esc cancela';
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  // ——— Encaje a la superficie (F10, D-90) ———

  protected encajeActivo(): boolean {
    return this.encaje === 'superficie' && !this.altGrilla && !this.libre;
  }

  /** Cómo se apoya la pieza que se coloca: en la superficie real o en la grilla (el selector «Superficie | Grilla» de la hoja de colocar). */
  get modoEncaje(): ModoEncaje {
    return this.encajeActivo() ? 'superficie' : 'grilla';
  }

  /** Hay una pieza por colocar apoyada en una superficie: las flechas la deslizan por la cara (el cierre lo pasa a `entrada.fijarHaySeleccion`). */
  get hayCandidataEnSuperficie(): boolean {
    if (this.conEncaje) return !!this.candidata;
    return this.herramienta?.tipo === 'pieza' && this.encajeActivo() && !!this.superficie && !!(this.candidata as CandidataEncaje | null)?.encaje;
  }

  /** Elige «Superficie» o «Grilla» (en la sesión) y recalcula el fantasma donde está el puntero. */
  ponerEncaje(modo: ModoEncaje): void {
    if (this.encaje === modo) return;
    this.encaje = modo;
    this.reapuntar();
    this.sincronizarPanel();
  }

  /** F10 (D-92): el espejo se encendió o se apagó; el fantasma gemelo sigue al de la pieza que se coloca. */
  ponerEspejo(si: boolean): void {
    if (this.espejo === si) return;
    this.espejo = si;
    this.fijarCandidata(this.candidata);
    if (this.herramienta?.tipo === 'pieza') this.sincronizarPanel();
  }

  /** `sinGrilla` (Alt) mantenido: la grilla mientras se mantiene (BL-P8). */
  protected mantenerGrilla(si: boolean): void {
    if (this.altGrilla === si) return;
    this.altGrilla = si;
    this.reapuntar();
    if (this.herramienta?.tipo === 'pieza') this.sincronizarPanel();
  }

  /** Vuelve a calcular la candidata con lo último que se apuntó (ratón) o con la superficie de teclado. */
  protected reapuntar(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    if (this.conEncaje) return this.mostrarMano(this.mano!.recalcular());
    if (this.ultimoCursor && this.ultimoTipoPuntero === 'mouse') return this.apuntar(this.ultimoCursor.x, this.ultimoCursor.y);
    if (this.superficie && this.encajeActivo()) this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, extrasDeHoja(h)));
    else if (this.candidata?.objetivo && this.candidata.objetivo.punto !== PUNTO_LIBRE) this.recalcularEnPunto();
  }

  /** Flechas con una candidata en la superficie: desliza el punto por la cara `PASO_DESLIZAR_M`, hacia donde se ve la flecha en la pantalla. */
  protected deslizarCandidata(a: AccionesEntrada): boolean {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza' || !this.candidata || (!this.conEncaje && (!this.superficie || !this.encajeActivo()))) return false;
    const ejes = this.ejesPantalla?.();
    // La dirección del mundo que se ve hacia la derecha y hacia arriba en la pantalla (sin la proyección de la escena: −X y +Z, vista de arriba).
    const derecha: Vec3 = ejes ? [ejes.x.pantalla[0], ejes.y.pantalla[0], ejes.z.pantalla[0]] : [-1, 0, 0];
    const arriba: Vec3 = ejes ? [-ejes.x.pantalla[1], -ejes.y.pantalla[1], -ejes.z.pantalla[1]] : [0, 0, 1];
    const mov: [boolean, Vec3][] = [
      [a.pulsados.gizmoDerecha, derecha],
      [a.pulsados.gizmoIzquierda, derecha.map((x) => -x) as Vec3],
      [a.pulsados.gizmoArriba, arriba],
      [a.pulsados.gizmoAbajo, arriba.map((x) => -x) as Vec3],
    ];
    let uso = false;
    for (const [pulsado, dir] of mov) {
      if (!pulsado) continue;
      uso = true;
      const movio = this.conEncaje ? this.mano!.mover(dir) : null;
      if (movio !== null) {
        this.cursorQuieto = this.ultimoCursor;
        if (movio) this.mostrarMano(this.mano!.resultado);
        else this.oyentes.alAviso('Por ahí no hay más: gira la vista o usa ] para pasar a otro sitio.');
        continue;
      }
      if (!this.superficie) continue;
      const nueva = deslizarSobreCara(this.modelo.vista as GrafoVehiculo, this.def, this.superficie!, dir);
      if (!nueva) {
        this.oyentes.alAviso('Ahí se acaba la cara: gira la vista o usa [ y ] para pasar a otro punto.');
        continue;
      }
      this.superficie = nueva;
      if (this.conEncaje) {
        this.cursorQuieto = this.ultimoCursor;
        this.seguirSuperficie(nueva);
      }
    }
    if (uso && !this.conEncaje) {
      // El teclado manda: el ratón quieto no la devuelve a donde apunta.
      this.ultimoCursor = null;
      this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie!, this.giroNormal, extrasDeHoja(h)));
    }
    return uso;
  }

  protected fijarDestinoCable(uid: Uid | null): void {
    this.candidata = null;
    const g = this.modelo.grafo;
    const p = uid ? g.piezas.find((x) => x.uid === uid) : undefined;
    if (!this.origenCable) {
      // Primer toque: hay que elegir una fuente.
      this.destinoCable = p && esFuente(p.tipo, this.def) ? p.uid : null;
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    this.destinoCable = p && p.uid !== this.origenCable ? p.uid : null;
    if (!this.destinoCable || !p) {
      this.oyentes.alVistaPrevia(null);
      this.refrescar();
      return;
    }
    const valida = esConsumidor(p.tipo, this.def);
    const v: VistaPrevia = {
      titulo: `Cable a ${this.def(p.tipo)?.nombre ?? 'pieza'}`,
      diferencia: diferenciaGrafos(g, grafoConCable(g, this.origenCable, p.uid), this.def),
      valida,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
    };
    if (!valida) v.motivo = 'esa pieza no consume energía';
    this.oyentes.alVistaPrevia(v);
    this.refrescar();
  }

  /** Aplica lo que muestra la vista previa. */
  aplicar(fuente: 'raton' | 'toque' | 'teclado' | 'arrastre' = 'raton'): void {
    const h = this.herramienta;
    if (!h) return;
    if (h.tipo === 'pieza') {
      const c = this.candidata;
      if (!c) return;
      if (!c.valida) {
        // Con la barra de la mano, su placa ya dice por qué.
        if (!this.conMano) this.oyentes.alAviso(`No se puede colocar: ${c.motivo ?? 'posición inválida'}.`);
        return;
      }
      const lleno = sinSitioParaMotores(this.modelo.vista, [c.pieza]);
      if (lleno) return this.oyentes.alAviso(lleno);
      const guia = this.conEncaje ? this.guiaMano : null;
      const guiada = this.guiada;
      this.candidata = null;
      this.escena.mostrarFantasma(null, undefined, false);
      this.oyentes.alVistaPrevia(null);
      // Un mecanismo nuevo llega con su configuración escrita (sin grupo, alternar, reposo en 0 y activo en el máximo): lo que se ve en el taller es lo que la física lee.
      const d = this.def(c.pieza.tipo);
      const inicial = d && !c.pieza.actuador ? configuracionInicial(d) : null;
      const pieza = inicial ? { ...c.pieza, actuador: inicial } : c.pieza;
      // F17: la biela que llega a un pistón ya puesto lo corre por su cilindro; las dos cosas son un solo paso.
      if ((c as CandidataMano).mueve) this.modelo.aplicarConNombre(grafoConMano(this.modelo.vista as GrafoVehiculo, { ...c, pieza }), 'Colocar pieza');
      else if (pieza.motorPropio && this.alPonerMotor) this.modelo.aplicarConNombre(this.alPonerMotor(grafoConMano(this.modelo.vista as GrafoVehiculo, { ...c, pieza }), pieza.uid, this.def), 'Colocar motor');
      else this.modelo.colocar(pieza, c.uniones, c.controles);
      // BL-T11-DEUDA (`EncajeSuperficie.md` ES3): la pieza recién puesta queda elegida y la barra muestra sus acciones (en la grilla, con encaje y con
      // espejo: se elige la que se puso, no su gemela). La pieza sigue en la mano para poner otra; Esc la suelta y deja lo elegido. Elegir no es un paso
      // de deshacer: el único es el de colocar.
      const elegida = eleccionTrasColocar(this.modelo.grafo, c.pieza.uid);
      // F16 (`Encajar.md`): encajada en un conector, o soltada tras arrastrarla, la mano queda vacía. Puesta con «Colocar», Intro o un clic en la cuadrícula o
      // en la superficie sigue en la mano para poner otra, como desde F11.
      if (elegida && (guia === 'conector' || fuente === 'arrastre' || guiada || pieza.motorPropio)) this.elegir(null);
      else if (this.conMano) this.volverALaMano();
      // La que puso la guía no queda elegida: su barra y sus asas taparían el lugar de la que sigue.
      if (elegida) this.sel.elegir(guiada || pieza.motorPropio ? { tipo: 'nada' } : elegida);
      if (elegida && guia && guia !== 'superficie' && c.objetivo) this.avisarEncaje(c, guia);
      return;
    }
    if (h.tipo === 'soldar') return this.soldarSeleccion();
    if (h.tipo === 'unir') return this.confirmarUnir();
    if (h.tipo === 'boceto') return this.extruir();
    if (h.tipo === 'forma' || h.tipo === 'esculpir' || h.tipo === 'ajustar') return;
    // Cable
    const g = this.modelo.vista;
    const dest = this.destinoCable;
    if (!this.origenCable) {
      if (!dest) return;
      this.origenCable = dest;
      this.destinoCable = null;
      this.oyentes.alAviso('Ahora toca el consumidor (por ejemplo, el motor).');
      this.refrescar();
      return;
    }
    if (!dest) return;
    const p = g.piezas.find((x) => x.uid === dest);
    if (!p || !esConsumidor(p.tipo, this.def)) {
      this.oyentes.alAviso('Esa pieza no consume energía.');
      return;
    }
    const origen = this.origenCable;
    this.origenCable = null;
    this.destinoCable = null;
    this.oyentes.alVistaPrevia(null);
    if (!this.modelo.cablear(origen, dest)) this.oyentes.alAviso('Ese cable ya existe.');
  }

  // ——— Teclado (acciones abstractas de `entrada-controles`) ———

  procesar(a: AccionesEntrada, dt: number): void {
    if (!this.activo) return;
    this.escena.girarOrbita(a.ejes.camaraX, a.ejes.camaraY, dt);
    // BL-VR-4: cámara, vistas exactas, copiar y pegar, y el frente del vehículo.
    if (a.pulsados.enfocar) this.enfocar();
    if (a.pulsados.verTodo) this.verTodo();
    const vista = BOTONES_VISTA.findIndex((b) => a.pulsados[b]);
    if (vista >= 0) this.ponerVista(VISTA_DE_BOTON[vista]!);
    if (a.pulsados.vistaLibre) this.escena.verVistaLibre();
    if ((vista >= 0 || a.pulsados.vistaLibre) && this.herramienta?.tipo === 'boceto') this.sincronizarPanel();
    if (a.pulsados.copiar) this.copiar();
    if (a.pulsados.pegar) this.pegar();
    if (a.pulsados.duplicar) this.duplicar();
    if (a.pulsados.frenteIzquierda) this.girarFrente(-90);
    if (a.pulsados.frenteDerecha) this.girarFrente(90);
    if (a.pulsados.deshacer) this.modelo.deshacer();
    if (a.pulsados.rehacer) this.modelo.rehacer();
    // F10 (`TECLAS_F10`): M enciende o apaga el espejo (también sin nada elegido); Ctrl + Mayús + D duplica volteado lo elegido.
    if (a.pulsados.espejo) this.aplicarAccion('espejo');
    if (a.pulsados.duplicarVolteado) this.aplicarAccion('duplicarVolteado');
    // F9: Esc suelta un nivel; las flechas, Tab, R y Supr van a lo elegido (sin nada elegido, las flechas siguen siendo la cámara).
    if (a.pulsados.subirNivel) this.subirNivel();
    if (this.pulsarSeleccion(a)) return;
    if (this.montando) {
      // Montar un ensamble: R gira +15° sobre la normal del punto; Enter (colocar) lo monta.
      if (a.pulsados.rotar) this.girarMontaje(15);
      if (a.pulsados.colocar) this.montarEnsambleAhora();
      return;
    }
    const tipo = this.herramienta?.tipo;
    // F10 (D-90): Alt mantenido lleva el encaje a la grilla; las flechas deslizan la candidata por la cara.
    this.mantenerGrilla(!!a.botones.sinGrilla && !this.conMano);
    this.sueltoAlt = !!a.botones.encajeSuelto && tipo === 'pieza';
    this.ponerSuelto();
    if (tipo === 'pieza') this.deslizarCandidata(a);
    if (tipo === 'pieza' && this.conMano) {
      // F16 (`TECLAS_F16`): ] y [ pasan de conector; R y Mayús + R giran 90° en un conector o en la cuadrícula.
      if (a.pulsados.encajeSiguiente || a.pulsados.encajeAnterior) this.siguienteEncaje(a.pulsados.encajeSiguiente ? 1 : -1);
      if (a.pulsados.encajeGirar || a.pulsados.encajeGirarInverso) this.girarEnMano(a.pulsados.encajeGirar ? 1 : -1);
    }
    if (tipo === 'pieza' || tipo === 'forma' || tipo === 'soldar') {
      // [ y ] cambian de punto de unión al colocar en la grilla.
      if ((a.pulsados.siguientePunto || a.pulsados.anteriorPunto) && tipo === 'pieza' && !this.libre) this.ciclarPunto(a.pulsados.siguientePunto ? 1 : -1);
      // X, Y y Z giran +15° sobre ese eje; R gira sobre el eje que está elegido en el panel.
      const eje = EJES_GIRO.find((e) => a.pulsados[ACCION_DE_EJE[e]]);
      if (eje && tipo === 'pieza' && this.conEncaje) {
        const enSuperficie = this.mano!.resultado?.encaje.estado === 'superficie';
        this.cursorQuieto = this.ultimoCursor;
        this.mano!.girar(GIRO_MANO_GRADOS[enSuperficie ? 'superficie' : 'conector'], eje);
        this.mostrarMano(this.mano!.resultado);
        if (a.pulsados.colocar) this.aplicar('teclado');
        return;
      }
      if (eje) this.elegirEje(eje);
      if (eje || a.pulsados.rotar) this.girarPor(1);
      // BL-T11-DEUDA (ES5): Mayús + R gira −15° (sobre la normal con el encaje; sobre el eje elegido en la grilla).
      else if (a.pulsados.rotarInverso && tipo === 'pieza') this.girarPor(-1);
    }
    if (a.pulsados.colocar) this.aplicar('teclado');
  }

  protected libresOrdenados(): PuntoEnVehiculo[] {
    return puntosLibres(this.modelo.grafo, this.def);
  }

  protected ciclarPunto(paso: number): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    if (libres.length === 0) {
      if (this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, { x: 0, y: 0, z: 0 } as Vector3, [0, 0, 0], extrasDeHoja(h)));
      }
      return;
    }
    this.indicePunto = (((this.indicePunto + paso) % libres.length) + libres.length) % libres.length;
    // BL-T11-DEUDA (ES5): con el encaje, [ y ] ponen el fantasma sobre la cara de ese punto (así se coloca solo con el teclado: [ , flechas, R, Intro).
    if (this.encajeActivo()) {
      const p = libres[this.indicePunto]!;
      this.superficie = superficieDePunto(p);
      this.ultimoCursor = null;
      const c = encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, extrasDeHoja(h));
      if (c) return this.fijarCandidata(c);
      this.superficie = null;
    }
    this.recalcularEnPunto();
  }

  protected recalcularEnPunto(): void {
    const h = this.herramienta;
    if (h?.tipo !== 'pieza') return;
    const libres = this.libresOrdenados();
    const p = libres[this.indicePunto];
    if (!p) return;
    this.fijarCandidata(candidataEnPunto(this.modelo.grafo, this.def, h.id, p, this.giroCandidata, extrasDeHoja(h)));
  }

  // ——— Giro, colocar libre, forma y soldar ———

  elegirEje(e: EjeGiro): void {
    this.eje = e;
    this.sincronizarPanel();
  }

  fijarLibre(si: boolean): void {
    if (this.libre === si) return;
    this.libre = si;
    this.giroCandidata = [0, 0, 0];
    this.ultimoApunte = null;
    this.indicePunto = -1;
    this.limpiarCandidata();
    this.oyentes.alAviso(si ? 'Colocar libre: sin grilla, la pieza se apoya donde apuntas.' : 'Colocar en la grilla: la pieza se engancha a un punto de unión.');
    this.sincronizarPanel();
    this.publicarMano();
  }

  /** Gira 15° (sentido +1 o −1) sobre el eje elegido: la candidata, o la pieza elegida con la herramienta de forma. */
  girarPor(sentido: 1 | -1): void {
    const h = this.herramienta;
    const paso = sentido * 15;
    if (this.conEncaje) return this.girarMano(paso);
    if (h?.tipo === 'pieza' && this.encajeActivo() && this.superficie && (this.candidata as CandidataEncaje | null)?.encaje) {
      // F10: un solo anillo «⟲N»: la pieza gira sobre la normal de la cara.
      this.giroNormal = normalizarGrados(this.giroNormal + paso);
      this.fijarCandidata(encajar(this.modelo.grafo, this.def, h.id, this.superficie, this.giroNormal, extrasDeHoja(h)));
      this.sincronizarPanel();
      return;
    }
    if (h?.tipo === 'pieza') {
      this.giroCandidata = sumarGiro(this.giroCandidata, this.eje, paso);
      if (this.libre) this.fijarCandidata(this.candidataLibreAhora(h.id));
      else if (this.candidata?.objetivo) this.recalcularEnPunto();
      else if (this.ultimoApunte?.suelo && this.modelo.vista.piezas.length === 0) {
        this.fijarCandidata(candidataEnSuelo(this.modelo.grafo, this.def, h.id, this.ultimoApunte.suelo, this.giroCandidata, extrasDeHoja(h)));
      }
      this.sincronizarPanel();
      return;
    }
    const uid = this.seleccion[0];
    if (h?.tipo !== 'forma' || !uid) return;
    const r = girarPieza(this.modelo.grafo, this.def, uid, this.eje, paso);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede girar: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarCambio(r.grafo);
    this.oyentes.alAviso(`Girada ${paso > 0 ? '+' : '−'}15° en ${this.eje.toUpperCase()}: ahora ${r.rotacion.map((g) => `${g}°`).join(' · ')}.`);
  }
}
