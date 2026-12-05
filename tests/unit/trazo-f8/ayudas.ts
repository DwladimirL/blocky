// F8 tanda 4 (BL-T8-TRAZO): ayudas de las pruebas del trazo libre.
import type { Vec3 } from '../../../src/contratos/comunes';
import type { TramoVia, Via } from '../../../src/contratos/rieles';
import { EditorVia } from '../../../src/rieles/editor-via';

/** Los 5 puntos de `VIA_LIBRE_EJEMPLO` en el mundo, como se tocan en el suelo (a nivel; la altura se sube después con la hoja). */
export const TOQUES_EJEMPLO: Vec3[] = [
  [20, 0, 0],
  [20, 0, 5],
  [22, 0, 10],
  [22, 0, 15],
  [20, 0, 20],
];

/** Dibuja el trazo del ejemplo como lo haría el jugador: 5 toques y la altura de los puntos 3, 4 y 5 con «Altura +» (pasos de 0,25 m). */
export function dibujarEjemplo(ed: EditorVia = new EditorVia()): EditorVia {
  ed.elegir('trazo');
  ed.anadirPunto(TOQUES_EJEMPLO[0]!);
  ed.anadirPunto(TOQUES_EJEMPLO[1]!);
  ed.anadirPunto(TOQUES_EJEMPLO[2]!);
  ed.desplazarPunto(0, 0, 1); // punto 3 a 0,25 m
  ed.anadirPunto(TOQUES_EJEMPLO[3]!); // hereda 0,25 m
  ed.desplazarPunto(0, 0, 1); // punto 4 a 0,5 m
  ed.anadirPunto(TOQUES_EJEMPLO[4]!); // hereda 0,5 m
  return ed;
}

/** Forma y pose de los tramos (sin ids), redondeadas, para comparar vías. */
export function poses(v: Via | readonly TramoVia[]): string {
  const ts = Array.isArray(v) ? v : (v as Via).tramos;
  const r = (x: number) => Math.round(x * 1e6) / 1e6 + 0;
  return JSON.stringify(
    ts.map((t: TramoVia) => ({
      forma: t.forma.tipo === 'libre' ? { tipo: 'libre', puntos: t.forma.puntos.map((p) => p.map(r)) } : t.forma,
      p: t.posicion.map(r),
      rumbo: r(((t.rumboGrados % 360) + 360) % 360),
    })),
  );
}
