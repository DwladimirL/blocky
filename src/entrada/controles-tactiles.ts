// Joystick virtual y botones en pantalla para el manejo táctil (nodo `entrada-controles`, RD-9).
import type { EjeEntrada } from '../contratos/entrada';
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
  mostrar(visible: boolean): void;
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
    <button type="button" class="bl-boton bl-boton--freno" data-prueba="freno" aria-label="Frenar (Espacio)">Freno</button>`;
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

  return {
    raiz,
    mostrar(visible) {
      raiz.hidden = !visible;
      // El segundo joystick solo con un cohete (el perfil lo pone `main.ts` antes de mostrar los controles).
      const vuelo = visible && estado.perfil.vehiculo === 'cohete';
      baseVuelo.hidden = !vuelo;
      raiz.classList.toggle('bl-tactil--vuelo', vuelo);
      if (!visible) {
        soltarMarcha();
        soltarVuelo();
        marcarFreno(false);
      }
    },
  };
}
