// Nodo `primeros-pasos` (BL-MJ-4): la guía corta de 5 pasos (de cero a probar un carro) y la hoja «Kits y ejemplos»
// (F18: los kits de fábrica que se arman por etapas y la galería de ejemplos), las dos en «Más» de la barra; la hoja, también con Mayús + K.
// La guía se abre sola la primera vez (`debeAbrirseSola`), «Saltar» la cierra y no vuelve sola. Abrir un ejemplo con piezas en el taller pregunta
// antes (guardar como plano y abrir · abrir sin guardar · cancelar): lo que había no se pierde sin preguntar.
import { EVENTO_ABRIR_KITS } from '../arranque/kit';
import type { Contexto } from '../arranque/contexto';
import { HojaEjemplos, MenuMas, PlacaGuia } from '../ui/primeros-pasos';
import { abrirTrozo } from '../perezoso/cargador';
import { trozoEjemplos } from '../perezoso/ejemplos-enganche';
import type { EjemploGaleria } from './galeria';
import type { KitDeFabrica } from './kits';
import { contarPiezas, debeAbrirseSola, GuiaPrimerosPasos, marcarGuiaVista } from './guia';

export { PASOS_GUIA } from './guia';

function almacenLocal(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const dosCifras = (n: number) => String(n).padStart(2, '0');

export function registrarPrimerosPasos(ctx: Contexto): void {
  const { raiz, modelo, ui } = ctx;
  const modo = () => raiz.dataset.modo ?? 'taller';
  const conteo = () => contarPiezas(modelo.grafo);
  let guia: GuiaPrimerosPasos | null = null;

  const placa = new PlacaGuia(raiz, {
    siguiente: () => {
      guia?.siguiente(conteo(), modo());
      pintar(false);
    },
    saltar: () => {
      guia?.saltar();
      pintar(false);
    },
  });

  function pintar(foco: boolean): void {
    if (!guia) return;
    const p = guia.paso;
    if (p) {
      placa.mostrar({ numero: guia.numero, total: guia.total, titulo: p.titulo, texto: p.texto, objetivo: p.objetivo }, foco);
      return;
    }
    const fin = guia.fin!;
    guia = null;
    placa.esconder();
    marcarGuiaVista(almacenLocal(), fin);
    if (fin === 'terminada') ui.aviso('¡Listo! Ya armaste y probaste un carro. En «Más» están la guía otra vez y los ejemplos para seguir.');
    else ui.aviso('Guía cerrada. La vuelves a abrir en «Más» · Guía de primeros pasos.');
  }

  function abrirGuia(foco: boolean): void {
    guia = new GuiaPrimerosPasos(conteo(), modo());
    pintar(foco);
  }

  const notar = () => {
    if (guia?.notar(conteo(), modo())) pintar(false);
  };
  modelo.alCambiar(notar);
  new MutationObserver(notar).observe(raiz, { attributes: true, attributeFilter: ['data-modo'] });

  const hoja = new HojaEjemplos(raiz, {
    abrir: (e, guardarAntes) => void abrirDeGaleria(e, guardarAntes),
    kit: (k, armado, guardarAntes) => void abrirKit(k, armado, guardarAntes),
  });
  // F20 (BL-T20-PESO): los kits, los ejemplos y sus vehículos llegan al abrir la hoja; quien toca algo de ella ya los tiene.
  const abrirHoja = () => abrirTrozo(trozoEjemplos, (m) => hoja.abrir(m.KITS_DE_FABRICA, m.EJEMPLOS_GALERIA, modelo.vista.piezas.length, !!ctx.almacen, ctx.f12));

  async function guardarLoDeAntes(nombre: string): Promise<void> {
    const t = new Date();
    await ctx.guardarPlano(`Antes de «${nombre}» ${dosCifras(t.getHours())}:${dosCifras(t.getMinutes())}`);
  }

  async function abrirKit(k: KitDeFabrica, armado: boolean, guardarAntes: boolean): Promise<void> {
    if (guardarAntes) await guardarLoDeAntes(k.nombre);
    // El kit dice solo qué sigue: con la placa de los primeros pasos encima habría dos guías a la vez.
    if (guia) {
      guia = null;
      placa.esconder();
      marcarGuiaVista(almacenLocal(), 'saltada');
    }
    if (armado) {
      if ((await trozoEjemplos.cargar()).abrirKitArmado(ctx, k.id)) ui.aviso(`«${k.nombre}» abierto, ya armado. ${k.ensena}`);
      return;
    }
    const r = ctx.kit?.abrir(k.crear());
    if (r && !r.ok) ui.aviso(`El kit no se puede armar: ${r.motivo}.`, 'mal');
  }

  async function abrirDeGaleria(e: EjemploGaleria, guardarAntes: boolean): Promise<void> {
    if (guardarAntes) await guardarLoDeAntes(e.nombre);
    // Un ejemplo que necesita el modo Escenario sin la bandera `?f12`: se abre con la dirección que la trae.
    const m = await trozoEjemplos.cargar();
    const dir = m.direccionParaEjemplo(e, location.search, ctx.f12);
    if (dir) {
      location.assign(dir);
      return;
    }
    if (await m.abrirEjemplo(ctx, e.id)) ui.aviso(`Ejemplo «${e.nombre}» abierto. ${e.ensena}`);
  }

  const barra = raiz.querySelector<HTMLElement>('.bl-barra');
  if (barra) {
    new MenuMas(barra, {
      guia: () => abrirGuia(true),
      ejemplos: abrirHoja,
      antesDeMotores: () => ctx.autoguardado.ya(),
    });
  }
  document.addEventListener(EVENTO_ABRIR_KITS, () => !hoja.abierta && abrirHoja());

  if (debeAbrirseSola(almacenLocal(), location.search, typeof navigator !== 'undefined' && navigator.webdriver === true)) abrirGuia(true);
}
