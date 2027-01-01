// F24 (D-209, D-210, `MotorPropio.md`) · la pantalla de «Tu motor en el carro»: une la lista de motores, la mano, las hojas, el panel y los mandos de la prueba con el taller. Baja en cuanto el taller
// está a la vista (`src/arranque/motor-propio.ts`) y llena el `gancho`; lo que usa el código del taller de motores (`datos.ts`) baja aparte, solo cuando hay un motor de que hablar.
import { Euler, MathUtils, Vector3 } from 'three';
import type { Contexto } from '../../arranque/contexto';
import type { Uid } from '../../contratos/comunes';
import { textoDeMotor, type MotorPropio } from '../../contratos/motor-propio';
import type { GrafoVehiculo, PiezaColocada } from '../../contratos/vehiculo';
import type { VistaMano } from '../../editor/conectores/taller-mano';
import { alPonerMotor, nombreParaMotor } from '../../editor/motor-al-poner';
import { sinSitioParaMotores } from '../../editor/motor-propio';
import { limpiarMotorPropio } from '../../motor-propio/limpiar';
import { codigoMotorPropio } from '../../motor-propio/puerto';
import { crearTrozoAPedido, abrirTrozo } from '../../perezoso/cargador';
import { ABRE_RECADO, dejarRecado, tomarRecado } from '../../taller-motores/recado';
import { escapar } from '../cifras';
import { almacenDelNavegador } from '../paleta';
import { chasisConRuedas, NOMBRE_CHASIS } from './chasis';
import type { GanchoMotor } from './gancho';
import { hojaDonde, hojaPegar } from './hojas';
import { conQue, cuantoSubir, mejorLugar, salidaDe, subido, zDeEmpuje } from './lugar';
import { MandosDeMotor } from './manejo';
import { MarcaJuntoAlMotor } from './marca';
import { claseTamano } from '../clase-tamano';
import { entero } from './numero';
import { type EstadoMios, PaletaDeMotores } from './paleta';
import { type DelTaller, seccionMotor } from './panel';
import { CLAVE_VUELTA, sesionDelNavegador } from './vuelta';
import './motor-propio.css';

type Datos = typeof import('./datos');
const trozoDatos = crearTrozoAPedido('los motores', () => import('./datos'));

/** La misma clave del taller de motores (`src/taller-motores/guardados.ts`): contar los guardados no pide su código. */
const CLAVE_MIOS = 'blocky.motores';
const PLACA_MS = 12_000;

export function engancharMotor(ctx: Contexto): GanchoMotor {
  const { raiz, escena, modelo, def, taller, ui } = ctx;
  const almacen = almacenDelNavegador();
  const sesion = sesionDelNavegador();
  const grafo = () => modelo.vista as GrafoVehiculo;
  const enTaller = () => !ctx.prueba && !ctx.modoViaAbierto();

  // — La lista —

  const cuantosMios = (): number => {
    try {
      const v: unknown = JSON.parse(almacen?.getItem(CLAVE_MIOS) ?? 'null');
      return Array.isArray(v) ? v.length : 0;
    } catch {
      return 0;
    }
  };
  let conFabrica = false;
  const mostrarLista = (m: Datos | null = trozoDatos.siEsta()): void => {
    const n = cuantosMios();
    const estado: EstadoMios = almacen === null ? 'sin-almacen' : n ? 'lleno' : 'vacio';
    paleta.mostrar(estado, m?.listas(almacen, conFabrica) ?? null, n);
  };
  /** Hace algo con los datos del taller de motores; si aún no bajan, los trae y lo dice. */
  const conDatos = (f: (m: Datos) => void): void => abrirTrozo(trozoDatos, f);
  let plegado = false;
  const paleta = new PaletaDeMotores(raiz.querySelector<HTMLElement>('.bl-paleta')!, ui.buscador, {
    tomar: (id) => tomar(id),
    pegar: (texto) => (texto === undefined ? hojaPegar(traer) : pegarDirecto(texto)),
    hacer: () => irA('./motores.html'),
    pedirFabrica: () => {
      conFabrica = true;
      conDatos((m) => mostrarLista(m));
    },
    // En la tira de abajo la lista sube a su columna: el panel derecho deja ver el carro.
    alAbrir: (abierta) => {
      if (document.body.dataset.clase !== 'M') return;
      if (abierta && !ui.panelPlegado) ui.plegarPanel((plegado = true));
      else if (!abierta && plegado) ui.plegarPanel((plegado = false));
    },
  });
  /** Lo pegado, a la lista y a la mano. null: listo; si no, qué pasó. */
  const traer = (texto: string): string | null => {
    const m = trozoDatos.siEsta();
    if (!m) {
      conDatos(() => pegarDirecto(texto));
      return null;
    }
    const r = m.traer(almacen, texto);
    if (!r.ok) return 'Eso no es un motor. Cópialo con «Copiar motor».';
    mostrarLista(m);
    const nombre = r.motor.config.nombre;
    ui.aviso(r.yaEstaba ? `«${nombre}» ya estaba en Mis motores.` : r.id ? `«${nombre}» quedó en Mis motores.` : `«${nombre}» no se pudo guardar: este navegador no deja. Puedes ponerlo igual.`);
    if (r.sinTono) ui.aviso(`Su sonido no se pudo leer: suena con el de fábrica.`, 'mal');
    if (!r.id) enMano(r.motor);
    return null;
  };
  const pegarDirecto = (texto: string): void =>
    conDatos(() => {
      const mal = traer(texto);
      if (mal) hojaPegar(traer, texto, mal);
    });

  const traerDatosSiHacen = (): void => {
    mostrarLista();
    if (cuantosMios() && !trozoDatos.siEsta()) trozoDatos.cargar().then(mostrarLista, () => undefined);
  };
  // Otra pestaña con el taller de motores guardó uno, o se volvió a esta.
  window.addEventListener('storage', (e) => {
    if (e.key !== null && !e.key.startsWith(CLAVE_MIOS)) return;
    traerDatosSiHacen();
    ctx.secciones.avisar();
  });

  // — La mano —

  taller.alPonerMotor = (g, motor, d) => {
    // M25: con el motor puesto, «Camino» y «Poner todo lo que falta» están a la vista; en el iPad de pie el panel podía estar plegado por el árbol o por la lista.
    queueMicrotask(() => {
      if (claseTamano() === 'M') ctx.arbol?.cerrar();
      plegado = false;
      ui.plegarPanel(false);
    });
    return alPonerMotor(g, motor, d);
  };
  const enMano = (motor: MotorPropio): void => {
    const lleno = sinSitioParaMotores(grafo(), [{ motorPropio: motor }]);
    if (lleno) return ui.aviso(lleno, 'mal');
    if (!enTaller()) return;
    taller.tomarMotor(motor, grafo().piezas.length ? (mejorLugar(grafo(), def, motor)?.sitio ?? null) : null);
  };
  const tomar = (id: string): void =>
    conDatos((m) => {
      const motor = m.copiaDe(almacen, id);
      if (motor) return enMano(motor);
      mostrarLista(m);
      ui.aviso('Ese motor ya no está en Mis motores.', 'mal');
    });

  const subir = { de: '', cuanto: null as number | null };
  const cuantoSube = (p: PiezaColocada): number | null => {
    const clave = JSON.stringify([p.posicion, p.rotacion]);
    if (subir.de !== clave) Object.assign(subir, { de: clave, cuanto: cuantoSubir(grafo(), def, p) });
    return subir.cuanto;
  };
  const placa = (v: VistaMano): ReturnType<GanchoMotor['placa']> => {
    const mano = taller.motorEnMano;
    const puesta = mano?.puesta;
    if (!puesta || !grafo().piezas.length) return null;
    const { pieza, choca } = puesta;
    if (choca) {
      const sube = cuantoSube(pieza);
      const cm = sube === null ? '' : `${entero(sube * 100)} cm`;
      return { placa: { icono: 'no', texto: `No cabe: choca con ${conQue(grafo(), def, choca)}.${cm ? ` Le faltan ${cm}` : ' Muévelo a otro lado.'}`, motivo: 'choca' }, arreglo: cm && puesta.con ? `Subirlo ${cm}` : null };
    }
    if (!v.valida) return null;
    const empuje = zDeEmpuje(grafo(), def);
    const salida = salidaDe(pieza);
    const bien = empuje !== null && salida !== 'otro' && (salida === 'atras') === empuje < pieza.posicion[2];
    const donde = salida === 'otro' ? 'La caja va de lado' : `La caja va ${salida === 'atras' ? 'atrás' : 'adelante'}${empuje === null ? '' : bien ? ', hacia las ruedas que empujan' : ', lejos de las ruedas que empujan: gíralo'}`;
    return { placa: { icono: bien || empuje === null ? 'fija' : 'avisa', texto: `Cabe. ${donde} · ${entero(mano.motor.masaKg)} kg`, motivo: null }, arreglo: null };
  };
  const arreglar = (): void => {
    const puesta = taller.motorEnMano?.puesta;
    const sube = puesta && cuantoSube(puesta.pieza);
    const sitio = puesta && sube !== null && sube !== undefined ? subido(grafo(), def, puesta.pieza, puesta.con, sube) : null;
    if (sitio) taller.ponerPose(sitio);
    else ui.aviso('No hay de dónde sostenerlo ahí. Llévalo a otro lado.', 'mal');
  };

  // «La caja va aquí», en la punta por donde sale la fuerza. Sigue a la cámara.
  const flecha = document.createElement('div');
  flecha.className = 'bl-mot-flecha';
  flecha.hidden = true;
  flecha.textContent = '▼ La caja va aquí';
  raiz.append(flecha);
  const cuadro = (): void => {
    requestAnimationFrame(cuadro);
    const mano = enTaller() ? taller.motorEnMano : null;
    const p = mano?.puesta && !mano.puesta.choca && grafo().piezas.length ? mano.puesta.pieza : null;
    flecha.hidden = !p;
    if (!p) return;
    const [, alto, largo] = mano!.motor.cajaM;
    const [rx, ry, rz] = p.rotacion;
    const v = new Vector3(0, alto / 2, -largo / 2).applyEuler(new Euler(MathUtils.degToRad(rx), MathUtils.degToRad(ry), MathUtils.degToRad(rz)));
    const { x, y } = escena.aPantalla([p.posicion[0] + v.x, p.posicion[1] + v.y, p.posicion[2] + v.z]);
    flecha.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, calc(-100% - 8px))`;
  };
  requestAnimationFrame(cuadro);

  // — La placa con «Deshacer» —

  let quitarPlaca: (() => void) | null = null;
  const placaDeVuelta = (texto: string): void => {
    quitarPlaca?.();
    const a = document.createElement('div');
    a.className = 'bl-mano';
    a.dataset.prueba = 'mot-vuelta';
    a.innerHTML = `<div class="bl-mano-placa" role="status"><span class="bl-mano-icono" aria-hidden="true">✓</span><span class="bl-mano-texto">${escapar(texto)}</span><button type="button" class="bl-mano-deshacer">Deshacer</button></div>`;
    (raiz.querySelector('.bl-mano')?.parentElement ?? raiz).append(a);
    const puesto = modelo.vista;
    const reloj = setTimeout(() => quitarPlaca?.(), PLACA_MS);
    const deja = modelo.alCambiar(() => modelo.vista !== puesto && quitarPlaca?.());
    quitarPlaca = () => {
      clearTimeout(reloj);
      if (typeof deja === 'function') deja();
      a.remove();
      quitarPlaca = null;
    };
    a.querySelector('button')!.addEventListener('click', () => void modelo.deshacer());
  };
  /** Si la pieza se llama como su motor y el nuevo se llama de otra forma, el nombre cambia con él, en el mismo paso. null: nada que renombrar. */
  const conSuNombre = (uid: Uid, motor: MotorPropio): { ok: true; cambio: boolean } | null => {
    const g = modelo.grafo;
    const p = g.piezas.find((x) => x.uid === uid);
    const de = p?.motorPropio?.config.nombre;
    if (!p || !de || !p.nombre?.startsWith(de)) return null;
    const limpio = limpiarMotorPropio(motor);
    if (!limpio.ok || limpio.motor.config.nombre === de) return null;
    p.motorPropio = limpio.motor;
    delete p.motorPropioRoto;
    const nombre = nombreParaMotor(g, p, ctx.def);
    if (nombre) p.nombre = nombre;
    return modelo.aplicarConNombre(g, 'Cambiar motor') ? { ok: true, cambio: true } : null;
  };
  const cambiar = (uid: Uid, motor: MotorPropio, que: string): void => {
    const antes = grafo().piezas.find((p) => p.uid === uid)?.motorPropio;
    const r = conSuNombre(uid, motor) ?? modelo.fijarMotorPropio(uid, motor);
    if (!r.ok) return ui.aviso(`No se pudo cambiar el motor: ${r.motivo}.`, 'mal');
    taller.sel.elegir({ tipo: 'pieza', pieza: uid });
    if (!r.cambio) return ui.aviso('El motor quedó igual.');
    conDatos((m) => {
      const [a, b] = [antes ? m.cifrasDe(antes).hp : null, m.cifrasDe(motor).hp];
      const hp = (n: number | null) => (n === null ? 'no enciende' : entero(n));
      placaDeVuelta(`${que}${a === b ? '' : `: ${hp(a)} → ${hp(b)}${b === null ? '' : ' hp'}`}`);
    });
  };

  // — Ir al taller de motores y volver —

  /** Se va con el vehículo escrito. Si este navegador no deja guardar, no se va: se perdería. */
  const irA = (url: string): void => {
    void (async () => {
      await ctx.autoguardado.ya();
      const guardado = await ctx.autoguardado.leer().catch(() => undefined);
      if (grafo().piezas.length && (!ctx.almacen?.persistente || guardado?.piezas !== grafo().piezas.length))
        return ui.aviso('Este navegador no deja guardar tu carro y se perdería al salir. Expórtalo desde Planos y abre el taller de motores en otra pestaña.', 'mal');
      try {
        sesion?.setItem(CLAVE_VUELTA, '1');
      } catch {
        /* sin dónde anotarlo, al volver se pregunta como siempre */
      }
      location.href = url;
    })();
  };
  const editar = (p: PiezaColocada): void => {
    if (dejarRecado(sesion, { para: 'taller', motor: p.motorPropio!, pieza: p.uid, vehiculo: grafo().nombre.trim() || 'tu carro' })) return irA(`./motores.html${ABRE_RECADO}`);
    const no = () => ui.aviso('Este navegador no deja pasar el motor de una página a la otra.', 'mal');
    if (!navigator.clipboard) return no();
    navigator.clipboard.writeText(textoDeMotor(p.motorPropio!)).then(() => ui.aviso('Este navegador no deja guardar: el motor quedó copiado. Pégalo en el taller de motores.'), no);
  };
  const recibir = (): void => {
    const r = tomarRecado(sesion, 'carro');
    if (!r) return;
    if (r.pieza !== null && grafo().piezas.some((p) => p.uid === r.pieza && p.motorPropio)) {
      cambiar(r.pieza, r.motor, 'Motor cambiado');
      // En el iPad de pie, el árbol con que abre un vehículo armado taparía las cifras del motor que se vino a ver.
      if (claseTamano() === 'M') ctx.arbol?.cerrar();
      return;
    }
    if (grafo().piezas.length) return enMano(r.motor);
    hojaDonde(r.motor.config.nombre, !!r.motor.origen, {
      chasis: () => {
        modelo.aplicarConNombre({ ...grafo(), ...chasisConRuedas() }, NOMBRE_CHASIS);
        escena.centrarOrbita(modelo.grafo, def);
        enMano(r.motor);
      },
      solo: () => enMano(r.motor),
    });
  };

  // — El panel —

  const delTaller = (m: MotorPropio): DelTaller | null => {
    const d = trozoDatos.siEsta();
    if (d) return d.cifrasDe(m);
    trozoDatos.cargar().then(
      () => ctx.secciones.avisar(),
      () => undefined,
    );
    return null;
  };
  const cifras = (m: MotorPropio) => codigoMotorPropio()?.cifras(m) ?? null;
  ctx.secciones.registrar(
    seccionMotor({
      cifras,
      delTaller,
      guardado: (nombre) => trozoDatos.siEsta()?.guardadoDe(almacen, nombre) ?? null,
      editar,
      actualizar: (uid, g) => cambiar(uid, g, 'Motor al día'),
      dejarAsi: (uid, huella) => void modelo.dejarMotorAsi(uid, huella),
      reparar: (uid) => {
        if (taller.repararDano([uid])) ui.aviso('Motor reparado');
      },
      irrompible: (si) => void modelo.fijarIrrompible(si),
    }),
  );
  // Las cifras bajan con el primer motor del vehículo: la sección se pregunta otra vez.
  let conCodigo = codigoMotorPropio() !== null;
  const alRefrescar = (): void => {
    if (conCodigo || !codigoMotorPropio()) return;
    conCodigo = true;
    ctx.secciones.avisar();
  };
  modelo.alCambiar(() => {
    if (grafo().piezas.some((p) => p.motorPropio) && !trozoDatos.siEsta()) void trozoDatos.cargar().catch(() => undefined);
    alRefrescar();
  });

  const mandos = new MandosDeMotor(ctx, cifras, (m) => delTaller(m)?.rpmAguanta ?? null);
  traerDatosSiHacen();

  return {
    marca: new MarcaJuntoAlMotor(grafo, def, escena),
    tomar,
    placa,
    arreglar,
    recibir,
    alTraerCodigo: alRefrescar,
    editar() {
      const s = taller.sel.seleccion;
      const p = enTaller() && s.tipo === 'pieza' ? grafo().piezas.find((x) => x.uid === s.pieza && x.motorPropio) : undefined;
      if (p) editar(p);
      return !!p;
    },
    aviso: (prueba, motores, t) => mandos.aviso(prueba, motores, t),
    hud: (prueba, motores) => mandos.hud(prueba, motores),
  };
}
