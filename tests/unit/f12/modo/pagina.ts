// Página de prueba de BL-T12-MODO (no es del juego: `vite build` solo arma index.html). Monta el taller (Interfaz y Escena), el modo «Vía» con la
// bandera y el modo «Escenario» con `montarModoEscenario`, sin `src/main.ts`, para recorrer los estados de `ModoEscenario.md` con capturas.
// Lo que aquí engancha a mano (pestañas, tecla V, Esc, Probar) es lo que hará BL-T12-CIERRE en el arranque.
import { cargarCatalogo } from '../../../../src/catalogo';
import { banderaEncendida, BANDERA_F12 } from '../../../../src/contratos/banderas';
import { montarModoEscenario } from '../../../../src/editor/modo-escenario';
import { abrirAlmacenEscenarios } from '../../../../src/escenarios/almacen';
import { conectarTeclado, EstadoEntrada } from '../../../../src/entrada/entrada';
import { escenarioPorId } from '../../../../src/mundo/escenarios';
import { Escena } from '../../../../src/render/escena';
import { Interfaz } from '../../../../src/ui/interfaz';
import { ModoViaUI } from '../../../../src/ui/modo-via';
import { BandaAvisos12 } from '../../../../src/perezoso/banda-avisos';
import { BotonesMundo } from '../../../../src/perezoso/botones-mundo';
import { avisoDeObjeto } from '../../../../src/render/objetos-mundo';
import '../../../../src/estilo/tokens.css';

const busca = new URLSearchParams(location.search);
const f12 = banderaEncendida(location.search, BANDERA_F12);
const raiz = document.getElementById('bl-app')!;
const lienzo = document.getElementById('bl-lienzo') as HTMLCanvasElement;
const terreno = escenarioPorId(busca.get('escenario'));
const escena = new Escena(lienzo);
escena.construirMundo(terreno);
const nada = new Proxy({}, { get: () => () => undefined });
const ui = new Interfaz(raiz, cargarCatalogo().datos.piezas, nada as never);
ui.fijarModo('taller');
const entrada = new EstadoEntrada();
conectarTeclado(entrada, window);

let enVia = false;
new BotonesMundo(raiz, f12, { entrar: () => entrar(), salir: () => salir(), probar: () => undefined, tren: () => undefined }, () => enVia);
const viaUI = new ModoViaUI(raiz, { boton: () => undefined, pestana: (p) => pestana(p) }, { f12 });
const escenario = montarModoEscenario({
  raiz,
  scene: escena.scene,
  escena,
  lienzo,
  base: terreno.id,
  nombreTerreno: terreno.nombre,
  almacen: busca.has('sin-idb') ? abrirAlmacenEscenarios(null) : undefined,
  alPestana: (p) => pestana(p),
  alProbar: (els) => {
    (window as unknown as Record<string, unknown>).__probados = els;
  },
});
let pestanaMundo: 'via' | 'objetos' = 'via';

function entrar(): void {
  if (enVia) return;
  enVia = true;
  entrada.fijarModoVia(true);
  pestana(pestanaMundo);
}
function salir(): void {
  enVia = false;
  entrada.fijarModoVia(false);
  escenario.cerrar();
  viaUI.mostrar(false);
  ui.fijarModo('taller');
}
function pestana(p: 'via' | 'objetos'): void {
  pestanaMundo = p;
  if (p === 'objetos' && f12) {
    viaUI.mostrar(false);
    escenario.abrir();
  } else {
    escenario.cerrar();
    viaUI.mostrar(true);
  }
}

// La banda de avisos de F12 (la monta el cierre bajo el HUD), para ver sus estados.
const banda = new BandaAvisos12(raiz);

let cuadro = 0;
let antes = performance.now();
function bucle(t: number): void {
  const dt = Math.min(0.05, (t - antes) / 1000);
  antes = t;
  const a = entrada.leer(cuadro++);
  if (a.pulsados.modoVia) (enVia ? salir() : entrar());
  else if (a.pulsados.subirNivel && enVia && !escenario.subirNivel()) salir();
  if (escenario.abierto) {
    escenario.procesar(a, dt);
    escenario.cuadro();
  }
  escena.dibujar();
  requestAnimationFrame(bucle);
}
requestAnimationFrame(bucle);

// Para el recorrido de capturas.
(window as unknown as Record<string, unknown>).__modo = {
  f12,
  escenario,
  entrar,
  pestana,
  banda,
  aviso: (motivo: 'cayo-fuera' | 'subido', id: string) =>
    banda.avisar(avisoDeObjeto({ id, motivo, texto: motivo === 'subido' ? `${id}: aparecía dentro de otro; subió 0,4 m` : `${id}: cayó fuera` }, escenario.editor.elementos)),
  aPantalla: (p: [number, number, number]) => escena.aPantalla(p),
};
