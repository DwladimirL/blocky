// Arranque · F10 (cierre de la tanda 5): espejo en X = 0, Duplicar volteado y modo técnico, y las acciones de F10 de la selección.
import { sinSitioParaMotores } from '../editor/motor-propio';
import { MOTIVO_LLEGA_EN_F10, seleccionDeLista, type IdAccionF10 } from '../contratos/seleccion';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { EditorTecnico } from '../editor/modo-tecnico';
import { aplicarEspejo, cruzaPlanoCentral, duplicarVolteado } from '../editor/simetria';
import { EVENTO_GUARDAR_COMO_PIEZA, type DetalleGuardarComoPieza } from '../ui/barra-contextual';
import { PanelTecnico } from '../ui/modo-tecnico';
import type { FiltroCambio } from '../vehiculo/modelo';
import type { Contexto } from './contexto';

export function registrarEspejoTecnico(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, def, ui, taller, esTactil } = ctx;
  // Espejo (D-92, `Simetria.md`): estado de la sesión, apagado al abrir. Encendido, cada cambio del grafo pasa por `aplicarEspejo` como UN paso de deshacer
  // (el filtro del modelo); si la gemela chocaría, no cambia nada y la placa dice por qué.
  ctx.espejo = false;
  const placaEspejo = document.createElement('div');
  placaEspejo.className = 'bl-placa-modo';
  placaEspejo.dataset.prueba = 'placa-espejo';
  placaEspejo.setAttribute('role', 'status');
  placaEspejo.hidden = true;
  placaEspejo.innerHTML = `<span><span aria-hidden="true">⇋</span> Espejo en X = 0 · M</span><button type="button" class="bl-boton" data-prueba="espejo-apagar" aria-label="Apagar el espejo" title="Apagar el espejo (M)">✕</button>`;
  placaEspejo.querySelector('button')!.addEventListener('click', () => ponerEspejo(false));
  raiz.appendChild(placaEspejo);
  const filtroEspejo: FiltroCambio = (antes, despues) => {
    const r = aplicarEspejo(antes, despues, def);
    if (!r.ok) return { ok: false, motivo: r.motivo ?? 'Espejo: la gemela chocaría con otra pieza.' };
    if (r.avisos[0]) ui.aviso(r.avisos[0]);
    return { ok: true, grafo: r.grafo };
  };
  function pintarPlacaEspejo(): void {
    placaEspejo.hidden = !ctx.espejo || !!ctx.prueba || ctx.modoViaAbierto();
  }
  ctx.alPintarSeleccion = pintarPlacaEspejo;
  ctx.alCambiarCandidata = () => entrada.fijarHaySeleccion((taller.sel.seleccion.tipo !== 'nada' || taller.hayCandidataEnSuperficie) && !ctx.prueba && !ctx.modoViaAbierto());
  function ponerEspejo(si: boolean): void {
    ctx.espejo = si;
    escena.mostrarPlanoEspejo(si);
    if (si) raiz.dataset.espejo = '';
    else delete raiz.dataset.espejo;
    modelo.ponerFiltro(si ? filtroEspejo : null, (m) => ui.aviso(m, 'mal'));
    taller.ponerEspejo(si);
    pintarPlacaEspejo();
    ctx.pintarSeleccion();
  }
  ctx.ponerEspejo = ponerEspejo;
  // Modo técnico (D-91, `ModoTecnico.md`): la hoja en milímetros y décimas de grado. El interruptor vive en «Más»; la preferencia se recuerda.
  const editorTecnico = new EditorTecnico(modelo, def, taller.sel);
  const panelTecnico = new PanelTecnico(raiz, editorTecnico, {
    alPrevia: (r) => taller.previaExterna(r ? { grafo: r.grafo, piezas: r.piezas, valida: r.ok, titulo: r.cambios[0] ?? 'Modo técnico', ...(r.motivo ? { motivo: r.motivo } : {}) } : null),
    alPlaca: (t) => t && ui.aviso(t),
    alAviso: (t, ok) => ui.aviso(t, ok ? 'info' : 'mal'),
    alCambiarModo: () => ctx.pintarSeleccion(),
  });
  ctx.editorTecnico = editorTecnico;
  ctx.panelTecnico = panelTecnico;
  taller.sel.escuchar(() => panelTecnico.actualizar());
  modelo.alCambiar(() => panelTecnico.actualizar());
  // Lo que las acciones de F10 necesitan del taller (`ContextoAcciones.f10`) y quién las hace. Elegir todo, por caja y guardar como pieza llegan en la tanda 6.
  const listasF10: IdAccionF10[] = ['espejo', 'duplicarVolteado', 'modoTecnico', 'elegirTodo', 'elegirCaja', 'guardarComoPieza'];
  taller.sel.ponerOyentes({
    contextoF10: () => ({ listas: listasF10, espejo: ctx.espejo, modoTecnico: panelTecnico.encendido, cruzaX0: (u) => cruzaPlanoCentral(modelo.vista as GrafoVehiculo, def, u) }),
    accionF10: (id, uids) => {
      switch (id) {
        case 'espejo':
          ponerEspejo(!ctx.espejo);
          return { ok: true, aviso: ctx.espejo ? 'Espejo en X = 0: lo que hagas de un lado se repite del otro.' : 'Espejo apagado.' };
        case 'duplicarVolteado': {
          const g = modelo.vista as GrafoVehiculo;
          const lleno = sinSitioParaMotores(g, g.piezas.filter((p) => uids.includes(p.uid)));
          if (lleno) return { ok: false, motivo: lleno };
          const r = duplicarVolteado(modelo.grafo, def, uids);
          if (!r.ok) return { ok: false, motivo: r.motivo ?? 'No se puede voltear.' };
          modelo.aplicarCambio(r.grafo);
          if (modelo.ultimoRechazo) return { ok: false, motivo: modelo.ultimoRechazo };
          taller.sel.elegir(seleccionDeLista(modelo.vista as GrafoVehiculo, r.piezas));
          return { ok: true, aviso: r.avisos[0] ?? 'Duplicado volteado en X = 0.' };
        }
        case 'modoTecnico':
          panelTecnico.alternar();
          return { ok: true };
        // BL-T10-SELECCION: «Por caja» arma la caja (el próximo arrastre la dibuja); «Guardar como pieza» solo avisa a «Mis piezas» con los uids.
        case 'elegirCaja':
          ctx.selPantalla.armarCaja(true);
          return { ok: true, aviso: esTactil() ? 'Arrastra el dedo para dibujar la caja: entra lo que toca. Esc o ✕ lo deja.' : 'Arrastra para dibujar la caja: entra lo que toca. Esc lo deja.' };
        case 'guardarComoPieza':
          document.dispatchEvent(new CustomEvent<DetalleGuardarComoPieza>(EVENTO_GUARDAR_COMO_PIEZA, { detail: { piezas: [...uids] } }));
          return { ok: true };
        default:
          return { ok: false, motivo: MOTIVO_LLEGA_EN_F10 };
      }
    },
  });
}
