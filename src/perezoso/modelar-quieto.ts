// Modelar y «Dibujar» mientras su trozo no llega (F20, BL-T20-PESO): contestan como los de verdad sin nada abierto, y lo que los abre pide el trozo y se hace al
// llegar. Lo que aquí falta solo lo usa el propio trozo.
import { PASO_SUBELEMENTO_M, ACCIONES_F11, ETIQUETAS_F11, MOTIVO_NO_MOLDEABLE, esMoldeable, pestanasModelarF11, pestanasModelarF16, type AccionSeleccion, type PestanaModelar, type SeleccionTaller } from '../contratos/seleccion';
import { nombrePieza } from '../contratos/nombres';
import type { PiezaColocada } from '../contratos/vehiculo';
import type { Dibujar } from '../editor/dibujo/controlador';
import type { AnfitrionModelarF11, ModelarF11 } from '../ui/modelar/controlador';

type Anfitrion = Pick<AnfitrionModelarF11, 'sel' | 'def' | 'modelo' | 'sincronizarPanel' | 'elegirPestana'>;

const accion = (id: string, etiqueta: string, lugar: 'barra' | 'mas', motivo?: string): AccionSeleccion =>
  ({ id, etiqueta, herramienta: id === 'modelar' ? 'modelar' : null, disponible: motivo === undefined, lugar, ...(motivo === undefined ? {} : { motivo }) }) as unknown as AccionSeleccion;

function elegida(h: Anfitrion): PiezaColocada | undefined {
  const s = h.sel.seleccion as SeleccionTaller;
  const uid = s.tipo === 'pieza' || s.tipo === 'punto' || s.tipo === 'subelemento' ? s.pieza : null;
  return uid === null ? undefined : (h.modelo.vista.piezas.find((p) => p.uid === uid) as PiezaColocada | undefined);
}

/** `pedir` hace algo con Modelar cuando llegue; `abrirSolo` lo trae porque se abrió la hoja, una vez por apertura. */
export function modelarQuieto(h: Anfitrion, pedir: (hacer: (m: ModelarF11) => void) => void): ModelarF11 {
  let pedido = false;
  const quieto = {
    pestanaF11: null,
    arrastrandoAsa: false,
    get claseSubelementoF11() {
      return h.sel.claseSubelemento ?? 'cara';
    },
    pasoSubelementoF11M: PASO_SUBELEMENTO_M,
    pestanasHoja: () => {
      const p = elegida(h);
      return p ? pestanasModelarF16(p, h.def(p.tipo)) : (h.sel.pestanas('modelar') as PestanaModelar[]);
    },
    dejarPestana: () => {},
    elegirPestanaF11(p) {
      if (p !== 'forma') return pedir((m) => void m.elegirPestanaF11(p)), { ok: true };
      if (h.sel.herramienta === 'modelar' && h.sel.pestana !== 'forma') return h.elegirPestana('forma');
      h.sincronizarPanel();
      return { ok: true };
    },
    sincronizar() {
      const abierta = h.sel.herramienta === 'modelar';
      if (abierta && !pedido) pedir(() => {});
      pedido = abierta;
      return false;
    },
    teclas: () => false,
    subirNivel: () => false,
    accion(id) {
      if (id === 'quitarSubelemento') {
        h.sel.soltarSubelemento();
        h.sincronizarPanel();
        return { ok: true };
      }
      if (id !== 'repetir' && !(ACCIONES_F11 as readonly string[]).includes(id)) return null;
      pedir((m) => void m.accion(id));
      return { ok: true };
    },
    gizmoTapado: () => false,
    listasF11: () => ACCIONES_F11,
    accionesBarraF11() {
      const s = h.sel.seleccion;
      const repetir = s.tipo === 'pieza' || s.tipo === 'varias' || s.tipo === 'grupo' ? [accion('repetir', 'Repetir', 'mas')] : [];
      if (s.tipo === 'pieza') {
        const p = elegida(h);
        const d = p && h.def(p.tipo);
        if (!p || !d || esMoldeable(p, d) || pestanasModelarF11(p, d).length > 0) return repetir;
        const nombre = nombrePieza(h.modelo.vista, p.uid, h.def);
        // El mismo artículo de `articuloDe` (`src/ui/modelar/hoja-modelar.ts`, que llega con el trozo).
        return [accion('modelar', 'Modelar', 'barra', `${/^\S*[aá](\s|$)/i.test(nombre) ? 'La' : 'El'} ${nombre} no se moldea. ${MOTIVO_NO_MOLDEABLE}`), ...repetir];
      }
      if (s.tipo !== 'varias') return repetir;
      const motivo =
        s.piezas.length !== 2
          ? 'Combinar junta exactamente 2 piezas: elige dos con «Elegir más».'
          : s.piezas.some((u) => {
                const p = h.modelo.vista.piezas.find((x) => x.uid === u) as PiezaColocada | undefined;
                return !p || !esMoldeable(p, h.def(p.tipo));
              })
            ? MOTIVO_NO_MOLDEABLE
            : undefined;
      return [accion('combinar', ETIQUETAS_F11.combinar, 'barra', motivo), ...repetir];
    },
    estadoGizmoAsaF11: () => null,
    empezarAsaF11: () => false,
    arrastrarAsaF11: () => {},
    soltarAsaF11: () => ({ ok: true }),
    cancelarAsaF11: () => false,
    punteroF11: () => false,
    soltarPunterosF11: () => {},
  } satisfies Partial<ModelarF11>;
  return quieto as unknown as ModelarF11;
}

export function dibujarQuieto(h: Anfitrion, pedir: (hacer: (d: Dibujar) => void) => void): Dibujar {
  const abrir: Dibujar['abrir'] = (o) => {
    if (!quieto.hayPieza) return { ok: false, motivo: 'Elige una pieza para dibujar en ella.' };
    pedir((d) => void d.abrir(o));
    return { ok: true };
  };
  const quieto = {
    abierta: false,
    enGesto: false,
    get hayPieza() {
      const s = h.sel.seleccion;
      return (s.tipo === 'pieza' || s.tipo === 'punto') && elegida(h) !== undefined;
    },
    abrir,
    cerrar: () => {},
    terminar() {
      h.sel.cerrarHerramienta();
      h.sincronizarPanel();
    },
    sincronizar: () => false,
    teclas(a) {
      if (!a.pulsados.dibujar) return false;
      abrir();
      return true;
    },
    subirNivel: () => false,
    alCargarPlano: () => {},
    deshacerContorno: () => false,
    puntero: () => 'no',
    soltarPunteros: () => {},
  } satisfies Partial<Dibujar>;
  return quieto as unknown as Dibujar;
}
