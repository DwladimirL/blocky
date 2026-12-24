// Ayudas de BL-T17-ARREGLOS: quien arma un motor y solo toca el botón amarillo de la guía, sin pantalla. Hace lo mismo que `src/arranque/guia-motor.ts` con cada botón.
import type { Uid } from '../../../src/contratos/comunes';
import { TIPO_DE_PAPEL } from '../../../src/contratos/motor-chico';
import type { GrafoVehiculo } from '../../../src/contratos/vehiculo';
import { grafoCon, type ExtrasPieza } from '../../../src/editor/candidata';
import { ManoEncaje } from '../../../src/editor/conectores/mano';
import { hacerAccion } from '../../../src/editor/motor-chico/acciones';
import { arregloEnMano, lugarDePapel } from '../../../src/editor/motor-chico/lugar';
import { vistaDeGuia, type OpcionesGuia, type VistaGuia } from '../../../src/editor/motor-chico/vista-guia';
import { diagnosticarConCompletar } from '../../../src/vehiculo/completar-motor';
import { dedo } from '../encaje-f16/ayudas';
import { COSTADO, def, motorAMano, sin, UIDS as U, type MedidasMotor } from '../motor-chico/ayudas';

export interface Mesa {
  grafo: GrafoVehiculo;
  elegida?: Uid;
}

/** El motor de fábrica sin chasis, como en la mesa. */
export const enMesa = (op?: MedidasMotor): GrafoVehiculo => sin(motorAMano(op), U.chasis, U.tanque);

export function verGuia(m: Mesa, op: Partial<OpcionesGuia> = {}): { vista: VistaGuia; diagnostico: NonNullable<ReturnType<typeof diagnosticarConCompletar>> } {
  const diagnostico = diagnosticarConCompletar(m.grafo, def, m.elegida ? { cerca: m.elegida } : {})!;
  return { diagnostico, vista: vistaDeGuia(m.grafo, def, diagnostico, { donde: 'mesa', hayVehiculo: false, ...(m.elegida ? { elegida: m.elegida } : {}), ...op }) };
}

/** Toca el botón amarillo; null si no hizo nada. */
export function tocarGuia(m: Mesa): Mesa | null {
  const { vista, diagnostico } = verGuia(m);
  const falta = diagnostico.faltas[0]!;
  switch (vista.principal?.id) {
    case 'estorbo':
      return vista.sobre === m.elegida ? null : { ...m, elegida: vista.sobre! };
    case 'quitar':
      return { grafo: sin(m.grafo, vista.sobre!) };
    case 'arreglar':
    case 'tomar': {
      const a = falta.accion!;
      if (a.tipo === 'elegir') return a.pieza === m.elegida ? null : { ...m, elegida: a.pieza };
      if (a.tipo !== 'tomar') {
        const r = hacerAccion(m.grafo, def, falta);
        return r.ok && r.grafo !== m.grafo ? { grafo: r.grafo, elegida: r.pieza } : null;
      }
      const l = lugarDePapel(m.grafo, def, a.papel, diagnostico.bloque);
      if (!l) return null;
      const mano = new ManoEncaje(() => m.grafo, def);
      mano.tomar(TIPO_DE_PAPEL[a.papel], { medidas: l.medidas } as ExtrasPieza);
      let r = mano.ponerEn(l.sitio, dedo(l.punto, COSTADO));
      // «Ponerla de 100 mm», en la barra de la mano.
      const arreglo = arregloEnMano(m.grafo, def, TIPO_DE_PAPEL[a.papel], r.encaje.noEncaja, l.bloque);
      if (arreglo) {
        mano.tomar(TIPO_DE_PAPEL[a.papel], { medidas: { ...l.medidas, [arreglo.medida]: arreglo.valor } } as ExtrasPieza);
        r = mano.ponerEn(l.sitio, dedo(l.punto, COSTADO));
      }
      const c = r.candidata;
      return c?.valida ? { grafo: grafoCon(m.grafo, c), elegida: c.pieza.uid } : null;
    }
    default:
      return null;
  }
}

/** Toca el botón amarillo hasta «Listo» o hasta que no haga nada. Devuelve los códigos que pasaron. */
export function seguirGuia(m: Mesa, tope = 16): { mesa: Mesa; pasos: string[]; trabada: boolean } {
  const pasos: string[] = [];
  for (let i = 0; i < tope; i++) {
    const { vista } = verGuia(m);
    pasos.push(`${vista.codigo}:${vista.principal?.texto}`);
    if (vista.codigo === 'listo') return { mesa: m, pasos, trabada: false };
    const n = tocarGuia(m);
    if (!n) return { mesa: m, pasos, trabada: true };
    m = n;
  }
  return { mesa: m, pasos, trabada: true };
}
