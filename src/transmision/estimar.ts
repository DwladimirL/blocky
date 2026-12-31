// Nodo `transmision-armada` (F19, D-6, D-180): lo que dará una transmisión sin simularla. El par y la velocidad de cada marcha, y cuánto se le exige a cada pieza en lo peor que le toca. Puro.
import type { Uid } from '../contratos/comunes';
import type { ArbolGiro, NodoGiro, UsoPieza } from '../contratos/transmision';
import { nodosDeGiro, REVERSA } from '../contratos/transmision';
import type { GrafoVehiculo } from '../contratos/vehiculo';
import { parametrosDeRueda } from '../fisica/ruedas';
import { convertidor, EFICIENCIA_CARDAN, EFICIENCIA_DIFERENCIAL, eficienciaCaja, parCajaNm, parCardanNm, parDiferencialNm, parEmbragueNm, velocidadCriticaRpm } from '../taller-motores/transmision';
import type { BuscarDef } from '../vehiculo/geometria';
import { A_UNA_SALIDA, medidasDeTransmision, type ConfigArmada } from './medidas';
import { datosDeMotor, motorDeTransmision } from './motores';

const RAD_S = Math.PI / 30;

export interface MarchaEstimada {
  /** Como en `MarchaPuesta`: −1 la reversa, de 1 en adelante las demás. */
  marcha: number;
  relacion: number;
  /** Lo más que llega a todas las ruedas juntas, y hasta dónde llega con el motor en el corte; null si el camino no llega a ellas. */
  parRuedasNm: number | null;
  velocidadMs: number | null;
}
export interface TransmisionEstimada {
  arbol: ArbolGiro;
  /** La reversa primero, si la caja la tiene. Vacía si no hay caja. */
  marchas: MarchaEstimada[];
  /** Lo que llega a las ruedas de la potencia más alta del motor, en W; 0 si el camino no llega. */
  potenciaW: number;
  /** Lo peor que le toca a cada pieza a fondo, en el orden del camino. Vacío si el camino no llega a las ruedas. */
  usos: UsoPieza[];
}

/** El par más alto que sale del acople: el del motor hasta donde el embrague pasa, o el que da un convertidor con el vehículo parado, que lo multiplica. */
function parTrasElAcople(t: ConfigArmada, grafo: GrafoVehiculo, def: BuscarDef, uid: Uid): number {
  const { parMaxNm, rpmCorte } = datosDeMotor(grafo, def, uid);
  if (t.acople === 'embrague') return Math.min(parMaxNm, parEmbragueNm(t));
  const motor = motorDeTransmision(grafo, def, uid);
  // Parado, el motor sube hasta donde el aceite le quita todo lo que da.
  for (let rpm = rpmCorte / 200; rpm < rpmCorte; rpm += rpmCorte / 200) {
    const c = convertidor(t.convertidorDiametroMm, rpm, 0);
    if (c.parBombaNm >= motor.parNm(rpm, 1)) return Math.max(parMaxNm, c.parTurbinaNm);
  }
  return parMaxNm;
}

/** Lo que dará la transmisión de un árbol, con las piezas a la medida de su motor. */
export function estimarTransmision(arbol: ArbolGiro, grafo: GrafoVehiculo, def: BuscarDef): TransmisionEstimada {
  const medidas = medidasDeTransmision(arbol, grafo, def);
  const nodos = nodosDeGiro(arbol.raiz);
  const caja = nodos.find((n) => n.papel === 'caja');
  if (!caja) return { arbol, marchas: [], potenciaW: 0, usos: [] };
  const t = medidas.get(caja.pieza)!;
  const relaciones = [{ marcha: REVERSA, relacion: t.reversa }, ...t.marchas.map((relacion, i) => ({ marcha: i + 1, relacion }))].filter((m) => m.relacion > 0);
  if (arbol.falta || !caja.salidas[0]) return { arbol, marchas: relaciones.map((m) => ({ ...m, parRuedasNm: null, velocidadMs: null })), potenciaW: 0, usos: [] };

  /** Desde la salida de la caja: el par en las ruedas por cada N·m que entra, los rad/s de entrada por cada m/s del vehículo y la parte de la potencia que llega. */
  const desde = (n: NodoGiro): { par: number; giro: number; llega: number } => {
    if (n.papel === 'rueda') return { par: 1, llega: 1, giro: 1 / (parametrosDeRueda(def, grafo, n.pieza)?.radioM ?? 0.3) };
    const s = n.salidas.map(desde);
    const media = (f: (x: (typeof s)[number]) => number) => s.reduce((a, x) => a + f(x), 0) / s.length;
    if (n.papel === 'cardan') return { par: EFICIENCIA_CARDAN * s[0]!.par, giro: s[0]!.giro, llega: EFICIENCIA_CARDAN * s[0]!.llega };
    const final = medidas.get(n.pieza)!.relacionFinal;
    return { par: final * EFICIENCIA_DIFERENCIAL * media((x) => x.par), giro: final * media((x) => x.giro), llega: EFICIENCIA_DIFERENCIAL * media((x) => x.llega) };
  };
  const { rpmCorte, parMaxNm, potenciaMaxW } = datosDeMotor(grafo, def, arbol.motor);
  const entra = parTrasElAcople(t, grafo, def, arbol.motor);
  const sale = desde(caja.salidas[0]);
  const marchas = relaciones.map((m) => ({ ...m, parRuedasNm: entra * m.relacion * eficienciaCaja(t) * sale.par, velocidadMs: (rpmCorte * RAD_S) / (m.relacion * sale.giro) }));

  const usos: UsoPieza[] = [];
  const uso = (n: NodoGiro, llega: number, aguanta: number, unidad: UsoPieza['unidad'] = 'N·m') => ({ pieza: n.pieza, papel: n.papel, llega, aguanta, unidad, uso: llega / aguanta }) as UsoPieza;
  const acople = nodos.find((n) => n.papel === 'acople')!;
  // El convertidor no tiene un par que lo parta. El embrague que no alcanza patina: aquí se ve con todo el par del motor.
  if (t.acople === 'embrague') usos.push(uso(acople, parMaxNm, parEmbragueNm(t)));
  usos.push(relaciones.map((m) => uso(caja, entra, parCajaNm(t, m.relacion))).reduce((a, b) => (b.uso > a.uso ? b : a)));
  const seguir = (n: NodoGiro, parNm: number, rpm: number): void => {
    const c = medidas.get(n.pieza)!;
    if (n.papel === 'cardan') {
      const tuerce = uso(n, parNm, parCardanNm(c));
      const gira = uso(n, rpm, velocidadCriticaRpm(c), 'rpm');
      usos.push(gira.uso > tuerce.uso ? gira : tuerce);
      seguir(n.salidas[0]!, parNm * EFICIENCIA_CARDAN, rpm);
    } else if (n.papel === 'diferencial') {
      const enCorona = parNm * c.relacionFinal * EFICIENCIA_DIFERENCIAL;
      usos.push(uso(n, enCorona, parDiferencialNm(c)));
      for (const s of n.salidas) seguir(s, enCorona * (n.salidas.length > 1 ? A_UNA_SALIDA[c.diferencial] : 1), rpm / c.relacionFinal);
    }
  };
  const todas = relaciones.map((m) => m.relacion);
  seguir(caja.salidas[0], entra * Math.max(...todas) * eficienciaCaja(t), rpmCorte / Math.min(...todas));
  return { arbol, marchas, potenciaW: potenciaMaxW * eficienciaCaja(t) * sale.llega, usos };
}
