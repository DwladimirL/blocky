// Joystick virtual y botones en pantalla para el manejo táctil (nodo `entrada-controles`, RD-9).
import type { EstadoEntrada } from './entrada';

export interface ControlesTactiles {
  raiz: HTMLElement;
  mostrar(visible: boolean): void;
}

export function crearControlesTactiles(contenedor: HTMLElement, estado: EstadoEntrada): ControlesTactiles {
  const raiz = document.createElement('div');
  raiz.className = 'bl-tactil';
  raiz.hidden = true;
  raiz.innerHTML = `
    <div class="bl-joystick" data-prueba="joystick" aria-label="Joystick: arriba acelera, abajo frena y da reversa, a los lados gira" role="application">
      <div class="bl-joystick__perilla"></div>
    </div>
    <button type="button" class="bl-boton bl-boton--freno" data-prueba="freno" aria-label="Frenar (Espacio)">Freno</button>`;
  contenedor.appendChild(raiz);

  const base = raiz.querySelector<HTMLElement>('.bl-joystick')!;
  const perilla = raiz.querySelector<HTMLElement>('.bl-joystick__perilla')!;
  let dedo: number | null = null;

  const soltar = () => {
    dedo = null;
    perilla.style.transform = 'translate(0px, 0px)';
    estado.fijarEje('acelerar', 0);
    estado.fijarEje('girar', 0);
  };

  const mover = (e: PointerEvent) => {
    const r = base.getBoundingClientRect();
    const radio = r.width / 2;
    let dx = e.clientX - (r.left + radio);
    let dy = e.clientY - (r.top + radio);
    const d = Math.hypot(dx, dy);
    // Si el dedo sale del área táctil, los ejes vuelven a 0 (Fallos de `entrada-controles`).
    if (d > radio * 1.6) return soltar();
    if (d > radio) {
      dx = (dx / d) * radio;
      dy = (dy / d) * radio;
    }
    perilla.style.transform = `translate(${dx}px, ${dy}px)`;
    const zonaMuerta = 0.12;
    const nx = dx / radio;
    const ny = -dy / radio;
    estado.fijarEje('girar', Math.abs(nx) < zonaMuerta ? 0 : nx);
    estado.fijarEje('acelerar', Math.abs(ny) < zonaMuerta ? 0 : ny);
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

  const freno = raiz.querySelector<HTMLElement>('.bl-boton--freno')!;
  freno.addEventListener('pointerdown', (e) => {
    freno.setPointerCapture(e.pointerId);
    estado.botonTactil('frenar', true);
    e.preventDefault();
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    freno.addEventListener(t, () => estado.botonTactil('frenar', false));
  }

  return {
    raiz,
    mostrar(visible) {
      raiz.hidden = !visible;
      if (!visible) soltar();
    },
  };
}
