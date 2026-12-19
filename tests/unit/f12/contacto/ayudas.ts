// Ayudas de las pruebas de contacto (F12): un mundo de Rapier sin pantalla con un suelo o una rampa y un cuerpo que choca.
import RAPIER from '@dimforge/rapier3d-compat';
import { aplicarContacto, type ContactoCollider } from '../../../../src/fisica/contacto';

export const G = 9.81;
export const PASO_S = 1 / 120;

export function mundo(): RAPIER.World {
  const w = new RAPIER.World({ x: 0, y: -G, z: 0 });
  w.timestep = PASO_S;
  return w;
}

/** Una losa fija de 40 × 0,4 × 40 m inclinada `gradosX` alrededor de X (positivo: bajar hacia +Z), con su cara de arriba pasando por el origen. */
export function losa(w: RAPIER.World, c: ContactoCollider, gradosX = 0): { normal: RAPIER.Vector3; abajo: RAPIER.Vector3; giro: RAPIER.Rotation } {
  const a = (gradosX * Math.PI) / 180;
  const giro = { x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) };
  const normal = { x: 0, y: Math.cos(a), z: Math.sin(a) };
  const abajo = { x: 0, y: -Math.sin(a), z: Math.cos(a) };
  const cuerpo = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-normal.x * 0.2, -normal.y * 0.2, -normal.z * 0.2).setRotation(giro));
  w.createCollider(aplicarContacto(RAPIER.ColliderDesc.cuboid(20, 0.2, 20), c), cuerpo);
  return { normal, abajo, giro };
}

/** Un bloque de 0,5 m apoyado sobre la losa en el origen, que sale rampa abajo a `velocidadMs`. Devuelve cuánto recorre hasta quedar quieto (o tras `maxS`). */
export function recorridoHastaFrenar(c: ContactoCollider, superficie: ContactoCollider, gradosX: number, velocidadMs: number, maxS = 8): number {
  const w = mundo();
  const { normal, abajo, giro } = losa(w, superficie, gradosX);
  const cuerpo = w.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(normal.x * 0.25, normal.y * 0.25, normal.z * 0.25)
      .setRotation(giro)
      .setLinvel(abajo.x * velocidadMs, abajo.y * velocidadMs, abajo.z * velocidadMs)
      .setCanSleep(false),
  );
  w.createCollider(aplicarContacto(RAPIER.ColliderDesc.cuboid(0.25, 0.25, 0.25).setDensity(7850), c), cuerpo);
  for (let t = 0; t < maxS; t += PASO_S) {
    w.step();
    const v = cuerpo.linvel();
    if (t > 0.1 && Math.hypot(v.x, v.y, v.z) < 0.02) break;
  }
  const p = cuerpo.translation();
  const d = p.x * abajo.x + p.y * abajo.y + p.z * abajo.z;
  w.free();
  return d;
}

/** Una pelota de 0,1 m de radio que cae desde `alturaM` (de su punto más bajo) sobre el suelo plano. Devuelve la altura del punto más bajo en el primer rebote. */
export function alturaDeRebote(pelota: ContactoCollider, suelo: ContactoCollider, alturaM = 1): number {
  const w = mundo();
  losa(w, suelo, 0);
  const r = 0.1;
  const cuerpo = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, alturaM + r, 0).setCanSleep(false).setCcdEnabled(true));
  w.createCollider(aplicarContacto(RAPIER.ColliderDesc.ball(r).setDensity(500), pelota), cuerpo);
  let subio = false;
  let maximo = 0;
  for (let t = 0; t < 4; t += PASO_S) {
    w.step();
    const vy = cuerpo.linvel().y;
    const y = cuerpo.translation().y - r;
    if (!subio && vy > 0.05) subio = true;
    if (subio) {
      maximo = Math.max(maximo, y);
      if (vy < -0.05) break;
    }
  }
  w.free();
  return maximo;
}
