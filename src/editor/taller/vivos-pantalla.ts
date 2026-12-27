// Nodo `mecanismos-vivos` (F19, D-178, `MecanismosVivos.md`): lo que se ve de las articulaciones en el taller y en la prueba: «Rígida al manejar» en la barra con su porqué, el candado o
// el recorrido en la unión, el aviso de un plano de antes con «Soltar los mecanismos», y el de la que quedó rígida en la prueba. Lo que dice sale de `vivos.ts`; cambia el grafo solo por el
// taller (`alternarRigida`, `soltarMecanismos`, `dejarMecanismos`). Lo engancha `src/arranque/planos.ts`.
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Uid, Vec3 } from '../../contratos/comunes';
import { ETIQUETAS_F19, piezasDe, type AccionSeleccion, type IdAccionSeleccion } from '../../contratos/seleccion';
import type { GrafoVehiculo, Union } from '../../contratos/vehiculo';
import type { ArticulacionRigida } from '../../contratos/vivos';
import type { ModeloVehiculo } from '../../vehiculo/modelo';
import type { BuscarDef } from '../../vehiculo/geometria';
import type { Escena } from '../../render/escena';
import { ponerSoltarEnMas, type DatosBarra } from '../../ui/barra-contextual';
import { teclasDeBotonPropias } from '../../ui/primeros-pasos';
import type { Taller } from '../taller';
import { datoMotivo, esDeAntes, lineaRigidez, porSoltar, rigidezDe, textoPlanoDeAntes, textoQuedoRigida, textoRigida, textoSoltados, type EstadoRigidez } from './vivos';
import './vivos-pantalla.css';

/** Cuánto queda a la vista «Mecanismos sueltos» y el aviso de la prueba, en ms. */
const SOLTADOS_MS = 8000;
const PRUEBA_MS = 10000;
/** Cuántos avisos de la prueba se ven a la vez: en un choque pueden quedar rígidas varias juntas. */
const MAX_AVISOS_PRUEBA = 3;
/** Cuánto se dibuja del giro de una bisagra a cada lado, en rad: no tiene topes, el arco dice hacia dónde. */
const ARCO_RAD = 0.6;
const PASOS_ARCO = 16;
const PUNTA_PX = 12;

const CANDADO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

export interface DepsPantallaVivos {
  raiz: HTMLElement;
  escena: Escena;
  modelo: ModeloVehiculo;
  def: BuscarDef;
  taller: Taller;
  enTaller(): boolean;
  /** Las que van rígidas en la prueba de ahora y el vehículo que se prueba; null fuera de ella. */
  prueba(): { sesion: object; grafo: GrafoVehiculo; rigidas: readonly ArticulacionRigida[] } | null;
  volverAlTaller(): void;
  deshacer(): void;
  /** Se eligió «Dejar igual»: el plano guardado lo recuerda. */
  alDejarIgual(): void;
}

const nuevo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(etiqueta);
  e.className = clase;
  return e;
};
function boton(texto: string, accion: string, alTocar: () => void): HTMLButtonElement {
  const b = nuevo('button', 'bl-boton');
  b.type = 'button';
  b.textContent = texto;
  b.dataset.accion = accion;
  b.addEventListener('click', alTocar);
  return b;
}
function parrafo(titulo: string, texto: string): HTMLParagraphElement {
  const p = document.createElement('p');
  const b = document.createElement('b');
  b.textContent = titulo;
  p.append(b, ` ${texto}`);
  return p;
}

/** Dónde gira o arranca una articulación, en el marco del vehículo armado. */
const anclaDe = (g: Readonly<GrafoVehiculo>, u: Union): Vec3 | null => u.ancla ?? g.piezas.find((p) => p.uid === u.b.pieza)?.posicion ?? null;

/** Por dónde se mueve lo que cuelga: el arco de una bisagra, la línea de una corredera; vacío si no se sabe (una rótula va para todos lados). Pura. */
export function recorridoDe(g: Readonly<GrafoVehiculo>, u: Union, cuelga: Uid): Vector3[] {
  const pieza = g.piezas.find((p) => p.uid === cuelga);
  if (!pieza || !u.ancla || !u.eje) return [];
  const [ancla, eje, centro] = [new Vector3(...u.ancla), new Vector3(...u.eje).normalize(), new Vector3(...pieza.posicion)];
  if (u.tipo === 'corredera') return (u.recorrido ?? [0, 0]).map((m) => centro.clone().addScaledVector(eje, u.b.pieza === cuelga ? m : -m));
  if (u.tipo !== 'bisagra') return [];
  const brazo = centro.sub(ancla);
  const alEje = eje.clone().multiplyScalar(brazo.dot(eje));
  if (brazo.distanceTo(alEje) < 0.05) return [];
  return Array.from({ length: PASOS_ARCO + 1 }, (_, i) => brazo.clone().applyQuaternion(new Quaternion().setFromAxisAngle(eje, ARCO_RAD * ((2 * i) / PASOS_ARCO - 1))).add(ancla));
}

/** El trazo en pantalla, con una punta en cada extremo. */
function trazo(ps: readonly { x: number; y: number }[]): string {
  const n = (v: number) => v.toFixed(1);
  const punta = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const r = Math.atan2(b.y - a.y, b.x - a.x);
    const [i, d] = [r + Math.PI * 0.8, r - Math.PI * 0.8];
    return `M${n(b.x + PUNTA_PX * Math.cos(i))} ${n(b.y + PUNTA_PX * Math.sin(i))}L${n(b.x)} ${n(b.y)}L${n(b.x + PUNTA_PX * Math.cos(d))} ${n(b.y + PUNTA_PX * Math.sin(d))}`;
  };
  return `M${ps.map((p) => `${n(p.x)} ${n(p.y)}`).join('L')}${punta(ps[1]!, ps[0]!)}${punta(ps[ps.length - 2]!, ps[ps.length - 1]!)}`;
}

export class PantallaVivos {
  private readonly motivo = nuevo('p', 'bl-vivos-motivo');
  private readonly textoMotivo = document.createElement('span');
  private readonly soltarDelMotivo: HTMLButtonElement;
  private readonly aviso = nuevo('div', 'bl-vivos-aviso');
  private readonly soltados = nuevo('div', 'bl-vivos-aviso');
  private readonly avisosPrueba = nuevo('div', 'bl-vivos-prueba');
  private readonly recorrido = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly candados: HTMLElement[] = [];
  private readonly mostrarEnMas: (si: boolean) => void;
  private estado: EstadoRigidez | null = null;
  private elegidas: readonly Uid[] = [];
  private pendientes: readonly Uid[] = [];
  private reloj = 0;
  private sesion: object | null = null;
  private readonly avisadas = new Set<Uid>();

  constructor(private readonly d: DepsPantallaVivos) {
    this.motivo.setAttribute('role', 'status');
    this.soltarDelMotivo = boton('Soltar los mecanismos', 'soltar', () => this.soltar());
    this.motivo.append(this.textoMotivo, this.soltarDelMotivo);
    this.aviso.setAttribute('role', 'alertdialog');
    this.aviso.setAttribute('aria-label', 'Este plano es de antes');
    this.aviso.tabIndex = -1;
    this.aviso.dataset.planoAntes = '';
    this.aviso.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // Esc aquí es «Dejar igual»: no suelta además lo elegido.
      e.preventDefault();
      e.stopPropagation();
      this.dejar();
    });
    this.soltados.setAttribute('role', 'status');
    this.soltados.dataset.aviso = 'soltados';
    this.avisosPrueba.setAttribute('role', 'status');
    this.recorrido.setAttribute('class', 'bl-recorrido');
    this.recorrido.setAttribute('aria-hidden', 'true');
    this.recorrido.innerHTML = '<path class="bl-recorrido__borde"/><path class="bl-recorrido__linea"/>';
    for (const e of [this.motivo, this.aviso, this.soltados]) {
      e.hidden = true;
      e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    }
    for (const e of [this.motivo, this.aviso, this.soltados, this.avisosPrueba]) teclasDeBotonPropias(e);
    this.recorrido.toggleAttribute('hidden', true);
    d.raiz.append(this.recorrido, this.motivo, this.aviso, this.soltados, this.avisosPrueba);
    this.mostrarEnMas = ponerSoltarEnMas(document, () => this.soltar());
    d.modelo.alCambiar(() => this.alCambiarModelo());
    this.alCambiarModelo();
    const cuadro = () => {
      requestAnimationFrame(cuadro);
      this.cuadro();
    };
    requestAnimationFrame(cuadro);
  }

  /** Lo que la barra y su placa dicen de lo elegido, con «Rígida al manejar» si se une con una articulación. */
  conRigidez(datos: DatosBarra | null): DatosBarra | null {
    const { modelo, def, taller } = this.d;
    const uids = datos && datos.seleccion.tipo !== 'punto' && !taller.sel.subelemento ? piezasDe(datos.seleccion) : [];
    const e = uids.length ? rigidezDe(modelo.vista, def, uids) : null;
    this.estado = e;
    this.elegidas = uids;
    this.pintarMotivo();
    if (!datos || !e) return datos;
    const motivo = e.cambiables.length ? null : textoRigida(e.razon);
    const accion: AccionSeleccion = { id: 'rigidaAlManejar' as IdAccionSeleccion, etiqueta: ETIQUETAS_F19.rigidaAlManejar, herramienta: null, disponible: motivo === null, ...(motivo ? { motivo } : {}), lugar: 'barra', activa: e.rigida };
    const acciones = [...datos.acciones];
    // Tras Separar y Ajustar, como en el diseño.
    const tras = acciones.reduce((i, a, k) => (['separar', 'soloEsta', 'ajustar'].includes(a.id as string) && a.lugar === 'barra' ? k + 1 : i), 0);
    acciones.splice(tras, 0, accion);
    return { ...datos, acciones, detalle: [datos.detalle, lineaRigidez(modelo.vista, def, uids, e)].filter(Boolean).join(' · ') };
  }

  /** Un vehículo recién abierto: si es de antes y algo se puede soltar, lo pregunta. */
  alAbrir(): void {
    this.cerrarSoltados();
    this.aviso.hidden = true;
    const { modelo, def } = this.d;
    if (!esDeAntes(modelo.vista, def)) return;
    this.pendientes = porSoltar(modelo.vista, def);
    this.aviso.replaceChildren(
      parrafo('Este plano es de antes.', textoPlanoDeAntes(modelo.vista, this.pendientes)),
      boton('Dejar igual', 'dejarIgual', () => this.dejar()),
      boton('Soltar los mecanismos', 'soltar', () => this.soltar()),
    );
    this.aviso.hidden = false;
    // Con el teclado se llega con Tab y Esc vale enseguida, sin quitarle el foco a nada.
    const foco = document.activeElement;
    if (!foco || foco === document.body || foco === this.d.escena.lienzo) this.aviso.focus({ preventScroll: true });
  }

  private dejar(): void {
    this.cerrarAviso();
    this.d.taller.dejarMecanismos();
    this.d.alDejarIgual();
  }

  private soltar(): void {
    const uids = this.d.taller.soltarMecanismos();
    this.cerrarAviso();
    if (!uids.length) return;
    this.soltados.replaceChildren(parrafo('Mecanismos sueltos', `· ${textoSoltados(this.d.modelo.vista, uids)}`), boton('Deshacer', 'deshacerSoltar', () => (this.cerrarSoltados(), this.d.deshacer())));
    this.soltados.hidden = false;
    clearTimeout(this.reloj);
    this.reloj = window.setTimeout(() => this.cerrarSoltados(), SOLTADOS_MS);
  }

  private cerrarAviso(): void {
    const conFoco = this.aviso.contains(document.activeElement);
    this.aviso.hidden = true;
    if (conFoco) this.d.escena.lienzo.focus({ preventScroll: true });
  }

  private cerrarSoltados(): void {
    clearTimeout(this.reloj);
    const conFoco = this.soltados.contains(document.activeElement);
    this.soltados.hidden = true;
    if (conFoco) this.d.escena.lienzo.focus({ preventScroll: true });
  }

  private alCambiarModelo(): void {
    const { modelo, def } = this.d;
    const ahora = porSoltar(modelo.vista, def);
    this.mostrarEnMas(ahora.length > 0);
    // Deshacer desde la barra, o cambiar algo más: ya no dice la verdad.
    if (!this.soltados.hidden) this.cerrarSoltados();
    if (this.aviso.hidden) return;
    const siguen = this.pendientes.filter((u) => ahora.includes(u));
    if (modelo.vista.vivasDecididas || !siguen.length) return this.cerrarAviso();
    if (siguen.length === this.pendientes.length) return;
    this.pendientes = siguen;
    this.aviso.firstElementChild!.replaceWith(parrafo('Este plano es de antes.', textoPlanoDeAntes(modelo.vista, siguen)));
  }

  private pintarMotivo(): void {
    const razon = this.estado?.razon ?? null;
    const texto = textoRigida(razon);
    this.motivo.hidden = texto === null;
    if (texto === null) return void delete this.motivo.dataset.rigidaMotivo;
    this.motivo.dataset.rigidaMotivo = datoMotivo(razon!);
    if (this.textoMotivo.textContent !== texto) this.textoMotivo.textContent = texto;
    this.soltarDelMotivo.hidden = razon !== 'de-antes';
  }

  // ——— En cada cuadro: la cámara y el vehículo se mueven ———

  private cuadro(): void {
    const p = this.d.prueba();
    if (p) return this.cuadroPrueba(p);
    if (this.sesion) {
      this.sesion = null;
      this.avisadas.clear();
      this.avisosPrueba.replaceChildren();
    }
    const e = this.d.enTaller() ? this.estado : null;
    const g = this.d.modelo.vista;
    const { escena } = this.d;
    // Con varias articulaciones, el candado va en cada una; el recorrido, solo si es una.
    this.ponerCandados(e?.rigida ? e.uniones.map((u) => anclaDe(g, u)).filter((a) => a !== null).map((a) => escena.aPantalla(a)) : []);
    const sola = e && !e.rigida && e.uniones.length === 1 ? e.uniones[0]! : null;
    const puntos = sola ? recorridoDe(g, sola, this.elegidas.includes(sola.b.pieza) ? sola.b.pieza : sola.a.pieza).map((v) => escena.aPantalla(v)) : [];
    this.recorrido.toggleAttribute('hidden', puntos.length < 2);
    if (puntos.length < 2) return;
    const c = trazo(puntos);
    for (const t of this.recorrido.children) if (t.getAttribute('d') !== c) t.setAttribute('d', c);
  }

  private cuadroPrueba(p: { sesion: object; grafo: GrafoVehiculo; rigidas: readonly ArticulacionRigida[] }): void {
    if (this.sesion !== p.sesion) {
      this.sesion = p.sesion;
      this.avisadas.clear();
      this.avisosPrueba.replaceChildren();
      this.recorrido.toggleAttribute('hidden', true);
    }
    const abiertas = p.rigidas.filter((r) => r.razon === 'se-abrio');
    for (const r of abiertas) if (!this.avisadas.has(r.pieza)) this.avisarEnPrueba(p.grafo, r);
    const m = abiertas.length ? this.d.escena.matrizVehiculo(new Matrix4()) : null;
    this.ponerCandados(
      abiertas.flatMap((r) => {
        const u = p.grafo.uniones.find((x) => x.uid === r.union);
        const a = u && anclaDe(p.grafo, u);
        const en = a && this.d.escena.mundoAPantalla(new Vector3(...a).applyMatrix4(m!));
        return en ? [en] : [];
      }),
    );
    if (this.avisosPrueba.childElementCount) this.colocarAvisosPrueba();
  }

  private avisarEnPrueba(g: GrafoVehiculo, r: ArticulacionRigida): void {
    this.avisadas.add(r.pieza);
    const t = textoQuedoRigida(g, this.d.def, r.union, r.pieza);
    const e = document.createElement('div');
    e.dataset.aviso = 'quedo-rigida';
    e.append(parrafo(t.titulo, t.texto), boton('Taller', 'tallerDesdeRigida', () => this.d.volverAlTaller()));
    this.avisosPrueba.append(e);
    while (this.avisosPrueba.childElementCount > MAX_AVISOS_PRUEBA) this.avisosPrueba.firstElementChild!.remove();
    window.setTimeout(() => e.remove(), PRUEBA_MS);
  }

  /** Bajo las cifras y los avisos que ya estén. */
  private colocarAvisosPrueba(): void {
    let abajo = 0;
    for (const e of this.d.raiz.querySelectorAll<HTMLElement>('.bl-hud, .bl-aviso12, .bl-aviso-motor')) {
      const r = e.getBoundingClientRect();
      if (r.height > 0) abajo = Math.max(abajo, r.bottom);
    }
    const top = `${Math.round(abajo - this.d.raiz.getBoundingClientRect().top + 8)}px`;
    if (this.avisosPrueba.style.top !== top) this.avisosPrueba.style.top = top;
  }

  private ponerCandados(en: readonly { x: number; y: number }[]): void {
    while (this.candados.length < en.length) {
      const e = nuevo('div', 'bl-candado');
      e.innerHTML = CANDADO;
      this.d.raiz.append(e);
      this.candados.push(e);
    }
    this.candados.forEach((e, i) => {
      const p = en[i];
      if (e.hidden === !!p) e.hidden = !p;
      if (p) e.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
    });
  }
}
