// Prueba de punta a punta del taller de motores (F21) en Chromium (Playwright), sobre dist/ servido con `vite preview`:
//   1) abre sin errores ni desborde en laptop, iPad acostado, iPad parado y teléfono;
//   2) enciende y suena de verdad por el hilo de audio (se mide la señal que sale), y con el dedo en «Gas» sube de vueltas; al soltar, baja;
//   3) perder el foco con la tecla puesta suelta el gas; 4) la salida a fondo llega a 100 km/h; 5) un motor abusado se rompe y se repara;
//   6) lo guardado sigue tras recargar; 7) sin AudioWorklet suena por el respaldo; 8) sin red abre motores.html y no el taller de vehículos;
//   9) «Manejar» arma la pista, el motor mueve el carro y suena, con teclas y con el dedo, se ve desde atrás y se repite, y al salir todo vuelve a su sitio.
// Uso: npx vite build && node tests/e2e/motores.cjs   (o `npm run motores`)
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const PUERTO = 4297;
const URL = `http://127.0.0.1:${PUERTO}/motores.html`;
const CAPTURAS = path.join(RAIZ, 'tests', 'capturas');
const fallas = [];
const errores = [];
function afirmar(cond, msg) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
  if (!cond) fallas.push(msg);
}

/** Pincha lo que va a los parlantes para medirlo, sin tocar la app. */
function pinchar() {
  const conectar = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destino, ...mas) {
    if (destino instanceof AudioDestinationNode) {
      const a = this.context.createAnalyser();
      a.fftSize = 8192;
      conectar.call(this, a);
      window.__pico = () => {
        const x = new Float32Array(a.fftSize);
        a.getFloatTimeDomainData(x);
        return x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      };
    }
    return conectar.call(this, destino, ...mas);
  };
  const Nodo = window.AudioWorkletNode;
  if (Nodo)
    window.AudioWorkletNode = class extends Nodo {
      constructor(...a) {
        super(...a);
        window.__hilo = true;
      }
    };
}
const rpm = async (p) => Number((await p.textContent('#tm-rpm')).replace(/\D/g, ''));
/** Espera a que baje de 1500 vueltas. Sin tarjeta gráfica el dibujo va lento y el motor también: por eso se espera al resultado y no un tiempo fijo. */
const seCalma = (p) => p.waitForFunction(() => Number(document.querySelector('#tm-rpm').textContent.replace(/\D/g, '')) < 1500, null, { timeout: 15000 }).then(() => true, () => false);
/** Espera a que las vueltas se queden quietas (tres lecturas iguales) y las devuelve. */
async function asienta(p) {
  let antes = -1;
  for (let i = 0, iguales = 0; i < 40 && iguales < 2; i++) {
    await p.waitForTimeout(400);
    const v = await rpm(p);
    iguales = v === antes ? iguales + 1 : 0;
    antes = v;
  }
  return antes;
}
const pico = (p) => p.evaluate(() => (window.__pico ? window.__pico() : 0));

async function nueva(navegador, viewport, mas = {}) {
  const ctx = await navegador.newContext({ viewport, hasTouch: true, ...mas });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errores.push(e.message));
  await p.addInitScript(pinchar);
  return { ctx, p };
}

(async () => {
  fs.mkdirSync(CAPTURAS, { recursive: true });
  const { preview } = await import('vite');
  const servidor = await preview({ root: RAIZ, logLevel: 'error', preview: { port: PUERTO, strictPort: true, host: '127.0.0.1' } });
  const navegador = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  try {
    for (const [nombre, width, height] of [['laptop', 1280, 800], ['ipad', 1366, 1024], ['ipad-parado', 1024, 1366], ['telefono', 390, 844]]) {
      const { ctx, p } = await nueva(navegador, { width, height }, { serviceWorkers: 'block' });
      await p.goto(URL);
      await p.waitForSelector('.tm-vista canvas');
      const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      afirmar(sobra <= 0, `${nombre} (${width} × ${height}): abre sin desborde a lo ancho (${sobra} px)`);
      const chicos = await p.$$eval('button', (l) => l.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim()));
      afirmar(chicos.length === 0, `${nombre}: los botones miden al menos 44 px de alto${chicos.length ? `; no: ${chicos.join(', ')}` : ''}`);
      await p.screenshot({ path: path.join(CAPTURAS, `motores-${nombre}.png`) });
      await ctx.close();
    }

    const { ctx, p } = await nueva(navegador, { width: 1366, height: 1024 });
    await p.goto(URL);
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await p.keyboard.press('KeyR');
    await p.waitForTimeout(3500);
    const ralenti = await rpm(p);
    afirmar(ralenti > 500 && ralenti < 1100, `enciende y queda en ralentí (${ralenti} rpm)`);
    afirmar(await p.evaluate(() => window.__hilo === true), 'suena por el hilo de audio');
    const quieto = await pico(p);
    afirmar(quieto > 0.01, `sale sonido en ralentí (pico ${quieto.toFixed(3)})`);

    const gas = await p.locator('.tm-pedales [data-eje=gas]').boundingBox();
    await p.mouse.move(gas.x + gas.width / 2, gas.y + 20);
    await p.mouse.down();
    await p.waitForTimeout(1200);
    const arriba = await rpm(p);
    const fuerte = await pico(p);
    await p.mouse.up();
    const calma = await seCalma(p);
    afirmar(arriba > 4000, `con «Gas» puesto sube de vueltas (${arriba} rpm)`);
    afirmar(fuerte > quieto && fuerte < 1, `y suena más fuerte sin saturar (pico ${fuerte.toFixed(3)})`);
    afirmar(calma, 'al soltarlo, baja');

    await p.keyboard.down('ArrowUp');
    await p.waitForTimeout(700);
    await p.evaluate(() => window.dispatchEvent(new Event('blur')));
    afirmar(await seCalma(p), 'perder el foco con la tecla puesta suelta el gas');
    await p.keyboard.up('ArrowUp');

    await p.keyboard.press('KeyT');
    await p.waitForTimeout(6500);
    const prueba = await p.textContent('#tm-prueba');
    afirmar(/\d,\d s/.test(prueba) && !(await p.isVisible('#tm-roto')), `salida a fondo: «${prueba}»`);

    await p.click('[data-ficha=bloque]');
    await p.fill('#c-rpmCorte', '12000');
    await p.keyboard.press('KeyT'); // la prueba anterior sigue hasta 200 km/h: esta la para y la otra empieza de nuevo
    await p.keyboard.press('KeyT');
    await p.waitForSelector('#tm-roto', { state: 'visible', timeout: 15000 });
    afirmar(true, 'con el corte a 12 000 rpm y piezas de serie, se rompe');
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-roto.png') });
    await p.keyboard.press('KeyR');
    await p.waitForTimeout(300);
    afirmar(!(await p.isVisible('#tm-roto')), '«Reparar» lo deja como nuevo');

    // Comparar A y B a las mismas vueltas, y un reto
    await p.click('[data-ficha=motores]');
    await p.click('[data-fabrica="0"]');
    await p.keyboard.press('KeyR');
    await p.waitForTimeout(2500);
    await p.click('[data-ficha=escape]');
    await p.fill('#c-silenciador', '0');
    await p.keyboard.press('KeyF');
    const b = await asienta(p);
    await p.keyboard.press('KeyC');
    const a = await asienta(p);
    afirmar(a === b && a > 3000 && (await p.inputValue('#c-silenciador')) === '25', `A/B: el de antes suena a las mismas vueltas (${a} y ${b} rpm)`);
    await p.keyboard.press('KeyC');
    afirmar((await p.inputValue('#c-silenciador')) === '0', 'y de vuelta, con tus cambios');
    await p.keyboard.press('KeyF');
    await p.click('[data-ficha=retos]');
    await p.click('[data-reto=grito]');
    await p.click('[data-ficha=bloque]');
    await p.click('#c-ciguenal-normal');
    await p.keyboard.down('ArrowUp');
    await p.waitForFunction(() => document.querySelector('#tm-dicho').textContent.includes('Reto logrado'), null, { timeout: 15000 });
    await p.keyboard.up('ArrowUp');
    await p.click('[data-ficha=retos]');
    await p.click('[data-reto=cascabel]');
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-retos.png') });
    afirmar((await p.textContent('[data-reto=grito]')).includes('✓'), 'un reto se logra y queda marcado');

    // Modificar de un toque, óxido nitroso y las piezas más locas
    await p.click('[data-ficha=modificar]');
    const antesMod = await p.textContent('#tm-cifras');
    await p.click('[data-mod=pistones]');
    afirmar((await p.textContent('#tm-cifras')) !== antesMod, 'una modificación de un toque cambia las cifras');
    await p.click('[data-a=deshacer]');
    afirmar((await p.textContent('#tm-cifras')) === antesMod, '«Deshacer» la quita');
    await p.click('[data-mod=nitroso]');
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-modificar.png') });
    afirmar(await p.isVisible('#tm-nitro'), 'con óxido nitroso sale su botón');
    for (const [nombre, archivo] of [['V24', 'v24'], ['El cañón', 'canon'], ['Doble estrella', 'doble-estrella'], ['Cuatro rotores', 'rotativo'], ['Tres de dos tiempos', 'dos-tiempos'], ['W16 de cuatro turbos', 'w16'], ['Cuatro de dos levas', 'leva-doble'], ['Cuatro de doble soplado', 'doble-soplo'], ['V8 de arrancones', 'dragster']]) {
      await p.click('[data-ficha=motores]');
      await p.locator('[data-fabrica]', { hasText: nombre }).first().click();
      if ((await p.textContent('[data-a=encender]')) === 'Encender') await p.keyboard.press('KeyR');
      await p.keyboard.down('ArrowUp');
      await p.waitForTimeout(3500);
      afirmar((await rpm(p)) > 1000, `${nombre}: enciende y sube de vueltas`);
      await p.screenshot({ path: path.join(CAPTURAS, `motores-${archivo}.png`) });
      await p.keyboard.up('ArrowUp');
    }

    // La ficha habla del motor que hay: un rotativo no tiene pistones ni válvulas
    await p.click('[data-ficha=bloque]');
    await p.click('#c-disposicion-rotativo');
    const ficha = await p.textContent('#tm-ficha');
    afirmar(/Tamaño del rotor/.test(ficha) && !/Válvulas por cilindro|Diámetro del pistón/.test(ficha), 'al pasarlo a rotativo, la ficha habla de rotores y quita válvulas y pistones');
    await p.click('[data-ficha=levas]');
    afirmar(/Apertura de los puertos/.test(await p.textContent('#tm-ficha')) && (await p.locator('#c-levaDoble').count()) === 0, 'y en «Levas» quedan los puertos');
    await p.click('[data-a=deshacer]').catch(() => {});

    // Aire: el tipo de compresor y el anti-lag salen cuando tocan
    await p.click('[data-ficha=motores]');
    await p.click('[data-fabrica="0"]');
    await p.click('[data-ficha=aire]');
    const hay = (id) => p.locator(id).count();
    const atmosferico = (await hay('#c-compresorTipo-lobulos')) + (await hay('#c-antilag'));
    await p.click('#c-aspiracion-compresor');
    const soloCompresor = [await hay('#c-compresorTipo-lobulos'), await hay('#c-antilag')];
    await p.click('#c-aspiracion-doble');
    afirmar(atmosferico === 0 && soloCompresor.join() === '1,0' && (await hay('#c-antilag')) === 1, 'el tipo de compresor y el anti-lag solo salen en los motores que los llevan');
    // Salida lanzada: espera frenado con presión, y luego suelta
    await p.click('[data-ficha=motores]');
    await p.locator('[data-fabrica]', { hasText: 'Cuatro de doble soplado' }).first().click();
    if ((await p.textContent('[data-a=encender]')) === 'Encender') await p.keyboard.press('KeyR');
    await p.waitForTimeout(1500);
    await p.keyboard.press('KeyT');
    const visto = { espera: 0, bar: 0, kmhEspera: 0, kmh: 0 };
    for (let i = 0; i < 160 && visto.kmh < 40; i++) {
      await p.waitForTimeout(50);
      const [dice, bar, kmh] = await p.evaluate(() => ['tm-prueba', 'tm-bar', 'tm-kmh'].map((x) => document.getElementById(x).textContent));
      const n = Number(kmh.replace(/\D/g, ''));
      if (/^Espera a/.test(dice)) {
        visto.espera++;
        visto.bar = Math.max(visto.bar, Number(bar.replace(',', '.')));
        visto.kmhEspera = Math.max(visto.kmhEspera, n);
      } else if (visto.espera) visto.kmh = n;
    }
    afirmar(visto.espera > 0 && visto.bar > 1 && visto.kmhEspera === 0 && visto.kmh >= 40, `la salida lanzada espera quieta con ${visto.bar} bar y luego sale (${visto.kmh} km/h)`);
    await p.keyboard.press('KeyT');

    // Orden de encendido: con el dedo, con el teclado y con un nombre; y los cilindros que duermen
    await p.click('[data-ficha=motores]');
    await p.click('[data-fabrica="0"]');
    await p.click('[data-ficha=encendido]');
    const orden = () => p.locator('[data-lugar]').allTextContents().then((l) => l.join('-'));
    const deFabrica = await orden();
    await p.click('[data-lugar="0"]');
    await p.click('[data-lugar="1"]');
    const conRaton = await orden();
    await p.focus('[data-lugar="0"]');
    await p.keyboard.press('Enter');
    const marcado = await p.getAttribute('[data-lugar="0"]', 'aria-pressed');
    await p.focus('[data-lugar="1"]');
    await p.keyboard.press('Enter');
    afirmar(conRaton !== deFabrica && marcado === 'true' && (await orden()) === deFabrica, `dos cilindros cambian de lugar al tocarlos (${deFabrica} → ${conRaton}) y vuelven con el teclado`);
    await p.click('#orden-lados');
    afirmar(/Hasta 4 golpes seguidos/.test(await p.textContent('#tm-ficha')) && !/^0,0/.test(await p.textContent('#tm-cifras div:nth-child(5) b')), 'por lados: cuatro golpes seguidos, y el motor ya no va equilibrado');
    await p.click('[data-dormir="3"]');
    await p.click('[data-dormir="6"]');
    afirmar(/6 de 8/.test(await p.textContent('#tm-ficha')) && /no queman/.test(await p.textContent('#tm-avisos')), 'dos cilindros desconectados: lo dicen la ficha y el aviso');
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-encendido.png') });
    await p.click('[data-a=despertar]');
    await p.click('[data-ficha=motores]');
    await p.locator('[data-fabrica]', { hasText: 'V8 dormilón' }).first().click();
    if ((await p.textContent('[data-a=encender]')) === 'Encender') await p.keyboard.press('KeyR');
    await p.waitForTimeout(1500);
    await p.keyboard.down('ArrowUp');
    await p.waitForTimeout(500);
    const aFondo = await p.textContent('#tm-prueba');
    await p.keyboard.up('ArrowUp');
    let suave = '';
    for (let i = 0; i < 60 && !/queman/.test(suave); i++) {
      await p.waitForTimeout(50);
      suave = await p.textContent('#tm-prueba');
    }
    afirmar(!/queman/.test(aFondo) && /queman 4 de 8/.test(suave), `al soltar el gas la mitad descansa: «${suave}»`);

    // Modo llamas: el escape se calienta, y al soltar el gas salen llamas de color fuego por la punta
    await p.click('[data-ficha=motores]');
    await p.click('[data-fabrica="0"]');
    if ((await p.textContent('[data-a=encender]')) === 'Encender') await p.keyboard.press('KeyR');
    await p.waitForTimeout(1500);
    // Al rojo: con limitador se queda dentro; sin él, pasa. De paso se mide si se traba, y se lee al final.
    await p.click('[data-ficha=sonido]');
    await p.click('[data-a=medir]');
    await p.click('[data-ficha=motores]');
    const altas = async (n) => {
      const l = [];
      for (let i = 0; i < n; i++) {
        await p.waitForTimeout(60);
        l.push(await rpm(p));
      }
      return l;
    };
    await p.keyboard.down('ArrowUp');
    await p.waitForTimeout(1500);
    const rojo = await altas(12);
    afirmar(Math.min(...rojo) > 7200 * 0.93 && Math.max(...rojo) < 7200 * 1.03, `a fondo en punto muerto se queda en el rojo (${Math.min(...rojo)} a ${Math.max(...rojo)} rpm)`);
    await p.keyboard.press('KeyX');
    const pasado = Math.max(...(await altas(8)));
    await p.keyboard.up('ArrowUp');
    afirmar(pasado > 7200 * 1.08 && (await p.getAttribute('[data-a=limite]', 'aria-pressed')) === 'true', `sin limitador pasa del rojo (${pasado} rpm)`);
    await p.keyboard.press('KeyX');
    await p.waitForTimeout(500);
    if (await p.isVisible('#tm-roto')) await p.keyboard.press('KeyR'); // pasarse de vueltas sin limitador puede romperlo: es lo que se espera
    if ((await p.textContent('[data-a=encender]')) === 'Encender') await p.keyboard.press('KeyR');
    for (let i = 0; i < 40 && ((await rpm(p)) > 900 || (await rpm(p)) < 500); i++) await p.waitForTimeout(100); // en ralentí, «Fijar» pone las vueltas de crucero
    const grados = async () => Number(/Escape a ([\d\s\u00a0]+)/.exec(await p.textContent('#tm-lento'))?.[1].replace(/\D/g, '') ?? 0);
    const frio = await grados();
    await p.keyboard.press('KeyG');
    await p.keyboard.press('KeyF');
    // Se espera al calor y no al reloj: sin tarjeta gráfica el motor va a menos de la mitad de su tiempo.
    let caliente = frio;
    for (let i = 0; i < 60 && caliente <= frio + 300; i++) {
      await p.waitForTimeout(500);
      caliente = await grados();
    }
    afirmar(caliente > frio + 300, `con carga, el escape se calienta (${frio} → ${caliente} °C)`);
    await p.keyboard.press('KeyF');
    await p.keyboard.press('KeyL');
    await p.keyboard.down('ArrowUp');
    await p.waitForTimeout(2500);
    await p.keyboard.up('ArrowUp');
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-llamas.png') });
    await p.keyboard.press('KeyL');
    await p.click('[data-ficha=sonido]');
    await p.waitForSelector('#tm-medida', { state: 'visible', timeout: 25000 });
    const medida = await p.textContent('#tm-medida');
    afirmar(/cuadros por segundo en 2\d s/.test(medida) && /cortes? de la imagen|Ningún corte/.test(medida), `el medidor da su informe: «${medida.split('\n').slice(0, 2).join(' ')}»`);
    await p.locator('#tm-medida').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-medidor.png') });
    afirmar((await p.getAttribute('[data-a=llamas]', 'aria-pressed')) === 'true', 'el modo llamas queda puesto');

    // La transmisión: otra caja, romperla, repararla y guardarla sola
    await p.click('[data-ficha=motores]');
    await p.locator('[data-fabrica]', { hasText: 'V24' }).first().click();
    if ((await p.textContent('[data-a=encender]')) === 'Encender') await p.keyboard.press('KeyR');
    await p.click('[data-ficha=caja]');
    await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-caja.png') });
    await p.click('#c-acople-embrague');
    await p.fill('#c-embragueDiametroMm', '150');
    await p.fill('#c-embragueDiscos', '1');
    afirmar((await p.textContent('#tm-aguante')).includes('patina'), 'avisa de que un embrague chico patina con un V24');
    await p.keyboard.press('KeyT');
    // Son unos 9 s del motor, 100 cuadros: sin tarjeta gráfica el V24 va a 3 o 4 por segundo y tarda cerca de medio minuto.
    await p.waitForSelector('#tm-roto', { state: 'visible', timeout: 60000 });
    afirmar(/transmisión/.test(await p.textContent('#tm-que')), `y al salir a fondo truena: «${await p.textContent('#tm-causa')}»`);
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-caja-rota.png') });
    await p.keyboard.press('KeyR');
    await p.click('[data-a=medida]');
    afirmar(!(await p.textContent('#tm-aguante')).includes('patina'), '«A la medida del motor» la deja aguantando');
    await p.click('#c-acople-convertidor');
    await p.fill('#k-nombre', 'Mi caja de prueba');
    await p.click('[data-a=guardar-caja]');
    await p.click('[data-ficha=ruedas]');
    await p.waitForTimeout(600);
    await p.screenshot({ path: path.join(CAPTURAS, 'motores-ruedas.png') });
    await p.click('[data-ficha=motores]');
    await p.click('[data-fabrica="0"]');
    await p.click('[data-ficha=caja]');
    await p.click('.tm-cajas summary');
    await p.click('[data-caja-mia="0"]');
    afirmar((await p.inputValue('#k-nombre')) === 'Mi caja de prueba', 'una caja guardada se le pone a otro motor');
    await p.click('[data-ficha=motores]');

    await p.fill('#tm-nombre', 'Prueba guardada');
    await p.click('text=Guardar >> nth=0');
    await p.reload();
    await p.click('[data-ficha=motores]');
    afirmar((await p.getByText('Prueba guardada').count()) > 0, 'lo guardado sigue tras recargar');

    await ctx.setOffline(true);
    await p.reload();
    await p.waitForSelector('.tm-vista canvas');
    await p.keyboard.press('KeyR');
    await p.waitForTimeout(2500);
    afirmar((await rpm(p)) > 400 && (await pico(p)) > 0.005 && (await p.title()).startsWith('Taller de motores'), 'sin red: abre el taller de motores, enciende y suena');
    await ctx.close();

    // Copiar, pegar y llevar el motor al carro; y de vuelta con «Editar motor», que no toca «Mis motores»
    {
      const { ctx, p } = await nueva(navegador, { width: 1280, height: 800 }, { serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
      const RECADO = 'blocky.motores.recado';
      const recado = () => p.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), RECADO);
      const enBlocky = () => p.waitForURL('**/index.html', { waitUntil: 'commit' });
      await p.goto(URL);
      await p.click('[data-a=copiar-motor]');
      await p.waitForFunction(() => /copiado/.test(document.querySelector('#tm-dicho').textContent));
      const otro = JSON.parse(await p.evaluate(() => navigator.clipboard.readText()));
      otro.motor.config.nombre = 'Motor pegado';
      await p.click('[data-a=pegar-motor]');
      await p.fill('#tm-hoja-x', 'esto no es');
      afirmar(/no es un motor/.test(await p.textContent('#tm-hoja-e')) && (await p.isDisabled('#tm-hoja-si')), 'pegar otra cosa lo dice y no deja seguir');
      await p.fill('#tm-hoja-x', JSON.stringify(otro));
      await p.click('#tm-hoja-si');
      afirmar((await p.inputValue('#tm-nombre')) === 'Motor pegado' && (await p.locator('.tm-motor', { hasText: 'Motor pegado' }).count()) > 0, 'un motor copiado y pegado queda en «Mis motores»');
      await p.evaluate(() => document.activeElement.blur());
      await p.keyboard.press('KeyV');
      await enBlocky();
      const ida = await recado();
      afirmar(ida.para === 'carro' && ida.pieza === null && ida.motor.config.nombre === 'Motor pegado', '«Ponlo en un carro» (V) abre Blocky con el motor en la mano');

      await p.evaluate(([k, r]) => sessionStorage.setItem(k, JSON.stringify(r)), [RECADO, { ...ida, para: 'taller', pieza: 'p7', vehiculo: 'Carro de prueba' }]);
      await p.goto(`${URL}#editar`);
      await p.waitForSelector('#tm-banda', { state: 'visible' });
      await p.click('[data-ficha=bloque]');
      await p.fill('#c-compresion', '9');
      await p.click('.tm-cab [data-a=carro]');
      await enBlocky();
      const vuelta = await recado();
      const mios = await p.evaluate(() => JSON.parse(localStorage.getItem('blocky.motores')).map((m) => m.compresion));
      afirmar(vuelta.para === 'carro' && vuelta.pieza === 'p7' && vuelta.motor.config.compresion === 9 && !mios.includes(9), '«Editar motor» devuelve lo cambiado a su pieza y el de «Mis motores» queda igual');
      await ctx.close();
    }

    // «Manejar»: la pista se arma, el motor la mueve y suena, con teclas y con el dedo, y todo vuelve a su sitio al salir. Sin tarjeta gráfica va a pocos cuadros: se espera al resultado.
    {
      const { ctx, p } = await nueva(navegador, { width: 900, height: 600 }, { serviceWorkers: 'block' });
      // Lo que la tarjeta compila: manejando, cada programa nuevo es un corte.
      await p.addInitScript(() => {
        window.__programas = 0;
        const { linkProgram } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.linkProgram = function (q) {
          window.__programas++;
          return linkProgram.call(this, q);
        };
      });
      await p.goto(URL);
      const entra = async () => {
        await p.click('[data-a=manejar]');
        await p.waitForFunction(() => document.querySelector('#mj-carga')?.hidden, null, { timeout: 90000 });
      };
      const lee = () => p.evaluate(() => (document.querySelector('#mj-lee').textContent.match(/\d+/g) ?? []).map(Number).slice(-2));
      const kmh = async () => (await lee())[1];
      const pasa = (que, ms = 25000) => p.waitForFunction(que, null, { timeout: ms }).then(() => true, () => false);
      const anda = () => pasa(() => /^Marcha [1-9]/.test(document.querySelector('#mj-lee').textContent) && Number(document.querySelector('#mj-lee').textContent.match(/(\d+) km/)[1]) >= 15);
      await entra();
      const listos = await p.evaluate(() => window.__programas);
      await p.keyboard.down('KeyW');
      const cuenta = await pasa(() => /^[123]$/.test(document.querySelector('#mj-cuenta').textContent) && document.querySelector('#mj-gas').textContent === '100 %', 15000);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar-cuenta.png') });
      afirmar(cuenta && (await kmh()) === 0, 'Manejar: antes de salir cuenta tres, dos, uno: el motor acelera y el carro espera');
      await p.keyboard.press('KeyR');
      afirmar(await pasa(() => document.querySelector('#mj-cuenta').hidden, 8000), 'y con R se sale ya');
      afirmar(await anda(), `Manejar: con W el motor enciende, mete primera y mueve el carro (${await kmh()} km/h)`);
      afirmar((await pico(p)) > 0.01, 'y suena');
      await p.evaluate(() => window.dispatchEvent(new Event('blur')));
      await p.keyboard.up('KeyW');
      afirmar(await pasa(() => document.querySelector('#mj-gas').textContent === '0 %', 5000), 'perder el foco suelta el gas');
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar.png') });
      await p.keyboard.down('KeyA');
      const tapado = await pasa(() => !document.querySelector('#mj-tapado').hidden && /^[\dNR] *\d+ km\/h$/.test(document.querySelector('#mj-tapado').textContent), 10000);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar-girado.png') });
      await p.keyboard.up('KeyA');
      // Al soltar, la ayuda endereza el carro hacia el otro lado antes de dejar quieto el volante: son unos veinticinco cuadros.
      afirmar(tapado && (await pasa(() => document.querySelector('#mj-tapado').hidden, 45000)), 'con el volante muy girado, la marcha y la velocidad salen aparte, y se van al enderezarlo');
      // Andando un rato, queda solo lo que se lee manejando.
      await p.keyboard.down('KeyW');
      const despeja = await pasa(() => document.querySelector('#mj').classList.contains('solo') && getComputedStyle(document.querySelector('#mj-cab')).opacity === '0' && getComputedStyle(document.querySelector('#mj-tiempo')).opacity === '1', 60000);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar-solo.png') });
      await p.mouse.move(300, 200);
      await p.mouse.move(340, 220);
      afirmar(despeja && (await pasa(() => !document.querySelector('#mj').classList.contains('solo'), 5000)), 'andando, los botones se esconden solos y queda el tiempo; con el ratón vuelven');
      await p.keyboard.up('KeyW');
      // Desde atrás, y lo que se acaba de manejar visto otra vez: el carro espera, y al volver se cuenta antes de seguir.
      const dice = (t) => pasa(`document.querySelector('#mj-lado').textContent === '${t}'`, 8000);
      await p.keyboard.press('KeyV');
      const cofre = await dice('cofre');
      await p.keyboard.press('KeyV');
      afirmar(cofre && (await dice('detrás')), 'V pasa de adentro al cofre y de ahí a la cámara que persigue al carro');
      await p.waitForTimeout(1500);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar-detras.png') });
      await p.keyboard.press('KeyV');
      await dice('adentro');
      await p.keyboard.press('KeyJ');
      const corre = await pasa(() => !document.querySelector('#mj-repite').hidden && /^0:0[1-9] de 0:\d\d$/.test(document.querySelector('#mj-rt').textContent), 30000);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar-repeticion.png') });
      const [iba, camara] = [await p.textContent('#mj-lee'), await p.textContent('#mj-rc')];
      await p.keyboard.press('KeyV');
      await p.keyboard.press('KeyQ');
      afirmar(corre && (await pasa(`document.querySelector('#mj-rc').textContent !== '${camara}' && document.querySelector('[data-mj=lenta]').getAttribute('aria-pressed') === 'true'`, 8000)), 'J pasa la repetición, V le cambia la cámara y Q la pone lenta');
      await p.keyboard.press('KeyJ');
      afirmar((await pasa(() => document.querySelector('#mj-repite').hidden && /^[123]$/.test(document.querySelector('#mj-cuenta').textContent), 8000)) && (await p.textContent('#mj-lee')) === iba, `con J se vuelve a manejar: cuenta antes de seguir, y el carro va donde iba (${iba.trim()})`);
      await pasa(() => document.querySelector('#mj-cuenta').hidden, 30000);
      await p.keyboard.press('KeyB');
      await p.keyboard.press('KeyB');
      afirmar(await pasa(() => !document.querySelector('#mj-mini').hidden && document.querySelector('[data-k=motor]').getAttribute('aria-pressed') === 'true', 5000), 'B pasa por «Sin carrocería» hasta «Motor», con sus relojes aparte');
      await p.waitForTimeout(1200);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-manejar-motor.png') });
      const nuevos = (await p.evaluate(() => window.__programas)) - listos;
      afirmar(listos > 20 && nuevos === 0, `todo se compila mientras carga (${listos} programas); manejando, por todas las vistas y en la repetición, ${nuevos}`);
      await p.keyboard.press('Escape');
      await p.waitForSelector('#mj-ajustes', { state: 'visible' });
      const antes = await p.textContent('#mj-lee');
      await p.waitForTimeout(800);
      afirmar((await p.textContent('#mj-lee')) === antes, 'con los ajustes abiertos, el carro espera');
      await p.click('[name=mj-guia][value=nada]');
      await p.click('[name=mj-unidad][value=mph]');
      await p.click('[name=mj-franjas][value=false]');
      await p.keyboard.press('Escape');
      afirmar(await pasa(() => /rpm, \d+ mph$/.test(document.querySelector('#mj-lee').textContent) && document.querySelector('#mj-tu').textContent === 'mph', 8000), 'en Ajustes la velocidad pasa a mph');
      const pisa = async (tecla) => {
        await p.keyboard.down(tecla);
        await p.waitForTimeout(1200);
        const va = parseInt(await p.textContent('#mj-freno'), 10);
        await p.keyboard.up(tecla);
        return va;
      };
      const [s, duro] = [await pisa('KeyS'), await pisa('Space')];
      afirmar(s > 20 && s < 85 && duro > 95, `S reduce con control (${s} % del freno) y el espacio frena a fondo (${duro} %)`);
      await p.keyboard.press('KeyM');
      afirmar((await p.textContent('#mj-manejo')) === 'Directo' && /^Directo/.test(await p.textContent('#mj-dice')), 'M cambia de «Piloto» a «Directo» y lo dice');
      await p.keyboard.press('Escape');
      afirmar(await p.isChecked('[name=mj-manejo][value=directo]'), 'y en los ajustes queda escogido');
      afirmar((await p.isDisabled('[name=mj-manejo][value=manual]')) && /pide un ratón/.test(await p.textContent('[data-nota=manejo]')), 'sin ratón, «Manual» sale apagado y dice por qué');
      await p.keyboard.press('Escape');

      // Con el dedo salen los pedales y el volante; en ningún tamaño se enciman ni quedan chicos.
      await p.touchscreen.tap(450, 300);
      await p.waitForSelector('#mj-pg', { state: 'visible' });
      for (const [nombre, width, height] of [['ipad', 1366, 1024], ['ipad-parado', 1024, 1366], ['telefono', 390, 844], ['telefono-acostado', 844, 390]]) {
        await p.setViewportSize({ width, height });
        await p.waitForTimeout(400);
        const mal = await p.evaluate(() => {
          const l = [...document.querySelectorAll('.mj-cab .mj-b, .mj-quien, .mj-c, .mj-p, .mj-volante, .mj-mini')].filter((e) => e.offsetParent && !e.hidden).map((e) => [e.id || e.textContent.trim(), e.getBoundingClientRect()]);
          const sale = [];
          l.forEach(([a, r], i) => {
            if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) sale.push(`${a} se sale`);
            if (r.height < 43.5) sale.push(`${a} mide ${r.height}`);
            for (const [b, q] of l.slice(i + 1)) if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) sale.push(`${a} sobre ${b}`);
          });
          return sale;
        });
        afirmar(mal.length === 0, `Manejar en ${nombre} (${width} × ${height}): nada se encima ni se sale${mal.length ? `; no: ${mal.join(', ')}` : ''}`);
      }
      const pedal = await p.locator('#mj-pg').boundingBox();
      const cdp = await ctx.newCDPSession(p);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pedal.x + pedal.width / 2, y: pedal.y + 20 }] });
      afirmar(await pasa(() => Number(document.querySelector('#mj-pg').getAttribute('aria-valuenow')) > 90, 8000), 'el pedal de tocar acelera a fondo');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      afirmar(await pasa(() => document.querySelector('#mj-pg').getAttribute('aria-valuenow') === '0', 8000), 'y al levantar el dedo vuelve a 0');

      await p.setViewportSize({ width: 900, height: 600 });
      // Con el teclado: con un clic el foco se suelta, para que las flechas vuelvan a ser gas y freno.
      await p.focus('[data-mj=salir]');
      await p.keyboard.press('Enter');
      await p.waitForTimeout(700);
      const fuera = await p.evaluate(() => [!document.querySelector('#mj'), document.activeElement?.dataset?.a, document.querySelector('#tm-marcha').textContent, document.querySelector('#tm-kmh').textContent]);
      afirmar(fuera.join() === 'true,manejar,N,0', `«← Motor» deja el motor en su banco, suelto y parado (${fuera.join(', ')})`);
      await p.screenshot({ path: path.join(CAPTURAS, 'motores-tras-manejar.png') });
      const t = Date.now();
      await entra();
      await p.keyboard.press('Escape');
      afirmar((await p.isChecked('[name=mj-guia][value=nada]')) && (await p.isChecked('[name=mj-unidad][value=mph]')) && (await p.isChecked('[name=mj-franjas][value=false]')), `la segunda vez la pista ya está armada (${((Date.now() - t) / 1000).toFixed(1)} s) y recuerda los ajustes`);
      await ctx.close();
    }

    // «Manual»: un clic en la pista le da el ratón al volante; soltarlo pone todo en 0. Sin toque: el navegador de pruebas, con toque, dice que no hay ratón.
    {
      const { ctx, p } = await nueva(navegador, { width: 900, height: 600 }, { serviceWorkers: 'block', hasTouch: false });
      await p.addInitScript(() => {
        localStorage.setItem('blocky.motores.manejar', JSON.stringify({ manejo: 'manual' }));
        // Un mando sin cable de mentira, para hablarle directo.
        const oidos = [];
        const d = { opened: true, vendorId: 0x054c, productId: 0x0ce6, collections: [{ outputReports: [{ reportId: 0x31 }] }], open: async () => {}, sendReport: async () => void (window.__mandado = (window.__mandado ?? 0) + 1), addEventListener: (_, f) => oidos.push(f) };
        window.__dice = (b) => oidos.forEach((f) => f({ reportId: 0x31, data: new DataView(Uint8Array.from({ length: 77 }, (_, i) => b[i - 1] ?? 0).buffer) }));
        Object.defineProperty(navigator, 'hid', { value: { getDevices: async () => [], requestDevice: async () => [d], addEventListener() {} } });
      });
      await p.goto(URL);
      await p.click('[data-a=manejar]');
      await p.waitForFunction(() => document.querySelector('#mj-carga')?.hidden, null, { timeout: 90000 });
      const pasa = (que, ms = 5000) => p.waitForFunction(que, null, { timeout: ms }).then(() => true, () => false);
      await p.mouse.click(450, 260);
      afirmar(await pasa(() => document.querySelector('#mj-manejo').textContent === 'Manual' && !!document.pointerLockElement, 20000), 'en «Manual», un clic en la pista toma el ratón');
      const timon = () => p.evaluate(() => parseFloat(document.querySelector('#mj-eje').style.transform.replace(/[^\d.-]/g, '')) || 0);
      // El ratón del navegador de pruebas, ya tomado, vuelve solo al centro tras cada paso (+400 y −400) y la suma da 0: se manda el aviso que da un ratón de verdad.
      await p.evaluate(() => { for (let i = 0; i < 4; i++) document.pointerLockElement.dispatchEvent(new MouseEvent('mousemove', { movementX: -50, bubbles: true })); });
      afirmar(await pasa(() => (parseFloat(document.querySelector('#mj-eje').style.transform.replace(/[^\d.-]/g, '')) || 0) < -1, 5000), `y a la izquierda gira a la izquierda (${await timon()} %)`);
      await p.evaluate(() => document.exitPointerLock());
      afirmar(await pasa(() => /Ratón suelto/.test(document.querySelector('#mj-toma').textContent) && Math.abs(parseFloat(document.querySelector('#mj-eje').style.transform.replace(/[^\d.-]/g, ''))) < 0.1, 5000), 'al soltarlo, el volante vuelve al centro');
      // El navegador de pruebas no trae mando: uno de mentira, con el gatillo derecho a fondo, y luego su botón de ajustes.
      await p.evaluate(() => {
        const g = (window.__mando = { connected: true, mapping: 'standard', index: 0, id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: () => Promise.resolve('complete') } });
        navigator.getGamepads = () => [g, null, null, null];
        g.buttons[7] = { pressed: true, value: 1 };
      });
      afirmar(await pasa(() => document.querySelector('#mj-gas').textContent === '100 %' && /R2.*Acelerar.*Opciones/.test(document.querySelector('#mj-teclas').textContent), 8000), 'un mando acelera con su gatillo y la ayuda dice sus botones');
      await p.evaluate(() => (window.__mando.buttons[9] = { pressed: true, value: 1 }));
      afirmar(await pasa(() => !document.querySelector('#mj-ajustes').hidden && document.querySelector('[name=mj-vibra][value=false]')?.checked && document.querySelector('[name=mj-gatillos][value=false]')?.checked, 8000), 'su botón abre los ajustes: sin permiso todavía, ni vibra ni lleva los gatillos duros');
      await p.evaluate(() => (window.__mando.buttons = window.__mando.buttons.map(() => ({ pressed: false, value: 0 }))));
      const barra = (q) => `document.querySelector('[data-viva=gasMando]').style.getPropertyValue('${q}')`;
      await p.click('.mj-op label:has([name=mj-gatillos][value=true])', { timeout: 20000 });
      // Sin cable, desde aquí el navegador se queda con lo último que entendió: lo que se aprieta solo llega directo.
      afirmar(await pasa(() => document.querySelector('[name=mj-vibra][value=true]').checked && document.querySelector('[name=mj-gatillos][value=true]').checked && /^Listo/.test(document.querySelector('[data-nota=gatillos]').textContent), 8000), 'con un solo permiso quedan la vibración y los gatillos');
      await p.evaluate(() => window.__dice([128, 128, 128, 128, 0, 128, 0, 8, 0, 0]));
      afirmar(await pasa(`Math.abs(${barra('--crudo')} - 0.5) < 0.01 && ${barra('--llega')} > 0.2 && ${barra('--llega')} < 0.4`, 8000), 'y el mando sigue respondiendo: a medio gatillo, en Ajustes se ve que llega menos de la mitad');
      await p.fill('[name=mj-gasMando]', '200');
      afirmar(await pasa(`${barra('--llega')} > 0.5`, 8000), 'con más sensibilidad llega más');
      await p.evaluate(() => window.__dice([128, 128, 128, 128, 0, 255, 0, 8, 0, 0]));
      await p.evaluate(() => document.querySelector('#mj-ajustes [data-mj=ajustes]').click());
      afirmar((await pasa(() => document.querySelector('#mj-gas').textContent === '100 %', 8000)) && (await pasa(() => window.__mandado > 0, 8000)), 'y manejando acelera a fondo con los gatillos puestos');
      await ctx.close();
    }

    const sin = await nueva(navegador, { width: 1366, height: 1024 }, { serviceWorkers: 'block' });
    await sin.p.addInitScript(() => Object.defineProperty(BaseAudioContext.prototype, 'audioWorklet', { get: () => undefined }));
    await sin.p.goto(URL);
    await sin.p.keyboard.press('KeyR');
    await sin.p.waitForTimeout(3000);
    afirmar((await pico(sin.p)) > 0.005 && !(await sin.p.evaluate(() => window.__hilo)), 'sin hilo de audio, suena por el respaldo');
    await sin.ctx.close();
  } finally {
    await navegador.close();
    await new Promise((r) => servidor.httpServer.close(r));
  }
  afirmar(errores.length === 0, `sin errores de página${errores.length ? ': ' + errores.join(' | ') : ''}`);
  console.log(fallas.length ? `\n${fallas.length} fallas` : '\nTodo pasa');
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
