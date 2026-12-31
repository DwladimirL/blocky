// Nodo `caja-armada` (F19, D-177, `CajaArmada.md` J8): «Llevarla al carro»: la caja armada, entera, a su sitio del camino: su brida de entrada contra el acople y el cardán estirado hasta la de
// salida. Ocupa el lugar de la caja comprada, si la había. Puro: da el vehículo nuevo para un solo paso de Deshacer, o dice por qué no se puede.
import type { Uid } from '../../contratos/comunes';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { leerCajaDe, type DatosDeCaja } from '../../transmision/caja-armada';
import type { BuscarDef } from '../../vehiculo/geometria';
import { conQueChoca } from '../candidata';
import { alDiaTransmision, anguloDeCardan, bridaDeCadena, cadenasDe, cajaContra, Cambio, cardanCabe, encadenar, type Cadena } from '../conectores/cadena';
import { conArticulo, nombreCortoDe } from '../conectores/nombres';

export type LlevarCaja =
  | { ok: true; grafo: GrafoVehiculo; /** Se quitó la caja comprada que estaba ahí. */ reemplaza: boolean; /** Quedó unida al cardán. */ conCardan: boolean }
  | { ok: false; motivo: string };
const no = (motivo: string): LlevarCaja => ({ ok: false, motivo });

/** Cómo se puede girar sobre el eje de la brida: como está, y de a un cuarto de vuelta. */
const GIROS = [0, 90, -90, 180];

/** El camino donde va: el de un motor que ya tiene acople; primero uno sin caja. */
function caminoPara(g: GrafoVehiculo, def: BuscarDef): Cadena | null {
  const con = cadenasDe(g, def).filter((c) => c.unidas.includes('acople'));
  return con.find((c) => !c.unidas.includes('caja')) ?? con.find((c) => !c.armada) ?? con[0] ?? null;
}

/** El vehículo con la caja de ese conjunto en su sitio. */
export function llevarCajaAlCarro(g: GrafoVehiculo, def: BuscarDef, conjunto: string): LlevarCaja {
  const d = leerCajaDe(g, def, conjunto)?.datos;
  if (!d) return no('Todavía no es una caja de cambios.');
  if (cadenasDe(g, def).some((c) => c.armada?.caja.entrada === d.caja.entrada)) return no('Ya está en su sitio.');
  const cadena = caminoPara(g, def);
  if (!cadena) return no(faltaAntes(g, def));
  if (cadena.armada) return no('Ese motor ya lleva otra caja tuya: quítala primero.');
  const desde = bridaDeCadena(g, def, cadena, 'acople', 'z-');
  if (!desde) return no(faltaAntes(g, def));

  const comprada = cadena.puestas.caja;
  const base = comprada === undefined ? g : sinPieza(g, comprada);
  const suyas = new Set(g.piezas.filter((p) => p.conjunto === conjunto).map((p) => p.uid));
  const pone = (giro: number) => ponerla(base, def, { ...cadena, puestas: { ...cadena.puestas, caja: d.caja.entrada }, armada: d }, d, suyas, giro);
  const intentos = GIROS.map(pone);
  const libres = intentos.filter((x) => x.choca === null);
  // De las que caben, la que deja el cardán más derecho; sin diferencial, como está en la mesa.
  const mejor = [...libres].sort((a, b) => Number(b.llega) - Number(a.llega) || Math.round(a.grados - b.grados))[0];
  if (!mejor) return no(`No cabe ahí: choca con ${conArticulo(nombreCortoDe(g, def, intentos[0]!.choca!))}.`);
  if (mejor.alReves) return no('Sus dos bridas miran al mismo lado: pon la de salida en la otra punta.');
  const grafo = alDiaTransmision(mejor.cambio.fin(), def);
  const final = cadenasDe(grafo, def).find((c) => c.armada?.caja.entrada === d.caja.entrada);
  return { ok: true, grafo, reemplaza: comprada !== undefined, conCardan: !!final?.unidas.includes('cardan') };
}

/** Lo que tiene que estar antes, con qué hacer. */
function faltaAntes(g: GrafoVehiculo, def: BuscarDef): string {
  return cadenasDe(g, def).length ? 'Primero ponle el acople al motor: la caja va detrás.' : 'Primero pon un motor con su acople: la caja va detrás.';
}

function ponerla(g: GrafoVehiculo, def: BuscarDef, cadena: Cadena, d: DatosDeCaja, suyas: ReadonlySet<Uid>, giro: number) {
  const cambio = new Cambio(g);
  // Deja lo que tuviera afuera: va a otro sitio.
  cambio.grafo.uniones = cambio.grafo.uniones.filter((u) => suyas.has(u.a.pieza) === suyas.has(u.b.pieza));
  const desde = bridaDeCadena(cambio.grafo, def, cadena, 'acople', 'z-')!;
  cajaContra(cambio, bridaDeCadena(cambio.grafo, def, cadena, 'caja', 'z+')!, desde, giro);
  cambio.atornillar(desde, bridaDeCadena(cambio.grafo, def, cadena, 'caja', 'z+')!);
  if (cadena.puestas.cardan) encadenar(cambio, def, cadena, new Set(['cardan']));
  const sale = bridaDeCadena(cambio.grafo, def, cadena, 'caja', 'z-')!;
  const hasta = bridaDeCadena(cambio.grafo, def, cadena, 'diferencial', 'z+');
  const grados = hasta ? anguloDeCardan(sale, hasta) : 0;
  // El cardán se estira y pasa entre lo que haya, como con la comprada: no cuenta como choque.
  const ignorar = new Set([...suyas, ...(cadena.puestas.cardan ? [cadena.puestas.cardan] : [])]);
  let choca: Uid | null = null;
  for (const p of cambio.grafo.piezas) if (suyas.has(p.uid) && (choca = conQueChoca(cambio.grafo, def, p, ignorar))) break;
  return { cambio, choca, grados, llega: !hasta || cardanCabe(sale.posicion.distanceTo(hasta.posicion), grados), alReves: sale.normal.dot(desde.normal) < 0 };
}

const sinPieza = (g: GrafoVehiculo, uid: Uid): GrafoVehiculo => {
  const { giros, ...resto } = g;
  const quedan = giros?.filter((x) => x.a.pieza !== uid && x.b.pieza !== uid);
  return {
    ...resto,
    ...(quedan?.length ? { giros: quedan } : {}),
    piezas: g.piezas.filter((p) => p.uid !== uid),
    uniones: g.uniones.filter((u) => u.a.pieza !== uid && u.b.pieza !== uid),
    cables: g.cables.filter((c) => c.desde !== uid && c.hasta !== uid),
    controles: g.controles.filter((c) => c.pieza !== uid),
  };
};

/** Lo que se dice al quedar puesta: «entre el acople y el cardán · 2 marchas, sin reversa». Pura. */
export const textoAlLlevar = (r: Extract<LlevarCaja, { ok: true }>, como: string): string => `${r.conCardan ? 'entre el acople y el cardán' : 'detrás del acople'} · ${como}${r.reemplaza ? ' · en lugar de la comprada' : ''}`;
