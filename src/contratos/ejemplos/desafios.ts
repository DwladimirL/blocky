// Datos de ejemplo del contrato `desafios` (BL-MJ-8): un reto y sus dos resultados, para trabajar la pantalla sin la física.
import type { Desafio, ProgresoDesafios, ResultadoIntento } from '../desafios';

export const DESAFIO_EJEMPLO: Desafio = {
  id: 'volar-200',
  nombre: 'Volar 200 m',
  pide: 'Recorre 200 m por el aire, a más de 1 m del suelo.',
  terreno: 'plataforma-lanzamiento',
  condicion: {
    magnitud: 'distancia por el aire',
    comparacion: 'al-menos',
    meta: 200,
    unidad: 'm',
    decimales: 0,
    queLaMueve: 'Sube con más empuje y más energía; baja con más masa y si el vuelo se tuerce.',
  },
  pista: 'Más baterías dan más tiempo de empuje.',
};

const cifra = (nombre: string, valor: number | null, motivo?: string) => ({
  nombre,
  valor,
  unidad: 'm',
  estimada: false,
  queLaMueve: DESAFIO_EJEMPLO.condicion.queLaMueve,
  decimales: 0,
  ...(motivo ? { motivo } : {}),
});

export const RESULTADO_FALTA_EJEMPLO: ResultadoIntento = {
  desafio: 'volar-200',
  estado: 'falta',
  alcanzada: cifra('Distancia por el aire', 143),
  meta: cifra('Meta', 200),
  motivo: 'Llegaste a 143 m de 200 m.',
  duracionS: 21.5,
};

export const RESULTADO_LOGRADO_EJEMPLO: ResultadoIntento = {
  desafio: 'volar-200',
  estado: 'logrado',
  alcanzada: cifra('Distancia por el aire', 200.4),
  meta: cifra('Meta', 200),
  motivo: 'Recorriste 200 m por el aire.',
  duracionS: 12.3,
};

export const PROGRESO_EJEMPLO: ProgresoDesafios = {
  version: 1,
  retos: [{ desafio: 'volar-200', estado: 'falta', mejor: 143, unidad: 'm', intentos: 2 }],
};
