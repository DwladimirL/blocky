// Pantallas de BL-T2-VUELO de punta a punta en Chromium (Playwright): el taller con vista previa (cifra «—» con su motivo,
// «＝» cuando se ve igual, sin tapar la pieza candidata en el teléfono), el manejo del carro (HUD con nombres cortos en el teléfono,
// joystick, freno presionado, «Blocky» legible) y el HUD de vuelo con datos de ejemplo (el carro no tiene propulsor).
// En 1280 × 800 (ratón y teclado) y 390 × 844 (toque), en modo claro y oscuro. Capturas en tests/capturas/vuelo/.
// Uso: node tests/e2e/vuelo.cjs   (no hace falta construir: levanta Vite en modo desarrollo)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas', 'vuelo');
const PUERTO = 4182;
const URL_JUEGO = `http://127.0.0.1:${PUERTO}/`;
const resultados = { corridas: {}, errores: [] };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function afirmar(cond, msg) {
  if (!cond) throw new Error('FALLA: ' + msg);
  console.log('  ✓ ' + msg);
}

async function servir() {
  const { createServer } = await import('vite');
  const servidor = await createServer({ root: RAIZ, logLevel: 'error', server: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  await servidor.listen();
  const serial = await servidor.ssrLoadModule('/src/vehiculo/serializacion.ts');
  const ayudas = await servidor.ssrLoadModule('/tests/unit/carro/ayudas.ts');
  const carro = ayudas.carroDeFilas(5);
  return { servidor, carroJson: JSON.stringify(serial.serializarGrafo({ ...carro, nombre: 'Carro de prueba' })), piezas: carro.piezas.length };
}

function crearKit(page, nombre, tactil) {
  let n = 0;
  return {
    async captura(paso) {
      n++;
      const archivo = `${nombre}-${String(n).padStart(2, '0')}-${paso}.jpg`;
      await esperar(300);
      await page.screenshot({ path: path.join(CAPTURAS, archivo), type: 'jpeg', quality: 80 });
      console.log('  📷 ' + archivo);
    },
    estado: () => page.evaluate(() => window.__blocky.estado()),
    enPantalla: (uid, punto) => page.evaluate(([u, p]) => window.__blocky.enPantalla(u, p), [uid, punto]),
    suelo: (x, z) => page.evaluate(([a, b]) => window.__blocky.escena.aPantalla([a, 0, b]), [x, z]),
    async tocar(sel) {
      if (tactil) await page.tap(sel);
      else await page.click(sel);
      await esperar(150);
    },
    async apuntar(p) {
      if (tactil) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.move(p.x, p.y, { steps: 3 });
      await esperar(250);
    },
  };
}

const rect = (page, sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, l: r.left, r: r.right, t: r.top, b: r.bottom };
  }, sel);

/** Cada cifra al colocar: lo que se lee en antes y después, su flecha y su color. F16: las cifras de antes y después salen en el panel de stats mientras la pieza está en la mano; sin nota, la cifra no cambió. */
const filasVista = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-prueba="panel-stats"] .bl-cifra[data-nombre]')].map((f) => {
      const nota = f.querySelector('.bl-cifra__antes');
      const despues = f.querySelector('.bl-cifra__valor').textContent.replace(/\s+/g, ' ').trim();
      const texto = nota ? nota.textContent.trim() : '';
      return {
        clave: f.dataset.nombre,
        antes: nota ? texto.replace(/^[▲▼] · /, '').replace(/^antes /, '').replace(/ \S+$/, '') : f.querySelector('.bl-cifra__numero').textContent.trim(),
        despues,
        flecha: /^[▲▼]/.test(texto) ? texto[0] : nota ? '' : '＝',
        color: nota?.classList.contains('bl-cifra__antes--mejor') ? 'verde' : nota?.classList.contains('bl-cifra__antes--peor') ? 'rojo' : '',
        oculta: getComputedStyle(f).display === 'none',
      };
    }),
  );

const visibilidadBandeja = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.bl-paleta')).visibility);

async function correr(browser, nombre, opciones, tactil, datos) {
  console.log(`\n== ${nombre} ==`);
  const res = (resultados.corridas[nombre] = {});
  const ctx = await browser.newContext(opciones);
  const page = await ctx.newPage();
  await require('./en-piezas.cjs')(page); // F20: la paleta a la vista
  // Sin red: las tipografías de Google se contestan vacías para que no cuenten como error del juego.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  page.on('pageerror', (e) => resultados.errores.push(`${nombre}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') resultados.errores.push(`${nombre} consola: ${m.text()}`);
  });
  await page.goto(URL_JUEGO);
  await page.waitForFunction(() => window.__blocky, null, { timeout: 90000 });
  const kit = crearKit(page, nombre, tactil);
  const H = opciones.viewport.height;
  const W = opciones.viewport.width;

  // — «Blocky» se lee: placa del HUD con su tinta, en los dos temas (el contraste en números está en tests/unit/vuelo/marca-contraste.test.ts).
  const marca = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.bl-marca'));
    return { color: s.color, fondo: s.backgroundColor };
  });
  afirmar(marca.color === 'rgb(244, 246, 247)' && marca.fondo.startsWith('rgba(14, 18, 22'), `«Blocky» con la tinta y la placa del HUD (${marca.color} sobre ${marca.fondo})`);

  // 1 · Primer bloque en el taller vacío: Potencia, Balance y Velocidad máxima salen «—» y dicen por qué.
  await kit.tocar('[data-prueba="pieza-bloque"]');
  await kit.apuntar(await kit.suelo(-0.25, 0.25));
  await page.waitForSelector('[data-prueba="mano"]:not([hidden])'); // F16: la barra de la mano reemplaza la vista previa de colocar
  const motivos = await page.evaluate(() => [...document.querySelectorAll('[data-prueba="panel-stats"] .bl-cifra__motivo')].map((r) => ({ de: r.closest('.bl-cifra').dataset.nombre, texto: r.textContent.trim() })).filter((r) => r.texto));
  res.motivosPrimerBloque = motivos;
  afirmar(motivos.length >= 3 && motivos.every((m) => m.texto.length > 3), `la vista previa del primer bloque escribe el motivo de cada «—»: ${motivos.map((m) => `${m.de}: ${m.texto}`).join(' | ')}`);
  afirmar(motivos.some((m) => m.texto.includes('no hay motor')), 'uno de los motivos es «no hay motor», como en el panel de stats');
  await kit.captura('vista-previa-sin-valor');
  await kit.tocar('[data-prueba="mano-soltar"]'); // F16: el teléfono esconde la bandeja con la pieza en la mano

  // 2 · Con el carro cargado: batería sobre una unión libre. En el teléfono la vista previa va abajo y no tapa la candidata.
  await (tactil ? page.tap('[data-prueba="planos"]') : page.click('[data-prueba="planos"]'));
  await page.setInputFiles('.bl-planos__importar input', { name: 'carro-prueba.json', mimeType: 'application/json', buffer: Buffer.from(datos.carroJson) });
  await page.waitForFunction((n) => window.__blocky.estado().grafo.piezas.length === n, datos.piezas, { timeout: 10000 });
  await esperar(500);
  await kit.tocar('[data-prueba="pieza-bateria"]');
  const objetivo = await kit.enPantalla('b0i', 'y+');
  await kit.apuntar(objetivo);
  await page.waitForFunction(() => window.__blocky.estado().candidata, null, { timeout: 5000 });
  const cand = (await kit.estado()).candidata;
  afirmar(cand && cand.valida, 'hay candidata de batería sobre el carro');
  await esperar(400);
  const filas = await filasVista(page);
  res.filasVistaBateria = filas.map((f) => `${f.clave}: ${f.antes} ${f.flecha} ${f.despues} ${f.color}`);
  const mentirosas = filas.filter((f) => f.antes === f.despues.replace(/ \S+$/, '') && (f.flecha !== '＝' || f.color !== ''));
  afirmar(mentirosas.length === 0, `ninguna fila muestra el mismo número con flecha o color (${filas.length} filas; ${filas.filter((f) => f.flecha === '＝').length} con «＝»)`);
  // F16: lo que sale abajo al colocar es la barra de la mano.
  const vista = await rect(page, tactil ? '[data-prueba="mano"]' : '.bl-mano-fila');
  if (tactil) {
    const pos = await page.evaluate((p) => window.__blocky.escena.aPantalla(p), cand.pieza.posicion);
    const paleta = await rect(page, '.bl-paleta');
    res.telefono = { vista, paleta, candidata: pos };
    afirmar(vista.t > H * 0.4, `la vista previa va abajo (arriba de ella: ${Math.round(vista.t)} px de ${H})`);
    // F16 (Encajar.md, tamaños): en el teléfono la barra toma el sitio de la bandeja, que se esconde mientras hay una pieza en la mano.
    const bandeja = await visibilidadBandeja(page);
    afirmar(bandeja === 'hidden', `con la pieza en la mano la bandeja se esconde («${bandeja}»)`);
    afirmar(vista.b <= H, `la barra cabe en la pantalla (termina en ${Math.round(vista.b)} de ${H})`);
    const dentro = pos.x >= vista.l && pos.x <= vista.r && pos.y >= vista.t && pos.y <= vista.b;
    afirmar(!dentro && pos.y < vista.t, `la pieza candidata (${Math.round(pos.x)}, ${Math.round(pos.y)}) queda a la vista, encima de la vista previa`);
  } else {
    // La barra entera (con su placa y la línea de teclas) no tapa ningún panel ni botón.
    const tapa = await page.evaluate(() => {
      const barra = document.querySelector('[data-prueba="mano"]');
      const m = barra.getBoundingClientRect();
      return [...document.querySelectorAll('#bl-app button, .bl-paleta, .bl-stats, .bl-barra')]
        .filter((e) => !barra.contains(e) && !e.closest('.bl-mano-capa') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top;
        })
        .map((e) => e.dataset.prueba || e.className);
    });
    afirmar(tapa.length === 0, `la barra de la mano no tapa ningún panel ni botón (${tapa.join(', ') || 'nada'})`);
    afirmar(vista.b < H && vista.l > W * 0.3, `en escritorio la vista previa sigue abajo a la derecha (${JSON.stringify(vista)})`);
  }
  await kit.captura('vista-previa-bateria');
  await kit.tocar('[data-prueba="mano-soltar"]');
  if (tactil) {
    const vuelta = await visibilidadBandeja(page);
    afirmar(vuelta === 'visible', `al soltar la pieza la bandeja vuelve («${vuelta}»)`);
  }

  // 3 · Manejo del carro: HUD, joystick/teclado y freno.
  await kit.tocar('[data-prueba="probar"]');
  await page.waitForFunction(() => window.__blocky.estado().modo === 'manejo', null, { timeout: 10000 });
  await esperar(1200);
  const hudCar = await page.evaluate(() => {
    const vis = (e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed';
    const cortas = [...document.querySelectorAll('.bl-hud .bl-cifra__nombre--corto')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent);
    const largas = [...document.querySelectorAll('.bl-hud .bl-cifra__nombre--largo')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent);
    const titulos = [...document.querySelectorAll('.bl-hud .bl-cifra')].map((e) => e.title);
    const boton = document.querySelector('[data-prueba="volver"]');
    const rb = boton.getBoundingClientRect();
    const rango = document.createRange();
    rango.selectNodeContents(boton);
    const rt = rango.getBoundingClientRect();
    const tocaCifras = [...document.querySelectorAll('.bl-hud .bl-cifra')].map((e) => ({ l: e.getBoundingClientRect().left, r: e.getBoundingClientRect().right, sw: e.scrollWidth, cw: e.clientWidth }));
    return { cortas, largas, titulos, margenBoton: { izq: rt.left - rb.left, der: rb.right - rt.right }, tocaCifras, vuelo: !document.querySelector('.bl-vuelo').hidden };
  });
  res.hudCarro = hudCar;
  afirmar(!hudCar.vuelo, 'el carro no tiene propulsor: no hay HUD de vuelo');
  afirmar(hudCar.margenBoton.izq >= 6 && hudCar.margenBoton.der >= 6, `«◀ Taller» no toca el borde de su botón (margen ${Math.round(hudCar.margenBoton.izq)} px a la izquierda y ${Math.round(hudCar.margenBoton.der)} px a la derecha)`);
  if (tactil) {
    afirmar(hudCar.cortas.includes('Frenado') && hudCar.cortas.includes('Giro') && hudCar.largas.length === 0, `en el teléfono el HUD usa nombres cortos: ${hudCar.cortas.join(', ')}`);
    afirmar(hudCar.titulos.some((t) => t.startsWith('Distancia de frenado desde 60 km/h')) && hudCar.titulos.some((t) => t.startsWith('Radio de giro con el volante')), 'el nombre largo queda en el title de cada cifra');
  } else {
    afirmar(hudCar.largas.length >= 2 && hudCar.cortas.length === 0, 'en escritorio el HUD sigue con los nombres largos');
  }
  const hud = await rect(page, '.bl-hud');
  res.hudRect = hud;
  afirmar(hud.l >= 0 && hud.r <= W, `el HUD cabe en el ancho (${Math.round(hud.l)}–${Math.round(hud.r)} de ${W})`);
  await kit.captura('manejo-hud');

  if (!tactil) {
    await page.keyboard.down('KeyW');
    await esperar(2500);
    await page.keyboard.up('KeyW');
    const e = await kit.estado();
    afirmar(e.telemetria.velocidadKmh > 3, `con W el carro acelera (${e.telemetria.velocidadKmh.toFixed(1)} km/h)`);
  } else {
    const j = await rect(page, '[data-prueba="joystick"]');
    const c = { x: j.x + j.w / 2, y: j.y + j.h / 2 };
    const radio = j.w / 2;
    const cdp = await page.context().newCDPSession(page);
    // Dedo en la esquina del recuadro de la base: arriba y a la derecha a tope.
    // (El dedo baja en el centro de la base y se arrastra a la esquina: la captura de puntero lo sigue fuera de la base.)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 7 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x + radio, y: c.y - radio, id: 7 }] });
    await esperar(300);
    const perilla = await page.evaluate(() => document.querySelector('.bl-joystick__perilla').style.transform);
    afirmar(/translate\(66px, -66px\)/.test(perilla), `la perilla llega a la esquina del recuadro (${perilla})`);
    await esperar(2200);
    const e = await kit.estado();
    afirmar(e.telemetria.velocidadKmh > 3, `con el joystick arriba y a un lado a tope el carro acelera (${e.telemetria.velocidadKmh.toFixed(1)} km/h)`);
    await kit.captura('joystick-esquina');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await esperar(200);
    // Freno presionado: relleno de acento mientras se mantiene, y vuelve al soltar.
    const f = await rect(page, '[data-prueba="freno"]');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: f.x + f.w / 2, y: f.y + f.h / 2, id: 9 }] });
    await esperar(300);
    const apretado = await page.evaluate(() => {
      const b = document.querySelector('[data-prueba="freno"]');
      return { clase: b.classList.contains('bl-boton--presionado'), aria: b.getAttribute('aria-pressed'), fondo: getComputedStyle(b).backgroundColor };
    });
    afirmar(apretado.clase && apretado.aria === 'true' && apretado.fondo === 'rgb(242, 183, 5)', `el freno se ve presionado mientras se mantiene (${apretado.fondo})`);
    await kit.captura('freno-presionado');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await esperar(250);
    const suelto = await page.evaluate(() => {
      const b = document.querySelector('[data-prueba="freno"]');
      return { clase: b.classList.contains('bl-boton--presionado'), aria: b.getAttribute('aria-pressed') };
    });
    afirmar(!suelto.clase && suelto.aria === 'false', 'al soltarlo, el freno vuelve a su aspecto normal');
    await cdp.detach();
  }

  // 4 · HUD de un cohete con datos de ejemplo (el carro no tiene propulsor; la conexión con la prueba es de main.ts, ver la entrega).
  // Se arma en una copia del HUD para que el refresco del carro (cada 100 ms) no la pise: las seis cifras de `SesionPrueba.cifrasHUD`
  // de un cohete (Altitud, Velocidad, Energía, Tiempo de empuje, Altitud máxima estimada, Fluidez) más la franja de vuelo.
  await page.evaluate(async () => {
    const cif = await import('/src/ui/cifras.ts');
    const vue = await import('/src/ui/hud-vuelo.ts');
    const c = (nombre, valor, unidad, decimales, queLaMueve, estimada = false) => ({ nombre, valor, unidad, decimales, queLaMueve, estimada });
    const manejo = [
      c('Altitud', 1234, 'm', 0, 'Sube mientras el empuje venza al peso; baja al quedarse sin energía.'),
      c('Velocidad', 312, 'km/h', 0, 'Sube con el empuje; baja con la masa, el arrastre del aire y la gravedad.'),
      c('Energía', 380, 'Wh', 1, 'Baja mientras el propulsor empuja; sube con más capacidad de batería.'),
      c('Tiempo de empuje', 41, 's', 0, 'Sube con más batería (Wh); baja con propulsores que gastan más energía (W).', true),
      c('Altitud máxima estimada', 18731, 'm', 0, 'Sube con más empuje, más energía y un cono en la punta; baja con más masa, más arrastre y más gravedad.', true),
      c('Fluidez', 58, 'FPS', 0, 'Baja con más piezas y efectos; sube en un equipo más rápido.'),
    ];
    const hoja = { empujePeso: { clave: 'empujePeso', nombre: 'Empuje / peso', valor: 1.8, unidad: '×', estimada: true, queLaMueve: 'Sube con más empuje; baja con más masa. Más de 1 despega en vertical.', mejorSi: 'sube', decimales: 2 } };
    const d = vue.datosVuelo({ telemetria: { altitudM: 1234 }, velocidadVerticalMs: 48.3, balance: { cargaTotalWh: 380, capacidadTotalWh: 500 }, hoja });
    const hud = document.querySelector('.bl-hud');
    const clon = hud.cloneNode(true);
    clon.dataset.prueba = 'hud-cohete';
    hud.style.visibility = 'hidden';
    hud.after(clon);
    const cont = clon.querySelector('.bl-vuelo');
    cont.hidden = false;
    cont.innerHTML = vue.htmlHudVuelo(d);
    clon.querySelector('.bl-hud__cifras').innerHTML = vue.sinRepetirVuelo(manejo, true).map((x) => cif.htmlCifra(x, { conDetalle: false, clase: 'bl-hud__cifra', nombreCorto: true })).join('');
  });
  await esperar(300);
  const vuelo = await page.evaluate(() => {
    const hud = document.querySelector('[data-prueba="hud-cohete"]');
    const cont = hud.querySelector('.bl-vuelo');
    const rh = hud.getBoundingClientRect();
    const fuera = [...hud.querySelectorAll('.bl-cifra, .bl-boton')].filter((e) => e.checkVisibility()).filter((e) => {
      const r = e.getBoundingClientRect();
      return r.left < rh.left - 1 || r.right > rh.right + 1 || r.left < 0 || r.right > window.innerWidth;
    }).map((e) => e.textContent.trim().slice(0, 20));
    const cortadas = [...hud.querySelectorAll('.bl-cifra')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 20));
    return {
      texto: cont.innerText.replace(/\s+/g, ' ').trim(),
      manejo: hud.querySelector('.bl-hud__cifras').innerText.replace(/\s+/g, ' ').trim(),
      rect: { l: rh.left, r: rh.right, t: rh.top, b: rh.bottom },
      barra: hud.querySelector('.bl-vuelo__relleno').style.width,
      titulos: [...cont.querySelectorAll('[title]')].map((e) => e.title),
      fuera,
      cortadas,
    };
  });
  res.hudVuelo = vuelo;
  afirmar(/1\.234/.test(vuelo.texto) && /\bm\b/.test(vuelo.texto), `altitud en m: «${vuelo.texto}»`);
  afirmar(/48,3/.test(vuelo.texto) && /m\/s/.test(vuelo.texto), 'velocidad vertical en m/s');
  afirmar(/1,80/.test(vuelo.texto) && /×/.test(vuelo.texto), 'empuje/peso en ×');
  afirmar(/380/.test(vuelo.texto) && /Wh/.test(vuelo.texto) && /76/.test(vuelo.texto) && vuelo.barra === '76%', 'energía restante en Wh y en %, con la barra al 76 %');
  afirmar(vuelo.titulos.length >= 4 && vuelo.titulos.every((t) => t.length > 20), 'cada cifra dice qué la sube o la baja (title)');
  afirmar(!/Altitud 1\.234|Energía 380/.test(vuelo.manejo), `el HUD de manejo no repite Altitud ni Energía: «${vuelo.manejo}»`);
  afirmar(vuelo.fuera.length === 0 && vuelo.cortadas.length === 0, `ninguna cifra queda cortada ni fuera del HUD (${vuelo.rect.l.toFixed(0)}–${vuelo.rect.r.toFixed(0)} de ${W} px)`);
  afirmar(vuelo.rect.b < H * 0.45, `el HUD de vuelo cabe arriba (termina en ${Math.round(vuelo.rect.b)} de ${H} px)`);
  await kit.captura('hud-vuelo');

  // 5 · Segundo joystick con un cohete (cabeceo y guiñada): solo con toque; el primero sigue siendo el del empuje.
  if (tactil) {
    await page.evaluate(async () => {
      const ct = await import('/src/entrada/controles-tactiles.ts');
      const en = await import('/src/entrada/entrada.ts');
      const estado = new en.EstadoEntrada();
      estado.cambiarPerfil({ modo: 'manejo', vehiculo: 'cohete' });
      document.querySelector('.bl-tactil').style.display = 'none';
      const controles = ct.crearControlesTactiles(document.getElementById('bl-app'), estado);
      controles.mostrar(true);
      window.__cohete = { estado, controles };
    });
    const vis = await page.evaluate(() => !document.querySelector('[data-prueba="joystick-vuelo"]:not(.bl-tactil[style] *)').hidden);
    afirmar(vis, 'con el perfil «cohete» aparece el segundo joystick');
    const sel = '.bl-tactil--vuelo [data-prueba="joystick-vuelo"]';
    const jv = await rect(page, sel);
    const jm = await rect(page, '.bl-tactil--vuelo [data-prueba="joystick"]');
    const fr = await rect(page, '.bl-tactil--vuelo [data-prueba="freno"]');
    afirmar(jv.l > jm.r && fr.b <= jv.t && fr.r <= W, `joystick de empuje a la izquierda, de inclinar a la derecha y el freno encima de él (${Math.round(jm.r)} < ${Math.round(jv.l)}; freno termina en ${Math.round(fr.b)}, joystick empieza en ${Math.round(jv.t)})`);
    const cdp = await page.context().newCDPSession(page);
    const c = { x: jv.x + jv.w / 2, y: jv.y + jv.h / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y, id: 3 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c.x + jv.w / 2, y: c.y - jv.h / 2, id: 3 }] });
    await esperar(300);
    const ejes = await page.evaluate(() => window.__cohete.estado.leer(1).ejes);
    afirmar(ejes.cabeceo === 1 && ejes.guinada === 1 && ejes.acelerar === 0, `arriba y a la derecha a tope: cabeceo ${ejes.cabeceo} y guiñada ${ejes.guinada}; el empuje no se mueve`);
    await kit.captura('joysticks-cohete');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await esperar(200);
    const suelto = await page.evaluate(() => window.__cohete.estado.leer(2).ejes);
    afirmar(suelto.cabeceo === 0 && suelto.guinada === 0, 'al soltar, cabeceo y guiñada vuelven a 0');
    await cdp.detach();
  }
  await ctx.close();
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  for (const f of fs.readdirSync(CAPTURAS)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(CAPTURAS, f));
  const datos = await servir();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let ok = true;
  const escritorio = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
  const telefono = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  try {
    for (const [tema, esquema] of [['claro', 'light'], ['oscuro', 'dark']]) {
      await correr(browser, `laptop-${tema}`, { ...escritorio, colorScheme: esquema }, false, datos);
      await correr(browser, `telefono-${tema}`, { ...telefono, colorScheme: esquema }, true, datos);
    }
  } catch (e) {
    ok = false;
    console.error(e);
  } finally {
    await browser.close();
    await datos.servidor.close();
  }
  console.log('\nErrores de consola:', resultados.errores.length ? resultados.errores : 'ninguno');
  fs.writeFileSync(path.join(CAPTURAS, 'resultados.json'), JSON.stringify(resultados, null, 2));
  if (!ok || resultados.errores.length) process.exit(1);
})();
