// Joystick virtual y botones en pantalla para el manejo táctil (nodo `entrada-controles`, RD-9).
import type { BotonEntrada, EjeEntrada } from '../contratos/entrada';
import { BOTONES_GRUPO } from '../contratos/entrada';
import { EVENTO_MODO_LOGICA, EVENTO_VEHICULO_EN_MANEJO, type DetalleModoLogica, type DetalleVehiculoEnManejo } from '../vehiculo/mecanismos';
import type { EstadoEntrada } from './entrada';

/** El dedo se suelta (los ejes vuelven a 0) si se aleja más de este múltiplo del radio de la base. */
export const ALCANCE_DEDO = 1.6;
export const ZONA_MUERTA = 0.12;

export interface LecturaJoystick {
  /** El dedo salió del área táctil: soltar todo. */
  suelta: boolean;
  /** De -1 a 1; derecha positivo. */
  girar: number;
  /** De -1 a 1; arriba positivo. */
  acelerar: number;
  /** Dónde dibujar la perilla, en px desde el centro de la base. */
  perillaX: number;
  perillaY: number;
}

/**
 * Del punto del dedo (px desde el centro de la base) a los dos ejes. Cada eje se lee por separado del recuadro de la base,
 * sin recortar al círculo: así «arriba y a un lado a tope» da acelerar 1 y girar 1, igual que W + D en el teclado.
 * Con el recorte circular anterior, acelerando el giro no pasaba de 0,74 y el carro giraba menos con el dedo que con el teclado.
 */
export function leerJoystick(dx: number, dy: number, radio: number): LecturaJoystick {
  if (Math.hypot(dx, dy) > radio * ALCANCE_DEDO) return { suelta: true, girar: 0, acelerar: 0, perillaX: 0, perillaY: 0 };
  const nx = Math.max(-1, Math.min(1, dx / radio));
  const ny = Math.max(-1, Math.min(1, -dy / radio));
  return {
    suelta: false,
    girar: Math.abs(nx) < ZONA_MUERTA ? 0 : nx,
    acelerar: Math.abs(ny) < ZONA_MUERTA ? 0 : ny,
    perillaX: nx * radio,
    perillaY: -ny * radio,
  };
}

/**
 * Qué eje mueve cada dirección de cada joystick. Marcha (el de siempre): lados giran, arriba acelera.
 * Vuelo (segundo joystick, solo con un cohete): lados = guiñada (+1 a la derecha), arriba = cabeceo (+1 lleva la nariz hacia adelante).
 */
export const EJES_JOYSTICK = {
  marcha: { lateral: 'girar', vertical: 'acelerar' },
  vuelo: { lateral: 'guinada', vertical: 'cabeceo' },
} as const satisfies Record<string, { lateral: EjeEntrada; vertical: EjeEntrada }>;

export interface ControlesTactiles {
  raiz: HTMLElement;
  /** `sinMarcha`: el vehículo no tiene nada que acelerar ni frenar (un mecanismo en el banco): sin joystick ni freno, solo los botones de grupo. */
  mostrar(visible: boolean, opciones?: { sinMarcha?: boolean }): void;
}

/**
 * Ata un joystick (base + perilla) a una función que recibe la lectura, o `null` cuando se suelta.
 * Devuelve la función que suelta de golpe (al ocultar los controles).
 */
function enlazarJoystick(base: HTMLElement, perilla: HTMLElement, aplicar: (lectura: LecturaJoystick | null) => void): () => void {
  let dedo: number | null = null;

  const soltar = () => {
    dedo = null;
    perilla.style.transform = 'translate(0px, 0px)';
    aplicar(null);
  };

  const mover = (e: PointerEvent) => {
    const r = base.getBoundingClientRect();
    const radio = r.width / 2;
    // Si el dedo sale del área táctil, los ejes vuelven a 0 (Fallos de `entrada-controles`).
    const l = leerJoystick(e.clientX - (r.left + radio), e.clientY - (r.top + radio), radio);
    if (l.suelta) return soltar();
    perilla.style.transform = `translate(${l.perillaX}px, ${l.perillaY}px)`;
    aplicar(l);
  };

  base.addEventListener('pointerdown', (e) => {
    dedo = e.pointerId;
    base.setPointerCapture(e.pointerId);
    mover(e);
    e.preventDefault();
  });
  base.addEventListener('pointermove', (e) => {
    if (e.pointerId === dedo) mover(e);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    base.addEventListener(t, (e) => {
      if (e.pointerId === dedo) soltar();
    });
  }
  return soltar;
}

/**
 * Un botón que se mantiene mientras el dedo está encima (grupos de acción y cámara): se ve presionado y dice `aria-pressed`.
 * Si el dedo sale, el puntero se cancela o la pestaña pierde el foco, vuelve a 0 (D-8). Devuelve la función que lo suelta.
 */
/** El botón de modo: ícono ⟳ y el nombre del modo activo; el nombre entero va en el `aria-label`. */
function rotularModo(b: HTMLElement, modo: string): void {
  b.replaceChildren();
  const icono = document.createElement('span');
  icono.setAttribute('aria-hidden', 'true');
  icono.textContent = '⟳';
  const nombre = document.createElement('span');
  nombre.className = 'bl-grupo__modo';
  nombre.textContent = modo;
  b.append(icono, nombre);
  b.setAttribute('aria-label', `Modo siguiente: ahora ${modo} (tecla M)`);
}

export function enlazarBotonMantenido(boton: HTMLElement, estado: EstadoEntrada, accion: BotonEntrada): () => void {
  const marcar = (presionado: boolean) => {
    boton.classList.toggle('bl-boton--presionado', presionado);
    boton.setAttribute('aria-pressed', String(presionado));
    estado.botonTactil(accion, presionado);
  };
  boton.setAttribute('aria-pressed', 'false');
  boton.addEventListener('pointerdown', (e) => {
    boton.setPointerCapture(e.pointerId);
    marcar(true);
    e.preventDefault();
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) boton.addEventListener(t, () => marcar(false));
  // Con el teclado (Intro o Espacio sobre el botón con el foco) cuenta como una pulsación.
  boton.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      estado.pulsarUnaVez(accion, 'teclado');
      e.preventDefault();
    }
  });
  return () => marcar(false);
}

export function crearControlesTactiles(contenedor: HTMLElement, estado: EstadoEntrada): ControlesTactiles {
  const raiz = document.createElement('div');
  raiz.className = 'bl-tactil';
  raiz.hidden = true;
  raiz.innerHTML = `
    <div class="bl-joystick" data-prueba="joystick" aria-label="Joystick: arriba acelera, abajo frena y da reversa, a los lados gira" role="application">
      <span class="bl-joystick__rotulo" aria-hidden="true">Empuje</span>
      <div class="bl-joystick__perilla"></div>
    </div>
    <div class="bl-joystick bl-joystick--vuelo" data-prueba="joystick-vuelo" aria-label="Joystick de vuelo: arriba o abajo inclina el vehículo hacia adelante o atrás (cabeceo), a los lados lo gira (guiñada)" role="application" hidden>
      <span class="bl-joystick__rotulo" aria-hidden="true">Inclinar</span>
      <div class="bl-joystick__perilla"></div>
    </div>
    <button type="button" class="bl-boton bl-boton--freno" data-prueba="freno" aria-label="Frenar (Espacio)">Freno</button>
    <div class="bl-acciones" data-prueba="acciones" role="group" aria-label="Mecanismos y cámara" hidden></div>`;
  contenedor.appendChild(raiz);

  const base = raiz.querySelector<HTMLElement>('.bl-joystick:not(.bl-joystick--vuelo)')!;
  const perilla = base.querySelector<HTMLElement>('.bl-joystick__perilla')!;
  const baseVuelo = raiz.querySelector<HTMLElement>('.bl-joystick--vuelo')!;
  const perillaVuelo = baseVuelo.querySelector<HTMLElement>('.bl-joystick__perilla')!;

  const soltarMarcha = enlazarJoystick(base, perilla, (l) => {
    estado.fijarEje(EJES_JOYSTICK.marcha.lateral, l?.girar ?? 0);
    estado.fijarEje(EJES_JOYSTICK.marcha.vertical, l?.acelerar ?? 0);
  });
  // El segundo control, solo con un cohete: arriba lleva la nariz hacia adelante (cabeceo +1), la derecha gira a la derecha (guiñada +1).
  const soltarVuelo = enlazarJoystick(baseVuelo, perillaVuelo, (l) => {
    estado.fijarEje(EJES_JOYSTICK.vuelo.lateral, l?.girar ?? 0);
    estado.fijarEje(EJES_JOYSTICK.vuelo.vertical, l?.acelerar ?? 0);
  });

  // Mientras se mantiene, el botón se ve presionado (relleno de acento) y dice aria-pressed: el jugador sabe que frena.
  const freno = raiz.querySelector<HTMLElement>('.bl-boton--freno')!;
  const marcarFreno = (presionado: boolean) => {
    freno.classList.toggle('bl-boton--presionado', presionado);
    freno.setAttribute('aria-pressed', String(presionado));
    estado.botonTactil('frenar', presionado);
  };
  freno.setAttribute('aria-pressed', 'false');
  freno.addEventListener('pointerdown', (e) => {
    freno.setPointerCapture(e.pointerId);
    marcarFreno(true);
    e.preventDefault();
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    freno.addEventListener(t, () => marcarFreno(false));
  }

  // Un botón por grupo de acción que el vehículo usa (solo esos) y uno de cámara si tiene piezas cámara (D-39, D-42). El dibujo avisa qué vehículo entró.
  const acciones = raiz.querySelector<HTMLElement>('.bl-acciones')!;
  let soltarAcciones: (() => void)[] = [];
  const armarAcciones = (d: DetalleVehiculoEnManejo) => {
    for (const s of soltarAcciones) s();
    soltarAcciones = [];
    acciones.replaceChildren();
    // F5 (D-38): el botón de modo va primero, solo si el vehículo tiene modos. Un toque, un cambio (la entrada cuenta el flanco); la tecla M hace lo mismo.
    if (d.modos && d.modos.length > 0) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bl-boton bl-boton--accion bl-grupo--modo';
      b.dataset.prueba = 'accion-modo';
      rotularModo(b, d.modos[0]!);
      soltarAcciones.push(enlazarBotonMantenido(b, estado, 'modoSiguiente'));
      acciones.appendChild(b);
    }
    for (const n of d.grupos) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bl-boton bl-boton--accion';
      b.dataset.prueba = `accion-grupo-${n}`;
      b.textContent = String(n);
      b.setAttribute('aria-label', `Grupo ${n} (tecla ${n})`);
      soltarAcciones.push(enlazarBotonMantenido(b, estado, BOTONES_GRUPO[n - 1]!));
      acciones.appendChild(b);
    }
    if (d.camaras > 0) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bl-boton bl-boton--accion bl-boton--camara';
      b.dataset.prueba = 'accion-camara';
      b.textContent = 'Cám.';
      b.setAttribute('aria-label', 'Cámara siguiente (tecla C)');
      soltarAcciones.push(enlazarBotonMantenido(b, estado, 'camaraSiguiente'));
      acciones.appendChild(b);
    }
    acciones.hidden = acciones.childElementCount === 0;
  };
  document.addEventListener(EVENTO_MODO_LOGICA, (e) => {
    const modo = (e as CustomEvent<DetalleModoLogica>).detail.modo;
    const b = acciones.querySelector<HTMLElement>('.bl-grupo--modo');
    if (b && modo !== null) rotularModo(b, modo);
  });
  document.addEventListener(EVENTO_VEHICULO_EN_MANEJO, (e) => armarAcciones((e as CustomEvent<DetalleVehiculoEnManejo>).detail));
  // La pestaña que pierde el foco suelta todos los botones: sin esto un dedo que se fue con la pestaña dejaría el grupo apretado.
  window.addEventListener('blur', () => soltarAcciones.forEach((s) => s()));

  return {
    raiz,
    mostrar(visible, opciones = {}) {
      raiz.hidden = !visible;
      // Sin nada que acelerar ni frenar (un mecanismo en el banco, D8 de Distribucion.md) quedan solo los botones de grupo.
      const sinMarcha = visible && opciones.sinMarcha === true;
      base.hidden = sinMarcha;
      freno.hidden = sinMarcha;
      raiz.classList.toggle('bl-tactil--sin-marcha', sinMarcha);
      if (sinMarcha) {
        soltarMarcha();
        marcarFreno(false);
      }
      // El segundo joystick solo con un cohete (el perfil lo pone `main.ts` antes de mostrar los controles).
      const vuelo = visible && estado.perfil.vehiculo === 'cohete';
      baseVuelo.hidden = !vuelo;
      raiz.classList.toggle('bl-tactil--vuelo', vuelo);
      if (!visible) {
        soltarMarcha();
        soltarVuelo();
        marcarFreno(false);
        soltarAcciones.forEach((s) => s());
      }
    },
  };
}
