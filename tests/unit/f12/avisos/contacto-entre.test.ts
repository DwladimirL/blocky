// «Con lo que toca» (M3 de Materiales.md): contactoEntre del contrato catalogo.ts y su uso en contacto.ts sin cambiar la cuenta (BL-T12-AVISOS).
import { describe, expect, it } from "vitest";
import {
  contactoDeMaterial,
  contactoEntre,
  motivoSinCifra,
} from "../../../../src/contratos/catalogo";
import {
  contactoDeElemento,
  contactoDePieza,
  contactoEntre as contactoEntreColliders,
} from "../../../../src/fisica/contacto";
import { material } from "../../../../src/catalogo/materiales";

describe("contactoEntre (contrato)", () => {
  it("el ejemplo de M3: pieza 0,5/0,3 sobre suelo 0,7/0,1 → agarra 0,6 (promedio) y rebota 0,3 (el mayor)", () => {
    const r = contactoEntre(
      { friccion: 0.5, rebote: 0.3 },
      { friccion: 0.7, rebote: 0.1 },
    );
    expect(r.friccion).toBeCloseTo(0.6, 12);
    expect(r.rebote).toBe(0.3);
    expect(r.sinCifra).toEqual({ friccion: false, rebote: false });
    expect(r.motivo).toBeNull();
  });

  it("es simétrico", () => {
    const a = { friccion: 0.2, rebote: 0.9 };
    const b = { friccion: 0.8, rebote: 0.4 };
    expect(contactoEntre(a, b)).toEqual(contactoEntre(b, a));
  });

  it("sin cifra en un material: lo dice con su nombre y su motivo", () => {
    const sin = { ...contactoDeMaterial({}, 0.6), nombre: "Aluminio" };
    const suelo = { friccion: 0.7, rebote: 0.1, nombre: "el suelo" };
    const r = contactoEntre(sin, suelo);
    expect(r.friccion).toBeCloseTo(0.65, 12); // la física sigue usando el agarre
    // el rebote lo manda el suelo (0,1 > 0): el que falta en Aluminio no cambia la cifra
    expect(r.sinCifra).toEqual({ friccion: true, rebote: false });
    expect(r.motivo).toBe("Aluminio aún no trae fricción: agarra como antes.");
  });

  it("si la que falta es la que manda el rebote, el rebote también va sin cifra", () => {
    const sin = { ...contactoDeMaterial({}, 0.6), nombre: "Aluminio" };
    const r = contactoEntre(sin, { friccion: 0.7, rebote: 0 });
    expect(r.sinCifra).toEqual({ friccion: true, rebote: true });
    expect(r.motivo).toBe(
      "Aluminio aún no trae fricción ni rebote: choca como antes.",
    );
  });

  it("sin nombre, el motivo nombra «Una de las dos superficies»; las dos sin cifra dan dos motivos", () => {
    const r = contactoEntre(
      { friccion: 0.6, rebote: 0, sinCifra: { friccion: true, rebote: true } },
      {
        friccion: 0.6,
        rebote: 0,
        sinCifra: { friccion: true, rebote: true },
        nombre: "Fibra",
      },
    );
    expect(r.motivo).toBe(
      "Una de las dos superficies aún no trae fricción ni rebote: choca como antes. Fibra aún no trae fricción ni rebote: choca como antes.",
    );
  });

  it("motivoSinCifra: los tres casos y null", () => {
    expect(motivoSinCifra("Acero", { friccion: false, rebote: true })).toBe(
      "Acero aún no trae rebote: no rebota, como antes.",
    );
    expect(
      motivoSinCifra("Acero", { friccion: false, rebote: false }),
    ).toBeNull();
  });
});

describe("contacto.ts usa contactoEntre sin cambiar la cuenta", () => {
  it("pieza de Acero sobre un elemento: misma fricción y rebote que la regla de antes", () => {
    const acero = material("acero")!;
    const def = {
      categoria: "estructura" as const,
      stats: [],
      material: "acero" as const,
    };
    const a = contactoDePieza(def);
    const b = contactoDeElemento({ friccion: 0.8, rebote: 0.75 });
    const r = contactoEntreColliders(a, b);
    expect(r.friccion).toBeCloseTo(((acero.friccion ?? 0) + 0.8) / 2, 12);
    expect(r.rebote).toBe(Math.max(acero.rebote ?? 0, 0.75));
    expect(r.sinCifra).toEqual({ friccion: false, rebote: false });
    expect(r.motivo).toBeNull();
  });

  it("con nombres, el motivo sale del elemento sin rebote cuando es el que manda", () => {
    const def = { categoria: "estructura" as const, stats: [] };
    const a = contactoDePieza(def); // sin material: agarre 0,6, rebote 0 sin cifra
    const b = contactoDeElemento({ friccion: 0.5 }); // sin rebote
    const r = contactoEntreColliders(a, b, "Esta pieza", "La rampa");
    expect(r.friccion).toBeCloseTo(0.55, 12);
    expect(r.rebote).toBe(0);
    expect(r.motivo).toBe(
      "Esta pieza aún no trae fricción ni rebote: choca como antes. La rampa aún no trae rebote: no rebota, como antes.",
    );
  });
});
