// Arranque · F8 tanda 4 (BL-T8-ENGANCHE, opción 4b): el convoy. En el modo «Vía», «Vagones» abre la hoja «Poner en la vía» con las creaciones guardadas en Planos;
// las elegidas van enganchadas detrás de la creación del taller (la que se maneja, siempre la primera y sin prefijo, PA-18). La prueba arma un solo grafo
// copia (D-11: ni el taller ni los planos cambian): eso lo hace `src/perezoso/convoy.ts`, que llega con la vía (F20). `?convoy=2` (con `&ejemplo=locomotora&via=ovalo`) suma el vagón del contrato dos veces, para la revisión en vivo.
import type { PlanoGuardado } from '../contratos/planos';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import type { SesionPrueba } from '../manejo/prueba';
import { cifrasTrenEnVia } from '../stats/tren-via';
import { PantallaConvoy } from '../ui/convoy';
import type { Contexto } from './contexto';

export function registrarConvoy(ctx: Contexto): void {
  const { raiz, modelo, def, almacen, modoVia, modoViaUI } = ctx;
  const pantallaConvoy = new PantallaConvoy(raiz, { alCambiar: () => refrescarStatsTren() });
  ctx.pantallaConvoy = pantallaConvoy;
  /** BL-T8-CIERRE (`TrenEnVia.md` T8): «Masa del tren» y «Sube hasta» de la creación del taller con lo elegido en «Poner en la vía». */
  function refrescarStatsTren(): void {
    modoViaUI.fijarCifrasTren(cifrasTrenEnVia(modelo.grafo, def, { creaciones: pantallaConvoy.elegidasAhora.length, masaKg: pantallaConvoy.masaElegidasKg }));
  }
  ctx.refrescarStatsTren = refrescarStatsTren;
  ctx.dibujoEnganches = null;
  /** Los planos que la hoja ofrece (los guardados y, con `?convoy=`, los de ejemplo), por id: la prueba los lee de aquí. */
  ctx.planosConvoy = new Map<string, PlanoGuardado>();
  const convoyEjemplo = Number(new URLSearchParams(location.search).get('convoy') ?? 0);

  async function cargarPlanosConvoy(): Promise<PlanoGuardado[]> {
    const lista: PlanoGuardado[] = convoyEjemplo > 0 ? structuredClone((await import('../contratos/ejemplos/rieles')).PLANOS_CONVOY_EJEMPLO) : [];
    if (almacen) {
      try {
        for (const r of await almacen.listar()) {
          const p = await almacen.cargar(r.id);
          if (p && !lista.some((x) => x.id === p.id)) lista.push(p);
        }
      } catch {
        // Sin IndexedDB la hoja ofrece solo lo de ejemplo (o nada): lo dice su texto.
      }
    }
    ctx.planosConvoy = new Map(lista.map((p) => [p.id, p]));
    return lista;
  }

  ctx.alternarHojaConvoy = async (): Promise<void> => {
    if (!pantallaConvoy.hoja.hidden) return pantallaConvoy.esconderHoja();
    const lista = await cargarPlanosConvoy();
    if (!modoVia.abierto) return;
    pantallaConvoy.mostrarHoja(lista, def, pantallaConvoy.elegidasAhora);
    pantallaConvoy.hoja.querySelector<HTMLElement>('button')?.focus();
  };

  if (convoyEjemplo > 0) {
    // `?convoy=N`: N vagones del contrato ya elegidos (sin abrir la hoja), para probar el convoy con una dirección.
    const elegidas = Array.from({ length: Math.min(convoyEjemplo, 8) }, (_, i) => ({ id: i === 0 ? 'plano-vagon' : `plano-vagon-${i + 1}`, plano: 'plano-vagon' }));
    void cargarPlanosConvoy().then((lista) => {
      pantallaConvoy.cargarFilas(lista, def, elegidas);
      refrescarStatsTren();
    });
  }

  /** Cuántos cuerpos con ruedas de tren tiene la creación en la prueba (los que une una rótula se mueven aparte: el tren de 3 cuerpos da 3). */
  ctx.cuerposDeTren = (sesion: SesionPrueba, g: GrafoVehiculo): number => {
    // Cada rueda es un rayo con su propio id: cuenta el cuerpo de la pieza a la que va unida con bisagra.
    const ruedas = new Set(g.piezas.filter((p) => def(p.tipo)?.categoria === 'rueda-tren').map((p) => p.uid));
    const apoyos = g.uniones.filter((u) => u.tipo === 'bisagra' && (ruedas.has(u.a.pieza) !== ruedas.has(u.b.pieza))).map((u) => (ruedas.has(u.a.pieza) ? u.b.pieza : u.a.pieza));
    const ids = new Set(apoyos.map((uid) => sesion.sim.cuerpoDe(uid)).filter((x) => x !== undefined));
    return Math.max(1, ids.size);
  };
}
