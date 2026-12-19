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
  'verTodo',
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
