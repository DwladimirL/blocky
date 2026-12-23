// Arranque · F17 (nodos `piezas-chicas` y `piezas-motor`, D-149, D-151): engancha las medidas que se cambian con − y + en la pieza elegida o en la que está por colocarse. Un
// cambio es un paso de Deshacer, y mantener el botón o la tecla sigue siendo el mismo paso.
import { medidaDe, medidaPrincipal, medidasAjustablesDe, pasoDeMedida, type MedidaAjustable, type MedidasPieza } from '../contratos/catalogo';
import type { Uid } from '../contratos/comunes';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { nombreCortoDe } from '../editor/conectores/nombres';
import { cambiarMedida, textoArrastra } from '../editor/motor-chico/medidas';
import { datosDeMedida, filasDeMedidas } from '../editor/motor-chico/vista-medidas';
import { mostrarEnAyuda } from '../ui/ayuda-teclas';
import { HojaMedidas, PasoDeMedida, type AccionesMedidas } from '../ui/medidas';
import type { Contexto } from './contexto';

/** Lo que las medidas comparten con los demás archivos de enganche (`ctx.medidas`). */
export interface MedidasEnJuego {
  /** La pieza y la medida que cambian − y + ahora; null si lo elegido no se ajusta. */
  readonly ahora: { pieza: Uid; medida: MedidaAjustable } | null;
}

/** Los cambios de la misma medida con menos de esto entre uno y otro son un solo paso de Deshacer, en ms. */
const VENTANA_MS = 700;

export function registrarMedidas(ctx: Contexto): void {
  const { raiz, entrada, modelo, def, taller, ui } = ctx;
  const grafo = () => modelo.vista as GrafoVehiculo;
  /** La medida que se eligió en cada tipo de pieza; sin elegir, la principal. */
  const elegida = new Map<string, string>();
  let hojaDe: Uid | null = null;
  // Para las e2e (`tests/e2e/guia-f17.cjs`): lo que costó el último cambio, sin y con volver a dibujar el vehículo.
  const ritmo = { ms: 0, total: 0 };
  if (typeof window !== 'undefined') (window as unknown as { __blockyMedidas?: object }).__blockyMedidas = ritmo;
  /** Lo que dejó dicho el último cambio, mientras el vehículo siga siendo ese. */
  let dicho: { grafo: GrafoVehiculo; texto: string | null } | null = null;

  const enUso = (): { uid?: Uid; tipo: string; medidas?: MedidasPieza } | null => {
    if (ctx.prueba || ctx.modoViaAbierto()) return null;
    const mano = taller.piezaDeMano;
    if (mano) return mano;
    const s = taller.sel.seleccion;
    return (s.tipo === 'pieza' && grafo().piezas.find((p) => p.uid === s.pieza)) || null;
  };
  const medidaEnUso = (p: { tipo: string }): MedidaAjustable | undefined => {
    const d = def(p.tipo);
    return medidasAjustablesDe(d).find((m) => m.id === elegida.get(p.tipo)) ?? medidaPrincipal(d);
  };

  const cambiarEsa = (id: string, sentido: 1 | -1): void => {
    const p = enUso();
    const m = p && medidasAjustablesDe(def(p.tipo)).find((x) => x.id === id);
    if (!p || !m) return;
    const { valor } = pasoDeMedida(m, p, sentido);
    if (valor === medidaDe(m, p)) return;
    const t0 = performance.now();
    if (p.uid === undefined) taller.medirEnMano(id, valor);
    else {
      const r = cambiarMedida(grafo(), def, p.uid, id, valor);
      if (!r.ok) return ui.aviso(`${r.motivo[0]!.toUpperCase()}${r.motivo.slice(1)}.`, 'mal');
      const texto = textoArrastra(grafo(), r);
      ritmo.ms = performance.now() - t0;
      modelo.aplicarConNombre(r.grafo, r.nombre, { grupo: `medida:${p.uid}:${id}`, ventanaMs: VENTANA_MS });
      dicho = { grafo: grafo(), texto };
    }
    const t1 = performance.now();
    refrescar();
    ritmo.ms += performance.now() - t1;
    ritmo.total = performance.now() - t0;
  };
  const acciones: AccionesMedidas & { cerrar(): void } = {
    cambiar: (s) => entrada.pulsarUnaVez(s > 0 ? 'medidaMas' : 'medidaMenos', 'toque'),
    siguiente: () => entrada.pulsarUnaVez('medidaSiguiente', 'toque'),
    cambiarEsa,
    abrirHoja: () => {
      const p = enUso();
      hojaDe = p?.uid !== undefined && hojaDe !== p.uid ? p.uid : null;
      if (hojaDe) taller.sel.cerrarHerramienta();
      refrescar();
    },
    cerrar: () => {
      hojaDe = null;
      refrescar();
    },
  };
  const paso = new PasoDeMedida(raiz, acciones);
  const hoja = new HojaMedidas(raiz, acciones);

  const refrescar = (): void => {
    const p = enUso();
    const m = p && medidaEnUso(p);
    const g = grafo();
    if (hojaDe !== null && (p?.uid !== hojaDe || !m || taller.sel.herramienta)) hojaDe = null;
    paso.mostrar(m ? datosDeMedida(g, def, p, m, dicho?.grafo === g ? dicho.texto : null) : null);
    hoja.mostrar(hojaDe === null ? null : { nombre: nombreCortoDe(g, def, hojaDe), filas: filasDeMedidas(g, def, g.piezas.find((x) => x.uid === hojaDe)!) });
  };

  entrada.fijarConsultaMedidas(() => {
    const p = enUso();
    return !!p && !!medidaEnUso(p);
  });
  const conMedida = (f: (m: MedidaAjustable, tipo: string) => void) => () => {
    const p = enUso();
    const m = p && medidaEnUso(p);
    if (m) f(m, p.tipo);
  };
  entrada.oirBoton('medidaMas', conMedida((m) => cambiarEsa(m.id, 1)));
  entrada.oirBoton('medidaMenos', conMedida((m) => cambiarEsa(m.id, -1)));
  entrada.oirBoton('medidaSiguiente', conMedida((m, tipo) => {
    const todas = medidasAjustablesDe(def(tipo));
    elegida.set(tipo, todas[(todas.findIndex((x) => x.id === m.id) + 1) % todas.length]!.id);
    refrescar();
  }));
  mostrarEnAyuda('medidas');

  // Solo se vuelve a mirar cuando cambia el vehículo, lo elegido o lo que va en la mano.
  let visto: unknown[] = [];
  const cuadro = () => {
    requestAnimationFrame(cuadro);
    const mano = taller.piezaDeMano;
    const ahora = [modelo.vista, taller.sel.seleccion, taller.sel.herramienta, mano?.tipo, mano?.medidas, ctx.prueba];
    if (ahora.every((x, i) => x === visto[i])) return;
    visto = ahora;
    refrescar();
  };
  requestAnimationFrame(cuadro);

  ctx.medidas = {
    get ahora() {
      const p = enUso();
      const medida = p && medidaEnUso(p);
      return medida && p.uid !== undefined ? { pieza: p.uid, medida } : null;
    },
  };
}
