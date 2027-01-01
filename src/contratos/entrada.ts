// Contrato del nodo `entrada-controles` (MAPA.md, D-8): acciones abstractas por cuadro.

/**
 * F6 (BL-T6-BANCO, aditivo al final): `aceleradorBanco` es la barra «Acelerador» del banco (0 a 1, `BancoMotor.md`): un motor anclado no tiene joystick. Queda donde se dejó
 * mientras la pestaña tiene el foco y vuelve a 0 como los demás ejes; se suma al eje `acelerar` (W y S siguen funcionando).
 */
export const EJES = ['acelerar', 'girar', 'cabeceo', 'alabeo', 'guinada', 'empuje', 'camaraX', 'camaraY', 'aceleradorBanco'] as const;
export type EjeEntrada = (typeof EJES)[number];

export const BOTONES = [
  'frenar',
  'colocar',
  'quitar',
  'rotar',
  'rotarX',
  'rotarY',
  'rotarZ',
  'deshacer',
  'rehacer',
  'siguientePunto',
  'anteriorPunto',
  'reiniciar',
  // F4 (D-39, D-42): los grupos de acción 1 a 9 mueven los actuadores asignados a ese grupo; `camaraSiguiente` pasa a la próxima pieza cámara. Aditivo: ningún botón de antes cambia.
  'grupo1',
  'grupo2',
  'grupo3',
  'grupo4',
  'grupo5',
  'grupo6',
  'grupo7',
  'grupo8',
  'grupo9',
  'camaraSiguiente',
  // F5 (D-38): pasa al modo siguiente de la lógica del vehículo. La tecla (M en manejo) y el botón táctil los pone BL-T5-EDITOR; aditivo: ningún botón de antes cambia.
  'modoSiguiente',
  // F9 (BL-T9-CONTRATOS, D-79, D-82, `Gizmo.md`): el taller unificado. Aditivo: ningún botón de antes cambia ni se quita. Van aquí y no al final porque
  // las pruebas de F8 fijan los seis botones de la vía como los últimos de la lista; el orden de `BOTONES` no tiene otro efecto (son claves).
  // Teclas propuestas en `TECLAS_TALLER_F9` (`src/contratos/seleccion.ts`); las pone el bloque de la escena y la entrada en `src/entrada/entrada.ts`.
  // `subirNivel` (Esc y «◀ Taller»): suelta un nivel — arrastre → herramienta → selección; en la prueba, vuelve al taller.
  'subirNivel',
  // Tab y Mayús + Tab: recorren las asas del gizmo.
  'asaSiguiente',
  'asaAnterior',
  // Flechas (y Mayús + ↑ ↓ para la profundidad): mueven lo elegido 0,5 m por el eje del mundo más parecido a esa dirección de la pantalla (`ejesDeTeclado`).
  'gizmoDerecha',
  'gizmoIzquierda',
  'gizmoArriba',
  'gizmoAbajo',
  'gizmoLejos',
  'gizmoCerca',
  // Alt + → ← ↑ ↓ y Alt + Mayús + ↑ ↓: estiran o encogen 0,5 m por el eje de la pantalla (ancho, alto, fondo); la cara del lado + de la pantalla se mueve.
  'gizmoEstirarAncho',
  'gizmoEncogerAncho',
  'gizmoEstirarAlto',
  'gizmoEncogerAlto',
  'gizmoEstirarFondo',
  'gizmoEncogerFondo',
  // Mayús + R: gira −15° (R, `rotar`, sigue girando +15° alrededor del eje elegido con X, Y o Z).
  'rotarInverso',
  // BL-VR-4: cámara del taller (enfocar la selección, ver todo, vistas exactas), copiar y pegar piezas y elegir el frente del vehículo.
  // Aditivo: ningún botón de antes cambia. Teclas en `src/entrada/entrada.ts`; los botones en pantalla, en `src/ui/camara-taller.ts`.
  'enfocar',
  // F13 (BL-T13-CIERRE-B, BL-P11 `Clima.md`): N abre o cierra la hoja «Clima y terreno» en la prueba (solo con `?f13`; sin la hoja no hace nada). Aditivo: va entre
  // «enfocar» y «ver todo», un hueco que ninguna prueba fija (el orden no tiene otro efecto: son claves).
  'abrirClima',
  // F17 (BL-T17-VISTA, `MotorChico.md` v2): X enciende o apaga «Ver por dentro» en la prueba (en el taller, X sigue siendo `rotarX`). Aditivo, en el mismo hueco.
  'verPorDentro',
  // F15 (BL-T15-REPETICION, D-132, `Repeticion.md`): abrir la repetición (en la prueba y en el taller), sus mandos y «▶ Seguir» de la prueba en pausa. La cámara usa
  // `camaraSiguiente`, `camaraX` y `camaraY`; salir, `subirNivel`. Aditivo: van en el mismo hueco libre que «Clima y terreno». Teclas en `TECLAS_REPETICION`.
  'repeticion',
  'repeticionMarcha',
  'repeticionAtras',
  'repeticionAdelante',
  'repeticionCuadroAtras',
  'repeticionCuadroAdelante',
  'repeticionLenta',
  'repeticionRapida',
  'repeticionAcercar',
  'repeticionAlejar',
  'seguirPrueba',
  // F16 (BL-T16-CONTRATOS, D-140, D-144): con una pieza en la mano, pasar al conector siguiente o anterior, girarla 90° y «Suelto» (mantener: solo superficie); con una
  // pieza elegida, «Dibujar» en sus caras. Aditivo: ningún botón de antes cambia. Van en el mismo hueco libre que los de la repetición. Teclas en `TECLAS_F16`, de contexto.
  'encajeSiguiente',
  'encajeAnterior',
  'encajeGirar',
  'encajeGirarInverso',
  'encajeSuelto',
  'dibujar',
  // Con «Dibujar» abierto: pasar a otra cara, el hondo ±10 mm y cambiar entre hundir y levantar.
  'dibujarCaraSiguiente',
  'dibujarHondoMas',
  'dibujarHondoMenos',
  'dibujarInvertir',
  // F17 (BL-T17-CONTRATOS, D-148, D-149, D-152): entrar y salir de la mesa de detalle, cambiar la medida de la pieza elegida y seguir la guía del motor. Aditivo: ningún botón
  // de antes cambia. Teclas en `TECLAS_F17`, de contexto.
  'mesaAbrir',
  'mesaSalir',
  'medidaMas',
  'medidaMenos',
  'medidaSiguiente',
  'guiaIr',
  'guiaCompletar',
  // F18 (BL-T18-CONTRATOS, D-162, D-164, D-166): seguir un kit, separar lo elegido, ir al buscador de piezas y pasar una pieza de etapa. Aditivo: ningún botón de antes cambia.
  // Teclas en `TECLAS_F18`, de contexto.
  'kitAbrir',
  'kitTomar',
  'kitCompletar',
  'kitSiguiente',
  'kitAnterior',
  'separar',
  'paletaBuscar',
  'etapaSiguiente',
  'etapaAnterior',
  // F19 (BL-T19-CONTRATOS, D-179): subir y bajar la marcha y pasar de automático a manual, en la prueba. Aditivo. Teclas en `TECLAS_F19`, de contexto.
  'marchaSubir',
  'marchaBajar',
  'marchaModo',
  // F19 (diseño de BL-P16): poner lo que le falta al camino de la fuerza en el taller, y la caja que se arma en la mesa.
  'caminoPoner',
  'caminoCompletar',
  'cajaSeguir',
  'cajaMarcha',
  // F20 y F22 (BL-T20-CONTRATOS): el árbol, ver por dentro, relacionar, mover el mecanismo, explotar y medir, en el taller. Aditivo. Teclas en `TECLAS_F20`, de contexto.
  'arbolAlternar',
  'renombrar',
  'verModo',
  'verSoloEsto',
  'verMostrarTodo',
  'verCortar',
  'verVoltearCorte',
  'relacionar',
  'mecanismoMas',
  'mecanismoMenos',
  'explotar',
  'medir',
  'choques',
  // F24 (BL-T24-CONTRATOS, D-204): óxido nitroso mientras se mantiene, en la prueba y solo con un motor propio que lo lleve. Aditivo, en el mismo hueco. Tecla en `TECLAS_F24`, de contexto.
  'nitroso',
  'verTodo',
  // BL-MJ-5 (H5 y H12 del inventario de F9): atajos para Probar, Lógica, Planos y cada herramienta, y la hoja «?» que los lista. Aditivo: ningún botón de antes
  // cambia. Van entre «ver todo» y las vistas exactas porque las pruebas de F4 a F11 fijan los demás huecos (el orden no tiene otro efecto: son claves). Teclas en `TECLAS_ATAJOS`.
  'probar',
  'abrirLogica',
  'abrirPlanos',
  'herramientaModelar',
  'herramientaConectar',
  'herramientaAjustar',
  'ayudaTeclas',
  // BL-MJ-5 (pedido de BL-MJ-3): silenciar o activar el sonido, en todos los modos (Mayús + M; la M sola ya es espejo en el taller y modo de la lógica en la prueba).
  'silencio',
  'vistaFrente',
  'vistaAtras',
  'vistaIzquierda',
  'vistaDerecha',
  'vistaArriba',
  'vistaAbajo',
  'vistaLibre',
  // F11 (BL-T11-CONTRATOS, D-100, D-101, BL-P9): moldear. Elegir la clase de subelemento (V vértice, A arista, C cara, con Modelar · Malla abierto) y el pincel
  // ([ ] radio, Mayús + [ ] fuerza, Espacio un toque, Alt mantenido invierte Empujar ↔ Tirar). Aditivo: ningún botón de antes cambia. Van aquí, entre las vistas y copiar,
  // porque las pruebas de F4 a F10 fijan todos los demás huecos de la lista (el orden no tiene otro efecto: son claves). Teclas propuestas en `TECLAS_F11` (`src/contratos/seleccion.ts`), de contexto; las pone cada bloque de F11 en `src/entrada/entrada.ts`.
  'subelementoVertice',
  'subelementoArista',
  'subelementoCara',
  'pincelRadioMenos',
  'pincelRadioMas',
  'pincelFuerzaMenos',
  'pincelFuerzaMas',
  'pincelToque',
  'pincelInvertir',
  'copiar',
  'pegar',
  'duplicar',
  // F10 (BL-T10-CONTRATOS, D-91 a D-93, BL-P8): espejo en vivo (M en el taller), elegir todo (Ctrl + A), por caja, volteado, el menú del vacío (clic derecho o toque largo),
  // grilla apagada mientras se mantiene (Alt al colocar) y las teclas del modo técnico con un campo en foco (Tab, Mayús + Tab, Intro, ↑ ↓, Mayús + ↑ ↓). Copiar, pegar y
  // duplicar ya existían (BL-VR-4): van justo después de ellos. Aditivo: las pruebas de F4 a F9 fijan dónde van los de antes y este es un hueco libre. Teclas propuestas en `TECLAS_F10`
  // (`src/contratos/seleccion.ts`); las pone cada bloque de F10 en `src/entrada/entrada.ts`.
  'espejo',
  'elegirTodo',
  'elegirCaja',
  'duplicarVolteado',
  'menuVacio',
  'sinGrilla',
  'tecnicoCampoSiguiente',
  'tecnicoCampoAnterior',
  'tecnicoAplicar',
  'tecnicoSubir',
  'tecnicoBajar',
  'tecnicoSubir10',
  'tecnicoBajar10',
  'frenteIzquierda',
  'frenteDerecha',
  // F6 (BL-T6-BANCO, `BancoMotor.md`): el motor por dentro en el banco. P pausa el dibujo (o lo reanuda); [ y ] mueven el cigüeñal 15° en pausa.
  // Aditivo: ningún botón de antes cambia. Teclas en `src/entrada/entrada.ts` (solo en manejo); botones en la pestaña Motor del banco.
  'bancoPausa',
  'bancoAtras15',
  'bancoAdelante15',
  // F7 (BL-T7-CONTRATOS, `vistas-analisis`): encender y apagar cada capa de análisis (en el taller y en la prueba) y subir o bajar el túnel de viento (solo en el taller).
  // Aditivo: ningún botón de antes cambia. Teclas propuestas en `TECLAS_VISTAS` (`src/contratos/vistas.ts`); las pone BL-T7-CAPAS en `src/entrada/entrada.ts`.
  'alternarCapaEsfuerzo',
  'alternarCapaAire',
  'alternarCapaFlujo',
  'vientoSubir',
  'vientoBajar',
  // F8 (BL-T8-CONTRATOS, `rieles`): el modo «Vía», aparte del taller y de la prueba: colocar el tramo, girarlo 15°, quitarlo, cambiar su forma
  // (recto → curva → pendiente → libre) y añadir un punto al trazo libre. Aditivo: ningún botón de antes cambia. Teclas propuestas en `TECLAS_VIA`
  // (`src/contratos/rieles.ts`); las pone BL-T8-EDITOR-VIA en `src/entrada/entrada.ts` (el punto libre, BL-T8-TRAZO).
  'viaColocarTramo',
  'viaGirar',
  'viaQuitar',
  'viaCambiarForma',
  'viaAnadirPunto',
  // F8 (BL-P6, `ModoVia.md`): entrar o salir del modo «Vía» (tecla V propuesta en `TECLAS_VIA`), también desde la prueba. Aditivo.
  'modoVia',
] as const;
export type BotonEntrada = (typeof BOTONES)[number];

export type ModoJuego = 'taller' | 'manejo';
export type TipoVehiculo = 'tierra' | 'aire' | 'cohete' | 'tren';

export interface PerfilEntrada {
  modo: ModoJuego;
  vehiculo: TipoVehiculo;
}

export type FuenteEntrada = 'teclado' | 'toque' | 'raton' | 'ninguna';

export interface AccionesEntrada {
  cuadro: number;
  /** Cada eje va de -1 a 1. Si un dedo sale del área táctil o la pestaña pierde el foco, todos vuelven a 0. */
  ejes: Record<EjeEntrada, number>;
  /** Botón mantenido. */
  botones: Record<BotonEntrada, boolean>;
  /** Botón que bajó en este cuadro (flanco). */
  pulsados: Record<BotonEntrada, boolean>;
  perfil: PerfilEntrada;
  /** La última fuente que movió algo. */
  fuente: FuenteEntrada;
}

export function ejesEnCero(): Record<EjeEntrada, number> {
  return Object.fromEntries(EJES.map((e) => [e, 0])) as Record<EjeEntrada, number>;
}

export function botonesSueltos(): Record<BotonEntrada, boolean> {
  return Object.fromEntries(BOTONES.map((b) => [b, false])) as Record<BotonEntrada, boolean>;
}

export function accionesVacias(perfil: PerfilEntrada, cuadro = 0): AccionesEntrada {
  return { cuadro, ejes: ejesEnCero(), botones: botonesSueltos(), pulsados: botonesSueltos(), perfil, fuente: 'ninguna' };
}

/**
 * Los botones de F10 (BL-T10-CONTRATOS), en el orden de `BOTONES`. D-102: `sinGrilla` conserva su nombre, pero mantener: invierte el modo de colocar
 * (encaje libre ↔ grilla); con el encaje libre por defecto, lleva a la grilla mientras se mantiene.
 */
export const BOTONES_F10 = [
  'espejo',
  'elegirTodo',
  'elegirCaja',
  'duplicarVolteado',
  'menuVacio',
  'sinGrilla',
  'tecnicoCampoSiguiente',
  'tecnicoCampoAnterior',
  'tecnicoAplicar',
  'tecnicoSubir',
  'tecnicoBajar',
  'tecnicoSubir10',
  'tecnicoBajar10',
] as const satisfies readonly BotonEntrada[];

/** Los nueve botones de grupo de acción, en orden: `BOTONES_GRUPO[n - 1]` es el del grupo n (D-39). */
export const BOTONES_GRUPO = ['grupo1', 'grupo2', 'grupo3', 'grupo4', 'grupo5', 'grupo6', 'grupo7', 'grupo8', 'grupo9'] as const satisfies readonly BotonEntrada[];

/** Las seis vistas exactas del taller (BL-VR-4), en orden de tecla: 1 Frente, 2 Atrás, 3 Izquierda, 4 Derecha, 5 Arriba, 6 Abajo. */
export const BOTONES_VISTA = ['vistaFrente', 'vistaAtras', 'vistaIzquierda', 'vistaDerecha', 'vistaArriba', 'vistaAbajo'] as const satisfies readonly BotonEntrada[];

/** Los botones de F11 (BL-T11-CONTRATOS), en el orden de `BOTONES`. */
export const BOTONES_F11 = [
  'subelementoVertice',
  'subelementoArista',
  'subelementoCara',
  'pincelRadioMenos',
  'pincelRadioMas',
  'pincelFuerzaMenos',
  'pincelFuerzaMas',
  'pincelToque',
  'pincelInvertir',
] as const satisfies readonly BotonEntrada[];

/**
 * El trazo del pincel con el dedo o el ratón (D-100), como acción abstracta: empieza al apoyar sobre la pieza, se mueve cada cuadro y termina al soltar.
 * `cancelar` (el dedo salió del área o la pestaña perdió el foco) termina el trazo como si se soltara (`pinceles-esculpido` § Fallos). x, y en px CSS del lienzo.
 * Con teclado, las flechas llevan el pincel por la superficie y `pincelToque` (Espacio) da un toque donde está (BL-P9 `Pinceles.md` PI7).
 */
export type GestoPincel =
  | { tipo: 'empezar'; x: number; y: number; fuente: FuenteEntrada }
  | { tipo: 'mover'; x: number; y: number }
  | { tipo: 'soltar' }
  | { tipo: 'cancelar' };

// — BL-MJ-5 (H5, H12 del inventario de F9): atajos coherentes y la hoja «?» —

/** Los botones de BL-MJ-5, en el orden de `BOTONES`. */
export const BOTONES_ATAJOS = [
  'probar',
  'abrirLogica',
  'abrirPlanos',
  'herramientaModelar',
  'herramientaConectar',
  'herramientaAjustar',
  'ayudaTeclas',
  'silencio',
] as const satisfies readonly BotonEntrada[];

/**
 * Las teclas de BL-MJ-5, con el formato de `TECLAS_TALLER_F9` («Shift+Slash», «Ctrl+KeyO»). Todas solo en el taller (fuera del modo «Vía»), salvo `ayudaTeclas`
 * y `silencio` (Mayús + M), que valen en todos los modos y ganan a la M sola (antes, Mayús + M hacía lo mismo que M sin querer). Son teclas que no tenían uso en el taller, y ninguna de las siete que ya cambian de sentido entre modos (H4: R, F, 1–6, WASD, [ ], V, D).
 * P (Probar) ya era «pausa del banco» en la prueba y sigue siéndolo. «?» se lee por el carácter (`KeyboardEvent.key`), así vale en cualquier distribución de teclado;
 * `Shift+Slash` es su lugar en la distribución de EE. UU. Las herramientas abren su hoja sobre lo elegido (sin nada elegido, avisan por qué no).
 */
export const TECLAS_ATAJOS = {
  probar: ['KeyP'],
  abrirLogica: ['KeyL'],
  abrirPlanos: ['Ctrl+KeyO'],
  herramientaModelar: ['KeyO'],
  herramientaConectar: ['KeyU'],
  herramientaAjustar: ['KeyT'],
  ayudaTeclas: ['Shift+Slash'],
  silencio: ['Shift+KeyM'],
} as const satisfies Record<(typeof BOTONES_ATAJOS)[number], readonly string[]>;

// — F15 (BL-T15-REPETICION, D-132): la repetición de la prueba —

/** Los botones de la repetición, en el orden de `BOTONES`. */
export const BOTONES_REPETICION = [
  'repeticion',
  'repeticionMarcha',
  'repeticionAtras',
  'repeticionAdelante',
  'repeticionCuadroAtras',
  'repeticionCuadroAdelante',
  'repeticionLenta',
  'repeticionRapida',
  'repeticionAcercar',
  'repeticionAlejar',
  'seguirPrueba',
] as const satisfies readonly BotonEntrada[];

/**
 * Las teclas de la repetición, con el formato de `TECLAS_TALLER_F9`. `repeticion` vale en la prueba y en el taller (Mayús + P; la P sola sigue siendo «Probar» y la
 * pausa del banco); `seguirPrueba`, solo con la prueba en pausa al volver de ella; las demás, solo con la repetición abierta, junto con W A S D (`camaraX`,
 * `camaraY`), C (`camaraSiguiente`) y Esc (`subirNivel`). Con ella abierta ninguna tecla del manejo ni del taller vale.
 */
export const TECLAS_REPETICION = {
  repeticion: ['Shift+KeyP'],
  repeticionMarcha: ['Space'],
  repeticionAtras: ['ArrowLeft'],
  repeticionAdelante: ['ArrowRight'],
  repeticionCuadroAtras: ['Shift+ArrowLeft'],
  repeticionCuadroAdelante: ['Shift+ArrowRight'],
  repeticionLenta: ['ArrowDown'],
  repeticionRapida: ['ArrowUp'],
  repeticionAcercar: ['Equal', 'NumpadAdd'],
  repeticionAlejar: ['Minus', 'NumpadSubtract'],
  seguirPrueba: ['Space'],
} as const satisfies Record<(typeof BOTONES_REPETICION)[number], readonly string[]>;

// — F16 (BL-T16-CONTRATOS, D-140, D-144): encajar piezas por sus conectores y dibujar en las caras —

/** Los botones de F16, en el orden de `BOTONES`. Con toque los pulsan los botones en pantalla (`pulsarUnaVez`; «Suelto» se mantiene, con `botonTactil`). */
export const BOTONES_F16 = [
  'encajeSiguiente',
  'encajeAnterior',
  'encajeGirar',
  'encajeGirarInverso',
  'encajeSuelto',
  'dibujar',
  'dibujarCaraSiguiente',
  'dibujarHondoMas',
  'dibujarHondoMenos',
  'dibujarInvertir',
] as const satisfies readonly BotonEntrada[];

/**
 * Las teclas de F16, con el formato de `TECLAS_TALLER_F9`. Son de contexto (`EstadoEntrada.fijarConsultaMano` y `fijarConsultaDibujar`): mientras nadie enganche su
 * consulta, cada tecla hace lo de siempre. Con una pieza en la mano: [ ] pasan de conector (en vez de punto de unión), R y Mayús + R giran 90° si la pieza está
 * sobre un conector o la cuadrícula (en superficie suelta, los 15° de siempre) y Alt mantenido deja solo la superficie (en vez de la grilla). E, que no tenía uso
 * en el taller, abre «Dibujar» sobre la pieza elegida. Con «Dibujar» abierto (`fijarConsultaDibujoAbierto`), C pasa a la cara siguiente, [ ] cambian el hondo
 * `PASO_HONDO_MM` e I, sin uso en el taller, cambia entre hundir y levantar. El hondo exacto se escribe en su campo de la hoja: no necesita acción.
 */
export const TECLAS_F16 = {
  encajeSiguiente: ['BracketRight'],
  encajeAnterior: ['BracketLeft'],
  encajeGirar: ['KeyR'],
  encajeGirarInverso: ['Shift+KeyR'],
  encajeSuelto: ['AltLeft', 'AltRight'],
  dibujar: ['KeyE'],
  dibujarCaraSiguiente: ['KeyC'],
  dibujarHondoMas: ['BracketRight'],
  dibujarHondoMenos: ['BracketLeft'],
  dibujarInvertir: ['KeyI'],
} as const satisfies Record<(typeof BOTONES_F16)[number], readonly string[]>;

/** Las teclas de F16 que ya tienen otro uso en el taller y solo cambian con una pieza en la mano o con «Dibujar» abierto. */
export const TECLAS_F16_DE_CONTEXTO = ['BracketRight', 'BracketLeft', 'KeyR', 'Shift+KeyR', 'AltLeft', 'AltRight', 'KeyC'] as const;

/** Lo que cambia el hondo cada pulsación de `dibujarHondoMas` y `dibujarHondoMenos`. */
export const PASO_HONDO_MM = 10;

/** Los dos frentes de F16. La hoja «?» no lista las teclas de un frente hasta que él lo pide (`mostrarEnAyuda` de `src/ui/ayuda-teclas.ts`). */
export type FrenteF16 = 'encajar' | 'dibujar';

// — F17 (BL-T17-CONTRATOS, D-148, D-149, D-152): la mesa de detalle, las medidas de una pieza y la guía del motor —

/** Los botones de F17, en el orden de `BOTONES`. Con toque los pulsan los botones en pantalla (`pulsarUnaVez`). */
export const BOTONES_F17 = ['mesaAbrir', 'mesaSalir', 'medidaMas', 'medidaMenos', 'medidaSiguiente', 'guiaIr', 'guiaCompletar'] as const satisfies readonly BotonEntrada[];

/**
 * Las teclas de F17, con el formato de `TECLAS_TALLER_F9`. Son de contexto (`EstadoEntrada.fijarConsultaMesa`, `fijarConsultaMedidas` y `fijarConsultaGuia`): mientras nadie
 * enganche su consulta, cada tecla hace lo de siempre. K, N y Q no tenían uso en el taller. K abre en la mesa lo elegido y, con la mesa abierta, sale de ella. Con una pieza
 * de medidas ajustables elegida, − y + cambian la medida (en vez de la velocidad del túnel) y N pasa a la medida siguiente. Con la guía a la vista, Q hace lo que dice la
 * primera falta y Mayús + Q lo completa.
 */
export const TECLAS_F17 = {
  mesaAbrir: ['KeyK'],
  mesaSalir: ['KeyK'],
  medidaMas: ['Equal', 'NumpadAdd'],
  medidaMenos: ['Minus', 'NumpadSubtract'],
  medidaSiguiente: ['KeyN'],
  guiaIr: ['KeyQ'],
  guiaCompletar: ['Shift+KeyQ'],
} as const satisfies Record<(typeof BOTONES_F17)[number], readonly string[]>;

/** Las teclas de F17 que ya tienen otro uso en el taller y solo cambian con una pieza de medidas ajustables elegida. */
export const TECLAS_F17_DE_CONTEXTO = ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'] as const;

/** Lo que hace K: abrir en la mesa lo elegido, salir de ella, o nada (null). */
export type EstadoTeclaMesa = 'abrir' | 'salir';

/** Los frentes de F17 con teclas. Como en F16, la hoja «?» no las lista hasta que el frente lo pide. */
export type FrenteF17 = 'mesa' | 'medidas' | 'guia';

// — F18 (BL-T18-CONTRATOS, D-162, D-164, D-166): el kit, separar, el buscador de la paleta y las etapas —

/** Los frentes de F18 con teclas, en el orden en que se pregunta. Cada uno engancha una consulta (`EstadoEntrada.fijarConsultaF18`) y llama a `mostrarEnAyuda` con su nombre. */
export const FRENTES_F18 = ['kit', 'separar', 'paleta', 'instrucciones'] as const;
export type FrenteF18 = (typeof FRENTES_F18)[number];

/** Los botones de F18, en el orden de `BOTONES`. Con toque los pulsan los botones en pantalla (`pulsarUnaVez`). */
export const BOTONES_F18 = ['kitAbrir', 'kitTomar', 'kitCompletar', 'kitSiguiente', 'kitAnterior', 'separar', 'paletaBuscar', 'etapaSiguiente', 'etapaAnterior'] as const satisfies readonly BotonEntrada[];
export type BotonF18 = (typeof BOTONES_F18)[number];

/** De qué frente es cada botón. */
export const FRENTE_DE_BOTON_F18 = {
  kitAbrir: 'kit',
  kitTomar: 'kit',
  kitCompletar: 'kit',
  kitSiguiente: 'kit',
  kitAnterior: 'kit',
  separar: 'separar',
  paletaBuscar: 'paleta',
  etapaSiguiente: 'instrucciones',
  etapaAnterior: 'instrucciones',
} as const satisfies Record<BotonF18, FrenteF18>;

/**
 * Las teclas de F18, con el formato de `TECLAS_TALLER_F9` y «Ctrl+» delante. Son de contexto: mientras un frente no enganche su consulta, o si dice que no, cada tecla hace lo de
 * siempre. Mayús + K abre la hoja de kits y ejemplos. Con un kit abierto, Q pone en su lugar la pieza que sigue, de una vez, como tocar su silueta, y Mayús + Q completa la etapa (D-162: la guía del motor, que usa las mismas, calla entonces), y «,» y «.» pasan a
 * otra pieza que falta. Con las instrucciones abiertas y una pieza elegida, «,» y «.» la pasan de etapa; el kit y las instrucciones no están abiertos a la vez.
 */
export const TECLAS_F18 = {
  kitAbrir: ['Shift+KeyK'],
  kitTomar: ['KeyQ'],
  kitCompletar: ['Shift+KeyQ'],
  kitSiguiente: ['Period'],
  kitAnterior: ['Comma'],
  separar: ['Shift+KeyU'],
  paletaBuscar: ['Ctrl+KeyF'],
  etapaSiguiente: ['Period'],
  etapaAnterior: ['Comma'],
} as const satisfies Record<BotonF18, readonly string[]>;

/**
 * Las teclas de F18 que sin su frente ya hacían algo en el taller: Mayús + U abría Conectar igual que la U sola, que lo sigue haciendo, y Q y Mayús + Q son de la guía del motor.
 */
export const TECLAS_F18_DE_CONTEXTO = ['KeyQ', 'Shift+KeyQ', 'Shift+KeyU'] as const;

// — F19 (BL-T19-CONTRATOS, D-177, D-179): las marchas en la prueba, el camino de la fuerza en el taller y la caja en la mesa —

/** Los frentes de F19 con teclas. Cada uno engancha su consulta (`EstadoEntrada.fijarConsultaF19`) y llama a `mostrarEnAyuda` con su nombre. Si dos quieren la misma tecla, gana el primero. */
export const FRENTES_F19 = ['marchas', 'caja', 'camino'] as const;
export type FrenteF19 = (typeof FRENTES_F19)[number];

/** Los botones de F19, en el orden de `BOTONES`. Con toque los pulsan los botones en pantalla (`pulsarUnaVez`). */
export const BOTONES_F19 = ['marchaSubir', 'marchaBajar', 'marchaModo', 'caminoPoner', 'caminoCompletar', 'cajaSeguir', 'cajaMarcha'] as const satisfies readonly BotonEntrada[];
export type BotonF19 = (typeof BOTONES_F19)[number];
export const FRENTE_DE_BOTON_F19 = {
  marchaSubir: 'marchas',
  marchaBajar: 'marchas',
  marchaModo: 'marchas',
  caminoPoner: 'camino',
  caminoCompletar: 'camino',
  cajaSeguir: 'caja',
  cajaMarcha: 'caja',
} as const satisfies Record<BotonF19, FrenteF19>;

/**
 * Las teclas de F19, con el formato de `TECLAS_TALLER_F9`. Cada una vale solo si su frente dice que sí. Las de `marchas`, en la prueba, donde ninguna tenía uso; las demás, en el taller
 * (fuera del modo «Vía»), después del kit y de la guía del motor: con un kit abierto, Q, Mayús + Q y «.» son suyas. `cajaSeguir` hace lo que ofrece el panel de la caja: arreglarla o
 * llevarla al carro.
 */
export const TECLAS_F19 = {
  marchaSubir: ['Period'],
  marchaBajar: ['Comma'],
  marchaModo: ['KeyZ'],
  caminoPoner: ['KeyQ'],
  caminoCompletar: ['Shift+KeyQ'],
  cajaSeguir: ['KeyQ'],
  cajaMarcha: ['Period'],
} as const satisfies Record<BotonF19, readonly string[]>;

// — F20 y F22 (BL-T20-CONTRATOS, D-188 a D-197): el taller técnico —

/** Los frentes de F20 y F22 con teclas. Cada uno engancha su consulta (`EstadoEntrada.fijarConsultaF20`) y llama a `mostrarEnAyuda` con su nombre. Si dos quieren la misma tecla, gana el primero. */
export const FRENTES_F20 = ['arbol', 'ver', 'relacionar', 'mover', 'explotar', 'medir'] as const;
export type FrenteF20 = (typeof FRENTES_F20)[number];
/** Cualquier frente con teclas de contexto: lo que acepta `mostrarEnAyuda`. */
export type FrenteConTeclas = FrenteF16 | FrenteF17 | FrenteF18 | FrenteF19 | FrenteF20;

/** Los botones de F20 y F22, en el orden de `BOTONES`. Con toque los pulsan los botones en pantalla (`pulsarUnaVez`). */
export const BOTONES_F20 = ['arbolAlternar', 'renombrar', 'verModo', 'verSoloEsto', 'verMostrarTodo', 'verCortar', 'verVoltearCorte', 'relacionar', 'mecanismoMas', 'mecanismoMenos', 'explotar', 'medir', 'choques'] as const satisfies readonly BotonEntrada[];
export type BotonF20 = (typeof BOTONES_F20)[number];
export const FRENTE_DE_BOTON_F20 = {
  arbolAlternar: 'arbol',
  renombrar: 'arbol',
  verModo: 'ver',
  verSoloEsto: 'ver',
  verMostrarTodo: 'ver',
  verCortar: 'ver',
  verVoltearCorte: 'ver',
  relacionar: 'relacionar',
  mecanismoMas: 'mover',
  mecanismoMenos: 'mover',
  explotar: 'explotar',
  medir: 'medir',
  choques: 'medir',
} as const satisfies Record<BotonF20, FrenteF20>;

/**
 * Las teclas de F20 y F22, con el formato de `TECLAS_TALLER_F9`. Cada una vale en el taller (fuera del modo «Vía») y solo si su frente dice que sí, después de las de F16 a F19. El 7, el 8 y
 * el 9 siguen a las vistas exactas (0 a 6): ver, cortar y el árbol. Las flechas, Mayús + X y Mayús + C
 * ya hacían algo (`TECLAS_F20_DE_CONTEXTO`).
 */
export const TECLAS_F20 = {
  arbolAlternar: ['Digit9'],
  renombrar: ['F2'],
  verModo: ['Digit7'],
  verSoloEsto: ['Shift+KeyI'],
  verMostrarTodo: ['Shift+Digit7'],
  verCortar: ['Digit8'],
  verVoltearCorte: ['Shift+Digit8'],
  relacionar: ['Shift+KeyX'],
  mecanismoMas: ['ArrowRight'],
  mecanismoMenos: ['ArrowLeft'],
  explotar: ['Shift+KeyE'],
  medir: ['Shift+KeyN'],
  choques: ['Shift+KeyC'],
} as const satisfies Record<BotonF20, readonly string[]>;

/**
 * Las de F20 y F22 que sin su frente ya hacían algo: ← y → llevan la cámara o, con algo elegido, el gizmo, y mueven el mecanismo mientras `mover`
 * diga que sí (`MoverYExplotar.md`); Mayús + X gira en X igual que la X sola, que lo sigue haciendo, y Mayús + C elige caras con Modelar · Malla abierta: ahí `medir` dice que no.
 */
export const TECLAS_F20_DE_CONTEXTO = ['ArrowRight', 'ArrowLeft', 'Shift+KeyX', 'Shift+KeyC'] as const;

// — F24 (BL-T24-CONTRATOS, PA-33 a): el óxido nitroso —

/** Entra mientras se mantiene apretado, no una vez por pulsación: se lee de `AccionesEntrada.botones`. Con toque, su botón en pantalla lo aprieta y lo suelta. */
export const BOTONES_F24 = ['nitroso'] as const satisfies readonly BotonEntrada[];
export type BotonF24 = (typeof BOTONES_F24)[number];
/**
 * La F, junto a la D, se aprieta sin soltar el volante; en la prueba no hacía nada (la N, la del taller de motores, aquí abre el clima). Vale solo si el vehículo lleva un motor propio con
 * óxido nitroso (`config.nitrosoHp` mayor que 0). Nadie la ofrece todavía: ni `src/entrada/entrada.ts` la escucha ni la hoja «?» la lista.
 */
export const TECLAS_F24 = { nitroso: ['KeyF'] } as const satisfies Record<BotonF24, readonly string[]>;

/** Los modos que distingue la hoja «?»: el taller, la prueba (perfil `manejo`), el modo «Vía», «Mundo · Objetos» (dentro de la Vía, F12) y la repetición (F15). */
export type ModoAyuda = 'taller' | 'prueba' | 'via' | 'mundo' | 'repeticion';
export const MODOS_AYUDA = ['taller', 'prueba', 'via', 'mundo', 'repeticion'] as const satisfies readonly ModoAyuda[];

/** Los grupos de la hoja «?», en el orden en que salen. */
export const GRUPOS_ATAJO = ['general', 'camara', 'piezas', 'elegir', 'copiar', 'vistas', 'capas', 'modelar', 'tecnico', 'manejo', 'repeticion', 'mecanismos', 'banco', 'via'] as const;
export type GrupoAtajo = (typeof GRUPOS_ATAJO)[number];
export const TITULO_GRUPO_ATAJO: Record<GrupoAtajo, string> = {
  general: 'Modos y ayuda',
  camara: 'Cámara',
  piezas: 'Piezas',
  elegir: 'Elegir y mover',
  copiar: 'Copiar y deshacer',
  vistas: 'Vistas exactas',
  capas: 'Capas de análisis',
  modelar: 'Modelar la malla',
  tecnico: 'Modo técnico',
  manejo: 'Manejar',
  repeticion: 'Repetición',
  mecanismos: 'Mecanismos y lógica',
  banco: 'Banco del motor',
  via: 'Vía',
};

/**
 * Lo que dice la hoja «?» de una acción. `texto`: qué hace, en una frase corta. En un eje, `texto` es el sentido + y `menos` el sentido −.
 * `soloPantalla`: la acción no tiene tecla; se hace con el botón en pantalla que se nombra, y la hoja la lista igual en sus `modos`.
 */
export interface DescripcionAccion {
  texto: string;
  grupo: GrupoAtajo;
  menos?: string;
  soloPantalla?: { boton: string; modos: readonly ModoAyuda[] };
}

/** La descripción legible de cada acción del contrato (BL-MJ-5): la hoja «?» la lee de aquí, no se escribe a mano. Un botón o eje nuevo sin descripción no compila. */
export const DESCRIPCION_ACCIONES: Record<BotonEntrada | EjeEntrada, DescripcionAccion> = {
  // Ejes
  acelerar: { texto: 'Acelerar', menos: 'Marcha atrás', grupo: 'manejo' },
  girar: { texto: 'Girar a la derecha', menos: 'Girar a la izquierda', grupo: 'manejo' },
  cabeceo: { texto: 'Nariz hacia adelante', menos: 'Nariz hacia atrás', grupo: 'manejo' },
  alabeo: { texto: 'Alabeo (inclinar de lado)', grupo: 'manejo', soloPantalla: { boton: 'reservado: aún no lo mueve ningún control', modos: ['prueba'] } },
  guinada: { texto: 'Guiñada a la derecha', menos: 'Guiñada a la izquierda', grupo: 'manejo' },
  empuje: { texto: 'Empuje aparte', grupo: 'manejo', soloPantalla: { boton: 'reservado: el propulsor empuja con Acelerar', modos: ['prueba'] } },
  camaraX: { texto: 'Cámara a la derecha', menos: 'Cámara a la izquierda', grupo: 'camara' },
  camaraY: { texto: 'Cámara arriba', menos: 'Cámara abajo', grupo: 'camara' },
  aceleradorBanco: { texto: 'Acelerador del motor en el banco', grupo: 'banco', soloPantalla: { boton: 'barra «Acelerador»', modos: ['prueba'] } },
  // Botones
  frenar: { texto: 'Frenar', grupo: 'manejo' },
  colocar: { texto: 'Colocar la pieza', grupo: 'piezas' },
  quitar: { texto: 'Quitar lo elegido', grupo: 'piezas' },
  rotar: { texto: 'Girar 15° la pieza', grupo: 'piezas' },
  rotarX: { texto: 'Girar alrededor de X', grupo: 'piezas' },
  rotarY: { texto: 'Girar alrededor de Y', grupo: 'piezas' },
  rotarZ: { texto: 'Girar alrededor de Z', grupo: 'piezas' },
  deshacer: { texto: 'Deshacer', grupo: 'copiar' },
  rehacer: { texto: 'Rehacer', grupo: 'copiar' },
  siguientePunto: { texto: 'Punto de unión siguiente', grupo: 'piezas' },
  anteriorPunto: { texto: 'Punto de unión anterior', grupo: 'piezas' },
  reiniciar: { texto: 'Volver al punto de inicio', grupo: 'manejo' },
  grupo1: { texto: 'Grupo de acción 1', grupo: 'mecanismos' },
  grupo2: { texto: 'Grupo de acción 2', grupo: 'mecanismos' },
  grupo3: { texto: 'Grupo de acción 3', grupo: 'mecanismos' },
  grupo4: { texto: 'Grupo de acción 4', grupo: 'mecanismos' },
  grupo5: { texto: 'Grupo de acción 5', grupo: 'mecanismos' },
  grupo6: { texto: 'Grupo de acción 6', grupo: 'mecanismos' },
  grupo7: { texto: 'Grupo de acción 7', grupo: 'mecanismos' },
  grupo8: { texto: 'Grupo de acción 8', grupo: 'mecanismos' },
  grupo9: { texto: 'Grupo de acción 9', grupo: 'mecanismos' },
  camaraSiguiente: { texto: 'Pasar a la cámara siguiente', grupo: 'mecanismos' },
  modoSiguiente: { texto: 'Modo siguiente de la lógica', grupo: 'mecanismos' },
  subirNivel: { texto: 'Soltar un nivel; en la prueba, volver al taller', grupo: 'general' },
  asaSiguiente: { texto: 'Asa siguiente del gizmo', grupo: 'elegir' },
  asaAnterior: { texto: 'Asa anterior del gizmo', grupo: 'elegir' },
  gizmoDerecha: { texto: 'Mover a la derecha', grupo: 'elegir' },
  gizmoIzquierda: { texto: 'Mover a la izquierda', grupo: 'elegir' },
  gizmoArriba: { texto: 'Mover arriba', grupo: 'elegir' },
  gizmoAbajo: { texto: 'Mover abajo', grupo: 'elegir' },
  gizmoLejos: { texto: 'Mover hacia el fondo', grupo: 'elegir' },
  gizmoCerca: { texto: 'Mover hacia ti', grupo: 'elegir' },
  gizmoEstirarAncho: { texto: 'Estirar a lo ancho', grupo: 'elegir' },
  gizmoEncogerAncho: { texto: 'Encoger a lo ancho', grupo: 'elegir' },
  gizmoEstirarAlto: { texto: 'Estirar a lo alto', grupo: 'elegir' },
  gizmoEncogerAlto: { texto: 'Encoger a lo alto', grupo: 'elegir' },
  gizmoEstirarFondo: { texto: 'Estirar a lo hondo', grupo: 'elegir' },
  gizmoEncogerFondo: { texto: 'Encoger a lo hondo', grupo: 'elegir' },
  rotarInverso: { texto: 'Girar −15°', grupo: 'piezas' },
  enfocar: { texto: 'Enfocar lo elegido', grupo: 'camara' },
  verTodo: { texto: 'Ver todo', grupo: 'camara' },
  vistaFrente: { texto: 'Vista de frente', grupo: 'vistas' },
  vistaAtras: { texto: 'Vista de atrás', grupo: 'vistas' },
  vistaIzquierda: { texto: 'Vista izquierda', grupo: 'vistas' },
  vistaDerecha: { texto: 'Vista derecha', grupo: 'vistas' },
  vistaArriba: { texto: 'Vista de arriba', grupo: 'vistas' },
  vistaAbajo: { texto: 'Vista de abajo', grupo: 'vistas' },
  vistaLibre: { texto: 'Vista libre (perspectiva)', grupo: 'vistas' },
  subelementoVertice: { texto: 'Elegir vértices', grupo: 'modelar' },
  subelementoArista: { texto: 'Elegir aristas', grupo: 'modelar' },
  subelementoCara: { texto: 'Elegir caras', grupo: 'modelar' },
  pincelRadioMenos: { texto: 'Pincel más chico', grupo: 'modelar' },
  pincelRadioMas: { texto: 'Pincel más grande', grupo: 'modelar' },
  pincelFuerzaMenos: { texto: 'Pincel más suave', grupo: 'modelar' },
  pincelFuerzaMas: { texto: 'Pincel más fuerte', grupo: 'modelar' },
  pincelToque: { texto: 'Un toque del pincel', grupo: 'modelar' },
  pincelInvertir: { texto: 'Invertir Empujar ↔ Tirar (mantener)', grupo: 'modelar' },
  copiar: { texto: 'Copiar', grupo: 'copiar' },
  pegar: { texto: 'Pegar', grupo: 'copiar' },
  duplicar: { texto: 'Duplicar', grupo: 'copiar' },
  espejo: { texto: 'Espejo en vivo', grupo: 'piezas' },
  elegirTodo: { texto: 'Elegir todo', grupo: 'elegir' },
  elegirCaja: { texto: 'Elegir por caja', grupo: 'elegir' },
  duplicarVolteado: { texto: 'Duplicar volteado', grupo: 'copiar' },
  menuVacio: { texto: 'Menú del espacio vacío', grupo: 'elegir' },
  sinGrilla: { texto: 'Colocar en la grilla (mantener)', grupo: 'piezas' },
  tecnicoCampoSiguiente: { texto: 'Campo siguiente', grupo: 'tecnico' },
  tecnicoCampoAnterior: { texto: 'Campo anterior', grupo: 'tecnico' },
  tecnicoAplicar: { texto: 'Aplicar el valor', grupo: 'tecnico' },
  tecnicoSubir: { texto: 'Subir 1 mm o 0,1°', grupo: 'tecnico' },
  tecnicoBajar: { texto: 'Bajar 1 mm o 0,1°', grupo: 'tecnico' },
  tecnicoSubir10: { texto: 'Subir 10 mm o 1°', grupo: 'tecnico' },
  tecnicoBajar10: { texto: 'Bajar 10 mm o 1°', grupo: 'tecnico' },
  frenteIzquierda: { texto: 'El lado izquierdo pasa a ser el frente', grupo: 'camara', soloPantalla: { boton: '«⟲ Izquierda al frente» de la cámara', modos: ['taller'] } },
  frenteDerecha: { texto: 'El lado derecho pasa a ser el frente', grupo: 'camara', soloPantalla: { boton: '«Derecha al frente ⟳» de la cámara', modos: ['taller'] } },
  bancoPausa: { texto: 'Pausar o seguir el motor por dentro', grupo: 'banco' },
  bancoAtras15: { texto: 'Cigüeñal −15° en pausa', grupo: 'banco' },
  bancoAdelante15: { texto: 'Cigüeñal +15° en pausa', grupo: 'banco' },
  alternarCapaEsfuerzo: { texto: 'Capa de esfuerzo', grupo: 'capas' },
  alternarCapaAire: { texto: 'Capa de aire', grupo: 'capas' },
  alternarCapaFlujo: { texto: 'Capa de flujo', grupo: 'capas' },
  vientoSubir: { texto: 'Más viento en el túnel', grupo: 'capas' },
  vientoBajar: { texto: 'Menos viento en el túnel', grupo: 'capas' },
  probar: { texto: 'Probar el vehículo', grupo: 'general' },
  abrirLogica: { texto: 'Abrir o cerrar Lógica', grupo: 'general' },
  abrirPlanos: { texto: 'Abrir Planos', grupo: 'general' },
  herramientaModelar: { texto: 'Modelar lo elegido', grupo: 'general' },
  herramientaConectar: { texto: 'Conectar lo elegido', grupo: 'general' },
  herramientaAjustar: { texto: 'Ajustar lo elegido', grupo: 'general' },
  ayudaTeclas: { texto: 'Esta hoja de atajos', grupo: 'general' },
  silencio: { texto: 'Silenciar o activar el sonido', grupo: 'general' },
  abrirClima: { texto: 'Abrir o cerrar Clima y terreno', grupo: 'manejo' },
  verPorDentro: { texto: 'Ver el motor por dentro', grupo: 'manejo' },
  repeticion: { texto: 'Ver la repetición de los últimos 10 s', grupo: 'general' },
  repeticionMarcha: { texto: 'Correr, pausar o ver de nuevo', grupo: 'repeticion' },
  repeticionAtras: { texto: 'Atrás 0,5 s', grupo: 'repeticion' },
  repeticionAdelante: { texto: 'Adelante 0,5 s', grupo: 'repeticion' },
  repeticionCuadroAtras: { texto: 'Un cuadro atrás', grupo: 'repeticion' },
  repeticionCuadroAdelante: { texto: 'Un cuadro adelante', grupo: 'repeticion' },
  repeticionLenta: { texto: 'Más lento (1×, ½×, ¼×)', grupo: 'repeticion' },
  repeticionRapida: { texto: 'Más rápido (¼×, ½×, 1×)', grupo: 'repeticion' },
  repeticionAcercar: { texto: 'Acercar la cámara Libre', grupo: 'camara' },
  repeticionAlejar: { texto: 'Alejar la cámara Libre', grupo: 'camara' },
  seguirPrueba: { texto: 'Seguir la prueba', grupo: 'manejo' },
  encajeSiguiente: { texto: 'Conector siguiente', grupo: 'piezas' },
  encajeAnterior: { texto: 'Conector anterior', grupo: 'piezas' },
  encajeGirar: { texto: 'Girar 90° la pieza en la mano', grupo: 'piezas' },
  encajeGirarInverso: { texto: 'Girar −90° la pieza en la mano', grupo: 'piezas' },
  encajeSuelto: { texto: 'Suelto: sin conectores ni cuadrícula (mantener)', grupo: 'piezas' },
  dibujar: { texto: 'Dibujar en una cara', grupo: 'modelar' },
  dibujarCaraSiguiente: { texto: 'Dibujar en la cara siguiente', grupo: 'modelar' },
  dibujarHondoMas: { texto: 'Hondo del dibujo +10 mm', grupo: 'modelar' },
  dibujarHondoMenos: { texto: 'Hondo del dibujo −10 mm', grupo: 'modelar' },
  dibujarInvertir: { texto: 'Cambiar entre hundir y levantar', grupo: 'modelar' },
  mesaAbrir: { texto: 'Abrir en la mesa', grupo: 'elegir' },
  mesaSalir: { texto: 'Salir de la mesa', grupo: 'elegir' },
  medidaMas: { texto: 'Aumentar la medida de la pieza', grupo: 'piezas' },
  medidaMenos: { texto: 'Reducir la medida de la pieza', grupo: 'piezas' },
  medidaSiguiente: { texto: 'Cambiar otra medida de la pieza', grupo: 'piezas' },
  guiaIr: { texto: 'Hacer lo que dice la guía del motor', grupo: 'mecanismos' },
  guiaCompletar: { texto: 'Completar lo que le falta al motor', grupo: 'mecanismos' },
  kitAbrir: { texto: 'Abrir los kits y ejemplos', grupo: 'general' },
  kitTomar: { texto: 'Poner la pieza que sigue del kit, en su lugar', grupo: 'piezas' },
  kitCompletar: { texto: 'Completar la etapa del kit', grupo: 'piezas' },
  kitSiguiente: { texto: 'Pasar a la pieza que falta siguiente', grupo: 'piezas' },
  kitAnterior: { texto: 'Pasar a la pieza que falta anterior', grupo: 'piezas' },
  separar: { texto: 'Separar lo elegido de lo que lo une', grupo: 'elegir' },
  paletaBuscar: { texto: 'Buscar una pieza', grupo: 'piezas' },
  etapaSiguiente: { texto: 'Pasar la pieza a la etapa siguiente', grupo: 'elegir' },
  etapaAnterior: { texto: 'Pasar la pieza a la etapa anterior', grupo: 'elegir' },
  marchaSubir: { texto: 'Subir una marcha', grupo: 'manejo' },
  marchaBajar: { texto: 'Bajar una marcha', grupo: 'manejo' },
  marchaModo: { texto: 'Cambios automáticos o a mano', grupo: 'manejo' },
  caminoPoner: { texto: 'Poner la pieza que falta en la transmisión', grupo: 'mecanismos' },
  caminoCompletar: { texto: 'Poner todo lo que falta en la transmisión', grupo: 'mecanismos' },
  cajaSeguir: { texto: 'Arreglar la caja o llevarla al carro', grupo: 'mecanismos' },
  cajaMarcha: { texto: 'Cambiar de marcha en la mesa', grupo: 'mecanismos' },
  // F20 y F22
  arbolAlternar: { texto: 'Pasar de Piezas a Árbol y de vuelta', grupo: 'piezas' },
  renombrar: { texto: 'Cambiar el nombre de la pieza elegida', grupo: 'piezas' },
  verModo: { texto: 'Cambiar cómo se ve lo elegido: maciza, transparente, líneas u oculta', grupo: 'vistas' },
  verSoloEsto: { texto: 'Ver solo lo elegido', grupo: 'vistas' },
  verMostrarTodo: { texto: 'Mostrar todas las piezas', grupo: 'vistas' },
  verCortar: { texto: 'Cortar el vehículo con un plano, o quitar el corte', grupo: 'vistas' },
  verVoltearCorte: { texto: 'Voltear el corte', grupo: 'vistas' },
  relacionar: { texto: 'Relacionar: poner una pieza respecto de otra', grupo: 'mecanismos' },
  mecanismoMas: { texto: 'Mover el mecanismo hacia un lado', grupo: 'mecanismos' },
  mecanismoMenos: { texto: 'Mover el mecanismo hacia el otro', grupo: 'mecanismos' },
  explotar: { texto: 'Separar las piezas en orden, o volver a armarlas', grupo: 'vistas' },
  medir: { texto: 'Medir entre dos cosas', grupo: 'vistas' },
  choques: { texto: 'Revisar choques entre piezas', grupo: 'vistas' },
  nitroso: { texto: 'Óxido nitroso, mientras lo mantienes', grupo: 'manejo' },
  viaColocarTramo: { texto: 'Colocar el tramo', grupo: 'via' },
  viaGirar: { texto: 'Girar el tramo 15°', grupo: 'via' },
  viaQuitar: { texto: 'Quitar el tramo', grupo: 'via' },
  viaCambiarForma: { texto: 'Cambiar la forma del tramo', grupo: 'via' },
  viaAnadirPunto: { texto: 'Añadir un punto al trazo libre', grupo: 'via' },
  modoVia: { texto: 'Entrar o salir del modo Vía', grupo: 'general' },
};

/** F13 (BL-T13-CIERRE-B): evento del documento con que la entrada avisa que se pulsó «Clima y terreno» (N en la prueba); la hoja lo oye sin depender de la entrada. */
export const EVENTO_ABRIR_CLIMA = 'bl:abrir-clima';

/** Validador puro: las acciones del contrato sin descripción (debe salir vacío; el tipo ya lo exige, esto lo comprueba en ejecución). */
export function accionesSinDescripcion(): string[] {
  return [...EJES, ...BOTONES].filter((a) => !DESCRIPCION_ACCIONES[a]?.texto);
}
