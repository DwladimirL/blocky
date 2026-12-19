// Eventos con motivo de los objetos (cayó fuera, aparecía dentro, FPS con sueltos) y velocidad en poses(), con Rapier sin pantalla (BL-T12-AVISOS).
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";
import type { ElementoMundo } from "../../../../src/contratos/mundo";
import { PASO_FISICA_S } from "../../../../src/fisica/constantes";
import {
  FPS_BAJO_SOSTENIDO_S,
  FPS_BAJO_SUELTOS,
  ObjetosMundo,
  SUELTOS_AVISO_FPS,
  eventoApareciaDentro,
  eventoCayoFuera,
  eventoFpsSueltos,
} from "../../../../src/fisica/objetos";
import { correr, mundoConSuelo, suelto } from "./ayudas";

beforeAll(async () => {
  await RAPIER.init();
});

describe("cayó fuera", () => {
  it("sale una vez, con nombre y número, y no se repite en los pasos siguientes", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(
      w,
      [suelto("a", [0, 2, 0]), suelto("lejos", [30, 2, 0])],
      { limites: { radioM: 25, alturaMinM: -5 } },
    );
    correr(w, o, 60);
    correr(w, o, 60);
    const ev = o.eventos.filter((e) => e.tipo === "cayo-fuera");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      tipo: "cayo-fuera",
      id: "lejos",
      nombre: "caja",
      numero: 2,
      titulo: "Una caja cayó fuera del mundo.",
    });
    expect(ev[0]!.cifra).toBe("Se quitó de esta prueba y vuelve al reiniciar.");
  });

  it("sin límites nada cae fuera, pero el rebote se sigue igual", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [suelto("a", [0, -2, 0])]);
    correr(w, o, 60);
    expect(o.eventos).toEqual([]);
  });

  it("texto puro: pelota y cilindro", () => {
    expect(eventoCayoFuera("x", "pelota", 1).titulo).toBe(
      "Una pelota cayó fuera del mundo.",
    );
    expect(eventoCayoFuera("x", "cilindro", 1).titulo).toBe(
      "Un cilindro cayó fuera del mundo.",
    );
  });
});

describe("aparecía dentro", () => {
  it("dice cuánto se subió, en m, una vez por objeto", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [
      suelto("a", [0, 0.25, 0]),
      suelto("b", [0, 0.25, 0]),
    ]);
    correr(w, o, 30);
    const ev = o.eventos.filter((e) => e.tipo === "aparecia-dentro");
    expect(ev).toHaveLength(1);
    const e = ev[0]!;
    if (e.tipo !== "aparecia-dentro") throw new Error();
    expect(e).toMatchObject({ id: "b", nombre: "caja", numero: 2 });
    expect(e.subidoM).toBeCloseTo(0.5, 5);
    expect(e.titulo).toBe("La caja 2 aparecía dentro de otro objeto.");
    expect(e.cifra).toBe("Se subió 0,5 m hasta quedar libre.");
    // el aviso viejo sigue igual (no es cambio de lo entregado)
    expect(o.avisos[0]).toMatchObject({ id: "b", motivo: "subido" });
  });

  it("texto puro con una cifra cualquiera", () => {
    expect(eventoApareciaDentro("x", "caja", 3, 0.4).cifra).toBe(
      "Se subió 0,4 m hasta quedar libre.",
    );
  });
});

describe("fps con sueltos", () => {
  const muchos = (n: number): ElementoMundo[] =>
    Array.from({ length: n }, (_, i) =>
      suelto(`s${i}`, [(i % 10) * 1.2 - 6, 0.25, Math.floor(i / 10) * 1.2]),
    );

  it("umbrales fijados: bajo 50 FPS, 2 s seguidos, 10 sueltos o más", () => {
    expect([FPS_BAJO_SUELTOS, FPS_BAJO_SOSTENIDO_S, SUELTOS_AVISO_FPS]).toEqual(
      [50, 2, 10],
    );
  });

  it("avisa una vez tras 2 s seguidos de FPS bajos con 12 sueltos", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, muchos(12));
    for (let i = 0; i < 59; i++) o.informarFps(42, 1 / 30); // 1,97 s
    expect(o.eventos).toEqual([]);
    o.informarFps(42, 1 / 30);
    o.informarFps(42, 1 / 30);
    for (let i = 0; i < 200; i++) o.informarFps(30, 1 / 30);
    expect(o.eventos).toHaveLength(1);
    expect(o.eventos[0]).toMatchObject({
      tipo: "fps-sueltos",
      fps: 42,
      sueltos: 12,
      titulo: "Fluidez baja: 42 FPS con 12 objetos sueltos.",
    });
  });

  it("un tirón corto no avisa: un cuadro bueno pone la cuenta a 0", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, muchos(12));
    for (let k = 0; k < 10; k++) {
      for (let i = 0; i < 45; i++) o.informarFps(40, 1 / 30); // 1,5 s
      o.informarFps(60, 1 / 60);
    }
    expect(o.eventos).toEqual([]);
  });

  it("con menos de 10 sueltos, o con FPS de 50 o más, no avisa", () => {
    const w = mundoConSuelo();
    const pocos = new ObjetosMundo(w, muchos(9));
    for (let i = 0; i < 300; i++) pocos.informarFps(20, 1 / 20);
    expect(pocos.eventos).toEqual([]);
    const w2 = mundoConSuelo();
    const bien = new ObjetosMundo(w2, muchos(12));
    for (let i = 0; i < 300; i++) bien.informarFps(50, 1 / 50);
    expect(bien.eventos).toEqual([]);
  });

  it("vuelve a poder avisar tras reiniciar", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, muchos(12));
    for (let i = 0; i < 90; i++) o.informarFps(30, 1 / 30);
    expect(o.tomarEventos()).toHaveLength(1);
    expect(o.tomarEventos()).toEqual([]);
    o.reiniciar();
    for (let i = 0; i < 90; i++) o.informarFps(30, 1 / 30);
    expect(o.tomarEventos().map((e) => e.tipo)).toEqual(["fps-sueltos"]);
  });

  it("texto puro redondea los FPS", () => {
    expect(eventoFpsSueltos(41.6, 40).titulo).toBe(
      "Fluidez baja: 42 FPS con 40 objetos sueltos.",
    );
  });
});

describe("velocidad en poses()", () => {
  it("un suelto que cae trae su velocidad de Rapier y su rapidez en m/s", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [suelto("c", [0, 5, 0])]);
    correr(w, o, 30); // 0,5 s de caída libre: ≈ 4,9 m/s hacia abajo
    const p = o.poses()[0]!;
    expect(p.velocidadMs[1]).toBeCloseTo(-9.81 * 30 * PASO_FISICA_S, 0);
    expect(p.rapidezMs).toBeCloseTo(Math.hypot(...p.velocidadMs), 9);
    const v = o.cuerpoDe("c")!.linvel();
    expect(p.velocidadMs).toEqual([v.x, v.y, v.z]);
  });

  it("quieto en el suelo, rapidez ≈ 0", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [suelto("c", [0, 0.25, 0])]);
    correr(w, o, 120);
    expect(o.poses()[0]!.rapidezMs).toBeLessThan(0.01);
  });

  it("el empujador trae la velocidad de su recorrido, y cambia de signo en el vaivén", () => {
    const w = mundoConSuelo();
    const emp: ElementoMundo = {
      id: "emp",
      tipo: "cinematico",
      posicion: [0, 0.5, -2],
      medidas: [2, 1, 0.4],
      rotacion: [0, 0, 0],
      friccion: 0.5,
      recorrido: {
        puntos: [
          [0, 0.5, -2],
          [0, 0.5, 2],
        ],
        velocidadMs: 0.5,
        vaiven: true,
      },
    };
    const o = new ObjetosMundo(w, [emp]);
    expect(o.poses()[0]!.velocidadMs[2]).toBeCloseTo(0.5, 5); // antes del primer paso: la de salida
    correr(w, o, 60);
    const ida = o.poses()[0]!;
    expect(ida.velocidadMs[2]).toBeCloseTo(0.5, 5);
    expect(ida.rapidezMs).toBeCloseTo(0.5, 5);
    correr(w, o, 60 * 9); // 10 s: de vuelta (4 m a 0,5 m/s = 8 s de ida)
    expect(o.poses()[0]!.velocidadMs[2]).toBeCloseTo(-0.5, 5);
  });
});
