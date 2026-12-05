// BL-T6-ENSAMBLES: los componentes de la biblioteca de ensambles (BibliotecaEnsambles.md) en la app real, en los siete tamaños de Distribucion.md.
// Mientras el taller no los engancha (pedido al cierre de la tanda), la prueba los monta en la página con import() de Vite, sobre la paleta,
// las hojas y la pantalla de Planos de verdad, con dos ensambles en IndexedDB (uno con una pieza que ya no existe). Recorre los estados
// EG1–EG4, EM1–EM5 y EB1–EB5; comprueba su selector, que cada botón mida al menos --touch-min y que nada se salga de la pantalla; saca capturas.
// Uso: node tests/e2e/ensambles.cjs [carpeta de capturas] [--solo=<id de tamaño>]. Sale con código 1 si algo falla.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const SALIDA = path.resolve(process.argv.find((a, i) => i >= 2 && !a.startsWith('--')) || path.join(RAIZ, 'tests', 'capturas', 'ensambles'));
const SOLO = (process.argv.find((a) => a.startsWith('--solo=')) || '').slice(7);
const PUERTO = 4247;
const BASE = `http://127.0.0.1:${PUERTO}/`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const TAMANOS = [
  { id: 'iphone-v', w: 390, h: 844, tactil: true },
  { id: 'iphone-grande-v', w: 430, h: 932, tactil: true },
  { id: 'iphone-h', w: 844, h: 390, tactil: true },
  { id: 'iphone-grande-h', w: 932, h: 430, tactil: true },
  { id: 'ipad-v', w: 810, h: 1080, tactil: true },
  { id: 'ipad-h', w: 1080, h: 810, tactil: true },
  { id: 'laptop', w: 1280, h: 800, tactil: false },
];

const fallas = [];
const comprobar = (t, ok, texto) => {
  console.log(`  ${ok ? '✓' : '✗'} ${texto}`);
  if (!ok) fallas.push(`${t.id}: ${texto}`);
};

/** Monta los componentes en la página y deja en `window.__ens` lo que la prueba necesita para cambiar de estado. */
async function montar(page) {
  await page.evaluate(async () => {
    const ui = await import('/src/ui/biblioteca-ensambles.ts');
    const ens = await import('/src/ensambles/index.ts');
    const cat = await import('/src/catalogo/index.ts');
    const ej = await import('/src/contratos/ejemplos/index.ts');
    const def = cat.cargarCatalogo().obtener;
    const almacen = new ens.AlmacenEnsambles((t) => def(t) !== undefined);
    for (const e of await almacen.todos()) await almacen.borrar(e.id);
    const raiz = document.querySelector('canvas').parentElement;
    const avisos = [];
    const hojaG = new ui.HojaGuardarEnsamble(raiz, { cambiarNombre() {}, guardar() {}, reemplazar() {}, cancelar() {}, quitarPunto() {}, sumarPunto() {}, terminarPunto() {} });
    const hojaM = new ui.HojaMontarEnsamble(raiz, { girar() {}, montar() {}, cancelar() {}, quitarHueco() {} });
    // El taller ya engancha sus pestañas «Piezas · Ensambles» en la paleta (BL-T6-T2-CIERRE): se quitan antes de montar las de la prueba, para no tener dos
    // (con las dos, las de la prueba quedaban corridas fuera de la tira en el teléfono vertical: la falla EM3/EM5 de BL-F6-VIVO era de la prueba, no de la app).
    for (const v of document.querySelectorAll('.bl-paleta > .bl-ens-pestanas, .bl-paleta > .bl-ens-lista')) v.remove();
    const paleta = new ui.PaletaEnsambles(document.querySelector('.bl-paleta'), { cambiarPestana() {}, elegir() {}, abrirBiblioteca() {} });
    const modal = document.querySelector('[data-prueba="modal-planos"]');
    const caja = modal.querySelector('.bl-modal__caja');
    const biblio = new ui.BibliotecaEnsambles(caja, almacen, { montar() {}, avisar: (t) => avisos.push(t) });
    caja.classList.add('bl-planos');
    const elegirPestanaPlanos = ui.pestanasPlanos(caja, biblio);
    const e1 = ej.ENSAMBLE_MOTOR_Y_CAJA_EJEMPLO;
    const puntos = [
      { tipo: 'montaje', pieza: 'Motor', lugar: 'abajo' },
      { tipo: 'eje-salida', pieza: 'Caja', lugar: 'atrás' },
      { tipo: 'combustible', pieza: 'Motor', lugar: 'entrada' },
    ];
    const base = { piezas: 6, miniatura: null, masaKg: 212, cifras: e1.cifras, puntos, nombre: 'Motor y caja', nombreUsado: false, eligiendoPunto: false, conLogica: true };
    const cambios = [
      { clave: 'masa', antes: { nombre: 'Masa', valor: 480, unidad: 'kg', decimales: 0 }, despues: { nombre: 'Masa', valor: 532, unidad: 'kg', decimales: 0 }, delta: 52, sentido: 'sube', esMejor: false },
      { clave: 'velocidadMax', antes: { nombre: 'Velocidad máxima', valor: 62, unidad: 'km/h', decimales: 0 }, despues: { nombre: 'Velocidad máxima', valor: 118, unidad: 'km/h', decimales: 0 }, delta: 56, sentido: 'sube', esMejor: true },
    ];
    const cerrar = () => {
      hojaG.mostrar(null);
      hojaM.mostrar(null);
      modal.hidden = true;
      paleta.elegirPestana('piezas');
    };
    window.__ens = {
      cerrar,
      async poblar() {
        await almacen.guardar(e1);
        await almacen.guardar(ej.ENSAMBLE_PIEZA_DESCONOCIDA_EJEMPLO);
      },
      async vaciar() {
        for (const e of await almacen.todos()) await almacen.borrar(e.id);
      },
      async estado(id) {
        cerrar();
        switch (id) {
          case 'EG1': return hojaG.mostrar(base);
          case 'EG2': return hojaG.mostrar({ ...base, nombreUsado: true });
          case 'EG3': return hojaG.mostrar({ ...base, piezas: 1 });
          case 'EG4': return hojaG.mostrar({ ...base, eligiendoPunto: true });
          case 'EM1': return hojaM.mostrar({ nombre: 'Motor y caja', ok: true, por: 'eje-salida', encajan: ['montaje', 'eje-salida'], total: 4, cambios, faltantes: [] });
          case 'EM2': return hojaM.mostrar({ nombre: 'Motor y caja', ok: false, motivo: 'el eje de salida ⊙ no toca un punto de unión del destino', por: 'eje-salida', encajan: [], total: 4, cambios: [], faltantes: [] });
          case 'EM4': return hojaM.mostrar({ nombre: 'Motor con pieza vieja', ok: true, por: 'montaje', encajan: ['montaje'], total: 2, cambios, faltantes: ['Turbo'] });
          case 'EM3':
          case 'EM5': {
            paleta.elegirPestana('ensambles');
            return paleta.mostrar(await almacen.listar());
          }
          case 'EB1':
          case 'EB4': {
            modal.hidden = false;
            elegirPestanaPlanos('ensambles');
            return biblio.cargar();
          }
          case 'EB2': {
            modal.hidden = false;
            elegirPestanaPlanos('ensambles');
            await biblio.cargar();
            return biblio.raiz.querySelector('[data-ens="menu"]').click();
          }
          case 'EB3': {
            modal.hidden = false;
            elegirPestanaPlanos('ensambles');
            await biblio.cargar();
            return biblio.importarTexto('motor-v8.json', '{"formato":"blocky.vehiculo"}');
          }
          case 'EB5': {
            // Una lectura lenta (como la de un teléfono con muchos ensambles) para ver el esqueleto.
            const lista = almacen.listar.bind(almacen);
            almacen.listar = () => new Promise((ok) => setTimeout(() => ok(lista()), 2000));
            modal.hidden = false;
            elegirPestanaPlanos('ensambles');
            setTimeout(() => (almacen.listar = lista), 2500);
            return undefined;
          }
          default: return undefined;
        }
      },
    };
  });
}

const SELECTOR = {
  EG1: '.bl-ensamble-guardar[data-state="normal"]',
  EG2: '.bl-ensamble-guardar[data-state=error]',
  EG3: '.bl-ensamble-guardar[data-state=vacio]',
  EG4: '.bl-franja',
  EM1: '.bl-hoja--ok',
  EM2: '.bl-hoja--mal',
  EM3: '[data-pestana-paleta="ensambles"]',
  EM4: '[data-faltantes]',
  EM5: '[data-pestana-paleta="ensambles"][data-state=vacio]',
  EB1: '.bl-planos [data-pestana="ensambles"][data-state="normal"]',
  EB2: '[role=menu]',
  EB3: '.bl-ens-biblio[data-state=error]',
  EB4: '.bl-ens-biblio[data-state=vacio]',
  EB5: '[aria-busy=true]',
};
const CON_DATOS = ['EM3', 'EB1', 'EB2', 'EB3', 'EB5'];
const SIN_DATOS = ['EM5', 'EB4'];
const SOLO_HOJAS = ['EG1', 'EG2', 'EG3', 'EG4', 'EM1', 'EM2', 'EM4'];

async function medir(page) {
  return page.evaluate(() => {
    const min = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--touch-min')) || 44;
    const raices = [...document.querySelectorAll('.bl-ens, .bl-franja, .bl-ens-pestanas, .bl-ens-lista, .bl-ens-biblio')].filter((e) => e.getClientRects().length && !e.closest('[hidden]'));
    const chicos = [];
    const fuera = [];
    for (const r of raices) {
      for (const b of r.querySelectorAll('button, input[type=text], label.bl-boton')) {
        const c = b.getBoundingClientRect();
        if (!c.width || !c.height) continue;
        if (c.height < min - 0.5) chicos.push(`${b.textContent.trim().slice(0, 20) || b.dataset.ens} (${Math.round(c.height)} px)`);
      }
      const c = r.getBoundingClientRect();
      if (c.right > innerWidth + 1 || c.left < -1) fuera.push(`${r.className} (${Math.round(c.left)}–${Math.round(c.right)})`);
    }
    return { min, chicos, fuera };
  });
}

async function main() {
  fs.mkdirSync(SALIDA, { recursive: true });
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const browser = await chromium.launch();
  try {
    for (const t of TAMANOS.filter((x) => !SOLO || x.id === SOLO)) {
      console.log(`${t.id} (${t.w} × ${t.h})`);
      const ctx = await browser.newContext({ viewport: { width: t.w, height: t.h }, isMobile: t.tactil, hasTouch: t.tactil, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => fallas.push(`${t.id}: error de página ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && fallas.push(`${t.id}: consola ${m.text()}`));
      await page.goto(BASE);
      await page.waitForFunction(() => window.__blocky, null, { timeout: 120000 });
      await esperar(400);
      await montar(page);
      const recorrer = async (ids) => {
        for (const id of ids) {
          await page.evaluate((x) => window.__ens.estado(x), id);
          await esperar(250);
          // La app monta sus propios componentes (la franja de elegir punto, por ejemplo) además de los de la prueba: cuenta el que se ve, no el primero del DOM.
          const ok = (await page.locator(`${SELECTOR[id]} >> visible=true`).count().catch(() => 0)) > 0;
          comprobar(t, ok, `${id}: ${SELECTOR[id]} a la vista`);
          if (id !== 'EB5') {
            const m = await medir(page);
            comprobar(t, m.chicos.length === 0, `${id}: botones de ${m.min} px o más${m.chicos.length ? ` — ${m.chicos.join(', ')}` : ''}`);
            comprobar(t, m.fuera.length === 0, `${id}: nada se sale de la pantalla${m.fuera.length ? ` — ${m.fuera.join(', ')}` : ''}`);
          }
          await page.screenshot({ path: path.join(SALIDA, `${id}-${t.id}.png`) });
        }
      };
      await page.evaluate(() => window.__ens.vaciar());
      await recorrer(SIN_DATOS);
      await page.evaluate(() => window.__ens.poblar());
      await recorrer(CON_DATOS);
      await recorrer(SOLO_HOJAS);
      // Teclado: Tab llega a las pestañas de la paleta y las flechas cambian de pestaña.
      await page.evaluate(() => window.__ens.cerrar());
      await page.focus('#bl-pestana-piezas');
      await page.keyboard.press('ArrowRight');
      await esperar(150);
      const conTeclado = await page.evaluate(() => document.activeElement?.id === 'bl-pestana-ensambles' && document.querySelector('.bl-paleta')?.dataset.pestanaPaleta === 'ensambles');
      comprobar(t, conTeclado, 'teclado: la flecha lleva a «Ensambles» y la elige');
      await ctx.close();
    }
  } finally {
    await browser.close();
    await servidor.close();
  }
  console.log(fallas.length ? `\n${fallas.length} falla(s):\n- ${fallas.join('\n- ')}` : '\nTodo en orden.');
  process.exit(fallas.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
