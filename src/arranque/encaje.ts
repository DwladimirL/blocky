// Arranque · F16 (nodo `encaje-conectores`, D-140): engancha la pieza en la mano. El taller calcula el encaje (`ManoEncaje`); aquí se une con la entrada (teclas de
// `TECLAS_F16`), la barra de la mano, las cifras de antes y después, los botones a la vista según el ritmo, el destello y el aviso para el sonido.
import type { EncajeEnMano } from '../contratos/conectores';
import { papelDeTipo, TIPO_DE_PAPEL } from '../contratos/motor-chico';
import type { GrafoVehiculo, Union } from '../contratos/vehiculo';
import { EVENTO_ENCAJE, type DetalleEncaje } from '../editor/conectores/evento';
import { nombreCortoDe } from '../editor/conectores/nombres';
import type { VistaMano } from '../editor/conectores/taller-mano';
import { masaDePiezasKg } from '../ensambles/guardar';
import { FPS_BAJAR, FPS_SUBIR } from '../rendimiento/calidad';
import { formatear } from '../ui/cifras';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { gancho } from '../ui/motor-propio/gancho';
import { BarraMano, CifrasDeMano, textoEncajada, textoPlaca } from '../ui/mano-encaje';
import { textoLazo } from '../editor/motor-chico/lugar';
import { TIPO_CONJUNTO } from '../editor/mesa/montar';
import type { Contexto } from './contexto';

/** Lo que el encaje comparte con los demás archivos de enganche (`ctx.encaje`). */
export interface EncajeEnJuego {
  /** Qué guía a la pieza en la mano; null con la mano vacía. */
  readonly enMano: EncajeEnMano | null;
  /** Los botones a la vista y si el ritmo bajo los recorta. */
  readonly botones: { cuantos: number; ritmoBajo: boolean; aLaVista: boolean };
}

/** Las cifras se calculan con la pieza quieta este rato: recalcular la hoja entera en cada movimiento del dedo costaría más que el encaje. */
const ESPERA_CIFRAS_MS = 150;
/** El ritmo tiene que seguir bajo (o alto) este rato para esconder (o devolver) los botones lejanos. */
const ESPERA_RITMO_MS = 2000;

const avisarSonido = (tipo: DetalleEncaje['tipo']) => document.dispatchEvent(new CustomEvent<DetalleEncaje>(EVENTO_ENCAJE, { detail: { tipo } }));

const pareja = (u: Union) => [u.a.pieza, u.b.pieza].sort().join('|');

/** ¿Se separó alguna pareja que estaba encajada? Borrar las dos piezas o cambiar de vehículo no es separar. Pura. */
export function seSeparo(antes: Pick<GrafoVehiculo, 'uniones'>, despues: Pick<GrafoVehiculo, 'piezas' | 'uniones'>): boolean {
  const unidas = new Set(despues.uniones.map(pareja));
  const quedan = new Set(despues.piezas.map((p) => p.uid));
  return antes.uniones.some((u) => u.conector && !unidas.has(pareja(u)) && (quedan.has(u.a.pieza) || quedan.has(u.b.pieza)));
}

export function registrarEncaje(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, taller, ui } = ctx;
  let vista: VistaMano | null = null;
  const barra = new BarraMano(raiz, {
    girar: () => entrada.pulsarUnaVez('encajeGirar', 'toque'),
    siguiente: () => entrada.pulsarUnaVez('encajeSiguiente', 'toque'),
    colocar: () => entrada.pulsarUnaVez('colocar', 'toque'),
    deshacer: () => entrada.pulsarUnaVez('deshacer', 'toque'),
    suelto: () => taller.alternarSuelto(),
    soltarPieza: () => taller.tomarPieza(null),
    eje: (e) => taller.elegirEjeMano(e),
    espejo: () => ctx.ponerEspejo(!ctx.espejo),
    libre: () => taller.fijarLibre(true),
    unirAMano: () => taller.unirAMano(),
    elegirConector: (i) => taller.elegirEncaje(i),
    arreglar: () => {
      if (taller.motorEnMano) gancho.de?.arreglar();
      else if (vista?.arreglo) taller.medirEnMano(vista.arreglo.medida, vista.arreglo.valor);
    },
  });
  const cifras = new CifrasDeMano(() => raiz.querySelector('[data-prueba="panel-stats"]'));
  let relojCifras = 0;
  const pedirCifras = () => {
    window.clearTimeout(relojCifras);
    if (!vista?.valida) return cifras.mostrar(null);
    relojCifras = window.setTimeout(() => cifras.mostrar(taller.diferenciaDeMano), ESPERA_CIFRAS_MS);
  };
  /** Qué pieza del motor tiene que estar antes que la de la mano: sin bloque no hay dónde poner nada, y la biela y el volante van en el cigüeñal. */
  const vaAntes = (tipo: string): string | null => {
    const papel = papelDeTipo(tipo);
    if (papel === null || papel === 'bloque') return null;
    const hay = new Set((taller.vistaMesa()?.piezas ?? modelo.vista.piezas).map((p) => papelDeTipo(p.tipo)));
    if (!hay.has('bloque')) return 'el Bloque';
    return (papel === 'biela' || papel === 'volante') && !hay.has('ciguenal') ? 'el Cigüeñal' : null;
  };
  taller.ponerPantallaMano({
    alMano: (mano) => {
      // F17 (D-148): un conjunto entero en la mano no viene del portapapeles, y su «no» lo dice quien lo monta.
      const conjunto = mano?.tipo === TIPO_CONJUNTO;
      // F24 (M9, M10): un motor propio dice si cabe, hacia dónde va la caja y cuánto hay que subirlo.
      const motor = mano && (gancho.de?.placa(mano) ?? null);
      const v = mano && conjunto ? { ...mano, pegando: false } : mano && motor ? { ...mano, arreglo: motor.arreglo === null ? null : { medida: '', valor: 0, texto: motor.arreglo } } : mano;
      vista = v;
      const no = conjunto ? taller.motivoDeMontaje : null;
      const g = modelo.vista as GrafoVehiculo;
      const puesta = v && ((v.conectores ?? 0) > 1 || (v.tipo === TIPO_DE_PAPEL.piston && v.encaje.estado === 'conector')) ? v.encaje.candidatos[v.encaje.elegido ?? 0]?.puesta.pieza : undefined;
      barra.mostrar(v, v && no ? { icono: 'no', texto: no.texto, motivo: no.motivo as 'choca' } : motor ? motor.placa : v && textoPlaca(v, { hayPiezas: modelo.vista.piezas.length > 0, forma: taller.formaDeEncajar, nombreDe: (uid) => nombreCortoDe(g, def, uid), peso: v.chica && !conjunto && taller.piezaDeMano ? `${formatear(masaDePiezasKg([{ ...taller.piezaDeMano, uid: '', posicion: [0, 0, 0], rotacion: [0, 0, 0], enGrilla: false }], def), 1)} kg` : null, antes: vaAntes(v.tipo), lazo: puesta === undefined ? null : textoLazo(g, def, v.tipo, puesta), nombrePropio: (uid) => !!modelo.vista.piezas.find((p) => p.uid === uid)?.nombre }));
      if (v) barra.tomarFoco();
      pedirCifras();
      ctx.alCambiarCandidata();
    },
    alEncajar: (d) => {
      barra.mostrarEncajada(textoEncajada(d.nombreCon));
      const { x, y } = escena.aPantalla(d.donde);
      barra.destello(x, y);
      avisarSonido('encaja');
    },
  });
  escena.verBotones();
  entrada.fijarConsultaMano(() => (ctx.prueba || ctx.modoViaAbierto() ? null : taller.guiaMano));
  mostrarEnAyuda('encajar');

  let antes = modelo.vista as GrafoVehiculo;
  modelo.alCambiar(() => {
    const ahora = modelo.vista as GrafoVehiculo;
    if (seSeparo(antes, ahora)) avisarSonido('separa');
    antes = ahora;
  });

  // El centro y el ancho de la escena libre, para la barra; los aros, en su sitio aunque gire la cámara; y el ritmo.
  let desde = performance.now();
  let bajo = false;
  let firma = '';
  const cuadro = (ahora: number) => {
    requestAnimationFrame(cuadro);
    if (ctx.prueba) return;
    const z = escena.zonaReservada;
    const ancho = escena.lienzo.clientWidth - z.izquierda - z.derecha;
    const f = `${z.izquierda}|${ancho}`;
    if (f !== firma) {
      firma = f;
      barra.caja.style.setProperty('--mano-centro', `${Math.round(z.izquierda + ancho / 2)}px`);
      barra.caja.style.setProperty('--mano-ancho', `${Math.round(ancho - 16)}px`);
    }
    barra.seguir((p) => escena.aPantalla(p));
    const fps = ctx.medidor.fps;
    if (!(fps > 0) || (bajo ? fps < FPS_SUBIR : fps >= FPS_BAJAR)) desde = ahora;
    else if (ahora - desde > ESPERA_RITMO_MS) {
      bajo = !bajo;
      desde = ahora;
      barra.fijarRitmo(bajo);
      if (bajo && vista) ui.aviso('Ritmo bajo: se ven solo los botones a 2 m o menos de la pieza.');
    }
    escena.fijarRitmoBotones(bajo, taller.posicionDeMano);
  };
  requestAnimationFrame(cuadro);

  ctx.encaje = {
    get enMano() {
      return vista?.encaje ?? null;
    },
    get botones() {
      return escena.estadoBotones;
    },
  };
}
