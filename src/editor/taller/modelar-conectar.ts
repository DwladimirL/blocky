// Taller (editor-construccion), capa `modelar-conectar`: Boceto y extruir, Forma, Soldar y Unir.
// El taller es una cadena de clases, una por archivo de `src/editor/taller/`; `src/editor/taller.ts` cierra la cadena con `Taller`.
import type { CambioForma } from '../../catalogo/parametricas/forma';
import { esParametrica, medidasForma, parametrosEfectivos, parametrosPorDefecto } from '../../catalogo/parametricas/forma';
import type { DefinicionPieza } from '../../contratos/catalogo';
import type { PiezaColocada } from '../../contratos/vehiculo';
import { conMedida } from '../../historial/nombres';
import type { Vec3 } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { diferenciaGrafos } from '../../stats/calculo';
import { desoldar, estaSoldada, evaluarSoldadura, resumenDe, soldar } from '../../vehiculo/soldadura';
import { cambiarForma } from '../forma';
import { nombrePieza } from '../../contratos/nombres';
import { HerramientaUnir } from '../herramienta-unir';
import { NOMBRE_UNION } from '../unir';
import { reconocerMecanismos } from '../../vehiculo/reconocer-mecanismos';
import { type EstadoPanelBoceto } from '../../ui/panel-boceto';
import { ejeDeVista, extruirBoceto, problemaDeBoceto } from '../boceto';
import { vistaPorId } from '../../render/vistas-taller';
import { conUnionesDeContacto } from '../grupo';
import { mecanismosEnVivo } from '../../rendimiento/ajustes';
import { girarFrente, textoFrente, type SentidoFrente } from '../frente';
import type { VistaPrevia } from './tipos';
import { TallerCamaraGrupo } from './camara-grupo';
import type { AccionesEntrada } from '../../contratos/entrada';
import type { ClaseSubelemento, PestanaModelar, PestanaModelarF11 } from '../../contratos/seleccion';
import type { ResultadoAccion } from '../seleccion';
import { ModelarF11 } from '../../ui/modelar/controlador';

export abstract class TallerModelarConectar extends TallerCamaraGrupo {
  // ——— Boceto y extruir (BL-MOD parte 8) ———

  /** La normal de la vista exacta puesta (hacia la cámara), o null en la vista libre. */
  protected normalBoceto(): Vec3 | null {
    const v = this.escena.vistaActual;
    if (!v) return null;
    const d = vistaPorId(v).direccion;
    return ejeDeVista([d.x, d.y, d.z]);
  }

  /** Un toque en la escena con «Boceto»: suma un punto sobre el plano de la vista, con el imán. */
  protected tocarBoceto(x: number, y: number): void {
    const n = this.normalBoceto();
    const v = this.escena.vistaActual;
    if (!n || !v) return this.oyentes.alAviso('Para dibujar, pon una vista exacta: Frente, Izquierda o Arriba en el panel (o teclas 1–6).');
    if (this.vistaBoceto !== v) {
      if (this.puntosBoceto.length) this.oyentes.alAviso('Cambiaste de vista: el boceto empieza de nuevo en este plano.');
      this.puntosBoceto = [];
      this.vistaBoceto = v;
    }
    const c = this.escena.centroOrbita;
    const por: Vec3 = this.puntosBoceto[0] ?? [c.x, c.y, c.z];
    const p = this.escena.puntoEnPlanoCamara(x, y, por);
    if (!p) return;
    const eje = n.findIndex((k) => k !== 0);
    const paso = this.pasoBocetoM;
    const q = p.map((v2, i) => (i === eje ? por[i]! : Math.round(Math.round(v2 / paso) * paso * 10000) / 10000)) as Vec3;
    const ultimo = this.puntosBoceto[this.puntosBoceto.length - 1];
    if (ultimo && ultimo.every((v2, i) => Math.abs(v2 - q[i]!) < 1e-6)) return;
    this.puntosBoceto.push(q);
    this.sincronizarPanel();
  }

  protected puntos2dBoceto(): [number, number][] {
    const n = this.normalBoceto();
    if (!n) return [];
    const eje = n.findIndex((k) => k !== 0);
    const [a, b] = [0, 1, 2].filter((i) => i !== eje) as [number, number];
    return this.puntosBoceto.map((p) => [p[a]!, p[b]!]);
  }

  protected estadoBoceto(): EstadoPanelBoceto {
    const v = this.escena.vistaActual;
    if (v && this.vistaBoceto && v !== this.vistaBoceto) {
      this.puntosBoceto = [];
      this.vistaBoceto = v;
    }
    const pts = this.puntos2dBoceto();
    let area = 0;
    for (let i = 0; i < pts.length; i++) area += pts[i]![0] * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * pts[i]![1];
    return {
      vista: v ? vistaPorId(v).nombre : null,
      puntos: this.puntosBoceto.length,
      pasoM: this.pasoBocetoM,
      altoM: this.altoBocetoM,
      areaM2: pts.length >= 3 ? Math.abs(area) / 2 : null,
      motivo: !v ? 'pon una vista exacta' : problemaDeBoceto(pts),
    };
  }

  /** Los puntos del boceto y sus líneas (cerrando en el primero), por encima de todo. */
  protected dibujarBoceto(): void {
    const pts = this.puntosBoceto;
    if (!pts.length || !this.escena.vistaActual) return this.escena.mostrarControles(null);
    const seg: number[] = [];
    for (let i = 0; i < pts.length - 1 || (pts.length >= 3 && i === pts.length - 1); i++) seg.push(...pts[i]!, ...pts[(i + 1) % pts.length]!);
    this.escena.mostrarControles({ puntos: pts.map((posicion, i) => ({ posicion, elegido: i === pts.length - 1 })), marcas: [], hueco: seg });
  }

  extruir(): void {
    const n = this.normalBoceto();
    if (!n) return this.oyentes.alAviso('Para extruir, pon una vista exacta y dibuja el contorno.');
    const r = extruirBoceto(this.modelo.grafo, this.def, this.puntosBoceto, n, this.altoBocetoM);
    if (!r.ok) return this.oyentes.alAviso(`No se puede extruir: ${r.motivo}.`);
    this.modelo.aplicarConNombre(r.grafo, conMedida('Extruir boceto', this.altoBocetoM * 1000, 'mm'));
    this.puntosBoceto = [];
    this.sincronizarPanel();
    this.oyentes.alAviso(`Pieza nueva de ${r.piezas.length} ${r.piezas.length === 1 ? 'bloque' : 'bloques soldados'}, ${this.altoBocetoM.toLocaleString('es-ES')} m de alto.${r.avisos.length ? ` ${r.avisos.join(' ')}` : ''} Puedes esculpirla, moverla o unirla.`);
  }

  protected extrasCopia() {
    const h = this.herramienta;
    return h?.tipo === 'pieza' ? h.copia?.extras : undefined;
  }

  /** Gira el vehículo 90° para que su lado izquierdo (−90) o derecho (+90) quede de frente (+Z). Se deshace con Ctrl+Z. */
  girarFrente(sentido: SentidoFrente): void {
    const r = girarFrente(this.modelo.grafo, this.def, sentido);
    if (!r.ok) return this.oyentes.alAviso(`No se giró: ${r.motivo}.`);
    this.limpiarCandidata();
    this.modelo.aplicarConNombre(r.grafo, `Girar el frente ${sentido > 0 ? '+' : '−'}90°`);
    this.escena.centrarOrbita(r.grafo, this.def);
    this.oyentes.alAviso(textoFrente(sentido));
  }

  protected piezaElegida() {
    const uid = this.seleccion[0];
    const p = uid ? this.modelo.vista.piezas.find((x) => x.uid === uid) : undefined;
    return p ? { p, d: this.def(p.tipo) } : null;
  }

  /** La vista previa de una forma (mientras se arrastra el deslizador): masa, stats y fantasma, antes de soltar. */
  previsualizarForma(cambio: CambioForma): void {
    const e = this.piezaElegida();
    if (!e?.d) return;
    const g = this.modelo.grafo;
    const r = cambiarForma(g, this.def, e.p.uid, cambio);
    const nueva = r.grafo.piezas.find((p) => p.uid === e.p.uid)!;
    this.escena.mostrarFantasma(nueva, e.d, r.ok);
    const notas = [...r.recortes.map((x) => x.texto)];
    if (r.desplazadas.length) notas.push(`${r.desplazadas.length} pieza(s) se corren para seguir pegadas.`);
    if (r.estiradas) notas.push(`${r.estiradas} unión(es) quedan estiradas: hay un anillo de uniones que no se puede acomodar entero.`);
    const v: VistaPrevia = {
      titulo: `Forma de ${e.d.nombre}`,
      diferencia: diferenciaGrafos(g, r.grafo, this.def),
      valida: r.ok,
      pideConfirmar: false,
      ayuda: r.ok ? 'Suelta para aplicar. Deshacer lo revierte.' : 'No se puede aplicar esta forma.',
    };
    if (r.motivo) v.motivo = r.motivo;
    if (notas.length) v.nota = notas.join(' ');
    this.oyentes.alVistaPrevia(v);
  }

  /** Aplica una forma. Un valor fuera de rango se recorta al límite y se avisa. */
  aplicarForma(cambio: CambioForma): void {
    const e = this.piezaElegida();
    this.cancelarPrevia();
    if (!e?.d) return;
    const r = cambiarForma(this.modelo.grafo, this.def, e.p.uid, cambio);
    for (const rec of r.recortes) this.oyentes.alAviso(rec.texto);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede aplicar: ${r.motivo}.`);
      this.sincronizarPanel();
      return;
    }
    const igual = JSON.stringify(r.grafo.piezas) === JSON.stringify(this.modelo.vista.piezas);
    if (!igual) {
      const despues = r.grafo.piezas.find((p) => p.uid === e.p.uid);
      this.modelo.aplicarConNombre(r.grafo, despues ? nombrePasoForma(e.d, e.p, despues) : `Forma de ${e.d.nombre}`);
    }
    if (r.estiradas) this.oyentes.alAviso(`${r.estiradas} unión(es) quedaron estiradas.`);
    this.sincronizarPanel();
  }

  restablecerForma(): void {
    const e = this.piezaElegida();
    if (!e?.d || !esParametrica(e.d)) return;
    const f = parametrosPorDefecto(e.d);
    this.aplicarForma({ escala: f.escala, ahusado: f.ahusado, densidadKgM3: f.densidadKgM3 });
  }

  /** Quita el fantasma y la vista previa de la forma o de la soldadura. */
  cancelarPrevia(): void {
    this.escena.mostrarFantasma(null, undefined, false);
    this.oyentes.alVistaPrevia(null);
  }

  protected vistaPreviaSoldar(): void {
    if (this.herramienta?.tipo !== 'soldar' || this.seleccion.length < 2) return;
    // BL-VR-6: las que se tocan y nunca quedaron unidas cuentan como unidas (Soldar las une antes).
    const g = conUnionesDeContacto(this.modelo.grafo, this.def, this.seleccion);
    const ev = evaluarSoldadura(g, this.def, this.seleccion);
    const resumen = ev.ok ? resumenDe(g, this.def, ev.piezas) : null;
    const r = ev.ok ? soldar(g, this.def, this.seleccion) : null;
    const v: VistaPrevia = {
      titulo: ev.ok ? `Soldar ${ev.piezas.length} piezas` : 'Soldar',
      diferencia: diferenciaGrafos(this.modelo.grafo, r && r.ok ? r.grafo : g, this.def),
      valida: ev.ok,
      pideConfirmar: this.ultimoTipoPuntero !== 'mouse',
      etiquetaConfirmar: 'Soldar',
      ayuda: ev.ok ? 'Pulsa Soldar o Enter. La masa no cambia: es la suma de las piezas.' : 'No se pueden soldar estas piezas.',
    };
    if (!ev.ok) v.motivo = ev.motivo;
    else if (resumen) v.nota = `Se funden ${resumen.piezas} piezas en una: ${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg, ${resumen.volumenM3.toLocaleString('es-ES', { maximumFractionDigits: 3 })} m³.`;
    this.oyentes.alVistaPrevia(v);
  }

  // ——— Unir (BL-MEC) ———

  /** Tiñe las piezas elegidas y pone el panel al día. */
  protected sincronizarUnir(): void {
    this.seleccion = this.unirH.elegidas;
    this.refrescar();
    this.panelUnir.actualizar(this.herramienta?.tipo === 'unir' ? this.estadoUnir() : null, mecanismosEnVivo(), this.herramienta?.tipo === 'unir' ? reconocerMecanismos(this.modelo.grafo, this.def) : []);
  }

  /** El estado de la hoja Unir. BL-T9-CIERRE (BL-F9-VIVO 5): con Conectar abierto desde una pieza elegida, esa pieza ya es la base: la ayuda pide la segunda. */
  protected estadoUnir(): ReturnType<HerramientaUnir['estado']> {
    const e = this.unirH.estado(this.modelo.grafo, this.def);
    const s = this.sel.seleccion;
    if (e.paso === 'elegir-a' && s.tipo === 'pieza') return { ...e, ayuda: `Base: ${nombrePieza(this.modelo.grafo, s.pieza, this.def)}. Toca la segunda pieza, la que va a girar o moverse.` };
    return e;
  }

  confirmarUnir(): void {
    const tipo = this.unirH.tipo;
    const r = this.unirH.confirmar(this.modelo.grafo, this.def);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede unir: ${r.motivo}.`);
      return;
    }
    const nombre = NOMBRE_UNION[tipo];
    this.modelo.aplicarConNombre(r.grafo, `${r.cambiada ? 'Cambiar unión a' : 'Unir con'} ${nombre.toLowerCase()}`);
    this.oyentes.alAviso(`${r.cambiada ? 'Unión cambiada a' : 'Unidas con'} ${nombre}. Se mueve en el banco${mecanismosEnVivo() ? ' y en el vehículo (mecanismos en vivo)' : ''}.${r.notas.length ? ` ${r.notas.join(' ')}` : ''}`);
    this.sincronizarUnir();
  }

  quitarUnion(): void {
    const r = this.unirH.quitar(this.modelo.grafo);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede quitar: ${r.motivo}.`);
      return;
    }
    this.modelo.aplicarConNombre(r.grafo, 'Quitar unión');
    this.oyentes.alAviso('Unión quitada. Si una pieza quedó suelta, se ve transparente.');
    this.sincronizarUnir();
  }

  soldarSeleccion(): void {
    const r = soldar(conUnionesDeContacto(this.modelo.grafo, this.def, this.seleccion), this.def, this.seleccion);
    if (!r.ok) {
      this.oyentes.alAviso(`No se puede soldar: ${r.motivo}.`);
      return;
    }
    const resumen = resumenDe(r.grafo, this.def, r.piezas);
    this.seleccion = r.piezas;
    this.cancelarPrevia();
    this.modelo.aplicarConNombre(r.grafo, `Soldar ${r.piezas.length} piezas`);
    this.oyentes.alAviso(`${r.piezas.length} piezas soldadas en una (${resumen.masaKg.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg).`);
  }

  separarSeleccion(): void {
    const uid = this.seleccion.find((u) => estaSoldada(this.modelo.vista as GrafoVehiculo, u));
    if (!uid) return;
    const r = desoldar(this.modelo.grafo, uid);
    if (!r.ok) {
      this.oyentes.alAviso(r.motivo);
      return;
    }
    this.cancelarPrevia();
    this.modelo.aplicarConNombre(r.grafo, `Separar ${r.piezas.length} piezas`);
    this.oyentes.alAviso(`${r.piezas.length} piezas separadas: siguen unidas, sin la soldadura.`);
  }

  // ——— F11 (BL-T11-HOJAS): pestañas de Modelar (Malla · Pincel · Caja) y Combinar; la lógica vive en `src/ui/modelar/controlador.ts` ———
  // Sin campos con inicializador (regla de `src/editor/taller/`): el controlador se crea la primera vez que se lee.

  declare private f11?: ModelarF11;

  /** El controlador de las pestañas de Modelar de F11 (lo usan `src/arranque/gizmo.ts`, la selección de subelementos y las pruebas). */
  get modelarF11(): ModelarF11 {
    if (!this.f11) {
      const t = this;
      this.f11 = new ModelarF11({
        get sel() {
          return t.sel;
        },
        get def() {
          return t.def;
        },
        get modelo() {
          return t.modelo;
        },
        get escena() {
          return t.escena;
        },
        get espejo() {
          return t.espejo;
        },
        sincronizarPanel: () => this.sincronizarPanel(),
        avisarNo: (m) => this.avisarNo(m),
        aviso: (m) => this.oyentes.alAviso(m),
        elegirPestana: (p) => this.elegirPestana(p),
        abrirHerramienta: (h) => this.abrirHerramienta(h),
      });
    }
    return this.f11;
  }

  /** Abre una pestaña de Modelar (Forma · Malla · Pincel · Caja). */
  elegirPestanaF11(p: PestanaModelarF11): ResultadoAccion {
    return this.modelarF11.elegirPestanaF11(p);
  }

  /** La clase de subelemento elegida en la pestaña Malla (V · A · C) y el paso de moverlo, en m: los lee la selección de subelementos. */
  get claseSubelementoF11(): ClaseSubelemento {
    return this.modelarF11.claseSubelementoF11;
  }

  get pasoSubelementoF11M(): number {
    return this.modelarF11.pasoSubelementoF11M;
  }

  protected pestanasHojaModelar(): (PestanaModelar | PestanaModelarF11)[] {
    return this.modelarF11.pestanasHoja();
  }

  protected sincronizarModelarF11(): boolean {
    return this.modelarF11.sincronizar();
  }

  protected override teclasModelarF11(a: AccionesEntrada): boolean {
    return this.modelarF11.teclas(a);
  }

  protected override subirNivelModelarF11(): boolean {
    return this.modelarF11.subirNivel();
  }

  protected override accionModelarF11(id: string): ResultadoAccion | null {
    return this.modelarF11.accion(id);
  }

  protected override gizmoTapadoF11(): boolean {
    return this.modelarF11.gizmoTapado();
  }
}

/**
 * BL-VR-18: el nombre del paso al cambiar la forma de una pieza, con su medida: «Tamaño X 750 mm», «Ahusado 30 %», «Densidad 2 700 kg/m³» (varias, unidas
 * con « · »). Si no cambió nada que se mida, «Forma de <pieza>». Pura.
 */
export function nombrePasoForma(def: DefinicionPieza, antes: PiezaColocada, despues: PiezaColocada): string {
  const a = parametrosEfectivos(def, antes.parametros);
  const b = parametrosEfectivos(def, despues.parametros);
  const partes: string[] = [];
  const mb = medidasForma(def, b);
  for (const i of [0, 1, 2] as const) if (a.escala[i] !== b.escala[i]) partes.push(conMedida(`Tamaño ${'XYZ'[i]}`, Math.round(mb[i]! * 1000), 'mm'));
  if (a.ahusado !== b.ahusado) partes.push(conMedida('Ahusado', Math.round(b.ahusado * 100), '%'));
  if (a.densidadKgM3 !== b.densidadKgM3) partes.push(conMedida('Densidad', b.densidadKgM3, 'kg/m³'));
  return partes.length ? partes.join(' · ') : `Forma de ${def.nombre}`;
}
