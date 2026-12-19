// Arranque · interfaz-informacion: la interfaz HTML sobre el lienzo (paleta, hoja de stats, barra contextual, planos) y el diagnóstico en pantalla.
import type { IdAccionSeleccion } from '../contratos/seleccion';
import { Interfaz } from '../ui/interfaz';
import type { Contexto } from './contexto';

export function registrarInterfaz(ctx: Contexto): void {
  const { raiz, escena, entrada, modelo, catalogo, esTactil } = ctx;
  ctx.mostrarDiag = (d) => {
    ctx.diagnostico = d;
    ctx.ui.mostrarDiagnostico(d);
    escena.marcarPiezas(d);
  };
  // F12 (D-108): sin `?f12`, la Cinta no va en la paleta (el catálogo la trae para abrir planos que ya la tienen).
  const piezasDePaleta = ctx.f12 ? catalogo.datos.piezas : catalogo.datos.piezas.filter((p) => !p.cinta);
  ctx.ui = new Interfaz(raiz, piezasDePaleta, {
    tomarPieza: (id) => ctx.taller.tomarPieza(id),
    probar: () => ctx.entrarPrueba(),
    volver: () => ctx.volverAlTaller(),
    reiniciar: () => entrada.pulsarUnaVez('reiniciar'),
    deshacer: () => modelo.deshacer(),
    rehacer: () => modelo.rehacer(),
    confirmarVistaPrevia: () => ctx.taller.aplicar('toque'),
    cancelarVistaPrevia: () => ctx.taller.cancelarVistaPrevia(),
    // Planos abre en su pestaña «Planos»; «Biblioteca ›» de la paleta la abre en «Ensambles».
    abrirPlanos: () => void ctx.abrirPlanos().then(() => ctx.elegirPestanaPlanos('planos')),
    guardarPlano: (nombre) => void ctx.guardarPlano(nombre),
    cargarPlano: (id) => void ctx.cargarPlano(id),
    exportarPlano: (id) => void ctx.exportarPlano(id),
    importarArchivo: (f) => void ctx.importar(f),
    borrarPlano: (id) => void ctx.borrarPlano(id),
    // F9 (cierre de la tanda 3): «◀ Taller» pasa por la acción abstracta `subirNivel` (como Esc); la barra contextual, la placa y su ✕ llegan al editor.
    pulsar: (b) => entrada.pulsarUnaVez(b, esTactil() ? 'toque' : 'raton'),
    accionSeleccion: (id: IdAccionSeleccion) => void ctx.taller.aplicarAccion(id),
    tamanoSeleccion: (f: number) => void ctx.taller.tamanoSeleccion(f),
    pasoGiroSeleccion: (g: number) => ctx.taller.ponerPasoGiroGrupo(g),
    renombrar: (_pieza, nombre) => ctx.taller.renombrarElegida(nombre).ok,
    soltarSeleccion: () => void ctx.taller.sel.elegir({ tipo: 'nada' }),
  });
}
