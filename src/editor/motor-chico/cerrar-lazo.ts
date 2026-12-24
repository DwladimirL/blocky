// Nodos `piezas-motor` y `encaje-conectores` (F17, D-151): la biela y el pistón en la mano van a la pose que cierra el lazo del motor, no a la que les tocaría por su
// conector suelto. La biela en la muñequilla apunta al cilindro, así que el pistón que venga después entra derecho; el pistón que llega antes que la biela queda a la altura
// a la que llega la biela que pide esa carrera. `candidataEnConector` hace las uniones con todo lo que coincide, en un solo paso. Puro: corre en cada movimiento del dedo.
import { Vector3 } from 'three';
import { medidaDe, type MedidaAjustable, type MedidasPieza } from '../../contratos/catalogo';
import type { Vec3 } from '../../contratos/comunes';
import { recorridoEnCamisa, type NoEncaja } from '../../contratos/conectores';
import { CONECTORES_MOTOR, MEDIDAS_MOTOR, papelDeTipo, TIPO_DE_PAPEL, type PapelMotor } from '../../contratos/motor-chico';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { BuscarDef } from '../../vehiculo/geometria';
import { bielasQueSirven, bulonConBiela, conectorEn, marcoDeMotor, poseDeBiela, poseDePiston, tramoConPieza, type MarcoMotor, type PiezasDelTramo } from '../../vehiculo/guia-motor';
import type { CerrarLazo, LoQueSeMueve, PiezaEnLaMano, PoseDeLazo } from '../conectores/candidatas';

const K = CONECTORES_MOTOR;
/** Cuánto pueden no coincidir las dos puntas y encajar igual, en m: menos que lo que perdona el encaje de un eje en su agujero (2 mm). */
const JUNTAS_M = 1e-3;

const mm = (m: number) => Math.round(m * 1000);
const no = (motivo: string): NoEncaja<'lazo'> => ({ encaja: false, codigo: 'lazo', motivo });
const medida = (papel: PapelMotor, id: string): MedidaAjustable => MEDIDAS_MOTOR[papel].find((m) => m.id === id)!;
/** Las medidas de la pieza en la mano: las que copió o las de fábrica. */
const medidasDeMano = (mano: PiezaEnLaMano): MedidasPieza | undefined => (mano.extras as Partial<PiezaColocada> | undefined)?.medidas;
const sinChocar = (t: PiezasDelTramo) => [t.bloque, t.ciguenal, t.biela, t.piston, t.culata].flatMap((p) => (p ? [p.uid] : []));

/** La muñequilla de un bloque que aún no tiene cigüeñal: la que tendría el de fábrica. */
function conCiguenalDeFabrica(def: Parameters<CerrarLazo>[1], t: PiezasDelTramo, m: MarcoMotor): MarcoMotor {
  const c = conectorEn(def(TIPO_DE_PAPEL.ciguenal), { uid: '', tipo: TIPO_DE_PAPEL.ciguenal, posicion: [0, 0, 0], rotacion: t.bloque.rotacion, enGrilla: false }, K.ciguenal.munequilla);
  return c ? { ...m, munequilla: { ...c, posicion: c.posicion.add(m.centro) } } : m;
}

/** El pistón corrido por su cilindro hasta que su bulón quede en `bulon`, con sus topes desde ahí; null si está unido a algo más y no puede ir solo. */
export function llevarPiston(grafo: GrafoVehiculo, def: BuscarDef, t: PiezasDelTramo, bulon: Vector3): LoQueSeMueve | null {
  const [p, u] = [t.piston!, t.cilindro!];
  if (grafo.uniones.some((x) => x.uid !== u.uid && !x.rota && (x.a.pieza === p.uid || x.b.pieza === p.uid))) return null;
  const va = bulon.clone().sub(conectorEn(def(p.tipo), p, K.piston.bulon)!.posicion);
  const pieza: PiezaColocada = { ...p, posicion: p.posicion.map((x, i) => Math.round((x + va.getComponent(i)) * 1e4) / 1e4 || 0) as Vec3 };
  const [camisa, costado] = [conectorEn(def(t.bloque.tipo), t.bloque, K.bloque.cilindro)!, conectorEn(def(p.tipo), pieza, K.piston.costado)!];
  const recorrido = recorridoEnCamisa(camisa.largoM, costado.largoM, costado.posicion.clone().sub(camisa.posicion).dot(camisa.eje), u.b.pieza === p.uid ? 'b' : 'a');
  return { piezas: [pieza], uniones: [{ ...u, ...(recorrido ? { recorrido } : {}) }] };
}

export const cerrarLazoDeMotor: CerrarLazo = (grafo, def, mano, sitio) => {
  const papel = papelDeTipo(mano.tipo);
  const enPapel = papelDeTipo(grafo.piezas.find((p) => p.uid === sitio.puesta.pieza)?.tipo ?? '');
  if (!enPapel || (papel !== 'biela' && papel !== 'piston')) return null;
  const t = tramoConPieza(grafo, def, sitio.puesta.pieza);
  const marco = t && marcoDeMotor(def, t.bloque, t.apoyo && t.ciguenal);
  if (!t || !marco) return null;
  const suyas = medidasDeMano(mano);
  const listo = (pose: ReturnType<typeof poseDeBiela>): PoseDeLazo | null => pose && { ...pose, ignorar: sinChocar(t) };

  if (papel === 'biela') {
    if (enPapel !== 'ciguenal' && enPapel !== 'piston') return null;
    // Una biela que ya está en su sitio no se cierra dos veces: la nueva encaja como cualquier pieza.
    if (!marco.munequilla || t.munequilla || t.bulon) return null;
    const largo = medidaDe(medida('biela', 'largo'), { ...(suyas ? { medidas: suyas } : {}) });
    const bulon = bulonConBiela(marco, largo / 1000);
    if (!bulon) return no(`la biela de ${largo} mm no llega al cilindro: ponla más larga`);
    if (t.piston && t.cilindro) {
      const puesto = conectorEn(def(t.piston.tipo), t.piston, K.piston.bulon)!;
      const falta = puesto.posicion.clone().sub(marco.munequilla.posicion);
      const hace = falta.addScaledVector(marco.n, -falta.dot(marco.n)).length();
      const difiere = hace - largo / 1000;
      if (Math.abs(difiere) > JUNTAS_M) {
        const sirven = bielasQueSirven(def, { bloque: t.bloque.medidas, ciguenal: t.ciguenal!.medidas, piston: t.piston.medidas }, hace * 1000);
        // Con una biela que sirve en este motor, el pistón corre por su cilindro hasta donde ella llega.
        const mueve = sirven.includes(largo) && llevarPiston(grafo, def, t, bulon);
        if (mueve) {
          const pose = listo(poseDeBiela(mano.def, suyas, marco, marco.munequilla.posicion, bulon));
          return pose && { ...pose, mueve };
        }
        const sirve = sirven[0];
        const arreglo = sirve !== undefined && Math.abs(sirve / 1000 - hace) <= JUNTAS_M ? `ponla de ${sirve} mm` : 'quita el pistón y ponlo después de la biela';
        return no(difiere > 0 ? `a la biela le faltan ${mm(difiere)} mm para llegar al pistón: ${arreglo}` : `a la biela le sobran ${mm(-difiere)} mm hasta el pistón: ${arreglo}`);
      }
    }
    return listo(poseDeBiela(mano.def, suyas, marco, marco.munequilla.posicion, bulon));
  }

  if (enPapel !== 'biela' && enPapel !== 'bloque') return null;
  if (t.cilindro || t.bulon) return null;
  const [ancho, cilindro] = [medidaDe(medida('piston', 'diametro'), { ...(suyas ? { medidas: suyas } : {}) }), medidaDe(medida('bloque', 'diametro'), t.bloque)];
  if (ancho > cilindro) return no(`el pistón mide ${ancho} mm y el cilindro, ${cilindro}: ponlo de ${cilindro} mm`);
  if (t.biela && t.munequilla) {
    const cabeza = conectorEn(def(t.biela.tipo), t.biela, K.biela.cabeza)!;
    const fuera = cabeza.posicion.clone().sub(marco.centro);
    const alLado = Math.abs(fuera.dot(marco.w));
    if (alLado > JUNTAS_M) return no(`la biela no apunta al cilindro: su punta queda a ${mm(alLado)} mm del centro. Quítala y ponla otra vez`);
    return listo(poseDePiston(mano.def, suyas, marco, marco.centro.clone().addScaledVector(marco.u, fuera.dot(marco.u))));
  }
  if (enPapel !== 'bloque') return null;
  // El pistón antes que la biela: a la altura a la que llega la de fábrica si sirve con esta carrera y este bloque, o la que pide.
  const conMunequilla = marco.munequilla ? marco : conCiguenalDeFabrica(def, t, marco);
  const largo = bielasQueSirven(def, { bloque: t.bloque.medidas, ciguenal: t.ciguenal?.medidas, piston: suyas }, medida('biela', 'largo').porDefecto)[0];
  const bulon: Vector3 | null = largo === undefined ? null : bulonConBiela(conMunequilla, largo / 1000);
  return bulon ? listo(poseDePiston(mano.def, suyas, marco, bulon)) : null;
};
