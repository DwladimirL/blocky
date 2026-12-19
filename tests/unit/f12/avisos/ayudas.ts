// Ayudas de las pruebas de avisos de F12 (BL-T12-AVISOS): un mundo de Rapier sin pantalla con suelo, como el de la prueba (D-108: sin `simulacion.ts`).
import RAPIER from "@dimforge/rapier3d-compat";
import type { ElementoMundo } from "../../../../src/contratos/mundo";
import { PASO_FISICA_S } from "../../../../src/fisica/constantes";
import type { ObjetosMundo } from "../../../../src/fisica/objetos";

/** Un suelo plano de 40 × 40 m con la cara de arriba en y = 0. */
export function mundoConSuelo(): RAPIER.World {
  const w = new RAPIER.World(new RAPIER.Vector3(0, -9.81, 0));
  w.timestep = PASO_FISICA_S;
  w.createCollider(
    RAPIER.ColliderDesc.cuboid(20, 0.5, 20)
      .setTranslation(0, -0.5, 0)
      .setFriction(0.8),
  );
  return w;
}

export const suelto = (
  id: string,
  posicion: [number, number, number],
  extra: Partial<ElementoMundo> = {},
): ElementoMundo => ({
  id,
  tipo: "suelto",
  posicion,
  medidas: [0.5, 0.5, 0.5],
  rotacion: [0, 0, 0],
  friccion: 0.6,
  masaKg: 10,
  ...extra,
});

export const pelota = (
  id: string,
  alturaM: number,
  rebote: number,
): ElementoMundo =>
  suelto(id, [0, alturaM, 0], {
    forma: "esfera",
    medidas: [0.4, 0.4, 0.4],
    masaKg: 1,
    rebote,
  });

export function correr(w: RAPIER.World, o: ObjetosMundo, pasos: number): void {
  for (let i = 0; i < pasos; i++) {
    o.antesDelPaso(PASO_FISICA_S);
    w.step();
    o.despuesDelPaso();
  }
}
