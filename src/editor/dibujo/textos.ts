// Nodo `dibujo-caras` (D-144, F16 · BL-T16-DIBUJAR): lo que «Dibujar» dice cuando algo no se puede: el motivo, la medida y la salida. La pieza queda como estaba.
import { TOPE_TRIANGULOS_MALLA } from '../../catalogo/malla';
import type { RechazoDibujo } from '../../contratos/rasgos';

/** `data-motivo` de la hoja y de la placa (`DibujarEnCara.md`, DC5 a DC23). */
export type MotivoDibujo = 'curva' | 'funciona' | 'abierto' | 'cruza' | 'pared' | 'borde' | 'tope' | 'no-cabe' | 'signo' | 'otro';

const MOTIVO_DE: Record<RechazoDibujo['codigo'], MotivoDibujo> = {
  'cara-curva': 'curva',
  'no-moldeable': 'funciona',
  abierto: 'abierto',
  'se-cruza': 'cruza',
  pared: 'pared',
  'no-cabe': 'no-cabe',
  tope: 'tope',
};

export interface ErrorDibujo {
  motivo: MotivoDibujo;
  texto: string;
}

const mm = (x: number) => `${Math.round(x).toLocaleString('es-ES')} mm`;

/**
 * El motivo y la salida de un rechazo; sin código, la frase del núcleo tal cual. `otro`: el que no cabe no es el dibujo que se cambia, sino ese; el texto lo nombra
 * y no ofrece lo que arreglaría el de ahora. Pura.
 */
export function errorDe(f: { motivo: string; rechazo?: RechazoDibujo | undefined }, nombrePieza = 'pieza', otro?: string): ErrorDibujo {
  const r = f.rechazo;
  if (otro && r && (r.codigo === 'no-cabe' || r.codigo === 'pared')) {
    const que = r.codigo === 'no-cabe' ? `«${otro}» ya no cabría: mide ${mm(r.medidaMm)} y ahí entran hasta ${mm(r.maximaMm)}` : `«${otro}» quedaría con una pared de ${mm(Math.max(0, r.quedanMm))} al fondo`;
    return { motivo: 'otro', texto: `${que}. Cámbialo o bórralo primero; todo quedó como estaba.` };
  }
  if (!r) return { motivo: 'otro', texto: `No se aplicó: ${f.motivo}. La pieza quedó como estaba.` };
  const texto = ((): string => {
    switch (r.codigo) {
      case 'cara-curva':
        return 'Esta cara es curva y se dibuja en caras planas. Toca una de las que tienen el borde marcado, o aplana esta con Malla.';
      case 'no-moldeable':
        return `En «${nombrePieza}» no se dibuja: es una pieza que funciona y su forma no se moldea. Dibuja en un bloque y únelo a ella.`;
      case 'abierto':
        return `No cierra: las puntas quedaron a ${mm(r.separacionMm)}. Únelas, déjalo como línea o bórralo.`;
      case 'se-cruza':
        return 'El trazo se cruza consigo mismo donde está la ✕. Dibújalo de nuevo o déjalo como línea.';
      case 'pared':
        return `Quedaría una pared de ${mm(Math.max(0, r.quedanMm))} al fondo. Ponle menos hondo, o usa Atravesar para pasar de lado a lado.`;
      case 'no-cabe':
        return `${mm(r.medidaMm)} no caben: ahí entran hasta ${mm(r.maximaMm)}. El dibujo quedó como estaba.`;
      case 'tope':
        return `Serían ${r.triangulos.toLocaleString('es-ES')} triángulos y la pieza admite ${TOPE_TRIANGULOS_MALLA.toLocaleString('es-ES')}. Borra un dibujo o usa uno más simple.`;
    }
  })();
  return { motivo: MOTIVO_DE[r.codigo], texto };
}

export const AVISO_BORDE = 'Se sale de la cara. Se talla solo lo que toca la pieza.';
export const AVISO_A_MALLA = 'La pieza pasa a malla: guarda la forma que dibujas. Sus medidas de fábrica ya no la cambian; Deshacer la devuelve.';
/** Se detiene a esta distancia del fondo al jalar (`DibujarEnCara.md` DC15); escribiendo la medida se puede llegar a 1 mm. */
export const PARED_AL_JALAR_MM = 10;
export const avisoPared = (quedanMm: number) => `Hasta aquí: quedan ${mm(quedanMm)} de pared. Atravesar la pasa de lado a lado.`;

/** Un hondo escrito con signo menos pasa el dibujo al otro lado: `hondoMm` es como quedó. Pura. */
export const avisoSigno = (hondoMm: number) =>
  hondoMm < 0 ? `Con el signo menos, ahora levanta ${mm(-hondoMm)}. Toca Hundir para volver a hundirlo.` : `Con el signo menos, ahora hunde ${mm(hondoMm)}. Toca Levantar para volver a levantarlo.`;
/** Una medida escrita que no se puede, y la más cercana que sí. Pura. */
export const textoMedidaImposible = (pedidaMm: number, cercanaMm: number) => `${pedidaMm.toLocaleString('es-ES')} mm no se puede: lo más cerca es ${mm(cercanaMm)}. El dibujo quedó como estaba.`;

/** «Tus 2 dibujos se unieron a la forma…» (D-143). Pura. */
export function textoFundidos(cuantos: number): string {
  return cuantos === 1
    ? 'Tu dibujo se unió a la forma al esculpir encima: ya no se cambia aparte. Deshacer lo recupera.'
    : `Tus ${cuantos} dibujos se unieron a la forma al esculpir encima: ya no se cambian uno por uno. Deshacer los recupera.`;
}
