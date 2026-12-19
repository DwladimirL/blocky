// Arranque · escenario-armado (F12, BL-T12-CIERRE, D-105/D-110): con `?f12`, la pestaña «Objetos» de «Mundo» es el modo «Escenario» (`montarModoEscenario`,
// BL-T12-MODO): poner cajas, pelotas, cintas y empujadores en el terreno, con «Mis escenarios» del terreno. El escenario abierto va a cada prueba como copia
// (`prueba.ts`, D-11) y la banda de avisos de F12 sale bajo el HUD (`bucle-juego.ts`). Sin la bandera no se monta nada: el juego queda como F11.
import { Vector3 } from 'three';
import { montarModoEscenario } from '../editor/modo-escenario';
import { BandaAvisos12 } from '../ui/modo-escenario';
import type { Contexto } from './contexto';
import { registrarToquePrueba } from './toque-prueba';

export function registrarEscenario(ctx: Contexto): void {
  ctx.modoEscenario = null;
  // La banda va también sin `?f12`: ahí solo dice A6 («La cinta está quieta en esta versión.») al probar un vehículo con Cinta (BL-F12-VIVO 6, `Cinta.md` C8).
  ctx.bandaAvisos = new BandaAvisos12(ctx.raiz);
  if (!ctx.f12) return;
  const { raiz, escena, lienzo, escenario } = ctx;
  const modo = montarModoEscenario({
    raiz,
    scene: escena.scene,
    escena,
    lienzo,
    base: escenario.id,
    nombreTerreno: escenario.nombre,
    // «Probar ▶» del modo: sale del mundo y prueba con el escenario abierto (la prueba lo lee de `ctx.modoEscenario`, como cualquier «Probar ▶»).
    alProbar: () => {
      ctx.salirVia();
      ctx.entrarPrueba();
    },
    alPestana: (p) => ctx.elegirPestanaMundo(p),
  });
  ctx.modoEscenario = modo;
  // Tocar la escena en «Mundo · Objetos» le da el foco al lienzo: así Tab pasa de objeto (con el foco en un botón, Tab recorre los botones, como siempre).
  lienzo.addEventListener('pointerdown', () => {
    if (modo.abierto && document.activeElement !== lienzo) lienzo.focus({ preventScroll: true });
  });
  ctx.toquePrueba = registrarToquePrueba(ctx);
  registrarDepuracionF12(ctx);
  // Los objetos del último escenario del terreno se ven también en el taller (el dibujo queda en la escena aunque el modo esté cerrado).
  void modo.listo.then(() => {
    if (!modo.abierto && !ctx.prueba) modo.dibujo.dibujar(modo.editor.elementos, null);
  });
}

/** Para las pruebas de punta a punta de F12 (`tests/e2e/f12.cjs`): el modo, los objetos de la prueba, la banda y las cintas. Sin efecto en el juego. */
export function registrarDepuracionF12(ctx: Contexto): void {
  if (!ctx.f12) return;
  (window as unknown as Record<string, unknown>).__blockyF12 = {
    modo: () => ctx.modoEscenario,
    abierto: () => !!ctx.modoEscenario?.abierto,
    elementos: () => ctx.modoEscenario?.editor.elementos ?? [],
    poses: () => ctx.prueba?.sim.objetos?.poses() ?? [],
    cintas: () => ctx.prueba?.sim.cintas?.lecturas() ?? [],
    banda: () => ctx.bandaAvisos?.pendientes ?? [],
    aPantalla: (p: [number, number, number]) => ctx.escena.aPantalla(p),
    /** BL-T12-ARREGLOS: tocar en la prueba (objeto, Cinta o nada), la placa y la insignia. */
    tocarEnPrueba: (x: number, y: number) => ctx.toquePrueba?.tocar(x, y) ?? null,
    placa: () => (ctx.toquePrueba && !ctx.toquePrueba.placa.hidden ? ctx.toquePrueba.placa.textContent : null),
    insignia: () => !!ctx.toquePrueba && !ctx.toquePrueba.insignia.hidden,
    enPantallaPrueba: (p: [number, number, number]) => ctx.escena.mundoAPantalla(new Vector3(...p)),
  };
}
