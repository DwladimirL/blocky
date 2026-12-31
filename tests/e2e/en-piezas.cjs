// F20 (D-188): con un vehículo armado el taller abre en «Árbol». Las pruebas que toman piezas de la paleta empiezan como quien ya eligió «Piezas»: en cada carga se toca «Árbol» y «Piezas»
// en cuanto el taller está listo, y desde ahí la columna ya no cambia sola. No es una prueba: lo usan las demás. Lo que hace quien abre un vehículo y va a «Piezas» lo cuenta `columnas-f20.cjs`.
module.exports = (page) =>
  page.addInitScript(() => {
    let valor;
    Object.defineProperty(window, '__blocky', {
      configurable: true,
      get: () => valor,
      set: (v) => {
        valor = v;
        document.querySelector('.bl-paleta [data-izq="arbol"]')?.click();
        document.querySelector('.bl-paleta [data-izq="piezas"]')?.click();
        document.activeElement?.blur?.();
      },
    });
  });
