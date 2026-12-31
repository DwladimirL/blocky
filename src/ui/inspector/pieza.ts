// Nodo `inspector-contexto` (F20, D-192, `Inspector.md` I3 e I4): la sección «Pieza»: cuánto pesa y cuánto mide lo elegido, y qué parte del vehículo es.
import { material, MATERIAL_POR_DEFECTO } from '../../catalogo/materiales';
import type { Uid, Vec3 } from '../../contratos/comunes';
import type { SeccionInspector } from '../../contratos/inspector';
import type { Cifra } from '../../contratos/stats';
import type { GrafoVehiculo } from '../../contratos/vehiculo';
import { masaPiezaKg } from '../../fisica/ruedas';
import { conMasaDeTransmision } from '../../transmision';
import { type BuscarDef, cajaPieza, colliderEscalado, medidasLocales } from '../../vehiculo/geometria';
import { vehiculoUnido } from '../../vehiculo/unido';
import { Box3, Vector3 } from 'three';
import { escapar, formatear } from '../cifras';
import { htmlFila } from './filas';

export interface DatosDePieza {
  masa: Cifra;
  /** Ancho × alto × largo, en cm. */
  tamano: { texto: string; queEs: string };
  /** De qué están hechas: «Aluminio», «Varios», o vacío si no es de un material que se elija. */
  material: string;
}

const cm = (m: number): string => formatear(m * 100, m < 0.1 ? 1 : 0);

export function datosDePieza(grafo: Readonly<GrafoVehiculo>, deCatalogo: BuscarDef, elegidas: readonly Uid[], delVehiculo: string): DatosDePieza {
  const { grafo: g, def } = conMasaDeTransmision(grafo as GrafoVehiculo, deCatalogo);
  const son = new Set(elegidas);
  const piezas = g.piezas.filter((p) => son.has(p.uid));
  const kg = (de: typeof piezas) => de.reduce((s, p) => s + (def(p.tipo) ? masaPiezaKg(def(p.tipo)!, p) : 0), 0);
  const suya = kg(piezas);
  const unidas = new Set(vehiculoUnido(grafo as GrafoVehiculo, deCatalogo).piezas.map((p) => p.uid));
  const total = kg(g.piezas.filter((p) => unidas.has(p.uid)));
  const una = piezas.length === 1;
  const sueltas = piezas.filter((p) => !unidas.has(p.uid)).length;
  const parte = sueltas
    ? `${una ? 'Está suelta' : 'Hay sueltas'}: lo suelto no cuenta en la masa ${delVehiculo}.`
    : total > 0
      ? `${una ? 'Es' : 'Son'} el ${formatear((suya / total) * 100, 1)} % ${delVehiculo}.`
      : '';
  const conocidas = piezas.every((p) => def(p.tipo));
  const masa: Cifra = {
    nombre: 'Masa',
    valor: conocidas && Number.isFinite(suya) ? suya : null,
    unidad: 'kg',
    estimada: false,
    decimales: suya < 10 ? 2 : 1,
    queLaMueve: `${parte} Sube con más tamaño o un material más denso (Acero); baja con huecos o uno más liviano (Madera).`.trim(),
    ...(conocidas ? {} : { motivo: 'una pieza ya no está en el catálogo' }),
  };

  let medidas: Vec3 = [0, 0, 0];
  const d = una ? def(piezas[0]!.tipo) : undefined;
  if (una && d) medidas = medidasLocales(colliderEscalado(d, piezas[0]!));
  else {
    const caja = new Box3();
    for (const p of piezas) if (def(p.tipo)) caja.union(cajaPieza(def(p.tipo)!, p));
    if (!caja.isEmpty()) medidas = caja.getSize(new Vector3()).toArray();
  }
  const hechas = new Set(piezas.map((p) => p.material ?? def(p.tipo)?.material ?? (p.malla || p.esculpido ? MATERIAL_POR_DEFECTO : '')));
  const [unico] = hechas;
  return {
    masa,
    tamano: { texto: medidas.map(cm).join(' × '), queEs: `Ancho × alto × largo${una ? ', sin contar cómo está girada' : ' de lo que ocupan juntas'}. Cambia al estirar${una ? 'la' : ''} o al darle otra forma.` },
    material: hechas.size > 1 ? 'Varios' : unico ? (material(unico)?.nombre ?? '') : '',
  };
}

/** La sección «Pieza» del panel. `delVehiculo`: «del carro», «del tren». */
export function seccionPieza(def: BuscarDef, delVehiculo: () => string): SeccionInspector {
  return {
    id: 'pieza',
    titulo: 'Pieza',
    abierta: true,
    estado: ({ grafo, elegidas }) => (elegidas.length ? { tipo: 'lista', resumen: datosDePieza(grafo, def, elegidas, delVehiculo()).material } : { tipo: 'no-va' }),
    pintar(cuerpo, { grafo, elegidas }) {
      const x = datosDePieza(grafo, def, elegidas, delVehiculo());
      cuerpo.innerHTML = htmlFila(x.masa) + htmlFila({ ...x.masa, nombre: 'Tamaño', unidad: 'cm', queLaMueve: x.tamano.queEs }, escapar(x.tamano.texto));
    },
  };
}
