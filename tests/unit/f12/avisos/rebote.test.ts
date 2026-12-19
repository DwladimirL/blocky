// «Rebota de más» (A2 de AvisosInteraccion.md): umbral FRACCION_REBOTE_DE_MAS con Rapier sin pantalla.
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";
import {
  CAIDA_MIN_REBOTE_M,
  FRACCION_REBOTE_DE_MAS,
  ObjetosMundo,
} from "../../../../src/fisica/objetos";
import { correr, mundoConSuelo, pelota } from "./ayudas";

beforeAll(async () => {
  await RAPIER.init();
});

/** Suelta una pelota desde `alturaM` (centro) con ese rebote y corre 5 s. */
function soltar(rebote: number, alturaM = 2.8) {
  const w = mundoConSuelo();
  const o = new ObjetosMundo(w, [pelota("b", alturaM, rebote)]);
  correr(w, o, 60 * 5);
  return o;
}

describe("rebota de más", () => {
  it("el umbral es 70 % y la caída mínima 0,3 m", () => {
    expect(FRACCION_REBOTE_DE_MAS).toBe(0.7);
    expect(CAIDA_MIN_REBOTE_M).toBe(0.3);
  });

  it("rebote 0,9 desde 2,6 m: un solo evento con su cifra (sube más del 70 % de la caída)", () => {
    const o = soltar(0.9);
    const ev = o.eventos.filter((e) => e.tipo === "rebota-de-mas");
    expect(ev).toHaveLength(1); // sin repetir en cada golpe
    const e = ev[0]!;
    if (e.tipo !== "rebota-de-mas") throw new Error();
    expect(e).toMatchObject({
      id: "b",
      nombre: "pelota",
      numero: 1,
      rebote: 0.9,
    });
    expect(e.alturaCaidaM).toBeCloseTo(2.6, 1);
    expect(e.fraccion).toBeGreaterThan(0.7);
    expect(e.alturaReboteM / e.alturaCaidaM).toBeCloseTo(e.fraccion, 9);
    expect(e.titulo).toBe("La pelota 1 rebota de más.");
    expect(e.cifra).toMatch(
      /^Rebote 0,9: sube a \d,\d m de los 2,6 m de la caída/,
    );
    expect(e.queHacer).toContain("0,4 o menos");
  });

  it("con rebote 1,0 y 0,85 también avisa; con 0,8, 0,4 y 0 no (la altura va con el cuadrado del rebote)", () => {
    expect(soltar(1).eventos.some((e) => e.tipo === "rebota-de-mas")).toBe(
      true,
    );
    expect(soltar(0.85).eventos.some((e) => e.tipo === "rebota-de-mas")).toBe(
      true,
    );
    for (const r of [0.8, 0.4, 0]) expect(soltar(r).eventos).toEqual([]);
  });

  it("una caída más corta que la mínima no avisa aunque rebote todo", () => {
    // centro a 0,4 m: cae 0,2 m (< 0,3 m)
    expect(soltar(1, 0.4).eventos).toEqual([]);
  });

  it("una caja apoyada que el suelo hace temblar no cuenta como golpe", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [pelota("b", 0.2, 1)]);
    correr(w, o, 60 * 3);
    expect(o.eventos).toEqual([]);
  });

  it("al reiniciar, el mismo rebote vuelve a avisar una vez", () => {
    const w = mundoConSuelo();
    const o = new ObjetosMundo(w, [pelota("b", 2.8, 0.9)]);
    correr(w, o, 300);
    expect(o.tomarEventos().map((e) => e.tipo)).toEqual(["rebota-de-mas"]);
    o.reiniciar();
    expect(o.eventos).toEqual([]);
    correr(w, o, 300);
    expect(o.tomarEventos().map((e) => e.tipo)).toEqual(["rebota-de-mas"]);
  });
});
