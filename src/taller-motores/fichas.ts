// Taller de motores (F21) · qué controles hay en cada pestaña y qué dice cada uno. Solo datos: `pantalla.ts` los dibuja todos igual. Cada nota dice qué sube y qué baja.
import { COMBUSTIBLES, INTERNOS, MATERIALES, TOMAS, admiteCruzado, cilindrosPosibles, type ClaveNumero, type ConfigMotor } from './modelo';

export interface CampoNumero {
  tipo: 'numero';
  clave: ClaveNumero;
  nombre: string;
  unidad: string;
  decimales: number;
  nota: string;
  si?: (c: ConfigMotor) => boolean;
}
export interface CampoOpcion {
  tipo: 'opcion';
  clave: keyof ConfigMotor;
  nombre: string;
  opciones: (c: ConfigMotor) => { valor: string | number; texto: string }[];
  nota: (c: ConfigMotor) => string;
  si?: (c: ConfigMotor) => boolean;
}
export interface CampoSiNo {
  tipo: 'sino';
  clave: 'munonesPartidos' | 'intercooler' | 'tubosParejos' | 'irrompible';
  nombre: string;
  nota: string;
  si?: (c: ConfigMotor) => boolean;
}
export type Campo = CampoNumero | CampoOpcion | CampoSiNo;

const num = (clave: ClaveNumero, nombre: string, unidad: string, decimales: number, nota: string, si?: CampoNumero['si']): CampoNumero => ({ tipo: 'numero', clave, nombre, unidad, decimales, nota, si });
const conSoplo = (c: ConfigMotor) => c.aspiracion !== 'natural';
const conTurbo = (c: ConfigMotor) => c.aspiracion === 'turbo';

export type IdFicha = 'motores' | 'modificar' | 'retos' | 'bloque' | 'levas' | 'combustible' | 'aire' | 'escape' | 'caja' | 'sonido';

export const FICHAS: { id: IdFicha; nombre: string; campos: Campo[] }[] = [
  { id: 'motores', nombre: 'Motores', campos: [] },
  { id: 'modificar', nombre: 'Modificar', campos: [] },
  { id: 'retos', nombre: 'Retos', campos: [] },
  {
    id: 'bloque',
    nombre: 'Bloque',
    campos: [
      {
        tipo: 'opcion',
        clave: 'disposicion',
        nombre: 'Forma',
        opciones: () => [
          { valor: 'linea', texto: 'En línea' },
          { valor: 'v', texto: 'En V' },
          { valor: 'boxer', texto: 'Bóxer' },
          { valor: 'radial', texto: 'Estrella' },
        ],
        nota: (c) => ({ linea: 'Todos en fila, un solo tubo de escape.', v: 'Dos bancadas inclinadas, cada una con su tubo.', boxer: 'Acostados, frente a frente: bajo y ancho.', radial: 'En círculo, como un avión viejo. Con 14 y 18, dos estrellas.' })[c.disposicion],
      },
      {
        tipo: 'opcion',
        clave: 'cilindros',
        nombre: 'Cilindros',
        opciones: (c) => cilindrosPosibles(c.disposicion).map((n) => ({ valor: n, texto: String(n) })),
        nota: () => 'Más cilindros: más cilindrada y un sonido más seguido.',
      },
      num('anguloV', 'Inclinación de la V', '°', 0, 'Si no es la ideal, los golpes salen disparejos y suena cojo. Pruébalo.', (c) => c.disposicion === 'v'),
      {
        tipo: 'sino',
        clave: 'munonesPartidos',
        nombre: 'Corregir el cigüeñal al ángulo',
        nota: 'Con él, el encendido queda parejo con cualquier ángulo.',
        si: (c) => c.disposicion === 'v',
      },
      {
        tipo: 'opcion',
        clave: 'ciguenal',
        nombre: 'Cigüeñal',
        opciones: (c) => [
          { valor: 'normal', texto: c.disposicion === 'v' && c.cilindros === 8 ? 'Plano' : 'Normal' },
          ...(admiteCruzado(c) ? [{ valor: 'cruzado', texto: 'Cruzado' }] : []),
          { valor: 'juntos', texto: 'Todos juntos' },
        ],
        nota: (c) => ({ normal: 'Golpes parejos: suena agudo y limpio.', cruzado: 'Golpes disparejos en cada tubo: el borboteo ronco.', juntos: 'Todos explotan casi a la vez. Una locura.' })[c.ciguenal],
      },
      num('diametroMm', 'Diámetro del pistón', 'mm', 1, 'Más ancho: más cilindrada, más fuerza y más gasto.'),
      num('carreraMm', 'Carrera del pistón', 'mm', 1, 'Más larga: más fuerza abajo, pero aguanta menos vueltas.'),
      num('compresion', 'Compresión', ':1', 1, 'Más alta: más fuerza, hasta que el combustible cascabelea.'),
      {
        tipo: 'opcion',
        clave: 'internos',
        nombre: 'Pistones y bielas',
        opciones: () => (Object.keys(INTERNOS) as (keyof typeof INTERNOS)[]).map((k) => ({ valor: k, texto: INTERNOS[k].nombre })),
        nota: (c) => `${INTERNOS[c.internos].nota} Aguantan ${INTERNOS[c.internos].pistonMs} m/s de pistón y ${INTERNOS[c.internos].empujeBar} bar de empuje.`,
      },
      {
        tipo: 'opcion',
        clave: 'valvulas',
        nombre: 'Válvulas por cilindro',
        opciones: () => [2, 3, 4, 5].map((n) => ({ valor: n, texto: String(n) })),
        nota: () => 'Más válvulas: respira mejor a muchas vueltas.',
      },
      {
        tipo: 'opcion',
        clave: 'material',
        nombre: 'Material del bloque',
        opciones: () => (Object.keys(MATERIALES) as (keyof typeof MATERIALES)[]).map((k) => ({ valor: k, texto: MATERIALES[k].nombre })),
        nota: (c) => MATERIALES[c.material].nota,
      },
      num('rpmCorte', 'Corte de vueltas', 'rpm', 0, 'Hasta dónde lo dejas girar. Muy alto rompe las bielas.'),
      num('volanteKg', 'Volante', 'kg', 1, 'Ligero: sube y baja de vueltas al instante. Pesado: suave.'),
      { tipo: 'sino', clave: 'irrompible', nombre: 'Irrompible', nota: 'Para probar locuras sin que vuele en pedazos.' },
    ],
  },
  {
    id: 'levas',
    nombre: 'Levas',
    campos: [
      num('levaDuracionGrados', 'Duración', '°', 0, 'Más larga: fuerza arriba y ralentí tembloroso. Corta: fuerza abajo.'),
      num('levaAlzadaMm', 'Alzada', 'mm', 1, 'Cuánto abren las válvulas. Más: respira mejor a muchas vueltas.'),
      num('levaSeparacionGrados', 'Separación', '°', 0, 'Más cerrada: admisión y escape se cruzan más, y borbotea en ralentí.'),
    ],
  },
  {
    id: 'combustible',
    nombre: 'Gasolina',
    campos: [
      {
        tipo: 'opcion',
        clave: 'combustible',
        nombre: 'Combustible',
        opciones: () => (Object.keys(COMBUSTIBLES) as (keyof typeof COMBUSTIBLES)[]).map((k) => ({ valor: k, texto: COMBUSTIBLES[k].nombre })),
        nota: (c) => COMBUSTIBLES[c.combustible].nota,
      },
      num('mezcla', 'Mezcla (λ)', 'λ', 2, 'Menos de 1: más gasolina, más frío. Más de 1: pobre, gasta menos y detona antes.'),
    ],
  },
  {
    id: 'aire',
    nombre: 'Aire',
    campos: [
      {
        tipo: 'opcion',
        clave: 'toma',
        nombre: 'Toma de aire',
        opciones: () => (Object.keys(TOMAS) as (keyof typeof TOMAS)[]).map((k) => ({ valor: k, texto: TOMAS[k].nombre })),
        nota: (c) => TOMAS[c.toma].nota,
      },
      {
        tipo: 'opcion',
        clave: 'aspiracion',
        nombre: 'Cómo respira',
        opciones: () => [
          { valor: 'natural', texto: 'Natural' },
          { valor: 'turbo', texto: 'Turbo' },
          { valor: 'compresor', texto: 'Compresor' },
        ],
        nota: (c) => ({ natural: 'Traga el aire solo: responde al instante.', turbo: 'El escape mueve una turbina que mete aire a presión. Silba y tarda en cargar.', compresor: 'Lo mueve el motor con una correa: empuja desde abajo y aúlla.' })[c.aspiracion],
      },
      num('presionBar', 'Presión de más', 'bar', 1, 'Más aire y más fuerza. También más calor, y puede romperlo.', conSoplo),
      num('turbos', 'Turbos', '', 0, 'Repartir el aire entre varios los hace cargar arriba.', conTurbo),
      num('turboTamano', 'Tamaño del turbo', '%', 0, 'Chico: responde pronto y se ahoga arriba. Grande: tarda y empuja más.', conTurbo),
      { tipo: 'sino', clave: 'intercooler', nombre: 'Enfriador de aire', nota: 'Enfría el aire comprimido: más fuerza y menos cascabeleo.', si: conSoplo },
      num('nitrosoHp', 'Óxido nitroso', 'hp', 0, 'Lo que suma de golpe mientras aprietas su botón (tecla N) a fondo. 0: sin botella. Mucho rompe piezas.'),
      num('botellaKg', 'Botella', 'kg', 1, 'Más grande: dura más. También pesa.', (c) => c.nitrosoHp > 0),
    ],
  },
  {
    id: 'escape',
    nombre: 'Escape',
    campos: [
      num('silenciador', 'Silenciador', '%', 0, '0 % es escape libre. Más: más callado, más grave y algo menos de fuerza.'),
      num('escapeDiametroMm', 'Diámetro del tubo', 'mm', 0, 'Muy fino ahoga arriba; muy ancho pierde algo abajo.'),
      num('escapeLargoM', 'Largo del tubo', 'm', 1, 'Largo suena grave; corto, agudo y crudo.'),
      { tipo: 'sino', clave: 'tubosParejos', nombre: 'Tubos parejos', nota: 'Apagado, cada golpe llega a su tiempo: borboteo de rally.' },
      {
        tipo: 'opcion',
        clave: 'cruce',
        nombre: 'Unión de los dos lados',
        opciones: () => [
          { valor: 'separados', texto: 'Separados' },
          { valor: 'h', texto: 'En H' },
          { valor: 'x', texto: 'En X' },
          { valor: 'junto', texto: 'Uno solo' },
        ],
        nota: (c) => ({ separados: 'Cada lado por su cuenta: lo más crudo.', h: 'Se comunican un poco: ronco.', x: 'Se mezclan del todo: agudo y parejo.', junto: 'Un solo tubo para los dos.' })[c.cruce],
        si: (c) => c.disposicion === 'v' || c.disposicion === 'boxer',
      },
      num('petardeo', 'Petardeo', '%', 0, 'Explosiones en el escape al soltar el gas y al cambiar.', (c) => c.combustible !== 'diesel'),
    ],
  },
  {
    id: 'caja',
    nombre: 'Caja',
    campos: [
      {
        tipo: 'opcion',
        clave: 'engranes',
        nombre: 'Engranes',
        opciones: () => [
          { valor: 'helicoidales', texto: 'Inclinados' },
          { valor: 'rectos', texto: 'Rectos' },
        ],
        nota: (c) => ({ helicoidales: 'Dientes en diagonal: entran suave y casi no se oyen.', rectos: 'De carreras: aúllan en cada marcha y entran de golpe.' })[c.engranes],
      },
      num('cambioMs', 'Tiempo de cambio', 'ms', 0, 'Más corto: golpe seco y menos tiempo perdido.'),
      num('relacionFinal', 'Relación final', ':1', 2, 'Más alta: más empuje y menos velocidad máxima.'),
      num('masaCarroKg', 'Peso del carro', 'kg', 0, 'Más pesado: tarda más en todo.'),
      num('radioRuedaM', 'Radio de la rueda', 'm', 3, 'Más grande: más velocidad por vuelta y menos empuje.'),
      num('agarre', 'Agarre de las llantas', 'g', 2, 'Con poco, patina al salir. 1,2 calle · 1,7 pista · 4 dragster.'),
    ],
  },
  { id: 'sonido', nombre: 'Sonido', campos: [] },
];
