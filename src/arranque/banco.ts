// Arranque · banco de pruebas (F6, BL-T6-BANCO): la hoja del banco con pestañas Motor, Dinamómetro y Reloj. Los controles pasan por la entrada
// (acelerador, pausa, ±15°) o por el mando del banco de la sesión. El bucle (`bucle.ts`) la pone al día cada 100 ms.
import { PanelBanco } from '../ui/panel-banco';
import type { Contexto } from './contexto';

export function registrarBanco(ctx: Contexto): void {
  const { raiz, entrada, ui, esTactil } = ctx;
  ctx.panelBanco = new PanelBanco(raiz, {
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
