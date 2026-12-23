// Nodo `guia-motor` (F17, D-152, BL-T17-GUIA): dónde va la pieza que falta y con qué medidas. Con esto la guía la pone en su lugar sin que nadie apunte: el sitio exacto para la
// mano (`ManoEncaje.ponerEn`) y las medidas con que entra ahí. Puro.
import { medidaDe, type MedidasPieza } from '../../contratos/catalogo';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { NoEncaja } from '../../contratos/conectores';
import { CONECTORES_MOTOR, MEDIDAS_MOTOR, papelDeTipo, type PapelMotor } from '../../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import { v3, type BuscarDef } from '../../vehiculo/geometria';
import { bielasQueSirven, conectorEn, tramoConPieza, tramosDe, type PiezasDelTramo } from '../../vehiculo/guia-motor';
import type { SitioDeMano } from '../conectores/mano';

const K = CONECTORES_MOTOR;

export interface LugarDePieza {
  papel: PapelMotor;
  /** El bloque del motor donde va. */
  bloque: Uid;
  sitio: SitioDeMano;
  /** Con qué medidas entra ahí; sin las que ya son de fábrica. */
  medidas: MedidasPieza;
  /** Dónde se marca, en el marco del vehículo. */
  punto: Vec3;
}

const medida = (papel: PapelMotor, id: string) => MEDIDAS_MOTOR[papel].find((m) => m.id === id)!;
/** Las medidas que no son la de fábrica. */
const distintas = (papel: PapelMotor, m: MedidasPieza): MedidasPieza => Object.fromEntries(Object.entries(m).filter(([id, v]) => v !== medida(papel, id).porDefecto));

function enTramo(grafo: GrafoVehiculo, def: BuscarDef, t: PiezasDelTramo, papel: PapelMotor): LugarDePieza | null {
  const en = (p: PiezaColocada, conector: string, sitio: SitioDeMano, medidas: MedidasPieza = {}): LugarDePieza | null => {
    const c = conectorEn(def(p.tipo), p, conector);
    return c && { papel, bloque: t.bloque.uid, sitio, medidas: distintas(papel, medidas), punto: v3(c.posicion) };
  };
  const [diametro, tramo] = [medidaDe(medida('bloque', 'diametro'), t.bloque), medidaDe(medida('bloque', 'tramo'), t.bloque)];
  switch (papel) {
    case 'ciguenal':
      return en(t.bloque, K.bloque.apoyo, { tipo: 'conector', mano: K.ciguenal.munon, pieza: t.bloque.uid, conector: K.bloque.apoyo }, { tramo });
    case 'biela': {
      if (!t.ciguenal || !t.apoyo) return null;
      const largo = bielasQueSirven(def, { bloque: t.bloque.medidas, ciguenal: t.ciguenal.medidas, piston: t.piston?.medidas ?? { diametro } }, medida('biela', 'largo').porDefecto)[0];
      return en(t.ciguenal, K.ciguenal.munequilla, { tipo: 'conector', mano: K.biela.pie, pieza: t.ciguenal.uid, conector: K.ciguenal.munequilla }, largo === undefined ? {} : { largo });
    }
    case 'piston': {
      const l = en(t.bloque, K.bloque.cilindro, { tipo: 'conector', mano: K.piston.costado, pieza: t.bloque.uid, conector: K.bloque.cilindro }, { diametro });
      const cabeza = t.biela && t.munequilla && conectorEn(def(t.biela.tipo), t.biela, K.biela.cabeza);
      return l && cabeza ? { ...l, punto: v3(cabeza.posicion) } : l;
    }
    case 'culata':
      return en(t.bloque, K.bloque.tapa, { tipo: 'cara', pieza: t.bloque.uid, punto: K.bloque.tapa }, { diametro, tramo });
    case 'volante': {
      if (!t.ciguenal || !t.apoyo) return null;
      const c = t.ciguenal.uid;
      const usada = (id: string) => grafo.uniones.some((u) => !u.rota && ((u.a.pieza === c && u.a.punto === id) || (u.b.pieza === c && u.b.punto === id)));
      const punta = [K.ciguenal.punta2, K.ciguenal.punta1].find((x) => !usada(x));
      return punta ? en(t.ciguenal, punta, { tipo: 'cara', pieza: c, punto: punta }) : null;
    }
    default:
      return null;
  }
}

/**
 * Dónde va una pieza de ese papel: en el motor de `cerca` si le falta (o no se dice), y si no, en el primero al que le falte. null si ninguno la espera, o si antes va otra (una
 * biela sin cigüeñal no tiene dónde ir). Pura.
 */
export function lugarDePapel(grafo: GrafoVehiculo, def: BuscarDef, papel: PapelMotor, cerca?: Uid): LugarDePieza | null {
  if (papel === 'bloque') return null;
  const suyo = cerca === undefined ? null : tramoConPieza(grafo, def, cerca);
  const lugares = [...(suyo ? [suyo] : []), ...tramosDe(grafo, def)];
  for (const t of lugares) {
    if (papel !== 'volante' && t[papel]) continue;
    const l = enTramo(grafo, def, t, papel);
    if (l) return l;
  }
  return null;
}

/** Con qué cierra el motor la biela o el pistón que va en la mano, y qué va a hacer: «se une a la Biela · sube y baja 50 mm»; null si todavía no lo cierra. Pura. */
export function textoLazo(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, con: Uid): string | null {
  const t = tramoConPieza(grafo, def, con);
  if (!t?.ciguenal) return null;
  const papel = papelDeTipo(tipo);
  const sube = `sube y baja ${medidaDe(medida('ciguenal', 'carrera'), t.ciguenal)} mm`;
  return papel === 'piston' && t.biela ? `se une a la Biela · ${sube}` : papel === 'biela' && t.piston ? `se une al Pistón, que ${sube}` : null;
}

/** Con qué medida entraría la pieza de la mano donde no entra (`Ponerlo de 50 mm`), o null si no es cosa de medidas. Pura. */
export function arregloEnMano(grafo: GrafoVehiculo, def: BuscarDef, tipo: string, no: NoEncaja | null, con: Uid | null): { medida: string; valor: number; texto: string } | null {
  const papel = papelDeTipo(tipo);
  if (!no || con === null || (papel !== 'piston' && papel !== 'biela') || (no.codigo !== 'lazo' && no.codigo !== 'muy-grueso')) return null;
  const t = tramoConPieza(grafo, def, con);
  if (!t) return null;
  if (papel === 'piston') {
    const valor = medidaDe(medida('bloque', 'diametro'), t.bloque);
    return { medida: 'diametro', valor, texto: `Ponerlo de ${valor} mm` };
  }
  const l = enTramo(grafo, def, { ...t, biela: undefined }, 'biela');
  const valor = l && medidaDe(medida('biela', 'largo'), l);
  return valor === null ? null : { medida: 'largo', valor, texto: `Ponerla de ${valor} mm` };
}
