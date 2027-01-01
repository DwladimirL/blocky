// Arranque · banco de pruebas (F6, BL-T6-BANCO): la hoja del banco con pestañas Motor, Dinamómetro y Reloj. Los controles pasan por la entrada
// (acelerador, pausa, ±15°) o por el mando del banco de la sesión. El bucle (`bucle.ts`) la pone al día cada 100 ms.
import type { GrafoVehiculo, Union } from '../contratos/vehiculo';
import { vehiculoParcial } from '../contratos/vehiculo';
import type { ResultadoManejo } from '../contratos/ordenes';
import { tanquesCableados } from '../catalogo/motor/armado';
import { puedeManejarse } from '../manejo/ordenes';
import { BANCO } from '../mundo/escenarios';
import type { BuscarDef } from '../vehiculo/geometria';
import { motoresArmados } from '../vehiculo/reconocer-mecanismos';
import { crearTrozo } from '../perezoso/cargador';
import type { DatosBanco } from '../ui/estado-banco';
import type { AccionesPanelBanco, PanelBanco, PestanaBanco } from '../ui/panel-banco';
import type { Contexto } from './contexto';
import { probarEnBanco } from './prueba';

/** La hoja del banco baja junto con la física (sin ella no hay banco), no en la carga inicial. */
const trozoBanco = crearTrozo('la hoja del banco', () => import('../perezoso/banco'), true);

/** La hoja del banco, haya llegado su código o no: guarda la pestaña pedida y muestra los datos en cuanto llega. */
export class HojaBanco {
  private panel: PanelBanco | null = null;
  private pestana: PestanaBanco | null = null;
  private pidiendo = false;
  /** Su lugar en la interfaz, para que quede en el mismo orden aunque llegue después. */
  private readonly sitio = document.createComment('banco');

  constructor(
    private readonly raiz: HTMLElement,
    private readonly acciones: AccionesPanelBanco,
  ) {
    raiz.append(this.sitio);
  }

  elegirPestana(p: PestanaBanco): void {
    this.pestana = p;
    this.panel?.elegirPestana(p);
  }

  /** `null` la esconde. Con datos y sin su código, lo pide; si la red falla, lo vuelve a pedir el cuadro siguiente. */
  actualizar(d: DatosBanco | null): void {
    const m = trozoBanco.siEsta();
    if (!m) {
      if (d && !this.pidiendo) {
        this.pidiendo = true;
        trozoBanco.cargar().catch(() => undefined).finally(() => (this.pidiendo = false));
      }
      return;
    }
    if (!this.panel) {
      if (!d) return;
      this.panel = new m.PanelBanco(this.raiz, this.acciones);
      this.sitio.replaceWith(this.panel.caja);
      if (this.pestana) this.panel.elegirPestana(this.pestana);
    }
    this.panel.actualizar(d && m.estadoPanelBanco(d));
  }
}

export function registrarBanco(ctx: Contexto): void {
  const { raiz, entrada, ui, esTactil } = ctx;
  // Para las e2e (`tests/e2e/motor-dentro.cjs`): «Verlo girar» aún no tiene botón (lo pone BL-T17-GUIA).
  if (typeof window !== 'undefined') {
    (window as unknown as { __blockyMotor?: object }).__blockyMotor = { verGirar: (conjunto: string) => verGirarConjunto(ctx, conjunto), vistas: () => ctx.escena.vistasDeMotores };
  }
  ctx.panelBanco = new HojaBanco(raiz, {
    fijarAcelerador: (v, fuente) => entrada.fijarEje('aceleradorBanco', v, fuente),
    fijarVista: (v) => ctx.prueba?.banco?.fijarVista(v),
    fijarSeccion: (sec) => ctx.prueba?.banco?.fijarSeccion(sec),
    elegirCilindro: (i) => ctx.prueba?.banco?.elegirCilindro(i),
    mover15: (sentido) => entrada.pulsarUnaVez(sentido < 0 ? 'bancoAtras15' : 'bancoAdelante15', esTactil() ? 'toque' : 'raton'),
    fijarFreno: (f) => (f === 'barrido' ? ctx.prueba?.barrer() : ctx.prueba?.banco?.fijarFreno(f)),
    fijarCarga: (nm) => ctx.prueba?.banco?.fijarCargaMano(nm),
    barrer: () => ctx.prueba?.barrer(),
    parar: () => ctx.prueba?.banco?.fijarFreno('libre'),
    ajustarPendulo: () => {
      ctx.volverAlTaller();
      ui.aviso('Ajusta el péndulo con «Ajustar»: toca el escape y cambia su largo. Probar no cambia el vehículo.');
    },
  });
}

/** Por qué un conjunto no se puede ver girar: no lleva un motor que se reconozca. */
export const MOTIVO_SIN_MOTOR_ARMADO = 'Este conjunto no tiene un motor completo que gire.';

/**
 * F17: el vehículo que prueba el banco para ver girar un conjunto: una copia solo con sus piezas, con el bloque del primer motor anclado a la mesa y su acelerador. Un
 * tanque de afuera, cableado al motor, entra también, fijo al bloque: sin él el motor no arrancaría. null si el conjunto no lleva un motor completo. Pura.
 */
export function conjuntoParaBanco(grafo: GrafoVehiculo, def: BuscarDef, conjunto: string): GrafoVehiculo | null {
  const esTanque = (tipo: string) => (def(tipo)?.combustible?.capacidadL ?? 0) > 0;
  const suyas = new Set(grafo.piezas.filter((p) => p.conjunto === conjunto).map((p) => p.uid));
  const motores = motoresArmados(vehiculoParcial(grafo, (p) => suyas.has(p.uid)), def);
  const bloques = motores.flatMap((m) => m.cilindros.map((c) => c.cilindro));
  const ancla = bloques[0];
  if (ancla === undefined) return null;
  const deAfuera = [...new Set(bloques.flatMap((uid) => tanquesCableados(grafo, esTanque, uid)))].filter((uid) => !suyas.has(uid));
  // Lo que lleva el cable hasta ese tanque puede pasar por otras piezas de afuera: en la copia va un cable directo.
  const g = structuredClone(vehiculoParcial(grafo, (p) => suyas.has(p.uid) || deAfuera.includes(p.uid)));
  delete g.logica;
  g.anclaBanco = ancla;
  deAfuera.forEach((uid, i) => {
    const union: Union = { uid: `banco-u${i}`, tipo: 'fija', a: { pieza: ancla, punto: 'banco' }, b: { pieza: uid, punto: 'banco' } };
    g.uniones = [...g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid), union];
    if (!g.cables.some((c) => (c.desde === uid && c.hasta === ancla) || (c.hasta === uid && c.desde === ancla))) g.cables.push({ uid: `banco-c${i}`, desde: uid, hasta: ancla });
  });
  for (const m of motores) {
    const uid = m.cilindros[0]!.cilindro;
    if (!g.controles.some((c) => c.pieza === uid && c.accion === 'acelerar')) g.controles.push({ pieza: uid, accion: 'acelerar', invertir: false });
  }
  return g;
}

/**
 * F17 («Verlo girar», `BancoMotor.md` v4): abre el banco con un conjunto, en la pestaña Motor y con el acelerador en 40 %. Prueba una copia: no escribe `anclaBanco` ni nada
 * del vehículo. Esc o «◀ Taller» vuelven a donde se estaba (con la mesa abierta, a la mesa). Dice por qué si no se puede.
 */
export function verGirarConjunto(ctx: Contexto, conjunto: string): ResultadoManejo {
  const g = conjuntoParaBanco(ctx.modelo.grafo, ctx.def, conjunto);
  if (!g) return { ok: false, motivo: MOTIVO_SIN_MOTOR_ARMADO };
  const ok = puedeManejarse(g, ctx.def, BANCO);
  if (ok.ok) probarEnBanco(ctx, g, conjunto);
  return ok;
}
